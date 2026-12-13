export type QualityTier = "high" | "reduced";

export interface QualitySnapshot {
  readonly tier: QualityTier;
  readonly maxDpr: number;
  readonly effectDensity: number;
}

type QualityListener = (snapshot: QualitySnapshot) => void;

const TARGET_FRAME_BUDGET_MS = 20;
const SUSTAINED_WINDOW_MS = 2000;

let currentTier: QualityTier = "high";
let slowAccumMs = 0;
let ewmaFrameMs = 16.67;

const listeners = new Set<QualityListener>();

function getSnapshot(): QualitySnapshot {
  return currentTier === "high"
    ? { tier: "high", maxDpr: 1.5, effectDensity: 1 }
    : { tier: "reduced", maxDpr: 1, effectDensity: 0 };
}

function notify() {
  const snap = getSnapshot();
  for (const listener of listeners) {
    listener(snap);
  }
}

export const adaptiveQuality = {
  get: getSnapshot,
  subscribe(listener: QualityListener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  recordFrame(deltaMs: number): void {
    if (currentTier === "reduced") return;
    // Ignore tab-resume or idle pauses (> 120ms) so backgrounding never false-triggers
    if (deltaMs <= 0 || deltaMs > 120) {
      slowAccumMs = 0;
      return;
    }

    ewmaFrameMs = ewmaFrameMs * 0.9 + deltaMs * 0.1;

    if (ewmaFrameMs > TARGET_FRAME_BUDGET_MS) {
      slowAccumMs += deltaMs;
      if (slowAccumMs >= SUSTAINED_WINDOW_MS) {
        currentTier = "reduced";
        slowAccumMs = 0;
        notify();
      }
    } else {
      slowAccumMs = Math.max(0, slowAccumMs - deltaMs * 0.5);
    }
  },
  reset(): void {
    currentTier = "high";
    slowAccumMs = 0;
    ewmaFrameMs = 16.67;
    notify();
  },
};

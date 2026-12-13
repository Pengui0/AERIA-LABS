export const FRAME_COUNT = 30;
export const FALLBACK_BG = "#0B0B0D";
export const DAMPING_FACTOR = 0.12;

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

export function easeInOutSine(t: number): number {
  const x = clamp01(t);
  return (1 - Math.cos(Math.PI * x)) / 2;
}

/**
 * Continuous scroll-to-frame mapping with zero hold zones:
 * - p in [0.0, 0.6]: f = easeInOutSine(p / 0.6) (explode 0 -> 1)
 * - p in (0.6, 1.0]: f = 1 - easeInOutSine((p - 0.6) / 0.4) (reassemble 1 -> 0)
 */
export function progressToFramePos(progress: number): number {
  const p = clamp01(progress);
  if (p <= 0.6) {
    return easeInOutSine(p / 0.6);
  }
  return 1 - easeInOutSine((p - 0.6) / 0.4);
}

export function progressToFloatFrame(
  progress: number,
  frameCount: number = FRAME_COUNT
): number {
  if (frameCount <= 1) return 0;
  return progressToFramePos(progress) * (frameCount - 1);
}

export function progressToFrameIndex(
  progress: number,
  frameCount: number = FRAME_COUNT
): number {
  return Math.round(progressToFloatFrame(progress, frameCount));
}

export function dampFramePos(
  current: number,
  target: number,
  damping: number = DAMPING_FACTOR
): number {
  const c = clamp01(current);
  const t = clamp01(target);
  return clamp01(c + (t - c) * damping);
}

export function getFrameUrl(
  index: number,
  frameCount: number = FRAME_COUNT
): string {
  const safeMax = Math.max(1, Math.floor(frameCount)) - 1;
  const clamped = Math.max(0, Math.min(safeMax, Math.round(index)));
  const num = String(clamped + 1).padStart(3, "0");
  return `/frames/frame_${num}.webp`;
}

import { cubicBezier } from "animejs";
import { clamp01 } from "@/lib/sequence";

// Single easing curve across all scroll-scrubbed reveals: cubic-bezier(0.16, 1, 0.3, 1)
export const easeExpoOut = cubicBezier(0.16, 1, 0.3, 1);

export const REVEAL_RISE_PX = 32; // within 24-40px range
export const REVEAL_BLUR_PX = 8;
export const REVEAL_SCALE_START = 0.98;
export const WORD_STAGGER_RATIO = 40 / 800; // 40ms stagger equivalent over 800ms window

export interface ScrubRevealValues {
  readonly opacity: number;
  readonly translateY: number;
  readonly blur: number;
  readonly scale: number;
}

export function computeScrubReveal(
  rawProgress: number,
  reducedMotion: boolean
): ScrubRevealValues {
  const p = clamp01(rawProgress);
  const eased = easeExpoOut(p);

  if (reducedMotion) {
    return {
      opacity: eased,
      translateY: 0,
      blur: 0,
      scale: 1,
    };
  }

  return {
    opacity: eased,
    translateY: (1 - eased) * REVEAL_RISE_PX,
    blur: (1 - eased) * REVEAL_BLUR_PX,
    scale: REVEAL_SCALE_START + (1 - REVEAL_SCALE_START) * eased,
  };
}

export function computeWordMaskShift(
  rawProgress: number,
  wordIndex: number,
  totalWords: number,
  reducedMotion: boolean
): { opacity: number; translatePercent: number } {
  const p = clamp01(rawProgress);
  if (totalWords <= 1) {
    const eased = easeExpoOut(p);
    return reducedMotion
      ? { opacity: eased, translatePercent: 0 }
      : { opacity: 1, translatePercent: (1 - eased) * 100 };
  }

  const maxTotalStagger = 0.45;
  const step = Math.min(WORD_STAGGER_RATIO, maxTotalStagger / (totalWords - 1));
  const totalStagger = step * (totalWords - 1);
  const windowSpan = Math.max(0.25, 1 - totalStagger);
  const localP = clamp01((p - wordIndex * step) / windowSpan);
  const eased = easeExpoOut(localP);

  if (reducedMotion) {
    return { opacity: eased, translatePercent: 0 };
  }

  return {
    opacity: 1,
    translatePercent: (1 - eased) * 100,
  };
}

export function elementViewportProgress(
  el: HTMLElement,
  startVh = 0.92,
  endVh = 0.62
): number {
  const rect = el.getBoundingClientRect();
  const vh = window.innerHeight || 1;
  const startY = vh * startVh;
  const endY = vh * endVh;
  return clamp01((startY - rect.top) / Math.max(1, startY - endY));
}

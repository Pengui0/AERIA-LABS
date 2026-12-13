"use client";

import { useEffect } from "react";
import Lenis, { type ScrollToOptions } from "lenis";

export interface ScrollState {
  readonly progress: number;
  readonly velocity: number;
  readonly scroll: number;
  readonly limit: number;
  readonly direction: 1 | -1 | 0;
}

type ScrollListener = (state: ScrollState) => void;

const mutableState: {
  progress: number;
  velocity: number;
  scroll: number;
  limit: number;
  direction: 1 | -1 | 0;
} = {
  progress: 0,
  velocity: 0,
  scroll: 0,
  limit: 0,
  direction: 0,
};

let activeLenis: Lenis | null = null;
const listeners = new Set<ScrollListener>();

function emitScrollState() {
  for (const listener of listeners) {
    listener(mutableState);
  }
}

export const scrollStore = {
  get: (): ScrollState => mutableState,
  subscribe: (listener: ScrollListener): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  scrollTo: (
    target: number | string | Element,
    options?: ScrollToOptions
  ): void => {
    if (activeLenis) {
      activeLenis.scrollTo(target, options);
    } else if (typeof target === "number" && typeof window !== "undefined") {
      window.scrollTo({ top: target });
    }
  },
  stop: (): void => {
    activeLenis?.stop();
  },
  start: (): void => {
    activeLenis?.start();
  },
};

export function SmoothScroll() {
  useEffect(() => {
    // lerp = 0.2 -> lenis.mjs damp() lambda = 0.2 * 60 = 12 -> 1 - exp(-12 * dt)
    const lenis = new Lenis({
      autoRaf: false,
      lerp: 0.2,
      smoothWheel: true,
      anchors: true,
      respectReducedMotion: true,
    });
    activeLenis = lenis;

    const syncFromLenis = (instance: Lenis) => {
      mutableState.progress = instance.progress;
      mutableState.velocity = instance.velocity;
      mutableState.scroll = instance.scroll;
      mutableState.limit = instance.limit;
      mutableState.direction = instance.direction;
      emitScrollState();
    };

    const unsubscribe = lenis.on("scroll", syncFromLenis);
    syncFromLenis(lenis);

    let rafId = 0;
    const raf = (time: number) => {
      lenis.raf(time);
      rafId = window.requestAnimationFrame(raf);
    };
    rafId = window.requestAnimationFrame(raf);

    return () => {
      window.cancelAnimationFrame(rafId);
      unsubscribe();
      lenis.destroy();
      if (activeLenis === lenis) {
        activeLenis = null;
      }
      mutableState.velocity = 0;
      mutableState.direction = 0;
    };
  }, []);

  return null;
}

export default SmoothScroll;

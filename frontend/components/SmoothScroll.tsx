"use client";

import { useEffect } from "react";
import Lenis, { type ScrollToOptions } from "lenis";
import { adaptiveQuality } from "@/lib/adaptiveQuality";

export interface ScrollState {
  readonly progress: number;
  readonly velocity: number;
  readonly scroll: number;
  readonly limit: number;
  readonly direction: 1 | -1 | 0;
}

type ScrollListener = (state: ScrollState) => void;
export type FrameListener = (now: number, dtSec: number) => void;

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
const frameListeners = new Set<FrameListener>();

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
  subscribeFrame: (listener: FrameListener): (() => void) => {
    frameListeners.add(listener);
    return () => {
      frameListeners.delete(listener);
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
    const rootStyle = document.documentElement.style;
    // Register non-inheriting custom properties so updating --p/--v on :root never triggers subtree style recalcs
    if (typeof CSS !== "undefined" && typeof CSS.registerProperty === "function") {
      for (const name of ["--p", "--v"]) {
        try {
          CSS.registerProperty({
            name,
            syntax: "<number>",
            inherits: false,
            initialValue: "0",
          });
        } catch {
          // Ignore if already registered across soft navigations
        }
      }
    }
    rootStyle.setProperty("--p", "0");
    rootStyle.setProperty("--v", "0");

    // lerp = 0.09 gives tactile weighted CrownOS-style smooth glide
    const lenis = new Lenis({
      autoRaf: false,
      lerp: 0.09,
      smoothWheel: true,
      anchors: true,
      respectReducedMotion: true,
    });
    activeLenis = lenis;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let skewTargets: HTMLElement[] = Array.from(
      document.querySelectorAll<HTMLElement>("[data-scroll-skew='true']")
    );
    let currentSkew = 0;

    // Delegated magnetic pull (up to 12px spring) for pill CTAs & interactive buttons
    interface MagEntry {
      el: HTMLElement;
      left: number;
      top: number;
      w: number;
      h: number;
      tx: number;
      ty: number;
      cx: number;
      cy: number;
      vx: number;
      vy: number;
      active: boolean;
    }
    const magEntries = new Map<HTMLElement, MagEntry>();

    const onMagEnter = (e: PointerEvent) => {
      if (motionQuery.matches || e.pointerType !== "mouse") return;
      const target = (e.target as HTMLElement | null)?.closest<HTMLElement>(
        ".lusion-pill, [data-magnetic='true']"
      );
      if (!target) return;
      const r = target.getBoundingClientRect();
      let entry = magEntries.get(target);
      if (!entry) {
        entry = {
          el: target,
          left: r.left,
          top: r.top,
          w: Math.max(1, r.width),
          h: Math.max(1, r.height),
          tx: 0,
          ty: 0,
          cx: 0,
          cy: 0,
          vx: 0,
          vy: 0,
          active: true,
        };
        magEntries.set(target, entry);
      } else {
        entry.left = r.left;
        entry.top = r.top;
        entry.w = Math.max(1, r.width);
        entry.h = Math.max(1, r.height);
        entry.active = true;
      }
    };

    const onMagMove = (e: PointerEvent) => {
      if (motionQuery.matches || e.pointerType !== "mouse") return;
      const target = (e.target as HTMLElement | null)?.closest<HTMLElement>(
        ".lusion-pill, [data-magnetic='true']"
      );
      for (const entry of magEntries.values()) {
        if (entry.el === target) {
          const nx = ((e.clientX - entry.left) / entry.w - 0.5) * 2;
          const ny = ((e.clientY - entry.top) / entry.h - 0.5) * 2;
          entry.tx = Math.max(-1, Math.min(1, nx)) * 12;
          entry.ty = Math.max(-1, Math.min(1, ny)) * 12;
          entry.active = true;
        } else {
          entry.tx = 0;
          entry.ty = 0;
        }
      }
    };

    const onMagLeave = () => {
      for (const entry of magEntries.values()) {
        entry.tx = 0;
        entry.ty = 0;
      }
    };

    window.addEventListener("pointerover", onMagEnter, { passive: true });
    window.addEventListener("pointermove", onMagMove, { passive: true });
    document.addEventListener("mouseleave", onMagLeave);

    let lastCssP = "";
    let lastCssV = "";

    const syncFromLenis = (instance: Lenis) => {
      mutableState.progress = instance.progress;
      mutableState.velocity = instance.velocity;
      mutableState.scroll = instance.scroll;
      mutableState.limit = instance.limit;
      mutableState.direction = instance.direction;

      const pStr = instance.progress.toFixed(5);
      const vStr = instance.velocity.toFixed(4);
      if (pStr !== lastCssP) {
        lastCssP = pStr;
        rootStyle.setProperty("--p", pStr);
      }
      if (vStr !== lastCssV) {
        lastCssV = vStr;
        rootStyle.setProperty("--v", vStr);
      }

      emitScrollState();
    };

    const unsubscribe = lenis.on("scroll", syncFromLenis);
    syncFromLenis(lenis);

    let rafId = 0;
    let prevTime = performance.now();
    let rescanTimer = 0;
    const raf = (time: number) => {
      const deltaMs = time - prevTime;
      prevTime = time;
      const dtSec = Math.min(0.05, Math.max(0.001, deltaMs / 1000));

      adaptiveQuality.recordFrame(deltaMs);
      lenis.raf(time);

      // Smoothly skew registered headings up to +/-2deg on scroll velocity (transform only)
      if (!motionQuery.matches) {
        if (time - rescanTimer > 1200) {
          rescanTimer = time;
          skewTargets = Array.from(
            document.querySelectorAll<HTMLElement>("[data-scroll-skew='true']")
          );
        }
        const targetSkew = Math.max(-2, Math.min(2, mutableState.velocity * 0.08));
        currentSkew += (targetSkew - currentSkew) * (1 - Math.exp(-10 * dtSec));
        if (Math.abs(currentSkew) < 0.004 && Math.abs(targetSkew) < 0.004) {
          if (currentSkew !== 0) {
            currentSkew = 0;
            for (const el of skewTargets) el.style.transform = "";
          }
        } else {
          const val = `skewY(${currentSkew.toFixed(3)}deg)`;
          for (const el of skewTargets) {
            el.style.transform = val;
          }
        }

        // Update magnetic springs
        for (const [el, entry] of magEntries) {
          if (!entry.active) continue;
          const ax = (entry.tx - entry.cx) * 240 - entry.vx * 20;
          const ay = (entry.ty - entry.cy) * 240 - entry.vy * 20;
          entry.vx += ax * dtSec;
          entry.vy += ay * dtSec;
          entry.cx += entry.vx * dtSec;
          entry.cy += entry.vy * dtSec;
          if (
            Math.abs(entry.tx - entry.cx) < 0.05 &&
            Math.abs(entry.ty - entry.cy) < 0.05 &&
            Math.abs(entry.vx) < 0.2 &&
            Math.abs(entry.vy) < 0.2
          ) {
            entry.cx = entry.tx;
            entry.cy = entry.ty;
            entry.active = entry.tx !== 0 || entry.ty !== 0;
            el.style.transform =
              entry.cx === 0 && entry.cy === 0
                ? ""
                : `translate3d(${entry.cx.toFixed(2)}px, ${entry.cy.toFixed(2)}px, 0)`;
          } else {
            el.style.transform = `translate3d(${entry.cx.toFixed(2)}px, ${entry.cy.toFixed(2)}px, 0)`;
          }
        }
      }

      for (const listener of frameListeners) {
        listener(time, dtSec);
      }

      rafId = window.requestAnimationFrame(raf);
    };
    rafId = window.requestAnimationFrame(raf);

    return () => {
      window.cancelAnimationFrame(rafId);
      unsubscribe();
      window.removeEventListener("pointerover", onMagEnter);
      window.removeEventListener("pointermove", onMagMove);
      document.removeEventListener("mouseleave", onMagLeave);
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

"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { scrollStore } from "@/components/SmoothScroll";

function subscribeDesktopMotion(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const pointerMq = window.matchMedia("(pointer: fine)");
  const motionMq = window.matchMedia("(prefers-reduced-motion: reduce)");
  pointerMq.addEventListener("change", callback);
  motionMq.addEventListener("change", callback);
  window.addEventListener("resize", callback, { passive: true });
  return () => {
    pointerMq.removeEventListener("change", callback);
    motionMq.removeEventListener("change", callback);
    window.removeEventListener("resize", callback);
  };
}

function getDesktopCursorEnabled(): boolean {
  if (typeof window === "undefined") return false;
  const finePointer = window.matchMedia("(pointer: fine)").matches;
  const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;
  return finePointer && !reducedMotion && window.innerWidth >= 812;
}

export function Cursor() {
  const enabled = useSyncExternalStore(
    subscribeDesktopMotion,
    getDesktopCursorEnabled,
    () => false
  );

  const dotRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const pillRef = useRef<HTMLDivElement | null>(null);
  const labelRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!enabled) return;

    const state = {
      targetX: -100,
      targetY: -100,
      dotX: -100,
      dotY: -100,
      ringX: -100,
      ringY: -100,
      vx: 0,
      vy: 0,
      scale: 1,
      targetScale: 1,
      vScale: 0,
      visible: false,
      settling: false,
      label: "",
      interactive: false,
    };

    const applyMode = (nextLabel: string, interactive: boolean) => {
      const ring = ringRef.current;
      const dot = dotRef.current;
      const pill = pillRef.current;
      const span = labelRef.current;
      if (!ring || !dot || !pill || !span) return;

      if (nextLabel !== state.label) {
        state.label = nextLabel;
        span.textContent = nextLabel;
      }
      state.interactive = interactive;

      if (nextLabel) {
        state.targetScale = 1;
        dot.style.opacity = "0";
        ring.style.opacity = "0";
        pill.style.opacity = state.visible ? "1" : "0";
      } else if (interactive) {
        state.targetScale = 1.95;
        dot.style.opacity = state.visible ? "1" : "0";
        ring.style.opacity = state.visible ? "1" : "0";
        pill.style.opacity = "0";
      } else {
        state.targetScale = 1;
        dot.style.opacity = state.visible ? "1" : "0";
        ring.style.opacity = state.visible ? "1" : "0";
        pill.style.opacity = "0";
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      state.targetX = e.clientX;
      state.targetY = e.clientY;
      state.settling = true;
      if (!state.visible) {
        state.visible = true;
        state.dotX = e.clientX;
        state.dotY = e.clientY;
        state.ringX = e.clientX;
        state.ringY = e.clientY;
      }

      const target = e.target as HTMLElement | null;
      const labelled = target?.closest<HTMLElement>("[data-cursor]");
      const labelText = labelled?.dataset.cursor?.trim() ?? "";
      const interactive = Boolean(
        target?.closest('a, button, [role="button"], input, summary, label')
      );
      applyMode(labelText, interactive);
    };

    const onPointerLeave = () => {
      state.visible = false;
      state.settling = false;
      if (dotRef.current) dotRef.current.style.opacity = "0";
      if (ringRef.current) ringRef.current.style.opacity = "0";
      if (pillRef.current) pillRef.current.style.opacity = "0";
    };

    const onPointerDown = () => {
      state.targetScale = state.label ? 0.92 : 0.78;
      state.settling = true;
    };

    const onPointerUp = () => {
      state.targetScale = state.label ? 1 : state.interactive ? 1.95 : 1;
      state.settling = true;
    };

    // Subscribes to the single Lenis rAF loop — zero extra requestAnimationFrame loops
    const unsubFrame = scrollStore.subscribeFrame((_now, dt) => {
      if (!state.visible || !state.settling) return;

      const dotEase = 1 - Math.exp(-32 * dt);
      state.dotX += (state.targetX - state.dotX) * dotEase;
      state.dotY += (state.targetY - state.dotY) * dotEase;

      const k = 260;
      const c = 26;
      const ax = (state.targetX - state.ringX) * k - state.vx * c;
      const ay = (state.targetY - state.ringY) * k - state.vy * c;
      state.vx += ax * dt;
      state.vy += ay * dt;
      state.ringX += state.vx * dt;
      state.ringY += state.vy * dt;

      const aScale = (state.targetScale - state.scale) * 280 - state.vScale * 24;
      state.vScale += aScale * dt;
      state.scale += state.vScale * dt;

      const dot = dotRef.current;
      const ring = ringRef.current;
      const pill = pillRef.current;
      if (dot) {
        dot.style.transform = `translate3d(${state.dotX.toFixed(1)}px, ${state.dotY.toFixed(1)}px, 0) translate(-50%, -50%)`;
      }
      if (ring) {
        ring.style.transform = `translate3d(${state.ringX.toFixed(1)}px, ${state.ringY.toFixed(1)}px, 0) translate(-50%, -50%) scale(${state.scale.toFixed(3)})`;
      }
      if (pill) {
        pill.style.transform = `translate3d(${state.ringX.toFixed(1)}px, ${state.ringY.toFixed(1)}px, 0) translate(-50%, -50%) scale(${state.scale.toFixed(3)})`;
      }

      if (
        Math.abs(state.targetX - state.ringX) < 0.15 &&
        Math.abs(state.targetY - state.ringY) < 0.15 &&
        Math.abs(state.vx) < 0.4 &&
        Math.abs(state.vy) < 0.4 &&
        Math.abs(state.targetScale - state.scale) < 0.005
      ) {
        state.settling = false;
      }
    });

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("mouseleave", onPointerLeave);
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("pointerup", onPointerUp, { passive: true });

    return () => {
      unsubFrame();
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("mouseleave", onPointerLeave);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [enabled]);

  if (!enabled) {
    return null;
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
    >
      <div
        ref={dotRef}
        style={{ opacity: 0 }}
        className="fixed left-0 top-0 h-2 w-2 rounded-full border border-white/70 bg-black/85 transition-opacity duration-150 will-change-transform"
      />

      <div
        ref={ringRef}
        style={{ opacity: 0 }}
        className="fixed left-0 top-0 h-8 w-8 rounded-full border border-black/45 bg-white/10 transition-opacity duration-150 will-change-transform"
      />

      <div
        ref={pillRef}
        style={{ opacity: 0 }}
        className="fixed left-0 top-0 flex h-8 items-center justify-center rounded-[100px] border border-[#1A2FFB] bg-[#1A2FFB] px-3.5 text-white transition-opacity duration-150 will-change-transform"
      >
        <span ref={labelRef} className="text-xs font-medium text-white" />
      </div>
    </div>
  );
}

export default Cursor;

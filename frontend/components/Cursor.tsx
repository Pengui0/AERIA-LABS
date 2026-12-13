"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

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
      label: "",
    };

    let rafId = 0;
    let lastTime = performance.now();

    const applyMode = (nextLabel: string, interactive: boolean) => {
      const ring = ringRef.current;
      const dot = dotRef.current;
      const span = labelRef.current;
      if (!ring || !dot || !span) return;

      if (nextLabel !== state.label) {
        state.label = nextLabel;
        span.textContent = nextLabel;
      }

      if (nextLabel) {
        ring.dataset.mode = "label";
        dot.style.opacity = "0";
        state.targetScale = 1;
      } else if (interactive) {
        ring.dataset.mode = "interactive";
        dot.style.opacity = state.visible ? "1" : "0";
        state.targetScale = 1.65;
      } else {
        ring.dataset.mode = "default";
        dot.style.opacity = state.visible ? "1" : "0";
        state.targetScale = 1;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      state.targetX = e.clientX;
      state.targetY = e.clientY;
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
      if (dotRef.current) dotRef.current.style.opacity = "0";
      if (ringRef.current) ringRef.current.style.opacity = "0";
    };

    const onPointerDown = () => {
      state.targetScale = state.label ? 0.92 : 0.78;
    };

    const onPointerUp = () => {
      state.targetScale = state.label ? 1 : 1.15;
    };

    const tick = (now: number) => {
      const dt = Math.min(0.033, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      // Dot tracks pointer with tight exponential smoothing
      const dotEase = 1 - Math.exp(-32 * dt);
      state.dotX += (state.targetX - state.dotX) * dotEase;
      state.dotY += (state.targetY - state.dotY) * dotEase;

      // Ring follows with second-order spring damping (stiffness k, damping c)
      const k = 260;
      const c = 26;
      const ax = (state.targetX - state.ringX) * k - state.vx * c;
      const ay = (state.targetY - state.ringY) * k - state.vy * c;
      state.vx += ax * dt;
      state.vy += ay * dt;
      state.ringX += state.vx * dt;
      state.ringY += state.vy * dt;

      // Scale spring
      const aScale = (state.targetScale - state.scale) * 280 - state.vScale * 24;
      state.vScale += aScale * dt;
      state.scale += state.vScale * dt;

      const dot = dotRef.current;
      const ring = ringRef.current;
      if (dot) {
        dot.style.transform = `translate3d(${state.dotX}px, ${state.dotY}px, 0) translate(-50%, -50%)`;
        if (!state.label) {
          dot.style.opacity = state.visible ? "1" : "0";
        }
      }
      if (ring) {
        ring.style.transform = `translate3d(${state.ringX}px, ${state.ringY}px, 0) translate(-50%, -50%) scale(${state.scale.toFixed(3)})`;
        ring.style.opacity = state.visible ? "1" : "0";
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("mouseleave", onPointerLeave);
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("pointerup", onPointerUp, { passive: true });

    return () => {
      window.cancelAnimationFrame(rafId);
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
        style={{ mixBlendMode: "difference", opacity: 0 }}
        className="fixed left-0 top-0 h-1.5 w-1.5 rounded-full bg-white will-change-transform"
      />

      <div
        ref={ringRef}
        data-mode="default"
        style={{ opacity: 0 }}
        className="fixed left-0 top-0 flex h-8 w-8 items-center justify-center rounded-[100px] border border-white/80 bg-transparent text-white mix-blend-difference transition-[width,height,background-color,border-color,padding] duration-200 ease-[cubic-bezier(0.35,0,0,1)] will-change-transform data-[mode=interactive]:border-white data-[mode=label]:h-8 data-[mode=label]:w-auto data-[mode=label]:border-[#1A2FFB] data-[mode=label]:bg-[#1A2FFB] data-[mode=label]:px-3.5 data-[mode=label]:mix-blend-normal"
      >
        <span
          ref={labelRef}
          className="text-xs font-medium text-white empty:hidden"
        />
      </div>
    </div>
  );
}

export default Cursor;

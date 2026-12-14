"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { ArrowUpRight } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { scrollStore } from "@/components/SmoothScroll";
import { adaptiveQuality } from "@/lib/adaptiveQuality";

const SEGMENTS = 8;
const NODES = SEGMENTS + 1;
const SEG_LEN = 10.5;
const CANVAS_W = 240;
const CANVAS_H = 195;
const ANCHOR_X = CANVAS_W * 0.5;
const ANCHOR_Y = 0;

const emptySubscribe = () => () => {};

function subscribeReducedMotion(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

function getReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function HangingTag() {
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotion,
    () => false
  );
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const boxRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tagRef = useRef<HTMLAnchorElement | null>(null);

  const verletRef = useRef({
    x: new Float32Array(NODES),
    y: new Float32Array(NODES),
    px: new Float32Array(NODES),
    py: new Float32Array(NODES),
    dragging: false,
    dragMoved: 0,
    dragClientX: 0,
    dragClientY: 0,
    boxLeft: 0,
    boxTop: 0,
    active: true,
    ptrLastX: 0,
    ptrLastY: 0,
    hasPtr: false,
  });

  useEffect(() => {
    const box = boxRef.current;
    const canvas = canvasRef.current;
    const tag = tagRef.current;
    if (!isClient || !box || !canvas || !tag || reducedMotion) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const v = verletRef.current;
    for (let i = 0; i < NODES; i++) {
      v.x[i] = ANCHOR_X;
      v.y[i] = ANCHOR_Y + i * SEG_LEN;
      v.px[i] = v.x[i] - (i === SEGMENTS ? 0.8 : 0);
      v.py[i] = v.y[i];
    }

    const measure = () => {
      const r = box.getBoundingClientRect();
      v.boxLeft = r.left;
      v.boxTop = r.top;
      const dpr = Math.min(adaptiveQuality.get().maxDpr, window.devicePixelRatio || 1);
      const cw = Math.round(CANVAS_W * dpr);
      const ch = Math.round(CANVAS_H * dpr);
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      v.active = true;
    };
    measure();

    const ro = new ResizeObserver(measure);
    ro.observe(box);
    const unsubQ = adaptiveQuality.subscribe(measure);

    const onGlobalPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const lx = e.clientX - v.boxLeft;
      const ly = e.clientY - v.boxTop;

      if (v.dragging) {
        const dx = e.clientX - v.dragClientX;
        const dy = e.clientY - v.dragClientY;
        v.dragMoved += Math.hypot(dx, dy);
        v.dragClientX = e.clientX;
        v.dragClientY = e.clientY;
        v.x[SEGMENTS] = Math.max(20, Math.min(CANVAS_W - 20, lx));
        v.y[SEGMENTS] = Math.max(28, Math.min(CANVAS_H - 34, ly));
        v.px[SEGMENTS] = v.x[SEGMENTS];
        v.py[SEGMENTS] = v.y[SEGMENTS];
        v.active = true;
        return;
      }

      if (lx < -20 || lx > CANVAS_W + 20 || ly < 0 || ly > CANVAS_H) {
        v.hasPtr = false;
        return;
      }

      if (!v.hasPtr) {
        v.hasPtr = true;
        v.ptrLastX = lx;
        v.ptrLastY = ly;
        return;
      }

      const pvx = Math.max(-18, Math.min(18, lx - v.ptrLastX));
      const pvy = Math.max(-18, Math.min(18, ly - v.ptrLastY));
      v.ptrLastX = lx;
      v.ptrLastY = ly;

      // Passing pointer sweeps rope nodes cleanly aside
      for (let i = 1; i < NODES; i++) {
        const dist = Math.hypot(v.x[i] - lx, v.y[i] - ly);
        if (dist < 42) {
          const factor = (1 - dist / 42) * 0.42;
          v.px[i] -= pvx * factor;
          v.py[i] -= pvy * factor;
          v.active = true;
        }
      }
    };

    const onGlobalPointerUp = () => {
      if (v.dragging) {
        v.dragging = false;
        v.active = true;
      }
    };

    window.addEventListener("pointermove", onGlobalPointerMove, { passive: true });
    window.addEventListener("pointerup", onGlobalPointerUp, { passive: true });

    const unsubScroll = scrollStore.subscribe((s) => {
      if (Math.abs(s.velocity) > 0.15) {
        v.px[SEGMENTS] += Math.max(-0.5, Math.min(0.5, s.velocity * 0.02));
        v.active = true;
      }
    });

    const unsubFrame = scrollStore.subscribeFrame((_now, dt) => {
      if (!v.active || document.hidden) return;

      const gravity = 1100 * dt * dt;
      const damp = 0.986;

      for (let i = 1; i < NODES; i++) {
        if (v.dragging && i === SEGMENTS) continue;
        const nx = v.x[i] + (v.x[i] - v.px[i]) * damp;
        const ny = v.y[i] + (v.y[i] - v.py[i]) * damp + gravity;
        v.px[i] = v.x[i];
        v.py[i] = v.y[i];
        v.x[i] = nx;
        v.y[i] = ny;
      }

      // Distance constraints (5 solver passes)
      for (let iter = 0; iter < 5; iter++) {
        v.x[0] = ANCHOR_X;
        v.y[0] = ANCHOR_Y;
        for (let i = 0; i < SEGMENTS; i++) {
          const dx = v.x[i + 1] - v.x[i];
          const dy = v.y[i + 1] - v.y[i];
          const d = Math.hypot(dx, dy) || 0.001;
          const diff = (d - SEG_LEN) / d;

          if (i === 0) {
            v.x[i + 1] -= dx * diff;
            v.y[i + 1] -= dy * diff;
          } else if (v.dragging && i + 1 === SEGMENTS) {
            v.x[i] += dx * diff;
            v.y[i] += dy * diff;
          } else {
            v.x[i] += dx * diff * 0.5;
            v.y[i] += dy * diff * 0.5;
            v.x[i + 1] -= dx * diff * 0.5;
            v.y[i + 1] -= dy * diff * 0.5;
          }
        }
      }

      // Draw rope on small 2D canvas overlay
      ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
      ctx.beginPath();
      ctx.moveTo(v.x[0], v.y[0]);
      for (let i = 1; i < NODES; i++) {
        ctx.lineTo(v.x[i], v.y[i]);
      }
      ctx.strokeStyle = "rgba(180, 186, 210, 0.78)";
      ctx.lineWidth = 1.6;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.stroke();

      // Eyelet knot dot at tag attach
      const endX = v.x[SEGMENTS];
      const endY = v.y[SEGMENTS];
      ctx.beginPath();
      ctx.arc(endX, endY, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = "#F5A623";
      ctx.fill();

      // Rotate & translate hanging tag strictly via transform
      const dxTip = endX - v.x[SEGMENTS - 2];
      const dyTip = endY - v.y[SEGMENTS - 2];
      const angleRad = Math.atan2(dxTip, Math.max(1, dyTip)) * -0.65;
      tag.style.transform = `translate3d(${endX.toFixed(1)}px, ${endY.toFixed(
        1
      )}px, 0) translate(-50%, 0) rotate(${angleRad.toFixed(4)}rad)`;

      // Check kinetic energy to settle & pause solver cleanly
      let energy = 0;
      for (let i = 1; i < NODES; i++) {
        energy += Math.abs(v.x[i] - v.px[i]) + Math.abs(v.y[i] - v.py[i]);
      }
      if (!v.dragging && energy < 0.04) {
        v.active = false;
      }
    });

    return () => {
      ro.disconnect();
      unsubQ();
      unsubScroll();
      unsubFrame();
      window.removeEventListener("pointermove", onGlobalPointerMove);
      window.removeEventListener("pointerup", onGlobalPointerUp);
    };
  }, [isClient, reducedMotion]);

  if (!isClient) return null;

  if (reducedMotion) {
    return (
      <div className="fixed top-3.5 right-[max(calc(5vw+168px),250px)] z-40 hidden min-[640px]:block">
        <a
          href={BRAND.primaryCta.href}
          className="inline-flex h-9 items-center gap-1.5 rounded-[100px] border border-white/20 bg-[#F5A623] px-4 text-xs font-medium text-[#07080C]"
        >
          <span>{BRAND.primaryCta.label}</span>
          <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
        </a>
      </div>
    );
  }

  return (
    <div
      ref={boxRef}
      style={{ width: CANVAS_W, height: CANVAS_H }}
      className="pointer-events-none fixed top-0 right-[max(calc(5vw+84px),206px)] z-40 hidden min-[640px]:block"
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        style={{ width: CANVAS_W, height: CANVAS_H }}
        className="pointer-events-none block"
      />
      <a
        ref={tagRef}
        href={BRAND.primaryCta.href}
        data-cursor="Pull"
        onPointerDown={(e) => {
          const v = verletRef.current;
          v.dragging = true;
          v.dragMoved = 0;
          v.dragClientX = e.clientX;
          v.dragClientY = e.clientY;
          v.active = true;
        }}
        onClick={(e) => {
          if (verletRef.current.dragMoved > 6) {
            e.preventDefault();
          }
        }}
        style={{
          transformOrigin: "50% 0%",
          transform: `translate3d(${ANCHOR_X}px, ${
            SEGMENTS * SEG_LEN
          }px, 0) translate(-50%, 0)`,
        }}
        className="pointer-events-auto absolute top-0 left-0 inline-flex h-9 items-center gap-1.5 rounded-[100px] border border-black/15 bg-[#F5A623] px-4 text-xs font-medium text-[#07080C] shadow-[0_8px_20px_rgba(0,0,0,0.22)] select-none will-change-transform hover:bg-[#ffba42]"
      >
        <span className="whitespace-nowrap">{BRAND.primaryCta.label}</span>
        <ArrowUpRight className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
      </a>
    </div>
  );
}

export default HangingTag;

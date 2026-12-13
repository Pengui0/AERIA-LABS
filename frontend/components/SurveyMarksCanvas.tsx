"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { scrollStore } from "@/components/SmoothScroll";
import { adaptiveQuality } from "@/lib/adaptiveQuality";

interface SurveyBody {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  vAngle: number;
  size: number;
  floorY: number;
  darkSurface: boolean;
  settled: boolean;
}

const MAX_BODIES = 40;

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

export function SurveyMarksCanvas() {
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

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!isClient || !canvas || reducedMotion) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const bodies: SurveyBody[] = [];
    let viewW = window.innerWidth;
    let viewH = window.innerHeight;
    let needsDraw = false;

    const resize = () => {
      viewW = window.innerWidth;
      viewH = window.innerHeight;
      const dpr = Math.min(adaptiveQuality.get().maxDpr, window.devicePixelRatio || 1);
      const cw = Math.max(1, Math.round(viewW * dpr));
      const ch = Math.max(1, Math.round(viewH * dpr));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        needsDraw = true;
      }
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(document.documentElement);
    const unsubQ = adaptiveQuality.subscribe(resize);

    const resolveSectionFloor = (clientX: number, clientY: number) => {
      const target = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
      const sec = target?.closest<HTMLElement>("section, footer");
      let floorY = viewH - 18;
      let darkSurface = false;
      if (sec) {
        const sr = sec.getBoundingClientRect();
        floorY = Math.min(viewH - 14, Math.max(clientY + 24, sr.bottom - 14));
        const id = sec.id || "";
        darkSurface =
          id === "capabilities-transition" ||
          id === "features" ||
          sec.className.includes("bg-[#07080C]");
      }
      return { floorY, darkSurface };
    };

    const onDblClick = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, a, button")) return;

      const { floorY, darkSurface } = resolveSectionFloor(e.clientX, e.clientY);
      const count = 3;
      for (let i = 0; i < count; i++) {
        if (bodies.length >= MAX_BODIES) {
          bodies.shift();
        }
        bodies.push({
          x: e.clientX + (i - 1) * 14,
          y: e.clientY + (i === 1 ? -6 : 4),
          vx: (i - 1) * 110 + (Math.random() - 0.5) * 60,
          vy: -120 - Math.random() * 140,
          angle: Math.random() * Math.PI,
          vAngle: (Math.random() - 0.5) * 8,
          size: i === 1 ? 13 : 9,
          floorY,
          darkSurface,
          settled: false,
        });
      }
      needsDraw = true;
    };

    window.addEventListener("dblclick", onDblClick, { passive: true });

    const unsubFrame = scrollStore.subscribeFrame((_now, dt) => {
      if (!needsDraw || document.hidden || bodies.length === 0) return;

      const gravity = 1480;
      let anyMoving = false;

      ctx.clearRect(0, 0, viewW, viewH);

      for (const b of bodies) {
        if (!b.settled) {
          b.vy += gravity * dt;
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.angle += b.vAngle * dt;

          if (b.x < 12) {
            b.x = 12;
            b.vx = Math.abs(b.vx) * 0.6;
          } else if (b.x > viewW - 12) {
            b.x = viewW - 12;
            b.vx = -Math.abs(b.vx) * 0.6;
          }

          if (b.y >= b.floorY) {
            b.y = b.floorY;
            if (Math.abs(b.vy) < 42) {
              b.vy = 0;
              b.vx *= 0.85;
              b.vAngle *= 0.7;
              if (Math.abs(b.vx) < 8) {
                b.vx = 0;
                b.vAngle = 0;
                b.settled = true;
              }
            } else {
              b.vy = -Math.abs(b.vy) * 0.54;
              b.vx *= 0.86;
              b.vAngle *= 0.78;
            }
          }

          if (!b.settled) anyMoving = true;
        }

        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.angle);
        ctx.strokeStyle = b.darkSurface
          ? "rgba(245, 166, 35, 0.85)"
          : "rgba(26, 47, 251, 0.85)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-b.size * 0.5, 0);
        ctx.lineTo(b.size * 0.5, 0);
        ctx.moveTo(0, -b.size * 0.5);
        ctx.lineTo(0, b.size * 0.5);
        ctx.stroke();
        ctx.restore();
      }

      if (!anyMoving) {
        needsDraw = false;
      }
    });

    return () => {
      ro.disconnect();
      unsubQ();
      unsubFrame();
      window.removeEventListener("dblclick", onDblClick);
    };
  }, [isClient, reducedMotion]);

  if (!isClient || reducedMotion) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-30 h-screen w-screen"
    />
  );
}

export default SurveyMarksCanvas;

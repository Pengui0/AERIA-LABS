"use client";

import { useEffect, useRef } from "react";
import { scrollStore } from "@/components/SmoothScroll";
import { clamp01 } from "@/lib/sequence";

export const PROGRESSION_FRAME_COUNT = 20;

export function getSequenceFrameUrl(
  basePath: string,
  frameCount: number,
  index: number
): string {
  const clamped = Math.max(
    0,
    Math.min(frameCount - 1, Math.round(index))
  );
  const num = String(clamped + 1).padStart(3, "0");
  return `${basePath}/frame_${num}.webp`;
}

export function getProgressionFrameUrl(index: number): string {
  return getSequenceFrameUrl("/progression", PROGRESSION_FRAME_COUNT, index);
}

function drawFittedBitmap(
  ctx: CanvasRenderingContext2D,
  bmp: ImageBitmap,
  canvasW: number,
  canvasH: number,
  alpha: number,
  fit: "cover" | "contain"
): void {
  const imgAspect = bmp.width / Math.max(1, bmp.height);
  const boxAspect = canvasW / Math.max(1, canvasH);

  let drawW = canvasW;
  let drawH = canvasH;
  let offsetX = 0;
  let offsetY = 0;

  if (fit === "contain") {
    if (boxAspect > imgAspect) {
      drawH = canvasH;
      drawW = canvasH * imgAspect;
      offsetX = (canvasW - drawW) * 0.5;
    } else {
      drawW = canvasW;
      drawH = canvasW / imgAspect;
      offsetY = (canvasH - drawH) * 0.5;
    }
  } else if (boxAspect > imgAspect) {
    drawW = canvasW;
    drawH = canvasW / imgAspect;
    offsetY = (canvasH - drawH) * 0.5;
  } else {
    drawH = canvasH;
    drawW = canvasH * imgAspect;
    offsetX = (canvasW - drawW) * 0.5;
  }

  ctx.globalAlpha = alpha;
  ctx.drawImage(bmp, offsetX, offsetY, drawW, drawH);
}

export interface RoomProgressionProps {
  readonly targetProgressRef: React.RefObject<number>;
  readonly className?: string;
  readonly basePath?: string;
  readonly frameCount?: number;
  readonly fit?: "cover" | "contain";
  readonly transparent?: boolean;
  readonly ariaLabel?: string;
}

export function RoomProgression({
  targetProgressRef,
  className = "",
  basePath = "/progression",
  frameCount = PROGRESSION_FRAME_COUNT,
  fit = "cover",
  transparent = false,
  ariaLabel = "Room progression from empty flat scan to furniture layout, clearance check, and contractor estimate",
}: RoomProgressionProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const posterRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    const ctx = canvas.getContext("2d", { alpha: transparent });
    if (!ctx) return;

    const controller = new AbortController();
    const { signal } = controller;
    const bitmaps: Array<ImageBitmap | null> = new Array(frameCount).fill(null);

    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reducedMotion = mediaQuery.matches;
    let currentProgress = clamp01(targetProgressRef.current ?? 0);
    let lastDrawnFloat = -1;
    let canvasCssW = 1280;
    let canvasCssH = 720;
    let rafId = 0;
    let lastTickTime = 0;
    let dirty = true;

    const resizeCanvas = () => {
      const rect = wrap.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvasCssW = Math.max(1, Math.round(rect.width * dpr));
      canvasCssH = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== canvasCssW || canvas.height !== canvasCssH) {
        canvas.width = canvasCssW;
        canvas.height = canvasCssH;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        lastDrawnFloat = -1;
        dirty = true;
      }
    };

    const drawFrameAt = (floatIdx: number) => {
      const lo = Math.floor(floatIdx);
      const hi = Math.min(frameCount - 1, Math.ceil(floatIdx));
      const rawFrac = floatIdx - lo;
      // Smoothstep optical crossfade keeps transitions fluid between keyframes
      const smoothFrac = rawFrac * rawFrac * (3 - 2 * rawFrac);

      const loBmp = bitmaps[lo] ?? bitmaps.find((b) => b !== null) ?? null;
      if (!loBmp) return;

      if (posterRef.current && posterRef.current.style.opacity !== "0") {
        posterRef.current.style.opacity = "0";
      }

      ctx.clearRect(0, 0, canvasCssW, canvasCssH);
      drawFittedBitmap(ctx, loBmp, canvasCssW, canvasCssH, 1, fit);

      const hiBmp = hi !== lo ? bitmaps[hi] : null;
      if (hiBmp && smoothFrac > 0.002) {
        drawFittedBitmap(ctx, hiBmp, canvasCssW, canvasCssH, smoothFrac, fit);
      }
      ctx.globalAlpha = 1;
      lastDrawnFloat = floatIdx;
    };

    const scheduleTick = () => {
      if (rafId !== 0 || document.hidden || signal.aborted) return;
      lastTickTime = performance.now();
      rafId = window.requestAnimationFrame(tick);
    };

    const tick = (now: number) => {
      rafId = 0;
      if (signal.aborted || document.hidden) return;

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTickTime) / 1000));
      lastTickTime = now;

      const target = clamp01(targetProgressRef.current ?? 0);
      if (reducedMotion) {
        currentProgress = target;
      } else {
        const ease = 1 - Math.exp(-10 * dt);
        currentProgress += (target - currentProgress) * ease;
        if (Math.abs(target - currentProgress) < 0.0003) {
          currentProgress = target;
        }
      }

      const floatIdx = currentProgress * (frameCount - 1);
      if (dirty || Math.abs(floatIdx - lastDrawnFloat) > 0.001) {
        dirty = false;
        drawFrameAt(floatIdx);
      }

      if (!reducedMotion && Math.abs(target - currentProgress) > 0.0004) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    resizeCanvas();

    const resizeObs = new ResizeObserver(() => {
      resizeCanvas();
      scheduleTick();
    });
    resizeObs.observe(wrap);

    const onMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      dirty = true;
      scheduleTick();
    };
    mediaQuery.addEventListener("change", onMotionChange);

    const onVisibility = () => {
      if (document.hidden) {
        if (rafId !== 0) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else {
        dirty = true;
        scheduleTick();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    const unsubScroll = scrollStore.subscribe(() => {
      scheduleTick();
    });

    // Wake periodically on prop updates from manual tab clicks
    const wakeHandler = () => {
      dirty = true;
      scheduleTick();
    };
    wrap.addEventListener("progression-wake", wakeHandler);

    // Preload all 20 frames smoothly in parallel into GPU-ready ImageBitmaps
    const loadFrames = async () => {
      const CONCURRENCY = 6;
      let cursor = 0;

      const worker = async () => {
        while (cursor < frameCount && !signal.aborted) {
          const idx = cursor++;
          try {
            const res = await fetch(
              getSequenceFrameUrl(basePath, frameCount, idx),
              { signal }
            );
            if (!res.ok || signal.aborted) continue;
            const blob = await res.blob();
            if (signal.aborted) continue;
            const bmp = await createImageBitmap(blob);
            if (signal.aborted) {
              bmp.close();
              return;
            }
            bitmaps[idx] = bmp;
            dirty = true;
            scheduleTick();
          } catch {
            // Keep smooth fallback cleanly if a frame is aborted
          }
        }
      };

      await Promise.all(
        Array.from({ length: CONCURRENCY }, () => worker())
      );
    };

    void loadFrames();

    return () => {
      controller.abort();
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
      }
      resizeObs.disconnect();
      unsubScroll();
      mediaQuery.removeEventListener("change", onMotionChange);
      document.removeEventListener("visibilitychange", onVisibility);
      wrap.removeEventListener("progression-wake", wakeHandler);
      for (let i = 0; i < bitmaps.length; i++) {
        bitmaps[i]?.close();
        bitmaps[i] = null;
      }
    };
  }, [targetProgressRef, basePath, frameCount, fit, transparent]);

  const posterUrl = getSequenceFrameUrl(basePath, frameCount, 0);

  return (
    <div
      ref={wrapRef}
      data-progression-root="true"
      aria-label={ariaLabel}
      className={`relative h-full w-full overflow-hidden ${
        transparent ? "bg-transparent" : "bg-[#07080C]"
      } ${className}`}
    >
      {/* Instant initial frame poster before ImageBitmap hydration completes */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={posterRef}
        src={posterUrl}
        alt={ariaLabel}
        className={`pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-300 ${
          fit === "contain" ? "object-contain" : "object-cover"
        }`}
      />
      <canvas
        ref={canvasRef}
        className="relative z-[1] block h-full w-full will-change-transform"
      />
    </div>
  );
}

export default RoomProgression;

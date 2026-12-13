"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
} from "react";
import { FALLBACK_BG, FRAME_COUNT, getFrameUrl } from "@/lib/sequence";

export interface FrameCanvasHandle {
  renderFrame: (
    floatFramePos: number,
    scaleFactor?: number,
    offsetYRatio?: number
  ) => void;
}

export interface FrameCanvasProps {
  readonly className?: string;
  readonly onProgress?: (loaded: number, total: number) => void;
  readonly onReady?: () => void;
}

function sampleCornerBgColor(bitmap: ImageBitmap): string {
  try {
    const offscreen = document.createElement("canvas");
    offscreen.width = 16;
    offscreen.height = 16;
    const ctx = offscreen.getContext("2d", { willReadFrequently: true });
    if (!ctx) return FALLBACK_BG;
    ctx.drawImage(bitmap, 0, 0);
    const [r, g, b, a] = ctx.getImageData(4, 4, 1, 1).data;
    if (a === 0) return FALLBACK_BG;
    return `rgb(${r}, ${g}, ${b})`;
  } catch {
    return FALLBACK_BG;
  }
}

async function decodeBitmap(
  url: string,
  signal: AbortSignal
): Promise<ImageBitmap | null> {
  try {
    const response = await fetch(url, { signal });
    if (!response.ok) return null;
    const blob = await response.blob();
    if (signal.aborted) return null;
    if (typeof createImageBitmap === "function") {
      return await createImageBitmap(blob);
    }
    return null;
  } catch {
    return null;
  }
}

export const FrameCanvas = forwardRef<FrameCanvasHandle, FrameCanvasProps>(
  function FrameCanvas({ className, onProgress, onReady }, ref) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const bitmapsRef = useRef<(ImageBitmap | null)[]>(
      Array.from({ length: FRAME_COUNT }, () => null)
    );
    const sizeRef = useRef({ width: 0, height: 0 });
    const latestDrawRef = useRef({ pos: 0, scale: 1, offsetY: 0 });
    const lastRenderKeyRef = useRef("");

    const syncCanvasSize = useCallback(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(rect.width * dpr);
      const targetH = Math.round(rect.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      sizeRef.current.width = targetW;
      sizeRef.current.height = targetH;
      lastRenderKeyRef.current = "";
    }, []);

    const drawToCanvas = useCallback(
      (floatFramePos: number, scaleFactor = 1, offsetYRatio = 0) => {
        latestDrawRef.current = {
          pos: floatFramePos,
          scale: scaleFactor,
          offsetY: offsetYRatio,
        };

        const canvas = canvasRef.current;
        if (!canvas) return;
        if (sizeRef.current.width === 0 || sizeRef.current.height === 0) {
          syncCanvasSize();
        }
        const targetW = sizeRef.current.width;
        const targetH = sizeRef.current.height;
        if (targetW <= 0 || targetH <= 0) return;

        const clamped = Math.max(0, Math.min(FRAME_COUNT - 1, floatFramePos));
        const lo = Math.floor(clamped);
        const hi = Math.min(FRAME_COUNT - 1, Math.ceil(clamped));
        const frac = clamped - lo;

        const loBitmap = bitmapsRef.current[lo];
        if (!loBitmap) return;
        const hiBitmap = hi !== lo ? bitmapsRef.current[hi] : null;

        const renderKey = `${targetW}x${targetH}:${clamped.toFixed(4)}:${scaleFactor.toFixed(4)}:${offsetYRatio.toFixed(4)}`;
        if (lastRenderKeyRef.current === renderKey) return;

        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        ctx.clearRect(0, 0, targetW, targetH);

        const srcW = loBitmap.width;
        const srcH = loBitmap.height;
        if (srcW <= 0 || srcH <= 0) return;

        const containScale =
          Math.min(targetW / srcW, targetH / srcH) * scaleFactor;
        const drawW = srcW * containScale;
        const drawH = srcH * containScale;
        const dx = (targetW - drawW) / 2;
        const dy = (targetH - drawH) / 2 + targetH * offsetYRatio;

        ctx.globalAlpha = 1;
        ctx.drawImage(loBitmap, dx, dy, drawW, drawH);

        if (hiBitmap && frac > 0.002) {
          ctx.globalAlpha = frac;
          ctx.drawImage(hiBitmap, dx, dy, drawW, drawH);
          ctx.globalAlpha = 1;
        }

        lastRenderKeyRef.current = renderKey;
      },
      [syncCanvasSize]
    );

    useImperativeHandle(
      ref,
      () => ({
        renderFrame: drawToCanvas,
      }),
      [drawToCanvas]
    );

    useEffect(() => {
      syncCanvasSize();
      const handleResize = () => {
        syncCanvasSize();
        const s = latestDrawRef.current;
        drawToCanvas(s.pos, s.scale, s.offsetY);
      };
      window.addEventListener("resize", handleResize, { passive: true });
      return () => window.removeEventListener("resize", handleResize);
    }, [drawToCanvas, syncCanvasSize]);

    useEffect(() => {
      const controller = new AbortController();
      const { signal } = controller;
      const bitmaps = bitmapsRef.current;
      let loaded = 0;

      const preloadAll = async () => {
        // Load frame 1 immediately for --bg sampling and instant first draw.
        const first = await decodeBitmap(getFrameUrl(0), signal);
        if (signal.aborted) {
          first?.close();
          return;
        }
        if (first) {
          bitmaps[0] = first;
          loaded += 1;
          document.documentElement.style.setProperty(
            "--bg",
            sampleCornerBgColor(first)
          );
          onProgress?.(loaded, FRAME_COUNT);
          const s = latestDrawRef.current;
          drawToCanvas(s.pos, s.scale, s.offsetY);
        }

        // Preload ALL remaining frames eagerly as ImageBitmaps before unpinning.
        const indices = Array.from({ length: FRAME_COUNT - 1 }, (_, i) => i + 1);
        await Promise.all(
          indices.map(async (idx) => {
            const bitmap = await decodeBitmap(getFrameUrl(idx), signal);
            if (signal.aborted) {
              bitmap?.close();
              return;
            }
            if (bitmap) {
              bitmaps[idx] = bitmap;
            }
            loaded += 1;
            onProgress?.(loaded, FRAME_COUNT);
          })
        );

        if (!signal.aborted) {
          const s = latestDrawRef.current;
          drawToCanvas(s.pos, s.scale, s.offsetY);
          onReady?.();
        }
      };

      preloadAll();

      return () => {
        controller.abort();
        for (let i = 0; i < bitmaps.length; i++) {
          bitmaps[i]?.close();
          bitmaps[i] = null;
        }
      };
    }, [drawToCanvas, onProgress, onReady]);

    return (
      <div
        className={className ?? "relative h-full w-full overflow-hidden"}
        style={{ backgroundColor: "var(--bg)" }}
      >
        <canvas
          ref={canvasRef}
          role="img"
          aria-label="Interactive apartment layer sequence showing furniture, walls, electrical and plumbing, and floor slab"
          style={{ willChange: "transform" }}
          className="block h-full w-full"
        />
      </div>
    );
  }
);

export default FrameCanvas;

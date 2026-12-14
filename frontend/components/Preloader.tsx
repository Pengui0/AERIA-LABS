"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { animate, cubicBezier } from "animejs";
import { BrandMark } from "@/components/BrandMark";
import { BRAND } from "@/lib/brand";
import { scrollStore } from "@/components/SmoothScroll";

const LAYER_ASSETS = [
  "/images/hero.webp",
  ...Array.from({ length: 20 }, (_, i) => {
    const num = String(i + 1).padStart(3, "0");
    return `/progression/frame_${num}.webp`;
  }),
  "/frames/frame_001.webp",
  "/frames/frame_015.webp",
  "/frames/frame_030.webp",
];

const FIRST_LOAD_BUDGET_BYTES = 12 * 1024 * 1024;
const FAILSAFE_TIMEOUT_MS = 3500;

const emptySubscribe = () => () => {};

function subscribeReducedMotion(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
}

function getReducedMotionSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function Preloader() {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    () => false
  );

  const [dismissed, setDismissed] = useState(false);

  const overlayRef = useRef<HTMLDivElement | null>(null);
  const countRef = useRef<HTMLSpanElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isClient || dismissed) return;

    if (reducedMotion) {
      const id = window.setTimeout(() => setDismissed(true), 50);
      return () => window.clearTimeout(id);
    }

    scrollStore.stop();

    const controller = new AbortController();
    const isMobile = window.innerWidth < 768;
    const urls = isMobile
      ? [
          LAYER_ASSETS[0],
          LAYER_ASSETS[1],
          LAYER_ASSETS[6],
          LAYER_ASSETS[11],
          LAYER_ASSETS[16],
          LAYER_ASSETS[20],
          LAYER_ASSETS[21],
          LAYER_ASSETS[23],
        ]
      : [...LAYER_ASSETS];
    const totalTasks = urls.length + 1;

    let completedTasks = 0;
    let totalBytes = 0;
    let targetPercent = 0;
    let displayedPercent = 0;
    let exiting = false;

    const updateTarget = () => {
      targetPercent = Math.min(
        100,
        Math.round((completedTasks / Math.max(1, totalTasks)) * 100)
      );
    };

    const startExit = () => {
      if (exiting) return;
      exiting = true;
      targetPercent = 100;
      window.dispatchEvent(new Event("aeria-preloader-exit"));

      const overlay = overlayRef.current;
      if (!overlay) {
        scrollStore.start();
        setDismissed(true);
        return;
      }

      animate(overlay, {
        translateY: ["0%", "-100%"],
        opacity: [1, 0],
        duration: 640,
        ease: cubicBezier(0.16, 1, 0.3, 1),
        onComplete: () => {
          scrollStore.start();
          setDismissed(true);
        },
      });
    };

    const unsubFrame = scrollStore.subscribeFrame(() => {
      if (exiting) return;
      displayedPercent += (targetPercent - displayedPercent) * 0.18;
      if (Math.abs(targetPercent - displayedPercent) < 0.35) {
        displayedPercent = targetPercent;
      }

      const rounded = Math.min(100, Math.round(displayedPercent));
      if (countRef.current) {
        countRef.current.textContent = String(rounded);
      }
      if (barRef.current) {
        barRef.current.style.transform = `scaleX(${rounded / 100})`;
      }

      if (rounded >= 100 && completedTasks >= totalTasks) {
        startExit();
      }
    });

    document.fonts.ready
      .catch(() => undefined)
      .finally(() => {
        completedTasks += 1;
        updateTarget();
      });

    const loadAssets = async () => {
      const CONCURRENCY = 5;
      let cursor = 0;

      const worker = async () => {
        while (cursor < urls.length && !controller.signal.aborted) {
          const url = urls[cursor++];
          if (totalBytes >= FIRST_LOAD_BUDGET_BYTES) {
            completedTasks += 1;
            updateTarget();
            continue;
          }
          try {
            const res = await fetch(url, { signal: controller.signal });
            if (res.ok) {
              const buf = await res.arrayBuffer();
              totalBytes += buf.byteLength;
            }
          } catch {
            // Missing or aborted asset still advances loader cleanly
          } finally {
            completedTasks += 1;
            updateTarget();
          }
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(CONCURRENCY, urls.length) }, () =>
          worker()
        )
      );
    };

    void loadAssets();

    const failsafe = window.setTimeout(() => {
      completedTasks = totalTasks;
      targetPercent = 100;
      startExit();
    }, FAILSAFE_TIMEOUT_MS);

    return () => {
      controller.abort();
      window.clearTimeout(failsafe);
      unsubFrame();
      scrollStore.start();
    };
  }, [dismissed, isClient, reducedMotion]);

  if (!isClient || dismissed) {
    return null;
  }

  return (
    <div
      ref={overlayRef}
      role="status"
      aria-live="polite"
      aria-label={`Loading ${BRAND.name}`}
      className="fixed inset-0 z-50 flex flex-col justify-between bg-[#07080C] px-[25px] py-8 text-[#F0F1FA] will-change-transform min-[812px]:px-[max(5vw,40px)] min-[812px]:py-12"
    >
      <div className="flex items-center justify-between text-sm font-medium text-white/70">
        <span className="inline-flex items-center gap-2.5">
          <BrandMark className="h-5 w-5" />
          <span>{BRAND.name}</span>
        </span>
        <span aria-hidden="true">+</span>
      </div>

      <div className="flex flex-col gap-6">
        <div className="flex items-end justify-between gap-6">
          <p className="max-w-xs text-sm text-white/60">
            Preparing interactive workspace
          </p>
          <span
            ref={countRef}
            className="font-medium tabular-nums text-[clamp(4rem,13vw,11rem)] leading-[1.05] tracking-[-0.02em] text-[#F0F1FA]"
          >
            0
          </span>
        </div>

        <div className="h-[2px] w-full overflow-hidden bg-white/10">
          <div
            ref={barRef}
            style={{ transform: "scaleX(0)" }}
            className="h-full w-full origin-left bg-[#1A2FFB]"
          />
        </div>
      </div>
    </div>
  );
}

export default Preloader;

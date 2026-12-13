"use client";

import { useEffect, useRef, type ElementType, type ReactNode } from "react";
import {
  computeScrubReveal,
  computeWordMaskShift,
  elementViewportProgress,
} from "@/lib/motion";

export interface ScrollHeadingProps {
  readonly text: string;
  readonly as?: "h1" | "h2" | "h3";
  readonly className?: string;
  readonly wordClassName?: string;
  readonly startVh?: number;
  readonly endVh?: number;
}

export function ScrollHeading({
  text,
  as = "h2",
  className = "",
  wordClassName = "",
  startVh = 0.92,
  endVh = 0.64,
}: ScrollHeadingProps) {
  const headingRef = useRef<HTMLElement | null>(null);
  const wordRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const words = text.split(" ");

  useEffect(() => {
    const el = headingRef.current;
    if (!el) return;

    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduced = mediaQuery.matches;
    let rafId = 0;

    const apply = () => {
      rafId = 0;
      const p = elementViewportProgress(el, startVh, endVh);
      words.forEach((_, idx) => {
        const span = wordRefs.current[idx];
        if (!span) return;
        const { opacity, translatePercent } = computeWordMaskShift(
          p,
          idx,
          words.length,
          reduced
        );
        span.style.opacity = opacity.toFixed(3);
        span.style.transform = `translate3d(0, ${translatePercent.toFixed(2)}%, 0)`;
      });
    };

    const schedule = () => {
      if (!rafId) rafId = window.requestAnimationFrame(apply);
    };

    const onMotionChange = (e: MediaQueryListEvent) => {
      reduced = e.matches;
      schedule();
    };

    apply();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    mediaQuery.addEventListener("change", onMotionChange);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      mediaQuery.removeEventListener("change", onMotionChange);
    };
  }, [endVh, startVh, words]);

  const Tag = as as ElementType;

  return (
    <Tag ref={headingRef} className={className}>
      {words.map((word, idx) => (
        <span
          key={`${word}-${idx}`}
          className="inline-block overflow-hidden align-bottom pb-[0.08em] -mb-[0.08em] mr-[0.26em] last:mr-0"
        >
          <span
            ref={(node) => {
              wordRefs.current[idx] = node;
            }}
            className={`inline-block will-change-transform ${wordClassName}`}
          >
            {word}
          </span>
        </span>
      ))}
    </Tag>
  );
}

export interface ScrollRevealProps {
  readonly children: ReactNode;
  readonly className?: string;
  readonly startVh?: number;
  readonly endVh?: number;
}

export function ScrollReveal({
  children,
  className = "",
  startVh = 0.94,
  endVh = 0.66,
}: ScrollRevealProps) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduced = mediaQuery.matches;
    let rafId = 0;

    const apply = () => {
      rafId = 0;
      const p = elementViewportProgress(el, startVh, endVh);
      const { opacity, translateY, blur, scale } = computeScrubReveal(
        p,
        reduced
      );
      el.style.opacity = opacity.toFixed(3);
      el.style.transform = `translate3d(0, ${translateY.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
      el.style.filter = blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : "none";
    };

    const schedule = () => {
      if (!rafId) rafId = window.requestAnimationFrame(apply);
    };

    const onMotionChange = (e: MediaQueryListEvent) => {
      reduced = e.matches;
      schedule();
    };

    apply();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    mediaQuery.addEventListener("change", onMotionChange);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      mediaQuery.removeEventListener("change", onMotionChange);
    };
  }, [endVh, startVh]);

  return (
    <div ref={ref} className={`will-change-transform ${className}`}>
      {children}
    </div>
  );
}

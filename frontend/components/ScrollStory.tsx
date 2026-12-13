"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Lenis from "lenis";
import { ArrowRight } from "lucide-react";
import { FrameCanvas, type FrameCanvasHandle } from "@/components/FrameCanvas";
import { BRAND } from "@/lib/brand";
import {
  computeScrubReveal,
  computeWordMaskShift,
  easeExpoOut,
} from "@/lib/motion";
import {
  clamp01,
  DAMPING_FACTOR,
  FRAME_COUNT,
  getFrameUrl,
  progressToFramePos,
} from "@/lib/sequence";

interface BeatEnvelope {
  readonly enterP: number;
  readonly exitFade: number;
  readonly active: boolean;
}

function getBeatEnvelope(
  p: number,
  start: number,
  end: number,
  options?: { isFirst?: boolean; isLast?: boolean }
): BeatEnvelope {
  const enterSpan = 0.08;
  const exitSpan = 0.05;

  if (options?.isFirst) {
    if (p <= end - exitSpan) {
      return { enterP: 1, exitFade: 1, active: true };
    }
    const exitFade = clamp01((end + 0.01 - p) / (exitSpan + 0.01));
    return { enterP: 1, exitFade, active: exitFade > 0.04 };
  }

  if (options?.isLast) {
    const enterP = clamp01((p - start) / enterSpan);
    return { enterP, exitFade: 1, active: enterP > 0.04 };
  }

  if (p < start || p > end) {
    return { enterP: 0, exitFade: 0, active: false };
  }

  const enterP = clamp01((p - start) / enterSpan);
  const exitFade = p > end - exitSpan ? clamp01((end - p) / exitSpan) : 1;
  return {
    enterP,
    exitFade,
    active: enterP > 0.04 && exitFade > 0.04,
  };
}

function applyVerticalBeat(
  el: HTMLDivElement | null,
  env: BeatEnvelope,
  wordEls: HTMLSpanElement[],
  reducedMotion: boolean,
  interactive: boolean
) {
  if (!el) return;
  const reveal = computeScrubReveal(env.enterP, reducedMotion);
  const exitAlpha = easeExpoOut(env.exitFade);
  const opacity = reveal.opacity * exitAlpha;
  const exitLift = reducedMotion ? 0 : (1 - exitAlpha) * -14;
  const translateY = reveal.translateY + exitLift;

  el.style.opacity = opacity.toFixed(3);
  el.style.transform = reducedMotion
    ? "none"
    : `translate3d(0, ${translateY.toFixed(2)}px, 0) scale(${reveal.scale.toFixed(4)})`;
  el.style.filter =
    !reducedMotion && reveal.blur > 0.05
      ? `blur(${reveal.blur.toFixed(2)}px)`
      : "none";
  el.setAttribute("aria-hidden", env.active ? "false" : "true");

  if (interactive) {
    el.style.pointerEvents = env.active ? "auto" : "none";
  }

  for (let i = 0; i < wordEls.length; i++) {
    const word = wordEls[i];
    const mask = computeWordMaskShift(
      env.enterP,
      i,
      wordEls.length,
      reducedMotion
    );
    word.style.opacity = mask.opacity.toFixed(3);
    word.style.transform = `translate3d(0, ${mask.translatePercent.toFixed(2)}%, 0)`;
  }
}

function MaskedWords({
  text,
  registerWord,
}: {
  readonly text: string;
  readonly registerWord: (index: number, el: HTMLSpanElement | null) => void;
}) {
  const words = text.split(" ");
  return (
    <>
      {words.map((word, idx) => (
        <span
          key={`${word}-${idx}`}
          className="inline-block overflow-hidden align-bottom pb-[0.08em] -mb-[0.08em] mr-[0.24em] last:mr-0"
        >
          <span
            ref={(el) => registerWord(idx, el)}
            className="inline-block will-change-transform"
          >
            {word}
          </span>
        </span>
      ))}
    </>
  );
}

export function ScrollStory() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<FrameCanvasHandle | null>(null);
  const lenisRef = useRef<Lenis | null>(null);

  const parallaxGridRef = useRef<HTMLDivElement | null>(null);
  const topScrimRef = useRef<HTMLDivElement | null>(null);
  const bottomScrimRef = useRef<HTMLDivElement | null>(null);

  const beatHeroRef = useRef<HTMLDivElement | null>(null);
  const beatLayoutRef = useRef<HTMLDivElement | null>(null);
  const beatStructureRef = useRef<HTMLDivElement | null>(null);
  const beatHiddenRef = useRef<HTMLDivElement | null>(null);
  const beatFinishRef = useRef<HTMLDivElement | null>(null);

  const heroWordsRef = useRef<HTMLSpanElement[]>([]);
  const layoutWordsRef = useRef<HTMLSpanElement[]>([]);
  const structureWordsRef = useRef<HTMLSpanElement[]>([]);
  const hiddenWordsRef = useRef<HTMLSpanElement[]>([]);
  const finishWordsRef = useRef<HTMLSpanElement[]>([]);

  const loaderTextRef = useRef<HTMLSpanElement | null>(null);
  const loaderBarRef = useRef<HTMLDivElement | null>(null);
  const fpsRef = useRef<HTMLDivElement | null>(null);

  const readyRef = useRef(false);
  const currentFRef = useRef(0);
  const metricsRef = useRef({ top: 0, travel: 1, isDesktop: true });

  const [isReady, setIsReady] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotionPref = () => setReducedMotion(mediaQuery.matches);
    syncMotionPref();
    mediaQuery.addEventListener("change", syncMotionPref);
    return () => mediaQuery.removeEventListener("change", syncMotionPref);
  }, []);

  const handleProgress = useCallback((loaded: number, total: number) => {
    const pct = Math.round((loaded / total) * 100);
    if (loaderTextRef.current) {
      loaderTextRef.current.textContent = `${pct}% (${loaded}/${total})`;
    }
    if (loaderBarRef.current) {
      loaderBarRef.current.style.width = `${pct}%`;
    }
  }, []);

  const handleReady = useCallback(() => {
    readyRef.current = true;
    setIsReady(true);
    lenisRef.current?.start();
  }, []);

  useEffect(() => {
    if (reducedMotion) return;
    const sectionEl = sectionRef.current;
    if (!sectionEl) return;

    const measureSection = () => {
      const rect = sectionEl.getBoundingClientRect();
      metricsRef.current = {
        top: window.scrollY + rect.top,
        travel: Math.max(1, sectionEl.offsetHeight - window.innerHeight),
        isDesktop: window.innerWidth >= 768,
      };
    };

    measureSection();
    window.addEventListener("resize", measureSection, { passive: true });

    const lenis = new Lenis({
      autoRaf: false,
      lerp: 0.1,
      smoothWheel: true,
      anchors: true,
    });
    lenisRef.current = lenis;

    if (!readyRef.current) {
      lenis.stop();
    }

    let rafId = 0;
    let fpsFrames = 0;
    let fpsWindowStart = performance.now();

    const loop = (time: number) => {
      lenis.raf(time);

      const { top, travel, isDesktop } = metricsRef.current;
      const p = readyRef.current ? clamp01((lenis.scroll - top) / travel) : 0;
      const targetF = progressToFramePos(p);
      currentFRef.current += (targetF - currentFRef.current) * DAMPING_FACTOR;

      const floatFrame = currentFRef.current * (FRAME_COUNT - 1);

      if (isDesktop) {
        const heroRamp = clamp01(1 - p / 0.16);
        const finishRamp = clamp01((p - 0.82) / 0.14);
        const scaleFactor = 0.84 - heroRamp * 0.08 - finishRamp * 0.04;
        const offsetYRatio = heroRamp * 0.19 - finishRamp * 0.11;
        canvasRef.current?.renderFrame(floatFrame, scaleFactor, offsetYRatio);
      } else {
        canvasRef.current?.renderFrame(floatFrame, 1, 0);
      }

      if (parallaxGridRef.current) {
        const gridY = -(p * 64);
        parallaxGridRef.current.style.transform = `translate3d(0, ${gridY.toFixed(1)}px, 0)`;
      }

      const heroEnv = getBeatEnvelope(p, 0, 0.15, { isFirst: true });
      const layoutEnv = getBeatEnvelope(p, 0.15, 0.38);
      const structureEnv = getBeatEnvelope(p, 0.38, 0.62);
      const hiddenEnv = getBeatEnvelope(p, 0.62, 0.82);
      const finishEnv = getBeatEnvelope(p, 0.82, 1.0, { isLast: true });

      applyVerticalBeat(
        beatHeroRef.current,
        heroEnv,
        heroWordsRef.current,
        false,
        true
      );
      applyVerticalBeat(
        beatLayoutRef.current,
        layoutEnv,
        layoutWordsRef.current,
        false,
        false
      );
      applyVerticalBeat(
        beatStructureRef.current,
        structureEnv,
        structureWordsRef.current,
        false,
        false
      );
      applyVerticalBeat(
        beatHiddenRef.current,
        hiddenEnv,
        hiddenWordsRef.current,
        false,
        false
      );
      applyVerticalBeat(
        beatFinishRef.current,
        finishEnv,
        finishWordsRef.current,
        false,
        true
      );

      if (topScrimRef.current) {
        topScrimRef.current.style.opacity = heroEnv.exitFade.toFixed(3);
      }
      if (bottomScrimRef.current) {
        bottomScrimRef.current.style.opacity = finishEnv.enterP.toFixed(3);
      }

      if (process.env.NODE_ENV === "development" && fpsRef.current) {
        fpsFrames += 1;
        const elapsed = time - fpsWindowStart;
        if (elapsed >= 250) {
          const fps = Math.round((fpsFrames * 1000) / elapsed);
          fpsRef.current.textContent = `${fps} FPS · f ${currentFRef.current.toFixed(2)} · #${floatFrame.toFixed(1)}`;
          fpsFrames = 0;
          fpsWindowStart = time;
        }
      }

      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", measureSection);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, [reducedMotion]);

  const scrollToSequenceBeat = (targetP: number) => {
    const { top, travel } = metricsRef.current;
    const destination = top + travel * targetP;
    if (lenisRef.current) {
      lenisRef.current.scrollTo(destination);
    } else {
      window.scrollTo({ top: destination });
    }
  };

  if (reducedMotion) {
    return (
      <section
        id="overview"
        className="border-b border-white/[0.08] py-[160px]"
        style={{ backgroundColor: "var(--bg)" }}
      >
        <div className="mx-auto max-w-[1200px] px-6">
          <div className="text-center">
            <span className="font-measurement text-xs uppercase tracking-[0.18em] text-accent">
              Illustration
            </span>
            <h1 className="type-h1 mt-4">{BRAND.name}</h1>
            <p className="mt-4 text-[17px] font-semibold text-white/90">
              {BRAND.subtitle}
            </p>
            <p className="mx-auto mt-4 max-w-2xl text-[17px] leading-[1.6] text-white/60">
              {BRAND.tagline}
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-6">
              <Link href={BRAND.primaryCta.href} className="btn-amber">
                {BRAND.primaryCta.label}
                <ArrowRight
                  className="h-4 w-4 text-[#0B0B0D]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </Link>
              <a
                href="#features"
                className="text-[15px] font-normal text-white/70 underline-offset-4 hover:text-white hover:underline"
              >
                See how it works
              </a>
            </div>
          </div>

          <div className="mt-16 grid grid-cols-1 gap-8 md:grid-cols-2">
            <figure className="ds-card p-6">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={getFrameUrl(0)}
                alt="Assembled 3D apartment illustration"
                className="h-auto w-full rounded-xl object-contain"
              />
              <figcaption className="mt-4 font-measurement text-xs text-white/50">
                Illustration · Assembled flat view
              </figcaption>
            </figure>
            <figure className="ds-card p-6">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={getFrameUrl(FRAME_COUNT - 1)}
                alt="Exploded 3D apartment illustration showing furniture, walls, electrical and plumbing, and slab"
                className="h-auto w-full rounded-xl object-contain"
              />
              <figcaption className="mt-4 font-measurement text-xs text-white/50">
                Illustration · Separated layers (furniture, walls, MEP, slab)
              </figcaption>
            </figure>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-8 md:grid-cols-3">
            <div className="ds-card p-8">
              <h2 className="text-xl font-semibold text-white/90">
                Every room, laid out to scale.
              </h2>
              <p className="mt-4 text-[17px] leading-[1.6] text-white/60">
                Place real furniture from a catalogue at true size. Walkways,
                door swings and fit are checked as you move things.
              </p>
            </div>
            <div className="ds-card p-8">
              <h2 className="text-xl font-semibold text-white/90">
                Clean, editable walls. Not a mesh.
              </h2>
              <ul className="mt-4 space-y-2 text-[17px] leading-[1.6] text-white/60">
                <li>Parametric walls you can adjust.</li>
                <li>Dimensions you can verify on site.</li>
                <li>One-click DXF for your contractor.</li>
              </ul>
            </div>
            <div className="ds-card p-8">
              <h2 className="text-xl font-semibold text-white/90">
                Mark what&apos;s behind the walls.
              </h2>
              <p className="mt-4 text-[17px] leading-[1.6] text-white/60">
                Tag switchboards, plumbing points and beams on your scan so the
                layout respects them. Missing one pipe can ruin a kitchen.
              </p>
            </div>
          </div>

          <div className="mt-16 text-center">
            <h2 className="type-h2">From walkthrough to site-ready.</h2>
            <p className="mt-4 text-[17px] text-white/60">
              Layout, rules and BOQ in one place.
            </p>
            <p className="mt-4 font-measurement text-xs text-white/45">
              Illustration. Scan accuracy varies by room: always verify
              dimensions on site before cutting or ordering.
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      id="overview"
      ref={sectionRef}
      className="relative h-[300vh]"
      style={{ backgroundColor: "var(--bg)" }}
    >
      <div
        className="sticky top-0 flex h-[100dvh] w-full flex-col overflow-hidden md:block"
        style={{ backgroundColor: "var(--bg)" }}
      >
        {/* Faint neutral parallax grid in the background */}
        <div
          ref={parallaxGridRef}
          aria-hidden="true"
          className="parallax-grid pointer-events-none absolute -inset-y-16 inset-x-0 [mask-image:radial-gradient(ellipse_75%_65%_at_50%_50%,#000_25%,transparent_100%)] will-change-transform"
        />

        {/* Sequence canvas */}
        <div className="relative mt-16 h-[44dvh] w-full shrink-0 md:absolute md:inset-0 md:mt-0 md:h-full">
          <FrameCanvas
            ref={canvasRef}
            onProgress={handleProgress}
            onReady={handleReady}
            className="relative h-full w-full"
          />
        </div>

        {/* Minimal preload progress bar */}
        {!isReady && (
          <div
            role="status"
            aria-live="polite"
            className="absolute inset-x-0 bottom-8 z-30 flex flex-col items-center gap-2 px-6"
          >
            <div className="flex w-56 items-center justify-between font-measurement text-xs text-white/60">
              <span>LOADING FRAMES</span>
              <span ref={loaderTextRef}>0%</span>
            </div>
            <div className="h-[2px] w-56 overflow-hidden rounded-full bg-white/10">
              <div
                ref={loaderBarRef}
                className="h-full bg-accent transition-[width] duration-150"
                style={{ width: "0%" }}
              />
            </div>
          </div>
        )}

        {/* Neutral background scrims only (no colored glows) */}
        <div
          ref={topScrimRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 hidden h-[44dvh] bg-gradient-to-b from-[var(--bg)] via-[var(--bg)]/85 to-transparent md:block"
        />
        <div
          ref={bottomScrimRef}
          aria-hidden="true"
          style={{ opacity: 0 }}
          className="pointer-events-none absolute inset-x-0 bottom-0 hidden h-[40dvh] bg-gradient-to-t from-[var(--bg)] via-[var(--bg)]/90 to-transparent md:block"
        />

        {/* Layered text over the sequence canvas */}
        <div className="relative flex-1 px-6 pb-8 md:pointer-events-none md:absolute md:inset-0 md:mx-auto md:max-w-[1200px] md:px-6 md:pb-0">
          {/* Beat 1: HERO */}
          <div
            ref={beatHeroRef}
            className="absolute inset-x-6 top-4 flex flex-col items-center text-center will-change-transform md:inset-x-6 md:top-20"
          >
            <span className="font-measurement rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1 text-xs uppercase tracking-[0.16em] text-accent">
              Illustration
            </span>
            <h1 className="type-h1 mt-3">
              <MaskedWords
                text={BRAND.name}
                registerWord={(i, el) => {
                  if (el) heroWordsRef.current[i] = el;
                }}
              />
            </h1>
            <p className="mt-2 text-[17px] font-semibold tracking-tight text-white/90">
              {BRAND.subtitle}
            </p>
            <p className="mt-2 max-w-xl text-[15px] leading-[1.6] text-white/60 sm:text-[17px]">
              {BRAND.tagline}
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-6">
              <Link href={BRAND.primaryCta.href} className="btn-amber">
                {BRAND.primaryCta.label}
                <ArrowRight
                  className="h-4 w-4 text-[#0B0B0D]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </Link>
              <button
                type="button"
                onClick={() => scrollToSequenceBeat(0.24)}
                className="text-[15px] font-normal text-white/75 underline-offset-4 transition-opacity hover:text-white hover:underline"
              >
                See how it works
              </button>
            </div>
          </div>

          {/* Beat 2: LAYOUT */}
          <div
            ref={beatLayoutRef}
            aria-hidden="true"
            style={{ opacity: 0 }}
            className="pointer-events-none absolute inset-x-6 top-4 will-change-transform md:inset-x-auto md:left-6 md:top-1/2 md:max-w-[360px] md:-translate-y-1/2"
          >
            <div className="ds-card-opaque p-6 sm:p-8">
              <span className="font-measurement text-xs uppercase tracking-wider text-accent">
                01 · Layout Layer
              </span>
              <h2 className="type-h2 mt-3 !text-[clamp(2rem,3vw,2.75rem)]">
                <MaskedWords
                  text="Every room, laid out to scale."
                  registerWord={(i, el) => {
                    if (el) layoutWordsRef.current[i] = el;
                  }}
                />
              </h2>
              <p className="mt-4 text-[17px] leading-[1.6] text-white/60">
                Place real furniture from a catalogue at true size. Walkways,
                door swings and fit are checked as you move things.
              </p>
            </div>
          </div>

          {/* Beat 3: STRUCTURE */}
          <div
            ref={beatStructureRef}
            aria-hidden="true"
            style={{ opacity: 0 }}
            className="pointer-events-none absolute inset-x-6 top-4 will-change-transform md:inset-x-auto md:right-6 md:top-1/2 md:max-w-[360px] md:-translate-y-1/2"
          >
            <div className="ds-card-opaque p-6 sm:p-8">
              <span className="font-measurement text-xs uppercase tracking-wider text-accent">
                02 · Structure Layer
              </span>
              <h2 className="type-h2 mt-3 !text-[clamp(2rem,3vw,2.75rem)]">
                <MaskedWords
                  text="Clean, editable walls. Not a mesh."
                  registerWord={(i, el) => {
                    if (el) structureWordsRef.current[i] = el;
                  }}
                />
              </h2>
              <ul className="mt-4 space-y-2 text-[17px] leading-[1.6] text-white/60">
                <li>Parametric walls you can adjust.</li>
                <li>Dimensions you can verify on site.</li>
                <li>One-click DXF for your contractor.</li>
              </ul>
            </div>
          </div>

          {/* Beat 4: HIDDEN LAYER */}
          <div
            ref={beatHiddenRef}
            aria-hidden="true"
            style={{ opacity: 0 }}
            className="pointer-events-none absolute inset-x-6 top-4 will-change-transform md:inset-x-auto md:left-6 md:top-1/2 md:max-w-[360px] md:-translate-y-1/2"
          >
            <div className="ds-card-opaque p-6 sm:p-8">
              <span className="font-measurement text-xs uppercase tracking-wider text-accent">
                03 · Services Layer
              </span>
              <h2 className="type-h2 mt-3 !text-[clamp(2rem,3vw,2.75rem)]">
                <MaskedWords
                  text="Mark what's behind the walls."
                  registerWord={(i, el) => {
                    if (el) hiddenWordsRef.current[i] = el;
                  }}
                />
              </h2>
              <p className="mt-4 text-[17px] leading-[1.6] text-white/60">
                Tag switchboards, plumbing points and beams on your scan so the
                layout respects them. Missing one pipe can ruin a kitchen.
              </p>
            </div>
          </div>

          {/* Beat 5: FINISH */}
          <div
            ref={beatFinishRef}
            aria-hidden="true"
            style={{ opacity: 0, pointerEvents: "none" }}
            className="absolute inset-x-6 top-4 flex flex-col items-center text-center will-change-transform md:inset-x-6 md:top-auto md:bottom-8"
          >
            <div className="max-w-3xl px-4 py-2">
              <h2 className="type-h2">
                <MaskedWords
                  text="From walkthrough to site-ready."
                  registerWord={(i, el) => {
                    if (el) finishWordsRef.current[i] = el;
                  }}
                />
              </h2>
              <p className="mt-3 text-[17px] leading-[1.6] text-white/60">
                Layout, rules and BOQ in one place.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-6">
                <Link href={BRAND.primaryCta.href} className="btn-amber">
                  {BRAND.primaryCta.label}
                  <ArrowRight
                    className="h-4 w-4 text-[#0B0B0D]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                </Link>
                <Link
                  href="/studio"
                  className="text-[15px] font-normal text-accent underline-offset-4 transition-opacity hover:opacity-80 hover:underline"
                >
                  See a sample drawing
                </Link>
              </div>
              <p className="mt-4 font-measurement text-xs leading-[1.6] text-white/45">
                Illustration. Scan accuracy varies by room: always verify
                dimensions on site before cutting or ordering.
              </p>
            </div>
          </div>
        </div>

        {process.env.NODE_ENV === "development" && (
          <div
            ref={fpsRef}
            aria-hidden="true"
            className="pointer-events-none absolute right-6 bottom-6 z-30 rounded-lg border border-white/[0.08] bg-[rgba(11,11,13,0.85)] px-3 py-1 font-measurement text-xs text-white/65"
          >
            -- FPS
          </div>
        )}
      </div>
    </section>
  );
}

export default ScrollStory;

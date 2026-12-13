"use client";

import { useEffect, useRef, useState } from "react";
import {
  animate,
  createDrawable,
  cubicBezier,
  onScroll,
  stagger,
} from "animejs";
import SplitType from "split-type";
import { ArrowUpRight } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { scrollStore } from "@/components/SmoothScroll";
import { RoomProgression } from "@/components/RoomProgression";
import { clamp01 } from "@/lib/sequence";

interface ChapterSpec {
  readonly id: string;
  readonly stepNum: string;
  readonly label: string;
  readonly title: string;
  readonly body: string;
  readonly stopP: number;
}

const CHAPTERS: readonly ChapterSpec[] = [
  {
    id: "scan",
    stepNum: "01",
    label: "Scan",
    title: "Capture an empty flat in one walk.",
    body: "Walk through each room with a phone camera. Walls, openings, and proportions convert into an editable baseline you verify on site.",
    stopP: 0.0,
  },
  {
    id: "layout",
    stepNum: "02",
    label: "Layout",
    title: "Place real furniture at true scale.",
    body: "Drop beds, wardrobes, sofas, and modular kitchen units from a catalogue in millimetres and rotate cleanly in 90-degree steps.",
    stopP: 0.34,
  },
  {
    id: "check",
    stepNum: "03",
    label: "Check",
    title: "Catch clashes before site rework.",
    body: "Every move checks clear walking paths, door-swing space, room boundaries, and Vastu orientation.",
    stopP: 0.68,
  },
  {
    id: "export",
    stepNum: "04",
    label: "Export",
    title: "Contractor DXF and rupee BOQ.",
    body: "Export a layered millimetre drawing alongside an itemised rupee cost sheet ready for execution.",
    stopP: 1.0,
  },
] as const;

const EXPORT_CALLOUTS = [
  "Walkways stay clear around every bed, sofa, and counter.",
  "Doors swing wide open without hitting furniture or walls.",
  "Contractor drawings and rupee cost totals stay in sync.",
] as const;

function LayerExplosionBand() {
  const runwayRef = useRef<HTMLDivElement | null>(null);
  const tiltRef = useRef<HTMLDivElement | null>(null);
  const railRef = useRef<HTMLDivElement | null>(null);
  const explosionProgressRef = useRef(0);

  useEffect(() => {
    const runwayEl = runwayRef.current;
    const tiltEl = tiltRef.current;
    if (!runwayEl) return;

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");

    const updateProgress = () => {
      if (mq.matches) {
        explosionProgressRef.current = 1;
        if (railRef.current) railRef.current.style.transform = "scaleX(1)";
        runwayEl
          .querySelector('[data-progression-root="true"]')
          ?.dispatchEvent(new Event("progression-wake"));
        return;
      }

      const rect = runwayEl.getBoundingClientRect();
      const vh = window.innerHeight || 900;
      const isDesktop = window.innerWidth >= 1024;
      const travel = Math.max(1, runwayEl.offsetHeight - (vh - 84));

      // Sticky runway on desktop maps 0 -> 1 cleanly from pin-start (top: 84px) to unpin;
      // on compact screens, map viewport traversal cleanly
      const raw = isDesktop
        ? (84 - rect.top) / travel
        : (vh * 0.85 - rect.top) / Math.max(1, rect.height + vh * 0.35);

      const p = clamp01(raw);
      explosionProgressRef.current = p;
      if (railRef.current) {
        railRef.current.style.transform = `scaleX(${p.toFixed(4)})`;
      }
    };

    updateProgress();
    const unsub = scrollStore.subscribe(updateProgress);
    window.addEventListener("resize", updateProgress, { passive: true });

    // Subtle damped architectural parallax on desktop hover (zero clipping, unconfined on #F0F1FA)
    let rafTilt = 0;
    let tx = 0;
    let ty = 0;
    let cx = 0;
    let cy = 0;

    const tickTilt = () => {
      rafTilt = 0;
      if (!tiltEl || mq.matches) return;
      cx += (tx - cx) * 0.08;
      cy += (ty - cy) * 0.08;
      tiltEl.style.transform = `perspective(1400px) rotateX(${(-cy * 1.2).toFixed(
        2
      )}deg) rotateY(${(cx * 1.4).toFixed(2)}deg)`;
      if (Math.abs(tx - cx) > 0.002 || Math.abs(ty - cy) > 0.002) {
        rafTilt = window.requestAnimationFrame(tickTilt);
      }
    };

    const onMove = (e: PointerEvent) => {
      if (mq.matches || e.pointerType !== "mouse") return;
      const r = runwayEl.getBoundingClientRect();
      tx = ((e.clientX - r.left) / Math.max(1, r.width) - 0.5) * 2;
      ty = ((e.clientY - r.top) / Math.max(1, r.height) - 0.5) * 2;
      if (!rafTilt) rafTilt = window.requestAnimationFrame(tickTilt);
    };

    const onLeave = () => {
      tx = 0;
      ty = 0;
      if (!rafTilt) rafTilt = window.requestAnimationFrame(tickTilt);
    };

    runwayEl.addEventListener("pointermove", onMove, { passive: true });
    runwayEl.addEventListener("pointerleave", onLeave, { passive: true });

    return () => {
      unsub();
      window.removeEventListener("resize", updateProgress);
      runwayEl.removeEventListener("pointermove", onMove);
      runwayEl.removeEventListener("pointerleave", onLeave);
      if (rafTilt) window.cancelAnimationFrame(rafTilt);
    };
  }, []);

  return (
    <div className="mx-auto mt-20 max-w-[1440px] px-[25px] min-[812px]:mt-24 min-[812px]:px-[max(5vw,40px)]">
      {/* Generous breathing room between header callouts and sticky stage */}
      <div className="grid grid-cols-12 items-end gap-6 pb-10">
        <div className="col-span-12 lg:col-span-6">
          <h3
            className="text-3xl font-medium text-black sm:text-4xl"
            style={{ lineHeight: 1.05, letterSpacing: "-0.02em" }}
          >
            Every layer separated from one flat.
          </h3>
        </div>
        <div className="col-span-12 lg:col-span-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {EXPORT_CALLOUTS.map((note) => (
              <p
                key={note}
                className="border-t border-black/10 pt-3 text-sm leading-[1.5] text-black/75"
              >
                {note}
              </p>
            ))}
          </div>
        </div>
      </div>

      <div ref={runwayRef} className="lg:h-[185vh]">
        <div className="lg:sticky lg:top-[84px]">
          {/* Precision obsidian architectural viewport sized cleanly inside any desktop viewport */}
          <div
            ref={tiltRef}
            className="relative mx-auto h-[400px] w-full overflow-hidden rounded-[22px] bg-[#010102] ring-1 ring-black/15 shadow-[0_24px_64px_rgba(7,8,12,0.16)] will-change-transform sm:h-[500px] lg:h-[calc(100vh-128px)] lg:max-h-[780px]"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-5 top-4 z-[2] flex justify-between text-xs text-white/30"
            >
              <span>+</span>
              <span>+</span>
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-5 bottom-4 z-[2] flex justify-between text-xs text-white/30"
            >
              <span>+</span>
              <span>+</span>
            </div>

            <RoomProgression
              targetProgressRef={explosionProgressRef}
              basePath="/frames"
              frameCount={30}
              fit="contain"
              transparent={false}
              ariaLabel="Scroll-scrubbed isometric flat separating vertically into furniture, walls, plumbing, and slab layers"
              className="h-full w-full bg-[#010102]"
            />
          </div>

          <div className="mt-4 h-[2px] w-full overflow-hidden bg-black/10">
            <div
              ref={railRef}
              style={{ transform: "scaleX(0)" }}
              className="h-full w-full origin-left bg-[#1A2FFB] will-change-transform"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export function Chapters() {
  const manifestRef = useRef<HTMLDivElement | null>(null);
  const manifestHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const arcPathRef = useRef<SVGPathElement | null>(null);
  const showcaseRef = useRef<HTMLDivElement | null>(null);
  const stagePanelRef = useRef<HTMLDivElement | null>(null);
  const verticalBarRef = useRef<HTMLDivElement | null>(null);
  const bottomBarRef = useRef<HTMLDivElement | null>(null);

  const [activeIndex, setActiveIndex] = useState(0);
  const targetProgressRef = useRef(0);

  useEffect(() => {
    const manifestEl = manifestRef.current;
    const hEl = manifestHeadingRef.current;
    const arcEl = arcPathRef.current;
    const panelEl = stagePanelRef.current;

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const cleanups: Array<() => void> = [];

    if (mq.matches) {
      if (panelEl) panelEl.style.opacity = "1";
      return;
    }

    if (hEl) {
      const split = new SplitType(hEl, { types: "lines,words" });
      const words = split.words ?? [];
      for (const w of words) {
        w.style.display = "inline-block";
        w.style.willChange = "transform, opacity";
      }

      const observer = onScroll({
        target: hEl,
        enter: { container: "bottom-=40", target: "top" },
        sync: "play",
      });

      const anim = animate(words, {
        translateY: ["36px", "0px"],
        opacity: [0, 1],
        duration: 780,
        delay: stagger(32),
        ease: cubicBezier(0.16, 1, 0.3, 1),
        autoplay: observer,
      });

      cleanups.push(() => {
        anim.cancel();
        observer.revert();
        split.revert();
      });
    }

    if (arcEl && manifestEl) {
      const drawable = createDrawable(arcEl, 0, 0);
      const scrollObs = onScroll({
        target: manifestEl,
        enter: { container: "bottom-=80", target: "top" },
        leave: { container: "top+=120", target: "bottom" },
        sync: 0.75,
      });
      const arcAnim = animate(drawable, {
        draw: "0 1",
        duration: 900,
        ease: "outCubic",
        autoplay: scrollObs,
      });
      cleanups.push(() => {
        arcAnim.cancel();
        scrollObs.revert();
        arcEl.removeAttribute("stroke-dasharray");
        arcEl.removeAttribute("stroke-dashoffset");
        arcEl.removeAttribute("pathLength");
      });
    }

    if (panelEl) {
      const obs = new IntersectionObserver(
        (entries) => {
          if (!entries.some((e) => e.isIntersecting)) return;
          obs.disconnect();
          animate(panelEl, {
            clipPath: [
              "inset(10% 0% 0% 0% round 20px)",
              "inset(0% 0% 0% 0% round 20px)",
            ],
            translateY: [24, 0],
            opacity: [0, 1],
            duration: 840,
            ease: cubicBezier(0.16, 1, 0.3, 1),
          });
        },
        { threshold: 0.1 }
      );
      obs.observe(panelEl);
      cleanups.push(() => obs.disconnect());
    }

    return () => {
      for (const fn of cleanups) fn();
    };
  }, []);

  // Continuous sticky scroll-runway progression (01 Scan -> 02 Layout -> 03 Check -> 04 Export)
  useEffect(() => {
    const el = showcaseRef.current;
    if (!el) return;

    const update = () => {
      if (window.innerWidth < 1024) return;
      const rect = el.getBoundingClientRect();
      const travel = Math.max(1, el.offsetHeight - window.innerHeight);
      const p = clamp01(-rect.top / travel);

      if (verticalBarRef.current) {
        verticalBarRef.current.style.transform = `scaleY(${p.toFixed(4)})`;
      }
      if (bottomBarRef.current) {
        bottomBarRef.current.style.transform = `scaleX(${p.toFixed(4)})`;
      }

      // Scrub smoothly across all 20 frames (001 -> 020) over the 320vh sticky runway
      targetProgressRef.current = p;

      const nextIndex = p < 0.25 ? 0 : p < 0.5 ? 1 : p < 0.75 ? 2 : 3;
      setActiveIndex((prev) => (prev === nextIndex ? prev : nextIndex));
    };

    update();
    const unsub = scrollStore.subscribe(update);
    window.addEventListener("resize", update, { passive: true });
    return () => {
      unsub();
      window.removeEventListener("resize", update);
    };
  }, []);

  const handleSelectChapter = (idx: number) => {
    const spec = CHAPTERS[idx];
    const el = showcaseRef.current;
    if (el && window.innerWidth >= 1024) {
      const top = el.getBoundingClientRect().top + window.scrollY;
      const travel = Math.max(1, el.offsetHeight - window.innerHeight);
      scrollStore.scrollTo(top + spec.stopP * travel);
      return;
    }

    setActiveIndex(idx);
    targetProgressRef.current = spec.stopP;
    const progEl = stagePanelRef.current?.querySelector(
      '[data-progression-root="true"]'
    );
    progEl?.dispatchEvent(new Event("progression-wake"));
  };

  return (
    <section
      id="workflow"
      className="relative overflow-x-clip bg-[#F0F1FA] pt-24 pb-6 text-black"
    >
      {/* Lusion editorial manifest with sweeping electric-blue curve */}
      <div
        ref={manifestRef}
        className="relative mx-auto max-w-[1440px] px-[25px] py-20 min-[812px]:px-[max(5vw,40px)] min-[812px]:py-28"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 1440 520"
          fill="none"
          className="pointer-events-none absolute -left-[8%] top-0 h-full w-[116%] opacity-90"
        >
          <path
            ref={arcPathRef}
            d="M -60 40 C 380 40, 420 480, 320 560"
            stroke="#1A2FFB"
            strokeWidth="36"
            strokeLinecap="round"
          />
        </svg>

        <div className="relative z-10 grid grid-cols-12 items-end gap-[2vw]">
          <div className="col-span-12 lg:col-span-7">
            <h2
              ref={manifestHeadingRef}
              className="font-medium text-black"
              style={{
                fontSize: "clamp(40px, 5.8vw, 84px)",
                lineHeight: 1.05,
                letterSpacing: "-0.02em",
              }}
            >
              Architecture planning, brought to scale.
            </h2>
          </div>

          <div className="col-span-12 space-y-6 lg:col-span-5 lg:pl-8">
            <p className="text-[17px] leading-[1.55] text-black/75">
              We combine phone capture, real-scale furniture rules, Vastu
              orientation, and clean contractor exports so every room works
              before site execution begins.
            </p>
            <a
              href={BRAND.primaryCta.href}
              data-cursor={BRAND.primaryCta.badge}
              className="lusion-pill h-11 border border-black/15 bg-white px-6 text-sm font-medium text-black hover:border-[#1A2FFB] hover:text-white"
            >
              <span>{BRAND.primaryCta.label}</span>
              <ArrowUpRight className="h-4 w-4" strokeWidth={1.6} />
            </a>
          </div>
        </div>
      </div>

      {/* Long sticky scroll-runway on desktop (320vh) prevents skipping chapters */}
      <div
        ref={showcaseRef}
        className="mx-auto mt-10 max-w-[1440px] px-[25px] min-[812px]:px-[max(5vw,40px)] lg:h-[320vh]"
      >
        <div className="lg:sticky lg:top-20 lg:flex lg:min-h-[calc(100vh-112px)] lg:items-center">
          <div className="grid w-full grid-cols-12 items-center gap-8 min-[812px]:gap-[3vw]">
            {/* Left: Smooth vertical progress track + interactive chapter ledger */}
            <div className="relative col-span-12 lg:col-span-5">
              {/* Continuous scroll-linked electric blue indicator track */}
              <div
                aria-hidden="true"
                className="absolute left-0 top-0 bottom-0 hidden w-[2px] bg-black/10 lg:block"
              >
                <div
                  ref={verticalBarRef}
                  style={{ transform: "scaleY(0)" }}
                  className="h-full w-full origin-top bg-[#1A2FFB] will-change-transform"
                />
              </div>

              <div className="flex flex-col divide-y divide-black/10 border-y border-black/10">
                {CHAPTERS.map((chapter, idx) => {
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      key={chapter.id}
                      type="button"
                      onClick={() => handleSelectChapter(idx)}
                      aria-pressed={isActive}
                      className="group relative flex flex-col gap-2 py-5 pl-6 text-left transition-all duration-300 ease-[cubic-bezier(0.35,0,0,1)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1A2FFB]"
                    >
                      <span
                        className={`text-sm font-medium transition-colors duration-300 ${
                          isActive ? "text-[#1A2FFB]" : "text-black/45"
                        }`}
                      >
                        {chapter.stepNum} · {chapter.label}
                      </span>

                      <h3
                        className={`text-2xl font-medium transition-all duration-300 sm:text-3xl ${
                          isActive
                            ? "translate-x-1 text-black"
                            : "text-black/50 group-hover:text-black"
                        }`}
                        style={{ lineHeight: 1.05, letterSpacing: "-0.02em" }}
                      >
                        {chapter.title}
                      </h3>

                      <p
                        className={`text-[15px] leading-[1.55] transition-all duration-300 ${
                          isActive
                            ? "mt-1 max-h-36 text-black/75 opacity-100"
                            : "max-h-0 overflow-hidden text-black/55 opacity-0"
                        }`}
                      >
                        {chapter.body}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right: Persistent 16:9 dark stage running smooth 20-frame room progression */}
            <div className="col-span-12 flex flex-col gap-5 lg:col-span-7">
              <div
                ref={stagePanelRef}
                className="grain-surface relative aspect-[16/9] w-full overflow-hidden rounded-[20px] bg-[#07080C] opacity-0 shadow-[0_18px_48px_rgba(7,8,12,0.12)]"
              >
                <RoomProgression
                  targetProgressRef={targetProgressRef}
                  className="h-full w-full"
                />
              </div>

              {/* Continuous progress rail */}
              <div className="h-[2px] w-full overflow-hidden bg-black/10">
                <div
                  ref={bottomBarRef}
                  style={{ transform: "scaleX(0)" }}
                  className="h-full w-full origin-left bg-[#1A2FFB] will-change-transform"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      <LayerExplosionBand />

      <div
        aria-hidden="true"
        className="mx-auto mt-8 flex max-w-[1440px] items-center justify-between px-[25px] text-xs text-black/45 min-[812px]:px-[max(5vw,40px)]"
      >
        <span>+</span>
        <span>+</span>
        <span>+</span>
      </div>
    </section>
  );
}

export default Chapters;

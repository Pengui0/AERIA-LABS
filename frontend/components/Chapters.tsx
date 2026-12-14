"use client";

import { useEffect, useRef } from "react";
import { animate, cubicBezier, stagger } from "animejs";
import SplitType from "split-type";
import { ArrowUpRight } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { scrollStore } from "@/components/SmoothScroll";
import { adaptiveQuality } from "@/lib/adaptiveQuality";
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
    const cached = {
      docTop: 0,
      left: 0,
      width: 1,
      height: 1,
      offsetH: 1,
      vh: 900,
      isDesktop: true,
    };

    const measure = () => {
      const r = runwayEl.getBoundingClientRect();
      cached.docTop = r.top + window.scrollY;
      cached.left = r.left;
      cached.width = Math.max(1, r.width);
      cached.height = Math.max(1, r.height);
      cached.offsetH = Math.max(1, runwayEl.offsetHeight);
      cached.vh = window.innerHeight || 900;
      cached.isDesktop = window.innerWidth >= 1024;
    };

    const updateProgress = (scrollY = scrollStore.get().scroll) => {
      if (mq.matches) {
        explosionProgressRef.current = 1;
        if (railRef.current) railRef.current.style.transform = "scaleX(1)";
        runwayEl
          .querySelector('[data-progression-root="true"]')
          ?.dispatchEvent(new Event("progression-wake"));
        return;
      }

      const rectTop = cached.docTop - scrollY;
      const travel = Math.max(1, cached.offsetH - (cached.vh - 84));
      const raw = cached.isDesktop
        ? (84 - rectTop) / travel
        : (cached.vh * 0.85 - rectTop) /
          Math.max(1, cached.height + cached.vh * 0.35);

      const p = clamp01(raw);
      explosionProgressRef.current = p;
      if (railRef.current) {
        railRef.current.style.transform = `scaleX(${p.toFixed(4)})`;
      }
    };

    measure();
    updateProgress();

    const ro = new ResizeObserver(() => {
      measure();
      updateProgress();
    });
    ro.observe(runwayEl);

    const onResize = () => {
      measure();
      updateProgress();
    };
    window.addEventListener("resize", onResize, { passive: true });

    const unsubScroll = scrollStore.subscribe((s) => {
      updateProgress(s.scroll);
    });

    // Pointer tilt routed through single Lenis frame loop; zero extra rAF loops
    let tx = 0;
    let ty = 0;
    let cx = 0;
    let cy = 0;
    let settlingTilt = false;

    const unsubFrame = scrollStore.subscribeFrame(() => {
      if (!settlingTilt || !tiltEl || mq.matches) return;
      if (adaptiveQuality.get().effectDensity < 0.5) {
        settlingTilt = false;
        tiltEl.style.transform = "none";
        return;
      }
      cx += (tx - cx) * 0.08;
      cy += (ty - cy) * 0.08;
      tiltEl.style.transform = `perspective(1400px) rotateX(${(-cy * 1.2).toFixed(
        2
      )}deg) rotateY(${(cx * 1.4).toFixed(2)}deg)`;
      if (Math.abs(tx - cx) < 0.002 && Math.abs(ty - cy) < 0.002) {
        settlingTilt = false;
      }
    });

    const onMove = (e: PointerEvent) => {
      if (mq.matches || e.pointerType !== "mouse") return;
      const topNow = cached.docTop - scrollStore.get().scroll;
      tx = ((e.clientX - cached.left) / cached.width - 0.5) * 2;
      ty = ((e.clientY - topNow) / cached.height - 0.5) * 2;
      settlingTilt = true;
    };

    const onLeave = () => {
      tx = 0;
      ty = 0;
      settlingTilt = true;
    };

    runwayEl.addEventListener("pointermove", onMove, { passive: true });
    runwayEl.addEventListener("pointerleave", onLeave, { passive: true });

    return () => {
      ro.disconnect();
      unsubScroll();
      unsubFrame();
      window.removeEventListener("resize", onResize);
      runwayEl.removeEventListener("pointermove", onMove);
      runwayEl.removeEventListener("pointerleave", onLeave);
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
            {EXPORT_CALLOUTS.map((note, idx) => (
              <p
                key={note}
                data-scroll-inertia="true"
                data-inertia-scale={(0.55 + idx * 0.32).toFixed(2)}
                className="border-t border-black/10 pt-3 text-sm leading-[1.5] text-black/75 will-change-transform"
              >
                {note}
              </p>
            ))}
          </div>
        </div>
      </div>

      <div ref={runwayRef} className="lg:h-[185vh]">
        <div className="lg:sticky lg:top-[84px]">
          {/* Clean obsidian stage strictly for the building layer split — zero cutouts or overlay noise */}
          <div
            ref={tiltRef}
            className="relative mx-auto h-[420px] w-full overflow-hidden rounded-[22px] bg-[#010102] ring-1 ring-black/15 shadow-[0_24px_64px_rgba(7,8,12,0.16)] sm:h-[520px] lg:h-[calc(100vh-128px)] lg:max-h-[780px]"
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
  const showcaseRef = useRef<HTMLDivElement | null>(null);
  const stagePanelRef = useRef<HTMLDivElement | null>(null);
  const bottomBarRef = useRef<HTMLDivElement | null>(null);
  const hudStepRef = useRef<HTMLSpanElement | null>(null);
  const hudTitleRef = useRef<HTMLHeadingElement | null>(null);
  const hudBodyRef = useRef<HTMLParagraphElement | null>(null);
  const chapterBtnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const showcaseMetricsRef = useRef({ docTop: 0, travel: 1, isDesktop: true });

  const targetProgressRef = useRef(0);

  const applyActiveIndex = (nextIdx: number) => {
    for (let i = 0; i < chapterBtnRefs.current.length; i++) {
      const btn = chapterBtnRefs.current[i];
      if (!btn) continue;
      const activeStr = i === nextIdx ? "true" : "false";
      if (btn.dataset.active !== activeStr) {
        btn.dataset.active = activeStr;
        btn.setAttribute("aria-pressed", activeStr);
      }
    }

    const activeSpec = CHAPTERS[nextIdx];
    if (!activeSpec) return;
    if (hudStepRef.current) {
      hudStepRef.current.textContent = `${activeSpec.stepNum} · ${activeSpec.label}`;
    }
    if (hudTitleRef.current) {
      hudTitleRef.current.textContent = activeSpec.title;
    }
    if (hudBodyRef.current) {
      hudBodyRef.current.textContent = activeSpec.body;
    }
  };

  useEffect(() => {
    const hEl = manifestHeadingRef.current;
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
      }

      const io = new IntersectionObserver(
        (entries) => {
          if (!entries.some((e) => e.isIntersecting)) return;
          io.disconnect();
          animate(words, {
            translateY: ["28px", "0px"],
            opacity: [0, 1],
            duration: 720,
            delay: stagger(28),
            ease: cubicBezier(0.16, 1, 0.3, 1),
          });
        },
        { threshold: 0.15 }
      );
      io.observe(hEl);

      cleanups.push(() => {
        io.disconnect();
        split.revert();
      });
    }

    if (panelEl) {
      const obs = new IntersectionObserver(
        (entries) => {
          if (!entries.some((e) => e.isIntersecting)) return;
          obs.disconnect();
          animate(panelEl, {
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

  // Continuous sticky scroll-runway progression driven by ResizeObserver cache (zero layout reads on scroll)
  useEffect(() => {
    const el = showcaseRef.current;
    if (!el) return;

    let lastActiveIdx = 0;

    const measure = () => {
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight || 900;
      showcaseMetricsRef.current = {
        docTop: r.top + window.scrollY,
        travel: Math.max(1, el.offsetHeight - vh),
        isDesktop: window.innerWidth >= 1024,
      };
    };

    const update = (scrollY = scrollStore.get().scroll) => {
      const m = showcaseMetricsRef.current;
      if (!m.isDesktop) return;
      const p = clamp01((scrollY - m.docTop) / m.travel);

      if (bottomBarRef.current) {
        bottomBarRef.current.style.transform = `scaleX(${p.toFixed(4)})`;
      }

      targetProgressRef.current = p;

      const nextIndex = p < 0.25 ? 0 : p < 0.5 ? 1 : p < 0.75 ? 2 : 3;
      if (nextIndex !== lastActiveIdx) {
        lastActiveIdx = nextIndex;
        applyActiveIndex(nextIndex);
      }
    };

    measure();
    update();

    const ro = new ResizeObserver(() => {
      measure();
      update();
    });
    ro.observe(el);

    const onResize = () => {
      measure();
      update();
    };
    window.addEventListener("resize", onResize, { passive: true });
    const unsub = scrollStore.subscribe((s) => update(s.scroll));

    return () => {
      ro.disconnect();
      unsub();
      window.removeEventListener("resize", onResize);
    };
  }, []);

  const handleSelectChapter = (idx: number) => {
    const spec = CHAPTERS[idx];
    const m = showcaseMetricsRef.current;
    if (m.isDesktop) {
      scrollStore.scrollTo(m.docTop + spec.stopP * m.travel);
      return;
    }

    applyActiveIndex(idx);
    targetProgressRef.current = spec.stopP;
    const progEl = stagePanelRef.current?.querySelector(
      '[data-progression-root="true"]'
    );
    progEl?.dispatchEvent(new Event("progression-wake"));
  };

  return (
    <section
      id="workflow"
      className="relative z-[2] overflow-x-clip bg-transparent pt-24 pb-6 text-black"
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
              data-scroll-skew="true"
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

      {/* Distinct Widescreen Horizontal Drafting Timeline (top ruler + full-width stage + bottom HUD) */}
      <div
        ref={showcaseRef}
        className="mx-auto mt-10 max-w-[1440px] px-[25px] min-[812px]:px-[max(5vw,40px)] lg:h-[320vh]"
      >
        <div className="lg:sticky lg:top-20 lg:flex lg:min-h-[calc(100vh-112px)] lg:flex-col lg:justify-center">
          <div className="w-full space-y-5">
            {/* Top: 4-step horizontal architectural drafting ruler */}
            <div>
              <div className="grid grid-cols-2 divide-y divide-black/10 border-t border-black/10 md:grid-cols-4 md:divide-x md:divide-y-0">
                {CHAPTERS.map((chapter, idx) => {
                  const initialActive = idx === 0;
                  return (
                    <button
                      key={chapter.id}
                      ref={(el) => {
                        chapterBtnRefs.current[idx] = el;
                      }}
                      type="button"
                      data-active={initialActive ? "true" : "false"}
                      data-magnetic-tilt="true"
                      onClick={() => handleSelectChapter(idx)}
                      aria-pressed={initialActive}
                      className="group flex flex-col gap-1 px-4 py-3.5 text-left transition-opacity duration-200 will-change-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1A2FFB]"
                    >
                      <span className="text-xs font-medium text-black/40 transition-colors duration-200 group-data-[active=true]:text-[#1A2FFB]">
                        {chapter.stepNum} · {chapter.label}
                      </span>
                      <span className="text-sm font-medium text-black/45 transition-colors duration-200 group-hover:text-black group-data-[active=true]:text-black sm:text-base">
                        {chapter.title}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Continuous scroll-linked electric blue horizontal ruler rail */}
              <div className="h-[2px] w-full overflow-hidden bg-black/10">
                <div
                  ref={bottomBarRef}
                  style={{ transform: "scaleX(0)" }}
                  className="h-full w-full origin-left bg-[#1A2FFB] will-change-transform"
                />
              </div>
            </div>

            {/* Center: Full-width widescreen cinema viewport */}
            <div
              ref={stagePanelRef}
              className="grain-surface relative mx-auto aspect-[16/9] w-full max-h-[min(56vh,520px)] overflow-hidden rounded-[20px] bg-[#07080C] opacity-0 shadow-[0_18px_48px_rgba(7,8,12,0.12)]"
            >
              <RoomProgression
                targetProgressRef={targetProgressRef}
                className="h-full w-full"
              />
            </div>

            {/* Bottom: Synchronized architectural HUD caption bar */}
            <div
              data-scroll-inertia="true"
              data-inertia-scale="0.7"
              className="grid grid-cols-12 items-baseline gap-4 border-t border-black/10 pt-4 will-change-transform"
            >
              <div className="col-span-12 flex flex-wrap items-baseline gap-3 lg:col-span-6">
                <span
                  ref={hudStepRef}
                  className="shrink-0 text-sm font-medium text-[#1A2FFB]"
                >
                  {CHAPTERS[0].stepNum} · {CHAPTERS[0].label}
                </span>
                <h3
                  ref={hudTitleRef}
                  className="text-xl font-medium text-black sm:text-2xl"
                  style={{ lineHeight: 1.1, letterSpacing: "-0.02em" }}
                >
                  {CHAPTERS[0].title}
                </h3>
              </div>

              <p
                ref={hudBodyRef}
                className="col-span-12 text-[15px] leading-[1.55] text-black/70 lg:col-span-6"
              >
                {CHAPTERS[0].body}
              </p>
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

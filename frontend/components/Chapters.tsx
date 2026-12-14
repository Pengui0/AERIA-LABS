"use client";

import { useEffect, useRef } from "react";
import { animate, cubicBezier, stagger } from "animejs";
import SplitType from "split-type";
import { ArrowUpRight } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { scrollStore } from "@/components/SmoothScroll";
import { adaptiveQuality } from "@/lib/adaptiveQuality";
import { RoomProgression } from "@/components/RoomProgression";
import { WorkflowTree } from "@/components/WorkflowTree";
import { clamp01 } from "@/lib/sequence";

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
      <div className="grid grid-cols-12 items-end gap-6 pb-10">
        <div className="col-span-12 lg:col-span-6">
          <h3
            className="text-3xl font-medium text-black [[data-theme=inverted]_&]:text-[#F0F1FA] sm:text-4xl"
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
                className="border-t border-black/10 pt-3 text-sm leading-[1.5] text-black/75 will-change-transform [[data-theme=inverted]_&]:border-white/15 [[data-theme=inverted]_&]:text-white/75"
              >
                {note}
              </p>
            ))}
          </div>
        </div>
      </div>

      <div id="aeria-layer-runway" ref={runwayRef} className="lg:h-[170vh]">
        <div data-sticky-id="layers" className="lg:sticky lg:top-[84px]">
          <div
            ref={tiltRef}
            className="relative mx-auto aspect-[4/3] min-h-[250px] max-h-[340px] w-full overflow-hidden rounded-[22px] bg-[#010102] ring-1 ring-black/15 shadow-[0_24px_64px_rgba(7,8,12,0.16)] [[data-theme=inverted]_&]:ring-white/15 sm:aspect-auto sm:h-[480px] sm:max-h-none lg:h-[calc(100vh-140px)] lg:min-h-[420px] lg:max-h-[720px]"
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
  const manifestHeadingRef = useRef<HTMLHeadingElement | null>(null);

  useEffect(() => {
    const hEl = manifestHeadingRef.current;
    if (!hEl) return;

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) return;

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

    return () => {
      io.disconnect();
      split.revert();
    };
  }, []);

  return (
    <section
      id="workflow"
      className="relative z-[2] overflow-x-clip bg-transparent pt-24 pb-6 text-black [[data-theme=inverted]_&]:text-[#F0F1FA]"
    >
      {/* Editorial manifest header */}
      <div className="relative mx-auto max-w-[1440px] px-[25px] pt-16 pb-10 min-[812px]:px-[max(5vw,40px)] min-[812px]:pt-24">
        <svg
          aria-hidden="true"
          viewBox="0 0 1440 520"
          fill="none"
          className="pointer-events-none absolute -left-[8%] top-0 hidden h-full w-[116%] opacity-90 min-[812px]:block"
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
            <div
              aria-hidden="true"
              className="mb-5 h-[3px] w-12 rounded-full bg-[#1A2FFB] min-[812px]:hidden"
            />
            <h2
              ref={manifestHeadingRef}
              data-scroll-skew="true"
              className="font-medium text-black [[data-theme=inverted]_&]:text-[#F0F1FA]"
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
            <p className="text-[17px] leading-[1.55] text-black/75 [[data-theme=inverted]_&]:text-white/75">
              We combine phone capture, real-scale furniture rules, Vastu
              orientation, and clean contractor exports so every room works
              before site execution begins.
            </p>
            <a
              href={BRAND.primaryCta.href}
              data-cursor={BRAND.primaryCta.badge}
              className="lusion-pill h-11 border border-black/15 bg-white px-6 text-sm font-medium text-black hover:border-[#1A2FFB] hover:text-white [[data-theme=inverted]_&]:border-white/20 [[data-theme=inverted]_&]:bg-[#0B0C11] [[data-theme=inverted]_&]:text-[#F0F1FA]"
            >
              <span>{BRAND.primaryCta.label}</span>
              <ArrowUpRight className="h-4 w-4" strokeWidth={1.6} />
            </a>
          </div>
        </div>
      </div>

      {/* Interactive branching pipeline tree (free-scrolling, zero scroll lock) */}
      <WorkflowTree />

      {/* Clean studio 3D building layer split */}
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

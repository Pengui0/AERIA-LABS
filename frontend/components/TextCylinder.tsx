"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { scrollStore } from "@/components/SmoothScroll";
import { clamp01 } from "@/lib/sequence";

const CYLINDER_ITEMS = [
  "Fit checks",
  "Door swing",
  "Walkways",
  "Vastu",
  "DXF",
  "BOQ",
] as const;

const STEP_DEG = 60;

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

export function TextCylinder() {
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

  const runwayRef = useRef<HTMLElement | null>(null);
  const drumRef = useRef<HTMLDivElement | null>(null);
  const faceRefs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    const runway = runwayRef.current;
    const drum = drumRef.current;
    if (!isClient || !runway || !drum || reducedMotion) return;

    const state = {
      docTop: 0,
      travel: 1,
      radius: 230,
      targetBaseAngle: 0,
      currentAngle: 0,
      dampedVel: 0,
      settling: true,
    };

    const measure = () => {
      const r = runway.getBoundingClientRect();
      const vh = window.innerHeight || 900;
      state.docTop = r.top + window.scrollY;
      state.travel = Math.max(1, runway.offsetHeight - vh);
      state.radius = window.innerWidth < 768 ? 150 : 230;

      for (let i = 0; i < CYLINDER_ITEMS.length; i++) {
        const el = faceRefs.current[i];
        if (el) {
          el.style.transform = `translate3d(-50%, -50%, 0) rotateX(${
            -i * STEP_DEG
          }deg) translateZ(${state.radius}px)`;
        }
      }
      state.settling = true;
    };

    const updateTarget = () => {
      const s = scrollStore.get();
      const p = clamp01((s.scroll - state.docTop) / state.travel);
      state.targetBaseAngle = p * (CYLINDER_ITEMS.length - 1) * STEP_DEG;
      state.settling = true;
    };

    measure();
    updateTarget();

    const ro = new ResizeObserver(() => {
      measure();
      updateTarget();
    });
    ro.observe(runway);
    const unsubScroll = scrollStore.subscribe(() => {
      updateTarget();
    });

    const unsubFrame = scrollStore.subscribeFrame((_now, dt) => {
      if (!state.settling) return;

      const scrollVel = scrollStore.get().velocity;
      const targetVelBoost = Math.max(-24, Math.min(24, scrollVel * 0.45));
      state.dampedVel += (targetVelBoost - state.dampedVel) * (1 - Math.exp(-8 * dt));

      const targetTotal = state.targetBaseAngle + state.dampedVel;
      state.currentAngle += (targetTotal - state.currentAngle) * (1 - Math.exp(-10 * dt));

      drum.style.transform = `translateZ(${-state.radius}px) rotateX(${state.currentAngle.toFixed(
        3
      )}deg)`;

      // Fade back faces strictly via opacity based on cosine of facing angle
      for (let i = 0; i < CYLINDER_ITEMS.length; i++) {
        const el = faceRefs.current[i];
        if (!el) continue;
        const relDeg = state.currentAngle - i * STEP_DEG;
        const rad = (relDeg * Math.PI) / 180;
        const facing = Math.cos(rad);
        const op = facing > 0 ? 0.14 + Math.pow(facing, 1.35) * 0.86 : 0.04;
        el.style.opacity = op.toFixed(3);
      }

      if (
        Math.abs(targetTotal - state.currentAngle) < 0.04 &&
        Math.abs(state.dampedVel) < 0.04 &&
        Math.abs(scrollVel) < 0.05
      ) {
        state.settling = false;
      }
    });

    return () => {
      ro.disconnect();
      unsubScroll();
      unsubFrame();
    };
  }, [isClient, reducedMotion]);

  if (reducedMotion) {
    return (
      <section
        id="capabilities-transition"
        className="border-y border-white/10 bg-[#07080C] px-[25px] py-20 text-[#F0F1FA] [[data-theme=inverted]_&]:border-black/10 [[data-theme=inverted]_&]:bg-[#F0F1FA] [[data-theme=inverted]_&]:text-black min-[812px]:px-[max(5vw,40px)]"
      >
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-center gap-x-8 gap-y-4">
          {CYLINDER_ITEMS.map((item) => (
            <span
              key={item}
              className="text-3xl font-medium tracking-[-0.02em] text-[#F0F1FA] [[data-theme=inverted]_&]:text-black sm:text-5xl"
            >
              {item}
            </span>
          ))}
        </div>
      </section>
    );
  }

  return (
    <section
      id="capabilities-transition"
      ref={runwayRef}
      aria-label="Core checks and exports"
      className="relative h-[165vh] border-t border-white/10 bg-[#07080C] text-[#F0F1FA] [[data-theme=inverted]_&]:border-black/10 [[data-theme=inverted]_&]:bg-[#F0F1FA] [[data-theme=inverted]_&]:text-black"
    >
      <div
        data-sticky-id="cylinder"
        className="sticky top-0 flex h-screen w-full flex-col items-center justify-center overflow-hidden px-[25px] min-[812px]:px-[max(5vw,40px)]"
      >
        <p className="mb-8 text-xs font-medium text-white/45 [[data-theme=inverted]_&]:text-black/50">
          Fit checks · Door swing · Walkways · Vastu · DXF · BOQ
        </p>

        <div
          style={{ perspective: "1200px" }}
          className="relative h-[220px] w-full max-w-[1100px] sm:h-[260px]"
        >
          <div
            ref={drumRef}
            style={{ transformStyle: "preserve-3d" }}
            className="relative h-full w-full will-change-transform"
          >
            {CYLINDER_ITEMS.map((item, i) => (
              <div
                key={item}
                ref={(el) => {
                  faceRefs.current[i] = el;
                }}
                style={{
                  backfaceVisibility: "hidden",
                  transform: `translate3d(-50%, -50%, 0) rotateX(${
                    -i * STEP_DEG
                  }deg) translateZ(230px)`,
                  opacity: i === 0 ? 1 : 0.16,
                }}
                className="absolute top-1/2 left-1/2 w-full text-center will-change-[transform,opacity]"
              >
                <span
                  data-scroll-skew="true"
                  className="inline-block font-medium text-[#F0F1FA] [[data-theme=inverted]_&]:text-black"
                  style={{
                    fontSize: "clamp(46px, 7.2vw, 108px)",
                    lineHeight: 1.05,
                    letterSpacing: "-0.02em",
                  }}
                >
                  {item}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export default TextCylinder;

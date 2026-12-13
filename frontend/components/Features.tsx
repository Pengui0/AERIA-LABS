"use client";

import { useEffect, useRef, type MouseEvent } from "react";
import { createAnimatable, spring, type AnimatableObject } from "animejs";
import {
  Compass,
  DoorOpen,
  Footprints,
  IndianRupee,
  Layers,
  Ruler,
  type LucideIcon,
} from "lucide-react";
import { ScrollHeading, ScrollReveal } from "@/components/MotionPrimitives";
import { BRAND } from "@/lib/brand";
import {
  computeScrubReveal,
  easeExpoOut,
  elementViewportProgress,
} from "@/lib/motion";
import { clamp01 } from "@/lib/sequence";

interface FeatureItem {
  readonly id: string;
  readonly tag: string;
  readonly title: string;
  readonly description: string;
  readonly icon: LucideIcon;
}

const FEATURES: readonly FeatureItem[] = [
  {
    id: "integer-mm",
    tag: `01 · UNITS (${BRAND.unitLabel.toUpperCase()})`,
    title: "Integer-mm geometry",
    description:
      "Every wall (115 mm default brick partition), opening, and 90°-snapped furniture footprint stays in integer millimetres with no unit mixing.",
    icon: Ruler,
  },
  {
    id: "walkway-fit",
    tag: "02 · 750 MM PATH",
    title: "Walkway & fit checks",
    description:
      "Flags out-of-room items, overlapping footprints, split floor zones, and corridors narrower than the 750 mm minimum walkway threshold.",
    icon: Footprints,
  },
  {
    id: "door-swing",
    tag: "03 · CLEARANCE",
    title: "Door swing clearance",
    description:
      "Models hinged door arc zones using swing radius in mm and catches furniture blocking the opening before site execution.",
    icon: DoorOpen,
  },
  {
    id: "vastu-advisory",
    tag: "04 · ADVISORY",
    title: "8-sector Vastu & bylaws",
    description:
      "Maps tagged items (bed, stove) across N–NW compass sectors relative to room north_deg and surfaces editable clearance rules.",
    icon: Compass,
  },
  {
    id: "dxf-export",
    tag: "05 · R2010 DXF",
    title: "Contractor-ready DXF",
    description:
      "Exports AutoCAD R2010 DXF in millimetres with clean WALLS, OPENINGS, FURNITURE, and TEXT layers ready for site teams.",
    icon: Layers,
  },
  {
    id: "inr-boq",
    tag: `06 · ${BRAND.currencySymbol} BOQ`,
    title: "SKU-grouped ₹ BOQ",
    description:
      "Groups placed furniture by SKU, calculates quantity × unit ₹ price, and outputs an itemised bill of quantities.",
    icon: IndianRupee,
  },
] as const;

const MAX_TILT_DEG = 6;

function TiltFeatureCard({
  feature,
  index,
  registerSlot,
}: {
  readonly feature: FeatureItem;
  readonly index: number;
  readonly registerSlot: (index: number, el: HTMLDivElement | null) => void;
}) {
  const cardRef = useRef<HTMLElement | null>(null);
  const tiltAnimRef = useRef<AnimatableObject | null>(null);
  const tiltStateRef = useRef({ rx: 0, ry: 0 });
  const reducedMotionRef = useRef(false);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    reducedMotionRef.current = mediaQuery.matches;

    const cardEl = cardRef.current;
    if (!cardEl) return;

    const tiltAnim = createAnimatable(tiltStateRef.current, {
      rx: 360,
      ry: 360,
      ease: spring({ mass: 1, stiffness: 180, damping: 24 }),
      onUpdate: () => {
        if (!cardEl || reducedMotionRef.current) return;
        const { rx, ry } = tiltStateRef.current;
        cardEl.style.transform = `perspective(1000px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
      },
    });
    tiltAnimRef.current = tiltAnim;

    const onMotionChange = (e: MediaQueryListEvent) => {
      reducedMotionRef.current = e.matches;
      if (e.matches && cardEl) {
        cardEl.style.transform = "none";
      }
    };
    mediaQuery.addEventListener("change", onMotionChange);

    return () => {
      mediaQuery.removeEventListener("change", onMotionChange);
      tiltAnim.revert();
      tiltAnimRef.current = null;
    };
  }, []);

  const handleMouseMove = (event: MouseEvent<HTMLElement>) => {
    const card = cardRef.current;
    if (!card) return;
    const rect = card.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;

    card.style.setProperty("--glare-x", `${px}px`);
    card.style.setProperty("--glare-y", `${py}px`);

    if (reducedMotionRef.current || !tiltAnimRef.current) return;
    const nx = clamp01(px / Math.max(1, rect.width)) * 2 - 1;
    const ny = clamp01(py / Math.max(1, rect.height)) * 2 - 1;
    const rx = -ny * MAX_TILT_DEG;
    const ry = nx * MAX_TILT_DEG;
    tiltAnimRef.current.rx(rx);
    tiltAnimRef.current.ry(ry);
  };

  const handleMouseLeave = () => {
    if (reducedMotionRef.current || !tiltAnimRef.current) return;
    tiltAnimRef.current.rx(0);
    tiltAnimRef.current.ry(0);
  };

  const Icon = feature.icon;

  return (
    <div
      ref={(el) => registerSlot(index, el)}
      style={{
        top: `calc(5rem + ${index * 16}px)`,
        zIndex: index + 1,
      }}
      className="sticky mb-12 last:mb-0 will-change-transform sm:mb-20"
    >
      <article
        ref={cardRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        className="ds-card-opaque group p-8 transition-colors duration-200 hover:border-white/[0.14] will-change-transform"
      >
        {/* Subtle neutral glare highlight following cursor */}
        <div
          aria-hidden="true"
          style={{
            background:
              "radial-gradient(280px circle at var(--glare-x, 50%) var(--glare-y, 50%), rgba(255, 255, 255, 0.06), transparent 72%)",
          }}
          className="pointer-events-none absolute inset-0 rounded-[20px] opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        />

        <div className="relative z-10 flex flex-col gap-6">
          <div className="flex items-center justify-between gap-4">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.03] text-white/55">
              <Icon className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
            </span>
            <span className="font-measurement text-xs tracking-wider text-white/45">
              {feature.tag}
            </span>
          </div>

          <div>
            <h3 className="text-xl font-semibold tracking-tight text-white/90 sm:text-2xl">
              {feature.title}
            </h3>
            <p className="mt-3 text-[17px] leading-[1.6] text-white/60">
              {feature.description}
            </p>
          </div>
        </div>
      </article>
    </div>
  );
}

export function Features() {
  const slotRefs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduced = mediaQuery.matches;
    let rafId = 0;

    const applyStack = () => {
      rafId = 0;
      const slots = slotRefs.current;

      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i];
        if (!slot) continue;

        const enterP = elementViewportProgress(slot, 0.94, 0.66);
        const reveal = computeScrubReveal(enterP, reduced);

        let stackScale = 1;
        let stackOpacity = 1;

        if (!reduced && i < slots.length - 1) {
          const nextSlot = slots[i + 1];
          if (nextSlot) {
            const curRect = slot.getBoundingClientRect();
            const nextRect = nextSlot.getBoundingClientRect();
            const overlap = clamp01(
              (curRect.bottom - nextRect.top) /
                Math.max(1, curRect.height - 16)
            );
            const easedOverlap = easeExpoOut(overlap);
            stackScale = 1 - 0.06 * easedOverlap;
            stackOpacity = 1 - 0.4 * easedOverlap;
          }
        }

        const combinedScale = reveal.scale * stackScale;
        const combinedOpacity = reveal.opacity * stackOpacity;

        slot.style.opacity = combinedOpacity.toFixed(3);
        slot.style.transform = reduced
          ? "none"
          : `translate3d(0, ${reveal.translateY.toFixed(2)}px, 0) scale(${combinedScale.toFixed(4)})`;
        slot.style.filter =
          !reduced && reveal.blur > 0.05
            ? `blur(${reveal.blur.toFixed(2)}px)`
            : "none";
      }
    };

    const schedule = () => {
      if (!rafId) rafId = window.requestAnimationFrame(applyStack);
    };

    const onMotionChange = (e: MediaQueryListEvent) => {
      reduced = e.matches;
      schedule();
    };

    applyStack();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    mediaQuery.addEventListener("change", onMotionChange);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      mediaQuery.removeEventListener("change", onMotionChange);
    };
  }, []);

  return (
    <section
      id="features"
      className="border-t border-white/[0.08] py-24 md:py-[160px]"
      style={{ backgroundColor: "var(--bg)" }}
    >
      <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-12 px-6 lg:grid-cols-12 lg:items-start">
        <div className="lg:sticky lg:top-28 lg:col-span-5">
          <span className="font-measurement text-xs uppercase tracking-[0.18em] text-accent">
            Core Engine
          </span>
          <ScrollHeading
            text={`Built for Indian flats, contractor DXF, and ${BRAND.currencySymbol} BOQs.`}
            className="type-h2 mt-4"
          />
          <ScrollReveal>
            <p className="mt-6 text-[17px] leading-[1.6] text-white/60">
              Every rule check and export runs directly on the integer-
              {BRAND.unitLabel} room model. Scroll through the stack to inspect
              each verification pass.
            </p>
          </ScrollReveal>
        </div>

        <div className="pb-8 lg:col-span-7">
          {FEATURES.map((feature, index) => (
            <TiltFeatureCard
              key={feature.id}
              feature={feature}
              index={index}
              registerSlot={(i, el) => {
                slotRefs.current[i] = el;
              }}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

export default Features;

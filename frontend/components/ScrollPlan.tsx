"use client";

import { useEffect, useRef } from "react";
import {
  createDrawable,
  createTimeline,
  onScroll,
  scrambleText,
  stagger,
  type ScrollObserver,
  type Timeline,
} from "animejs";
import { BRAND } from "@/lib/brand";

interface PlanDimension {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly label: string;
  readonly anchor?: "start" | "middle" | "end";
  readonly accent?: boolean;
}

const PLAN_DIMENSIONS: readonly PlanDimension[] = [
  { id: "dim-total-w", x: 360, y: -28, label: "7200 mm", anchor: "middle" },
  { id: "dim-total-d", x: -46, y: 270, label: "5400 mm", anchor: "end" },
  {
    id: "dim-bedroom",
    x: 560,
    y: 42,
    label: "3200 × 3400 mm",
    anchor: "middle",
  },
  { id: "dim-bed", x: 490, y: 174, label: "1600 × 2000", anchor: "middle" },
  {
    id: "dim-walkway",
    x: 615,
    y: 158,
    label: "900 mm",
    anchor: "middle",
    accent: true,
  },
  {
    id: "dim-door",
    x: 424,
    y: 312,
    label: "900 mm",
    anchor: "start",
    accent: true,
  },
] as const;

export function ScrollPlan() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    const sectionEl = sectionRef.current;
    const svgEl = svgRef.current;
    if (!sectionEl || !svgEl) return;

    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mediaQuery.matches) {
      return;
    }

    const wallNodes = Array.from(
      svgEl.querySelectorAll<SVGGeometryElement>('[data-plan-layer="wall"]')
    );
    const detailNodes = Array.from(
      svgEl.querySelectorAll<SVGGeometryElement>('[data-plan-layer="detail"]')
    );
    const dimLineNodes = Array.from(
      svgEl.querySelectorAll<SVGGeometryElement>('[data-plan-layer="dim-line"]')
    );
    const labelNodes = Array.from(
      svgEl.querySelectorAll<SVGTextElement>("[data-plan-label]")
    );
    const originalLabels = labelNodes.map((node) => node.textContent ?? "");

    let observer: ScrollObserver | null = null;
    let timeline: Timeline | null = null;

    const cleanupMotion = () => {
      timeline?.revert();
      observer?.revert();
      timeline = null;
      observer = null;

      for (const node of [...wallNodes, ...detailNodes, ...dimLineNodes]) {
        node.removeAttribute("stroke-dasharray");
        node.removeAttribute("stroke-dashoffset");
        node.removeAttribute("pathLength");
      }
      labelNodes.forEach((node, idx) => {
        node.textContent = originalLabels[idx];
      });
    };

    const drawablesWalls = createDrawable(wallNodes, 0, 0);
    const drawablesDetails = createDrawable(detailNodes, 0, 0);
    const drawablesDims = createDrawable(dimLineNodes, 0, 0);

    observer = onScroll({
      target: sectionEl,
      enter: { container: "bottom-=80", target: "top" },
      leave: { container: "center", target: "center" },
      sync: 0.7,
    });

    timeline = createTimeline({
      autoplay: observer,
      defaults: { ease: "outCubic" },
    });

    timeline
      .add(drawablesWalls, {
        draw: "0 1",
        duration: 700,
        delay: stagger(65),
      })
      .add(
        drawablesDetails,
        {
          draw: "0 1",
          duration: 550,
          delay: stagger(45),
        },
        250
      )
      .add(
        drawablesDims,
        {
          draw: "0 1",
          duration: 450,
          delay: stagger(35),
        },
        450
      )
      .add(
        labelNodes,
        {
          textContent: scrambleText({
            chars: "0-9×m ",
            revealRate: 55,
            settleDuration: 260,
            seed: 7,
          }),
          delay: stagger(70),
        },
        520
      );

    const handleReducedMotionChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        cleanupMotion();
      }
    };
    mediaQuery.addEventListener("change", handleReducedMotionChange);

    return () => {
      mediaQuery.removeEventListener("change", handleReducedMotionChange);
      cleanupMotion();
    };
  }, []);

  return (
    <section
      id="workflow"
      ref={sectionRef}
      className="border-t border-border-subtle bg-background py-24 sm:py-32"
    >
      <div className="mx-auto max-w-6xl px-6">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <span className="font-measurement inline-block rounded-full border border-accent/40 bg-accent-muted px-3 py-1 text-[11px] font-medium tracking-wider text-accent">
              DEMO · 2D DRAFTING LAYER
            </span>
            <h2 className="mt-4 text-3xl font-semibold leading-[1.02] tracking-[-0.04em] text-foreground sm:text-5xl">
              Scroll to trace walls, swing arcs, and{" "}
              <em className="font-serif font-normal italic text-accent">
                {BRAND.unitLabel} clearances
              </em>
              .
            </h2>
          </div>
          <p className="max-w-sm text-sm leading-relaxed text-text-secondary">
            Every wall, opening, and furniture footprint stays stored in
            integer millimetres so rule checks and DXF exports stay consistent.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="rounded-2xl border border-white/10 bg-surface p-4 sm:p-7 lg:col-span-9">
            <svg
              ref={svgRef}
              viewBox="-120 -65 920 675"
              role="img"
              aria-label="Demo 2BHK floor plan in integer millimetres"
              className="h-auto w-full select-none"
            >
              {/* Outer envelope walls (7200 x 5400 mm -> 720 x 540 units) */}
              <path
                data-plan-layer="wall"
                d="M 0 0 L 720 0 L 720 540 L 180 540 M 90 540 L 0 540 L 0 0"
                fill="none"
                stroke="#e4e4e7"
                strokeWidth="4"
                strokeLinecap="square"
              />
              {/* Living / Bedroom + Kitchen vertical partition with 900 mm door gap */}
              <path
                data-plan-layer="wall"
                d="M 400 0 L 400 245 M 400 335 L 400 540"
                fill="none"
                stroke="#e4e4e7"
                strokeWidth="3.5"
                strokeLinecap="square"
              />
              {/* Bedroom / Kitchen horizontal partition with 800 mm gap */}
              <path
                data-plan-layer="wall"
                d="M 400 340 L 445 340 M 525 340 L 720 340"
                fill="none"
                stroke="#e4e4e7"
                strokeWidth="3.5"
                strokeLinecap="square"
              />

              {/* Door leaves & swing clearance arcs */}
              <path
                data-plan-layer="detail"
                d="M 90 540 L 90 450 A 90 90 0 0 1 180 540"
                fill="none"
                stroke="#e09132"
                strokeWidth="1.75"
              />
              <path
                data-plan-layer="detail"
                d="M 400 245 L 490 245 A 90 90 0 0 1 400 335"
                fill="none"
                stroke="#e09132"
                strokeWidth="1.75"
              />
              <path
                data-plan-layer="detail"
                d="M 445 340 L 445 420 A 80 80 0 0 0 525 340"
                fill="none"
                stroke="#e09132"
                strokeWidth="1.5"
              />

              {/* Bedroom furniture: Bed (1600 x 2000 mm) & Wardrobe (600 x 1800 mm) */}
              <rect
                data-plan-layer="detail"
                x="410"
                y="70"
                width="160"
                height="200"
                fill="none"
                stroke="#a1a1aa"
                strokeWidth="1.75"
              />
              <rect
                data-plan-layer="detail"
                x="660"
                y="60"
                width="60"
                height="180"
                fill="none"
                stroke="#71717a"
                strokeWidth="1.75"
              />

              {/* Living sofa + dining table outlines */}
              <rect
                data-plan-layer="detail"
                x="35"
                y="65"
                width="210"
                height="85"
                fill="none"
                stroke="#71717a"
                strokeWidth="1.5"
              />
              <rect
                data-plan-layer="detail"
                x="65"
                y="265"
                width="150"
                height="95"
                fill="none"
                stroke="#71717a"
                strokeWidth="1.5"
              />

              {/* Kitchen counter L-shape */}
              <path
                data-plan-layer="detail"
                d="M 720 400 L 655 400 L 655 480 L 430 480 L 430 540"
                fill="none"
                stroke="#71717a"
                strokeWidth="1.5"
              />

              {/* Dimension lines */}
              <line
                data-plan-layer="dim-line"
                x1="0"
                y1="-16"
                x2="720"
                y2="-16"
                stroke="#52525b"
                strokeWidth="1.25"
              />
              <line
                data-plan-layer="dim-line"
                x1="-22"
                y1="0"
                x2="-22"
                y2="540"
                stroke="#52525b"
                strokeWidth="1.25"
              />
              <line
                data-plan-layer="dim-line"
                x1="570"
                y1="170"
                x2="660"
                y2="170"
                stroke="#e09132"
                strokeWidth="1.25"
              />

              {/* Measurement labels */}
              {PLAN_DIMENSIONS.map((item) => (
                <text
                  key={item.id}
                  data-plan-label=""
                  x={item.x}
                  y={item.y}
                  textAnchor={item.anchor ?? "middle"}
                  fill={item.accent ? "#e09132" : "#a1a1aa"}
                  className="font-measurement text-[13px]"
                >
                  {item.label}
                </text>
              ))}

              {/* Static room tags */}
              <text
                x="200"
                y="215"
                textAnchor="middle"
                fill="#71717a"
                className="font-measurement text-[12px] tracking-wider"
              >
                LIVING / DINING
              </text>
              <text
                x="560"
                y="455"
                textAnchor="middle"
                fill="#71717a"
                className="font-measurement text-[12px] tracking-wider"
              >
                KITCHEN
              </text>
            </svg>
          </div>

          <aside className="hatch-pattern flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-surface p-5 lg:col-span-3">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="font-measurement text-xs uppercase tracking-wider text-text-muted">
                  Sample checks
                </span>
                <span className="font-measurement rounded border border-accent/40 bg-accent-muted px-2 py-0.5 text-[11px] text-accent">
                  DEMO
                </span>
              </div>

              <div className="rounded-lg border border-border-subtle bg-surface-elevated p-3.5">
                <p className="text-xs text-text-muted">Walkway clearance</p>
                <p className="font-measurement mt-1 text-lg text-foreground">
                  900 {BRAND.unitLabel}
                </p>
              </div>

              <div className="rounded-lg border border-border-subtle bg-surface-elevated p-3.5">
                <p className="text-xs text-text-muted">Door swing arc</p>
                <p className="font-measurement mt-1 text-lg text-foreground">
                  900 {BRAND.unitLabel}
                </p>
              </div>

              <div className="rounded-lg border border-border-subtle bg-surface-elevated p-3.5">
                <p className="text-xs text-text-muted">Vastu orientation</p>
                <p className="font-measurement mt-1 text-sm text-accent">
                  SW bed · SE kitchen
                </p>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-text-muted">
              Values shown above are illustrative demo numbers for the sample
              7200 × 5400 {BRAND.unitLabel} flat.
            </p>
          </aside>
        </div>
      </div>
    </section>
  );
}

export default ScrollPlan;

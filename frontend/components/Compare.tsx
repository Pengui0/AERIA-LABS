"use client";

import { useEffect, useRef } from "react";
import { animate, cubicBezier } from "animejs";
import { BRAND } from "@/lib/brand";

type CellTone = "included" | "planned" | "neutral";

interface CompareCell {
  readonly text: string;
  readonly tone?: CellTone;
}

interface CompareRow {
  readonly id: string;
  readonly capability: string;
  readonly brand: CompareCell;
  readonly polycam: CompareCell;
  readonly cubicasa: CompareCell;
  readonly magicplan: CompareCell;
  readonly planner5d: CompareCell;
}

const COMPARE_ROWS: readonly CompareRow[] = [
  {
    id: "capture",
    capability: "Phone walkthrough to plan",
    brand: { text: "Planned", tone: "planned" },
    polycam: { text: "LiDAR device (floor plans)" },
    cubicasa: { text: "5-min smartphone scan" },
    magicplan: { text: "AR / LiDAR / manual sketch" },
    planner5d: { text: "Manual / image upload (paid)" },
  },
  {
    id: "mep-tags",
    capability: "Switchboard & plumbing tags",
    brand: { text: "Planned", tone: "planned" },
    polycam: { text: "No" },
    cubicasa: { text: "Fixed fixtures only" },
    magicplan: { text: "Manual symbols" },
    planner5d: { text: "Manual placement" },
  },
  {
    id: "pricing",
    capability: "Free tier / paywall",
    brand: {
      text: `${BRAND.currencySymbol}0 (open stack, no paid tier)`,
      tone: "included",
    },
    polycam: { text: "Limited free; Business paid" },
    cubicasa: { text: "Lite (PNG/JPG <= 5,000 sq ft)" },
    magicplan: { text: "Starter (2 active projects)" },
    planner5d: { text: "Freemium (limited catalogue)" },
  },
  {
    id: "dxf",
    capability: `Contractor DXF (${BRAND.unitLabel})`,
    brand: { text: "Included (R2010 DXF, free)", tone: "included" },
    polycam: { text: "Paid (Business tier)" },
    cubicasa: { text: "Paid add-on (.DWG)" },
    magicplan: { text: "Paid subscription" },
    planner5d: { text: "Paid (Professional tier)" },
  },
  {
    id: "rules",
    capability: `Walkway & door-swing checks (${BRAND.unitLabel})`,
    brand: { text: "Included (750 / 900 mm)", tone: "included" },
    polycam: { text: "No" },
    cubicasa: { text: "No" },
    magicplan: { text: "Planned (unverified)" },
    planner5d: { text: "Planned (unverified)" },
  },
  {
    id: "vastu",
    capability: "Vastu & ₹ BOQ",
    brand: {
      text: `Included (advisory + ${BRAND.currencySymbol} BOQ)`,
      tone: "included",
    },
    polycam: { text: "No" },
    cubicasa: { text: "No" },
    magicplan: { text: "Custom price lists (manual)" },
    planner5d: { text: "No" },
  },
] as const;

function CellBadge({ cell }: { cell: CompareCell }) {
  if (cell.tone === "included") {
    return (
      <span className="inline-block rounded-[10px] border border-[#1A2FFB]/35 bg-[#1A2FFB]/10 px-2.5 py-1 text-xs font-medium text-[#1A2FFB]">
        {cell.text}
      </span>
    );
  }
  if (cell.tone === "planned") {
    return (
      <span className="inline-block rounded-[10px] border border-black/15 bg-black/[0.04] px-2.5 py-1 text-xs font-medium text-black/75">
        {cell.text}
      </span>
    );
  }
  return <span className="text-xs text-black/65">{cell.text}</span>;
}

export function Compare() {
  const tableCardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = tableCardRef.current;
    if (!el) return;

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) {
      el.style.opacity = "1";
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        animate(el, {
          translateY: [24, 0],
          opacity: [0, 1],
          duration: 760,
          ease: cubicBezier(0.16, 1, 0.3, 1),
        });
      },
      { threshold: 0.1 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <section
      id="pricing"
      className="below-fold-section bg-transparent px-[25px] pt-24 pb-20 text-black min-[812px]:px-[max(5vw,40px)]"
    >
      <div className="mx-auto max-w-[1440px]">
        <div
          aria-hidden="true"
          className="mb-12 flex items-center justify-between text-xs text-black/35"
        >
          <span>+</span>
          <span>+</span>
          <span>+</span>
          <span>+</span>
        </div>

        <div className="grid grid-cols-12 items-end gap-[2vw]">
          <div className="col-span-12 min-[812px]:col-span-8">
            <h2
              data-scroll-skew="true"
              className="font-medium text-black"
              style={{
                fontSize: "clamp(36px, 4.4vw, 64px)",
                lineHeight: 1.05,
                letterSpacing: "-0.02em",
              }}
            >
              Free open workflow vs global scan tools.
            </h2>
            <p className="mt-5 max-w-2xl text-base leading-[1.55] text-black/65">
              {BRAND.name} runs on free, open tooling with no paid tier. Only
              defensible capabilities are marked included; unbuilt pipeline
              stages and unverified items are marked &ldquo;planned&rdquo;.
            </p>
          </div>

          <div className="col-span-12 min-[812px]:col-span-4 min-[812px]:flex min-[812px]:justify-end">
            <div
              data-magnetic-tilt="true"
              className="grain-surface rounded-[20px] bg-[#07080C] px-7 py-5 text-[#F0F1FA] shadow-[0_12px_32px_rgba(7,8,12,0.06)] will-change-transform"
            >
              <p className="text-xs font-medium text-white/60">
                Free open plan
              </p>
              <p className="mt-2 font-medium tabular-nums text-3xl text-[#F0F1FA]">
                {BRAND.currencySymbol}0{" "}
                <span className="text-xs font-normal text-white/55">
                  / local plans &amp; DXF
                </span>
              </p>
            </div>
          </div>
        </div>

        <div data-scroll-inertia="true" data-inertia-scale="0.65" className="will-change-transform">
        <div
          ref={tableCardRef}
          className="mt-12 overflow-x-auto rounded-[20px] border border-black/10 bg-white opacity-0 shadow-[0_12px_32px_rgba(7,8,12,0.06)]"
        >
          <table className="w-full min-w-[780px] border-collapse text-left">
            <thead>
              <tr className="border-b border-black/10">
                <th
                  scope="col"
                  className="px-6 py-4 text-xs font-medium text-black/55"
                >
                  Capability
                </th>
                <th
                  scope="col"
                  className="border-x border-black/10 bg-[#1A2FFB]/[0.04] px-6 py-4 text-xs font-semibold text-[#1A2FFB]"
                >
                  {BRAND.name}
                </th>
                <th
                  scope="col"
                  className="px-6 py-4 text-xs font-medium text-black/65"
                >
                  Polycam
                </th>
                <th
                  scope="col"
                  className="px-6 py-4 text-xs font-medium text-black/65"
                >
                  CubiCasa
                </th>
                <th
                  scope="col"
                  className="px-6 py-4 text-xs font-medium text-black/65"
                >
                  Magicplan
                </th>
                <th
                  scope="col"
                  className="px-6 py-4 text-xs font-medium text-black/65"
                >
                  Planner 5D
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/10">
              {COMPARE_ROWS.map((row) => (
                <tr
                  key={row.id}
                  className="transition-colors duration-200 hover:bg-black/[0.02]"
                >
                  <th
                    scope="row"
                    className="px-6 py-4 text-[15px] font-normal text-black"
                  >
                    {row.capability}
                  </th>
                  <td className="border-x border-black/10 bg-[#1A2FFB]/[0.03] px-6 py-4">
                    <CellBadge cell={row.brand} />
                  </td>
                  <td className="px-6 py-4">
                    <CellBadge cell={row.polycam} />
                  </td>
                  <td className="px-6 py-4">
                    <CellBadge cell={row.cubicasa} />
                  </td>
                  <td className="px-6 py-4">
                    <CellBadge cell={row.magicplan} />
                  </td>
                  <td className="px-6 py-4">
                    <CellBadge cell={row.planner5d} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </div>

        <p className="mt-4 text-xs text-black/50">
          Comparison reflects publicly documented capabilities. Non-default or
          unverified items are labelled &ldquo;planned&rdquo; or
          &ldquo;unverified&rdquo;.
        </p>
      </div>
    </section>
  );
}

export default Compare;

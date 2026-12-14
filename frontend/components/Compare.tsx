"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { animate, cubicBezier } from "animejs";
import { ChevronRight, Search } from "lucide-react";
import { BRAND } from "@/lib/brand";

type AuditStatus = "included" | "planned" | "paywall-gap";

interface AuditRow {
  readonly id: string;
  readonly check: string;
  readonly runId: string;
  readonly owner: string;
  readonly status: AuditStatus;
  readonly statusLabel: string;
  readonly peersScan: string;
  readonly peersCad: string;
  readonly detail: string;
  readonly artifacts: readonly string[];
}

const AUDIT_ROWS: readonly AuditRow[] = [
  {
    id: "dxf",
    check: `Layered CAD export (${BRAND.unitLabel})`,
    runId: "SPEC-01",
    owner: `${BRAND.name} · Working`,
    status: "included",
    statusLabel: "Included",
    peersScan: "Paid (Business)",
    peersCad: "Paid subscription",
    detail:
      "Exports clean R2010 DXF drawings in integer millimetres using dedicated layers for walls, openings, furniture, and text tags without any subscription fee.",
    artifacts: ["ezdxf.R2010", "layer.A-WALL", "layer.A-FURN", "unit.mm"],
  },
  {
    id: "rules",
    check: `Walkway & door-swing sweeps (${BRAND.unitLabel})`,
    runId: "SPEC-02",
    owner: `${BRAND.name} · Working`,
    status: "included",
    statusLabel: "Included",
    peersScan: "Not checked",
    peersCad: "Unverified / none",
    detail:
      "Continuously validates 750 mm minimum walking corridors, room boundary containment, and 900 mm hinged door sweep arcs on every furniture placement move.",
    artifacts: ["rule.walkway_750", "rule.door_swing", "rule.bounds_fit"],
  },
  {
    id: "pricing",
    check: "Zero-paywall open execution stack",
    runId: "SPEC-03",
    owner: `${BRAND.name} · Free`,
    status: "paywall-gap",
    statusLabel: "Paywall in peers",
    peersScan: "Lite / metered",
    peersCad: "2-project cap",
    detail:
      "Global scan tools lock DXF/DWG downloads and multi-project workflows behind paid seats or per-scan credits. This product keeps core planning and exports ₹0.",
    artifacts: ["license.open_stack", "cost.zero_tier", "boq.local_calc"],
  },
  {
    id: "vastu",
    check: "8-zone Vastu & itemised ₹ BOQ",
    runId: "SPEC-04",
    owner: `${BRAND.name} · Working`,
    status: "included",
    statusLabel: "Included",
    peersScan: "Not supported",
    peersCad: "Manual list only",
    detail:
      "Maps bedroom, wardrobe, and kitchen units across eight compass orientations (advisory guidance only) while summing placed SKU quantities directly in Indian rupees.",
    artifacts: ["vastu.eight_zone", "boq.rupee_ledger", "report.qty_sum"],
  },
  {
    id: "capture",
    check: "Phone walkthrough to editable plan",
    runId: "SPEC-05",
    owner: "Pipeline · Roadmap",
    status: "planned",
    statusLabel: "Planned",
    peersScan: "LiDAR / 5-min",
    peersCad: "AR / manual",
    detail:
      "Automatic monocular phone video reconstruction into editable walls is in active pipeline development and clearly marked planned; today users size rooms directly in mm.",
    artifacts: ["video.walkthrough", "status.planned", "manual.mm_fallback"],
  },
  {
    id: "mep",
    check: "Switchboard & plumbing wall tags",
    runId: "SPEC-06",
    owner: "Pipeline · Roadmap",
    status: "planned",
    statusLabel: "Planned",
    peersScan: "Fixed fixtures",
    peersCad: "Manual symbols",
    detail:
      "Tagging concealed electrical switchboards, wet plumbing points, and structural beams directly on captured frames is scheduled next before automated extraction locks.",
    artifacts: ["tag.switchboard", "tag.plumbing", "status.planned"],
  },
] as const;

function StatusText({ status, label }: { status: AuditStatus; label: string }) {
  if (status === "included") {
    return <span className="text-xs font-medium text-[#0F8B58]">{label}</span>;
  }
  if (status === "paywall-gap") {
    return <span className="text-xs font-medium text-[#D93025]">{label}</span>;
  }
  return <span className="text-xs font-medium text-[#B86E00]">{label}</span>;
}

export function Compare() {
  const tableCardRef = useRef<HTMLDivElement | null>(null);
  const [query, setQuery] = useState("");
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({
    dxf: true,
    pricing: true,
  });

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return AUDIT_ROWS;
    return AUDIT_ROWS.filter(
      (row) =>
        row.check.toLowerCase().includes(q) ||
        row.runId.toLowerCase().includes(q) ||
        row.statusLabel.toLowerCase().includes(q) ||
        row.peersScan.toLowerCase().includes(q) ||
        row.peersCad.toLowerCase().includes(q) ||
        row.detail.toLowerCase().includes(q) ||
        row.artifacts.some((tag) => tag.toLowerCase().includes(q))
    );
  }, [query]);

  const toggleRow = (id: string) => {
    setExpandedIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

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
              {BRAND.name} runs on free, open tooling with no paid tier. Inspect
              every check below: working capabilities are marked included, and
              pipeline capture stages remain honestly marked planned.
            </p>
          </div>

          <div className="col-span-12 min-[812px]:col-span-4 min-[812px]:flex min-[812px]:justify-end">
            <div
              data-magnetic-tilt="true"
              className="rounded-[20px] border border-black/10 bg-white px-7 py-5 text-black shadow-[0_12px_32px_rgba(7,8,12,0.06)] will-change-transform"
            >
              <p className="text-xs font-medium text-black/55">
                Free open plan
              </p>
              <p className="mt-2 font-medium tabular-nums text-3xl text-[#1A2FFB]">
                {BRAND.currencySymbol}0{" "}
                <span className="text-xs font-normal text-black/55">
                  / local plans &amp; DXF
                </span>
              </p>
            </div>
          </div>
        </div>

        {/* Light-surface Data Table 4 searchable, expandable audit matrix */}
        <div
          data-scroll-inertia="true"
          data-inertia-scale="0.6"
          className="mt-12 will-change-transform"
        >
          <div
            ref={tableCardRef}
            className="overflow-hidden rounded-[20px] border border-black/10 bg-white text-black opacity-0 shadow-[0_18px_48px_rgba(7,8,12,0.06)]"
          >
            {/* Top Toolbar */}
            <div className="flex flex-col justify-between gap-4 border-b border-black/10 px-6 py-4 sm:flex-row sm:items-center">
              <h3 className="text-[15px] font-medium text-black">
                Capability checks &amp; competitor comparison
              </h3>
              <label className="relative flex w-full items-center sm:w-64">
                <Search
                  className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-black/40"
                  strokeWidth={1.7}
                />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search checks"
                  aria-label="Search workflow checks"
                  className="h-9 w-full rounded-[10px] border border-black/10 bg-[#F0F1FA]/70 pl-9 pr-3 text-xs text-black placeholder:text-black/45 focus:border-[#1A2FFB] focus:bg-white focus:outline-none"
                />
              </label>
            </div>

            {/* Table Content */}
            <div className="overflow-x-auto">
              <div className="min-w-[760px]">
                {/* Header Row */}
                <div className="grid grid-cols-12 items-center border-b border-black/10 px-6 py-3 text-xs font-medium text-black/45">
                  <div className="col-span-5 pl-7">Check</div>
                  <div className="col-span-2">Scope</div>
                  <div className="col-span-2">Result</div>
                  <div className="col-span-2">Polycam / CubiCasa</div>
                  <div className="col-span-1 text-right">Others</div>
                </div>

                {/* Expandable Accordion Rows */}
                <div className="divide-y divide-black/[0.08]">
                  {filteredRows.length === 0 ? (
                    <div className="px-6 py-10 text-center text-sm text-black/50">
                      No checks matched &ldquo;{query}&rdquo;.
                    </div>
                  ) : (
                    filteredRows.map((row) => {
                      const isOpen = Boolean(expandedIds[row.id]);
                      const isHighlight = row.status === "paywall-gap";
                      return (
                        <div
                          key={row.id}
                          className={
                            isHighlight
                              ? "border-l-2 border-l-[#D93025] bg-[#FF4C41]/[0.05] transition-colors duration-200"
                              : "transition-colors duration-200 hover:bg-[#F0F1FA]/50"
                          }
                        >
                          <button
                            type="button"
                            onClick={() => toggleRow(row.id)}
                            aria-expanded={isOpen}
                            className="grid w-full grid-cols-12 items-center px-6 py-4 text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#1A2FFB]"
                          >
                            <div className="col-span-5 flex items-start gap-3 pr-3">
                              <ChevronRight
                                className={`mt-0.5 h-4 w-4 shrink-0 text-black/40 transition-transform duration-200 ${
                                  isOpen ? "rotate-90 text-[#1A2FFB]" : ""
                                }`}
                                strokeWidth={1.7}
                              />
                              <div>
                                <div className="text-[14px] font-medium text-black">
                                  {row.check}
                                </div>
                                <div className="mt-0.5 text-[11px] tabular-nums text-black/45">
                                  {row.runId}
                                </div>
                              </div>
                            </div>

                            <div className="col-span-2 pr-2 text-xs text-black/65">
                              {row.owner}
                            </div>

                            <div className="col-span-2 pr-2">
                              <StatusText
                                status={row.status}
                                label={row.statusLabel}
                              />
                            </div>

                            <div className="col-span-2 pr-2 text-xs text-black/60">
                              {row.peersScan}
                            </div>

                            <div className="col-span-1 text-right text-xs text-black/55">
                              {row.peersCad}
                            </div>
                          </button>

                          {isOpen && (
                            <div className="border-t border-black/[0.06] bg-[#F7F8FC] px-6 py-4 pl-[52px]">
                              <p className="max-w-3xl text-xs leading-[1.6] text-black/75">
                                {row.detail}
                              </p>
                              <div className="mt-3 flex flex-wrap gap-2">
                                {row.artifacts.map((artifact) => (
                                  <span
                                    key={artifact}
                                    className="rounded-[6px] border border-black/10 bg-white px-2.5 py-1 text-xs tabular-nums text-black/75"
                                  >
                                    {artifact}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            {/* Footer summary */}
            <div className="flex flex-col justify-between gap-2 border-t border-black/10 px-6 py-3.5 text-xs text-black/45 sm:flex-row sm:items-center">
              <span className="tabular-nums">
                Showing {filteredRows.length} of {AUDIT_ROWS.length} workflow checks
              </span>
              <span>Click any row to inspect technical scope</span>
            </div>
          </div>
        </div>

        <p className="mt-4 text-xs text-black/50">
          Comparison reflects publicly documented capabilities across Polycam,
          CubiCasa, Magicplan, and Planner 5D. Unbuilt or unverified items are
          labelled &ldquo;planned&rdquo; or &ldquo;unverified&rdquo;.
        </p>
      </div>
    </section>
  );
}

export default Compare;

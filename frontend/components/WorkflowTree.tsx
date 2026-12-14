"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  Camera,
  Box,
  MoveHorizontal,
  DoorOpen,
  Compass,
  FileCode2,
  IndianRupee,
} from "lucide-react";
import { themeStore } from "@/lib/themeStore";

type NodeTone = "working" | "planned";

interface TreeNodeSpec {
  readonly id: string;
  readonly col: 0 | 1 | 2 | 3;
  readonly step: string;
  readonly title: string;
  readonly summary: string;
  readonly detail: string;
  readonly tone: NodeTone;
  readonly parents: readonly string[];
  readonly icon: "camera" | "box" | "walkway" | "door" | "vastu" | "dxf" | "boq";
}

const TREE_NODES: readonly TreeNodeSpec[] = [
  {
    id: "scan",
    col: 0,
    step: "01 · Capture",
    title: "Phone flat walkthrough",
    summary: "Walls, openings & risers",
    detail:
      "Walk through an empty flat once. Structural proportions and switchboard / plumbing tags form an editable integer-millimetre baseline. Verify dimensions on site before ordering.",
    tone: "planned",
    parents: [],
    icon: "camera",
  },
  {
    id: "layout",
    col: 1,
    step: "02 · Arrange",
    title: "Parametric furniture",
    summary: "True-scale mm placement",
    detail:
      "Drop Indian beds, wardrobes, sofas, dining sets, and modular kitchen counters in integer millimetres with clean 90-degree rotation snapping.",
    tone: "working",
    parents: ["scan"],
    icon: "box",
  },
  {
    id: "walkway",
    col: 2,
    step: "03a · Rule",
    title: "Walkways & room fit",
    summary: "750 mm clear passage",
    detail:
      "Continuously checks every piece stays inside room walls without overlap and preserves minimum 750 mm clear movement corridors.",
    tone: "working",
    parents: ["layout"],
    icon: "walkway",
  },
  {
    id: "swing",
    col: 2,
    step: "03b · Rule",
    title: "Door swing clearance",
    summary: "900 mm arc sweep",
    detail:
      "Sweeps hinged doors across their full swing radius and flags wardrobe, bed, or kitchen clashes before carpentry starts.",
    tone: "working",
    parents: ["layout"],
    icon: "door",
  },
  {
    id: "vastu",
    col: 2,
    step: "03c · Guidance",
    title: "8-zone Vastu check",
    summary: "North-oriented advisory",
    detail:
      "Evaluates beds, wardrobes, and kitchen units across eight directional sectors relative to room north as non-blocking advisory guidance.",
    tone: "working",
    parents: ["layout"],
    icon: "vastu",
  },
  {
    id: "dxf",
    col: 3,
    step: "04a · Output",
    title: "Contractor R2010 DXF",
    summary: "Separate CAD layers",
    detail:
      "Generates an AutoCAD R2010 DXF drawing in millimetres with clean dedicated layers (walls, openings, furniture, labels) ready for site drafting.",
    tone: "working",
    parents: ["walkway", "swing", "vastu"],
    icon: "dxf",
  },
  {
    id: "boq",
    col: 3,
    step: "04b · Output",
    title: "Itemised ₹ BOQ",
    summary: "Grouped quantities & cost",
    detail:
      "Groups every placed unit cleanly, multiplies by unit pricing in Indian rupees, and sums a contractor-ready bill of quantities.",
    tone: "working",
    parents: ["walkway", "swing", "vastu"],
    icon: "boq",
  },
] as const;

interface EdgePath {
  readonly key: string;
  readonly from: string;
  readonly to: string;
  readonly d: string;
}

function NodeGlyph({ icon }: { icon: TreeNodeSpec["icon"] }) {
  const cls = "h-4 w-4 shrink-0";
  switch (icon) {
    case "camera":
      return <Camera className={cls} strokeWidth={1.6} />;
    case "box":
      return <Box className={cls} strokeWidth={1.6} />;
    case "walkway":
      return <MoveHorizontal className={cls} strokeWidth={1.6} />;
    case "door":
      return <DoorOpen className={cls} strokeWidth={1.6} />;
    case "vastu":
      return <Compass className={cls} strokeWidth={1.6} />;
    case "dxf":
      return <FileCode2 className={cls} strokeWidth={1.6} />;
    case "boq":
      return <IndianRupee className={cls} strokeWidth={1.6} />;
  }
}

export function WorkflowTree() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [selectedId, setSelectedId] = useState<string>("layout");
  const [edges, setEdges] = useState<readonly EdgePath[]>([]);
  const themeMode = useSyncExternalStore(
    themeStore.subscribe,
    themeStore.get,
    () => "light" as const
  );
  const isInverted = themeMode === "inverted";

  const computeEdges = useCallback(() => {
    const wrap = containerRef.current;
    if (!wrap || window.innerWidth < 1024) {
      setEdges([]);
      return;
    }
    const wrapRect = wrap.getBoundingClientRect();
    const next: EdgePath[] = [];

    for (const node of TREE_NODES) {
      if (node.parents.length === 0) continue;
      const toEl = cardRefs.current[node.id];
      if (!toEl) continue;
      const toRect = toEl.getBoundingClientRect();
      const x2 = toRect.left - wrapRect.left;
      const y2 = toRect.top - wrapRect.top + toRect.height * 0.5;

      for (const pid of node.parents) {
        const fromEl = cardRefs.current[pid];
        if (!fromEl) continue;
        const fromRect = fromEl.getBoundingClientRect();
        const x1 = fromRect.right - wrapRect.left;
        const y1 = fromRect.top - wrapRect.top + fromRect.height * 0.5;
        const dx = Math.max(24, (x2 - x1) * 0.52);
        next.push({
          key: `${pid}->${node.id}`,
          from: pid,
          to: node.id,
          d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + dx).toFixed(1)} ${y1.toFixed(
            1
          )}, ${(x2 - dx).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`,
        });
      }
    }
    setEdges(next);
  }, []);

  useEffect(() => {
    computeEdges();
    const wrap = containerRef.current;
    if (!wrap) return;
    const ro = new ResizeObserver(computeEdges);
    ro.observe(wrap);
    window.addEventListener("resize", computeEdges, { passive: true });
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", computeEdges);
    };
  }, [computeEdges]);

  // Highlight selected node, direct ancestors, and direct descendants
  const highlightedNodes = new Set<string>([selectedId]);
  const selectedSpec = TREE_NODES.find((n) => n.id === selectedId) ?? TREE_NODES[1];
  for (const pid of selectedSpec.parents) highlightedNodes.add(pid);
  for (const node of TREE_NODES) {
    if (node.parents.includes(selectedId)) highlightedNodes.add(node.id);
  }

  const columns: readonly TreeNodeSpec[][] = [
    TREE_NODES.filter((n) => n.col === 0),
    TREE_NODES.filter((n) => n.col === 1),
    TREE_NODES.filter((n) => n.col === 2),
    TREE_NODES.filter((n) => n.col === 3),
  ];

  return (
    <div className="mx-auto mt-12 max-w-[1440px] px-[25px] min-[812px]:px-[max(5vw,40px)]">
      {/* Tree canvas */}
      <div
        ref={containerRef}
        className="relative rounded-[20px] border border-black/10 bg-white/85 p-6 shadow-[0_18px_48px_rgba(7,8,12,0.05)] [[data-theme=inverted]_&]:border-white/10 [[data-theme=inverted]_&]:bg-[#0B0C11]/95 sm:p-8 lg:p-10"
      >
        <style>{`
          @keyframes treePulseFlow {
            to { stroke-dashoffset: -28; }
          }
          .tree-edge-active {
            stroke-dasharray: 8 6;
            animation: treePulseFlow 1.4s linear infinite;
          }
          @media (prefers-reduced-motion: reduce) {
            .tree-edge-active { animation: none; stroke-dasharray: none; }
          }
        `}</style>

        {/* Desktop curved Bezier tree branches connecting stage nodes */}
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hidden h-full w-full lg:block"
        >
          {edges.map((edge) => {
            const isActive =
              edge.from === selectedId || edge.to === selectedId;
            return (
              <path
                key={edge.key}
                d={edge.d}
                fill="none"
                stroke={
                  isActive
                    ? isInverted
                      ? "#4DA3FF"
                      : "#1A2FFB"
                    : isInverted
                    ? "rgba(255,255,255,0.16)"
                    : "rgba(0,0,0,0.12)"
                }
                strokeWidth={isActive ? 2 : 1.35}
                className={isActive ? "tree-edge-active" : ""}
              />
            );
          })}
        </svg>

        {/* 4-column interactive pipeline grid */}
        <div className="relative z-10 grid grid-cols-1 items-center gap-6 lg:grid-cols-4 lg:gap-10">
          {columns.map((colNodes, colIdx) => (
            <div key={colIdx} className="flex flex-col gap-4">
              {colNodes.map((node) => {
                const isSelected = node.id === selectedId;
                const isConnected = highlightedNodes.has(node.id);
                return (
                  <button
                    key={node.id}
                    ref={(el) => {
                      cardRefs.current[node.id] = el;
                    }}
                    type="button"
                    data-magnetic-tilt="true"
                    onClick={() => setSelectedId(node.id)}
                    onMouseEnter={() => setSelectedId(node.id)}
                    aria-pressed={isSelected}
                    className={`group flex flex-col gap-2 rounded-[16px] border p-4 text-left transition-colors duration-200 will-change-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1A2FFB] ${
                      isSelected
                        ? "border-[#1A2FFB] bg-[#1A2FFB]/[0.05] [[data-theme=inverted]_&]:border-[#4DA3FF] [[data-theme=inverted]_&]:bg-[#4DA3FF]/10"
                        : isConnected
                        ? "border-black/25 bg-white [[data-theme=inverted]_&]:border-white/25 [[data-theme=inverted]_&]:bg-[#141724]"
                        : "border-black/10 bg-white/80 hover:border-black/25 [[data-theme=inverted]_&]:border-white/10 [[data-theme=inverted]_&]:bg-[#10121B]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs font-medium ${
                          isSelected
                            ? "text-[#1A2FFB] [[data-theme=inverted]_&]:text-[#4DA3FF]"
                            : "text-black/45 [[data-theme=inverted]_&]:text-white/50"
                        }`}
                      >
                        {node.step}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          node.tone === "planned"
                            ? "border border-black/10 bg-black/[0.04] text-black/65 [[data-theme=inverted]_&]:border-white/15 [[data-theme=inverted]_&]:bg-white/[0.06] [[data-theme=inverted]_&]:text-white/70"
                            : "border border-[#1A2FFB]/25 bg-[#1A2FFB]/[0.08] text-[#1A2FFB] [[data-theme=inverted]_&]:border-[#4DA3FF]/35 [[data-theme=inverted]_&]:bg-[#4DA3FF]/15 [[data-theme=inverted]_&]:text-[#4DA3FF]"
                        }`}
                      >
                        {node.tone === "planned" ? "Planned" : "Working"}
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <span
                        className={
                          isSelected
                            ? "text-[#1A2FFB] [[data-theme=inverted]_&]:text-[#4DA3FF]"
                            : "text-black/75 [[data-theme=inverted]_&]:text-white/80"
                        }
                      >
                        <NodeGlyph icon={node.icon} />
                      </span>
                      <span className="text-[15px] font-medium text-black [[data-theme=inverted]_&]:text-[#F0F1FA]">
                        {node.title}
                      </span>
                    </div>

                    <p className="text-xs text-black/55 [[data-theme=inverted]_&]:text-white/55">
                      {node.summary}
                    </p>
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        {/* Active node explanation drawer */}
        <div
          data-scroll-inertia="true"
          data-inertia-scale="0.55"
          className="relative z-10 mt-8 flex flex-col justify-between gap-3 border-t border-black/10 pt-5 will-change-transform [[data-theme=inverted]_&]:border-white/10 sm:flex-row sm:items-center"
        >
          <div className="flex items-center gap-3">
            <span className="rounded-full bg-[#1A2FFB] px-2.5 py-0.5 text-xs font-medium text-white">
              {selectedSpec.step}
            </span>
            <h3 className="text-base font-medium text-black [[data-theme=inverted]_&]:text-[#F0F1FA]">
              {selectedSpec.title}
            </h3>
          </div>
          <p className="max-w-2xl text-sm leading-[1.55] text-black/70 [[data-theme=inverted]_&]:text-white/70">
            {selectedSpec.detail}
          </p>
        </div>
      </div>
    </div>
  );
}

export default WorkflowTree;

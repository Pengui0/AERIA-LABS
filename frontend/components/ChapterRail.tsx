"use client";

import { useEffect, useRef } from "react";
import { scrollStore } from "@/components/SmoothScroll";

interface RailNode {
  readonly id: string;
  readonly label: string;
  readonly dark: boolean;
}

const RAIL_SECTIONS: readonly RailNode[] = [
  { id: "overview", label: "Scan", dark: true },
  { id: "capabilities-transition", label: "Index", dark: true },
  { id: "features", label: "Checks", dark: true },
  { id: "workflow", label: "Layers", dark: false },
  { id: "pricing", label: "Compare", dark: false },
  { id: "faq", label: "Footer", dark: false },
] as const;

export function ChapterRail() {
  const railRef = useRef<HTMLElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const dotRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const topsRef = useRef<number[]>([]);

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;

    let activeIdx = 0;

    const measure = () => {
      topsRef.current = RAIL_SECTIONS.map((sec) => {
        const el = document.getElementById(sec.id);
        return el ? el.getBoundingClientRect().top + window.scrollY : 0;
      });
    };

    const sync = (s = scrollStore.get()) => {
      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleY(${s.progress.toFixed(4)})`;
      }

      const probe = s.scroll + window.innerHeight * 0.42;
      let nextIdx = 0;
      for (let i = 0; i < topsRef.current.length; i++) {
        if (probe >= topsRef.current[i]) {
          nextIdx = i;
        }
      }

      const darkStr = RAIL_SECTIONS[nextIdx].dark ? "true" : "false";
      if (rail.dataset.dark !== darkStr) {
        rail.dataset.dark = darkStr;
      }

      if (nextIdx !== activeIdx) {
        activeIdx = nextIdx;
        for (let i = 0; i < RAIL_SECTIONS.length; i++) {
          const btn = dotRefs.current[i];
          if (!btn) continue;
          const act = i === nextIdx ? "true" : "false";
          if (btn.dataset.active !== act) {
            btn.dataset.active = act;
            btn.setAttribute("aria-current", i === nextIdx ? "location" : "false");
          }
        }
      }
    };

    measure();
    sync();

    const ro = new ResizeObserver(() => {
      measure();
      sync();
    });
    ro.observe(document.documentElement);

    const onResize = () => {
      measure();
      sync();
    };
    window.addEventListener("resize", onResize, { passive: true });
    const unsub = scrollStore.subscribe(sync);

    return () => {
      ro.disconnect();
      unsub();
      window.removeEventListener("resize", onResize);
    };
  }, []);

  const jumpTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      scrollStore.scrollTo(el);
    }
  };

  return (
    <aside
      ref={railRef}
      data-dark="true"
      aria-label="Page sections"
      className="group fixed top-1/2 right-4 z-30 hidden -translate-y-1/2 flex-col items-center gap-3 min-[1024px]:flex"
    >
      <div className="relative flex flex-col items-center gap-4 py-1">
        {/* Continuous vertical progress line behind dots */}
        <div
          aria-hidden="true"
          className="absolute top-2 bottom-2 w-[1.5px] overflow-hidden bg-black/15 group-data-[dark=true]:bg-white/20"
        >
          <div
            ref={progressBarRef}
            style={{ transform: "scaleY(0)" }}
            className="h-full w-full origin-top bg-[#1A2FFB] will-change-transform group-data-[dark=true]:bg-[#F5A623]"
          />
        </div>

        {RAIL_SECTIONS.map((sec, i) => (
          <button
            key={sec.id}
            ref={(el) => {
              dotRefs.current[i] = el;
            }}
            type="button"
            data-active={i === 0 ? "true" : "false"}
            onClick={() => jumpTo(sec.id)}
            aria-label={`Jump to ${sec.label}`}
            title={sec.label}
            className="group/dot relative z-10 flex h-5 w-5 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-[#F5A623]"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-black/35 transition-transform duration-300 ease-[cubic-bezier(.16,1,.3,1)] group-hover/dot:scale-150 group-data-[dark=true]:bg-white/40 group-data-[active=true]/dot:scale-150 group-data-[active=true]/dot:bg-[#1A2FFB] group-data-[dark=true]:group-data-[active=true]/dot:bg-[#F5A623]" />
          </button>
        ))}
      </div>
    </aside>
  );
}

export default ChapterRail;

"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SmoothScroll } from "@/components/SmoothScroll";
import { ExplodedLayers } from "@/components/ExplodedLayers";
import { Stage, wakeStage } from "@/components/webgl/Stage";
import { BRAND } from "@/lib/brand";

export default function DevLayersPage() {
  const [sliderValue, setSliderValue] = useState(0);
  const targetProgressRef = useRef(0);

  const handleSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number.parseFloat(e.target.value);
    setSliderValue(val);
    targetProgressRef.current = val;
    wakeStage(600);
  };

  return (
    <div className="min-h-screen px-[25px] py-10 text-black min-[812px]:px-[max(5vw,40px)]">
      <SmoothScroll />
      <Stage />

      <div className="mx-auto max-w-[1200px] space-y-6">
        <header className="relative z-10 flex flex-wrap items-center justify-between gap-4 border-b border-black/10 pb-5">
          <div className="flex items-center gap-4">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-black/70 transition-opacity hover:text-black"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              Back
            </Link>
            <span className="text-sm font-medium text-black/60">
              {BRAND.name} — Exploded layers
            </span>
          </div>
        </header>

        <div className="relative h-[440px] w-full overflow-hidden rounded-[20px] bg-[#07080C] sm:h-[540px]">
          <ExplodedLayers
            targetProgressRef={targetProgressRef}
            className="h-full w-full"
          />
        </div>

        <div className="relative z-10 rounded-[20px] border border-black/10 bg-white/85 p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <label
              htmlFor="scrub-slider"
              className="text-sm font-medium text-black/80 tabular-nums"
            >
              Scroll progress ({Math.round(sliderValue * 100)}%)
            </label>
          </div>

          <input
            id="scrub-slider"
            type="range"
            min={0}
            max={1}
            step={0.002}
            value={sliderValue}
            onChange={handleSliderChange}
            className="mt-4 h-2 w-full cursor-pointer accent-[#1A2FFB]"
          />

          <div className="mt-3 flex justify-between text-xs text-black/55">
            <span>Hero view</span>
            <span>Crossfade</span>
            <span>Separated layers</span>
            <span>Assembled</span>
          </div>
        </div>
      </div>
    </div>
  );
}

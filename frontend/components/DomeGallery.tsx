"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { X } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { scrollStore } from "@/components/SmoothScroll";

interface FeatureDetail {
  readonly id: string;
  readonly imageSrc: string;
  readonly title: string;
  readonly line: string;
}

const FEATURES: readonly FeatureDetail[] = [
  {
    id: "fit-checks",
    imageSrc: "/images/card-1.webp",
    title: "Fit checks",
    line: "Verifies every placed piece stays inside room boundaries with zero footprint overlap.",
  },
  {
    id: "door-swing",
    imageSrc: "/images/card-2.webp",
    title: "Door swing",
    line: "Sweeps each hinged door by its swing radius and flags blocked opening arcs early.",
  },
  {
    id: "walkways",
    imageSrc: "/images/card-3.webp",
    title: "Walkways",
    line: "Checks clear walking corridors against the 750 mm clearance rule across rooms.",
  },
  {
    id: "vastu",
    imageSrc: "/images/card-4.webp",
    title: "Vastu",
    line: "Evaluates eight-sector compass alignment for beds, wardrobes, and kitchen counters.",
  },
  {
    id: "cad-export",
    imageSrc: "/images/card-5.webp",
    title: "CAD export",
    line: "Outputs layered millimetre DXF drawings separating walls, openings, and furniture.",
  },
  {
    id: "boq",
    imageSrc: "/images/card-6.webp",
    title: "BOQ",
    line: `Tallies placed catalogue pieces by unit ${BRAND.currencySymbol} pricing for transparent execution budgets.`,
  },
] as const;

interface DomeTile {
  readonly index: number;
  readonly feature: FeatureDetail;
  readonly yawDeg: number;
  readonly pitchDeg: number;
  readonly objectPos: string;
}

const OBJECT_POSITIONS = [
  "50% 50%",
  "32% 45%",
  "68% 45%",
  "45% 62%",
] as const;

// 3 rings x 8 tiles = 24 tiles lining the interior sphere surface
const PITCH_RINGS = [-22, 0, 22] as const;
const COLS_PER_RING = 8;

const DOME_TILES: readonly DomeTile[] = PITCH_RINGS.flatMap((pitchDeg, ringIdx) =>
  Array.from({ length: COLS_PER_RING }, (_, colIdx) => {
    const index = ringIdx * COLS_PER_RING + colIdx;
    const yawOffset = ringIdx % 2 === 1 ? 22.5 : 0;
    return {
      index,
      feature: FEATURES[index % FEATURES.length],
      yawDeg: colIdx * (360 / COLS_PER_RING) - 180 + yawOffset,
      pitchDeg,
      objectPos: OBJECT_POSITIONS[(ringIdx + colIdx) % OBJECT_POSITIONS.length],
    };
  })
);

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

function wrapAngle180(deg: number): number {
  let d = ((deg + 180) % 360 + 360) % 360 - 180;
  if (d === -180) d = 180;
  return d;
}

export function DomeGallery() {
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

  const sectionRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const sphereRef = useRef<HTMLDivElement | null>(null);
  const tileBtnRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const [selectedTile, setSelectedTile] = useState<DomeTile | null>(null);

  const physicsRef = useRef({
    yaw: 0,
    pitch: 0,
    velYaw: 0,
    velPitch: 0,
    radius: 660,
    dragging: false,
    dragDistance: 0,
    lastX: 0,
    lastY: 0,
    targetLockYaw: null as number | null,
    targetLockPitch: null as number | null,
    tiltDeg: 0,
    visible: true,
  });

  useEffect(() => {
    if (!selectedTile) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedTile(null);
        physicsRef.current.targetLockYaw = null;
        physicsRef.current.targetLockPitch = null;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedTile]);

  useEffect(() => {
    const section = sectionRef.current;
    const stage = stageRef.current;
    const sphere = sphereRef.current;
    if (!isClient || !section || !stage || !sphere || reducedMotion) return;

    const p = physicsRef.current;

    const applyTileGeometry = () => {
      p.radius = window.innerWidth < 768 ? 420 : 660;
      for (const tile of DOME_TILES) {
        const el = tileBtnRefs.current[tile.index];
        if (!el) continue;
        el.style.transform = `translate3d(-50%, -50%, 0) rotateY(${tile.yawDeg}deg) rotateX(${tile.pitchDeg}deg) translateZ(${-p.radius}px)`;
      }
    };
    applyTileGeometry();

    const ro = new ResizeObserver(applyTileGeometry);
    ro.observe(stage);

    const io = new IntersectionObserver(
      (entries) => {
        p.visible = entries.some((e) => e.isIntersecting);
      },
      { threshold: 0.01 }
    );
    io.observe(section);

    const unsubFrame = scrollStore.subscribeFrame((_now, dt) => {
      if (!p.visible || document.hidden) return;

      const sVel = scrollStore.get().velocity;

      if (p.targetLockYaw !== null && p.targetLockPitch !== null && !p.dragging) {
        // Ease centered onto the clicked tile
        const diffY = wrapAngle180(p.targetLockYaw - p.yaw);
        const diffP = p.targetLockPitch - p.pitch;
        const ease = 1 - Math.exp(-8 * dt);
        p.yaw += diffY * ease;
        p.pitch += diffP * ease;
        p.velYaw = 0;
        p.velPitch = 0;
      } else if (!p.dragging) {
        // Inertia (x0.95/frame normalized), gentle idle rotation, plus scroll velocity spin
        const damp = Math.pow(0.95, dt * 60);
        p.velYaw *= damp;
        p.velPitch *= damp;
        const scrollSpin = sVel * 0.045;
        const idleSpin = 0.045;
        p.yaw += (p.velYaw + scrollSpin + idleSpin) * (dt * 60);
        p.pitch = Math.max(-35, Math.min(35, p.pitch + p.velPitch * (dt * 60)));
      }

      // Subtle velocity tilt on dome stage
      const targetTilt = Math.max(-2, Math.min(2, sVel * 0.06));
      p.tiltDeg += (targetTilt - p.tiltDeg) * (1 - Math.exp(-8 * dt));

      sphere.style.transform = `translateZ(${(p.radius * 0.62).toFixed(
        1
      )}px) rotateX(${p.pitch.toFixed(3)}deg) rotateY(${p.yaw.toFixed(
        3
      )}deg) skewY(${(p.tiltDeg * 0.5).toFixed(3)}deg)`;

      // Dim far rear tiles gracefully so the front interior arc reads crisply
      for (const tile of DOME_TILES) {
        const el = tileBtnRefs.current[tile.index];
        if (!el) continue;
        const rel = wrapAngle180(tile.yawDeg + p.yaw);
        const facing = Math.cos((rel * Math.PI) / 180);
        const op = facing > -0.15 ? 0.15 + Math.max(0, facing) * 0.85 : 0.04;
        el.style.opacity = op.toFixed(3);
      }
    });

    return () => {
      ro.disconnect();
      io.disconnect();
      unsubFrame();
    };
  }, [isClient, reducedMotion]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion) return;
    const p = physicsRef.current;
    p.dragging = true;
    p.dragDistance = 0;
    p.lastX = e.clientX;
    p.lastY = e.clientY;
    p.targetLockYaw = null;
    p.targetLockPitch = null;
    if (selectedTile) setSelectedTile(null);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = physicsRef.current;
    if (!p.dragging) return;
    const dx = e.clientX - p.lastX;
    const dy = e.clientY - p.lastY;
    p.lastX = e.clientX;
    p.lastY = e.clientY;
    p.dragDistance += Math.hypot(dx, dy);

    const stepYaw = dx * 0.22;
    const stepPitch = -dy * 0.18;
    p.yaw += stepYaw;
    p.pitch = Math.max(-35, Math.min(35, p.pitch + stepPitch));
    p.velYaw = stepYaw;
    p.velPitch = stepPitch;
  };

  const handlePointerUp = () => {
    physicsRef.current.dragging = false;
  };

  const handleTileClick = (tile: DomeTile) => {
    if (physicsRef.current.dragDistance > 6) return;
    const p = physicsRef.current;
    p.targetLockYaw = -tile.yawDeg;
    p.targetLockPitch = -tile.pitchDeg;
    setSelectedTile(tile);
  };

  const handleCloseSelected = () => {
    setSelectedTile(null);
    physicsRef.current.targetLockYaw = null;
    physicsRef.current.targetLockPitch = null;
  };

  return (
    <section
      id="features"
      ref={sectionRef}
      className="below-fold-section relative overflow-hidden bg-[#07080C] px-[25px] pt-24 pb-28 text-[#F0F1FA] min-[812px]:px-[max(5vw,40px)]"
    >
      <div className="mx-auto max-w-[1440px]">
        <div className="grid grid-cols-12 items-end gap-[2vw]">
          <div className="col-span-12 lg:col-span-7">
            <h2
              data-scroll-skew="true"
              className="font-medium text-[#F0F1FA]"
              style={{
                fontSize: "clamp(38px, 5vw, 72px)",
                lineHeight: 1.05,
                letterSpacing: "-0.02em",
              }}
            >
              Six checks and exports, around the room.
            </h2>
          </div>

          <div className="col-span-12 lg:col-span-5 lg:pl-8">
            <p className="text-[16px] leading-[1.55] text-white/65">
              Drag to orbit the interior dome, or click any frame to center and
              inspect its rule check.
            </p>
          </div>
        </div>

        {reducedMotion ? (
          <div className="mt-14 grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <article
                key={f.id}
                className="overflow-hidden rounded-[15px] border border-white/10 bg-white/[0.03]"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={f.imageSrc}
                  alt={f.title}
                  width={480}
                  height={312}
                  decoding="async"
                  loading="lazy"
                  className="aspect-[100/65] w-full object-cover"
                />
                <div className="p-5">
                  <h3 className="text-xl font-medium text-[#F0F1FA]">
                    {f.title}
                  </h3>
                  <p className="mt-2 text-sm leading-[1.5] text-white/65">
                    {f.line}
                  </p>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div
            ref={stageRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onPointerLeave={handlePointerUp}
            style={{ perspective: "1200px" }}
            className="relative mt-12 h-[480px] w-full cursor-grab select-none overflow-hidden rounded-[20px] border border-white/10 bg-[#050609] active:cursor-grabbing sm:h-[580px] lg:h-[620px]"
          >
            <div
              ref={sphereRef}
              style={{
                transformStyle: "preserve-3d",
                transform: "translateZ(409px)",
              }}
              className="relative h-full w-full will-change-transform"
            >
              {DOME_TILES.map((tile) => (
                <button
                  key={tile.index}
                  ref={(el) => {
                    tileBtnRefs.current[tile.index] = el;
                  }}
                  type="button"
                  data-cursor="Inspect"
                  onClick={() => handleTileClick(tile)}
                  aria-label={`${tile.feature.title}: ${tile.feature.line}`}
                  style={{
                    backfaceVisibility: "hidden",
                    transform: `translate3d(-50%, -50%, 0) rotateY(${tile.yawDeg}deg) rotateX(${tile.pitchDeg}deg) translateZ(-660px)`,
                  }}
                  className="group absolute top-1/2 left-1/2 w-[176px] overflow-hidden rounded-[12px] border border-white/15 bg-[#0B0D14] text-left transition-transform duration-300 ease-[cubic-bezier(.16,1,.3,1)] hover:border-[#F5A623]/75 focus-visible:outline-2 focus-visible:outline-[#F5A623] sm:w-[228px]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={tile.feature.imageSrc}
                    alt={tile.feature.title}
                    width={480}
                    height={312}
                    decoding="async"
                    loading="lazy"
                    draggable={false}
                    style={{ objectPosition: tile.objectPos }}
                    className="pointer-events-none aspect-[100/65] w-full object-cover transition-transform duration-500 ease-[cubic-bezier(.16,1,.3,1)] group-hover:scale-105"
                  />
                  <div className="px-3 py-2">
                    <span className="block text-xs font-medium text-[#F0F1FA]">
                      {tile.feature.title}
                    </span>
                  </div>
                </button>
              ))}
            </div>

            {/* Subtle top/bottom vignette keeps edges grounded */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-[#07080C] to-transparent"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#07080C] to-transparent"
            />

            {/* Enlarged centered tile card when selected */}
            {selectedTile && (
              <div
                role="dialog"
                aria-label={selectedTile.feature.title}
                onClick={handleCloseSelected}
                className="absolute inset-0 z-20 flex items-center justify-center bg-[#07080C]/70 p-4"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-[480px] overflow-hidden rounded-[18px] border border-white/20 bg-[#0D1018] shadow-[0_24px_64px_rgba(0,0,0,0.55)]"
                >
                  <div className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={selectedTile.feature.imageSrc}
                      alt={selectedTile.feature.title}
                      width={480}
                      height={312}
                      decoding="async"
                      className="aspect-[100/65] w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={handleCloseSelected}
                      aria-label="Close detail"
                      className="absolute top-3 right-3 inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#07080C]/80 text-[#F0F1FA] transition-colors hover:bg-[#F5A623] hover:text-[#07080C]"
                    >
                      <X className="h-4 w-4" strokeWidth={1.75} />
                    </button>
                  </div>
                  <div className="p-6">
                    <h3 className="text-2xl font-medium tracking-[-0.02em] text-[#F0F1FA]">
                      {selectedTile.feature.title}
                    </h3>
                    <p className="mt-2 text-[15px] leading-[1.55] text-white/70">
                      {selectedTile.feature.line}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

export default DomeGallery;

"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { scrollStore } from "@/components/SmoothScroll";
import { adaptiveQuality } from "@/lib/adaptiveQuality";
import { clamp01 } from "@/lib/sequence";

interface TheaterFeature {
  readonly num: string;
  readonly slug: string;
  readonly title: string;
  readonly color: string;
  readonly line: string;
  readonly fallbackImage: string;
  readonly cropClassName: string;
  readonly maskCornerVoid: boolean;
}

const FEATURES: readonly TheaterFeature[] = [
  {
    num: "01",
    slug: "fit-checks",
    title: "Fit checks",
    color: "#4DA3FF",
    line: "Every piece stays inside the room corners, with no overlap between furniture footprints.",
    fallbackImage: "/images/card-1.webp",
    cropClassName: "origin-top-left scale-[1.18]",
    maskCornerVoid: false,
  },
  {
    num: "02",
    slug: "door-swing",
    title: "Door swing",
    color: "#F5A623",
    line: "Each door's swing arc is swept, and anything placed inside it is flagged before site work.",
    fallbackImage: "/images/card-2.webp",
    cropClassName: "origin-top-left scale-[1.18]",
    maskCornerVoid: false,
  },
  {
    num: "03",
    slug: "walkways",
    title: "Walkways",
    color: "#3DDC97",
    line: "Clear walking corridors are checked against the 750 mm rule to catch tight spots and blocked access.",
    fallbackImage: "/images/card-3.webp",
    cropClassName: "origin-top-left scale-[1.18]",
    maskCornerVoid: false,
  },
  {
    num: "04",
    slug: "vastu",
    title: "Vastu",
    color: "#A78BFA",
    line: "Beds, wardrobes and kitchen units are checked against eight directions relative to the room's north. Guidance only.",
    fallbackImage: "/images/card-4.webp",
    cropClassName: "origin-top-left scale-[1.06]",
    maskCornerVoid: true,
  },
  {
    num: "05",
    slug: "cad-export",
    title: "CAD export",
    color: "#5EE6F2",
    line: "Layered millimetre CAD files with walls, openings, furniture and text on separate layers, ready for site drafting.",
    fallbackImage: "/images/card-5.webp",
    cropClassName: "origin-top-left scale-[1.06]",
    maskCornerVoid: true,
  },
  {
    num: "06",
    slug: "boq",
    title: "BOQ",
    color: "#E8C46A",
    line: "Placed items are grouped, multiplied by unit price in rupees and totalled.",
    fallbackImage: "/images/card-6.webp",
    cropClassName: "origin-top-left scale-[1.18]",
    maskCornerVoid: false,
  },
] as const;

const FEATURE_COUNT = FEATURES.length;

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

function FeatureMediaFallback({
  feature,
  posterPath,
}: {
  readonly feature: TheaterFeature;
  readonly posterPath: string;
}) {
  const [src, setSrc] = useState(posterPath);

  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src={src}
      alt={feature.title}
      width={1280}
      height={720}
      decoding="async"
      loading="lazy"
      onError={() => {
        if (src !== feature.fallbackImage) {
          setSrc(feature.fallbackImage);
        }
      }}
      className="h-full w-full object-cover"
    />
  );
}

export function FeatureTheater() {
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
  const frameWrapRef = useRef<HTMLDivElement | null>(null);
  const tiltRef = useRef<HTMLDivElement | null>(null);
  const segFillRefs = useRef<(HTMLDivElement | null)[]>([]);
  const videoRefs = useRef<(HTMLVideoElement | null)[]>([]);
  const metricsRef = useRef({
    docTop: 0,
    travel: 1,
    stickyH: 900,
    frameLeft: 0,
    frameTop: 0,
    frameW: 1,
    frameH: 1,
  });

  const [activeIndex, setActiveIndex] = useState(0);
  const [inView, setInView] = useState(true);
  const [videoErrors, setVideoErrors] = useState<Record<number, boolean>>({});
  const activeIdxRef = useRef(0);

  // Scroll + cached ResizeObserver metrics + pointer tilt (zero layout reads per scroll frame)
  useEffect(() => {
    const runway = runwayRef.current;
    const frameWrap = frameWrapRef.current;
    const tilt = tiltRef.current;
    if (!isClient || !runway) return;

    const measure = () => {
      const r = runway.getBoundingClientRect();
      const vh = window.innerHeight || 900;
      const isDesktop = window.innerWidth >= 1024;
      metricsRef.current.docTop = r.top + window.scrollY;
      metricsRef.current.stickyH = isDesktop ? vh : vh - 64;
      metricsRef.current.travel = Math.max(
        1,
        runway.offsetHeight - metricsRef.current.stickyH
      );

      if (frameWrap) {
        const fr = frameWrap.getBoundingClientRect();
        metricsRef.current.frameLeft = fr.left;
        metricsRef.current.frameTop = fr.top + window.scrollY;
        metricsRef.current.frameW = Math.max(1, fr.width);
        metricsRef.current.frameH = Math.max(1, fr.height);
      }
    };

    const syncFromScroll = (scrollY = scrollStore.get().scroll) => {
      const m = metricsRef.current;
      const offsetTop = window.innerWidth >= 1024 ? 0 : 64;
      const p = clamp01((scrollY - (m.docTop - offsetTop)) / m.travel);

      const scaled = p * FEATURE_COUNT;
      const nextIdx = Math.min(FEATURE_COUNT - 1, Math.floor(scaled));

      // Update each segment bar purely via transform: scaleX(...)
      for (let i = 0; i < FEATURE_COUNT; i++) {
        const bar = segFillRefs.current[i];
        if (!bar) continue;
        let fill = 0;
        if (i < nextIdx) fill = 1;
        else if (i === nextIdx) fill = clamp01(scaled - i);
        bar.style.transform = `scaleX(${fill.toFixed(4)})`;
      }

      if (nextIdx !== activeIdxRef.current) {
        activeIdxRef.current = nextIdx;
        setActiveIndex(nextIdx);
      }
    };

    measure();
    syncFromScroll();

    const ro = new ResizeObserver(() => {
      measure();
      syncFromScroll();
    });
    ro.observe(runway);
    if (frameWrap) ro.observe(frameWrap);

    const io = new IntersectionObserver(
      (entries) => {
        setInView(entries.some((e) => e.isIntersecting));
      },
      { threshold: 0.01 }
    );
    io.observe(runway);

    const unsubScroll = scrollStore.subscribe((s) => syncFromScroll(s.scroll));

    // Damped pointer tilt up to max 3deg toward pointer (transform only)
    let tx = 0;
    let ty = 0;
    let cx = 0;
    let cy = 0;
    let settlingTilt = false;

    const unsubFrame = scrollStore.subscribeFrame((_now, dt) => {
      if (!settlingTilt || !tilt || reducedMotion) return;
      if (adaptiveQuality.get().effectDensity < 0.5) {
        tilt.style.transform = "none";
        settlingTilt = false;
        return;
      }
      const ease = 1 - Math.exp(-9 * dt);
      cx += (tx - cx) * ease;
      cy += (ty - cy) * ease;
      tilt.style.transform = `perspective(1200px) rotateX(${(-cy * 3).toFixed(
        2
      )}deg) rotateY(${(cx * 3).toFixed(2)}deg)`;
      if (Math.abs(tx - cx) < 0.002 && Math.abs(ty - cy) < 0.002) {
        settlingTilt = false;
      }
    });

    const onFrameEnter = () => {
      if (!frameWrap) return;
      const fr = frameWrap.getBoundingClientRect();
      metricsRef.current.frameLeft = fr.left;
      metricsRef.current.frameTop = fr.top + window.scrollY;
      metricsRef.current.frameW = Math.max(1, fr.width);
      metricsRef.current.frameH = Math.max(1, fr.height);
    };

    const onFrameMove = (e: PointerEvent) => {
      if (reducedMotion || e.pointerType !== "mouse") return;
      const m = metricsRef.current;
      const topNow = m.frameTop - scrollStore.get().scroll;
      tx = clamp01((e.clientX - m.frameLeft) / m.frameW) * 2 - 1;
      ty = clamp01((e.clientY - topNow) / m.frameH) * 2 - 1;
      settlingTilt = true;
    };

    const onFrameLeave = () => {
      tx = 0;
      ty = 0;
      settlingTilt = true;
    };

    frameWrap?.addEventListener("pointerenter", onFrameEnter, { passive: true });
    frameWrap?.addEventListener("pointermove", onFrameMove, { passive: true });
    frameWrap?.addEventListener("pointerleave", onFrameLeave, { passive: true });

    return () => {
      ro.disconnect();
      io.disconnect();
      unsubScroll();
      unsubFrame();
      frameWrap?.removeEventListener("pointerenter", onFrameEnter);
      frameWrap?.removeEventListener("pointermove", onFrameMove);
      frameWrap?.removeEventListener("pointerleave", onFrameLeave);
    };
  }, [isClient, reducedMotion]);

  // Play strictly the active video (restarting at t=0 on activation), pause others, preload next
  useEffect(() => {
    if (!isClient || reducedMotion) return;

    const nextIdx = (activeIndex + 1) % FEATURE_COUNT;

    const syncVideos = () => {
      const hidden = document.hidden;
      for (let i = 0; i < FEATURE_COUNT; i++) {
        const vid = videoRefs.current[i];
        if (!vid || videoErrors[i]) continue;

        if (i === nextIdx) {
          vid.preload = "auto";
        }

        if (i === activeIndex && inView && !hidden) {
          try {
            vid.currentTime = 0;
          } catch {
            // Ignore seek before metadata decode; autoplay handles initial start
          }
          void vid.play().catch(() => undefined);
        } else {
          vid.pause();
        }
      }
    };

    syncVideos();
    document.addEventListener("visibilitychange", syncVideos);
    return () => document.removeEventListener("visibilitychange", syncVideos);
  }, [activeIndex, inView, isClient, reducedMotion, videoErrors]);

  const handleSelectFeature = (idx: number) => {
    const m = metricsRef.current;
    const offsetTop = window.innerWidth >= 1024 ? 0 : 64;
    const targetP = (idx + 0.12) / FEATURE_COUNT;
    const targetY = m.docTop - offsetTop + targetP * m.travel;
    scrollStore.scrollTo(targetY);
  };

  const activeFeature = FEATURES[activeIndex];

  return (
    <section
      id="features"
      ref={runwayRef}
      aria-label="Rule checks and exports"
      className="relative h-[360vh] border-t border-white/10 bg-[#07080C] text-[#F0F1FA] [[data-theme=inverted]_&]:border-black/10 [[data-theme=inverted]_&]:bg-[#F0F1FA] [[data-theme=inverted]_&]:text-black lg:h-[540vh]"
    >
      <div
        data-sticky-id="features"
        className="sticky top-16 flex min-h-[calc(100vh-64px)] w-full flex-col justify-center px-[25px] py-6 min-[812px]:px-[max(5vw,40px)] lg:top-0 lg:h-screen lg:py-0"
      >
        <div className="mx-auto grid w-full max-w-[1440px] grid-cols-12 items-center gap-6 lg:gap-[3vw]">
          {/* Desktop Left 5 Columns: 6-feature interactive list */}
          <div className="hidden lg:col-span-5 lg:block">
            <div className="flex flex-col divide-y divide-white/10 border-y border-white/10 [[data-theme=inverted]_&]:divide-black/10 [[data-theme=inverted]_&]:border-black/10">
              {FEATURES.map((feat, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={feat.slug}
                    type="button"
                    data-magnetic="true"
                    onClick={() => handleSelectFeature(idx)}
                    aria-pressed={isActive}
                    className="group relative flex w-full flex-col py-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                  >
                    <div className="flex items-baseline gap-4">
                      <span
                        style={{ color: isActive ? feat.color : undefined }}
                        className={`text-xs font-medium tabular-nums transition-opacity duration-300 ${
                          isActive
                            ? "opacity-100"
                            : "text-white opacity-35 [[data-theme=inverted]_&]:text-black"
                        }`}
                      >
                        {feat.num}
                      </span>

                      <h3
                        style={{
                          fontSize: "clamp(28px, 3vw, 44px)",
                          lineHeight: 1.05,
                          letterSpacing: "-0.02em",
                        }}
                        className={`font-medium text-[#F0F1FA] transition-[transform,opacity] duration-500 ease-[cubic-bezier(.16,1,.3,1)] [[data-theme=inverted]_&]:text-black ${
                          isActive
                            ? "translate-x-1 opacity-100"
                            : "opacity-35 group-hover:opacity-65"
                        }`}
                      >
                        {feat.title}
                      </h3>
                    </div>

                    {/* Active item description line eases open */}
                    <div
                      className={`grid pl-8 transition-[grid-template-rows,opacity] duration-500 ease-[cubic-bezier(.16,1,.3,1)] ${
                        isActive
                          ? "grid-rows-[1fr] opacity-100"
                          : "grid-rows-[0fr] opacity-0"
                      }`}
                    >
                      <div className="overflow-hidden">
                        <p className="pt-2.5 text-[15px] leading-[1.55] text-white/70 [[data-theme=inverted]_&]:text-black/70">
                          {feat.line}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right 7 Columns (Desktop) / Top Video Stage (Mobile): 6-segment bar + 16:9 frame */}
          <div className="col-span-12 lg:col-span-7">
            {/* Thin 6-segment progress bar above frame */}
            <div
              aria-hidden="true"
              className="mb-3 grid grid-cols-6 gap-2"
            >
              {FEATURES.map((feat, idx) => (
                <div
                  key={feat.slug}
                  className="h-[2px] w-full overflow-hidden rounded-full bg-white/15 [[data-theme=inverted]_&]:bg-black/15"
                >
                  <div
                    ref={(el) => {
                      segFillRefs.current[idx] = el;
                    }}
                    style={{
                      backgroundColor: feat.color,
                      transform: idx === 0 ? "scaleX(0)" : "scaleX(0)",
                    }}
                    className="h-full w-full origin-left will-change-transform"
                  />
                </div>
              ))}
            </div>

            {/* Tilted 16:9 theater viewport with static soft colored glow and 1px hairline border */}
            <div ref={frameWrapRef} className="relative w-full">
              {/* Static soft radial glows behind the frame (composited via opacity only, zero CSS blur or animated shadow) */}
              {FEATURES.map((feat, idx) => (
                <div
                  key={feat.slug}
                  aria-hidden="true"
                  style={{
                    background: `radial-gradient(ellipse at 50% 50%, ${feat.color}28 0%, transparent 72%)`,
                  }}
                  className={`pointer-events-none absolute -inset-6 z-0 rounded-[32px] transition-opacity duration-500 ease-[cubic-bezier(.16,1,.3,1)] ${
                    idx === activeIndex ? "opacity-100" : "opacity-0"
                  }`}
                />
              ))}

              <div
                ref={tiltRef}
                className="relative z-[1] aspect-[16/9] w-full overflow-hidden rounded-[20px] border border-white/15 bg-[#030407]"
              >
                {FEATURES.map((feat, idx) => {
                  const isActive = idx === activeIndex;
                  const posterPath = `/videos/${feat.slug}.jpg`;
                  const showFallback = reducedMotion || Boolean(videoErrors[idx]);

                  return (
                    <div
                      key={feat.slug}
                      aria-hidden={!isActive}
                      className={`absolute inset-0 h-full w-full transition-opacity duration-500 ease-[cubic-bezier(.16,1,.3,1)] ${
                        isActive ? "z-[2] opacity-100" : "z-[1] opacity-0"
                      }`}
                    >
                      {showFallback ? (
                        <FeatureMediaFallback
                          feature={feat}
                          posterPath={posterPath}
                        />
                      ) : (
                        <>
                          <video
                            ref={(el) => {
                              videoRefs.current[idx] = el;
                            }}
                            src={`/videos/${feat.slug}.mp4`}
                            poster={posterPath}
                            muted
                            loop
                            playsInline
                            preload={idx === 0 ? "auto" : "metadata"}
                            onError={() =>
                              setVideoErrors((prev) => ({
                                ...prev,
                                [idx]: true,
                              }))
                            }
                            aria-label={feat.title}
                            className={`h-full w-full object-cover ${feat.cropClassName}`}
                          />
                          {feat.maskCornerVoid && (
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute right-0 bottom-0 h-40 w-44 bg-[radial-gradient(circle_at_75%_75%,#020203_0%,#020203_52%,transparent_84%)]"
                            />
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <p className="mt-3 text-xs text-white/40 [[data-theme=inverted]_&]:text-black/45">Illustration</p>

            {/* Mobile active feature title + description cleanly below pinned video */}
            <div className="mt-5 border-t border-white/10 pt-4 [[data-theme=inverted]_&]:border-black/10 lg:hidden">
              <div className="flex items-baseline gap-3">
                <span
                  style={{ color: activeFeature.color }}
                  className="text-xs font-medium tabular-nums"
                >
                  {activeFeature.num}
                </span>
                <h3
                  style={{
                    fontSize: "clamp(26px, 6.2vw, 36px)",
                    lineHeight: 1.05,
                    letterSpacing: "-0.02em",
                  }}
                  className="font-medium text-[#F0F1FA] [[data-theme=inverted]_&]:text-black"
                >
                  {activeFeature.title}
                </h3>
              </div>
              <p className="mt-2 text-[15px] leading-[1.55] text-white/75 [[data-theme=inverted]_&]:text-black/75">
                {activeFeature.line}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default FeatureTheater;

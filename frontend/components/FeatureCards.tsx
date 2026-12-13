"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import {
  animate,
  createAnimatable,
  cubicBezier,
  spring,
  stagger,
  type AnimatableObject,
} from "animejs";
import { ArrowUpRight } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { clamp01 } from "@/lib/sequence";

interface FeatureCardSpec {
  readonly id: string;
  readonly imageSrc: string;
  readonly videoSrc?: string;
  readonly videoClassName?: string;
  readonly maskCornerVoid?: boolean;
  readonly title: string;
  readonly summary: string;
}

const FEATURE_CARDS: readonly FeatureCardSpec[] = [
  {
    id: "fit-checks",
    imageSrc: "/images/card-1.webp",
    videoSrc: "/videos/fit-checks.mp4",
    title: "Fit checks",
    summary:
      "Verifies every placed piece stays inside room corners with zero overlap between furniture footprints.",
  },
  {
    id: "door-swing",
    imageSrc: "/images/card-2.webp",
    videoSrc: "/videos/door-swing.mp4",
    title: "Door swing",
    summary:
      "Sweeps each hinged door by its swing radius and flags placement inside the opening arc before site execution.",
  },
  {
    id: "walkway",
    imageSrc: "/images/card-3.webp",
    videoSrc: "/videos/walkway.mp4",
    videoClassName: "object-[28%_35%] scale-[1.18]",
    title: "Walkway",
    summary:
      "Checks clear walking corridors against the 750 mm rule to catch tight bottlenecks and blocked access.",
  },
  {
    id: "vastu",
    imageSrc: "/images/card-4.webp",
    videoSrc: "/videos/vastu.mp4",
    videoClassName: "scale-[1.04]",
    maskCornerVoid: true,
    title: "Vastu",
    summary:
      "Evaluates eight-sector orientation relative to room north for beds, wardrobes, and kitchen units.",
  },
  {
    id: "dxf",
    imageSrc: "/images/card-5.webp",
    videoSrc: "/videos/dxf.mp4",
    videoClassName: "scale-[1.04]",
    maskCornerVoid: true,
    title: "DXF",
    summary:
      "Outputs layered millimetre CAD files separating walls, openings, furniture, and text for site drafting.",
  },
  {
    id: "boq",
    imageSrc: "/images/card-6.webp",
    videoSrc: "/videos/boq.mp4",
    videoClassName: "object-[32%_38%] scale-[1.18]",
    title: "BOQ",
    summary: `Groups placed catalogue items by item, multiplies quantities by unit ${BRAND.currencySymbol} pricing, and sums the total.`,
  },
] as const;

function FeatureCardItem({
  card,
  offsetClass,
  registerRef,
}: {
  readonly card: FeatureCardSpec;
  readonly offsetClass: string;
  readonly registerRef: (el: HTMLElement | null) => void;
}) {
  const mediaInnerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cardBoundsRef = useRef({ left: 0, top: 0, width: 1, height: 1 });
  const animRef = useRef<AnimatableObject | null>(null);
  const stateRef = useRef({ tx: 0, ty: 0 });
  const reducedMotionRef = useRef(false);
  const [imageReady, setImageReady] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    reducedMotionRef.current = mq.matches;

    const inner = mediaInnerRef.current;
    if (!inner) return;

    const anim = createAnimatable(stateRef.current, {
      tx: 320,
      ty: 320,
      ease: spring({ mass: 1, stiffness: 140, damping: 18 }),
      onUpdate: () => {
        if (!inner || reducedMotionRef.current) return;
        const { tx, ty } = stateRef.current;
        inner.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(1.04)`;
      },
    });
    animRef.current = anim;

    const videoEl = videoRef.current;
    let videoIo: IntersectionObserver | null = null;
    if (videoEl) {
      if (mq.matches) {
        videoEl.pause();
      } else {
        videoIo = new IntersectionObserver(
          (entries) => {
            const visible = entries.some((entry) => entry.isIntersecting);
            if (visible && !reducedMotionRef.current) {
              void videoEl.play().catch(() => undefined);
            } else {
              videoEl.pause();
            }
          },
          { rootMargin: "220px 0px", threshold: 0.01 }
        );
        videoIo.observe(videoEl);
      }
    }

    const onMotionChange = (e: MediaQueryListEvent) => {
      reducedMotionRef.current = e.matches;
      if (e.matches && inner) inner.style.transform = "none";
      if (videoEl) {
        if (e.matches) videoEl.pause();
        else void videoEl.play().catch(() => undefined);
      }
    };
    mq.addEventListener("change", onMotionChange);

    return () => {
      mq.removeEventListener("change", onMotionChange);
      videoIo?.disconnect();
      anim.revert();
      animRef.current = null;
    };
  }, []);

  const handleMouseEnter = (e: MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    cardBoundsRef.current = {
      left: r.left,
      top: r.top,
      width: Math.max(1, r.width),
      height: Math.max(1, r.height),
    };
  };

  const handleMouseMove = (e: MouseEvent<HTMLElement>) => {
    if (reducedMotionRef.current || !animRef.current) return;
    const b = cardBoundsRef.current;
    const nx = clamp01((e.clientX - b.left) / b.width) * 2 - 1;
    const ny = clamp01((e.clientY - b.top) / b.height) * 2 - 1;
    animRef.current.tx(nx * 14);
    animRef.current.ty(ny * 10);
  };

  const handleMouseLeave = () => {
    if (reducedMotionRef.current || !animRef.current) return;
    animRef.current.tx(0);
    animRef.current.ty(0);
  };

  return (
    <article
      ref={registerRef}
      data-cursor="View"
      onMouseEnter={handleMouseEnter}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`group opacity-0 ${offsetClass}`}
    >
      {/* 65% aspect dark media frame (15px radius); calm dark gradient with grain & title only when image is missing */}
      <div className="grain-surface relative aspect-[100/65] w-full overflow-hidden rounded-[15px] bg-[linear-gradient(145deg,#07080C_0%,#121626_100%)]">
        <div
          ref={mediaInnerRef}
          className="flex h-full w-full items-center justify-center"
        >
          {card.videoSrc ? (
            <>
              <video
                ref={videoRef}
                src={card.videoSrc}
                muted
                loop
                playsInline
                preload="none"
                aria-label={card.title}
                className={`h-full w-full object-cover ${
                  card.videoClassName ?? ""
                }`}
              />
              {card.maskCornerVoid && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute right-0 bottom-0 h-28 w-28 bg-[radial-gradient(circle_at_72%_72%,#020203_0%,#020203_36%,transparent_72%)]"
                />
              )}
            </>
          ) : (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={card.imageSrc}
                alt={card.title}
                width={1280}
                height={832}
                decoding="async"
                loading="lazy"
                onLoad={() => setImageReady(true)}
                onError={() => setImageReady(false)}
                className={`h-full w-full object-cover ${
                  imageReady ? "block" : "hidden"
                }`}
              />
              {!imageReady && (
                <span
                  className="px-6 text-center text-2xl font-medium text-[#F0F1FA]/85 sm:text-3xl"
                  style={{ lineHeight: 1.05, letterSpacing: "-0.02em" }}
                >
                  {card.title}
                </span>
              )}
            </>
          )}
        </div>
      </div>

      <div className="mt-4 flex items-start justify-between gap-4">
        <div>
          <h3
            className="text-2xl font-medium text-black sm:text-3xl"
            style={{ lineHeight: 1.05, letterSpacing: "-0.02em" }}
          >
            {card.title}
          </h3>
          <p className="mt-2 max-w-md text-[15px] leading-[1.5] text-black/70">
            {card.summary}
          </p>
        </div>

        <span
          aria-hidden="true"
          className="mt-1 inline-flex h-9 w-9 shrink-0 -translate-x-2 items-center justify-center rounded-[100px] border border-black/15 text-black opacity-0 transition-[transform,opacity,background-color,border-color,color] duration-300 ease-[cubic-bezier(.35,0,0,1)] group-hover:translate-x-0 group-hover:border-[#1A2FFB] group-hover:bg-[#1A2FFB] group-hover:text-white group-hover:opacity-100"
        >
          <ArrowUpRight className="h-4 w-4" strokeWidth={1.5} />
        </span>
      </div>
    </article>
  );
}

export function FeatureCards() {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<(HTMLElement | null)[]>([]);

  useEffect(() => {
    const gridEl = gridRef.current;
    if (!gridEl) return;

    const targets = cardRefs.current.filter(
      (el): el is HTMLElement => el !== null
    );
    if (targets.length === 0) return;

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");

    const observer = new IntersectionObserver(
      (entries) => {
        const hit = entries.some((entry) => entry.isIntersecting);
        if (!hit) return;
        observer.disconnect();

        if (mq.matches) {
          animate(targets, {
            opacity: [0, 1],
            duration: 500,
            ease: cubicBezier(0.16, 1, 0.3, 1),
          });
          return;
        }

        animate(targets, {
          translateY: [24, 0],
          opacity: [0, 1],
          duration: 780,
          delay: stagger(80),
          ease: cubicBezier(0.16, 1, 0.3, 1),
        });
      },
      { threshold: 0.12 }
    );

    observer.observe(gridEl);
    return () => observer.disconnect();
  }, []);

  return (
    <section
      id="features"
      className="below-fold-section bg-[#F0F1FA] px-[25px] pt-14 pb-[112px] text-black min-[812px]:px-[max(5vw,40px)] min-[812px]:pt-20"
    >
      <div className="mx-auto max-w-[1440px]">
        <div className="grid grid-cols-12 items-end gap-[2vw]">
          <div className="col-span-12 lg:col-span-7">
            <h2
              className="font-medium text-black"
              style={{
                fontSize: "clamp(36px, 5vw, 68px)",
                lineHeight: 1.05,
                letterSpacing: "-0.02em",
              }}
            >
              Six checks and exports on one millimetre model.
            </h2>
          </div>

          <p className="col-span-12 text-[17px] leading-[1.55] text-black/70 lg:col-span-5">
            Built for {BRAND.audience}. Every card below maps to our rule
            engine, CAD layer writer, and rupee BOQ calculator.
          </p>
        </div>

        {/* 2-column grid with alternating vertical offsets */}
        <div
          ref={gridRef}
          className="mt-16 grid grid-cols-1 gap-x-[4vw] gap-y-16 md:grid-cols-2 md:pb-16"
        >
          {FEATURE_CARDS.map((card, index) => (
            <FeatureCardItem
              key={card.id}
              card={card}
              offsetClass={index % 2 === 1 ? "md:translate-y-16" : ""}
              registerRef={(el) => {
                cardRefs.current[index] = el;
              }}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

export default FeatureCards;

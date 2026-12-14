"use client";

import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { createAnimatable, spring, type AnimatableObject } from "animejs";
import { ArrowUpRight, Plus } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { BRAND } from "@/lib/brand";
import { scrollStore } from "@/components/SmoothScroll";
import { clamp01 } from "@/lib/sequence";

const FOOTER_WORDMARK_CHARS = Array.from(BRAND.name.toUpperCase());

interface FaqItem {
  readonly q: string;
  readonly a: string;
}

const FAQ_ITEMS: readonly FaqItem[] = [
  {
    q: "Are all dimensions stored in millimetres?",
    a: `Yes. Every wall thickness, door swing radius, and furniture footprint in ${BRAND.name} is stored as an integer in millimetres (${BRAND.unitLabel}), with zero unit mixing.`,
  },
  {
    q: "Is the phone walkthrough scanner live or planned?",
    a: "The interactive 3D studio, clearance, door-swing and Vastu checks, layered millimetre DXF export, and ₹ BOQ calculator work today. Automatic phone video-to-plan reconstruction is marked planned.",
  },
  {
    q: "Is there any paid API or subscription?",
    a: "No. Everything in this product is built around free, open-source tooling with no paid APIs or tiers.",
  },
  {
    q: "How should contractors use the exported DXF?",
    a: "Exported DXF files use millimetre units with separate layers for walls, openings, furniture, and labels. Always verify dimensions on site before cutting or ordering.",
  },
] as const;

export function Footer() {
  const linkRef = useRef<HTMLAnchorElement | null>(null);
  const linkBoundsRef = useRef({ left: 0, top: 0, width: 1, height: 1 });
  const animRef = useRef<AnimatableObject | null>(null);
  const offsetRef = useRef({ x: 0, y: 0 });
  const reducedMotionRef = useRef(false);

  const wordmarkWrapRef = useRef<HTMLDivElement | null>(null);
  const letterRefs = useRef<(HTMLSpanElement | null)[]>([]);

  const [email, setEmail] = useState("");
  const [submittedNote, setSubmittedNote] = useState<string | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    reducedMotionRef.current = mq.matches;

    const el = linkRef.current;
    if (!el) return;

    const anim = createAnimatable(offsetRef.current, {
      x: 280,
      y: 280,
      ease: spring({ mass: 1, stiffness: 180, damping: 20 }),
      onUpdate: () => {
        if (!el || reducedMotionRef.current) return;
        el.style.transform = `translate3d(${offsetRef.current.x.toFixed(2)}px, ${offsetRef.current.y.toFixed(2)}px, 0)`;
      },
    });
    animRef.current = anim;

    const onMotionChange = (e: MediaQueryListEvent) => {
      reducedMotionRef.current = e.matches;
      if (e.matches && el) el.style.transform = "none";
    };
    mq.addEventListener("change", onMotionChange);

    return () => {
      mq.removeEventListener("change", onMotionChange);
      anim.revert();
      animRef.current = null;
    };
  }, []);

  // Huge footer wordmark where each letter is pushed by the cursor and springs back (transform only)
  useEffect(() => {
    const wrap = wordmarkWrapRef.current;
    if (!wrap) return;

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const count = FOOTER_WORDMARK_CHARS.length;
    const centersX = new Float32Array(count);
    const centersY = new Float32Array(count);
    const currX = new Float32Array(count);
    const currY = new Float32Array(count);
    const velX = new Float32Array(count);
    const velY = new Float32Array(count);
    let wrapDocTop = 0;
    let ptrX = -9999;
    let ptrY = -9999;
    let ptrActive = false;
    let settling = false;

    const measureLetters = () => {
      const wr = wrap.getBoundingClientRect();
      wrapDocTop = wr.top + window.scrollY;
      for (let i = 0; i < count; i++) {
        const el = letterRefs.current[i];
        if (!el) continue;
        const r = el.getBoundingClientRect();
        centersX[i] = r.left + r.width * 0.5;
        centersY[i] = r.top + window.scrollY + r.height * 0.5;
      }
    };
    measureLetters();

    const ro = new ResizeObserver(measureLetters);
    ro.observe(wrap);

    const onEnter = () => {
      measureLetters();
    };
    const onMove = (e: PointerEvent) => {
      if (mq.matches || e.pointerType !== "mouse") return;
      ptrX = e.clientX;
      ptrY = e.clientY + scrollStore.get().scroll;
      ptrActive = true;
      settling = true;
    };
    const onLeave = () => {
      ptrActive = false;
      settling = true;
    };

    wrap.addEventListener("pointerenter", onEnter, { passive: true });
    wrap.addEventListener("pointermove", onMove, { passive: true });
    wrap.addEventListener("pointerleave", onLeave, { passive: true });

    const unsubFrame = scrollStore.subscribeFrame((_now, dt) => {
      if (!settling || mq.matches || document.hidden) return;
      void wrapDocTop;

      let maxEnergy = 0;
      const radius = 165;
      const k = 220;
      const c = 18;

      for (let i = 0; i < count; i++) {
        const el = letterRefs.current[i];
        if (!el) continue;

        let targetX = 0;
        let targetY = 0;
        if (ptrActive) {
          const dx = centersX[i] - ptrX;
          const dy = centersY[i] - ptrY;
          const dist = Math.hypot(dx, dy);
          if (dist < radius && dist > 0.5) {
            const strength = Math.pow(1 - dist / radius, 1.5) * 42;
            targetX = (dx / dist) * strength;
            targetY = (dy / dist) * strength;
          }
        }

        const ax = (targetX - currX[i]) * k - velX[i] * c;
        const ay = (targetY - currY[i]) * k - velY[i] * c;
        velX[i] += ax * dt;
        velY[i] += ay * dt;
        currX[i] += velX[i] * dt;
        currY[i] += velY[i] * dt;

        el.style.transform = `translate3d(${currX[i].toFixed(2)}px, ${currY[
          i
        ].toFixed(2)}px, 0)`;

        maxEnergy = Math.max(
          maxEnergy,
          Math.abs(targetX - currX[i]),
          Math.abs(targetY - currY[i]),
          Math.abs(velX[i]) * 0.05,
          Math.abs(velY[i]) * 0.05
        );
      }

      if (!ptrActive && maxEnergy < 0.05) {
        settling = false;
        for (let i = 0; i < count; i++) {
          const el = letterRefs.current[i];
          if (el) el.style.transform = "";
          currX[i] = 0;
          currY[i] = 0;
          velX[i] = 0;
          velY[i] = 0;
        }
      }
    });

    return () => {
      ro.disconnect();
      unsubFrame();
      wrap.removeEventListener("pointerenter", onEnter);
      wrap.removeEventListener("pointermove", onMove);
      wrap.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  const handleLinkEnter = (e: MouseEvent<HTMLAnchorElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    linkBoundsRef.current = {
      left: rect.left,
      top: rect.top,
      width: Math.max(1, rect.width),
      height: Math.max(1, rect.height),
    };
  };

  const handleLinkMove = (e: MouseEvent<HTMLAnchorElement>) => {
    if (reducedMotionRef.current || !animRef.current) return;
    const b = linkBoundsRef.current;
    const nx = clamp01((e.clientX - b.left) / b.width) * 2 - 1;
    const ny = clamp01((e.clientY - b.top) / b.height) * 2 - 1;
    animRef.current.x(nx * 16);
    animRef.current.y(ny * 10);
  };

  const handleLinkLeave = () => {
    if (reducedMotionRef.current || !animRef.current) return;
    animRef.current.x(0);
    animRef.current.y(0);
  };

  const handleEmailSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) return;
    setSubmittedNote(
      `Saved ${trimmed} locally.`
    );
    setEmail("");
  };

  return (
    <footer
      id="faq"
      className="below-fold-section bg-transparent px-[max(5vw,40px)] pt-24 pb-16 text-black [[data-theme=inverted]_&]:text-[#F0F1FA] max-[811px]:px-[25px]"
    >
      <div className="mx-auto max-w-[1440px]">
        {/* "+" divider row */}
        <div
          aria-hidden="true"
          className="flex items-center justify-between border-t border-black/10 pt-6 text-xs text-black/45 [[data-theme=inverted]_&]:border-white/10 [[data-theme=inverted]_&]:text-white/45"
        >
          <span>+</span>
          <span>+</span>
          <span>+</span>
          <span>+</span>
        </div>

        {/* Huge cursor-reactive "Let's plan" mailto link */}
        <div className="mt-16">
          <a
            ref={linkRef}
            href={BRAND.primaryCta.href}
            data-cursor={BRAND.primaryCta.badge}
            onMouseEnter={handleLinkEnter}
            onMouseMove={handleLinkMove}
            onMouseLeave={handleLinkLeave}
            className="group inline-flex items-center gap-4 font-medium text-black transition-colors duration-300 hover:text-[#1A2FFB] [[data-theme=inverted]_&]:text-[#F0F1FA] [[data-theme=inverted]_&]:hover:text-[#4DA3FF] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1A2FFB]"
            style={{
              fontSize: "clamp(48px, 9vw, 132px)",
              lineHeight: 1.05,
              letterSpacing: "-0.02em",
            }}
          >
            <span>Let&apos;s plan</span>
            <ArrowUpRight
              className="h-[0.75em] w-[0.75em] transition-transform duration-300 ease-[cubic-bezier(.35,0,0,1)] group-hover:translate-x-2 group-hover:-translate-y-2"
              strokeWidth={1.5}
              aria-hidden="true"
            />
          </a>
        </div>

        {/* "+" divider row */}
        <div
          aria-hidden="true"
          className="mt-16 flex items-center justify-between text-xs text-black/45 [[data-theme=inverted]_&]:text-white/45"
        >
          <span>+</span>
          <span>+</span>
          <span>+</span>
          <span>+</span>
        </div>

        {/* Single column under 812px; 12-col split on desktop */}
        <div className="mt-12 grid grid-cols-1 gap-12 min-[812px]:grid-cols-12 min-[812px]:gap-[2vw]">
          {/* Left: short pill email input + brand meta */}
          <div className="space-y-6 min-[812px]:col-span-5">
            <h2
              className="text-xl font-medium text-black [[data-theme=inverted]_&]:text-[#F0F1FA]"
              style={{ lineHeight: 1.05, letterSpacing: "-0.02em" }}
            >
              Release notes &amp; DXF updates
            </h2>
            <p className="max-w-sm text-[15px] leading-[1.5] text-black/65 [[data-theme=inverted]_&]:text-white/65">
              {BRAND.tagline}
            </p>

            <form
              onSubmit={handleEmailSubmit}
              className="flex max-w-md items-center rounded-[100px] border border-black/15 bg-white p-1.5 [[data-theme=inverted]_&]:border-white/15 [[data-theme=inverted]_&]:bg-[#0B0C11]"
            >
              <label htmlFor="footer-email" className="sr-only">
                Email address
              </label>
              <input
                id="footer-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@studio.in"
                className="min-w-0 flex-1 bg-transparent px-4 py-2 text-sm text-black placeholder:text-black/40 focus:outline-none"
              />
              <button
                type="submit"
                className="h-10 shrink-0 rounded-[100px] bg-black px-5 text-xs font-medium text-white transition-colors duration-[400ms] ease-[cubic-bezier(.35,0,0,1)] hover:bg-[#1A2FFB]"
              >
                Notify
              </button>
            </form>

            {submittedNote && (
              <p className="text-xs font-medium text-[#1A2FFB]">
                {submittedNote}
              </p>
            )}
          </div>

          {/* Right: FAQ accordion */}
          <div className="min-[812px]:col-span-7">
            <h2
              className="text-sm font-medium text-black/60 [[data-theme=inverted]_&]:text-white/60"
              style={{ lineHeight: 1.05, letterSpacing: "-0.02em" }}
            >
              Frequently asked questions
            </h2>

            <dl className="mt-4 divide-y divide-black/10 border-y border-black/10 [[data-theme=inverted]_&]:divide-white/10 [[data-theme=inverted]_&]:border-white/10">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q} className="py-4">
                    <dt>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setOpenFaq(isOpen ? null : idx)}
                        className="flex w-full items-center justify-between gap-4 py-1 text-left text-base font-medium text-black transition-colors hover:text-[#1A2FFB] [[data-theme=inverted]_&]:text-[#F0F1FA] [[data-theme=inverted]_&]:hover:text-[#4DA3FF]"
                      >
                        <span>{item.q}</span>
                        <Plus
                          className={`h-4 w-4 shrink-0 text-black/60 transition-transform duration-300 ease-[cubic-bezier(.35,0,0,1)] [[data-theme=inverted]_&]:text-white/60 ${
                            isOpen ? "rotate-45 text-[#1A2FFB]" : ""
                          }`}
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                      </button>
                    </dt>
                    {isOpen && (
                      <dd className="mt-2.5 pr-8 text-[15px] leading-[1.6] text-black/65 [[data-theme=inverted]_&]:text-white/65">
                        {item.a}
                      </dd>
                    )}
                  </div>
                );
              })}
            </dl>
          </div>
        </div>

        {/* Bottom row + interactive spring-letter huge footer wordmark */}
        <div
          ref={wordmarkWrapRef}
          aria-label={BRAND.name}
          className="mt-16 select-none overflow-hidden border-t border-black/10 pt-10 pb-6 [[data-theme=inverted]_&]:border-white/10"
        >
          <div className="flex w-full items-baseline justify-between font-medium text-black [[data-theme=inverted]_&]:text-[#F0F1FA]">
            {FOOTER_WORDMARK_CHARS.map((ch, idx) => (
              <span
                key={`${ch}-${idx}`}
                ref={(el) => {
                  letterRefs.current[idx] = el;
                }}
                style={{
                  fontSize: "clamp(44px, 11.2vw, 168px)",
                  lineHeight: 0.95,
                  letterSpacing: "-0.03em",
                }}
                className="inline-block will-change-transform"
              >
                {ch === " " ? "\u00A0" : ch}
              </span>
            ))}
          </div>
        </div>

        <div className="flex flex-col items-start justify-between gap-4 border-t border-black/10 pt-6 text-xs text-black/55 [[data-theme=inverted]_&]:border-white/10 [[data-theme=inverted]_&]:text-white/55 min-[812px]:flex-row min-[812px]:items-center">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-2 font-semibold text-black [[data-theme=inverted]_&]:text-[#F0F1FA]">
              <BrandMark className="h-[18px] w-[18px]" />
              <span>{BRAND.name}</span>
            </span>
            <span>{BRAND.audience}</span>
          </div>
          <p className="text-xs text-black/55 [[data-theme=inverted]_&]:text-white/55">
            Illustration. Scan accuracy varies by room: always verify dimensions
            on site before cutting or ordering.
          </p>
        </div>
      </div>
    </footer>
  );
}

export default Footer;

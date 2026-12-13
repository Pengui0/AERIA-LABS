"use client";

import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { createAnimatable, spring, type AnimatableObject } from "animejs";
import { ArrowUpRight, Plus } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { clamp01 } from "@/lib/sequence";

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
  const animRef = useRef<AnimatableObject | null>(null);
  const offsetRef = useRef({ x: 0, y: 0 });
  const reducedMotionRef = useRef(false);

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

  const handleLinkMove = (e: MouseEvent<HTMLAnchorElement>) => {
    if (reducedMotionRef.current || !animRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = clamp01((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = clamp01((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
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
      className="bg-[#F0F1FA] px-[max(5vw,40px)] pt-[144px] pb-16 text-black max-[811px]:px-[25px]"
    >
      <div className="mx-auto max-w-[1440px]">
        {/* "+" divider row */}
        <div
          aria-hidden="true"
          className="flex items-center justify-between border-t border-black/10 pt-6 text-xs text-black/45"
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
            onMouseMove={handleLinkMove}
            onMouseLeave={handleLinkLeave}
            className="group inline-flex items-center gap-4 font-medium text-black transition-colors duration-300 hover:text-[#1A2FFB] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1A2FFB] will-change-transform"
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
          className="mt-16 flex items-center justify-between text-xs text-black/45"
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
              className="text-xl font-medium text-black"
              style={{ lineHeight: 1.05, letterSpacing: "-0.02em" }}
            >
              Release notes &amp; DXF updates
            </h2>
            <p className="max-w-sm text-[15px] leading-[1.5] text-black/65">
              {BRAND.tagline}
            </p>

            <form
              onSubmit={handleEmailSubmit}
              className="flex max-w-md items-center rounded-[100px] border border-black/15 bg-white p-1.5"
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
              className="text-sm font-medium text-black/60"
              style={{ lineHeight: 1.05, letterSpacing: "-0.02em" }}
            >
              Frequently asked questions
            </h2>

            <dl className="mt-4 divide-y divide-black/10 border-y border-black/10">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q} className="py-4">
                    <dt>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setOpenFaq(isOpen ? null : idx)}
                        className="flex w-full items-center justify-between gap-4 py-1 text-left text-base font-medium text-black transition-colors hover:text-[#1A2FFB]"
                      >
                        <span>{item.q}</span>
                        <Plus
                          className={`h-4 w-4 shrink-0 text-black/60 transition-transform duration-300 ease-[cubic-bezier(.35,0,0,1)] ${
                            isOpen ? "rotate-45 text-[#1A2FFB]" : ""
                          }`}
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                      </button>
                    </dt>
                    {isOpen && (
                      <dd className="mt-2.5 pr-8 text-[15px] leading-[1.6] text-black/65">
                        {item.a}
                      </dd>
                    )}
                  </div>
                );
              })}
            </dl>
          </div>
        </div>

        {/* Bottom row (single Illustration note) */}
        <div className="mt-16 flex flex-col items-start justify-between gap-4 border-t border-black/10 pt-8 text-xs text-black/55 min-[812px]:flex-row min-[812px]:items-center">
          <div className="flex flex-wrap items-center gap-4">
            <span className="font-semibold text-black">
              {BRAND.name}
            </span>
            <span>{BRAND.audience}</span>
          </div>
          <p className="text-xs text-black/55">
            Illustration. Scan accuracy varies by room: always verify dimensions
            on site before cutting or ordering.
          </p>
        </div>
      </div>
    </footer>
  );
}

export default Footer;

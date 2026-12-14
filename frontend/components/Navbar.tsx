"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowUpRight, Contrast, Menu, X } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { scrollStore } from "@/components/SmoothScroll";
import { themeStore } from "@/lib/themeStore";

export function Navbar() {
  const headerRef = useRef<HTMLElement | null>(null);
  const toggleBtnRef = useRef<HTMLButtonElement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const themeMode = useSyncExternalStore(
    themeStore.subscribe,
    themeStore.get,
    () => "light" as const
  );
  const isInverted = themeMode === "inverted";

  useEffect(() => {
    const headerEl = headerRef.current;
    if (!headerEl) return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let prevScrolled = "";
    let prevHidden = "";
    let prevOverDark = "";
    let heroEnd = window.innerHeight * 1.9;

    const overviewEl = document.getElementById("overview");
    const measureHero = () => {
      heroEnd = overviewEl ? overviewEl.offsetHeight : window.innerHeight * 1.9;
    };
    measureHero();
    const ro = overviewEl ? new ResizeObserver(measureHero) : null;
    if (overviewEl && ro) ro.observe(overviewEl);

    const sync = (state: ReturnType<typeof scrollStore.get>) => {
      const nextScrolled = state.scroll > 32 ? "true" : "false";
      if (nextScrolled !== prevScrolled) {
        prevScrolled = nextScrolled;
        headerEl.dataset.scrolled = nextScrolled;
      }

      const nextOverDark = state.scroll < heroEnd - 48 ? "true" : "false";
      if (nextOverDark !== prevOverDark) {
        prevOverDark = nextOverDark;
        headerEl.dataset.overDark = nextOverDark;
      }

      let nextHidden = "false";
      if (!motionQuery.matches && !menuOpen) {
        if (state.scroll > 80 && state.direction === 1) {
          nextHidden = "true";
        } else if (state.direction === -1 || state.scroll <= 48) {
          nextHidden = "false";
        } else {
          nextHidden = prevHidden || "false";
        }
      }
      if (nextHidden !== prevHidden) {
        prevHidden = nextHidden;
        headerEl.dataset.hidden = nextHidden;
      }
    };

    sync(scrollStore.get());
    const unsub = scrollStore.subscribe(sync);

    let idleId = 0;
    const warm = () => {
      const btn = toggleBtnRef.current;
      if (!btn) return;
      const r = btn.getBoundingClientRect();
      themeStore.warmAt(r.left + r.width * 0.5, r.top + r.height * 0.5);
    };
    const timerId = window.setTimeout(() => {
      if ("requestIdleCallback" in window) {
        idleId = window.requestIdleCallback(warm, { timeout: 1500 });
      } else {
        warm();
      }
    }, 900);

    return () => {
      ro?.disconnect();
      unsub();
      window.clearTimeout(timerId);
      if (idleId && "cancelIdleCallback" in window) {
        window.cancelIdleCallback(idleId);
      }
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  const handleNavClick = (href: string) => {
    setMenuOpen(false);
    if (href.startsWith("/#")) {
      const id = href.slice(2);
      const target = document.getElementById(id);
      if (target) {
        scrollStore.scrollTo(target, { offset: -64 });
      }
    }
  };

  const handleToggleTheme = () => {
    const btn = toggleBtnRef.current;
    if (btn) {
      const r = btn.getBoundingClientRect();
      themeStore.toggleFromPoint(r.left + r.width * 0.5, r.top + r.height * 0.5);
      return;
    }
    themeStore.toggleFromPoint((window.innerWidth || 1440) - 56, 32);
  };

  return (
    <>
      <header
        ref={headerRef}
        data-scrolled="false"
        data-hidden="false"
        data-over-dark="true"
        className="group fixed inset-x-0 top-0 z-40 h-16 translate-y-0 bg-transparent transition-transform duration-300 ease-[cubic-bezier(0.35,0,0,1)] will-change-transform data-[hidden=true]:-translate-y-full data-[over-dark=false]:data-[scrolled=true]:bg-[#F0F1FA]/92 data-[over-dark=true]:data-[scrolled=true]:bg-[#07080C]/85 [[data-theme=inverted]_&]:data-[over-dark=false]:data-[scrolled=true]:bg-[#07080C]/90 [[data-theme=inverted]_&]:data-[over-dark=true]:data-[scrolled=true]:bg-[#F0F1FA]/92 focus-within:translate-y-0"
      >
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between px-[25px] min-[812px]:px-[max(5vw,40px)]">
          <Link
            href="/"
            className="text-base font-semibold tracking-[-0.02em] text-black transition-opacity duration-200 hover:opacity-70 group-data-[over-dark=true]:text-[#F0F1FA] [[data-theme=inverted]_&]:text-[#F0F1FA] [[data-theme=inverted]_&]:group-data-[over-dark=true]:text-black"
          >
            {BRAND.name}
          </Link>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-controls="site-nav-drawer"
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              className="inline-flex h-9 items-center gap-2 rounded-[100px] bg-[#E3E5F2] px-4 text-xs font-medium text-black transition-colors duration-200 hover:bg-[#D5D8EB] group-data-[over-dark=true]:bg-white/15 group-data-[over-dark=true]:text-[#F0F1FA] group-data-[over-dark=true]:hover:bg-white/25 [[data-theme=inverted]_&]:bg-white/15 [[data-theme=inverted]_&]:text-[#F0F1FA] [[data-theme=inverted]_&]:hover:bg-white/25 [[data-theme=inverted]_&]:group-data-[over-dark=true]:bg-black/10 [[data-theme=inverted]_&]:group-data-[over-dark=true]:text-black [[data-theme=inverted]_&]:group-data-[over-dark=true]:hover:bg-black/15"
            >
              <span>{menuOpen ? "Close" : "Menu"}</span>
              {menuOpen ? (
                <X className="h-3.5 w-3.5" strokeWidth={1.75} />
              ) : (
                <Menu className="h-3.5 w-3.5" strokeWidth={1.75} />
              )}
            </button>

            {/* Circular top-right ink-wash theme toggle */}
            <button
              ref={toggleBtnRef}
              type="button"
              onClick={handleToggleTheme}
              aria-label={isInverted ? "Sweep ink to default theme" : "Sweep ink to inverted theme"}
              aria-pressed={isInverted}
              data-cursor="Ink"
              data-magnetic="true"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-black/15 bg-white text-black shadow-[0_6px_18px_rgba(7,8,12,0.08)] transition-colors duration-200 hover:border-[#1A2FFB] hover:text-[#1A2FFB] group-data-[over-dark=true]:border-white/25 group-data-[over-dark=true]:bg-[#0B0C11] group-data-[over-dark=true]:text-[#F0F1FA] [[data-theme=inverted]_&]:border-white/25 [[data-theme=inverted]_&]:bg-[#0B0C11] [[data-theme=inverted]_&]:text-[#F0F1FA] [[data-theme=inverted]_&]:group-data-[over-dark=true]:border-black/15 [[data-theme=inverted]_&]:group-data-[over-dark=true]:bg-white [[data-theme=inverted]_&]:group-data-[over-dark=true]:text-black"
            >
              <Contrast
                className={`h-4 w-4 transition-transform duration-300 ${
                  isInverted ? "rotate-180" : ""
                }`}
                strokeWidth={1.75}
              />
            </button>
          </div>
        </div>
      </header>

      <nav
        id="site-nav-drawer"
        aria-label="Primary navigation"
        aria-hidden={!menuOpen}
        className={`fixed inset-x-0 top-16 z-30 px-[25px] pt-3 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] min-[812px]:px-[max(5vw,40px)] ${
          menuOpen
            ? "pointer-events-auto translate-y-0 opacity-100"
            : "pointer-events-none -translate-y-3 opacity-0"
        }`}
      >
        <div className="grain-surface ml-auto w-full max-w-md rounded-[20px] bg-[#07080C] p-6 text-[#F0F1FA] shadow-[0_18px_48px_rgba(7,8,12,0.18)]">
          <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
            <span className="text-xs font-medium text-white/55">
              Navigation
            </span>
            <span className="text-white/40">+</span>
          </div>

          <ul className="space-y-1">
            {BRAND.navLinks.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  tabIndex={menuOpen ? 0 : -1}
                  onClick={() => handleNavClick(item.href)}
                  className="group flex items-center justify-between rounded-[10px] px-3 py-2.5 transition-colors duration-200 hover:bg-white/10"
                >
                  <span className="text-lg font-medium tracking-[-0.02em] leading-[1.05] text-[#F0F1FA]">
                    {item.label}
                  </span>
                  <ArrowUpRight
                    className="h-4 w-4 text-white/40 transition-transform duration-300 ease-[cubic-bezier(0.35,0,0,1)] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#1A2FFB]"
                    strokeWidth={1.5}
                  />
                </Link>
              </li>
            ))}
          </ul>

          <div className="mt-5 border-t border-white/10 pt-4">
            <a
              href={BRAND.primaryCta.href}
              tabIndex={menuOpen ? 0 : -1}
              onClick={() => setMenuOpen(false)}
              className="lusion-pill w-full border border-white/20 bg-white px-5 py-3 text-sm font-medium text-black hover:border-accent hover:text-white"
            >
              <span>{BRAND.primaryCta.label}</span>
              <span className="text-xs opacity-65">
                {BRAND.primaryCta.badge}
              </span>
              <ArrowUpRight className="h-4 w-4" strokeWidth={1.75} />
            </a>
          </div>
        </div>
      </nav>
    </>
  );
}

export default Navbar;

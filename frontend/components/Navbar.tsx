"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { scrollStore } from "@/components/SmoothScroll";

export function Navbar() {
  const [hidden, setHidden] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    const unsub = scrollStore.subscribe((state) => {
      setScrolled(state.scroll > 32);
      if (motionQuery.matches || menuOpen) {
        setHidden(false);
        return;
      }
      if (state.scroll > 80 && state.direction === 1) {
        setHidden(true);
      } else if (state.direction === -1 || state.scroll <= 48) {
        setHidden(false);
      }
    });

    return () => unsub();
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

  return (
    <>
      <header
        className={`fixed inset-x-0 top-0 z-40 h-16 transition-all duration-300 ease-[cubic-bezier(0.35,0,0,1)] focus-within:translate-y-0 ${
          hidden && !menuOpen ? "-translate-y-full" : "translate-y-0"
        } ${
          scrolled
            ? "bg-gradient-to-b from-[#F0F1FA]/95 via-[#F0F1FA]/75 to-transparent backdrop-blur-[6px]"
            : "bg-transparent"
        }`}
      >
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between px-[25px] min-[812px]:px-[max(5vw,40px)]">
          <Link
            href="/"
            className="text-base font-semibold tracking-[-0.02em] text-black transition-opacity duration-200 hover:opacity-70"
          >
            {BRAND.name}
          </Link>

          <div className="flex items-center gap-2.5">
            <a
              href={BRAND.primaryCta.href}
              data-cursor={BRAND.primaryCta.badge}
              className="lusion-pill h-9 border border-black/10 bg-[#0E1017] px-4 text-xs font-medium text-white hover:border-[#1A2FFB]"
            >
              <span>{BRAND.primaryCta.label}</span>
              <span className="rounded-full bg-white/15 px-2 py-0.5 text-[11px] text-white/85">
                {BRAND.primaryCta.badge}
              </span>
            </a>

            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-controls="site-nav-drawer"
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              className="inline-flex h-9 items-center gap-2 rounded-[100px] bg-[#E3E5F2] px-4 text-xs font-medium text-black transition-colors duration-200 hover:bg-[#D5D8EB]"
            >
              <span>{menuOpen ? "Close" : "Menu"}</span>
              {menuOpen ? (
                <X className="h-3.5 w-3.5" strokeWidth={1.75} />
              ) : (
                <Menu className="h-3.5 w-3.5" strokeWidth={1.75} />
              )}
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

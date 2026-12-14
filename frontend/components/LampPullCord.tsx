"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { scrollStore } from "@/components/SmoothScroll";
import { adaptiveQuality } from "@/lib/adaptiveQuality";
import { themeStore } from "@/lib/themeStore";

const SEGMENTS = 10;
const NODES = SEGMENTS + 1;
const BASE_SEG_LEN = 9.4;
const REST_Y = 8 + SEGMENTS * BASE_SEG_LEN; // ~102px down from ceiling
const PULL_THRESHOLD = 32; // px stretch past rest to click-toggle theme
const CANVAS_W = 104;
const CANVAS_H = 240;
const ANCHOR_X = CANVAS_W * 0.5;
const ANCHOR_Y = 8;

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

export function LampPullCord() {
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
  const themeMode = useSyncExternalStore(
    themeStore.subscribe,
    themeStore.get,
    () => "light" as const
  );
  const isInverted = themeMode === "inverted";

  const boxRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const knobRef = useRef<HTMLButtonElement | null>(null);

  const stateRef = useRef({
    x: new Float32Array(NODES),
    y: new Float32Array(NODES),
    px: new Float32Array(NODES),
    py: new Float32Array(NODES),
    dragging: false,
    armed: true,
    dragMoved: 0,
    dragClientX: 0,
    dragClientY: 0,
    pullOffsetY: 0,
    snapPulse: 0,
    quickTugMs: -1,
    quickTugFired: false,
    boxLeft: 0,
    boxTop: 0,
    active: true,
    ptrLastX: 0,
    ptrLastY: 0,
    hasPtr: false,
    overDark: true,
  });

  useEffect(() => {
    if (!isClient || reducedMotion) return;

    let idleId = 0;
    const warm = () => {
      const knob = knobRef.current;
      if (knob) {
        const r = knob.getBoundingClientRect();
        themeStore.warmAt(r.left + r.width * 0.5, r.top + r.height * 0.5);
      } else {
        themeStore.warmAt((window.innerWidth || 1440) - 56, REST_Y + 14);
      }
    };

    const timerId = window.setTimeout(() => {
      if ("requestIdleCallback" in window) {
        idleId = window.requestIdleCallback(warm, { timeout: 1500 });
      } else {
        warm();
      }
    }, 900);

    return () => {
      window.clearTimeout(timerId);
      if (idleId && "cancelIdleCallback" in window) {
        window.cancelIdleCallback(idleId);
      }
    };
  }, [isClient, reducedMotion]);

  useEffect(() => {
    const box = boxRef.current;
    const canvas = canvasRef.current;
    const knob = knobRef.current;
    if (!isClient || !box || !canvas || !knob || reducedMotion) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const v = stateRef.current;
    for (let i = 0; i < NODES; i++) {
      v.x[i] = ANCHOR_X;
      v.y[i] = ANCHOR_Y + i * BASE_SEG_LEN;
      v.px[i] = v.x[i] + (i === SEGMENTS ? 0.5 : 0);
      v.py[i] = v.y[i];
    }

    let heroEnd = (window.innerHeight || 900) * 1.9;
    let cylTop = heroEnd;
    let featuresEnd = heroEnd * 2;
    const overviewEl = document.getElementById("overview");
    const cylEl = document.getElementById("capabilities-transition");
    const featEl = document.getElementById("features");
    const measure = () => {
      const r = box.getBoundingClientRect();
      v.boxLeft = r.left;
      v.boxTop = r.top;
      if (overviewEl) heroEnd = overviewEl.offsetHeight;
      if (cylEl) cylTop = cylEl.getBoundingClientRect().top + window.scrollY;
      if (featEl) {
        featuresEnd = featEl.getBoundingClientRect().top + window.scrollY + featEl.offsetHeight;
      }
      const dpr = Math.min(adaptiveQuality.get().maxDpr, window.devicePixelRatio || 1);
      const cw = Math.round(CANVAS_W * dpr);
      const ch = Math.round(CANVAS_H * dpr);
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      v.active = true;
    };
    measure();

    const ro = new ResizeObserver(measure);
    ro.observe(box);
    if (overviewEl) ro.observe(overviewEl);
    if (featEl) ro.observe(featEl);
    const unsubQ = adaptiveQuality.subscribe(measure);

    const triggerSnapToggle = (clientX: number, clientY: number) => {
      v.snapPulse = 1.0;
      v.py[SEGMENTS] = v.y[SEGMENTS] - 3.6;
      v.active = true;
      themeStore.toggleFromPoint(clientX, clientY);
    };

    const onGlobalPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" && !v.dragging) return;
      const lx = e.clientX - v.boxLeft;
      const ly = e.clientY - v.boxTop;

      if (v.dragging) {
        const dx = e.clientX - v.dragClientX;
        const dy = e.clientY - v.dragClientY;
        v.dragMoved += Math.hypot(dx, dy);
        v.dragClientX = e.clientX;
        v.dragClientY = e.clientY;

        const targetX = Math.max(16, Math.min(CANVAS_W - 16, lx));
        // Resist slightly past REST_Y + PULL_THRESHOLD so pull feels taut
        const rawStretch = Math.max(0, ly - v.pullOffsetY - REST_Y);
        const dampedStretch =
          rawStretch <= PULL_THRESHOLD
            ? rawStretch
            : PULL_THRESHOLD + (rawStretch - PULL_THRESHOLD) * 0.45;
        const targetY = Math.max(
          ANCHOR_Y + 40,
          Math.min(CANVAS_H - 46, REST_Y + dampedStretch)
        );

        v.x[SEGMENTS] = targetX;
        v.y[SEGMENTS] = targetY;
        v.px[SEGMENTS] = targetX;
        v.py[SEGMENTS] = targetY;
        v.active = true;

        const stretch = targetY - REST_Y;
        if (stretch >= PULL_THRESHOLD && v.armed) {
          v.armed = false;
          knob.dataset.cursor = "Click!";
          triggerSnapToggle(e.clientX, e.clientY);
        } else if (v.armed) {
          knob.dataset.cursor = stretch > 12 ? "Pull..." : "Pull";
        }
        return;
      }

      if (lx < -12 || lx > CANVAS_W + 12 || ly < 0 || ly > CANVAS_H) {
        v.hasPtr = false;
        return;
      }

      if (!v.hasPtr) {
        v.hasPtr = true;
        v.ptrLastX = lx;
        v.ptrLastY = ly;
        return;
      }

      const pvx = Math.max(-16, Math.min(16, lx - v.ptrLastX));
      const pvy = Math.max(-16, Math.min(16, ly - v.ptrLastY));
      v.ptrLastX = lx;
      v.ptrLastY = ly;

      for (let i = 1; i < NODES; i++) {
        const dist = Math.hypot(v.x[i] - lx, v.y[i] - ly);
        if (dist < 38) {
          const factor = (1 - dist / 38) * 0.36;
          v.px[i] -= pvx * factor;
          v.py[i] -= pvy * factor;
          v.active = true;
        }
      }
    };

    const onGlobalPointerUp = () => {
      if (!v.dragging) return;
      const wasClick = v.dragMoved < 6 && v.armed;
      v.dragging = false;
      v.armed = true;
      knob.dataset.cursor = "Pull";
      if (wasClick) {
        v.quickTugMs = performance.now();
        v.quickTugFired = false;
      }
      v.active = true;
    };

    window.addEventListener("pointermove", onGlobalPointerMove, { passive: true });
    window.addEventListener("pointerup", onGlobalPointerUp, { passive: true });

    let prevMobileHidden = "";
    const unsubScroll = scrollStore.subscribe((s) => {
      const inHero = s.scroll < heroEnd - 48;
      const inTheater = s.scroll >= cylTop - 48 && s.scroll < featuresEnd - 48;
      const nextOverDark = inHero || inTheater;
      if (nextOverDark !== v.overDark) {
        v.overDark = nextOverDark;
        v.active = true;
      }
      let nextMobileHidden = "false";
      if (!v.dragging && s.scroll > 80 && s.direction === 1) {
        nextMobileHidden = "true";
      } else if (s.direction === -1 || s.scroll <= 48 || v.dragging) {
        nextMobileHidden = "false";
      } else {
        nextMobileHidden = prevMobileHidden || "false";
      }
      if (nextMobileHidden !== prevMobileHidden) {
        prevMobileHidden = nextMobileHidden;
        box.dataset.mobileHidden = nextMobileHidden;
      }
      if (Math.abs(s.velocity) > 0.15) {
        v.px[SEGMENTS] += Math.max(-0.45, Math.min(0.45, s.velocity * 0.018));
        v.active = true;
      }
    });

    const unsubTheme = themeStore.subscribe(() => {
      v.active = true;
    });

    const unsubFrame = scrollStore.subscribeFrame((now, dt) => {
      if (!v.active || document.hidden) return;

      const inverted = themeStore.get() === "inverted";
      const onDarkSurface = inverted ? !v.overDark : v.overDark;

      // Crisp mechanical quick-tug animation for click/keyboard activation
      if (v.quickTugMs >= 0) {
        const elapsed = now - v.quickTugMs;
        if (elapsed < 120) {
          const t = Math.sin((elapsed / 120) * Math.PI * 0.5);
          v.y[SEGMENTS] = REST_Y + t * (PULL_THRESHOLD + 4);
          v.x[SEGMENTS] = ANCHOR_X;
          v.px[SEGMENTS] = v.x[SEGMENTS];
          v.py[SEGMENTS] = v.y[SEGMENTS];
        } else {
          if (!v.quickTugFired) {
            v.quickTugFired = true;
            const r = knob.getBoundingClientRect();
            triggerSnapToggle(r.left + r.width * 0.5, r.top + r.height * 0.5);
          }
          v.quickTugMs = -1;
        }
      }

      if (v.snapPulse > 0) {
        v.snapPulse = Math.max(0, v.snapPulse - dt * 3.8);
      }

      const stretchNow = Math.max(0, v.y[SEGMENTS] - REST_Y);
      const effectiveSegLen =
        BASE_SEG_LEN + (v.dragging || v.quickTugMs >= 0 ? stretchNow / SEGMENTS : 0);

      const gravity = 1350 * dt * dt;
      const damp = 0.982;

      for (let i = 1; i < NODES; i++) {
        if ((v.dragging || v.quickTugMs >= 0) && i === SEGMENTS) continue;
        const nx = v.x[i] + (v.x[i] - v.px[i]) * damp;
        const ny = v.y[i] + (v.y[i] - v.py[i]) * damp + gravity;
        v.px[i] = v.x[i];
        v.py[i] = v.y[i];
        v.x[i] = nx;
        v.y[i] = ny;
      }

      for (let iter = 0; iter < 6; iter++) {
        v.x[0] = ANCHOR_X;
        v.y[0] = ANCHOR_Y;
        for (let i = 0; i < SEGMENTS; i++) {
          const dx = v.x[i + 1] - v.x[i];
          const dy = v.y[i + 1] - v.y[i];
          const d = Math.hypot(dx, dy) || 0.001;
          const diff = (d - effectiveSegLen) / d;

          if (i === 0) {
            v.x[i + 1] -= dx * diff;
            v.y[i + 1] -= dy * diff;
          } else if ((v.dragging || v.quickTugMs >= 0) && i + 1 === SEGMENTS) {
            v.x[i] += dx * diff;
            v.y[i] += dy * diff;
          } else {
            v.x[i] += dx * diff * 0.5;
            v.y[i] += dy * diff * 0.5;
            v.x[i + 1] -= dx * diff * 0.5;
            v.y[i + 1] -= dy * diff * 0.5;
          }
        }
      }

      // Draw ceiling brass/obsidian canopy + beaded metallic pull-chain + snap pulse
      ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

      const chainColor = onDarkSurface
        ? "rgba(240, 241, 250, 0.55)"
        : "rgba(15, 18, 28, 0.58)";
      const beadHighlight = onDarkSurface
        ? "rgba(255, 255, 255, 0.9)"
        : "rgba(255, 255, 255, 0.72)";
      const beadBody = onDarkSurface
        ? "rgba(218, 222, 240, 0.85)"
        : "rgba(26, 29, 41, 0.85)";
      const accentColor = inverted ? "#1A2FFB" : "#F5A623";

      // Click-snap shock ripple at ceiling canopy
      if (v.snapPulse > 0.02) {
        const ringR = 8 + (1 - v.snapPulse) * 26;
        ctx.save();
        ctx.beginPath();
        ctx.arc(ANCHOR_X, 6, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = accentColor;
        ctx.globalAlpha = v.snapPulse * 0.65;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }

      // Top architectural canopy collar
      ctx.fillStyle = onDarkSurface ? "#1A1D28" : "#11131C";
      ctx.beginPath();
      ctx.roundRect(ANCHOR_X - 11, 0, 22, 7, [0, 0, 4, 4]);
      ctx.fill();
      ctx.fillStyle = accentColor;
      ctx.beginPath();
      ctx.arc(ANCHOR_X, 7, 2.5, 0, Math.PI * 2);
      ctx.fill();

      // Core braided cord spline
      ctx.beginPath();
      ctx.moveTo(v.x[0], v.y[0]);
      for (let i = 1; i < NODES; i++) {
        ctx.lineTo(v.x[i], v.y[i]);
      }
      ctx.strokeStyle = chainColor;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Machined ball-chain beads along nodes
      for (let i = 1; i < NODES; i++) {
        const bx = v.x[i];
        const by = v.y[i];
        ctx.beginPath();
        ctx.arc(bx, by, 1.9, 0, Math.PI * 2);
        ctx.fillStyle = beadBody;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(bx - 0.55, by - 0.55, 0.65, 0, Math.PI * 2);
        ctx.fillStyle = beadHighlight;
        ctx.fill();
      }

      const tx = v.x[SEGMENTS];
      const ty = v.y[SEGMENTS];
      const angle = Math.atan2(
        tx - v.x[SEGMENTS - 1],
        Math.max(4, ty - v.y[SEGMENTS - 1])
      );
      knob.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(
        2
      )}px, 0) translate(-50%, 0) rotate(${(-angle).toFixed(3)}rad)`;

      let energy = 0;
      for (let i = 1; i < NODES; i++) {
        energy += Math.abs(v.x[i] - v.px[i]) + Math.abs(v.y[i] - v.py[i]);
      }
      if (
        !v.dragging &&
        v.quickTugMs < 0 &&
        v.snapPulse <= 0 &&
        energy < 0.035
      ) {
        v.active = false;
      }
    });

    return () => {
      ro.disconnect();
      unsubQ();
      unsubScroll();
      unsubTheme();
      unsubFrame();
      window.removeEventListener("pointermove", onGlobalPointerMove);
      window.removeEventListener("pointerup", onGlobalPointerUp);
    };
  }, [isClient, reducedMotion]);

  if (!isClient) return null;

  if (reducedMotion) {
    return (
      <div className="fixed top-3.5 right-[max(calc(5vw-6px),18px)] z-40">
        <button
          type="button"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            themeStore.toggleFromPoint(r.left + r.width * 0.5, r.top + r.height * 0.5);
          }}
          aria-label={isInverted ? "Pull lamp switch to light theme" : "Pull lamp switch to inverted theme"}
          aria-pressed={isInverted}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-black/15 bg-white text-black shadow-[0_6px_18px_rgba(7,8,12,0.12)] transition-colors duration-200 hover:border-[#F5A623] [[data-theme=inverted]_&]:border-white/25 [[data-theme=inverted]_&]:bg-[#0B0C11] [[data-theme=inverted]_&]:text-[#F0F1FA]"
        >
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              isInverted ? "bg-[#1A2FFB]" : "bg-[#F5A623]"
            }`}
          />
        </button>
      </div>
    );
  }

  return (
    <div
      ref={boxRef}
      data-mobile-hidden="false"
      style={{ width: CANVAS_W, height: CANVAS_H }}
      className="pointer-events-none fixed top-0 right-[max(calc(5vw-30px),2px)] z-40 transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.35,0,0,1)] max-[639px]:data-[mobile-hidden=true]:-translate-y-full max-[639px]:data-[mobile-hidden=true]:opacity-0"
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        style={{ width: CANVAS_W, height: CANVAS_H }}
        className="pointer-events-none block"
      />
      <button
        ref={knobRef}
        type="button"
        data-cursor="Pull"
        aria-label={
          isInverted
            ? "Pull lamp cord down to switch back to default theme"
            : "Pull lamp cord down to switch to inverted light theme"
        }
        aria-pressed={isInverted}
        onPointerDown={(e) => {
          const v = stateRef.current;
          const ly = e.clientY - v.boxTop;
          v.dragging = true;
          v.armed = true;
          v.dragMoved = 0;
          v.dragClientX = e.clientX;
          v.dragClientY = e.clientY;
          v.pullOffsetY = ly - v.y[SEGMENTS];
          v.active = true;
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            const v = stateRef.current;
            v.quickTugMs = performance.now();
            v.quickTugFired = false;
            v.active = true;
          }
        }}
        style={{
          transformOrigin: "50% 0%",
          transform: `translate3d(${ANCHOR_X}px, ${REST_Y}px, 0) translate(-50%, 0)`,
        }}
        className="pointer-events-auto group/knob absolute top-0 left-0 flex h-9 w-7 touch-none cursor-grab flex-col items-center justify-start select-none active:cursor-grabbing will-change-transform focus-visible:outline-none"
      >
        {/* Collar ring joining chain to sculpted weighted pendant finial */}
        <span
          className={`h-1.5 w-2.5 rounded-t-[2px] border transition-colors duration-200 ${
            isInverted
              ? "border-white/25 bg-[#1B1F2E]"
              : "border-black/20 bg-[#D8C6A2]"
          }`}
        />
        {/* Weighted machined barrel + glowing filament core */}
        <span
          className={`relative flex h-7 w-5 flex-col items-center justify-center rounded-b-[10px] rounded-t-[3px] border shadow-[0_8px_18px_rgba(7,8,12,0.28)] transition-colors duration-200 ${
            isInverted
              ? "border-black/15 bg-[#F0F1FA] group-hover/knob:border-[#1A2FFB]"
              : "border-white/25 bg-[#121520] group-hover/knob:border-[#F5A623]"
          }`}
        >
          <span
            className={`h-2.5 w-1.5 rounded-full transition-colors duration-200 ${
              isInverted
                ? "bg-[#1A2FFB] shadow-[0_0_8px_rgba(26,47,251,0.6)]"
                : "bg-[#F5A623] shadow-[0_0_10px_rgba(245,166,35,0.85)]"
            }`}
          />
          <span
            className={`mt-1 h-[1px] w-2.5 ${
              isInverted ? "bg-black/20" : "bg-white/25"
            }`}
          />
        </span>
      </button>
    </div>
  );
}

export default LampPullCord;

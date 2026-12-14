"use client";

import { useEffect, useRef } from "react";
import { scrollStore } from "@/components/SmoothScroll";
import { adaptiveQuality } from "@/lib/adaptiveQuality";
import { themeStore, type SiteThemeMode } from "@/lib/themeStore";

export interface TableRippleEvent {
  readonly seq: number;
  readonly rowId: string;
}

interface TableSplatFieldProps {
  cardRef: React.RefObject<HTMLDivElement | null>;
  rippleEvent: TableRippleEvent;
  hoveredRowId: string | null;
  layoutVersion: number;
}

interface MosaicSplat {
  u: number; // home normalized X [0..1]
  v: number; // home normalized Y [0..1]
  hx: number; // home px
  hy: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rx: number;
  ry: number;
  angle: number;
  spin: number;
  isSquare: boolean;
  paletteIdx: number;
  phase: number;
  glow: number;
}

const LIGHT_PALETTE = [
  [26, 47, 251],   // electric blue accent
  [184, 134, 72],  // warm architectural oak
  [245, 166, 35],  // amber highlight
  [15, 23, 42],    // deep graphite
] as const;

const DARK_PALETTE = [
  [77, 163, 255],  // cool blue
  [226, 179, 118], // warm oak
  [245, 166, 35],  // amber
  [240, 241, 250], // crisp frost
] as const;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function TableSplatField({
  cardRef,
  rippleEvent,
  hoveredRowId,
  layoutVersion,
}: TableSplatFieldProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hoveredRowRef = useRef<string | null>(hoveredRowId);

  useEffect(() => {
    hoveredRowRef.current = hoveredRowId;
  }, [hoveredRowId]);

  const triggerRippleRef = useRef<((rowId: string) => void) | null>(null);
  const measureRowsRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (rippleEvent.seq > 0) {
      triggerRippleRef.current?.(rippleEvent.rowId);
    }
  }, [rippleEvent]);

  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      measureRowsRef.current?.();
    });
    const settledTimer = window.setTimeout(() => {
      measureRowsRef.current?.();
    }, 320);
    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(settledTimer);
    };
  }, [layoutVersion]);

  useEffect(() => {
    const card = cardRef.current;
    const canvas = canvasRef.current;
    if (!card || !canvas) return;

    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    let width = 0;
    let height = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, adaptiveQuality.get().maxDpr);
    let isVisible = false;
    let theme: SiteThemeMode = themeStore.get();
    let time = 0;

    // Cached row mid-Y positions relative to card (measured only on resize/layout change)
    const rowMidY = new Map<string, number>();

    // Pointer state inside card
    const pointer = {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      active: false,
      presence: 0,
    };

    // Subtle 3D physical card tilt + click recoil spring state (applied directly to card transform)
    const tilt = {
      rx: 0,
      ry: 0,
      vrx: 0,
      vry: 0,
      tz: 0,
      vtz: 0,
      recoil: 0,
    };

    // Expanding Gaussian-mosaic ripples triggered on row click
    const ripples: Array<{
      x: number;
      y: number;
      radius: number;
      age: number;
      duration: number;
    }> = [];

    // Deterministic pseudo-random lattice + perimeter splats
    const splats: MosaicSplat[] = [];
    const cols = adaptiveQuality.get().tier === "reduced" ? 10 : 14;
    const rows = adaptiveQuality.get().tier === "reduced" ? 7 : 10;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        // Golden-ratio jitter inside each cell so it reads like scanned splats + mosaic grains
        const jx = ((Math.sin(idx * 12.9898) * 43758.5453) % 1 + 1) % 1;
        const jy = ((Math.sin(idx * 78.233) * 29431.1927) % 1 + 1) % 1;
        const u = (c + 0.18 + jx * 0.64) / cols;
        const v = (r + 0.18 + jy * 0.64) / rows;
        const isSquare = idx % 3 !== 0;

        splats.push({
          u,
          v,
          hx: 0,
          hy: 0,
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          rx: isSquare ? 2.6 + jx * 2.8 : 4.2 + jx * 4.8,
          ry: isSquare ? 2.6 + jy * 2.8 : 2.1 + jy * 2.2,
          angle: (jx - 0.5) * Math.PI,
          spin: (jy - 0.5) * 0.8,
          isSquare,
          paletteIdx: idx % 4,
          phase: idx * 0.61,
          glow: 0,
        });
      }
    }

    function measureRows() {
      const rect = card!.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      rowMidY.clear();
      const rowEls = card!.querySelectorAll<HTMLElement>("[data-splat-row]");
      rowEls.forEach((el) => {
        const r = el.getBoundingClientRect();
        const id = el.dataset.splatRow;
        if (id && r.height > 0) {
          rowMidY.set(id, r.top - rect.top + Math.min(r.height * 0.5, 34));
        }
      });
    }

    measureRowsRef.current = measureRows;

    function updateHomes() {
      for (const s of splats) {
        s.hx = s.u * width;
        s.hy = s.v * height;
        if (s.x === 0 && s.y === 0) {
          s.x = s.hx;
          s.y = s.hy;
        }
      }
    }

    function resize() {
      const rect = card!.getBoundingClientRect();
      width = Math.max(1, Math.round(rect.width));
      height = Math.max(1, Math.round(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, adaptiveQuality.get().maxDpr);

      canvas!.width = Math.round(width * dpr);
      canvas!.height = Math.round(height * dpr);
      canvas!.style.width = `${width}px`;
      canvas!.style.height = `${height}px`;

      updateHomes();
      measureRows();

      if (prefersReduced) {
        drawFrame();
      }
    }

    triggerRippleRef.current = (rowId: string) => {
      if (prefersReduced || width <= 0) return;
      const ry = rowMidY.get(rowId) ?? height * 0.45;
      const rx = pointer.active ? clamp(pointer.x, 40, width - 40) : width * 0.25;
      ripples.push({
        x: rx,
        y: ry,
        radius: 12,
        age: 0,
        duration: 0.72,
      });

      // Gentle physical press impulse on the card + scatter impulse on nearby splats
      tilt.vtz -= 28;
      tilt.recoil = 1;
      for (const s of splats) {
        const dx = s.x - rx;
        const dy = s.y - ry;
        const dist = Math.hypot(dx, dy) || 1;
        if (dist < 240) {
          const push = (1 - dist / 240) * 210;
          s.vx += (dx / dist) * push;
          s.vy += (dy / dist) * push;
          s.glow = Math.max(s.glow, 1 - dist / 240);
        }
      }
    };

    function stepPhysics(dt: number) {
      const cdt = Math.min(dt, 0.05);
      time += cdt;

      pointer.presence = lerp(
        pointer.presence,
        pointer.active ? 1 : 0,
        1 - Math.exp(-8 * cdt)
      );
      pointer.vx *= 0.85;
      pointer.vy *= 0.85;

      // 1. Card 3D tilt spring (crisp subtle physical response)
      const targetRx = pointer.active
        ? clamp(((pointer.y / Math.max(1, height)) - 0.5) * -2.2, -1.35, 1.35)
        : 0;
      const targetRy = pointer.active
        ? clamp(((pointer.x / Math.max(1, width)) - 0.5) * 2.2, -1.35, 1.35)
        : 0;
      const targetTz = pointer.active ? 4 : 0;

      const tiltStiff = 120;
      const tiltDamp = 14;
      tilt.vrx += ((targetRx - tilt.rx) * tiltStiff - tilt.vrx * tiltDamp) * cdt;
      tilt.vry += ((targetRy - tilt.ry) * tiltStiff - tilt.vry * tiltDamp) * cdt;
      tilt.vtz += ((targetTz - tilt.tz) * tiltStiff - tilt.vtz * tiltDamp) * cdt;
      tilt.rx += tilt.vrx * cdt;
      tilt.ry += tilt.vry * cdt;
      tilt.tz += tilt.vtz * cdt;

      const isTiltMoving =
        Math.abs(tilt.rx) > 0.004 ||
        Math.abs(tilt.ry) > 0.004 ||
        Math.abs(tilt.tz) > 0.02 ||
        Math.abs(tilt.vrx) > 0.01;

      if (isTiltMoving) {
        card!.style.transform = `perspective(1200px) rotateX(${tilt.rx.toFixed(3)}deg) rotateY(${tilt.ry.toFixed(3)}deg) translateZ(${tilt.tz.toFixed(2)}px)`;
      } else if (card!.style.transform && !pointer.active) {
        card!.style.transform = "";
      }

      // 2. Active ripples
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        rp.age += cdt;
        rp.radius = lerp(16, Math.max(width * 0.42, 320), 1 - Math.pow(1 - rp.age / rp.duration, 2.2));
        if (rp.age >= rp.duration) {
          ripples.splice(i, 1);
        }
      }

      // 3. Splats / mosaic tile spring + pointer scatter physics
      const hoveredId = hoveredRowRef.current;
      const activeRowY = hoveredId ? rowMidY.get(hoveredId) : undefined;
      const hoverRadius = width < 560 ? 115 : 165;
      const springK = 42;
      const damping = Math.exp(-7.2 * cdt);

      for (const s of splats) {
        // Gentle mosaic breathing offset around home
        const driftX = Math.sin(time * 0.7 + s.phase) * 2.5;
        const driftY = Math.cos(time * 0.65 + s.phase * 1.1) * 2.5;
        const tx = s.hx + driftX;
        const ty = s.hy + driftY;

        let targetGlow = 0;

        // Cursor gaussian field interaction (scatter + swirl)
        if (pointer.active) {
          const dx = s.x - pointer.x;
          const dy = s.y - pointer.y;
          const dist = Math.hypot(dx, dy) || 1;
          if (dist < hoverRadius) {
            const norm = 1 - dist / hoverRadius;
            targetGlow = Math.max(targetGlow, norm * pointer.presence);
            // Soft Gaussian repulsion away from pointer + velocity wake
            const repel = norm * norm * 165 * cdt;
            s.vx += (dx / dist) * repel + pointer.vx * norm * 0.22;
            s.vy += (dy / dist) * repel + pointer.vy * norm * 0.22;
            s.angle += s.spin * norm * cdt * 3.2;
          }
        }

        // Hovered row band wake-up
        if (activeRowY !== undefined) {
          const dyRow = Math.abs(s.hy - activeRowY);
          if (dyRow < 48) {
            targetGlow = Math.max(targetGlow, (1 - dyRow / 48) * 0.45);
          }
        }

        // Shockwave ring excitation
        for (const rp of ripples) {
          const distR = Math.hypot(s.x - rp.x, s.y - rp.y);
          const band = Math.abs(distR - rp.radius);
          if (band < 36) {
            const pNorm = (1 - band / 36) * (1 - rp.age / rp.duration);
            targetGlow = Math.max(targetGlow, pNorm * 1.1);
          }
        }

        s.glow = lerp(s.glow, targetGlow, 1 - Math.exp(-10 * cdt));

        // Spring back toward mosaic lattice
        s.vx = (s.vx + (tx - s.x) * springK * cdt) * damping;
        s.vy = (s.vy + (ty - s.y) * springK * cdt) * damping;
        s.x += s.vx * cdt;
        s.y += s.vy * cdt;
      }
    }

    function drawFrame() {
      if (width <= 0 || height <= 0) return;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx!.clearRect(0, 0, width, height);

      const isInverted = theme === "inverted";
      const palette = isInverted ? DARK_PALETTE : LIGHT_PALETTE;

      // Soft cursor Gaussian spotlight halo on canvas
      if (pointer.active && pointer.presence > 0.02) {
        const haloRadius = width < 560 ? 120 : 175;
        const grad = ctx!.createRadialGradient(
          pointer.x,
          pointer.y,
          0,
          pointer.x,
          pointer.y,
          haloRadius
        );
        const haloRgb = isInverted ? "77, 163, 255" : "26, 47, 251";
        grad.addColorStop(0, `rgba(${haloRgb}, ${(0.075 * pointer.presence).toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(${haloRgb}, ${(0.03 * pointer.presence).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${haloRgb}, 0)`);
        ctx!.fillStyle = grad;
        ctx!.beginPath();
        ctx!.arc(pointer.x, pointer.y, haloRadius, 0, Math.PI * 2);
        ctx!.fill();
      }

      // Draw mosaic grains & soft Gaussian splats
      for (const s of splats) {
        // Check perimeter proximity so quiet border splats stay subtly alive without cluttering center text
        const edgeDist = Math.min(s.hx, width - s.hx, s.hy, height - s.hy);
        const perimeterAlpha = edgeDist < 34 ? (1 - edgeDist / 34) * 0.14 : 0;
        const alpha = clamp(perimeterAlpha + s.glow * 0.42, 0, 0.56);
        if (alpha < 0.025) continue;

        const [r, g, b] = palette[s.paletteIdx];
        const disp = Math.hypot(s.x - s.hx, s.y - s.hy);
        const scale = 0.72 + s.glow * 0.58 + clamp(disp / 60, 0, 0.35);

        ctx!.save();
        ctx!.translate(s.x, s.y);
        ctx!.rotate(s.angle);

        if (s.isSquare && s.glow < 0.52) {
          // Crisp architectural mosaic tile
          const size = s.rx * scale;
          ctx!.strokeStyle = `rgba(${r}, ${g}, ${b}, ${(alpha * 0.85).toFixed(3)})`;
          ctx!.fillStyle = `rgba(${r}, ${g}, ${b}, ${(alpha * 0.24).toFixed(3)})`;
          ctx!.lineWidth = 0.9;
          ctx!.fillRect(-size * 0.5, -size * 0.5, size, size);
          ctx!.strokeRect(-size * 0.5, -size * 0.5, size, size);
        } else {
          // Elliptical Gaussian splat kernel with soft halo
          const rx = s.rx * scale * 1.15;
          const ry = s.ry * scale * 0.75;
          ctx!.fillStyle = `rgba(${r}, ${g}, ${b}, ${(alpha * 0.48).toFixed(3)})`;
          ctx!.beginPath();
          ctx!.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
          ctx!.fill();

          ctx!.fillStyle = `rgba(${r}, ${g}, ${b}, ${(alpha * 0.16).toFixed(3)})`;
          ctx!.beginPath();
          ctx!.ellipse(0, 0, rx * 1.65, ry * 1.65, 0, 0, Math.PI * 2);
          ctx!.fill();
        }
        ctx!.restore();
      }

      // Click shockwave rings
      for (const rp of ripples) {
        const p = rp.age / rp.duration;
        const alpha = Math.sin(p * Math.PI) * 0.24;
        const rgb = isInverted ? "77, 163, 255" : "26, 47, 251";
        ctx!.strokeStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
        ctx!.lineWidth = 1.2 * (1 - p * 0.5);
        ctx!.beginPath();
        ctx!.arc(rp.x, rp.y, rp.radius, 0, Math.PI * 2);
        ctx!.stroke();
      }
    }

    resize();

    const ro = new ResizeObserver(() => resize());
    ro.observe(card);

    const io = new IntersectionObserver(
      (entries) => {
        isVisible = entries.some((e) => e.isIntersecting);
        if (isVisible && prefersReduced) {
          drawFrame();
        }
      },
      { threshold: 0.02 }
    );
    io.observe(card);

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const rect = card.getBoundingClientRect();
      const nx = e.clientX - rect.left;
      const ny = e.clientY - rect.top;
      pointer.vx = nx - pointer.x;
      pointer.vy = ny - pointer.y;
      pointer.x = nx;
      pointer.y = ny;
      pointer.active = true;
    };

    const onPointerLeave = () => {
      pointer.active = false;
    };

    card.addEventListener("pointermove", onPointerMove, { passive: true });
    card.addEventListener("pointerleave", onPointerLeave, { passive: true });

    const unsubTheme = themeStore.subscribe((next) => {
      theme = next;
      if (prefersReduced && isVisible) {
        drawFrame();
      }
    });

    const unsubQuality = adaptiveQuality.subscribe(() => {
      resize();
    });

    const unsubFrame = scrollStore.subscribeFrame((_now, dtSec) => {
      if (prefersReduced || !isVisible || document.hidden) return;
      stepPhysics(dtSec);
      drawFrame();
    });

    return () => {
      unsubFrame();
      unsubTheme();
      unsubQuality();
      io.disconnect();
      ro.disconnect();
      card.removeEventListener("pointermove", onPointerMove);
      card.removeEventListener("pointerleave", onPointerLeave);
      card.style.transform = "";
    };
  }, [cardRef]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-10 rounded-[20px]"
    />
  );
}

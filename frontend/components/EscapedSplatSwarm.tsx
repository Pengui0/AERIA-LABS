"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { scrollStore } from "@/components/SmoothScroll";
import { adaptiveQuality } from "@/lib/adaptiveQuality";
import { themeStore, type SiteThemeMode } from "@/lib/themeStore";

interface DarkFly {
  u: number;          // normalized X across viewport [0..1]
  zoneSpan: number;   // normalized Y inside dark zone [0..1]
  x: number;
  y: number;
  vx: number;
  vy: number;
  wanderAngle: number;
  wanderSpeed: number;
  driftSpeed: number;
  radius: number;
  isMosaic: boolean;
  angle: number;
  spin: number;
  phase: number;
  paletteIdx: number;
  poolEscapee: boolean; // true = spawns near/spills out of Hero infinity-pool boundaries
}

interface LightMote {
  u: number;
  zoneSpan: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  kind: 0 | 1 | 2; // 0: hollow diamond, 1: fine crosshair tick, 2: graphite dust speck
  angle: number;
  spin: number;
  phase: number;
  isAccent: boolean;
}

// Warm Gaussian-splat embers & cobalt architectural shards matching the Hero point cloud
const DARK_FLY_PALETTE = [
  [245, 166, 35],  // warm amber
  [226, 179, 118], // warm sunlit oak
  [248, 241, 225], // soft cream core
  [94, 230, 242],  // subtle aqua glint
  [77, 163, 255],  // electric cobalt highlight
] as const;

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

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(0.0001, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function EscapedSplatSwarm() {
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

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!isClient || !canvas) return;

    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    let viewW = window.innerWidth || 1440;
    let viewH = window.innerHeight || 900;
    let dpr = Math.min(adaptiveQuality.get().maxDpr, window.devicePixelRatio || 1);
    let theme: SiteThemeMode = themeStore.get();
    let time = 0;

    // Document-space Y boundaries (updated via ResizeObserver, zero per-frame DOM reads)
    let poolTopDoc = 70;
    let poolBottomDoc = 640;
    let boundaryDocY = 2400;
    let totalDocH = 5200;

    const pointer = {
      x: -9999,
      y: -9999,
      vx: 0,
      vy: 0,
      active: false,
    };

    const isMobileInit = viewW < 768;
    const isReducedTier = adaptiveQuality.get().tier === "reduced";
    const darkFlyCount = isReducedTier ? 42 : isMobileInit ? 52 : 96;
    const lightMoteCount = isReducedTier ? 28 : isMobileInit ? 34 : 62;

    const darkFlies: DarkFly[] = [];
    for (let i = 0; i < darkFlyCount; i++) {
      const s1 = ((Math.sin(i * 19.31 + 1.1) * 43758.5453) % 1 + 1) % 1;
      const s2 = ((Math.sin(i * 73.17 + 2.7) * 29431.1927) % 1 + 1) % 1;
      const s3 = ((Math.sin(i * 41.89 + 0.4) * 18427.6193) % 1 + 1) % 1;
      const poolEscapee = i < darkFlyCount * 0.48; // ~half break directly out of Hero pool perimeter

      darkFlies.push({
        u: 0.03 + s1 * 0.94,
        zoneSpan: poolEscapee ? s2 * 0.28 : s2,
        x: 0,
        y: 0,
        vx: (s3 - 0.5) * 18,
        vy: (s2 - 0.5) * 14,
        wanderAngle: s3 * Math.PI * 2,
        wanderSpeed: 0.65 + s1 * 1.1,
        driftSpeed: 12 + s2 * 22,
        radius: i % 5 === 0 ? 3.2 + s3 * 1.8 : 1.7 + s3 * 2.1,
        isMosaic: i % 4 === 1,
        angle: s1 * Math.PI,
        spin: (s3 - 0.5) * 1.1,
        phase: i * 0.77,
        paletteIdx: i % DARK_FLY_PALETTE.length,
        poolEscapee,
      });
    }

    const lightMotes: LightMote[] = [];
    for (let i = 0; i < lightMoteCount; i++) {
      const s1 = ((Math.sin(i * 23.71 + 4.1) * 38127.4912) % 1 + 1) % 1;
      const s2 = ((Math.sin(i * 61.13 + 3.2) * 27491.8123) % 1 + 1) % 1;
      const s3 = ((Math.sin(i * 37.43 + 1.9) * 19437.3319) % 1 + 1) % 1;

      // Bias drafting motes symmetrically toward outer paper bays while allowing sparse middle drift
      const sideBias =
        s1 < 0.42
          ? s1 * 0.52
          : s1 > 0.58
          ? 0.78 + (s1 - 0.58) * 0.52
          : s1;

      lightMotes.push({
        u: clamp(sideBias, 0.02, 0.98),
        zoneSpan: s2,
        x: 0,
        y: 0,
        vx: 0,
        vy: -(8 + s3 * 12),
        size: 3.0 + s3 * 3.8,
        kind: (i % 3) as 0 | 1 | 2,
        angle: s1 * Math.PI,
        spin: (s2 - 0.5) * 0.45,
        phase: i * 1.13,
        isAccent: i % 3 === 0,
      });
    }

    function assignInitialCoords() {
      const darkLen = Math.max(800, boundaryDocY);
      const lightLen = Math.max(800, totalDocH - boundaryDocY);
      const poolMid = (poolTopDoc + poolBottomDoc) * 0.5;
      const poolHalf = Math.max(120, (poolBottomDoc - poolTopDoc) * 0.5);

      for (const f of darkFlies) {
        f.x = f.u * viewW;
        if (f.poolEscapee) {
          // Seed right outside top/bottom fringes & corners of the Hero infinity pool
          const isBottomFringe = f.phase % 2 < 1.25;
          const offset = isBottomFringe
            ? poolBottomDoc - 36 + f.zoneSpan * 240
            : Math.max(14, poolTopDoc - 42 + f.zoneSpan * 95);
          f.y = clamp(offset, 12, boundaryDocY - 32);
        } else {
          // Distribute along entire upper dark stage down to boundaryDocY
          const startBias = poolMid - poolHalf * 0.5;
          f.y = clamp(
            startBias + f.zoneSpan * (darkLen - startBias * 0.5),
            18,
            boundaryDocY - 24
          );
        }
      }

      for (const m of lightMotes) {
        m.x = m.u * viewW;
        m.y = boundaryDocY + 32 + m.zoneSpan * Math.max(400, lightLen - 80);
      }
    }

    function measureLayout() {
      viewW = window.innerWidth || 1440;
      viewH = window.innerHeight || 900;
      dpr = Math.min(adaptiveQuality.get().maxDpr, window.devicePixelRatio || 1);

      const cw = Math.max(1, Math.round(viewW * dpr));
      const ch = Math.max(1, Math.round(viewH * dpr));
      if (canvas!.width !== cw || canvas!.height !== ch) {
        canvas!.width = cw;
        canvas!.height = ch;
      }

      const poolEl = document.querySelector<HTMLElement>("[data-infinity-pool='true']");
      if (poolEl) {
        const pr = poolEl.getBoundingClientRect();
        poolTopDoc = pr.top + window.scrollY;
        poolBottomDoc = pr.bottom + window.scrollY;
      }

      const wfEl = document.getElementById("workflow");
      if (wfEl) {
        boundaryDocY = wfEl.getBoundingClientRect().top + window.scrollY;
      }

      totalDocH = Math.max(
        document.documentElement.scrollHeight || 5200,
        boundaryDocY + 900
      );
    }

    measureLayout();
    assignInitialCoords();

    function drawFrame(dtSec: number, isStatic: boolean) {
      if (viewW <= 0 || viewH <= 0) return;
      const dt = Math.min(dtSec, 0.05);
      if (!isStatic) {
        time += dt;
      }

      const scrollY = scrollStore.get().scroll;
      const scrollVel = scrollStore.get().velocity;
      const boundaryScreenY = boundaryDocY - scrollY;
      const isInverted = theme === "inverted";

      // Zone visibility checks (clip cleanly at #workflow boundary):
      // Normal mode: upper zone (< boundary) is BLACK -> escaped splat fireflies; lower zone (> boundary) is WHITE -> drafting motes
      // Inverted mode: upper zone (< boundary) is WHITE -> drafting motes; lower zone (> boundary) is BLACK -> escaped splat fireflies
      const showUpperBand = boundaryScreenY > -40;
      const showLowerBand = boundaryScreenY < viewH + 40;

      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx!.clearRect(0, 0, viewW, viewH);

      pointer.vx *= 0.85;
      pointer.vy *= 0.85;

      // 1. DARK-THEME ZONE: Escaped Gaussian splat fireflies & roaming mosaic grains
      const darkVisible = isInverted ? showLowerBand : showUpperBand;
      if (darkVisible) {
        const darkMinY = isInverted ? boundaryDocY + 12 : 8;
        const darkMaxY = isInverted ? totalDocH - 20 : boundaryDocY - 12;

        ctx!.save();
        ctx!.beginPath();
        if (isInverted) {
          const clipTop = Math.max(0, boundaryScreenY);
          ctx!.rect(0, clipTop, viewW, Math.max(0, viewH - clipTop));
        } else {
          const clipBottom = Math.min(viewH, boundaryScreenY);
          ctx!.rect(0, 0, viewW, Math.max(0, clipBottom));
        }
        ctx!.clip();

        for (let i = 0; i < darkFlies.length; i++) {
          const f = darkFlies[i];

          // When inverted, mirror document coordinates proportionally into the lower dark zone cleanly
          let docY = f.y;
          if (!isStatic) {
            // Firefly curl wandering
            f.wanderAngle +=
              Math.sin(time * f.wanderSpeed + f.phase) * dt * 2.1 +
              Math.cos(time * 0.43 + f.phase * 1.7) * dt * 1.2;

            let targetVx = Math.cos(f.wanderAngle) * f.driftSpeed;
            let targetVy =
              Math.sin(f.wanderAngle) * (f.driftSpeed * 0.72) -
              (f.poolEscapee ? 3.5 * Math.sin(time * 0.5 + f.phase) : 0);

            // Subtle parallax nudge from scroll velocity
            targetVy -= clamp(scrollVel * 0.045, -18, 18);

            // Screen coords for pointer breeze test
            const syTest = f.y - scrollY;
            if (pointer.active && syTest > -140 && syTest < viewH + 140) {
              const dx = f.x - pointer.x;
              const dy = syTest - pointer.y;
              const dist = Math.hypot(dx, dy) || 1;
              if (dist < 145) {
                const strength = (1 - dist / 145) * 95;
                targetVx += (dx / dist) * strength * 0.6 + pointer.vx * 1.4;
                targetVy += (dy / dist) * strength * 0.6 + pointer.vy * 1.4;
              }
            }

            f.vx += (targetVx - f.vx) * (1 - Math.exp(-3.2 * dt));
            f.vy += (targetVy - f.vy) * (1 - Math.exp(-3.2 * dt));
            f.x += f.vx * dt;
            f.y += f.vy * dt;
            f.angle += f.spin * dt;

            // Wrap seamlessly within viewport horizontal edges
            if (f.x < -16) f.x = viewW + 16;
            else if (f.x > viewW + 16) f.x = -16;

            // Keep inside the normal dark range cleanly (and map if inverted)
            if (f.poolEscapee) {
              const minEsc = Math.max(8, poolTopDoc - 55);
              const maxEsc = Math.min(boundaryDocY - 18, poolBottomDoc + 260);
              if (f.y < minEsc) f.y = maxEsc;
              else if (f.y > maxEsc) f.y = minEsc;
            } else {
              const upperMax = Math.max(600, darkMaxY);
              if (f.y < 14) f.y = upperMax - 20;
              else if (f.y > upperMax) f.y = 20;
            }
            docY = f.y;
          }

          if (isInverted) {
            const norm = clamp(f.y / Math.max(1, boundaryDocY), 0, 1);
            docY = boundaryDocY + 24 + norm * Math.max(600, totalDocH - boundaryDocY - 60);
          }

          const sy = docY - scrollY;
          if (sy < -40 || sy > viewH + 40) continue;

          // Fade gracefully right before the dark-to-light boundary line
          const distToBoundary = isInverted
            ? sy - boundaryScreenY
            : boundaryScreenY - sy;
          const boundaryFade = smoothstep(4, 68, distToBoundary);

          // Keep central text band clean while letting Hero stage escapes & edges glow richly
          const centerDistX = Math.abs(f.x / Math.max(1, viewW) - 0.5);
          const nearPoolEdge =
            !isInverted &&
            Math.abs(docY - poolBottomDoc) < 95;
          const edgeBoost = nearPoolEdge
            ? 0.92
            : 0.42 + 0.58 * smoothstep(0.14, 0.42, centerDistX);

          const pulse = 0.58 + 0.42 * Math.sin(time * (1.1 + f.wanderSpeed * 0.4) + f.phase);
          const alpha = boundaryFade * edgeBoost * pulse * (f.poolEscapee ? 0.72 : 0.54);
          if (alpha < 0.03) continue;

          const [r, g, b] = DARK_FLY_PALETTE[f.paletteIdx];

          if (f.isMosaic) {
            const sz = f.radius * 1.95;
            ctx!.save();
            ctx!.translate(f.x, sy);
            ctx!.rotate(f.angle);
            ctx!.fillStyle = `rgba(${r}, ${g}, ${b}, ${(alpha * 0.34).toFixed(3)})`;
            ctx!.strokeStyle = `rgba(${r}, ${g}, ${b}, ${(alpha * 0.78).toFixed(3)})`;
            ctx!.lineWidth = 0.9;
            ctx!.fillRect(-sz * 0.5, -sz * 0.5, sz, sz);
            ctx!.strokeRect(-sz * 0.5, -sz * 0.5, sz, sz);
            ctx!.restore();
          } else {
            // Soft outer Gaussian glow halo + crisp bright splat core
            const haloR = f.radius * 3.4;
            const grad = ctx!.createRadialGradient(f.x, sy, 0, f.x, sy, haloR);
            grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${(alpha * 0.85).toFixed(3)})`);
            grad.addColorStop(0.35, `rgba(${r}, ${g}, ${b}, ${(alpha * 0.32).toFixed(3)})`);
            grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
            ctx!.fillStyle = grad;
            ctx!.beginPath();
            ctx!.arc(f.x, sy, haloR, 0, Math.PI * 2);
            ctx!.fill();

            ctx!.fillStyle = `rgba(255, 250, 240, ${(alpha * 0.78).toFixed(3)})`;
            ctx!.beginPath();
            ctx!.arc(f.x, sy, Math.max(0.9, f.radius * 0.45), 0, Math.PI * 2);
            ctx!.fill();
          }
        }

        // Subtle boundary edge safety against darkMaxY unused warning
        void darkMinY;
        ctx!.restore();
      }

      // 2. WHITE-THEME ZONE: Delicate architectural drafting motes & blueprint sparks (preserving LightAsciiEnvironment)
      const lightVisible = isInverted ? showUpperBand : showLowerBand;
      if (lightVisible) {
        const lightMinDoc = isInverted ? 16 : boundaryDocY + 18;
        const lightMaxDoc = isInverted ? boundaryDocY - 16 : totalDocH - 16;

        ctx!.save();
        ctx!.beginPath();
        if (isInverted) {
          const clipBottom = Math.min(viewH, boundaryScreenY);
          ctx!.rect(0, 0, viewW, Math.max(0, clipBottom));
        } else {
          const clipTop = Math.max(0, boundaryScreenY);
          ctx!.rect(0, clipTop, viewW, Math.max(0, viewH - clipTop));
        }
        ctx!.clip();

        for (let i = 0; i < lightMotes.length; i++) {
          const m = lightMotes[i];
          let docY = m.y;

          if (!isStatic) {
            const driftX = Math.sin(time * 0.55 + m.phase) * 7.5;
            let tvx = driftX;
            let tvy = -9.5 - (m.phase % 4) * 2.2 - clamp(scrollVel * 0.03, -12, 12);

            const syTest = m.y - scrollY;
            if (pointer.active && syTest > -100 && syTest < viewH + 100) {
              const dx = m.x - pointer.x;
              const dy = syTest - pointer.y;
              const dist = Math.hypot(dx, dy) || 1;
              if (dist < 130) {
                const push = (1 - dist / 130) * 65;
                tvx += (dx / dist) * push + pointer.vx * 1.1;
                tvy += (dy / dist) * push + pointer.vy * 1.1;
              }
            }

            m.vx += (tvx - m.vx) * (1 - Math.exp(-3.0 * dt));
            m.vy += (tvy - m.vy) * (1 - Math.exp(-3.0 * dt));
            m.x += m.vx * dt;
            m.y += m.vy * dt;
            m.angle += m.spin * dt;

            if (m.x < -12) m.x = viewW + 12;
            else if (m.x > viewW + 12) m.x = -12;

            if (m.y < boundaryDocY + 20) m.y = totalDocH - 30;
            else if (m.y > totalDocH - 16) m.y = boundaryDocY + 24;
            docY = m.y;
          }

          if (isInverted) {
            const span = Math.max(400, totalDocH - boundaryDocY);
            const norm = clamp((m.y - boundaryDocY) / span, 0, 1);
            docY = 20 + norm * Math.max(400, boundaryDocY - 40);
          }

          void lightMinDoc;
          void lightMaxDoc;

          const sy = docY - scrollY;
          if (sy < -30 || sy > viewH + 30) continue;

          const distToBoundary = isInverted
            ? boundaryScreenY - sy
            : sy - boundaryScreenY;
          const boundaryFade = smoothstep(6, 72, distToBoundary);

          const pulse = 0.55 + 0.45 * Math.sin(time * 0.9 + m.phase);
          const alpha = boundaryFade * pulse * (m.isAccent ? 0.44 : 0.3);
          if (alpha < 0.03) continue;

          const rgb = m.isAccent ? "26, 47, 251" : "15, 23, 42";
          ctx!.save();
          ctx!.translate(m.x, sy);
          ctx!.rotate(m.angle);
          ctx!.strokeStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
          ctx!.fillStyle = `rgba(${rgb}, ${(alpha * 0.25).toFixed(3)})`;
          ctx!.lineWidth = 1;

          if (m.kind === 0) {
            // Hollow architectural prism diamond
            const s = m.size;
            ctx!.beginPath();
            ctx!.moveTo(0, -s);
            ctx!.lineTo(s * 0.72, 0);
            ctx!.lineTo(0, s);
            ctx!.lineTo(-s * 0.72, 0);
            ctx!.closePath();
            ctx!.stroke();
          } else if (m.kind === 1) {
            // Precision survey crosshair mote
            const s = m.size * 0.8;
            ctx!.beginPath();
            ctx!.moveTo(-s, 0);
            ctx!.lineTo(s, 0);
            ctx!.moveTo(0, -s);
            ctx!.lineTo(0, s);
            ctx!.stroke();
          } else {
            // Fine drafting graphite dust grain
            ctx!.beginPath();
            ctx!.arc(0, 0, Math.max(1.1, m.size * 0.34), 0, Math.PI * 2);
            ctx!.fill();
          }
          ctx!.restore();
        }

        ctx!.restore();
      }
    }

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || reducedMotion) return;
      pointer.vx = e.clientX - pointer.x;
      pointer.vy = e.clientY - pointer.y;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;
    };

    const onPointerLeave = () => {
      pointer.active = false;
    };

    const ro = new ResizeObserver(() => {
      measureLayout();
      if (reducedMotion) {
        drawFrame(0.016, true);
      }
    });
    ro.observe(document.documentElement);

    const unsubQ = adaptiveQuality.subscribe(() => {
      measureLayout();
    });
    const unsubTheme = themeStore.subscribe((next) => {
      theme = next;
      drawFrame(0.016, reducedMotion);
    });

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("mouseleave", onPointerLeave);

    if (reducedMotion) {
      drawFrame(0.016, true);
      return () => {
        ro.disconnect();
        unsubQ();
        unsubTheme();
        window.removeEventListener("pointermove", onPointerMove);
        document.removeEventListener("mouseleave", onPointerLeave);
      };
    }

    const unsubFrame = scrollStore.subscribeFrame((_now, dtSec) => {
      if (document.hidden) return;
      drawFrame(dtSec, false);
    });

    return () => {
      unsubFrame();
      unsubTheme();
      unsubQ();
      ro.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("mouseleave", onPointerLeave);
    };
  }, [isClient, reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[4] h-full w-full"
    />
  );
}

export default EscapedSplatSwarm;

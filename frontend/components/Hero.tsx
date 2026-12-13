"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { PerspectiveCamera, View } from "@react-three/drei";
import { animate, cubicBezier, stagger } from "animejs";
import SplitType from "split-type";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BRAND } from "@/lib/brand";
import { invalidateStage, wakeStage } from "@/components/webgl/Stage";

const DESKTOP_COLS = 96;
const DESKTOP_ROWS = 54;
const MOBILE_COLS = 56;
const MOBILE_ROWS = 34;

const BOARD_WIDTH = 8.4;
const BOARD_HEIGHT = 4.6;
const EXTRUDE_HEIGHT = 0.24;
const MAX_RIPPLES = 4;

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

interface RippleImpulse {
  x: number;
  y: number;
  age: number;
  strength: number;
  active: boolean;
}

interface HeroInteraction {
  pointerNdcX: number;
  pointerNdcY: number;
  pointerActive: boolean;
  lastWorldX: number;
  lastWorldY: number;
  lastSpawnTime: number;
  rippleCursor: number;
  ripples: RippleImpulse[];
}

interface PinBoardRuntime {
  cols: number;
  rows: number;
  count: number;
  grainTexture: THREE.CanvasTexture;
  pinGeo: THREE.BufferGeometry;
  pinMat: THREE.MeshStandardMaterial;
  baseX: Float32Array;
  baseY: Float32Array;
  wordHeight: Float32Array;
  edgeFade: Float32Array;
  currZ: Float32Array;
  velZ: Float32Array;
  dummy: THREE.Object3D;
  raycaster: THREE.Raycaster;
  hitPlane: THREE.Plane;
  hitPoint: THREE.Vector3;
  ndcVec: THREE.Vector2;
  colorPaperPin: THREE.Color;
  colorPageBg: THREE.Color;
  colorAnodizedBlack: THREE.Color;
  colorHoverTint: THREE.Color;
  tmpColor: THREE.Color;
}

function createBrushedGrainTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;
    let seed = 9187;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = (y * size + x) * 4;
        const fine = (rand() - 0.5) * 32;
        const v = Math.max(0, Math.min(255, Math.round(145 + fine)));
        data[idx] = v;
        data[idx + 1] = v;
        data[idx + 2] = v;
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function createDomedPinGeometry(radius: number): THREE.BufferGeometry {
  const shaftHeight = 0.24;
  const shaft = new THREE.CylinderGeometry(radius, radius, shaftHeight, 14, 1);
  shaft.rotateX(Math.PI * 0.5);

  // Spherical dome cap on front (+Z) face so every pin head catches crisp studio light
  const dome = new THREE.SphereGeometry(
    radius,
    14,
    8,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.5
  );
  dome.rotateX(Math.PI * 0.5);
  dome.translate(0, 0, shaftHeight * 0.5);

  const merged = mergeGeometries([shaft, dome], false);
  shaft.dispose();
  dome.dispose();
  return merged ?? new THREE.CylinderGeometry(radius, radius, shaftHeight, 14, 1);
}

function drawTrackedWord(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  y: number,
  trackingPx: number
) {
  const chars = Array.from(text);
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const totalWidth =
    widths.reduce((acc, val) => acc + val, 0) +
    trackingPx * Math.max(0, chars.length - 1);

  let cursorX = centerX - totalWidth * 0.5;
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const width = widths[i];
    ctx.fillText(ch, cursorX + width * 0.5, y);
    cursorX += width + trackingPx;
  }
}

function rasterizePinWordmark(cols: number, rows: number): {
  wordHeights: Float32Array;
  edgeFade: Float32Array;
} {
  const count = cols * rows;
  const wordHeights = new Float32Array(count);
  const edgeFade = new Float32Array(count);

  const w = 1200;
  const h = 660;

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    ctx.fillStyle = "#FFFFFF";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    // Positioned cleanly so AERIA LABS sits framed above the bottom fold without colliding with the top headline
    ctx.font = '600 176px "Instrument Sans", system-ui, sans-serif';
    drawTrackedWord(ctx, "AERIA", cx, h * 0.49, 24);

    ctx.font = '600 88px "Instrument Sans", system-ui, sans-serif';
    drawTrackedWord(ctx, "LABS", cx, h * 0.72, 36);

    const data = ctx.getImageData(0, 0, w, h).data;
    for (let r = 0; r < rows; r++) {
      const py = Math.min(h - 1, Math.floor(((r + 0.5) / rows) * h));
      for (let c = 0; c < cols; c++) {
        const px = Math.min(w - 1, Math.floor(((c + 0.5) / cols) * w));
        const idx = (py * w + px) * 4;
        const lum = data[idx] / 255;
        wordHeights[r * cols + c] = lum > 0.32 ? 1 : 0;

        // Smooth ocean-shoreline fade: calm clear zone behind header text, melting organically on all sides
        const nx = (c / (cols - 1) - 0.5) * 2;
        const ny = (r / (rows - 1) - 0.5) * 2; // -1 = top edge, +1 = bottom edge
        const shore =
          0.042 * Math.sin(nx * 5.2 + 0.6) + 0.028 * Math.cos(ny * 4.4 - 0.3);

        const fx = smoothstep01(0.95, 0.54, Math.abs(nx) + shore * 0.4);
        const fyTop = smoothstep01(-0.82, -0.18, ny + shore * 0.45);
        const fyBot = smoothstep01(0.94, 0.58, ny - shore * 0.4);
        edgeFade[r * cols + c] = fx * fyTop * fyBot;
      }
    }
  }

  return { wordHeights, edgeFade };
}

function createPinBoardRuntime(cols: number, rows: number): PinBoardRuntime {
  const count = cols * rows;
  const pitchX = BOARD_WIDTH / cols;
  const pitchY = BOARD_HEIGHT / rows;
  // ~34% radius leaves clean uniform breathing gap around every round pin stud
  const pinRadius = Math.min(pitchX, pitchY) * 0.34;

  const grainTexture = createBrushedGrainTexture();
  const pinGeo = createDomedPinGeometry(pinRadius);

  const pinMat = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    roughness: 0.32,
    metalness: 0.52,
    roughnessMap: grainTexture,
    bumpMap: grainTexture,
    bumpScale: 0.004,
  });

  const { wordHeights, edgeFade } = rasterizePinWordmark(cols, rows);

  const baseX = new Float32Array(count);
  const baseY = new Float32Array(count);
  const currZ = new Float32Array(count);
  const velZ = new Float32Array(count);

  for (let r = 0; r < rows; r++) {
    const wy = (0.5 - (r + 0.5) / rows) * BOARD_HEIGHT;
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      baseX[idx] = ((c + 0.5) / cols - 0.5) * BOARD_WIDTH;
      baseY[idx] = wy;
      currZ[idx] = wordHeights[idx] * EXTRUDE_HEIGHT;
      velZ[idx] = 0;
    }
  }

  return {
    cols,
    rows,
    count,
    grainTexture,
    pinGeo,
    pinMat,
    baseX,
    baseY,
    wordHeight: wordHeights,
    edgeFade,
    currZ,
    velZ,
    dummy: new THREE.Object3D(),
    raycaster: new THREE.Raycaster(),
    hitPlane: new THREE.Plane(new THREE.Vector3(0, 0, 1), 0),
    hitPoint: new THREE.Vector3(),
    ndcVec: new THREE.Vector2(),
    // Soft light-page slate base pins + seamless page background mist + anodized black AERIA LABS pins
    colorPaperPin: new THREE.Color("#D4D8EA"),
    colorPageBg: new THREE.Color("#F0F1FA"),
    colorAnodizedBlack: new THREE.Color("#1E212B"),
    colorHoverTint: new THREE.Color("#1A2FFB"),
    tmpColor: new THREE.Color(),
  };
}

function stepPinBoard(
  rt: PinBoardRuntime,
  mesh: THREE.InstancedMesh,
  boardGroup: THREE.Group,
  camera: THREE.Camera,
  inter: HeroInteraction,
  elapsed: number,
  dt: number,
  reducedMotion: boolean
): boolean {
  // Dead-straight front orientation so pins form a razor-clean aligned matrix
  boardGroup.rotation.set(0, 0, 0);
  boardGroup.updateMatrixWorld();

  let hasLocalHit = false;
  let cursorLocalX = 0;
  let cursorLocalY = 0;

  if (inter.pointerActive && !reducedMotion) {
    rt.ndcVec.set(inter.pointerNdcX, inter.pointerNdcY);
    rt.raycaster.setFromCamera(rt.ndcVec, camera);
    if (rt.raycaster.ray.intersectPlane(rt.hitPlane, rt.hitPoint)) {
      boardGroup.worldToLocal(rt.hitPoint);
      cursorLocalX = rt.hitPoint.x;
      cursorLocalY = rt.hitPoint.y;
      hasLocalHit = true;

      const now = performance.now();
      const moved = Math.hypot(
        cursorLocalX - inter.lastWorldX,
        cursorLocalY - inter.lastWorldY
      );
      if (moved > 0.22 && now - inter.lastSpawnTime > 80) {
        inter.lastWorldX = cursorLocalX;
        inter.lastWorldY = cursorLocalY;
        inter.lastSpawnTime = now;

        const slotIdx = inter.rippleCursor % MAX_RIPPLES;
        inter.rippleCursor += 1;
        const slot = inter.ripples[slotIdx];
        slot.x = cursorLocalX;
        slot.y = cursorLocalY;
        slot.age = 0;
        slot.strength = Math.min(0.4, 0.18 + moved * 0.2);
        slot.active = true;
      }
    }
  }

  let anyActiveRipple = false;
  for (let i = 0; i < MAX_RIPPLES; i++) {
    const rp = inter.ripples[i];
    if (rp.active) {
      rp.age += dt;
      if (rp.age > 1.2) {
        rp.active = false;
        rp.strength = 0;
      } else {
        anyActiveRipple = true;
      }
    }
  }

  let maxMotion = 0;
  const stiffness = 175;
  const damping = 16;
  const pushRadius = 0.72;

  for (let i = 0; i < rt.count; i++) {
    const px = rt.baseX[i];
    const py = rt.baseY[i];
    const wordH = rt.wordHeight[i];
    const fade = rt.edgeFade[i];

    let targetZ = wordH * EXTRUDE_HEIGHT;
    let hoverGlow = 0;

    if (!reducedMotion) {
      if (wordH > 0.5) {
        targetZ += Math.sin(px * 1.1 - elapsed * 1.7) * 0.016;
      } else {
        // Gentle ocean tide rolling softly across the sea of base pins and fading to 0 at shorelines
        const tide =
          (Math.sin(px * 1.15 - elapsed * 0.9 + py * 0.45) * 0.028 +
            Math.cos(py * 1.4 + elapsed * 0.65) * 0.02) *
          fade;
        targetZ += tide;
      }

      if (hasLocalHit) {
        const dist = Math.hypot(px - cursorLocalX, py - cursorLocalY);
        if (dist < pushRadius * 1.4) {
          const norm = dist / pushRadius;
          const dent = Math.exp(-norm * norm * 2.5);
          targetZ += wordH > 0.5 ? -0.18 * dent : 0.14 * dent;
          if (wordH > 0.5) {
            hoverGlow += dent * 0.32;
          }
        }
      }

      for (let rIdx = 0; rIdx < MAX_RIPPLES; rIdx++) {
        const rp = inter.ripples[rIdx];
        if (!rp.active) continue;
        const d = Math.hypot(px - rp.x, py - rp.y);
        const radius = rp.age * 2.1;
        const band = Math.exp(-Math.pow((d - radius) * 3.0, 2));
        const envelope = band * Math.exp(-rp.age * 2.8) * rp.strength;
        const wave = Math.sin((d - radius) * 7.0) * envelope;
        targetZ += wave * (wordH > 0.5 ? 0.16 : 0.05);
        if (wordH > 0.5) {
          hoverGlow += Math.abs(wave) * 0.35;
        }
      }

      const accel = (targetZ - rt.currZ[i]) * stiffness - rt.velZ[i] * damping;
      rt.velZ[i] += accel * dt;
      rt.currZ[i] += rt.velZ[i] * dt;

      maxMotion = Math.max(
        maxMotion,
        Math.abs(rt.velZ[i]),
        Math.abs(targetZ - rt.currZ[i])
      );
    } else {
      rt.currZ[i] = targetZ;
    }

    const pinScale = wordH > 0.5 ? 1 : Math.max(0.001, Math.pow(fade, 0.82));
    rt.dummy.position.set(px, py, rt.currZ[i]);
    // Scale Z proportionally with radius so fading perimeter pins stay soft beads, never hairline spikes
    rt.dummy.scale.set(pinScale, pinScale, wordH > 0.5 ? 1 : pinScale);
    rt.dummy.updateMatrix();
    mesh.setMatrixAt(i, rt.dummy.matrix);

    if (wordH > 0.5) {
      rt.tmpColor.copy(rt.colorAnodizedBlack);
      if (hoverGlow > 0.01) {
        rt.tmpColor.lerp(rt.colorHoverTint, Math.min(0.28, hoverGlow));
      }
    } else {
      rt.tmpColor
        .copy(rt.colorPaperPin)
        .lerp(rt.colorPageBg, Math.pow(1 - fade, 1.25));
    }
    mesh.setColorAt(i, rt.tmpColor);
  }

  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  return !reducedMotion && (anyActiveRipple || hasLocalHit || maxMotion > 0.002);
}

function PinScreenScene({
  cols,
  rows,
  interactionRef,
}: {
  cols: number;
  rows: number;
  interactionRef: React.RefObject<HeroInteraction>;
}) {
  const { camera } = useThree();
  const boardGroupRef = useRef<THREE.Group | null>(null);
  const instancedRef = useRef<THREE.InstancedMesh | null>(null);
  const runtimeRef = useRef<PinBoardRuntime | null>(null);
  const reducedMotionRef = useRef(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    reducedMotionRef.current = mq.matches;
    const onChange = (e: MediaQueryListEvent) => {
      reducedMotionRef.current = e.matches;
      invalidateStage();
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    let cancelled = false;

    const init = () => {
      if (cancelled) return;
      const rt = createPinBoardRuntime(cols, rows);
      runtimeRef.current = rt;

      const mesh = instancedRef.current;
      if (mesh) {
        mesh.geometry = rt.pinGeo;
        mesh.material = rt.pinMat;
        for (let i = 0; i < rt.count; i++) {
          const wordH = rt.wordHeight[i];
          const fade = rt.edgeFade[i];
          const sc = wordH > 0.5 ? 1 : Math.max(0.001, Math.pow(fade, 0.82));
          rt.dummy.position.set(rt.baseX[i], rt.baseY[i], wordH * EXTRUDE_HEIGHT);
          rt.dummy.scale.set(sc, sc, wordH > 0.5 ? 1 : sc);
          rt.dummy.updateMatrix();
          mesh.setMatrixAt(i, rt.dummy.matrix);

          if (wordH > 0.5) {
            rt.tmpColor.copy(rt.colorAnodizedBlack);
          } else {
            rt.tmpColor
              .copy(rt.colorPaperPin)
              .lerp(rt.colorPageBg, Math.pow(1 - fade, 1.25));
          }
          mesh.setColorAt(i, rt.tmpColor);
        }
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }

      wakeStage(900);
    };

    document.fonts.ready.catch(() => undefined).finally(init);

    return () => {
      cancelled = true;
      const rt = runtimeRef.current;
      if (rt) {
        rt.grainTexture.dispose();
        rt.pinGeo.dispose();
        rt.pinMat.dispose();
        runtimeRef.current = null;
      }
    };
  }, [cols, rows]);

  useFrame((state, delta) => {
    const rt = runtimeRef.current;
    const mesh = instancedRef.current;
    const group = boardGroupRef.current;
    const inter = interactionRef.current;
    if (!rt || !mesh || !group || !inter) return;

    const cam = state.camera as THREE.PerspectiveCamera;
    const aspect = cam.aspect || BOARD_WIDTH / BOARD_HEIGHT;
    const visH = 2 * cam.position.z * Math.tan((cam.fov * Math.PI) / 360);
    const visW = visH * aspect;
    const scaleFit = Math.min(
      (visW * 0.96) / BOARD_WIDTH,
      (visH * 0.96) / BOARD_HEIGHT
    );
    group.scale.setScalar(scaleFit);

    const dt = Math.min(0.033, delta);
    const keepAlive = stepPinBoard(
      rt,
      mesh,
      group,
      camera,
      inter,
      state.clock.elapsedTime,
      dt,
      reducedMotionRef.current
    );

    if (keepAlive) {
      invalidateStage();
    }
  });

  const count = cols * rows;

  return (
    <>
      {/* Telephoto straight-on camera prevents radial pin distortion */}
      <PerspectiveCamera makeDefault position={[0, 0, 12.0]} fov={20} />
      <ambientLight intensity={1.25} />
      <directionalLight position={[-5, 6, 8]} intensity={2.6} color="#FFFFFF" />
      <directionalLight position={[6, -4, 6]} intensity={1.15} color="#EEF2FA" />

      <group ref={boardGroupRef}>
        <instancedMesh ref={instancedRef} args={[undefined, undefined, count]} />
      </group>
    </>
  );
}

const emptySubscribe = () => () => {};
const getIsMobile = () =>
  typeof window !== "undefined" ? window.innerWidth < 768 : false;

function createInitialRipples(): RippleImpulse[] {
  return Array.from({ length: MAX_RIPPLES }, () => ({
    x: 0,
    y: 0,
    age: 0,
    strength: 0,
    active: false,
  }));
}

export function Hero() {
  const headlineRef = useRef<HTMLHeadingElement | null>(null);
  const stagePanelRef = useRef<HTMLDivElement | null>(null);

  const interactionRef = useRef<HeroInteraction>({
    pointerNdcX: 0,
    pointerNdcY: 0,
    pointerActive: false,
    lastWorldX: 0,
    lastWorldY: 0,
    lastSpawnTime: 0,
    rippleCursor: 0,
    ripples: createInitialRipples(),
  });

  const isMobile = useSyncExternalStore(
    emptySubscribe,
    getIsMobile,
    () => false
  );
  const cols = isMobile ? MOBILE_COLS : DESKTOP_COLS;
  const rows = isMobile ? MOBILE_ROWS : DESKTOP_ROWS;

  useEffect(() => {
    const el = headlineRef.current;
    const panel = stagePanelRef.current;
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    if (mediaQuery.matches) {
      if (panel) panel.style.opacity = "1";
      return;
    }

    const cleanups: Array<() => void> = [];

    if (el) {
      const split = new SplitType(el, { types: "lines,words,chars" });
      const chars = split.chars ?? [];
      for (const ch of chars) {
        ch.style.display = "inline-block";
        ch.style.willChange = "transform, opacity";
      }

      const hAnim = animate(chars, {
        translateY: ["100%", "0%"],
        opacity: [0, 1],
        duration: 750,
        delay: stagger(16),
        ease: cubicBezier(0.16, 1, 0.3, 1),
      });

      cleanups.push(() => {
        hAnim.cancel();
        split.revert();
      });
    }

    if (panel) {
      const pAnim = animate(panel, {
        translateY: [24, 0],
        opacity: [0, 1],
        duration: 860,
        ease: cubicBezier(0.16, 1, 0.3, 1),
      });
      cleanups.push(() => pAnim.cancel());

      // Keep subtle ocean tide undulating only while hero is visible in viewport
      let heroVisible = true;
      const io = new IntersectionObserver(
        (entries) => {
          heroVisible = entries.some((entry) => entry.isIntersecting);
          if (heroVisible && !document.hidden) wakeStage(1000);
        },
        { threshold: 0.05 }
      );
      io.observe(panel);
      const tideInterval = window.setInterval(() => {
        if (heroVisible && !document.hidden) {
          wakeStage(950);
        }
      }, 750);
      cleanups.push(() => {
        io.disconnect();
        window.clearInterval(tideInterval);
      });
    }

    return () => {
      for (const fn of cleanups) fn();
    };
  }, []);

  const toNdc = (clientX: number, clientY: number) => {
    const panel = stagePanelRef.current;
    if (!panel) return null;
    const rect = panel.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      nx: ((clientX - rect.left) / rect.width) * 2 - 1,
      ny: -((clientY - rect.top) / rect.height) * 2 + 1,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const coords = toNdc(e.clientX, e.clientY);
    if (!coords) return;

    const inter = interactionRef.current;
    inter.pointerNdcX = coords.nx;
    inter.pointerNdcY = coords.ny;
    inter.pointerActive = true;
    wakeStage(2200);
  };

  const handlePointerLeave = () => {
    interactionRef.current.pointerActive = false;
    wakeStage(1400);
  };

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const coords = toNdc(e.clientX, e.clientY);
    if (!coords) return;
    const inter = interactionRef.current;
    inter.pointerNdcX = coords.nx;
    inter.pointerNdcY = coords.ny;

    const slotIdx = inter.rippleCursor % MAX_RIPPLES;
    inter.rippleCursor += 1;
    const slot = inter.ripples[slotIdx];
    slot.x = coords.nx * (BOARD_WIDTH * 0.45);
    slot.y = coords.ny * (BOARD_HEIGHT * 0.45);
    slot.age = 0;
    slot.strength = 0.52;
    slot.active = true;
    wakeStage(1800);
  };

  return (
    <section
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onClick={handleStageClick}
      className="grain-surface relative flex min-h-[min(100vh,860px)] flex-col justify-between overflow-hidden bg-[#F0F1FA] pt-20 pb-6 text-black"
    >
      {/* Full-bleed ocean pin matrix rising smoothly from calm top space and vanishing on every boundary */}
      <div
        ref={stagePanelRef}
        className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
      >
        <View index={3} className="h-full w-full">
          <PinScreenScene
            cols={cols}
            rows={rows}
            interactionRef={interactionRef}
          />
        </View>
      </div>

      {/* Smooth mist veil ensures crisp legibility for both left headline and right copy */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 z-[1] h-[340px] bg-gradient-to-b from-[#F0F1FA] via-[#F0F1FA]/92 to-transparent"
      />

      {/* Lusion editorial opening header */}
      <div className="pointer-events-none relative z-10 mx-auto grid w-full max-w-[1440px] grid-cols-12 items-end gap-[2vw] px-[25px] min-[812px]:px-[max(5vw,40px)]">
        <div className="col-span-12 lg:col-span-7">
          <h1
            ref={headlineRef}
            className="overflow-hidden font-medium text-black"
            style={{
              fontSize: "clamp(42px, 5.4vw, 82px)",
              lineHeight: 1.05,
              letterSpacing: "-0.02em",
            }}
          >
            Scan a flat. Plan it right.
          </h1>
        </div>

        <div className="col-span-12 flex flex-col items-start gap-4 lg:col-span-5 lg:items-end lg:text-right">
          <p className="max-w-md text-[17px] leading-[1.45] text-black/80">
            {BRAND.tagline}
          </p>
          <a
            href={BRAND.primaryCta.href}
            data-cursor={BRAND.primaryCta.badge}
            onClick={(e) => e.stopPropagation()}
            className="lusion-pill pointer-events-auto h-11 shrink-0 border border-black/15 bg-[#0E1017] px-6 text-sm font-medium text-white hover:border-[#1A2FFB]"
          >
            <span>{BRAND.primaryCta.label}</span>
            <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs text-white/85">
              {BRAND.primaryCta.badge}
            </span>
          </a>
        </div>
      </div>

      {/* Generous breathing space framing AERIA LABS completely above the fold */}
      <div aria-hidden="true" className="min-h-[300px] sm:min-h-[340px] lg:min-h-[370px]" />

      {/* Lusion crosshair divider row */}
      <div
        aria-hidden="true"
        className="pointer-events-none relative z-10 mx-auto flex w-full max-w-[1440px] items-center justify-between px-[25px] text-xs text-black/45 min-[812px]:px-[max(5vw,40px)]"
      >
        <span>+</span>
        <span>+</span>
        <span>+</span>
        <span>+</span>
        <span>+</span>
      </div>
    </section>
  );
}

export default Hero;

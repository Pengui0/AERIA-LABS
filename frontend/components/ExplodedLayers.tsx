"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { PerspectiveCamera, View } from "@react-three/drei";
import * as THREE from "three";
import { invalidateStage, wakeStage } from "@/components/webgl/Stage";
import { clamp01 } from "@/lib/sequence";

export type LayerId = "hero" | "floor" | "services" | "walls" | "furniture";

interface LayerConfig {
  readonly id: LayerId;
  readonly label: string;
  readonly src: string;
  readonly maxRise: number;
  readonly staggerStart: number;
  readonly staggerSpan: number;
  readonly renderOrder: number;
  readonly accent: string;
}

const LAYER_CONFIGS: readonly LayerConfig[] = [
  {
    id: "floor",
    label: "01 · FLOOR SLAB",
    src: "/layers/floor.webp",
    maxRise: 0,
    staggerStart: 0,
    staggerSpan: 1,
    renderOrder: 0,
    accent: "#727A96",
  },
  {
    id: "services",
    label: "02 · SERVICES & MEP",
    src: "/layers/services.webp",
    maxRise: 0.36,
    staggerStart: 0.0,
    staggerSpan: 0.8,
    renderOrder: 1,
    accent: "#1A2FFB",
  },
  {
    id: "walls",
    label: "03 · PARAMETRIC WALLS",
    src: "/layers/walls.webp",
    maxRise: 0.72,
    staggerStart: 0.1,
    staggerSpan: 0.8,
    renderOrder: 2,
    accent: "#D9DCE8",
  },
  {
    id: "furniture",
    label: "04 · FURNITURE · MM",
    src: "/layers/furniture.webp",
    maxRise: 1.08,
    staggerStart: 0.2,
    staggerSpan: 0.8,
    renderOrder: 3,
    accent: "#F5A623",
  },
  {
    id: "hero",
    label: "ASSEMBLED FLAT (HERO)",
    src: "/layers/hero.webp",
    maxRise: 0,
    staggerStart: 0,
    staggerSpan: 1,
    renderOrder: 4,
    accent: "#F0F1FA",
  },
] as const;

const PLANE_WIDTH = 3.2;
const PLANE_HEIGHT = 1.8;
const BASE_Y = -0.45;
const CROSSFADE_END = 0.05;

const LAYER_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Black-to-transparent keying only; zero RGB split, grain, vignette, or blur
const LAYER_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uTexture;
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    vec4 tex = texture2D(uTexture, vUv);
    float lum = dot(tex.rgb, vec3(0.2126, 0.7152, 0.0722));
    float keyAlpha = tex.a * smoothstep(0.015, 0.11, lum);
    float alpha = keyAlpha * uOpacity;
    if (alpha <= 0.002) discard;
    gl_FragColor = vec4(tex.rgb, alpha);
  }
`;

export function easeInOut(t: number): number {
  const x = clamp01(t);
  return 0.5 * (1 - Math.cos(Math.PI * x));
}

export interface ExplodedLayersStats {
  readonly progress: number;
  readonly heroOpacity: number;
  readonly layersOpacity: number;
  readonly loadedCount: number;
  readonly totalCount: number;
}

export interface ExplodedLayersProps {
  readonly targetProgressRef: React.RefObject<number>;
  readonly className?: string;
  readonly visible?: boolean;
  readonly onStats?: (stats: ExplodedLayersStats) => void;
}

interface LayerRuntime {
  config: LayerConfig;
  mesh: THREE.Mesh | null;
  material: THREE.ShaderMaterial;
  texture: THREE.Texture;
}

function configureCrispTexture(
  texture: THREE.Texture,
  maxAnisotropy: number
): THREE.Texture {
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  texture.needsUpdate = true;
  return texture;
}

function createPlaceholderTexture(
  config: LayerConfig,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    // Pure black background keys to transparent in shader
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const cx = canvas.width * 0.5;
    const cy = canvas.height * 0.54;
    const rx = 360;
    const ry = 175;

    // Isometric diamond footprint
    ctx.beginPath();
    ctx.moveTo(cx, cy - ry);
    ctx.lineTo(cx + rx, cy);
    ctx.lineTo(cx, cy + ry);
    ctx.lineTo(cx - rx, cy);
    ctx.closePath();

    ctx.fillStyle = "rgba(255, 255, 255, 0.04)";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = config.accent;
    ctx.stroke();

    if (config.id === "floor" || config.id === "hero") {
      ctx.strokeStyle = "rgba(240, 241, 250, 0.25)";
      ctx.lineWidth = 1.5;
      for (let i = 1; i <= 4; i++) {
        const k = i / 5;
        ctx.beginPath();
        ctx.moveTo(cx - rx * (1 - k), cy - ry * k);
        ctx.lineTo(cx + rx * k, cy + ry * (1 - k));
        ctx.stroke();
      }
    }

    if (config.id === "services" || config.id === "hero") {
      ctx.strokeStyle = "#1A2FFB";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx - 170, cy + 12);
      ctx.lineTo(cx + 30, cy - 82);
      ctx.lineTo(cx + 185, cy - 8);
      ctx.stroke();

      ctx.fillStyle = "#4DA3FF";
      ctx.beginPath();
      ctx.arc(cx + 185, cy - 8, 7, 0, Math.PI * 2);
      ctx.fill();
    }

    if (config.id === "walls" || config.id === "hero") {
      const wallH = 62;
      ctx.strokeStyle = "#E6E8F4";
      ctx.lineWidth = 3;
      // Back-left & back-right isometric walls
      ctx.beginPath();
      ctx.moveTo(cx - rx, cy);
      ctx.lineTo(cx - rx, cy - wallH);
      ctx.lineTo(cx, cy - ry - wallH);
      ctx.lineTo(cx + rx, cy - wallH);
      ctx.lineTo(cx + rx, cy);
      ctx.moveTo(cx, cy - ry);
      ctx.lineTo(cx, cy - ry - wallH);
      ctx.stroke();
    }

    if (config.id === "furniture" || config.id === "hero") {
      ctx.strokeStyle = "#F5A623";
      ctx.lineWidth = 2.5;
      ctx.fillStyle = "rgba(245, 166, 35, 0.14)";
      ctx.beginPath();
      ctx.moveTo(cx - 40, cy - 45);
      ctx.lineTo(cx + 110, cy - 110);
      ctx.lineTo(cx + 205, cy - 62);
      ctx.lineTo(cx + 55, cy + 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  return configureCrispTexture(texture, maxAnisotropy) as THREE.CanvasTexture;
}

function applyLayerFrame(
  mesh: THREE.Mesh,
  material: THREE.ShaderMaterial,
  yPos: number,
  opacity: number
): void {
  mesh.position.set(0, yPos, 0);
  mesh.visible = opacity > 0.005;
  const opacityUniform = material.uniforms.uOpacity;
  if (opacityUniform) {
    opacityUniform.value = opacity;
  }
}

function LayersScene({
  targetProgressRef,
  onStats,
}: {
  targetProgressRef: React.RefObject<number>;
  onStats?: (stats: ExplodedLayersStats) => void;
}) {
  const { gl, size } = useThree();
  const groupRef = useRef<THREE.Group | null>(null);
  const runtimesRef = useRef<LayerRuntime[]>([]);
  const geometryRef = useRef<THREE.PlaneGeometry | null>(null);
  const meshRefs = useRef<Record<LayerId, THREE.Mesh | null>>({
    floor: null,
    services: null,
    walls: null,
    furniture: null,
    hero: null,
  });

  const motionStateRef = useRef({
    currentProgress: 0,
    reducedMotion: false,
    loadedCount: 0,
    lastStatsTime: 0,
  });

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const maxAniso = gl.capabilities.getMaxAnisotropy();

    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    motionStateRef.current.reducedMotion = mediaQuery.matches;
    const onMotionChange = (e: MediaQueryListEvent) => {
      motionStateRef.current.reducedMotion = e.matches;
      invalidateStage();
    };
    mediaQuery.addEventListener("change", onMotionChange);

    const geometry = new THREE.PlaneGeometry(PLANE_WIDTH, PLANE_HEIGHT);
    geometryRef.current = geometry;

    const runtimes: LayerRuntime[] = LAYER_CONFIGS.map((config) => {
      const texture = createPlaceholderTexture(config, maxAniso);
      const material = new THREE.ShaderMaterial({
        vertexShader: LAYER_VERTEX_SHADER,
        fragmentShader: LAYER_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        uniforms: {
          uTexture: { value: texture },
          uOpacity: { value: config.id === "hero" ? 1 : 0 },
        },
      });

      const mesh = meshRefs.current[config.id];
      if (mesh) {
        mesh.geometry = geometry;
        mesh.material = material;
        mesh.renderOrder = config.renderOrder;
        mesh.position.set(0, BASE_Y, 0);
      }

      return { config, mesh, material, texture };
    });

    runtimesRef.current = runtimes;
    let loaded = 0;

    for (const rt of runtimes) {
      fetch(rt.config.src, { signal })
        .then(async (res) => {
          if (!res.ok || signal.aborted) return;
          const blob = await res.blob();
          if (signal.aborted) return;

          const bitmap = await createImageBitmap(blob);
          if (signal.aborted) {
            bitmap.close();
            return;
          }

          const realTex = new THREE.Texture(bitmap);
          configureCrispTexture(realTex, maxAniso);

          const prevTex = rt.texture;
          rt.texture = realTex;
          rt.material.uniforms.uTexture.value = realTex;
          prevTex.dispose();

          loaded += 1;
          motionStateRef.current.loadedCount = loaded;
          invalidateStage();
        })
        .catch(() => {
          // Missing image before upload keeps crisp placeholder active
        });
    }

    invalidateStage();

    return () => {
      controller.abort();
      mediaQuery.removeEventListener("change", onMotionChange);
      for (const rt of runtimes) {
        const img = rt.texture.image as ImageBitmap | undefined;
        if (img && typeof img.close === "function") {
          img.close();
        }
        rt.texture.dispose();
        rt.material.dispose();
      }
      geometry.dispose();
      runtimesRef.current = [];
      geometryRef.current = null;
    };
  }, [gl]);

  useFrame((state) => {
    const runtimes = runtimesRef.current;
    if (runtimes.length === 0) return;

    const ms = motionStateRef.current;
    const target = clamp01(targetProgressRef.current ?? 0);

    if (ms.reducedMotion) {
      ms.currentProgress = target;
    } else {
      ms.currentProgress += (target - ms.currentProgress) * 0.14;
      if (Math.abs(target - ms.currentProgress) < 0.0004) {
        ms.currentProgress = target;
      }
    }

    const p = ms.currentProgress;

    // Crossfade hero.webp -> 4 layers during the first 5% of scroll
    const fadeT = easeInOut(clamp01(p / CROSSFADE_END));
    const heroOpacity = 1 - fadeT;
    const layersOpacity = fadeT;

    // 0..0.5 separates vertically; 0.5..1 brings them back together
    const envelope = p <= 0.5 ? p / 0.5 : (1 - p) / 0.5;

    // Uniform scale on narrow viewports keeps all planes identical in size
    if (groupRef.current) {
      const aspect = size.width / Math.max(1, size.height);
      const fitScale = Math.min(1, aspect / 1.45);
      groupRef.current.scale.setScalar(Math.max(0.55, fitScale));
    }

    for (const rt of runtimes) {
      const mesh = meshRefs.current[rt.config.id];
      if (!mesh) continue;

      if (rt.config.id === "hero") {
        applyLayerFrame(mesh, rt.material, BASE_Y, heroOpacity);
        continue;
      }

      const localProgress = easeInOut(
        clamp01((envelope - rt.config.staggerStart) / rt.config.staggerSpan)
      );
      const yOffset = rt.config.maxRise * localProgress;

      applyLayerFrame(mesh, rt.material, BASE_Y + yOffset, layersOpacity);
    }

    if (!ms.reducedMotion && Math.abs(target - ms.currentProgress) > 0.0005) {
      invalidateStage();
    }

    if (onStats && state.clock.elapsedTime - ms.lastStatsTime > 0.08) {
      ms.lastStatsTime = state.clock.elapsedTime;
      onStats({
        progress: p,
        heroOpacity,
        layersOpacity,
        loadedCount: ms.loadedCount,
        totalCount: LAYER_CONFIGS.length,
      });
    }
  });

  return (
    <group ref={groupRef}>
      <PerspectiveCamera makeDefault position={[0, 0.15, 5.2]} fov={40} />
      {LAYER_CONFIGS.map((layer) => (
        <mesh
          key={layer.id}
          ref={(el) => {
            meshRefs.current[layer.id] = el;
          }}
        />
      ))}
    </group>
  );
}

export function ExplodedLayers({
  targetProgressRef,
  className = "",
  visible = true,
  onStats,
}: ExplodedLayersProps) {
  useEffect(() => {
    if (visible) {
      wakeStage(600);
    } else {
      invalidateStage();
    }
  }, [visible]);

  return (
    <div
      aria-label="Exploded apartment layers"
      className={`relative h-full w-full ${className}`}
    >
      {/* index={3} runs after Stage's offscreen pass, keeping crisp DPR<=2 with zero RGB split/vignette/grain */}
      <View index={3} visible={visible} className="absolute inset-0 h-full w-full">
        <LayersScene
          targetProgressRef={targetProgressRef}
          onStats={onStats}
        />
      </View>
    </div>
  );
}

export default ExplodedLayers;

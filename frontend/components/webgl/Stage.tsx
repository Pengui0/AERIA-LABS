"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Canvas, useFrame, useThree, type Frameloop } from "@react-three/fiber";
import { View } from "@react-three/drei";
import * as THREE from "three";
import { scrollStore } from "@/components/SmoothScroll";

const MAX_DPR = 2;
const IDLE_TIMEOUT_MS = 1600;

const wakeListeners = new Set<(durationMs: number) => void>();
const invalidateListeners = new Set<() => void>();

export function wakeStage(durationMs = IDLE_TIMEOUT_MS): void {
  for (const listener of wakeListeners) {
    listener(durationMs);
  }
}

export function invalidateStage(): void {
  for (const listener of invalidateListeners) {
    listener();
  }
}

function computeCappedDpr(): number {
  const nativeDpr =
    typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  return Math.max(1, Math.min(nativeDpr, MAX_DPR));
}

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec2 uCursor;
  uniform vec2 uTrail;
  uniform vec2 uVelocity;
  uniform vec2 uResolution;
  uniform float uStrength;
  varying vec2 vUv;

  void main() {
    vec2 aspect = vec2(uResolution.x / max(1.0, uResolution.y), 1.0);
    float distCursor = distance(vUv * aspect, uCursor * aspect);
    float distTrail = distance(vUv * aspect, uTrail * aspect);

    float speed = clamp(length(uVelocity), 0.0, 1.5);
    float cursorMask = exp(-distCursor * 5.2);
    float trailMask = exp(-distTrail * 3.8);
    float influence = (cursorMask * 0.7 + trailMask * 0.5) * speed * uStrength;

    vec2 dir = normalize(uVelocity + vec2(0.0001));
    vec2 warpUv = vUv - dir * influence * 0.018;
    vec2 chromaOffset = dir * (0.002 + influence * 0.012);

    vec4 centerSample = texture2D(tDiffuse, warpUv);
    float r = texture2D(tDiffuse, warpUv + chromaOffset).r;
    float g = centerSample.g;
    float b = texture2D(tDiffuse, warpUv - chromaOffset).b;
    float a = max(centerSample.a, max(
      texture2D(tDiffuse, warpUv + chromaOffset).a,
      texture2D(tDiffuse, warpUv - chromaOffset).a
    ));

    // Subtle bloom tap on bright highlights
    vec2 texel = 1.8 / max(uResolution, vec2(1.0));
    vec3 bloomTap = (
      texture2D(tDiffuse, warpUv + vec2(texel.x, 0.0)).rgb +
      texture2D(tDiffuse, warpUv - vec2(texel.x, 0.0)).rgb +
      texture2D(tDiffuse, warpUv + vec2(0.0, texel.y)).rgb +
      texture2D(tDiffuse, warpUv - vec2(0.0, texel.y)).rgb
    ) * 0.25;
    float lum = dot(bloomTap, vec3(0.2126, 0.7152, 0.0722));
    vec3 bloom = bloomTap * smoothstep(0.5, 1.0, lum) * 0.22;

    // Subtle vignette over rendered WebGL views
    float vig = 1.0 - smoothstep(0.55, 1.15, distance(vUv, vec2(0.5)));
    vec3 color = (vec3(r, g, b) + bloom) * mix(0.88, 1.0, vig);

    gl_FragColor = vec4(color, a);
  }
`;

interface PipelineResources {
  target: THREE.WebGLRenderTarget;
  scene: THREE.Scene;
  camera: THREE.OrthographicCamera;
  material: THREE.ShaderMaterial;
  geometry: THREE.PlaneGeometry;
}

function PostProcessPipeline() {
  const { gl, size, invalidate } = useThree();

  const resourcesRef = useRef<PipelineResources | null>(null);
  const pointerRef = useRef({
    targetX: 0.5,
    targetY: 0.5,
    cursorX: 0.5,
    cursorY: 0.5,
    trailX: 0.5,
    trailY: 0.5,
    vx: 0,
    vy: 0,
    reducedMotion: false,
  });

  useEffect(() => {
    const target = new THREE.WebGLRenderTarget(1, 1, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: true,
    });
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      uniforms: {
        tDiffuse: { value: null },
        uCursor: { value: new THREE.Vector2(0.5, 0.5) },
        uTrail: { value: new THREE.Vector2(0.5, 0.5) },
        uVelocity: { value: new THREE.Vector2(0, 0) },
        uResolution: { value: new THREE.Vector2(1280, 720) },
        uStrength: { value: 1 },
      },
    });
    const geometry = new THREE.PlaneGeometry(2, 2);
    scene.add(new THREE.Mesh(geometry, material));

    resourcesRef.current = { target, scene, camera, material, geometry };
    invalidate();

    return () => {
      resourcesRef.current = null;
      scene.clear();
      target.dispose();
      material.dispose();
      geometry.dispose();
      gl.renderLists.dispose();
    };
  }, [gl, invalidate]);

  useEffect(() => {
    const onInvalidate = () => invalidate();
    invalidateListeners.add(onInvalidate);
    return () => {
      invalidateListeners.delete(onInvalidate);
    };
  }, [invalidate]);

  useEffect(() => {
    const res = resourcesRef.current;
    if (!res) return;
    const dpr = computeCappedDpr();
    gl.setPixelRatio(dpr);
    const targetW = Math.max(1, Math.round(size.width));
    const targetH = Math.max(1, Math.round(size.height));
    res.target.setSize(targetW, targetH);
    res.material.uniforms.uResolution.value.set(targetW, targetH);
    invalidate();
  }, [gl, invalidate, size.height, size.width]);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    pointerRef.current.reducedMotion = mediaQuery.matches;

    const onMotionChange = (e: MediaQueryListEvent) => {
      pointerRef.current.reducedMotion = e.matches;
    };

    const onPointerMove = (e: PointerEvent) => {
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      const nx = e.clientX / w;
      const ny = 1 - e.clientY / h;
      const p = pointerRef.current;
      p.vx += (nx - p.targetX) * 18;
      p.vy += (ny - p.targetY) * 18;
      p.targetX = nx;
      p.targetY = ny;
    };

    mediaQuery.addEventListener("change", onMotionChange);
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    return () => {
      mediaQuery.removeEventListener("change", onMotionChange);
      window.removeEventListener("pointermove", onPointerMove);
    };
  }, []);

  // Priority 0: bind & clear offscreen render target before drei View.Port (priority 1)
  useFrame(() => {
    const res = resourcesRef.current;
    if (!res) return;
    gl.setRenderTarget(res.target);
    gl.setScissorTest(false);
    gl.setViewport(0, 0, res.target.width, res.target.height);
    gl.setClearColor(0x000000, 0);
    gl.clear(true, true, false);
  }, 0);

  // Priority 2: composite post-processed texture with cursor-trail RGB split to screen
  useFrame((_state, delta) => {
    const res = resourcesRef.current;
    if (!res) return;
    const dt = Math.min(0.05, delta);
    const p = pointerRef.current;
    const ease = 1 - Math.exp(-12 * dt);
    const trailEase = 1 - Math.exp(-6 * dt);

    p.cursorX += (p.targetX - p.cursorX) * ease;
    p.cursorY += (p.targetY - p.cursorY) * ease;
    p.trailX += (p.cursorX - p.trailX) * trailEase;
    p.trailY += (p.cursorY - p.trailY) * trailEase;
    p.vx *= Math.exp(-8 * dt);
    p.vy *= Math.exp(-8 * dt);

    const u = res.material.uniforms;
    u.tDiffuse.value = res.target.texture;
    u.uCursor.value.set(p.cursorX, p.cursorY);
    u.uTrail.value.set(p.trailX, p.trailY);
    u.uVelocity.value.set(p.vx, p.vy);
    u.uStrength.value = p.reducedMotion ? 0 : 1;

    gl.setRenderTarget(null);
    gl.setScissorTest(false);
    gl.setViewport(0, 0, size.width, size.height);
    gl.setClearColor(0x000000, 0);
    gl.clear(true, true, false);
    gl.render(res.scene, res.camera);
  }, 2);

  return null;
}

const emptySubscribe = () => () => {};

function subscribeReducedMotion(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
}

function getReducedMotionSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function Stage() {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    () => false
  );

  const [hidden, setHidden] = useState(false);
  const [active, setActive] = useState(true);

  useEffect(() => {
    if (!isClient) return;

    let idleTimer: number | null = window.setTimeout(() => {
      setActive(false);
    }, 2200);

    const scheduleIdle = (durationMs: number) => {
      if (idleTimer !== null) {
        window.clearTimeout(idleTimer);
      }
      setActive(true);
      idleTimer = window.setTimeout(() => {
        setActive(false);
      }, durationMs);
    };

    const onVisibility = () => {
      const isHidden = document.hidden;
      setHidden(isHidden);
      if (!isHidden) {
        if (getReducedMotionSnapshot()) {
          invalidateStage();
        } else {
          scheduleIdle(1200);
        }
      }
    };

    const onWake = (durationMs: number) => {
      if (document.hidden) return;
      if (getReducedMotionSnapshot()) {
        invalidateStage();
        return;
      }
      scheduleIdle(durationMs);
    };

    const onPointer = () => onWake(IDLE_TIMEOUT_MS);
    const onResize = () => {
      invalidateStage();
      onWake(900);
    };

    const unsubScroll = scrollStore.subscribe((s) => {
      if (Math.abs(s.velocity) > 0.01) {
        onWake(IDLE_TIMEOUT_MS);
      } else if (getReducedMotionSnapshot()) {
        invalidateStage();
      }
    });

    wakeListeners.add(onWake);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("pointerdown", onPointer, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });

    return () => {
      if (idleTimer !== null) {
        window.clearTimeout(idleTimer);
      }
      wakeListeners.delete(onWake);
      unsubScroll();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("resize", onResize);
    };
  }, [isClient]);

  if (!isClient) return null;

  const frameloop: Frameloop = hidden
    ? "never"
    : active && !reducedMotion
      ? "always"
      : "demand";

  return (
    <div
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        width: "100vw",
        height: "100vh",
        zIndex: 2,
        pointerEvents: "none",
      }}
      className="pointer-events-none fixed inset-0 z-[2] h-screen w-screen"
    >
      <Canvas
        frameloop={frameloop}
        dpr={[1, MAX_DPR]}
        gl={{
          alpha: true,
          antialias: true,
          powerPreference: "high-performance",
        }}
        style={{ width: "100%", height: "100%", pointerEvents: "none" }}
        eventSource={document.body}
      >
        <PostProcessPipeline />
        <View.Port />
      </Canvas>
    </div>
  );
}

export default Stage;

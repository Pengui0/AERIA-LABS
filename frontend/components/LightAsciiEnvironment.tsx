"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { scrollStore } from "@/components/SmoothScroll";
import { adaptiveQuality } from "@/lib/adaptiveQuality";
import { themeStore } from "@/lib/themeStore";
import { clamp01 } from "@/lib/sequence";
import {
  ATLAS_GLYPHS,
  ATLAS_SLOTS,
  FULLSCREEN_QUAD_VS,
  PHYS_H,
  PHYS_W,
  compileWebglShader,
  createGlyphAtlasCanvas,
  createLinearTexture,
  createMipmappedAtlasTexture,
  createPhysicsGridBuffers,
  injectPhysicsImpulse,
  updatePhysicsTexture,
  type PointerFieldState,
} from "@/lib/asciiWebgl";

const FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec2 vUv;

  uniform sampler2D uAtlasTex;
  uniform sampler2D uPhysicsTex;

  uniform vec2 uResolution;
  uniform float uDpr;
  uniform float uTime;
  uniform float uScrollY;
  uniform float uScrollVel;
  uniform vec2 uPointer;
  uniform float uPointerActive;
  uniform vec2 uClickPos;
  uniform float uClickAge;
  uniform float uGlyphCount;
  uniform float uVisFade;
  uniform float uDarkBg;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 41.3);
    return fract(p.x * p.y);
  }

  float sampleGlyph(float idx, vec2 localUv) {
    if (localUv.x < 0.0 || localUv.x > 1.0 || localUv.y < 0.0 || localUv.y > 1.0) {
      return 0.0;
    }
    float clamped = clamp(floor(idx + 0.5), 0.0, uGlyphCount - 1.0);
    float u = (clamped + clamp(localUv.x, 0.06, 0.94)) / ${ATLAS_SLOTS}.0;
    float v = clamp(localUv.y, 0.06, 0.94);
    float raw = texture2D(uAtlasTex, vec2(u, v)).r;
    return smoothstep(0.28, 0.56, raw);
  }

  void main() {
    vec2 uvTop = vec2(vUv.x, 1.0 - vUv.y);
    vec2 px = uvTop * uResolution;
    float viewAspect = uResolution.x / max(1.0, uResolution.y);

    // Light drafting paper #F0F1FA <-> Obsidian #07080C on ink-wash invert
    vec3 lightPaper = vec3(0.9412, 0.9451, 0.9804);
    vec3 obsidianBg = vec3(0.02745, 0.03137, 0.04706);
    vec3 paperBg = mix(lightPaper, obsidianBg, uDarkBg);
    vec3 charcoalInk = mix(vec3(0.08, 0.09, 0.14), vec3(0.94, 0.95, 0.98), uDarkBg);
    vec3 electricBlue = mix(vec3(0.102, 0.184, 0.984), vec3(0.302, 0.639, 1.0), uDarkBg);

    // Click shockwave ring
    float shockEnv = 0.0;
    vec2 shockVec = vec2(0.0);
    if (uClickAge >= 0.0 && uClickAge < 1.2) {
      vec2 toClick = (uvTop - uClickPos) * vec2(viewAspect, 1.0);
      float cd = length(toClick);
      float ringR = uClickAge * 0.85;
      float band = exp(-pow((cd - ringR) * 13.0, 2.0));
      shockEnv = band * (1.0 - uClickAge / 1.2);
      shockVec = normalize(toClick + vec2(0.0001)) * shockEnv * 18.0 * uDpr;
    }

    // 16px razor-sharp architectural glyph cells across paper margins & open ground
    float cellSize = 16.0 * uDpr;
    vec2 cellId = floor(px / cellSize);
    vec2 cellOrigin = cellId * cellSize;
    vec2 cellCenterUv = (cellOrigin + cellSize * 0.5) / uResolution;
    vec2 localUv = (px - cellOrigin) / cellSize;

    // Parallaxed world coordinates in drafting bays
    float parallaxY = (uScrollY * 0.35) / max(1.0, uResolution.y / uDpr);
    vec2 p = vec2(
      (cellCenterUv.x - 0.5) * viewAspect * 3.4,
      (cellCenterUv.y + parallaxY) * 3.4
    );

    // Organic architectural contour ribbons separated by generous blank paper
    float t = uTime * 0.22;
    float waveA = sin(p.x * 2.1 + cos(p.y * 1.65 + t)) + cos(p.y * 1.9 - p.x * 0.85 - t * 0.7);
    float waveB = sin((p.x - p.y) * 2.4 + t * 0.55);
    float field = 0.62 * waveA + 0.38 * waveB;

    // Band-pass narrow iso-contour ribbons + faint blueprint axis ticks every 8 cells
    float ribbon = smoothstep(0.32, 0.92, abs(sin(field * 1.7)));
    float bandCutoff = smoothstep(0.52, 0.88, abs(field * 0.45));
    float isAxisTick = (mod(cellId.x, 8.0) < 0.5 && mod(cellId.y, 8.0) < 0.5) ? 0.38 : 0.0;

    // Keep central typography column calm, emphasizing outer paper bays & scroll corridors
    float edgeFocus = mix(0.42, 1.0, smoothstep(0.14, 0.46, abs(cellCenterUv.x - 0.5)));

    vec2 cellPhys = (texture2D(uPhysicsTex, cellCenterUv).rg - 0.5) * 2.0;
    vec2 displacedUv = localUv - cellPhys * 1.9 - (shockVec / cellSize);

    float ptrDist = length((cellCenterUv - uPointer) * vec2(viewAspect, 1.0));
    float ptrHalo = uPointerActive * exp(-ptrDist * 8.0);
    float physicsBoost = clamp(length(cellPhys) * 1.2 + ptrHalo * 0.85 + shockEnv * 0.95, 0.0, 1.0);

    float rawDensity = max(ribbon * bandCutoff, isAxisTick);
    float density = clamp(rawDensity + physicsBoost * 0.55 + uScrollVel * 0.22 * ribbon, 0.0, 1.0);
    // Keep sparse cells blank space cleanly
    float activeCell = smoothstep(0.18, 0.48, density);

    // Glyph index scales from subtle drafting dots/slashes up to dense nodes on interaction
    float jitter = hash21(cellId + floor(uTime * 1.5) * 0.0) * 0.12;
    float glyphIdx = clamp(density + jitter, 0.08, 0.98) * (uGlyphCount - 1.0);
    float g = sampleGlyph(glyphIdx, displacedUv) * activeCell;

    float blueMix = clamp(ptrHalo * 0.95 + shockEnv * 1.0 + length(cellPhys) * 0.6, 0.0, 1.0);
    vec3 inkColor = mix(charcoalInk, electricBlue, blueMix);

    // Crisp high-contrast architectural ink on paper, surging cleanly under cursor ripples
    float inkAlpha = clamp(
      (0.22 * edgeFocus + uScrollVel * 0.10 + physicsBoost * 0.36) * uVisFade,
      0.0,
      0.58
    );

    vec3 color = mix(paperBg, inkColor, g * inkAlpha);
    gl_FragColor = vec4(color, 1.0);
  }
`;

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

export function LightAsciiEnvironment() {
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
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!isClient || !canvas || webglFailed) return;

    const gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });

    if (!gl) {
      queueMicrotask(() => setWebglFailed(true));
      return;
    }

    const vs = compileWebglShader(gl, gl.VERTEX_SHADER, FULLSCREEN_QUAD_VS);
    const fs = compileWebglShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vs || !fs) {
      queueMicrotask(() => setWebglFailed(true));
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      queueMicrotask(() => setWebglFailed(true));
      return;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      queueMicrotask(() => setWebglFailed(true));
      return;
    }

    gl.useProgram(program);

    const quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );
    const aPosLoc = gl.getAttribLocation(program, "aPos");
    gl.enableVertexAttribArray(aPosLoc);
    gl.vertexAttribPointer(aPosLoc, 2, gl.FLOAT, false, 0, 0);

    const atlasCanvas = createGlyphAtlasCanvas();
    const atlasTex = createMipmappedAtlasTexture(gl, atlasCanvas);

    const physBuf = createPhysicsGridBuffers();
    const physTex = createLinearTexture(gl);
    gl.bindTexture(gl.TEXTURE_2D, physTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, PHYS_W, PHYS_H, 0, gl.RGBA, gl.UNSIGNED_BYTE, physBuf.bytes);

    const uAtlasTex = gl.getUniformLocation(program, "uAtlasTex");
    const uPhysicsTex = gl.getUniformLocation(program, "uPhysicsTex");
    const uResolution = gl.getUniformLocation(program, "uResolution");
    const uDpr = gl.getUniformLocation(program, "uDpr");
    const uTime = gl.getUniformLocation(program, "uTime");
    const uScrollY = gl.getUniformLocation(program, "uScrollY");
    const uScrollVel = gl.getUniformLocation(program, "uScrollVel");
    const uPointer = gl.getUniformLocation(program, "uPointer");
    const uPointerActive = gl.getUniformLocation(program, "uPointerActive");
    const uClickPos = gl.getUniformLocation(program, "uClickPos");
    const uClickAge = gl.getUniformLocation(program, "uClickAge");
    const uGlyphCount = gl.getUniformLocation(program, "uGlyphCount");
    const uVisFade = gl.getUniformLocation(program, "uVisFade");
    const uDarkBg = gl.getUniformLocation(program, "uDarkBg");

    const pointer: PointerFieldState = {
      u: 0.5,
      v: 0.5,
      prevU: 0.5,
      prevV: 0.5,
      vx: 0,
      vy: 0,
      active: 0,
      dirty: false,
    };

    const clickState = {
      u: 0.5,
      v: 0.5,
      startMs: -10000,
      active: false,
      pendingImpulse: false,
    };

    let viewW = window.innerWidth || 1440;
    let viewH = window.innerHeight || 900;
    let dpr = Math.min(adaptiveQuality.get().maxDpr, window.devicePixelRatio || 1);
    let workflowTopDoc = 99999;
    let needsRender = true;
    let physActive = false;
    let smoothVel = 0;
    let darkBg = themeStore.get() === "inverted" ? 1 : 0;

    const measure = () => {
      viewW = window.innerWidth || 1440;
      viewH = window.innerHeight || 900;
      dpr = Math.min(adaptiveQuality.get().maxDpr, window.devicePixelRatio || 1);
      const cw = Math.max(1, Math.round(viewW * dpr));
      const ch = Math.max(1, Math.round(viewH * dpr));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
        gl.viewport(0, 0, cw, ch);
      }
      const wfEl = document.getElementById("workflow");
      workflowTopDoc = wfEl
        ? wfEl.getBoundingClientRect().top + window.scrollY
        : viewH * 2;
      needsRender = true;
    };
    measure();

    const ro = new ResizeObserver(measure);
    ro.observe(document.documentElement);
    const unsubQ = adaptiveQuality.subscribe(measure);
    const unsubTheme = themeStore.subscribe((mode) => {
      darkBg = mode === "inverted" ? 1 : 0;
      needsRender = true;
      // Redraw immediately inside startViewTransition callback before Chromium captures ::view-transition-new(root)
      const s = scrollStore.get();
      const visFade = reducedMotion
        ? 1
        : clamp01((s.scroll + viewH - workflowTopDoc + 80) / 260);
      if (visFade > 0.005) {
        drawScene(reducedMotion ? 0 : performance.now(), visFade, s.scroll);
      }
    });

    const onPointerMove = (e: PointerEvent) => {
      if (reducedMotion) return;
      const u = clamp01(e.clientX / Math.max(1, viewW));
      const v = clamp01(e.clientY / Math.max(1, viewH));
      pointer.vx = u - pointer.prevU;
      pointer.vy = v - pointer.prevV;
      pointer.prevU = u;
      pointer.prevV = v;
      pointer.u = u;
      pointer.v = v;
      pointer.active = 1;
      pointer.dirty = true;
    };

    const onPointerLeave = () => {
      pointer.active = 0;
    };

    const onClick = (e: MouseEvent) => {
      if (reducedMotion) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("a, button, input, textarea, [data-magnetic-tilt='true']")) {
        return;
      }
      clickState.u = clamp01(e.clientX / Math.max(1, viewW));
      clickState.v = clamp01(e.clientY / Math.max(1, viewH));
      clickState.startMs = performance.now();
      clickState.active = true;
      clickState.pendingImpulse = true;
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("mouseleave", onPointerLeave);
    window.addEventListener("click", onClick, { passive: true });

    const drawScene = (now: number, visFade: number, scrollY: number) => {
      gl.useProgram(program);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, atlasTex);
      gl.uniform1i(uAtlasTex, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, physTex);
      gl.uniform1i(uPhysicsTex, 1);

      const shockAge = clickState.active ? (now - clickState.startMs) / 1000 : -1;
      const shockActive = clickState.active && shockAge >= 0 && shockAge < 1.2;

      gl.uniform2f(uResolution, canvas.width, canvas.height);
      gl.uniform1f(uDpr, dpr);
      gl.uniform1f(uTime, reducedMotion ? 0 : now / 1000);
      gl.uniform1f(uScrollY, scrollY);
      gl.uniform1f(uScrollVel, smoothVel);
      gl.uniform2f(uPointer, pointer.u, pointer.v);
      gl.uniform1f(uPointerActive, reducedMotion ? 0 : pointer.active);
      gl.uniform2f(uClickPos, clickState.u, clickState.v);
      gl.uniform1f(uClickAge, shockActive ? shockAge : -1);
      gl.uniform1f(uGlyphCount, ATLAS_GLYPHS.length);
      gl.uniform1f(uVisFade, visFade);
      gl.uniform1f(uDarkBg, darkBg);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
    };

    if (reducedMotion) {
      drawScene(0, 1, scrollStore.get().scroll);
      return () => {
        ro.disconnect();
        unsubQ();
        window.removeEventListener("pointermove", onPointerMove);
        document.removeEventListener("mouseleave", onPointerLeave);
        window.removeEventListener("click", onClick);
        gl.deleteTexture(atlasTex);
        gl.deleteTexture(physTex);
        gl.deleteBuffer(quadBuf);
        gl.deleteProgram(program);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
      };
    }

    const unsubScroll = scrollStore.subscribe(() => {
      needsRender = true;
    });

    const unsubFrame = scrollStore.subscribeFrame((now, dt) => {
      if (document.hidden) return;
      const s = scrollStore.get();
      // Only run GPU pass when the light half of the page (#workflow downward) is in view
      const visFade = clamp01((s.scroll + viewH - workflowTopDoc + 80) / 260);
      if (visFade <= 0.005) {
        return;
      }

      if (clickState.pendingImpulse) {
        clickState.pendingImpulse = false;
        injectPhysicsImpulse(physBuf, clickState.u, clickState.v, 1.35);
        physActive = true;
        needsRender = true;
      }

      const shockAge = clickState.active ? (now - clickState.startMs) / 1000 : -1;
      const shockActive = clickState.active && shockAge >= 0 && shockAge < 1.2;
      if (clickState.active && shockAge >= 1.2) {
        clickState.active = false;
      }

      const velTarget = clamp01(Math.abs(s.velocity) * 0.04);
      smoothVel += (velTarget - smoothVel) * (1 - Math.exp(-8 * dt));
      if (Math.abs(smoothVel) < 0.002 && velTarget < 0.002) {
        smoothVel = 0;
      }

      if (pointer.dirty || physActive) {
        physActive = updatePhysicsTexture(gl, physTex, physBuf, pointer, dt);
        needsRender = true;
      }
      pointer.dirty = false;
      pointer.vx *= 0.8;
      pointer.vy *= 0.8;

      if (!needsRender && !physActive && !shockActive && smoothVel <= 0.002) {
        // Gentle idle contour drift every frame only when inside the light zone
        drawScene(now, visFade, s.scroll);
        return;
      }
      needsRender = false;
      drawScene(now, visFade, s.scroll);
    });

    return () => {
      ro.disconnect();
      unsubQ();
      unsubTheme();
      unsubScroll();
      unsubFrame();
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("mouseleave", onPointerLeave);
      window.removeEventListener("click", onClick);
      gl.deleteTexture(atlasTex);
      gl.deleteTexture(physTex);
      gl.deleteBuffer(quadBuf);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [isClient, reducedMotion, webglFailed]);

  if (webglFailed) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[1] h-full w-full"
    />
  );
}

export default LightAsciiEnvironment;

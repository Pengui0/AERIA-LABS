"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { scrollStore } from "@/components/SmoothScroll";
import { adaptiveQuality } from "@/lib/adaptiveQuality";
import { clamp01 } from "@/lib/sequence";
import {
  ATLAS_GLYPHS,
  FULLSCREEN_QUAD_VS,
  MASK_H,
  MASK_W,
  PHYS_H,
  PHYS_W,
  compileWebglShader,
  createGlyphAtlasCanvas,
  createLinearTexture,
  createPhysicsGridBuffers,
  updateMaskTexture,
  updatePhysicsTexture,
  type PointerFieldState,
} from "@/lib/asciiWebgl";

const LAYER_FRAME_COUNT = 30;

function getLayerFrameUrl(idx: number): string {
  const clamped = Math.max(0, Math.min(LAYER_FRAME_COUNT - 1, Math.round(idx)));
  return `/frames/frame_${String(clamped + 1).padStart(3, "0")}.webp`;
}

const FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec2 vUv;

  uniform sampler2D uFrameLo;
  uniform sampler2D uFrameHi;
  uniform sampler2D uAtlasTex;
  uniform sampler2D uMaskTex;
  uniform sampler2D uPhysicsTex;

  uniform vec2 uResolution;
  uniform float uDpr;
  uniform float uBlend;
  uniform float uTime;
  uniform vec2 uPointer;
  uniform float uPointerActive;
  uniform vec2 uClickPos;
  uniform float uClickAge;
  uniform float uGlyphCount;
  uniform float uImageAspect;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  vec2 containUv(vec2 uvTopDown, float viewAspect, float imgAspect) {
    vec2 s = vec2(1.0);
    if (viewAspect > imgAspect) {
      s.x = viewAspect / imgAspect;
    } else {
      s.y = imgAspect / viewAspect;
    }
    return (uvTopDown - 0.5) * s + 0.5;
  }

  float sampleGlyph(float idx, vec2 localUv) {
    if (localUv.x < 0.0 || localUv.x > 1.0 || localUv.y < 0.0 || localUv.y > 1.0) {
      return 0.0;
    }
    float clamped = clamp(floor(idx + 0.5), 0.0, uGlyphCount - 1.0);
    float u = (clamped + clamp(localUv.x, 0.04, 0.96)) / uGlyphCount;
    float v = clamp(localUv.y, 0.04, 0.96);
    return texture2D(uAtlasTex, vec2(u, v)).r;
  }

  vec3 sampleBlendedFrame(vec2 uv) {
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
      return vec3(0.0);
    }
    vec3 a = texture2D(uFrameLo, uv).rgb;
    vec3 b = texture2D(uFrameHi, uv).rgb;
    return mix(a, b, uBlend);
  }

  void main() {
    vec2 uvTop = vec2(vUv.x, 1.0 - vUv.y);
    vec2 px = uvTop * uResolution;
    float viewAspect = uResolution.x / max(1.0, uResolution.y);

    // Light drafting paper #F0F1FA, obsidian charcoal ink, electric blue #1A2FFB accent
    vec3 paperBg = vec3(0.9412, 0.9451, 0.9804);
    vec3 charcoalInk = vec3(0.075, 0.082, 0.118);
    vec3 electricBlue = vec3(0.102, 0.184, 0.984);

    // Physics field (64x36 spring grid)
    vec2 physRaw = (texture2D(uPhysicsTex, uvTop).rg - 0.5) * 2.0;

    // Click shockwave ring
    float shockEnv = 0.0;
    vec2 shockVec = vec2(0.0);
    if (uClickAge >= 0.0 && uClickAge < 1.25) {
      vec2 toClick = (uvTop - uClickPos) * vec2(viewAspect, 1.0);
      float cd = length(toClick);
      float ringR = uClickAge * 0.92;
      float band = exp(-pow((cd - ringR) * 14.0, 2.0));
      shockEnv = band * (1.0 - uClickAge / 1.25);
      shockVec = normalize(toClick + vec2(0.0001)) * shockEnv * 18.0 * uDpr;
    }

    // 1. Continuous sharp architectural render sample for scanner lens reveal
    vec2 frameUvFull = containUv(uvTop, viewAspect, uImageAspect);
    vec3 sharpRgb = sampleBlendedFrame(frameUvFull);
    float sharpLum = dot(sharpRgb, vec3(0.2126, 0.7152, 0.0722));
    // Mask out black studio void naturally so scanner lens never leaks dark backdrop onto #F0F1FA
    float silhouetteMask = smoothstep(0.055, 0.145, sharpLum);

    // 2. 9px monochrome ASCII drafting cells
    float cellSize = 9.0 * uDpr;
    vec2 cellId = floor(px / cellSize);
    vec2 cellOrigin = cellId * cellSize;
    vec2 cellCenterUv = (cellOrigin + cellSize * 0.5) / uResolution;
    vec2 heroCellUv = containUv(cellCenterUv, viewAspect, uImageAspect);
    vec2 localUv = (px - cellOrigin) / cellSize;

    vec3 cellRgb = sampleBlendedFrame(heroCellUv);
    float cellLum = dot(cellRgb, vec3(0.2126, 0.7152, 0.0722));
    // Studio void below 0.058 stays crisp empty paper space (" ")
    float fgMask = smoothstep(0.058, 0.14, cellLum);
    float mappedDensity = clamp(pow(max(0.0, cellLum - 0.04), 0.74) * 1.25, 0.0, 1.0);

    vec2 cellPhys = (texture2D(uPhysicsTex, cellCenterUv).rg - 0.5) * 2.0;
    vec2 displacedUv = localUv - cellPhys * 1.35 - (shockVec / cellSize);

    // Light ambient drafting shimmer subtly when pointer moves
    float glyphIdx = mappedDensity * (uGlyphCount - 1.0);
    float g = sampleGlyph(glyphIdx, displacedUv) * fgMask;

    // 3. Electric blue highlight near pointer & shockwave ring
    float maskVal = texture2D(uMaskTex, uvTop).r;
    float ptrDist = length((uvTop - uPointer) * vec2(viewAspect, 1.0));
    float ptrHalo = uPointerActive * exp(-ptrDist * 9.5);
    float blueMix = clamp(ptrHalo * 0.85 + shockEnv * 0.95, 0.0, 1.0);

    vec3 inkColor = mix(charcoalInk, electricBlue, blueMix);
    float inkAlpha = clamp(g * 0.78, 0.0, 1.0);
    vec3 asciiPaper = mix(paperBg, inkColor, inkAlpha);

    // 4. Inside scanner trail, gently blend real lit render over #F0F1FA paper
    float lensReveal = clamp(maskVal * 0.88 * silhouetteMask, 0.0, 1.0);
    float lensEdge = smoothstep(0.08, 0.35, maskVal) * (1.0 - smoothstep(0.35, 0.85, maskVal)) * silhouetteMask;
    vec3 color = mix(asciiPaper, sharpRgb, lensReveal);
    color = mix(color, electricBlue, (lensEdge * 0.28 + shockEnv * 0.25) * max(fgMask, 0.2));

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

export interface AsciiBlueprintLayersProps {
  readonly targetProgressRef: React.RefObject<number>;
  readonly className?: string;
}

export function AsciiBlueprintLayers({
  targetProgressRef,
  className = "",
}: AsciiBlueprintLayersProps) {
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

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const pointerRef = useRef<PointerFieldState>({
    u: 0.5,
    v: 0.5,
    prevU: 0.5,
    prevV: 0.5,
    vx: 0,
    vy: 0,
    active: 0,
    dirty: false,
  });

  const clickRef = useRef({
    u: 0.5,
    v: 0.5,
    startMs: -10000,
    active: false,
  });

  const boundsRef = useRef({
    left: 0,
    docTop: 0,
    w: 1120,
    h: 630,
  });

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!isClient || !wrap || !canvas || reducedMotion || webglFailed) return;

    const gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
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

    const frameLoTex = createLinearTexture(gl);
    const frameHiTex = createLinearTexture(gl);
    const blank = new Uint8Array([0, 0, 0, 255]);
    for (const tex of [frameLoTex, frameHiTex]) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, blank);
    }

    const atlasCanvas = createGlyphAtlasCanvas();
    const atlasTex = createLinearTexture(gl);
    gl.bindTexture(gl.TEXTURE_2D, atlasTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlasCanvas);

    const maskData = new Float32Array(MASK_W * MASK_H);
    const maskBytes = new Uint8Array(MASK_W * MASK_H * 4);
    const maskTex = createLinearTexture(gl);
    gl.bindTexture(gl.TEXTURE_2D, maskTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, MASK_W, MASK_H, 0, gl.RGBA, gl.UNSIGNED_BYTE, maskBytes);

    const physBuf = createPhysicsGridBuffers();
    const physTex = createLinearTexture(gl);
    gl.bindTexture(gl.TEXTURE_2D, physTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, PHYS_W, PHYS_H, 0, gl.RGBA, gl.UNSIGNED_BYTE, physBuf.bytes);

    const uFrameLo = gl.getUniformLocation(program, "uFrameLo");
    const uFrameHi = gl.getUniformLocation(program, "uFrameHi");
    const uAtlasTex = gl.getUniformLocation(program, "uAtlasTex");
    const uMaskTex = gl.getUniformLocation(program, "uMaskTex");
    const uPhysicsTex = gl.getUniformLocation(program, "uPhysicsTex");
    const uResolution = gl.getUniformLocation(program, "uResolution");
    const uDpr = gl.getUniformLocation(program, "uDpr");
    const uBlend = gl.getUniformLocation(program, "uBlend");
    const uTime = gl.getUniformLocation(program, "uTime");
    const uPointer = gl.getUniformLocation(program, "uPointer");
    const uPointerActive = gl.getUniformLocation(program, "uPointerActive");
    const uClickPos = gl.getUniformLocation(program, "uClickPos");
    const uClickAge = gl.getUniformLocation(program, "uClickAge");
    const uGlyphCount = gl.getUniformLocation(program, "uGlyphCount");
    const uImageAspect = gl.getUniformLocation(program, "uImageAspect");

    const controller = new AbortController();
    const bitmaps: Array<ImageBitmap | null> = new Array(LAYER_FRAME_COUNT).fill(null);

    let disposed = false;
    let viewportVisible = true;
    let needsRender = true;
    let maskActive = false;
    let physActive = false;
    let currentProgress = clamp01(targetProgressRef.current ?? 0);
    let lastUploadedLo = -1;
    let lastUploadedHi = -1;
    let imgAspect = 16 / 9;
    let dpr = Math.min(adaptiveQuality.get().maxDpr, window.devicePixelRatio || 1);

    const resizeGl = () => {
      const r = wrap.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      boundsRef.current = {
        left: r.left,
        docTop: r.top + window.scrollY,
        w: r.width,
        h: r.height,
      };
      dpr = Math.min(adaptiveQuality.get().maxDpr, window.devicePixelRatio || 1);
      const cw = Math.max(1, Math.round(r.width * dpr));
      const ch = Math.max(1, Math.round(r.height * dpr));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
        gl.viewport(0, 0, cw, ch);
        needsRender = true;
      }
    };
    resizeGl();

    const ro = new ResizeObserver(resizeGl);
    ro.observe(wrap);
    const unsubQ = adaptiveQuality.subscribe(resizeGl);

    const io = new IntersectionObserver(
      (entries) => {
        viewportVisible = entries.some((e) => e.isIntersecting);
        if (viewportVisible) needsRender = true;
      },
      { threshold: 0.01 }
    );
    io.observe(wrap);

    const unsubScroll = scrollStore.subscribe(() => {
      needsRender = true;
    });

    const loadAllFrames = async () => {
      const CONCURRENCY = 6;
      let cursor = 0;
      const worker = async () => {
        while (cursor < LAYER_FRAME_COUNT && !controller.signal.aborted) {
          const idx = cursor++;
          try {
            const res = await fetch(getLayerFrameUrl(idx), { signal: controller.signal });
            if (!res.ok || controller.signal.aborted) continue;
            const blob = await res.blob();
            if (controller.signal.aborted) continue;
            const bmp = await createImageBitmap(blob);
            if (controller.signal.aborted) {
              bmp.close();
              return;
            }
            bitmaps[idx] = bmp;
            if (idx === 0) {
              imgAspect = bmp.width / Math.max(1, bmp.height);
            }
            lastUploadedLo = -1;
            lastUploadedHi = -1;
            needsRender = true;
          } catch {
            // Skip canceled loads cleanly
          }
        }
      };
      await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
    };
    void loadAllFrames();

    const unsubFrame = scrollStore.subscribeFrame((now, dt) => {
      if (disposed || document.hidden || !viewportVisible) return;

      const target = clamp01(targetProgressRef.current ?? 0);
      const prevProg = currentProgress;
      currentProgress += (target - currentProgress) * (1 - Math.exp(-10 * dt));
      if (Math.abs(target - currentProgress) < 0.0003) {
        currentProgress = target;
      }
      const progChanged = Math.abs(currentProgress - prevProg) > 0.0002;

      const ptr = pointerRef.current;
      const clk = clickRef.current;
      const shockAge = clk.active ? (now - clk.startMs) / 1000 : -1;
      const shockActive = clk.active && shockAge >= 0 && shockAge < 1.25;
      if (clk.active && shockAge >= 1.25) {
        clk.active = false;
      }

      if (ptr.dirty || maskActive) {
        maskActive = updateMaskTexture(gl, maskTex, maskData, maskBytes, ptr, dt);
        needsRender = true;
      }
      if (ptr.dirty || physActive) {
        physActive = updatePhysicsTexture(gl, physTex, physBuf, ptr, dt);
        needsRender = true;
      }
      ptr.dirty = false;
      ptr.vx *= 0.8;
      ptr.vy *= 0.8;

      if (!needsRender && !progChanged && !maskActive && !physActive && !shockActive) {
        return;
      }
      needsRender = false;

      const floatIdx = currentProgress * (LAYER_FRAME_COUNT - 1);
      const lo = Math.floor(floatIdx);
      const hi = Math.min(LAYER_FRAME_COUNT - 1, Math.ceil(floatIdx));
      const frac = floatIdx - lo;
      const smoothFrac = frac * frac * (3 - 2 * frac);

      const loBmp = bitmaps[lo] ?? bitmaps.find((b) => b !== null) ?? null;
      const hiBmp = bitmaps[hi] ?? loBmp;

      if (loBmp && lastUploadedLo !== lo) {
        gl.bindTexture(gl.TEXTURE_2D, frameLoTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, loBmp);
        lastUploadedLo = lo;
      }
      if (hiBmp && lastUploadedHi !== hi) {
        gl.bindTexture(gl.TEXTURE_2D, frameHiTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, hiBmp);
        lastUploadedHi = hi;
      }

      gl.useProgram(program);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, frameLoTex);
      gl.uniform1i(uFrameLo, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, frameHiTex);
      gl.uniform1i(uFrameHi, 1);

      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, atlasTex);
      gl.uniform1i(uAtlasTex, 2);

      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, maskTex);
      gl.uniform1i(uMaskTex, 3);

      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, physTex);
      gl.uniform1i(uPhysicsTex, 4);

      gl.uniform2f(uResolution, canvas.width, canvas.height);
      gl.uniform1f(uDpr, dpr);
      gl.uniform1f(uBlend, smoothFrac);
      gl.uniform1f(uTime, now / 1000);
      gl.uniform2f(uPointer, ptr.u, ptr.v);
      gl.uniform1f(uPointerActive, ptr.active);
      gl.uniform2f(uClickPos, clk.u, clk.v);
      gl.uniform1f(uClickAge, shockActive ? shockAge : -1);
      gl.uniform1f(uGlyphCount, ATLAS_GLYPHS.length);
      gl.uniform1f(uImageAspect, imgAspect);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
    });

    return () => {
      disposed = true;
      controller.abort();
      ro.disconnect();
      io.disconnect();
      unsubQ();
      unsubScroll();
      unsubFrame();
      for (let i = 0; i < bitmaps.length; i++) {
        bitmaps[i]?.close();
        bitmaps[i] = null;
      }
      gl.deleteTexture(frameLoTex);
      gl.deleteTexture(frameHiTex);
      gl.deleteTexture(atlasTex);
      gl.deleteTexture(maskTex);
      gl.deleteTexture(physTex);
      gl.deleteBuffer(quadBuf);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [isClient, reducedMotion, targetProgressRef, webglFailed]);

  const toLocalUv = (clientX: number, clientY: number) => {
    const b = boundsRef.current;
    const topNow = b.docTop - scrollStore.get().scroll;
    return {
      u: clamp01((clientX - b.left) / Math.max(1, b.w)),
      v: clamp01((clientY - topNow) / Math.max(1, b.h)),
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const { u, v } = toLocalUv(e.clientX, e.clientY);
    const ptr = pointerRef.current;
    ptr.vx = u - ptr.prevU;
    ptr.vy = v - ptr.prevV;
    ptr.prevU = u;
    ptr.prevV = v;
    ptr.u = u;
    ptr.v = v;
    ptr.active = 1;
    ptr.dirty = true;
  };

  const handlePointerLeave = () => {
    pointerRef.current.active = 0;
  };

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const { u, v } = toLocalUv(e.clientX, e.clientY);
    const clk = clickRef.current;
    clk.u = u;
    clk.v = v;
    clk.startMs = performance.now();
    clk.active = true;
  };

  return (
    <div
      ref={wrapRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onClick={handleClick}
      aria-label="Black-ink ASCII exploded architectural flat diagram reacting to scroll and pointer"
      className={`relative h-full w-full overflow-hidden bg-[#F0F1FA] ${className}`}
    >
      {reducedMotion || webglFailed ? (
        <div className="flex h-full w-full items-center justify-center rounded-[20px] bg-[#07080C]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/frames/frame_030.webp"
            alt="Exploded architectural layers of an apartment flat"
            width={1280}
            height={720}
            decoding="async"
            loading="lazy"
            className="h-full w-full object-contain"
          />
        </div>
      ) : (
        <canvas
          ref={canvasRef}
          className="block h-full w-full"
        />
      )}
    </div>
  );
}

export default AsciiBlueprintLayers;

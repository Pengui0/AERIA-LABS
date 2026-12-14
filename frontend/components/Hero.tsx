"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ArrowUpRight } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { scrollStore } from "@/components/SmoothScroll";
import { adaptiveQuality } from "@/lib/adaptiveQuality";
import { themeStore } from "@/lib/themeStore";
import { clamp01 } from "@/lib/sequence";
import {
  ATLAS_GLYPHS,
  ATLAS_SLOTS,
  FULLSCREEN_QUAD_VS,
  MASK_H,
  MASK_W,
  PHYS_H,
  PHYS_W,
  compileWebglShader,
  createGlyphAtlasCanvas,
  createMipmappedAtlasTexture,
} from "@/lib/asciiWebgl";

const FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec2 vUv;

  uniform sampler2D uHeroTex;
  uniform sampler2D uTextTex;
  uniform sampler2D uAtlasTex;
  uniform sampler2D uMaskTex;
  uniform sampler2D uPhysicsTex;

  uniform vec2 uResolution;
  uniform float uDpr;
  uniform float uTime;
  uniform float uScroll;
  uniform vec2 uPointer;
  uniform float uPointerActive;
  uniform vec2 uClickPos;
  uniform float uClickAge;
  uniform float uGlyphCount;
  uniform float uImageAspect;
  uniform vec4 uTextUvBox;
  uniform float uPaperInvert;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  vec2 coverUv(vec2 uvTopDown, float viewAspect, float imgAspect) {
    vec2 s = vec2(1.0);
    if (viewAspect > imgAspect) {
      s.y = imgAspect / viewAspect;
    } else {
      s.x = viewAspect / imgAspect;
    }
    return (uvTopDown - 0.5) * s + 0.5;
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

    // Dark stage #07080C <-> Alabaster paper #F0F1FA on ink-wash invert
    vec3 obsidianBg = vec3(0.02745, 0.03137, 0.04706);
    vec3 alabasterBg = vec3(0.9412, 0.9451, 0.9804);
    vec3 stageBg = mix(obsidianBg, alabasterBg, uPaperInvert);
    vec3 warmWhite = mix(vec3(0.957, 0.941, 0.910), vec3(0.075, 0.082, 0.125), uPaperInvert);
    vec3 amber = mix(vec3(0.961, 0.651, 0.137), vec3(0.102, 0.184, 0.984), uPaperInvert);

    // 1. Sharp hero render matching CSS object-cover
    vec2 heroUvFull = coverUv(uvTop, viewAspect, uImageAspect);
    vec3 sharpHero = texture2D(uHeroTex, heroUvFull).rgb;

    // 2. Mask trail (128x72) + scroll sharp reveal radius
    float maskVal = texture2D(uMaskTex, uvTop).r;
    vec2 aspectDelta = (uvTop - 0.5) * vec2(viewAspect, 1.0);
    float centerDist = length(aspectDelta);
    float maxDist = length(vec2(viewAspect * 0.5, 0.5)) + 0.06;

    float scrollRadius = smoothstep(0.02, 0.88, uScroll) * maxDist;
    float scrollReveal = 1.0 - smoothstep(scrollRadius - 0.09, scrollRadius + 0.02, centerDist);

    // Intro: 3s scramble lock -> 1s hold -> center-outward dissolve into ASCII hero (4.0s -> 5.25s)
    float introDissolveT = smoothstep(4.0, 5.25, uTime);
    float sceneReveal = 1.0 - smoothstep(introDissolveT * maxDist - 0.16, introDissolveT * maxDist + 0.04, centerDist);
    float headlineDomFade = smoothstep(4.0, 4.75, uTime);

    // Physics displacement (64x36 spring grid)
    vec2 physRaw = (texture2D(uPhysicsTex, uvTop).rg - 0.5) * 2.0;

    // Click shockwave ring
    float shockEnv = 0.0;
    vec2 shockVec = vec2(0.0);
    if (uClickAge >= 0.0 && uClickAge < 1.25) {
      vec2 toClick = (uvTop - uClickPos) * vec2(viewAspect, 1.0);
      float cd = length(toClick);
      float ringR = uClickAge * 0.95;
      float band = exp(-pow((cd - ringR) * 14.0, 2.0));
      shockEnv = band * (1.0 - uClickAge / 1.25);
      shockVec = normalize(toClick + vec2(0.0001)) * shockEnv * 20.0 * uDpr;
    }

    // 3. Finer 7px headline glyph assembly during intro
    float cellSize6 = 7.0 * uDpr;
    vec2 cellId6 = floor(px / cellSize6);
    vec2 cellOrigin6 = cellId6 * cellSize6;
    vec2 cellCenterUv6 = (cellOrigin6 + cellSize6 * 0.5) / uResolution;
    vec2 localUv6 = (px - cellOrigin6) / cellSize6;

    float inHeadBox =
      step(uTextUvBox.x - 0.02, cellCenterUv6.x) *
      step(cellCenterUv6.x, uTextUvBox.z + 0.02) *
      step(uTextUvBox.y - 0.02, cellCenterUv6.y) *
      step(cellCenterUv6.y, uTextUvBox.w + 0.02);

    float headlineGlyphInk = 0.0;
    if (inHeadBox > 0.5 && headlineDomFade < 0.995) {
      float h6 = hash21(cellId6);
      float lock = smoothstep(h6 * 1.9, h6 * 1.9 + 0.85, uTime);
      vec2 jitterOffset = (vec2(hash21(cellId6 + 3.1), hash21(cellId6 + 7.7)) - 0.5) * (1.0 - lock) * 32.0 * uDpr;
      vec2 textSampleUv = (cellOrigin6 + cellSize6 * 0.5 + jitterOffset) / uResolution;
      float textLum = texture2D(uTextTex, textSampleUv).r;

      float randGlyph6 = floor(hash21(cellId6 + floor(uTime * 16.0)) * (uGlyphCount - 1.0)) + 1.0;
      float targetGlyph6 = mix(0.0, uGlyphCount - 1.0, textLum);
      float chosenGlyph6 = mix(randGlyph6, targetGlyph6, lock);

      float activeScramble = (1.0 - lock) * smoothstep(0.0, 0.25, uTime) * 0.28 * step(0.68, hash21(cellId6 + floor(uTime * 12.0)));
      float textMask = max(textLum * smoothstep(0.05, 0.65, lock), activeScramble);

      vec2 displacedLocal6 = localUv6 - (physRaw * 1.1 + shockVec / cellSize6);
      float g6 = sampleGlyph(chosenGlyph6, displacedLocal6);
      headlineGlyphInk = g6 * textMask * (1.0 - headlineDomFade);
    }

    // 4. 11px razor-sharp ASCII field of /images/hero.webp
    float cellSize10 = 11.0 * uDpr;
    vec2 cellId10 = floor(px / cellSize10);
    vec2 cellOrigin10 = cellId10 * cellSize10;
    vec2 cellCenterUv10 = (cellOrigin10 + cellSize10 * 0.5) / uResolution;
    vec2 heroCellUv = coverUv(cellCenterUv10, viewAspect, uImageAspect);
    vec2 localUv10 = (px - cellOrigin10) / cellSize10;

    vec3 cellRgb = texture2D(uHeroTex, heroCellUv).rgb;
    float cellLum = dot(cellRgb, vec3(0.2126, 0.7152, 0.0722));
    float mappedLum = clamp(pow(cellLum, 0.72) * 1.18, 0.0, 1.0);

    vec2 cellPhys = (texture2D(uPhysicsTex, cellCenterUv10).rg - 0.5) * 2.0;
    vec2 displacedUv10 = localUv10 - cellPhys * 1.45 - (shockVec / cellSize10);

    float introSpark = (1.0 - sceneReveal) * smoothstep(0.1, 3.8, uTime) * step(0.84, hash21(cellId10 + floor(uTime * 8.0))) * 0.16;
    float targetGlyph10 = mappedLum * (uGlyphCount - 1.0);
    float randGlyph10 = floor(hash21(cellId10 + floor(uTime * 10.0)) * (uGlyphCount - 1.0));
    float finalGlyph10 = mix(randGlyph10, targetGlyph10, sceneReveal);

    float g10 = sampleGlyph(finalGlyph10, displacedUv10);
    float sceneAlpha = max(sceneReveal * smoothstep(0.03, 0.25, mappedLum), introSpark);

    // 5. Amber highlight near pointer + warm-white glyphs at 70% opacity
    float ptrDist = length((uvTop - uPointer) * vec2(viewAspect, 1.0));
    float ptrHalo = uPointerActive * exp(-ptrDist * 9.0);
    float amberMix = clamp(ptrHalo * 0.95 + maskVal * 0.45 + shockEnv * 0.9, 0.0, 1.0);

    vec3 glyphColor = mix(warmWhite, amber, amberMix);
    float glyphAlpha = clamp(max(g10 * sceneAlpha * 0.70, headlineGlyphInk * 0.85), 0.0, 1.0);

    vec3 asciiFrame = mix(stageBg, glyphColor, glyphAlpha);

    // Scanner trail + scroll reveal of crisp sharp render
    float sharpMask = clamp(max(maskVal * 0.92, scrollReveal), 0.0, 1.0);
    float scannerEdge = smoothstep(0.08, 0.45, maskVal) * (1.0 - smoothstep(0.45, 0.9, maskVal));
    vec3 color = mix(asciiFrame, sharpHero, sharpMask);
    color = mix(color, amber, scannerEdge * 0.25 + shockEnv * 0.28);

    // Subtle dark scrim under bottom-left DOM headline after crossfade
    float bottomLegibility = smoothstep(0.55, 1.0, uvTop.y) * (1.0 - smoothstep(0.15, 0.78, uvTop.x));
    color = mix(color, stageBg, bottomLegibility * 0.42 * headlineDomFade * (1.0 - smoothstep(0.7, 0.95, uScroll)));

    gl_FragColor = vec4(color, 1.0);
  }
`;

function paintHeadlineTextCanvas(
  canvas: HTMLCanvasElement,
  viewW: number,
  viewH: number,
  h1El: HTMLElement | null,
  stickyEl: HTMLElement | null
): [number, number, number, number] {
  const texW = Math.max(256, Math.round(viewW));
  const texH = Math.max(256, Math.round(viewH));
  if (canvas.width !== texW || canvas.height !== texH) {
    canvas.width = texW;
    canvas.height = texH;
  }

  const ctx = canvas.getContext("2d");
  if (!ctx) return [0.03, 0.65, 0.55, 0.92];

  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, texW, texH);

  let boxLeft = texW * 0.04;
  let boxTop = texH * 0.68;
  let fontPx = Math.max(38, Math.min(78, texW * 0.052));
  let boxRight = texW * 0.55;
  let boxBottom = texH * 0.92;

  if (h1El && stickyEl) {
    const sRect = stickyEl.getBoundingClientRect();
    const hRect = h1El.getBoundingClientRect();
    const cs = window.getComputedStyle(h1El);
    fontPx = parseFloat(cs.fontSize) || fontPx;
    boxLeft = hRect.left - sRect.left;
    boxTop = hRect.top - sRect.top;
    boxRight = hRect.right - sRect.left;
    boxBottom = hRect.bottom - sRect.top;
  }

  ctx.fillStyle = "#FFFFFF";
  ctx.font = `500 ${fontPx.toFixed(1)}px "Instrument Sans", system-ui, sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const lineH = fontPx * 1.05;
  ctx.fillText("Scan a flat.", boxLeft, boxTop);
  ctx.fillText("Plan it right.", boxLeft, boxTop + lineH);

  return [
    clamp01(boxLeft / texW),
    clamp01(boxTop / texH),
    clamp01(boxRight / texW),
    clamp01(boxBottom / texH),
  ];
}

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

export function Hero() {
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

  const runwayRef = useRef<HTMLElement | null>(null);
  const stickyRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const textWrapRef = useRef<HTMLDivElement | null>(null);
  const headlineRef = useRef<HTMLHeadingElement | null>(null);

  const [webglFailed, setWebglFailed] = useState(false);

  const pointerRef = useRef({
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

  const metricsRef = useRef({
    docTop: 0,
    travel: 1,
    stickyLeft: 0,
    stickyW: 1280,
    stickyH: 720,
    scrollP: 0,
    scrollDirty: false,
  });

  useEffect(() => {
    const runway = runwayRef.current;
    const sticky = stickyRef.current;
    const canvas = canvasRef.current;
    const imgEl = imgRef.current;
    const textWrapEl = textWrapRef.current;
    const h1El = headlineRef.current;

    if (!isClient || !runway || !sticky) return;

    const measureLayout = () => {
      const r = runway.getBoundingClientRect();
      const s = sticky.getBoundingClientRect();
      const vh = window.innerHeight || 900;
      metricsRef.current.docTop = r.top + window.scrollY;
      metricsRef.current.travel = Math.max(1, runway.offsetHeight - vh);
      metricsRef.current.stickyLeft = s.left;
      metricsRef.current.stickyW = Math.max(1, s.width);
      metricsRef.current.stickyH = Math.max(1, s.height);
    };
    measureLayout();

    // Reduced motion or no WebGL: static hero image with crisp DOM text
    if (reducedMotion || webglFailed || !canvas) {
      if (textWrapEl) textWrapEl.style.opacity = "1";
      if (imgEl) imgEl.style.opacity = "1";
      return;
    }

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

    const makeTex = (wrap = gl.CLAMP_TO_EDGE, filter = gl.LINEAR) => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      return tex;
    };

    const heroTex = makeTex();
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([7, 8, 12, 255])
    );

    const textCanvas = document.createElement("canvas");
    const textTex = makeTex();
    let textBox = paintHeadlineTextCanvas(
      textCanvas,
      metricsRef.current.stickyW,
      metricsRef.current.stickyH,
      h1El,
      sticky
    );
    gl.bindTexture(gl.TEXTURE_2D, textTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, textCanvas);

    const atlasCanvas = createGlyphAtlasCanvas();
    const atlasTex = createMipmappedAtlasTexture(gl, atlasCanvas);

    const maskData = new Float32Array(MASK_W * MASK_H);
    const maskBytes = new Uint8Array(MASK_W * MASK_H * 4);
    const maskTex = makeTex();
    gl.bindTexture(gl.TEXTURE_2D, maskTex);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      MASK_W,
      MASK_H,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      maskBytes
    );

    const physDispX = new Float32Array(PHYS_W * PHYS_H);
    const physDispY = new Float32Array(PHYS_W * PHYS_H);
    const physVelX = new Float32Array(PHYS_W * PHYS_H);
    const physVelY = new Float32Array(PHYS_W * PHYS_H);
    const physBytes = new Uint8Array(PHYS_W * PHYS_H * 4);
    for (let i = 0; i < physBytes.length; i += 4) {
      physBytes[i] = 128;
      physBytes[i + 1] = 128;
      physBytes[i + 2] = 0;
      physBytes[i + 3] = 255;
    }
    const physTex = makeTex();
    gl.bindTexture(gl.TEXTURE_2D, physTex);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      PHYS_W,
      PHYS_H,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      physBytes
    );

    const uHeroTex = gl.getUniformLocation(program, "uHeroTex");
    const uTextTex = gl.getUniformLocation(program, "uTextTex");
    const uAtlasTex = gl.getUniformLocation(program, "uAtlasTex");
    const uMaskTex = gl.getUniformLocation(program, "uMaskTex");
    const uPhysicsTex = gl.getUniformLocation(program, "uPhysicsTex");
    const uResolution = gl.getUniformLocation(program, "uResolution");
    const uDpr = gl.getUniformLocation(program, "uDpr");
    const uTime = gl.getUniformLocation(program, "uTime");
    const uScroll = gl.getUniformLocation(program, "uScroll");
    const uPointer = gl.getUniformLocation(program, "uPointer");
    const uPointerActive = gl.getUniformLocation(program, "uPointerActive");
    const uClickPos = gl.getUniformLocation(program, "uClickPos");
    const uClickAge = gl.getUniformLocation(program, "uClickAge");
    const uGlyphCount = gl.getUniformLocation(program, "uGlyphCount");
    const uImageAspect = gl.getUniformLocation(program, "uImageAspect");
    const uTextUvBox = gl.getUniformLocation(program, "uTextUvBox");
    const uPaperInvert = gl.getUniformLocation(program, "uPaperInvert");

    let paperInvert = themeStore.get() === "inverted" ? 1 : 0;
    let redrawOnTheme: ((now: number) => void) | null = null;
    const unsubTheme = themeStore.subscribe((mode) => {
      paperInvert = mode === "inverted" ? 1 : 0;
      needsRender = true;
      // Redraw synchronously inside startViewTransition callback before Chromium captures ::view-transition-new(root)
      redrawOnTheme?.(performance.now());
    });

    let heroImageAspect = 16 / 9;
    let heroLoaded = false;
    let disposed = false;
    let needsRender = true;
    let maskActive = false;
    let physActive = false;
    let viewportVisible = true;
    let dpr = Math.min(adaptiveQuality.get().maxDpr, window.devicePixelRatio || 1);

    const resizeGl = () => {
      measureLayout();
      dpr = Math.min(adaptiveQuality.get().maxDpr, window.devicePixelRatio || 1);
      const cw = Math.max(1, Math.round(metricsRef.current.stickyW * dpr));
      const ch = Math.max(1, Math.round(metricsRef.current.stickyH * dpr));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
        gl.viewport(0, 0, cw, ch);
      }
      textBox = paintHeadlineTextCanvas(
        textCanvas,
        metricsRef.current.stickyW,
        metricsRef.current.stickyH,
        h1El,
        sticky
      );
      gl.bindTexture(gl.TEXTURE_2D, textTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, textCanvas);
      needsRender = true;
    };
    resizeGl();

    const heroImg = new Image();
    heroImg.decoding = "async";
    heroImg.src = "/images/hero.webp";
    heroImg.onload = () => {
      if (disposed) return;
      heroImageAspect = heroImg.naturalWidth / Math.max(1, heroImg.naturalHeight);
      gl.bindTexture(gl.TEXTURE_2D, heroTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, heroImg);
      heroLoaded = true;
      needsRender = true;
    };

    document.fonts.ready
      .then(() => {
        if (!disposed) resizeGl();
      })
      .catch(() => undefined);

    const ro = new ResizeObserver(resizeGl);
    ro.observe(sticky);
    const unsubQ = adaptiveQuality.subscribe(resizeGl);

    const io = new IntersectionObserver(
      (entries) => {
        viewportVisible = entries.some((e) => e.isIntersecting);
        if (viewportVisible) needsRender = true;
      },
      { threshold: 0.01 }
    );
    io.observe(runway);

    const unsubScroll = scrollStore.subscribe((s) => {
      const m = metricsRef.current;
      const nextP = clamp01((s.scroll - m.docTop) / m.travel);
      if (Math.abs(nextP - m.scrollP) > 0.0002) {
        m.scrollP = nextP;
        m.scrollDirty = true;
        needsRender = true;
      }
    });

    let startTimeMs = performance.now();
    const onPreloaderExit = () => {
      startTimeMs = performance.now();
      needsRender = true;
    };
    window.addEventListener("aeria-preloader-exit", onPreloaderExit, { once: true });

    let lastDomOpacity = -1;
    let lastImgOpacity = -1;

    const drawHero = (now: number, shockActive: boolean, shockAge: number) => {
      const elapsedSec = (now - startTimeMs) / 1000;
      const pScroll = metricsRef.current.scrollP;
      if (pScroll >= 0.995) return;

      const ptr = pointerRef.current;
      const clk = clickRef.current;

      needsRender = false;
      metricsRef.current.scrollDirty = false;

      gl.useProgram(program);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, heroTex);
      gl.uniform1i(uHeroTex, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, textTex);
      gl.uniform1i(uTextTex, 1);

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
      gl.uniform1f(uTime, heroLoaded ? elapsedSec : Math.min(elapsedSec, 0.4));
      gl.uniform1f(uScroll, pScroll);
      gl.uniform2f(uPointer, ptr.u, ptr.v);
      gl.uniform1f(uPointerActive, ptr.active);
      gl.uniform2f(uClickPos, clk.u, clk.v);
      gl.uniform1f(uClickAge, shockActive ? shockAge : -1);
      gl.uniform1f(uGlyphCount, ATLAS_GLYPHS.length);
      gl.uniform1f(uImageAspect, heroImageAspect);
      gl.uniform4f(uTextUvBox, textBox[0], textBox[1], textBox[2], textBox[3]);
      gl.uniform1f(uPaperInvert, paperInvert);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
    };

    redrawOnTheme = (now: number) => {
      if (disposed || !viewportVisible) return;
      const clk = clickRef.current;
      const shockAge = clk.active ? (now - clk.startMs) / 1000 : -1;
      const shockActive = clk.active && shockAge >= 0 && shockAge < 1.25;
      drawHero(now, shockActive, shockAge);
    };

    const unsubFrame = scrollStore.subscribeFrame((now, dt) => {
      if (disposed || document.hidden || !viewportVisible) return;

      const elapsedSec = (now - startTimeMs) / 1000;
      const inIntro = elapsedSec <= 5.35;

      // Crossfade crisp DOM headline + subtitle cleanly at t = 4.0s -> 4.75s
      const domOp = clamp01((elapsedSec - 4.0) / 0.75);
      if (textWrapEl && Math.abs(domOp - lastDomOpacity) > 0.005) {
        lastDomOpacity = domOp;
        textWrapEl.style.opacity = domOp.toFixed(3);
      }

      // Crossfade WebGL -> real crisp <img> at scroll end (0.88 -> 0.96)
      const pScroll = metricsRef.current.scrollP;
      const imgOp = clamp01((pScroll - 0.88) / 0.08);
      if (imgEl && Math.abs(imgOp - lastImgOpacity) > 0.005) {
        lastImgOpacity = imgOp;
        imgEl.style.opacity = imgOp.toFixed(3);
        canvas.style.opacity = (1 - imgOp).toFixed(3);
      }

      const ptr = pointerRef.current;
      const clk = clickRef.current;
      const shockAge = clk.active ? (now - clk.startMs) / 1000 : -1;
      const shockActive = clk.active && shockAge >= 0 && shockAge < 1.25;
      if (clk.active && shockAge >= 1.25) {
        clk.active = false;
      }

      // 1. Update 128x72 CPU trail mask (stamp at pointer, decay 0.985)
      if (ptr.dirty || maskActive) {
        let maxMask = 0;
        const decay = Math.pow(0.985, dt * 60);
        const cx = ptr.u * MASK_W;
        const cy = ptr.v * MASK_H;
        const stampR = 7.0;
        const invR2 = 1 / (stampR * stampR);
        const stampBoost = ptr.dirty
          ? 0.55 + Math.min(0.45, Math.hypot(ptr.vx, ptr.vy) * 4)
          : 0;

        for (let y = 0; y < MASK_H; y++) {
          const dy = y - cy;
          const rowBase = y * MASK_W;
          for (let x = 0; x < MASK_W; x++) {
            const idx = rowBase + x;
            let v = maskData[idx] * decay;
            if (ptr.dirty) {
              const dx = x - cx;
              const d2 = dx * dx + dy * dy;
              if (d2 < stampR * stampR * 2.2) {
                v = Math.min(1, v + Math.exp(-d2 * invR2 * 1.4) * stampBoost);
              }
            }
            if (v < 0.003) v = 0;
            maskData[idx] = v;
            if (v > maxMask) maxMask = v;
            const byte = Math.round(v * 255);
            const bi = idx * 4;
            maskBytes[bi] = byte;
            maskBytes[bi + 1] = byte;
            maskBytes[bi + 2] = byte;
            maskBytes[bi + 3] = 255;
          }
        }
        gl.bindTexture(gl.TEXTURE_2D, maskTex);
        gl.texSubImage2D(
          gl.TEXTURE_2D,
          0,
          0,
          0,
          MASK_W,
          MASK_H,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          maskBytes
        );
        maskActive = maxMask > 0.003;
        needsRender = true;
      }

      // 2. Update 64x36 spring-damped physics grid (damping 0.9)
      if (ptr.dirty || physActive) {
        let maxPhys = 0;
        const damp = Math.pow(0.9, dt * 60);
        const springK = 22.0;
        const pxGrid = ptr.u * PHYS_W;
        const pyGrid = ptr.v * PHYS_H;
        const pRadius = 6.5;
        const speedMag = Math.hypot(ptr.vx, ptr.vy);

        for (let y = 0; y < PHYS_H; y++) {
          const dy = y - pyGrid;
          const rowBase = y * PHYS_W;
          for (let x = 0; x < PHYS_W; x++) {
            const idx = rowBase + x;
            let dxVal = physDispX[idx];
            let dyVal = physDispY[idx];
            let vxVal = physVelX[idx];
            let vyVal = physVelY[idx];

            if (ptr.dirty && speedMag > 0.0005) {
              const ddx = x - pxGrid;
              const d2 = ddx * ddx + dy * dy;
              if (d2 < pRadius * pRadius) {
                const falloff = Math.exp(-d2 / (pRadius * pRadius * 0.45));
                const len = Math.sqrt(d2) || 1;
                vxVal += (ptr.vx * 18.0 + (ddx / len) * speedMag * 10.0) * falloff;
                vyVal += (ptr.vy * 18.0 + (dy / len) * speedMag * 10.0) * falloff;
              }
            }

            vxVal = (vxVal - dxVal * springK * dt) * damp;
            vyVal = (vyVal - dyVal * springK * dt) * damp;
            dxVal = Math.max(-1, Math.min(1, dxVal + vxVal * dt));
            dyVal = Math.max(-1, Math.min(1, dyVal + vyVal * dt));

            const energy =
              Math.abs(dxVal) +
              Math.abs(dyVal) +
              Math.abs(vxVal) * 0.1 +
              Math.abs(vyVal) * 0.1;
            if (energy < 0.001) {
              dxVal = 0;
              dyVal = 0;
              vxVal = 0;
              vyVal = 0;
            } else if (energy > maxPhys) {
              maxPhys = energy;
            }

            physDispX[idx] = dxVal;
            physDispY[idx] = dyVal;
            physVelX[idx] = vxVal;
            physVelY[idx] = vyVal;

            const bi = idx * 4;
            physBytes[bi] = Math.round((dxVal * 0.5 + 0.5) * 255);
            physBytes[bi + 1] = Math.round((dyVal * 0.5 + 0.5) * 255);
          }
        }
        gl.bindTexture(gl.TEXTURE_2D, physTex);
        gl.texSubImage2D(
          gl.TEXTURE_2D,
          0,
          0,
          0,
          PHYS_W,
          PHYS_H,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          physBytes
        );
        physActive = maxPhys > 0.001;
        needsRender = true;
      }

      ptr.dirty = false;
      ptr.vx *= 0.8;
      ptr.vy *= 0.8;

      const somethingMoves =
        needsRender ||
        inIntro ||
        maskActive ||
        physActive ||
        shockActive ||
        metricsRef.current.scrollDirty;

      if (!somethingMoves || pScroll >= 0.995) return;

      drawHero(now, shockActive, shockAge);
    });

    return () => {
      disposed = true;
      window.removeEventListener("aeria-preloader-exit", onPreloaderExit);
      ro.disconnect();
      io.disconnect();
      unsubQ();
      unsubTheme();
      unsubScroll();
      unsubFrame();
      gl.deleteTexture(heroTex);
      gl.deleteTexture(textTex);
      gl.deleteTexture(atlasTex);
      gl.deleteTexture(maskTex);
      gl.deleteTexture(physTex);
      gl.deleteBuffer(quadBuf);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [isClient, reducedMotion, webglFailed]);

  const toLocalUv = (clientX: number, clientY: number) => {
    const m = metricsRef.current;
    const stickyTopNow = Math.max(0, m.docTop - scrollStore.get().scroll);
    const actualTop = m.scrollP > 0 && m.scrollP < 1 ? 0 : stickyTopNow;
    const u = clamp01((clientX - m.stickyLeft) / Math.max(1, m.stickyW));
    const v = clamp01((clientY - actualTop) / Math.max(1, m.stickyH));
    return { u, v };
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
    <section
      ref={runwayRef}
      className={`relative bg-[#07080C] text-[#F0F1FA] [[data-theme=inverted]_&]:bg-[#F0F1FA] [[data-theme=inverted]_&]:text-black ${
        reducedMotion || webglFailed ? "min-h-screen" : "h-[210vh]"
      }`}
    >
      <div
        ref={stickyRef}
        data-sticky-id="hero"
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onClick={handleClick}
        className="sticky top-0 flex h-screen w-full flex-col justify-end overflow-hidden bg-[#07080C] [[data-theme=inverted]_&]:bg-[#F0F1FA]"
      >
        {/* Static high-res flat render shown directly in fallback/reduced-motion OR swapped seamlessly at scroll end */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={imgRef}
          src="/images/hero.webp"
          alt="Assembled apartment interior floor plan scan"
          width={1280}
          height={720}
          decoding="async"
          style={{ opacity: reducedMotion || webglFailed ? 1 : 0 }}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        />

        {/* Single full-viewport GPU WebGL quad */}
        {!reducedMotion && !webglFailed && (
          <canvas
            ref={canvasRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[1] block h-full w-full"
          />
        )}

        {/* Bottom-left headline + single primary CTA cleanly separated with zero overlap */}
        <div className="pointer-events-none relative z-[3] mx-auto flex w-full max-w-[1440px] flex-col items-start justify-between gap-6 px-[25px] pb-10 min-[812px]:flex-row min-[812px]:items-end min-[812px]:px-[max(5vw,40px)] min-[812px]:pb-12">
          <div
            ref={textWrapRef}
            style={{ opacity: reducedMotion || webglFailed ? 1 : 0 }}
            className="max-w-2xl"
          >
            <h1
              ref={headlineRef}
              style={{
                fontSize: "clamp(40px, 5.4vw, 80px)",
                lineHeight: 1.05,
                letterSpacing: "-0.02em",
              }}
              className="font-medium text-[#F0F1FA] [[data-theme=inverted]_&]:text-black"
            >
              Scan a flat.
              <br />
              Plan it right.
            </h1>
            <p className="mt-4 max-w-lg text-[16px] leading-[1.5] text-[#F0F1FA]/75 [[data-theme=inverted]_&]:text-black/75">
              {BRAND.tagline}
            </p>
          </div>

          {/* Single CTA per screen: on desktop HangingTag is the single CTA; show inline CTA cleanly on <640px */}
          <a
            href={BRAND.primaryCta.href}
            data-cursor={BRAND.primaryCta.badge}
            onClick={(e) => e.stopPropagation()}
            className="lusion-pill pointer-events-auto h-12 shrink-0 border border-white/20 bg-[#F5A623] px-6 text-sm font-medium text-[#07080C] hover:border-[#F5A623] hover:text-white min-[640px]:hidden"
          >
            <span>{BRAND.primaryCta.label}</span>
            <ArrowUpRight className="h-4 w-4" strokeWidth={1.6} />
          </a>
        </div>
      </div>
    </section>
  );
}

export default Hero;

"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import * as THREE from "three";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Compass,
  Navigation,
  RotateCcw,
} from "lucide-react";
import { BRAND } from "@/lib/brand";
import { scrollStore } from "@/components/SmoothScroll";
import { adaptiveQuality } from "@/lib/adaptiveQuality";
import { themeStore } from "@/lib/themeStore";
import {
  buildSplatCloudFromImage,
  OVERVIEW_ASPECT,
  PLANE_FS,
  PLANE_VS,
  ROOM_STATIONS,
  SPLAT_FS,
  SPLAT_PLANE_H,
  SPLAT_VS,
  type RoomStation,
  type StationId,
} from "@/lib/gaussianSplats";

const TOUR_ORDER: readonly StationId[] = [
  "living",
  "kitchen",
  "master",
  "balcony",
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

interface CachedStationGpu {
  readonly tex: THREE.Texture;
  readonly geo: THREE.BufferGeometry;
  readonly planeW: number;
  readonly planeH: number;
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

  const stageBoxRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hotspotRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const [webglFailed, setWebglFailed] = useState(false);
  const [stationId, setStationId] = useState<StationId>("overview");
  const [splatOnly, setSplatOnly] = useState(false);
  const [introInCloud, setIntroInCloud] = useState(true);

  const stationRef = useRef<StationId>("overview");
  const splatOnlyRef = useRef(false);
  const introInCloudRef = useRef(true);

  const simRef = useRef({
    build: 0,
    targetBuild: 1,
    introActive: true,
    introStartMs: 0,
    warpBurst: 0,
    warpPhase: "idle" as "idle" | "out",
    warpStartMs: 0,
    pendingStation: null as StationId | null,
    ptrNdcX: 0,
    ptrNdcY: 0,
    ptr3DX: 0,
    ptr3DY: 0,
    prevPtr3DX: 0,
    prevPtr3DY: 0,
    ptrVelX: 0,
    ptrVelY: 0,
    ptrActive: 0,
    targetPtrActive: 0,
    dragging: false,
    dragMoved: 0,
    dragLastX: 0,
    dragLastY: 0,
    panX: 0,
    panY: 0,
    targetPanX: 0,
    targetPanY: 0,
    camX: 0,
    camY: 0,
    camZ: 4.1,
    baseCamZ: 4.1,
    planeW: SPLAT_PLANE_H * OVERVIEW_ASPECT,
    planeH: SPLAT_PLANE_H,
    stageW: 1280,
    stageH: 520,
    shockX: 0,
    shockY: 0,
    shockStartMs: -10000,
    shockActive: false,
    applyStationImmediate: null as ((id: StationId) => void) | null,
  });

  const switchToStation = useCallback((nextId: StationId) => {
    const s = simRef.current;
    if (nextId === stationRef.current && !s.pendingStation) return;

    s.introActive = false;
    s.pendingStation = nextId;
    s.warpPhase = "out";
    s.warpStartMs = performance.now();
    s.targetBuild = 0;
    if (introInCloudRef.current) {
      introInCloudRef.current = false;
      setIntroInCloud(false);
    }
  }, []);

  useEffect(() => {
    const stageBox = stageBoxRef.current;
    const canvas = canvasRef.current;
    if (!isClient || !stageBox || !canvas || reducedMotion || webglFailed) {
      return;
    }

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: false,
        antialias: false,
        depth: true,
        stencil: false,
        preserveDrawingBuffer: true,
        powerPreference: "high-performance",
      });
    } catch {
      queueMicrotask(() => setWebglFailed(true));
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 30);
    camera.position.set(0, 0, 4.1);
    camera.lookAt(0, 0, 0);

    let disposed = false;
    let viewportVisible = true;
    const stationCache = new Map<StationId, CachedStationGpu>();
    const pendingLoads = new Set<StationId>();

    const splatMat = new THREE.ShaderMaterial({
      vertexShader: SPLAT_VS,
      fragmentShader: SPLAT_FS,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uTime: { value: 0 },
        uBuild: { value: 0 },
        uPointScale: { value: 7 },
        uPtr3D: { value: new THREE.Vector3(0, 0, 0) },
        uPtrActive: { value: 0 },
        uPtrVel: { value: new THREE.Vector2(0, 0) },
        uShockPos: { value: new THREE.Vector3(0, 0, 0) },
        uShockAge: { value: -1 },
        uWarpBurst: { value: 0 },
        uDarkInvert: { value: themeStore.get() === "inverted" ? 1 : 0 },
      },
    });

    const placeholderTex = new THREE.Texture();
    const planeGeo = new THREE.PlaneGeometry(1, 1, 1, 1);
    const planeMat = new THREE.ShaderMaterial({
      vertexShader: PLANE_VS,
      fragmentShader: PLANE_FS,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uHeroTex: { value: placeholderTex },
        uCropBounds: { value: new THREE.Vector4(0, 1, 0, 1) },
        uPlaneSize: { value: new THREE.Vector2(3.7, 2.62) },
        uIsInterior: { value: 0 },
        uBuild: { value: 0 },
        uPtr3D: { value: new THREE.Vector3(0, 0, 0) },
        uPtrActive: { value: 0 },
        uShockPos: { value: new THREE.Vector3(0, 0, 0) },
        uShockAge: { value: -1 },
        uDarkInvert: { value: themeStore.get() === "inverted" ? 1 : 0 },
      },
    });

    const planeMesh = new THREE.Mesh(planeGeo, planeMat);
    planeMesh.renderOrder = 1;
    scene.add(planeMesh);

    const pointMesh = new THREE.Points(new THREE.BufferGeometry(), splatMat);
    pointMesh.renderOrder = 2;
    pointMesh.frustumCulled = false;
    pointMesh.visible = false;
    scene.add(pointMesh);

    const syncClearColor = (inverted: boolean) => {
      renderer?.setClearColor(inverted ? 0xf0f1fa : 0x07080c, 1);
    };
    syncClearColor(themeStore.get() === "inverted");

    const computeCameraFit = (station: RoomStation) => {
      const s = simRef.current;
      const w = Math.max(1, s.stageW);
      const h = Math.max(1, s.stageH);
      const aspect = w / h;
      const vFovRad = (42 * Math.PI) / 180;
      const hFovHalfTan = Math.tan(vFovRad * 0.5) * aspect;
      const pH = SPLAT_PLANE_H;
      const pW = pH * station.aspect;
      s.planeW = pW;
      s.planeH = pH;

      if (station.isInterior) {
        // Fill horizontal stage generously like Google Street View so looking left/right reveals walls
        const neededZForH = (pH * 0.44) / Math.tan(vFovRad * 0.5);
        const neededZForW = (pW * 0.36) / Math.max(0.18, hFovHalfTan);
        s.baseCamZ = Math.max(2.35, Math.min(3.55, Math.min(neededZForH, neededZForW)));
      } else {
        // Make aerial house prominently larger (~50% more area) while keeping full slab inside margins
        const neededZForH = (pH * 0.46) / Math.tan(vFovRad * 0.5);
        const neededZForW = (pW * 0.46) / Math.max(0.18, hFovHalfTan);
        s.baseCamZ = Math.max(3.1, neededZForH, neededZForW);
      }
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    };

    const applyStationToScene = (id: StationId) => {
      const cached = stationCache.get(id);
      if (!cached) return;
      const station = ROOM_STATIONS[id];
      const s = simRef.current;

      stationRef.current = id;
      setStationId(id);

      planeMesh.scale.set(cached.planeW, cached.planeH, 1);
      planeMat.uniforms.uHeroTex.value = cached.tex;
      planeMat.uniforms.uCropBounds.value.set(
        station.crop.u0,
        station.crop.u1,
        1 - station.crop.v1,
        1 - station.crop.v0
      );
      planeMat.uniforms.uPlaneSize.value.set(cached.planeW, cached.planeH);
      planeMat.uniforms.uIsInterior.value = station.isInterior ? 1 : 0;

      pointMesh.geometry = cached.geo;
      pointMesh.visible = true;

      s.panX = 0;
      s.panY = 0;
      s.targetPanX = 0;
      s.targetPanY = 0;
      computeCameraFit(station);
    };

    simRef.current.applyStationImmediate = (id: StationId) => {
      if (stationCache.has(id)) {
        applyStationToScene(id);
      }
    };

    const loadStation = (id: StationId, applyOnLoad = false) => {
      if (disposed || stationCache.has(id) || pendingLoads.has(id)) return;
      pendingLoads.add(id);

      const station = ROOM_STATIONS[id];
      const img = new Image();
      img.decoding = "async";
      img.src = station.imageSrc;
      img.onload = () => {
        pendingLoads.delete(id);
        if (disposed) return;

        const tex = new THREE.Texture(img);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.generateMipmaps = false;
        tex.anisotropy = Math.min(8, renderer?.capabilities.getMaxAnisotropy() ?? 1);
        tex.needsUpdate = true;

        const pH = SPLAT_PLANE_H;
        const pW = pH * station.aspect;
        const isMobile = (stageBox.clientWidth || window.innerWidth) < 640;
        const cloud = buildSplatCloudFromImage(
          img,
          station.crop,
          pW,
          pH,
          station.isInterior,
          isMobile ? 150 : 215,
          isMobile ? 96 : 138
        );

        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(cloud.positions, 3));
        geo.setAttribute("aColor", new THREE.BufferAttribute(cloud.colors, 3));
        geo.setAttribute("aScatter", new THREE.BufferAttribute(cloud.scatter, 3));
        geo.setAttribute("aMeta", new THREE.BufferAttribute(cloud.meta, 4));

        stationCache.set(id, { tex, geo, planeW: pW, planeH: pH });

        if (applyOnLoad || simRef.current.pendingStation === id) {
          applyStationToScene(id);
        }
      };
      img.onerror = () => {
        pendingLoads.delete(id);
      };
    };

    const resizeStage = () => {
      if (disposed || !renderer) return;
      const r = stageBox.getBoundingClientRect();
      const w = Math.max(1, Math.round(r.width));
      const h = Math.max(1, Math.round(r.height));
      const dpr = Math.min(adaptiveQuality.get().maxDpr, window.devicePixelRatio || 1);

      simRef.current.stageW = w;
      simRef.current.stageH = h;
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);

      splatMat.uniforms.uPointScale.value = Math.max(4.0, h * dpr * 0.012);
      computeCameraFit(ROOM_STATIONS[stationRef.current]);
    };
    resizeStage();

    const ro = new ResizeObserver(resizeStage);
    ro.observe(stageBox);
    const unsubQ = adaptiveQuality.subscribe(resizeStage);

    const io = new IntersectionObserver(
      (entries) => {
        viewportVisible = entries.some((e) => e.isIntersecting);
      },
      { threshold: 0.01 }
    );
    io.observe(stageBox);

    // Load Aerial Overview immediately, then quietly preload all 4 interior rooms
    loadStation("overview", true);
    const preloadTimer = window.setTimeout(() => {
      for (const id of TOUR_ORDER) {
        loadStation(id, false);
      }
    }, 350);

    const s = simRef.current;
    s.introStartMs = performance.now();
    s.introActive = true;
    s.build = 0;
    s.targetBuild = 0;
    introInCloudRef.current = true;

    const onPreloaderExit = () => {
      s.introStartMs = performance.now();
      s.introActive = true;
      s.build = 0;
      s.targetBuild = 0;
      splatOnlyRef.current = false;
      setSplatOnly(false);
      introInCloudRef.current = true;
      setIntroInCloud(true);
    };
    window.addEventListener("aeria-preloader-exit", onPreloaderExit, { once: true });

    const projVec = new THREE.Vector3();

    const projectHotspots = () => {
      const station = ROOM_STATIONS[stationRef.current];
      const w = s.stageW;
      const h = s.stageH;
      const zPlane = station.isInterior ? -0.08 : 0.14;
      const pinOp = splatOnlyRef.current
        ? 0
        : Math.max(0, Math.min(1, (s.build - 0.78) / 0.2));

      for (let i = 0; i < hotspotRefs.current.length; i++) {
        const el = hotspotRefs.current[i];
        if (!el) continue;
        const wp = station.waypoints[i];
        if (!wp) continue;

        projVec.set(wp.normX * s.planeW, wp.normY * s.planeH, zPlane);
        projVec.project(camera);

        const sy = Math.max(54, Math.min(h - 78, (-projVec.y * 0.5 + 0.5) * h));
        const minSafeX = w >= 640 && sy > h - 165 ? 260 : 68;
        const sx = Math.max(minSafeX, Math.min(w - 68, (projVec.x * 0.5 + 0.5) * w));
        el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(
          1
        )}px, 0) translate(-50%, -50%)`;
        el.style.opacity = pinOp.toFixed(3);
        el.style.pointerEvents = pinOp > 0.6 ? "auto" : "none";
      }
    };

    const renderNow = (timeSec: number) => {
      if (disposed || !renderer) return;
      const shockAge = s.shockActive ? (performance.now() - s.shockStartMs) / 1000 : -1;
      if (s.shockActive && shockAge >= 1.35) {
        s.shockActive = false;
      }

      splatMat.uniforms.uTime.value = timeSec;
      splatMat.uniforms.uBuild.value = s.build;
      splatMat.uniforms.uPtr3D.value.set(s.ptr3DX, s.ptr3DY, 0);
      splatMat.uniforms.uPtrActive.value = s.ptrActive;
      splatMat.uniforms.uPtrVel.value.set(s.ptrVelX, s.ptrVelY);
      splatMat.uniforms.uShockPos.value.set(s.shockX, s.shockY, 0);
      splatMat.uniforms.uShockAge.value = s.shockActive ? shockAge : -1;
      splatMat.uniforms.uWarpBurst.value = s.warpBurst;

      planeMat.uniforms.uBuild.value = s.build;
      planeMat.uniforms.uPtr3D.value.set(s.ptr3DX, s.ptr3DY, 0);
      planeMat.uniforms.uPtrActive.value = s.ptrActive;
      planeMat.uniforms.uShockPos.value.set(s.shockX, s.shockY, 0);
      planeMat.uniforms.uShockAge.value = s.shockActive ? shockAge : -1;

      renderer.render(scene, camera);
      projectHotspots();
    };

    const unsubTheme = themeStore.subscribe((mode) => {
      const inv = mode === "inverted" ? 1 : 0;
      splatMat.uniforms.uDarkInvert.value = inv;
      planeMat.uniforms.uDarkInvert.value = inv;
      syncClearColor(inv === 1);
      if (viewportVisible && !disposed) {
        renderNow(performance.now() / 1000);
      }
    });

    const unsubFrame = scrollStore.subscribeFrame((now, dt) => {
      if (disposed || document.hidden || !viewportVisible) return;

      const curStation = ROOM_STATIONS[stationRef.current];

      // Handle Google-Street-View room-to-room Gaussian warp transition
      if (s.warpPhase === "out" && s.pendingStation) {
        const targetId = s.pendingStation;
        if (!stationCache.has(targetId) && !pendingLoads.has(targetId)) {
          loadStation(targetId, false);
        }
        const elapsedWarp = now - s.warpStartMs;
        s.targetBuild = 0;
        s.warpBurst += (1 - s.warpBurst) * (1 - Math.exp(-8 * dt));
        // Complete warp out once burst reaches >= 260ms and target GPU buffers exist
        if (elapsedWarp >= 260 && stationCache.has(targetId)) {
          s.pendingStation = null;
          s.warpPhase = "idle";
          applyStationToScene(targetId);
          s.build = 0;
          s.targetBuild = splatOnlyRef.current ? 0 : 1;
        }
      } else {
        s.warpBurst += (0 - s.warpBurst) * (1 - Math.exp(-6 * dt));

        if (s.introActive) {
          const elapsedSec = (now - s.introStartMs) / 1000;
          // 0.0s -> 2.3s live Gaussian splat cloud, then 2.3s -> 4.5s smooth reconstruction into the solid house
          if (elapsedSec < 2.3) {
            s.targetBuild = 0;
          } else {
            const tNorm = Math.max(0, Math.min(1, (elapsedSec - 2.3) / 2.2));
            s.targetBuild = tNorm * tNorm * (3 - 2 * tNorm);
          }
          const stillCloud = elapsedSec < 3.4;
          if (stillCloud !== introInCloudRef.current) {
            introInCloudRef.current = stillCloud;
            setIntroInCloud(stillCloud);
          }
          if (elapsedSec >= 4.65 && s.build > 0.995) {
            s.introActive = false;
            s.targetBuild = splatOnlyRef.current ? 0 : 1;
            if (introInCloudRef.current) {
              introInCloudRef.current = false;
              setIntroInCloud(false);
            }
          }
        } else {
          s.targetBuild = splatOnlyRef.current ? 0 : 1;
        }
      }

      const buildRate = s.warpPhase === "out" ? 6.5 : s.introActive ? 6.2 : 3.2;
      s.build += (s.targetBuild - s.build) * (1 - Math.exp(-buildRate * dt));
      if (Math.abs(s.targetBuild - s.build) < 0.001) {
        s.build = s.targetBuild;
      }

      s.ptrActive += (s.targetPtrActive - s.ptrActive) * (1 - Math.exp(-9 * dt));
      s.ptrVelX *= Math.pow(0.84, dt * 60);
      s.ptrVelY *= Math.pow(0.84, dt * 60);

      // Damped Street View pan + 3D perspective cursor parallax + warp dolly zoom
      const panLerp = 1 - Math.exp(-8 * dt);
      s.panX += (s.targetPanX - s.panX) * panLerp;
      s.panY += (s.targetPanY - s.panY) * panLerp;

      const idleBreath = s.build < 0.96 ? 1.0 : 0.22;
      const parallaxX = curStation.isInterior ? 0.34 : 0.42;
      const parallaxY = curStation.isInterior ? 0.14 : 0.22;
      const idleX = Math.sin(now * 0.0005) * 0.1 * idleBreath;
      const idleY = Math.cos(now * 0.0004) * 0.05 * idleBreath;

      const targetCamX = s.panX + s.ptrNdcX * parallaxX * s.ptrActive + idleX;
      const targetCamY = s.panY + s.ptrNdcY * parallaxY * s.ptrActive + idleY;
      const warpZoom = s.warpPhase === "out" ? -0.58 : -s.warpBurst * 0.25;
      const targetCamZ = s.baseCamZ + warpZoom;

      const camLerp = 1 - Math.exp(-6 * dt);
      s.camX += (targetCamX - s.camX) * camLerp;
      s.camY += (targetCamY - s.camY) * camLerp;
      s.camZ += (targetCamZ - s.camZ) * camLerp;

      camera.position.set(s.camX, s.camY, s.camZ);
      // Interior Street View tilts gaze along pan; overview looks slightly down to lift bottom balcony above bottom dock
      if (curStation.isInterior) {
        camera.lookAt(s.camX * 0.35, s.camY * 0.35, -0.4);
      } else {
        camera.lookAt(0, -0.07, 0);
      }

      renderNow(now / 1000);
    });

    return () => {
      disposed = true;
      window.clearTimeout(preloadTimer);
      window.removeEventListener("aeria-preloader-exit", onPreloaderExit);
      ro.disconnect();
      io.disconnect();
      unsubQ();
      unsubTheme();
      unsubFrame();
      scene.remove(pointMesh);
      scene.remove(planeMesh);
      planeGeo.dispose();
      planeMat.dispose();
      placeholderTex.dispose();
      for (const entry of stationCache.values()) {
        entry.tex.dispose();
        entry.geo.dispose();
      }
      stationCache.clear();
      splatMat.dispose();
      renderer?.dispose();
    };
  }, [isClient, reducedMotion, webglFailed]);

  const toPlaneCoords = (clientX: number, clientY: number) => {
    const box = stageBoxRef.current;
    const s = simRef.current;
    if (!box) return { ndcX: 0, ndcY: 0, px: 0, py: 0 };
    const r = box.getBoundingClientRect();
    const ndcX = ((clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
    const ndcY = -(((clientY - r.top) / Math.max(1, r.height)) * 2 - 1);
    const px = ndcX * (s.planeW * 0.52) + s.camX * 0.65;
    const py = ndcY * (s.planeH * 0.52) + s.camY * 0.65;
    return { ndcX, ndcY, px, py };
  };

  const handleStageDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = simRef.current;
    s.dragging = true;
    s.dragMoved = 0;
    s.dragLastX = e.clientX;
    s.dragLastY = e.clientY;
    const { ndcX, ndcY, px, py } = toPlaneCoords(e.clientX, e.clientY);
    s.ptrNdcX = ndcX;
    s.ptrNdcY = ndcY;
    s.ptr3DX = px;
    s.ptr3DY = py;
    s.prevPtr3DX = px;
    s.prevPtr3DY = py;
    s.targetPtrActive = 1;
  };

  const handleStageMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const { ndcX, ndcY, px, py } = toPlaneCoords(e.clientX, e.clientY);
    const s = simRef.current;

    if (s.dragging) {
      const dx = e.clientX - s.dragLastX;
      const dy = e.clientY - s.dragLastY;
      s.dragMoved += Math.hypot(dx, dy);
      s.dragLastX = e.clientX;
      s.dragLastY = e.clientY;

      const isInterior = ROOM_STATIONS[stationRef.current].isInterior;
      const maxPanX = isInterior ? 0.68 : 0.35;
      const maxPanY = isInterior ? 0.22 : 0.16;
      const sens = isInterior ? 0.0032 : 0.0022;
      s.targetPanX = Math.max(-maxPanX, Math.min(maxPanX, s.targetPanX - dx * sens));
      s.targetPanY = Math.max(-maxPanY, Math.min(maxPanY, s.targetPanY + dy * sens));
    }

    s.ptrNdcX = ndcX;
    s.ptrNdcY = ndcY;
    s.ptrVelX = Math.max(-0.35, Math.min(0.35, px - s.prevPtr3DX));
    s.ptrVelY = Math.max(-0.35, Math.min(0.35, py - s.prevPtr3DY));
    s.prevPtr3DX = px;
    s.prevPtr3DY = py;
    s.ptr3DX = px;
    s.ptr3DY = py;
    s.targetPtrActive = 1;
  };

  const handleStageUp = () => {
    simRef.current.dragging = false;
  };

  const handleStageLeave = () => {
    simRef.current.dragging = false;
    simRef.current.targetPtrActive = 0;
  };

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (simRef.current.dragMoved > 8) return;
    const { px, py } = toPlaneCoords(e.clientX, e.clientY);
    const s = simRef.current;
    s.shockX = px;
    s.shockY = py;
    s.shockStartMs = performance.now();
    s.shockActive = true;
  };

  const handleStepRoom = (delta: -1 | 1) => {
    const idx = TOUR_ORDER.indexOf(stationId);
    if (idx === -1) {
      switchToStation("living");
      return;
    }
    const nextIdx = (idx + delta + TOUR_ORDER.length) % TOUR_ORDER.length;
    switchToStation(TOUR_ORDER[nextIdx]);
  };

  const handleSelectMode = (mode: "overview" | "walk" | "splats") => {
    if (introInCloudRef.current) {
      introInCloudRef.current = false;
      setIntroInCloud(false);
    }
    if (mode === "splats") {
      const next = !splatOnlyRef.current;
      splatOnlyRef.current = next;
      setSplatOnly(next);
      simRef.current.introActive = false;
      simRef.current.targetBuild = next ? 0 : 1;
      return;
    }

    splatOnlyRef.current = false;
    setSplatOnly(false);

    if (mode === "overview") {
      switchToStation("overview");
    } else if (stationRef.current === "overview") {
      switchToStation("living");
    } else {
      simRef.current.introActive = false;
      simRef.current.targetBuild = 1;
    }
  };

  const handleReplay = () => {
    const s = simRef.current;
    splatOnlyRef.current = false;
    setSplatOnly(false);
    introInCloudRef.current = true;
    setIntroInCloud(true);
    s.introStartMs = performance.now();
    s.introActive = true;
    s.build = 0;
    s.targetBuild = 0;
  };

  const activeStation = ROOM_STATIONS[stationId];

  return (
    <section
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") handleStepRoom(1);
        else if (e.key === "ArrowLeft") handleStepRoom(-1);
        else if (e.key === "Escape" && stationId !== "overview") {
          switchToStation("overview");
        }
      }}
      className="relative bg-[#07080C] pt-[68px] pb-10 text-[#F0F1FA] [[data-theme=inverted]_&]:bg-[#F0F1FA] [[data-theme=inverted]_&]:text-black sm:pt-[76px] sm:pb-12"
    >
      {/* Seamless infinite-pool full-bleed horizontal viewport (zero box borders, soft feathered horizon edges) */}
      <div
        ref={stageBoxRef}
        data-cursor={activeStation.isInterior ? "Look" : "Scan"}
        onPointerDown={handleStageDown}
        onPointerMove={handleStageMove}
        onPointerUp={handleStageUp}
        onPointerLeave={handleStageLeave}
        onClick={handleStageClick}
        className="relative h-[50vh] min-h-[300px] max-h-[580px] w-full cursor-grab touch-pan-y select-none overflow-hidden bg-transparent active:cursor-grabbing sm:h-[67vh] sm:min-h-[440px] sm:max-h-[670px]"
      >
        {reducedMotion || webglFailed ? (
          <div className="relative flex h-full w-full items-center justify-center px-6">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={activeStation.imageSrc}
              alt={activeStation.title}
              width={2016}
              height={1134}
              decoding="async"
              fetchPriority="high"
              className="max-h-full w-auto object-contain"
            />
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            aria-label={`Interactive 3D floor plan walkthrough: ${activeStation.title}`}
            style={{
              WebkitMaskImage:
                "linear-gradient(to right, transparent 0%, black 6%, black 94%, transparent 100%), linear-gradient(to bottom, transparent 0%, black 5%, black 88%, transparent 100%)",
              WebkitMaskComposite: "source-in",
              maskImage:
                "linear-gradient(to right, transparent 0%, black 6%, black 94%, transparent 100%), linear-gradient(to bottom, transparent 0%, black 5%, black 88%, transparent 100%)",
              maskComposite: "intersect",
            }}
            className="block h-full w-full"
          />
        )}

        {/* Active Room / Sightline Breadcrumb Top-Left inside infinite horizon */}
        <div
          data-cursor=""
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="absolute top-3 left-[20px] z-10 flex items-center gap-2 min-[812px]:left-[max(5vw,40px)] sm:top-4"
        >
          <div className="inline-flex items-center gap-2 rounded-[100px] border border-white/15 bg-[#0B0D14]/80 px-3.5 py-1.5 text-xs font-medium text-[#F0F1FA] shadow-[0_8px_24px_rgba(0,0,0,0.28)] [[data-theme=inverted]_&]:border-black/12 [[data-theme=inverted]_&]:bg-white/88 [[data-theme=inverted]_&]:text-black [[data-theme=inverted]_&]:shadow-[0_8px_24px_rgba(7,8,12,0.1)]">
            <span
              className={`h-2 w-2 rounded-full ${
                introInCloud || splatOnly
                  ? "bg-[#F5A623]"
                  : activeStation.isInterior
                  ? "bg-[#3DDC97]"
                  : "bg-[#1A2FFB]"
              }`}
            />
            <span>
              {introInCloud || splatOnly
                ? `${activeStation.shortLabel} · Gaussian Splat Cloud`
                : activeStation.title}
            </span>
          </div>

          {activeStation.isInterior && (
            <div className="inline-flex items-center rounded-[100px] border border-white/15 bg-[#0B0D14]/80 p-0.5 [[data-theme=inverted]_&]:border-black/12 [[data-theme=inverted]_&]:bg-white/88">
              <button
                type="button"
                onClick={() => handleStepRoom(-1)}
                aria-label="Previous room"
                className="inline-flex h-6 w-6 items-center justify-center rounded-full text-white/75 transition-colors hover:bg-white/15 hover:text-white [[data-theme=inverted]_&]:text-black/70 [[data-theme=inverted]_&]:hover:bg-black/10"
              >
                <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.8} />
              </button>
              <button
                type="button"
                onClick={() => handleStepRoom(1)}
                aria-label="Next room"
                className="inline-flex h-6 w-6 items-center justify-center rounded-full text-white/75 transition-colors hover:bg-white/15 hover:text-white [[data-theme=inverted]_&]:text-black/70 [[data-theme=inverted]_&]:hover:bg-black/10"
              >
                <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.8} />
              </button>
            </div>
          )}
        </div>

        {/* 3D-Projected Google Street View Floor Waypoints & Aerial Room Pins */}
        {!reducedMotion &&
          !webglFailed &&
          activeStation.waypoints.map((wp, idx) => (
            <button
              key={`${activeStation.id}-${wp.target}-${wp.label}`}
              ref={(el) => {
                hotspotRefs.current[idx] = el;
              }}
              type="button"
              data-cursor="Enter"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                splatOnlyRef.current = false;
                setSplatOnly(false);
                switchToStation(wp.target);
              }}
              style={{
                transform: "translate3d(-999px, -999px, 0)",
              }}
              className={`group/pin absolute top-0 left-0 z-[9] flex items-center gap-1.5 rounded-[100px] border px-2.5 py-1.5 text-[11px] font-medium shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition-colors duration-200 will-change-transform focus-visible:outline-2 focus-visible:outline-[#1A2FFB] sm:px-3 sm:text-xs ${
                activeStation.isInterior
                  ? "border-white/30 bg-[#07080C]/78 text-white hover:border-[#5EE6F2] hover:bg-[#1A2FFB]"
                  : "border-white/25 bg-[#07080C]/82 text-[#F0F1FA] hover:border-[#1A2FFB] hover:bg-[#1A2FFB]"
              }`}
            >
              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#1A2FFB] text-white transition-transform duration-200 group-hover/pin:scale-110">
                <Navigation
                  style={{ transform: `rotate(${wp.arrowDeg}deg)` }}
                  className="h-2.5 w-2.5"
                  strokeWidth={2.2}
                />
              </span>
              <span className="whitespace-nowrap">{wp.label}</span>
            </button>
          ))}

        {/* Google-Maps-style Floor Plan Mini-Radar Inset (desktop / tablet) */}
        <div
          data-cursor=""
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-4 left-[20px] z-10 hidden w-[164px] overflow-hidden rounded-[14px] border border-white/15 bg-[#0B0D14]/88 p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.4)] [[data-theme=inverted]_&]:border-black/15 [[data-theme=inverted]_&]:bg-white/92 [[data-theme=inverted]_&]:shadow-[0_12px_28px_rgba(7,8,12,0.14)] min-[812px]:left-[max(5vw,40px)] sm:block"
        >
          <div className="relative h-[92px] w-full overflow-hidden rounded-[9px] bg-[#07080C]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/hero.webp"
              alt=""
              aria-hidden="true"
              className="h-full w-full scale-[1.35] object-cover object-[74%_50%] opacity-65"
            />
            {TOUR_ORDER.map((id) => {
              const st = ROOM_STATIONS[id];
              const isCurrent = stationId === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => switchToStation(id)}
                  aria-label={`Jump to ${st.title}`}
                  title={st.title}
                  style={{
                    left: `${st.mapX}%`,
                    top: `${st.mapY}%`,
                  }}
                  className="group/dot absolute -translate-x-1/2 -translate-y-1/2 p-1.5"
                >
                  {isCurrent && (
                    <span
                      style={{
                        transform: `rotate(${st.mapHeadingDeg}deg)`,
                      }}
                      className="pointer-events-none absolute -top-2 left-1/2 -ml-3 h-5 w-6 origin-bottom bg-[conic-gradient(from_-32deg_at_50%_100%,rgba(26,47,251,0.55)_0deg,rgba(94,230,242,0.1)_64deg,transparent_65deg)]"
                    />
                  )}
                  <span
                    className={`relative block rounded-full transition-transform ${
                      isCurrent
                        ? "h-3 w-3 border-2 border-white bg-[#1A2FFB] shadow-[0_0_10px_#1A2FFB]"
                        : "h-2 w-2 border border-white/70 bg-white/40 group-hover/dot:scale-125 group-hover/dot:bg-[#5EE6F2]"
                    }`}
                  />
                </button>
              );
            })}
          </div>
          <div className="mt-1 flex items-center justify-between px-1 text-[10px] font-medium text-white/65 [[data-theme=inverted]_&]:text-black/65">
            <span className="inline-flex items-center gap-1">
              <Compass className="h-3 w-3 text-[#4DA3FF] [[data-theme=inverted]_&]:text-[#1A2FFB]" />
              <span>{activeStation.shortLabel}</span>
            </span>
            {activeStation.isInterior && (
              <button
                type="button"
                onClick={() => switchToStation("overview")}
                className="text-[#4DA3FF] hover:underline [[data-theme=inverted]_&]:text-[#1A2FFB]"
              >
                Plan ↑
              </button>
            )}
          </div>
        </div>

        {/* Floating World Labs + Street View Mode Pill Dock */}
        {!reducedMotion && !webglFailed && (
          <div
            data-cursor=""
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-3.5 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-[100px] border border-white/15 bg-[#0B0D14]/88 p-1 shadow-[0_10px_30px_rgba(0,0,0,0.35)] [[data-theme=inverted]_&]:border-black/12 [[data-theme=inverted]_&]:bg-white/90 [[data-theme=inverted]_&]:shadow-[0_10px_28px_rgba(7,8,12,0.12)] sm:bottom-5"
          >
            <button
              type="button"
              onClick={() => handleSelectMode("overview")}
              aria-pressed={!activeStation.isInterior && !splatOnly && !introInCloud}
              className={`rounded-[100px] px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors duration-200 ${
                !activeStation.isInterior && !splatOnly && !introInCloud
                  ? "bg-[#1A2FFB] text-white"
                  : "text-white/75 hover:text-white [[data-theme=inverted]_&]:text-black/70 [[data-theme=inverted]_&]:hover:text-black"
              }`}
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => handleSelectMode("walk")}
              aria-pressed={activeStation.isInterior && !splatOnly && !introInCloud}
              className={`rounded-[100px] px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors duration-200 ${
                activeStation.isInterior && !splatOnly && !introInCloud
                  ? "bg-[#1A2FFB] text-white"
                  : "text-white/75 hover:text-white [[data-theme=inverted]_&]:text-black/70 [[data-theme=inverted]_&]:hover:text-black"
              }`}
            >
              Walk inside
            </button>
            <button
              type="button"
              onClick={() => handleSelectMode("splats")}
              aria-pressed={splatOnly || introInCloud}
              className={`rounded-[100px] px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors duration-200 ${
                splatOnly || introInCloud
                  ? "bg-[#1A2FFB] text-white"
                  : "text-white/75 hover:text-white [[data-theme=inverted]_&]:text-black/70 [[data-theme=inverted]_&]:hover:text-black"
              }`}
            >
              Splats
            </button>
            <button
              type="button"
              onClick={handleReplay}
              aria-label="Replay Gaussian splat reconstruction"
              className="inline-flex items-center gap-1 rounded-[100px] px-2.5 py-1.5 text-xs font-medium text-white/75 transition-colors duration-200 hover:bg-white/10 hover:text-white [[data-theme=inverted]_&]:text-black/70 [[data-theme=inverted]_&]:hover:bg-black/5 [[data-theme=inverted]_&]:hover:text-black"
            >
              <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
              <span className="hidden sm:inline">Rebuild</span>
            </button>
          </div>
        )}
      </div>

      {/* Dedicated editorial wordings band cleanly BELOW the infinite-pool stage */}
      <div className="mx-auto mt-5 grid w-full max-w-[1440px] grid-cols-12 items-end gap-5 px-[20px] min-[812px]:px-[max(5vw,40px)] sm:mt-7 sm:gap-8">
        <div className="col-span-12 lg:col-span-7">
          <h1
            data-scroll-skew="true"
            style={{
              fontSize: "clamp(34px, 4.6vw, 66px)",
              lineHeight: 1.04,
              letterSpacing: "-0.025em",
            }}
            className="font-medium text-[#F0F1FA] [[data-theme=inverted]_&]:text-black"
          >
            Scan a flat.
            <br />
            Plan it right.
          </h1>
        </div>

        <div className="col-span-12 flex flex-col items-start gap-4 lg:col-span-5 lg:items-end lg:text-right">
          <p className="max-w-md text-[15px] leading-[1.55] text-[#F0F1FA]/75 [[data-theme=inverted]_&]:text-black/70 sm:text-[16px]">
            {BRAND.tagline}
          </p>

          <a
            href={BRAND.primaryCta.href}
            data-cursor={BRAND.primaryCta.badge}
            className="lusion-pill h-11 shrink-0 border border-white/20 bg-[#F5A623] px-6 text-sm font-medium text-[#07080C] hover:border-[#F5A623] hover:text-white min-[640px]:hidden"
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

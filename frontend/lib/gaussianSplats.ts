/**
 * Multi-station Gaussian Splat cloud builder, infinite-pool vignette shaders,
 * and connected interior Street View navigation graph for Aeria Labs Hero.
 */

export type StationId = "overview" | "living" | "kitchen" | "master" | "balcony";

export interface CropRect {
  readonly u0: number;
  readonly u1: number;
  readonly v0: number;
  readonly v1: number;
}

export const OVERVIEW_CROP: CropRect = {
  u0: 0.28,
  u1: 0.97,
  v0: 0.05,
  v1: 0.93,
};

export const FULL_CROP: CropRect = {
  u0: 0,
  u1: 1,
  v0: 0,
  v1: 1,
};

export const SPLAT_PLANE_H = 2.62;
export const OVERVIEW_ASPECT =
  ((OVERVIEW_CROP.u1 - OVERVIEW_CROP.u0) * 2016) /
  ((OVERVIEW_CROP.v1 - OVERVIEW_CROP.v0) * 1134);
export const ROOM_ASPECT = 16 / 9;

export interface RoomWaypoint {
  readonly target: StationId;
  readonly label: string;
  /** Position on the 3D textured stage plane in normalized [-0.5 .. 0.5] coords */
  readonly normX: number;
  readonly normY: number;
  /** Visual direction arrow rotation in degrees (0 = forward/up, -90 = left, 90 = right) */
  readonly arrowDeg: number;
}

export interface RoomStation {
  readonly id: StationId;
  readonly title: string;
  readonly shortLabel: string;
  readonly imageSrc: string;
  readonly crop: CropRect;
  readonly aspect: number;
  readonly isInterior: boolean;
  /** Position on the top-down architectural mini-plan (% x, % y) and view yaw deg */
  readonly mapX: number;
  readonly mapY: number;
  readonly mapHeadingDeg: number;
  readonly waypoints: readonly RoomWaypoint[];
}

export const ROOM_STATIONS: Record<StationId, RoomStation> = {
  overview: {
    id: "overview",
    title: "2BHK Aerial Cutaway",
    shortLabel: "Overview",
    imageSrc: "/images/hero.webp",
    crop: OVERVIEW_CROP,
    aspect: OVERVIEW_ASPECT,
    isInterior: false,
    mapX: 50,
    mapY: 50,
    mapHeadingDeg: 0,
    waypoints: [
      { target: "living", label: "Living Room", normX: -0.22, normY: 0.03, arrowDeg: 0 },
      { target: "kitchen", label: "Kitchen & Dining", normX: 0.01, normY: 0.22, arrowDeg: 0 },
      { target: "master", label: "Master Suite", normX: 0.29, normY: 0.02, arrowDeg: 0 },
      { target: "balcony", label: "Balcony Study", normX: 0.14, normY: -0.22, arrowDeg: 0 },
    ],
  },
  living: {
    id: "living",
    title: "Living & Dining Lounge",
    shortLabel: "Living",
    imageSrc: "/images/rooms/living.webp",
    crop: FULL_CROP,
    aspect: ROOM_ASPECT,
    isInterior: true,
    mapX: 28,
    mapY: 48,
    mapHeadingDeg: 35,
    waypoints: [
      { target: "kitchen", label: "Kitchen & Pooja", normX: 0.07, normY: -0.15, arrowDeg: 0 },
      { target: "master", label: "Corridor Hall", normX: -0.06, normY: -0.19, arrowDeg: -35 },
    ],
  },
  kitchen: {
    id: "kitchen",
    title: "Modular Kitchen & Pooja",
    shortLabel: "Kitchen",
    imageSrc: "/images/rooms/kitchen.webp",
    crop: FULL_CROP,
    aspect: ROOM_ASPECT,
    isInterior: true,
    mapX: 49,
    mapY: 28,
    mapHeadingDeg: 95,
    waypoints: [
      { target: "living", label: "Living Lounge", normX: -0.16, normY: -0.19, arrowDeg: -85 },
      { target: "master", label: "Bedroom Corridor", normX: 0.34, normY: -0.17, arrowDeg: 75 },
    ],
  },
  master: {
    id: "master",
    title: "Master Bedroom Suite",
    shortLabel: "Master",
    imageSrc: "/images/rooms/master.webp",
    crop: FULL_CROP,
    aspect: ROOM_ASPECT,
    isInterior: true,
    mapX: 77,
    mapY: 48,
    mapHeadingDeg: 140,
    waypoints: [
      { target: "kitchen", label: "Back to Hall", normX: -0.14, normY: -0.15, arrowDeg: -75 },
      { target: "balcony", label: "Balcony Suite", normX: 0.32, normY: -0.21, arrowDeg: 70 },
    ],
  },
  balcony: {
    id: "balcony",
    title: "Terrace Study & Bedroom",
    shortLabel: "Balcony",
    imageSrc: "/images/rooms/balcony.webp",
    crop: FULL_CROP,
    aspect: ROOM_ASPECT,
    isInterior: true,
    mapX: 62,
    mapY: 74,
    mapHeadingDeg: 215,
    waypoints: [
      { target: "master", label: "Master Suite", normX: -0.12, normY: -0.18, arrowDeg: -90 },
      { target: "living", label: "Living Lounge", normX: 0.24, normY: -0.22, arrowDeg: 55 },
    ],
  },
};

export interface SampledSplatCloud {
  readonly count: number;
  readonly positions: Float32Array;
  readonly colors: Float32Array;
  readonly scatter: Float32Array;
  readonly meta: Float32Array;
}

function hash1(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function buildSplatCloudFromImage(
  img: HTMLImageElement,
  crop: CropRect,
  planeW: number,
  planeH: number,
  isInterior: boolean,
  cols = 220,
  rows = 140
): SampledSplatCloud {
  const canvas = document.createElement("canvas");
  canvas.width = cols;
  canvas.height = rows;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    return {
      count: 0,
      positions: new Float32Array(0),
      colors: new Float32Array(0),
      scatter: new Float32Array(0),
      meta: new Float32Array(0),
    };
  }

  const nw = img.naturalWidth || 1600;
  const nh = img.naturalHeight || 900;
  const sx = crop.u0 * nw;
  const sy = crop.v0 * nh;
  const sw = (crop.u1 - crop.u0) * nw;
  const sh = (crop.v1 - crop.v0) * nh;

  ctx.clearRect(0, 0, cols, rows);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cols, rows);
  const rgba = ctx.getImageData(0, 0, cols, rows).data;

  const maxTotal = cols * rows;
  const tmpPos = new Float32Array(maxTotal * 3);
  const tmpCol = new Float32Array(maxTotal * 3);
  const tmpScat = new Float32Array(maxTotal * 3);
  const tmpMeta = new Float32Array(maxTotal * 4);

  let count = 0;

  for (let r = 0; r < rows; r++) {
    const vNorm = (r + 0.5) / rows;
    for (let c = 0; c < cols; c++) {
      const uNorm = (c + 0.5) / cols;
      const idx = (r * cols + c) * 4;
      const alpha = rgba[idx + 3] / 255;

      const nSeed = r * 1009 + c * 97 + 13;
      const rnd1 = hash1(nSeed);
      const rnd2 = hash1(nSeed + 17.3);
      const rnd3 = hash1(nSeed + 43.7);
      const rnd4 = hash1(nSeed + 91.1);

      if (!isInterior && alpha <= 0.3) continue;
      // Slightly soften sampling density at extreme interior outer borders for infinity-pool melt
      if (isInterior && (uNorm < 0.015 || uNorm > 0.985 || vNorm < 0.02 || vNorm > 0.98) && rnd1 < 0.55) {
        continue;
      }

      const xTarget = (uNorm - 0.5) * planeW + (rnd2 - 0.5) * 0.01;
      const yTarget = (0.5 - vNorm) * planeH + (rnd3 - 0.5) * 0.01;

      const cr = rgba[idx] / 255;
      const cg = rgba[idx + 1] / 255;
      const cb = rgba[idx + 2] / 255;
      const lum = cr * 0.2126 + cg * 0.7152 + cb * 0.0722;

      // Interior rooms use perspective depth funnel (edges closer, far doorway deeper in -Z!)
      const edgeDist = Math.hypot((uNorm - 0.5) * 1.4, vNorm - 0.5);
      const zTarget = isInterior
        ? -0.35 + edgeDist * 0.62 + lum * 0.14 + (rnd4 - 0.5) * 0.04
        : 0.02 + lum * 0.24 + (rnd4 - 0.5) * 0.035;

      const theta = rnd1 * Math.PI * 2;
      const phi = (rnd2 - 0.5) * Math.PI * 0.92;
      const radialShell = 0.48 + Math.pow(rnd3, 0.72) * 2.55;
      const sxOff = Math.cos(theta) * Math.cos(phi) * radialShell * 1.65 - xTarget * 0.15;
      const syOff = Math.sin(phi) * radialShell * 0.85 - yTarget * 0.1;
      const szOff = Math.sin(theta) * Math.cos(phi) * radialShell * 1.05;

      const p3 = count * 3;
      tmpPos[p3] = xTarget;
      tmpPos[p3 + 1] = yTarget;
      tmpPos[p3 + 2] = zTarget;

      const boost = 1.12;
      tmpCol[p3] = Math.min(1, cr * boost);
      tmpCol[p3 + 1] = Math.min(1, cg * boost);
      tmpCol[p3 + 2] = Math.min(1, cb * boost);

      tmpScat[p3] = sxOff;
      tmpScat[p3 + 1] = syOff;
      tmpScat[p3 + 2] = szOff;

      const distFromCore = Math.hypot(
        xTarget / Math.max(0.5, planeW * 0.5),
        yTarget / Math.max(0.5, planeH * 0.5)
      );
      const waveDelay = Math.min(1, Math.max(0, distFromCore * 0.55 + rnd4 * 0.28));

      const m4 = count * 4;
      tmpMeta[m4] = rnd1 * Math.PI * 2;
      tmpMeta[m4 + 1] = waveDelay;
      tmpMeta[m4 + 2] = 0.65 + rnd2 * 0.75;
      tmpMeta[m4 + 3] = 1.0;

      count += 1;
    }
  }

  return {
    count,
    positions: tmpPos.slice(0, count * 3),
    colors: tmpCol.slice(0, count * 3),
    scatter: tmpScat.slice(0, count * 3),
    meta: tmpMeta.slice(0, count * 4),
  };
}

export const SPLAT_VS = /* glsl */ `
  attribute vec3 aColor;
  attribute vec3 aScatter;
  attribute vec4 aMeta;

  uniform float uTime;
  uniform float uBuild;
  uniform float uPointScale;
  uniform vec3 uPtr3D;
  uniform float uPtrActive;
  uniform vec2 uPtrVel;
  uniform vec3 uShockPos;
  uniform float uShockAge;
  uniform float uWarpBurst;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vEnergy;

  void main() {
    float phase = aMeta.x;
    float waveDelay = aMeta.y;
    float sizeScale = aMeta.z;

    float rawT = clamp((uBuild * 1.38 - waveDelay * 0.42) / 0.78, 0.0, 1.0);
    float buildT = 1.0 - pow(1.0 - rawT, 3.0);

    float swirlAngle = (1.0 - buildT) * (0.28 * sin(uTime * 0.42 + phase) + 0.16);
    float cs = cos(swirlAngle);
    float sn = sin(swirlAngle);
    vec3 driftedScatter = vec3(
      aScatter.x * cs - aScatter.z * sn,
      aScatter.y + sin(uTime * 0.75 + phase) * 0.065 * (1.0 - buildT * 0.75),
      aScatter.x * sn + aScatter.z * cs
    );

    float flightArc = sin(buildT * 3.14159265) * 0.22;
    vec3 pos = mix(position + driftedScatter, position, buildT);
    pos.z += flightArc + uWarpBurst * (1.0 - buildT) * 1.15;

    float ptrEnergy = 0.0;
    if (uPtrActive > 0.01) {
      vec2 toPtr = pos.xy - uPtr3D.xy;
      float dPtr = length(toPtr);
      float push = exp(-dPtr * dPtr * 3.2) * uPtrActive;
      vec2 pushDir = normalize(toPtr + vec2(0.0001));
      float velMag = clamp(length(uPtrVel) * 14.0, 0.25, 1.6);
      pos.xy += pushDir * push * 0.22 * velMag + uPtrVel * push * 2.0;
      pos.z += push * 0.34;
      ptrEnergy = push;
    }

    float shockEnergy = 0.0;
    if (uShockAge >= 0.0 && uShockAge < 1.35) {
      vec2 toShock = pos.xy - uShockPos.xy;
      float ds = length(toShock);
      float ringR = uShockAge * 2.6;
      float ring = exp(-pow((ds - ringR) * 3.6, 2.0)) * (1.0 - uShockAge / 1.35);
      vec2 sDir = normalize(toShock + vec2(0.0001));
      pos.xy += sDir * ring * 0.26;
      pos.z += ring * 0.42;
      shockEnergy = ring;
    }

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float totalEnergy = clamp(ptrEnergy + shockEnergy, 0.0, 1.0);
    float splatRadius = mix(5.2, 2.6, buildT) * sizeScale * (1.0 + totalEnergy * 1.4);
    gl_PointSize = clamp((splatRadius * uPointScale) / max(0.8, -mvPos.z), 1.6, 15.0);

    vec3 cobalt = vec3(0.102, 0.28, 1.0);
    vec3 cyanIce = vec3(0.369, 0.902, 0.949);
    vec3 energyTint = mix(cobalt, cyanIce, 0.5 + 0.5 * sin(phase + uTime * 2.0));
    vColor = mix(aColor, energyTint, totalEnergy * 0.48);

    float solidCrossfade = smoothstep(0.68, 0.96, buildT);
    float baseAlpha = mix(0.92, 0.0, solidCrossfade);
    vAlpha = clamp(max(baseAlpha, totalEnergy * 0.95), 0.0, 1.0);
    vEnergy = totalEnergy;
  }
`;

export const SPLAT_FS = /* glsl */ `
  precision highp float;

  uniform float uDarkInvert;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vEnergy;

  void main() {
    vec2 cxy = gl_PointCoord - 0.5;
    float r2 = dot(cxy, cxy) * 4.0;
    if (r2 > 1.0) discard;

    float gauss = exp(-r2 * 4.2) * (1.0 - r2);
    float core = exp(-r2 * 9.0) * 0.45;
    float alpha = clamp((gauss * 0.85 + core * 0.45) * vAlpha, 0.0, 1.0);
    if (alpha < 0.015) discard;

    vec3 col = pow(clamp(vColor, 0.0, 1.0), vec3(mix(1.0, 1.55, uDarkInvert)));
    gl_FragColor = vec4(col, alpha);
  }
`;

export const PLANE_VS = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vLocalPos;

  void main() {
    vUv = uv;
    vLocalPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const PLANE_FS = /* glsl */ `
  precision highp float;

  uniform sampler2D uHeroTex;
  uniform vec4 uCropBounds; // u0, u1, 1-v1, 1-v0
  uniform vec2 uPlaneSize;
  uniform float uIsInterior;
  uniform float uBuild;
  uniform vec3 uPtr3D;
  uniform float uPtrActive;
  uniform vec3 uShockPos;
  uniform float uShockAge;
  uniform float uDarkInvert;

  varying vec2 vUv;
  varying vec3 vLocalPos;

  void main() {
    vec2 imgUv = vec2(
      mix(uCropBounds.x, uCropBounds.y, vUv.x),
      mix(uCropBounds.z, uCropBounds.w, vUv.y)
    );
    vec4 tex = texture2D(uHeroTex, imgUv);
    if (tex.a < 0.02) discard;

    float distFromCore = length(vec2(
      vLocalPos.x / max(0.5, uPlaneSize.x * 0.5),
      vLocalPos.y / max(0.5, uPlaneSize.y * 0.5)
    ));
    float waveT = clamp((uBuild * 1.38 - distFromCore * 0.42) / 0.78, 0.0, 1.0);
    float solidReveal = smoothstep(0.58, 0.98, waveT);

    // Infinity-pool edge melt for wide interior room views (zero visible hard box border)
    float edgeFeather = 1.0;
    if (uIsInterior > 0.5) {
      float fx = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
      float fy = smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.88, vUv.y);
      edgeFeather = fx * fy;
    }

    float ptrPocket = 0.0;
    if (uPtrActive > 0.01) {
      float dPtr = length(vLocalPos.xy - uPtr3D.xy);
      ptrPocket = exp(-dPtr * dPtr * 5.2) * uPtrActive * 0.72;
    }
    float shockPocket = 0.0;
    if (uShockAge >= 0.0 && uShockAge < 1.35) {
      float ds = length(vLocalPos.xy - uShockPos.xy);
      float ringR = uShockAge * 2.6;
      shockPocket = exp(-pow((ds - ringR) * 4.2, 2.0)) * (1.0 - uShockAge / 1.35) * 0.8;
    }

    float finalAlpha = tex.a * solidReveal * edgeFeather * (1.0 - clamp(max(ptrPocket, shockPocket), 0.0, 0.88));
    if (finalAlpha < 0.01) discard;

    vec3 col = tex.rgb;
    float edgeHighlight = max(ptrPocket, shockPocket);
    vec3 cobalt = vec3(0.102, 0.28, 1.0);
    col = mix(col, mix(col, cobalt, 0.35), edgeHighlight * 0.32 * (1.0 - uDarkInvert * 0.35));

    gl_FragColor = vec4(col, finalAlpha);
  }
`;

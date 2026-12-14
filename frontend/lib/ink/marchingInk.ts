/**
 * Instant 0ms-on-click Marching Squares FBM Curl Ink-Bleed Generator initiated.
 * Pre-evaluates an 80x50 domain-warped FBM + ridged curl tendril scalar field
 * and caches 48 dense `clip-path: path(evenodd, ...)` keyframes silently on idle
 * so theme toggle clicks start immediately in native Chromium View Transitions.
 */

const GW = 80;
const GH = 50;
const FRAMES = 54;

function hash2(x: number, y: number, seedOffset: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seedOffset) * 43758.5453123;
  return n - Math.floor(n);
}

function vnoise(x: number, y: number, seedOffset: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seedOffset);
  const b = hash2(ix + 1, iy, seedOffset);
  const c = hash2(ix, iy + 1, seedOffset);
  const d = hash2(ix + 1, iy + 1, seedOffset);
  return (a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy) * 2 - 1;
}

function fbm3(x: number, y: number, seedOffset: number): number {
  let s = 0;
  let a = 0.5;
  for (let i = 0; i < 3; i++) {
    s += a * vnoise(x, y, seedOffset);
    const nx = x * 1.62 - y * 1.21 + 17.13;
    const ny = x * 1.21 + y * 1.62 + 11.47;
    x = nx;
    y = ny;
    a *= 0.5;
  }
  return s / 0.875;
}

const STEP_DI = [0, 1, 0, -1] as const;
const STEP_DJ = [-1, 0, 1, 0] as const;
const OPP_EDGE = [2, 3, 0, 1] as const;

const SEG_TABLE: readonly (readonly [number, number][])[] = [
  [],
  [[3, 0]],
  [[0, 1]],
  [[3, 1]],
  [[1, 2]],
  [[3, 0], [1, 2]],
  [[0, 2]],
  [[3, 2]],
  [[2, 3]],
  [[2, 0]],
  [[0, 1], [2, 3]],
  [[2, 1]],
  [[1, 3]],
  [[1, 0]],
  [[0, 3]],
  [],
];

const SADDLE_5_ALT: readonly [number, number][] = [[3, 2], [1, 0]];
const SADDLE_10_ALT: readonly [number, number][] = [[0, 3], [2, 1]];

function edgeCoord(
  i: number,
  j: number,
  edge: number,
  grid: Float32Array,
  xs: Float32Array,
  ys: Float32Array
): [number, number] {
  const idxTL = j * GW + i;
  const idxTR = idxTL + 1;
  const idxBL = idxTL + GW;
  const idxBR = idxBL + 1;

  if (edge === 0) {
    const a = grid[idxTL];
    const b = grid[idxTR];
    const t = Math.abs(b - a) < 1e-5 ? 0.5 : -a / (b - a);
    return [xs[i] + (xs[i + 1] - xs[i]) * Math.max(0, Math.min(1, t)), ys[j]];
  }
  if (edge === 1) {
    const a = grid[idxTR];
    const b = grid[idxBR];
    const t = Math.abs(b - a) < 1e-5 ? 0.5 : -a / (b - a);
    return [xs[i + 1], ys[j] + (ys[j + 1] - ys[j]) * Math.max(0, Math.min(1, t))];
  }
  if (edge === 2) {
    const a = grid[idxBL];
    const b = grid[idxBR];
    const t = Math.abs(b - a) < 1e-5 ? 0.5 : -a / (b - a);
    return [xs[i] + (xs[i + 1] - xs[i]) * Math.max(0, Math.min(1, t)), ys[j + 1]];
  }
  const a = grid[idxTL];
  const b = grid[idxBL];
  const t = Math.abs(b - a) < 1e-5 ? 0.5 : -a / (b - a);
  return [xs[i], ys[j] + (ys[j + 1] - ys[j]) * Math.max(0, Math.min(1, t))];
}

function easeInkSweep(t: number): number {
  return 1 - Math.pow(1 - t, 1.85);
}

export function generateInkBleedKeyframes(
  originX: number,
  originY: number,
  vw: number,
  vh: number,
  seed = 17.3
): Keyframe[] {
  const pad = 44;
  const xs = new Float32Array(GW);
  const ys = new Float32Array(GH);
  for (let i = 0; i < GW; i++) {
    xs[i] = -pad + (i / (GW - 1)) * (vw + pad * 2);
  }
  for (let j = 0; j < GH; j++) {
    ys[j] = -pad + (j / (GH - 1)) * (vh + pad * 2);
  }

  const N = GW * GH;
  const distField = new Float32Array(N);
  const reachField = new Float32Array(N);
  const tendrilField = new Float32Array(N);
  const speckleField = new Float32Array(N);

  const ref = Math.max(vw, vh, 1);
  const maxDist =
    Math.hypot(Math.max(originX, vw - originX), Math.max(originY, vh - originY)) +
    pad * 1.4;

  for (let j = 1; j < GH - 1; j++) {
    const ry = ys[j] - originY;
    const rowBase = j * GW;
    for (let i = 1; i < GW - 1; i++) {
      const rx = xs[i] - originX;
      const d = Math.hypot(rx, ry);
      const idx = rowBase + i;
      distField[idx] = d;

      const nx = (rx / ref) * 2.4;
      const ny = (ry / ref) * 2.4;

      const wx = fbm3(nx, ny, seed);
      const wy = fbm3(nx + 5.2, ny + 1.3, seed + 3.1);
      const blob = fbm3(nx + 2.2 * wx, ny + 2.2 * wy, seed + 7.7);

      const invD = 1 / Math.max(d, 20);
      const ux = rx * invD;
      const uy = ry * invD;
      const lobes = vnoise(ux * 1.4 + seed * 0.2, uy * 1.4 + seed * 0.2, seed + 1.9);

      const ridgeNoise = fbm3(
        ux * 2.2 + (d / ref) * 2.4 + 1.15 * wx,
        uy * 2.2 - (d / ref) * 1.9 + 1.15 * wy,
        seed + 13.7
      );
      const tendrilGate = Math.max(
        0,
        Math.min(1, fbm3(ux * 1.6, uy * 1.6, seed + 21.1) * 1.3 + 0.45)
      );
      const ridgeStrength = Math.max(0, 1 - Math.abs(ridgeNoise) * 3.1) * tendrilGate;

      reachField[idx] = Math.max(0.56, Math.min(1.44, 1.0 + 0.28 * lobes + 0.30 * blob));
      tendrilField[idx] = ridgeStrength * 0.34;
      speckleField[idx] = vnoise(xs[i] * 0.048, ys[j] * 0.048, seed + 31.3) * 18;
    }
  }

  const grid = new Float32Array(N);
  const CELL_W = GW - 1;
  const CELL_H = GH - 1;
  const visited = new Uint8Array(CELL_W * CELL_H * 4);
  const keyframes: Keyframe[] = [];

  const invW = 100 / Math.max(vw, 1);
  const invH = 100 / Math.max(vh, 1);

  for (let f = 0; f < FRAMES; f++) {
    const linear = f / (FRAMES - 1);
    if (f === FRAMES - 1) {
      keyframes.push({
        clipPath: "polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)",
        easing: "steps(1, end)",
      });
      continue;
    }

    const eased = easeInkSweep(linear);
    const R = Math.max(22, eased * maxDist * 0.78);
    const ramp = Math.max(0, (linear - 0.56) / 0.44);
    const cleanup =
      ramp * ramp * maxDist * 0.65 +
      Math.max(0, (linear - 0.94) / 0.06) * maxDist;

    grid.fill(-1e6);
    for (let j = 1; j < GH - 1; j++) {
      const rowBase = j * GW;
      for (let i = 1; i < GW - 1; i++) {
        const idx = rowBase + i;
        const reach = reachField[idx] + tendrilField[idx] * Math.sin(linear * Math.PI);
        grid[idx] = R * reach + cleanup + speckleField[idx] - distField[idx];
      }
    }

    visited.fill(0);
    let bestPoly: string[] | null = null;

    const getCellSegs = (ci: number, cj: number): readonly [number, number][] => {
      const idxTL = cj * GW + ci;
      const idxTR = idxTL + 1;
      const idxBL = idxTL + GW;
      const idxBR = idxBL + 1;
      const mask =
        (grid[idxTL] > 0 ? 1 : 0) |
        (grid[idxTR] > 0 ? 2 : 0) |
        (grid[idxBR] > 0 ? 4 : 0) |
        (grid[idxBL] > 0 ? 8 : 0);

      if (mask === 5) {
        const center =
          0.25 * (grid[idxTL] + grid[idxTR] + grid[idxBR] + grid[idxBL]);
        return center > 0 ? SADDLE_5_ALT : SEG_TABLE[5];
      }
      if (mask === 10) {
        const center =
          0.25 * (grid[idxTL] + grid[idxTR] + grid[idxBR] + grid[idxBL]);
        return center > 0 ? SADDLE_10_ALT : SEG_TABLE[10];
      }
      return SEG_TABLE[mask];
    };

    for (let startJ = 0; startJ < CELL_H; startJ++) {
      for (let startI = 0; startI < CELL_W; startI++) {
        const segs = getCellSegs(startI, startJ);
        for (let sIdx = 0; sIdx < segs.length; sIdx++) {
          const [startEntry] = segs[sIdx];
          const vKeyStart = (startJ * CELL_W + startI) * 4 + startEntry;
          if (visited[vKeyStart]) continue;

          let ci = startI;
          let cj = startJ;
          let entry = startEntry;
          const pts: string[] = [];
          let guard = 0;

          while (guard++ < 3500) {
            const vKey = (cj * CELL_W + ci) * 4 + entry;
            if (visited[vKey]) break;
            visited[vKey] = 1;

            const cellSegs = getCellSegs(ci, cj);
            let exit = -1;
            for (let k = 0; k < cellSegs.length; k++) {
              if (cellSegs[k][0] === entry) {
                exit = cellSegs[k][1];
                break;
              }
            }
            if (exit < 0) break;

            const [px, py] = edgeCoord(ci, cj, exit, grid, xs, ys);
            const pctX = Math.max(-4, Math.min(104, px * invW)).toFixed(2);
            const pctY = Math.max(-4, Math.min(104, py * invH)).toFixed(2);
            pts.push(`${pctX}% ${pctY}%`);

            const ni = ci + STEP_DI[exit];
            const nj = cj + STEP_DJ[exit];
            if (ni < 0 || ni >= CELL_W || nj < 0 || nj >= CELL_H) break;
            ci = ni;
            cj = nj;
            entry = OPP_EDGE[exit];
          }

          if (pts.length >= 3 && (!bestPoly || pts.length > bestPoly.length)) {
            bestPoly = pts;
          }
        }
      }
    }

    const oxPct = Math.max(0, Math.min(100, originX * invW)).toFixed(2);
    const oyPct = Math.max(0, Math.min(100, originY * invH)).toFixed(2);
    keyframes.push({
      clipPath: bestPoly
        ? `polygon(${bestPoly.join(", ")})`
        : `polygon(${oxPct}% ${oyPct}%, ${(originX * invW + 1).toFixed(2)}% ${oyPct}%, ${oxPct}% ${(originY * invH + 1).toFixed(2)}%)`,
      easing: "steps(1, end)",
    });
  }

  return keyframes;
}

interface CachedSweep {
  readonly vw: number;
  readonly vh: number;
  readonly ox: number;
  readonly oy: number;
  readonly toInverted: Keyframe[];
  readonly toLight: Keyframe[];
}

let cached: CachedSweep | null = null;

export function warmInkKeyframes(ox: number, oy: number, vw: number, vh: number): void {
  if (
    cached &&
    cached.vw === vw &&
    cached.vh === vh &&
    Math.abs(cached.ox - ox) < 24 &&
    Math.abs(cached.oy - oy) < 24
  ) {
    return;
  }
  cached = {
    vw,
    vh,
    ox,
    oy,
    toInverted: generateInkBleedKeyframes(ox, oy, vw, vh, 17.3),
    toLight: generateInkBleedKeyframes(ox, oy, vw, vh, 41.9),
  };
}

export function getOrBuildInkKeyframes(
  ox: number,
  oy: number,
  vw: number,
  vh: number,
  inverted: boolean
): Keyframe[] {
  if (
    cached &&
    cached.vw === vw &&
    cached.vh === vh &&
    Math.abs(cached.ox - ox) < 32 &&
    Math.abs(cached.oy - oy) < 32
  ) {
    return inverted ? cached.toInverted : cached.toLight;
  }
  return generateInkBleedKeyframes(ox, oy, vw, vh, inverted ? 17.3 : 41.9);
}

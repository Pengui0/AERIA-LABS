import { clamp01 } from "@/lib/sequence";

// Runtime glyph atlas ordered by visual density + geometric architectural strokes
export const ATLAS_GLYPHS = [
  " ",
  ".",
  ":",
  "-",
  "|",
  "/",
  "\\",
  "=",
  "+",
  "*",
  "#",
  "%",
  "@",
] as const;

// Padded to Power-Of-Two (16 * 128 = 2048x128) so WebGL 1 generates full trilinear mipmaps
export const ATLAS_SLOTS = 16;

export const MASK_W = 128;
export const MASK_H = 72;
export const PHYS_W = 64;
export const PHYS_H = 36;

export const FULLSCREEN_QUAD_VS = /* glsl */ `
  attribute vec2 aPos;
  varying vec2 vUv;
  void main() {
    vUv = aPos * 0.5 + 0.5;
    gl_Position = vec4(aPos, 0.0, 1.0);
  }
`;

export function compileWebglShader(
  gl: WebGLRenderingContext,
  type: number,
  src: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function createGlyphAtlasCanvas(): HTMLCanvasElement {
  const cell = 128;
  const count = ATLAS_GLYPHS.length;
  const canvas = document.createElement("canvas");
  canvas.width = cell * ATLAS_SLOTS;
  canvas.height = cell;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#FFFFFF";
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.font = '700 84px "Cascadia Mono", Consolas, ui-monospace, monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (let i = 0; i < count; i++) {
      const ch = ATLAS_GLYPHS[i];
      const cx = i * cell + cell * 0.5;
      const cy = cell * 0.5;
      const strokeW = 10.5;
      ctx.lineWidth = strokeW;

      // Crisp geometric strokes for core architectural symbols; font fallback for rich symbols
      if (ch === " ") {
        continue;
      } else if (ch === ".") {
        ctx.beginPath();
        ctx.arc(cx, cy + 16, 7.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (ch === ":") {
        ctx.beginPath();
        ctx.arc(cx, cy - 18, 7, 0, Math.PI * 2);
        ctx.arc(cx, cy + 18, 7, 0, Math.PI * 2);
        ctx.fill();
      } else if (ch === "-") {
        ctx.beginPath();
        ctx.moveTo(cx - 28, cy);
        ctx.lineTo(cx + 28, cy);
        ctx.stroke();
      } else if (ch === "|") {
        ctx.beginPath();
        ctx.moveTo(cx, cy - 36);
        ctx.lineTo(cx, cy + 36);
        ctx.stroke();
      } else if (ch === "/") {
        ctx.beginPath();
        ctx.moveTo(cx - 26, cy + 34);
        ctx.lineTo(cx + 26, cy - 34);
        ctx.stroke();
      } else if (ch === "\\") {
        ctx.beginPath();
        ctx.moveTo(cx - 26, cy - 34);
        ctx.lineTo(cx + 26, cy + 34);
        ctx.stroke();
      } else if (ch === "=") {
        ctx.beginPath();
        ctx.moveTo(cx - 28, cy - 13);
        ctx.lineTo(cx + 28, cy - 13);
        ctx.moveTo(cx - 28, cy + 13);
        ctx.lineTo(cx + 28, cy + 13);
        ctx.stroke();
      } else if (ch === "+") {
        ctx.beginPath();
        ctx.moveTo(cx - 28, cy);
        ctx.lineTo(cx + 28, cy);
        ctx.moveTo(cx, cy - 28);
        ctx.lineTo(cx, cy + 28);
        ctx.stroke();
      } else {
        ctx.fillText(ch, cx, cy + 3);
      }
    }
  }
  return canvas;
}

export function createMipmappedAtlasTexture(
  gl: WebGLRenderingContext,
  canvas: HTMLCanvasElement
): WebGLTexture | null {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);
  return tex;
}

export function createLinearTexture(gl: WebGLRenderingContext): WebGLTexture | null {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return tex;
}

export interface PointerFieldState {
  u: number;
  v: number;
  prevU: number;
  prevV: number;
  vx: number;
  vy: number;
  active: number;
  dirty: boolean;
}

export function updateMaskTexture(
  gl: WebGLRenderingContext,
  tex: WebGLTexture | null,
  maskData: Float32Array,
  maskBytes: Uint8Array,
  ptr: PointerFieldState,
  dt: number
): boolean {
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
          v = clamp01(v + Math.exp(-d2 * invR2 * 1.4) * stampBoost);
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

  gl.bindTexture(gl.TEXTURE_2D, tex);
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
  return maxMask > 0.003;
}

export interface PhysicsGridBuffers {
  dispX: Float32Array;
  dispY: Float32Array;
  velX: Float32Array;
  velY: Float32Array;
  bytes: Uint8Array;
}

export function createPhysicsGridBuffers(): PhysicsGridBuffers {
  const len = PHYS_W * PHYS_H;
  const bytes = new Uint8Array(len * 4);
  for (let i = 0; i < bytes.length; i += 4) {
    bytes[i] = 128;
    bytes[i + 1] = 128;
    bytes[i + 2] = 0;
    bytes[i + 3] = 255;
  }
  return {
    dispX: new Float32Array(len),
    dispY: new Float32Array(len),
    velX: new Float32Array(len),
    velY: new Float32Array(len),
    bytes,
  };
}

/** Stamps a radial spring velocity pulse into the 64x36 physics grid. */
export function injectPhysicsImpulse(
  buf: PhysicsGridBuffers,
  normU: number,
  normV: number,
  strength = 1.25
): void {
  const pxGrid = normU * PHYS_W;
  const pyGrid = normV * PHYS_H;
  const radius = 12;
  const r2Max = radius * radius;
  for (let y = 0; y < PHYS_H; y++) {
    const dy = y - pyGrid;
    const rowBase = y * PHYS_W;
    for (let x = 0; x < PHYS_W; x++) {
      const dx = x - pxGrid;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r2Max) continue;
      const falloff = Math.exp(-d2 / (r2Max * 0.28));
      const len = Math.sqrt(d2) || 1;
      const idx = rowBase + x;
      buf.velX[idx] += (dx / len) * 6.5 * strength * falloff;
      buf.velY[idx] += (dy / len) * 6.5 * strength * falloff;
    }
  }
}

export function updatePhysicsTexture(
  gl: WebGLRenderingContext,
  tex: WebGLTexture | null,
  buf: PhysicsGridBuffers,
  ptr: PointerFieldState,
  dt: number
): boolean {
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
      let dxVal = buf.dispX[idx];
      let dyVal = buf.dispY[idx];
      let vxVal = buf.velX[idx];
      let vyVal = buf.velY[idx];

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

      buf.dispX[idx] = dxVal;
      buf.dispY[idx] = dyVal;
      buf.velX[idx] = vxVal;
      buf.velY[idx] = vyVal;

      const bi = idx * 4;
      buf.bytes[bi] = Math.round((dxVal * 0.5 + 0.5) * 255);
      buf.bytes[bi + 1] = Math.round((dyVal * 0.5 + 0.5) * 255);
    }
  }

  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texSubImage2D(
    gl.TEXTURE_2D,
    0,
    0,
    0,
    PHYS_W,
    PHYS_H,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    buf.bytes
  );
  return maxPhys > 0.001;
}

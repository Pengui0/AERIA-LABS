export interface SequenceClip {
  readonly id: string;
  readonly label: string;
  readonly frames: number;
  readonly ext: "webp" | "jpg" | "png";
  readonly pathPrefix?: string;
  readonly filePrefix?: string;
}

export const SEQUENCES = {
  apartment: {
    id: "apartment",
    label: "Apartment Layers (Demo)",
    frames: 30,
    ext: "webp",
    pathPrefix: "/frames",
    filePrefix: "frame_",
  },
  scan: {
    id: "scan",
    label: "01 Scan Walkthrough",
    frames: 60,
    ext: "webp",
  },
  layout: {
    id: "layout",
    label: "02 Furniture Layout",
    frames: 60,
    ext: "webp",
  },
  check: {
    id: "check",
    label: "03 Clearance & Vastu",
    frames: 60,
    ext: "webp",
  },
} as const satisfies Record<string, SequenceClip>;

export type SequenceClipId = keyof typeof SEQUENCES;

export function getClipFrameUrl(clip: SequenceClip, index: number): string {
  const maxIdx = Math.max(1, clip.frames) - 1;
  const clamped = Math.max(0, Math.min(maxIdx, Math.round(index)));
  const num = String(clamped + 1).padStart(3, "0");
  const dir = clip.pathPrefix ?? `/seq/${clip.id}`;
  const prefix = clip.filePrefix ?? "f_";
  return `${dir}/${prefix}${num}.${clip.ext}`;
}

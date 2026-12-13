import { create } from "zustand";
import catalogData from "@/data/catalog.json";

export type PointMm = [number, number];
export type IssueSeverity = "error" | "warn" | "info";
export type CompassDirection = "N" | "NE" | "E" | "SE" | "S" | "SW" | "W" | "NW";

export interface CatalogItem {
  readonly sku: string;
  readonly name: string;
  readonly width_mm: number;
  readonly depth_mm: number;
  readonly height_mm: number;
  readonly price_inr: number;
  readonly tag: string;
}

export interface PlacedFurniture extends CatalogItem {
  readonly id: string;
  readonly x_mm: number;
  readonly y_mm: number;
  readonly rotation_deg: 0 | 90 | 180 | 270;
}

export interface WallPayload {
  readonly start: PointMm;
  readonly end: PointMm;
  readonly thickness_mm: number;
}

export interface OpeningPayload {
  readonly kind: "door" | "window";
  readonly wall_index: number;
  readonly offset_mm: number;
  readonly width_mm: number;
  readonly swing_radius_mm: number;
  readonly swing_inward: boolean;
}

export interface FurniturePayload {
  readonly sku: string;
  readonly name: string;
  readonly width_mm: number;
  readonly depth_mm: number;
  readonly height_mm: number;
  readonly price_inr: number;
  readonly x_mm: number;
  readonly y_mm: number;
  readonly rotation_deg: number;
  readonly tag: string;
}

export interface RoomPayload {
  readonly name: string;
  readonly kind: string;
  readonly corners: PointMm[];
  readonly walls: WallPayload[];
  readonly openings: OpeningPayload[];
  readonly furniture: FurniturePayload[];
  readonly north_deg: number;
}

export interface RuleIssue {
  readonly severity: IssueSeverity;
  readonly code: string;
  readonly message: string;
}

export interface BoqLine {
  readonly sku: string;
  readonly name: string;
  readonly qty: number;
  readonly unit_inr: number;
  readonly total_inr: number;
}

export interface BoqSummary {
  readonly lines: BoqLine[];
  readonly grand_total_inr: number;
}

export const CATALOG: readonly CatalogItem[] = catalogData;

const MIN_ROOM_MM = 1800;
const MAX_ROOM_MM = 15000;
const MIN_HEIGHT_MM = 2200;
const MAX_HEIGHT_MM = 4500;
const DEFAULT_WALL_THICKNESS_MM = 115;
const DOOR_WIDTH_MM = 900;
const DOOR_RIGHT_MARGIN_MM = 200;
const MIN_WALKWAY_MM = 750;

const COMPASS_DIRS: readonly CompassDirection[] = [
  "N",
  "NE",
  "E",
  "SE",
  "S",
  "SW",
  "W",
  "NW",
];

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

function effectiveFootprint(item: PlacedFurniture): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
} {
  const rotated = item.rotation_deg === 90 || item.rotation_deg === 270;
  const halfW = (rotated ? item.depth_mm : item.width_mm) / 2;
  const halfD = (rotated ? item.width_mm : item.depth_mm) / 2;
  return {
    minX: item.x_mm - halfW,
    maxX: item.x_mm + halfW,
    minY: item.y_mm - halfD,
    maxY: item.y_mm + halfD,
  };
}

function doorOffsetForWidth(roomWidthMm: number): number {
  return Math.max(0, roomWidthMm - DOOR_WIDTH_MM - DOOR_RIGHT_MARGIN_MM);
}

function directionOf(
  roomWidthMm: number,
  roomDepthMm: number,
  northDeg: number,
  xMm: number,
  yMm: number
): CompassDirection {
  const cx = roomWidthMm / 2;
  const cy = roomDepthMm / 2;
  const rawBearing = (Math.atan2(xMm - cx, yMm - cy) * 180) / Math.PI;
  const bearing = (((rawBearing - northDeg) % 360) + 360) % 360;
  const index = Math.floor(((bearing + 22.5) % 360) / 45);
  return COMPASS_DIRS[index];
}

export function runMockRules(
  roomName: string,
  widthMm: number,
  depthMm: number,
  northDeg: number,
  furniture: readonly PlacedFurniture[]
): RuleIssue[] {
  const issues: RuleIssue[] = [];
  const doorOffset = doorOffsetForWidth(widthMm);

  for (const item of furniture) {
    const box = effectiveFootprint(item);
    if (
      box.minX < -1 ||
      box.maxX > widthMm + 1 ||
      box.minY < -1 ||
      box.maxY > depthMm + 1
    ) {
      issues.push({
        severity: "error",
        code: "OUT_OF_ROOM",
        message: `${item.name} does not fit inside ${roomName}`,
      });
    }
  }

  for (let i = 0; i < furniture.length; i++) {
    const a = furniture[i];
    const boxA = effectiveFootprint(a);
    for (let j = i + 1; j < furniture.length; j++) {
      const b = furniture[j];
      const boxB = effectiveFootprint(b);
      const overlapX = Math.max(
        0,
        Math.min(boxA.maxX, boxB.maxX) - Math.max(boxA.minX, boxB.minX)
      );
      const overlapY = Math.max(
        0,
        Math.min(boxA.maxY, boxB.maxY) - Math.max(boxA.minY, boxB.minY)
      );
      if (overlapX * overlapY > 1) {
        issues.push({
          severity: "error",
          code: "OVERLAP",
          message: `${a.name} overlaps ${b.name}`,
        });
      }
    }
  }

  // Door swing clearance around hinge (doorOffset, 0) with radius 900 mm
  for (const item of furniture) {
    const box = effectiveFootprint(item);
    const closestX = Math.max(box.minX, Math.min(doorOffset, box.maxX));
    const closestY = Math.max(box.minY, Math.min(0, box.maxY));
    const dist = Math.hypot(closestX - doorOffset, closestY);
    if (dist < DOOR_WIDTH_MM) {
      issues.push({
        severity: "error",
        code: "DOOR_BLOCKED",
        message: `${item.name} blocks door swing`,
      });
    }
  }

  // Approximate ergonomic walkway clearance between furniture pairs (< 750 mm)
  for (let i = 0; i < furniture.length; i++) {
    const a = furniture[i];
    const boxA = effectiveFootprint(a);
    for (let j = i + 1; j < furniture.length; j++) {
      const b = furniture[j];
      const boxB = effectiveFootprint(b);
      const gapX = Math.max(boxA.minX - boxB.maxX, boxB.minX - boxA.maxX, 0);
      const gapY = Math.max(boxA.minY - boxB.maxY, boxB.minY - boxA.maxY, 0);
      const dist = Math.hypot(gapX, gapY);
      if (dist > 0 && dist < MIN_WALKWAY_MM) {
        issues.push({
          severity: "warn",
          code: "NARROW_GAP",
          message: `Passage between ${a.name} and ${b.name} is ${Math.round(dist)} mm (< ${MIN_WALKWAY_MM} mm)`,
        });
      }
    }
  }

  // Advisory Vastu rules matching scanplan-core/rules.py
  for (const item of furniture) {
    if (item.tag === "bed") {
      const dir = directionOf(widthMm, depthMm, northDeg, item.x_mm, item.y_mm);
      if (dir !== "SW" && dir !== "S" && dir !== "W") {
        issues.push({
          severity: "info",
          code: "VASTU",
          message: `${item.name} is in ${dir}. Bed head/placement preferred in SW. (advisory)`,
        });
      }
    } else if (item.tag === "stove") {
      const dir = directionOf(widthMm, depthMm, northDeg, item.x_mm, item.y_mm);
      if (dir !== "SE") {
        issues.push({
          severity: "info",
          code: "VASTU",
          message: `${item.name} is in ${dir}. Cooking stove is preferred in the South-East. (advisory)`,
        });
      }
    }
  }

  return issues;
}

export function buildBoq(furniture: readonly PlacedFurniture[]): BoqSummary {
  const counts = new Map<string, { item: PlacedFurniture; qty: number }>();
  for (const item of furniture) {
    const existing = counts.get(item.sku);
    if (existing) {
      existing.qty += 1;
    } else {
      counts.set(item.sku, { item, qty: 1 });
    }
  }

  const lines: BoqLine[] = Array.from(counts.values()).map(({ item, qty }) => ({
    sku: item.sku,
    name: item.name,
    qty,
    unit_inr: item.price_inr,
    total_inr: qty * item.price_inr,
  }));

  const grand_total_inr = lines.reduce((sum, line) => sum + line.total_inr, 0);
  return { lines, grand_total_inr };
}

export function buildRoomPayload(state: {
  roomName: string;
  roomKind: string;
  widthMm: number;
  depthMm: number;
  northDeg: number;
  furniture: readonly PlacedFurniture[];
}): RoomPayload {
  const corners: PointMm[] = [
    [0, 0],
    [state.widthMm, 0],
    [state.widthMm, state.depthMm],
    [0, state.depthMm],
  ];

  const walls: WallPayload[] = corners.map((corner, index) => ({
    start: corner,
    end: corners[(index + 1) % 4],
    thickness_mm: DEFAULT_WALL_THICKNESS_MM,
  }));

  const openings: OpeningPayload[] = [
    {
      kind: "door",
      wall_index: 0,
      offset_mm: doorOffsetForWidth(state.widthMm),
      width_mm: DOOR_WIDTH_MM,
      swing_radius_mm: DOOR_WIDTH_MM,
      swing_inward: true,
    },
  ];

  const furniture: FurniturePayload[] = state.furniture.map((item) => ({
    sku: item.sku,
    name: item.name,
    width_mm: item.width_mm,
    depth_mm: item.depth_mm,
    height_mm: item.height_mm,
    price_inr: item.price_inr,
    x_mm: item.x_mm,
    y_mm: item.y_mm,
    rotation_deg: item.rotation_deg,
    tag: item.tag,
  }));

  return {
    name: state.roomName,
    kind: state.roomKind,
    corners,
    walls,
    openings,
    furniture,
    north_deg: state.northDeg,
  };
}

const INITIAL_WIDTH_MM = 3600;
const INITIAL_DEPTH_MM = 4200;
const INITIAL_HEIGHT_MM = 2800;

const INITIAL_FURNITURE: PlacedFurniture[] = [
  {
    ...CATALOG[0],
    id: "item-1",
    x_mm: 1000,
    y_mm: 3000,
    rotation_deg: 0,
  },
  {
    ...CATALOG[1],
    id: "item-2",
    x_mm: 3250,
    y_mm: 2900,
    rotation_deg: 90,
  },
];

export interface StudioState {
  roomName: string;
  roomKind: string;
  widthMm: number;
  depthMm: number;
  heightMm: number;
  northDeg: number;
  furniture: PlacedFurniture[];
  selectedId: string | null;
  nextSeq: number;
  issues: RuleIssue[];
  issuesSource: "mock" | "backend";
  setRoomSize: (dims: {
    widthMm?: number;
    depthMm?: number;
    heightMm?: number;
  }) => void;
  setNorthDeg: (deg: number) => void;
  addFurniture: (item: CatalogItem) => void;
  selectFurniture: (id: string | null) => void;
  moveFurniture: (id: string, xMm: number, yMm: number) => void;
  rotateFurniture: (id: string) => void;
  removeFurniture: (id: string) => void;
  setBackendIssues: (issues: RuleIssue[]) => void;
  recomputeMockIssues: () => void;
}

export const useStudioStore = create<StudioState>((set, get) => ({
  roomName: "Bedroom 1",
  roomKind: "bedroom",
  widthMm: INITIAL_WIDTH_MM,
  depthMm: INITIAL_DEPTH_MM,
  heightMm: INITIAL_HEIGHT_MM,
  northDeg: 0,
  furniture: INITIAL_FURNITURE,
  selectedId: INITIAL_FURNITURE[0]?.id ?? null,
  nextSeq: 3,
  issues: runMockRules(
    "Bedroom 1",
    INITIAL_WIDTH_MM,
    INITIAL_DEPTH_MM,
    0,
    INITIAL_FURNITURE
  ),
  issuesSource: "mock",

  setRoomSize: (dims) => {
    set((state) => {
      const widthMm =
        dims.widthMm !== undefined
          ? clampInt(dims.widthMm, MIN_ROOM_MM, MAX_ROOM_MM)
          : state.widthMm;
      const depthMm =
        dims.depthMm !== undefined
          ? clampInt(dims.depthMm, MIN_ROOM_MM, MAX_ROOM_MM)
          : state.depthMm;
      const heightMm =
        dims.heightMm !== undefined
          ? clampInt(dims.heightMm, MIN_HEIGHT_MM, MAX_HEIGHT_MM)
          : state.heightMm;

      return {
        widthMm,
        depthMm,
        heightMm,
        issues: runMockRules(
          state.roomName,
          widthMm,
          depthMm,
          state.northDeg,
          state.furniture
        ),
        issuesSource: "mock",
      };
    });
  },

  setNorthDeg: (deg) => {
    const normalized = ((Math.round(deg) % 360) + 360) % 360;
    set((state) => ({
      northDeg: normalized,
      issues: runMockRules(
        state.roomName,
        state.widthMm,
        state.depthMm,
        normalized,
        state.furniture
      ),
      issuesSource: "mock",
    }));
  },

  addFurniture: (item) => {
    set((state) => {
      const id = `item-${state.nextSeq}`;
      const offsetStep = ((state.nextSeq - 1) % 4) * 200;
      const newItem: PlacedFurniture = {
        ...item,
        id,
        x_mm: clampInt(state.widthMm / 2 + offsetStep - 200, 0, state.widthMm),
        y_mm: clampInt(state.depthMm / 2 + offsetStep - 200, 0, state.depthMm),
        rotation_deg: 0,
      };
      const furniture = [...state.furniture, newItem];
      return {
        furniture,
        selectedId: id,
        nextSeq: state.nextSeq + 1,
        issues: runMockRules(
          state.roomName,
          state.widthMm,
          state.depthMm,
          state.northDeg,
          furniture
        ),
        issuesSource: "mock",
      };
    });
  },

  selectFurniture: (id) => set({ selectedId: id }),

  moveFurniture: (id, xMm, yMm) => {
    set((state) => {
      const nextX = Math.round(xMm);
      const nextY = Math.round(yMm);
      const furniture = state.furniture.map((item) =>
        item.id === id ? { ...item, x_mm: nextX, y_mm: nextY } : item
      );
      return {
        furniture,
        issues: runMockRules(
          state.roomName,
          state.widthMm,
          state.depthMm,
          state.northDeg,
          furniture
        ),
        issuesSource: "mock",
      };
    });
  },

  rotateFurniture: (id) => {
    set((state) => {
      const furniture = state.furniture.map((item) =>
        item.id === id
          ? {
              ...item,
              rotation_deg: (((item.rotation_deg + 90) % 360) as
                | 0
                | 90
                | 180
                | 270),
            }
          : item
      );
      return {
        furniture,
        issues: runMockRules(
          state.roomName,
          state.widthMm,
          state.depthMm,
          state.northDeg,
          furniture
        ),
        issuesSource: "mock",
      };
    });
  },

  removeFurniture: (id) => {
    set((state) => {
      const furniture = state.furniture.filter((item) => item.id !== id);
      const selectedId =
        state.selectedId === id ? (furniture[0]?.id ?? null) : state.selectedId;
      return {
        furniture,
        selectedId,
        issues: runMockRules(
          state.roomName,
          state.widthMm,
          state.depthMm,
          state.northDeg,
          furniture
        ),
        issuesSource: "mock",
      };
    });
  },

  setBackendIssues: (issues) => set({ issues, issuesSource: "backend" }),

  recomputeMockIssues: () => {
    const s = get();
    set({
      issues: runMockRules(
        s.roomName,
        s.widthMm,
        s.depthMm,
        s.northDeg,
        s.furniture
      ),
      issuesSource: "mock",
    });
  },
}));

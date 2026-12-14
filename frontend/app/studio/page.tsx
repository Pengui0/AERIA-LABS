"use client";

import { useMemo } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Canvas } from "@react-three/fiber";
import { Edges, OrbitControls } from "@react-three/drei";
import {
  ArrowLeft,
  CircleCheck,
  Info,
  Plus,
  RotateCw,
  Trash,
} from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { BRAND } from "@/lib/brand";
import {
  buildBoq,
  CATALOG,
  useStudioStore,
  type IssueSeverity,
  type PlacedFurniture,
} from "@/lib/studio-store";

const MM_TO_M = 0.001;
const mm = (valueMm: number): number => valueMm * MM_TO_M;

const WALL_THICKNESS_MM = 115;
const DOOR_WIDTH_MM = 900;
const DOOR_RIGHT_MARGIN_MM = 200;

const formatInr = new Intl.NumberFormat("en-IN");

function RoomViewportInner() {
  const widthMm = useStudioStore((s) => s.widthMm);
  const depthMm = useStudioStore((s) => s.depthMm);
  const heightMm = useStudioStore((s) => s.heightMm);
  const furniture = useStudioStore((s) => s.furniture);
  const selectedId = useStudioStore((s) => s.selectedId);
  const selectFurniture = useStudioStore((s) => s.selectFurniture);

  const roomW = mm(widthMm);
  const roomD = mm(depthMm);
  const wallH = mm(heightMm);
  const wallT = mm(WALL_THICKNESS_MM);

  const doorOffsetMm = Math.max(
    0,
    widthMm - DOOR_WIDTH_MM - DOOR_RIGHT_MARGIN_MM
  );
  const southLeftLenMm = doorOffsetMm + WALL_THICKNESS_MM;
  const southLeftCenterXMm = (doorOffsetMm - WALL_THICKNESS_MM) / 2;
  const southRightStartMm = doorOffsetMm + DOOR_WIDTH_MM;
  const southRightEndMm = widthMm + WALL_THICKNESS_MM;
  const southRightLenMm = Math.max(0, southRightEndMm - southRightStartMm);
  const southRightCenterXMm = (southRightStartMm + southRightEndMm) / 2;

  const toThreeX = (xMm: number) => mm(xMm - widthMm / 2);
  const toThreeZ = (yMm: number) => mm(depthMm / 2 - yMm);

  return (
    <Canvas
      dpr={[1, 2]}
      camera={{ fov: 42, near: 0.1, far: 60, position: [4.6, 5.2, 5.6] }}
      onPointerMissed={() => selectFurniture(null)}
    >
      <color attach="background" args={["#09090b"]} />
      <ambientLight intensity={0.48} />
      <hemisphereLight args={["#f4f4f6", "#18181d", 0.45]} />
      <directionalLight position={[5, 9, 6]} intensity={0.95} color="#fff7ed" />
      <directionalLight position={[-5, 5, -5]} intensity={0.35} color="#a1a1aa" />

      {/* Floor plane */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <planeGeometry args={[roomW, roomD]} />
        <meshStandardMaterial color="#141418" roughness={0.9} metalness={0.05} />
        <Edges color="#272730" />
      </mesh>

      {/* North wall (+y_mm = depthMm) */}
      <mesh position={[0, wallH / 2, -mm(depthMm / 2 + WALL_THICKNESS_MM / 2)]}>
        <boxGeometry
          args={[mm(widthMm + WALL_THICKNESS_MM * 2), wallH, wallT]}
        />
        <meshStandardMaterial color="#1d1d24" roughness={0.85} />
        <Edges color="#34343f" />
      </mesh>

      {/* West wall (x_mm = 0) */}
      <mesh position={[-mm(widthMm / 2 + WALL_THICKNESS_MM / 2), wallH / 2, 0]}>
        <boxGeometry args={[wallT, wallH, roomD]} />
        <meshStandardMaterial color="#1d1d24" roughness={0.85} />
        <Edges color="#34343f" />
      </mesh>

      {/* East wall (x_mm = widthMm) */}
      <mesh position={[mm(widthMm / 2 + WALL_THICKNESS_MM / 2), wallH / 2, 0]}>
        <boxGeometry args={[wallT, wallH, roomD]} />
        <meshStandardMaterial color="#1d1d24" roughness={0.85} />
        <Edges color="#34343f" />
      </mesh>

      {/* South wall (y_mm = 0) split around 900 mm door gap */}
      {southLeftLenMm > 0 && (
        <mesh
          position={[
            toThreeX(southLeftCenterXMm),
            wallH / 2,
            mm(depthMm / 2 + WALL_THICKNESS_MM / 2),
          ]}
        >
          <boxGeometry args={[mm(southLeftLenMm), wallH, wallT]} />
          <meshStandardMaterial color="#1d1d24" roughness={0.85} />
          <Edges color="#34343f" />
        </mesh>
      )}
      {southRightLenMm > 0 && (
        <mesh
          position={[
            toThreeX(southRightCenterXMm),
            wallH / 2,
            mm(depthMm / 2 + WALL_THICKNESS_MM / 2),
          ]}
        >
          <boxGeometry args={[mm(southRightLenMm), wallH, wallT]} />
          <meshStandardMaterial color="#1d1d24" roughness={0.85} />
          <Edges color="#34343f" />
        </mesh>
      )}

      {/* Subtle door swing clearance marker on floor */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[toThreeX(doorOffsetMm), 0.005, toThreeZ(0)]}
      >
        <ringGeometry args={[mm(DOOR_WIDTH_MM - 25), mm(DOOR_WIDTH_MM), 32, 1, 0, Math.PI / 2]} />
        <meshBasicMaterial color="#e09132" transparent opacity={0.55} />
      </mesh>

      {/* Placed furniture items */}
      {furniture.map((item) => {
        const isSelected = item.id === selectedId;
        const hM = mm(Math.max(item.height_mm, 400));
        return (
          <mesh
            key={item.id}
            position={[toThreeX(item.x_mm), hM / 2, toThreeZ(item.y_mm)]}
            rotation={[0, (item.rotation_deg * Math.PI) / 180, 0]}
            onClick={(event) => {
              event.stopPropagation();
              selectFurniture(item.id);
            }}
          >
            <boxGeometry
              args={[mm(item.width_mm), hM, mm(item.depth_mm)]}
            />
            <meshStandardMaterial
              color={isSelected ? "#2c2822" : "#25252e"}
              roughness={0.75}
            />
            <Edges color={isSelected ? "#e09132" : "#52525b"} />
          </mesh>
        );
      })}

      <OrbitControls
        makeDefault
        enableDamping
        dampingFactor={0.08}
        minDistance={2.2}
        maxDistance={20}
        maxPolarAngle={Math.PI / 2 - 0.04}
        target={[0, 0.5, 0]}
      />
    </Canvas>
  );
}

const StudioRoomViewport = dynamic(() => Promise.resolve(RoomViewportInner), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-background text-xs text-text-muted">
      Loading 3D studio...
    </div>
  ),
});

function severityBadgeClass(severity: IssueSeverity): string {
  if (severity === "error") {
    return "border-red-500/40 bg-red-500/10 text-red-300";
  }
  if (severity === "warn") {
    return "border-accent/40 bg-accent-muted text-accent";
  }
  return "border-border-strong bg-surface-elevated text-text-secondary";
}

function SelectedItemControls({
  item,
  onMove,
  onRotate,
  onRemove,
}: {
  item: PlacedFurniture;
  onMove: (id: string, xMm: number, yMm: number) => void;
  onRotate: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <div className="rounded-lg border border-border-strong bg-surface-elevated p-3.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-foreground">{item.name}</p>
          <p className="tabular-nums text-xs text-text-muted">
            {item.width_mm} × {item.depth_mm} {BRAND.unitLabel} ·{" "}
            {item.rotation_deg}°
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onRotate(item.id)}
            title="Rotate 90°"
            className="inline-flex h-8 w-8 items-center justify-center rounded border border-border-strong bg-surface text-text-secondary transition-colors hover:border-accent hover:text-accent"
          >
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onRemove(item.id)}
            title="Remove item"
            className="inline-flex h-8 w-8 items-center justify-center rounded border border-border-strong bg-surface text-text-secondary transition-colors hover:border-red-500/50 hover:text-red-300"
          >
            <Trash className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <label className="block">
          <span className="text-xs text-text-muted">
            X ({BRAND.unitLabel})
          </span>
          <input
            type="number"
            step={50}
            value={item.x_mm}
            onChange={(e) => {
              const next = Number.parseInt(e.target.value, 10);
              if (!Number.isNaN(next)) onMove(item.id, next, item.y_mm);
            }}
            className="tabular-nums mt-1 w-full rounded border border-border-subtle bg-surface px-2.5 py-1.5 text-sm text-foreground focus:border-accent focus:outline-none"
          />
        </label>

        <label className="block">
          <span className="text-xs text-text-muted">
            Y ({BRAND.unitLabel})
          </span>
          <input
            type="number"
            step={50}
            value={item.y_mm}
            onChange={(e) => {
              const next = Number.parseInt(e.target.value, 10);
              if (!Number.isNaN(next)) onMove(item.id, item.x_mm, next);
            }}
            className="tabular-nums mt-1 w-full rounded border border-border-subtle bg-surface px-2.5 py-1.5 text-sm text-foreground focus:border-accent focus:outline-none"
          />
        </label>
      </div>
    </div>
  );
}

export default function StudioPage() {
  const roomName = useStudioStore((s) => s.roomName);
  const widthMm = useStudioStore((s) => s.widthMm);
  const depthMm = useStudioStore((s) => s.depthMm);
  const heightMm = useStudioStore((s) => s.heightMm);
  const northDeg = useStudioStore((s) => s.northDeg);
  const furniture = useStudioStore((s) => s.furniture);
  const selectedId = useStudioStore((s) => s.selectedId);
  const issues = useStudioStore((s) => s.issues);

  const setRoomSize = useStudioStore((s) => s.setRoomSize);
  const setNorthDeg = useStudioStore((s) => s.setNorthDeg);
  const addFurniture = useStudioStore((s) => s.addFurniture);
  const selectFurniture = useStudioStore((s) => s.selectFurniture);
  const moveFurniture = useStudioStore((s) => s.moveFurniture);
  const rotateFurniture = useStudioStore((s) => s.rotateFurniture);
  const removeFurniture = useStudioStore((s) => s.removeFurniture);

  const selectedItem = useMemo(
    () => furniture.find((item) => item.id === selectedId) ?? null,
    [furniture, selectedId]
  );

  const boq = useMemo(() => buildBoq(furniture), [furniture]);

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border-subtle bg-surface px-5 py-3">
        <div className="flex items-center gap-4">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs text-text-secondary transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Home
          </Link>
          <span className="h-4 w-px bg-border-subtle" aria-hidden="true" />
          <span className="inline-flex items-center gap-2 text-sm font-semibold text-foreground">
            <BrandMark className="h-[18px] w-[18px]" />
            <span>{BRAND.name}</span>
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span className="tabular-nums rounded border border-border-strong bg-surface-elevated px-2.5 py-1 text-xs font-medium text-text-secondary">
            {roomName} · {widthMm} × {depthMm} × {heightMm} {BRAND.unitLabel}
          </span>
          <a
            href={BRAND.primaryCta.href}
            className="inline-flex items-center gap-2 rounded-full border border-accent/40 bg-accent-muted px-3.5 py-1.5 text-xs font-medium text-accent transition-colors hover:bg-accent hover:text-white"
          >
            <span>{BRAND.primaryCta.label}</span>
            <span className="text-[11px] opacity-75">
              {BRAND.primaryCta.badge}
            </span>
          </a>
        </div>
      </header>

      <main className="grid flex-1 grid-cols-1 lg:grid-cols-[310px_1fr_350px]">
        {/* Left column: room mm inputs + catalog */}
        <aside className="flex flex-col gap-6 border-b border-border-subtle bg-surface p-4 lg:border-b-0 lg:border-r">
          <section>
            <h1 className="text-sm font-semibold text-foreground">
              Room size ({BRAND.unitLabel})
            </h1>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="text-xs text-text-muted">
                  Width ({BRAND.unitLabel})
                </span>
                <input
                  type="number"
                  min={1800}
                  max={15000}
                  step={100}
                  value={widthMm}
                  onChange={(e) => {
                    const next = Number.parseInt(e.target.value, 10);
                    if (!Number.isNaN(next)) setRoomSize({ widthMm: next });
                  }}
                  className="tabular-nums mt-1 w-full rounded border border-border-subtle bg-surface-elevated px-2.5 py-1.5 text-sm text-foreground focus:border-accent focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-xs text-text-muted">
                  Depth ({BRAND.unitLabel})
                </span>
                <input
                  type="number"
                  min={1800}
                  max={15000}
                  step={100}
                  value={depthMm}
                  onChange={(e) => {
                    const next = Number.parseInt(e.target.value, 10);
                    if (!Number.isNaN(next)) setRoomSize({ depthMm: next });
                  }}
                  className="tabular-nums mt-1 w-full rounded border border-border-subtle bg-surface-elevated px-2.5 py-1.5 text-sm text-foreground focus:border-accent focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-xs text-text-muted">
                  Height ({BRAND.unitLabel})
                </span>
                <input
                  type="number"
                  min={2200}
                  max={4500}
                  step={100}
                  value={heightMm}
                  onChange={(e) => {
                    const next = Number.parseInt(e.target.value, 10);
                    if (!Number.isNaN(next)) setRoomSize({ heightMm: next });
                  }}
                  className="tabular-nums mt-1 w-full rounded border border-border-subtle bg-surface-elevated px-2.5 py-1.5 text-sm text-foreground focus:border-accent focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-xs text-text-muted">
                  North (°)
                </span>
                <input
                  type="number"
                  min={0}
                  max={359}
                  step={15}
                  value={northDeg}
                  onChange={(e) => {
                    const next = Number.parseInt(e.target.value, 10);
                    if (!Number.isNaN(next)) setNorthDeg(next);
                  }}
                  className="tabular-nums mt-1 w-full rounded border border-border-subtle bg-surface-elevated px-2.5 py-1.5 text-sm text-foreground focus:border-accent focus:outline-none"
                />
              </label>
            </div>
          </section>

          {selectedItem && (
            <section>
              <h2 className="mb-2.5 text-sm font-semibold text-foreground">
                Selected item
              </h2>
              <SelectedItemControls
                item={selectedItem}
                onMove={moveFurniture}
                onRotate={rotateFurniture}
                onRemove={removeFurniture}
              />
            </section>
          )}

          <section>
            <h2 className="text-sm font-semibold text-foreground">
              Furniture catalogue
            </h2>
            <div className="mt-2.5 flex flex-col gap-2">
              {CATALOG.map((item) => (
                <button
                  key={item.sku}
                  type="button"
                  onClick={() => addFurniture(item)}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border-subtle bg-surface-elevated px-3 py-2.5 text-left transition-colors hover:border-accent/60"
                >
                  <div>
                    <p className="text-sm font-medium text-foreground">
                      {item.name}
                    </p>
                    <p className="tabular-nums text-xs text-text-muted">
                      {item.width_mm} × {item.depth_mm} {BRAND.unitLabel} ·{" "}
                      {BRAND.currencySymbol}
                      {formatInr.format(item.price_inr)}
                    </p>
                  </div>
                  <Plus
                    className="h-4 w-4 shrink-0 text-accent"
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
          </section>
        </aside>

        {/* Centre column: interactive 3D viewport */}
        <section className="relative min-h-[420px] bg-background lg:min-h-0">
          <StudioRoomViewport />
          <div className="pointer-events-none absolute bottom-3 left-3 rounded border border-border-strong bg-surface/85 px-2.5 py-1 text-xs text-text-muted backdrop-blur-sm">
            Drag to orbit · Scroll to zoom · Click box to select
          </div>
          <div className="pointer-events-none absolute right-3 top-3 flex flex-wrap gap-1.5">
            {furniture.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => selectFurniture(item.id)}
                className={`pointer-events-auto rounded border px-2 py-0.5 text-xs font-medium transition-colors ${
                  item.id === selectedId
                    ? "border-accent bg-accent-muted text-accent"
                    : "border-border-strong bg-surface/85 text-text-secondary hover:text-foreground"
                }`}
              >
                {item.name}
              </button>
            ))}
          </div>
        </section>

        {/* Right column: issues panel + ₹ BOQ table */}
        <aside className="flex flex-col gap-6 border-t border-border-subtle bg-surface p-4 lg:border-l lg:border-t-0">
          <section>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-foreground">
                Rule checks
              </h2>
              <span className="rounded border border-border-strong bg-surface-elevated px-2 py-0.5 text-xs text-text-muted">
                Local preview
              </span>
            </div>

            {issues.length === 0 ? (
              <div className="mt-3 flex items-center gap-2 rounded-lg border border-border-subtle bg-surface-elevated p-3 text-xs text-text-secondary">
                <CircleCheck
                  className="h-4 w-4 shrink-0 text-accent"
                  aria-hidden="true"
                />
                No layout issues detected.
              </div>
            ) : (
              <ul className="mt-3 flex flex-col gap-2">
                {issues.map((issue, idx) => (
                  <li
                    key={`${issue.code}-${idx}`}
                    className="rounded-lg border border-border-subtle bg-surface-elevated p-3"
                  >
                    <span
                      className={`inline-block rounded border px-1.5 py-0.5 text-[11px] font-medium capitalize ${severityBadgeClass(issue.severity)}`}
                    >
                      {issue.severity}
                    </span>
                    <p className="mt-1.5 flex items-start gap-1.5 text-xs leading-relaxed text-text-secondary">
                      <Info
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-text-muted"
                        aria-hidden="true"
                      />
                      <span>{issue.message}</span>
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-foreground">
                Bill of quantities ({BRAND.currencySymbol})
              </h2>
              <span className="tabular-nums text-xs text-text-secondary">
                {furniture.length} items
              </span>
            </div>

            <div className="mt-3 overflow-x-auto rounded-lg border border-border-subtle bg-surface-elevated">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-border-subtle text-xs text-text-muted">
                    <th scope="col" className="px-3 py-2 font-medium">
                      Item
                    </th>
                    <th scope="col" className="px-2 py-2 text-right font-medium">
                      Qty
                    </th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">
                      Total ({BRAND.currencySymbol})
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle text-xs">
                  {boq.lines.length === 0 ? (
                    <tr>
                      <td
                        colSpan={3}
                        className="px-3 py-4 text-center text-text-muted"
                      >
                        Add furniture from the catalog to build a BOQ.
                      </td>
                    </tr>
                  ) : (
                    boq.lines.map((line) => (
                      <tr key={line.sku}>
                        <td className="px-3 py-2.5">
                          <p className="font-medium text-foreground">
                            {line.name}
                          </p>
                          <p className="tabular-nums text-[11px] text-text-muted">
                            {BRAND.currencySymbol}
                            {formatInr.format(line.unit_inr)} each
                          </p>
                        </td>
                        <td className="tabular-nums px-2 py-2.5 text-right text-text-secondary">
                          {line.qty}
                        </td>
                        <td className="tabular-nums px-3 py-2.5 text-right text-foreground">
                          {BRAND.currencySymbol}
                          {formatInr.format(line.total_inr)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot>
                  <tr className="border-t border-border-strong bg-surface text-xs font-semibold">
                    <td colSpan={2} className="px-3 py-2.5 text-text-secondary">
                      Grand total
                    </td>
                    <td className="tabular-nums px-3 py-2.5 text-right text-accent">
                      {BRAND.currencySymbol}
                      {formatInr.format(boq.grand_total_inr)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
        </aside>
      </main>
    </div>
  );
}

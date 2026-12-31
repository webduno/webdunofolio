// CityActors — R3F actors composed from shared parts.
// Pattern: sim/city-builder/CityActors.tsx (TileBuilding, HoverTile, TileHit,
// Citizen) over components/v1 parts (SolidBox, LowPolyPerson, SolidCylinder).
// Slice 1 renders the City Builder tile set plus garden/pond/depot/plaza/
// factory bodies; deeper systems (shops/gardens/traffic…) land slice by slice.

"use client";

import { forwardRef, useMemo, useRef } from "react";
import { Billboard, Text } from "@react-three/drei";
import type { ThreeEvent } from "@react-three/fiber";
import { CanvasTexture, DoubleSide, type Group } from "three";
import { LowPolyPerson } from "@/components/v1/LowPolyPerson";
import { SolidBox } from "@/components/v1/SolidBox";
import { SolidCylinder } from "@/components/v1/SolidCylinder";
import { slopeGeometry } from "../../../showcase/item-hallway/ItemHallwayActors";
import { GRID, buildingById, type TileKind } from "../logic/cityGrid";

export const TILE = 1.15;
export const BOARD_Y = 0;

export function toWorld(x: number, z: number): [number, number] {
  return [(x - (GRID - 1) * 0.5) * TILE, (z - (GRID - 1) * 0.5) * TILE];
}

// World (ground plane, y = 0) → grid cell, the exact inverse of toWorld.
// Returns null outside the board so off-board hovers clear pointing.
export function worldToCell(wx: number, wz: number): { x: number; z: number } | null {
  const x = Math.round(wx / TILE + (GRID - 1) * 0.5);
  const z = Math.round(wz / TILE + (GRID - 1) * 0.5);
  if (x < 0 || x >= GRID || z < 0 || z >= GRID) return null;
  return { x, z };
}

export function BoardBase({ tint = "#dce8d8" }: { tint?: string }) {
  return (
    <>
      <SolidBox args={[GRID * TILE + 1.2, 0.3, GRID * TILE + 1.2]} color="#9aa3ad" position={[0, -0.2, 0]} />
      <SolidBox args={[GRID * TILE, 0.1, GRID * TILE]} color={tint} position={[0, -0.05, 0]} castShadow={false} />
    </>
  );
}

export function CityGround({ tint = "#dce8d8" }: { tint?: string }) {
  return (
    <>
      {/* Outer plane only (light green); the inner board tint is BoardBase's. */}
      <SolidBox args={[20, 0.2, 20]} color="#b9e2ae" position={[0, -0.35, 0]} castShadow={false} />
      <BoardBase tint={tint} />
    </>
  );
}

function Roof({ color, size = 0.86 }: { color: string; size?: number }) {
  return <SolidBox args={[size, 0.14, size]} color={color} position={[0, 0.63, 0]} />;
}

function House() {
  const building = buildingById("house");
  // Gabled roof (hallway-editor prism spec): geometry shared with the item
  // hallway so the grid house and its editor blueprint stay identical.
  const roofGeo = useMemo(() => slopeGeometry("prism", [0.85, 0.35, 0.8]), []);
  return (
    <group>
      <SolidBox args={[0.72, 0.55, 0.72]} color={building.color} position={[0, 0.28, 0]} />
      <Roof color={building.accent} />
      <SolidBox args={[0.2, 0.32, 0.04]} color="#5c4632" position={[0, 0.16, 0.38]} castShadow={false} />
      <SolidBox args={[0.16, 0.16, 0.04]} color="#62c8dd" position={[-0.21, 0.36, 0.36]} castShadow={false} />
      <SolidBox args={[0.16, 0.16, 0.04]} color="#64c8dc" position={[0.2, 0.36, 0.36]} castShadow={false} />
      <mesh geometry={roofGeo} castShadow receiveShadow position={[0, 0.87, 0]}>
        <meshStandardMaterial color="#ff3946" flatShading />
      </mesh>
      <SolidBox args={[0.15, 0.7, 0.15]} color="#93a48a" position={[-0.25, 0.81, -0.14]} />
    </group>
  );
}

function Shop() {
  const building = buildingById("shop");
  return (
    <group>
      <SolidBox args={[0.8, 0.62, 0.8]} color={building.color} position={[0, 0.31, 0]} />
      <Roof color={building.accent} size={0.92} />
      <SolidBox args={[0.5, 0.34, 0.04]} color="#7ec8e3" position={[0, 0.2, 0.42]} castShadow={false} />
      <SolidBox args={[0.3, 0.12, 0.04]} color="#fff" position={[0, 0.5, 0.42]} castShadow={false} />
    </group>
  );
}

function Park() {
  const building = buildingById("park");
  return (
    <group>
      <SolidBox args={[0.9, 0.06, 0.9]} color={building.color} position={[0, 0.03, 0]} castShadow={false} />
      <SolidCylinder args={[0.05, 0.06, 0.34]} color="#8a5a2b" position={[-0.2, 0.17, -0.1]} castShadow={false} />
      <SolidCylinder args={[0.24, 0.24, 0.1]} color="#3f9e4d" position={[-0.2, 0.42, -0.1]} castShadow={false} />
      <SolidCylinder args={[0.04, 0.05, 0.26]} color="#8a5a2b" position={[0.25, 0.13, 0.18]} castShadow={false} />
      <SolidCylinder args={[0.18, 0.18, 0.1]} color="#5cb866" position={[0.25, 0.33, 0.18]} castShadow={false} />
    </group>
  );
}

function RoadTile() {
  return (
    <group>
      <SolidBox args={[1.0, 0.04, 1.0]} color="#5c6770" position={[0, 0.02, 0]} castShadow={false} />
      <SolidBox args={[0.7, 0.02, 0.08]} color="#ffcc33" position={[0, 0.045, 0]} castShadow={false} />
    </group>
  );
}

// Garden occupies a 1×2 footprint (see BUILDINGS cells): one building,
// two halves. The FRONT cell (anchor, local +z) is the shop face — stall
// counter, awning, crates. The BACK cell (-z) is the garden — fenced soil
// beds with crops + a water barrel. Rendered once at the anchor.
function Garden() {
  const building = buildingById("garden");
  return (
    <group>
      {/* ---- front half: garden shop stall ---- */}
      {/* stall body + posts */}
      <SolidBox args={[0.85, 0.5, 0.7]} color="#f3efe6" position={[0, 0.25, 0.28]} />
      {/* counter ledge facing the street */}
      <SolidBox args={[0.95, 0.07, 0.35]} color="#c47a3a" position={[0, 0.52, 0.55]} castShadow={false} />
      {/* striped awning (garden green + cream) over the counter */}
      <group position={[0, 0.95, 0.42]} rotation={[0.35, 0, 0]}>
        <SolidBox args={[1.0, 0.05, 0.62]} color={building.color} position={[0, 0.01, 0]} castShadow={false} />
        <SolidBox args={[1.0, 0.05, 0.62]} color="#f3efe6" position={[0, -0.01, 0]} castShadow={false} />
      </group>
      {/* produce crates on the counter */}
      <SolidBox args={[0.24, 0.14, 0.24]} color={building.accent} position={[-0.28, 0.62, 0.55]} castShadow={false} />
      <SolidBox args={[0.24, 0.14, 0.24]} color="#e63946" position={[0.05, 0.62, 0.55]} castShadow={false} />
      <SolidBox args={[0.24, 0.14, 0.24]} color="#2a9d4b" position={[0.35, 0.62, 0.55]} castShadow={false} />
      {/* door/window on the stall front */}
      <SolidBox args={[0.5, 0.3, 0.04]} color="#7ec8e3" position={[0, 0.28, 0.64]} castShadow={false} />

      {/* ---- back half: garden beds ---- */}
      {/* soil beds (two boxes side by side, one per planting column) */}
      <SolidBox args={[0.42, 0.1, 1.0]} color="#7a5a33" position={[-0.24, 0.05, -1.12]} castShadow={false} />
      <SolidBox args={[0.42, 0.1, 1.0]} color="#7a5a33" position={[0.24, 0.05, -1.12]} castShadow={false} />
      {/* crop rows: three mounds per bed */}
      {[-0.24, 0.24].map((x) =>
        [-1.48, -1.12, -0.76].map((z) => (
          <SolidCylinder
            key={`${x}-${z}`}
            args={[0.11, 0.13, 0.18]}
            color={building.color}
            position={[x, 0.18, z]}
            castShadow={false}
          />
        )),
      )}
      {/* ripe fruit dots on the middle mounds */}
      {[-0.24, 0.24].map((x) => (
        <SolidCylinder key={`fruit-${x}`} args={[0.07, 0.07, 0.08]} color="#e63946" position={[x, 0.3, -1.12]} castShadow={false} />
      ))}
      {/* low fence around the garden half */}
      <SolidBox args={[0.95, 0.16, 0.06]} color="#a9713d" position={[0, 0.13, -1.68]} castShadow={false} />
      <SolidBox args={[0.06, 0.16, 1.15]} color="#a9713d" position={[-0.48, 0.13, -1.12]} castShadow={false} />
      <SolidBox args={[0.06, 0.16, 1.15]} color="#a9713d" position={[0.48, 0.13, -1.12]} castShadow={false} />
      {/* water barrel beside the beds */}
      <SolidCylinder args={[0.14, 0.16, 0.3]} color="#2a7fb8" position={[0.38, 0.15, -0.62]} castShadow={false} />
    </group>
  );
}

function Pond() {
  const building = buildingById("pond");
  return (
    <group>
      <SolidBox args={[0.95, 0.05, 0.95]} color="#4aa8cc" position={[0, 0.025, 0]} castShadow={false} />
      <SolidCylinder args={[0.3, 0.3, 0.04]} color={building.color} position={[0, 0.06, 0]} castShadow={false} />
      <SolidCylinder args={[0.05, 0.06, 0.3]} color="#8a5a2b" position={[-0.34, 0.15, -0.3]} castShadow={false} />
      <SolidBox args={[0.34, 0.05, 0.1]} color="#c9a05a" position={[-0.34, 0.3, -0.3]} castShadow={false} />
    </group>
  );
}

function Depot() {
  const building = buildingById("depot");
  return (
    <group>
      <SolidBox args={[0.85, 0.7, 0.85]} color={building.color} position={[0, 0.35, 0]} />
      <Roof color={building.accent} size={0.95} />
      <SolidBox args={[0.5, 0.4, 0.04]} color="#123" position={[0, 0.3, 0.44]} castShadow={false} />
    </group>
  );
}

function Plaza() {
  const building = buildingById("plaza");
  return (
    <group>
      <SolidBox args={[0.95, 0.06, 0.95]} color={building.color} position={[0, 0.03, 0]} castShadow={false} />
      <SolidCylinder args={[0.2, 0.24, 0.5]} color={building.accent} position={[0, 0.28, 0]} castShadow={false} />
    </group>
  );
}

function Factory() {
  const building = buildingById("factory");
  return (
    <group>
      <SolidBox args={[0.9, 0.8, 0.8]} color={building.color} position={[0, 0.4, 0]} />
      <Roof color={building.accent} size={0.96} />
      <SolidCylinder args={[0.1, 0.12, 0.7]} color="#5c6770" position={[0.28, 0.95, -0.2]} castShadow={false} />
      <SolidBox args={[0.4, 0.3, 0.04]} color="#7ec8e3" position={[0, 0.45, 0.42]} castShadow={false} />
    </group>
  );
}

export function TileBuilding({ kind }: { kind: TileKind }) {
  if (kind === "empty") return null;
  if (kind === "road") return <RoadTile />;
  if (kind === "park") return <Park />;
  if (kind === "house") return <House />;
  if (kind === "shop") return <Shop />;
  if (kind === "garden") return <Garden />;
  if (kind === "pond") return <Pond />;
  if (kind === "depot") return <Depot />;
  if (kind === "plaza") return <Plaza />;
  return <Factory />;
}

// One invisible ground plane picks the hovered/tapped CELL from the ray's
// actual hit point on the ground (worldToCell) — replaces the old per-tile
// 0.5-tall invisible boxes. Those boxes stood proud of the ground, so from
// the low town camera the front tile's box front face intercepted rays
// aimed at the tile BEHIND it: the hover lagged one cell toward the viewer
// and only flipped at the far edge of the intended tile. A flat ground
// plane has no front face, so the reported cell is always the ground
// exactly under the cursor tip. Renders nothing (invisible, no raycast
// cost beyond the one plane); DoubleSide keeps hits on grazing orbits.
export function TileHitPlane({
  onTap,
  onHover,
}: {
  onTap: (x: number, z: number) => void;
  onHover?: (x: number, z: number) => void;
}) {
  // Tap-vs-drag guard (bounded map orbit): record the press point so the
  // click that ends an orbit/pan drag doesn't also place a building.
  const downPoint = useRef<{ x: number; y: number } | null>(null);
  const reported = useRef<{ x: number; z: number } | null>(null);
  // The hit point in world space. R3F events carry `event.point`, and
  // onPointerMove fires continuously, so tracking it directly (rather than
  // per-tile over/out transitions) keeps the hover glued to the cursor.
  // onClick is ThreeEvent<MouseEvent> in R3F, the pointer handlers
  // ThreeEvent<PointerEvent> — both carry the same world `point`.
  const pick = (event: ThreeEvent<PointerEvent> | ThreeEvent<MouseEvent>): { x: number; z: number } | null =>
    worldToCell(event.point.x, event.point.z);
  const report = (cell: { x: number; z: number } | null) => {
    const prev = reported.current;
    if (prev && cell && prev.x === cell.x && prev.z === cell.z) return;
    if (!prev && !cell) return;
    reported.current = cell;
    onHover?.(cell ? cell.x : -1, cell ? cell.z : -1);
  };
  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      onPointerDown={(event: ThreeEvent<PointerEvent>) => {
        event.stopPropagation();
        downPoint.current = { x: event.clientX, y: event.clientY };
      }}
      onPointerMove={(event: ThreeEvent<PointerEvent>) => {
        event.stopPropagation();
        report(pick(event));
      }}
      onPointerOut={(event: ThreeEvent<PointerEvent>) => {
        event.stopPropagation();
        report(null);
      }}
      onClick={(event) => {
        event.stopPropagation();
        const down = downPoint.current;
        downPoint.current = null;
        if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 8) return;
        const cell = pick(event);
        if (cell) onTap(cell.x, cell.z);
      }}
    >
      <planeGeometry args={[GRID * TILE, GRID * TILE]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} side={DoubleSide} />
    </mesh>
  );
}

// Selected-tool emoji floating over the hovered tile, so the cursor says
// what you are about to place. Drei <Text> is SDF and can't render emoji
// reliably, so the glyph is drawn on a canvas texture and billboarded to
// face the camera. White disc behind keeps it readable over any tile.
export function HoverToolIcon({ x, z, icon }: { x: number; z: number; icon: string }) {
  const [wx, wz] = toWorld(x, z);
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.font = "96px serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(icon, 64, 70);
    const tex = new CanvasTexture(canvas);
    tex.colorSpace = "srgb";
    return tex;
  }, [icon]);
  if (!texture) return null;
  return (
    <Billboard position={[wx, 0.85, wz]}>
      <SolidCylinder args={[0.26, 0.26, 0.03]} color="#ffffff" opacity={0.9} castShadow={false} receiveShadow={false} rotation={[Math.PI / 2, 0, 0]} />
      <mesh position={[0, 0, 0.03]} raycast={() => null}>
        <planeGeometry args={[0.44, 0.44]} />
        <meshBasicMaterial map={texture} transparent depthWrite={false} />
      </mesh>
    </Billboard>
  );
}

export function HoverTile({ x, z }: { x: number; z: number }) {
  const [wx, wz] = toWorld(x, z);
  return (
    <group position={[wx, 0, wz]}>
      <SolidBox args={[TILE - 0.08, 0.04, TILE - 0.08]} color="#0099ff" opacity={0.35} castShadow={false} receiveShadow={false} />
    </group>
  );
}

// Locked back rows (z < BACK_ROW_LOCK): grey slab so the no-build area reads
// at a glance. Rendered only during the build phase, above the board tint.
// Centred on the board (x = 0 world), NOT on column 0 — anchoring to
// toWorld(0, z) shoved the slab LEFT so the back-right locked tiles looked
// buildable and invited clicks that only earned the locked-row toast.
export function LockedRows({ lock = 3 }: { lock?: number }) {
  if (lock <= 0) return null;
  const rows: React.ReactNode[] = [];
  for (let z = 0; z < lock; z += 1) {
    const [, wz] = toWorld(0, z);
    rows.push(
      <SolidBox
        key={`locked-${z}`}
        args={[GRID * TILE - 0.06, 0.05, TILE - 0.06]}
        color="#8a97a3"
        opacity={0.45}
        position={[0, 0.06, wz]}
        castShadow={false}
        receiveShadow={false}
      />,
    );
  }
  return <>{rows}</>;
}

// Map-mode people are scaled to the buildings: a person at scale 1 stands
// ~1.55 tall, but a house is only ~0.7 tall (body + roof), so map people use
// 0.4 (~0.62 tall) — just under the roofline. The shop interior keeps its
// larger scale; this is map-only.
const MAP_PERSON_SCALE = 0.4;

export const Citizen = forwardRef<Group, { color: string }>(function Citizen({ color }, ref) {
  return (
    <group ref={ref}>
      <LowPolyPerson shirt={color} scale={MAP_PERSON_SCALE} />
    </group>
  );
});

// A shopper on the town map — the SAME shopper shown inside the shop scene,
// walking the streets toward the shop door. Thought cube shows the product
// they want; the front customer (next to be served) gets the name label.
export const MapShopper = forwardRef<
  Group,
  { color: string; wantColor: string | null; label: string | null }
>(function MapShopper({ color, wantColor, label }, ref) {
  return (
    <group ref={ref}>
      <LowPolyPerson shirt={color} scale={MAP_PERSON_SCALE} />
      {wantColor && (
        <group position={[0, 0.78, 0]}>
          <SolidBox args={[0.13, 0.13, 0.13]} color={wantColor} position={[0, 0.07, 0]} castShadow={false} />
          {label && (
            <Text color="#123" fontSize={0.1} position={[0, 0.24, 0]} anchorX="center" anchorY="middle">
              {label}
            </Text>
          )}
        </group>
      )}
    </group>
  );
});

// Slice 3: a delivery van on the road network (Night Courier pattern).
// `ready` marks a van waiting at the dispatch desk for its bag code.
export function DeliveryVan({
  x,
  z,
  yaw,
  ready,
}: {
  x: number;
  z: number;
  yaw: number;
  ready: boolean;
}) {
  return (
    <group position={[x, 0.28, z]} rotation={[0, yaw, 0]}>
      <SolidBox args={[1.0, 0.42, 0.55]} color={ready ? "#ff9900" : "#0099ff"} position={[0, 0, 0]} />
      <SolidBox args={[0.3, 0.3, 0.5]} color="#d9e1e8" position={[0.62, -0.03, 0]} castShadow={false} />
      <SolidBox args={[0.22, 0.16, 0.06]} color="#123" position={[0.72, 0.06, 0.26]} castShadow={false} />
      <SolidBox args={[0.22, 0.16, 0.06]} color="#123" position={[0.72, 0.06, -0.26]} castShadow={false} />
      {ready ? (
        <SolidBox args={[0.34, 0.2, 0.34]} color="#fff" position={[-0.2, 0.32, 0]} castShadow={false} />
      ) : null}
    </group>
  );
}

// Slice 3: pond bobber while the fishing mini-game is live.
export function PondBobber({
  x,
  z,
  phase,
}: {
  x: number;
  z: number;
  phase: string;
}) {
  const dip = phase === "nibble" ? -0.1 : phase === "fight" ? -0.06 : 0;
  return (
    <group position={[x, 0.16 + dip, z]}>
      <SolidCylinder args={[0.09, 0.09, 0.14]} color="#e63946" position={[0, 0, 0]} castShadow={false} />
      <SolidCylinder args={[0.09, 0.09, 0.05]} color="#fff" position={[0, 0.09, 0]} castShadow={false} />
    </group>
  );
}

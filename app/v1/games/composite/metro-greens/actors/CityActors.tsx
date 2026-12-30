// CityActors — R3F actors composed from shared parts.
// Pattern: sim/city-builder/CityActors.tsx (TileBuilding, HoverTile, TileHit,
// Citizen) over components/v1 parts (SolidBox, LowPolyPerson, SolidCylinder).
// Slice 1 renders the City Builder tile set plus garden/pond/depot/plaza/
// factory bodies; deeper systems (shops/gardens/traffic…) land slice by slice.

"use client";

import { forwardRef, useRef } from "react";
import { Text } from "@react-three/drei";
import type { ThreeEvent } from "@react-three/fiber";
import type { Group } from "three";
import { LowPolyPerson } from "@/components/v1/LowPolyPerson";
import { SolidBox } from "@/components/v1/SolidBox";
import { SolidCylinder } from "@/components/v1/SolidCylinder";
import { GRID, buildingById, type TileKind } from "../logic/cityGrid";

export const TILE = 1.15;
export const BOARD_Y = 0;

export function toWorld(x: number, z: number): [number, number] {
  return [(x - (GRID - 1) * 0.5) * TILE, (z - (GRID - 1) * 0.5) * TILE];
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
  return (
    <group>
      <SolidBox args={[0.72, 0.55, 0.72]} color={building.color} position={[0, 0.28, 0]} />
      <Roof color={building.accent} />
      <SolidBox args={[0.2, 0.32, 0.04]} color="#5c4632" position={[0, 0.16, 0.38]} castShadow={false} />
      <SolidBox args={[0.16, 0.16, 0.04]} color="#123" position={[-0.2, 0.36, 0.38]} castShadow={false} />
      <SolidBox args={[0.16, 0.16, 0.04]} color="#123" position={[0.2, 0.36, 0.38]} castShadow={false} />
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

function Garden() {
  const building = buildingById("garden");
  return (
    <group>
      <SolidBox args={[0.9, 0.08, 0.9]} color="#7a5a33" position={[0, 0.04, 0]} castShadow={false} />
      {[-0.28, 0, 0.28].map((offset) => (
        <SolidCylinder key={offset} args={[0.13, 0.13, 0.16]} color={building.color} position={[offset, 0.16, 0]} castShadow={false} />
      ))}
      <SolidBox args={[0.3, 0.12, 0.3]} color={building.accent} position={[0, 0.3, 0.28]} castShadow={false} />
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

export function TileHit({
  x,
  z,
  onTap,
  onHover,
}: {
  x: number;
  z: number;
  onTap: (x: number, z: number) => void;
  onHover?: (x: number, z: number) => void;
}) {
  const [wx, wz] = toWorld(x, z);
  // Tap-vs-drag guard (bounded map orbit): record the press point so the
  // click that ends an orbit/pan drag doesn't also place a building.
  // Pointer-down lives on the wrapper group (SolidBox has no such prop);
  // R3F events bubble from the hit mesh up to it.
  const downPoint = useRef<{ x: number; y: number } | null>(null);
  return (
    <group
      onPointerDown={(event: ThreeEvent<PointerEvent>) => {
        event.stopPropagation();
        downPoint.current = { x: event.clientX, y: event.clientY };
      }}
    >
      <SolidBox
        args={[TILE, 0.5, TILE]}
        color="#fff"
        position={[wx, 0.25, wz]}
        opacity={0}
        castShadow={false}
        receiveShadow={false}
        onClick={(event) => {
          event.stopPropagation();
          const down = downPoint.current;
          downPoint.current = null;
          if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 8) return;
          onTap(x, z);
        }}
        onPointerOver={(event) => {
          event.stopPropagation();
          onHover?.(x, z);
        }}
        onPointerOut={(event) => {
          event.stopPropagation();
          if (onHover) onHover(-1, -1);
        }}
      />
    </group>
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

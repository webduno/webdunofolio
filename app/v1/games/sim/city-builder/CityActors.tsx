"use client";

import { forwardRef } from "react";
import type { Group } from "three";
import { CapsuleBody } from "@/components/v1/CapsuleBody";
import { LowPolyPerson } from "@/components/v1/LowPolyPerson";
import { SolidBox } from "@/components/v1/SolidBox";
import { SolidCylinder } from "@/components/v1/SolidCylinder";
import { GRID, tileKey, type Building, type TileKind } from "./cityBuilderEconomy";

export const TILE = 1.15;
export const BOARD_Y = 0;

export function toWorld(x: number, z: number): [number, number] {
  return [(x - (GRID - 1) * 0.5) * TILE, (z - (GRID - 1) * 0.5) * TILE];
}

export function BoardBase() {
  return (
    <>
      <SolidBox args={[GRID * TILE + 1.2, 0.3, GRID * TILE + 1.2]} color="#9aa3ad" position={[0, -0.2, 0]} />
      <SolidBox args={[GRID * TILE, 0.1, GRID * TILE]} color="#dce8d8" position={[0, -0.05, 0]} castShadow={false} />
    </>
  );
}

function House({ building }: { building: Building }) {
  return (
    <group>
      <SolidBox args={[0.72, 0.55, 0.72]} color={building.color} position={[0, 0.28, 0]} />
      <SolidBox args={[0.86, 0.14, 0.86]} color={building.accent} position={[0, 0.63, 0]} />
      <SolidBox args={[0.2, 0.32, 0.04]} color="#5c4632" position={[0, 0.16, 0.38]} castShadow={false} />
      <SolidBox args={[0.16, 0.16, 0.04]} color="#123" position={[-0.2, 0.36, 0.38]} castShadow={false} />
      <SolidBox args={[0.16, 0.16, 0.04]} color="#123" position={[0.2, 0.36, 0.38]} castShadow={false} />
    </group>
  );
}

function Shop({ building }: { building: Building }) {
  return (
    <group>
      <SolidBox args={[0.8, 0.62, 0.8]} color={building.color} position={[0, 0.31, 0]} />
      <SolidBox args={[0.92, 0.16, 0.92]} color={building.accent} position={[0, 0.7, 0]} />
      <SolidBox args={[0.5, 0.34, 0.04]} color="#7ec8e3" position={[0, 0.2, 0.42]} castShadow={false} />
      <SolidBox args={[0.3, 0.12, 0.04]} color="#fff" position={[0, 0.5, 0.42]} castShadow={false} />
    </group>
  );
}

function Park({ building }: { building: Building }) {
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

export function TileBuilding({ kind }: { kind: TileKind }) {
  if (kind === "empty") return null;
  if (kind === "road") return <RoadTile />;
  if (kind === "park")
    return (
      <Park
        building={{
          id: "park",
          name: "Park",
          cost: 8,
          upkeep: 1,
          income: 0,
          houses: 0,
          jobs: 0,
          happiness: 4,
          color: "#7dce82",
          accent: "#2f8f46",
        }}
      />
    );
  if (kind === "house")
    return (
      <House
        building={{
          id: "house",
          name: "House",
          cost: 12,
          upkeep: 1,
          income: 4,
          houses: 3,
          jobs: 0,
          happiness: 0,
          color: "#f3efe6",
          accent: "#e63946",
        }}
      />
    );
  return (
    <Shop
      building={{
        id: "shop",
        name: "Shop",
        cost: 20,
        upkeep: 2,
        income: 10,
        houses: 0,
        jobs: 4,
        happiness: 1,
        color: "#ffd166",
        accent: "#0099ff",
      }}
    />
  );
}

export function TileHit({
  x,
  z,
  onTap,
}: {
  x: number;
  z: number;
  onTap: (x: number, z: number) => void;
}) {
  const [wx, wz] = toWorld(x, z);
  return (
    <SolidBox
      args={[TILE, 0.5, TILE]}
      color="#fff"
      position={[wx, 0.25, wz]}
      opacity={0}
      castShadow={false}
      receiveShadow={false}
      onClick={(event) => {
        event.stopPropagation();
        onTap(x, z);
      }}
    />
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

export function CityGround() {
  return (
    <>
      <SolidBox args={[20, 0.2, 20]} color="#eef3f8" position={[0, -0.35, 0]} castShadow={false} />
      <BoardBase />
    </>
  );
}

export const Citizen = forwardRef<Group, { color: string }>(function Citizen({ color }, ref) {
  return (
    <group ref={ref}>
      <LowPolyPerson shirt={color} scale={0.8} />
    </group>
  );
});

export const Walker = forwardRef<Group, { color: string }>(function Walker({ color }, ref) {
  return (
    <CapsuleBody ref={ref} radius={0.24} height={0.55} color={color} />
  );
});

export { tileKey };

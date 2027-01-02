"use client";

import { forwardRef } from "react";
import { Text } from "@react-three/drei";
import type { Group } from "three";
import { LowPolyPerson } from "@/components/v1/LowPolyPerson";
import { SolidBox } from "@/components/v1/SolidBox";
import { CAST_MAX, CAST_MIN, ZONE_COLORS, ZONE_COUNT, type Fish } from "./fishingEconomy";

export const WATER_Z = 0;
export const DOCK_Z = 4.6;
export const DOCK_EDGE_Z = 2.6;
export const WATER_Y = 0.5;
export const SHORE_Z = -CAST_MAX - 1.6;

export function Pond() {
  const waterDepth = CAST_MAX - CAST_MIN;
  return (
    <>
      {/* Grass ground under the whole pond so it sits on land instead of
          floating in the clear color. Top at y=0.28, just under the shore
          strips (0.32–0.38) and water (0.44), so nothing z-fights. */}
      <SolidBox args={[80, 0.2, 80]} color="#8fce6e" position={[0, 0.18, -4]} castShadow={false} />
      {/* Raised dirt banks with grass caps around the water (far + sides),
          so the pond sits in a small cliff-edged hollow: bank tops at y=0.78
          stand above the water (0.5) and the outer grass (0.28). Inner faces
          meet the water edges exactly (x=±8, z=-10; banks span z=-10..2.4 on
          the sides, far bank spans the full width behind the water), so the
          segments touch without overlapping. The south-centre stays open for
          the dock approach. */}
      <SolidBox args={[24, 0.46, 4.4]} color="#9c7248" position={[0, 0.39, -12.2]} castShadow={false} />
      <SolidBox args={[24, 0.16, 4.4]} color="#6db35a" position={[0, 0.7, -12.2]} castShadow={false} />
      {[-1, 1].map((side) => (
        <group key={side}>
          <SolidBox args={[4, 0.46, 12.4]} color="#9c7248" position={[side * 10, 0.39, -3.8]} castShadow={false} />
          <SolidBox args={[4, 0.16, 12.4]} color="#6db35a" position={[side * 10, 0.7, -3.8]} castShadow={false} />
        </group>
      ))}
      {/* sandy bed between the near water edge (z=-2.2) and the south shore,
          top at 0.44 just below the water so the pond reads dug-in */}
      <SolidBox args={[16, 0.2, 4.6]} color="#e0bd85" position={[0, 0.34, 0.1]} castShadow={false} />
      {/* shore the angler stands on */}
      <SolidBox args={[16, 0.3, 4]} color="#8fce6e" position={[0, WATER_Y - 0.18, DOCK_Z + 1.2]} castShadow={false} />
      <SolidBox args={[16, 0.18, 1.2]} color="#e8d2a0" position={[0, WATER_Y - 0.12, DOCK_EDGE_Z + 0.4]} castShadow={false} />
      {/* water, split into depth bands */}
      {Array.from({ length: ZONE_COUNT }, (_, zone) => {
        const span = waterDepth / ZONE_COUNT;
        const center = CAST_MIN + span * (zone + 0.5);
        return (
          <SolidBox
            key={zone}
            args={[16, 0.12, span]}
            color={ZONE_COLORS[zone]}
            position={[0, WATER_Y - 0.06, WATER_Z - center]}
            castShadow={false}
          />
        );
      })}
      <SolidBox args={[16, 0.3, 3]} color="#6db35a" position={[0, WATER_Y - 0.12, SHORE_Z - 1]} castShadow={false} />
      {/* lilies and rocks for flavour, kept clear of the casting lane */}
      {[-6.5, 6.2, -5.4].map((x, index) => (
        <SolidBox
          key={index}
          args={[0.7, 0.05, 0.7]}
          color="#3f9e4d"
          position={[x, WATER_Y + 0.03, -2.5 - index * 2.2]}
          castShadow={false}
        />
      ))}
      <SolidBox args={[1.2, 0.5, 0.9]} color="#9aa3ad" position={[-6.8, WATER_Y + 0.2, -8]} />
      <SolidBox args={[0.9, 0.35, 0.7]} color="#b4c0ce" position={[6.6, WATER_Y + 0.12, -7.2]} />
    </>
  );
}

export function Dock() {
  return (
    <group>
      {/* Posts/crates sit a hair into the deck (bottoms at WATER_Y+0.29, deck
          top at WATER_Y+0.30): resting exactly flush on the top face z-fights. */}
      <SolidBox args={[3.2, 0.16, 2.4]} color="#c47a3a" position={[0, WATER_Y + 0.22, DOCK_Z - 0.4]} />
      <SolidBox args={[0.18, 0.5, 0.18]} color="#8a5a2b" position={[-1.4, WATER_Y + 0.04, DOCK_Z - 1.3]} />
      <SolidBox args={[0.18, 0.5, 0.18]} color="#8a5a2b" position={[1.4, WATER_Y + 0.04, DOCK_Z - 1.3]} />
      <SolidBox args={[0.18, 0.5, 0.18]} color="#8a5a2b" position={[-1.4, WATER_Y + 0.04, DOCK_Z + 0.5]} />
      <SolidBox args={[0.18, 0.5, 0.18]} color="#8a5a2b" position={[1.4, WATER_Y + 0.04, DOCK_Z + 0.5]} />
      <SolidBox args={[0.5, 0.34, 0.5]} color="#0099ff" position={[-1.1, WATER_Y + 0.46, DOCK_Z + 0.6]} />
      <SolidBox args={[0.36, 0.24, 0.36]} color="#ff9900" position={[1.15, WATER_Y + 0.41, DOCK_Z + 0.5]} />
    </group>
  );
}

export const Angler = forwardRef<Group, { facing: number }>(function Angler({ facing }, ref) {
  return (
    <group ref={ref} position={[0, WATER_Y + 0.3, DOCK_Z]} rotation={[0, facing, 0]}>
      <LowPolyPerson shirt="#0099ff" carrying={false} />
      {/* rod angled out over the water */}
      <group position={[0.32, 1.35, 0.15]} rotation={[-0.5, 0, -0.25]}>
        <SolidBox args={[0.05, 0.05, 1.9]} color="#5c4632" position={[0, 0, 0.85]} castShadow={false} />
        <SolidBox args={[0.09, 0.09, 0.09]} color="#123" position={[0, 0, 0.1]} castShadow={false} />
      </group>
    </group>
  );
});

export function Bobber({ x, z, y = WATER_Y }: { x: number; z: number; y?: number }) {
  return (
    <group position={[x, y, z]}>
      <SolidBox args={[0.16, 0.16, 0.16]} color="#ff3333" position={[0, 0.08, 0]} castShadow={false} />
      <SolidBox args={[0.16, 0.08, 0.16]} color="#ffffff" position={[0, 0.2, 0]} castShadow={false} />
    </group>
  );
}

export function FishShape({ fish, size = 1 }: { fish: Fish; size?: number }) {
  return (
    <group>
      <SolidBox args={[0.62 * size, 0.3 * size, 0.2 * size]} color={fish.color} castShadow={false} />
      <SolidBox args={[0.3 * size, 0.44 * size, 0.06]} color={fish.color} position={[-0.44 * size, 0, 0]} castShadow={false} />
      <SolidBox args={[0.08, 0.08, 0.04]} color="#123" position={[0.22 * size, 0.05, 0.11]} castShadow={false} />
    </group>
  );
}

export function CaughtCard({ fish, points }: { fish: Fish; points: number }) {
  return (
    <group position={[0, 2.6, 1.2]} rotation={[-0.3, 0, 0]}>
      <SolidBox args={[2.6, 1.15, 0.06]} color="#ffffff" opacity={0.95} castShadow={false} receiveShadow={false} />
      <group position={[0, 0.22, 0.08]}>
        <FishShape fish={fish} size={1.15} />
      </group>
      <Text color="#123" fontSize={0.2} position={[0, -0.22, 0.08]} anchorX="center" anchorY="middle">
        {fish.name}
      </Text>
      <Text color="#0099ff" fontSize={0.16} position={[0, -0.42, 0.08]} anchorX="center" anchorY="middle">
        {`+${points}`}
      </Text>
    </group>
  );
}

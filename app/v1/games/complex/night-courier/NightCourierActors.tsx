"use client";

import { forwardRef } from "react";
import { Text } from "@react-three/drei";
import type { Group } from "three";
import { SolidBox } from "@/components/v1/SolidBox";
import { BUILDING, BUILDINGS, DOORS, ROADS, TOWN, VAN } from "./nightCourierWorld";

export function Town({ targetDoor }: { targetDoor: number | null }) {
  const size = TOWN * 2;

  return (
    <>
      <SolidBox args={[size + 0.4, 0.16, size + 0.4]} color="#e9edf1" position={[0, -0.08, 0]} />
      {ROADS.map((road) => (
        <group key={road}>
          <SolidBox args={[size, 0.02, 2.4]} color="#c4ccd4" position={[0, 0.01, road]} />
          <SolidBox args={[2.4, 0.02, size]} color="#c4ccd4" position={[road, 0.012, 0]} />
          <SolidBox args={[size, 0.02, 0.06]} color="#7ad7ff" position={[0, 0.025, road]} />
          <SolidBox args={[0.06, 0.02, size]} color="#7ad7ff" position={[road, 0.027, 0]} />
        </group>
      ))}
      <SolidBox args={[size + 0.4, 0.5, 0.2]} color="#9aa3ad" position={[0, 0.25, -TOWN - 0.1]} />
      <SolidBox args={[size + 0.4, 0.5, 0.2]} color="#9aa3ad" position={[0, 0.25, TOWN + 0.1]} />
      <SolidBox args={[0.2, 0.5, size + 0.4]} color="#9aa3ad" position={[-TOWN - 0.1, 0.25, 0]} />
      <SolidBox args={[0.2, 0.5, size + 0.4]} color="#9aa3ad" position={[TOWN + 0.1, 0.25, 0]} />
      {BUILDINGS.map((building) => (
        <SolidBox
          key={`${building.x}-${building.z}`}
          args={[BUILDING, building.h, BUILDING]}
          color={building.color}
          position={[building.x, building.h * 0.5, building.z]}
        />
      ))}
      {DOORS.map((door, index) => (
        <group key={index} position={[door.x, 0.6, door.z]} rotation={[0, door.yaw, 0]}>
          <SolidBox
            args={[0.8, 1.2, 0.06]}
            color={index === targetDoor ? "#00ff00" : "#5c6770"}
          />
        </group>
      ))}
      <Depot />
      {targetDoor !== null && <GoalBeam x={DOORS[targetDoor].spotX} z={DOORS[targetDoor].spotZ} />}
    </>
  );
}

function Depot() {
  return (
    <>
      <SolidBox args={[2.6, 0.06, 2.6]} color="#ff9900" position={[0, 0.03, 0]} />
      <SolidBox args={[0.5, 0.4, 0.5]} color="#e8d2b0" position={[-0.85, 0.26, -0.85]} />
      <SolidBox args={[0.5, 0.4, 0.5]} color="#e8d2b0" position={[0.85, 0.26, -0.85]} />
      <SolidBox args={[0.5, 0.4, 0.5]} color="#e8d2b0" position={[0.85, 0.66, -0.85]} />
      <Text
        color="#123"
        fontSize={0.24}
        position={[0, 0.07, -1.1]}
        rotation={[-Math.PI / 2, 0, 0]}
        anchorX="center"
      >
        DEPOT
      </Text>
    </>
  );
}

function GoalBeam({ x, z }: { x: number; z: number }) {
  return (
    <SolidBox
      args={[0.5, 6, 0.5]}
      color="#00ff00"
      position={[x, 3, z]}
      opacity={0.3}
      castShadow={false}
    />
  );
}

export const VanBody = forwardRef<Group, { position: [number, number, number]; yaw: number }>(
  function VanBody({ position, yaw }, ref) {
    return (
      <group ref={ref} position={position} rotation={[0, yaw, 0]}>
        <SolidBox args={[VAN.wide, 0.7, VAN.long]} color="#ff0000" position={[0, 0.45, 0]} />
        <SolidBox args={[VAN.wide * 0.9, 0.3, 0.06]} color="#123" position={[0, 0.6, VAN.long * 0.5]} />
      </group>
    );
  }
);

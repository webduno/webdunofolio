"use client";

import { forwardRef } from "react";
import { Text } from "@react-three/drei";
import type { Group } from "three";
import { SolidBox } from "@/components/v1/SolidBox";
import { BUILDING, VAN, type District } from "./nightCourierWorld";

export function Town({
  district,
  targetDoor,
}: {
  district: District;
  targetDoor: number | null;
}) {
  const width = district.maxX - district.minX;
  const depth = district.maxZ - district.minZ;
  const centerX = (district.minX + district.maxX) / 2;
  const centerZ = (district.minZ + district.maxZ) / 2;

  return (
    <>
      <SolidBox
        args={[width + 0.4, 0.16, depth + 0.4]}
        color={district.groundColor}
        position={[centerX, -0.08, centerZ]}
      />
      {district.roadsZ.map((road) => (
        <group key={`hz-${road}`}>
          <SolidBox
            args={[width, 0.02, 2.4]}
            color={district.roadColor}
            position={[centerX, 0.01, road]}
          />
          <SolidBox
            args={[width, 0.02, 0.06]}
            color="#7ad7ff"
            position={[centerX, 0.025, road]}
          />
        </group>
      ))}
      {district.roadsX.map((road) => (
        <group key={`vx-${road}`}>
          <SolidBox
            args={[2.4, 0.02, depth]}
            color={district.roadColor}
            position={[road, 0.012, centerZ]}
          />
          <SolidBox
            args={[0.06, 0.02, depth]}
            color="#7ad7ff"
            position={[road, 0.027, centerZ]}
          />
        </group>
      ))}
      <SolidBox
        args={[width + 0.4, 0.5, 0.2]}
        color={district.wallColor}
        position={[centerX, 0.25, district.minZ - 0.1]}
      />
      <SolidBox
        args={[width + 0.4, 0.5, 0.2]}
        color={district.wallColor}
        position={[centerX, 0.25, district.maxZ + 0.1]}
      />
      <SolidBox
        args={[0.2, 0.5, depth + 0.4]}
        color={district.wallColor}
        position={[district.minX - 0.1, 0.25, centerZ]}
      />
      <SolidBox
        args={[0.2, 0.5, depth + 0.4]}
        color={district.wallColor}
        position={[district.maxX + 0.1, 0.25, centerZ]}
      />
      {district.buildings.map((building) => (
        <SolidBox
          key={`${building.x}-${building.z}`}
          args={[BUILDING, building.h, BUILDING]}
          color={building.color}
          position={[building.x, building.h * 0.5, building.z]}
        />
      ))}
      {district.park && (
        <group position={[district.park.x, 0, district.park.z]}>
          <SolidBox args={[3.6, 0.05, 3.6]} color="#7cb342" position={[0, 0.03, 0]} />
          <SolidBox args={[0.18, 0.6, 0.18]} color="#5d4037" position={[-0.9, 0.3, -0.6]} />
          <SolidBox args={[1.1, 0.9, 1.1]} color="#2e7d32" position={[-0.9, 1.05, -0.6]} />
          <SolidBox args={[0.18, 0.5, 0.18]} color="#5d4037" position={[0.8, 0.25, 0.7]} />
          <SolidBox args={[0.9, 0.75, 0.9]} color="#388e3c" position={[0.8, 0.87, 0.7]} />
        </group>
      )}
      {district.doors.map((door, index) => (
        <group key={index} position={[door.x, 0.6, door.z]} rotation={[0, door.yaw, 0]}>
          <SolidBox
            args={[0.8, 1.2, 0.06]}
            color={index === targetDoor ? "#00ff00" : "#5c6770"}
          />
        </group>
      ))}
      <Depot color={district.depotColor} />
      {targetDoor !== null && (
        <GoalBeam
          x={district.doors[targetDoor].spotX}
          z={district.doors[targetDoor].spotZ}
        />
      )}
    </>
  );
}

function Depot({ color }: { color: string }) {
  return (
    <>
      <SolidBox args={[2.6, 0.06, 2.6]} color={color} position={[0, 0.03, 0]} />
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

export const VanBody = forwardRef<
  Group,
  { position: [number, number, number]; yaw: number; color?: string }
>(function VanBody({ position, yaw, color = "#ff0000" }, ref) {
  return (
      <group ref={ref} position={position} rotation={[0, yaw, 0]}>
        <SolidBox args={[VAN.wide, 0.7, VAN.long]} color={color} position={[0, 0.45, 0]} />
        <SolidBox args={[VAN.wide * 0.9, 0.3, 0.06]} color="#123" position={[0, 0.6, VAN.long * 0.5]} />
      </group>
    );
  }
);

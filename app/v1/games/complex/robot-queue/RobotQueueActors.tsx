"use client";

import { forwardRef } from "react";
import type { Group } from "three";
import { SolidBox } from "@/components/v1/SolidBox";
import type { Level } from "./robotQueueLogic";

export const TILE = 1;

export function toWorld(level: Level, x: number, z: number): [number, number] {
  return [(x - (level.w - 1) * 0.5) * TILE, (z - (level.h - 1) * 0.5) * TILE];
}

export function dirYaw(dir: number) {
  return Math.PI - dir * Math.PI * 0.5;
}

export function Board({ level, collected }: { level: Level; collected: number }) {
  const [goalX, goalZ] = toWorld(level, level.goal.x, level.goal.z);
  const [startX, startZ] = toWorld(level, level.start.x, level.start.z);

  return (
    <>
      <SolidBox
        args={[level.w * TILE + 0.4, 0.2, level.h * TILE + 0.4]}
        color="#9aa3ad"
        position={[0, -0.2, 0]}
      />
      {level.tiles.map((row, z) =>
        row.map((tile, x) => {
          const [wx, wz] = toWorld(level, x, z);
          const key = `${x}-${z}`;
          if (tile === "o") {
            return (
              <group key={key}>
                <SolidBox args={[0.94, 0.1, 0.94]} color="#ff0000" position={[wx, -0.09, wz]} />
                <SolidBox args={[0.7, 0.1, 0.7]} color="#2a1414" position={[wx, -0.08, wz]} castShadow={false} />
              </group>
            );
          }
          const floor = (x + z) % 2 === 0 ? "#f3f5f7" : "#e4e9ee";
          return (
            <group key={key}>
              <SolidBox args={[0.96, 0.1, 0.96]} color={floor} position={[wx, -0.05, wz]} />
              {tile === "#" && <SolidBox args={[0.96, 0.9, 0.96]} color="#c9d3dd" position={[wx, 0.45, wz]} />}
              {tile === "c" && (
                <>
                  <SolidBox args={[0.7, 0.42, 0.7]} color="#e8d2b0" position={[wx, 0.21, wz]} />
                  <SolidBox args={[0.74, 0.06, 0.12]} color="#c4a67a" position={[wx, 0.3, wz]} castShadow={false} />
                </>
              )}
            </group>
          );
        })
      )}
      <SolidBox args={[0.8, 0.03, 0.8]} color="#d6ecff" position={[startX, 0.015, startZ]} castShadow={false} />
      <SolidBox args={[0.84, 0.04, 0.84]} color="#00ff00" position={[goalX, 0.02, goalZ]} castShadow={false} />
      <SolidBox args={[0.3, 2.4, 0.3]} color="#00ff00" position={[goalX, 1.2, goalZ]} opacity={0.25} castShadow={false} />
      {level.batteries.map((battery, index) => {
        if (collected & (1 << index)) return null;
        const [bx, bz] = toWorld(level, battery.x, battery.z);
        return (
          <group key={index} position={[bx, 0, bz]}>
            <SolidBox args={[0.26, 0.4, 0.26]} color="#ff9900" position={[0, 0.2, 0]} />
            <SolidBox args={[0.12, 0.08, 0.12]} color="#123" position={[0, 0.44, 0]} />
          </group>
        );
      })}
    </>
  );
}

export const RobotBody = forwardRef<Group, { position: [number, number, number]; yaw: number }>(
  function RobotBody({ position, yaw }, ref) {
    return (
      <group ref={ref} position={position} rotation={[0, yaw, 0]}>
        <SolidBox args={[0.56, 0.36, 0.56]} color="#0099ff" position={[0, 0.26, 0]} />
        <SolidBox args={[0.42, 0.3, 0.42]} color="#ffffff" position={[0, 0.6, 0]} />
        <SolidBox args={[0.3, 0.1, 0.06]} color="#123" position={[0, 0.63, 0.22]} />
        <SolidBox args={[0.04, 0.2, 0.04]} color="#9aa3ad" position={[0, 0.85, 0]} castShadow={false} />
        <SolidBox args={[0.1, 0.1, 0.1]} color="#ff0000" position={[0, 0.98, 0]} castShadow={false} />
        <SolidBox args={[0.12, 0.12, 0.6]} color="#123" position={[-0.3, 0.12, 0]} />
        <SolidBox args={[0.12, 0.12, 0.6]} color="#123" position={[0.3, 0.12, 0]} />
      </group>
    );
  }
);

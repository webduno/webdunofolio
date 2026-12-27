"use client";

import { forwardRef } from "react";
import type { Group } from "three";
import { SolidBox } from "@/components/v1/SolidBox";
import { HALF_WIDTH, wrap, type RaceTrack } from "./circuitRacerTrack";

export function Track({ track }: { track: RaceTrack }) {
  const start = track.points[0];

  return (
    <>
      <SolidBox args={[90, 0.16, 70]} color="#dff0d8" position={[0, -0.1, 0]} />
      {track.points.map((point, index) => {
        const next = track.points[wrap(index + 1)];
        const midX = (point.x + next.x) * 0.5;
        const midZ = (point.z + next.z) * 0.5;
        const kerb = index % 4 < 2 ? "#ff0000" : "#ffffff";
        return (
          <group key={index} position={[midX, 0, midZ]} rotation={[0, point.heading, 0]}>
            <SolidBox
              args={[HALF_WIDTH * 2, 0.04, point.len + 0.35]}
              color="#c4ccd4"
              position={[0, 0.0, 0]}
              castShadow={false}
            />
            {index % 2 === 0 && (
              <>
                <SolidBox
                  args={[0.4, 0.08, point.len * 2 + 0.2]}
                  color={kerb}
                  position={[-HALF_WIDTH - 0.2, 0.02, point.len * 0.5]}
                  castShadow={false}
                />
                <SolidBox
                  args={[0.4, 0.08, point.len * 2 + 0.2]}
                  color={kerb}
                  position={[HALF_WIDTH + 0.2, 0.02, point.len * 0.5]}
                  castShadow={false}
                />
              </>
            )}
          </group>
        );
      })}
      <group position={[start.x, 0.03, start.z]} rotation={[0, start.heading, 0]}>
        <SolidBox args={[HALF_WIDTH * 2, 0.04, 0.4]} color="#123" castShadow={false} />
        <SolidBox
          args={[HALF_WIDTH * 2, 0.045, 0.2]}
          color="#ffffff"
          position={[0, 0, 0.1]}
          castShadow={false}
        />
      </group>
      <group position={[start.x, 0, start.z]} rotation={[0, start.heading, 0]}>
        <SolidBox args={[0.3, 3, 0.3]} color="#9aa3ad" position={[-HALF_WIDTH - 0.9, 1.5, 0]} />
        <SolidBox args={[0.3, 3, 0.3]} color="#9aa3ad" position={[HALF_WIDTH + 0.9, 1.5, 0]} />
        <SolidBox args={[HALF_WIDTH * 2 + 2.1, 0.5, 0.3]} color="#123" position={[0, 3, 0]} />
      </group>
    </>
  );
}

export const Car = forwardRef<Group, { color: string; position?: [number, number, number]; heading?: number }>(
  function Car({ color, position = [0, 0, 0], heading = 0 }, ref) {
    return (
      <group ref={ref} position={position} rotation={[0, heading, 0]}>
        <SolidBox args={[1, 0.36, 1.9]} color={color} position={[0, 0.36, 0]} />
        <SolidBox args={[0.8, 0.3, 0.9]} color="#123" position={[0, 0.66, -0.15]} />
        <SolidBox args={[1.1, 0.08, 0.3]} color={color} position={[0, 0.62, -0.92]} />
        {[
          [-0.52, 0.62],
          [0.52, 0.62],
          [-0.52, -0.62],
          [0.52, -0.62],
        ].map(([x, z]) => (
          <SolidBox key={`${x}-${z}`} args={[0.18, 0.36, 0.4]} color="#123" position={[x, 0.18, z]} />
        ))}
      </group>
    );
  }
);

export const GRID_SLOTS = [
  { progress: -4, offset: -1.5 },
  { progress: -4, offset: 1.5 },
  { progress: -8, offset: -1.5 },
  { progress: -8, offset: 1.5 },
];

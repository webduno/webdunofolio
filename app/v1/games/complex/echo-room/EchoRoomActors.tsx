"use client";

import type { RefObject } from "react";
import type { Mesh } from "three";
import { SolidBox } from "@/components/v1/SolidBox";
import { DOOR_W, EXIT, GATE_COLORS, GHOST_OPACITY, ROOM, SPEED_COLOR, START, TOGGLE_COLORS, type Room } from "./echoRoomWorld";

export const DOOR_PLATE = { idle: "#9be59b", held: "#00ff00" };
export const GATE_PLATE_IDLE = ["#ffd8a8", "#e6c2ff"];
export const GHOST_PLATE = { idle: "#d7f0ff", held: "#7ad7ff" };

const WALL_H = 0.9;
const GATE_H = 1.2;

export function plateColor(opens: "door" | number, held: boolean, ghost = false) {
  if (ghost) return held ? GHOST_PLATE.held : GHOST_PLATE.idle;
  if (opens === "door") return held ? DOOR_PLATE.held : DOOR_PLATE.idle;
  return held ? GATE_COLORS[opens] : GATE_PLATE_IDLE[opens];
}

export function toggleColor(opens: number, active: boolean) {
  return active ? TOGGLE_COLORS[0] : TOGGLE_COLORS[1];
}

export function RoomScene({
  room,
  gateMeshes,
  plateMeshes,
  toggleMeshes,
  doorMesh,
}: {
  room: Room;
  gateMeshes: RefObject<(Mesh | null)[]>;
  plateMeshes: RefObject<(Mesh | null)[]>;
  toggleMeshes: RefObject<(Mesh | null)[]>;
  doorMesh: RefObject<Mesh | null>;
}) {
  const size = ROOM * 2;
  const side = (size - DOOR_W) * 0.5;

  return (
    <>
      <SolidBox args={[size + 0.4, 0.16, size + 0.4]} color="#e9edf1" position={[0, -0.08, 0]} />
      <SolidBox args={[size + 0.4, WALL_H, 0.2]} color="#9aa3ad" position={[0, WALL_H * 0.5, ROOM + 0.1]} />
      <SolidBox args={[0.2, WALL_H, size + 0.4]} color="#9aa3ad" position={[-ROOM - 0.1, WALL_H * 0.5, 0]} />
      <SolidBox args={[0.2, WALL_H, size + 0.4]} color="#9aa3ad" position={[ROOM + 0.1, WALL_H * 0.5, 0]} />
      <SolidBox
        args={[side + 0.2, WALL_H, 0.2]}
        color="#9aa3ad"
        position={[-ROOM - 0.1 + (side + 0.2) * 0.5, WALL_H * 0.5, -ROOM - 0.1]}
      />
      <SolidBox
        args={[side + 0.2, WALL_H, 0.2]}
        color="#9aa3ad"
        position={[ROOM + 0.1 - (side + 0.2) * 0.5, WALL_H * 0.5, -ROOM - 0.1]}
      />
      <SolidBox ref={doorMesh} args={[DOOR_W, 1.4, 0.16]} color="#5c6770" position={[0, 0.7, -ROOM - 0.1]} />
      <SolidBox args={[1.4, 0.04, 1.2]} color="#c9f2c9" position={[EXIT.x, 0.02, EXIT.z]} />
      <SolidBox args={[1.6, 0.03, 1]} color="#d6ecff" position={[START.x, 0.015, START.z]} />
      {room.walls.map((wall, index) => (
        <SolidBox
          key={`wall-${index}`}
          args={[wall.w, WALL_H, wall.d]}
          color="#c9d3dd"
          position={[wall.x, WALL_H * 0.5, wall.z]}
        />
      ))}
      {room.gates.map((gate, index) => (
        <group key={`gate-${index}`}>
          <SolidBox
            args={[gate.w, 0.03, gate.d]}
            color={GATE_COLORS[index]}
            position={[gate.x, 0.015, gate.z]}
            castShadow={false}
          />
          <SolidBox
            ref={(mesh) => {
              gateMeshes.current[index] = mesh;
            }}
            args={[gate.w, GATE_H, gate.d]}
            color={GATE_COLORS[index]}
            position={[gate.x, GATE_H * 0.5, gate.z]}
            opacity={0.85}
          />
        </group>
      ))}
      {room.plates.map((plate, index) => (
        <SolidBox
          key={`plate-${index}`}
          ref={(mesh) => {
            plateMeshes.current[index] = mesh;
          }}
          args={[1.1, 0.08, 1.1]}
          color={plateColor(plate.opens, false, plate.ghost)}
          position={[plate.x, 0.04, plate.z]}
          opacity={plate.ghost ? GHOST_OPACITY : 1}
        />
      ))}
      {room.plates.map((plate, index) => {
        if (plate.gateTwin === undefined || index > plate.gateTwin) return null;
        const twin = room.plates[plate.gateTwin];
        const dx = twin.x - plate.x;
        const dz = twin.z - plate.z;
        const length = Math.hypot(dx, dz);
        const angle = Math.atan2(dz, dx);
        return (
          <group key={`link-${index}`} position={[(plate.x + twin.x) / 2, 0.06, (plate.z + twin.z) / 2]} rotation={[0, -angle, 0]}>
            <SolidBox args={[length, 0.04, 0.18]} color={GATE_COLORS[plate.opens as number]} position={[0, 0, 0]} castShadow={false} />
          </group>
        );
      })}
      {(room.toggles ?? []).map((toggle, index) => (
        <SolidBox
          key={`toggle-${index}`}
          ref={(mesh) => {
            toggleMeshes.current[index] = mesh;
          }}
          args={[0.9, 0.14, 0.9]}
          color={toggleColor(toggle.opens, false)}
          position={[toggle.x, 0.07, toggle.z]}
        />
      ))}
      {(room.speedPads ?? []).map((pad, index) => (
        <SolidBox
          key={`pad-${index}`}
          args={[pad.w, 0.03, pad.d]}
          color={SPEED_COLOR}
          position={[pad.x, 0.015, pad.z]}
          castShadow={false}
        />
      ))}
    </>
  );
}

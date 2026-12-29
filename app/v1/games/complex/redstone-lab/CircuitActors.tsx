// CircuitActors — R3F pieces for the redstone board.
// Pattern: sim/city-builder + composite CityActors (SolidBox tile bodies,
// damp-driven camera rig). Signal color is the pure simulation's power
// level mapped to a hot red; the board itself never changes shape.
//
// Every element reads instantly: the Power Block wears a ⚡ badge, toggles
// stand up (on) or lie flat (off), rotatables (Repeater / NOT / AND / XOR)
// carry a chevron on the face they feed, AND/XOR show their two input
// posts, and wires grow arms toward powered neighbours so a circuit reads
// as one connected run at any camera angle.

"use client";

import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { Vector3, type PerspectiveCamera } from "three";
import type { OrbitControls as OrbitControlsImpl } from "three/examples/jsm/controls/OrbitControls.js";
import { damp } from "@/lib/v1/math/scalar.js";
import { SolidBox } from "@/components/v1/SolidBox";
import { elementById } from "./logic/elements";
import { DIRS, GRID, MAX_POWER, kindOf, type Cell, type Grid } from "./logic/simulation";

export const TILE = 1;
export const BOARD_EXTENT = GRID * TILE;

export function toWorld(x: number, z: number): [number, number] {
  return [(x - (GRID - 1) * 0.5) * TILE, (z - (GRID - 1) * 0.5) * TILE];
}

export function signalColor(power: number): string {
  if (power <= 0) return "#5c4632";
  const t = power / MAX_POWER;
  const r = Math.round(92 + (255 - 92) * t);
  const g = Math.round(35 + (96 - 35) * t);
  const b = Math.round(28 + (40 - 28) * t);
  return `rgb(${r},${g},${b})`;
}

export function BoardBase() {
  return (
    <>
      <SolidBox args={[BOARD_EXTENT + 1.6, 0.3, BOARD_EXTENT + 1.6]} color="#9aa3ad" position={[0, -0.22, 0]} />
      <SolidBox args={[BOARD_EXTENT, 0.1, BOARD_EXTENT]} color="#dce8d8" position={[0, -0.05, 0]} castShadow={false} />
    </>
  );
}

type BlockProps = { cell: Cell; x: number; z: number; power: number; grid?: Grid; powerMap?: number[][] };

function PowerBlock({ cell }: BlockProps) {
  const def = elementById(cell.el ?? "power");
  return (
    <group>
      <SolidBox args={[0.66, 0.56, 0.66]} color={def?.color ?? "#e63946"} position={[0, 0.35, 0]} />
      <SolidBox args={[0.34, 0.2, 0.34]} color="#fff" position={[0, 0.7, 0]} castShadow={false} />
      <Text color="#7f1d1d" fontSize={0.2} position={[0, 0.7, 0.18]} anchorX="center" anchorY="middle">
        ⚡
      </Text>
    </group>
  );
}

function Lamp({ cell, power }: BlockProps) {
  const lit = power > 0;
  const def = elementById(cell.el ?? "lamp");
  return (
    <group>
      <SolidBox args={[0.62, 0.5, 0.62]} color={lit ? "#ffca3a" : (def?.color ?? "#f3efe6")} position={[0, 0.32, 0]} />
      <SolidBox args={[0.66, 0.1, 0.66]} color={def?.accent ?? "#e8d2b0"} position={[0, 0.62, 0]} castShadow={false} />
      {lit ? (
        <pointLight color="#ffca3a" intensity={1.2} distance={2.2} position={[0, 0.9, 0]} />
      ) : null}
    </group>
  );
}

// Toggles: the Switch is a flat paddle that tips up when on; the Lever is
// a stick on a pivot (pulled toward -z = on, pushed to +z = off) so the
// two read differently at a glance.
function Toggle({ cell }: BlockProps) {
  const def = elementById(cell.el ?? "switch");
  const isLever = cell.el === "lever";
  if (isLever) {
    return (
      <group>
        <SolidBox args={[0.56, 0.36, 0.56]} color={def?.color ?? "#c9b896"} position={[0, 0.26, 0]} />
        <group rotation={[cell.on ? -0.9 : 0.9, 0, 0]} position={[0, 0.46, 0]}>
          <SolidBox args={[0.12, 0.44, 0.12]} color="#8a5a2b" position={[0, 0.2, 0]} castShadow={false} />
          <SolidBox args={[0.22, 0.14, 0.22]} color={cell.on ? "#e63946" : "#374151"} position={[0, 0.44, 0]} castShadow={false} />
        </group>
      </group>
    );
  }
  return (
    <group>
      <SolidBox args={[0.56, 0.42, 0.56]} color={def?.color ?? "#d9dde3"} position={[0, 0.28, 0]} />
      <group rotation={[(cell.on ? -1 : 1) * 0.5, 0, 0]} position={[0, 0.54, cell.on ? -0.14 : 0.14]}>
        <SolidBox args={[0.5, 0.1, 0.18]} color={cell.on ? "#e63946" : "#374151"} castShadow={false} />
      </group>
    </group>
  );
}

// Directional arrow head: a small wedge sitting on the face the element
// feeds (+z in the element's local frame, before the yaw rotation).
function FacingArrow({ color }: { color: string }) {
  return (
    <group>
      <SolidBox args={[0.24, 0.1, 0.16]} color={color} position={[0, 0.5, 0.34]} castShadow={false} />
      <SolidBox args={[0.12, 0.1, 0.18]} color={color} position={[0, 0.5, 0.48]} castShadow={false} />
    </group>
  );
}

function Repeater({ cell, power }: BlockProps) {
  const def = elementById(cell.el ?? "repeater");
  const yaw = cell.rot * (Math.PI / 2);
  const hot = signalColor(power);
  return (
    <group rotation={[0, yaw, 0]}>
      <SolidBox args={[0.7, 0.3, 0.5]} color={def?.color ?? "#9aa3ad"} position={[0, 0.22, 0]} />
      <SolidBox args={[0.5, 0.12, 0.2]} color={hot} position={[0, 0.42, 0]} castShadow={false} />
      <FacingArrow color={def?.accent ?? "#e63946"} />
    </group>
  );
}

function NotGate({ cell, power }: BlockProps) {
  const def = elementById(cell.el ?? "not");
  const yaw = cell.rot * (Math.PI / 2);
  const hot = signalColor(power);
  return (
    <group rotation={[0, yaw, 0]}>
      <SolidBox args={[0.62, 0.34, 0.62]} color={def?.color ?? "#456"} position={[0, 0.24, 0]} />
      <SolidBox args={[0.3, 0.14, 0.3]} color={hot} position={[0, 0.46, 0]} castShadow={false} />
      <SolidBox args={[0.12, 0.12, 0.12]} color={def?.accent ?? "#ffca3a"} position={[0, 0.5, 0.3]} castShadow={false} />
      <FacingArrow color="#ffca3a" />
    </group>
  );
}

// AND / XOR: a squat slab with an amber nub on the output face and two
// input posts on the sides. The posts are tinted by the live power of the
// side cells they read, so the truth table is visible on the board. A
// letter badge (& / ⊕) names the gate.
function LogicGate({ cell, x, z, grid, powerMap }: BlockProps) {
  const def = elementById(cell.el ?? "and");
  const isAnd = cell.el === "and";
  const yaw = cell.rot * (Math.PI / 2);
  const accent = def?.accent ?? (isAnd ? "#d9f99d" : "#e9d5ff");
  const inputHot = (dx: number, dz: number): string => {
    if (!grid || !powerMap) return "#374151";
    const nx = x + dx;
    const nz = z + dz;
    const p = powerMap[nz]?.[nx] ?? 0;
    return p > 0 ? "#e63946" : "#374151";
  };
  // Side cells in world space: local ±x are the perpendicular directions.
  const sideA = DIRS[((cell.rot + 1) % 4 + 4) % 4];
  const sideB = DIRS[((cell.rot + 3) % 4 + 4) % 4];
  return (
    <group rotation={[0, yaw, 0]}>
      <SolidBox args={[0.62, 0.34, 0.62]} color={def?.color ?? "#2f6f4e"} position={[0, 0.24, 0]} />
      <SolidBox args={[0.18, 0.16, 0.18]} color={inputHot(sideA.x, sideA.z)} position={[0.36, 0.3, 0]} castShadow={false} />
      <SolidBox args={[0.18, 0.16, 0.18]} color={inputHot(sideB.x, sideB.z)} position={[-0.36, 0.3, 0]} castShadow={false} />
      <SolidBox args={[0.12, 0.12, 0.12]} color={accent} position={[0, 0.5, 0.3]} castShadow={false} />
      <FacingArrow color={accent} />
      <Text color="#fff" fontSize={0.22} position={[0, 0.56, 0]} rotation={[-Math.PI / 2, 0, 0]} anchorX="center" anchorY="middle">
        {isAnd ? "&" : "⊕"}
      </Text>
    </group>
  );
}

// The wire slab plus arms toward every powered occupied neighbour, so a
// live run reads as one connected path. Arms inherit the wire's color
// gradient at their end cell's power.
function Wire({ x, z, grid, powerMap }: { x: number; z: number; grid?: Grid; powerMap?: number[][] }) {
  const hot = signalColor(powerMap?.[z]?.[x] ?? 0);
  const arms: { dx: number; dz: number; color: string }[] = [];
  if (grid && powerMap) {
    for (const dir of DIRS) {
      const nx = x + dir.x;
      const nz = z + dir.z;
      if (nx < 0 || nz < 0 || nx >= GRID || nz >= GRID) continue;
      if (!grid[nz][nx].el) continue;
      const p = powerMap[nz][nx];
      if (p <= 0) continue;
      arms.push({ dx: dir.x, dz: dir.z, color: signalColor(p) });
    }
  }
  return (
    <group>
      <SolidBox args={[0.78, 0.07, 0.78]} color="#7f1d1d" position={[0, 0.06, 0]} castShadow={false} />
      <SolidBox args={[0.6, 0.09, 0.6]} color={hot} position={[0, 0.1, 0]} castShadow={false} />
      {arms.map((arm, index) => (
        <SolidBox
          key={index}
          args={arm.dx !== 0 ? [0.42, 0.07, 0.2] : [0.2, 0.07, 0.42]}
          color={arm.color}
          position={[arm.dx * 0.48, 0.1, arm.dz * 0.48]}
          castShadow={false}
        />
      ))}
    </group>
  );
}

function Solid({ cell }: BlockProps) {
  const def = elementById(cell.el ?? "solid");
  return (
    <SolidBox args={[0.8, 0.7, 0.8]} color={def?.color ?? "#5c6770"} position={[0, 0.42, 0]} />
  );
}

export function CellBlock({ cell, x, z, power, grid, powerMap }: { cell: Cell; x: number; z: number; power: number; grid?: Grid; powerMap?: number[][] }) {
  const [wx, wz] = toWorld(x, z);
  const kind = kindOf(cell);
  if (!cell.el) return null;
  const props: BlockProps = { cell, x, z, power, grid, powerMap };
  return (
    <group position={[wx, 0, wz]}>
      {kind === "lamp" ? <Lamp {...props} /> : null}
      {kind === "toggle" ? <Toggle {...props} /> : null}
      {kind === "repeater" ? <Repeater {...props} /> : null}
      {kind === "not" ? <NotGate {...props} /> : null}
      {kind === "and" || kind === "xor" ? <LogicGate {...props} /> : null}
      {kind === "wire" ? <Wire x={x} z={z} grid={grid} powerMap={powerMap} /> : null}
      {kind === "source" ? <PowerBlock {...props} /> : null}
      {kind === "solid" ? <Solid {...props} /> : null}
    </group>
  );
}

export function HoverGhost({ x, z, rot, ok }: { x: number; z: number; rot: number; ok: boolean }) {
  const [wx, wz] = toWorld(x, z);
  const yaw = rot * (Math.PI / 2);
  return (
    <group position={[wx, 0.02, wz]} rotation={[0, yaw, 0]}>
      <SolidBox args={[0.8, 0.5, 0.8]} color={ok ? "#0099ff" : "#ff0000"} opacity={0.35} castShadow={false} receiveShadow={false} />
    </group>
  );
}

// ------- Camera modes: animate the shared OrbitControls to a preset -------
// The stage owns OrbitControls (makeDefault). A mode moves both the camera
// and its target; free orbit resumes the moment the mode is "orbit".

export type CameraMode = "orbit" | "top" | "iso" | "side";

export const CAMERA_MODES: { id: CameraMode; label: string }[] = [
  { id: "top", label: "Top" },
  { id: "iso", label: "Iso" },
  { id: "side", label: "Side" },
  { id: "orbit", label: "Orbit" },
];

const PRESETS: Record<Exclude<CameraMode, "orbit">, { position: [number, number, number]; target: [number, number, number]; fov: number }> = {
  top: { position: [0, 16, 0.01], target: [0, 0, 0], fov: 55 },
  iso: { position: [9, 9, 9], target: [0, 0, 0], fov: 50 },
  side: { position: [0, 2.2, 15], target: [0, 0.4, 0], fov: 50 },
};

export function CameraRig({ mode, spin }: { mode: CameraMode; spin: boolean }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const controls = useThree((state) => state.controls) as OrbitControlsImpl | null;
  const look = useRef(new Vector3(0, 0, 0));
  const framed = useRef<CameraMode | "">("");

  const preset = useMemo(() => (mode === "orbit" ? null : PRESETS[mode]), [mode]);

  // R3F cameras/controls are updated in place inside useFrame.
  /* eslint-disable react-hooks/immutability */
  useFrame((_, delta) => {
    if (!controls) return;
    if (mode === "orbit") {
      controls.autoRotate = spin;
      controls.autoRotateSpeed = 1.2;
      framed.current = "";
      return;
    }
    controls.autoRotate = false;
    if (!preset) return;
    const dt = Math.min(delta, 1 / 30);
    // damp() is already frame-rate aware enough at this scale; re-frame once,
    // then keep easing so user zoom/pan inside a preset still feels alive.
    camera.fov = damp(camera.fov, preset.fov, 4, dt);
    camera.position.x = damp(camera.position.x, preset.position[0], 4, dt);
    camera.position.y = damp(camera.position.y, preset.position[1], 4, dt);
    camera.position.z = damp(camera.position.z, preset.position[2], 4, dt);
    look.current.x = damp(look.current.x, preset.target[0], 4, dt);
    look.current.y = damp(look.current.y, preset.target[1], 4, dt);
    look.current.z = damp(look.current.z, preset.target[2], 4, dt);
    controls.target.copy(look.current);
    controls.update();
    camera.updateProjectionMatrix();
    framed.current = mode;
  });
  /* eslint-enable react-hooks/immutability */

  return null;
}

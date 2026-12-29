// CircuitActors — R3F pieces for the redstone board.
// Pattern: sim/city-builder + composite CityActors (SolidBox tile bodies,
// damp-driven camera rig). Signal color is the pure simulation's power
// level mapped to a hot red; the board itself never changes shape.

"use client";

import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { Vector3, type PerspectiveCamera } from "three";
import type { OrbitControls as OrbitControlsImpl } from "three/examples/jsm/controls/OrbitControls.js";
import { damp } from "@/lib/v1/math/scalar.js";
import { SolidBox } from "@/components/v1/SolidBox";
import { elementById } from "./logic/elements";
import { GRID, MAX_POWER, kindOf, type Cell } from "./logic/simulation";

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

type BlockProps = { cell: Cell; x: number; z: number; power: number };

function Torch({ cell, power }: BlockProps) {
  const yaw = cell.rot * (Math.PI / 2);
  const hot = signalColor(power);
  return (
    <group>
      <SolidBox args={[0.22, 0.5, 0.22]} color="#8a5a2b" position={[0, 0.32, -0.22]} castShadow={false} />
      <group rotation={[0, yaw, 0]}>
        <SolidBox args={[0.3, 0.22, 0.3]} color={hot} position={[0, 0.66, 0.12]} castShadow={false} />
      </group>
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

function SwitchBlock({ cell }: BlockProps) {
  const def = elementById(cell.el ?? "switch");
  return (
    <group>
      <SolidBox args={[0.56, 0.42, 0.56]} color={def?.color ?? "#d9dde3"} position={[0, 0.28, 0]} />
      <group rotation={[(cell.on ? -1 : 1) * 0.5, 0, 0]} position={[0, 0.54, cell.on ? -0.14 : 0.14]}>
        <SolidBox args={[0.5, 0.1, 0.18]} color={cell.on ? "#e63946" : "#374151"} castShadow={false} />
      </group>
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
      <SolidBox args={[0.16, 0.18, 0.06]} color={def?.accent ?? "#e63946"} position={[0.28, 0.4, 0.28]} castShadow={false} />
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
    </group>
  );
}

function Wire({ power }: BlockProps) {
  const hot = signalColor(power);
  return (
    <group>
      <SolidBox args={[0.78, 0.07, 0.78]} color="#7f1d1d" position={[0, 0.06, 0]} castShadow={false} />
      <SolidBox args={[0.6, 0.09, 0.6]} color={hot} position={[0, 0.1, 0]} castShadow={false} />
    </group>
  );
}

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

function Solid({ cell }: BlockProps) {
  const def = elementById(cell.el ?? "solid");
  return (
    <SolidBox args={[0.8, 0.7, 0.8]} color={def?.color ?? "#5c6770"} position={[0, 0.42, 0]} />
  );
}

export function CellBlock({ cell, x, z, power }: { cell: Cell; x: number; z: number; power: number }) {
  const [wx, wz] = toWorld(x, z);
  const kind = kindOf(cell);
  if (!cell.el) return null;
  return (
    <group position={[wx, 0, wz]}>
      {kind === "torch" ? <Torch cell={cell} x={x} z={z} power={power} /> : null}
      {kind === "lamp" ? <Lamp cell={cell} x={x} z={z} power={power} /> : null}
      {kind === "switch" ? <SwitchBlock cell={cell} x={x} z={z} power={power} /> : null}
      {kind === "repeater" ? <Repeater cell={cell} x={x} z={z} power={power} /> : null}
      {kind === "not" ? <NotGate cell={cell} x={x} z={z} power={power} /> : null}
      {kind === "wire" ? <Wire cell={cell} x={x} z={z} power={power} /> : null}
      {kind === "source" ? <PowerBlock cell={cell} x={x} z={z} power={power} /> : null}
      {kind === "solid" ? <Solid cell={cell} x={x} z={z} power={power} /> : null}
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
  { id: "orbit", label: "Orbit" },
  { id: "top", label: "Top" },
  { id: "iso", label: "Iso" },
  { id: "side", label: "Side" },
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

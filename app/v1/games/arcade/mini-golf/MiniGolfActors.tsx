"use client";

import { useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { Color, Fog, type Group, type Mesh } from "three";
import { damp } from "@/lib/v1/math/scalar.js";
import { SolidBox } from "@/components/v1/SolidBox";
import { gateDown, wallSegments, type CourseTheme, type Gate, type Hole } from "./miniGolfHoles";

const GATE_H = 0.35;
const AIM_DOTS = 10;

export type Aim = { active: boolean; dirX: number; dirZ: number; power: number };

// Applies the course theme to the scene background and fog.
export function SceneTheme({ theme }: { theme: CourseTheme }) {
  useFrame(({ scene }) => {
    scene.background = new Color(theme.background);
    scene.fog = new Fog(theme.fog, 30, 70);
  });
  return null;
}

function GateBar({ gate, time, color }: { gate: Gate; time: RefObject<number>; color: string }) {
  const mesh = useRef<Mesh>(null);

  useFrame((_, delta) => {
    const bar = mesh.current;
    if (!bar) return;
    const dt = Math.min(delta, 1 / 30);
    const target = gateDown(gate, time.current) ? GATE_H / 2 : 0.95;
    bar.position.y = damp(bar.position.y, target, 14, dt);
  });

  return (
    <SolidBox
      ref={mesh}
      args={[gate.w, GATE_H, gate.d]}
      color={color}
      position={[gate.x, GATE_H / 2, gate.z]}
    />
  );
}

export function Course({ hole, time, theme }: { hole: Hole; time: RefObject<number>; theme: CourseTheme }) {
  const walls = useMemo(() => wallSegments(hole), [hole]);
  const [cupX, cupZ] = hole.cup;

  return (
    <>
      {hole.greens.map((rect, index) => (
        <SolidBox
          key={`green-${index}`}
          args={[rect.w, 0.1, rect.d]}
          color={theme.green}
          position={[rect.x, -0.05, rect.z]}
          castShadow={false}
        />
      ))}
      {walls.map((wall, index) => (
        <SolidBox
          key={`wall-${index}`}
          args={[wall.w, 0.3, wall.d]}
          color={theme.wall}
          position={[wall.x, 0.1, wall.z]}
        />
      ))}
      {hole.sand?.map((rect, index) => (
        <SolidBox
          key={`sand-${index}`}
          args={[rect.w, 0.02, rect.d]}
          color={theme.sand}
          position={[rect.x, 0.01, rect.z]}
          castShadow={false}
        />
      ))}
      {hole.water?.map((rect, index) => (
        <SolidBox
          key={`water-${index}`}
          args={[rect.w, 0.02, rect.d]}
          color={theme.water}
          position={[rect.x, 0.01, rect.z]}
          castShadow={false}
        />
      ))}
      {hole.blocks?.map((rect, index) => (
        <SolidBox
          key={`block-${index}`}
          args={[rect.w, 0.35, rect.d]}
          color={theme.block}
          position={[rect.x, 0.175, rect.z]}
        />
      ))}
      {hole.gates?.map((gate, index) => (
        <GateBar key={`gate-${index}`} gate={gate} time={time} color={theme.gate} />
      ))}
      <SolidBox args={[0.42, 0.02, 0.42]} color="#123" position={[cupX, 0.012, cupZ]} castShadow={false} />
      <SolidBox args={[0.04, 1.3, 0.04]} color="#d9dde3" position={[cupX, 0.65, cupZ]} />
      <SolidBox args={[0.03, 0.26, 0.42]} color="#ff0000" position={[cupX, 1.15, cupZ - 0.21]} />
    </>
  );
}

export function AimDots({
  ball,
  aim,
}: {
  ball: RefObject<{ x: number; z: number }>;
  aim: RefObject<Aim>;
}) {
  const group = useRef<Group>(null);
  const dots = useRef<(Mesh | null)[]>([]);

  useFrame(() => {
    const holder = group.current;
    if (!holder) return;
    const { active, dirX, dirZ, power } = aim.current;
    holder.visible = active && power > 0.02;
    if (!holder.visible) return;
    const length = 0.4 + power * 3.2;
    dots.current.forEach((dot, index) => {
      if (!dot) return;
      const t = ((index + 1) / AIM_DOTS) * length;
      dot.position.set(ball.current.x + dirX * t, 0.1, ball.current.z + dirZ * t);
    });
  });

  return (
    <group ref={group} visible={false}>
      {Array.from({ length: AIM_DOTS }, (_, index) => (
        <SolidBox
          key={index}
          ref={(mesh) => {
            dots.current[index] = mesh;
          }}
          args={[0.09, 0.04, 0.09]}
          color={index === AIM_DOTS - 1 ? "#ff0000" : "#ffffff"}
          castShadow={false}
        />
      ))}
    </group>
  );
}

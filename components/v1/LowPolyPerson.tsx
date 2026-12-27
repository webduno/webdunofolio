"use client";

import type { ReactNode } from "react";

const SKINS = ["#f1c7a3", "#d9a37a", "#a8714a", "#6e4630"];
const HAIRS = ["#2b1d14", "#6b3e1e", "#c9a05a", "#8a8a8a", "#a33b22"];
const PANTS = ["#2b3a55", "#4a4a4a", "#5b4a3a", "#3d5a40"];
const CARRY_REACH = -1.25;

function pick(list: string[], seed: number) {
  return list[seed % list.length];
}

function seedOf(text: string) {
  let seed = 0;
  for (const char of text) seed = (seed * 31 + char.charCodeAt(0)) % 9973;
  return seed;
}

function Part({
  color,
  position,
  scale = [1, 1, 1],
  children,
}: {
  color: string;
  position: [number, number, number];
  scale?: [number, number, number];
  children: ReactNode;
}) {
  return (
    <mesh position={position} scale={scale} castShadow receiveShadow>
      {children}
      <meshStandardMaterial color={color} flatShading />
    </mesh>
  );
}

function Arm({ side, shirt, skin, carrying }: { side: 1 | -1; shirt: string; skin: string; carrying: boolean }) {
  return (
    <group position={[side * 0.27, 1.12, 0]} rotation={[carrying ? CARRY_REACH : 0, 0, carrying ? 0 : side * 0.08]}>
      <Part color={shirt} position={[0, -0.2, 0]} scale={[0.75, 2, 0.75]}>
        <sphereGeometry args={[0.1, 6, 4]} />
      </Part>
      <Part color={skin} position={[0, -0.42, 0]}>
        <sphereGeometry args={[0.06, 5, 4]} />
      </Part>
    </group>
  );
}

// Faces +z, like CapsuleBody, and stands about 1.55 tall at scale 1.
// Children ride on the body at the same scale, such as a hat on top of the head.
export function LowPolyPerson({
  shirt,
  scale = 1,
  apron = false,
  carrying = false,
  children,
}: {
  shirt: string;
  scale?: number;
  apron?: boolean;
  carrying?: boolean;
  children?: ReactNode;
}) {
  const seed = seedOf(shirt);
  const skin = pick(SKINS, seed);
  const hair = pick(HAIRS, seed >> 2);
  const pants = pick(PANTS, seed >> 4);

  return (
    <group scale={scale}>
      {[-1, 1].map((side) => (
        <group key={side} position={[side * 0.095, 0, 0]}>
          <Part color="#222831" position={[0, 0.04, 0.03]}>
            <boxGeometry args={[0.15, 0.08, 0.24]} />
          </Part>
          <Part color={pants} position={[0, 0.31, 0]}>
            <boxGeometry args={[0.14, 0.46, 0.16]} />
          </Part>
        </group>
      ))}
      <Part color={pants} position={[0, 0.6, 0]}>
        <boxGeometry args={[0.36, 0.18, 0.22]} />
      </Part>
      <Part color={shirt} position={[0, 0.9, 0]} scale={[1, 1.35, 0.75]}>
        <sphereGeometry args={[0.2, 8, 6]} />
      </Part>
      {apron && (
        <Part color="#f7f4ee" position={[0, 0.74, 0.15]}>
          <boxGeometry args={[0.3, 0.42, 0.02]} />
        </Part>
      )}
      <Arm side={-1} shirt={shirt} skin={skin} carrying={carrying} />
      <Arm side={1} shirt={shirt} skin={skin} carrying={carrying} />
      <Part color={skin} position={[0, 1.2, 0]}>
        <cylinderGeometry args={[0.06, 0.07, 0.1, 6]} />
      </Part>
      <Part color={skin} position={[0, 1.36, 0]}>
        <sphereGeometry args={[0.17, 8, 6]} />
      </Part>
      <Part color={hair} position={[0, 1.38, -0.01]}>
        <sphereGeometry args={[0.18, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.5]} />
      </Part>
      {[-1, 1].map((side) => (
        <Part key={side} color="#123" position={[side * 0.06, 1.37, 0.17]}>
          <boxGeometry args={[0.04, 0.05, 0.02]} />
        </Part>
      ))}
      {children}
    </group>
  );
}

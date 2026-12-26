"use client";

import { SolidBox } from "@/components/v1/SolidBox";

export function Pip({
  x,
  z,
  facing,
  carrying,
}: {
  x: number;
  z: number;
  facing: number;
  carrying: boolean;
}) {
  return (
    <group position={[x, 0, z]} rotation={[0, facing, 0]}>
      <SolidBox args={[0.2, 0.1, 0.28]} color="#333333" position={[-0.12, 0.05, 0.04]} />
      <SolidBox args={[0.2, 0.1, 0.28]} color="#333333" position={[0.12, 0.05, 0.04]} />
      <SolidBox args={[0.14, 0.22, 0.16]} color="#ff9900" position={[-0.12, 0.2, 0]} />
      <SolidBox args={[0.14, 0.22, 0.16]} color="#ff9900" position={[0.12, 0.2, 0]} />
      <SolidBox args={[0.46, 0.42, 0.32]} color="#ff8a65" position={[0, 0.5, 0]} />
      <SolidBox args={[0.1, 0.28, 0.1]} color="#ffd166" position={[-0.3, 0.48, 0.02]} />
      <SolidBox args={[0.1, 0.28, 0.1]} color="#ffd166" position={[0.3, 0.48, 0.02]} />
      <SolidBox args={[0.34, 0.3, 0.3]} color="#ffe0b2" position={[0, 0.84, 0.02]} />
      <SolidBox args={[0.05, 0.05, 0.04]} color="#123" position={[-0.08, 0.86, 0.17]} />
      <SolidBox args={[0.05, 0.05, 0.04]} color="#123" position={[0.08, 0.86, 0.17]} />
      <SolidBox args={[0.4, 0.08, 0.34]} color="#0099ff" position={[0, 1.02, 0]} />
      <SolidBox args={[0.22, 0.06, 0.16]} color="#0099ff" position={[0.16, 0.98, 0.16]} />
      <SolidBox args={[0.22, 0.28, 0.16]} color="#c47a3a" position={[0, 0.5, -0.24]} />
      {carrying && (
        <SolidBox args={[0.42, 0.32, 0.32]} color="#ff9900" position={[0, 0.42, 0.38]} />
      )}
    </group>
  );
}

export function LastBag({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <SolidBox args={[0.7, 0.42, 0.5]} color="#ff9900" position={[0, 0.21, 0]} />
      <SolidBox args={[0.74, 0.06, 0.12]} color="#f4f4f4" position={[0, 0.34, 0]} />
      <SolidBox args={[0.28, 0.14, 0.04]} color="#7ad7ff" position={[0.1, 0.18, 0.27]} />
    </group>
  );
}

export function DockDoor({ open }: { open: boolean }) {
  return (
    <group position={[0, 0, -3.35]}>
      <SolidBox args={[1.7, 2.1, 0.18]} color="#333333" position={[0, 1.05, 0]} />
      <group position={[open ? 0.72 : 0, 0, 0.08]} rotation={[0, open ? -1.1 : 0, 0]}>
        <SolidBox args={[1.35, 1.85, 0.1]} color="#c47a3a" position={[0, 0.95, 0]} />
        <SolidBox args={[0.12, 0.12, 0.08]} color="#ffd166" position={[0.46, 0.95, 0.08]} />
      </group>
    </group>
  );
}

"use client";

import { SolidBox } from "@/components/v1/SolidBox";

export function Wren({
  x,
  z,
  facing,
  flash,
}: {
  x: number;
  z: number;
  facing: number;
  flash: boolean;
}) {
  const body = flash ? "#ffffff" : "#ff8a65";
  return (
    <group position={[x, 0, z]} rotation={[0, facing, 0]}>
      <SolidBox args={[0.18, 0.1, 0.26]} color="#333333" position={[-0.12, 0.05, 0.04]} />
      <SolidBox args={[0.18, 0.1, 0.26]} color="#333333" position={[0.12, 0.05, 0.04]} />
      <SolidBox args={[0.42, 0.4, 0.3]} color={body} position={[0, 0.36, 0]} />
      <SolidBox args={[0.32, 0.28, 0.28]} color="#ffe0b2" position={[0, 0.7, 0.02]} />
      <SolidBox args={[0.05, 0.05, 0.04]} color="#123" position={[-0.08, 0.72, 0.16]} />
      <SolidBox args={[0.05, 0.05, 0.04]} color="#123" position={[0.08, 0.72, 0.16]} />
      <SolidBox args={[0.38, 0.08, 0.32]} color="#1f7a4d" position={[0, 0.88, 0]} />
      <SolidBox args={[0.08, 0.08, 0.42]} color="#cfd8dc" position={[0.28, 0.42, 0.18]} />
    </group>
  );
}

export function Crawler({ x, z, facing }: { x: number; z: number; facing: number }) {
  return (
    <group position={[x, 0, z]} rotation={[0, facing, 0]}>
      <SolidBox args={[0.16, 0.1, 0.16]} color="#5d1a1a" position={[-0.18, 0.05, 0.14]} />
      <SolidBox args={[0.16, 0.1, 0.16]} color="#5d1a1a" position={[0.18, 0.05, 0.14]} />
      <SolidBox args={[0.16, 0.1, 0.16]} color="#5d1a1a" position={[-0.18, 0.05, -0.14]} />
      <SolidBox args={[0.16, 0.1, 0.16]} color="#5d1a1a" position={[0.18, 0.05, -0.14]} />
      <SolidBox args={[0.5, 0.28, 0.42]} color="#c62828" position={[0, 0.24, 0]} />
      <SolidBox args={[0.08, 0.08, 0.04]} color="#ffd166" position={[-0.1, 0.28, 0.22]} />
      <SolidBox args={[0.08, 0.08, 0.04]} color="#ffd166" position={[0.1, 0.28, 0.22]} />
    </group>
  );
}

export function Sentry({ x, z, facing }: { x: number; z: number; facing: number }) {
  return (
    <group position={[x, 0, z]} rotation={[0, facing, 0]}>
      <SolidBox args={[0.18, 0.12, 0.24]} color="#333333" position={[-0.12, 0.06, 0.02]} />
      <SolidBox args={[0.18, 0.12, 0.24]} color="#333333" position={[0.12, 0.06, 0.02]} />
      <SolidBox args={[0.4, 0.5, 0.3]} color="#546e7a" position={[0, 0.4, 0]} />
      <SolidBox args={[0.3, 0.24, 0.26]} color="#cfd8dc" position={[0, 0.76, 0.02]} />
      <SolidBox args={[0.18, 0.06, 0.04]} color="#ff9900" position={[0, 0.78, 0.16]} />
      <SolidBox args={[0.1, 0.1, 0.36]} color="#90a4ae" position={[0.26, 0.46, 0.12]} />
    </group>
  );
}

export function Clerk({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <SolidBox args={[0.4, 0.42, 0.3]} color="#2e7d32" position={[0, 0.34, 0]} />
      <SolidBox args={[0.3, 0.26, 0.26]} color="#ffe0b2" position={[0, 0.68, 0.02]} />
      <SolidBox args={[0.36, 0.08, 0.3]} color="#ffd166" position={[0, 0.84, 0]} />
      <SolidBox args={[0.5, 0.16, 0.28]} color="#e8d2b0" position={[0, 0.16, 0.32]} />
    </group>
  );
}

export function Warden({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <SolidBox args={[0.42, 0.48, 0.3]} color="#1565c0" position={[0, 0.38, 0]} />
      <SolidBox args={[0.3, 0.26, 0.26]} color="#ffe0b2" position={[0, 0.74, 0.02]} />
      <SolidBox args={[0.38, 0.1, 0.32]} color="#0d47a1" position={[0, 0.92, 0]} />
    </group>
  );
}

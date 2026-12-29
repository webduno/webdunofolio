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

export function Spitter({ x, z, facing }: { x: number; z: number; facing: number }) {
  return (
    <group position={[x, 0, z]} rotation={[0, facing, 0]}>
      <SolidBox args={[0.16, 0.1, 0.2]} color="#263238" position={[-0.14, 0.05, 0.1]} />
      <SolidBox args={[0.16, 0.1, 0.2]} color="#263238" position={[0.14, 0.05, 0.1]} />
      <SolidBox args={[0.44, 0.34, 0.4]} color="#7e57c2" position={[0, 0.27, 0]} />
      <SolidBox args={[0.3, 0.24, 0.3]} color="#9575cd" position={[0, 0.56, 0.02]} />
      <SolidBox args={[0.18, 0.1, 0.16]} color="#d1c4e9" position={[0, 0.5, 0.24]} />
      <SolidBox args={[0.16, 0.12, 0.2]} color="#311b92" position={[0, 0.48, 0.36]} />
    </group>
  );
}

export function Dasher({ x, z, facing }: { x: number; z: number; facing: number }) {
  return (
    <group position={[x, 0, z]} rotation={[0, facing, 0]}>
      <SolidBox args={[0.16, 0.1, 0.24]} color="#263238" position={[-0.16, 0.05, -0.08]} />
      <SolidBox args={[0.16, 0.1, 0.24]} color="#263238" position={[0.16, 0.05, -0.08]} />
      <SolidBox args={[0.38, 0.3, 0.5]} color="#fb8c00" position={[0, 0.25, 0]} />
      <SolidBox args={[0.28, 0.22, 0.26]} color="#ffa726" position={[0, 0.44, 0.18]} />
      <SolidBox args={[0.06, 0.06, 0.05]} color="#123" position={[-0.07, 0.46, 0.32]} />
      <SolidBox args={[0.06, 0.06, 0.05]} color="#123" position={[0.07, 0.46, 0.32]} />
      <SolidBox args={[0.08, 0.2, 0.08]} color="#e65100" position={[-0.14, 0.42, -0.22]} />
      <SolidBox args={[0.08, 0.2, 0.08]} color="#e65100" position={[0.14, 0.42, -0.22]} />
    </group>
  );
}

export function Brute({ x, z, facing }: { x: number; z: number; facing: number }) {
  return (
    <group position={[x, 0, z]} rotation={[0, facing, 0]}>
      <SolidBox args={[0.24, 0.14, 0.3]} color="#1b1b1b" position={[-0.18, 0.07, 0.04]} />
      <SolidBox args={[0.24, 0.14, 0.3]} color="#1b1b1b" position={[0.18, 0.07, 0.04]} />
      <SolidBox args={[0.68, 0.66, 0.48]} color="#6d4c41" position={[0, 0.48, 0]} />
      <SolidBox args={[0.42, 0.34, 0.34]} color="#8d6e63" position={[0, 0.95, 0.02]} />
      <SolidBox args={[0.07, 0.07, 0.05]} color="#ffd54f" position={[-0.11, 0.98, 0.2]} />
      <SolidBox args={[0.07, 0.07, 0.05]} color="#ffd54f" position={[0.11, 0.98, 0.2]} />
      <SolidBox args={[0.2, 0.26, 0.2]} color="#4e342e" position={[-0.46, 0.5, 0.08]} />
      <SolidBox args={[0.2, 0.26, 0.2]} color="#4e342e" position={[0.46, 0.5, 0.08]} />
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

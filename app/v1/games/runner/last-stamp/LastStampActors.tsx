"use client";

import { SolidBox } from "@/components/v1/SolidBox";

export function Pip({
  x,
  y,
  tilt = 0,
  hidden = false,
}: {
  x: number;
  y: number;
  tilt?: number;
  hidden?: boolean;
}) {
  if (hidden) return null;

  return (
    <group position={[x, y, 0]} rotation={[0, 0, tilt]}>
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
      <SolidBox args={[0.16, 0.08, 0.08]} color="#ffd166" position={[0, 0.62, -0.3]} />
    </group>
  );
}

export function ParcelFoe({ x, y }: { x: number; y: number }) {
  return (
    <group position={[x, y, 0]}>
      <SolidBox args={[0.7, 0.52, 0.5]} color="#ff9900" position={[0, 0.26, 0]} />
      <SolidBox args={[0.74, 0.06, 0.12]} color="#f4f4f4" position={[0, 0.4, 0]} />
      <SolidBox args={[0.12, 0.06, 0.54]} color="#f4f4f4" position={[0, 0.4, 0]} />
      <SolidBox args={[0.28, 0.16, 0.04]} color="#7ad7ff" position={[0.12, 0.22, 0.27]} />
      <SolidBox args={[0.08, 0.08, 0.04]} color="#123" position={[-0.14, 0.3, 0.27]} />
      <SolidBox args={[0.08, 0.08, 0.04]} color="#123" position={[0.14, 0.3, 0.27]} />
    </group>
  );
}

export function EnvelopeFoe({ x, y }: { x: number; y: number }) {
  return (
    <group position={[x, y, 0]}>
      <SolidBox args={[0.86, 0.28, 0.12]} color="#ffffff" position={[0, 0.14, 0]} />
      <group position={[0, 0.28, 0.02]} rotation={[0.5, 0, 0]}>
        <SolidBox args={[0.7, 0.08, 0.1]} color="#ff8a65" />
      </group>
      <SolidBox args={[0.12, 0.12, 0.06]} color="#ff0000" position={[0, 0.16, 0.08]} />
      <SolidBox args={[0.06, 0.06, 0.04]} color="#123" position={[-0.18, 0.16, 0.08]} />
      <SolidBox args={[0.06, 0.06, 0.04]} color="#123" position={[0.18, 0.16, 0.08]} />
    </group>
  );
}

export function StampFoe({ x, y }: { x: number; y: number }) {
  return (
    <group position={[x, y, 0]}>
      <SolidBox args={[0.42, 0.28, 0.36]} color="#ff0000" position={[0, 0.14, 0]} />
      <SolidBox args={[0.12, 0.28, 0.12]} color="#333333" position={[0, 0.4, 0]} />
      <SolidBox args={[0.28, 0.08, 0.18]} color="#333333" position={[0, 0.56, 0]} />
      <SolidBox args={[0.08, 0.08, 0.04]} color="#ffffff" position={[-0.1, 0.16, 0.2]} />
      <SolidBox args={[0.08, 0.08, 0.04]} color="#ffffff" position={[0.1, 0.16, 0.2]} />
      <SolidBox args={[0.04, 0.04, 0.03]} color="#123" position={[-0.1, 0.16, 0.23]} />
      <SolidBox args={[0.04, 0.04, 0.03]} color="#123" position={[0.1, 0.16, 0.23]} />
    </group>
  );
}

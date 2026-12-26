"use client";

import { SolidBox } from "@/components/v1/SolidBox";

export function Tank({
  yaw,
  pitch,
}: {
  yaw: number;
  pitch: number;
}) {
  return (
    <group position={[0, 0, 0]} rotation={[0, yaw, 0]}>
      <SolidBox args={[0.28, 0.16, 0.28]} color="#333333" position={[-0.38, 0.08, 0.32]} />
      <SolidBox args={[0.28, 0.16, 0.28]} color="#333333" position={[0.38, 0.08, 0.32]} />
      <SolidBox args={[0.28, 0.16, 0.28]} color="#333333" position={[-0.38, 0.08, -0.32]} />
      <SolidBox args={[0.28, 0.16, 0.28]} color="#333333" position={[0.38, 0.08, -0.32]} />
      <SolidBox args={[0.9, 0.42, 1.05]} color="#0072bc" position={[0, 0.34, 0]} />
      <SolidBox args={[0.42, 0.28, 0.42]} color="#00aeef" position={[0, 0.64, -0.08]} />
      <group position={[0, 0.58, 0.2]} rotation={[-pitch, 0, 0]}>
        <SolidBox args={[0.16, 0.16, 0.7]} color="#f4f4f4" position={[0, 0, 0.42]} />
      </group>
    </group>
  );
}

export function Ball({ x, y, z }: { x: number; y: number; z: number }) {
  return <SolidBox args={[0.32, 0.32, 0.32]} color="#ff9900" position={[x, y, z]} />;
}

export function Goal({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <SolidBox args={[1.15, 1.15, 1.15]} color="#c62828" position={[0, 0.58, 0]} />
      <SolidBox args={[0.42, 0.42, 0.42]} color="#ffd166" position={[0, 1.28, 0]} />
    </group>
  );
}

export function Guideline({ points }: { points: [number, number, number][] }) {
  return (
    <>
      {points.map((point, index) => (
        <SolidBox
          key={`${point[0]}-${point[2]}-${index}`}
          args={[0.1, 0.1, 0.1]}
          color="#f0fcff"
          position={point}
          castShadow={false}
        />
      ))}
    </>
  );
}

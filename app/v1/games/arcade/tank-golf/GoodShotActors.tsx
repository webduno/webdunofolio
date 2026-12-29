"use client";

import { useMemo } from "react";
import { BufferGeometry, Float32BufferAttribute } from "three";
import { SolidBox } from "@/components/v1/SolidBox";
import type { Platform, PortalPair, Ramp } from "./goodShotHoles";

/** Wedge geometry whose top face matches the ramp heightfield in surfaceYAt (rises toward +Z locally). */
function wedgeGeometry(w: number, d: number, h: number) {
  const x0 = -w / 2;
  const x1 = w / 2;
  const z0 = -d / 2;
  const z1 = d / 2;
  // Corners: A(-,0,-) B(+,0,-) C(+,0,+) D(-,0,+) E(-,h,+) F(+,h,+)
  const A: [number, number, number] = [x0, 0, z0];
  const B: [number, number, number] = [x1, 0, z0];
  const C: [number, number, number] = [x1, 0, z1];
  const D: [number, number, number] = [x0, 0, z1];
  const E: [number, number, number] = [x0, h, z1];
  const F: [number, number, number] = [x1, h, z1];
  const tris: number[] = [
    // slope top (normal up/back)
    ...A, ...F, ...B, ...A, ...E, ...F,
    // back face (normal +Z)
    ...D, ...F, ...C, ...D, ...E, ...F,
    // bottom (normal -Y)
    ...A, ...C, ...D, ...A, ...B, ...C,
    // left triangle (normal -X)
    ...A, ...D, ...E,
    // right triangle (normal +X)
    ...B, ...F, ...C,
  ];
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(tris, 3));
  geo.computeVertexNormals();
  return geo;
}

export function PlatformBlock({ x, z, w, d, h, y = 0 }: Platform) {
  const trim = Math.min(0.14, h * 0.4);
  return (
    <group position={[x, y, z]}>
      <SolidBox args={[w, h, d]} color="#b9c4d0" position={[0, h / 2, 0]} />
      <SolidBox args={[w * 1.02, trim, d * 1.02]} color="#eef3f8" position={[0, h - trim / 2, 0]} />
      <SolidBox args={[w * 0.94, 0.05, d * 0.94]} color="#8fd18a" position={[0, h + 0.02, 0]} />
    </group>
  );
}

export function RampBlock({ x, z, w, d, h, dir = "north", y = 0 }: Ramp) {
  const geo = useMemo(() => wedgeGeometry(w, d, h), [w, d, h]);
  const rotY = dir === "north" ? 0 : dir === "south" ? Math.PI : dir === "east" ? -Math.PI / 2 : Math.PI / 2;
  return (
    <group position={[x, y, z]} rotation={[0, rotY, 0]}>
      <mesh geometry={geo} castShadow receiveShadow>
        <meshStandardMaterial color="#7ad7ff" side={2} />
      </mesh>
      <SolidBox args={[0.12, h, 0.12]} color="#456" position={[-w / 2 + 0.06, h / 2, d / 2 - 0.06]} />
      <SolidBox args={[0.12, h, 0.12]} color="#456" position={[w / 2 - 0.06, h / 2, d / 2 - 0.06]} />
      <SolidBox args={[0.18, 0.18, 0.18]} color="#ffd166" position={[-w / 2 + 0.06, h + 0.09, d / 2 - 0.06]} />
      <SolidBox args={[0.18, 0.18, 0.18]} color="#ffd166" position={[w / 2 - 0.06, h + 0.09, d / 2 - 0.06]} />
    </group>
  );
}

function PortalGate({ x, z, y = 0, phase }: { x: number; z: number; y?: number; phase: number }) {
  return (
    <group position={[x, y, z]}>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.72, 0]} castShadow>
        <torusGeometry args={[0.62, 0.09, 10, 24]} />
        <meshStandardMaterial color="#b388ff" emissive="#7b1fa2" emissiveIntensity={0.7} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.72, 0]}>
        <circleGeometry args={[0.55, 24]} />
        <meshStandardMaterial color="#e1bee7" transparent opacity={0.55} emissive="#ba68c8" emissiveIntensity={0.35} />
      </mesh>
      <SolidBox args={[0.16, 0.5, 0.16]} color="#5e35b1" position={[-0.62, 0.25, 0]} />
      <SolidBox args={[0.16, 0.5, 0.16]} color="#5e35b1" position={[0.62, 0.25, 0]} />
      <SolidBox args={[0.18, 0.18, 0.18]} color={phase ? "#ffd166" : "#ffffff"} position={[0, 1.48, 0]} />
    </group>
  );
}

export function PortalPairBlock({ pair }: { pair: PortalPair }) {
  return (
    <>
      <PortalGate x={pair.a.x} z={pair.a.z} y={pair.a.y ?? 0} phase={0} />
      <PortalGate x={pair.b.x} z={pair.b.z} y={pair.b.y ?? 0} phase={1} />
    </>
  );
}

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

export function Goal({ x, z, y = 0, size = 1.15 }: { x: number; z: number; y?: number; size?: number }) {
  return (
    <group position={[x, y, z]}>
      <SolidBox args={[size, size, size]} color="#c62828" position={[0, size / 2, 0]} />
      <SolidBox
        args={[size * 0.36, size * 0.36, size * 0.36]}
        color="#ffd166"
        position={[0, size + size * 0.18, 0]}
      />
    </group>
  );
}

export function Tree({ x, z, y = 0 }: { x: number; z: number; y?: number }) {
  return (
    <group position={[x, y, z]}>
      <SolidBox args={[0.22, 0.9, 0.22]} color="#8b5a2b" position={[0, 0.45, 0]} />
      <SolidBox args={[0.95, 0.95, 0.95]} color="#3d9b4f" position={[0, 1.35, 0]} />
    </group>
  );
}

export function Bumper({ x, z, y = 0 }: { x: number; z: number; y?: number }) {
  return (
    <group position={[x, y, z]}>
      <SolidBox args={[0.55, 0.9, 0.55]} color="#ff9900" position={[0, 0.45, 0]} />
      <SolidBox args={[0.55, 0.18, 0.55]} color="#ffffff" position={[0, 0.82, 0]} />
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

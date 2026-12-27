"use client";

import { forwardRef, type ReactNode } from "react";
import type { Group } from "three";

type CapsuleBodyProps = {
  radius?: number;
  height?: number;
  color?: string;
  opacity?: number;
  position?: [number, number, number];
  children?: ReactNode;
};

export const CapsuleBody = forwardRef<Group, CapsuleBodyProps>(function CapsuleBody(
  { radius = 0.3, height = 0.8, color = "#ff9900", opacity = 1, position = [0, 0, 0], children },
  ref
) {
  const seeThrough = opacity < 1;

  return (
    <group ref={ref} position={position}>
      <mesh position={[0, radius + height * 0.5, 0]} castShadow={!seeThrough} receiveShadow>
        <capsuleGeometry args={[radius, height, 6, 16]} />
        <meshStandardMaterial color={color} transparent={seeThrough} opacity={opacity} depthWrite={!seeThrough} />
      </mesh>
      <mesh position={[0, radius + height * 0.78, radius * 0.82]} castShadow={!seeThrough}>
        <boxGeometry args={[radius * 1.3, radius * 0.45, radius * 0.4]} />
        <meshStandardMaterial color="#123" transparent={seeThrough} opacity={opacity} depthWrite={!seeThrough} />
      </mesh>
      {children}
    </group>
  );
});

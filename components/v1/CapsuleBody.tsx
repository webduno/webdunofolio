"use client";

import { forwardRef, type ReactNode } from "react";
import type { Group } from "three";

type CapsuleBodyProps = {
  radius?: number;
  height?: number;
  color?: string;
  position?: [number, number, number];
  children?: ReactNode;
};

export const CapsuleBody = forwardRef<Group, CapsuleBodyProps>(function CapsuleBody(
  { radius = 0.3, height = 0.8, color = "#ff9900", position = [0, 0, 0], children },
  ref
) {
  return (
    <group ref={ref} position={position}>
      <mesh position={[0, radius + height * 0.5, 0]} castShadow receiveShadow>
        <capsuleGeometry args={[radius, height, 6, 16]} />
        <meshStandardMaterial color={color} />
      </mesh>
      <mesh position={[0, radius + height * 0.78, radius * 0.82]} castShadow>
        <boxGeometry args={[radius * 1.3, radius * 0.45, radius * 0.4]} />
        <meshStandardMaterial color="#123" />
      </mesh>
      {children}
    </group>
  );
});

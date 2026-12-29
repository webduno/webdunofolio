"use client";

import { forwardRef } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import type { Mesh } from "three";

type SolidCylinderProps = {
  args?: [number, number, number] | [number, number, number, number];
  color?: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  castShadow?: boolean;
  receiveShadow?: boolean;
  scale?: number;
  opacity?: number;
  onClick?: (event: ThreeEvent<MouseEvent>) => void;
};

export const SolidCylinder = forwardRef<Mesh, SolidCylinderProps>(function SolidCylinder(
  {
    args = [0.5, 0.5, 1, 24],
    color = "#ff9900",
    position = [0, 0, 0],
    rotation = [0, 0, 0],
    castShadow = true,
    receiveShadow = true,
    scale = 1,
    opacity = 1,
    onClick,
  },
  ref
) {
  return (
    <mesh
      ref={ref}
      position={position}
      rotation={rotation}
      scale={scale}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
      onClick={onClick}
    >
      <cylinderGeometry args={args} />
      <meshStandardMaterial
        color={color}
        transparent={opacity < 1}
        opacity={opacity}
        depthWrite={opacity >= 1}
      />
    </mesh>
  );
});

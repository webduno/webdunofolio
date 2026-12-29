"use client";

import { forwardRef } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import type { Mesh } from "three";

type SolidBoxProps = {
  args?: [number, number, number];
  color?: string;
  position?: [number, number, number];
  castShadow?: boolean;
  receiveShadow?: boolean;
  scale?: number;
  opacity?: number;
  onClick?: (event: ThreeEvent<MouseEvent>) => void;
  onPointerOver?: (event: ThreeEvent<PointerEvent>) => void;
  onPointerOut?: (event: ThreeEvent<PointerEvent>) => void;
};

export const SolidBox = forwardRef<Mesh, SolidBoxProps>(function SolidBox(
  {
    args = [1, 1, 1],
    color = "#ff9900",
    position = [0, 0, 0],
    castShadow = true,
    receiveShadow = true,
    scale = 1,
    opacity = 1,
    onClick,
    onPointerOver,
    onPointerOut,
  },
  ref
) {
  return (
    <mesh
      ref={ref}
      position={position}
      scale={scale}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
      onClick={onClick}
      onPointerOver={onPointerOver}
      onPointerOut={onPointerOut}
    >
      <boxGeometry args={args} />
      <meshStandardMaterial
        color={color}
        transparent={opacity < 1}
        opacity={opacity}
        depthWrite={opacity >= 1}
      />
    </mesh>
  );
});

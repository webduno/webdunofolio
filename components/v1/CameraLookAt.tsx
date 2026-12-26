"use client";

import { useFrame, useThree } from "@react-three/fiber";

type CameraLookAtProps = {
  target?: [number, number, number];
};

export function CameraLookAt({ target = [0, 0, 0] }: CameraLookAtProps) {
  const { camera } = useThree();

  useFrame(() => {
    camera.lookAt(target[0], target[1], target[2]);
  });

  return null;
}

"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { damp } from "@/lib/v1/math/scalar.js";

type ChaseCameraProps = {
  targetX: { current: number };
  height?: number;
  distance?: number;
  lookAhead?: number;
};

export function ChaseCamera({
  targetX,
  height = 3.4,
  distance = 7.2,
  lookAhead = -4,
}: ChaseCameraProps) {
  const { camera } = useThree();

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    // R3F cameras are updated in place inside useFrame.
    // eslint-disable-next-line react-hooks/immutability
    camera.position.x = damp(camera.position.x, targetX.current, 6, dt);
    camera.position.y = height;
    camera.position.z = distance;
    camera.lookAt(targetX.current, 0.45, lookAhead);
  });

  return null;
}

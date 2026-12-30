"use client";

import { useFrame, useThree } from "@react-three/fiber";
import type { PerspectiveCamera } from "three";
import { damp } from "@/lib/v1/math/scalar.js";

type ThirdPersonCameraProps = {
  target: { current: { x: number; z: number } };
  yaw: { current: number };
  // Optional vertical tilt: positive raises the camera (looks down),
  // negative lowers it (looks up). Absent means level, as before.
  pitch?: { current: number };
  distance?: number;
  height?: number;
  lookHeight?: number;
  fov?: number;
  blocked?: (x: number, z: number) => boolean;
};

export function ThirdPersonCamera({
  target,
  yaw,
  pitch,
  distance = 4.2,
  height = 2.6,
  lookHeight = 0.9,
  fov = 60,
  blocked,
}: ThirdPersonCameraProps) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const backX = -Math.sin(yaw.current);
    const backZ = -Math.cos(yaw.current);
    let reach = distance;
    if (blocked) {
      for (let step = 0.4; step <= distance; step += 0.2) {
        if (!blocked(target.current.x + backX * step, target.current.z + backZ * step)) continue;
        reach = Math.max(0.8, step - 0.3);
        break;
      }
    }

    const tilt = pitch?.current ?? 0;
    const horiz = Math.cos(tilt);

    // R3F cameras are updated in place inside useFrame.
    // eslint-disable-next-line react-hooks/immutability
    camera.fov = damp(camera.fov, fov, 6, dt);
    // eslint-disable-next-line react-hooks/immutability
    camera.position.x = damp(camera.position.x, target.current.x + backX * reach * horiz, 8, dt);
    camera.position.y = damp(camera.position.y, height + Math.sin(tilt) * reach, 8, dt);
    camera.position.z = damp(camera.position.z, target.current.z + backZ * reach * horiz, 8, dt);
    camera.lookAt(target.current.x, lookHeight, target.current.z);
    camera.updateProjectionMatrix();
  });

  return null;
}

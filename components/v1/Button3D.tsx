"use client";

import type { ThreeEvent } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { SolidBox } from "./SolidBox";

export function Button3D({
  args,
  position,
  rotation = [0, 0, 0],
  color = "#eef3f8",
  ink = "#123",
  label,
  fontSize = 0.14,
  onPress,
}: {
  args: [number, number, number];
  position: [number, number, number];
  rotation?: [number, number, number];
  color?: string;
  ink?: string;
  label: string;
  fontSize?: number;
  onPress: () => void;
}) {
  const press = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    onPress();
  };

  return (
    <group position={position} rotation={rotation}>
      <SolidBox args={args} color={color} onClick={press} />
      <Text
        color={ink}
        fontSize={fontSize}
        position={[0, 0, args[2] / 2 + 0.01]}
        anchorX="center"
        anchorY="middle"
        onClick={press}
      >
        {label}
      </Text>
    </group>
  );
}

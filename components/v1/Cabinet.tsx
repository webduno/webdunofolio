"use client";

import type { ReactNode } from "react";
import { Text } from "@react-three/drei";
import { toScore } from "@/lib/v1/math/scalar.js";
import { SolidBox } from "./SolidBox";
import { useGameCore } from "./GameCore";

type CabinetProps = {
  score: number;
  best: number;
  playing: boolean;
  prompt?: string;
  onStart: () => void;
  children: ReactNode;
};

export function Cabinet({
  score,
  best,
  playing,
  prompt = "Click the \n BLUE Button \n to Play",
  onStart,
  children,
}: CabinetProps) {
  const { playSoundEffect, showSnackbar } = useGameCore();

  const handleStart = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    if (playing) {
      playSoundEffect("/v1/sfx/short/badbip.wav");
      showSnackbar("Game is already in progress!");
      return;
    }
    onStart();
  };

  return (
    <group position={[0, 0, -2]}>
      <group position={[0.5, -0.25, 2.8]} rotation={[0, Math.PI, 0]}>
        <Text
          color="#0099ff"
          fontSize={playing ? 0.4 : 0.1}
          onClick={handleStart}
          rotation={[-Math.PI / 2, 0, Math.PI]}
          position={[0.05, -0.774, 1]}
        >
          {playing ? String(toScore(score)) : prompt}
        </Text>
        {best > 0 && (
          <Text
            color="#ff9900"
            fontSize={0.65}
            position={[0.9, -0.76, 0.9]}
            rotation={[-Math.PI / 2, 0, Math.PI]}
          >
            {toScore(best)}
          </Text>
        )}
      </group>

      <group position={[0, -1.1, 1.45]}>
        <SolidBox args={[1.8, 0.12, 1.4]} color="#eee" />
      </group>
      <group position={[0, 0, 0.9]}>
        <SolidBox args={[2.1, 1.62, 0.15]} color="#333" />
      </group>

      <group position={[0, 0, 1]}>
        <SolidBox
          args={[0.6, 0.2, 0.3]}
          color="#0099ff"
          position={[0.5, -1.01, 0.3]}
          onClick={handleStart}
        />
        {children}
      </group>
    </group>
  );
}

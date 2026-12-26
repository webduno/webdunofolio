"use client";

import { useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { keepBest, toScore } from "@/lib/v1/math/scalar.js";
import { CameraLookAt } from "@/components/v1/CameraLookAt";
import { GameHud } from "@/components/v1/GameHud";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore } from "@/components/v1/GameCore";

const ROUND_TIME = 3;
const MAX_ROUNDS = 5;

type Swatch = { hue: number; saturation: number; color: string };

function makeSwatch(): Swatch {
  const hue = Math.random() * 360;
  const saturation = Math.random() * 100;
  return {
    hue,
    saturation,
    color: `hsl(${hue}, ${saturation}%, 50%)`,
  };
}

export function ColorCalibrationGame() {
  const { playSoundEffect, showSnackbar } = useGameCore();
  const playingRef = useRef(false);
  const swatchRef = useRef<Swatch>(makeSwatch());
  const answeredRef = useRef(false);
  const roundRef = useRef(1);
  const timerRef = useRef(0);
  const scoreRef = useRef(0);
  const missesRef = useRef(0);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [round, setRound] = useState(1);
  const [misses, setMisses] = useState(0);
  const [swatch, setSwatch] = useState<Swatch>(makeSwatch());

  const syncView = () => {
    setScore(toScore(scoreRef.current));
    setMisses(missesRef.current);
    setRound(roundRef.current);
    setSwatch({ ...swatchRef.current });
  };

  const endGame = () => {
    playingRef.current = false;
    setBest((current) => keepBest(current, scoreRef.current));
    setPlaying(false);
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar(`${toScore(scoreRef.current)} calibration points`);
  };

  const startGame = () => {
    scoreRef.current = 0;
    missesRef.current = 0;
    roundRef.current = 1;
    timerRef.current = 0;
    answeredRef.current = false;
    swatchRef.current = makeSwatch();
    playingRef.current = true;
    setPlaying(true);
    syncView();
    showSnackbar("FULL if the color is intense, LESS if muted");
  };

  const judge = (saidLess: boolean, answered: boolean) => {
    if (!answered) {
      missesRef.current += 1;
      playSoundEffect("/v1/sfx/short/badbip.wav");
      return;
    }
    const saturation = swatchRef.current.saturation;
    const correct = (saidLess && saturation < 50) || (!saidLess && saturation >= 50);
    if (correct) {
      scoreRef.current += 1;
      return;
    }
    missesRef.current += 1;
    playSoundEffect("/v1/sfx/short/badbip.wav");
  };

  const answer = (saidLess: boolean) => {
    if (!playingRef.current || answeredRef.current) return;
    answeredRef.current = true;
    judge(saidLess, true);
    syncView();
  };

  useFrame((_, delta) => {
    if (!playingRef.current) return;
    timerRef.current += Math.min(delta, 1 / 30);
    if (timerRef.current < ROUND_TIME) return;

    if (!answeredRef.current) judge(false, false);
    if (roundRef.current >= MAX_ROUNDS) {
      syncView();
      endGame();
      return;
    }

    roundRef.current += 1;
    timerRef.current = 0;
    answeredRef.current = false;
    swatchRef.current = makeSwatch();
    syncView();
  });

  return (
    <>
      <GameHud score={score} best={best} playing={playing} prompt="Calibrate" onStart={startGame} />
      <CameraLookAt target={[0, 1.05, 0.15]} />
      <SolidBox args={[8, 0.16, 8]} color="#f4f4f4" position={[0, -0.08, 0]} />
      <SolidBox args={[6.2, 3.2, 0.2]} color="#ffffff" position={[0, 1.5, -2.2]} />
      {playing && (
        <>
          <mesh position={[0, 1.25, -0.2]} castShadow receiveShadow>
            <boxGeometry args={[1.6, 1.05, 0.18]} />
            <meshStandardMaterial color={swatch.color} emissive={swatch.color} emissiveIntensity={0.45} />
          </mesh>
          <pointLight position={[0, 1.25, 0.8]} distance={6} intensity={2.2} color={swatch.color} />
          <Text color="#223322" fontSize={0.18} position={[0, 2.15, -0.2]} anchorX="center">
            {`${round} / ${MAX_ROUNDS}   miss ${misses}`}
          </Text>
          <SolidBox
            args={[0.7, 0.28, 0.4]}
            color="#ffffff"
            position={[-0.85, 0.22, 1.15]}
            onClick={(event) => {
              event.stopPropagation();
              answer(false);
            }}
          />
          <SolidBox
            args={[0.7, 0.28, 0.4]}
            color="#dddddd"
            position={[0.85, 0.22, 1.15]}
            onClick={(event) => {
              event.stopPropagation();
              answer(true);
            }}
          />
          <Text color="#333333" fontSize={0.16} position={[-0.85, 0.5, 1.15]} anchorX="center">
            FULL
          </Text>
          <Text color="#333333" fontSize={0.16} position={[0.85, 0.5, 1.15]} anchorX="center">
            LESS
          </Text>
        </>
      )}
    </>
  );
}

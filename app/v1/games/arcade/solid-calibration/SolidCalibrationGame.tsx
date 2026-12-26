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
const TOTAL = 5;

type Primitive = {
  type: "box" | "sphere";
  y: number;
};

function makePrimitives(): Primitive[] {
  const boxCount = Math.floor(Math.random() * (TOTAL + 1));
  const items: Primitive[] = [];
  for (let i = 0; i < boxCount; i += 1) {
    items.push({ type: "box", y: Math.random() * 0.5 - 0.1 });
  }
  for (let i = 0; i < TOTAL - boxCount; i += 1) {
    items.push({ type: "sphere", y: Math.random() * 0.5 - 0.1 });
  }
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

export function SolidCalibrationGame() {
  const { playSoundEffect, showSnackbar } = useGameCore();
  const playingRef = useRef(false);
  const primitivesRef = useRef<Primitive[]>(makePrimitives());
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
  const [primitives, setPrimitives] = useState<Primitive[]>(makePrimitives());

  const syncView = () => {
    setScore(toScore(scoreRef.current));
    setMisses(missesRef.current);
    setRound(roundRef.current);
    setPrimitives([...primitivesRef.current]);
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
    primitivesRef.current = makePrimitives();
    playingRef.current = true;
    setPlaying(true);
    syncView();
    showSnackbar("FULL if more boxes, LESS if more spheres");
  };

  const judge = (saidMoreBoxes: boolean, answered: boolean) => {
    if (!answered) {
      missesRef.current += 1;
      playSoundEffect("/v1/sfx/short/badbip.wav");
      return;
    }
    const boxCount = primitivesRef.current.filter((item) => item.type === "box").length;
    const sphereCount = primitivesRef.current.filter((item) => item.type === "sphere").length;
    const correct =
      (saidMoreBoxes && boxCount > sphereCount) || (!saidMoreBoxes && boxCount <= sphereCount);
    if (correct) {
      scoreRef.current += 1;
      return;
    }
    missesRef.current += 1;
    playSoundEffect("/v1/sfx/short/badbip.wav");
  };

  const answer = (saidMoreBoxes: boolean) => {
    if (!playingRef.current || answeredRef.current) return;
    answeredRef.current = true;
    judge(saidMoreBoxes, true);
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
    primitivesRef.current = makePrimitives();
    syncView();
  });

  return (
    <>
      <GameHud score={score} best={best} playing={playing} prompt="Calibrate" onStart={startGame} />
      <CameraLookAt target={[0, 1.05, 0.2]} />
      <SolidBox args={[6.4, 0.18, 4.2]} color="#f2f2f2" position={[0, 0.7, 0]} />
      <SolidBox args={[0.18, 0.7, 0.18]} color="#dddddd" position={[-2.8, 0.26, -1.6]} />
      <SolidBox args={[0.18, 0.7, 0.18]} color="#dddddd" position={[2.8, 0.26, -1.6]} />
      <SolidBox args={[0.18, 0.7, 0.18]} color="#dddddd" position={[-2.8, 0.26, 1.6]} />
      <SolidBox args={[0.18, 0.7, 0.18]} color="#dddddd" position={[2.8, 0.26, 1.6]} />
      {playing &&
        primitives.map((item, index) => {
          const x = (index - (primitives.length - 1) / 2) * 0.7;
          const y = 1.15 + item.y * 0.45;
          if (item.type === "box") {
            return (
              <SolidBox
                key={`box-${index}`}
                args={[0.42, 0.42, 0.42]}
                color="#ffffff"
                position={[x, y, 0]}
              />
            );
          }
          return (
            <mesh key={`sphere-${index}`} position={[x, y, 0]} castShadow receiveShadow>
              <sphereGeometry args={[0.24, 16, 16]} />
              <meshStandardMaterial color="#ffffff" transparent opacity={0.7} />
            </mesh>
          );
        })}
      {playing && (
        <>
          <Text color="#223322" fontSize={0.18} position={[0, 2.15, 0]} anchorX="center">
            {`${round} / ${MAX_ROUNDS}   miss ${misses}`}
          </Text>
          <SolidBox
            args={[0.5, 0.22, 0.28]}
            color="#dddddd"
            position={[-0.85, 0.92, 1.55]}
            onClick={(event) => {
              event.stopPropagation();
              answer(true);
            }}
          />
          <mesh
            position={[0.85, 0.92, 1.55]}
            castShadow
            receiveShadow
            onClick={(event) => {
              event.stopPropagation();
              answer(false);
            }}
          >
            <sphereGeometry args={[0.18, 16, 16]} />
            <meshStandardMaterial color="#ffffff" />
          </mesh>
          <Text color="#333333" fontSize={0.14} position={[-0.85, 1.18, 1.55]} anchorX="center">
            FULL
          </Text>
          <Text color="#333333" fontSize={0.14} position={[0.85, 1.18, 1.55]} anchorX="center">
            LESS
          </Text>
        </>
      )}
    </>
  );
}

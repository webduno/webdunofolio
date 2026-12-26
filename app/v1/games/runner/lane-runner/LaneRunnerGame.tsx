"use client";

import { useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import type { Mesh } from "three";
import { clamp, damp, keepBest, pick, toScore } from "@/lib/v1/math/scalar.js";
import { overlaps2 } from "@/lib/v1/math/aabb.js";
import { ChaseCamera } from "@/components/v1/ChaseCamera";
import { GameHud } from "@/components/v1/GameHud";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore } from "@/components/v1/GameCore";
import { useKeyboardControls } from "@/components/v1/useKeyboardControls";

const LANES = [-1.4, 0, 1.4];
const RUNNER = { w: 0.55, h: 0.7, d: 0.55, z: 2.2 };
const BLOCK = { w: 0.7, h: 0.7, d: 0.7 };
const TRACK = { spawnZ: -18, endZ: 4.2 };

type Obstacle = { id: number; lane: number; x: number; z: number };

export function LaneRunnerGame() {
  const { playSoundEffect, showSnackbar } = useGameCore();
  const keys = useKeyboardControls();
  const runnerMesh = useRef<Mesh>(null);
  const laneIndex = useRef(1);
  const runnerX = useRef(0);
  const scoreRef = useRef(0);
  const playingRef = useRef(false);
  const spawnTimer = useRef(0);
  const nextId = useRef(1);
  const obstaclesRef = useRef<Obstacle[]>([]);
  const queuedShift = useRef(0);
  const leftHeld = useRef(false);
  const rightHeld = useRef(false);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [obstacles, setObstacles] = useState<Obstacle[]>([]);

  const handleStart = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    if (playing) {
      playSoundEffect("/v1/sfx/short/badbip.wav");
      showSnackbar("Game is already in progress!");
      return;
    }
    startGame();
  };

  const startGame = () => {
    laneIndex.current = 1;
    runnerX.current = 0;
    scoreRef.current = 0;
    spawnTimer.current = 0;
    obstaclesRef.current = [];
    queuedShift.current = 0;
    playingRef.current = true;
    setScore(0);
    setObstacles([]);
    setPlaying(true);
  };

  const endGame = () => {
    const finalScore = toScore(scoreRef.current);
    playingRef.current = false;
    scoreRef.current = finalScore;
    setScore(finalScore);
    setBest((current) => keepBest(current, finalScore));
    setPlaying(false);
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar("Crash");
  };

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const runner = runnerMesh.current;
    if (!runner) return;

    if (keys.moveLeft && !leftHeld.current) queuedShift.current = -1;
    if (keys.moveRight && !rightHeld.current) queuedShift.current = 1;
    leftHeld.current = keys.moveLeft;
    rightHeld.current = keys.moveRight;

    if (playingRef.current) {
      if (queuedShift.current) {
        laneIndex.current = clamp(laneIndex.current + queuedShift.current, 0, LANES.length - 1);
        queuedShift.current = 0;
      }

      runnerX.current = damp(runnerX.current, LANES[laneIndex.current], 12, dt);
      scoreRef.current += dt * 10;
      setScore(toScore(scoreRef.current));

      spawnTimer.current += dt;
      const speed = 6 + Math.min(5, scoreRef.current / 12);
      if (spawnTimer.current >= 0.85) {
        spawnTimer.current = 0;
        const lane = pick([0, 1, 2]);
        obstaclesRef.current.push({
          id: nextId.current++,
          lane,
          x: LANES[lane],
          z: TRACK.spawnZ,
        });
      }

      for (const item of obstaclesRef.current) {
        item.z += speed * dt;
      }
      obstaclesRef.current = obstaclesRef.current.filter((item) => item.z < TRACK.endZ);

      const hit = obstaclesRef.current.some((item) =>
        overlaps2(
          {
            x: runnerX.current - RUNNER.w * 0.5,
            y: RUNNER.z - RUNNER.d * 0.5,
            w: RUNNER.w,
            h: RUNNER.d,
          },
          {
            x: item.x - BLOCK.w * 0.5,
            y: item.z - BLOCK.d * 0.5,
            w: BLOCK.w,
            h: BLOCK.d,
          }
        )
      );
      if (hit) endGame();
      setObstacles([...obstaclesRef.current]);
    }

    runner.position.set(runnerX.current, RUNNER.h * 0.5, RUNNER.z);
  });

  return (
    <>
      <GameHud score={score} best={best} playing={playing} prompt="Run" />
      <ChaseCamera targetX={runnerX} />
      {!playing && (
        <>
          <SolidBox
            args={[1.4, 0.28, 0.7]}
            color="#0099ff"
            position={[0, 0.2, 3.55]}
            onClick={handleStart}
          />
          <Text
            color="#123"
            fontSize={0.22}
            position={[0, 0.55, 3.55]}
            anchorX="center"
            onClick={handleStart}
          >
            Click the BLUE Button to Play
          </Text>
        </>
      )}
      <SolidBox args={[5.2, 0.16, 26]} color="#d9dde3" position={[0, -0.08, -6]} />
      {LANES.map((x) => (
        <SolidBox key={x} args={[0.08, 0.04, 26]} color="#7ad7ff" position={[x, 0.02, -6]} />
      ))}
      <SolidBox args={[0.16, 0.5, 26]} color="#9aa3ad" position={[-2.5, 0.2, -6]} />
      <SolidBox args={[0.16, 0.5, 26]} color="#9aa3ad" position={[2.5, 0.2, -6]} />
      <SolidBox ref={runnerMesh} args={[RUNNER.w, RUNNER.h, RUNNER.d]} color="#00ff00" position={[0, RUNNER.h * 0.5, RUNNER.z]} />
      {obstacles.map((item) => (
        <SolidBox
          key={item.id}
          args={[BLOCK.w, BLOCK.h, BLOCK.d]}
          color="#ff0000"
          position={[item.x, BLOCK.h * 0.5, item.z]}
        />
      ))}
    </>
  );
}

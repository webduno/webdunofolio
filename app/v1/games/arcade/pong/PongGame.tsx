"use client";

import { useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import type { Mesh } from "three";
import { clamp, keepBest } from "@/lib/v1/math/scalar.js";
import { Cabinet } from "@/components/v1/Cabinet";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore } from "@/components/v1/GameCore";
import { useKeyboardControls } from "@/components/v1/useKeyboardControls";

const TABLE = { minX: -1, maxX: 1, minY: -0.7, maxY: 0.7 };
const PADDLE = { w: 0.3, h: 0.1, y: 0.75, speed: 0.05 };
const BALL = { size: 0.1, speed: 0.005 };

type BallState = { x: number; y: number; vx: number; vy: number };

function serveBall(): BallState {
  return {
    x: 0,
    y: 0,
    vx: (Math.random() - 0.5) / 10,
    vy: BALL.speed,
  };
}

export function PongGame() {
  const { playSoundEffect } = useGameCore();
  const { moveLeft, moveRight } = useKeyboardControls();
  const ballMesh = useRef<Mesh>(null);
  const playerMesh = useRef<Mesh>(null);
  const computerMesh = useRef<Mesh>(null);
  const ball = useRef<BallState>(serveBall());
  const playerX = useRef(0);
  const computerX = useRef(0);
  const scoreRef = useRef(0);
  const playingRef = useRef(false);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [playing, setPlaying] = useState(false);

  const startGame = () => {
    ball.current = serveBall();
    playerX.current = 0;
    computerX.current = 0;
    scoreRef.current = 0;
    playingRef.current = true;
    setScore(0);
    setPlaying(true);
  };

  const endGame = () => {
    playingRef.current = false;
    setBest((current) => keepBest(current, scoreRef.current));
    setPlaying(false);
    playSoundEffect("/v1/sfx/short/badbip.wav");
  };

  useFrame((_, delta) => {
    const step = Math.min(delta, 1 / 30) * 60;
    const paddle = playerMesh.current;
    const rival = computerMesh.current;
    const mesh = ballMesh.current;
    if (!paddle || !rival || !mesh) return;

    if (playingRef.current) {
      const axis = (moveRight ? 1 : 0) - (moveLeft ? 1 : 0);
      playerX.current = clamp(
        playerX.current + axis * PADDLE.speed * step,
        TABLE.minX,
        TABLE.maxX
      );

      const next = ball.current;
      next.x += next.vx * step;
      next.y += next.vy * step;

      if (next.x > TABLE.maxX || next.x < TABLE.minX) {
        next.x = clamp(next.x, TABLE.minX, TABLE.maxX);
        next.vx *= -1;
      }

      if (next.y > TABLE.maxY) {
        next.y = TABLE.maxY;
        next.vy = -Math.abs(next.vy);
        computerX.current = clamp(next.x, TABLE.minX, TABLE.maxX);
      }

      if (next.y < TABLE.minY) {
        next.y = TABLE.minY;
        const offset = next.x - playerX.current;
        const hitRange = PADDLE.w * 0.5 + BALL.size * 0.5;
        if (Math.abs(offset) <= hitRange) {
          next.vy = Math.abs(next.vy);
          next.vx = offset * 0.5 * (Math.random() / 2 + 0.5) + scoreRef.current / 200;
          scoreRef.current += 1;
          setScore(scoreRef.current);
        } else {
          endGame();
        }
      }
    }

    paddle.position.set(playerX.current, -PADDLE.y, 0);
    rival.position.set(computerX.current, PADDLE.y, 0);
    mesh.position.set(ball.current.x, ball.current.y, 0);
  });

  return (
    <Cabinet score={score} best={best} playing={playing} onStart={startGame}>
      <SolidBox ref={ballMesh} args={[BALL.size, BALL.size, BALL.size]} color="#00ff00" scale={0.9} />
      <SolidBox ref={playerMesh} args={[PADDLE.w, PADDLE.h, 0.1]} color="#ff9900" position={[0, -PADDLE.y, 0]} />
      <SolidBox ref={computerMesh} args={[PADDLE.w, PADDLE.h, 0.1]} color="#ff0000" position={[0, PADDLE.y, 0]} />
    </Cabinet>
  );
}

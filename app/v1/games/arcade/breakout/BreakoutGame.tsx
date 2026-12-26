"use client";

import { useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import type { Mesh } from "three";
import { clamp, keepBest } from "@/lib/v1/math/scalar.js";
import { overlaps2 } from "@/lib/v1/math/aabb.js";
import { Cabinet } from "@/components/v1/Cabinet";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore } from "@/components/v1/GameCore";
import { useKeyboardControls } from "@/components/v1/useKeyboardControls";

const TABLE = { minX: -1, maxX: 1, minY: -0.7, maxY: 0.7 };
const PADDLE = { w: 0.42, h: 0.1, y: 0.75, speed: 0.05 };
const BALL = { size: 0.1, speed: 0.006 };
const BRICK = { w: 0.28, h: 0.1, gap: 0.04, cols: 6, rows: 3 };
const COLORS = ["#ff8a65", "#ffd166", "#7ad7ff"];

type BallState = { x: number; y: number; vx: number; vy: number };
type Brick = { id: number; x: number; y: number; color: string; alive: boolean };

function makeBricks(): Brick[] {
  const bricks: Brick[] = [];
  let id = 0;
  for (let row = 0; row < BRICK.rows; row += 1) {
    for (let col = 0; col < BRICK.cols; col += 1) {
      bricks.push({
        id: id++,
        x: (col - (BRICK.cols - 1) / 2) * (BRICK.w + BRICK.gap),
        y: 0.42 - row * (BRICK.h + BRICK.gap),
        color: COLORS[row % COLORS.length],
        alive: true,
      });
    }
  }
  return bricks;
}

function serveBall(): BallState {
  return {
    x: 0,
    y: -0.45,
    vx: (Math.random() - 0.5) / 12,
    vy: BALL.speed,
  };
}

function hitBox(ball: BallState, x: number, y: number, w: number, h: number) {
  return overlaps2(
    { x: ball.x - BALL.size * 0.5, y: ball.y - BALL.size * 0.5, w: BALL.size, h: BALL.size },
    { x: x - w * 0.5, y: y - h * 0.5, w, h }
  );
}

export function BreakoutGame() {
  const { playSoundEffect, showSnackbar } = useGameCore();
  const { moveLeft, moveRight } = useKeyboardControls();
  const ballMesh = useRef<Mesh>(null);
  const paddleMesh = useRef<Mesh>(null);
  const ball = useRef<BallState>(serveBall());
  const paddleX = useRef(0);
  const scoreRef = useRef(0);
  const livesRef = useRef(3);
  const playingRef = useRef(false);
  const bricksRef = useRef<Brick[]>(makeBricks());
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [bricks, setBricks] = useState<Brick[]>(() => makeBricks());
  const liveBricks = useMemo(() => bricks.filter((brick) => brick.alive), [bricks]);

  const resetRound = () => {
    const nextBricks = makeBricks();
    bricksRef.current = nextBricks;
    setBricks(nextBricks);
    ball.current = serveBall();
    paddleX.current = 0;
    scoreRef.current = 0;
    livesRef.current = 3;
    setScore(0);
  };

  const startGame = () => {
    resetRound();
    playingRef.current = true;
    setPlaying(true);
  };

  const endGame = (message: string) => {
    playingRef.current = false;
    setBest((current) => keepBest(current, scoreRef.current));
    setPlaying(false);
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar(message);
  };

  useFrame((_, delta) => {
    const step = Math.min(delta, 1 / 30) * 60;
    const paddle = paddleMesh.current;
    const mesh = ballMesh.current;
    if (!paddle || !mesh) return;

    if (playingRef.current) {
      const axis = (moveRight ? 1 : 0) - (moveLeft ? 1 : 0);
      paddleX.current = clamp(
        paddleX.current + axis * PADDLE.speed * step,
        TABLE.minX + PADDLE.w * 0.5,
        TABLE.maxX - PADDLE.w * 0.5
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
      }

      if (next.vy < 0 && hitBox(next, paddleX.current, -PADDLE.y, PADDLE.w, PADDLE.h)) {
        next.y = -PADDLE.y + PADDLE.h * 0.5 + BALL.size * 0.5;
        next.vy = Math.abs(next.vy);
        next.vx += (next.x - paddleX.current) * 0.4;
      }

      let changed = false;
      for (const brick of bricksRef.current) {
        if (!brick.alive || !hitBox(next, brick.x, brick.y, BRICK.w, BRICK.h)) continue;
        brick.alive = false;
        changed = true;
        const dx = next.x - brick.x;
        const dy = next.y - brick.y;
        if (Math.abs(dx) / BRICK.w > Math.abs(dy) / BRICK.h) next.vx *= -1;
        else next.vy *= -1;
        scoreRef.current += 10;
        setScore(scoreRef.current);
      }
      if (changed) setBricks([...bricksRef.current]);

      if (bricksRef.current.every((brick) => !brick.alive)) {
        endGame("Cleared");
      } else if (next.y < TABLE.minY) {
        livesRef.current -= 1;
        if (livesRef.current <= 0) {
          endGame("Game over");
        } else {
          ball.current = serveBall();
          showSnackbar(`Lives ${livesRef.current}`);
        }
      }
    }

    paddle.position.set(paddleX.current, -PADDLE.y, 0);
    mesh.position.set(ball.current.x, ball.current.y, 0);
  });

  return (
    <Cabinet score={score} best={best} playing={playing} onStart={startGame}>
      <SolidBox ref={ballMesh} args={[BALL.size, BALL.size, BALL.size]} color="#00ff00" scale={0.9} />
      <SolidBox ref={paddleMesh} args={[PADDLE.w, PADDLE.h, 0.1]} color="#ff9900" position={[0, -PADDLE.y, 0]} />
      {liveBricks.map((brick) => (
        <SolidBox
          key={brick.id}
          args={[BRICK.w, BRICK.h, 0.1]}
          color={brick.color}
          position={[brick.x, brick.y, 0]}
        />
      ))}
    </Cabinet>
  );
}

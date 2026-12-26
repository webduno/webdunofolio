"use client";

import { useEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Plane, Vector3, type Mesh } from "three";
import { clamp, keepBest } from "@/lib/v1/math/scalar.js";
import { overlaps2 } from "@/lib/v1/math/aabb.js";
import { Cabinet } from "@/components/v1/Cabinet";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore } from "@/components/v1/GameCore";
import { useKeyboardControls } from "@/components/v1/useKeyboardControls";

const TABLE = { minX: -1, maxX: 1, minY: -0.7, maxY: 0.7 };
const PADDLE = { w: 0.3, h: 0.1, y: 0.75, speed: 0.05 };
const BALL = { size: 0.1, speed: 0.005 };
const MIN_VX = 0.012;
const MAX_FLATNESS = 2;
const PLAY_PLANE = new Plane(new Vector3(0, 0, 1), 1);
const pointerHit = new Vector3();
const PADDLE_MIN_X = TABLE.minX + PADDLE.w * 0.5;
const PADDLE_MAX_X = TABLE.maxX - PADDLE.w * 0.5;

type BallState = { x: number; y: number; vx: number; vy: number };

function withMinVx(vx: number, fallbackSign = 1) {
  if (Math.abs(vx) >= MIN_VX) return vx;
  const sign = Math.sign(vx) || fallbackSign;
  return sign * MIN_VX;
}

function keepPlayableAngle(ball: BallState, fallbackVxSign = 1) {
  ball.vx = withMinVx(ball.vx, fallbackVxSign);
  const minVy = Math.abs(ball.vx) / MAX_FLATNESS;
  if (Math.abs(ball.vy) >= minVy) return;
  const vySign = Math.sign(ball.vy) || 1;
  ball.vy = vySign * minVy;
}

function serveBall(): BallState {
  const ball = {
    x: 0,
    y: 0,
    vx: withMinVx((Math.random() - 0.5) / 10, Math.random() < 0.5 ? -1 : 1),
    vy: BALL.speed,
  };
  keepPlayableAngle(ball);
  return ball;
}

function hitPaddle(ball: BallState, x: number, y: number) {
  return overlaps2(
    { x: ball.x - BALL.size * 0.5, y: ball.y - BALL.size * 0.5, w: BALL.size, h: BALL.size },
    { x: x - PADDLE.w * 0.5, y: y - PADDLE.h * 0.5, w: PADDLE.w, h: PADDLE.h }
  );
}

export function PongGame() {
  const { playSoundEffect, showSnackbar, setOrbitLocked } = useGameCore();
  const { moveLeft, moveRight } = useKeyboardControls();
  const ballMesh = useRef<Mesh>(null);
  const playerMesh = useRef<Mesh>(null);
  const computerMesh = useRef<Mesh>(null);
  const ball = useRef<BallState>(serveBall());
  const playerX = useRef(0);
  const computerX = useRef(0);
  const scoreRef = useRef(0);
  const playingRef = useRef(false);
  const pointerFollow = useRef(false);
  const pointerTargetX = useRef<number | null>(null);
  const lastPointer = useRef({ x: 0, y: 0 });
  const drag = useRef<{ startX: number; startPaddle: number } | null>(null);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (!playingRef.current) return;
      drag.current = { startX: event.clientX, startPaddle: playerX.current };
      pointerFollow.current = false;
    };
    const handlePointerMove = (event: PointerEvent) => {
      if (!playingRef.current || !drag.current) return;
      const travel = PADDLE_MAX_X - PADDLE_MIN_X;
      const delta = ((event.clientX - drag.current.startX) / window.innerWidth) * travel * 2;
      playerX.current = clamp(drag.current.startPaddle + delta, PADDLE_MIN_X, PADDLE_MAX_X);
      pointerTargetX.current = playerX.current;
    };
    const handlePointerUp = () => {
      drag.current = null;
    };
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
      setOrbitLocked(false);
    };
  }, [setOrbitLocked]);

  const startGame = () => {
    ball.current = serveBall();
    playerX.current = 0;
    computerX.current = 0;
    scoreRef.current = 0;
    playingRef.current = true;
    pointerFollow.current = true;
    setOrbitLocked(true);
    setScore(0);
    setPlaying(true);
  };

  const endGame = () => {
    playingRef.current = false;
    setOrbitLocked(false);
    setBest((current) => keepBest(current, scoreRef.current));
    setPlaying(false);
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar("Game over");
  };

  useFrame((state, delta) => {
    const step = Math.min(delta, 1 / 30) * 60;
    const paddle = playerMesh.current;
    const rival = computerMesh.current;
    const mesh = ballMesh.current;
    if (!paddle || !rival || !mesh) return;

    const { camera, pointer, raycaster } = state;
    if (pointer.x !== lastPointer.current.x || pointer.y !== lastPointer.current.y) {
      lastPointer.current.x = pointer.x;
      lastPointer.current.y = pointer.y;
      if (playingRef.current && !drag.current) {
        raycaster.setFromCamera(pointer, camera);
        if (raycaster.ray.intersectPlane(PLAY_PLANE, pointerHit)) {
          pointerTargetX.current = clamp(pointerHit.x, PADDLE_MIN_X, PADDLE_MAX_X);
          pointerFollow.current = true;
        }
      }
    }

    if (playingRef.current) {
      const axis = (moveRight ? 1 : 0) - (moveLeft ? 1 : 0);
      if (axis !== 0) {
        pointerFollow.current = false;
        playerX.current = clamp(
          playerX.current + axis * PADDLE.speed * step,
          PADDLE_MIN_X,
          PADDLE_MAX_X
        );
      } else if (!drag.current && pointerFollow.current && pointerTargetX.current !== null) {
        playerX.current = pointerTargetX.current;
      }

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

      if (next.vy < 0 && hitPaddle(next, playerX.current, -PADDLE.y)) {
        const offset = next.x - playerX.current;
        next.y = -PADDLE.y + PADDLE.h * 0.5 + BALL.size * 0.5;
        next.vy = Math.abs(next.vy);
        next.vx =
          offset * 0.5 * (Math.random() / 2 + 0.5) + scoreRef.current / 200;
        keepPlayableAngle(next, Math.sign(offset) || Math.sign(next.vx) || 1);
        scoreRef.current += 1;
        setScore(scoreRef.current);
      } else if (next.y < TABLE.minY) {
        endGame();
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

"use client";

import { useEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { Plane, Vector3, type Mesh } from "three";
import { clamp, keepBest, randRange } from "@/lib/v1/math/scalar.js";
import { Button3D } from "@/components/v1/Button3D";
import { Cabinet } from "@/components/v1/Cabinet";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore, usePauseGate } from "@/components/v1/GameCore";
import { useKeyboardControls } from "@/components/v1/useKeyboardControls";
import { readGameRecord, writeGameRecord } from "@/lib/v1/storage";
import { unlockAchievements } from "@/lib/v1/achievements";

const GAME_ID = "pong";

const TABLE = { minX: -1, maxX: 1, minY: -0.7, maxY: 0.7 };
const PADDLE = { w: 0.3, h: 0.1, y: 0.75, speed: 0.05 };
const BALL = { size: 0.1, speed: 0.005 };

type Difficulty = "easy" | "medium" | "hard";
type DifficultySettings = {
  label: string;
  // Total ball speed (velocity magnitude, per 1/60s step). Player returns
  // ramp speed up towards maxSpeed; easy caps just above its serve speed.
  ballSpeed: number;
  maxSpeed: number;
  rivalWidth: number;
  rivalSpeed: number;
  rivalError: number;
};

const DIFFICULTIES: Record<Difficulty, DifficultySettings> = {
  easy: { label: "Easy", ballSpeed: 0.014, maxSpeed: 0.018, rivalWidth: 0.2, rivalSpeed: 0.012, rivalError: 0.55 },
  medium: { label: "Medium", ballSpeed: 0.018, maxSpeed: 0.028, rivalWidth: 0.3, rivalSpeed: 0.03, rivalError: 0.3 },
  hard: { label: "Hard", ballSpeed: 0.024, maxSpeed: 0.04, rivalWidth: 0.38, rivalSpeed: 0.055, rivalError: 0.12 },
};
const DIFFICULTY_ORDER: Difficulty[] = ["easy", "medium", "hard"];
// Buttons lie flat on the cabinet slab (the HTML picker sat here before).
// In cabinet-children coords the slab spans x -0.9..0.9, z -0.25..1.15 with
// its top at y=-1.04. The blue start button sits at x 0.2..0.8, z 0.15..0.45
// and the prompt text further front (z ~0.55+), so the row runs along the
// back edge (z=-0.06), left of the start button, clear of both. Rotated flat,
// args are [width, depth, height], so 0.18 deep fits the back strip.
const DIFFICULTY_BUTTON_Y = -1.04;
const DIFFICULTY_BUTTON_Z = -0.06;
const DIFFICULTY_BUTTON_X = [-0.72, -0.38, -0.04];

// Min horizontal fraction of total speed on a *direction* change (player hit
// / serve). Clamped to a fraction of the current speed, not an absolute
// velocity, so easy's capped speed isn't inflated past its cap.
const MIN_VX_FRACTION = 0.4;
// Steepest allowed shot: |vy| >= |vx| / MAX_FLATNESS, i.e. angle from
// vertical is capped, so shots can't go near-horizontal.
const MAX_FLATNESS = 2;
const PLAY_PLANE = new Plane(new Vector3(0, 0, 1), 1);
const pointerHit = new Vector3();
const PADDLE_MIN_X = TABLE.minX + PADDLE.w * 0.5;
const PADDLE_MAX_X = TABLE.maxX - PADDLE.w * 0.5;

type BallState = { x: number; y: number; vx: number; vy: number };

// Rescale (vx, vy) to exactly `speed`, preserving direction, then clamp the
// angle into the playable band. Angle clamping rotates the vector, so the
// magnitude stays exactly `speed` — the cap is a real cap.
function setBallSpeed(ball: BallState, speed: number, fallbackVxSign = 1) {
  let magnitude = Math.hypot(ball.vx, ball.vy);
  if (magnitude === 0) {
    ball.vx = fallbackVxSign * speed;
    ball.vy = 0;
    magnitude = speed;
  }
  ball.vx = (ball.vx / magnitude) * speed;
  ball.vy = (ball.vy / magnitude) * speed;

  const minVx = speed * MIN_VX_FRACTION;
  if (Math.abs(ball.vx) < minVx) {
    const vxSign = Math.sign(ball.vx) || fallbackVxSign;
    ball.vx = vxSign * minVx;
    ball.vy = (Math.sign(ball.vy) || 1) * Math.sqrt(speed * speed - ball.vx * ball.vx);
  }
  const minVy = Math.abs(ball.vx) / MAX_FLATNESS;
  if (Math.abs(ball.vy) < minVy) {
    const vySign = Math.sign(ball.vy) || 1;
    ball.vy = vySign * minVy;
  }
  // Restore the pinned magnitude after the angle clamps above.
  const clamped = Math.hypot(ball.vx, ball.vy);
  ball.vx = (ball.vx / clamped) * speed;
  ball.vy = (ball.vy / clamped) * speed;
}

function serveBall(settings: DifficultySettings): BallState {
  const ball: BallState = {
    x: 0,
    y: 0,
    vx: (Math.random() - 0.5) * 2 * settings.ballSpeed,
    vy: settings.ballSpeed,
  };
  setBallSpeed(ball, settings.ballSpeed, Math.random() < 0.5 ? -1 : 1);
  return ball;
}

// x the ball will be at after `time` steps, bouncing off the side walls.
function predictBallX(x: number, vx: number, time: number) {
  const width = TABLE.maxX - TABLE.minX;
  const travelled = x + vx * time - TABLE.minX;
  const wrapped = ((travelled % (2 * width)) + 2 * width) % (2 * width);
  return wrapped <= width ? TABLE.minX + wrapped : TABLE.maxX - (wrapped - width);
}

export function PongGame() {
  const { pausedRef, playSoundEffect, showSnackbar, setOrbitLocked } = useGameCore();
  const { moveLeft, moveRight } = useKeyboardControls();
  const ballMesh = useRef<Mesh>(null);
  const playerMesh = useRef<Mesh>(null);
  const computerMesh = useRef<Mesh>(null);
  const ball = useRef<BallState>(serveBall(DIFFICULTIES.medium));
  const playerX = useRef(0);
  const computerX = useRef(0);
  const scoreRef = useRef(0);
  const playingRef = useRef(false);
  const pointerFollow = useRef(false);
  const pointerTargetX = useRef<number | null>(null);
  const lastPointer = useRef({ x: 0, y: 0 });
  const drag = useRef<{ startX: number; startPaddle: number } | null>(null);
  // Fixed aim offset for the current shot towards the rival. Re-rolling every
  // frame made the rival track perfectly on average; one offset per shot
  // makes rivalError a real per-shot miss chance.
  const rivalAimError = useRef(0);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(() => readGameRecord(GAME_ID)?.best || 0);
  const [playing, setPlaying] = useState(false);
  usePauseGate(playing);
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const difficultyRef = useRef<Difficulty>("medium");

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (!playingRef.current || pausedRef.current) return;
      drag.current = { startX: event.clientX, startPaddle: playerX.current };
      pointerFollow.current = false;
    };
    const handlePointerMove = (event: PointerEvent) => {
      if (!playingRef.current || pausedRef.current || !drag.current) return;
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
    if (difficultyRef.current === "hard") unlockAchievements(["po-hard-mode"]);
    ball.current = serveBall(DIFFICULTIES[difficultyRef.current]);
    rivalAimError.current = randRange(
      -DIFFICULTIES[difficultyRef.current].rivalError,
      DIFFICULTIES[difficultyRef.current].rivalError
    );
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
    if (scoreRef.current >= 50) unlockAchievements(["po-score-50"]);
    const nextBest = keepBest(readGameRecord(GAME_ID)?.best || 0, scoreRef.current);
    writeGameRecord(GAME_ID, { best: nextBest, progress: nextBest });
    setBest(nextBest);
    setPlaying(false);
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar("Game over");
  };

  const pickDifficulty = (option: Difficulty) => {
    difficultyRef.current = option;
    setDifficulty(option);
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
      if (playingRef.current && !pausedRef.current && !drag.current) {
        raycaster.setFromCamera(pointer, camera);
        if (raycaster.ray.intersectPlane(PLAY_PLANE, pointerHit)) {
          pointerTargetX.current = clamp(pointerHit.x, PADDLE_MIN_X, PADDLE_MAX_X);
          pointerFollow.current = true;
        }
      }
    }

    if (playingRef.current && !pausedRef.current) {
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
      const settings = DIFFICULTIES[difficultyRef.current];
      const rivalHalfWidth = settings.rivalWidth * 0.5;
      const rivalMinX = TABLE.minX + rivalHalfWidth;
      const rivalMaxX = TABLE.maxX - rivalHalfWidth;
      // Aim at the ball's predicted x when it reaches the rival line, plus the
      // fixed per-shot error, so fast angled shots can beat a slow rival.
      const timeToRival =
        next.vy > 0 ? (PADDLE.y - next.y) / next.vy : Number.POSITIVE_INFINITY;
      const predictedX = Number.isFinite(timeToRival)
        ? predictBallX(next.x, next.vx, timeToRival)
        : next.x;
      const rivalTargetX = clamp(predictedX + rivalAimError.current, rivalMinX, rivalMaxX);
      const rivalDelta = clamp(
        rivalTargetX - computerX.current,
        -settings.rivalSpeed * step,
        settings.rivalSpeed * step
      );
      computerX.current = clamp(computerX.current + rivalDelta, rivalMinX, rivalMaxX);

      const prevY = next.y;
      next.x += next.vx * step;
      next.y += next.vy * step;

      if (next.x > TABLE.maxX || next.x < TABLE.minX) {
        next.x = clamp(next.x, TABLE.minX, TABLE.maxX);
        next.vx *= -1;
      }

      // Sweep across the rival's face before the top wall, so the rival
      // actually guards the line instead of the wall bouncing first.
      const rivalFaceY = PADDLE.y - PADDLE.h * 0.5 - BALL.size * 0.5;
      if (
        next.vy > 0 &&
        prevY <= rivalFaceY &&
        next.y >= rivalFaceY &&
        Math.abs(next.x - computerX.current) <= rivalHalfWidth + BALL.size * 0.5
      ) {
        next.y = rivalFaceY;
        next.vy = -Math.abs(next.vy);
      } else if (next.y > TABLE.maxY) {
        next.y = TABLE.maxY;
        next.vy = -Math.abs(next.vy);
      }

      const playerFaceY = -PADDLE.y + PADDLE.h * 0.5 + BALL.size * 0.5;
      if (
        next.vy < 0 &&
        prevY >= playerFaceY &&
        next.y <= playerFaceY &&
        Math.abs(next.x - playerX.current) <= PADDLE.w * 0.5 + BALL.size * 0.5
      ) {
        const currentSpeed = Math.hypot(next.vx, next.vy);
        const rampedSpeed = Math.min(settings.maxSpeed, currentSpeed * 1.03 + 0.0004);
        const offset = next.x - playerX.current;
        next.y = playerFaceY;
        next.vy = Math.abs(next.vy);
        next.vx = offset * 1.2 + (Math.random() - 0.5) * 0.004;
        setBallSpeed(next, rampedSpeed, Math.sign(offset) || Math.sign(next.vx) || 1);
        rivalAimError.current = randRange(-settings.rivalError, settings.rivalError);
        scoreRef.current += 1;
        setScore(scoreRef.current);
        // Trophy shelf: rally length (returns this run — score resets each game).
        if (scoreRef.current >= 10) unlockAchievements(["po-first-return"]);
        if (scoreRef.current >= 25) unlockAchievements(["po-rally-25"]);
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
      <SolidBox
        ref={computerMesh}
        args={[DIFFICULTIES[difficulty].rivalWidth, PADDLE.h, 0.1]}
        color="#ff0000"
        position={[0, PADDLE.y, 0]}
      />
      {!playing && (
        <group>
          <Text
            color="#456"
            fontSize={0.07}
            position={[-0.38, DIFFICULTY_BUTTON_Y + 0.012, 0.13]}
            rotation={[-Math.PI / 2, 0, 0]}
            anchorX="center"
            anchorY="middle"
          >
            DIFFICULTY
          </Text>
          {DIFFICULTY_ORDER.map((option, index) => (
            <Button3D
              key={option}
              args={[0.3, 0.18, 0.06]}
              position={[DIFFICULTY_BUTTON_X[index], DIFFICULTY_BUTTON_Y + 0.03, DIFFICULTY_BUTTON_Z]}
              rotation={[-Math.PI / 2, 0, 0]}
              color={option === difficulty ? "#0099ff" : "#fff"}
              ink={option === difficulty ? "#fff" : "#123"}
              label={DIFFICULTIES[option].label}
              fontSize={0.09}
              onPress={() => pickDifficulty(option)}
            />
          ))}
        </group>
      )}
      {playing && (
        <Text
          color="#456"
          fontSize={0.12}
          position={[0.85, -1.02, DIFFICULTY_BUTTON_Z]}
          rotation={[-Math.PI / 2, 0, 0]}
          anchorX="right"
          anchorY="middle"
        >
          {DIFFICULTIES[difficulty].label.toUpperCase()}
        </Text>
      )}
    </Cabinet>
  );
}

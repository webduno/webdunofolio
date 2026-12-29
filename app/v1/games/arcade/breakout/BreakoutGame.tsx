"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { Plane, Vector3, type Mesh } from "three";
import { clamp, keepBest } from "@/lib/v1/math/scalar.js";
import { overlaps2 } from "@/lib/v1/math/aabb.js";
import { Cabinet } from "@/components/v1/Cabinet";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore, usePauseGate } from "@/components/v1/GameCore";
import { useKeyboardControls } from "@/components/v1/useKeyboardControls";
import { readGameRecord, writeGameRecord } from "@/lib/v1/storage";
import { unlockAchievements } from "@/lib/v1/achievements";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import styles from "./breakout.module.css";

const GAME_ID = "breakout";

const TABLE = { minX: -1, maxX: 1, minY: -0.7, maxY: 0.7 };
const PADDLE = { w: 0.42, h: 0.1, y: 0.75, speed: 0.05 };
const BALL = { size: 0.1, speed: 0.006 };
const BRICK = { w: 0.28, h: 0.1, gap: 0.04, cols: 6 };
const COLORS = ["#ff8a65", "#ffd166", "#7ad7ff", "#b388ff", "#7dff9a"];
/** Each level is a grid of rows; `#` is a brick, `.` is empty. Rows must be `BRICK.cols` wide. */
const LEVELS: string[][] = [
  ["######", "######", "######"],
  ["..##..", ".####.", "######"],
  ["#.#.#.", ".#.#.#", "#.#.#.", ".#.#.#"],
  ["######", "#....#", "#.##.#", "#....#", "######"],
  ["######", "######", "######", "######", "######"],
  ["#....#", "##..##", "######", "##..##", "#....#"],
  ["######", ".####.", "..##..", ".####.", "######"],
  ["##..##", "##..##", "......", "##..##", "##..##", "######"],
  ["#.##.#", "######", ".#..#.", "######", "#.##.#", "######"],
  ["######", "######", "######", "######", "######", "######"],
];
const LEVEL_SPEEDUP = 0.15;
const PLAY_PLANE = new Plane(new Vector3(0, 0, 1), 1);
const pointerHit = new Vector3();
const PADDLE_MIN_X = TABLE.minX + PADDLE.w * 0.5;
const PADDLE_MAX_X = TABLE.maxX - PADDLE.w * 0.5;
const LIFE = { size: 0.13, gap: 0.17, x: -1.78, y: -0.42, z: 0.22 };

type BallState = { x: number; y: number; vx: number; vy: number };
type Brick = { id: number; x: number; y: number; color: string; alive: boolean };

function makeBricks(level = 0): Brick[] {
  const layout = LEVELS[level] ?? LEVELS[0];
  const bricks: Brick[] = [];
  let id = 0;
  for (let row = 0; row < layout.length; row += 1) {
    for (let col = 0; col < BRICK.cols; col += 1) {
      if (layout[row][col] !== "#") continue;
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

function serveBall(level = 0): BallState {
  return {
    x: 0,
    y: -0.45,
    vx: (Math.random() - 0.5) / 12,
    vy: BALL.speed * (1 + level * LEVEL_SPEEDUP),
  };
}

function hitBox(ball: BallState, x: number, y: number, w: number, h: number) {
  return overlaps2(
    { x: ball.x - BALL.size * 0.5, y: ball.y - BALL.size * 0.5, w: BALL.size, h: BALL.size },
    { x: x - w * 0.5, y: y - h * 0.5, w, h }
  );
}

export function BreakoutGame() {
  const { pausedRef, playSoundEffect, showSnackbar, setOrbitLocked } = useGameCore();
  const setHud = useGameHudSetter();
  const { moveLeft, moveRight } = useKeyboardControls();
  const ballMesh = useRef<Mesh>(null);
  const paddleMesh = useRef<Mesh>(null);
  const ball = useRef<BallState>(serveBall());
  const paddleX = useRef(0);
  const scoreRef = useRef(0);
  const livesRef = useRef(3);
  const levelRef = useRef(0);
  const playingRef = useRef(false);
  const pointerFollow = useRef(false);
  const pointerTargetX = useRef<number | null>(null);
  const lastPointer = useRef({ x: 0, y: 0 });
  const drag = useRef<{ startX: number; startPaddle: number } | null>(null);
  const bricksRef = useRef<Brick[]>(makeBricks());
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(() => readGameRecord(GAME_ID)?.best || 0);
  const [lives, setLives] = useState(3);
  const [level, setLevel] = useState(0);
  const [playing, setPlaying] = useState(false);
  usePauseGate(playing);
  // Between-levels scene: after a board is cleared the ball/paddle freeze
  // and this overlay waits for the player to ask for the next level, so
  // the next wall never loads (or serves) the instant the last brick breaks.
  const [levelClear, setLevelClear] = useState(false);
  const levelClearRef = useRef(false);
  const [bricks, setBricks] = useState<Brick[]>(() => makeBricks());
  const liveBricks = useMemo(() => bricks.filter((brick) => brick.alive), [bricks]);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (!playingRef.current || pausedRef.current || levelClearRef.current) return;
      drag.current = { startX: event.clientX, startPaddle: paddleX.current };
      pointerFollow.current = false;
    };
    const handlePointerMove = (event: PointerEvent) => {
      if (!playingRef.current || pausedRef.current || levelClearRef.current || !drag.current) return;
      const travel = PADDLE_MAX_X - PADDLE_MIN_X;
      const delta = ((event.clientX - drag.current.startX) / window.innerWidth) * travel * 2;
      paddleX.current = clamp(drag.current.startPaddle + delta, PADDLE_MIN_X, PADDLE_MAX_X);
      pointerTargetX.current = paddleX.current;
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

  const resetRound = () => {
    const nextBricks = makeBricks();
    bricksRef.current = nextBricks;
    setBricks(nextBricks);
    ball.current = serveBall();
    paddleX.current = 0;
    scoreRef.current = 0;
    livesRef.current = 3;
    levelRef.current = 0;
    levelClearRef.current = false;
    setLevelClear(false);
    setLives(3);
    setLevel(0);
    setScore(0);
  };

  // Fired the moment the last brick breaks: freeze play and show the
  // between-levels scene instead of loading the next board right away.
  const completeLevel = () => {
    const clearedLevel = levelRef.current;
    // Trophy shelf: clearing a board (level 5 is the milestone).
    if (livesRef.current >= 3) unlockAchievements(["bo-perfect-board"]);
    if (clearedLevel + 1 >= 4) unlockAchievements(["bo-level-5", "site-first-step"]);
    levelClearRef.current = true;
    setLevelClear(true);
    playSoundEffect("/v1/sfx/short/goodbip.wav");
    showSnackbar(`Level ${clearedLevel + 1} clear!`, 1600);
  };

  // Called from the level-clear scene ("Next level" button / Space / Enter):
  // only now load the next board and serve its ball.
  const advanceLevel = () => {
    const nextLevel = levelRef.current + 1;
    const nextBricks = makeBricks(nextLevel);
    levelRef.current = nextLevel;
    setLevel(nextLevel);
    bricksRef.current = nextBricks;
    setBricks(nextBricks);
    ball.current = serveBall(nextLevel);
    paddleX.current = 0;
    levelClearRef.current = false;
    setLevelClear(false);
    showSnackbar(`Level ${nextLevel + 1}`);
  };

  const startGame = () => {
    resetRound();
    playingRef.current = true;
    pointerFollow.current = true;
    setOrbitLocked(true);
    setPlaying(true);
  };

  const endGame = (message: string) => {
    playingRef.current = false;
    levelClearRef.current = false;
    setLevelClear(false);
    setOrbitLocked(false);
    const record = readGameRecord(GAME_ID);
    const nextBest = keepBest(record?.best || 0, scoreRef.current);
    const nextProgress = Math.max(record?.progress || 0, levelRef.current + 1);
    writeGameRecord(GAME_ID, { best: nextBest, progress: nextProgress });
    setBest(nextBest);
    setPlaying(false);
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar(message);
  };

  useFrame((state, delta) => {
    const step = Math.min(delta, 1 / 30) * 60;
    const paddle = paddleMesh.current;
    const mesh = ballMesh.current;
    if (!paddle || !mesh) return;

    const { camera, pointer, raycaster } = state;
    if (pointer.x !== lastPointer.current.x || pointer.y !== lastPointer.current.y) {
      lastPointer.current.x = pointer.x;
      lastPointer.current.y = pointer.y;
      if (playingRef.current && !pausedRef.current && !levelClearRef.current && !drag.current) {
        raycaster.setFromCamera(pointer, camera);
        if (raycaster.ray.intersectPlane(PLAY_PLANE, pointerHit)) {
          pointerTargetX.current = clamp(pointerHit.x, PADDLE_MIN_X, PADDLE_MAX_X);
          pointerFollow.current = true;
        }
      }
    }

    // levelClearRef freezes the ball and paddle on the between-levels scene.
    if (playingRef.current && !pausedRef.current && !levelClearRef.current) {
      const axis = (moveRight ? 1 : 0) - (moveLeft ? 1 : 0);
      if (axis !== 0) {
        pointerFollow.current = false;
        paddleX.current = clamp(
          paddleX.current + axis * PADDLE.speed * step,
          PADDLE_MIN_X,
          PADDLE_MAX_X
        );
      } else if (!drag.current && pointerFollow.current && pointerTargetX.current !== null) {
        paddleX.current = pointerTargetX.current;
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
        unlockAchievements(["bo-first-brick"]);
      }
      if (changed) setBricks([...bricksRef.current]);

      if (bricksRef.current.every((brick) => !brick.alive)) {
        if (levelRef.current >= LEVELS.length - 1) {
          if (livesRef.current >= 3) unlockAchievements(["bo-perfect-board"]);
          unlockAchievements(["bo-all-levels"]);
          endGame("All levels cleared");
        }
        else completeLevel();
      } else if (next.y < TABLE.minY) {
        livesRef.current -= 1;
        setLives(livesRef.current);
        if (livesRef.current <= 0) {
          endGame("Game over");
        } else {
          ball.current = serveBall(levelRef.current);
          showSnackbar(`Lives ${livesRef.current}`);
        }
      }
    }

    paddle.position.set(paddleX.current, -PADDLE.y, 0);
    mesh.position.set(ball.current.x, ball.current.y, 0);
  });

  // Between-levels scene, shown via the HUD slot (same pattern as the
  // level-clear screen in Stack Tower). The scene lives outside the
  // Cabinet so it stays readable whatever the camera angle is.
  useLayoutEffect(() => {
    if (!levelClear) {
      setHud(null);
      return;
    }

    setHud(
      <div className={styles.levelClear}>
        <p className={styles.levelClearTitle}>Level {level + 1} clear!</p>
        <p className={styles.levelClearCopy}>
          Score {score}
          {lives === 3 ? " — flawless board!" : ""}
        </p>
        <button className={styles.nextLevel} type="button" onClick={advanceLevel}>
          Next level
        </button>
        <p className={styles.levelClearHint}>or press Space / Enter</p>
      </div>
    );
    return () => setHud(null);
  }, [level, levelClear, lives, score, setHud]);

  // Space / Enter also dismisses the between-levels scene. Registered
  // separately from the HUD effect so a re-render never leaves it dead.
  useEffect(() => {
    if (!levelClear) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space" && event.code !== "Enter") return;
      if (pausedRef.current) return;
      event.preventDefault();
      advanceLevel();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [levelClear, pausedRef]);

  return (
    <Cabinet score={score} best={best} playing={playing} onStart={startGame}>
      <SolidBox ref={ballMesh} args={[BALL.size, BALL.size, BALL.size]} color="#00ff00" scale={0.9} />
      <SolidBox ref={paddleMesh} args={[PADDLE.w, PADDLE.h, 0.1]} color="#ff9900" position={[0, -PADDLE.y, 0]} />
      {playing && (
        <group>
          <Text
            color="#ff9900"
            fontSize={0.12}
            position={[LIFE.x, LIFE.y + 0.24, LIFE.z]}
            anchorX="center"
            anchorY="middle"
          >
            LIVES
          </Text>
          {Array.from({ length: lives }, (_, index) => (
            <SolidBox
              key={`life-${index}`}
              args={[LIFE.size, LIFE.size, 0.08]}
              color="#ff9900"
              position={[LIFE.x + (index - 1) * LIFE.gap, LIFE.y, LIFE.z]}
            />
          ))}
          <Text
            color="#ff9900"
            fontSize={0.12}
            position={[LIFE.x, LIFE.y - 0.24, LIFE.z]}
            anchorX="center"
            anchorY="middle"
          >
            {`LEVEL ${level + 1}`}
          </Text>
        </group>
      )}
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

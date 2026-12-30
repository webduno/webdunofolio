"use client";

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import type { PerspectiveCamera, Vector3 } from "three";
import { keepBest, pick, toScore } from "@/lib/v1/math/scalar.js";
import { overlaps2 } from "@/lib/v1/math/aabb.js";
import { readGameRecord, writeGameRecord } from "@/lib/v1/storage";
import { unlockAchievements } from "@/lib/v1/achievements";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore, usePauseGate } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import { useKeyboardControls } from "@/components/v1/useKeyboardControls";
import styles from "./snake.module.css";

const GRID = 14;
const CELL = 0.48;
const START_STEP = 0.16;
const MIN_STEP = 0.08;
const SWIPE_MIN = 24;
const VIEW_HALF_WIDTH = 4.2;
const PORTRAIT_ASPECT = 0.8;
const PORTRAIT_SHIFT = 2.6;
const SCORE_SIDE_X = 2.1;
const GAME_ID = "snake";

type Cell = { x: number; z: number };
type Dir = { x: number; z: number };

const START_DIR: Dir = { x: 1, z: 0 };
const START_SNAKE: Cell[] = [
  { x: 6, z: 7 },
  { x: 5, z: 7 },
  { x: 4, z: 7 },
];

function rect(x0: number, z0: number, x1: number, z1: number): Cell[] {
  const cells: Cell[] = [];
  for (let z = z0; z <= z1; z += 1) {
    for (let x = x0; x <= x1; x += 1) cells.push({ x, z });
  }
  return cells;
}

const FOOD_PER_LEVEL = 5;
/** Seconds the cleared board stays frozen before the next level loads. */
const LEVEL_DELAY = 1.5;
/** Obstacle cells per level. Keep row z=7 near the start clear so the snake never spawns into a wall. */
const LEVELS: Cell[][] = [
  [],
  [...rect(2, 2, 3, 3), ...rect(10, 2, 11, 3), ...rect(2, 10, 3, 11), ...rect(10, 10, 11, 11)],
  [...rect(3, 3, 10, 3), ...rect(3, 10, 10, 10)],
  [...rect(3, 1, 3, 5), ...rect(3, 9, 3, 12), ...rect(10, 1, 10, 5), ...rect(10, 9, 10, 12)],
  [
    ...rect(2, 2, 5, 2),
    ...rect(8, 2, 11, 2),
    ...rect(2, 11, 5, 11),
    ...rect(8, 11, 11, 11),
    ...rect(2, 3, 2, 5),
    ...rect(2, 8, 2, 10),
    ...rect(11, 3, 11, 5),
    ...rect(11, 8, 11, 10),
  ],
  [
    ...rect(1, 1, 3, 1),
    ...rect(1, 2, 1, 4),
    ...rect(10, 1, 12, 1),
    ...rect(12, 2, 12, 4),
    ...rect(1, 12, 3, 12),
    ...rect(1, 9, 1, 11),
    ...rect(10, 12, 12, 12),
    ...rect(12, 9, 12, 11),
    ...rect(6, 3, 7, 4),
    ...rect(6, 9, 7, 10),
  ],
  [
    ...rect(2, 3, 5, 3),
    ...rect(8, 5, 11, 5),
    ...rect(2, 8, 5, 8),
    ...rect(8, 10, 11, 10),
    ...rect(6, 1, 7, 1),
    ...rect(6, 12, 7, 12),
  ],
  [
    ...rect(6, 2, 7, 2),
    ...rect(4, 4, 5, 4),
    ...rect(8, 4, 9, 4),
    ...rect(2, 5, 2, 8),
    ...rect(11, 5, 11, 8),
    ...rect(4, 9, 5, 9),
    ...rect(8, 9, 9, 9),
    ...rect(6, 11, 7, 11),
  ],
  [
    ...rect(2, 2, 3, 2),
    ...rect(6, 2, 7, 2),
    ...rect(10, 2, 11, 2),
    ...rect(4, 5, 5, 5),
    ...rect(8, 5, 9, 5),
    ...rect(4, 8, 5, 8),
    ...rect(8, 8, 9, 8),
    ...rect(2, 11, 3, 11),
    ...rect(6, 11, 7, 11),
    ...rect(10, 11, 11, 11),
  ],
  [
    ...rect(2, 2, 5, 2),
    ...rect(8, 2, 11, 2),
    ...rect(6, 4, 7, 5),
    ...rect(2, 5, 2, 6),
    ...rect(11, 5, 11, 6),
    ...rect(2, 8, 2, 9),
    ...rect(11, 8, 11, 9),
    ...rect(6, 8, 7, 9),
    ...rect(2, 11, 5, 11),
    ...rect(8, 11, 11, 11),
  ],
];

function cellPos(x: number, z: number): [number, number, number] {
  const mid = (GRID - 1) / 2;
  return [(x - mid) * CELL, 0.22, (z - mid) * CELL];
}

function cellBox(cell: Cell) {
  return { x: cell.x, y: cell.z, w: 1, h: 1 };
}

function sameCell(a: Cell, b: Cell) {
  return overlaps2(cellBox(a), cellBox(b));
}

function inBounds(cell: Cell) {
  return cell.x >= 0 && cell.x < GRID && cell.z >= 0 && cell.z < GRID;
}

function startSnake() {
  return START_SNAKE.map((cell) => ({ ...cell }));
}

function emptyCells(snake: Cell[], blocked: Cell[] = []) {
  const cells: Cell[] = [];
  for (let z = 0; z < GRID; z += 1) {
    for (let x = 0; x < GRID; x += 1) {
      const cell = { x, z };
      if (snake.some((part) => sameCell(part, cell))) continue;
      if (blocked.some((part) => sameCell(part, cell))) continue;
      cells.push(cell);
    }
  }
  return cells;
}

function spawnFood(snake: Cell[], blocked: Cell[] = []) {
  const cells = emptyCells(snake, blocked);
  if (!cells.length) return null;
  return pick(cells) as Cell;
}

function stepTime(score: number) {
  return Math.max(MIN_STEP, START_STEP - score * 0.004);
}

function isReverse(next: Dir, current: Dir) {
  return next.x === -current.x && next.z === -current.z;
}

function SnakeCamera() {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const aspect = useThree((state) => state.size.width / state.size.height);
  const base = useRef<Vector3 | null>(null);
  const shift = aspect < PORTRAIT_ASPECT ? PORTRAIT_SHIFT : 0;

  useEffect(() => {
    if (!base.current) base.current = camera.position.clone();
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    const fitDistance = VIEW_HALF_WIDTH / (tan * aspect);
    const scale = Math.max(1, fitDistance / base.current.length());
    // R3F cameras are updated in place.
    // eslint-disable-next-line react-hooks/immutability
    camera.position.copy(base.current).multiplyScalar(scale);
    camera.position.z += shift;
  }, [aspect, camera, shift]);

  useFrame(() => {
    camera.lookAt(0, 0, shift);
  });

  return null;
}

type ScoreLabelProps = { label: string; value: number; color: string; x: number; z: number };

function ScoreLabel({ label, value, color, x, z }: ScoreLabelProps) {
  return (
    <group position={[x, 0.08, z]}>
      <Text color={color} fontSize={0.2} anchorX="center" position={[0, 0, -0.34]} rotation={[-Math.PI / 2, 0, 0]}>
        {label}
      </Text>
      <Text color={color} fontSize={0.42} anchorX="center" position={[0, 0, 0.1]} rotation={[-Math.PI / 2, 0, 0]}>
        {String(value)}
      </Text>
    </group>
  );
}

export function SnakeGame() {
  const { pausedRef, playSoundEffect, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const keys = useKeyboardControls();
  const playingRef = useRef(false);
  const startBoard = useRef<{ snake: Cell[]; food: Cell | null } | null>(null);
  if (!startBoard.current) {
    const snake = startSnake();
    startBoard.current = { snake, food: spawnFood(snake, LEVELS[0]) };
  }
  const snakeRef = useRef<Cell[]>(startBoard.current.snake);
  const foodRef = useRef<Cell | null>(startBoard.current.food);
  const dirRef = useRef<Dir>({ ...START_DIR });
  const queuedDir = useRef<Dir | null>(null);
  const scoreRef = useRef(0);
  const levelRef = useRef(0);
  const stepTimer = useRef(0);
  // Between-levels intermission: eating the last food of a level freezes
  // the cleared board for LEVEL_DELAY seconds before the next one loads.
  const levelClearRef = useRef(false);
  const levelTimer = useRef(0);
  const upHeld = useRef(false);
  const downHeld = useRef(false);
  const leftHeld = useRef(false);
  const rightHeld = useRef(false);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [playing, setPlaying] = useState(false);
  usePauseGate(playing);
  const [gameOver, setGameOver] = useState(false);
  const [levelClear, setLevelClear] = useState(false);
  const [level, setLevel] = useState(0);
  const [snake, setSnake] = useState<Cell[]>(startBoard.current.snake);
  const [food, setFood] = useState<Cell | null>(startBoard.current.food);

  const syncView = () => {
    setSnake(snakeRef.current.map((cell) => ({ ...cell })));
    setFood(foodRef.current ? { ...foodRef.current } : null);
    setScore(toScore(scoreRef.current));
  };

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
    snakeRef.current = startSnake();
    foodRef.current = spawnFood(snakeRef.current, LEVELS[0]);
    dirRef.current = { ...START_DIR };
    queuedDir.current = null;
    scoreRef.current = 0;
    levelRef.current = 0;
    setLevel(0);
    levelClearRef.current = false;
    setLevelClear(false);
    levelTimer.current = 0;
    stepTimer.current = 0;
    upHeld.current = keys.moveForward;
    downHeld.current = keys.moveBackward;
    leftHeld.current = keys.moveLeft;
    rightHeld.current = keys.moveRight;
    playingRef.current = true;
    setPlaying(true);
    setGameOver(false);
    syncView();
  };

  const endGame = (message: string) => {
    const finalScore = toScore(scoreRef.current);
    playingRef.current = false;
    levelClearRef.current = false;
    setLevelClear(false);
    scoreRef.current = finalScore;
    setScore(finalScore);
    const nextBest = keepBest(readGameRecord(GAME_ID)?.best || 0, finalScore);
    writeGameRecord(GAME_ID, { best: nextBest, progress: finalScore });
    setBest(nextBest);
    setPlaying(false);
    setGameOver(true);
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar(message);
  };

  // Fired the moment the last food of a level is eaten: freeze the
  // cleared board and start the intermission instead of loading the
  // next level right away.
  const completeLevel = () => {
    // Trophy shelf: reaching level 2 (index 1) is the first level-up.
    unlockAchievements(["sn-level-1", "site-first-step"]);
    levelClearRef.current = true;
    setLevelClear(true);
    levelTimer.current = 0;
    playSoundEffect("/v1/sfx/short/goodbip.wav");
    showSnackbar(`Level ${levelRef.current + 1} clear!`, 1600);
  };

  // Called by the intermission timer (and the Next level button / Space)
  // to load the next board.
  const advanceLevel = () => {
    const nextLevel = levelRef.current + 1;
    levelRef.current = nextLevel;
    setLevel(nextLevel);
    levelClearRef.current = false;
    setLevelClear(false);
    snakeRef.current = startSnake();
    foodRef.current = spawnFood(snakeRef.current, LEVELS[nextLevel]);
    dirRef.current = { ...START_DIR };
    queuedDir.current = null;
    stepTimer.current = 0;
    playSoundEffect("/v1/sfx/short/goodbip.wav");
    showSnackbar(`Level ${nextLevel + 1}`);
  };

  const queueTurn = (next: Dir) => {
    if (isReverse(next, dirRef.current)) return;
    if (next.x === dirRef.current.x && next.z === dirRef.current.z) return;
    queuedDir.current = next;
  };

  useEffect(() => {
    let start: { x: number; y: number } | null = null;

    const handleDown = (event: globalThis.PointerEvent) => {
      start = { x: event.clientX, y: event.clientY };
    };

    const handleUp = (event: globalThis.PointerEvent) => {
      if (!start || !playingRef.current || pausedRef.current || levelClearRef.current) return;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      start = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_MIN) return;
      if (Math.abs(dx) > Math.abs(dy)) {
        queueTurn({ x: Math.sign(dx), z: 0 });
        return;
      }
      queueTurn({ x: 0, z: Math.sign(dy) });
    };

    const handleCancel = () => {
      start = null;
    };

    window.addEventListener("pointerdown", handleDown);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleCancel);
    return () => {
      window.removeEventListener("pointerdown", handleDown);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleCancel);
    };
  }, []);

  const padButton = (className: string, label: string, dir: Dir, arrow: string) => (
    <button
      className={className}
      type="button"
      aria-label={label}
      onPointerDown={(event: PointerEvent<HTMLButtonElement>) => {
        event.preventDefault();
        queueTurn(dir);
      }}
    >
      {arrow}
    </button>
  );

  useEffect(() => {
    const record = readGameRecord(GAME_ID);
    if (record?.best) setBest(record.best);
  }, []);

  useLayoutEffect(() => {
    if (levelClear) {
      setHud(
        <div
          className={styles.levelClear}
          style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}
        >
          <p className={styles.levelClearTitle}>Level {level + 1} clear!</p>
          <p className={styles.levelClearCopy}>Score {toScore(score)}</p>
          <button className={styles.nextLevel} type="button" onClick={advanceLevel}>
            Next level
          </button>
          <p className={styles.levelClearHint}>or press Space</p>
        </div>
      );
      return () => setHud(null);
    }

    if (gameOver) {
      setHud(
        <div
          className={styles.gameOver}
          style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}
        >
          <p className={styles.gameOverTitle}>Game over</p>
          <p className={styles.gameOverFinalLabel}>Final score</p>
          <p className={styles.gameOverScore}>{toScore(score)}</p>
          {best > 0 && <p className={styles.gameOverBest}>Best {toScore(best)}</p>}
          <button className={styles.restart} type="button" onClick={startGame}>
            Restart
          </button>
        </div>
      );
      return () => setHud(null);
    }

    if (!playing) {
      setHud(null);
      return;
    }

    setHud(
      <div className={styles.pad}>
        {padButton(styles.up, "Turn up", { x: 0, z: -1 }, "↑")}
        {padButton(styles.left, "Turn left", { x: -1, z: 0 }, "←")}
        {padButton(styles.right, "Turn right", { x: 1, z: 0 }, "→")}
        {padButton(styles.down, "Turn down", { x: 0, z: 1 }, "↓")}
      </div>
    );

    return () => setHud(null);
  }, [best, gameOver, level, levelClear, playing, score, setHud]);

  // Space skips the between-levels intermission. Registered separately
  // from the HUD effect so a re-render never leaves it dead.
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

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);

    if (!levelClearRef.current) {
      if (keys.moveForward && !upHeld.current) queueTurn({ x: 0, z: -1 });
      if (keys.moveBackward && !downHeld.current) queueTurn({ x: 0, z: 1 });
      if (keys.moveLeft && !leftHeld.current) queueTurn({ x: -1, z: 0 });
      if (keys.moveRight && !rightHeld.current) queueTurn({ x: 1, z: 0 });
    }
    upHeld.current = keys.moveForward;
    downHeld.current = keys.moveBackward;
    leftHeld.current = keys.moveLeft;
    rightHeld.current = keys.moveRight;

    if (!playingRef.current || pausedRef.current) return;

    // Between levels: the cleared board stays frozen for LEVEL_DELAY
    // seconds (Esc pause holds the timer), then the next level loads.
    if (levelClearRef.current) {
      levelTimer.current += dt;
      if (levelTimer.current >= LEVEL_DELAY) {
        advanceLevel();
        syncView();
      }
      return;
    }

    stepTimer.current += dt;
    if (stepTimer.current < stepTime(scoreRef.current)) return;
    stepTimer.current = 0;

    if (queuedDir.current && !isReverse(queuedDir.current, dirRef.current)) {
      dirRef.current = queuedDir.current;
    }
    queuedDir.current = null;

    const head = snakeRef.current[0];
    if (!head) return;

    const next = { x: head.x + dirRef.current.x, z: head.z + dirRef.current.z };
    const neck = snakeRef.current[1];
    if (neck && sameCell(next, neck)) {
      dirRef.current = { x: head.x - neck.x, z: head.z - neck.z };
      return;
    }
    if (!inBounds(next)) {
      endGame("Hit the wall");
      return;
    }
    const obstacles = LEVELS[levelRef.current];
    if (obstacles.some((cell) => sameCell(cell, next))) {
      endGame("Hit the wall");
      return;
    }

    const foodCell = foodRef.current;
    const ate = Boolean(foodCell && sameCell(next, foodCell));
    const body = ate ? snakeRef.current : snakeRef.current.slice(0, -1);
    if (body.some((part) => sameCell(part, next))) {
      endGame("Hit yourself");
      return;
    }

    snakeRef.current = [next, ...body];
    if (ate) {
      scoreRef.current += 1;
      unlockAchievements(["sn-first-snack"]);
      const lastLevel = levelRef.current >= LEVELS.length - 1;
      if (!lastLevel && scoreRef.current % FOOD_PER_LEVEL === 0) {
        completeLevel();
        syncView();
        return;
      }
      foodRef.current = spawnFood(snakeRef.current, obstacles);
      if (!foodRef.current) {
        syncView();
        unlockAchievements(["sn-full-board"]);
        endGame("Board filled");
        return;
      }
    }

    syncView();
  });

  const board = GRID * CELL;

  return (
    <>
      <SnakeCamera />
      <SolidBox args={[board + 0.5, 0.18, board + 0.5]} color="#ffffff" position={[0, -0.08, 0]} />
      <SolidBox
        args={[1.6, 0.32, 0.7]}
        color="#0099ff"
        position={[0, 0.28, board / 2 + 1.15]}
        onClick={handleStart}
      />
      {!playing && !gameOver && (
        <Text
          color="#0099ff"
          fontSize={0.24}
          anchorX="center"
          position={[0, 0.08, board / 2 + 1.95]}
          rotation={[-Math.PI / 2, 0, 0]}
          onClick={handleStart}
        >
          Click the BLUE Button to Play
        </Text>
      )}
      {playing && (
        <Text
          color="#9aa3ad"
          fontSize={0.24}
          anchorX="center"
          position={[0, 0.08, board / 2 + 1.95]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          {`LEVEL ${level + 1}`}
        </Text>
      )}
      {playing && (
        <ScoreLabel
          label="SCORE"
          value={toScore(score)}
          color="#0099ff"
          x={-SCORE_SIDE_X}
          z={board / 2 + 1.15}
        />
      )}
      {best > 0 && (
        <ScoreLabel label="BEST" value={toScore(best)} color="#ff9900" x={SCORE_SIDE_X} z={board / 2 + 1.15} />
      )}
      <SolidBox args={[board + 0.7, 0.28, 0.16]} color="#9aa3ad" position={[0, 0.1, -(board + 0.4) / 2]} />
      <SolidBox args={[board + 0.7, 0.28, 0.16]} color="#9aa3ad" position={[0, 0.1, (board + 0.4) / 2]} />
      <SolidBox args={[0.16, 0.28, board + 0.7]} color="#9aa3ad" position={[-(board + 0.4) / 2, 0.1, 0]} />
      <SolidBox args={[0.16, 0.28, board + 0.7]} color="#9aa3ad" position={[(board + 0.4) / 2, 0.1, 0]} />
      {Array.from({ length: GRID * GRID }, (_, index) => {
        const x = index % GRID;
        const z = Math.floor(index / GRID);
        return (
          <SolidBox
            key={`cell-${x}-${z}`}
            args={[CELL * 0.9, 0.06, CELL * 0.9]}
            color={(x + z) % 2 === 0 ? "#e8e8e8" : "#f4f4f4"}
            position={[cellPos(x, z)[0], 0.04, cellPos(x, z)[2]]}
          />
        );
      })}
      {LEVELS[level].map((cell) => (
        <SolidBox
          key={`obstacle-${cell.x}-${cell.z}`}
          args={[CELL * 0.9, 0.28, CELL * 0.9]}
          color="#9aa3ad"
          position={[cellPos(cell.x, cell.z)[0], 0.18, cellPos(cell.x, cell.z)[2]]}
        />
      ))}
      {snake.map((part, index) => (
        <SolidBox
          key={`snake-${index}`}
          args={[CELL * 0.72, index === 0 ? 0.42 : 0.32, CELL * 0.72]}
          color={index === 0 ? "#ff9900" : "#00ff00"}
          position={cellPos(part.x, part.z)}
        />
      ))}
      {food && (
        <SolidBox
          args={[CELL * 0.5, 0.36, CELL * 0.5]}
          color="#ff0000"
          position={cellPos(food.x, food.z)}
        />
      )}
    </>
  );
}

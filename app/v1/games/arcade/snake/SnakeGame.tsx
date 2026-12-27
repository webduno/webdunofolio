"use client";

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import type { PerspectiveCamera, Vector3 } from "three";
import { keepBest, pick, toScore } from "@/lib/v1/math/scalar.js";
import { overlaps2 } from "@/lib/v1/math/aabb.js";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore } from "@/components/v1/GameCore";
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

type Cell = { x: number; z: number };
type Dir = { x: number; z: number };

const START_DIR: Dir = { x: 1, z: 0 };
const START_SNAKE: Cell[] = [
  { x: 6, z: 7 },
  { x: 5, z: 7 },
  { x: 4, z: 7 },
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

function emptyCells(snake: Cell[]) {
  const cells: Cell[] = [];
  for (let z = 0; z < GRID; z += 1) {
    for (let x = 0; x < GRID; x += 1) {
      const cell = { x, z };
      if (snake.some((part) => sameCell(part, cell))) continue;
      cells.push(cell);
    }
  }
  return cells;
}

function spawnFood(snake: Cell[]) {
  const cells = emptyCells(snake);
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

export function SnakeGame() {
  const { playSoundEffect, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const keys = useKeyboardControls();
  const playingRef = useRef(false);
  const startBoard = useRef<{ snake: Cell[]; food: Cell | null } | null>(null);
  if (!startBoard.current) {
    const snake = startSnake();
    startBoard.current = { snake, food: spawnFood(snake) };
  }
  const snakeRef = useRef<Cell[]>(startBoard.current.snake);
  const foodRef = useRef<Cell | null>(startBoard.current.food);
  const dirRef = useRef<Dir>({ ...START_DIR });
  const queuedDir = useRef<Dir | null>(null);
  const scoreRef = useRef(0);
  const stepTimer = useRef(0);
  const upHeld = useRef(false);
  const downHeld = useRef(false);
  const leftHeld = useRef(false);
  const rightHeld = useRef(false);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [playing, setPlaying] = useState(false);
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
    foodRef.current = spawnFood(snakeRef.current);
    dirRef.current = { ...START_DIR };
    queuedDir.current = null;
    scoreRef.current = 0;
    stepTimer.current = 0;
    upHeld.current = keys.moveForward;
    downHeld.current = keys.moveBackward;
    leftHeld.current = keys.moveLeft;
    rightHeld.current = keys.moveRight;
    playingRef.current = true;
    setPlaying(true);
    syncView();
  };

  const endGame = (message: string) => {
    const finalScore = toScore(scoreRef.current);
    playingRef.current = false;
    scoreRef.current = finalScore;
    setScore(finalScore);
    setBest((current) => keepBest(current, finalScore));
    setPlaying(false);
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar(message);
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
      if (!start || !playingRef.current) return;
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

  useLayoutEffect(() => {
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
  }, [playing, setHud]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);

    if (keys.moveForward && !upHeld.current) queueTurn({ x: 0, z: -1 });
    if (keys.moveBackward && !downHeld.current) queueTurn({ x: 0, z: 1 });
    if (keys.moveLeft && !leftHeld.current) queueTurn({ x: -1, z: 0 });
    if (keys.moveRight && !rightHeld.current) queueTurn({ x: 1, z: 0 });
    upHeld.current = keys.moveForward;
    downHeld.current = keys.moveBackward;
    leftHeld.current = keys.moveLeft;
    rightHeld.current = keys.moveRight;

    if (!playingRef.current) return;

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
      foodRef.current = spawnFood(snakeRef.current);
      if (!foodRef.current) {
        syncView();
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
      <Text
        color="#0099ff"
        fontSize={playing ? 0.42 : 0.24}
        position={[0, 0.08, board / 2 + 1.85]}
        rotation={[-Math.PI / 2, 0, 0]}
        onClick={handleStart}
      >
        {playing ? String(toScore(score)) : "Click the BLUE Button to Play"}
      </Text>
      {best > 0 && (
        <Text
          color="#ff9900"
          fontSize={0.24}
          position={[1.7, 0.08, board / 2 + 1.9]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          {toScore(best)}
        </Text>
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

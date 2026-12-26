"use client";

import { useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { keepBest, toScore } from "@/lib/v1/math/scalar.js";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore } from "@/components/v1/GameCore";

const GRID = 12;
const CELL = 0.5;
const ICE_MELT = 15;
const FAST_STEP = 0.3;
const SLOW_STEP = 1.5;
const WAVE_WAIT = 10;
const START_ICE = 12;

type Cell = { x: number; y: number };
type Shrimp = { id: number; x: number; y: number; lives: number };
type IceCube = { x: number; y: number; age: number };
type Enemy = {
  id: number;
  type: "fast" | "slow";
  path: Cell[];
  index: number;
};

function cellPos(x: number, y: number): [number, number, number] {
  return [(x - 6) * CELL, 0.08, (y - 6) * CELL];
}

function makeShrimps(): Shrimp[] {
  return Array.from({ length: GRID }, (_, y) => ({
    id: y + 1,
    x: 0,
    y,
    lives: 1,
  }));
}

function generatePath(): Cell[] {
  const path: Cell[] = [];
  let x = GRID - 1;
  let y = Math.floor(Math.random() * GRID);
  path.push({ x, y });

  while (x > 0) {
    if (Math.random() > 0.3) {
      x -= 1;
    } else if (Math.random() > 0.5 && y > 0) {
      y -= 1;
    } else if (y < GRID - 1) {
      y += 1;
    }
    path.push({ x, y });
  }

  return path;
}

export function FridgeTowerGame() {
  const { playSoundEffect, showSnackbar } = useGameCore();
  const playingRef = useRef(false);
  const shrimpsRef = useRef<Shrimp[]>(makeShrimps());
  const enemiesRef = useRef<Enemy[]>([]);
  const iceRef = useRef<IceCube[]>([]);
  const iceCountRef = useRef(START_ICE);
  const scoreRef = useRef(0);
  const waveRef = useRef(1);
  const nextId = useRef(100);
  const fastTimer = useRef(0);
  const slowTimer = useRef(0);
  const waveTimer = useRef(0);
  const spawnQueue = useRef<number[]>([]);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [shrimps, setShrimps] = useState<Shrimp[]>(makeShrimps());
  const [enemies, setEnemies] = useState<Enemy[]>([]);
  const [iceCubes, setIceCubes] = useState<IceCube[]>([]);
  const [iceCount, setIceCount] = useState(START_ICE);

  const syncView = () => {
    setShrimps([...shrimpsRef.current]);
    setEnemies([...enemiesRef.current]);
    setIceCubes([...iceRef.current]);
    setIceCount(iceCountRef.current);
    setScore(toScore(scoreRef.current));
  };

  const spawnEnemy = () => {
    const path = generatePath();
    enemiesRef.current.push({
      id: nextId.current++,
      type: Math.random() > 0.5 ? "fast" : "slow",
      path,
      index: 0,
    });
  };

  const endGame = (message: string) => {
    playingRef.current = false;
    setBest((current) => keepBest(current, scoreRef.current));
    setPlaying(false);
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar(message);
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
    shrimpsRef.current = makeShrimps();
    enemiesRef.current = [];
    iceRef.current = [];
    iceCountRef.current = START_ICE;
    scoreRef.current = 0;
    waveRef.current = 1;
    fastTimer.current = 0;
    slowTimer.current = 0;
    waveTimer.current = 0;
    spawnQueue.current = [0.2, 1.2, 2.2];
    playingRef.current = true;
    setPlaying(true);
    syncView();
    showSnackbar("Click a tile to place ice");
  };

  const restockIce = (amount: number) => {
    iceCountRef.current = Math.min(START_ICE, iceCountRef.current + amount);
  };

  const placeIce = (x: number, y: number) => {
    if (!playingRef.current) return;
    if (iceCountRef.current <= 0) return;
    if (x === 0) return;
    if (iceRef.current.some((cube) => cube.x === x && cube.y === y)) return;
    iceRef.current.push({ x, y, age: 0 });
    iceCountRef.current -= 1;
    syncView();
  };

  const hitIce = (enemy: Enemy) => {
    const current = enemy.path[enemy.index];
    const next = enemy.path[enemy.index + 1];
    const iceIndex = iceRef.current.findIndex(
      (cube) =>
        (cube.x === current.x && cube.y === current.y) ||
        (next && cube.x === next.x && cube.y === next.y)
    );
    if (iceIndex === -1) return false;
    iceRef.current.splice(iceIndex, 1);
    restockIce(1);
    if (enemy.type === "fast") scoreRef.current += 1;
    return true;
  };

  const stepEnemies = (type: Enemy["type"]) => {
    const remaining: Enemy[] = [];
    for (const enemy of enemiesRef.current) {
      if (enemy.type !== type) {
        remaining.push(enemy);
        continue;
      }
      if (hitIce(enemy)) continue;

      const nextIndex = enemy.index + 1;
      const next = enemy.path[nextIndex];
      if (next && next.x === 0) {
        const shrimp = shrimpsRef.current.find((item) => item.x === 0 && item.y === next.y);
        if (shrimp) {
          shrimp.lives -= 1;
          if (shrimp.lives <= 0) {
            shrimpsRef.current = shrimpsRef.current.filter((item) => item.id !== shrimp.id);
          }
        }
        continue;
      }
      if (!next) continue;
      remaining.push({ ...enemy, index: nextIndex });
    }
    enemiesRef.current = remaining;
  };

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    if (!playingRef.current) return;

    const iceBeforeMelt = iceRef.current.length;
    iceRef.current = iceRef.current
      .map((cube) => ({ ...cube, age: cube.age + dt }))
      .filter((cube) => cube.age < ICE_MELT);
    restockIce(iceBeforeMelt - iceRef.current.length);

    fastTimer.current += dt;
    slowTimer.current += dt;
    waveTimer.current += dt;

    spawnQueue.current = spawnQueue.current
      .map((wait) => wait - dt)
      .filter((wait) => {
        if (wait > 0) return true;
        spawnEnemy();
        return false;
      });

    if (fastTimer.current >= FAST_STEP) {
      fastTimer.current = 0;
      stepEnemies("fast");
    }
    if (slowTimer.current >= SLOW_STEP) {
      slowTimer.current = 0;
      stepEnemies("slow");
    }

    if (waveTimer.current >= WAVE_WAIT) {
      waveTimer.current = 0;
      const count = Math.min(waveRef.current + 2, 5);
      spawnQueue.current.push(...Array.from({ length: count }, (_, i) => i));
      waveRef.current += 1;
    }

    if (shrimpsRef.current.length <= 9) {
      syncView();
      endGame("3 shrimps spoiled the batch");
      return;
    }

    syncView();
  });

  return (
    <>
      <SolidBox args={[6.5, 0.4, 6.5]} color="#ffffff" position={[-0.25, -0.16, -0.25]} />
      <SolidBox
        args={[1.8, 0.36, 0.9]}
        color="#0099ff"
        position={[0, 0.28, -4.55]}
        onClick={handleStart}
      />
      <Text
        color="#0099ff"
        fontSize={playing ? 0.48 : 0.28}
        position={[0, 0.08, -3.85]}
        rotation={[-Math.PI / 2, 0, 0]}
        onClick={handleStart}
      >
        {playing ? String(toScore(score)) : "Click the BLUE Button to Play"}
      </Text>
      {best > 0 && (
        <Text
          color="#ff9900"
          fontSize={0.28}
          position={[1.7, 0.08, -3.9]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          {toScore(best)}
        </Text>
      )}
      <Text
        color="#456"
        fontSize={0.26}
        maxWidth={7}
        textAlign="center"
        position={[0, 0.08, 5.85]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        {"Click a tile to place ice.\nStop the invaders before they reach the orange shrimp.\nIce melts, then returns to the tray."}
      </Text>
      {Array.from({ length: GRID * GRID }, (_, index) => {
        const x = index % GRID;
        const y = Math.floor(index / GRID);
        const hasIce = iceCubes.some((cube) => cube.x === x && cube.y === y);
        return (
          <SolidBox
            key={`cell-${x}-${y}`}
            args={[CELL * 0.9, 0.08, CELL * 0.9]}
            color={x === 0 ? "#9fd4ff" : hasIce ? "#7fd6ff" : "#e8e8e8"}
            position={cellPos(x, y)}
            onClick={(event) => {
              event.stopPropagation();
              placeIce(x, y);
            }}
          />
        );
      })}
      {shrimps.map((shrimp) => {
        const [px, , pz] = cellPos(shrimp.x, shrimp.y);
        return (
          <SolidBox
            key={shrimp.id}
            args={[CELL * 0.5, 0.42, CELL * 0.5]}
            color="#ff9900"
            position={[px, 0.32, pz]}
          />
        );
      })}
      {iceCubes.map((cube) => {
        const [px, , pz] = cellPos(cube.x, cube.y);
        return (
          <SolidBox
            key={`${cube.x}-${cube.y}`}
            args={[CELL * 0.42, 0.28, CELL * 0.42]}
            color="#b8f0ff"
            position={[px, 0.26, pz]}
          />
        );
      })}
      {enemies.map((enemy) => {
        const cell = enemy.path[enemy.index];
        const [px, , pz] = cellPos(cell.x, cell.y);
        return (
          <SolidBox
            key={enemy.id}
            args={[CELL * 0.38, 0.55, CELL * 0.38]}
            color={enemy.type === "fast" ? "#ff4444" : "#aa5533"}
            position={[px, 0.4, pz]}
          />
        );
      })}
      {Array.from({ length: START_ICE }, (_, index) => (
        <SolidBox
          key={`ice-stock-${index}`}
          args={[0.28, 0.28, 0.28]}
          color={index < iceCount ? "#7fd6ff" : "#d9e3ea"}
          position={[-2.7 + index * 0.6, 0.2, 3.7]}
        />
      ))}
    </>
  );
}

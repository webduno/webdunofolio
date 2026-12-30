"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import type { Group, PerspectiveCamera } from "three";
import { clamp, keepBest, lerp, toScore } from "@/lib/v1/math/scalar.js";
import { readGameRecord, writeGameRecord } from "@/lib/v1/storage";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore, usePauseGate } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import styles from "./fridge-tower.module.css";

const GRID = 12;
const CELL = 0.5;
const ICE_MELT = 15;
const FAST_STEP = 0.3;
const SLOW_STEP = 1.5;
const WAVE_WAIT = 10;
const START_ICE = 12;
const MAX_ICE = START_ICE;
const FREEZE_MIN = 2.5;
const FREEZE_MAX = 5;
const HEAT_PER_MAKE = 0.4;
const HEAT_COOL_PER_SEC = 0.18;
const MAKER_POS: [number, number, number] = [-4.3, 0, 3.7];
const PLAY_CAMERA_MOBILE: [number, number, number] = [0, 10, 5];
const PLAY_CAMERA_DESKTOP: [number, number, number] = [0, 9, 4.5];
const PLAY_LOOK: [number, number, number] = [0, 0, 0];
const PLAY_FOV_MOBILE = 80;
const PLAY_FOV_DESKTOP = 72;
const START_CAMERA: [number, number, number] = [0, 4.1, 10.6];
const START_LOOK: [number, number, number] = [0, 0.1, 0.8];
const OVER_CAMERA: [number, number, number] = [6.8, 2.6, 2.2];
const OVER_LOOK: [number, number, number] = [-2.4, 0.25, 0];

type FridgePhase = "start" | "play" | "over";

type Cell = { x: number; y: number };
type Shrimp = { id: number; x: number; y: number; lives: number };
type IceCube = { x: number; y: number; age: number };
type Enemy = {
  id: number;
  type: "fast" | "slow";
  path: Cell[];
  index: number;
};

const GAME_ID = "fridge-tower";
const SAVE_EVERY = 1;

type FridgeSave = {
  score: number;
  wave: number;
  iceCount: number;
  shrimps: Shrimp[];
  ice: IceCube[];
  enemies: Enemy[];
  nextId: number;
  fastTimer: number;
  slowTimer: number;
  waveTimer: number;
  spawnQueue: number[];
  freezing: boolean;
  freezeAge: number;
  freezeDuration: number;
  heat: number;
};

function isFridgeSave(value: unknown): value is FridgeSave {
  if (!value || typeof value !== "object") return false;
  const save = value as Partial<FridgeSave>;
  return Array.isArray(save.shrimps) && Array.isArray(save.ice) && Array.isArray(save.enemies);
}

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

function Orb({
  color,
  position,
  radius,
  emissive,
  emissiveIntensity = 0,
}: {
  color: string;
  position: [number, number, number];
  radius: number;
  emissive?: string;
  emissiveIntensity?: number;
}) {
  return (
    <mesh position={position} castShadow receiveShadow>
      <sphereGeometry args={[radius, 6, 5]} />
      <meshStandardMaterial
        color={color}
        flatShading
        emissive={emissive ?? "#000"}
        emissiveIntensity={emissiveIntensity}
      />
    </mesh>
  );
}

const SHRIMP_BODY: { radius: number; position: [number, number, number]; color: string }[] = [
  { radius: 0.028, position: [-0.15, 0.1, -0.015], color: "#ff7a2f" },
  { radius: 0.034, position: [-0.1, 0.068, 0.028], color: "#ff9348" },
  { radius: 0.042, position: [-0.04, 0.05, 0.04], color: "#ffb56a" },
  { radius: 0.046, position: [0.025, 0.048, 0.02], color: "#ff8a3d" },
  { radius: 0.05, position: [0.085, 0.055, -0.01], color: "#ff6a22" },
  { radius: 0.055, position: [0.145, 0.064, -0.02], color: "#ff7a33" },
];

export function FridgeShrimp({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      {SHRIMP_BODY.map((part, index) => (
        <Orb key={index} color={part.color} position={part.position} radius={part.radius} />
      ))}
      {[
        [-0.175, 0.078, -0.055],
        [-0.188, 0.066, 0.004],
        [-0.168, 0.09, 0.048],
      ].map((fan, index) => (
        <Orb key={`fan-${index}`} color="#ffb070" position={fan as [number, number, number]} radius={0.022} />
      ))}
      <Orb color="#2a160c" position={[0.175, 0.09, 0.012]} radius={0.012} />
      <Orb color="#2a160c" position={[0.162, 0.088, -0.04]} radius={0.011} />
      {[
        [0.2, 0.1, -0.028],
        [0.238, 0.125, -0.05],
        [0.198, 0.092, 0.03],
        [0.246, 0.118, 0.062],
      ].map((tip, index) => (
        <Orb key={`ant-${index}`} color="#ffe0c2" position={tip as [number, number, number]} radius={0.01} />
      ))}
      {[
        [-0.02, 0.02, 0.07],
        [0.04, 0.018, 0.062],
        [0.005, 0.018, -0.02],
      ].map((leg, index) => (
        <Orb key={`leg-${index}`} color="#e25a1c" position={leg as [number, number, number]} radius={0.014} />
      ))}
    </group>
  );
}

const SPARK_POINTS: [number, number, number][] = [
  [0, 0.1, 0],
  [0.07, 0.16, 0.02],
  [0.125, 0.11, -0.03],
  [-0.06, 0.15, -0.04],
  [-0.115, 0.1, 0.02],
  [0.02, 0.19, -0.08],
  [0.045, 0.23, -0.125],
  [-0.02, 0.075, 0.095],
];

export function FridgeSpark({
  type,
  position,
  spin,
}: {
  type: "fast" | "slow";
  position: [number, number, number];
  spin: number;
}) {
  const group = useRef<Group>(null);
  const core = type === "fast" ? "#e8fbff" : "#ffe3a1";
  const arc = type === "fast" ? "#3ec6ff" : "#ff8c2a";
  const hot = type === "fast" ? "#fff4a8" : "#fff6d0";

  useFrame(({ clock }) => {
    const node = group.current;
    if (!node) return;
    const speed = type === "fast" ? 18 : 7;
    const pulse = 0.9 + Math.sin(clock.elapsedTime * speed + spin) * 0.12;
    node.scale.setScalar(1.7 * pulse);
  });

  return (
    <group ref={group} position={position} rotation={[0, spin, 0]}>
      {SPARK_POINTS.map((point, index) => {
        const color = index === 0 ? core : index % 2 === 0 ? hot : arc;
        const radius = index === 0 ? 0.05 : 0.034 - index * 0.002;
        return (
          <Orb
            key={index}
            color={color}
            emissive={color}
            emissiveIntensity={index === 0 ? 1.6 : 0.9}
            position={point}
            radius={radius}
          />
        );
      })}
    </group>
  );
}

function mixRgb(from: [number, number, number], to: [number, number, number], t: number) {
  const u = clamp(t, 0, 1);
  return `rgb(${Math.round(lerp(from[0], to[0], u))}, ${Math.round(lerp(from[1], to[1], u))}, ${Math.round(lerp(from[2], to[2], u))})`;
}

export function IceMaker({
  heat,
  freezeProgress,
  freezing,
  full,
  playing,
  onTap,
}: {
  heat: number;
  freezeProgress: number;
  freezing: boolean;
  full: boolean;
  playing: boolean;
  onTap: (event: { stopPropagation: () => void }) => void;
}) {
  const body = mixRgb([127, 214, 255], [255, 106, 60], heat);
  const vent = mixRgb([255, 210, 120], [255, 68, 34], heat);
  const cubeScale = 0.55 + freezeProgress * 0.55;
  const label = !playing
    ? "ICE MAKER"
    : freezing
      ? "FREEZING"
      : full
        ? "TRAY FULL"
        : heat > 0.65
          ? "HOT — WAIT"
          : "ICE MAKER";

  const handleTap = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    onTap(event);
  };

  return (
    <group position={MAKER_POS}>
      <mesh position={[0, 0.48, 0]} onPointerDown={handleTap} castShadow receiveShadow>
        <boxGeometry args={[1.35, 0.85, 1.35]} />
        <meshStandardMaterial color={body} />
      </mesh>
      {heat > 0.04 && (
        <mesh position={[0.5, 0.12 + heat * 0.28, -0.5]} scale={[1, Math.max(0.15, heat), 1]}>
          <boxGeometry args={[0.2, 0.72, 0.2]} />
          <meshStandardMaterial color={vent} />
        </mesh>
      )}
      {freezing && (
        <SolidBox
          args={[0.42, 0.42, 0.42]}
          color="#e8fbff"
          opacity={0.55 + freezeProgress * 0.4}
          position={[0, 1.05, 0]}
          scale={cubeScale}
        />
      )}
      <Text
        color="#345"
        fontSize={0.2}
        position={[0, 0.96, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        textAlign="center"
        onPointerDown={handleTap}
      >
        {label}
      </Text>
    </group>
  );
}

function isMobilePlay() {
  return window.matchMedia("only screen and (max-width: 768px)").matches;
}

function applyPlayCamera(camera: PerspectiveCamera) {
  const mobile = isMobilePlay();
  const position = mobile ? PLAY_CAMERA_MOBILE : PLAY_CAMERA_DESKTOP;
  camera.fov = mobile ? PLAY_FOV_MOBILE : PLAY_FOV_DESKTOP;
  camera.position.set(position[0], position[1], position[2]);
  camera.lookAt(PLAY_LOOK[0], PLAY_LOOK[1], PLAY_LOOK[2]);
  camera.updateProjectionMatrix();
}

function FridgeCamera({ phase }: { phase: FridgePhase }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const { setOrbitLocked } = useGameCore();

  useEffect(() => {
    if (phase !== "play") {
      setOrbitLocked(true);
      return () => setOrbitLocked(false);
    }

    applyPlayCamera(camera);
    setOrbitLocked(false);

    const handleResize = () => applyPlayCamera(camera);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [camera, phase, setOrbitLocked]);

  useFrame(() => {
    if (phase === "play") return;

    const position = phase === "over" ? OVER_CAMERA : START_CAMERA;
    const look = phase === "over" ? OVER_LOOK : START_LOOK;
    camera.fov = phase === "over" ? 50 : 55;
    camera.position.x += (position[0] - camera.position.x) * 0.08;
    camera.position.y += (position[1] - camera.position.y) * 0.08;
    camera.position.z += (position[2] - camera.position.z) * 0.08;
    camera.lookAt(look[0], look[1], look[2]);
    camera.updateProjectionMatrix();
  });

  return null;
}

export function FridgeTowerGame() {
  const { pausedRef, playSoundEffect, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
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
  const freezingRef = useRef(false);
  const freezeAgeRef = useRef(0);
  const freezeDurationRef = useRef(FREEZE_MIN);
  const heatRef = useRef(0);
  const saveAgeRef = useRef(0);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [playing, setPlaying] = useState(false);
  usePauseGate(playing);
  const [gameOver, setGameOver] = useState(false);
  const phase: FridgePhase = gameOver ? "over" : playing ? "play" : "start";
  const [shrimps, setShrimps] = useState<Shrimp[]>(makeShrimps());
  const [enemies, setEnemies] = useState<Enemy[]>([]);
  const [iceCubes, setIceCubes] = useState<IceCube[]>([]);
  const [iceCount, setIceCount] = useState(START_ICE);
  const [freezing, setFreezing] = useState(false);
  const [freezeProgress, setFreezeProgress] = useState(0);
  const [heat, setHeat] = useState(0);

  const syncView = () => {
    setShrimps([...shrimpsRef.current]);
    setEnemies([...enemiesRef.current]);
    setIceCubes([...iceRef.current]);
    setIceCount(iceCountRef.current);
    setScore(toScore(scoreRef.current));
    setFreezing(freezingRef.current);
    setFreezeProgress(
      freezeDurationRef.current > 0 ? clamp(freezeAgeRef.current / freezeDurationRef.current, 0, 1) : 0
    );
    setHeat(heatRef.current);
  };

  const persistRun = () => {
    if (!playingRef.current) return;
    const score = toScore(scoreRef.current);
    const reached = Math.max(readGameRecord(GAME_ID)?.progress || 0, score);
    writeGameRecord<FridgeSave>(GAME_ID, {
      progress: reached,
      save: {
        score: scoreRef.current,
        wave: waveRef.current,
        iceCount: iceCountRef.current,
        shrimps: shrimpsRef.current,
        ice: iceRef.current,
        enemies: enemiesRef.current,
        nextId: nextId.current,
        fastTimer: fastTimer.current,
        slowTimer: slowTimer.current,
        waveTimer: waveTimer.current,
        spawnQueue: spawnQueue.current,
        freezing: freezingRef.current,
        freezeAge: freezeAgeRef.current,
        freezeDuration: freezeDurationRef.current,
        heat: heatRef.current,
      },
    });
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
    const nextBest = keepBest(readGameRecord(GAME_ID)?.best || 0, scoreRef.current);
    writeGameRecord(GAME_ID, { best: nextBest, progress: nextBest, save: null });
    setBest(nextBest);
    setPlaying(false);
    setGameOver(true);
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
    if (gameOver) return;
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
    freezingRef.current = false;
    freezeAgeRef.current = 0;
    freezeDurationRef.current = FREEZE_MIN;
    heatRef.current = 0;
    playingRef.current = true;
    saveAgeRef.current = 0;
    setPlaying(true);
    setGameOver(false);
    syncView();
    persistRun();
    showSnackbar("Ice melts. The maker heats up if you spam it.", 2800);
  };

  const tapIceMaker = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    if (!playingRef.current || pausedRef.current) return;
    if (freezingRef.current) return;
    if (iceCountRef.current >= MAX_ICE) {
      playSoundEffect("/v1/sfx/short/errorbip.mp3");
      showSnackbar("Tray is full");
      return;
    }
    freezeDurationRef.current = lerp(FREEZE_MIN, FREEZE_MAX, heatRef.current);
    freezeAgeRef.current = 0;
    freezingRef.current = true;
    playSoundEffect("/v1/sfx/short/clock.mp3");
    syncView();
  };

  const placeIce = (x: number, y: number) => {
    if (!playingRef.current || pausedRef.current) return;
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
    if (!playingRef.current || pausedRef.current) return;

    iceRef.current = iceRef.current
      .map((cube) => ({ ...cube, age: cube.age + dt }))
      .filter((cube) => cube.age < ICE_MELT);

    if (freezingRef.current) {
      freezeAgeRef.current += dt;
      if (freezeAgeRef.current >= freezeDurationRef.current) {
        iceCountRef.current = Math.min(MAX_ICE, iceCountRef.current + 1);
        heatRef.current = clamp(heatRef.current + HEAT_PER_MAKE, 0, 1);
        freezingRef.current = false;
        freezeAgeRef.current = 0;
        playSoundEffect("/v1/sfx/short/bop.mp3");
      }
    } else {
      heatRef.current = Math.max(0, heatRef.current - dt * HEAT_COOL_PER_SEC);
    }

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
    saveAgeRef.current += dt;
    if (saveAgeRef.current >= SAVE_EVERY) {
      saveAgeRef.current = 0;
      persistRun();
    }
  });

  useEffect(() => {
    const record = readGameRecord<FridgeSave>(GAME_ID);
    if (record?.best) setBest(record.best);
    const save = record?.save;
    if (!isFridgeSave(save)) return;

    shrimpsRef.current = save.shrimps;
    enemiesRef.current = save.enemies;
    iceRef.current = save.ice;
    iceCountRef.current = save.iceCount;
    scoreRef.current = save.score;
    waveRef.current = save.wave;
    nextId.current = save.nextId;
    fastTimer.current = save.fastTimer;
    slowTimer.current = save.slowTimer;
    waveTimer.current = save.waveTimer;
    spawnQueue.current = save.spawnQueue;
    freezingRef.current = save.freezing;
    freezeAgeRef.current = save.freezeAge;
    freezeDurationRef.current = save.freezeDuration;
    heatRef.current = save.heat;
    playingRef.current = true;
    saveAgeRef.current = 0;
    setPlaying(true);
    setGameOver(false);
    syncView();
    showSnackbar("Welcome back");
    // Restores once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    if (gameOver) {
      setHud(
        <div
          className={styles.gameOver}
          style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}
        >
          <p className={styles.gameOverTitle}>Game over</p>
          <p className={styles.gameOverCopy}>3 shrimps spoiled the batch</p>
          <p className={styles.gameOverScore}>{toScore(score)}</p>
          {best > 0 && <p className={styles.gameOverBest}>{toScore(best)}</p>}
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

    const busy = freezing || iceCount >= MAX_ICE;
    const label = freezing ? "FREEZING" : iceCount >= MAX_ICE ? "TRAY FULL" : heat > 0.65 ? "HOT — WAIT" : "ICE MAKER";
    setHud(
      <div className={styles.makerHud}>
        <button
          className={`${styles.makerButton} ${heat > 0.65 ? styles.makerButtonHot : ""}`}
          disabled={busy}
          type="button"
          onPointerDown={(event) => {
            event.preventDefault();
            tapIceMaker(event);
          }}
        >
          {label}
        </button>
      </div>
    );

    return () => setHud(null);
  }, [best, freezing, gameOver, heat, iceCount, playing, score, setHud]);

  return (
    <>
      <FridgeCamera phase={phase} />
      <SolidBox args={[6.5, 0.4, 6.5]} color="#ffffff" position={[-0.25, -0.16, -0.25]} />
      {phase === "start" && (
        <SolidBox
          args={[1.8, 0.36, 0.9]}
          color="#0099ff"
          position={[0, 0.28, 4.7]}
          onClick={handleStart}
        />
      )}
      {phase === "start" && (
        <Text
          color="#0099ff"
          fontSize={0.28}
          position={[0, 0.08, 5.3]}
          rotation={[-Math.PI / 2, 0, 0]}
          onClick={handleStart}
        >
          Click the BLUE Button to Play
        </Text>
      )}
      {phase === "play" && (
        <Text
          color="#0099ff"
          fontSize={0.48}
          position={[0, 0.08, -3.85]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          {String(toScore(score))}
        </Text>
      )}
      {phase !== "over" && best > 0 && (
        <Text
          color="#ff9900"
          fontSize={0.28}
          position={phase === "play" ? [1.7, 0.08, -3.9] : [2.1, 0.08, 5.5]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          {toScore(best)}
        </Text>
      )}
      {phase === "start" && (
        <Text
          color="#456"
          fontSize={0.24}
          maxWidth={8}
          textAlign="center"
          position={[0, 0.08, 6.55]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          Protect the shrimp from sparks
        </Text>
      )}
      {phase === "play" && (
        <Text
          color="#456"
          fontSize={0.26}
          maxWidth={8}
          textAlign="center"
          position={[0, 0.08, -4.4]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          Click a tile · tap ICE MAKER to restock
        </Text>
      )}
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
        return <FridgeShrimp key={shrimp.id} position={[px, 0.14, pz]} />;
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
          <FridgeSpark
            key={enemy.id}
            type={enemy.type}
            spin={(enemy.id % 7) * 0.55}
            position={[px, 0.14, pz]}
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
      <IceMaker
        freezeProgress={freezeProgress}
        freezing={freezing}
        full={iceCount >= MAX_ICE}
        heat={heat}
        playing={playing}
        onTap={tapIceMaker}
      />
    </>
  );
}

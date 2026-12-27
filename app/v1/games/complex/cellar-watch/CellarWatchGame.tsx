"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import type { PerspectiveCamera } from "three";
import { clamp, keepBest, toScore } from "@/lib/v1/math/scalar.js";
import { overlaps2 } from "@/lib/v1/math/aabb.js";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import { useKeyboardControls } from "@/components/v1/useKeyboardControls";
import { Clerk, Crawler, Sentry, Warden, Wren } from "./CellarWatchActors";
import styles from "./cellar-watch.module.css";

const ROOM = { minX: -3.5, maxX: 3.5, minZ: -2.9, maxZ: 3.1 };
const PLAYER = { w: 0.46, d: 0.46 };
const SPEED = 2.45;
const MAX_HEALTH = 5;
const ATTACK_RANGE = 0.95;
const ATTACK_COOLDOWN = 0.38;
const HURT_TIME = 0.9;
const HEAL_COST = 2;
const HEAL_AMOUNT = 2;
const START = { x: 0, z: 2.35 };
const STAIRS = { x: 0, z: -2.55 };
const CLERK = { x: -2.55, z: 1.7 };
const WARDEN = { x: 2.45, z: -2.15 };
const START_CAMERA: [number, number, number] = [0, 6.4, 7.6];
const START_LOOK: [number, number, number] = [0, 0.4, 0.3];
const START_CAMERA_MOBILE: [number, number, number] = [0, 8.8, 9.6];
const PLAY_CAMERA: [number, number, number] = [0, 10.4, 5.6];
const PLAY_LOOK: [number, number, number] = [0, 0, 0];
const PLAY_CAMERA_MOBILE: [number, number, number] = [0, 13.8, 7.6];
const OVER_CAMERA: [number, number, number] = [3.8, 3.2, 1.6];
const OVER_LOOK: [number, number, number] = [0, 0.6, -2.2];
const OVER_CAMERA_MOBILE: [number, number, number] = [4.6, 4.4, 2.4];

const BLOCKS = [
  { x: -3.15, z: -0.35, w: 0.85, d: 1.5 },
  { x: 3.15, z: 0.15, w: 0.85, d: 1.6 },
];

const CRAWLER_SPOTS = [
  { x: -2.15, z: -0.2 },
  { x: 2.05, z: 0.55 },
  { x: -1.35, z: -1.55 },
  { x: 1.45, z: -1.45 },
  { x: 0.15, z: -0.55 },
];

const SENTRY_PATHS = [
  { ax: -2.35, az: 0.85, bx: -2.35, bz: -1.85 },
  { ax: 2.3, az: 1.15, bx: 2.3, bz: -1.55 },
];

const FLOORS = [
  { crawlers: [0, 1], sentries: [0] },
  { crawlers: [1, 2], sentries: [0, 1] },
  { crawlers: [0, 2, 3], sentries: [0, 1] },
];

type Phase = "start" | "play" | "over";
type EnemyKind = "crawler" | "sentry";
type Enemy = {
  id: number;
  kind: EnemyKind;
  x: number;
  z: number;
  facing: number;
  alive: boolean;
  path: number;
  towardB: boolean;
};
type TouchDir = { x: number; z: number };

function bodyBox(x: number, z: number, w = PLAYER.w, d = PLAYER.d) {
  return { x: x - w * 0.5, y: z - d * 0.5, w, h: d };
}

function blockBox(block: { x: number; z: number; w: number; d: number }) {
  return { x: block.x - block.w * 0.5, y: block.z - block.d * 0.5, w: block.w, h: block.d };
}

function hitsBlock(x: number, z: number, w = PLAYER.w, d = PLAYER.d) {
  const body = bodyBox(x, z, w, d);
  return BLOCKS.some((block) => overlaps2(body, blockBox(block)));
}

function dist(ax: number, az: number, bx: number, bz: number) {
  return Math.hypot(ax - bx, az - bz);
}

function near(ax: number, az: number, bx: number, bz: number, range: number) {
  return dist(ax, az, bx, bz) <= range;
}

function makeEnemies(floorIndex: number): Enemy[] {
  const floor = FLOORS[floorIndex];
  const enemies: Enemy[] = [];
  floor.crawlers.forEach((spotIndex, index) => {
    const spot = CRAWLER_SPOTS[spotIndex];
    enemies.push({
      id: index + 1,
      kind: "crawler",
      x: spot.x,
      z: spot.z,
      facing: 0,
      alive: true,
      path: 0,
      towardB: true,
    });
  });
  floor.sentries.forEach((pathIndex, index) => {
    const path = SENTRY_PATHS[pathIndex];
    enemies.push({
      id: 20 + index,
      kind: "sentry",
      x: path.ax,
      z: path.az,
      facing: Math.PI,
      alive: true,
      path: pathIndex,
      towardB: true,
    });
  });
  return enemies;
}

function CellarCamera({ phase }: { phase: Phase }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const { setOrbitLocked } = useGameCore();

  useLayoutEffect(() => {
    setOrbitLocked(phase !== "start");
    return () => setOrbitLocked(false);
  }, [phase, setOrbitLocked]);

  useFrame(() => {
    const mobile = window.matchMedia("(max-width: 768px)").matches;

    if (phase === "play") {
      const playCamera = mobile ? PLAY_CAMERA_MOBILE : PLAY_CAMERA;
      camera.fov = mobile ? 62 : 46;
      camera.position.set(playCamera[0], playCamera[1], playCamera[2]);
      camera.lookAt(PLAY_LOOK[0], PLAY_LOOK[1], PLAY_LOOK[2]);
      camera.updateProjectionMatrix();
      return;
    }

    const position = phase === "over"
      ? (mobile ? OVER_CAMERA_MOBILE : OVER_CAMERA)
      : (mobile ? START_CAMERA_MOBILE : START_CAMERA);
    const look = phase === "over" ? OVER_LOOK : START_LOOK;
    camera.fov = phase === "over" ? (mobile ? 56 : 48) : (mobile ? 58 : 50);
    camera.position.x += (position[0] - camera.position.x) * 0.08;
    camera.position.y += (position[1] - camera.position.y) * 0.08;
    camera.position.z += (position[2] - camera.position.z) * 0.08;
    camera.lookAt(look[0], look[1], look[2]);
    camera.updateProjectionMatrix();
  });

  return null;
}

export function CellarWatchGame() {
  const { playSoundEffect, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const keys = useKeyboardControls();
  const playingRef = useRef(false);
  const playerX = useRef(START.x);
  const playerZ = useRef(START.z);
  const facing = useRef(Math.PI);
  const touch = useRef<TouchDir>({ x: 0, z: 0 });
  const attackHeld = useRef(false);
  const jumpHeld = useRef(false);
  const attackCool = useRef(0);
  const hurtCool = useRef(0);
  const healthRef = useRef(MAX_HEALTH);
  const scoreRef = useRef(0);
  const peakRef = useRef(0);
  const floorRef = useRef(0);
  const enemies = useRef<Enemy[]>(makeEnemies(0));
  const stairsOpen = useRef(false);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [health, setHealth] = useState(MAX_HEALTH);
  const [floor, setFloor] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [over, setOver] = useState(false);
  const [won, setWon] = useState(false);
  const [flash, setFlash] = useState(false);
  const [draw, setDraw] = useState({ x: START.x, z: START.z, facing: Math.PI });
  const [enemyDraw, setEnemyDraw] = useState<Enemy[]>(makeEnemies(0));
  const [openStairs, setOpenStairs] = useState(false);
  const phase: Phase = over ? "over" : playing ? "play" : "start";

  const livingCount = () => enemies.current.filter((enemy) => enemy.alive).length;

  const syncView = () => {
    setDraw({ x: playerX.current, z: playerZ.current, facing: facing.current });
    setEnemyDraw(enemies.current.map((enemy) => ({ ...enemy })));
    setFlash(hurtCool.current > 0);
    setOpenStairs(stairsOpen.current);
  };

  const loadFloor = (nextFloor: number) => {
    floorRef.current = nextFloor;
    enemies.current = makeEnemies(nextFloor);
    stairsOpen.current = false;
    playerX.current = START.x;
    playerZ.current = START.z;
    facing.current = Math.PI;
    setFloor(nextFloor + 1);
    syncView();
  };

  const startGame = () => {
    healthRef.current = MAX_HEALTH;
    scoreRef.current = 0;
    peakRef.current = 0;
    attackCool.current = 0;
    hurtCool.current = 0;
    touch.current = { x: 0, z: 0 };
    attackHeld.current = false;
    playingRef.current = true;
    setHealth(MAX_HEALTH);
    setScore(0);
    setWon(false);
    setOver(false);
    setPlaying(true);
    loadFloor(0);
    showSnackbar("Clear the cellar. Space or Attack hits in front");
  };

  const handleStart = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    if (playing) {
      playSoundEffect("/v1/sfx/short/badbip.wav");
      showSnackbar("Game is already in progress!");
      return;
    }
    if (over) return;
    startGame();
  };

  const endRun = (didWin: boolean) => {
    playingRef.current = false;
    setBest((current) => keepBest(current, peakRef.current));
    setPlaying(false);
    setOver(true);
    setWon(didWin);
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar(didWin ? `Cellar clear. Score ${scoreRef.current}` : "The watch is broken");
  };

  const addScore = (amount: number) => {
    scoreRef.current += amount;
    peakRef.current = Math.max(peakRef.current, scoreRef.current);
    setScore(scoreRef.current);
  };

  const tryTalk = () => {
    if (near(playerX.current, playerZ.current, CLERK.x, CLERK.z, 0.95)) {
      if (healthRef.current >= MAX_HEALTH) {
        showSnackbar("Clerk: you are already steady");
        return true;
      }
      if (scoreRef.current < HEAL_COST) {
        showSnackbar("Clerk: a heal costs 2 score");
        return true;
      }
      scoreRef.current -= HEAL_COST;
      setScore(scoreRef.current);
      healthRef.current = Math.min(MAX_HEALTH, healthRef.current + HEAL_AMOUNT);
      setHealth(healthRef.current);
      playSoundEffect("/v1/sfx/short/badbip.wav");
      showSnackbar(`Clerk healed you. Health ${healthRef.current}`);
      return true;
    }

    if (near(playerX.current, playerZ.current, WARDEN.x, WARDEN.z, 0.95)) {
      if (!stairsOpen.current) {
        showSnackbar("Warden: clear the floor first");
        return true;
      }
      showSnackbar("Warden: the stairs are open");
      return true;
    }

    return false;
  };

  const tryAttack = () => {
    if (attackCool.current > 0) return;
    attackCool.current = ATTACK_COOLDOWN;
    if (tryTalk()) return;

    const reachX = playerX.current + Math.sin(facing.current) * 0.55;
    const reachZ = playerZ.current + Math.cos(facing.current) * 0.55;
    let hit = false;
    for (const enemy of enemies.current) {
      if (!enemy.alive) continue;
      if (!near(reachX, reachZ, enemy.x, enemy.z, ATTACK_RANGE)) continue;
      enemy.alive = false;
      hit = true;
      addScore(1);
      showSnackbar(`${enemy.kind === "crawler" ? "Crawler" : "Sentry"} down. Score ${scoreRef.current}`);
    }

    if (!hit) {
      showSnackbar("Attack missed");
      return;
    }

    playSoundEffect("/v1/sfx/short/badbip.wav");
    if (livingCount() === 0) {
      stairsOpen.current = true;
      showSnackbar("Floor clear. Take the stairs");
    }
  };

  const hurtPlayer = () => {
    if (hurtCool.current > 0) return;
    healthRef.current -= 1;
    setHealth(healthRef.current);
    hurtCool.current = HURT_TIME;
    playSoundEffect("/v1/sfx/short/badbip.wav");
    if (healthRef.current <= 0) {
      healthRef.current = 0;
      setHealth(0);
      endRun(false);
      return;
    }
    showSnackbar(`Hit. Health ${healthRef.current}`);
  };

  const moveBody = (
    x: number,
    z: number,
    dx: number,
    dz: number,
    w = PLAYER.w,
    d = PLAYER.d
  ) => {
    const nextX = clamp(x + dx, ROOM.minX, ROOM.maxX);
    const steppedX = hitsBlock(nextX, z, w, d) ? x : nextX;
    const nextZ = clamp(z + dz, ROOM.minZ, ROOM.maxZ);
    const steppedZ = hitsBlock(steppedX, nextZ, w, d) ? z : nextZ;
    return { x: steppedX, z: steppedZ };
  };

  const holdDir = (x: number, z: number) => {
    touch.current = { x, z };
  };

  useFrame((_, delta) => {
    if (!playingRef.current) return;
    const dt = Math.min(delta, 1 / 30);
    attackCool.current = Math.max(0, attackCool.current - dt);
    hurtCool.current = Math.max(0, hurtCool.current - dt);

    const jumpDown = keys.jump && !jumpHeld.current;
    jumpHeld.current = keys.jump;
    if (jumpDown || attackHeld.current) {
      attackHeld.current = false;
      tryAttack();
    }

    const axisX = clamp((keys.moveRight ? 1 : 0) - (keys.moveLeft ? 1 : 0) + touch.current.x, -1, 1);
    const axisZ = clamp((keys.moveBackward ? 1 : 0) - (keys.moveForward ? 1 : 0) + touch.current.z, -1, 1);
    if (axisX !== 0 || axisZ !== 0) {
      facing.current = Math.atan2(axisX, axisZ);
      const moved = moveBody(playerX.current, playerZ.current, axisX * SPEED * dt, axisZ * SPEED * dt);
      playerX.current = moved.x;
      playerZ.current = moved.z;
    }

    for (const enemy of enemies.current) {
      if (!enemy.alive) continue;
      const playerDist = dist(enemy.x, enemy.z, playerX.current, playerZ.current);
      let dirX = 0;
      let dirZ = 0;
      let speed = 0;

      if (enemy.kind === "crawler") {
        if (playerDist < 3.1) {
          dirX = playerX.current - enemy.x;
          dirZ = playerZ.current - enemy.z;
          speed = 1.25;
        }
      } else {
        const path = SENTRY_PATHS[enemy.path];
        const sees = playerDist < 2.5;
        if (sees) {
          dirX = playerX.current - enemy.x;
          dirZ = playerZ.current - enemy.z;
          speed = 1.55;
        } else {
          const tx = enemy.towardB ? path.bx : path.ax;
          const tz = enemy.towardB ? path.bz : path.az;
          dirX = tx - enemy.x;
          dirZ = tz - enemy.z;
          speed = 1.05;
          if (dist(enemy.x, enemy.z, tx, tz) < 0.12) enemy.towardB = !enemy.towardB;
        }
      }

      const len = Math.hypot(dirX, dirZ);
      if (len > 0.001 && speed > 0) {
        enemy.facing = Math.atan2(dirX, dirZ);
        const moved = moveBody(enemy.x, enemy.z, (dirX / len) * speed * dt, (dirZ / len) * speed * dt, 0.42, 0.42);
        enemy.x = moved.x;
        enemy.z = moved.z;
      }

      if (near(enemy.x, enemy.z, playerX.current, playerZ.current, 0.48)) hurtPlayer();
    }

    if (!playingRef.current) return;

    if (stairsOpen.current && near(playerX.current, playerZ.current, STAIRS.x, STAIRS.z, 0.7)) {
      if (floorRef.current >= FLOORS.length - 1) {
        addScore(3);
        endRun(true);
        return;
      }
      showSnackbar(`Floor ${floorRef.current + 2}. Health stays with you`);
      loadFloor(floorRef.current + 1);
      return;
    }

    syncView();
  });

  useLayoutEffect(() => {
    if (over) {
      setHud(
        <div
          className={styles.gameOver}
          style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}
        >
          <p className={styles.gameOverTitle}>{won ? "Cellar clear" : "Watch broken"}</p>
          <p className={styles.gameOverCopy}>{won ? "The last floor is quiet" : "The cellar took the watch"}</p>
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

    setHud(
      <div className={styles.hud}>
        <div className={styles.health}>Health {toScore(health)}</div>
        <div className={styles.floor}>Floor {floor} / 3</div>
        <div className={styles.score}>{toScore(score)}</div>
        {best > 0 && <div className={styles.best}>{toScore(best)}</div>}
        <div className={styles.pad}>
          <button
            className={styles.up}
            type="button"
            aria-label="Walk up"
            onPointerDown={(event) => {
              holdDir(0, -1);
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerUp={() => holdDir(0, 0)}
            onPointerCancel={() => holdDir(0, 0)}
          >
            ↑
          </button>
          <button
            className={styles.left}
            type="button"
            aria-label="Walk left"
            onPointerDown={(event) => {
              holdDir(-1, 0);
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerUp={() => holdDir(0, 0)}
            onPointerCancel={() => holdDir(0, 0)}
          >
            ←
          </button>
          <button
            className={styles.right}
            type="button"
            aria-label="Walk right"
            onPointerDown={(event) => {
              holdDir(1, 0);
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerUp={() => holdDir(0, 0)}
            onPointerCancel={() => holdDir(0, 0)}
          >
            →
          </button>
          <button
            className={styles.down}
            type="button"
            aria-label="Walk down"
            onPointerDown={(event) => {
              holdDir(0, 1);
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerUp={() => holdDir(0, 0)}
            onPointerCancel={() => holdDir(0, 0)}
          >
            ↓
          </button>
        </div>
        <button
          className={styles.attack}
          type="button"
          aria-label="Attack"
          onPointerDown={(event) => {
            attackHeld.current = true;
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
        >
          Attack
        </button>
      </div>
    );

    return () => setHud(null);
  }, [best, floor, health, over, playing, score, setHud, won]);

  return (
    <>
      <CellarCamera phase={phase} />
      <SolidBox args={[8.2, 0.16, 7.2]} color="#efe6d6" position={[0, -0.08, 0]} />
      <SolidBox args={[8.2, 1.4, 0.2]} color="#cfd5dc" position={[0, 0.7, -3.55]} />
      <SolidBox
        args={[8.2, 1.4, 0.2]}
        color="#cfd5dc"
        position={[0, 0.7, 3.55]}
        opacity={0.45}
        castShadow={false}
      />
      <SolidBox args={[0.2, 1.4, 7.2]} color="#cfd5dc" position={[-4.05, 0.7, 0]} />
      <SolidBox args={[0.2, 1.4, 7.2]} color="#cfd5dc" position={[4.05, 0.7, 0]} />
      {BLOCKS.map((block) => (
        <SolidBox
          key={`${block.x}-${block.z}`}
          args={[block.w, 0.9, block.d]}
          color="#b0bec5"
          position={[block.x, 0.45, block.z]}
        />
      ))}
      <SolidBox
        args={[1.3, 0.08, 0.7]}
        color={openStairs ? "#7dce82" : "#78909c"}
        position={[STAIRS.x, 0.04, STAIRS.z]}
      />
      <Clerk x={CLERK.x} z={CLERK.z} />
      <Warden x={WARDEN.x} z={WARDEN.z} />
      {enemyDraw.map((enemy) => {
        if (!enemy.alive) return null;
        if (enemy.kind === "crawler") {
          return <Crawler key={enemy.id} x={enemy.x} z={enemy.z} facing={enemy.facing} />;
        }
        return <Sentry key={enemy.id} x={enemy.x} z={enemy.z} facing={enemy.facing} />;
      })}
      <Wren x={draw.x} z={draw.z} facing={draw.facing} flash={flash && phase === "play"} />
      <Text
        color="#123"
        fontSize={0.18}
        position={[CLERK.x, 1.15, CLERK.z]}
        anchorX="center"
      >
        CLERK
      </Text>
      <Text
        color="#123"
        fontSize={0.18}
        position={[WARDEN.x, 1.2, WARDEN.z]}
        anchorX="center"
      >
        WARDEN
      </Text>
      {phase === "start" && (
        <>
          <SolidBox
            args={[1.7, 0.32, 0.7]}
            color="#0099ff"
            position={[0, 0.22, 0.85]}
            onClick={handleStart}
          />
          <Text
            color="#0099ff"
            fontSize={0.2}
            position={[0, 0.08, 1.5]}
            rotation={[-Math.PI / 2, 0, 0]}
            anchorX="center"
            onClick={handleStart}
          >
            Click the BLUE Button to Play
          </Text>
          <Text
            color="#456"
            fontSize={0.17}
            maxWidth={3.5}
            textAlign="center"
            position={[-1.55, 0.08, 2.35]}
            rotation={[-Math.PI / 2, 0, 0]}
            anchorX="center"
          >
            {"Clear each cellar floor.\nAttack crawlers and sentries.\nThe clerk heals for 2 score."}
          </Text>
        </>
      )}
    </>
  );
}

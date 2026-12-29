"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import type { PerspectiveCamera } from "three";
import { clamp, keepBest, toScore } from "@/lib/v1/math/scalar.js";
import { overlaps2 } from "@/lib/v1/math/aabb.js";
import { SolidBox } from "@/components/v1/SolidBox";
import { TouchJoystick } from "@/components/v1/TouchJoystick";
import { useGameCore, usePauseGate } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import { useKeyboardControls } from "@/components/v1/useKeyboardControls";
import { Brute, Clerk, Crawler, Dasher, Sentry, Spitter, Warden, Wren } from "./CellarWatchActors";
import styles from "./cellar-watch.module.css";

const PLAYER = { w: 0.46, d: 0.46 };
const SPEED = 2.45;
const MAX_HEALTH = 5;
const ATTACK_RANGE = 0.95;
const ATTACK_COOLDOWN = 0.38;
const HURT_TIME = 0.9;
const HEAL_COST = 2;
const HEAL_AMOUNT = 2;
const START_CAMERA: [number, number, number] = [0, 6.4, 7.6];
const START_LOOK: [number, number, number] = [0, 0.4, 0.3];
const START_CAMERA_MOBILE: [number, number, number] = [0, 8.8, 9.6];
const SPIT_SPEED = 3.2;
const SPIT_RANGE = 4.4;
const SPIT_COOLDOWN = 1.7;

type Phase = "start" | "play" | "over";
type EnemyKind = "crawler" | "sentry" | "spitter" | "dasher" | "brute";
type Vec2 = { x: number; z: number };
type BlockDef = { x: number; z: number; w: number; d: number };
type SpawnDef =
  | { kind: "crawler" | "spitter" | "dasher" | "brute"; x: number; z: number }
  | { kind: "sentry"; ax: number; az: number; bx: number; bz: number };
type RoomDef = {
  name: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  blocks: BlockDef[];
  start: Vec2;
  stairs: Vec2;
  clerk: Vec2;
  warden: Vec2;
  floorColor: string;
  wallColor: string;
  blockColor: string;
  spawns: SpawnDef[];
};
type Enemy = {
  id: number;
  kind: EnemyKind;
  x: number;
  z: number;
  facing: number;
  alive: boolean;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  towardB: boolean;
  hp: number;
  shootCool: number;
  dashPhase: number;
  dashTimer: number;
  dashX: number;
  dashZ: number;
};
type Projectile = {
  id: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  life: number;
  alive: boolean;
};

const ENEMY_NAMES: Record<EnemyKind, string> = {
  crawler: "Crawler",
  sentry: "Sentry",
  spitter: "Spitter",
  dasher: "Dasher",
  brute: "Brute",
};
const ENEMY_SCORE: Record<EnemyKind, number> = {
  crawler: 1,
  sentry: 1,
  spitter: 2,
  dasher: 2,
  brute: 3,
};
const ENEMY_HP: Record<EnemyKind, number> = {
  crawler: 1,
  sentry: 1,
  spitter: 1,
  dasher: 1,
  brute: 3,
};

const ROOMS: RoomDef[] = [
  {
    name: "Store Room",
    minX: -3.5,
    maxX: 3.5,
    minZ: -2.9,
    maxZ: 3.1,
    blocks: [
      { x: -3.15, z: -0.35, w: 0.85, d: 1.5 },
      { x: 3.15, z: 0.15, w: 0.85, d: 1.6 },
    ],
    start: { x: 0, z: 2.35 },
    stairs: { x: 0, z: -2.55 },
    clerk: { x: -2.55, z: 1.7 },
    warden: { x: 2.45, z: -2.15 },
    floorColor: "#efe6d6",
    wallColor: "#cfd5dc",
    blockColor: "#b0bec5",
    spawns: [
      { kind: "crawler", x: -2.15, z: -0.2 },
      { kind: "crawler", x: 2.05, z: 0.55 },
      { kind: "sentry", ax: -2.35, az: 0.85, bx: -2.35, bz: -1.85 },
    ],
  },
  {
    name: "Wide Vault",
    minX: -5.2,
    maxX: 5.2,
    minZ: -2.3,
    maxZ: 2.5,
    blocks: [
      { x: -2.7, z: -0.8, w: 3.2, d: 0.7 },
      { x: 2.7, z: -0.8, w: 3.2, d: 0.7 },
      { x: -2.7, z: 0.9, w: 3.2, d: 0.7 },
      { x: 2.7, z: 0.9, w: 3.2, d: 0.7 },
    ],
    start: { x: -4.4, z: 1.7 },
    stairs: { x: 4.4, z: -1.6 },
    clerk: { x: -4.5, z: -1.5 },
    warden: { x: 4.5, z: 1.7 },
    floorColor: "#d7e0e8",
    wallColor: "#90a4ae",
    blockColor: "#607d8b",
    spawns: [
      { kind: "crawler", x: -1.5, z: 1.9 },
      { kind: "crawler", x: 3.9, z: -0.2 },
      { kind: "dasher", x: 0.4, z: -1.6 },
      { kind: "sentry", ax: -4.2, az: -1.75, bx: 4.2, bz: -1.75 },
      { kind: "spitter", x: 4.35, z: 0.1 },
    ],
  },
  {
    name: "Deep Cellar",
    minX: -3.4,
    maxX: 3.4,
    minZ: -4.8,
    maxZ: 3.0,
    blocks: [
      { x: -1.7, z: -1.0, w: 2.6, d: 0.7 },
      { x: 1.7, z: -2.2, w: 2.6, d: 0.7 },
      { x: -1.7, z: -3.4, w: 2.6, d: 0.7 },
      { x: -2.9, z: 0.9, w: 0.8, d: 0.8 },
      { x: 2.9, z: -0.3, w: 0.8, d: 0.8 },
    ],
    start: { x: 0, z: 2.35 },
    stairs: { x: 0, z: -4.25 },
    clerk: { x: -2.6, z: 2.2 },
    warden: { x: 2.6, z: -4.0 },
    floorColor: "#d8c9b4",
    wallColor: "#8d6e63",
    blockColor: "#5d4037",
    spawns: [
      { kind: "crawler", x: -2.2, z: 0.4 },
      { kind: "crawler", x: 2.3, z: -1.6 },
      { kind: "crawler", x: -1.8, z: -2.9 },
      { kind: "sentry", ax: 2.2, az: 0.9, bx: 2.2, bz: -1.6 },
      { kind: "spitter", x: -2.4, z: -4.2 },
      { kind: "dasher", x: 0.9, z: 1.2 },
      { kind: "brute", x: 0.2, z: -4.0 },
    ],
  },
];

function bodyBox(x: number, z: number, w = PLAYER.w, d = PLAYER.d) {
  return { x: x - w * 0.5, y: z - d * 0.5, w, h: d };
}

function blockBox(block: BlockDef) {
  return { x: block.x - block.w * 0.5, y: block.z - block.d * 0.5, w: block.w, h: block.d };
}

function hitsBlock(x: number, z: number, w: number, d: number, room: RoomDef) {
  const body = bodyBox(x, z, w, d);
  return room.blocks.some((block) => overlaps2(body, blockBox(block)));
}

function dist(ax: number, az: number, bx: number, bz: number) {
  return Math.hypot(ax - bx, az - bz);
}

function near(ax: number, az: number, bx: number, bz: number, range: number) {
  return dist(ax, az, bx, bz) <= range;
}

function enemySize(kind: EnemyKind) {
  return kind === "brute" ? 0.68 : 0.42;
}

function enemyTouchRange(kind: EnemyKind) {
  return kind === "brute" ? 0.68 : 0.48;
}

function makeEnemies(room: RoomDef): Enemy[] {
  const enemies: Enemy[] = [];
  room.spawns.forEach((spawn, index) => {
    const enemy: Enemy = {
      id: index + 1,
      kind: spawn.kind,
      x: 0,
      z: 0,
      facing: 0,
      alive: true,
      ax: 0,
      az: 0,
      bx: 0,
      bz: 0,
      towardB: true,
      hp: ENEMY_HP[spawn.kind],
      shootCool: 0.9,
      dashPhase: 0,
      dashTimer: 0,
      dashX: 0,
      dashZ: 0,
    };
    if (spawn.kind === "sentry") {
      enemy.x = spawn.ax;
      enemy.z = spawn.az;
      enemy.ax = spawn.ax;
      enemy.az = spawn.az;
      enemy.bx = spawn.bx;
      enemy.bz = spawn.bz;
      enemy.facing = Math.PI;
    } else {
      enemy.x = spawn.x;
      enemy.z = spawn.z;
    }
    enemies.push(enemy);
  });
  return enemies;
}

function CellarCamera({ phase, room }: { phase: Phase; room: RoomDef }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const { setOrbitLocked } = useGameCore();

  useLayoutEffect(() => {
    setOrbitLocked(phase !== "start");
    return () => setOrbitLocked(false);
  }, [phase, setOrbitLocked]);

  useFrame(() => {
    const mobile = window.matchMedia("(max-width: 768px)").matches;
    const centerX = (room.minX + room.maxX) / 2;
    const centerZ = (room.minZ + room.maxZ) / 2;

    if (phase === "play") {
      const span = Math.max(room.maxX - room.minX, room.maxZ - room.minZ);
      const pull = mobile ? 1.33 : 1;
      camera.fov = mobile ? 62 : 46;
      camera.position.set(centerX, span * 1.49 * pull, centerZ + span * 0.8 * pull);
      camera.lookAt(centerX, 0, centerZ);
      camera.updateProjectionMatrix();
      return;
    }

    if (phase === "over") {
      const base = mobile
        ? [room.stairs.x + 4.6, 4.4, room.stairs.z + 4.95]
        : [room.stairs.x + 3.8, 3.2, room.stairs.z + 4.15];
      camera.fov = mobile ? 56 : 48;
      camera.position.x += (base[0] - camera.position.x) * 0.08;
      camera.position.y += (base[1] - camera.position.y) * 0.08;
      camera.position.z += (base[2] - camera.position.z) * 0.08;
      camera.lookAt(room.stairs.x, 0.6, room.stairs.z + 0.35);
      camera.updateProjectionMatrix();
      return;
    }

    const position = mobile ? START_CAMERA_MOBILE : START_CAMERA;
    camera.fov = mobile ? 58 : 50;
    camera.position.x += (centerX + position[0] - camera.position.x) * 0.08;
    camera.position.y += (position[1] - camera.position.y) * 0.08;
    camera.position.z += (centerZ + position[2] - 0.1 - camera.position.z) * 0.08;
    camera.lookAt(centerX + START_LOOK[0], START_LOOK[1], centerZ + START_LOOK[2] - 0.1);
    camera.updateProjectionMatrix();
  });

  return null;
}

export function CellarWatchGame() {
  const { pausedRef, playSoundEffect, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const keys = useKeyboardControls();
  const playingRef = useRef(false);
  const roomRef = useRef<RoomDef>(ROOMS[0]);
  const playerX = useRef(ROOMS[0].start.x);
  const playerZ = useRef(ROOMS[0].start.z);
  const facing = useRef(Math.PI);
  const stick = useRef({ x: 0, y: 0 });
  const attackHeld = useRef(false);
  const jumpHeld = useRef(false);
  const attackCool = useRef(0);
  const hurtCool = useRef(0);
  const healthRef = useRef(MAX_HEALTH);
  const scoreRef = useRef(0);
  const peakRef = useRef(0);
  const floorRef = useRef(0);
  const enemies = useRef<Enemy[]>(makeEnemies(ROOMS[0]));
  const projectiles = useRef<Projectile[]>([]);
  const nextProjectileId = useRef(1);
  const stairsOpen = useRef(false);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [health, setHealth] = useState(MAX_HEALTH);
  const [floor, setFloor] = useState(1);
  const [playing, setPlaying] = useState(false);
  usePauseGate(playing);
  const [over, setOver] = useState(false);
  const [won, setWon] = useState(false);
  const [flash, setFlash] = useState(false);
  const [draw, setDraw] = useState({ x: ROOMS[0].start.x, z: ROOMS[0].start.z, facing: Math.PI });
  const [enemyDraw, setEnemyDraw] = useState<Enemy[]>(makeEnemies(ROOMS[0]));
  const [projectileDraw, setProjectileDraw] = useState<Projectile[]>([]);
  const [openStairs, setOpenStairs] = useState(false);
  const phase: Phase = over ? "over" : playing ? "play" : "start";
  const room = ROOMS[Math.min(floor - 1, ROOMS.length - 1)];

  const livingCount = () => enemies.current.filter((enemy) => enemy.alive).length;

  const syncView = () => {
    setDraw({ x: playerX.current, z: playerZ.current, facing: facing.current });
    setEnemyDraw(enemies.current.map((enemy) => ({ ...enemy })));
    setProjectileDraw(projectiles.current.filter((shot) => shot.alive).map((shot) => ({ ...shot })));
    setFlash(hurtCool.current > 0);
    setOpenStairs(stairsOpen.current);
  };

  const loadFloor = (nextFloor: number) => {
    const nextRoom = ROOMS[nextFloor];
    floorRef.current = nextFloor;
    roomRef.current = nextRoom;
    enemies.current = makeEnemies(nextRoom);
    projectiles.current = [];
    stairsOpen.current = false;
    playerX.current = nextRoom.start.x;
    playerZ.current = nextRoom.start.z;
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
    stick.current = { x: 0, y: 0 };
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
    stick.current = { x: 0, y: 0 };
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
    const currentRoom = roomRef.current;
    if (near(playerX.current, playerZ.current, currentRoom.clerk.x, currentRoom.clerk.z, 0.95)) {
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

    if (near(playerX.current, playerZ.current, currentRoom.warden.x, currentRoom.warden.z, 0.95)) {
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
      hit = true;
      enemy.hp -= 1;
      if (enemy.hp > 0) {
        showSnackbar(`${ENEMY_NAMES[enemy.kind]} hit. ${enemy.hp} left`);
        continue;
      }
      enemy.alive = false;
      addScore(ENEMY_SCORE[enemy.kind]);
      showSnackbar(`${ENEMY_NAMES[enemy.kind]} down. Score ${scoreRef.current}`);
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
    const currentRoom = roomRef.current;
    const nextX = clamp(x + dx, currentRoom.minX, currentRoom.maxX);
    const steppedX = hitsBlock(nextX, z, w, d, currentRoom) ? x : nextX;
    const nextZ = clamp(z + dz, currentRoom.minZ, currentRoom.maxZ);
    const steppedZ = hitsBlock(steppedX, nextZ, w, d, currentRoom) ? z : nextZ;
    return { x: steppedX, z: steppedZ };
  };

  useFrame((_, delta) => {
    if (!playingRef.current || pausedRef.current) return;
    const dt = Math.min(delta, 1 / 30);
    attackCool.current = Math.max(0, attackCool.current - dt);
    hurtCool.current = Math.max(0, hurtCool.current - dt);

    const jumpDown = keys.jump && !jumpHeld.current;
    jumpHeld.current = keys.jump;
    if (jumpDown || attackHeld.current) {
      attackHeld.current = false;
      tryAttack();
    }

    const axisX = clamp((keys.moveRight ? 1 : 0) - (keys.moveLeft ? 1 : 0) + stick.current.x, -1, 1);
    const axisZ = clamp((keys.moveBackward ? 1 : 0) - (keys.moveForward ? 1 : 0) - stick.current.y, -1, 1);
    if (Math.hypot(axisX, axisZ) > 0.08) {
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
      } else if (enemy.kind === "sentry") {
        if (playerDist < 2.5) {
          dirX = playerX.current - enemy.x;
          dirZ = playerZ.current - enemy.z;
          speed = 1.55;
        } else {
          const tx = enemy.towardB ? enemy.bx : enemy.ax;
          const tz = enemy.towardB ? enemy.bz : enemy.az;
          dirX = tx - enemy.x;
          dirZ = tz - enemy.z;
          speed = 1.05;
          if (dist(enemy.x, enemy.z, tx, tz) < 0.12) enemy.towardB = !enemy.towardB;
        }
      } else if (enemy.kind === "spitter") {
        enemy.shootCool = Math.max(0, enemy.shootCool - dt);
        if (playerDist < 4.6) {
          enemy.facing = Math.atan2(playerX.current - enemy.x, playerZ.current - enemy.z);
        }
        if (playerDist < 1.15) {
          dirX = enemy.x - playerX.current;
          dirZ = enemy.z - playerZ.current;
          speed = 1.15;
        } else if (playerDist > 3.3) {
          dirX = playerX.current - enemy.x;
          dirZ = playerZ.current - enemy.z;
          speed = 0.95;
        }
        if (playerDist <= SPIT_RANGE && playerDist > 0.4 && enemy.shootCool <= 0) {
          enemy.shootCool = SPIT_COOLDOWN;
          const len = playerDist || 1;
          const ux = (playerX.current - enemy.x) / len;
          const uz = (playerZ.current - enemy.z) / len;
          projectiles.current.push({
            id: nextProjectileId.current,
            x: enemy.x + ux * 0.35,
            z: enemy.z + uz * 0.35,
            vx: ux * SPIT_SPEED,
            vz: uz * SPIT_SPEED,
            life: 1.6,
            alive: true,
          });
          nextProjectileId.current += 1;
        }
      } else if (enemy.kind === "dasher") {
        const toPlayerX = playerX.current - enemy.x;
        const toPlayerZ = playerZ.current - enemy.z;
        if (enemy.dashPhase === 0) {
          enemy.dashTimer = Math.max(0, enemy.dashTimer - dt);
          if (playerDist < 3.4) {
            enemy.facing = Math.atan2(toPlayerX, toPlayerZ);
            if (enemy.dashTimer <= 0) {
              enemy.dashPhase = 1;
              enemy.dashTimer = 0.45;
            }
          }
        } else if (enemy.dashPhase === 1) {
          enemy.facing = Math.atan2(toPlayerX, toPlayerZ);
          enemy.dashTimer -= dt;
          if (enemy.dashTimer <= 0) {
            enemy.dashPhase = 2;
            enemy.dashTimer = 0.32;
            enemy.dashX = Math.sin(enemy.facing);
            enemy.dashZ = Math.cos(enemy.facing);
          }
        } else {
          dirX = enemy.dashX;
          dirZ = enemy.dashZ;
          speed = 5.6;
          enemy.dashTimer -= dt;
          if (enemy.dashTimer <= 0) {
            enemy.dashPhase = 0;
            enemy.dashTimer = 1.1;
          }
        }
      } else {
        if (playerDist < 4.6) {
          dirX = playerX.current - enemy.x;
          dirZ = playerZ.current - enemy.z;
          speed = 1.0;
        }
      }

      const len = Math.hypot(dirX, dirZ);
      if (len > 0.001 && speed > 0) {
        enemy.facing = Math.atan2(dirX, dirZ);
        const size = enemySize(enemy.kind);
        const moved = moveBody(enemy.x, enemy.z, (dirX / len) * speed * dt, (dirZ / len) * speed * dt, size, size);
        enemy.x = moved.x;
        enemy.z = moved.z;
      }

      if (near(enemy.x, enemy.z, playerX.current, playerZ.current, enemyTouchRange(enemy.kind))) hurtPlayer();
    }

    if (!playingRef.current) return;

    const currentRoom = roomRef.current;
    for (const shot of projectiles.current) {
      if (!shot.alive) continue;
      shot.life -= dt;
      if (shot.life <= 0) {
        shot.alive = false;
        continue;
      }
      const nextX = shot.x + shot.vx * dt;
      const nextZ = shot.z + shot.vz * dt;
      if (
        nextX < currentRoom.minX ||
        nextX > currentRoom.maxX ||
        nextZ < currentRoom.minZ ||
        nextZ > currentRoom.maxZ ||
        hitsBlock(nextX, nextZ, 0.16, 0.16, currentRoom)
      ) {
        shot.alive = false;
        continue;
      }
      shot.x = nextX;
      shot.z = nextZ;
      if (dist(shot.x, shot.z, playerX.current, playerZ.current) < 0.34) {
        shot.alive = false;
        hurtPlayer();
      }
    }

    if (!playingRef.current) return;

    if (stairsOpen.current && near(playerX.current, playerZ.current, currentRoom.stairs.x, currentRoom.stairs.z, 0.7)) {
      if (floorRef.current >= ROOMS.length - 1) {
        addScore(3);
        endRun(true);
        return;
      }
      showSnackbar(`Floor ${floorRef.current + 2}: ${ROOMS[floorRef.current + 1].name}. Health stays with you`);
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
        <div className={styles.floor}>Floor {floor} / {ROOMS.length}</div>
        <div className={styles.roomName}>{room.name}</div>
        <div className={styles.score}>{toScore(score)}</div>
        {best > 0 && <div className={styles.best}>{toScore(best)}</div>}
        <TouchJoystick
          onMove={(x, y) => {
            stick.current = { x, y };
          }}
        />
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
  }, [best, floor, health, over, playing, room, score, setHud, won]);

  const roomW = room.maxX - room.minX;
  const roomD = room.maxZ - room.minZ;
  const centerX = (room.minX + room.maxX) / 2;
  const centerZ = (room.minZ + room.maxZ) / 2;

  return (
    <>
      <CellarCamera phase={phase} room={room} />
      <SolidBox args={[roomW + 1.2, 0.16, roomD + 1.2]} color={room.floorColor} position={[centerX, -0.08, centerZ]} />
      <SolidBox args={[roomW + 1.2, 1.4, 0.2]} color={room.wallColor} position={[centerX, 0.7, room.minZ - 0.55]} />
      <SolidBox
        args={[roomW + 1.2, 1.4, 0.2]}
        color={room.wallColor}
        position={[centerX, 0.7, room.maxZ + 0.55]}
        opacity={0.45}
        castShadow={false}
      />
      <SolidBox args={[0.2, 1.4, roomD + 1.2]} color={room.wallColor} position={[room.minX - 0.55, 0.7, centerZ]} />
      <SolidBox args={[0.2, 1.4, roomD + 1.2]} color={room.wallColor} position={[room.maxX + 0.55, 0.7, centerZ]} />
      {room.blocks.map((block) => (
        <SolidBox
          key={`${block.x}-${block.z}`}
          args={[block.w, 0.9, block.d]}
          color={room.blockColor}
          position={[block.x, 0.45, block.z]}
        />
      ))}
      <SolidBox
        args={[1.3, 0.08, 0.7]}
        color={openStairs ? "#7dce82" : "#78909c"}
        position={[room.stairs.x, 0.04, room.stairs.z]}
      />
      <Clerk x={room.clerk.x} z={room.clerk.z} />
      <Warden x={room.warden.x} z={room.warden.z} />
      {enemyDraw.map((enemy) => {
        if (!enemy.alive) return null;
        if (enemy.kind === "crawler") {
          return <Crawler key={enemy.id} x={enemy.x} z={enemy.z} facing={enemy.facing} />;
        }
        if (enemy.kind === "spitter") {
          return <Spitter key={enemy.id} x={enemy.x} z={enemy.z} facing={enemy.facing} />;
        }
        if (enemy.kind === "dasher") {
          return <Dasher key={enemy.id} x={enemy.x} z={enemy.z} facing={enemy.facing} />;
        }
        if (enemy.kind === "brute") {
          return <Brute key={enemy.id} x={enemy.x} z={enemy.z} facing={enemy.facing} />;
        }
        return <Sentry key={enemy.id} x={enemy.x} z={enemy.z} facing={enemy.facing} />;
      })}
      {projectileDraw.map((shot) => (
        <SolidBox key={shot.id} args={[0.18, 0.18, 0.18]} color="#b39ddb" position={[shot.x, 0.45, shot.z]} castShadow={false} />
      ))}
      <Wren x={draw.x} z={draw.z} facing={draw.facing} flash={flash && phase === "play"} />
      <Text
        color="#123"
        fontSize={0.18}
        position={[room.clerk.x, 1.15, room.clerk.z]}
        anchorX="center"
      >
        CLERK
      </Text>
      <Text
        color="#123"
        fontSize={0.18}
        position={[room.warden.x, 1.2, room.warden.z]}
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
            {"Clear each cellar floor.\nAttack crawlers, sentries, dashers,\nspitters and the brute.\nBlocks stop spitter shots. The clerk heals for 2 score."}
          </Text>
        </>
      )}
    </>
  );
}

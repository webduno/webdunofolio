"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import type { PerspectiveCamera } from "three";
import { clamp, keepBest, randRange, toScore } from "@/lib/v1/math/scalar.js";
import { overlaps3 } from "@/lib/v1/math/aabb.js";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import { useKeyboardControls } from "@/components/v1/useKeyboardControls";
import { Ball, Bumper, Goal, Guideline, Tank, Tree } from "./GoodShotActors";
import { holeMap, type HoleMap } from "./goodShotHoles";
import styles from "./good-shot.module.css";

const SHOTS = 5;
const BALL = 0.32;
const BALL_HALF = BALL * 0.5;
const FLOOR_Y = BALL_HALF;
const GRAVITY = -16;
const BASE_PITCH = (48 * Math.PI) / 180;
const PITCH_MAX = (15 * Math.PI) / 180;
const YAW_MAX = (45 * Math.PI) / 180;
const AIM_SPEED = 0.9;
const MIN_SPEED = 7.2;
const MAX_SPEED = 14.5;
const CHARGE_TIME = 1.25;
const BOUNCE = 0.48;
const SAND_DECEL = 18;
const BUMPER_BOUNCE = 1.15;
const ROLL_DECEL = 7;
const ROLL_STOP = 0.35;
const GOAL_SIZE = 1.15;
const START_CAMERA: [number, number, number] = [4.8, 5.2, -5.4];
const START_LOOK: [number, number, number] = [0, 0.4, 5.2];
const START_CAMERA_MOBILE: [number, number, number] = [5.6, 7.2, -7.2];
const PLAY_CAMERA: [number, number, number] = [0, 4.4, -5.8];
const PLAY_LOOK: [number, number, number] = [0, 0.5, 6.4];
const PLAY_CAMERA_MOBILE: [number, number, number] = [0, 6.6, -7.6];
const OVER_CAMERA: [number, number, number] = [5.4, 3.4, 7.2];
const OVER_LOOK: [number, number, number] = [0, 0.6, 10];
const OVER_CAMERA_MOBILE: [number, number, number] = [6.2, 4.6, 6.4];

type Phase = "start" | "play" | "over";
type Wind = { x: number; z: number };
type GoalSpot = { x: number; z: number };
type BallState = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  flying: boolean;
  rolling: boolean;
  bounced: boolean;
};

function restBall(): BallState {
  return { x: 0, y: FLOOR_Y, z: 0.85, vx: 0, vy: 0, vz: 0, flying: false, rolling: false, bounced: false };
}

function makeWind(map: HoleMap): Wind {
  const mag = randRange(map.wind[0], map.wind[1]);
  const mode = map.windMode ?? "calm";
  if (mode === "calm") {
    const angle = Math.random() * Math.PI * 2;
    return { x: Math.cos(angle) * mag * 0.5, z: Math.sin(angle) * mag * 0.5 };
  }
  if (mode === "headwind") return { x: 0, z: -mag };
  if (mode === "tailwind") return { x: 0, z: mag };
  if (mode === "sideways") return { x: mag * (Math.random() > 0.5 ? 1 : -1), z: 0 };
  if (mode === "gusty") {
    const angle = Math.random() * Math.PI * 2;
    return { x: Math.cos(angle) * mag, z: Math.sin(angle) * mag };
  }
  const angle = Math.random() * Math.PI * 2;
  return { x: Math.cos(angle) * mag, z: Math.sin(angle) * mag };
}

function shotsForHole(hole: number) {
  const cycle = Math.floor(hole / 16);
  return Math.max(3, (holeMap(hole).shots ?? SHOTS) - cycle);
}

function goalSizeForHole(hole: number) {
  const base = holeMap(hole).goalSize ?? GOAL_SIZE;
  const cycle = Math.floor(hole / 16);
  return Math.max(0.6, base - cycle * 0.1);
}

function makeGoal(hole: number): GoalSpot {
  const map = holeMap(hole);
  return { x: randRange(map.goalX[0], map.goalX[1]), z: randRange(map.goalZ[0], map.goalZ[1]) };
}

function onFairway(x: number, z: number, map: HoleMap) {
  const { fairway } = map;
  return x >= fairway.minX && x <= fairway.maxX && z >= fairway.minZ && z <= fairway.maxZ;
}

function inPond(x: number, z: number, map: HoleMap) {
  return map.ponds.some(
    (pond) => Math.abs(x - pond.x) <= pond.w * 0.5 && Math.abs(z - pond.z) <= pond.d * 0.5
  );
}

function inSand(x: number, z: number, map: HoleMap) {
  return (map.sands ?? []).some(
    (sand) => Math.abs(x - sand.x) <= sand.w * 0.5 && Math.abs(z - sand.z) <= sand.d * 0.5
  );
}

function overlapsXY(ball: BallState, cx: number, cz: number, half: number) {
  return Math.abs(ball.x - cx) <= BALL_HALF + half && Math.abs(ball.z - cz) <= BALL_HALF + half;
}

function hitTree(ball: BallState, map: HoleMap) {
  if (ball.y > 1.95) return false;
  return (map.trees ?? []).some((tree) => overlapsXY(ball, tree.x, tree.z, 0.55));
}

function hitWallOrTree(ball: BallState, map: HoleMap) {
  return hitWall(ball, map) || hitTree(ball, map);
}

function hitBumper(ball: BallState, map: HoleMap) {
  if (ball.y > 1.05) return false;
  return (map.bumpers ?? []).some((bumper) => overlapsXY(ball, bumper.x, bumper.z, 0.28));
}

function hitWall(ball: BallState, map: HoleMap) {
  return map.walls.some((wall) =>
    overlaps3(ballBox(ball), {
      x: wall.x - wall.w * 0.5,
      y: 0,
      z: wall.z - wall.d * 0.5,
      w: wall.w,
      h: wall.h,
      d: wall.d,
    })
  );
}

function ballBox(ball: BallState) {
  return {
    x: ball.x - BALL_HALF,
    y: ball.y - BALL_HALF,
    z: ball.z - BALL_HALF,
    w: BALL,
    h: BALL,
    d: BALL,
  };
}

function goalBox(goal: GoalSpot, size: number) {
  return {
    x: goal.x - size * 0.5,
    y: 0,
    z: goal.z - size * 0.5,
    w: size,
    h: size,
    d: size,
  };
}

function launchVelocity(yaw: number, pitch: number, power: number) {
  const speed = MIN_SPEED + (MAX_SPEED - MIN_SPEED) * power;
  const angle = BASE_PITCH + pitch;
  const flat = Math.cos(angle) * speed;
  return {
    vx: Math.sin(yaw) * flat,
    vy: Math.sin(angle) * speed,
    vz: Math.cos(yaw) * flat,
  };
}

function previewArc(yaw: number, pitch: number, power: number, wind: Wind) {
  const points: [number, number, number][] = [];
  const shot = launchVelocity(yaw, pitch, power);
  let x = 0;
  let y = FLOOR_Y;
  let z = 0.85;
  let vx = shot.vx;
  let vy = shot.vy;
  let vz = shot.vz;
  const dt = 1 / 30;
  for (let i = 0; i < 36; i += 1) {
    vy += GRAVITY * dt;
    vx += wind.x * dt;
    vz += wind.z * dt;
    x += vx * dt;
    y += vy * dt;
    z += vz * dt;
    if (y < FLOOR_Y) break;
    if (i % 2 === 0) points.push([x, y, z]);
  }
  return points;
}

function windLabel(wind: Wind) {
  const mag = Math.hypot(wind.x, wind.z);
  const east = wind.x >= 0 ? "E" : "W";
  const north = wind.z >= 0 ? "N" : "S";
  return `Wind ${mag.toFixed(1)} ${north}${east}`;
}

function GoodShotCamera({ phase, goal }: { phase: Phase; goal: GoalSpot }) {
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
      camera.fov = mobile ? 58 : 48;
      camera.position.set(playCamera[0], playCamera[1], playCamera[2]);
      camera.lookAt(PLAY_LOOK[0], PLAY_LOOK[1], PLAY_LOOK[2]);
      camera.updateProjectionMatrix();
      return;
    }

    const position = phase === "over"
      ? (mobile ? OVER_CAMERA_MOBILE : OVER_CAMERA)
      : (mobile ? START_CAMERA_MOBILE : START_CAMERA);
    const look = phase === "over" ? [goal.x, 0.6, goal.z] as [number, number, number] : START_LOOK;
    camera.fov = phase === "over" ? (mobile ? 56 : 48) : (mobile ? 56 : 50);
    camera.position.x += (position[0] - camera.position.x) * 0.08;
    camera.position.y += (position[1] - camera.position.y) * 0.08;
    camera.position.z += (position[2] - camera.position.z) * 0.08;
    camera.lookAt(look[0], look[1], look[2]);
    camera.updateProjectionMatrix();
  });

  return null;
}

export function GoodShotGame() {
  const { playSoundEffect, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const keys = useKeyboardControls();
  const playingRef = useRef(false);
  const yaw = useRef(0);
  const pitch = useRef(0);
  const power = useRef(0.2);
  const charging = useRef(false);
  const fireHeld = useRef(false);
  const jumpHeld = useRef(false);
  const aim = useRef({ x: 0, y: 0 });
  const shotsLeft = useRef(SHOTS);
  const scoreRef = useRef(0);
  const hole = useRef(0);
  const wind = useRef<Wind>(makeWind(holeMap(0)));
  const goal = useRef<GoalSpot>(makeGoal(0));
  const ball = useRef<BallState>(restBall());
  const shownPower = useRef(20);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [over, setOver] = useState(false);
  const [shots, setShots] = useState(SHOTS);
  const [powerPct, setPowerPct] = useState(20);
  const [windText, setWindText] = useState(windLabel(wind.current));
  const [goalDraw, setGoalDraw] = useState(goal.current);
  const [holeNumber, setHoleNumber] = useState(0);
  const mapDraw = holeMap(holeNumber);
  const [aimDraw, setAimDraw] = useState({ yaw: 0, pitch: 0 });
  const [ballDraw, setBallDraw] = useState(restBall());
  const [arc, setArc] = useState<[number, number, number][]>([]);
  const phase: Phase = over ? "over" : playing ? "play" : "start";

  const syncView = () => {
    setAimDraw({ yaw: yaw.current, pitch: pitch.current });
    setBallDraw({ ...ball.current });
    setGoalDraw({ ...goal.current });
    setWindText(windLabel(wind.current));
    const nextPower = Math.round(power.current * 100);
    if (nextPower !== shownPower.current) {
      shownPower.current = nextPower;
      setPowerPct(nextPower);
    }
    if (!ball.current.flying && !ball.current.rolling) {
      setArc(previewArc(yaw.current, pitch.current, power.current, wind.current));
      return;
    }
    setArc([]);
  };

  const resetShot = () => {
    ball.current = restBall();
    power.current = 0.2;
    charging.current = false;
    fireHeld.current = false;
    wind.current = makeWind(holeMap(hole.current));
    syncView();
  };

  const startGame = () => {
    yaw.current = 0;
    pitch.current = 0;
    shotsLeft.current = SHOTS;
    scoreRef.current = 0;
    hole.current = 0;
    goal.current = makeGoal(0);
    playingRef.current = true;
    setHoleNumber(0);
    setScore(0);
    setShots(SHOTS);
    setOver(false);
    setPlaying(true);
    resetShot();
    showSnackbar("Aim, charge, and hit the red goal");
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

  const endGame = () => {
    playingRef.current = false;
    setBest((current) => keepBest(current, scoreRef.current));
    setPlaying(false);
    setOver(true);
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar(`Out of shots. Holes cleared ${scoreRef.current}`);
  };

  const finishShot = (hit: boolean, reason = "Miss") => {
    ball.current.flying = false;
    ball.current.rolling = false;
    if (hit) {
      scoreRef.current += 1;
      hole.current += 1;
      const nextShots = shotsForHole(hole.current);
      setScore(scoreRef.current);
      setHoleNumber(hole.current);
      shotsLeft.current = nextShots;
      setShots(nextShots);
      goal.current = makeGoal(hole.current);
      playSoundEffect("/v1/sfx/short/badbip.wav");
      showSnackbar(`Hole ${scoreRef.current} cleared. Next: ${holeMap(hole.current).name}`);
      resetShot();
      return;
    }

    playSoundEffect("/v1/sfx/short/badbip.wav");
    if (shotsLeft.current <= 0) {
      endGame();
      return;
    }
    showSnackbar(`${reason}. Shots left ${shotsLeft.current}`);
    resetShot();
  };

  const shoot = () => {
    if (!playingRef.current || ball.current.flying || ball.current.rolling) return;
    if (shotsLeft.current <= 0) return;
    const shot = launchVelocity(yaw.current, pitch.current, power.current);
    ball.current = {
      x: 0,
      y: FLOOR_Y + 0.2,
      z: 0.85,
      vx: shot.vx,
      vy: shot.vy,
      vz: shot.vz,
      flying: true,
      rolling: false,
      bounced: false,
    };
    shotsLeft.current -= 1;
    setShots(shotsLeft.current);
    charging.current = false;
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar("Shot away");
    syncView();
  };

  const holdAim = (x: number, y: number) => {
    aim.current = { x, y };
  };

  const holdFire = (held: boolean) => {
    fireHeld.current = held;
  };

  useFrame((_, delta) => {
    if (!playingRef.current) return;
    const dt = Math.min(delta, 1 / 30);
    const jumpDown = keys.jump && !jumpHeld.current;
    const jumpUp = !keys.jump && jumpHeld.current;
    jumpHeld.current = keys.jump;
    if (jumpDown) fireHeld.current = true;
    if (jumpUp) fireHeld.current = false;

    const canAim = !ball.current.flying && !ball.current.rolling;
    if (canAim) {
      const axisX = clamp((keys.moveLeft ? 1 : 0) - (keys.moveRight ? 1 : 0) - aim.current.x, -1, 1);
      const axisY = clamp((keys.moveForward ? 1 : 0) - (keys.moveBackward ? 1 : 0) + aim.current.y, -1, 1);
      yaw.current = clamp(yaw.current + axisX * AIM_SPEED * dt, -YAW_MAX, YAW_MAX);
      pitch.current = clamp(pitch.current + axisY * AIM_SPEED * dt, -PITCH_MAX, PITCH_MAX);

      if (fireHeld.current) {
        charging.current = true;
        power.current = clamp(power.current + dt / CHARGE_TIME, 0.15, 1);
      } else if (charging.current) {
        shoot();
      }
    }

    if (ball.current.flying || ball.current.rolling) {
      const next = ball.current;
      if (next.flying) {
        next.vy += GRAVITY * dt;
        next.vx += wind.current.x * dt;
        next.vz += wind.current.z * dt;
        next.x += next.vx * dt;
        next.y += next.vy * dt;
        next.z += next.vz * dt;

        const map = holeMap(hole.current);
        const goalSize = goalSizeForHole(hole.current);
        if (overlaps3(ballBox(next), goalBox(goal.current, goalSize))) {
          finishShot(true);
          return;
        }
        if (hitWallOrTree(next, map)) {
          finishShot(false, "Hit the wall");
          return;
        }
        if (hitBumper(next, map)) {
          next.vx = -next.vx * BUMPER_BOUNCE;
          next.vz = -next.vz * BUMPER_BOUNCE;
          next.vy = Math.max(next.vy, 2);
          const gust = map.windMode === "gusty" ? 2.2 : 1;
          next.vx += wind.current.x * gust * 0.2;
          next.vz += wind.current.z * gust * 0.2;
          playSoundEffect("/v1/sfx/short/bop.mp3");
        }

        if (next.y <= FLOOR_Y) {
          next.y = FLOOR_Y;
          if (!onFairway(next.x, next.z, map)) {
            finishShot(false);
            return;
          }
          if (inPond(next.x, next.z, map)) {
            finishShot(false, "Splash");
            return;
          }
          if (inSand(next.x, next.z, map)) {
            next.flying = false;
            next.rolling = true;
            next.vy = 0;
            next.vx *= 0.35;
            next.vz *= 0.35;
          } else if (!next.bounced && next.vy < -1.2) {
            next.vy = -next.vy * BOUNCE;
            next.bounced = true;
          } else {
            next.flying = false;
            next.rolling = true;
            next.vy = 0;
          }
        }
      } else {
        const map = holeMap(hole.current);
        const inSandNow = inSand(next.x, next.z, map);
        const speed = Math.hypot(next.vx, next.vz);
        if (speed > 0) {
          const decel = inSandNow ? SAND_DECEL : ROLL_DECEL;
          const drop = Math.min(speed, decel * dt);
          next.vx -= (next.vx / speed) * drop;
          next.vz -= (next.vz / speed) * drop;
        }
        next.vx += wind.current.x * dt;
        next.vz += wind.current.z * dt;
        next.x += next.vx * dt;
        next.z += next.vz * dt;
        next.y = FLOOR_Y;

        const goalSize = goalSizeForHole(hole.current);
        if (overlaps3(ballBox(next), goalBox(goal.current, goalSize))) {
          finishShot(true);
          return;
        }
        if (hitWallOrTree(next, map)) {
          finishShot(false, "Hit the wall");
          return;
        }
        if (hitBumper(next, map)) {
          next.vx = -next.vx * BUMPER_BOUNCE;
          next.vz = -next.vz * BUMPER_BOUNCE;
          playSoundEffect("/v1/sfx/short/bop.mp3");
        }
        if (inPond(next.x, next.z, map)) {
          finishShot(false, "Splash");
          return;
        }
        if (!onFairway(next.x, next.z, map) || Math.hypot(next.vx, next.vz) < ROLL_STOP) {
          finishShot(false);
          return;
        }
      }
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
          <p className={styles.gameOverTitle}>Out of shots</p>
          <p className={styles.gameOverCopy}>Holes cleared</p>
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
        <div className={styles.hole}>Hole {holeNumber + 1} · {mapDraw.name}</div>
        <div className={styles.shots}>Shots {toScore(shots)}</div>
        <div className={styles.wind}>{windText}</div>
        <div className={styles.power}>
          <div className={styles.powerFill} style={{ width: `${powerPct}%` }} />
        </div>
        <div className={styles.score}>{toScore(score)}</div>
        {best > 0 && <div className={styles.best}>{toScore(best)}</div>}
        <div className={styles.pad}>
          <button
            className={styles.up}
            type="button"
            aria-label="Aim higher"
            onPointerDown={(event) => {
              holdAim(aim.current.x, 1);
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerUp={() => holdAim(aim.current.x, 0)}
            onPointerCancel={() => holdAim(aim.current.x, 0)}
          >
            ↑
          </button>
          <button
            className={styles.left}
            type="button"
            aria-label="Aim left"
            onPointerDown={(event) => {
              holdAim(-1, aim.current.y);
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerUp={() => holdAim(0, aim.current.y)}
            onPointerCancel={() => holdAim(0, aim.current.y)}
          >
            ←
          </button>
          <button
            className={styles.right}
            type="button"
            aria-label="Aim right"
            onPointerDown={(event) => {
              holdAim(1, aim.current.y);
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerUp={() => holdAim(0, aim.current.y)}
            onPointerCancel={() => holdAim(0, aim.current.y)}
          >
            →
          </button>
          <button
            className={styles.down}
            type="button"
            aria-label="Aim lower"
            onPointerDown={(event) => {
              holdAim(aim.current.x, -1);
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerUp={() => holdAim(aim.current.x, 0)}
            onPointerCancel={() => holdAim(aim.current.x, 0)}
          >
            ↓
          </button>
        </div>
        <button
          className={styles.fire}
          type="button"
          aria-label="Hold to shoot"
          onPointerDown={(event) => {
            holdFire(true);
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerUp={() => holdFire(false)}
          onPointerCancel={() => holdFire(false)}
        >
          Hold Fire
        </button>
      </div>
    );

    return () => setHud(null);
  }, [best, holeNumber, mapDraw.name, over, playing, powerPct, score, setHud, shots, windText]);

  return (
    <>
      <GoodShotCamera phase={phase} goal={goalDraw} />
      <SolidBox args={[7.2, 0.16, 20.2]} color="#d9dde3" position={[0, -0.16, 8.2]} />
      <SolidBox
        args={[
          mapDraw.fairway.maxX - mapDraw.fairway.minX,
          0.08,
          mapDraw.fairway.maxZ - mapDraw.fairway.minZ,
        ]}
        color={mapDraw.fairwayColor}
        position={[
          (mapDraw.fairway.minX + mapDraw.fairway.maxX) / 2,
          -0.04,
          (mapDraw.fairway.minZ + mapDraw.fairway.maxZ) / 2,
        ]}
      />
      <SolidBox args={[3.4, 0.08, 2.4]} color="#7dce82" position={[0, 0.02, 0]} />
      {mapDraw.ponds.map((pond, index) => (
        <SolidBox
          key={`pond-${index}`}
          args={[pond.w, 0.06, pond.d]}
          color="#4fc3f7"
          position={[pond.x, 0.02, pond.z]}
        />
      ))}
      {mapDraw.walls.map((wall, index) => (
        <SolidBox
          key={`wall-${index}`}
          args={[wall.w, wall.h, wall.d]}
          color="#9aa3ad"
          position={[wall.x, wall.h / 2, wall.z]}
        />
      ))}
      {(mapDraw.sands ?? []).map((sand, index) => (
        <SolidBox
          key={`sand-${index}`}
          args={[sand.w, 0.06, sand.d]}
          color="#ecd27a"
          position={[sand.x, 0.02, sand.z]}
        />
      ))}
      {(mapDraw.trees ?? []).map((tree, index) => (
        <Tree key={`tree-${index}`} x={tree.x} z={tree.z} />
      ))}
      {(mapDraw.bumpers ?? []).map((bumper, index) => (
        <Bumper key={`bumper-${index}`} x={bumper.x} z={bumper.z} />
      ))}
      <Tank yaw={aimDraw.yaw} pitch={BASE_PITCH + aimDraw.pitch} />
      <Goal x={goalDraw.x} z={goalDraw.z} size={goalSizeForHole(holeNumber)} />
      <Ball x={ballDraw.x} y={ballDraw.y} z={ballDraw.z} />
      {phase === "play" && <Guideline points={arc} />}
      {phase === "start" && (
        <>
          <SolidBox
            args={[1.7, 0.32, 0.7]}
            color="#0099ff"
            position={[2.2, 0.28, -0.4]}
            onClick={handleStart}
          />
          <Text
            color="#0099ff"
            fontSize={0.22}
            position={[2.2, 0.08, 0.45]}
            rotation={[-Math.PI / 2, 0, 0]}
            anchorX="center"
            onClick={handleStart}
          >
            Click the BLUE Button to Play
          </Text>
          <Text
            color="#456"
            fontSize={0.2}
            maxWidth={3.6}
            textAlign="center"
            position={[-2.1, 0.08, 1.6]}
            rotation={[-Math.PI / 2, 0, 0]}
            anchorX="center"
          >
            {"Aim with arrows.\nHold Fire or Space to charge.\nHit the red goal."}
          </Text>
        </>
      )}
    </>
  );
}

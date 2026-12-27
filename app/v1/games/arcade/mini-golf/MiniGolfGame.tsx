"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { Plane, Raycaster, Vector2, Vector3, type Mesh, type PerspectiveCamera } from "three";
import { clamp, keepBest, toScore } from "@/lib/v1/math/scalar.js";
import { GameHud } from "@/components/v1/GameHud";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import { AimDots, Course, type Aim } from "./MiniGolfActors";
import {
  BALL,
  BALL_R,
  HOLES,
  MAX_EXTRA_STROKES,
  ballFits,
  ballTouches,
  gateDown,
  holeBounds,
  holeResult,
  inRect,
  type Hole,
} from "./miniGolfHoles";
import styles from "./mini-golf.module.css";

const MAX_SPEED = 11;
const MAX_DRAG = 3;
const MIN_POWER = 0.04;
const ROLL_DECEL = 2.6;
const ROLL_DRAG = 0.6;
const SAND_FACTOR = 3.2;
const STOP_SPEED = 0.08;
const WALL_BOUNCE = 0.72;
const CUP_R = 0.2;
const SINK_SPEED = 6;
const SUB_STEP = 0.06;
const SINK_TIME = 0.5;
const HOLE_DELAY = 1.6;
const GROUND = new Plane(new Vector3(0, 1, 0), 0);
const PLAY_PITCH = (62 * Math.PI) / 180;
const ORBIT_DRAG = 0.008;
const ORBIT_SPEED = 1.8;

type Phase = "start" | "play" | "over";
type BallState = { x: number; z: number; vx: number; vz: number; moving: boolean; sunk: boolean };
type View = {
  position: [number, number, number];
  look: [number, number, number];
  fov: number;
};

function teeBall(hole: Hole): BallState {
  return { x: hole.tee[0], z: hole.tee[1], vx: 0, vz: 0, moving: false, sunk: false };
}

// Steps the camera back along its view line until every hole corner fits, then tilts the
// view so the hole sits in the screen area below the HUD text.
function fitPlayView(hole: Hole, aspect: number, fov: number, yaw: number) {
  const { minX, maxX, minZ, maxZ } = holeBounds(hole);
  const center = new Vector3((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
  const back = new Vector3(
    -Math.cos(PLAY_PITCH) * Math.sin(yaw),
    Math.sin(PLAY_PITCH),
    -Math.cos(PLAY_PITCH) * Math.cos(yaw)
  );
  const forward = back.clone().negate();
  const right = new Vector3().crossVectors(forward, new Vector3(0, 1, 0)).normalize();
  const up = new Vector3().crossVectors(right, forward);
  const halfAngle = (fov * Math.PI) / 360;
  const topAngle = Math.atan(Math.tan(halfAngle) * 0.6);
  const bottomAngle = Math.atan(Math.tan(halfAngle) * 0.9);
  const tanX = Math.tan(halfAngle) * 0.88 * aspect;
  const corners = [
    new Vector3(minX - 0.6, 0, minZ - 0.6),
    new Vector3(maxX + 0.6, 0, minZ - 0.6),
    new Vector3(minX - 0.6, 0, maxZ + 0.6),
    new Vector3(maxX + 0.6, 0, maxZ + 0.6),
  ];
  const offset = new Vector3();
  let distance = 4;
  let tilt = 0;

  for (; distance < 80; distance += 0.25) {
    const position = center.clone().addScaledVector(back, distance);
    let high = -Infinity;
    let low = Infinity;
    const wideFits = corners.every((corner) => {
      offset.subVectors(corner, position);
      const depth = offset.dot(forward);
      const angle = Math.atan2(offset.dot(up), depth);
      high = Math.max(high, angle);
      low = Math.min(low, angle);
      return depth > 0 && Math.abs(offset.dot(right) / depth) <= tanX;
    });
    if (!wideFits || high - low > topAngle + bottomAngle) continue;
    tilt = (high + low) / 2 - (topAngle - bottomAngle) / 2;
    break;
  }

  const position = center.clone().addScaledVector(back, distance);
  const view = forward.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(up, Math.sin(tilt));
  const look = position.clone().addScaledVector(view, -position.y / view.y);
  return { position, look, distance };
}

function cameraView(phase: Phase, hole: Hole, aspect: number, yaw: number): View {
  const mobile = aspect < 0.8;
  const fov = mobile ? 62 : 50;
  const { minX, maxX, minZ, maxZ } = holeBounds(hole);
  const centerX = (minX + maxX) / 2;
  const centerZ = (minZ + maxZ) / 2;
  const play = fitPlayView(hole, aspect, fov, phase === "play" ? yaw : 0);
  const distance = play.distance;

  if (phase === "start") {
    return mobile
      ? { position: [-3.2, 9, -9], look: [-0.8, 0, 3.6], fov }
      : { position: [-6, 4.5, -5], look: [-0.8, 0, 3], fov };
  }

  if (phase === "play") {
    return {
      position: [play.position.x, play.position.y, play.position.z],
      look: [play.look.x, play.look.y, play.look.z],
      fov,
    };
  }

  return {
    position: [centerX + distance * 0.5, distance * 0.7, centerZ + distance * 0.6],
    look: [centerX, 0, centerZ],
    fov,
  };
}

function GolfCamera({
  phase,
  hole,
  yawRef,
  turnRef,
}: {
  phase: Phase;
  hole: Hole;
  yawRef: RefObject<number>;
  turnRef: RefObject<number>;
}) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const aspect = useThree((state) => state.size.width / state.size.height);
  const look = useRef(new Vector3(0, 0, 3));
  const fitted = useRef<{ yaw: number; view: View } | null>(null);
  const base = useMemo(() => ({ phase, hole, aspect }), [phase, hole, aspect]);
  const fittedBase = useRef(base);

  // R3F cameras are updated in place inside useFrame.
  // eslint-disable-next-line react-hooks/immutability
  useFrame((_, delta) => {
    if (phase === "play" && turnRef.current !== 0) {
      yawRef.current += turnRef.current * ORBIT_SPEED * Math.min(delta, 1 / 30);
    }
    if (!fitted.current || fitted.current.yaw !== yawRef.current || fittedBase.current !== base) {
      fittedBase.current = base;
      fitted.current = { yaw: yawRef.current, view: cameraView(phase, hole, aspect, yawRef.current) };
    }
    const view = fitted.current.view;
    // eslint-disable-next-line react-hooks/immutability
    camera.fov += (view.fov - camera.fov) * 0.08;
    // eslint-disable-next-line react-hooks/immutability
    camera.position.x += (view.position[0] - camera.position.x) * 0.08;
    camera.position.y += (view.position[1] - camera.position.y) * 0.08;
    camera.position.z += (view.position[2] - camera.position.z) * 0.08;
    look.current.x += (view.look[0] - look.current.x) * 0.08;
    look.current.y += (view.look[1] - look.current.y) * 0.08;
    look.current.z += (view.look[2] - look.current.z) * 0.08;
    camera.lookAt(look.current);
    camera.updateProjectionMatrix();
  });

  return null;
}

export function MiniGolfGame() {
  const { playSoundEffect, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const getThree = useThree((state) => state.get);
  const ballMesh = useRef<Mesh>(null);
  const ball = useRef<BallState>(teeBall(HOLES[0]));
  const shotFrom = useRef({ x: HOLES[0].tee[0], z: HOLES[0].tee[1] });
  const aim = useRef<Aim>({ active: false, dirX: 0, dirZ: 1, power: 0 });
  const dragStart = useRef<{ x: number; z: number } | null>(null);
  const yaw = useRef(0);
  const turn = useRef(0);
  const orbitFrom = useRef<number | null>(null);
  const time = useRef(0);
  const sinkTimer = useRef(0);
  const holeTimer = useRef(0);
  const holeRef = useRef(0);
  const strokesRef = useRef(0);
  const scoreRef = useRef(0);
  const playingRef = useRef(false);
  const [holeIndex, setHoleIndex] = useState(0);
  const [strokes, setStrokes] = useState(0);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const phase: Phase = gameOver ? "over" : playing ? "play" : "start";
  const hole = HOLES[holeIndex];

  const loadHole = (index: number) => {
    const next = HOLES[index];
    holeRef.current = index;
    ball.current = teeBall(next);
    shotFrom.current = { x: next.tee[0], z: next.tee[1] };
    aim.current = { active: false, dirX: 0, dirZ: 1, power: 0 };
    dragStart.current = null;
    yaw.current = 0;
    strokesRef.current = 0;
    sinkTimer.current = 0;
    holeTimer.current = 0;
    setHoleIndex(index);
    setStrokes(0);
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
    scoreRef.current = 0;
    playingRef.current = true;
    loadHole(0);
    setScore(0);
    setGameOver(false);
    setPlaying(true);
    showSnackbar("Drag back to putt. Right-drag or A/D to rotate", 3200);
  };

  const endGame = () => {
    playingRef.current = false;
    aim.current.active = false;
    setBest((current) => keepBest(current, scoreRef.current));
    setPlaying(false);
    setGameOver(true);
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar(`Course complete. ${toScore(scoreRef.current)} points`);
  };

  const finishHole = (sunk: boolean) => {
    const current = HOLES[holeRef.current];
    const result = holeResult(strokesRef.current, current.par);
    const points = sunk ? result.points : 0;
    scoreRef.current += points;
    setScore(scoreRef.current);
    holeTimer.current = HOLE_DELAY;
    showSnackbar(sunk ? `${result.label} +${points}` : "Max strokes. +0", 1500);
  };

  const shoot = () => {
    const shot = aim.current;
    aim.current = { ...shot, active: false };
    if (shot.power < MIN_POWER) return;
    const speed = shot.power * MAX_SPEED;
    shotFrom.current = { x: ball.current.x, z: ball.current.z };
    ball.current = { ...ball.current, vx: shot.dirX * speed, vz: shot.dirZ * speed, moving: true };
    strokesRef.current += 1;
    setStrokes(strokesRef.current);
  };

  const canAim = () =>
    playingRef.current && !ball.current.moving && !ball.current.sunk && holeTimer.current <= 0;

  useEffect(() => {
    const raycaster = new Raycaster();
    const pointer = new Vector2();
    const hit = new Vector3();

    const groundPoint = (event: PointerEvent) => {
      const { camera, gl } = getThree();
      const rect = gl.domElement.getBoundingClientRect();
      pointer.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(pointer, camera);
      if (!raycaster.ray.intersectPlane(GROUND, hit)) return null;
      return { x: hit.x, z: hit.z };
    };

    const handleDown = (event: PointerEvent) => {
      if (!(event.target instanceof HTMLCanvasElement)) return;
      if (event.button === 2) {
        if (playingRef.current) orbitFrom.current = event.clientX;
        return;
      }
      if (!canAim()) return;
      dragStart.current = groundPoint(event);
    };

    const handleMove = (event: PointerEvent) => {
      if (orbitFrom.current !== null) {
        yaw.current -= (event.clientX - orbitFrom.current) * ORBIT_DRAG;
        orbitFrom.current = event.clientX;
        return;
      }
      const start = dragStart.current;
      if (!start || !canAim()) return;
      const now = groundPoint(event);
      if (!now) return;
      const pullX = start.x - now.x;
      const pullZ = start.z - now.z;
      const length = Math.hypot(pullX, pullZ);
      if (length < 0.001) return;
      aim.current = {
        active: true,
        dirX: pullX / length,
        dirZ: pullZ / length,
        power: clamp(length / MAX_DRAG, 0, 1),
      };
    };

    const handleUp = () => {
      orbitFrom.current = null;
      if (!dragStart.current) return;
      dragStart.current = null;
      if (!canAim()) return;
      shoot();
    };

    const handleContextMenu = (event: MouseEvent) => {
      if (event.target instanceof HTMLCanvasElement) event.preventDefault();
    };

    const turnKeys: Record<string, number> = {
      a: -1,
      arrowleft: -1,
      d: 1,
      arrowright: 1,
    };
    const held = new Set<string>();
    const updateTurn = () => {
      turn.current = [...held].reduce((sum, key) => sum + turnKeys[key], 0);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (!(key in turnKeys)) return;
      held.add(key);
      updateTurn();
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      held.delete(event.key.toLowerCase());
      updateTurn();
    };

    const handleBlur = () => {
      held.clear();
      updateTurn();
    };

    window.addEventListener("pointerdown", handleDown);
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
    window.addEventListener("contextmenu", handleContextMenu);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);
    return () => {
      window.removeEventListener("pointerdown", handleDown);
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      window.removeEventListener("contextmenu", handleContextMenu);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
    };
    // Handlers only read refs, so they are attached once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getThree]);

  const blocked = (current: Hole, x: number, z: number, fromX: number, fromZ: number) => {
    if (!ballFits(current, x, z)) return true;
    const solids = [
      ...(current.blocks ?? []),
      ...(current.gates ?? []).filter((gate) => gateDown(gate, time.current)),
    ];
    return solids.some((solid) => ballTouches(solid, x, z) && !ballTouches(solid, fromX, fromZ));
  };

  const rollBall = (dt: number) => {
    const current = HOLES[holeRef.current];
    const state = ball.current;
    const speed = Math.hypot(state.vx, state.vz);
    const steps = Math.max(1, Math.ceil((speed * dt) / SUB_STEP));
    const step = dt / steps;

    for (let index = 0; index < steps; index += 1) {
      const moving = Math.hypot(state.vx, state.vz);
      const inSand = (current.sand ?? []).some((rect) => inRect(rect, state.x, state.z));
      const decel = (ROLL_DECEL + ROLL_DRAG * moving) * (inSand ? SAND_FACTOR : 1) * step;
      if (moving <= decel || moving < STOP_SPEED) {
        state.vx = 0;
        state.vz = 0;
        state.moving = false;
        break;
      }
      state.vx -= (state.vx / moving) * decel;
      state.vz -= (state.vz / moving) * decel;

      const nextX = state.x + state.vx * step;
      if (blocked(current, nextX, state.z, state.x, state.z)) state.vx = -state.vx * WALL_BOUNCE;
      else state.x = nextX;

      const nextZ = state.z + state.vz * step;
      if (blocked(current, state.x, nextZ, state.x, state.z)) state.vz = -state.vz * WALL_BOUNCE;
      else state.z = nextZ;

      if ((current.water ?? []).some((rect) => inRect(rect, state.x, state.z))) {
        ball.current = { ...teeBall(current), x: shotFrom.current.x, z: shotFrom.current.z };
        strokesRef.current += 1;
        setStrokes(strokesRef.current);
        playSoundEffect("/v1/sfx/short/badbip.wav", 0.5);
        showSnackbar("Splash! +1 stroke");
        if (strokesRef.current >= current.par + MAX_EXTRA_STROKES) finishHole(false);
        return;
      }

      const [cupX, cupZ] = current.cup;
      if (Math.hypot(state.x - cupX, state.z - cupZ) < CUP_R && Math.hypot(state.vx, state.vz) < SINK_SPEED) {
        state.x = cupX;
        state.z = cupZ;
        state.moving = false;
        state.sunk = true;
        sinkTimer.current = SINK_TIME;
        return;
      }
    }

    if (state.moving || state.sunk) return;
    if (strokesRef.current >= current.par + MAX_EXTRA_STROKES) finishHole(false);
  };

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    time.current += dt;

    if (playingRef.current) {
      if (holeTimer.current > 0) {
        holeTimer.current -= dt;
        if (holeTimer.current <= 0) {
          if (holeRef.current >= HOLES.length - 1) endGame();
          else loadHole(holeRef.current + 1);
        }
      } else if (ball.current.sunk && sinkTimer.current > 0) {
        sinkTimer.current -= dt;
        if (sinkTimer.current <= 0) finishHole(true);
      } else if (ball.current.moving) {
        rollBall(dt);
      }
    }

    const mesh = ballMesh.current;
    if (!mesh) return;
    const sinkDepth = ball.current.sunk ? (1 - Math.max(0, sinkTimer.current) / SINK_TIME) * BALL : 0;
    mesh.position.set(ball.current.x, BALL_R - sinkDepth, ball.current.z);
  });

  useLayoutEffect(() => {
    if (gameOver) {
      setHud(
        <div
          className={styles.gameOver}
          style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}
        >
          <p className={styles.gameOverTitle}>Course complete</p>
          <p className={styles.gameOverCopy}>Points over {HOLES.length} holes</p>
          <p className={styles.gameOverScore}>{toScore(score)}</p>
          {best > 0 && <p className={styles.gameOverBest}>{toScore(best)}</p>}
          <button className={styles.restart} type="button" onClick={startGame}>
            Restart
          </button>
        </div>
      );
      return () => setHud(null);
    }

    if (!playing) return;

    setHud(
      <div className={styles.hud}>
        <div className="game-hud">
          <div className="game-hud-score">{toScore(score)}</div>
          {best > 0 && <div className="game-hud-best">{toScore(best)}</div>}
        </div>
        <div className={styles.hole}>
          Hole {holeIndex + 1}/{HOLES.length} · Par {hole.par}
        </div>
        <div className={styles.holeName}>{hole.name}</div>
        <div className={styles.strokes}>Strokes {strokes}</div>
        <div className={styles.orbit}>
          {[-1, 1].map((direction) => (
            <button
              key={direction}
              className={styles.orbitButton}
              type="button"
              aria-label={direction < 0 ? "Rotate camera left" : "Rotate camera right"}
              onPointerDown={() => {
                turn.current = direction;
              }}
              onPointerUp={() => {
                turn.current = 0;
              }}
              onPointerLeave={() => {
                turn.current = 0;
              }}
              onPointerCancel={() => {
                turn.current = 0;
              }}
              onContextMenu={(event) => event.preventDefault()}
            >
              {direction < 0 ? "⟲" : "⟳"}
            </button>
          ))}
        </div>
      </div>
    );
    return () => setHud(null);
  }, [best, gameOver, hole, holeIndex, playing, score, setHud, strokes]);

  return (
    <>
      {phase === "start" ? <GameHud score={0} best={best} playing={false} prompt="Golf" /> : null}
      <GolfCamera phase={phase} hole={hole} yawRef={yaw} turnRef={turn} />
      <SolidBox args={[60, 0.2, 60]} color="#eef3f8" position={[0, -0.2, 6]} castShadow={false} />
      <Course key={holeIndex} hole={hole} time={time} />
      <SolidBox
        ref={ballMesh}
        args={[BALL, BALL, BALL]}
        color="#ffffff"
        position={[hole.tee[0], BALL_R, hole.tee[1]]}
      />
      <AimDots ball={ball} aim={aim} />
      {phase === "start" && (
        <>
          <SolidBox
            args={[1.4, 0.28, 0.7]}
            color="#0099ff"
            position={[-2.8, 0.14, 0.6]}
            onClick={handleStart}
          />
          <Text
            color="#123"
            fontSize={0.24}
            position={[-2.8, 0.6, 0.6]}
            rotation={[0, Math.PI, 0]}
            anchorX="center"
            onClick={handleStart}
          >
            Click the BLUE Button to Play
          </Text>
        </>
      )}
    </>
  );
}

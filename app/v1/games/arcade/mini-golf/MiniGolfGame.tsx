"use client";

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { Plane, Raycaster, Vector2, Vector3, type Mesh, type PerspectiveCamera } from "three";
import type { OrbitControls as OrbitControlsImpl } from "three/examples/jsm/controls/OrbitControls.js";
import { clamp, keepBest, toScore } from "@/lib/v1/math/scalar.js";
import { migrateLegacyGame, readGameRecord, writeGameRecord } from "@/lib/v1/storage";
import { unlockAchievements } from "@/lib/v1/achievements";
import { GameHud } from "@/components/v1/GameHud";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore, usePauseGate } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import { AimDots, Course, SceneTheme, type Aim } from "./MiniGolfActors";
import {
  BALL,
  BALL_R,
  COURSES,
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
const ORBIT_SPEED = 1.8;

type Phase = "start" | "play" | "over";
type BallState = { x: number; z: number; vx: number; vz: number; moving: boolean; sunk: boolean };

function teeBall(hole: Hole): BallState {
  return { x: hole.tee[0], z: hole.tee[1], vx: 0, vz: 0, moving: false, sunk: false };
}

const GAME_ID = "mini-golf";
// Legacy bespoke key, kept only to migrate existing saves into the shared record.
const LEGACY_SAVE_KEY = "minigolf-save-v1";

type CourseSave = { best: number; completed: number };
type SaveData = { courses: Record<string, CourseSave> };

function emptySave(): SaveData {
  return { courses: Object.fromEntries(COURSES.map((course) => [course.id, { best: 0, completed: 0 }])) };
}

function normalizeSave(parsed: Partial<SaveData> | null | undefined): SaveData {
  const save = emptySave();
  if (!parsed?.courses) return save;
  for (const course of COURSES) {
    const entry = parsed.courses[course.id];
    if (entry && typeof entry.best === "number" && typeof entry.completed === "number") {
      save.courses[course.id] = { best: entry.best, completed: entry.completed };
    }
  }
  return save;
}

function loadSave(): SaveData {
  if (typeof window === "undefined") return emptySave();
  migrateLegacyGame(GAME_ID, { saveKey: LEGACY_SAVE_KEY });
  return normalizeSave(readGameRecord<SaveData>(GAME_ID)?.save);
}

function persistSave(save: SaveData) {
  const best = Math.max(0, ...COURSES.map((course) => save.courses[course.id]?.best ?? 0));
  const completed = COURSES.reduce((sum, course) => sum + (save.courses[course.id]?.completed ?? 0), 0);
  writeGameRecord<SaveData>(GAME_ID, { best, progress: completed, save });
}

// Distance at which the whole hole fits, used only to frame the camera on hole load.
// Zooming and rotating afterwards are left to OrbitControls.
function playDistance(hole: Hole, aspect: number, fov: number) {
  const { minX, maxX, minZ, maxZ } = holeBounds(hole);
  const center = new Vector3((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
  const back = new Vector3(0, Math.sin(PLAY_PITCH), -Math.cos(PLAY_PITCH));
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
    break;
  }

  return distance;
}

// Keeps the OrbitControls target on the ball. The camera is shifted by the same
// delta as the target, so the player's zoom distance and angle are never touched.
// Frames the hole once per hole load, then leaves the camera alone.
function GolfCamera({
  phase,
  hole,
  turnRef,
  ballRef,
  resetRef,
}: {
  phase: Phase;
  hole: Hole;
  turnRef: RefObject<number>;
  ballRef: RefObject<BallState>;
  resetRef: RefObject<number>;
}) {
  const aspect = useThree((state) => state.size.width / state.size.height);
  const framed = useRef(-1);
  const lastTarget = useRef(new Vector3(0, 0, 3));
  const delta = useRef(new Vector3());

  useFrame((state) => {
    if (phase === "start") {
      framed.current = -1;
      return;
    }
    const controls = state.controls as OrbitControlsImpl | null;
    if (!controls) return;
    const camera = state.camera as PerspectiveCamera;
    const ballState = ballRef.current;
    if (framed.current !== resetRef.current) {
      framed.current = resetRef.current;
      const fov = aspect < 0.8 ? 62 : 50;
      const distance = playDistance(hole, aspect, fov);
      const back = new Vector3(0, Math.sin(PLAY_PITCH), -Math.cos(PLAY_PITCH));
      controls.target.set(ballState.x, 0, ballState.z);
      camera.position.set(ballState.x, 0, ballState.z).addScaledVector(back, distance);
      camera.fov += (fov - camera.fov) * 0.08;
      camera.updateProjectionMatrix();
      lastTarget.current.copy(controls.target);
      return;
    }
    if (phase === "play" && turnRef.current !== 0) {
      controls.autoRotate = true;
      controls.autoRotateSpeed = turnRef.current * ORBIT_SPEED;
    } else if (controls.autoRotate) {
      controls.autoRotate = false;
    }
    delta.current.subVectors(new Vector3(ballState.x, 0, ballState.z), lastTarget.current);
    if (delta.current.lengthSq() > 0) {
      controls.target.add(delta.current);
      camera.position.add(delta.current);
      lastTarget.current.copy(controls.target);
    }
  });

  return null;
}

export function MiniGolfGame() {
  const { pausedRef, playSoundEffect, setOrbitLocked, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const getThree = useThree((state) => state.get);
  const ballMesh = useRef<Mesh>(null);
  const ball = useRef<BallState>(teeBall(COURSES[0].holes[0]));
  const shotFrom = useRef({ x: COURSES[0].holes[0].tee[0], z: COURSES[0].holes[0].tee[1] });
  const aim = useRef<Aim>({ active: false, dirX: 0, dirZ: 1, power: 0 });
  const dragStart = useRef<{ x: number; z: number } | null>(null);
  const turn = useRef(0);
  const cameraReset = useRef(0);
  const shootModeRef = useRef(false);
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
  usePauseGate(playing);
  const [gameOver, setGameOver] = useState(false);
  const [shootMode, setShootMode] = useState(false);
  const [courseIndex, setCourseIndex] = useState(0);
  const [save, setSave] = useState<SaveData>(() => loadSave());
  const courseRef = useRef(0);
  const course = COURSES[courseIndex];
  const holes = course.holes;
  const saveRef = useRef(save);
  const totalCompleted = COURSES.reduce((sum, entry) => sum + (save.courses[entry.id]?.completed ?? 0), 0);
  const isUnlocked = (entry: (typeof COURSES)[number]) =>
    entry.unlockAfter === undefined || totalCompleted >= entry.unlockAfter;
  const phase: Phase = gameOver ? "over" : playing ? "play" : "start";
  const hole = holes[holeIndex];

  const applySave = (next: SaveData) => {
    saveRef.current = next;
    setSave(next);
    persistSave(next);
  };

  const loadHole = (index: number) => {
    const next = COURSES[courseRef.current].holes[index];
    holeRef.current = index;
    ball.current = teeBall(next);
    shotFrom.current = { x: next.tee[0], z: next.tee[1] };
    aim.current = { active: false, dirX: 0, dirZ: 1, power: 0 };
    dragStart.current = null;
    cameraReset.current += 1;
    shootModeRef.current = false;
    setOrbitLocked(false);
    strokesRef.current = 0;
    sinkTimer.current = 0;
    holeTimer.current = 0;
    setShootMode(false);
    setHoleIndex(index);
    setStrokes(0);
  };

  const pickCourse = (index: number) => {
    const entry = COURSES[index];
    if (!isUnlocked(entry)) {
      playSoundEffect("/v1/sfx/short/badbip.wav");
      showSnackbar(`Locked — finish ${entry.unlockAfter ?? 0} full games to unlock ${entry.name}`);
      return;
    }
    courseRef.current = index;
    setCourseIndex(index);
    setBest(saveRef.current.courses[entry.id]?.best ?? 0);
    ball.current = teeBall(entry.holes[0]);
    shotFrom.current = { x: entry.holes[0].tee[0], z: entry.holes[0].tee[1] };
    setHoleIndex(0);
    setStrokes(0);
    setScore(0);
    showSnackbar(entry.name, 1800);
  };

  const handleStart = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    if (playing) {
      playSoundEffect("/v1/sfx/short/badbip.wav");
      showSnackbar("Game is already in progress!");
      return;
    }
    if (!isUnlocked(course)) {
      playSoundEffect("/v1/sfx/short/badbip.wav");
      showSnackbar(`Locked — finish ${course.unlockAfter ?? 0} full games to unlock ${course.name}`);
      return;
    }
    startGame();
  };

  const startGame = () => {
    scoreRef.current = 0;
    playingRef.current = true;
    shootModeRef.current = false;
    setOrbitLocked(false);
    loadHole(0);
    setScore(0);
    setGameOver(false);
    setPlaying(true);
    showSnackbar("Drag to orbit, scroll to zoom. Press Shoot to aim, then drag back to putt.", 3200);
  };

  const endGame = () => {
    playingRef.current = false;
    shootModeRef.current = false;
    setOrbitLocked(false);
    setShootMode(false);
    aim.current.active = false;
    const finished = COURSES[courseRef.current];
    const previous = saveRef.current.courses[finished.id] ?? { best: 0, completed: 0 };
    const nextBest = keepBest(previous.best, scoreRef.current);
    const nextSave: SaveData = {
      courses: {
        ...saveRef.current.courses,
        [finished.id]: { best: nextBest, completed: previous.completed + 1 },
      },
    };
    applySave(nextSave);
    setBest(nextBest);
    // Trophy shelf: finishing a course, and the Neon Night tourist run.
    unlockAchievements(["mg-course-clear", "site-first-step"]);
    if (finished.id === "neon") unlockAchievements(["mg-tourist"]);
    setPlaying(false);
    setGameOver(true);
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar(`Course complete. ${toScore(scoreRef.current)} points`);
  };

  const finishHole = (sunk: boolean) => {
    const current = COURSES[courseRef.current].holes[holeRef.current];
    const result = holeResult(strokesRef.current, current.par);
    const points = sunk ? result.points : 0;
    scoreRef.current += points;
    setScore(scoreRef.current);
    // Trophy shelf: first sunk hole, and the single-stroke hole-in-one.
    if (sunk) {
      unlockAchievements(["mg-first-hole"]);
      if (strokesRef.current === 1) unlockAchievements(["mg-hole-in-1"]);
    }
    holeTimer.current = HOLE_DELAY;
    showSnackbar(sunk ? `${result.label} +${points}` : "Max strokes. +0", 1500);
  };

  const shoot = () => {
    const shot = aim.current;
    aim.current = { ...shot, active: false };
    shootModeRef.current = false;
    setOrbitLocked(false);
    setShootMode(false);
    if (!playingRef.current || pausedRef.current || ball.current.moving || ball.current.sunk) return;
    if (shot.power < MIN_POWER) return;
    const speed = shot.power * MAX_SPEED;
    shotFrom.current = { x: ball.current.x, z: ball.current.z };
    ball.current = { ...ball.current, vx: shot.dirX * speed, vz: shot.dirZ * speed, moving: true };
    strokesRef.current += 1;
    setStrokes(strokesRef.current);
  };

  const canAim = () =>
    playingRef.current &&
    !pausedRef.current &&
    shootModeRef.current &&
    !ball.current.moving &&
    !ball.current.sunk &&
    holeTimer.current <= 0;

  const toggleShootMode = () => {
    if (!playingRef.current || pausedRef.current) return;
    if (ball.current.moving || ball.current.sunk || holeTimer.current > 0) {
      showSnackbar("Wait for the ball to stop");
      return;
    }
    const next = !shootModeRef.current;
    shootModeRef.current = next;
    setShootMode(next);
    setOrbitLocked(next);
    if (!next) {
      aim.current.active = false;
      dragStart.current = null;
    } else {
      showSnackbar("Shoot mode: drag back to aim, release to putt", 2000);
    }
  };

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
      if (!canAim()) return;
      try {
        event.target.setPointerCapture(event.pointerId);
      } catch {
        // Pointer already released; window listeners below still track the drag.
      }
      dragStart.current = groundPoint(event);
    };

    const handleMove = (event: PointerEvent) => {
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
    const current = COURSES[courseRef.current].holes[holeRef.current];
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

    if (playingRef.current && !pausedRef.current) {
      if (holeTimer.current > 0) {
        holeTimer.current -= dt;
        if (holeTimer.current <= 0) {
          if (holeRef.current >= COURSES[courseRef.current].holes.length - 1) endGame();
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
          <p className={styles.gameOverCopy}>Points over {holes.length} holes</p>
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
          Hole {holeIndex + 1}/{holes.length} · Par {hole.par}
        </div>
        <div className={styles.holeName}>{hole.name}</div>
        <div className={styles.strokes}>Strokes {strokes}</div>
        <button
          className={`${styles.shootToggle} ${shootMode ? styles.shootToggleActive : ""}`}
          type="button"
          aria-pressed={shootMode}
          onClick={toggleShootMode}
        >
          {shootMode ? "Cancel" : "Shoot"}
        </button>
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
  }, [best, gameOver, hole, holeIndex, holes.length, playing, score, setHud, shootMode, strokes]);

  useLayoutEffect(() => {
    if (playing || gameOver) return;
    setHud(
      <div className={styles.coursePicker}>
        <p className={styles.coursePickerTitle}>Choose a course</p>
        <div className={styles.courseRow}>
          {COURSES.map((entry, index) => {
            const unlocked = isUnlocked(entry);
            const entrySave = save.courses[entry.id];
            return (
              <button
                key={entry.id}
                className={`${styles.courseCard} ${index === courseIndex ? styles.courseCardActive : ""}`}
                type="button"
                aria-pressed={index === courseIndex}
                onClick={() => pickCourse(index)}
              >
                <span className={styles.courseName}>{unlocked ? entry.name : `🔒 ${entry.name}`}</span>
                <span className={styles.courseTagline}>{entry.tagline}</span>
                {unlocked ? (
                  <span className={styles.courseMeta}>
                    Best: {entrySave ? toScore(entrySave.best) : "—"} · Games: {entrySave?.completed ?? 0}
                  </span>
                ) : (
                  <span className={styles.courseMeta}>
                    Finish {entry.unlockAfter} full games to unlock ({totalCompleted}/{entry.unlockAfter})
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <button className={styles.coursePlay} type="button" onClick={handleStart}>
          Play {course.name}
        </button>
        <p className={styles.coursePickerHint}>Or click the blue button in the world to play</p>
      </div>
    );
    return () => setHud(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- handlers read refs, like the input effect above.
  }, [course, courseIndex, gameOver, playing, save, totalCompleted]);

  return (
    <>
      {phase === "start" ? <GameHud score={0} best={best} playing={false} prompt="Golf" /> : null}
      <SceneTheme theme={course.theme} />
      <GolfCamera phase={phase} hole={hole} turnRef={turn} ballRef={ball} resetRef={cameraReset} />
      <SolidBox args={[60, 0.2, 60]} color={course.theme.ground} position={[0, -0.2, 6]} castShadow={false} />
      <Course key={`${courseIndex}-${holeIndex}`} hole={hole} time={time} theme={course.theme} />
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

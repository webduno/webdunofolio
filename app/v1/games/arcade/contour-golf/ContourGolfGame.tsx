"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { Plane, Raycaster, Vector2, Vector3, type PerspectiveCamera } from "three";
import type { OrbitControls as OrbitControlsImpl } from "three/examples/jsm/controls/OrbitControls.js";
import { clamp, keepBest, toScore } from "@/lib/v1/math/scalar.js";
import { readGameRecord, writeGameRecord } from "@/lib/v1/storage";
import { GameHud } from "@/components/v1/GameHud";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore, usePauseGate } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import { AimDots, BallMesh, SceneTheme, TeeMarker, TerrainMesh, type Aim } from "./TerrainActors";
import {
  HOLE_PARS,
  HOLE_SEEDS,
  TERRAINS,
  buildTerrain,
  heightAt,
  holeResult,
  stepBall,
  type Ball,
  type HeightField,
} from "./terrainField";
import styles from "./contour-golf.module.css";

const GAME_ID = "contour-golf";
const MAX_SPEED = 26;
const MAX_DRAG = 3.2;
const MIN_POWER = 0.04;
const MAX_EXTRA_STROKES = 4;
const HOLE_DELAY = 1.6;
const SINK_TIME = 0.5;
const GROUND = new Plane(new Vector3(0, 1, 0), 0);
const PLAY_PITCH = (62 * Math.PI) / 180;
const ORBIT_SPEED = 1.8;

type Phase = "start" | "play" | "over";

function teeBall(field: HeightField): Ball {
  return { x: field.tee.x, z: field.tee.z, vx: 0, vz: 0, moving: false, sunk: false };
}

function fieldFor(index: number, seedOffset: number): HeightField {
  return buildTerrain(TERRAINS[index], HOLE_SEEDS[index] + seedOffset, HOLE_PARS[index]);
}

function playDistance(field: HeightField, aspect: number, fov: number) {
  const { def } = field;
  const center = new Vector3(field.tee.x, 0, field.tee.z);
  const back = new Vector3(0, Math.sin(PLAY_PITCH), -Math.cos(PLAY_PITCH));
  const forward = back.clone().negate();
  const right = new Vector3().crossVectors(forward, new Vector3(0, 1, 0)).normalize();
  const up = new Vector3().crossVectors(right, forward);
  const halfAngle = (fov * Math.PI) / 360;
  const topAngle = Math.atan(Math.tan(halfAngle) * 0.6);
  const bottomAngle = Math.atan(Math.tan(halfAngle) * 0.9);
  const tanX = Math.tan(halfAngle) * 0.88 * aspect;
  const corners = [
    new Vector3(def.cx - def.w / 2 - 0.6, 0, def.cz - def.d / 2 - 0.6),
    new Vector3(def.cx + def.w / 2 + 0.6, 0, def.cz - def.d / 2 - 0.6),
    new Vector3(def.cx - def.w / 2 - 0.6, 0, def.cz + def.d / 2 + 0.6),
    new Vector3(def.cx + def.w / 2 + 0.6, 0, def.cz + def.d / 2 + 0.6),
  ];
  const offset = new Vector3();
  let distance = 4;
  for (; distance < 260; distance += 0.25) {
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

// Keeps the OrbitControls target on the ball while framing the hole once per load.
function GolfCamera({
  phase,
  field,
  turnRef,
  ballRef,
  resetRef,
}: {
  phase: Phase;
  field: HeightField;
  turnRef: React.RefObject<number>;
  ballRef: React.RefObject<Ball>;
  resetRef: React.RefObject<number>;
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
      const distance = playDistance(field, aspect, fov);
      const back = new Vector3(0, Math.sin(PLAY_PITCH), -Math.cos(PLAY_PITCH));
      const ty = heightAt(field, ballState.x, ballState.z);
      controls.target.set(ballState.x, ty, ballState.z);
      camera.position.set(ballState.x, ty, ballState.z).addScaledVector(back, distance);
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
    const ty = heightAt(field, ballState.x, ballState.z);
    delta.current.subVectors(new Vector3(ballState.x, ty, ballState.z), lastTarget.current);
    if (delta.current.lengthSq() > 0) {
      controls.target.add(delta.current);
      camera.position.add(delta.current);
      lastTarget.current.copy(controls.target);
    }
  });

  return null;
}

export function ContourGolfGame() {
  const { pausedRef, playSoundEffect, setOrbitLocked, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const getThree = useThree((state) => state.get);

  const [holeIndex, setHoleIndex] = useState(0);
  const [strokes, setStrokes] = useState(0);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(() => readGameRecord(GAME_ID)?.best || 0);
  const [playing, setPlaying] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const [shootMode, setShootMode] = useState(false);
  const [seedOffset, setSeedOffset] = useState(0);

  usePauseGate(playing);

  const field = useMemo(() => fieldFor(holeIndex, seedOffset), [holeIndex, seedOffset]);

  const ball = useRef<Ball>(teeBall(field));
  const shotFrom = useRef({ x: field.tee.x, z: field.tee.z });
  const aim = useRef<Aim>({ active: false, dirX: 0, dirZ: 1, power: 0 });
  const dragStart = useRef<{ x: number; z: number } | null>(null);
  const turn = useRef(0);
  const cameraReset = useRef(0);
  const shootModeRef = useRef(false);
  const playingRef = useRef(false);
  const strokesRef = useRef(0);
  const scoreRef = useRef(0);
  const holeRef = useRef(0);
  const holeTimer = useRef(0);
  const sinkTimer = useRef(0);
  const seedOffsetRef = useRef(0);
  const fieldRef = useRef<HeightField>(field);

  const phase: Phase = gameOver ? "over" : playing ? "play" : "start";

  const loadHole = (index: number) => {
    const nextField = fieldFor(index, seedOffsetRef.current);
    fieldRef.current = nextField;
    holeRef.current = index;
    setHoleIndex(index);
    ball.current = teeBall(nextField);
    shotFrom.current = { x: nextField.tee.x, z: nextField.tee.z };
    strokesRef.current = 0;
    setStrokes(0);
    holeTimer.current = 0;
    sinkTimer.current = 0;
    cameraReset.current += 1;
    aim.current = { active: false, dirX: 0, dirZ: 1, power: 0 };
    dragStart.current = null;
    shootModeRef.current = false;
    setShootMode(false);
    setOrbitLocked(false);
  };

  const startGame = () => {
    scoreRef.current = 0;
    setScore(0);
    setGameOver(false);
    playingRef.current = true;
    setPlaying(true);
    loadHole(0);
    showSnackbar("Shoot mode: drag back to aim, release to putt. Hills bend every roll.", 3200);
  };

  const endGame = () => {
    playingRef.current = false;
    shootModeRef.current = false;
    setOrbitLocked(false);
    setShootMode(false);
    const finalScore = scoreRef.current;
    const nextBest = keepBest(readGameRecord(GAME_ID)?.best || 0, finalScore);
    writeGameRecord(GAME_ID, { best: nextBest, progress: TERRAINS.length });
    setBest(nextBest);
    setPlaying(false);
    setGameOver(true);
    playSoundEffect("/v1/sfx/short/cheer.mp3", 0.6);
    showSnackbar(`Course complete. ${toScore(finalScore)} points`);
  };

  const finishHole = (sunk: boolean) => {
    const result = holeResult(strokesRef.current, fieldRef.current.par);
    const points = sunk ? result.points : 0;
    scoreRef.current += points;
    setScore(scoreRef.current);
    holeTimer.current = HOLE_DELAY;
    showSnackbar(sunk ? `${result.label} +${points}` : "Out of strokes. +0", 1500);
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

  const handleStart = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    if (playingRef.current) {
      playSoundEffect("/v1/sfx/short/badbip.wav");
      showSnackbar("Game is already in progress!");
      return;
    }
    startGame();
  };

  const newTerrain = () => {
    seedOffsetRef.current += 1000;
    setSeedOffset(seedOffsetRef.current);
    startGame();
  };

  useLayoutEffect(() => {
    const raycaster = new Raycaster();
    const pointer = new Vector2();
    const hit = new Vector3();

    const groundPoint = (event: PointerEvent) => {
      const { camera, gl } = getThree();
      const rect = gl.domElement.getBoundingClientRect();
      pointer.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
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

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const current = fieldRef.current;
    const state = ball.current;

    if (playingRef.current && !pausedRef.current) {
      if (holeTimer.current > 0) {
        holeTimer.current -= dt;
        if (holeTimer.current <= 0) {
          if (holeRef.current >= TERRAINS.length - 1) endGame();
          else loadHole(holeRef.current + 1);
        }
      } else if (state.sunk && sinkTimer.current > 0) {
        sinkTimer.current -= dt;
        if (sinkTimer.current <= 0) finishHole(true);
      } else if (state.moving) {
        const outcome = stepBall(current, state, dt);
        if (outcome === "splash") {
          ball.current = {
            x: shotFrom.current.x,
            z: shotFrom.current.z,
            vx: 0,
            vz: 0,
            moving: false,
            sunk: false,
          };
          strokesRef.current += 1;
          setStrokes(strokesRef.current);
          playSoundEffect("/v1/sfx/short/badbip.wav", 0.5);
          showSnackbar("Splash! +1 stroke");
          if (strokesRef.current >= current.par + MAX_EXTRA_STROKES) finishHole(false);
        } else if (outcome === "sunk") {
          sinkTimer.current = SINK_TIME;
        } else if (outcome === "rest") {
          if (strokesRef.current >= current.par + MAX_EXTRA_STROKES) finishHole(false);
        }
      }
    }
  });

  useLayoutEffect(() => {
    if (gameOver) {
      setHud(
        <div
          className={styles.gameOver}
          style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}
        >
          <p className={styles.gameOverTitle}>Course complete</p>
          <p className={styles.gameOverCopy}>Points over {TERRAINS.length} holes</p>
          <p className={styles.gameOverScore}>{toScore(score)}</p>
          {best > 0 && <p className={styles.gameOverBest}>{toScore(best)}</p>}
          <button className={styles.restart} type="button" onClick={startGame}>
            Restart
          </button>
          <button className={styles.restartAlt} type="button" onClick={newTerrain}>
            New terrain
          </button>
        </div>,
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
          Hole {holeIndex + 1}/{TERRAINS.length} · Par {field.par}
        </div>
        <div className={styles.holeName}>{field.def.name}</div>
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
      </div>,
    );
    return () => setHud(null);
  }, [best, field, gameOver, holeIndex, playing, score, setHud, shootMode, strokes]);

  return (
    <>
      {phase === "start" ? <GameHud score={0} best={best} playing={false} prompt="Contour Golf" /> : null}
      <SceneTheme field={field} />
      <GolfCamera phase={phase} field={field} turnRef={turn} ballRef={ball} resetRef={cameraReset} />
      <SolidBox
        args={[180, 0.2, 180]}
        color={field.def.ground}
        position={[field.def.cx, -4.2, field.def.cz + 2]}
        castShadow={false}
      />
      <TerrainMesh key={`${holeIndex}-${seedOffset}`} field={field} />
      <TeeMarker field={field} />
      <BallMesh ball={ball} field={field} />
      <AimDots ball={ball} aim={aim} field={field} />
      {phase === "start" && (
        <>
          <SolidBox
            args={[1.4, 0.28, 0.7]}
            color="#0099ff"
            position={[-2.8, heightAt(field, -2.8, 0.6) + 0.15, 0.6]}
            onClick={handleStart}
          />
          <Text
            color="#123"
            fontSize={0.24}
            position={[-2.8, heightAt(field, -2.8, 0.6) + 0.55, 0.6]}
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

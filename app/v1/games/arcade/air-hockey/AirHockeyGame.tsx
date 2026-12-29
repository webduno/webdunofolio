"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { Plane, Vector2, Vector3, type Mesh, type PerspectiveCamera } from "three";
import { clamp, keepBest, randRange, toScore } from "@/lib/v1/math/scalar.js";
import { GameHud } from "@/components/v1/GameHud";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore, usePauseGate } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import { useKeyboardControls } from "@/components/v1/useKeyboardControls";
import styles from "./air-hockey.module.css";

const TABLE = { halfW: 2.1, halfL: 3.3 };
const GOAL_HALF = 0.75;
const PUCK = { size: 0.36, h: 0.12, r: 0.18, maxSpeed: 9, serveSpeed: 2.4, friction: 0.2 };
const MALLET = { size: 0.56, h: 0.24, r: 0.28, keySpeed: 5, maxSpeed: 12 };
const WALL_BOUNCE = 0.92;
const HIT_BOUNCE = 1.9;
const PLAYER_HOME_Z = TABLE.halfL - 0.7;
const RIVAL_HOME_Z = -TABLE.halfL + 0.7;
const RIVAL_GOALS_TO_LOSE = 3;
const SERVE_PAUSE = 0.8;
const SUBSTEPS = 3;
const FINGER_OFFSET = 0.45;
const MALLET_MIN_X = -TABLE.halfW + MALLET.r;
const MALLET_MAX_X = TABLE.halfW - MALLET.r;
const PLAY_PLANE = new Plane(new Vector3(0, 1, 0), -MALLET.h * 0.5);
const pointerHit = new Vector3();

type Body = { x: number; z: number; vx: number; vz: number };
type Phase = "start" | "play" | "over";
type Scorer = "player" | "rival";
type Mode = "normal" | "easy" | "versus";
type View = {
  position: [number, number, number];
  look: [number, number, number];
  fov: number;
};

const VIEWS: Record<Phase, { desktop: View; mobile: View }> = {
  start: {
    desktop: { position: [0, 3.2, 7.8], look: [0, 0, 2.4], fov: 54 },
    mobile: { position: [0, 4.4, 11.5], look: [0, 0, 1.8], fov: 64 },
  },
  play: {
    desktop: { position: [0, 7.2, 5.2], look: [0, 0, 0.4], fov: 50 },
    mobile: { position: [0, 11, 3.6], look: [0, 0, 0.2], fov: 62 },
  },
  over: {
    desktop: { position: [4.2, 3.6, -6.2], look: [0, 0, -0.8], fov: 52 },
    mobile: { position: [3, 7.6, -9.4], look: [0, 0, -0.6], fov: 62 },
  },
};

function isMobilePlay() {
  return window.matchMedia("(max-width: 768px)").matches;
}

function body(z: number): Body {
  return { x: 0, z, vx: 0, vz: 0 };
}

function moveToward(mallet: Body, x: number, z: number, maxSpeed: number, dt: number) {
  const dx = x - mallet.x;
  const dz = z - mallet.z;
  const dist = Math.hypot(dx, dz);
  const reach = maxSpeed * dt;
  const t = dist > reach ? reach / dist : 1;
  mallet.vx = dt > 0 ? (dx * t) / dt : 0;
  mallet.vz = dt > 0 ? (dz * t) / dt : 0;
  mallet.x += dx * t;
  mallet.z += dz * t;
}

function hitMallet(puck: Body, mallet: Body) {
  const dx = puck.x - mallet.x;
  const dz = puck.z - mallet.z;
  const dist = Math.hypot(dx, dz);
  const reach = PUCK.r + MALLET.r;
  if (dist >= reach || dist === 0) return;

  const nx = dx / dist;
  const nz = dz / dist;
  puck.x = mallet.x + nx * reach;
  puck.z = mallet.z + nz * reach;

  const along = (puck.vx - mallet.vx) * nx + (puck.vz - mallet.vz) * nz;
  if (along >= 0) return;
  puck.vx -= HIT_BOUNCE * along * nx;
  puck.vz -= HIT_BOUNCE * along * nz;
}

function capSpeed(puck: Body) {
  const speed = Math.hypot(puck.vx, puck.vz);
  if (speed <= PUCK.maxSpeed) return;
  puck.vx *= PUCK.maxSpeed / speed;
  puck.vz *= PUCK.maxSpeed / speed;
}

function stepPuck(puck: Body, dt: number): Scorer | null {
  puck.x += puck.vx * dt;
  puck.z += puck.vz * dt;

  if (puck.x - PUCK.r < -TABLE.halfW) {
    puck.x = -TABLE.halfW + PUCK.r;
    puck.vx = Math.abs(puck.vx) * WALL_BOUNCE;
  }
  if (puck.x + PUCK.r > TABLE.halfW) {
    puck.x = TABLE.halfW - PUCK.r;
    puck.vx = -Math.abs(puck.vx) * WALL_BOUNCE;
  }

  const inMouth = Math.abs(puck.x) < GOAL_HALF;
  if (puck.z - PUCK.r < -TABLE.halfL) {
    if (inMouth) return puck.z < -TABLE.halfL - PUCK.r ? "player" : null;
    puck.z = -TABLE.halfL + PUCK.r;
    puck.vz = Math.abs(puck.vz) * WALL_BOUNCE;
  }
  if (puck.z + PUCK.r > TABLE.halfL) {
    if (inMouth) return puck.z > TABLE.halfL + PUCK.r ? "rival" : null;
    puck.z = TABLE.halfL - PUCK.r;
    puck.vz = -Math.abs(puck.vz) * WALL_BOUNCE;
  }
  return null;
}

function rivalAim(puck: Body, rival: Body) {
  if (puck.z < 0.3 && puck.vz > -1.5) {
    // Get behind the puck first so the rival does not push it into its own goal.
    if (rival.z > puck.z - 0.1) {
      return { x: puck.x + (rival.x >= puck.x ? 0.6 : -0.6), z: puck.z - 0.5 };
    }
    return { x: puck.x, z: puck.z + 0.3 };
  }
  if (puck.vz < 0) return { x: clamp(puck.x, -GOAL_HALF, GOAL_HALF), z: RIVAL_HOME_Z };
  return { x: puck.x * 0.3, z: RIVAL_HOME_Z };
}

function AirHockeyCamera({ phase }: { phase: Phase }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const look = useRef(new Vector3(...VIEWS.start.desktop.look));

  // R3F cameras are updated in place inside useFrame.
  // eslint-disable-next-line react-hooks/immutability
  useFrame(() => {
    const view = VIEWS[phase][isMobilePlay() ? "mobile" : "desktop"];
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

export function AirHockeyGame() {
  const { paused, pausedRef, togglePaused, playSoundEffect, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const keys = useKeyboardControls();
  const { camera, gl, raycaster } = useThree();
  const puckMesh = useRef<Mesh>(null);
  const playerMesh = useRef<Mesh>(null);
  const rivalMesh = useRef<Mesh>(null);
  const puck = useRef<Body>(body(0));
  const player = useRef<Body>(body(PLAYER_HOME_Z));
  const rival = useRef<Body>(body(RIVAL_HOME_Z));
  const playerTarget = useRef<{ x: number; z: number } | null>(null);
  const rivalTarget = useRef<{ x: number; z: number } | null>(null);
  const lastPointer = useRef({ x: 0, y: 0 });
  const p2Keys = useRef({ up: false, down: false, left: false, right: false });
  const activePointers = useRef(new Map<number, Scorer>());
  const fingerOffset = useRef(0);
  const serveTimer = useRef(0);
  const serveDirection = useRef(1);
  const scoreRef = useRef(0);
  const rivalGoalsRef = useRef(0);
  const playingRef = useRef(false);
  const modeRef = useRef<Mode>("normal");
  const goalsToWinRef = useRef(RIVAL_GOALS_TO_LOSE);
  const [mode, setMode] = useState<Mode>("normal");
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [rivalGoals, setRivalGoals] = useState(0);
  const [playing, setPlaying] = useState(false);
  usePauseGate(playing);
  const [gameOver, setGameOver] = useState(false);
  const [winner, setWinner] = useState<Scorer | null>(null);
  const phase: Phase = gameOver ? "over" : playing ? "play" : "start";

  // Esc is handled by MiniGameStage; P toggles pause too, but only while a
  // game is running (usePauseGate arms the gate on `playing`).
  useEffect(() => {
    if (!playing) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "KeyP") return;
      event.preventDefault();
      togglePaused();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [playing, togglePaused]);

  const handleStart = (next: Mode = mode) => {
    if (playing) {
      playSoundEffect("/v1/sfx/short/badbip.wav");
      showSnackbar("Game is already in progress!");
      return;
    }
    startGame(next);
  };

  const resetPuck = (direction: number) => {
    puck.current = body(0);
    serveTimer.current = SERVE_PAUSE;
    serveDirection.current = direction;
  };

  const startGame = (next: Mode = mode) => {
    modeRef.current = next;
    setMode(next);
    goalsToWinRef.current = next === "easy" ? 3 : next === "versus" ? 5 : RIVAL_GOALS_TO_LOSE;
    player.current = body(PLAYER_HOME_Z);
    rival.current = body(RIVAL_HOME_Z);
    resetPuck(1);
    playerTarget.current = null;
    rivalTarget.current = null;
    fingerOffset.current = isMobilePlay() ? FINGER_OFFSET : 0;
    scoreRef.current = 0;
    rivalGoalsRef.current = 0;
    playingRef.current = true;
    setScore(0);
    setRivalGoals(0);
    setWinner(null);
    setGameOver(false);
    setPlaying(true);
  };

  const endGame = (who: Scorer) => {
    playingRef.current = false;
    if (modeRef.current !== "versus") {
      setBest((current) => keepBest(current, scoreRef.current));
    }
    setWinner(who);
    setPlaying(false);
    setGameOver(true);
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar(modeRef.current === "versus" ? (who === "player" ? "Player 1 wins" : "Player 2 wins") : "Rival wins");
  };

  const scoreGoal = (scorer: Scorer) => {
    const limit = goalsToWinRef.current;
    if (scorer === "player") {
      scoreRef.current += 1;
      setScore(scoreRef.current);
      if (scoreRef.current >= limit) {
        endGame("player");
        return;
      }
      showSnackbar(modeRef.current === "versus" ? "Player 1 scores" : "Goal");
      resetPuck(-1);
      return;
    }

    rivalGoalsRef.current += 1;
    setRivalGoals(rivalGoalsRef.current);
    if (rivalGoalsRef.current >= limit) {
      endGame("rival");
      return;
    }
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar(modeRef.current === "versus" ? "Player 2 scores" : "Rival scores");
    resetPuck(1);
  };

  useFrame((state, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const puckBox = puckMesh.current;
    const playerBox = playerMesh.current;
    const rivalBox = rivalMesh.current;
    if (!puckBox || !playerBox || !rivalBox) return;

    if (playingRef.current && !pausedRef.current) {
      // Solo/Normal & Easy: Player 1 follows the mouse pointer (single pointer).
      if (modeRef.current !== "versus") {
        const { pointer } = state;
        if (pointer.x !== lastPointer.current.x || pointer.y !== lastPointer.current.y) {
          lastPointer.current.x = pointer.x;
          lastPointer.current.y = pointer.y;
          raycaster.setFromCamera(pointer, camera);
          if (raycaster.ray.intersectPlane(PLAY_PLANE, pointerHit)) {
            playerTarget.current = { x: pointerHit.x, z: pointerHit.z - fingerOffset.current };
          }
        }
      }

      const me = player.current;
      const axisX = (keys.moveRight ? 1 : 0) - (keys.moveLeft ? 1 : 0);
      const axisZ = (keys.moveBackward ? 1 : 0) - (keys.moveForward ? 1 : 0);
      let targetX = me.x;
      let targetZ = me.z;
      if (axisX || axisZ) {
        playerTarget.current = null;
        targetX = me.x + axisX * MALLET.keySpeed * dt;
        targetZ = me.z + axisZ * MALLET.keySpeed * dt;
      } else if (playerTarget.current) {
        targetX = playerTarget.current.x;
        targetZ = playerTarget.current.z;
      }
      moveToward(
        me,
        clamp(targetX, MALLET_MIN_X, MALLET_MAX_X),
        clamp(targetZ, 0, TABLE.halfL - MALLET.r),
        MALLET.maxSpeed,
        dt
      );

      const them = rival.current;
      if (modeRef.current === "versus") {
        const up = p2Keys.current.up;
        const down = p2Keys.current.down;
        const left = p2Keys.current.left;
        const right = p2Keys.current.right;
        let tx = them.x;
        let tz = them.z;
        if (up || down || left || right) {
          rivalTarget.current = null;
          tx = them.x + ((right ? 1 : 0) - (left ? 1 : 0)) * MALLET.keySpeed * dt;
          tz = them.z + ((down ? 1 : 0) - (up ? 1 : 0)) * MALLET.keySpeed * dt;
        } else if (rivalTarget.current) {
          tx = rivalTarget.current.x;
          tz = rivalTarget.current.z;
        }
        moveToward(
          them,
          clamp(tx, MALLET_MIN_X, MALLET_MAX_X),
          clamp(tz, -TABLE.halfL + MALLET.r, 0),
          MALLET.maxSpeed,
          dt
        );
      } else {
        const aim =
          serveTimer.current > 0 ? { x: 0, z: RIVAL_HOME_Z } : rivalAim(puck.current, them);
        const rivalSpeed =
          modeRef.current === "easy" ? 1.9 : 3 + Math.min(3, scoreRef.current * 0.4);
        moveToward(
          them,
          clamp(aim.x, MALLET_MIN_X, MALLET_MAX_X),
          clamp(aim.z, -TABLE.halfL + MALLET.r, 0),
          rivalSpeed,
          dt
        );
      }

      const disc = puck.current;
      if (serveTimer.current > 0) {
        serveTimer.current -= dt;
        if (serveTimer.current <= 0) {
          disc.vx = randRange(-1, 1);
          disc.vz = serveDirection.current * PUCK.serveSpeed;
        }
      } else {
        const subDt = dt / SUBSTEPS;
        for (let i = 0; i < SUBSTEPS; i += 1) {
          const scorer = stepPuck(disc, subDt);
          if (scorer) {
            scoreGoal(scorer);
            break;
          }
          hitMallet(disc, me);
          hitMallet(disc, them);
          capSpeed(disc);
        }
        const keep = Math.exp(-PUCK.friction * dt);
        puck.current.vx *= keep;
        puck.current.vz *= keep;
      }
    }

    puckBox.position.set(puck.current.x, PUCK.h * 0.5, puck.current.z);
    playerBox.position.set(player.current.x, MALLET.h * 0.5, player.current.z);
    rivalBox.position.set(rival.current.x, MALLET.h * 0.5, rival.current.z);
  });

  // 2-player keyboard: Player 2 uses IJKL (separate from WASD/arrows).
  useEffect(() => {
    if (mode !== "versus" || !playing) return;
    const onKey = (event: KeyboardEvent, pressed: boolean) => {
      if (event.code === "KeyI") p2Keys.current.up = pressed;
      if (event.code === "KeyK") p2Keys.current.down = pressed;
      if (event.code === "KeyJ") p2Keys.current.left = pressed;
      if (event.code === "KeyL") p2Keys.current.right = pressed;
    };
    const onDown = (event: KeyboardEvent) => onKey(event, true);
    const onUp = (event: KeyboardEvent) => onKey(event, false);
    const onBlur = () => {
      p2Keys.current = { up: false, down: false, left: false, right: false };
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
      onBlur();
    };
  }, [mode, playing]);

  // 2-player touch/mouse: each pointer claims the half it touches first.
  useEffect(() => {
    if (mode !== "versus" || !playing) return;
    const el = gl.domElement;
    const ndc = new Vector2();
    const toTable = (event: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      ndc.set(
        ((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
        -(((event.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1)
      );
      raycaster.setFromCamera(ndc, camera);
      return raycaster.ray.intersectPlane(PLAY_PLANE, pointerHit)
        ? { x: pointerHit.x, z: pointerHit.z - fingerOffset.current }
        : null;
    };
    const onDown = (event: PointerEvent) => {
      const hit = toTable(event);
      if (!hit) return;
      const who: Scorer = hit.z < 0 ? "rival" : "player";
      activePointers.current.set(event.pointerId, who);
      if (who === "player") playerTarget.current = hit;
      if (who === "rival") rivalTarget.current = hit;
    };
    const onMove = (event: PointerEvent) => {
      const who = activePointers.current.get(event.pointerId);
      if (!who) return;
      const hit = toTable(event);
      if (!hit) return;
      if (who === "player") playerTarget.current = hit;
      if (who === "rival") rivalTarget.current = hit;
    };
    const onUp = (event: PointerEvent) => {
      activePointers.current.delete(event.pointerId);
    };
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      activePointers.current.clear();
    };
  }, [camera, gl, mode, playing, raycaster]);

  useLayoutEffect(() => {
    if (gameOver) {
      const limit = goalsToWinRef.current;
      setHud(
        <div
          className={styles.gameOver}
          style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}
        >
          <p className={styles.gameOverTitle}>Game over</p>
          <p className={styles.gameOverCopy}>
            {mode === "versus"
              ? winner === "player"
                ? "Player 1 wins"
                : "Player 2 wins"
              : winner === "player"
                ? "You win"
                : `Rival scored ${limit}`}
          </p>
          <p className={styles.gameOverScore}>
            {toScore(score)} — {toScore(rivalGoals)}
          </p>
          {mode !== "versus" && best > 0 && (
            <p className={styles.gameOverBest}>{toScore(best)}</p>
          )}
          <button className={styles.restart} type="button" onClick={() => startGame(mode)}>
            Restart
          </button>
        </div>
      );
      return () => setHud(null);
    }

    if (!playing) return;

    const limit = goalsToWinRef.current;
    setHud(
      <div className="game-hud">
        <div className="game-hud-score">{toScore(score)}</div>
        {mode !== "versus" && best > 0 && <div className="game-hud-best">{toScore(best)}</div>}
        <div className={mode === "versus" ? styles.rivalVersus : styles.rival}>
          {mode === "versus" ? `P2 ${rivalGoals} / ${limit}` : `Rival ${rivalGoals} / ${limit}`}
        </div>
        <button
          className={styles.pauseButton}
          type="button"
          aria-label={paused ? "Resume" : "Pause"}
          aria-pressed={paused}
          onClick={() => togglePaused()}
          onPointerDown={(event) => event.stopPropagation()}
        >
          {paused ? "▶" : "❚❚"} Pause
        </button>
      </div>
    );

    return () => setHud(null);
  }, [best, gameOver, mode, paused, playing, rivalGoals, score, setHud, togglePaused, winner]);

  const railLength = TABLE.halfL * 2 + 0.4;
  const endRail = TABLE.halfW + 0.2 - GOAL_HALF;
  const endRailX = GOAL_HALF + endRail * 0.5;

  return (
    <>
      {phase === "start" ? (
        <GameHud score={score} best={best} playing={playing} prompt="Play" />
      ) : null}
      <AirHockeyCamera phase={phase} />
      {phase === "play" && mode === "versus" && (
        <div className={styles.controlsHint}>
          P1 bottom: WASD / touch &nbsp;·&nbsp; P2 top: IJKL / touch
        </div>
      )}
      {phase === "start" && (
        <>
          <SolidBox
            args={[1.4, 0.28, 0.7]}
            color={mode === "normal" ? "#0099ff" : "#b9d9f2"}
            position={[-1.6, 0.2, TABLE.halfL + 0.9]}
            onClick={(event) => {
              event.stopPropagation();
              handleStart("normal");
            }}
          />
          <Text
            color="#123"
            fontSize={0.18}
            position={[-1.6, 0.75, TABLE.halfL + 0.9]}
            anchorX="center"
            onClick={(event) => {
              event.stopPropagation();
              handleStart("normal");
            }}
          >
            Normal
          </Text>
          <SolidBox
            args={[1.4, 0.28, 0.7]}
            color={mode === "easy" ? "#0099ff" : "#b9d9f2"}
            position={[0, 0.2, TABLE.halfL + 0.9]}
            onClick={(event) => {
              event.stopPropagation();
              handleStart("easy");
            }}
          />
          <Text
            color="#123"
            fontSize={0.18}
            position={[0, 0.75, TABLE.halfL + 0.9]}
            anchorX="center"
            onClick={(event) => {
              event.stopPropagation();
              handleStart("easy");
            }}
          >
            Easy
          </Text>
          <SolidBox
            args={[1.4, 0.28, 0.7]}
            color={mode === "versus" ? "#0099ff" : "#b9d9f2"}
            position={[1.6, 0.2, TABLE.halfL + 0.9]}
            onClick={(event) => {
              event.stopPropagation();
              handleStart("versus");
            }}
          />
          <Text
            color="#123"
            fontSize={0.18}
            position={[1.6, 0.75, TABLE.halfL + 0.9]}
            anchorX="center"
            onClick={(event) => {
              event.stopPropagation();
              handleStart("versus");
            }}
          >
            2P
          </Text>
        </>
      )}
      <SolidBox args={[TABLE.halfW * 2 + 0.4, 0.16, railLength]} color="#d9dde3" position={[0, -0.08, 0]} />
      <SolidBox args={[TABLE.halfW * 2, 0.02, 0.06]} color="#7ad7ff" position={[0, 0.01, 0]} />
      <SolidBox args={[0.2, 0.3, railLength]} color="#9aa3ad" position={[-TABLE.halfW - 0.1, 0.15, 0]} />
      <SolidBox args={[0.2, 0.3, railLength]} color="#9aa3ad" position={[TABLE.halfW + 0.1, 0.15, 0]} />
      {[-1, 1].map((side) => (
        <group key={side}>
          <SolidBox
            args={[endRail, 0.3, 0.2]}
            color="#9aa3ad"
            position={[-endRailX, 0.15, side * (TABLE.halfL + 0.1)]}
          />
          <SolidBox
            args={[endRail, 0.3, 0.2]}
            color="#9aa3ad"
            position={[endRailX, 0.15, side * (TABLE.halfL + 0.1)]}
          />
          <SolidBox
            args={[GOAL_HALF * 2, 0.02, 0.2]}
            color="#123"
            position={[0, 0.01, side * (TABLE.halfL + 0.1)]}
          />
        </group>
      ))}
      <SolidBox
        ref={puckMesh}
        args={[PUCK.size, PUCK.h, PUCK.size]}
        color="#00ff00"
        position={[0, PUCK.h * 0.5, 0]}
      />
      <SolidBox
        ref={playerMesh}
        args={[MALLET.size, MALLET.h, MALLET.size]}
        color="#ff9900"
        position={[0, MALLET.h * 0.5, PLAYER_HOME_Z]}
      />
      <SolidBox
        ref={rivalMesh}
        args={[MALLET.size, MALLET.h, MALLET.size]}
        color="#ff0000"
        position={[0, MALLET.h * 0.5, RIVAL_HOME_Z]}
      />
    </>
  );
}

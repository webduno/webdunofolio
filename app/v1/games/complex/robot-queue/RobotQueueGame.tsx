"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { Vector3, type Group, type PerspectiveCamera } from "three";
import { clamp, damp, keepBest, toScore } from "@/lib/v1/math/scalar.js";
import { GameHud } from "@/components/v1/GameHud";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore, usePauseGate } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import { Board, RobotBody, dirYaw, toWorld } from "./RobotQueueActors";
import {
  DX,
  DZ,
  collect,
  levelAt,
  nextHint,
  solved,
  step,
  type Cmd,
  type Crash,
  type Level,
  type Pose,
} from "./robotQueueLogic";
import styles from "./robot-queue.module.css";

const MAX_TRIES = 3;
const STEP_TIME = 0.34;
const JUMP_TIME = 0.5;
const SINK_TIME = 0.6;
const CLEAR_PAUSE = 0.8;
const FIRST_LEVEL = levelAt(0);

const CMD_INFO: Record<Cmd, { icon: string; label: string; key: string }> = {
  F: { icon: "↑", label: "Forward", key: "W" },
  L: { icon: "↶", label: "Left", key: "A" },
  R: { icon: "↷", label: "Right", key: "D" },
  J: { icon: "⤒", label: "Jump", key: "Space" },
};
const CMD_ORDER: Cmd[] = ["F", "L", "R", "J"];

type Phase = "start" | "play" | "over";
type Actions = {
  add: (cmd: Cmd) => void;
  removeAt: (index: number) => void;
  undo: () => void;
  clear: () => void;
  run: () => void;
  hint: () => void;
  start: () => void;
};
type Anim = {
  index: number;
  t: number;
  dur: number;
  from: Pose;
  to: Pose;
  cmd: Cmd;
  crash: Crash;
  sinking: boolean;
};
type View = {
  position: [number, number, number];
  look: [number, number, number];
  fov: number;
};

const VIEWS: Record<Phase, { desktop: View; mobile: View }> = {
  start: {
    desktop: { position: [1.6, 6.4, 8.6], look: [0, 0, 2.2], fov: 50 },
    mobile: { position: [1, 9.5, 11], look: [0, 0, 2.4], fov: 62 },
  },
  play: {
    desktop: { position: [0, 9.6, 4.6], look: [0, 0, 1], fov: 50 },
    mobile: { position: [0, 12.4, 4.4], look: [0, 0, 1.6], fov: 60 },
  },
  over: {
    desktop: { position: [6, 9, 8], look: [0, 0, 0], fov: 50 },
    mobile: { position: [8, 14, 11], look: [0, 0, 0], fov: 62 },
  },
};

function isMobilePlay() {
  return window.matchMedia("(max-width: 768px)").matches;
}

function turnBetween(from: number, to: number, k: number) {
  return from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;
}

function BoardCamera({ phase }: { phase: Phase }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const look = useRef(new Vector3(...VIEWS.start.desktop.look));

  // R3F cameras are updated in place inside useFrame.
  // eslint-disable-next-line react-hooks/immutability
  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const view = VIEWS[phase][isMobilePlay() ? "mobile" : "desktop"];
    // eslint-disable-next-line react-hooks/immutability
    camera.fov = damp(camera.fov, view.fov, 5, dt);
    // eslint-disable-next-line react-hooks/immutability
    camera.position.x = damp(camera.position.x, view.position[0], 5, dt);
    camera.position.y = damp(camera.position.y, view.position[1], 5, dt);
    camera.position.z = damp(camera.position.z, view.position[2], 5, dt);
    look.current.x = damp(look.current.x, view.look[0], 5, dt);
    look.current.y = damp(look.current.y, view.look[1], 5, dt);
    look.current.z = damp(look.current.z, view.look[2], 5, dt);
    camera.lookAt(look.current);
    camera.updateProjectionMatrix();
  });

  return null;
}

export function RobotQueueGame() {
  const { pausedRef, playSoundEffect, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const robotMesh = useRef<Group>(null);
  const levelRef = useRef<Level>(FIRST_LEVEL);
  const levelIndexRef = useRef(0);
  const queueRef = useRef<Cmd[]>([]);
  const poseRef = useRef<Pose>(FIRST_LEVEL.start);
  const maskRef = useRef(0);
  const animRef = useRef<Anim | null>(null);
  const clearTimer = useRef(0);
  const runningRef = useRef(false);
  const playingRef = useRef(false);
  const triesRef = useRef(MAX_TRIES);
  const scoreRef = useRef(0);
  const actions = useRef<Actions>({
    add: () => {},
    removeAt: () => {},
    undo: () => {},
    clear: () => {},
    run: () => {},
    hint: () => {},
    start: () => {},
  });
  const [level, setLevel] = useState<Level>(FIRST_LEVEL);
  const [levelIndex, setLevelIndex] = useState(0);
  const [queue, setQueue] = useState<Cmd[]>([]);
  const [collected, setCollected] = useState(0);
  const [activeSlot, setActiveSlot] = useState(-1);
  const [running, setRunning] = useState(false);
  const [tries, setTries] = useState(MAX_TRIES);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [playing, setPlaying] = useState(false);
  usePauseGate(playing);
  const [over, setOver] = useState(false);
  const phase: Phase = over ? "over" : playing ? "play" : "start";

  const setQueueBoth = (next: Cmd[]) => {
    queueRef.current = next;
    setQueue(next);
  };

  const resetRobot = () => {
    animRef.current = null;
    poseRef.current = levelRef.current.start;
    maskRef.current = 0;
    setCollected(0);
  };

  const stopRun = () => {
    animRef.current = null;
    runningRef.current = false;
    setRunning(false);
    setActiveSlot(-1);
  };

  const loadLevel = (index: number) => {
    const next = levelAt(index);
    levelRef.current = next;
    levelIndexRef.current = index;
    setLevel(next);
    setLevelIndex(index);
    setQueueBoth([]);
    resetRobot();
  };

  const startGame = () => {
    triesRef.current = MAX_TRIES;
    scoreRef.current = 0;
    clearTimer.current = 0;
    playingRef.current = true;
    stopRun();
    loadLevel(0);
    setTries(MAX_TRIES);
    setScore(0);
    setOver(false);
    setPlaying(true);
    playSoundEffect("/v1/sfx/short/start.mp3");
    showSnackbar("Queue commands, then press Run", 2400);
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

  const endGame = (reason: string) => {
    playingRef.current = false;
    stopRun();
    setBest((current) => keepBest(current, scoreRef.current));
    setPlaying(false);
    setOver(true);
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar(`${reason}. Out of tries`);
  };

  const failRun = (reason: string) => {
    stopRun();
    triesRef.current -= 1;
    setTries(triesRef.current);
    if (triesRef.current <= 0) {
      endGame(reason);
      return;
    }
    playSoundEffect("/v1/sfx/short/errorbip.mp3");
    showSnackbar(`${reason}. Tries left ${triesRef.current}`, 2400);
    resetRobot();
  };

  const clearLevel = () => {
    const current = levelRef.current;
    const points = 1 + Math.max(0, current.slots - queueRef.current.length);
    scoreRef.current += points;
    triesRef.current = Math.min(MAX_TRIES, triesRef.current + 1);
    setScore(scoreRef.current);
    setTries(triesRef.current);
    setActiveSlot(-1);
    animRef.current = null;
    clearTimer.current = CLEAR_PAUSE;
    playSoundEffect("/v1/sfx/short/cheer.mp3");
    showSnackbar(
      queueRef.current.length <= current.par ? `Perfect program +${points}` : `Level cleared +${points}`
    );
  };

  const finishProgram = () => {
    const current = levelRef.current;
    const pose = poseRef.current;
    if (solved(current, pose, maskRef.current)) {
      clearLevel();
      return;
    }
    const onGoal = pose.x === current.goal.x && pose.z === current.goal.z;
    failRun(onGoal ? "Batteries missing" : "Program ended off the green pad");
  };

  const beginStep = (index: number) => {
    const program = queueRef.current;
    if (index >= program.length) {
      finishProgram();
      return;
    }
    const cmd = program[index];
    const from = poseRef.current;
    const result = step(levelRef.current, from, cmd);
    animRef.current = {
      index,
      t: 0,
      dur: cmd === "J" ? JUMP_TIME : STEP_TIME,
      from,
      to: result.pose,
      cmd,
      crash: result.crash,
      sinking: false,
    };
    setActiveSlot(index);
  };

  const stepAnim = (dt: number) => {
    const anim = animRef.current;
    if (!anim) return;
    anim.t += dt;
    if (anim.sinking) {
      if (anim.t >= SINK_TIME) failRun("Fell into a pit");
      return;
    }
    if (anim.t < anim.dur) return;
    if (anim.crash === "wall") {
      failRun("Bumped into a block");
      return;
    }
    poseRef.current = anim.to;
    if (anim.crash === "pit") {
      anim.sinking = true;
      anim.t = 0;
      return;
    }
    const mask = collect(levelRef.current, anim.to, maskRef.current);
    if (mask !== maskRef.current) {
      maskRef.current = mask;
      setCollected(mask);
      playSoundEffect("/v1/sfx/short/coinss.mp3", 0.6);
    } else if (anim.cmd === "F" || anim.cmd === "J") {
      playSoundEffect("/v1/sfx/short/bop.mp3", 0.35);
    }
    beginStep(anim.index + 1);
  };

  const add = (cmd: Cmd) => {
    if (!playingRef.current || pausedRef.current || runningRef.current) return;
    if (queueRef.current.length >= levelRef.current.slots) {
      playSoundEffect("/v1/sfx/short/errorbip.mp3");
      showSnackbar("Queue is full");
      return;
    }
    setQueueBoth([...queueRef.current, cmd]);
    playSoundEffect("/v1/sfx/short/clicky.mp3", 0.4);
  };

  const removeAt = (index: number) => {
    if (!playingRef.current || pausedRef.current || runningRef.current) return;
    setQueueBoth(queueRef.current.filter((_, slot) => slot !== index));
  };

  const hint = () => {
    if (!playingRef.current || pausedRef.current || runningRef.current) return;
    const next = nextHint(levelRef.current, queueRef.current);
    if (!next) {
      playSoundEffect("/v1/sfx/short/errorbip.mp3");
      showSnackbar("Clear the queue and try again", 2400);
      return;
    }
    setQueueBoth([...queueRef.current, next]);
    playSoundEffect("/v1/sfx/short/clicky.mp3", 0.4);
    showSnackbar(`Hint: ${CMD_INFO[next].label}`, 2400);
  };

  const run = () => {
    if (!playingRef.current || pausedRef.current || runningRef.current) return;
    if (queueRef.current.length === 0) {
      playSoundEffect("/v1/sfx/short/errorbip.mp3");
      showSnackbar("Add commands first");
      return;
    }
    resetRobot();
    runningRef.current = true;
    setRunning(true);
    playSoundEffect("/v1/sfx/short/passbip.mp3", 0.6);
    beginStep(0);
  };

  useLayoutEffect(() => {
    actions.current = {
      add,
      removeAt,
      undo: () => removeAt(queueRef.current.length - 1),
      clear: () => {
        if (!playingRef.current || pausedRef.current || runningRef.current) return;
        setQueueBoth([]);
      },
      run,
      hint,
      start: startGame,
    };
  });

  useEffect(() => {
    const keyCmd: Record<string, Cmd> = {
      KeyW: "F",
      ArrowUp: "F",
      KeyA: "L",
      ArrowLeft: "L",
      KeyD: "R",
      ArrowRight: "R",
      Space: "J",
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.repeat || !playingRef.current || pausedRef.current) return;
      const cmd = keyCmd[event.code];
      if (cmd) {
        event.preventDefault();
        actions.current.add(cmd);
        return;
      }
      if (event.code === "Enter") {
        event.preventDefault();
        actions.current.run();
        return;
      }
      if (event.code === "Backspace") {
        event.preventDefault();
        actions.current.undo();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    if (playingRef.current && !pausedRef.current && clearTimer.current > 0) {
      clearTimer.current -= dt;
      if (clearTimer.current <= 0) {
        stopRun();
        loadLevel(levelIndexRef.current + 1);
      }
    } else if (playingRef.current && !pausedRef.current) {
      stepAnim(dt);
    }

    const mesh = robotMesh.current;
    if (!mesh) return;
    const current = levelRef.current;
    const anim = animRef.current;
    if (!anim) {
      const [x, z] = toWorld(current, poseRef.current.x, poseRef.current.z);
      mesh.position.set(x, 0, z);
      mesh.rotation.y = dirYaw(poseRef.current.dir);
      return;
    }

    const k = clamp(anim.t / anim.dur, 0, 1);
    const [fromX, fromZ] = toWorld(current, anim.from.x, anim.from.z);
    const [toX, toZ] = toWorld(current, anim.to.x, anim.to.z);
    mesh.rotation.y = turnBetween(dirYaw(anim.from.dir), dirYaw(anim.to.dir), k);
    if (anim.sinking) {
      const sink = clamp(anim.t / SINK_TIME, 0, 1);
      mesh.position.set(toX, -sink * 1.2, toZ);
      return;
    }
    if (anim.crash === "wall") {
      const nudge = Math.sin(k * Math.PI) * 0.3;
      mesh.position.set(fromX + DX[anim.from.dir] * nudge, 0, fromZ + DZ[anim.from.dir] * nudge);
      return;
    }
    const hop = anim.cmd === "J" ? Math.sin(k * Math.PI) * 0.7 : 0;
    mesh.position.set(fromX + (toX - fromX) * k, hop, fromZ + (toZ - fromZ) * k);
  });

  useLayoutEffect(() => {
    if (over) {
      setHud(
        <div
          className={styles.gameOver}
          style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}
        >
          <p className={styles.gameOverTitle}>Robot offline</p>
          <p className={styles.gameOverCopy}>Levels cleared {levelIndex}</p>
          <p className={styles.gameOverScore}>{toScore(score)}</p>
          {best > 0 && <p className={styles.gameOverBest}>{toScore(best)}</p>}
          <button className={styles.restart} type="button" onClick={() => actions.current.start()}>
            Restart
          </button>
        </div>
      );
      return () => setHud(null);
    }

    if (!playing) return;

    setHud(
      <div className={styles.hud}>
        <div className={styles.level}>
          Level {levelIndex + 1}: {level.name}
        </div>
        <div className={styles.info}>
          Tries {tries} · Par {level.par}
          {level.batteries.length > 0
            ? ` · Batteries ${level.batteries.filter((_, index) => collected & (1 << index)).length}/${level.batteries.length}`
            : ""}
        </div>
        {level.tip ? <div className={styles.tip}>{level.tip}</div> : null}
        <div className={styles.score}>{toScore(score)}</div>
        {best > 0 && <div className={styles.best}>{toScore(best)}</div>}
        <div className={styles.panel} onMouseDown={(event) => event.preventDefault()}>
          <div className={styles.queue}>
            {Array.from({ length: level.slots }, (_, index) => {
              const cmd = queue[index];
              const className = [
                styles.slot,
                cmd ? styles.slotFilled : "",
                index === activeSlot ? styles.slotActive : "",
              ].join(" ");
              return (
                <button
                  key={index}
                  className={className}
                  type="button"
                  disabled={!cmd || running}
                  onClick={() => actions.current.removeAt(index)}
                  aria-label={cmd ? `Remove ${CMD_INFO[cmd].label}` : "Empty slot"}
                >
                  {cmd ? CMD_INFO[cmd].icon : ""}
                </button>
              );
            })}
          </div>
          <div className={styles.controls}>
            {CMD_ORDER.map((cmd) => (
              <button
                key={cmd}
                className={styles.cmd}
                type="button"
                disabled={running}
                onClick={() => actions.current.add(cmd)}
              >
                <span className={styles.cmdIcon}>{CMD_INFO[cmd].icon}</span>
                <span className={styles.cmdLabel}>{CMD_INFO[cmd].label}</span>
                <span className={styles.cmdKey}>{CMD_INFO[cmd].key}</span>
              </button>
            ))}
            <button
              className={styles.edit}
              type="button"
              disabled={running}
              onClick={() => actions.current.undo()}
            >
              Undo
            </button>
            <button
              className={styles.edit}
              type="button"
              disabled={running}
              onClick={() => actions.current.clear()}
            >
              Clear
            </button>
            <button
              className={styles.run}
              type="button"
              disabled={running}
              onClick={() => actions.current.run()}
            >
              {running ? "Running" : "Run"}
            </button>
            <button
              className={styles.hint}
              type="button"
              disabled={running}
              onClick={() => actions.current.hint()}
            >
              Hint
            </button>
          </div>
        </div>
      </div>
    );

    return () => setHud(null);
  }, [activeSlot, best, collected, level, levelIndex, over, playing, queue, running, score, setHud, tries]);

  const [startX, startZ] = toWorld(level, level.start.x, level.start.z);
  const front = level.h * 0.5;

  return (
    <>
      {phase === "start" ? (
        <GameHud score={score} best={best} playing={playing} prompt="Queue" />
      ) : null}
      <BoardCamera phase={phase} />
      <Board key={levelIndex} level={level} collected={collected} />
      <RobotBody ref={robotMesh} position={[startX, 0, startZ]} yaw={dirYaw(level.start.dir)} />
      {phase === "start" && (
        <>
          <SolidBox
            args={[1.4, 0.28, 0.7]}
            color="#0099ff"
            position={[0, 0.2, front + 1]}
            onClick={handleStart}
          />
          <Text
            color="#0099ff"
            fontSize={0.26}
            position={[0, 0.08, front + 1.8]}
            rotation={[-Math.PI / 2, 0, 0]}
            anchorX="center"
            onClick={handleStart}
          >
            Click the BLUE Button to Play
          </Text>
          <Text
            color="#123"
            fontSize={0.17}
            maxWidth={5.4}
            textAlign="center"
            position={[0, 0.08, front + 2.5]}
            rotation={[-Math.PI / 2, 0, 0]}
            anchorX="center"
          >
            {"Queue moves, then press Run.\nEnd on the green pad with every battery. Jump crates and pits."}
          </Text>
        </>
      )}
    </>
  );
}

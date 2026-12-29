"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { Vector3, type Mesh, type PerspectiveCamera } from "three";
import { keepBest, toScore } from "@/lib/v1/math/scalar.js";
import { readGameRecord, writeGameRecord } from "@/lib/v1/storage";
import { unlockAchievements } from "@/lib/v1/achievements";
import { GameHud } from "@/components/v1/GameHud";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore, usePauseGate } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import { useKeyboardControls } from "@/components/v1/useKeyboardControls";
import styles from "./stack-tower.module.css";

const BASE = 2.4;
const LAYER_H = 0.3;
const SLIDE = 2.6;
const PERFECT = 0.08;
const GRAVITY = 9.8;
const MAX_PIECES = 8;
const PALETTE = ["#ff9900", "#ff0000", "#d9dde3", "#7ad7ff"];

type LevelConfig = {
  target: number;
  speed: number;
  slide: number;
  shrinkPerfect: number;
  wind: number;
  name: string;
};

const LEVELS: LevelConfig[] = [
  { target: 8, speed: 2.4, slide: 2.6, shrinkPerfect: 0, wind: 0, name: "Warm-up" },
  { target: 10, speed: 2.9, slide: 2.6, shrinkPerfect: 0, wind: 0, name: "Steady" },
  { target: 12, speed: 3.4, slide: 2.4, shrinkPerfect: 0, wind: 0.6, name: "Breeze" },
  { target: 14, speed: 3.9, slide: 2.4, shrinkPerfect: 0, wind: 0, name: "Quick hands" },
  { target: 16, speed: 4.4, slide: 2.2, shrinkPerfect: 0, wind: 0.9, name: "Gusts" },
  { target: 18, speed: 4.9, slide: 2.2, shrinkPerfect: 0.03, wind: 0, name: "Precision" },
  { target: 20, speed: 5.4, slide: 2.0, shrinkPerfect: 0.03, wind: 1.2, name: "Storm" },
  { target: 22, speed: 5.9, slide: 2.0, shrinkPerfect: 0.05, wind: 0, name: "Tightrope" },
  { target: 24, speed: 6.4, slide: 1.8, shrinkPerfect: 0.05, wind: 1.5, name: "Tempest" },
  { target: 26, speed: 6.9, slide: 1.8, shrinkPerfect: 0.07, wind: 1.8, name: "Skyline" },
];

function levelFor(target: number, speed: number, slide = SLIDE, shrinkPerfect = 0, wind = 0, name = ""): LevelConfig {
  return { target, speed, slide, shrinkPerfect, wind, name };
}

function endlessLevel(level: number): LevelConfig {
  const step = level - LEVELS.length;
  return levelFor(
    26 + step * 2,
    Math.min(9.5, 6.9 + step * 0.5),
    Math.max(1.5, 1.8 - step * 0.1),
    Math.min(0.12, 0.07 + step * 0.01),
    Math.min(2.6, 1.8 + step * 0.2),
    `Endless ${step + 1}`
  );
}

function configFor(level: number): LevelConfig {
  return level <= LEVELS.length ? LEVELS[level - 1] : endlessLevel(level);
}

const GAME_ID = "stack-tower";

type Block = { id: number; x: number; y: number; z: number; w: number; d: number; color: string };
type Mover = Block & { axis: "x" | "z"; dir: number };
type Phase = "start" | "play" | "over";
type View = {
  position: [number, number, number];
  look: [number, number, number];
  fov: number;
};

function isMobilePlay() {
  return window.matchMedia("(max-width: 768px)").matches;
}

function baseBlock(): Block {
  return { id: 0, x: 0, y: 0, z: 0, w: BASE, d: BASE, color: PALETTE[0] };
}

function nextMover(top: Block, id: number, slide: number = SLIDE): Mover {
  const axis = id % 2 === 1 ? "x" : "z";
  return {
    ...top,
    id,
    y: top.y + LAYER_H,
    x: axis === "x" ? top.x - slide : top.x,
    z: axis === "z" ? top.z - slide : top.z,
    color: PALETTE[id % PALETTE.length],
    axis,
    dir: 1,
  };
}

function cameraView(phase: Phase, topY: number, mobile: boolean): View {
  if (phase === "start") {
    return mobile
      ? { position: [3.4, 2.6, 10.5], look: [0, -0.7, 1.4], fov: 64 }
      : { position: [3, 1.6, 7.2], look: [0, -0.5, 1.4], fov: 54 };
  }

  if (phase === "play") {
    return mobile
      ? { position: [6.4, topY + 6, 6.4], look: [0, topY - 0.4, 0], fov: 62 }
      : { position: [4.6, topY + 4, 4.6], look: [0, topY - 0.4, 0], fov: 50 };
  }

  const span = Math.max(4, topY * 0.9) * (mobile ? 1.4 : 1);
  return {
    position: [span + 3, topY * 0.5 + 2.5, span + 3],
    look: [0, topY * 0.5, 0],
    fov: mobile ? 62 : 52,
  };
}

function StackCamera({ phase, topY }: { phase: Phase; topY: { current: number } }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const look = useRef(new Vector3(0, 0, 1));

  // R3F cameras are updated in place inside useFrame.
  // eslint-disable-next-line react-hooks/immutability
  useFrame(() => {
    const view = cameraView(phase, topY.current, isMobilePlay());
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

function FallingPiece({ piece }: { piece: Block }) {
  const mesh = useRef<Mesh>(null);
  const fallSpeed = useRef(0);

  useFrame((_, delta) => {
    const box = mesh.current;
    if (!box || box.position.y < piece.y - 30) return;
    const dt = Math.min(delta, 1 / 30);
    fallSpeed.current += GRAVITY * dt;
    box.position.y -= fallSpeed.current * dt;
    box.rotation.x += dt * 1.2;
  });

  return (
    <SolidBox
      ref={mesh}
      args={[piece.w, LAYER_H, piece.d]}
      color={piece.color}
      position={[piece.x, piece.y, piece.z]}
    />
  );
}

export function StackTowerGame() {
  const { pausedRef, playSoundEffect, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const keys = useKeyboardControls();
  const moverMesh = useRef<Mesh>(null);
  const stackRef = useRef<Block[]>([baseBlock()]);
  const moverRef = useRef<Mover | null>(null);
  const topY = useRef(0);
  const nextId = useRef(1);
  const queuedDrop = useRef(false);
  const jumpHeld = useRef(false);
  const scoreRef = useRef(0);
  const levelScoreRef = useRef(0);
  const levelRef = useRef(1);
  const playingRef = useRef(false);
  const [stack, setStack] = useState<Block[]>([baseBlock()]);
  const [mover, setMover] = useState<Mover | null>(null);
  const [pieces, setPieces] = useState<Block[]>([]);
  const [score, setScore] = useState(0);
  const [levelScore, setLevelScore] = useState(0);
  const [level, setLevel] = useState(1);
  const [best, setBest] = useState(0);
  const [bestLevel, setBestLevel] = useState(0);
  const [playing, setPlaying] = useState(false);
  usePauseGate(playing);
  const [gameOver, setGameOver] = useState(false);
  const [levelClear, setLevelClear] = useState(false);
  const phase: Phase = gameOver ? "over" : levelClear ? "start" : playing ? "play" : "start";
  const config = configFor(level);

  useEffect(() => {
    const record = readGameRecord(GAME_ID);
    if (!record) return;
    if (record.best) setBest(record.best);
    if (record.progress) setBestLevel(record.progress);
  }, []);

  const saveBest = (score: number, reachedLevel: number) => {
    const record = readGameRecord(GAME_ID);
    const nextBest = keepBest(record?.best || 0, score);
    const nextLevel = Math.max(record?.progress || 0, reachedLevel);
    writeGameRecord(GAME_ID, { best: nextBest, progress: nextLevel });
    setBest(nextBest);
    setBestLevel(nextLevel);
  };

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (!playingRef.current || pausedRef.current) return;
      if (!(event.target instanceof HTMLCanvasElement)) return;
      queuedDrop.current = true;
    };
    window.addEventListener("pointerdown", handlePointerDown);
    return () => window.removeEventListener("pointerdown", handlePointerDown);
  }, []);

  const handleStart = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    if (playing) {
      playSoundEffect("/v1/sfx/short/badbip.wav");
      showSnackbar("Game is already in progress!");
      return;
    }
    startGame();
  };

  const startLevel = (nextLevel: number, carryScore: number) => {
    const base = baseBlock();
    const first = nextMover(base, 1, configFor(nextLevel).slide);
    stackRef.current = [base];
    moverRef.current = first;
    topY.current = 0;
    nextId.current = 2;
    queuedDrop.current = false;
    levelScoreRef.current = 0;
    levelRef.current = nextLevel;
    scoreRef.current = carryScore;
    setStack([base]);
    setMover(first);
    setPieces([]);
    setLevelScore(0);
    setLevel(nextLevel);
    setScore(carryScore);
    setGameOver(false);
    setLevelClear(false);
    setPlaying(true);
    showSnackbar(`Level ${nextLevel}: ${configFor(nextLevel).name} — reach ${configFor(nextLevel).target}`, 1600);
  };

  const startGame = () => {
    playingRef.current = true;
    scoreRef.current = 0;
    startLevel(1, 0);
  };

  const endGame = (missed: Mover) => {
    playingRef.current = false;
    moverRef.current = null;
    setMover(null);
    setPieces((current) => [...current, missed].slice(-MAX_PIECES));
    saveBest(scoreRef.current, levelRef.current);
    setPlaying(false);
    setGameOver(true);
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar("Missed");
  };

  const dropBlock = () => {
    const moving = moverRef.current;
    const top = stackRef.current[stackRef.current.length - 1];
    if (!moving || !top) return;

    const cfg = configFor(levelRef.current);
    const along = moving.axis === "x" ? "x" : "z";
    const size = moving.axis === "x" ? "w" : "d";
    const offset = moving[along] - top[along];
    const overlap = top[size] - Math.abs(offset);
    if (overlap <= 0) {
      endGame(moving);
      return;
    }

    const placed: Block = { ...moving };
    if (Math.abs(offset) <= PERFECT) {
      unlockAchievements(["st-perfect"]);
      placed[along] = top[along];
      if (cfg.shrinkPerfect > 0) {
        placed[size] = Math.max(0.12, placed[size] - cfg.shrinkPerfect);
      }
      showSnackbar("Perfect", 700);
    } else {
      placed[along] = top[along] + offset * 0.5;
      placed[size] = overlap;
      const cut = Math.abs(offset);
      const cutPiece: Block = {
        ...moving,
        id: -moving.id,
        [along]: placed[along] + Math.sign(offset) * (overlap + cut) * 0.5,
        [size]: cut,
      };
      setPieces((current) => [...current, cutPiece].slice(-MAX_PIECES));
    }

    stackRef.current = [...stackRef.current, placed];
    topY.current = placed.y;
    scoreRef.current += 1;
    levelScoreRef.current += 1;
    setScore(scoreRef.current);
    setLevelScore(levelScoreRef.current);

    if (levelScoreRef.current >= cfg.target) {
      const clearedLevel = levelRef.current;
      const carried = scoreRef.current;
      playingRef.current = false;
      moverRef.current = null;
      setMover(null);
      setPlaying(false);
      setLevelClear(true);
      saveBest(carried, clearedLevel + 1);
      // Trophy shelf: level clears (level 1 is also the site-wide first step).
      const trophyIds = ["st-first-block", "site-first-step"];
      if (clearedLevel >= 5) trophyIds.push("st-level-5");
      if (clearedLevel >= 10) trophyIds.push("st-skyline", "site-decade");
      unlockAchievements(trophyIds);
      showSnackbar(`Level ${clearedLevel} clear!`, 1600);
      return;
    }

    const next = nextMover(placed, nextId.current++, cfg.slide);
    moverRef.current = next;
    setStack(stackRef.current);
    setMover(next);
    setScore(scoreRef.current);
  };

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    if (keys.jump && !jumpHeld.current && !pausedRef.current) queuedDrop.current = true;
    jumpHeld.current = keys.jump;

    if (!playingRef.current || pausedRef.current) return;
    if (queuedDrop.current) {
      queuedDrop.current = false;
      dropBlock();
      return;
    }

    const moving = moverRef.current;
    const top = stackRef.current[stackRef.current.length - 1];
    const box = moverMesh.current;
    if (!moving || !top || !box) return;

    const cfg = configFor(levelRef.current);
    const along = moving.axis === "x" ? "x" : "z";
    const speed = cfg.speed + Math.min(1.2, levelScoreRef.current * 0.04);
    moving[along] += moving.dir * speed * dt;
    if (cfg.wind > 0) {
      moving[along] += Math.sin(performance.now() / 700) * cfg.wind * dt;
    }
    if (moving[along] > top[along] + cfg.slide) moving.dir = -1;
    if (moving[along] < top[along] - cfg.slide) moving.dir = 1;
    box.position.set(moving.x, moving.y, moving.z);
  });

  useLayoutEffect(() => {
    if (levelClear) {
      const nextLevel = level + 1;
      const nextConfig = configFor(nextLevel);
      setHud(
        <div
          className={styles.gameOver}
          style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}
        >
          <p className={styles.gameOverTitle}>Level {level} clear!</p>
          <p className={styles.gameOverCopy}>Tower height {levelScore} — total {toScore(score)}</p>
          <p className={styles.gameOverScore}>
            Level {nextLevel}: {nextConfig.name}
          </p>
          <p className={styles.gameOverCopy}>
            Reach {nextConfig.target} · Speed {nextConfig.speed.toFixed(1)}
            {nextConfig.wind > 0 ? " · Windy" : ""}
            {nextConfig.shrinkPerfect > 0 ? " · Perfect shrinks" : ""}
          </p>
          <button
            className={styles.restart}
            type="button"
            onClick={() => {
              playingRef.current = true;
              startLevel(nextLevel, scoreRef.current);
            }}
          >
            Next level
          </button>
        </div>
      );
      return () => setHud(null);
    }

    if (!gameOver) return;

    setHud(
      <div
        className={styles.gameOver}
        style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}
      >
        <p className={styles.gameOverTitle}>Game over</p>
        <p className={styles.gameOverCopy}>
          Level {level} · {config.name} — reached {levelScore} / {config.target}
        </p>
        <p className={styles.gameOverScore}>{toScore(score)}</p>
        {best > 0 && <p className={styles.gameOverBest}>{toScore(best)}</p>}
        {bestLevel > 0 && (
          <p className={styles.gameOverCopy}>Best level {toScore(bestLevel)}</p>
        )}
        <button className={styles.restart} type="button" onClick={startGame}>
          Restart
        </button>
      </div>
    );
    return () => setHud(null);
  }, [best, bestLevel, config.name, config.target, gameOver, level, levelClear, levelScore, score, setHud]);

  return (
    <>
      {phase !== "over" && !levelClear ? (
        <GameHud score={score} best={best} playing={playing} prompt="Stack" />
      ) : null}
      {playing && (
        <div className={styles.levelHud}>
          <div>
            Level {level} · {config.name}
          </div>
          <div>
            {levelScore} / {config.target}
          </div>
        </div>
      )}
      <StackCamera phase={phase} topY={topY} />
      {phase === "start" && !playing && !levelClear && (
        <>
          <SolidBox
            args={[1.4, 0.28, 0.7]}
            color="#0099ff"
            position={[0, -1.3, 3]}
            onClick={handleStart}
          />
          <Text
            color="#123"
            fontSize={0.22}
            position={[0, -0.85, 3]}
            anchorX="center"
            onClick={handleStart}
          >
            Click the BLUE Button to Play
          </Text>
          <Text
            color="#456"
            fontSize={0.16}
            position={[0, -2.1, 3]}
            anchorX="center"
          >
            10 levels — reach the target height each time
          </Text>
        </>
      )}
      <SolidBox args={[BASE, 3, BASE]} color="#9aa3ad" position={[0, -LAYER_H * 0.5 - 1.5, 0]} />
      {stack.map((block) => (
        <SolidBox
          key={block.id}
          args={[block.w, LAYER_H, block.d]}
          color={block.color}
          position={[block.x, block.y, block.z]}
        />
      ))}
      {mover && (
        <SolidBox
          key={mover.id}
          ref={moverMesh}
          args={[mover.w, LAYER_H, mover.d]}
          color={mover.color}
          position={[mover.x, mover.y, mover.z]}
        />
      )}
      {pieces.map((piece) => (
        <FallingPiece key={piece.id} piece={piece} />
      ))}
    </>
  );
}

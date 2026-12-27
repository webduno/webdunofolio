"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { Vector3, type Mesh, type PerspectiveCamera } from "three";
import { keepBest, toScore } from "@/lib/v1/math/scalar.js";
import { GameHud } from "@/components/v1/GameHud";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import { useKeyboardControls } from "@/components/v1/useKeyboardControls";
import styles from "./stack-tower.module.css";

const BASE = 2.4;
const LAYER_H = 0.3;
const SLIDE = 2.6;
const PERFECT = 0.08;
const GRAVITY = 9.8;
const MAX_PIECES = 8;
const PALETTE = ["#ff9900", "#ff0000", "#00ff00", "#d9dde3"];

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

function nextMover(top: Block, id: number): Mover {
  const axis = id % 2 === 1 ? "x" : "z";
  return {
    ...top,
    id,
    y: top.y + LAYER_H,
    x: axis === "x" ? top.x - SLIDE : top.x,
    z: axis === "z" ? top.z - SLIDE : top.z,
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
  const { playSoundEffect, showSnackbar } = useGameCore();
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
  const playingRef = useRef(false);
  const [stack, setStack] = useState<Block[]>([baseBlock()]);
  const [mover, setMover] = useState<Mover | null>(null);
  const [pieces, setPieces] = useState<Block[]>([]);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const phase: Phase = gameOver ? "over" : playing ? "play" : "start";

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (!playingRef.current) return;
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

  const startGame = () => {
    const base = baseBlock();
    const first = nextMover(base, 1);
    stackRef.current = [base];
    moverRef.current = first;
    topY.current = 0;
    nextId.current = 2;
    queuedDrop.current = false;
    scoreRef.current = 0;
    playingRef.current = true;
    setStack([base]);
    setMover(first);
    setPieces([]);
    setScore(0);
    setGameOver(false);
    setPlaying(true);
    showSnackbar("Tap to drop");
  };

  const endGame = (missed: Mover) => {
    playingRef.current = false;
    moverRef.current = null;
    setMover(null);
    setPieces((current) => [...current, missed].slice(-MAX_PIECES));
    setBest((current) => keepBest(current, scoreRef.current));
    setPlaying(false);
    setGameOver(true);
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar("Missed");
  };

  const dropBlock = () => {
    const moving = moverRef.current;
    const top = stackRef.current[stackRef.current.length - 1];
    if (!moving || !top) return;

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
      placed[along] = top[along];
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
    const next = nextMover(placed, nextId.current++);
    moverRef.current = next;
    setStack(stackRef.current);
    setMover(next);
    setScore(scoreRef.current);
  };

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    if (keys.jump && !jumpHeld.current) queuedDrop.current = true;
    jumpHeld.current = keys.jump;

    if (!playingRef.current) return;
    if (queuedDrop.current) {
      queuedDrop.current = false;
      dropBlock();
      return;
    }

    const moving = moverRef.current;
    const top = stackRef.current[stackRef.current.length - 1];
    const box = moverMesh.current;
    if (!moving || !top || !box) return;

    const along = moving.axis === "x" ? "x" : "z";
    const speed = 2.4 + Math.min(3, scoreRef.current * 0.12);
    moving[along] += moving.dir * speed * dt;
    if (moving[along] > top[along] + SLIDE) moving.dir = -1;
    if (moving[along] < top[along] - SLIDE) moving.dir = 1;
    box.position.set(moving.x, moving.y, moving.z);
  });

  useLayoutEffect(() => {
    if (!gameOver) return;

    setHud(
      <div
        className={styles.gameOver}
        style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}
      >
        <p className={styles.gameOverTitle}>Game over</p>
        <p className={styles.gameOverCopy}>Missed the tower</p>
        <p className={styles.gameOverScore}>{toScore(score)}</p>
        {best > 0 && <p className={styles.gameOverBest}>{toScore(best)}</p>}
        <button className={styles.restart} type="button" onClick={startGame}>
          Restart
        </button>
      </div>
    );
    return () => setHud(null);
  }, [best, gameOver, score, setHud]);

  return (
    <>
      {phase !== "over" ? (
        <GameHud score={score} best={best} playing={playing} prompt="Stack" />
      ) : null}
      <StackCamera phase={phase} topY={topY} />
      {phase === "start" && (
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

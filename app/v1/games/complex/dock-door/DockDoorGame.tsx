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
import { DockDoor, LastBag, Pip } from "./DockDoorActors";
import styles from "./dock-door.module.css";

const ROOM = { minX: -3.5, maxX: 3.5, minZ: -2.9, maxZ: 3.1 };
const PLAYER = { w: 0.5, d: 0.5 };
const SPEED = 2.5;
const CODE = "stamp";
const SHIFT_SECONDS = 70;
const DOOR_OPEN = 0.9;
const DOOR = { x: 0, z: -2.55 };
const START = { x: 0, z: 2.1 };
const BAG_SPOTS = [
  { x: 2.3, z: 1.5 },
  { x: -1.7, z: 1.8 },
  { x: 2.15, z: -0.85 },
  { x: -0.15, z: -0.35 },
  { x: 2.45, z: 2.35 },
];
const START_CAMERA: [number, number, number] = [0, 6.2, 7.4];
const START_LOOK: [number, number, number] = [0, 0.4, 0.4];
const START_CAMERA_MOBILE: [number, number, number] = [0, 8.6, 9.4];
const PLAY_CAMERA: [number, number, number] = [0, 10.2, 5.4];
const PLAY_LOOK: [number, number, number] = [0, 0, 0];
const PLAY_CAMERA_MOBILE: [number, number, number] = [0, 13.6, 7.4];
const OVER_CAMERA: [number, number, number] = [3.6, 3.1, 1.4];
const OVER_LOOK: [number, number, number] = [0, 0.85, -2.8];
const OVER_CAMERA_MOBILE: [number, number, number] = [4.4, 4.2, 2.2];

const BLOCKS = [
  { x: -3.15, z: -0.2, w: 1.1, d: 2.2 },
  { x: 3.15, z: 0.4, w: 1.1, d: 1.8 },
  { x: -1.3, z: -1.5, w: 1.3, d: 0.7 },
];

type Phase = "start" | "play" | "over";
type TouchDir = { x: number; z: number };

function playerBox(x: number, z: number) {
  return { x: x - PLAYER.w * 0.5, y: z - PLAYER.d * 0.5, w: PLAYER.w, h: PLAYER.d };
}

function blockBox(block: { x: number; z: number; w: number; d: number }) {
  return { x: block.x - block.w * 0.5, y: block.z - block.d * 0.5, w: block.w, h: block.d };
}

function hitsBlock(x: number, z: number) {
  const body = playerBox(x, z);
  return BLOCKS.some((block) => overlaps2(body, blockBox(block)));
}

function near(ax: number, az: number, bx: number, bz: number, range: number) {
  const dx = ax - bx;
  const dz = az - bz;
  return dx * dx + dz * dz <= range * range;
}

function bagSpot(index: number) {
  return BAG_SPOTS[index % BAG_SPOTS.length];
}

function DockDoorCamera({ phase }: { phase: Phase }) {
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

export function DockDoorGame() {
  const { playSoundEffect, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const keys = useKeyboardControls();
  const playingRef = useRef(false);
  const playerX = useRef(START.x);
  const playerZ = useRef(START.z);
  const facing = useRef(Math.PI);
  const hasBag = useRef(false);
  const nearDoor = useRef(false);
  const touch = useRef<TouchDir>({ x: 0, z: 0 });
  const scoreRef = useRef(0);
  const codeRef = useRef("");
  const bagIndex = useRef(0);
  const bag = useRef(bagSpot(0));
  const timeLeft = useRef(SHIFT_SECONDS);
  const doorTimer = useRef(0);
  const shownSecond = useRef(SHIFT_SECONDS);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [over, setOver] = useState(false);
  const [carrying, setCarrying] = useState(false);
  const [atDoor, setAtDoor] = useState(false);
  const [doorOpen, setDoorOpen] = useState(false);
  const [seconds, setSeconds] = useState(SHIFT_SECONDS);
  const [bagDraw, setBagDraw] = useState(bagSpot(0));
  const [draw, setDraw] = useState({ x: START.x, z: START.z, facing: Math.PI });
  const phase: Phase = over ? "over" : playing ? "play" : "start";
  const fieldRef = useRef<HTMLInputElement>(null);

  const syncView = () => {
    setDraw({ x: playerX.current, z: playerZ.current, facing: facing.current });
    setCarrying(hasBag.current);
    setAtDoor(nearDoor.current);
    setBagDraw({ x: bag.current.x, z: bag.current.z });
  };

  const spawnBag = (index: number) => {
    bagIndex.current = index;
    bag.current = bagSpot(index);
    hasBag.current = false;
    setBagDraw({ x: bag.current.x, z: bag.current.z });
  };

  const startGame = () => {
    playerX.current = START.x;
    playerZ.current = START.z;
    facing.current = Math.PI;
    nearDoor.current = false;
    touch.current = { x: 0, z: 0 };
    scoreRef.current = 0;
    codeRef.current = "";
    timeLeft.current = SHIFT_SECONDS;
    doorTimer.current = 0;
    shownSecond.current = SHIFT_SECONDS;
    playingRef.current = true;
    spawnBag(0);
    setScore(0);
    setSeconds(SHIFT_SECONDS);
    setDoorOpen(false);
    setOver(false);
    setPlaying(true);
    syncView();
    showSnackbar("The belt is running. Deliver bags before the shift ends");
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

  const endShift = () => {
    playingRef.current = false;
    timeLeft.current = 0;
    shownSecond.current = 0;
    setSeconds(0);
    setBest((current) => keepBest(current, scoreRef.current));
    setPlaying(false);
    setOver(true);
    setAtDoor(false);
    setDoorOpen(true);
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar(`Shift over. Bags delivered ${scoreRef.current}`);
  };

  const deliverBag = () => {
    scoreRef.current += 1;
    setScore(scoreRef.current);
    doorTimer.current = DOOR_OPEN;
    setDoorOpen(true);
    codeRef.current = "";
    if (fieldRef.current) fieldRef.current.value = "";
    spawnBag(bagIndex.current + 1);
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar(`Bag delivered. Score ${scoreRef.current}. Next bag is on the belt`);
    syncView();
  };

  const tryCode = () => {
    if (!playingRef.current || !nearDoor.current) return;
    if (!hasBag.current) {
      showSnackbar("Pick up the next bag first");
      return;
    }
    const typed = (fieldRef.current?.value ?? codeRef.current).trim().toLowerCase();
    if (typed !== CODE) {
      playSoundEffect("/v1/sfx/short/badbip.wav");
      showSnackbar("Wrong night code");
      return;
    }
    deliverBag();
  };

  const holdDir = (x: number, z: number) => {
    touch.current = { x, z };
  };

  useFrame((_, delta) => {
    if (!playingRef.current) return;
    const dt = Math.min(delta, 1 / 30);

    timeLeft.current = Math.max(0, timeLeft.current - dt);
    const nextSecond = Math.ceil(timeLeft.current);
    if (nextSecond !== shownSecond.current) {
      shownSecond.current = nextSecond;
      setSeconds(nextSecond);
    }
    if (timeLeft.current <= 0) {
      endShift();
      return;
    }

    if (doorTimer.current > 0) {
      doorTimer.current = Math.max(0, doorTimer.current - dt);
      if (doorTimer.current <= 0) setDoorOpen(false);
    }

    const typing = document.activeElement === fieldRef.current;
    const keyX = typing ? 0 : (keys.moveRight ? 1 : 0) - (keys.moveLeft ? 1 : 0);
    const keyZ = typing ? 0 : (keys.moveBackward ? 1 : 0) - (keys.moveForward ? 1 : 0);
    const axisX = keyX + touch.current.x;
    const axisZ = keyZ + touch.current.z;
    const moveX = clamp(axisX, -1, 1);
    const moveZ = clamp(axisZ, -1, 1);

    if (moveX !== 0 || moveZ !== 0) {
      facing.current = Math.atan2(moveX, moveZ);
      const nextX = clamp(playerX.current + moveX * SPEED * dt, ROOM.minX, ROOM.maxX);
      if (!hitsBlock(nextX, playerZ.current)) playerX.current = nextX;
      const nextZ = clamp(playerZ.current + moveZ * SPEED * dt, ROOM.minZ, ROOM.maxZ);
      if (!hitsBlock(playerX.current, nextZ)) playerZ.current = nextZ;
    }

    const bagBox = { x: bag.current.x - 0.5, y: bag.current.z - 0.45, w: 1, h: 0.9 };
    if (!hasBag.current && overlaps2(playerBox(playerX.current, playerZ.current), bagBox)) {
      hasBag.current = true;
      showSnackbar("Bag picked up. Take it to the dock door");
    }

    const doorClose = near(playerX.current, playerZ.current, DOOR.x, DOOR.z, 1.05);
    if (doorClose !== nearDoor.current) {
      nearDoor.current = doorClose;
      if (doorClose && !hasBag.current) showSnackbar("Pick up the next bag first");
      if (doorClose && hasBag.current) showSnackbar("Type the night code");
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
          <p className={styles.gameOverTitle}>Shift over</p>
          <p className={styles.gameOverCopy}>The belt stopped. Bags delivered</p>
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
        <div className={styles.time}>{toScore(seconds)}</div>
        <div className={styles.goal}>Deliver bags before the belt stops</div>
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
            onPointerLeave={() => holdDir(0, 0)}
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
            onPointerLeave={() => holdDir(0, 0)}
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
            onPointerLeave={() => holdDir(0, 0)}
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
            onPointerLeave={() => holdDir(0, 0)}
          >
            ↓
          </button>
        </div>
        {atDoor && carrying && (
          <form
            className={styles.lock}
            onSubmit={(event) => {
              event.preventDefault();
              tryCode();
            }}
          >
            <p>Night code</p>
            <input
              ref={fieldRef}
              defaultValue=""
              onInput={(event) => {
                const next = event.currentTarget.value.slice(0, 16);
                event.currentTarget.value = next;
                codeRef.current = next;
              }}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              autoFocus
              spellCheck={false}
              inputMode="text"
              enterKeyHint="go"
              aria-label="Night code"
              placeholder="Tap to type"
            />
            <button type="submit">Unlock</button>
          </form>
        )}
      </div>
    );

    return () => setHud(null);
  }, [atDoor, best, carrying, over, playing, score, seconds, setHud]);

  useLayoutEffect(() => {
    if (!playing || !atDoor || !carrying) return;
    fieldRef.current?.focus();
  }, [atDoor, carrying, playing]);

  return (
    <>
      <DockDoorCamera phase={phase} />
      <SolidBox args={[8.2, 0.16, 7.2]} color="#f3efe6" position={[0, -0.08, 0]} />
      <SolidBox args={[8.2, 1.4, 0.2]} color="#d9dde3" position={[0, 0.7, -3.55]} />
      <SolidBox
        args={[8.2, 1.4, 0.2]}
        color="#d9dde3"
        position={[0, 0.7, 3.55]}
        opacity={0.5}
        castShadow={false}
      />
      <SolidBox args={[0.2, 1.4, 7.2]} color="#d9dde3" position={[-4.05, 0.7, 0]} />
      <SolidBox args={[0.2, 1.4, 7.2]} color="#d9dde3" position={[4.05, 0.7, 0]} />
      <SolidBox args={[1.8, 0.08, 0.42]} color="#8d99a6" position={[2.45, 0.12, 2.35]} />
      <SolidBox args={[0.18, 0.18, 0.18]} color="#5c6770" position={[1.65, 0.2, 2.35]} />
      <SolidBox args={[0.18, 0.18, 0.18]} color="#5c6770" position={[3.25, 0.2, 2.35]} />
      {BLOCKS.map((block) => (
        <SolidBox
          key={`${block.x}-${block.z}`}
          args={[block.w, 0.8, block.d]}
          color="#e8d2b0"
          position={[block.x, 0.4, block.z]}
        />
      ))}
      <DockDoor open={doorOpen || phase === "over"} />
      {!carrying && phase !== "over" && <LastBag x={bagDraw.x} z={bagDraw.z} />}
      <Pip x={draw.x} z={draw.z} facing={draw.facing} carrying={carrying && phase !== "start"} />
      <Text
        color="#123"
        fontSize={0.22}
        position={[-3.15, 0.88, -0.2]}
        rotation={[-Math.PI / 2, 0, 0]}
        anchorX="center"
      >
        STAMP
      </Text>
      {phase === "start" && (
        <>
          <SolidBox
            args={[1.7, 0.32, 0.7]}
            color="#0099ff"
            position={[0, 0.22, 0.7]}
            onClick={handleStart}
          />
          <Text
            color="#0099ff"
            fontSize={0.2}
            position={[0, 0.08, 1.35]}
            rotation={[-Math.PI / 2, 0, 0]}
            anchorX="center"
            onClick={handleStart}
          >
            Click the BLUE Button to Play
          </Text>
          <Text
            color="#456"
            fontSize={0.18}
            maxWidth={3.4}
            textAlign="center"
            position={[-1.7, 0.08, 2.15]}
            rotation={[-Math.PI / 2, 0, 0]}
            anchorX="center"
          >
            {"The belt is quiet.\nStart the shift and send bags through the door.\nThe night code is on the left shelf."}
          </Text>
        </>
      )}
    </>
  );
}

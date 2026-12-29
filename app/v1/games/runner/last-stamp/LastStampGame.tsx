"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import type { PerspectiveCamera } from "three";
import { clamp, keepBest, pick, randRange, toScore } from "@/lib/v1/math/scalar.js";
import { overlaps2 } from "@/lib/v1/math/aabb.js";
import { GameHud } from "@/components/v1/GameHud";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore, usePauseGate } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import { useKeyboardControls } from "@/components/v1/useKeyboardControls";
import { EnvelopeFoe, ParcelFoe, Pip, StampFoe } from "./LastStampActors";
import styles from "./last-stamp.module.css";

const PLAYER_X = -2.1;
const PLAYER = { w: 0.42, h: 0.96 };
const GRAVITY = -24;
const JUMP = 8.6;
const START_SPEED = 2.5;
const MAX_SPEED = 7.2;
const COYOTE = 0.1;
const JUMP_BUFFER = 0.12;
const START_LIVES = 3;
const INVULN = 1.1;
const START_CAMERA: [number, number, number] = [0.4, 1.7, 6.4];
const START_LOOK: [number, number, number] = [-0.4, 0.7, 0];
const START_CAMERA_MOBILE: [number, number, number] = [0.2, 2.6, 11.6];
const START_LOOK_MOBILE: [number, number, number] = [0, 0.95, 0];
const PLAY_CAMERA: [number, number, number] = [0.6, 2.15, 8.1];
const PLAY_LOOK: [number, number, number] = [0.4, 0.85, 0];
const PLAY_CAMERA_MOBILE: [number, number, number] = [0.2, 3.4, 13.5];
const PLAY_LOOK_MOBILE: [number, number, number] = [0, 0.9, 0];
const OVER_CAMERA: [number, number, number] = [-3.4, 1.35, 3.8];
const OVER_LOOK: [number, number, number] = [-1.6, 0.45, 0];
const OVER_CAMERA_MOBILE: [number, number, number] = [-2.2, 2.8, 8.6];
const OVER_LOOK_MOBILE: [number, number, number] = [-1.2, 0.55, 0];

function isMobilePlay() {
  return typeof window !== "undefined" && window.matchMedia("(max-width: 768px)").matches;
}

type Phase = "start" | "play" | "over";
type FoeKind = "parcel" | "envelope" | "stamp";
type Segment = { id: number; x: number; w: number };
type Foe = { id: number; kind: FoeKind; x: number; y: number; w: number; h: number };

const FOE_SIZE: Record<FoeKind, { w: number; h: number; y: number }> = {
  parcel: { w: 0.7, h: 0.52, y: 0 },
  envelope: { w: 0.86, h: 0.36, y: 1.42 },
  stamp: { w: 0.46, h: 0.6, y: 0 },
};

function makeStartTrack(): Segment[] {
  return [
    { id: 1, x: -8, w: 16 },
    { id: 2, x: 8.8, w: 3.4 },
  ];
}

function nextSegment(prev: Segment, id: number, speed: number): Segment {
  const gap = randRange(1.15, Math.min(2.15, 1.2 + speed * 0.08));
  const w = randRange(2.6, 4.6);
  return { id, x: prev.x + prev.w + gap, w };
}

function playerBox(y: number) {
  return { x: PLAYER_X - PLAYER.w * 0.5, y, w: PLAYER.w, h: PLAYER.h };
}

function foeBox(foe: Foe) {
  return { x: foe.x - foe.w * 0.5, y: foe.y, w: foe.w, h: foe.h };
}

function onSegment(segments: Segment[], x: number) {
  return segments.some((segment) => x >= segment.x && x <= segment.x + segment.w);
}

function LastStampCamera({ phase }: { phase: Phase }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const { setOrbitLocked } = useGameCore();

  useLayoutEffect(() => {
    setOrbitLocked(phase !== "start");
    return () => setOrbitLocked(false);
  }, [phase, setOrbitLocked]);

  useFrame(() => {
    const mobile = isMobilePlay();

    if (phase === "play") {
      camera.fov = mobile ? 66 : 48;
      camera.position.set(
        mobile ? PLAY_CAMERA_MOBILE[0] : PLAY_CAMERA[0],
        mobile ? PLAY_CAMERA_MOBILE[1] : PLAY_CAMERA[1],
        mobile ? PLAY_CAMERA_MOBILE[2] : PLAY_CAMERA[2]
      );
      camera.lookAt(
        mobile ? PLAY_LOOK_MOBILE[0] : PLAY_LOOK[0],
        mobile ? PLAY_LOOK_MOBILE[1] : PLAY_LOOK[1],
        mobile ? PLAY_LOOK_MOBILE[2] : PLAY_LOOK[2]
      );
      camera.updateProjectionMatrix();
      return;
    }

    const position =
      phase === "over"
        ? mobile
          ? OVER_CAMERA_MOBILE
          : OVER_CAMERA
        : mobile
          ? START_CAMERA_MOBILE
          : START_CAMERA;
    const look =
      phase === "over"
        ? mobile
          ? OVER_LOOK_MOBILE
          : OVER_LOOK
        : mobile
          ? START_LOOK_MOBILE
          : START_LOOK;
    camera.fov = phase === "over" ? (mobile ? 62 : 46) : mobile ? 64 : 50;
    camera.position.x += (position[0] - camera.position.x) * 0.08;
    camera.position.y += (position[1] - camera.position.y) * 0.08;
    camera.position.z += (position[2] - camera.position.z) * 0.08;
    camera.lookAt(look[0], look[1], look[2]);
    camera.updateProjectionMatrix();
  });

  return null;
}

export function LastStampGame() {
  const { pausedRef, playSoundEffect, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const keys = useKeyboardControls();
  const playingRef = useRef(false);
  const playerY = useRef(0);
  const playerVy = useRef(0);
  const grounded = useRef(true);
  const coyote = useRef(0);
  const jumpBuffer = useRef(0);
  const jumpHeld = useRef(false);
  const speed = useRef(START_SPEED);
  const distance = useRef(0);
  const scoreRef = useRef(0);
  const stompRef = useRef(0);
  const livesRef = useRef(START_LIVES);
  const invuln = useRef(0);
  const spawnTimer = useRef(0);
  const nextId = useRef(3);
  const segmentsRef = useRef<Segment[]>(makeStartTrack());
  const foesRef = useRef<Foe[]>([]);
  const tilt = useRef(0);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [playing, setPlaying] = useState(false);
  usePauseGate(playing);
  const [gameOver, setGameOver] = useState(false);
  const [lives, setLives] = useState(START_LIVES);
  const [playerDraw, setPlayerDraw] = useState({ y: 0, tilt: 0, hidden: false });
  const [mobile, setMobile] = useState(false);
  const [segments, setSegments] = useState<Segment[]>(makeStartTrack());
  const [foes, setFoes] = useState<Foe[]>([]);
  const [overCopy, setOverCopy] = useState("The last bag missed the dock");
  const phase: Phase = gameOver ? "over" : playing ? "play" : "start";

  const syncView = () => {
    setSegments(segmentsRef.current.map((segment) => ({ ...segment })));
    setFoes(foesRef.current.map((foe) => ({ ...foe })));
    setScore(toScore(scoreRef.current));
    setLives(livesRef.current);
    setPlayerDraw({
      y: playerY.current,
      tilt: tilt.current,
      hidden: invuln.current > 0 && Math.floor(invuln.current * 12) % 2 === 0,
    });
  };

  const endGame = (message: string) => {
    const finalScore = toScore(scoreRef.current);
    playingRef.current = false;
    scoreRef.current = finalScore;
    setScore(finalScore);
    setBest((current) => keepBest(current, finalScore));
    setPlaying(false);
    setGameOver(true);
    setOverCopy(message);
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar(message);
  };

  const startGame = () => {
    playerY.current = 0;
    playerVy.current = 0;
    grounded.current = true;
    coyote.current = 0;
    jumpBuffer.current = 0;
    speed.current = START_SPEED;
    distance.current = 0;
    stompRef.current = 0;
    scoreRef.current = 0;
    livesRef.current = START_LIVES;
    invuln.current = 0;
    spawnTimer.current = 1.9;
    nextId.current = 3;
    segmentsRef.current = makeStartTrack();
    foesRef.current = [];
    tilt.current = 0;
    playingRef.current = true;
    setGameOver(false);
    setPlaying(true);
    setOverCopy("The last bag missed the dock");
    syncView();
  };

  const handleStart = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    if (playing) {
      playSoundEffect("/v1/sfx/short/badbip.wav");
      showSnackbar("Game is already in progress!");
      return;
    }
    if (gameOver) return;
    startGame();
  };

  const loseLife = (message: string) => {
    if (invuln.current > 0) return;
    livesRef.current -= 1;
    if (livesRef.current <= 0) {
      livesRef.current = 0;
      syncView();
      endGame(message);
      return;
    }
    invuln.current = INVULN;
    playerY.current = 0;
    playerVy.current = 0;
    grounded.current = true;
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar(`Stamps left ${livesRef.current}`);
    syncView();
  };

  useEffect(() => {
    const query = window.matchMedia("(max-width: 768px)");
    const syncMobile = () => setMobile(query.matches);
    syncMobile();
    query.addEventListener("change", syncMobile);
    return () => query.removeEventListener("change", syncMobile);
  }, []);

  useEffect(() => {
    const jump = () => {
      if (!playingRef.current || pausedRef.current) return;
      jumpBuffer.current = JUMP_BUFFER;
    };
    const onPointerDown = () => jump();
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, []);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const wantsJump = keys.jump || keys.moveForward;
    if (wantsJump && !jumpHeld.current && playingRef.current && !pausedRef.current) {
      jumpBuffer.current = JUMP_BUFFER;
    }
    jumpHeld.current = wantsJump;

    if (!playingRef.current || pausedRef.current) {
      tilt.current += (0 - tilt.current) * 0.12;
      setPlayerDraw({ y: 0, tilt: tilt.current, hidden: false });
      return;
    }

    if (invuln.current > 0) invuln.current = Math.max(0, invuln.current - dt);
    jumpBuffer.current = Math.max(0, jumpBuffer.current - dt);
    coyote.current = grounded.current ? COYOTE : Math.max(0, coyote.current - dt);

    if (jumpBuffer.current > 0 && coyote.current > 0) {
      playerVy.current = JUMP;
      grounded.current = false;
      coyote.current = 0;
      jumpBuffer.current = 0;
    }

    playerVy.current += GRAVITY * dt;
    playerY.current += playerVy.current * dt;

    speed.current = Math.min(MAX_SPEED, START_SPEED + distance.current / 70);
    const travel = speed.current * dt;
    distance.current += travel;
    scoreRef.current = distance.current + stompRef.current * 5;

    for (const segment of segmentsRef.current) segment.x -= travel;
    for (const foe of foesRef.current) foe.x -= travel;

    let last = segmentsRef.current[segmentsRef.current.length - 1];
    while (last && last.x + last.w < 14) {
      const spawned = nextSegment(last, nextId.current++, speed.current);
      segmentsRef.current.push(spawned);
      last = spawned;
    }
    segmentsRef.current = segmentsRef.current.filter((segment) => segment.x + segment.w > -10);
    foesRef.current = foesRef.current.filter((foe) => foe.x > -8);

    spawnTimer.current -= dt;
    if (spawnTimer.current <= 0) {
      spawnTimer.current = Math.max(1.05, 1.75 - distance.current / 180);
      const kind = pick(["parcel", "envelope", "stamp", "parcel"]) as FoeKind;
      const size = FOE_SIZE[kind];
      const x = 11.5;
      if (onSegment(segmentsRef.current, x) || kind === "envelope") {
        foesRef.current.push({ id: nextId.current++, kind, x, y: size.y, w: size.w, h: size.h });
      }
    }

    const feetOnGround = onSegment(segmentsRef.current, PLAYER_X);
    if (playerVy.current <= 0 && playerY.current <= 0 && feetOnGround) {
      playerY.current = 0;
      playerVy.current = 0;
      grounded.current = true;
    } else {
      grounded.current = false;
    }

    if (playerY.current < -1.4) {
      loseLife("Pip fell through the belt");
      if (!playingRef.current) return;
      const nextGround = segmentsRef.current
        .filter((segment) => segment.x + segment.w > PLAYER_X)
        .sort((a, b) => a.x - b.x)[0];
      if (nextGround && !onSegment(segmentsRef.current, PLAYER_X)) {
        const shift = nextGround.x - PLAYER_X + 0.4;
        for (const segment of segmentsRef.current) segment.x -= shift;
        for (const foe of foesRef.current) foe.x -= shift;
      }
      playerY.current = 0;
      playerVy.current = 0;
      grounded.current = true;
    }

    const body = playerBox(playerY.current);
    for (const foe of foesRef.current) {
      if (!overlaps2(body, foeBox(foe))) continue;
      const stomp =
        playerVy.current < 0 && playerY.current > foe.y + foe.h * 0.45 && foe.kind !== "envelope";
      if (stomp) {
        foesRef.current = foesRef.current.filter((item) => item.id !== foe.id);
        stompRef.current += 1;
        scoreRef.current = distance.current + stompRef.current * 5;
        playerVy.current = JUMP * 0.55;
        grounded.current = false;
        showSnackbar("Stamped");
        break;
      }
      loseLife(foe.kind === "envelope" ? "A runaway letter got past" : "A parcel knocked Pip down");
      break;
    }

    tilt.current = grounded.current ? 0 : clamp(-playerVy.current * 0.03, -0.28, 0.22);
    syncView();
  });

  useLayoutEffect(() => {
    if (!gameOver) return;

    setHud(
      <div
        className={styles.gameOver}
        style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}
      >
        <p className={styles.gameOverTitle}>Game over</p>
        <p className={styles.gameOverCopy}>{overCopy}</p>
        <p className={styles.gameOverScore}>{toScore(score)}</p>
        {best > 0 && <p className={styles.gameOverBest}>{toScore(best)}</p>}
        <button className={styles.restart} type="button" onClick={startGame}>
          Restart
        </button>
      </div>
    );

    return () => setHud(null);
  }, [best, gameOver, overCopy, score, setHud]);

  return (
    <>
      <LastStampCamera phase={phase} />
      {phase !== "over" ? (
        <GameHud score={score} best={best} playing={playing} prompt="Last Stamp" />
      ) : null}
      <SolidBox args={[28, 0.8, 8]} color="#f3efe6" position={[2, -0.7, -1.4]} />
      <SolidBox args={[28, 1.6, 0.3]} color="#d9dde3" position={[2, 0.7, -2.4]} />
      {[-6, -2, 2, 6, 10].map((x) => (
        <SolidBox key={`shelf-${x}`} args={[1.4, 0.7, 0.4]} color="#e8d2b0" position={[x, 0.55, -2.15]} />
      ))}
      {segments.map((segment) => (
        <group key={segment.id}>
          <SolidBox
            args={[segment.w, 0.22, 1.5]}
            color="#cfd6de"
            position={[segment.x + segment.w * 0.5, -0.11, 0]}
          />
          <SolidBox
            args={[segment.w * 0.92, 0.05, 0.18]}
            color="#7ad7ff"
            position={[segment.x + segment.w * 0.5, 0.02, 0.42]}
          />
        </group>
      ))}
      <Pip
        x={phase === "over" ? -1.7 : PLAYER_X}
        y={phase === "play" ? playerDraw.y : 0}
        tilt={phase === "over" ? 0.4 : playerDraw.tilt}
        hidden={phase === "play" && playerDraw.hidden}
      />
      {foes.map((foe) => {
        if (foe.kind === "parcel") return <ParcelFoe key={foe.id} x={foe.x} y={foe.y} />;
        if (foe.kind === "envelope") return <EnvelopeFoe key={foe.id} x={foe.x} y={foe.y} />;
        return <StampFoe key={foe.id} x={foe.x} y={foe.y} />;
      })}
      {phase === "play" &&
        Array.from({ length: lives }, (_, index) => (
          <group key={`life-${index}`} position={mobile ? [-2.4, 2.55, 0.4] : [-3.5, 2.35, 0.4]}>
            <StampFoe x={index * 0.55} y={0} />
          </group>
        ))}
      {phase === "start" && (
        <>
          <SolidBox
            args={mobile ? [2.4, 0.44, 0.7] : [1.7, 0.32, 0.7]}
            color="#0099ff"
            position={mobile ? [0, 0.22, 1.35] : [0.9, 0.22, 1.35]}
            onClick={handleStart}
          />
          <Text
            color="#0099ff"
            fontSize={mobile ? 0.34 : 0.2}
            maxWidth={mobile ? 3.2 : undefined}
            textAlign="center"
            position={mobile ? [0, 0.62, 1.35] : [0.9, 0.52, 1.35]}
            anchorX="center"
            onClick={handleStart}
          >
            Tap the BLUE Button to Play
          </Text>
          <Text
            color="#456"
            fontSize={mobile ? 0.26 : 0.16}
            maxWidth={mobile ? 3.2 : 4.4}
            textAlign="center"
            position={mobile ? [0, 2.1, 0.2] : [0.2, 1.85, 0.2]}
            anchorX="center"
          >
            {"The night belt jammed.\nPip must stamp the runaway mail\nand keep the last bag moving."}
          </Text>
          <Text
            color="#456"
            fontSize={mobile ? 0.24 : 0.14}
            maxWidth={mobile ? 3.2 : undefined}
            textAlign="center"
            position={mobile ? [0, 1.45, 0.2] : [0.2, 1.35, 0.2]}
            anchorX="center"
          >
            Tap to jump
          </Text>
        </>
      )}
      {phase === "play" && (
        <Text
          color="#456"
          fontSize={mobile ? 0.26 : 0.16}
          maxWidth={mobile ? 3.2 : undefined}
          textAlign="center"
          position={mobile ? [0, 1.9, 0.2] : [2.6, 2.35, 0.2]}
          anchorX="center"
          anchorY="middle"
        >
          {"Jump parcels.\nStay low under letters."}
        </Text>
      )}
      {phase === "over" && (
        <>
          <ParcelFoe x={-0.7} y={0} />
          <EnvelopeFoe x={-2.6} y={0.05} />
          <StampFoe x={-0.15} y={0} />
        </>
      )}
    </>
  );
}

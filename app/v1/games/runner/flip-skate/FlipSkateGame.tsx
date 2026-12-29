"use client";

// Flip Skate 360 — the phone IS the controller.
//
// Reuses the v1 stack: V1PlayShell/MiniGameStage shell, GameCore snackbar/sounds,
// GameHud score, shared math (toScore/keepBest/clamp/damp/pick), shared storage
// (v1:flip-skate), shared achievements, and the Esc pause gate. Only the sensor
// flip detection and the skating loop are new — and they live here, in refs, like
// every other v1 game (live play state in refs, React state only for HUD words).

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import type { Group, Mesh, PerspectiveCamera } from "three";
import { clamp, damp, keepBest, pick, toScore } from "@/lib/v1/math/scalar.js";
import { GameHud } from "@/components/v1/GameHud";
import { SolidBox } from "@/components/v1/SolidBox";
import { SolidCylinder } from "@/components/v1/SolidCylinder";
import { LowPolyPerson } from "@/components/v1/LowPolyPerson";
import { useGameCore, usePauseGate } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import { useKeyboardControls } from "@/components/v1/useKeyboardControls";
import { readGameRecord, writeGameRecord } from "@/lib/v1/storage";
import { unlockAchievements } from "@/lib/v1/achievements";
import styles from "./flip-skate.module.css";

// ---------------------------------------------------------------------------
// constants
// ---------------------------------------------------------------------------
const GAME_ID = "flip-skate";
const LEGACY_BEST_KEY = "flipSkate360Best";

const SKATER_X = 0; // skater rides at world 0; track + obstacles move toward him
const GROUND_Y = 0;
const BOARD_TOP = 0.16; // coin/board rest height above the ground plane
const GRAVITY = 22;
const OLLIE_VY = 8.6;
const START_CAMERA: [number, number, number] = [0, 2.1, 10];
const START_LOOK: [number, number, number] = [0, 0.5, 1.8];
const START_CAMERA_MOBILE: [number, number, number] = [0, 4.2, 12.5];
const START_LOOK_MOBILE: [number, number, number] = [0, 0.4, 1.2];
const OVER_CAMERA: [number, number, number] = [-3.2, 2.2, 5];
const OVER_LOOK: [number, number, number] = [0.2, 0.5, 1.6];
const OVER_CAMERA_MOBILE: [number, number, number] = [-2.4, 4, 7.4];

const BIOMES = [
  { name: "Skate Park", floor: "#d9dde3", line: "#7ad7ff", sky: "#eef4ff" },
  { name: "Sunset Strip", floor: "#fde8d7", line: "#fb923c", sky: "#fff1e6" },
  { name: "Poolside", floor: "#d7f0e8", line: "#34d399", sky: "#e8faf3" },
  { name: "Night Session", floor: "#cfd4e6", line: "#818cf8", sky: "#e6e8ff" },
] as const;
const BIOME_LENGTH_M = 260;

const FLIP_WINDOW_MS = 1500;
const FLIP_MIN_ANGLE = 45;
const LANDED_FLIP_MIN = 0.72;
const SHOVE_MIN = 0.65;
const COMBO_WINDOW_S = 4;

const TRICK_POINTS = { ollie: 10, shoveit: 60, kickflip: 100, heelflip: 100 } as const;
type TrickKey = keyof typeof TRICK_POINTS;
type Phase = "start" | "play" | "over";

type Obstacle = {
  id: number;
  kind: "box" | "cone";
  z: number;
  hit: boolean;
  scored: boolean;
};

const OBSTACLE_SIZE = {
  box: { w: 0.78, h: 0.55, d: 0.6 },
  cone: { w: 0.5, h: 0.68, d: 0.5 },
} as const;

// ---------------------------------------------------------------------------
// small helpers (shared math first: clamp/damp/toScore/keepBest/pick)
// ---------------------------------------------------------------------------
function isMobilePlay() {
  return typeof window !== "undefined" && window.matchMedia("(max-width: 768px)").matches;
}

function angNorm180(a: number) {
  return ((a + 540) % 360) - 180;
}

function angDelta(fromDeg: number, toDeg: number) {
  return angNorm180(toDeg - fromDeg);
}

function biomeIndexAt(distM: number) {
  return Math.floor(distM / BIOME_LENGTH_M) % BIOMES.length;
}

// ---------------------------------------------------------------------------
// idle camera (start / game-over poses, like Lane Runner)
// ---------------------------------------------------------------------------
function FlipSkateIdleCamera({ phase }: { phase: "start" | "over" }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;

  useFrame(() => {
    const mobile = isMobilePlay();
    const position =
      phase === "over"
        ? mobile
          ? OVER_CAMERA_MOBILE
          : OVER_CAMERA
        : mobile
          ? START_CAMERA_MOBILE
          : START_CAMERA;
    const look = phase === "over" ? OVER_LOOK : mobile ? START_LOOK_MOBILE : START_LOOK;
    // R3F cameras are updated in place inside useFrame.
    // eslint-disable-next-line react-hooks/immutability
    camera.fov = phase === "over" ? (mobile ? 62 : 52) : mobile ? 64 : 54;
    // eslint-disable-next-line react-hooks/immutability
    camera.position.x += (position[0] - camera.position.x) * 0.08;
    camera.position.y += (position[1] - camera.position.y) * 0.08;
    camera.position.z += (position[2] - camera.position.z) * 0.08;
    camera.lookAt(look[0], look[1], look[2]);
    camera.updateProjectionMatrix();
  });

  return null;
}

function FlipSkatePlayCamera({ heightRef }: { heightRef: { current: number } }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;

  useFrame(() => {
    const mobile = isMobilePlay();
    const targetY = (mobile ? 3.2 : 2.5) + clamp(heightRef.current, 0, 2.6) * 0.35;
    const targetZ = mobile ? 9.4 : 7.6;
    const targetX = mobile ? 0 : 0.6;
    camera.position.x += (targetX - camera.position.x) * 0.06;
    camera.position.y += (targetY - camera.position.y) * 0.06;
    camera.position.z += (targetZ - camera.position.z) * 0.06;
    camera.lookAt(0, 0.8 + clamp(heightRef.current, 0, 2.6) * 0.3, 1.4);
    camera.updateProjectionMatrix();
  });

  return null;
}

// ---------------------------------------------------------------------------
// the game
// ---------------------------------------------------------------------------
export function FlipSkateGame() {
  const { pausedRef, playSoundEffect, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const keys = useKeyboardControls();

  // live play state in refs (v1 rule)
  const skaterRef = useRef<Group>(null);
  const boardRef = useRef<Group>(null);
  const playingRef = useRef(false);
  const groundedRef = useRef(true);
  const inAirRef = useRef(false);
  const vyRef = useRef(0);
  const heightRef = useRef(0); // board height above ground
  const speedRef = useRef(0);
  const distRef = useRef(0); // metres
  const scoreRef = useRef(0);
  const comboMultRef = useRef(1);
  const comboTimerRef = useRef(0);
  const flipsRef = useRef(0);
  const airTimeRef = useRef(0);
  const lastOllieAtRef = useRef(0);
  const lastOllieKeyRef = useRef(false);
  const boardAngleRef = useRef(0);
  const boardSpinVelRef = useRef(0);
  const boardSpinTargetRef = useRef(0);
  const boardTwistRef = useRef(0);
  const boardTwistVelRef = useRef(0);
  const boardTwistTargetRef = useRef(0);
  const bailFlashAtRef = useRef(0);
  const madeGroundAtRef = useRef(0);
  const obstaclesRef = useRef<Obstacle[]>([]);
  const nextIdRef = useRef(1);
  const biomeRef = useRef(0);
  const menuTimeRef = useRef(0);
  const heldRef = useRef({ kick: false, heel: false, twistL: false, twistR: false });

  // sensor live state (refs only — never re-render per event)
  const sensorRef = useRef({
    mode: "none" as "none" | "orientation" | "motion",
    listening: false,
    seenOrientation: false,
    seenMotion: false,
    lastRollRaw: null as number | null,
    lastRollAt: 0,
    euler: { yaw: 0, pitch: 0, roll: 0 },
    eulerYawPrev: 0,
    pitchPrev: null as number | null,
    pitchVel: 0,
    pitchLastAt: 0,
    flipping: false,
    flipDir: 0,
    flipAngle: 0,
    flipPeak: 0,
    flipStart: 0,
    flipLastAt: 0,
    shoving: false,
    shoveDir: 0,
    shoveAngle: 0,
    shoveStart: 0,
    shoveLastAt: 0,
    lastInputAt: -99999,
    motionLastAt: 0,
  });

  // flight capture (this ollie's peaks)
  const flightRef = useRef({
    flipPeak: 0,
    shovePeak: 0,
    rollDir: 0,
    shoveDir: 0,
  });

  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [playing, setPlaying] = useState(false);
  usePauseGate(playing);
  const [gameOver, setGameOver] = useState(false);
  const [lives, setLives] = useState(3);
  const [comboMult, setComboMult] = useState(1);
  const [comboTtl, setComboTtl] = useState(0);
  const [flipPct, setFlipPct] = useState(0);
  const [popup, setPopup] = useState<{ text: string; sub: string; key: number } | null>(null);
  const [obstacles, setObstacles] = useState<Obstacle[]>([]);
  const [biome, setBiome] = useState(0);
  const phase: Phase = gameOver ? "over" : playing ? "play" : "start";

  // ----- helpers that close over refs -----
  const resetFlipSensor = () => {
    const s = sensorRef.current;
    s.flipping = false;
    s.flipAngle = 0;
    s.flipPeak = 0;
    s.flipDir = 0;
    s.shoving = false;
    s.shoveAngle = 0;
    s.shoveDir = 0;
    setFlipPct(0);
  };

  const showPopup = (text: string, sub: string) => {
    setPopup({ text, sub, key: Date.now() });
  };

  const refreshComboUi = () => {
    setComboMult(comboMultRef.current);
    setComboTtl(comboTimerRef.current);
  };

  const spawnObstacle = (z: number, kind?: Obstacle["kind"]) => {
    const k = kind ?? (Math.random() < 0.5 ? "box" : "cone");
    obstaclesRef.current.push({ id: nextIdRef.current++, kind: k, z, hit: false, scored: false });
  };

  const resetWorld = () => {
    obstaclesRef.current = [];
    spawnObstacle(-14, "box");
    spawnObstacle(-23, "cone");
    spawnObstacle(-33, "box");
    setObstacles([...obstaclesRef.current]);
  };

  const tryOllie = () => {
    if (!playingRef.current || pausedRef.current) return;
    if (!groundedRef.current || inAirRef.current) return;
    const now = performance.now();
    if (now - lastOllieAtRef.current < 250) return;
    lastOllieAtRef.current = now;
    inAirRef.current = true;
    groundedRef.current = false;
    vyRef.current = OLLIE_VY;
    airTimeRef.current = 0;
    flightRef.current = { flipPeak: 0, shovePeak: 0, rollDir: 0, shoveDir: 0 };

    const s = sensorRef.current;
    // Every NEW flight starts with a clean flip slate (see standalone fixes):
    // adopt only a flip that is rolling RIGHT NOW and just started.
    if (s.flipping && now - s.flipLastAt < 120 && Math.abs(s.flipAngle) < 120) {
      flightRef.current.flipPeak = Math.max(flightRef.current.flipPeak, s.flipPeak);
      flightRef.current.rollDir = s.flipDir;
    } else if (s.flipping) {
      s.flipping = false;
      s.flipAngle = 0;
      s.flipPeak = 0;
      s.flipDir = 0;
    }
    if (s.shoving && now - s.shoveLastAt < 120 && Math.abs(s.shoveAngle) < 70) {
      flightRef.current.shovePeak = Math.max(flightRef.current.shovePeak, Math.abs(s.shoveAngle) / 180);
      flightRef.current.shoveDir = s.shoveDir;
    } else if (s.shoving) {
      s.shoving = false;
      s.shoveAngle = 0;
      s.shoveDir = 0;
    }

    playSoundEffect("/v1/sfx/short/clicky.mp3", 0.5);
  };

  // ----- trick landing / bail / game over -----
  const finishRun = () => {
    playingRef.current = false;
    setPlaying(false);
    setGameOver(true);
    playSoundEffect("/v1/sfx/short/badbip.wav");
  };

  const bail = (message: string) => {
    if (performance.now() - bailFlashAtRef.current < 600) return;
    if (lives <= 0) return;
    bailFlashAtRef.current = performance.now();
    const nextLives = Math.max(0, lives - 1);
    setLives(nextLives);
    comboMultRef.current = 1;
    comboTimerRef.current = 0;
    refreshComboUi();
    showSnackbar(message, 2600);
    showPopup("BAILED!", `${nextLives} ${nextLives === 1 ? "life" : "lives"} left`);
    playSoundEffect("/v1/sfx/short/badbip.wav");
    resetFlipSensor();
    inAirRef.current = false;
    groundedRef.current = true;
    heightRef.current = 0;
    vyRef.current = 0;
    boardAngleRef.current = Math.round(boardAngleRef.current / (Math.PI * 2)) * Math.PI * 2;
    boardTwistRef.current = Math.round(boardTwistRef.current / (Math.PI * 2)) * Math.PI * 2;
    boardSpinVelRef.current = 0;
    boardTwistVelRef.current = 0;
    boardSpinTargetRef.current = 0;
    boardTwistTargetRef.current = 0;
    setFlipPct(0);
    if (nextLives === 0) {
      window.setTimeout(finishRun, 650);
    }
  };

  // bail needs the latest lives value — read it from a ref mirror to keep
  // the frame loop stable.
  const livesRef = useRef(3);
  livesRef.current = lives;
  const bailRef = useRef<(m: string) => void>(() => {});
  bailRef.current = bail;

  const land = () => {
    inAirRef.current = false;
    groundedRef.current = true;
    madeGroundAtRef.current = performance.now();

    const s = sensorRef.current;
    const flipPeak = Math.max(flightRef.current.flipPeak, s.flipping ? s.flipPeak : 0);
    const shovePeak = Math.max(
      flightRef.current.shovePeak,
      s.shoving ? Math.abs(s.shoveAngle) / 180 : 0
    );
    const rollDir = flightRef.current.rollDir || s.flipDir;
    const shoveDir = flightRef.current.shoveDir || s.shoveDir;

    boardAngleRef.current =
      Math.round(boardAngleRef.current / (Math.PI * 2)) * Math.PI * 2;
    boardSpinVelRef.current = 0;
    boardSpinTargetRef.current = 0;
    boardTwistRef.current = Math.round(boardTwistRef.current / (Math.PI * 2)) * Math.PI * 2;
    boardTwistVelRef.current = 0;
    boardTwistTargetRef.current = 0;
    resetFlipSensor();
    heightRef.current = 0;
    vyRef.current = 0;

    let key: TrickKey;
    if (flipPeak >= LANDED_FLIP_MIN) {
      key = rollDir > 0 ? "kickflip" : "heelflip";
    } else if (shovePeak >= SHOVE_MIN) {
      key = "shoveit";
    } else if (flipPeak > 0.18 || shovePeak > 0.25) {
      bailRef.current(
        flipPeak > 0.01
          ? "Half-flip! Commit — roll the full 360° in the air."
          : "Board spun out. Twist further next time."
      );
      return;
    } else {
      key = "ollie";
    }

    if (key !== "ollie") {
      comboMultRef.current = Math.min(8, comboMultRef.current + 1);
      flipsRef.current += 1;
      comboTimerRef.current = COMBO_WINDOW_S;
      unlockAchievements(
        key === "kickflip"
          ? ["fs-first-kickflip"]
          : key === "heelflip"
            ? ["fs-first-heelflip"]
            : ["fs-first-shoveit"]
      );
      if (flipsRef.current >= 5) unlockAchievements(["fs-five-flips"]);
    } else {
      comboTimerRef.current = Math.max(comboTimerRef.current, 1.2);
    }

    const pts = TRICK_POINTS[key] * comboMultRef.current;
    scoreRef.current = toScore(scoreRef.current + pts);
    setScore(scoreRef.current);
    setBest((current) => {
      const nb = keepBest(current, scoreRef.current);
      if (nb !== current) writeGameRecord(GAME_ID, { best: nb, progress: nb });
      return nb;
    });
    refreshComboUi();

    const label =
      key === "kickflip"
        ? "KICKFLIP!"
        : key === "heelflip"
          ? "HEELFLIP!"
          : key === "shoveit"
            ? "SHOVE-IT!"
            : "OLLIE!";
    showPopup(
      label,
      key === "ollie" ? `+${pts}` : `+${pts} · COMBO x${comboMultRef.current}`
    );
    playSoundEffect(key === "ollie" ? "/v1/sfx/short/goodbip.wav" : "/v1/sfx/short/coinss.mp3", 0.8);
    if (key !== "ollie" && flipsRef.current >= 10) unlockAchievements(["fs-ten-flips"]);
  };

  // ----- sensor accumulation (same rules as the standalone, kept verbatim) -----
  const onRollDelta = (dRoll: number, now: number) => {
    if (Math.abs(dRoll) < 0.4) return;
    const s = sensorRef.current;
    if (!s.flipping) {
      if (!playingRef.current) return;
      if (!groundedRef.current && !inAirRef.current) return;
      if (Math.abs(dRoll) < 2.2) return;
      s.flipping = true;
      s.flipDir = dRoll > 0 ? 1 : -1;
      s.flipAngle = 0;
      s.flipPeak = 0;
      s.flipStart = now;
    }
    s.flipAngle += Math.sign(dRoll) === s.flipDir ? dRoll : dRoll * 0.35;
    s.flipLastAt = now;
    s.flipPeak = Math.max(s.flipPeak, Math.abs(s.flipAngle) / 360);
    if (inAirRef.current) {
      flightRef.current.flipPeak = Math.max(flightRef.current.flipPeak, s.flipPeak);
      flightRef.current.rollDir = s.flipDir;
      setFlipPct(Math.round(clamp(Math.abs(s.flipAngle), 0, 360)));
    }
  };

  const onYawDelta = (dYaw: number, now: number) => {
    if (Math.abs(dYaw) < 0.4) return;
    const s = sensorRef.current;
    if (!s.shoving) {
      if (!playingRef.current) return;
      if (!groundedRef.current && !inAirRef.current) return;
      s.shoving = true;
      s.shoveDir = dYaw > 0 ? 1 : -1;
      s.shoveAngle = 0;
      s.shoveStart = now;
    }
    s.shoveAngle += Math.sign(dYaw) === s.shoveDir ? dYaw : dYaw * 0.35;
    s.shoveLastAt = now;
    if (inAirRef.current) {
      flightRef.current.shovePeak = Math.max(
        flightRef.current.shovePeak,
        Math.abs(s.shoveAngle) / 180
      );
      flightRef.current.shoveDir = s.shoveDir;
    }
  };

  const onPitchSample = (pitch: number, now: number) => {
    const s = sensorRef.current;
    if (s.pitchPrev === null) {
      s.pitchPrev = pitch;
      s.pitchLastAt = now;
      return;
    }
    const dt = Math.max(1, now - s.pitchLastAt) / 1000;
    const instVel = angDelta(s.pitchPrev, pitch) / dt;
    s.pitchVel = s.pitchVel * 0.6 + instVel * 0.4;
    s.pitchPrev = pitch;
    s.pitchLastAt = now;
    if (groundedRef.current && s.pitchVel < -260 && now - lastOllieAtRef.current > 350 && s.mode !== "none") {
      tryOllie();
    }
  };

  // ----- sensor listeners (orientation primary, motion fallback) -----
  useEffect(() => {
    const s = sensorRef.current;

    const handleOrientation = (ev: DeviceOrientationEvent) => {
      if (ev.alpha == null && ev.beta == null && ev.gamma == null) return;
      s.seenOrientation = true;
      s.mode = "orientation";
      s.lastInputAt = performance.now();
      const now = performance.now();
      const roll = ev.gamma == null ? null : angNorm180(ev.gamma);
      const pitch = ev.beta == null ? null : angNorm180(ev.beta);
      const yaw = ev.alpha == null ? null : angNorm180(ev.alpha);

      if (s.lastRollRaw === null) {
        s.euler.roll = roll ?? 0;
        s.euler.pitch = pitch ?? 0;
        s.euler.yaw = yaw ?? 0;
        s.eulerYawPrev = s.euler.yaw;
        s.lastRollRaw = s.euler.roll;
        return;
      }

      const SMOOTH = 0.35;
      const prevRoll = s.lastRollRaw;
      s.euler.roll = s.euler.roll + ((roll ?? 0) - s.euler.roll) * SMOOTH;
      s.euler.pitch = s.euler.pitch + ((pitch ?? 0) - s.euler.pitch) * SMOOTH;
      const prevYaw = s.euler.yaw;
      s.euler.yaw = yaw ?? s.euler.yaw;
      s.eulerYawPrev = prevYaw;

      const dRoll = angDelta(prevRoll, roll ?? prevRoll);
      s.lastRollRaw = roll ?? prevRoll;
      s.lastRollAt = now;
      onRollDelta(dRoll, now);
      onYawDelta(angDelta(prevYaw, s.euler.yaw), now);
      onPitchSample(s.euler.pitch, now);
    };

    const handleMotion = (ev: DeviceMotionEvent) => {
      const acc = ev.accelerationIncludingGravity;
      if (!acc) return;
      s.seenMotion = true;
      if (s.mode !== "orientation") s.mode = "motion";
      s.lastInputAt = performance.now();
      const now = performance.now();
      const gx = acc.x || 0;
      const gy = acc.y || 0;
      const gz = acc.z || 0;
      const roll = (Math.atan2(gx, Math.max(0.001, Math.abs(gz))) * 180) / Math.PI;
      const pitch = (Math.atan2(-gy, Math.max(0.001, Math.abs(gz))) * 180) / Math.PI;
      s.euler.roll = roll;
      s.euler.pitch = pitch;

      if (s.lastRollRaw === null) {
        s.lastRollRaw = roll;
        s.euler.yaw = 0;
        s.eulerYawPrev = 0;
        s.motionLastAt = now;
        return;
      }
      const dRoll = roll - s.lastRollRaw;
      s.lastRollRaw = roll;
      s.lastRollAt = now;
      onRollDelta(clamp(dRoll, -30, 30), now);
      const rr = ev.rotationRate;
      if (rr && rr.alpha != null) {
        const dt = clamp((now - (s.motionLastAt || now)) / 1000, 0.001, 0.1);
        onYawDelta(clamp(rr.alpha * dt, -40, 40), now);
      }
      s.motionLastAt = now;
      onPitchSample(pitch, now);
    };

    const startListening = () => {
      if (s.listening) return;
      if ("DeviceOrientationEvent" in window) {
        window.addEventListener("deviceorientation", handleOrientation);
      }
      if ("DeviceMotionEvent" in window) {
        window.addEventListener("devicemotion", handleMotion);
      }
      s.listening = true;
    };

    // Auto-start listening (permission prompt happens from the start button).
    startListening();

    const requestAndListen = async () => {
      try {
        const DOE = window.DeviceOrientationEvent as unknown as {
          requestPermission?: () => Promise<string>;
        };
        if (typeof DOE?.requestPermission === "function") {
          const res = await DOE.requestPermission();
          if (res === "granted") startListening();
        }
      } catch {
        // fall back to touch/keyboard play
      }
    };
    (window as unknown as { __flipSkateRequestMotion?: () => void }).__flipSkateRequestMotion =
      requestAndListen;

    return () => {
      window.removeEventListener("deviceorientation", handleOrientation);
      window.removeEventListener("devicemotion", handleMotion);
      delete (window as unknown as { __flipSkateRequestMotion?: () => void }).__flipSkateRequestMotion;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const requestMotion = () => {
    const fn = (window as unknown as { __flipSkateRequestMotion?: () => void }).__flipSkateRequestMotion;
    fn?.();
  };

  // ----- keyboard: ollie edge + held spin (D/A/E/Q) -----
  useEffect(() => {
    if (keys.jump && !lastOllieKeyRef.current) tryOllie();
    lastOllieKeyRef.current = keys.jump;
    heldRef.current.kick = keys.moveRight;
    heldRef.current.heel = keys.moveLeft;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys.jump, keys.moveLeft, keys.moveRight]);

  // ----- load best once -----
  useEffect(() => {
    let loaded = readGameRecord(GAME_ID)?.best ?? 0;
    try {
      const legacy = Number(window.localStorage.getItem(LEGACY_BEST_KEY)) || 0;
      if (legacy > loaded) {
        loaded = legacy;
        writeGameRecord(GAME_ID, { best: legacy, progress: legacy });
      }
    } catch {
      // storage blocked — best just won't persist
    }
    setBest(loaded);
    resetWorld();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ----- start / restart -----
  const startGame = () => {
    playingRef.current = true;
    groundedRef.current = true;
    inAirRef.current = false;
    vyRef.current = 0;
    heightRef.current = 0;
    speedRef.current = 0;
    distRef.current = 0;
    scoreRef.current = 0;
    comboMultRef.current = 1;
    comboTimerRef.current = 0;
    flipsRef.current = 0;
    airTimeRef.current = 0;
    lastOllieAtRef.current = 0;
    boardAngleRef.current = 0;
    boardTwistRef.current = 0;
    boardSpinVelRef.current = 0;
    boardTwistVelRef.current = 0;
    boardSpinTargetRef.current = 0;
    boardTwistTargetRef.current = 0;
    bailFlashAtRef.current = 0;
    madeGroundAtRef.current = 0;
    biomeRef.current = 0;
    setScore(0);
    setLives(3);
    setComboMult(1);
    setComboTtl(0);
    setPopup(null);
    setGameOver(false);
    setPlaying(true);
    setBiome(0);
    resetWorld();
    resetFlipSensor();
    flightRef.current = { flipPeak: 0, shovePeak: 0, rollDir: 0, shoveDir: 0 };
    playSoundEffect("/v1/sfx/short/start.mp3", 0.7);
    showSnackbar("Tap, SPACE, or flick your phone up to ollie — then roll 360° in the air!", 3200);
  };

  const handleStart = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    if (playingRef.current) {
      playSoundEffect("/v1/sfx/short/badbip.wav");
      showSnackbar("Already skating!");
      return;
    }
    requestMotion();
    startGame();
  };

  // ----- main loop -----
  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const skater = skaterRef.current;
    const board = boardRef.current;
    if (!skater || !board) return;

    const s = sensorRef.current;

    if (!playingRef.current || pausedRef.current) {
      // idle/menu cruise: board gently bobs, world scrolls slowly
      if (!gameOver) menuTimeRef.current += dt;
      const t = menuTimeRef.current;
      if (!playingRef.current && !gameOver) {
        boardAngleRef.current = Math.sin(t * 1.4) * 0.12;
        heightRef.current = Math.abs(Math.sin(t * 2.2)) * 0.06;
      } else if (gameOver) {
        heightRef.current = 0;
        boardAngleRef.current = damp(boardAngleRef.current, 0, 8, dt);
      }
      skater.position.set(SKATER_X, GROUND_Y, 0);
      board.rotation.set(boardAngleRef.current, boardTwistRef.current, 0);
      if (board.children[1]) board.children[1].rotation.x = boardTwistRef.current * 0.5;
      return;
    }

    // --- speed / distance ---
    const baseSpeed = 6.5 + Math.min(4.5, distRef.current * 0.012);
    speedRef.current = damp(speedRef.current, baseSpeed, 0.6, dt);
    const speed = speedRef.current;
    distRef.current += speed * dt;

    const nextBiome = biomeIndexAt(distRef.current);
    if (nextBiome !== biomeRef.current) {
      biomeRef.current = nextBiome;
      setBiome(nextBiome);
      showSnackbar(`${BIOMES[nextBiome].name} — keep rolling!`, 1600);
    }

    // --- combo timer ---
    if (comboTimerRef.current > 0) {
      comboTimerRef.current -= dt;
      if (comboTimerRef.current <= 0) {
        comboMultRef.current = 1;
        refreshComboUi();
      }
    }

    // --- held keyboard/touch spin feeds the same accumulation ---
    const held = heldRef.current;
    const nowMs = performance.now();
    if (held.kick) onRollDelta(420 * dt, nowMs);
    if (held.heel) onRollDelta(-420 * dt, nowMs);
    if (held.twistL) onYawDelta(-300 * dt, nowMs);
    if ((heldRef.current as { twistR?: boolean }).twistR) onYawDelta(300 * dt, nowMs);

    // --- board spin easing ---
    boardAngleRef.current += boardSpinVelRef.current * dt;
    boardSpinVelRef.current = damp(boardSpinVelRef.current, boardSpinTargetRef.current * 14, 6, dt);
    boardTwistRef.current += boardTwistVelRef.current * dt;
    boardTwistVelRef.current = damp(boardTwistVelRef.current, boardTwistTargetRef.current * 10, 6, dt);

    // --- airborne physics ---
    if (inAirRef.current) {
      airTimeRef.current += dt;
      vyRef.current -= GRAVITY * dt;
      heightRef.current += vyRef.current * dt;
      boardSpinTargetRef.current = s.flipping ? s.flipDir : boardSpinTargetRef.current * Math.pow(0.05, dt);
      boardTwistTargetRef.current = s.shoving ? s.shoveDir : boardTwistTargetRef.current;
      if (heightRef.current <= 0) {
        heightRef.current = 0;
        land();
      }
    } else {
      heightRef.current = 0;
      boardSpinTargetRef.current = 0;
      boardTwistTargetRef.current = 0;
      const snap = Math.round(boardAngleRef.current / (Math.PI * 2)) * Math.PI * 2;
      boardAngleRef.current = damp(boardAngleRef.current, snap, 10, dt);
      const snapT = Math.round(boardTwistRef.current / (Math.PI * 2)) * Math.PI * 2;
      boardTwistRef.current = damp(boardTwistRef.current, snapT, 10, dt);
    }

    // --- flip expiry ---
    if (s.flipping && nowMs - s.flipLastAt > FLIP_WINDOW_MS) resetFlipSensor();
    if (s.shoving && nowMs - s.shoveLastAt > FLIP_WINDOW_MS) {
      s.shoving = false;
      s.shoveAngle = 0;
      s.shoveDir = 0;
    }

    // --- obstacles move toward the skater ---
    for (const o of obstaclesRef.current) o.z += speed * dt;

    const landedAgo = performance.now() - madeGroundAtRef.current;
    const justLanded = landedAgo < 450;
    let removed = false;
    for (let i = obstaclesRef.current.length - 1; i >= 0; i--) {
      const o = obstaclesRef.current[i];
      if (o.z > 3.2 && !o.scored) o.scored = true;
      if (o.z > 4.5) {
        obstaclesRef.current.splice(i, 1);
        removed = true;
        const gap = 9 + Math.random() * 5 + Math.min(3, distRef.current * 0.01);
        spawnObstacle(-Math.max(16, 8 + gap + obstaclesRef.current.length * 2));
      }
    }

    // grounded collision (skipped briefly after landing a trick)
    if (!inAirRef.current && !justLanded) {
      for (const o of obstaclesRef.current) {
        if (o.hit) continue;
        const size = OBSTACLE_SIZE[o.kind];
        const inZ = o.z - size.d / 2 < 0.55 && o.z + size.d / 2 > -0.55;
        if (inZ) {
          o.hit = true;
          bailRef.current("You clipped the obstacle. Ollie over it!");
          break;
        }
      }
    }

    if (removed || obstaclesRef.current.length) {
      setObstacles((prev) =>
        prev.length === obstaclesRef.current.length &&
        prev.every((p, i) => p.id === obstaclesRef.current[i].id && p.z === obstaclesRef.current[i].z && p.hit === obstaclesRef.current[i].hit)
          ? prev
          : obstaclesRef.current.map((o) => ({ ...o }))
      );
    }

    // --- poses ---
    skater.position.set(SKATER_X, GROUND_Y + heightRef.current, 0);
    board.rotation.set(boardAngleRef.current, boardTwistRef.current, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  });

  // ----- HUD: score/playing HUD, touch pad, game-over overlay -----
  useLayoutEffect(() => {
    if (gameOver) {
      setHud(
        <div className={styles.gameOver} style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}>
          <p className={styles.gameOverTitle}>Session over</p>
          <p className={styles.gameOverCopy}>You bailed 3 times — {Math.round(distRef.current)}m ridden</p>
          <p className={styles.gameOverScore}>{toScore(score)}</p>
          {best > 0 && <p className={styles.gameOverBest}>BEST {toScore(best)}</p>}
          <button className={styles.restart} type="button" onClick={startGame}>
            Skate again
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
        <div className={styles.statusCol}>
          <span>
            {"♥".repeat(Math.max(0, lives))}{"♡".repeat(Math.max(0, 3 - lives))} · {BIOMES[biome].name}
          </span>
          <span className={comboMult > 1 ? styles.comboHot : undefined}>
            COMBO x{comboMult}
            {comboMult > 1 ? ` · +${toScore(TRICK_POINTS.kickflip * comboMult)}` : ""}
          </span>
          <div className={styles.comboBar}>
            <i style={{ width: `${clamp((comboTtl / COMBO_WINDOW_S) * 100, 0, 100)}%` }} />
          </div>
        </div>
        {/* trick popup + flip meter live here (DOM channel) — they must NOT be
            rendered inside the R3F tree, where <div> throws
            "Div is not part of the THREE namespace" and kills the page. */}
        {popup && (
          <div key={popup.key} className={styles.bigPop} aria-hidden="true">
            <div className={styles.bigPopText}>{popup.text}</div>
            <div className={styles.bigPopSub}>{popup.sub}</div>
          </div>
        )}
        {flipPct > 0 && (
          <div className={styles.flipMeter} aria-hidden="true">
            <div
              className={styles.flipRing}
              style={{ ["--p" as string]: String(clamp(flipPct / 360, 0, 1)) }}
            >
              <div className={styles.flipInner}>
                <span>{flipPct}°</span>
                <small>{flipPct >= 360 ? "LOCKED!" : flipPct >= 180 ? "KEEP ROLLING" : "FLIP"}</small>
              </div>
            </div>
          </div>
        )}
        <div className={styles.pad}>
          <div className={styles.padLeft}>
            <button
              className={styles.padBtn}
              type="button"
              aria-label="Heelflip (roll left)"
              onPointerDown={(e) => {
                e.preventDefault();
                if (!playingRef.current || pausedRef.current) return;
                heldRef.current.heel = true;
              }}
              onPointerUp={() => (heldRef.current.heel = false)}
              onPointerLeave={() => (heldRef.current.heel = false)}
              onPointerCancel={() => (heldRef.current.heel = false)}
            >
              ←<small>HEEL</small>
            </button>
            <button
              className={styles.padBtn}
              type="button"
              aria-label="Shove-it (twist)"
              onPointerDown={(e) => {
                e.preventDefault();
                if (!playingRef.current || pausedRef.current) return;
                heldRef.current.twistL = true;
              }}
              onPointerUp={() => (heldRef.current.twistL = false)}
              onPointerLeave={() => (heldRef.current.twistL = false)}
              onPointerCancel={() => (heldRef.current.twistL = false)}
            >
              ↻<small>SHOVE</small>
            </button>
            <button
              className={styles.padBtn}
              type="button"
              aria-label="Kickflip (roll right)"
              onPointerDown={(e) => {
                e.preventDefault();
                if (!playingRef.current || pausedRef.current) return;
                heldRef.current.kick = true;
              }}
              onPointerUp={() => (heldRef.current.kick = false)}
              onPointerLeave={() => (heldRef.current.kick = false)}
              onPointerCancel={() => (heldRef.current.kick = false)}
            >
              →<small>KICK</small>
            </button>
          </div>
          <button
            className={`${styles.padBtn} ${styles.ollieBtn}`}
            type="button"
            aria-label="Ollie"
            onPointerDown={(e) => {
              e.preventDefault();
              if (!playingRef.current || pausedRef.current) return;
              tryOllie();
            }}
          >
            OLLIE<small>tap / space</small>
          </button>
        </div>
      </div>
    );

    return () => setHud(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [best, biome, comboMult, comboTtl, flipPct, gameOver, lives, playing, popup, score, setHud]);

  // trick popup auto-hide + combo bar drain
  useEffect(() => {
    if (!popup) return;
    const t = window.setTimeout(() => setPopup(null), 1100);
    return () => window.clearTimeout(t);
  }, [popup]);

  useEffect(() => {
    if (!playing) return;
    const iv = window.setInterval(() => {
      if (comboTimerRef.current > 0) setComboTtl(comboTimerRef.current);
    }, 120);
    return () => window.clearInterval(iv);
  }, [playing]);

  const biomeNow = BIOMES[biome];

  return (
    <>
      {phase === "start" ? (
        <GameHud score={score} best={best} playing={playing} prompt="Flip" />
      ) : null}
      {phase === "play" ? (
        <FlipSkatePlayCamera heightRef={heightRef} />
      ) : (
        <FlipSkateIdleCamera phase={phase === "over" ? "over" : "start"} />
      )}

      {phase === "start" && (
        <>
          <SolidBox
            args={[1.5, 0.3, 0.75]}
            color="#0099ff"
            position={[0, 0.2, AESOP_START_Z]}
            onClick={handleStart}
          />
          <Text color="#123" fontSize={0.22} position={[0, 0.55, AESOP_START_Z]} anchorX="center" onClick={handleStart}>
            Click the BLUE Button to Skate
          </Text>
        </>
      )}

      {/* ground / track */}
      <SolidBox args={[7, 0.16, 60]} color={biomeNow.floor} position={[0, -0.08, -14]} receiveShadow />
      <SolidBox args={[0.14, 0.04, 60]} color={biomeNow.line} position={[-1.6, 0.02, -14]} />
      <SolidBox args={[0.14, 0.04, 60]} color={biomeNow.line} position={[1.6, 0.02, -14]} />
      {/* dashed center line segments (scroll illusion via skater/bob is enough; dashes are static props below) */}
      {[-8, -14, -20, -26, -32].map((z) => (
        <SolidBox key={`dash-${z}`} args={[0.16, 0.03, 1.4]} color="#ffffff" position={[0, 0.015, z]} opacity={0.85} />
      ))}

      {/* skater + board */}
      <group ref={skaterRef} position={[SKATER_X, GROUND_Y, 0]}>
        <LowPolyPerson shirt="#ff5a3c" scale={0.95} />
        {/* board group: spins on X (flip), yaws on Y (shove-it) */}
        <group ref={boardRef} position={[0, BOARD_TOP, 0]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[1.15, 0.07, 0.34]} />
            <meshStandardMaterial color="#ffb02e" />
          </mesh>
          <mesh position={[0, 0.045, 0]} castShadow>
            <boxGeometry args={[1.15, 0.02, 0.34]} />
            <meshStandardMaterial color="#ff5a3c" />
          </mesh>
          <SolidCylinder args={[0.07, 0.07, 0.06, 12]} color="#f5f1ff" position={[-0.36, -0.07, 0]} rotation={[Math.PI / 2, 0, 0]} />
          <SolidCylinder args={[0.07, 0.07, 0.06, 12]} color="#f5f1ff" position={[0.36, -0.07, 0]} rotation={[Math.PI / 2, 0, 0]} />
        </group>
      </group>

      {/* obstacles */}
      {obstacles.map((o) =>
        o.kind === "box" ? (
          <group key={o.id} position={[0, 0, o.z]}>
            <SolidBox args={[OBSTACLE_SIZE.box.w, OBSTACLE_SIZE.box.h, OBSTACLE_SIZE.box.d]} color={o.hit ? "#ff4d6d" : "#8a6a3b"} position={[0, OBSTACLE_SIZE.box.h / 2, 0]} />
          </group>
        ) : (
          <group key={o.id} position={[0, 0, o.z]}>
            <mesh position={[0, OBSTACLE_SIZE.cone.h / 2, 0]} castShadow receiveShadow>
              <coneGeometry args={[0.3, OBSTACLE_SIZE.cone.h, 12]} />
              <meshStandardMaterial color={o.hit ? "#ff4d6d" : "#ff5a3c"} />
            </mesh>
            <SolidBox args={[0.52, 0.08, 0.52]} color="#c73e28" position={[0, 0.04, 0]} />
          </group>
        )
      )}

      {/* in-scene biome label while playing */}
      {playing && (
        <Text color="#123" fontSize={0.42} position={[0, 2.2, -12]} anchorX="center">
          {biomeNow.name}
        </Text>
      )}

    </>
  );
}

const AESOP_START_Z = 3.55;

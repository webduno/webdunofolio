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
import {
  buildExportJson,
  buildGestureProfile,
  DEFAULT_THRESHOLDS,
  PRACTICE_PATTERNS,
  PRACTICE_BUILD_VERSION,
  summarizeProfile,
  type GestureProfile,
  type PracticePattern,
  type PracticeSample,
  type PracticeSaveData,
} from "./practice";
import styles from "./flip-skate.module.css";

// ---------------------------------------------------------------------------
// constants
// ---------------------------------------------------------------------------
const GAME_ID = "flip-skate";
const LEGACY_BEST_KEY = "flipSkate360Best";

const SKATER_X = 0; // skater rides at world 0; track + obstacles move toward him
const GROUND_Y = 0;
const BOARD_TOP = 0.16; // coin/board rest height above the ground plane
const GRAVITY = 19;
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
const COMBO_WINDOW_S = 4;

// Practice sampling: keep a rolling window so the launch flick (which
// happens just before free-fall) and the catch are both in the recording.
const PRACTICE_PRE_MS = 350;
const PRACTICE_POST_MS = 450;
const PRACTICE_MAX_MS = 6000;
const PRACTICE_POINT_EVERY_MS = 33;

// brisker pace (was a slower 4.2 base; original design was 6.5 + up to 4.5)
const SPEED_BASE = 5.2;
const SPEED_RAMP = 2.8;
const SPEED_RAMP_PER_M = 0.008;

// calibration: gestures are measured relative to the pose the player
// holds flat at start, with a dead-zone so hand wobble does nothing.
const CAL_FLAT_HOLD_MS = 600; // must stay flat this long to lock zero
const CAL_FLAT_MAX_TILT = 14; // degrees from flat (either axis) counts as flat
const CAL_DEAD_ZONE_DEG = 6; // ignore total drift inside this band
const ROLL_START_MIN_DEG = 9; // a real roll must be this far from zero first
const ROLL_RATE_MIN_DEG_S = 140; // …and moving at least this fast (a flick, not a lean)
const GYRO_FLIP_MIN_DEG_S = 240; // airborne gyro spin needed to start/count a flip
const GYRO_FLIP_LOCK_MIN_DEG_S = 120; // spin needed to lock the flip direction vector
// a tossed phone is in free-fall: |accel incl. gravity| sits near 0 while a
// held phone always reads ~9.8 m/s² no matter how it rotates.
const FREE_FALL_MAX_G = 4.0; // below this (m/s²) the phone is not in the hand
const FREE_FALL_END_G = 5.5; // caught again once back above this
const FREE_FALL_CONFIRM_MS = 40; // low-g must hold this long to count as a toss
const TOSS_OLLIE_VY = 10.8; // a throw buys a longer flight than a flick ollie
const TOSS_MAX_AIR_S = 1.7; // cap on holding the skater up while the phone is tossed
const PITCH_OLLIE_MIN_DEG_S = 340; // pitch flick needed to ollie (was 260)
const YAW_START_MIN_DEG = 12;

const TRICK_POINTS = { ollie: 10, shoveit: 60, kickflip: 100, heelflip: 100 } as const;
type TrickKey = keyof typeof TRICK_POINTS;
type Phase = "start" | "play" | "over";
// "run" = obstacles + 3 lives. "line" = no obstacles, no lives: just chain
// tricks into a line until you tap Finish; the line score is recorded then.
type GameMode = "run" | "line";
const TRICK_LABELS: Record<TrickKey, string> = {
  ollie: "Ollie",
  shoveit: "Shove-it",
  kickflip: "Kickflip",
  heelflip: "Heelflip",
};

type Obstacle = {
  id: number;
  kind: "box" | "cone";
  z: number;
  hit: boolean;
  scored: boolean;
  // spawn order within the run — 0 and 1 are the tutorial obstacles that
  // get the 3·2·1 jump countdown helper.
  seq: number;
};

const OBSTACLE_SIZE = {
  box: { w: 0.78, h: 0.55, d: 0.6 },
  cone: { w: 0.5, h: 0.68, d: 0.5 },
} as const;

// ---------------------------------------------------------------------------
// small helpers (shared math first: clamp/damp/toScore/keepBest/pick)
// ---------------------------------------------------------------------------
// matchMedia per frame is surprisingly pricey on phones — resolve once.
let mobilePlayCache: boolean | null = null;
function isMobilePlay() {
  if (mobilePlayCache === null) {
    mobilePlayCache =
      typeof window !== "undefined" && window.matchMedia("(max-width: 768px)").matches;
  }
  return mobilePlayCache;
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

// --- quaternion orientation math -------------------------------------------
// DeviceOrientation alpha/beta/gamma are Euler angles: a real 360° end-over-
// end flip folds through ±180 seams and its Euler deltas cancel to ~0 (the
// reason shove-its recorded clean 180°/360° yaw travel but kickflips read
// ~0° travel — measured on a real phone whose browser sends no gyro
// rotationRate at all). The relative rotation between two absolute poses,
// expressed as axis-angle in the phone frame, has no seam: a full flip
// integrates to a full turn. This is the fallback integrator for phones
// without rotationRate; gyro remains primary where present.
type Quat = { w: number; x: number; y: number; z: number };

function eulerToQuat(alphaDeg: number, betaDeg: number, gammaDeg: number): Quat {
  const a = (alphaDeg * Math.PI) / 180 / 2;
  const b = (betaDeg * Math.PI) / 180 / 2;
  const g = (gammaDeg * Math.PI) / 180 / 2;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const cb = Math.cos(b);
  const sb = Math.sin(b);
  const cg = Math.cos(g);
  const sg = Math.sin(g);
  // q = qz(alpha) * qx(beta) * qy(gamma) — the W3C deviceorientation order.
  const q = {
    w: ca * cb * cg - sa * sb * sg,
    x: ca * sb * cg - sa * cb * sg,
    y: ca * cb * sg + sa * sb * cg,
    z: sa * cb * cg + ca * sb * sg,
  };
  const mag = Math.hypot(q.w, q.x, q.y, q.z) || 1;
  return { w: q.w / mag, x: q.x / mag, y: q.y / mag, z: q.z / mag };
}

function quatConjugate(q: Quat): Quat {
  return { w: q.w, x: -q.x, y: -q.y, z: -q.z };
}

function quatMultiply(a: Quat, b: Quat): Quat {
  return {
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  };
}

// Relative rotation from pose `from` to pose `to`, as an axis-angle vector
// (degrees) in the `from` (phone) frame: component axes map to
// x = gamma roll, y = beta pitch, z = alpha yaw.
function quatDeltaDeg(from: Quat, to: Quat): { x: number; y: number; z: number } {
  let dq = quatMultiply(quatConjugate(from), to);
  if (dq.w < 0) dq = { w: -dq.w, x: -dq.x, y: -dq.y, z: -dq.z };
  const vecMag = Math.hypot(dq.x, dq.y, dq.z);
  if (vecMag < 1e-9) return { x: 0, y: 0, z: 0 };
  const angleRad = 2 * Math.atan2(vecMag, dq.w);
  const scale = (angleRad * 180) / Math.PI / vecMag;
  return { x: dq.x * scale, y: dq.y * scale, z: dq.z * scale };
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
    // R3F cameras are updated in place inside useFrame. Only rebuild the
    // projection when the fov actually changes — doing it every frame is
    // pure waste on a phone.
    const nextFov = phase === "over" ? (mobile ? 62 : 52) : mobile ? 64 : 54;
    // eslint-disable-next-line react-hooks/immutability
    if (camera.fov !== nextFov) {
      // eslint-disable-next-line react-hooks/immutability
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }
    // eslint-disable-next-line react-hooks/immutability
    camera.position.x += (position[0] - camera.position.x) * 0.08;
    camera.position.y += (position[1] - camera.position.y) * 0.08;
    camera.position.z += (position[2] - camera.position.z) * 0.08;
    camera.lookAt(look[0], look[1], look[2]);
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
  const flipPctAtRef = useRef(0); // throttle setFlipPct to ~20/s
  const obstaclesRef = useRef<Obstacle[]>([]);
  const obstacleGroupsRef = useRef(new Map<number, Group>());
  const nextIdRef = useRef(1);
  const spawnSeqRef = useRef(0);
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
    // calibration (relative-to-flat detection)
    calibrated: false,
    waitingFlat: false, // user tapped start; game begins once flat is held
    flatSince: 0, // first timestamp the phone was seen flat (<-> 0 = not flat)
    zero: { yaw: 0, pitch: 0, roll: 0 }, // pose captured while flat
    relPrev: null as { yaw: number; pitch: number; roll: number } | null, // last relative pose
    relRawPrev: null as { yaw: number; pitch: number; roll: number } | null, // last RAW absolute pose
    relSince: 0, // timestamp of last relative sample (for rates)
    rollRate: 0, // smoothed deg/s — a flick must clear ROLL_RATE_MIN_DEG_S
    gyroRollRate: 0, // DeviceMotion rotationRate.gamma (deg/s), smoothed
    gyroYawRate: 0, // DeviceMotion rotationRate.alpha (deg/s), smoothed
    gyroPitchRate: 0, // DeviceMotion rotationRate.beta (deg/s), smoothed
    gyroLastAt: 0,
    // thrown-phone state: free-fall window spent away from the hand
    tossActive: false, // phone currently in free-fall (thrown)
    tossSince: 0, // first low-g sample of this toss
    tossOllieAt: 0, // when the toss launched the skater (0 = not yet)
    tossSpinAxis: 0 as -1 | 0 | 1, // dominate gyro axis captured when the throw started
    tossSpinSign: 0,
    gyroSeenAt: 0, // last rotationRate sample — while fresh, gyro owns airborne flips
    gyroFlipUx: 0, // locked flip direction in the (gamma, beta) gyro plane, unit vector
    gyroFlipUy: 0,
    pitchRate: 0,
    // quaternion-derived angular velocity (deg/s), phone frame:
    // quatRollRate ~ gamma, quatPitchRate ~ beta, quatYawRate ~ alpha.
    quatPrev: null as Quat | null,
    quatPrevAt: 0,
    quatRollRate: 0,
    quatPitchRate: 0,
    quatYawRate: 0,
    quatSeenAt: 0, // last orientation pose fed to the quat integrator
    stream: "none" as "none" | "orientation" | "motion", // the ONE stream feeding tricks
    noSensors: false, // desktop / denied: touch+keyboard only
  });

  // flight capture (this ollie's peaks)
  const flightRef = useRef({
    flipPeak: 0,
    shovePeak: 0,
    rollDir: 0,
    shoveDir: 0,
  });

  // practice recorder: armed while a labeled throw is being captured.
  // Samples accumulate in refs only; React state mirrors the step/result
  // for the overlay. Recording never drives tricks (sensor handlers early
  // return from trick logic while practiceRef is set).
  const practiceRef = useRef<{
    active: boolean;
    pattern: PracticePattern | null;
    startedAt: number;
    quietSince: number;
    moved: boolean;
    ended: boolean;
    points: PracticeSample["points"];
    lastPointAt: number;
    peak: { alpha: number; beta: number; gamma: number };
    travel: { alpha: number; beta: number; gamma: number };
    lastRates: { alpha: number; beta: number; gamma: number } | null;
    lastAt: number;
    freeFallStart: number;
    freeFallMaxMs: number;
    // orientation-derived fallback features: used when the phone delivers
    // no gyro rotationRate, so a throw still produces peak/travel numbers.
    eulerPeak: { alpha: number; beta: number; gamma: number };
    eulerTravel: { alpha: number; beta: number; gamma: number };
    lastEuler: { alpha: number; beta: number; gamma: number } | null;
    lastEulerAt: number;
    // quaternion-derived features (seam-free; supersede the Euler ones
    // above whenever orientation is available — Euler a/b/g cancels on
    // a full end-over-end flip, quat delta does not).
    quatPeak: { alpha: number; beta: number; gamma: number };
    quatTravel: { alpha: number; beta: number; gamma: number };
    lastQuat: Quat | null;
    lastQuatAt: number;
    latest: {
      alpha: number | null;
      beta: number | null;
      gamma: number | null;
      ax: number | null;
      ay: number | null;
      az: number | null;
    };
    livePubAt: number;
  }>({
    active: false,
    pattern: null,
    startedAt: 0,
    quietSince: 0,
    moved: false,
    ended: false,
    points: [],
    lastPointAt: 0,
    peak: { alpha: 0, beta: 0, gamma: 0 },
    travel: { alpha: 0, beta: 0, gamma: 0 },
    lastRates: null,
    lastAt: 0,
    freeFallStart: 0,
    freeFallMaxMs: 0,
    eulerPeak: { alpha: 0, beta: 0, gamma: 0 },
    eulerTravel: { alpha: 0, beta: 0, gamma: 0 },
    lastEuler: null,
    lastEulerAt: 0,
    quatPeak: { alpha: 0, beta: 0, gamma: 0 },
    quatTravel: { alpha: 0, beta: 0, gamma: 0 },
    lastQuat: null,
    lastQuatAt: 0,
    latest: { alpha: null, beta: null, gamma: null, ax: null, ay: null, az: null },
    livePubAt: 0,
  });
  const practiceSamplesRef = useRef<PracticeSample[]>([]);
  // game mode + line-mode bookkeeping (refs; React state mirrors words)
  const modeRef = useRef<GameMode>("run");
  const lineTricksRef = useRef<TrickKey[]>([]);
  const [lineBest, setLineBest] = useState(0);
  const [lineTricks, setLineTricks] = useState<TrickKey[]>([]);
  // live-computed thresholds: practice profile when present, else defaults.
  const thresholdsRef = useRef({ ...DEFAULT_THRESHOLDS });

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
  // 3·2·1·JUMP countdown for the first two obstacles of a run ("", "3", "2",
  // "1", "JUMP!"). Driven from the frame loop; only set on step change.
  const [jumpHint, setJumpHint] = useState("");
  const jumpHintRef = useRef("");
  const [obstacles, setObstacles] = useState<Obstacle[]>([]);
  const [biome, setBiome] = useState(0);
  // calibration UI (start phase only): "idle" = sensors not armed yet,
  // "flat" = waiting for the phone to be laid flat, "tilt" = held but not flat.
  const [calState, setCalState] = useState<"idle" | "flat" | "tilt" | "done">("idle");
  // practice mode UI (start phase only)
  const [practiceStep, setPracticeStep] = useState(-1); // -1 = off, else pattern index / summary
  const practiceStepRef = useRef(-1);
  practiceStepRef.current = practiceStep;
  // True when the player tapped Record before flat calibration finished:
  // the recorder then arms itself the moment calibration completes,
  // instead of silently never recording (the other ×0 trap).
  const practiceArmPendingRef = useRef(false);
  // live meter while recording: latest peak spin the recorder has heard.
  const [practiceLivePeak, setPracticeLivePeak] = useState(0);
  const [practiceSummary, setPracticeSummary] = useState<string[] | null>(null);
  const [practiceProfile, setPracticeProfile] = useState<GestureProfile | null>(null);
  const [practiceCounts, setPracticeCounts] = useState<Record<string, number>>({});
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
    s.tossSpinAxis = 0;
    s.tossSpinSign = 0;
    s.gyroFlipUx = 0;
    s.gyroFlipUy = 0;
    s.quatRollRate = 0;
    s.quatPitchRate = 0;
    s.quatYawRate = 0;
    setFlipPct(0);
  };

  const showPopup = (text: string, sub: string) => {
    setPopup({ text, sub, key: Date.now() });
  };

  const refreshComboUi = () => {
    setComboMult(comboMultRef.current);
    setComboTtl(comboTimerRef.current);
  };

  // ----- practice mode: labeled gesture capture + personal profile -----
  const persistPractice = (samples: PracticeSample[], profile: GestureProfile | null) => {
    practiceSamplesRef.current = samples;
    if (profile) thresholdsRef.current = { ...profile.thresholds };
    setPracticeProfile(profile);
    const counts: Record<string, number> = {};
    for (const smp of samples) counts[smp.pattern] = (counts[smp.pattern] ?? 0) + 1;
    setPracticeCounts(counts);
    const prevLineBest = Number(readGameRecord<PracticeSaveData>(GAME_ID)?.save?.lineBest) || 0;
    const save: PracticeSaveData = { profile, samples, lineBest: prevLineBest };
    writeGameRecord<PracticeSaveData>(GAME_ID, { save });
  };

  const loadPractice = () => {
    const rec = readGameRecord<PracticeSaveData>(GAME_ID);
    const save = rec?.save ?? null;
    const samples = Array.isArray(save?.samples) ? save!.samples : [];
    const profile = save?.profile ?? null;
    practiceSamplesRef.current = samples;
    if (profile) thresholdsRef.current = { ...profile.thresholds };
    setPracticeProfile(profile);
    setLineBest(Number(save?.lineBest) || 0);
    const counts: Record<string, number> = {};
    for (const smp of samples) counts[smp.pattern] = (counts[smp.pattern] ?? 0) + 1;
    setPracticeCounts(counts);
  };

  const saveLineBest = (scoreValue: number) => {
    setLineBest((current) => {
      const nb = keepBest(current, scoreValue);
      if (nb !== current) {
        const rec = readGameRecord<PracticeSaveData>(GAME_ID);
        const save: PracticeSaveData = {
          profile: rec?.save?.profile ?? null,
          samples: Array.isArray(rec?.save?.samples) ? rec!.save!.samples : [],
          lineBest: nb,
        };
        writeGameRecord<PracticeSaveData>(GAME_ID, { save });
      }
      return nb;
    });
  };

  const startPracticeCapture = (pattern: PracticePattern) => {
    const p = practiceRef.current;
    const now = performance.now();
    p.active = true;
    p.pattern = pattern;
    p.startedAt = now;
    p.quietSince = now;
    p.moved = false;
    p.ended = false;
    p.points = [];
    p.lastPointAt = 0;
    p.peak = { alpha: 0, beta: 0, gamma: 0 };
    p.travel = { alpha: 0, beta: 0, gamma: 0 };
    p.lastRates = null;
    p.lastAt = now;
    p.freeFallStart = 0;
    p.freeFallMaxMs = 0;
    p.eulerPeak = { alpha: 0, beta: 0, gamma: 0 };
    p.eulerTravel = { alpha: 0, beta: 0, gamma: 0 };
    p.lastEuler = null;
    p.lastEulerAt = now;
    p.quatPeak = { alpha: 0, beta: 0, gamma: 0 };
    p.quatTravel = { alpha: 0, beta: 0, gamma: 0 };
    p.lastQuat = null;
    p.lastQuatAt = now;
  };

  const finishPracticeCapture = () => {
    const p = practiceRef.current;
    if (!p.active || p.ended || !p.pattern) return;
    p.ended = true;
    p.active = false;
    // A throw is real if ANY signal fired: gyro spin, free-fall, or a strong
    // orientation swing. Phones without rotationRate still deliver accel +
    // orientation, so gating on gyro-only `moved` silently dropped every
    // sample (the ×0 bug). Only a totally still recording is discarded.
    const eulerActive =
      p.eulerPeak.alpha > 0 || p.eulerPeak.beta > 0 || p.eulerPeak.gamma > 0;
    const anyMotion = p.moved || p.freeFallMaxMs >= FREE_FALL_CONFIRM_MS || eulerActive;
    if (!anyMotion || p.points.length < 2) {
      showSnackbar("No throw detected — try again, or skip.");
      return;
    }
    // No gyro rates recorded (peak all zero — e.g. rotationRate absent):
    // fall back to orientation-derived features so the sample still
    // carries peak/travel numbers for the profile. Gated on gyro peak,
    // not `moved`, because free-fall also sets moved. Quaternion features
    // win over raw Euler differentiation whenever they exist: Euler
    // a/b/g cancels on a full end-over-end flip (measured: kickflip
    // Euler travel ≈ 0° on a real phone) while quat delta integrates
    // the full turn.
    const gyroPeakMax = Math.max(p.peak.alpha, p.peak.beta, p.peak.gamma);
    const quatActive =
      p.quatPeak.alpha > 0 || p.quatPeak.beta > 0 || p.quatPeak.gamma > 0;
    if (gyroPeakMax === 0 && quatActive) {
      p.peak = { ...p.quatPeak };
      p.travel = { ...p.quatTravel };
    } else if (gyroPeakMax === 0 && eulerActive) {
      p.peak = { ...p.eulerPeak };
      p.travel = { ...p.eulerTravel };
    }
    const entries: [keyof PracticeSample["peak"], number][] = [
      ["alpha", p.peak.alpha],
      ["beta", p.peak.beta],
      ["gamma", p.peak.gamma],
    ];
    const dominant = entries.reduce((best, cur) => (cur[1] > best[1] ? cur : best));
    const dominantTravel = p.travel[dominant[0]];
    const sample: PracticeSample = {
      id: `${p.pattern.id}-${Date.now()}`,
      pattern: p.pattern.id,
      capturedAt: new Date().toISOString(),
      durationMs: Math.round(performance.now() - p.startedAt),
      peak: { ...p.peak },
      travel: { ...p.travel },
      freeFallMs: Math.round(p.freeFallMaxMs),
      dominantAxis: dominant[0],
      dominantSign: dominantTravel >= 0 ? 1 : -1,
      thrown: p.freeFallMaxMs >= FREE_FALL_CONFIRM_MS,
      points: p.points,
    };
    const next = [...practiceSamplesRef.current, sample];
    const profile = buildGestureProfile(next);
    persistPractice(next, profile);
    showSnackbar(
      `${p.pattern.title} saved — peak ${Math.round(sample.peak[sample.dominantAxis])}°/s on ${sample.dominantAxis}.`,
      2200,
    );
    playSoundEffect("/v1/sfx/short/goodbip.wav", 0.8);
  };

  const stopPracticeCapture = () => {
    const p = practiceRef.current;
    if (p.active && !p.ended) finishPracticeCapture();
    p.active = false;
    p.pattern = null;
  };

  const feedPracticeMotion = (ev: DeviceMotionEvent) => {
    const p = practiceRef.current;
    if (!p.active || p.ended) return;
    const now = performance.now();
    const rr = ev.rotationRate;
    const acc = ev.accelerationIncludingGravity;
    if (acc) {
      p.latest.ax = acc.x ?? null;
      p.latest.ay = acc.y ?? null;
      p.latest.az = acc.z ?? null;
    }
    if (rr && rr.alpha != null && rr.beta != null && rr.gamma != null) {
      const dtMs = p.lastAt ? now - p.lastAt : 0;
      const dt = clamp(dtMs / 1000, 0, 0.1);
      if (dt > 0 && p.lastRates) {
        p.travel.alpha += ((rr.alpha + p.lastRates.alpha) / 2) * dt;
        p.travel.beta += ((rr.beta + p.lastRates.beta) / 2) * dt;
        p.travel.gamma += ((rr.gamma + p.lastRates.gamma) / 2) * dt;
      }
      p.lastRates = { alpha: rr.alpha, beta: rr.beta, gamma: rr.gamma };
      p.peak.alpha = Math.max(p.peak.alpha, Math.abs(rr.alpha));
      p.peak.beta = Math.max(p.peak.beta, Math.abs(rr.beta));
      p.peak.gamma = Math.max(p.peak.gamma, Math.abs(rr.gamma));
      const spin = Math.max(Math.abs(rr.alpha), Math.abs(rr.beta), Math.abs(rr.gamma));
      if (spin >= 120) {
        p.moved = true;
        p.quietSince = now;
      }
    }
    if (acc && acc.x != null && acc.y != null && acc.z != null) {
      const g = Math.sqrt(acc.x * acc.x + acc.y * acc.y + acc.z * acc.z);
      if (g < FREE_FALL_MAX_G) {
        // Free-fall alone proves a throw happened — even with no gyro.
        p.moved = true;
        p.quietSince = now;
        if (p.freeFallStart === 0) p.freeFallStart = now;
        p.freeFallMaxMs = Math.max(p.freeFallMaxMs, now - p.freeFallStart);
      } else {
        p.freeFallStart = 0;
      }
      // A hard accel spike (launch flick / catch) also counts as motion,
      // so a held ollie with a weak gyro still registers.
      const jerk = Math.abs(g - 9.81);
      if (jerk >= 8) {
        p.moved = true;
        p.quietSince = now;
      }
    }
    p.lastAt = now;
    pushPracticePoint(now);
    publishPracticeLive(now);
    if (p.moved && now - p.quietSince >= PRACTICE_POST_MS) finishPracticeCapture();
    else if (now - p.startedAt >= PRACTICE_MAX_MS) finishPracticeCapture();
  };

  // Live meter: publish the recorder's peak at most ~10×/s. This is the
  // "is it hearing me?" feedback — if it stays at 0, no sensor stream
  // is reaching the recorder at all.
  const publishPracticeLive = (now: number) => {
    const p = practiceRef.current;
    if (now - p.livePubAt < 100) return;
    p.livePubAt = now;
    const heard = Math.max(
      p.peak.alpha,
      p.peak.beta,
      p.peak.gamma,
      p.eulerPeak.alpha,
      p.eulerPeak.beta,
      p.eulerPeak.gamma,
      p.quatPeak.alpha,
      p.quatPeak.beta,
      p.quatPeak.gamma,
    );
    setPracticeLivePeak(Math.round(heard));
  };

  // One orientation step: absolute poses -> seam-free axis-angle delta +
  // per-axis angular velocity in the phone frame. Shared by practice
  // feature extraction and live trick detection so both measure a throw
  // the same way on phones with no gyro rotationRate.
  const quatStep = (
    prev: Quat | null,
    prevAt: number,
    now: number,
    yaw: number,
    pitch: number,
    roll: number,
  ): { quat: Quat; delta: { x: number; y: number; z: number } | null; rates: { x: number; y: number; z: number } | null } => {
    const quat = eulerToQuat(yaw, pitch, roll);
    if (!prev || !prevAt) return { quat, delta: null, rates: null };
    const dt = clamp((now - prevAt) / 1000, 0.001, 0.1);
    const delta = quatDeltaDeg(prev, quat);
    return {
      quat,
      delta,
      rates: { x: delta.x / dt, y: delta.y / dt, z: delta.z / dt },
    };
  };

  const feedPracticeOrientation = (yaw: number | null, pitch: number | null, roll: number | null) => {
    const p = practiceRef.current;
    if (!p.active || p.ended) return;
    if (yaw != null) p.latest.alpha = yaw;
    if (pitch != null) p.latest.beta = pitch;
    if (roll != null) p.latest.gamma = roll;
    // Orientation angular velocity = fallback motion signal + features.
    // Any real swing (>60°/s on an axis) marks the capture moved, so a
    // phone with orientation but no gyro still records throws.
    const now = performance.now();
    if (yaw != null && pitch != null && roll != null) {
      if (p.lastEuler && p.lastEulerAt) {
        const dt = clamp((now - p.lastEulerAt) / 1000, 0.001, 0.1);
        const dA = angDelta(p.lastEuler.alpha, yaw);
        const dB = angDelta(p.lastEuler.beta, pitch);
        const dG = angDelta(p.lastEuler.gamma, roll);
        const vA = dA / dt;
        const vB = dB / dt;
        const vG = dG / dt;
        p.eulerPeak.alpha = Math.max(p.eulerPeak.alpha, Math.abs(vA));
        p.eulerPeak.beta = Math.max(p.eulerPeak.beta, Math.abs(vB));
        p.eulerPeak.gamma = Math.max(p.eulerPeak.gamma, Math.abs(vG));
        p.eulerTravel.alpha += dA;
        p.eulerTravel.beta += dB;
        p.eulerTravel.gamma += dG;
        if (Math.max(Math.abs(vA), Math.abs(vB), Math.abs(vG)) >= 120) {
          p.moved = true;
          p.quietSince = now;
        }
      }
      p.lastEuler = { alpha: yaw, beta: pitch, gamma: roll };
      p.lastEulerAt = now;
    }
    // Seam-free quaternion features from the same absolute poses.
    if (yaw != null && pitch != null && roll != null) {
      const step = quatStep(p.lastQuat, p.lastQuatAt, now, yaw, pitch, roll);
      p.lastQuat = step.quat;
      p.lastQuatAt = now;
      if (step.delta && step.rates) {
        p.quatTravel.gamma += step.delta.x;
        p.quatTravel.beta += step.delta.y;
        p.quatTravel.alpha += step.delta.z;
        p.quatPeak.gamma = Math.max(p.quatPeak.gamma, Math.abs(step.rates.x));
        p.quatPeak.beta = Math.max(p.quatPeak.beta, Math.abs(step.rates.y));
        p.quatPeak.alpha = Math.max(p.quatPeak.alpha, Math.abs(step.rates.z));
        if (Math.max(Math.abs(step.rates.x), Math.abs(step.rates.y), Math.abs(step.rates.z)) >= 120) {
          p.moved = true;
          p.quietSince = now;
        }
      }
    }
    // Orientation-only phones (no devicemotion) must still finish: push
    // timeline points, publish the live meter, and run the same
    // quiet-after-motion auto-end here.
    pushPracticePoint(now);
    publishPracticeLive(now);
    if (p.moved && now - p.quietSince >= PRACTICE_POST_MS) finishPracticeCapture();
    else if (now - p.startedAt >= PRACTICE_MAX_MS) finishPracticeCapture();
  };

  const pushPracticePoint = (now: number) => {
    const p = practiceRef.current;
    if (p.points.length > 0 && now - p.lastPointAt < PRACTICE_POINT_EVERY_MS) return;
    p.lastPointAt = now;
    p.points.push([
      Math.round(now - p.startedAt),
      p.latest.alpha,
      p.latest.beta,
      p.latest.gamma,
      p.latest.ax,
      p.latest.ay,
      p.latest.az,
      p.lastRates?.alpha ?? null,
      p.lastRates?.beta ?? null,
      p.lastRates?.gamma ?? null,
    ]);
  };

  const exportPracticeJson = () => {
    loadPractice();
    const json = buildExportJson(
      readGameRecord<PracticeSaveData>(GAME_ID)?.save?.profile ?? null,
      practiceSamplesRef.current,
    );
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "flip-skate-practice.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    showSnackbar("Practice JSON downloading — send it over and I'll tune defaults from it!");
  };

  const copyPracticeJson = async () => {
    loadPractice();
    const json = buildExportJson(
      readGameRecord<PracticeSaveData>(GAME_ID)?.save?.profile ?? null,
      practiceSamplesRef.current,
    );
    try {
      await navigator.clipboard.writeText(json);
      showSnackbar("Practice JSON copied to clipboard.");
    } catch {
      showSnackbar("Clipboard blocked — use Export instead.");
    }
  };

  const clearPracticeData = () => {
    stopPracticeCapture();
    persistPractice([], null);
    thresholdsRef.current = { ...DEFAULT_THRESHOLDS };
    showSnackbar("Practice data cleared — defaults restored.");
  };

  const spawnObstacle = (z: number, kind?: Obstacle["kind"]) => {
    const k = kind ?? (Math.random() < 0.5 ? "box" : "cone");
    obstaclesRef.current.push({
      id: nextIdRef.current++,
      kind: k,
      z,
      hit: false,
      scored: false,
      seq: spawnSeqRef.current++,
    });
  };

  const syncObstacleList = () => {
    setObstacles(obstaclesRef.current.map((o) => ({ ...o })));
  };

  const resetWorld = () => {
    obstaclesRef.current = [];
    obstacleGroupsRef.current.clear();
    spawnSeqRef.current = 0;
    // Line mode is obstacle-free by definition.
    if (modeRef.current !== "line") {
      spawnObstacle(-16, "box");
      spawnObstacle(-29, "cone");
      spawnObstacle(-42, "box");
    }
    syncObstacleList();
  };

  const tryOllie = (launchVy = OLLIE_VY) => {
    if (!playingRef.current || pausedRef.current) return;
    if (!groundedRef.current || inAirRef.current) return;
    const now = performance.now();
    if (now - lastOllieAtRef.current < 250) return;
    lastOllieAtRef.current = now;
    inAirRef.current = true;
    groundedRef.current = false;
    vyRef.current = launchVy;
    airTimeRef.current = 0;
    flightRef.current = { flipPeak: 0, shovePeak: 0, rollDir: 0, shoveDir: 0 };

    const s = sensorRef.current;
    s.gyroFlipUx = 0;
    s.gyroFlipUy = 0;
    // Every NEW flight starts with a clean flip slate (see standalone fixes):
    // adopt only a flip that is rolling RIGHT NOW and just started. A thrown
    // phone is already spinning before it leaves the hand, so that window is
    // wider for gyro-driven flips.
    const flipAdoptWindowMs = s.tossActive ? 400 : 120;
    if (s.flipping && now - s.flipLastAt < flipAdoptWindowMs && Math.abs(s.flipAngle) < 120) {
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
    // Line mode: no lives — a bail just breaks the combo. The line goes on.
    if (modeRef.current === "line") {
      bailFlashAtRef.current = performance.now();
      comboMultRef.current = 1;
      comboTimerRef.current = 0;
      refreshComboUi();
      showSnackbar(message, 2600);
      showPopup("BAILED!", "combo lost — keep the line going");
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
      return;
    }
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

    const landedFlipMin = thresholdsRef.current.landedFlipMin;
    const shoveMin = thresholdsRef.current.shoveMin;
    let key: TrickKey;
    if (flipPeak >= landedFlipMin) {
      key = rollDir > 0 ? "kickflip" : "heelflip";
    } else if (shovePeak >= shoveMin) {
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

    if (modeRef.current === "line") {
      lineTricksRef.current = [...lineTricksRef.current, key];
      setLineTricks(lineTricksRef.current);
    }

    const pts = TRICK_POINTS[key] * comboMultRef.current;
    scoreRef.current = toScore(scoreRef.current + pts);
    setScore(scoreRef.current);
    // Run best only tracks run mode; line scores bank via saveLineBest.
    if (modeRef.current !== "line") {
      setBest((current) => {
        const nb = keepBest(current, scoreRef.current);
        if (nb !== current) writeGameRecord(GAME_ID, { best: nb, progress: nb });
        return nb;
      });
    }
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

  // ----- sensor accumulation (calibrated: relative to the flat zero pose) -----
  // A trick only starts after the phone leaves the dead-zone fast enough
  // (a flick, not a lean or hand wobble), then accumulates true travel —
  // reversing properly un-winds it instead of counting 35% back.
  const onRollDelta = (dRoll: number, now: number, relRoll: number) => {
    if (Math.abs(dRoll) < 0.8) return;
    const s = sensorRef.current;
    if (!s.flipping) {
      if (!playingRef.current) return;
      if (!groundedRef.current && !inAirRef.current) return;
      if (Math.abs(relRoll) < ROLL_START_MIN_DEG) return;
      const fastEnough =
        Math.abs(s.rollRate) >= ROLL_RATE_MIN_DEG_S ||
        Math.abs(s.gyroRollRate) >= thresholdsRef.current.gyroFlipMinDegS;
      if (!fastEnough) return;
      s.flipping = true;
      s.flipDir = dRoll > 0 ? 1 : -1;
      s.flipAngle = 0;
      s.flipPeak = 0;
      s.flipStart = now;
    }
    s.flipAngle += dRoll;
    s.flipLastAt = now;
    s.flipPeak = Math.max(s.flipPeak, Math.abs(s.flipAngle) / 360);
    if (inAirRef.current) {
      flightRef.current.flipPeak = Math.max(flightRef.current.flipPeak, s.flipPeak);
      flightRef.current.rollDir = s.flipDir;
      if (now - flipPctAtRef.current > 50) {
        flipPctAtRef.current = now;
        setFlipPct(Math.round(clamp(Math.abs(s.flipAngle), 0, 360)));
      }
    }
  };

  // Gyro rotation-rate integration for a thrown phone. Euler gamma wraps
  // at ±180 and changes meaning when the phone goes upside-down, so a
  // real overhand 360° toss can net to ~0 in gamma space. rotationRate
  // has no seam: while airborne, integrate it directly into flip travel.
  // The dominant in-plane axis (gamma = roll along the screen's long
  // edge, beta = pitch along the short edge) decides kickflip vs heelflip.
  const onGyroSample = (ev: DeviceMotionEvent) => {
    // Practice mode records only — a guided throw must never drive a trick.
    if (practiceRef.current.active) {
      feedPracticeMotion(ev);
      return;
    }
    const rr = ev.rotationRate;
    if (!rr || rr.alpha == null || rr.beta == null || rr.gamma == null) return;

    const s = sensorRef.current;
    const now = performance.now();
    const dt = s.gyroLastAt ? clamp((now - s.gyroLastAt) / 1000, 0.001, 0.1) : 0;
    s.gyroLastAt = now;
    const smooth = (prev: number, next: number) => prev * 0.55 + next * 0.45;
    s.gyroRollRate = smooth(s.gyroRollRate, rr.gamma);
    s.gyroPitchRate = smooth(s.gyroPitchRate, rr.beta);
    s.gyroYawRate = smooth(s.gyroYawRate, rr.alpha);
    s.gyroSeenAt = now;
    if (dt <= 0 || !s.calibrated || !playingRef.current) return;

    // --- thrown phone: free-fall + spin, integrated straight from the gyro ---
    // A toss leaves the hand already spinning, so the spin starts being
    // accumulated the moment low-g is confirmed — before the skater's own
    // flight physics has even launched. That is the whole trick here: the
    // skater goes airborne BECAUSE the phone was thrown, not before it.
    const acc = ev.accelerationIncludingGravity;
    const gMag =
      acc && acc.x != null && acc.y != null && acc.z != null
        ? Math.sqrt(acc.x * acc.x + acc.y * acc.y + acc.z * acc.z)
        : null;

    if (gMag !== null) {
      if (!s.tossActive && gMag < FREE_FALL_MAX_G) {
        if (s.tossSince === 0) s.tossSince = now;
        if (now - s.tossSince >= FREE_FALL_CONFIRM_MS) {
          s.tossActive = true;
          // Capture which way the phone is actually spinning right now —
          // a flip throw is usually dominated by pitch (beta), not roll.
          const rates = [
            { axis: 1 as const, rate: s.gyroRollRate },
            { axis: -1 as const, rate: s.gyroPitchRate },
            { axis: 0 as const, rate: s.gyroYawRate },
          ];
          const dominant = rates.reduce((best, cur) =>
            Math.abs(cur.rate) > Math.abs(best.rate) ? cur : best
          );
          s.tossSpinAxis = dominant.axis;
          s.tossSpinSign = dominant.rate >= 0 ? 1 : -1;
          if (!inAirRef.current && groundedRef.current) {
            tryOllie(TOSS_OLLIE_VY);
            s.tossOllieAt = now;
          }
        }
      } else if (s.tossActive && gMag >= FREE_FALL_END_G) {
        // Caught. The phone is back in the hand = the skater lands now.
        s.tossActive = false;
        s.tossSince = 0;
        s.tossOllieAt = 0;
        if (inAirRef.current) {
          // Force the landing this instant so the accumulated spin is
          // scored, instead of waiting out the flight timer (which was
          // already expiring mid-throw and resetting the board).
          heightRef.current = 0;
          vyRef.current = 0;
          land();
        }
        // The gyro is still spinning down from the throw — stop the
        // pitch-flick path from instantly re-ollieing on the catch,
        // even when gravity already landed the skater before the catch.
        lastOllieAtRef.current = now;
      } else if (gMag >= FREE_FALL_MAX_G) {
        s.tossSince = 0;
      }
    }

    if (s.tossActive || inAirRef.current) {
      // Integrate the dominant-axis spin. Hysteresis: once a flip has
      // started, a slower rate still accumulates it (phones spin down
      // mid-throw), but only in the SAME direction as the throw.
      // No throw (held flick): fall back to whichever gyro axis is
      // spinning hardest right now.
      let spinAxis = s.tossSpinAxis;
      if (!s.tossActive && spinAxis === 0) {
        const candidates = [
          { axis: 1 as const, rate: s.gyroRollRate },
          { axis: -1 as const, rate: s.gyroPitchRate },
          { axis: 0 as const, rate: s.gyroYawRate },
        ];
        spinAxis = candidates.reduce((best, cur) =>
          Math.abs(cur.rate) > Math.abs(best.rate) ? cur : best
        ).axis;
      }
      const spinRate =
        spinAxis === 1
          ? s.gyroRollRate
          : spinAxis === -1
            ? s.gyroPitchRate
            : s.gyroYawRate;
      const spinAbs = Math.abs(spinRate);
      const sameDirection = s.tossSpinSign === 0 || Math.sign(spinRate) === s.tossSpinSign;

      // Roll/pitch spin = flip. Yaw spin = shove-it (below) — never both:
      // feeding yaw into flipAngle too made every shove-it land as a flip.
      if (spinAxis !== 0) {
        // Integrate along the locked spin DIRECTION, not just the largest
        // axis: a diagonal throw (gamma+beta together) otherwise loses
        // ~30% of its rotation and lands just under the flip threshold.
        // The direction is locked when the spin actually starts, not at
        // toss-confirm time (which still shows the launch flick).
        if (!s.flipping && spinAbs >= thresholdsRef.current.gyroFlipMinDegS && sameDirection) {
          s.flipping = true;
          const mag = Math.hypot(s.gyroRollRate, s.gyroPitchRate);
          if (mag >= GYRO_FLIP_LOCK_MIN_DEG_S) {
            s.gyroFlipUx = s.gyroRollRate / mag;
            s.gyroFlipUy = s.gyroPitchRate / mag;
          }
          s.flipDir = s.tossSpinSign === 0 ? Math.sign(spinRate) : s.tossSpinSign;
          s.flipAngle = 0;
          s.flipPeak = 0;
          s.flipStart = now;
        }
        if (s.flipping) {
          // A flip started by the launch pitch flick locks onto the
          // flick's direction (pure pitch) — then the real roll
          // (gamma) projects to ~0 against it and the flip freezes
          // mid-air at whatever angle the flick accumulated. Detect
          // that: current spin dominant on a DIFFERENT axis than the
          // lock while the projection onto the lock is near zero.
          // Carry the accumulated angle over and re-lock (flipPeak is
          // a max, so already-counted travel is never lost).
          const lockProj = s.gyroRollRate * s.gyroFlipUx + s.gyroPitchRate * s.gyroFlipUy;
          const lockStale =
            (s.gyroFlipUx === 0 && s.gyroFlipUy === 0) ||
            (spinAxis === 1 && Math.abs(s.gyroFlipUy) > Math.abs(s.gyroFlipUx) && Math.abs(lockProj) < GYRO_FLIP_LOCK_MIN_DEG_S) ||
            (spinAxis === -1 && Math.abs(s.gyroFlipUx) > Math.abs(s.gyroFlipUy) && Math.abs(lockProj) < GYRO_FLIP_LOCK_MIN_DEG_S);
          if (
            lockStale &&
            spinAbs >= GYRO_FLIP_LOCK_MIN_DEG_S
          ) {
            const mag = Math.hypot(s.gyroRollRate, s.gyroPitchRate);
            if (mag >= GYRO_FLIP_LOCK_MIN_DEG_S) {
              s.gyroFlipUx = s.gyroRollRate / mag;
              s.gyroFlipUy = s.gyroPitchRate / mag;
            }
          }
          const proj =
            s.gyroFlipUx !== 0 || s.gyroFlipUy !== 0
              ? s.gyroRollRate * s.gyroFlipUx + s.gyroPitchRate * s.gyroFlipUy
              : spinRate;
          s.flipAngle += clamp(proj * dt, -60, 60);
          s.flipLastAt = now;
          s.flipPeak = Math.max(s.flipPeak, Math.abs(s.flipAngle) / 360);
          if (inAirRef.current) {
            flightRef.current.flipPeak = Math.max(flightRef.current.flipPeak, s.flipPeak);
            flightRef.current.rollDir = s.flipDir;
            if (now - flipPctAtRef.current > 50) {
              flipPctAtRef.current = now;
              setFlipPct(Math.round(clamp(Math.abs(s.flipAngle), 0, 360)));
            }
          }
        }
      }
      // A yaw-dominant throw is a shove-it, not a flip.
      if (spinAxis === 0) {
        if (!s.shoving && spinAbs >= thresholdsRef.current.gyroFlipMinDegS && sameDirection) {
          s.shoving = true;
          s.shoveDir = Math.sign(spinRate);
          s.shoveAngle = 0;
          s.shoveStart = now;
        }
        if (s.shoving) {
          s.shoveAngle += clamp(spinRate * dt, -60, 60);
          s.shoveLastAt = now;
          if (inAirRef.current) {
            flightRef.current.shovePeak = Math.max(
              flightRef.current.shovePeak,
              Math.abs(s.shoveAngle) / 180
            );
            flightRef.current.shoveDir = s.shoveDir;
          }
        }
      }
      return;
    }

    // Grounded: a hard gyro pitch flick in EITHER direction ollies. The old
    // gate only accepted one sign, so half of all real flicks were dropped.
    if (
      groundedRef.current &&
      !s.flipping &&
      Math.abs(s.gyroPitchRate) >= thresholdsRef.current.pitchOllieMinDegS &&
      now - lastOllieAtRef.current > 350
    ) {
      tryOllie();
    }
  };

  const onYawDelta = (dYaw: number, now: number, relYaw: number) => {
    if (Math.abs(dYaw) < 0.8) return;
    const s = sensorRef.current;
    if (!s.shoving) {
      if (!playingRef.current) return;
      if (!groundedRef.current && !inAirRef.current) return;
      if (Math.abs(relYaw) < YAW_START_MIN_DEG) return;
      s.shoving = true;
      s.shoveDir = dYaw > 0 ? 1 : -1;
      s.shoveAngle = 0;
      s.shoveStart = now;
    }
    s.shoveAngle += dYaw;
    s.shoveLastAt = now;
    if (inAirRef.current) {
      flightRef.current.shovePeak = Math.max(
        flightRef.current.shovePeak,
        Math.abs(s.shoveAngle) / 180
      );
      flightRef.current.shoveDir = s.shoveDir;
    }
  };

  const onRelativeSample = (
    rel: { yaw: number; pitch: number; roll: number },
    now: number,
    raw?: { yaw: number; pitch: number; roll: number }, // raw absolute pose
  ) => {
    // Practice mode records only (orientation half of the sample).
    if (practiceRef.current.active) {
      feedPracticeOrientation(raw?.yaw ?? rel.yaw, raw?.pitch ?? rel.pitch, raw?.roll ?? rel.roll);
      return;
    }
    const s = sensorRef.current;
    if (s.relPrev === null) {
      s.relPrev = { ...rel };
      s.relRawPrev = raw ? { ...raw } : null;
      s.relSince = now;
      return;
    }
    const dt = Math.max(1, now - s.relSince) / 1000;
    s.relSince = now;
    // Deltas MUST come from raw samples: linear smoothing across the
    // ±180° seam lurches hundreds of degrees and destroys accumulation
    // exactly when the player rolls through a full turn. angDelta on raw
    // values is wrap-safe. Smoothed rel is kept only for gates/dead-zone.
    let dRoll: number;
    let dYaw: number;
    let pitchVel: number;
    if (raw && s.relRawPrev) {
      dRoll = angDelta(s.relRawPrev.roll, raw.roll);
      dYaw = angDelta(s.relRawPrev.yaw, raw.yaw);
      pitchVel = angDelta(s.relRawPrev.pitch, raw.pitch) / dt;
    } else {
      dRoll = angDelta(s.relPrev.roll, rel.roll);
      dYaw = angDelta(s.relPrev.yaw, rel.yaw);
      pitchVel = angDelta(s.relPrev.pitch, rel.pitch) / dt;
    }
    s.relPrev = { ...rel };
    if (raw) s.relRawPrev = { ...raw };

    s.rollRate = s.rollRate * 0.65 + (dRoll / dt) * 0.35;
    s.pitchRate = s.pitchRate * 0.65 + pitchVel * 0.35;

    // Quaternion angular velocity from RAW absolute poses (seam-free).
    // On phones with no gyro rotationRate this is the ONLY airborne flip
    // integrator: Euler gamma folds mid-turn and unwinds the total.
    const qStep = raw
      ? quatStep(s.quatPrev, s.quatPrevAt, now, raw.yaw, raw.pitch, raw.roll)
      : null;
    if (qStep) {
      s.quatPrev = qStep.quat;
      s.quatPrevAt = now;
      s.quatSeenAt = now;
      if (qStep.rates) {
        const smoothQ = (prev: number, next: number) => prev * 0.55 + next * 0.45;
        s.quatRollRate = smoothQ(s.quatRollRate, qStep.rates.x);
        s.quatPitchRate = smoothQ(s.quatPitchRate, qStep.rates.y);
        s.quatYawRate = smoothQ(s.quatYawRate, qStep.rates.z);
      }
    }

    // ollie FIRST: a sharp pitch flick while grounded. Either direction —
    // phones pitch both ways depending on which way the wrist snaps. This
    // must not sit behind the roll dead-zone below — during a pure pitch
    // flick rel.roll stays ~0 and the early return would swallow the ollie.
    // Euler pitchRate folds on a hard flick; quat pitch rate does not, so
    // accept whichever source clears the bar (gyro path handles its own).
    const pitchOllieRate = Math.max(Math.abs(s.pitchRate), Math.abs(s.quatPitchRate));
    if (
      groundedRef.current &&
      !s.flipping &&
      pitchOllieRate >= thresholdsRef.current.pitchOllieMinDegS &&
      now - lastOllieAtRef.current > 350
    ) {
      tryOllie();
    }

    // dead-zone: small total drift from zero is just holding the phone.
    // Airborne flips are exempt — a thrown phone passes through flat-relative
    // poses mid-spin, and resetting there would wipe the accumulated travel.
    if (Math.abs(rel.roll) <= CAL_DEAD_ZONE_DEG) {
      if (s.flipping && !inAirRef.current) {
        s.flipping = false;
        s.flipAngle = 0;
        s.flipPeak = 0;
        s.flipDir = 0;
      }
      if (!inAirRef.current) return;
    }
    // While airborne with a live gyro, the gyro owns the flip total.
    // Euler gamma folds past ~90° of roll and past ±180°, so its deltas
    // run BACKWARDS mid-flip and unwind the gyro's accumulated travel —
    // kickflips landed as half-flips while yaw shove-its (no folding)
    // worked fine. Yaw/Euler shove-it is unaffected either way.
    const gyroOwnsFlip = inAirRef.current && now - s.gyroSeenAt < 250;
    const quatOwnsFlip = inAirRef.current && !gyroOwnsFlip && now - s.quatSeenAt < 250;
    if (!gyroOwnsFlip && !quatOwnsFlip) onRollDelta(dRoll, now, rel.roll);
    if (Math.abs(rel.yaw) > CAL_DEAD_ZONE_DEG) onYawDelta(dYaw, now, rel.yaw);

    // Airborne quat integration (no-gyro phones): same direction-locked
    // accumulation as the gyro block, fed by quaternion rates. A yaw-
    // dominant spin is a shove-it; roll/pitch spin is a flip — never both.
    if (quatOwnsFlip && qStep?.delta) {
      const qx = s.quatRollRate;
      const qy = s.quatPitchRate;
      const qz = s.quatYawRate;
      const inPlane = Math.hypot(qx, qy);
      const yawDominant = Math.abs(qz) > inPlane;
      if (!yawDominant && inPlane >= thresholdsRef.current.gyroFlipMinDegS) {
        if (!s.flipping) {
          s.flipping = true;
          const mag = inPlane || 1;
          s.gyroFlipUx = qx / mag;
          s.gyroFlipUy = qy / mag;
          s.flipDir = s.tossSpinSign !== 0 ? s.tossSpinSign : qx !== 0 ? Math.sign(qx) : Math.sign(qy);
          s.flipAngle = 0;
          s.flipPeak = 0;
          s.flipStart = now;
        }
        const proj = qx * s.gyroFlipUx + qy * s.gyroFlipUy;
        s.flipAngle += clamp(proj * dt, -60, 60);
        s.flipLastAt = now;
        s.flipPeak = Math.max(s.flipPeak, Math.abs(s.flipAngle) / 360);
        flightRef.current.flipPeak = Math.max(flightRef.current.flipPeak, s.flipPeak);
        flightRef.current.rollDir = s.flipDir;
        if (now - flipPctAtRef.current > 50) {
          flipPctAtRef.current = now;
          setFlipPct(Math.round(clamp(Math.abs(s.flipAngle), 0, 360)));
        }
      } else if (yawDominant && Math.abs(qz) >= thresholdsRef.current.gyroFlipMinDegS) {
        if (!s.shoving) {
          s.shoving = true;
          s.shoveDir = Math.sign(qz);
          s.shoveAngle = 0;
          s.shoveStart = now;
        }
        s.shoveAngle += clamp(qz * dt, -60, 60);
        s.shoveLastAt = now;
        flightRef.current.shovePeak = Math.max(
          flightRef.current.shovePeak,
          Math.abs(s.shoveAngle) / 180,
        );
        flightRef.current.shoveDir = s.shoveDir;
      }
    }
  };

  // ----- sensor listeners (orientation primary, motion fallback) -----
  useEffect(() => {
    const s = sensorRef.current;

    // Convert an absolute pose to angles relative to the calibrated flat
    // zero. Before calibration, relative == absolute (used only to detect
    // "is it flat yet?").
    const toRelative = (yaw: number, pitch: number, roll: number) => ({
      yaw: s.calibrated ? angDelta(s.zero.yaw, yaw) : yaw,
      pitch: s.calibrated ? angDelta(s.zero.pitch, pitch) : pitch,
      roll: s.calibrated ? angDelta(s.zero.roll, roll) : roll,
    });

    // While waiting for flat, watch absolute tilt (flat = screen up, so
    // pitch and roll both near 0). Held flat long enough -> lock zero pose.
    // setCalState on every sensor tick (~60-120Hz) while tilted was part of
    // the start-of-run jank — only publish real transitions.
    let lastCalPub: "tilt" | "flat" | "done" | null = null;
    const publishCalState = (next: "tilt" | "flat" | "done") => {
      if (lastCalPub === next) return;
      lastCalPub = next;
      setCalState(next);
    };

    const checkCalibration = (yaw: number, pitch: number, roll: number, now: number) => {
      if (!s.waitingFlat || s.calibrated) return;
      const isFlat = Math.abs(pitch) <= CAL_FLAT_MAX_TILT && Math.abs(roll) <= CAL_FLAT_MAX_TILT;
      if (!isFlat) {
        s.flatSince = 0;
        publishCalState("tilt");
        return;
      }
      if (s.flatSince === 0) {
        s.flatSince = now;
        publishCalState("flat");
        return;
      }
      if (now - s.flatSince >= CAL_FLAT_HOLD_MS) {
        s.zero = { yaw, pitch, roll };
        s.calibrated = true;
        s.waitingFlat = false;
        s.relPrev = null;
        s.relRawPrev = null;
        s.rollRate = 0;
        s.pitchRate = 0;
        publishCalState("done");
        showSnackbar("Calibrated — flick up to ollie, then roll to flip!", 2200);
      }
    };

    const handleOrientation = (ev: DeviceOrientationEvent) => {
      if (ev.alpha == null && ev.beta == null && ev.gamma == null) return;
      s.seenOrientation = true;
      // Orientation is strictly better than motion-derived angles, so a
      // *valid* orientation reading claims the stream — even if a stray
      // devicemotion fired first (that race locked us out otherwise).
      if (s.stream !== "orientation") {
        s.stream = "orientation";
        s.relPrev = null;
        s.relRawPrev = null;
        s.lastRollRaw = null;
      }
      s.mode = "orientation";
      s.lastInputAt = performance.now();
      const now = performance.now();
      const roll = ev.gamma == null ? null : angNorm180(ev.gamma);
      const pitch = ev.beta == null ? null : angNorm180(ev.beta);
      const yaw = ev.alpha == null ? null : angNorm180(ev.alpha);
      if (roll === null || pitch === null) return;

      const SMOOTH = 0.35;
      if (s.lastRollRaw === null) {
        s.euler.roll = roll;
        s.euler.pitch = pitch;
        s.euler.yaw = yaw ?? 0;
        s.eulerYawPrev = s.euler.yaw;
        s.lastRollRaw = roll;
        return;
      }
      s.euler.roll = s.euler.roll + (roll - s.euler.roll) * SMOOTH;
      s.euler.pitch = s.euler.pitch + (pitch - s.euler.pitch) * SMOOTH;
      s.euler.yaw = yaw ?? s.euler.yaw;
      s.lastRollRaw = roll;
      s.lastRollAt = now;

      // flat check uses RAW readings (smoothed euler converges too slowly
      // after a tilt -> flat move); the 600ms hold is the debounce.
      if (practiceRef.current.active) {
        feedPracticeOrientation(yaw, pitch, roll);
      }
      checkCalibration(yaw ?? s.euler.yaw, pitch, roll, now);
      if (s.calibrated && (playingRef.current || practiceRef.current.active)) {
        // deltas from RAW (smoothing across the ±180 seam corrupts a
        // 360° roll); smoothed rel only feeds gates/dead-zone.
        onRelativeSample(toRelative(s.euler.yaw, s.euler.pitch, s.euler.roll), now, {
          yaw: yaw ?? s.euler.yaw,
          pitch,
          roll,
        });
      }
    };

    const handleMotion = (ev: DeviceMotionEvent) => {
      // Gyro rotationRate always integrates (airborne flips need it even
      // when orientation owns the pose). Euler pose from motion is fallback
      // only — importing it too double-counted every gesture.
      onGyroSample(ev);
      if (s.stream === "orientation") return;
      const acc = ev.accelerationIncludingGravity;
      if (!acc) return;
      s.seenMotion = true;
      if (s.stream === "none") s.stream = "motion";
      if (s.stream !== "motion") return;
      s.mode = "motion";
      s.lastInputAt = performance.now();
      const now = performance.now();
      const gx = acc.x || 0;
      const gy = acc.y || 0;
      const gz = acc.z || 0;
      const roll = (Math.atan2(gx, Math.max(0.001, Math.abs(gz))) * 180) / Math.PI;
      const pitch = (Math.atan2(-gy, Math.max(0.001, Math.abs(gz))) * 180) / Math.PI;
      s.euler.roll = roll;
      s.euler.pitch = pitch;

      // yaw from gyro when available, else hold last.
      const rr = ev.rotationRate;
      if (rr && rr.alpha != null) {
        const dt = clamp((now - (s.motionLastAt || now)) / 1000, 0.001, 0.1);
        s.euler.yaw = angNorm180(s.euler.yaw + clamp(rr.alpha * dt, -40, 40));
      }
      s.motionLastAt = now;

      if (s.lastRollRaw === null) {
        s.lastRollRaw = roll;
        return;
      }
      s.lastRollRaw = roll;

      if (practiceRef.current.active) {
        feedPracticeOrientation(s.euler.yaw, pitch, roll);
      }
      checkCalibration(s.euler.yaw, pitch, roll, now);
      if (s.calibrated && (playingRef.current || practiceRef.current.active)) {
        onRelativeSample(toRelative(s.euler.yaw, pitch, roll), now, {
          yaw: s.euler.yaw,
          pitch,
          roll,
        });
      }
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

  // ----- load best + practice profile once -----
  useEffect(() => {
    loadPractice();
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
  const startGame = (mode: GameMode = modeRef.current) => {
    modeRef.current = mode;
    lineTricksRef.current = [];
    setLineTricks([]);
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
    jumpHintRef.current = "";
    setJumpHint("");
    setGameOver(false);
    setPlaying(true);
    setBiome(0);
    resetWorld();
    resetFlipSensor();
    flightRef.current = { flipPeak: 0, shovePeak: 0, rollDir: 0, shoveDir: 0 };
    playSoundEffect("/v1/sfx/short/start.mp3", 0.7);
    showSnackbar(
      mode === "line"
        ? "Line mode: no obstacles — chain tricks, then tap FINISH to bank your line!"
        : "Tap, SPACE, or flick your phone up to ollie — then roll 360° in the air!",
      3200,
    );
  };

  // Line mode only: bank the line — record best, show the end screen with
  // the trick list. Run mode ends via lives (finishRun).
  const finishLine = () => {
    if (!playingRef.current || modeRef.current !== "line") return;
    saveLineBest(scoreRef.current);
    setLineTricks(lineTricksRef.current);
    playingRef.current = false;
    setPlaying(false);
    setGameOver(true);
    playSoundEffect("/v1/sfx/short/goodbip.wav", 0.8);
  };

  // Back to the start screen without starting a run.
  const goToMenu = () => {
    stopPracticeCapture();
    practiceArmPendingRef.current = false;
    playingRef.current = false;
    setPlaying(false);
    setGameOver(false);
    setPracticeStep(-1);
    setPracticeSummary(null);
    setCalState("idle");
    sensorRef.current.waitingFlat = false;
    modeRef.current = "run";
    lineTricksRef.current = [];
    setLineTricks([]);
    resetWorld();
    playSoundEffect("/v1/sfx/short/clicky.mp3", 0.5);
  };

  const handlePractice = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    if (playingRef.current) {
      showSnackbar("Finish this run first — practice lives on the start screen.");
      return;
    }
    requestMotion();
    loadPractice();
    setPracticeSummary(null);
    setPracticeStep(0);
    showSnackbar("Practice: I'll prompt each throw. Flat first — same as calibration.");
  };

  const beginPlay = (mode: GameMode) => {
    if (practiceStep >= 0) {
      showSnackbar("Practice is running — exit it before skating.");
      return;
    }
    if (playingRef.current) {
      playSoundEffect("/v1/sfx/short/badbip.wav");
      showSnackbar("Already skating!");
      return;
    }
    // Remember the chosen mode so the calibration-done auto-start (and the
    // no-sensors fallback) launches exactly this mode.
    modeRef.current = mode;
    const s = sensorRef.current;
    requestMotion();
    const hasSensors =
      typeof window !== "undefined" &&
      ("DeviceOrientationEvent" in window || "DeviceMotionEvent" in window);
    if (!hasSensors) {
      // desktop / no sensors: touch + keyboard play, no calibration needed
      s.noSensors = true;
      startGame(mode);
      return;
    }
    if (s.calibrated) {
      startGame(mode);
      return;
    }
    // phone with sensors: arm listeners and wait for a flat hold. The
    // sensor handlers lock the zero pose, then the effect below starts.
    s.waitingFlat = true;
    s.flatSince = 0;
    setCalState("tilt");
    showSnackbar("Lay your phone flat, screen up…", 2600);
  };

  const handleStart = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    beginPlay("run");
  };

  const handleLineStart = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    beginPlay("line");
  };

  // calibration complete -> start the run (only from the wait-for-flat flow;
  // never while practice is open — calibrating inside practice must not
  // yank the player into a run). Reads the ref mirror so a stale closure
  // can't auto-start a run from inside practice. If the player tapped
  // Record before calibrating, arm the recorder for the current pattern
  // now that flat is locked.
  useEffect(() => {
    if (calState !== "done") return;
    const step = practiceStepRef.current;
    if (step >= 0 && step < PRACTICE_PATTERNS.length) {
      if (practiceArmPendingRef.current) {
        practiceArmPendingRef.current = false;
        setPracticeLivePeak(0);
        startPracticeCapture(PRACTICE_PATTERNS[step]);
        showSnackbar(`Calibrated — recording ${PRACTICE_PATTERNS[step].title}… throw it now!`);
      }
    } else if (!playingRef.current) {
      startGame();
    }
    setCalState("idle");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calState]);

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

    // --- speed / distance (slower pace) ---
    const baseSpeed = SPEED_BASE + Math.min(SPEED_RAMP, distRef.current * SPEED_RAMP_PER_M);
    speedRef.current = damp(speedRef.current, baseSpeed, 0.5, dt);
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
    if (held.kick) onRollDelta(420 * dt, nowMs, 90);
    if (held.heel) onRollDelta(-420 * dt, nowMs, -90);
    if (held.twistL) onYawDelta(-300 * dt, nowMs, -90);
    if ((heldRef.current as { twistR?: boolean }).twistR) onYawDelta(300 * dt, nowMs, 90);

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
      // A thrown phone keeps the skater up: while it's away from the hand,
      // hold height so the flight lasts as long as the throw (capped), instead
      // of gravity landing the skater mid-spin and wiping the trick.
      if (s.tossActive && s.tossOllieAt > 0 && airTimeRef.current < TOSS_MAX_AIR_S) {
        heightRef.current = Math.max(heightRef.current, 0.55);
        vyRef.current = Math.max(vyRef.current, 0);
      }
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

    // --- flip expiry (a thrown phone is allowed its full flight first) ---
    if (s.flipping && !s.tossActive && nowMs - s.flipLastAt > FLIP_WINDOW_MS) resetFlipSensor();
    if (s.shoving && nowMs - s.shoveLastAt > FLIP_WINDOW_MS) {
      s.shoving = false;
      s.shoveAngle = 0;
      s.shoveDir = 0;
    }

    // --- obstacles move toward the skater ---
    // Positions live in refs and are pushed straight onto the R3F groups.
    // React state only changes when the obstacle list itself changes
    // (spawn / despawn / hit) — copying positions into state every frame
    // reconciled the whole scene at 60fps and stuttered badly on phones.
    for (const o of obstaclesRef.current) o.z += speed * dt;

    const landedAgo = performance.now() - madeGroundAtRef.current;
    const justLanded = landedAgo < 450;
    let listChanged = false;
    for (let i = obstaclesRef.current.length - 1; i >= 0; i--) {
      const o = obstaclesRef.current[i];
      if (o.z > 3.2 && !o.scored) o.scored = true;
      if (o.z > 4.5) {
        obstaclesRef.current.splice(i, 1);
        listChanged = true;
        const gap = 13 + Math.random() * 6 + Math.min(3, distRef.current * 0.01);
        spawnObstacle(-Math.max(16, 8 + gap + obstaclesRef.current.length * 2));
      }
    }

    // --- jump countdown helper (first two obstacles of a run only) ---
    // Time-to-arrival = distance / speed, so the cue stays right as the
    // pace ramps. "JUMP!" fires at ~0.42s out: an ollie is above clearance
    // height for ~0.68s around its 0.45s apex, so jumping then clears both
    // the box and the cone comfortably.
    {
      let hint = "";
      if (modeRef.current === "run" && speed > 0.5 && !inAirRef.current) {
        for (const o of obstaclesRef.current) {
          if (o.seq > 1 || o.hit || o.z >= -0.2) continue;
          const t = -o.z / speed;
          if (t > 1.5) break; // nearest tutorial obstacle still far — nothing yet
          hint = t > 1.0 ? "3" : t > 0.62 ? "2" : t > 0.42 ? "1" : "JUMP!";
          break;
        }
      }
      if (hint !== jumpHintRef.current) {
        jumpHintRef.current = hint;
        setJumpHint(hint);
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
          listChanged = true;
          bailRef.current("You clipped the obstacle. Ollie over it!");
          break;
        }
      }
    }

    for (const o of obstaclesRef.current) {
      const group = obstacleGroupsRef.current.get(o.id);
      if (group) group.position.z = o.z;
    }
    if (listChanged) syncObstacleList();

    // --- poses ---
    skater.position.set(SKATER_X, GROUND_Y + heightRef.current, 0);
    board.rotation.set(boardAngleRef.current, boardTwistRef.current, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  });

  // ----- HUD: score/playing HUD, touch pad, game-over overlay -----
  useLayoutEffect(() => {
    // practice overlay (DOM channel, start phase only) — takes priority
    // over the calibration card while open.
    if (!playing && !gameOver && practiceStep >= 0) {
      const isSummary = practiceStep >= PRACTICE_PATTERNS.length;
      const pattern = isSummary ? null : PRACTICE_PATTERNS[practiceStep];
      const lines = isSummary ? practiceSummary ?? summarizeProfile(practiceProfile) : null;
      setHud(
        <div className={styles.calWrap}>
          <div className={styles.calCard}>
            <p className={styles.calTitle}>
              {isSummary ? "Practice profile" : `Practice ${practiceStep + 1}/${PRACTICE_PATTERNS.length}`}
            </p>
            <p className={styles.calCopy}>
              build {PRACTICE_BUILD_VERSION} — if you don&apos;t see this, hard-refresh the page
            </p>
            {pattern ? (
              <>
                <p className={styles.calCopy}>
                  <strong>{pattern.title}</strong>
                  <br />
                  {pattern.instruction}
                </p>
                <p className={styles.calCopy}>
                  Saved so far:{" "}
                  {PRACTICE_PATTERNS.map((pt) => `${pt.title} ×${practiceCounts[pt.id] ?? 0}`).join(" · ")}
                </p>
                <p className={styles.calCopy}>
                  Sensor heard: <strong>{practiceLivePeak}°/s</strong>
                  {practiceLivePeak === 0
                    ? " — throw harder, or wiggle the phone to test"
                    : practiceLivePeak < 120
                      ? " — faint… a real throw should spike past 120"
                      : " — locked on. Hold still after the catch to save."}
                </p>
                <div className={styles.practiceBtns}>
                  <button
                    className={styles.practiceBtnPrimary}
                    type="button"
                    onClick={() => {
                      if (!sensorRef.current.calibrated) {
                        sensorRef.current.waitingFlat = true;
                        sensorRef.current.flatSince = 0;
                        practiceArmPendingRef.current = true;
                        showSnackbar("Tap Record noted — lay your phone flat, hold still…");
                        return;
                      }
                      setPracticeLivePeak(0);
                      startPracticeCapture(pattern);
                      showSnackbar(`Recording ${pattern.title}… throw it now!`);
                    }}
                  >
                    Record {pattern.title}
                  </button>
                  <button
                    className={styles.practiceBtn}
                    type="button"
                    onClick={() => {
                      practiceArmPendingRef.current = false;
                      stopPracticeCapture();
                      if (practiceStep + 1 >= PRACTICE_PATTERNS.length) {
                        setPracticeStep(PRACTICE_PATTERNS.length);
                        setPracticeSummary(summarizeProfile(practiceProfile));
                      } else {
                        setPracticeStep(practiceStep + 1);
                      }
                    }}
                  >
                    {practiceStep + 1 >= PRACTICE_PATTERNS.length ? "See profile" : "Next →"}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className={styles.practiceSummary}>
                  {(lines ?? []).map((line, i) => (
                    <p key={i} className={i === (lines?.length ?? 0) - 1 ? styles.practiceThresholds : styles.practiceLine}>
                      {line}
                    </p>
                  ))}
                </div>
                <div className={styles.practiceBtns}>
                  <button className={styles.practiceBtnPrimary} type="button" onClick={exportPracticeJson}>
                    Export JSON
                  </button>
                  <button className={styles.practiceBtn} type="button" onClick={copyPracticeJson}>
                    Copy JSON
                  </button>
                  <button
                    className={styles.practiceBtn}
                    type="button"
                    onClick={() => {
                      setPracticeStep(0);
                      setPracticeSummary(null);
                    }}
                  >
                    Practice again
                  </button>
                  <button
                    className={styles.practiceBtnDanger}
                    type="button"
                    onClick={() => {
                      clearPracticeData();
                      setPracticeStep(PRACTICE_PATTERNS.length);
                      setPracticeSummary(summarizeProfile(null));
                    }}
                  >
                    Clear data
                  </button>
                </div>
              </>
            )}
            <button
              className={styles.calSkip}
              type="button"
              onClick={() => {
                practiceArmPendingRef.current = false;
                stopPracticeCapture();
                setPracticeStep(-1);
                setPracticeSummary(null);
              }}
            >
              Exit practice
            </button>
          </div>
        </div>
      );
      return () => setHud(null);
    }

    // calibration wait overlay (DOM channel, start phase only)
    if (!playing && !gameOver && calState !== "idle") {
      setHud(
        <div className={styles.calWrap}>
          <div className={styles.calCard}>
            <p className={styles.calTitle}>
              {calState === "done" ? "Calibrated!" : "Lay your phone flat"}
            </p>
            <p className={styles.calCopy}>
              {calState === "flat"
                ? "Hold it there…"
                : calState === "done"
                  ? "Zero pose locked. Skating!"
                  : "Screen up, on a table works best. Hold still for a second."}
            </p>
            <div className={styles.calBar}>
              <i
                className={calState === "flat" ? styles.calBarFlat : undefined}
                style={{ width: calState === "done" ? "100%" : calState === "flat" ? "55%" : "8%" }}
              />
            </div>
            <button
              className={styles.calSkip}
              type="button"
              onClick={() => {
                sensorRef.current.waitingFlat = false;
                sensorRef.current.noSensors = true;
                setCalState("idle");
                startGame(modeRef.current);
              }}
            >
              No sensors? Play with buttons
            </button>
          </div>
        </div>
      );
      return () => setHud(null);
    }

    if (gameOver) {
      const isLine = modeRef.current === "line";
      const baggedLine = score >= lineBest && lineBest > 0 && score > 0;
      setHud(
        <div className={styles.gameOver} style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}>
          <p className={styles.gameOverTitle}>{isLine ? "Line banked!" : "Session over"}</p>
          <p className={styles.gameOverCopy}>
            {isLine
              ? `${lineTricks.length} ${lineTricks.length === 1 ? "trick" : "tricks"} in the line — ${Math.round(distRef.current)}m ridden`
              : `You bailed 3 times — ${Math.round(distRef.current)}m ridden`}
          </p>
          <p className={styles.gameOverScore}>{toScore(score)}</p>
          {isLine ? (
            lineBest > 0 && <p className={styles.gameOverBest}>BEST LINE {toScore(lineBest)}{baggedLine ? " — NEW!" : ""}</p>
          ) : (
            best > 0 && <p className={styles.gameOverBest}>BEST {toScore(best)}</p>
          )}
          {isLine && lineTricks.length > 0 && (
            <div className={styles.lineList}>
              {lineTricks.map((t, i) => (
                <span key={i} className={styles.lineChip}>
                  {TRICK_LABELS[t]}
                </span>
              ))}
            </div>
          )}
          <button
            className={styles.restart}
            type="button"
            onClick={() => startGame(isLine ? "line" : "run")}
          >
            Skate again
          </button>
          <button className={styles.menuBtn} type="button" onClick={goToMenu}>
            Main menu
          </button>
        </div>
      );
      return () => setHud(null);
    }

    if (!playing) return;

    const isLineHud = modeRef.current === "line";
    setHud(
      <div className={styles.hud}>
        <div className="game-hud">
          <div className="game-hud-score">{toScore(score)}</div>
          {isLineHud ? (
            lineBest > 0 && <div className="game-hud-best">LINE BEST {toScore(lineBest)}</div>
          ) : (
            best > 0 && <div className="game-hud-best">{toScore(best)}</div>
          )}
        </div>
        <div className={styles.statusCol}>
          <span>
            {isLineHud
              ? `LINE · ${lineTricks.length} ${lineTricks.length === 1 ? "trick" : "tricks"} · ${BIOMES[biome].name}`
              : `${"♥".repeat(Math.max(0, lives))}${"♡".repeat(Math.max(0, 3 - lives))} · ${BIOMES[biome].name}`}
          </span>
          {isLineHud && (
            <button
              className={styles.finishBtn}
              type="button"
              onClick={finishLine}
            >
              FINISH LINE ✓
            </button>
          )}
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
        {jumpHint && (
          <div
            key={jumpHint}
            className={jumpHint === "JUMP!" ? styles.jumpGo : styles.jumpCount}
            aria-hidden="true"
          >
            {jumpHint}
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
  }, [best, biome, calState, comboMult, comboTtl, flipPct, gameOver, jumpHint, lives, lineBest, lineTricks, playing, popup, score, practiceCounts, practiceLivePeak, practiceProfile, practiceStep, practiceSummary, setHud]);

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
          <SolidBox
            args={[1.5, 0.3, 0.75]}
            color="#ff9900"
            position={[0, 0.2, AESOP_START_Z + 1.15]}
            onClick={handlePractice}
          />
          <Text color="#123" fontSize={0.22} position={[0, 0.55, AESOP_START_Z + 1.15]} anchorX="center" onClick={handlePractice}>
            Practice + record my throws
          </Text>
          <SolidBox
            args={[1.5, 0.3, 0.75]}
            color="#00c46a"
            position={[0, 0.2, AESOP_START_Z + 2.3]}
            onClick={handleLineStart}
          />
          <Text color="#123" fontSize={0.22} position={[0, 0.55, AESOP_START_Z + 2.3]} anchorX="center" onClick={handleLineStart}>
            LINE MODE: no obstacles, just tricks
          </Text>
          {lineBest > 0 && (
            <Text color="#123" fontSize={0.18} position={[0, 0.55, AESOP_START_Z + 2.95]} anchorX="center">
              Best line: {toScore(lineBest)}
            </Text>
          )}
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

      {/* obstacles: list changes via React, positions via refs (above) */}
      {obstacles.map((o) => (
        <group
          key={o.id}
          position={[0, 0, o.z]}
          ref={(node) => {
            if (node) obstacleGroupsRef.current.set(o.id, node);
            else obstacleGroupsRef.current.delete(o.id);
          }}
        >
          {o.kind === "box" ? (
            <SolidBox args={[OBSTACLE_SIZE.box.w, OBSTACLE_SIZE.box.h, OBSTACLE_SIZE.box.d]} color={o.hit ? "#ff4d6d" : "#8a6a3b"} position={[0, OBSTACLE_SIZE.box.h / 2, 0]} />
          ) : (
            <>
              <mesh position={[0, OBSTACLE_SIZE.cone.h / 2, 0]} castShadow receiveShadow>
                <coneGeometry args={[0.3, OBSTACLE_SIZE.cone.h, 12]} />
                <meshStandardMaterial color={o.hit ? "#ff4d6d" : "#ff5a3c"} />
              </mesh>
              <SolidBox args={[0.52, 0.08, 0.52]} color="#c73e28" position={[0, 0.04, 0]} />
            </>
          )}
        </group>
      ))}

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

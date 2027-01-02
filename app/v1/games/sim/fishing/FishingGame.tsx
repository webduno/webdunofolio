"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Line, Text } from "@react-three/drei";
import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Vector3, type Group, type Mesh, type MeshStandardMaterial, type PerspectiveCamera } from "three";
import { clamp, damp, keepBest, toScore } from "@/lib/v1/math/scalar.js";
import { readGameRecord, writeGameRecord } from "@/lib/v1/storage";
import { unlockAchievements } from "@/lib/v1/achievements";
import { GameHud } from "@/components/v1/GameHud";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore, usePauseGate } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import {
  CAST_MAX,
  CAST_MIN,
  UPGRADES,
  ZONE_LABELS,
  coinPayout,
  fishById,
  fishForZone,
  lineTensionFactor,
  lureBiteFactor,
  pickZoneSpot,
  randomBiteDelay,
  randomNibbleGap,
  startFight,
  stepFight,
  upgradeById,
  zoneForPower,
  type Fight,
  type Fish,
  type UpgradeId,
} from "./fishingEconomy";
import { Angler, Bobber, CaughtCard, DOCK_Z, Dock, FishShape, LoftedFigure, Pond, Rod, WATER_Y } from "./FishingActors";
import styles from "./fishing.module.css";

const GAME_ID = "fishing";
const SFX = {
  start: "/v1/sfx/short/start.mp3",
  splash: "/v1/sfx/short/bop.mp3",
  bite: "/v1/sfx/short/passbip.mp3",
  hook: "/v1/sfx/short/kash.mp3",
  land: "/v1/sfx/short/coinss.mp3",
  snap: "/v1/sfx/short/errorbip.mp3",
  cheer: "/v1/sfx/short/cheer.mp3",
  bad: "/v1/sfx/short/badbip.wav",
  click: "/v1/sfx/short/clicky.mp3",
};
const POWER_SWEEP = 1.5;
const POWER_MIN = 0.12;
const CAST_TIME = 0.55;
const CATCH_HOLD = 2.2;
const NIBBLE_WINDOW = 0.55;
// Splash ripples: three flat rings expanding from the landing spot, staggered
// by RIPPLE_STAGGER, each living RIPPLE_LIFE seconds. The nibble re-fires a
// smaller set (see startNibble) so missed bites still read on the water.
const RIPPLE_COUNT = 3;
const RIPPLE_LIFE = 1.1;
const RIPPLE_STAGGER = 0.22;
const RIPPLE_MAX_R = 1.5;
// Early returns keep the wait screen from firing actions in the wrong phase.
type Phase = "start" | "idle" | "charging" | "casting" | "waiting" | "nibble" | "fight" | "caught" | "over" | "shop";

// Who the player fishes as, chosen on the start scene (Hat Fisher default).
type PlayerChar = "angler" | "lofted";

// Persisted tackle-shop state, stored in the save slot next to best/progress.
type TackleSave = {
  coins: number;
  levels: Record<UpgradeId, number>;
};

const EMPTY_SAVE: TackleSave = { coins: 0, levels: { line: 0, lure: 0, rod: 0 } };

// Reads the save slot defensively: old saves (null) and partial shops both
// fall back to a fresh wallet so upgrades never crash the game.
function readTackleSave(): TackleSave {
  const save = readGameRecord<TackleSave>(GAME_ID)?.save;
  if (!save || typeof save !== "object") return EMPTY_SAVE;
  const levels = save.levels ?? ({} as Record<UpgradeId, number>);
  const levelOf = (id: UpgradeId) => {
    const value = Math.floor(Number(levels[id]) || 0);
    return clamp(value, 0, upgradeById(id).levels.length);
  };
  return {
    coins: Math.max(0, Math.floor(Number(save.coins) || 0)),
    levels: { line: levelOf("line"), lure: levelOf("lure"), rod: levelOf("rod") },
  };
}

type BobberState = { x: number; z: number; visible: boolean };
type FightView = { tension: number; distance: number; surging: boolean; fish: Fish };

const EMPTY_BOBBER: BobberState = { x: 0, z: -CAST_MIN, visible: false };

// A small, static vertex-displaced strip for each distant ridge. Per-vertex
// colors make the gradient without a texture, shader, lights, or shadows.
function mountainRidgeGeometry(base: string, peak: string, height: number, phase: number) {
  const geometry = new BufferGeometry();
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const bottom = new Color(base);
  const top = new Color(peak);
  const segments = 80;
  for (let i = 0; i <= segments; i += 1) {
    const x = -70 + (140 * i) / segments;
    const ridge = height * (0.46 + 0.22 * Math.sin(x * 0.12 + phase) + 0.14 * Math.sin(x * 0.29 + phase * 1.7) + 0.08 * Math.cos(x * 0.46 - phase));
    positions.push(x, -2, 0, x, ridge, 0);
    colors.push(bottom.r, bottom.g, bottom.b, top.r, top.g, top.b);
    if (i < segments) {
      const a = i * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return geometry;
}

function PondMountains() {
  const ridges = useMemo(() => [
    mountainRidgeGeometry("#b8d6dc", "#89aebd", 13, 1.2),
    mountainRidgeGeometry("#b5d3c1", "#729f94", 9, 3.7),
  ], []);

  useEffect(() => () => ridges.forEach((geometry) => geometry.dispose()), [ridges]);

  return (
    <>
      {ridges.map((geometry, index) => (
        <mesh key={index} geometry={geometry} position={[0, 0, index === 0 ? -38 : -29]} frustumCulled={false}>
          <meshBasicMaterial vertexColors side={DoubleSide} fog={false} />
        </mesh>
      ))}
    </>
  );
}

// Camera rig. Most phases use fixed damped views; the waiting/nibble/fight
// phases use a reverse shot from behind the bobber (see below).
function PondCamera({
  phase,
  bobber,
}: {
  phase: Phase;
  bobber: { current: BobberState };
}) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const look = useRef(new Vector3(0, 1, -3));
  const isMobile = () => window.matchMedia("(max-width: 768px)").matches;

  // R3F cameras are updated in place inside useFrame.
  // eslint-disable-next-line react-hooks/immutability
  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const mobile = isMobile();
    const views: Record<Phase, { position: [number, number, number]; look: [number, number, number]; fov: number }> = {
      start: mobile
        ? { position: [0, 19, 27], look: [0, 1, -3], fov: 62 }
        : { position: [4, 3.2, 7], look: [0, 1, -2], fov: 50 },
      idle: mobile
        ? { position: [0, 18, 18], look: [0, 1, -2], fov: 66 }
        : { position: [0, 5, 8], look: [0, 1, -1], fov: 50 },
      charging: mobile
        ? { position: [0, 18, 18], look: [0, 1, -2], fov: 66 }
        : { position: [1.2, 2.8, 6], look: [0, 1.4, 1], fov: 50 },
      casting: mobile
        ? { position: [0, 18, 18], look: [0, 1, -2], fov: 66 }
        : { position: [0, 5, 8], look: [0, 1, -1], fov: 50 },
      waiting: mobile
        ? { position: [0, 18, 18], look: [0, 1, -2], fov: 66 }
        : { position: [0, 5, 8], look: [0, 1, -2], fov: 50 },
      nibble: mobile
        ? { position: [0, 18, 18], look: [0, 1, -2], fov: 66 }
        : { position: [0, 5, 8], look: [0, 1, -2], fov: 50 },
      fight: mobile
        ? { position: [0, 18, 18], look: [0, 1, -2], fov: 66 }
        : { position: [0, 5, 8], look: [0, 1, -2], fov: 50 },
      caught: mobile
        ? { position: [0, 6, 12], look: [0, 1.6, 0], fov: 60 }
        : { position: [2.5, 3, 6], look: [0, 1.6, 0], fov: 50 },
      shop: mobile
        ? { position: [0, 5, 8.5], look: [0, 1, 0], fov: 58 }
        : { position: [0, 4, 7.5], look: [0, 1, 0], fov: 50 },
      over: mobile
        ? { position: [5, 6, 8], look: [0, 1, -1], fov: 60 }
        : { position: [4, 5, 7], look: [0, 1, -1], fov: 50 },
    };
    let view = views[phase];

    // Reverse shot: behind the bobber (far side of the pond), looking back
    // at the angler. Takes over as soon as the bait touches the water
    // (the waiting phase begins at splashdown) and holds through the fight.
    const spot = bobber.current;
    const inWater = spot.visible && (phase === "waiting" || phase === "nibble" || phase === "fight");
    if (inWater) {
      // Reverse shot: keep both the near-field bobber and the angler framed.
      // Portrait trails the bobber farther and widens FOV so the bait remains
      // visible even on far casts and narrow phone screens.
      view = mobile
        ? { position: [spot.x, WATER_Y + 1.5, spot.z - 5.5], look: [spot.x * 0.5, WATER_Y + 0.65, DOCK_Z - 1.4], fov: 66 }
        : { position: [spot.x + 1.3, WATER_Y + 0.9, spot.z - 2.2], look: [spot.x * 0.45, WATER_Y + 0.75, DOCK_Z - 1.2], fov: 45 };
    }

    // eslint-disable-next-line react-hooks/immutability
    camera.fov = damp(camera.fov, view.fov, 4, dt);
    // eslint-disable-next-line react-hooks/immutability
    camera.position.x = damp(camera.position.x, view.position[0], 4, dt);
    // eslint-disable-next-line react-hooks/immutability
    camera.position.y = damp(camera.position.y, view.position[1], 4, dt);
    // eslint-disable-next-line react-hooks/immutability
    camera.position.z = damp(camera.position.z, view.position[2], 4, dt);
    look.current.x = damp(look.current.x, view.look[0], 4, dt);
    look.current.y = damp(look.current.y, view.look[1], 4, dt);
    look.current.z = damp(look.current.z, view.look[2], 4, dt);
    camera.lookAt(look.current);
    camera.updateProjectionMatrix();
  });

  return null;
}

export function FishingGame() {
  const { pausedRef, playSoundEffect, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const phaseRef = useRef<Phase>("start");
  const powerRef = useRef(0);
  const powerDirRef = useRef(1);
  const castTimer = useRef(0);
  const castFrom = useRef({ x: 0, z: 4.2 });
  const castTo = useRef({ x: 0, z: -CAST_MIN });
  const biteTimer = useRef(0);
  // Splash ripple clock and spot; -1 age = idle. Driven every frame by refs
  // (no React state) so the rings cost nothing while hidden.
  const rippleAge = useRef(-1);
  const rippleAt = useRef({ x: 0, z: 0 });
  const ripplePeak = useRef(1);
  const rippleRefs = useRef<(Mesh | null)[]>([]);
  const nibbleTimer = useRef(0);
  const hookedFish = useRef<Fish | null>(null);
  const fight = useRef<Fight | null>(null);
  const playerCharRef = useRef<PlayerChar>("lofted");
  const bobber = useRef<BobberState>(EMPTY_BOBBER);
  const catchTimer = useRef(0);
  const caughtFish = useRef<Fish | null>(null);
  const reelingRef = useRef(false);
  const holdingPointer = useRef(false);
  const holdingKey = useRef(false);
  const scoreRef = useRef(0);
  const caughtCountRef = useRef(0);
  const anglerRef = useRef<Group>(null);
  const companionRef = useRef<Group>(null);
  const bobberRef = useRef<Group>(null);
  const fishRef = useRef<Group>(null);
  const [phase, setPhase] = useState<Phase>("start");
  usePauseGate(phase !== "start" && phase !== "over" && phase !== "shop");
  const [power, setPower] = useState(0);
  const [fightView, setFightView] = useState<FightView | null>(null);
  const [score, setScore] = useState(0);
  const [caughtCount, setCaughtCount] = useState(0);
  const [best, setBest] = useState(0);
  const [lastFish, setLastFish] = useState<Fish | null>(null);
  const [lastPoints, setLastPoints] = useState(0);
  const [lastCoins, setLastCoins] = useState(0);
  const [bobberVisible, setBobberVisible] = useState(false);
  // Tackle shop wallet + owned upgrade levels (persisted via the save slot).
  const [coins, setCoins] = useState(0);
  const [levels, setLevels] = useState<Record<UpgradeId, number>>({ line: 0, lure: 0, rod: 0 });
  // Refs mirror the shop state so useFrame / event handlers (registered once)
  // read current values without going stale.
  const coinsRef = useRef(0);
  const levelsRef = useRef<Record<UpgradeId, number>>({ line: 0, lure: 0, rod: 0 });
  const [playerChar, setPlayerChar] = useState<PlayerChar>("lofted");

  const selectChar = (which: PlayerChar) => {
    playerCharRef.current = which;
    setPlayerChar(which);
    playSoundEffect(SFX.click, 0.4);
    showSnackbar(which === "lofted" ? "Fishing as the Hat Fisher" : "Fishing as the Angler", 1800);
  };

  const goTo = (next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  };

  const setBobber = (next: BobberState) => {
    bobber.current = next;
    setBobberVisible(next.visible);
  };

  // Fires the splash rings at the bobber's spot. peak scales how far they
  // travel (1 = cast landing, ~0.6 = nibble); age resets so all rings replay.
  const fireRipples = (peak: number) => {
    rippleAt.current = { x: bobber.current.x, z: bobber.current.z };
    rippleAge.current = 0;
    ripplePeak.current = peak;
  };

  const syncReeling = () => {
    reelingRef.current = holdingPointer.current || holdingKey.current;
  };

  const startGame = () => {
    scoreRef.current = 0;
    caughtCountRef.current = 0;
    powerRef.current = 0;
    powerDirRef.current = 1;
    hookedFish.current = null;
    fight.current = null;
    caughtFish.current = null;
    setFightView(null);
    setLastFish(null);
    setScore(0);
    setCaughtCount(0);
    setBobber(EMPTY_BOBBER);
    goTo("idle");
    playSoundEffect(SFX.start, 0.5);
    showSnackbar("Hold Cast, release to throw", 2600);
  };

  const handleStart = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    if (phaseRef.current !== "start" && phaseRef.current !== "over") {
      playSoundEffect(SFX.bad);
      showSnackbar("Game is already in progress!");
      return;
    }
    startGame();
  };

  // Opens the tackle shop from the day-end screen (the shop's back button then
  // returns there); from the pond the shop is entered from the idle HUD.
  const openShopFromOver = () => {
    playSoundEffect(SFX.click, 0.4);
    goTo("shop");
  };

  const beginCharge = () => {
    if (pausedRef.current || phaseRef.current !== "idle") return;
    powerRef.current = 0;
    powerDirRef.current = 1;
    goTo("charging");
    playSoundEffect(SFX.click, 0.4);
  };

  const releaseCast = () => {
    if (pausedRef.current || phaseRef.current !== "charging") return;
    const locked = clamp(powerRef.current, POWER_MIN, 1);
    const zone = zoneForPower(locked);
    const spot = pickZoneSpot(zone);
    castFrom.current = { x: 0.2, z: 4.2 };
    castTo.current = { x: spot.x, z: -spot.distance };
    castTimer.current = 0;
    goTo("casting");
    playSoundEffect(SFX.bite, 0.5);
  };

  const landCast = () => {
    const zone = zoneForPower(clamp(powerRef.current, POWER_MIN, 1));
    // Trophy shelf: a full-power cast that reaches the far (Deep Pool) zone.
    if (zone >= 2 && powerRef.current >= 1) unlockAchievements(["fi-far-cast"]);
    hookedFish.current = fishForZone(zone);
    setBobber({ x: castTo.current.x, z: castTo.current.z, visible: true });
    fireRipples(1);
    // Bigger Lure upgrade: fish find the bait sooner after each cast.
    biteTimer.current = randomBiteDelay() * lureBiteFactor(levelsRef.current.lure);
    goTo("waiting");
    playSoundEffect(SFX.splash, 0.5);
    showSnackbar(`Landed in the ${ZONE_LABELS[zone]}. Wait for a bite…`, 2400);
  };

  const startNibble = () => {
    nibbleTimer.current = NIBBLE_WINDOW;
    // Small ripple so the bite reads on the water, not just in the dip + sound.
    fireRipples(0.6);
    goTo("nibble");
    playSoundEffect(SFX.bite, 0.5);
  };

  const setHook = (success: boolean) => {
    const fish = hookedFish.current;
    if (!success || !fish) {
      hookedFish.current = null;
      setBobber(EMPTY_BOBBER);
      goTo("idle");
      playSoundEffect(SFX.snap, 0.5);
      showSnackbar(success ? "It slipped away" : "Too soon! Fish scared off", 2200);
      return;
    }
    fight.current = startFight(fish);
    setFightView({ tension: fight.current.tension, distance: fight.current.distance, surging: false, fish });
    goTo("fight");
    playSoundEffect(SFX.hook, 0.6);
    showSnackbar(`${fish.name} on the line! Hold to reel, ease off in surges`, 2800);
  };

  const finishFight = (result: "landed" | "snapped") => {
    const active = fight.current;
    const fish = active?.fish ?? hookedFish.current;
    fight.current = null;
    hookedFish.current = null;
    if (result === "snapped" || !fish) {
      setFightView(null);
      setBobber(EMPTY_BOBBER);
      goTo("idle");
      playSoundEffect(SFX.snap, 0.6);
      showSnackbar(fish ? `Line snapped! The ${fish.name} got away` : "Line snapped!", 2400);
      return;
    }
    const points = Math.round(fish.points * (1 + Math.max(0, 1 - active!.tension) * 0.25));
    scoreRef.current += points;
    caughtCountRef.current += 1;
    // Tackle shop: catches pay coins (scaled by the rod upgrade) into the
    // persistent wallet. Rod level read from the ref so this stays in sync
    // with purchases made between casts.
    const earned = coinPayout(fish, levelsRef.current.rod);
    coinsRef.current += earned;
    setCoins(coinsRef.current);
    setLastCoins(earned);
    // Trophy shelf: first catch, a 10-fish run, and the rare Golden Koi.
    if (caughtCountRef.current === 1) unlockAchievements(["fi-first-catch", "site-first-step"]);
    if (caughtCountRef.current >= 10) unlockAchievements(["fi-ten-caught"]);
    if (fish.id === "golden") unlockAchievements(["fi-golden-koi"]);
    setScore(scoreRef.current);
    setCaughtCount(caughtCountRef.current);
    setLastFish(fish);
    setLastPoints(points);
    caughtFish.current = fish;
    catchTimer.current = CATCH_HOLD;
    goTo("caught");
    playSoundEffect(SFX.land, 0.7);
    if (fish.id === "golden") playSoundEffect(SFX.cheer, 0.7);
    setFightView(null);
    setBobber(EMPTY_BOBBER);
    showSnackbar(`Caught ${fish.name} +${points} · +${earned} coins`, 2600);
  };

  const endRun = () => {
    const nextBest = keepBest(readGameRecord<TackleSave>(GAME_ID)?.best || 0, scoreRef.current);
    writeGameRecord<TackleSave>(GAME_ID, {
      best: nextBest,
      progress: caughtCountRef.current,
      save: { coins: coinsRef.current, levels: levelsRef.current },
    });
    setBest(nextBest);
    setBobber(EMPTY_BOBBER);
    goTo("over");
    playSoundEffect(SFX.cheer, 0.6);
  };

  // Buys the next level of an upgrade if the wallet covers it. Early return
  // (with a snackbar) on max level or short coins — never goes negative.
  const buyUpgrade = (id: UpgradeId) => {
    const def = upgradeById(id);
    const level = levelsRef.current[id];
    if (level >= def.levels.length) {
      showSnackbar(`${def.name} is maxed out`);
      return;
    }
    const cost = def.levels[level].cost;
    if (coinsRef.current < cost) {
      showSnackbar(`Need ${cost - coinsRef.current} more coins for ${def.name}`);
      playSoundEffect(SFX.bad, 0.5);
      return;
    }
    coinsRef.current -= cost;
    const nextLevels = { ...levelsRef.current, [id]: level + 1 };
    levelsRef.current = nextLevels;
    setCoins(coinsRef.current);
    setLevels(nextLevels);
    writeGameRecord<TackleSave>(GAME_ID, {
      save: { coins: coinsRef.current, levels: nextLevels },
    });
    playSoundEffect(SFX.land, 0.7);
    showSnackbar(`${def.name} upgraded — ${def.levels[level].effect}`);
  };

  const pressAction = () => {
    if (pausedRef.current) return;
    const current = phaseRef.current;
    if (current === "idle") beginCharge();
    else if (current === "nibble") setHook(true);
    else if (current === "waiting") {
      setHook(false);
    }
  };

  const releaseAction = () => {
    if (pausedRef.current) return;
    const current = phaseRef.current;
    if (current === "charging") releaseCast();
  };

  useEffect(() => {
    const record = readGameRecord<TackleSave>(GAME_ID);
    if (record?.best) setBest(record.best);
    const save = readTackleSave();
    coinsRef.current = save.coins;
    levelsRef.current = save.levels;
    setCoins(save.coins);
    setLevels(save.levels);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (event.code === "Space" || event.code === "Enter") {
        event.preventDefault();
        holdingKey.current = true;
        syncReeling();
        pressAction();
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space" || event.code === "Enter") {
        holdingKey.current = false;
        syncReeling();
        releaseAction();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
    // pressAction/releaseAction read refs only, so one listener is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const current = phaseRef.current;

    if (!pausedRef.current && current === "charging") {
      powerRef.current += powerDirRef.current * POWER_SWEEP * dt;
      if (powerRef.current >= 1) {
        powerRef.current = 1;
        powerDirRef.current = -1;
      }
      if (powerRef.current <= 0) {
        powerRef.current = 0;
        powerDirRef.current = 1;
      }
      setPower(powerRef.current);
    }

    if (!pausedRef.current && current === "casting") {
      castTimer.current += dt;
      const t = clamp(castTimer.current / CAST_TIME, 0, 1);
      const x = castFrom.current.x + (castTo.current.x - castFrom.current.x) * t;
      const z = castFrom.current.z + (castTo.current.z - castFrom.current.z) * t;
      const y = WATER_Y + Math.sin(t * Math.PI) * 1.4;
      setBobber({ x, z, visible: true });
      if (t >= 1) landCast();
    }

    if (!pausedRef.current && current === "waiting") {
      biteTimer.current -= dt;
      if (biteTimer.current <= 0) startNibble();
    }

    if (!pausedRef.current && current === "nibble") {
      nibbleTimer.current -= dt;
      if (nibbleTimer.current <= 0) {
        // Missed the window: fish nibbles again after a pause.
        biteTimer.current = randomNibbleGap();
        goTo("waiting");
      }
    }

    if (!pausedRef.current && current === "fight") {
      const active = fight.current;
      if (!active) return;
      // Stronger Line upgrade: tension builds slower while reeling.
      const result = stepFight(active, reelingRef.current, dt, lineTensionFactor(levelsRef.current.line));
      setFightView({
        tension: active.tension,
        distance: active.distance,
        surging: active.surging,
        fish: active.fish,
      });
      const fishGroup = fishRef.current;
      if (fishGroup) {
        const spot = bobber.current;
        fishGroup.position.set(spot.x, WATER_Y - 0.18, spot.z);
        fishGroup.rotation.y = active.surging ? Math.sin(active.phase * 3) * 0.7 : 0;
      }
      if (result) finishFight(result);
    }

    if (!pausedRef.current && current === "caught") {
      catchTimer.current -= dt;
      if (catchTimer.current <= 0) {
        caughtFish.current = null;
        goTo("idle");
      }
    }

    // Two spots, swapped by the fisher choice: the selected fisher holds
    // the dock-centre spot and the other waits on the sand strip beside
    // the water (right-hand side). This applies on the start scene too, so
    // clicking a fisher there swaps the pair places. Ground heights differ
    // (dock top 0.80, sand ~0.47) — keep Y set per spot so nobody sinks or
    // floats.
    const dockSpot = { x: 0, y: WATER_Y + 0.29, z: DOCK_Z };
    const sandSpot = { x: 4.0, y: WATER_Y - 0.02, z: -0.4 };
    const angler = anglerRef.current;
    if (angler) {
      const t = performance.now() / 1000;
      const sway = current === "fight" ? Math.sin(t * 9) * 0.08 : Math.sin(t * 1.6) * 0.03;
      const spot = playerCharRef.current === "angler" ? dockSpot : sandSpot;
      angler.position.set(spot.x, spot.y, spot.z);
      // Start scene: face the camera. The desktop start camera sits at
      // [4, 3.2, 7], off to the side, so facing 0 (+Z) alone leaves him
      // ~59° turned away — aim the yaw at the live camera instead (works
      // for the straight-ahead mobile start view too, where ya ≈ 0).
      // Every other phase faces the pond. Damp toward the target so the
      // turn at game start reads as a smooth swing, not a snap.
      let facing = Math.PI;
      if (current === "start") {
        const camera = state.camera;
        const dx = camera.position.x - angler.position.x;
        const dz = camera.position.z - angler.position.z;
        facing = Math.hypot(dx, dz) > 0.01 ? Math.atan2(dx, dz) : 0;
      }
      angler.rotation.y = damp(angler.rotation.y, facing + sway, 6, dt);
      angler.rotation.x = current === "fight" ? 0.12 : 0;
    }

    // Hat Fisher: same camera/pond facing rule, gentler sway, offset phase
    // so the pair don't bob in unison. Takes whichever spot isn't dock.
    const companion = companionRef.current;
    if (companion) {
      const t = performance.now() / 1000;
      const sway = Math.sin(t * 1.6 + 1.7) * 0.03;
      const spot = playerCharRef.current === "lofted" ? dockSpot : sandSpot;
      companion.position.set(spot.x, spot.y, spot.z);
      let facing = Math.PI;
      if (current === "start") {
        const camera = state.camera;
        const dx = camera.position.x - companion.position.x;
        const dz = camera.position.z - companion.position.z;
        facing = Math.hypot(dx, dz) > 0.01 ? Math.atan2(dx, dz) : 0;
      }
      companion.rotation.y = damp(companion.rotation.y, facing + sway, 6, dt);
      companion.rotation.x = current === "fight" ? 0.06 : 0;
    }

    const bob = bobberRef.current;
    if (bob && bobber.current.visible) {
      const t = performance.now() / 1000;
      const dip = current === "nibble" ? -0.14 : current === "fight" ? -0.08 : 0;
      bob.position.set(
        bobber.current.x,
        WATER_Y + Math.sin(t * 2.4) * 0.04 + dip,
        bobber.current.z,
      );
    }

    // Splash ripples: age the burst, then expand + fade each ring. Early
    // return while idle so this costs nothing between casts.
    if (!pausedRef.current && rippleAge.current >= 0) {
      rippleAge.current += dt;
      const totalLife = RIPPLE_LIFE + RIPPLE_STAGGER * (RIPPLE_COUNT - 1);
      if (rippleAge.current >= totalLife) {
        rippleAge.current = -1;
        for (const ring of rippleRefs.current) {
          if (ring) ring.visible = false;
        }
      } else {
        for (let i = 0; i < RIPPLE_COUNT; i += 1) {
          const ring = rippleRefs.current[i];
          if (!ring) continue;
          const local = (rippleAge.current - i * RIPPLE_STAGGER) / RIPPLE_LIFE;
          if (local < 0 || local > 1) {
            ring.visible = false;
            continue;
          }
          ring.visible = true;
          ring.position.set(rippleAt.current.x, WATER_Y + 0.02, rippleAt.current.z);
          // Ease-out growth from a small ring to the peak radius, fading as it goes.
          const eased = 1 - (1 - local) * (1 - local);
          const radius = 0.2 + (RIPPLE_MAX_R * ripplePeak.current - 0.2) * eased;
          ring.scale.set(radius, 1, radius);
          const material = ring.material as MeshStandardMaterial;
          material.opacity = 0.55 * (1 - local);
        }
      }
    }
  });

  // Tackle shop panel. Rendered in place of the in-game HUD while shopping;
  // early returns keep buy/close clicks from leaking into the fish phases.
  const renderShop = (backLabel: string, onBack: () => void) => (
    <div className={styles.shop}>
      <p className={styles.shopTitle}>Tackle Shop</p>
      <p className={styles.shopWallet}>{toScore(coins)} coins</p>
      <p className={styles.shopCopy}>
        Spend coins earned from catches on permanent upgrades. They carry over between days and visits.
      </p>
      {UPGRADES.map((def) => {
        const level = levels[def.id];
        const next = def.levels[level];
        if (!next) {
          return (
            <div className={styles.shopRow} key={def.id}>
              <div className={styles.shopInfo}>
                <span className={styles.shopName}>{def.name}</span>
                <span className={styles.shopBlurb}>{def.blurb}</span>
                <span className={styles.shopLevel}>
                  Lv {level} · Maxed — {def.levels[level - 1]?.effect}
                </span>
              </div>
              <button className={styles.shopBuy} type="button" disabled>
                Maxed
              </button>
            </div>
          );
        }
        const afford = coins >= next.cost;
        return (
          <div className={styles.shopRow} key={def.id}>
            <div className={styles.shopInfo}>
              <span className={styles.shopName}>{def.name}</span>
              <span className={styles.shopBlurb}>{def.blurb}</span>
              <span className={styles.shopLevel}>Lv {level}</span>
              <span className={styles.shopNext}>
                Next: {next.effect} — {next.cost} coins
              </span>
            </div>
            <button
              className={styles.shopBuy}
              type="button"
              disabled={!afford}
              onClick={() => buyUpgrade(def.id)}
            >
              {afford ? `Buy · ${next.cost}` : `Need ${next.cost - coins}`}
            </button>
          </div>
        );
      })}
      <button className={styles.shopClose} type="button" onClick={onBack}>
        {backLabel}
      </button>
    </div>
  );

  useLayoutEffect(() => {
    if (phase === "shop") {
      setHud(renderShop("Back to fishing", () => goTo("idle")));
      return () => setHud(null);
    }

    if (phase === "over") {
      setHud(
        <div
          className={styles.gameOver}
          style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}
        >
          <p className={styles.gameOverTitle}>Day's catch</p>
          <p className={styles.gameOverCopy}>
            {caughtCount} {caughtCount === 1 ? "fish" : "fish"} landed
          </p>
          <p className={styles.gameOverScore}>{toScore(score)}</p>
          {best > 0 && <p className={styles.gameOverBest}>{toScore(best)}</p>}
          <p className={styles.shopWallet}>{toScore(coins)} coins saved</p>
          <button className={styles.shopClose} type="button" onClick={openShopFromOver}>
            Tackle Shop
          </button>
          <button className={styles.restart} type="button" onClick={startGame}>
            Restart
          </button>
        </div>
      );
      return () => setHud(null);
    }

    if (phase === "start") {
      setHud(
        <div className={styles.charPick}>
          <p className={styles.charPickTitle}>Choose your fisher</p>
          <div className={styles.charRow}>
            <button
              type="button"
              className={`${styles.charBtn} ${playerChar === "angler" ? styles.charBtnActive : ""}`}
              onClick={() => selectChar("angler")}
            >
              <span className={styles.charName}>Angler</span>
              <span className={styles.charBlurb}>Classic dock fisher</span>
            </button>
            <button
              type="button"
              className={`${styles.charBtn} ${playerChar === "lofted" ? styles.charBtnActive : ""}`}
              onClick={() => selectChar("lofted")}
            >
              <span className={styles.charName}>Hat Fisher</span>
              <span className={styles.charBlurb}>Straw hat, procedural model</span>
            </button>
          </div>
          <p className={styles.charPickHint}>or click a fisher in the scene</p>
        </div>
      );
      return () => setHud(null);
    }

    const zone = zoneForPower(clamp(power, POWER_MIN, 1));
    const tip =
      phase === "idle"
        ? "Hold Cast, release to throw. Further casts reach bigger fish."
        : phase === "charging"
          ? `Release in the ${ZONE_LABELS[zone]} zone.`
          : phase === "waiting"
            ? "Watch the bobber…"
            : phase === "nibble"
              ? "It bit! Press Set Hook now!"
              : phase === "fight" && fightView
                ? fightView.surging
                  ? "It's surging — let off the reel!"
                  : "Hold to reel it in."
                : phase === "caught"
                  ? "Nice catch. Cast again when ready."
                  : "";

    setHud(
      <div className={styles.hud}>
        <div className="game-hud">
          <div className="game-hud-score">{toScore(score)}</div>
          {best > 0 && <div className="game-hud-best">{toScore(best)}</div>}
        </div>
        <div className={styles.info}>
          Caught {caughtCount} · {phase === "fight" && fightView ? fightView.fish.name : "Fishing"}
        </div>
        <div className={styles.coinBadge}>{toScore(coins)} coins</div>
        {(phase === "idle" || phase === "caught") && (
          <div className={styles.topActions} onMouseDown={(event) => event.preventDefault()}>
            <button className={styles.action} type="button" onClick={() => goTo("shop")}>
              Tackle Shop
            </button>
            <button className={styles.action} type="button" onClick={endRun}>
              End Day
            </button>
          </div>
        )}
        {tip ? <div className={styles.tip}>{tip}</div> : null}
        {(phase === "charging" || phase === "fight") && (
          <div className={styles.meterWrap}>
            {phase === "charging" ? (
              <>
                <div className={styles.meterLabel}>Cast power</div>
                <div className={styles.meter}>
                  <div className={`${styles.zoneBand} ${styles.zoneBand1}`} style={{ left: "0%", width: "33.3%" }} />
                  <div className={`${styles.zoneBand} ${styles.zoneBand2}`} style={{ left: "33.3%", width: "33.3%" }} />
                  <div className={`${styles.zoneBand} ${styles.zoneBand3}`} style={{ left: "66.6%", width: "33.4%" }} />
                  <div className={styles.meterFill} style={{ width: `${Math.round(power * 100)}%` }} />
                </div>
                <div className={styles.zoneText}>
                  {ZONE_LABELS.map((label) => (
                    <span key={label}>{label}</span>
                  ))}
                </div>
              </>
            ) : fightView ? (
              <>
                <div className={styles.meterLabel}>
                  {fightView.surging ? "Surging! Ease off!" : `${fightView.fish.name} — ${Math.max(0, Math.round(fightView.distance))}m to go`}
                </div>
                <div className={styles.meter}>
                  <div
                    className={styles.tensionFill}
                    style={{
                      width: `${Math.round(clamp(fightView.tension, 0, 1) * 100)}%`,
                      background: fightView.tension > 0.75 ? "#ff5252" : fightView.surging ? "#ff9900" : "#7dce82",
                    }}
                  />
                </div>
              </>
            ) : null}
          </div>
        )}
        <div className={styles.actions} onMouseDown={(event) => event.preventDefault()}>
          {phase === "idle" && (
            <button
              className={styles.action}
              type="button"
              onMouseDown={() => {
                holdingPointer.current = true;
                syncReeling();
                pressAction();
              }}
              onMouseUp={() => {
                holdingPointer.current = false;
                syncReeling();
                releaseAction();
              }}
              onMouseLeave={() => {
                holdingPointer.current = false;
                syncReeling();
                releaseAction();
              }}
              onTouchStart={(event) => {
                event.preventDefault();
                holdingPointer.current = true;
                syncReeling();
                pressAction();
              }}
              onTouchEnd={(event) => {
                event.preventDefault();
                holdingPointer.current = false;
                syncReeling();
                releaseAction();
              }}
            >
              Hold to Cast
            </button>
          )}
          {phase === "charging" && (
            <button
              className={styles.action}
              type="button"
              onMouseUp={() => {
                holdingPointer.current = false;
                syncReeling();
                releaseAction();
              }}
              onTouchEnd={(event) => {
                event.preventDefault();
                holdingPointer.current = false;
                syncReeling();
                releaseAction();
              }}
            >
              Release to Throw
            </button>
          )}
          {phase === "nibble" && (
            <button className={`${styles.action} ${styles.actionWarn}`} type="button" onClick={() => setHook(true)}>
              Set Hook!
            </button>
          )}
          {phase === "waiting" && (
            <button className={styles.action} type="button" onClick={() => setHook(false)}>
              Reel In
            </button>
          )}
          {phase === "fight" && (
            <button
              className={styles.action}
              type="button"
              onMouseDown={() => {
                holdingPointer.current = true;
                syncReeling();
              }}
              onMouseUp={() => {
                holdingPointer.current = false;
                syncReeling();
              }}
              onMouseLeave={() => {
                holdingPointer.current = false;
                syncReeling();
              }}
              onTouchStart={(event) => {
                event.preventDefault();
                holdingPointer.current = true;
                syncReeling();
              }}
              onTouchEnd={(event) => {
                event.preventDefault();
                holdingPointer.current = false;
                syncReeling();
              }}
            >
              Hold to Reel
            </button>
          )}
        </div>
      </div>
    );
    return () => setHud(null);
  }, [best, caughtCount, coins, fightView, levels, phase, playerChar, power, score, setHud]);

  const fightFish = phase === "fight" && fightView ? fightView.fish : null;
  const linePoints =
    bobber.current.visible && (phase === "waiting" || phase === "nibble" || phase === "fight")
      ? [
          [0.32, WATER_Y + 1.65, 4.35],
          [bobber.current.x, WATER_Y + 0.25, bobber.current.z],
        ].map((point) => new Vector3(point[0], point[1], point[2]))
      : [];

  return (
    <>
      {/* Sky-blue background + matching fog (same [24,60] range the shell sets
          from page.tsx, recolored — attach replaces both). Without this the
          shell's white clear color shows as a white void around the pond. */}
      <color attach="background" args={["#b8e0f7"]} />
      <fog attach="fog" args={["#b8e0f7", 24, 60]} />
      {phase === "start" ? <GameHud score={0} best={best} playing={false} prompt="Fish" /> : null}
      <PondCamera phase={phase} bobber={bobber} />
      <PondMountains />
      <Pond />
      <Dock />
      {/* Start scene faces the camera (facing 0 — the model faces +Z and the
          start camera sits at +Z); from idle on, he turns to the pond (π).
          The swing is animated in useFrame below so he rotates smoothly
          when play starts instead of snapping. */}
      {/* Start scene: the selected fisher holds the dock-centre spot and
          the other waits on the sand strip beside the pond — useFrame
          keeps both grounded and facing the camera. Clicking (or
          choosing via the HUD buttons) a fisher swaps the pair places.
          The Hat Fisher is the procedural lofted BufferGeometry figure
          (see FishingActors). */}
      <group
        onClick={(event) => {
          event.stopPropagation();
          if (phase === "start") selectChar("angler");
        }}
      >
        <Angler
          ref={anglerRef}
          facing={phase === "start" ? 0 : Math.PI}
          position={[4.0, WATER_Y - 0.02, -0.4]}
        />
      </group>
      <group
        onClick={(event) => {
          event.stopPropagation();
          if (phase === "start") selectChar("lofted");
        }}
      >
        <LoftedFigure ref={companionRef} facing={phase === "start" ? 0 : Math.PI} />
      </group>
      {/* Rod: held out over the water during play. On the start scene it
          lies flat on the dock deck in front of the angler instead (no
          hands on it yet) and snaps into his grip when play starts, like
          his turn to the pond. Deck top is WATER_Y + 0.30; the rod sits
          a hair above it so nothing z-fights, shaft yawed along +X with
          the held tilt removed via rotation={[0, 0, 0]}. */}
      {phase === "start" ? (
        <group position={[0.55, WATER_Y + 0.33, DOCK_Z - 0.1]} rotation={[0, Math.PI / 2, 0]}>
          <Rod rotation={[0, 0, 0]} />
        </group>
      ) : (
        <group position={[-0.28, WATER_Y + 0.3 + 1.35, DOCK_Z - 0.15]} rotation={[0, Math.PI, 0]}>
          <Rod />
        </group>
      )}
      {bobberVisible && (
        // The ref group is positioned every frame in useFrame, so the Bobber
        // itself stays at the origin — passing x/z here would double the offset.
        <group ref={bobberRef}>
          <Bobber x={0} z={0} y={0} />
        </group>
      )}
      {linePoints.length === 2 && <Line points={linePoints} color="#123" lineWidth={1} />}
      {/* Splash ripples: flat white rings lying on the water (rotation -90°),
          scaled/faded in useFrame. Always mounted but invisible while idle,
          so firing a burst needs no re-render. */}
      {Array.from({ length: RIPPLE_COUNT }, (_, i) => (
        <mesh
          key={i}
          ref={(mesh) => {
            rippleRefs.current[i] = mesh;
          }}
          rotation={[-Math.PI / 2, 0, 0]}
          visible={false}
        >
          <ringGeometry args={[0.85, 1, 32]} />
          <meshStandardMaterial color="#ffffff" transparent opacity={0} depthWrite={false} />
        </mesh>
      ))}
      {fightFish && (
        <group ref={fishRef}>
          <FishShape fish={fightFish} size={1.25} />
        </group>
      )}
      {phase === "caught" && lastFish && <CaughtCard fish={lastFish} points={lastPoints} />}
      {phase === "start" && (
        <>
          <SolidBox
            args={[1.4, 0.28, 0.7]}
            color="#0099ff"
            position={[1.8, 1.6, 3.2]}
            onClick={handleStart}
          />
          <Text
            color="#123"
            fontSize={0.24}
            position={[1.8, 2.15, 3.2]}
            rotation={[0, 0, 0]}
            anchorX="center"
            onClick={handleStart}
          >
            Click the BLUE Button to Play
          </Text>
          <Text
            color="#123"
            fontSize={0.2}
            maxWidth={4.6}
            textAlign="center"
            position={[0, 2.9, -3]}
            rotation={[-0.25, 0, 0]}
            anchorX="center"
            anchorY="middle"
          >
            {"Cast far for bigger fish.\nWait for the bobber, set the hook,\nthen reel without snapping the line."}
          </Text>
        </>
      )}
    </>
  );
}

// MetroGreensGame — wiring only: state → module steps → render.
// One continuous day runs on the PC clock (07:00–19:00; 1 real second =
// 1 in-game minute, so a full day is 12 real minutes). There is no separate
// build/open phase: you build, stock, cook, fish and deliver all day while
// citizens walk and customers queue, and at 19:00 the day settles at night
// (rent/upkeep), then the next morning starts. Enter a Shop tile (or the
// Shop dock tab) and the board swaps for a Corner-Shop-style interior —
// counter, crates, queue and keeper — while the town clock and the other
// economies keep running behind it.
// Economies scale with the matching tile count and pay into cash +
// reputation, which feed the night report at closing.
//
// Pattern: sim/city-builder/CityBuilderGame.tsx (shell flow) +
// sim/corner-shop & sim/pizza-garden (morning → open → closing days).

"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { Vector3, type Group, type Mesh, type PerspectiveCamera } from "three";
import { clamp, damp, keepBest, toScore } from "@/lib/v1/math/scalar.js";
import type { OrbitControls as OrbitControlsImpl } from "three/examples/jsm/controls/OrbitControls.js";
import { readGameRecord, writeGameRecord } from "@/lib/v1/storage";
import { Button3D } from "@/components/v1/Button3D";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore, usePauseGate } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import {
  BACK_ROW_LOCK,
  BUILDINGS,
  BULLDOZE_COST,
  ESSENTIAL_TOOLS,
  EXTRA_TOOLS,
  GRID,
  TOOLS,
  buildingById,
  emptyGrid,
  isBuildable,
  nightReport,
  servedByRoad,
  tileKey,
  type NightReport,
  type TileKind,
} from "./logic/cityGrid";
import {
  RECAP_GAP,
  RECAP_HOLD,
  RECAP_START,
  rentFor,
  type Phase,
  type RecapLine,
} from "./logic/dayCycle";
import { RUN_MODES, isFinalDay, isRunMode, modeDays, type Bests, type RunMode } from "./logic/runModes";
import {
  adjustCrowdForPopulation,
  walkCitizen,
  type CitizenState,
} from "./logic/citizens";
import { districtForProgress } from "./logic/districts";
import { levelConfig } from "./logic/levels";
import {
  MAX_PRICE,
  MAX_STOCK,
  PATIENCE as SHOP_PATIENCE,
  MIN_PRICE,
  PRODUCTS,
  emptyStock,
  fairPrices,
  isUnlocked as shopUnlocked,
  maxActiveShoppers,
  shopperPatience,
  productById,
  randomWant,
  spawnGap as shopSpawnGap,
  willingToPay,
  type ProductId,
  type Stock,
} from "./logic/shops";
import {
  CROPS,
  MAX_PANTRY,
  PLOT_COUNT,
  cropById,
  emptyPlots,
  growOvernight,
  isRipe,
  startPantry,
  type CropId,
  type Pantry,
  type Plot,
} from "./logic/gardens";
import {
  BAKE_SECONDS,
  BIG_OVEN_COST,
  BIG_OVEN_SLOTS,
  PATIENCE as KITCHEN_PAT,
  PIZZAS,
  START_OVEN_SLOTS,
  clampRep as clampKitchenRep,
  missingTopping,
  pizzaById,
  randomOrder,
  spawnGap as kitchenSpawnGap,
  tipFor,
  type PizzaId,
} from "./logic/kitchens";
import {
  BAG_KIND_LABEL,
  makeBagQueue,
  prettyCode,
  tryCode as tryBagCode,
  type Bag,
} from "./logic/depots";
import {
  stepVan,
  startVans,
  vanPlace,
  vanYaw,
  type Van,
} from "./logic/traffic";
import {
  ZONE_LABELS,
  fishForZone,
  fishWorth,
  pickZoneSpot,
  randomBiteDelay,
  randomNibbleGap,
  startFight,
  stepFight,
  zoneForPower,
  type Fight,
  type Fish,
  type FishId,
} from "./logic/ponds";
import { LowPolyPerson } from "@/components/v1/LowPolyPerson";
import { DeliveryVan, LockedRows, MapShopper, PondBobber, TILE, Citizen, CityGround, HoverTile, TileBuilding, TileHit, toWorld } from "./actors/CityActors";
import styles from "./metro-greens.module.css";

const GAME_ID = "metro-greens";
const BAD = "/v1/sfx/short/badbip.wav";
const SFX = {
  start: "/v1/sfx/short/start.mp3",
  build: "/v1/sfx/short/bop.mp3",
  coins: "/v1/sfx/short/coinss.mp3",
  click: "/v1/sfx/short/clicky.mp3",
  error: "/v1/sfx/short/errorbip.mp3",
  sale: "/v1/sfx/short/kash.mp3",
  clock: "/v1/sfx/short/clock.mp3",
  line: "/v1/sfx/short/goodbip.wav",
  cheer: "/v1/sfx/short/cheer.mp3",
  pass: "/v1/sfx/short/passbip.mp3",
  door: "/v1/sfx/short/wdoor.mp3",
  pickUp: "/v1/sfx/short/bop.mp3",
  // Thematic cuts from the v1-sfx library (public/v1-sfx/pizza), same set
  // Pizza Garden uses: real garden/kitchen foley for the repeated actions
  // that previously all shared the generic bop/kash bips. Menu bips above
  // stay as-is.
  plant: "/v1-sfx/pizza/plant.wav",
  water: "/v1-sfx/pizza/water.wav",
  harvest: ["/v1-sfx/pizza/harvest1.wav", "/v1-sfx/pizza/harvest2.wav", "/v1-sfx/pizza/harvest3.wav"],
  oven: "/v1-sfx/pizza/oven.wav",
  pizzaSale: "/v1-sfx/pizza/sale.wav",
  dispatch: "/v1-sfx/pizza/ding.wav",
  castSnap: "/v1-sfx/pizza/snap.wav",
};
// Pattern: cityBuilderEconomy START_CASH / START_HAPPINESS.
const START_CASH = 60;
const START_HAPPINESS = 50;
// One continuous day on the PC clock: 07:00 → 19:00 at 1 real second per
// in-game minute (12 real minutes per day). The shop scene and every town
// economy tick off this one clock, so serving shoppers never pauses the town.
const DAY_START_HOUR = 7;
const DAY_END_HOUR = 19;
const DAY_MINUTES = (DAY_END_HOUR - DAY_START_HOUR) * 60;
// Shop scene (Corner Shop pattern): queue spots in front of the counter,
// keeper lanes behind it, and the walking shoppers between them.
const SHOP_COUNTER_Z = 2;
const SHOP_COUNTER_TOP = 1;
const SHOP_CRATE_X = [-2.3, -1.38, -0.46, 0.46, 1.38, 2.3];
const SHOP_QUEUE: [number, number][] = [
  [0, 1.05],
  [-0.9, 0.55],
  [-1.75, 0],
  [-2.4, -0.7],
  [-2.7, -1.6],
];
const SHOP_ENTER: [number, number] = [0, -5.4];
const SHOP_DOORWAY: [number, number] = [0, -3.3];
const SHOP_EXIT_X = 1.4;
const SHOP_EXIT_PATH: [number, number][] = [
  [SHOP_EXIT_X, -3.2],
  [0.2, -4.3],
  [0.2, -5.6],
];
const SHOP_WALK_SPEED = 2.2;
const SHOP_KEEPER_SPEED = 4;
const SHOP_KEEPER_HOME: [number, number] = [3.3, 2.8];

// Pattern: cityBuilderEconomy.finalScore — lifetime earnings banked plus cash on hand.
function finalScore(cash: number, earnedTotal: number) {
  return Math.max(0, cash) + earnedTotal;
}

// Open-phase shopper (Corner Shop pattern) and diner (Pizza Garden pattern).
type Shopper = {
  id: number;
  color: string;
  want: ProductId;
  pay: number;
  patience: number;
  maxPatience: number;
  served: boolean;
  taken: boolean;
  // Shop-scene body (Corner Shop pattern): walks in through the doorway,
  // queues at the counter, leaves by the exit path once served/gone.
  x: number;
  z: number;
  facing: number;
  checked: boolean;
  leaving: boolean;
  path: [number, number][];
  // Town-map body: the same shopper walking the streets to the shop door
  // (synced twin of the shop-scene body — one shopper, two views).
  mx: number;
  mz: number;
  mfacing: number;
  mpath: [number, number][];
};
type ShopSceneView = { id: number; color: string; want: ProductId | null; mapWant: ProductId | null; label: boolean };
type KeeperState = { x: number; z: number; facing: number };

type Diner = {
  id: number;
  color: string;
  order: PizzaId;
  patience: number;
};

type Order = {
  pizza: PizzaId;
  dinerId: number;
  stage: "bake" | "ready";
  bake: number;
  slot: number;
};

type ToolId = Exclude<TileKind, "empty"> | "bulldoze";
type Ending = "bankrupt" | "week";

// Slice 3: pond fishing mini-game (Fishing pattern). One line at a time.
type PondPhase = "idle" | "charging" | "casting" | "waiting" | "nibble" | "fight" | "caught";
type PondView = {
  phase: PondPhase;
  power: number;
  tension: number;
  distance: number;
  surging: boolean;
  fish: Fish | null;
  bobber: { x: number; z: number; visible: boolean } | null;
  spot: { x: number; z: number } | null;
};

const EMPTY_BOBBER = { x: 0, z: 0, visible: false };
const POWER_SWEEP = 1.5;
const POWER_MIN = 0.12;
const CATCH_HOLD = 2.2;
const NIBBLE_WINDOW = 0.55;

type City = {
  mode: RunMode;
  day: number;
  level: number;
  cash: number;
  happiness: number;
  score: number;
  earnedTotal: number;
  population: number;
  grid: TileKind[][];
};

// Slice 2 sim state (one shop counter + one kitchen, scaled by tile count).
type Sim = {
  rep: number;
  stock: Stock;
  prices: Stock;
  pantry: Pantry;
  plots: Plot[];
  ovenSlots: number;
};

type Save = { city: City; sim: Sim; tool: ToolId; bests?: Bests; dayMinutes?: number };
type Recap = { lines: RecapLine[]; shown: number; timer: number; finish: () => void };

function freshCity(mode: RunMode = "week"): City {
  return {
    mode,
    day: 1,
    level: 1,
    cash: START_CASH,
    happiness: START_HAPPINESS,
    score: 0,
    earnedTotal: 0,
    population: 0,
    grid: emptyGrid(),
  };
}

function freshSim(): Sim {
  return {
    rep: 50,
    stock: emptyStock(),
    prices: fairPrices(),
    pantry: startPantry(),
    plots: emptyPlots(),
    ovenSlots: START_OVEN_SLOTS,
  };
}

function cloneGrid(grid: TileKind[][]) {
  return grid.map((row) => [...row]);
}

function cloneCity(city: City): City {
  return { ...city, grid: cloneGrid(city.grid) };
}

function cloneSim(sim: Sim): Sim {
  return {
    ...sim,
    stock: { ...sim.stock },
    prices: { ...sim.prices },
    pantry: { ...sim.pantry },
    plots: sim.plots.map((p) => ({ ...p })),
  };
}

function countTiles(grid: TileKind[][], kind: TileKind) {
  let n = 0;
  for (const row of grid) for (const tile of row) if (tile === kind) n += 1;
  return n;
}

type View = { position: [number, number, number]; look: [number, number, number]; fov: number };

function cameraView(phase: Phase, aspect: number): View {
  const mobile = aspect < 0.8;
  const fov = mobile ? 62 : 50;
  if (phase === "start") {
    return mobile
      ? { position: [5, 6, 10], look: [0, 0.5, -1], fov }
      : { position: [4, 5, 9], look: [0, 0.5, -1], fov };
  }
  if (phase === "over" || phase === "clear") {
    return mobile
      ? { position: [-4, 8, 10], look: [0, 0.5, -0.5], fov }
      : { position: [-3, 7, 9], look: [0, 0.5, -0.5], fov };
  }
  return mobile
    ? { position: [0, 8.5, 10.5], look: [0, 0, 0.5], fov }
    : { position: [0, 7.5, 9.5], look: [0, 0, 0.5], fov };
}

// Orbits around the shop counter (Corner Shop pattern). Turn 0 is the
// shopkeeper side (buy/serve view); turn PI is the customer side, where the
// price tags face you — SET PRICES swings the camera over there.
function counterView(aspect: number, turn: number): View {
  const mobile = aspect < 0.8;
  const behind = mobile
    ? { distance: 7.6, height: 6.2, ahead: 3, lookY: -0.2, fov: 62 }
    : { distance: 4.8, height: 3.6, ahead: 2.8, lookY: -0.2, fov: 50 };
  const front = mobile
    ? { distance: 5.8, height: 2, ahead: -0.4, lookY: 0.2, fov: 100 }
    : { distance: 4, height: 1.1, ahead: -0.4, lookY: 0.3, fov: 50 };
  const t = (1 - Math.cos(turn)) / 2;
  const mix = (a: number, b: number) => a + (b - a) * t;
  const distance = mix(behind.distance, front.distance);
  const ahead = mix(behind.ahead, front.ahead);
  const dirX = Math.sin(turn);
  const dirZ = Math.cos(turn);
  return {
    position: [dirX * distance, SHOP_COUNTER_TOP + mix(behind.height, front.height), SHOP_COUNTER_Z + dirZ * distance],
    look: [-dirX * ahead, SHOP_COUNTER_TOP + mix(behind.lookY, front.lookY), SHOP_COUNTER_Z - dirZ * ahead],
    fov: mix(behind.fov, front.fov),
  };
}

// Start-screen card (DOM, pushed through the HUD slot). Rendered as a component
// element so it reconciles like normal DOM — the picked run mode stays visibly
// highlighted and the Play button names the chosen sprint/week/endless.
function StartCard({
  pickedMode,
  bests,
  onPick,
  onPlay,
}: {
  pickedMode: RunMode;
  bests: Bests;
  onPick: (mode: RunMode) => void;
  onPlay: () => void;
}) {
  const picked = RUN_MODES.find((entry) => entry.id === pickedMode);
  const pickedKey = picked?.id ?? "week";
  return (
    <div className={styles.hud}>
      <div className={styles.startCard}>
        <h1 className={styles.startTitle}>Metro Greens</h1>
        <p className={styles.startTagline}>
          Build a town each morning, serve its customers by day, pay the bills at night.
        </p>
        <div className={styles.startModesRow} role="group" aria-label="Run length">
          {RUN_MODES.map((entry) => {
            const selected = pickedMode === entry.id;
            const best = bests[entry.id] ?? 0;
            return (
              <button
                key={entry.id}
                type="button"
                className={[styles.startModeBtn, selected ? styles.startModeSelected : ""].join(" ")}
                aria-pressed={selected}
                onClick={() => onPick(entry.id)}
              >
                <span className={styles.startModeName}>
                  {selected ? "● " : ""}
                  {entry.label}
                </span>
                <span className={styles.startModeBlurb}>{entry.blurb}</span>
                {best > 0 ? <span className={styles.startModeBest}>Best {toScore(best)}</span> : null}
              </button>
            );
          })}
        </div>
        <button className={styles.startPlay} type="button" onClick={onPlay}>
          ▶ Play — {picked?.label ?? "7-Day Week"}
          {picked?.days ? ` (${picked.days} ${picked.days === 1 ? "day" : "days"})` : " (no finish line)"}
        </button>
        <p className={styles.startChosen}>
          Chosen: <strong>{picked?.label ?? "7-Day Week"}</strong>
          {picked?.days
            ? ` — ${picked.days} days to build, serve & pay bills each night.`
            : " — endless: survive as many nights as you can; bills rise after day 7."}
          {(bests[pickedKey] ?? 0) > 0 ? ` Best score ${toScore(bests[pickedKey] ?? 0)}.` : ""}
        </p>
        <ol className={styles.startSteps}>
          <li>
            <strong>1 · Morning:</strong> place Roads, Houses &amp; Shops (front rows), stock the shop.
          </li>
          <li>
            <strong>2 · All day (07:00–19:00):</strong> tap your Shop to step inside and serve, bake, deliver &amp; fish — the town clock keeps running.
          </li>
          <li>
            <strong>3 · Night (19:00):</strong> rent arrives, bills are paid — below $0 is bankrupt.
          </li>
        </ol>
        <p className={styles.startHint}>Full rules: the ? button in-game.</p>
      </div>
    </div>
  );
}

// Shadow sun (Corner Shop ShopLights pattern): the shell rig lights the
// scene but casts no shadows, leaving the board flat. This adds one
// shadow-casting directional at the same daylight intensity — steep angle
// (~54°) so shadows run about 3/4 of the caster's height, 2048 shadow map
// over the board/shop bounds for hard edges. Lit faces brighten against the
// hemisphere fill, which is what reads as "more contrast"; no day/night
// change, the shell rig is untouched.
function MetroLights() {
  return (
    <>
      {/* Light-blue sky: background + matching fog (same [28,70] range the
          shell sets from page.tsx, recolored — attach replaces both). */}
      <color attach="background" args={["#b8e0f7"]} />
      <fog attach="fog" args={["#b8e0f7", 28, 70]} />
      <directionalLight
        position={[5, 9, 4]}
        intensity={2}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={8}
        shadow-camera-bottom={-8}
        shadow-camera-near={1}
        shadow-camera-far={30}
        shadow-bias={-0.0005}
        shadow-normalBias={0.02}
      />
    </>
  );
}

/**
 * Camera rig (Ball Serpent / Redstone pattern): the shell owns bounded
 * OrbitControls (see page.tsx: pan/rotate/zoom, azimuth ±63°, polar
 * 20°–77°, distance 6–22). This rig drives the camera while framing a
 * preset, then hands over — where the user orbits freely within those
 * limits. The shop scene is the exception: it stays fully scripted
 * (counterView, quarter-turns to the pricing side) and the controls are
 * locked there. Town pan is clamped to the board every frame so the
 * view can never slide off the diorama; the Reset-view chip re-arms
 * framing, KL-style.
 */
function MetroCamera({
  phase,
  viewMode,
  pricingMode,
  resetTick,
}: {
  phase: Phase;
  viewMode: "town" | "shop";
  pricingMode: boolean;
  // Bump to glide back to the default town view (⌂ chip); 0 = never armed.
  resetTick: number;
}) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const controls = useThree((state) => state.controls) as OrbitControlsImpl | null;
  const aspect = useThree((state) => state.size.width / state.size.height);
  const look = useRef(new Vector3(0, 0.5, -1));
  const turn = useRef(0);
  const framed = useRef(false);
  const framedView = useRef("");
  const resetSeen = useRef(resetTick);
  const inShop = viewMode === "shop";

  // Entering the shop locks the orbit; back in town it unlocks and re-frames.
  useEffect(() => {
    if (!inShop) return;
    framed.current = false;
    framedView.current = "";
  }, [inShop]);

  // R3F cameras/controls are updated in place inside useFrame.
  // eslint-disable-next-line react-hooks/immutability
  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const view = inShop ? counterView(aspect, turn.current) : cameraView(phase, aspect);
    const viewKey = inShop
      ? `shop-${pricingMode ? "front" : "behind"}-${Math.round(aspect * 10)}`
      : `town-${phase}-${Math.round(aspect * 10)}`;

    if (inShop) {
      turn.current = damp(turn.current, pricingMode ? Math.PI : 0, 3, dt);
    } else if (resetTick !== resetSeen.current) {
      // Reset chip: drop the free view and glide home (town only).
      resetSeen.current = resetTick;
      framed.current = false;
      framedView.current = "";
    }

    if (controls) controls.enabled = !inShop;

    // eslint-disable-next-line react-hooks/immutability
    camera.fov = damp(camera.fov, view.fov, 4, dt);

    if (!inShop && framed.current) {
      // Free bounded orbit: clamp the pan target to the board so the view
      // never slides off the diorama, then let the damped controls run.
      if (controls) {
        controls.target.x = clamp(controls.target.x, -3.4, 3.4);
        controls.target.y = clamp(controls.target.y, 0, 1.6);
        controls.target.z = clamp(controls.target.z, -3.4, 3.4);
        controls.update();
      }
      camera.updateProjectionMatrix();
      return;
    }

    // Driving: damp toward the preset, then hand over once arrived.
    // eslint-disable-next-line react-hooks/immutability
    camera.position.x = damp(camera.position.x, view.position[0], 4, dt);
    camera.position.y = damp(camera.position.y, view.position[1], 4, dt);
    camera.position.z = damp(camera.position.z, view.position[2], 4, dt);
    look.current.x = damp(look.current.x, view.look[0], 4, dt);
    look.current.y = damp(look.current.y, view.look[1], 4, dt);
    look.current.z = damp(look.current.z, view.look[2], 4, dt);
    camera.lookAt(look.current);
    if (controls) {
      controls.target.copy(look.current);
      controls.update();
    }
    camera.updateProjectionMatrix();

    const arrived =
      Math.hypot(
        camera.position.x - view.position[0],
        camera.position.y - view.position[1],
        camera.position.z - view.position[2],
      ) <= 0.12 && Math.abs(camera.fov - view.fov) <= 0.5;
    if (!inShop && arrived) {
      framed.current = true;
      framedView.current = viewKey;
    } else if (inShop) {
      framed.current = false;
      framedView.current = "";
    }
  });

  return null;
}

function loadBests(): Bests {
  const record = readGameRecord<Save>(GAME_ID);
  const stored = record?.save?.bests;
  if (stored && typeof stored === "object") return stored;
  const legacy = record?.best || 0;
  return legacy > 0 ? { week: legacy } : {};
}

function loadCity(): Save | null {
  const save = readGameRecord<Save>(GAME_ID)?.save;
  if (!save?.city || typeof save.city.day !== "number") return null;
  const mode = isRunMode(save.city.mode) ? save.city.mode : "week";
  const fallback = freshSim();
  // Resume mid-day: old saves (or corrupt values) fall back to 07:00.
  const dayMinutes =
    typeof save.dayMinutes === "number" && save.dayMinutes >= 0 && save.dayMinutes < DAY_MINUTES
      ? save.dayMinutes
      : 0;
  return {
    tool: save.tool ?? "house",
    dayMinutes,
    city: {
      ...freshCity(mode),
      ...save.city,
      mode,
      level: typeof save.city.level === "number" ? save.city.level : 1,
      grid: cloneGrid(save.city.grid ?? emptyGrid()),
    },
    sim: {
      ...fallback,
      ...(save.sim ?? {}),
      stock: { ...emptyStock(), ...(save.sim?.stock ?? {}) },
      prices: { ...fairPrices(), ...(save.sim?.prices ?? {}) },
      pantry: { ...startPantry(), ...(save.sim?.pantry ?? {}) },
      plots:
        Array.isArray(save.sim?.plots) && save.sim.plots.length === PLOT_COUNT
          ? save.sim.plots.map((p) => ({ crop: p.crop ?? null, age: p.age ?? 0, watered: p.watered ?? false, dry: p.dry ?? 0 }))
          : emptyPlots(),
    },
  };
}

// ---------- Shop scene (Corner Shop pattern, inside the town) ----------
// A standalone interior: room + counter + product crates, a walking queue
// of shoppers with thought bubbles + patience bars, and the keeper who
// fetches items when you tap the front shopper's crate. Pricing mode and
// the buy buttons reuse the same sim stock/prices as the town Shop sheet.
function ShopScene({
  sim,
  day,
  pricingMode,
  scene,
  carrying,
  onServeCrate,
  onBuyPack,
  onBuySingle,
  onBumpPrice,
  onTogglePricing,
  onExit,
  attachShopper,
  attachShopBar,
  keeperRef,
}: {
  sim: Sim;
  day: number;
  pricingMode: boolean;
  scene: ShopSceneView[];
  carrying: ProductId | null;
  onServeCrate: (id: ProductId) => void;
  onBuyPack: (id: ProductId) => void;
  onBuySingle: (id: ProductId) => void;
  onBumpPrice: (id: ProductId, delta: number) => void;
  onTogglePricing: () => void;
  onExit: () => void;
  attachShopper: (id: number, group: Group | null) => void;
  attachShopBar: (id: number, mesh: Mesh | null) => void;
  keeperRef: React.RefObject<Group | null>;
}) {
  const front = scene.find((c) => c.want !== null);
  return (
    <>
      {/* room: floor, back wall with doorway, side walls, counter */}
      <SolidBox args={[30, 0.2, 30]} color="#eef3f8" position={[0, -0.2, 0]} castShadow={false} />
      <SolidBox args={[9, 0.16, 8]} color="#f3efe6" position={[0, -0.08, 0]} castShadow={false} />
      <SolidBox args={[9, 0.1, 2]} color="#d9dde3" position={[0, -0.13, -5.1]} castShadow={false} />
      <SolidBox args={[3.8, 2.2, 0.2]} color="#d9dde3" position={[-2.6, 1.1, -4]} />
      <SolidBox args={[3.8, 2.2, 0.2]} color="#d9dde3" position={[2.6, 1.1, -4]} />
      <SolidBox args={[1.4, 0.5, 0.2]} color="#d9dde3" position={[0, 1.95, -4]} />
      <SolidBox args={[0.12, 1.7, 0.26]} color="#333333" position={[-0.76, 0.85, -4]} />
      <SolidBox args={[0.12, 1.7, 0.26]} color="#333333" position={[0.76, 0.85, -4]} />
      <SolidBox args={[0.2, 1.4, 8]} color="#d9dde3" position={[-4.5, 0.7, 0]} />
      <SolidBox args={[0.2, 1.4, 8]} color="#d9dde3" position={[4.5, 0.7, 0]} />
      <SolidBox args={[2.8, 0.55, 0.12]} color="#ff9900" position={[0, 2.6, -4.12]} />
      <Text color="#fff" fontSize={0.3} position={[0, 2.6, -4.2]} rotation={[0, Math.PI, 0]} anchorX="center" anchorY="middle">
        METRO SHOP
      </Text>
      <SolidBox args={[0.5, 1.2, 2.4]} color="#e8d2b0" position={[-4.1, 0.6, -1.6]} />
      <SolidBox args={[0.5, 1.2, 2.4]} color="#e8d2b0" position={[4.1, 0.6, -1.6]} />
      <SolidBox args={[5.4, SHOP_COUNTER_TOP - 0.06, 0.8]} color="#c47a3a" position={[0, (SHOP_COUNTER_TOP - 0.06) / 2, SHOP_COUNTER_Z]} />
      <SolidBox args={[5.6, 0.06, 0.9]} color="#f3efe6" position={[0, SHOP_COUNTER_TOP - 0.03, SHOP_COUNTER_Z]} />
      {/* OPEN sign (town is awake all day; informational) */}
      <group position={[0, 1.95, -3.84]}>
        <SolidBox args={[1.3, 0.42, 0.08]} color="#7dce82" />
        <Text color="#123" fontSize={0.18} position={[0, 0, 0.05]} anchorX="center" anchorY="middle">
          OPEN
        </Text>
      </group>
      {/* Back to town */}
      <Button3D
        args={[1.4, 0.36, 0.1]}
        position={[3.4, 2.2, -3.8]}
        color="#0099ff"
        ink="#fff"
        label="Back to town"
        fontSize={0.15}
        onPress={onExit}
      />
      {/* SET PRICES / DONE toggle (Corner Shop pattern) */}
      {!pricingMode ? (
        <Button3D
          args={[1.3, 0.34, 0.1]}
          position={[0, 2.15, SHOP_COUNTER_Z]}
          color="#ff9900"
          ink="#fff"
          label="SET PRICES"
          fontSize={0.16}
          onPress={onTogglePricing}
        />
      ) : (
        <Button3D
          args={[1, 0.32, 0.08]}
          position={[0, 2, SHOP_COUNTER_Z - 0.55]}
          rotation={[0, Math.PI, 0]}
          color="#0099ff"
          ink="#fff"
          label="DONE"
          fontSize={0.16}
          onPress={onTogglePricing}
        />
      )}
      {/* keeper (fetches errands behind the counter) */}
      <group ref={keeperRef} position={[SHOP_KEEPER_HOME[0], 0, SHOP_KEEPER_HOME[1]]} rotation={[0, Math.PI, 0]}>
        <LowPolyPerson shirt="#0099ff" apron carrying={carrying !== null} />
        {carrying && (
          <SolidBox args={[0.22, 0.22, 0.22]} color={productById(carrying).color} position={[0, 1.02, 0.42]} />
        )}
      </group>
      {/* crates */}
      {PRODUCTS.map((product, index) =>
        shopUnlocked(product, day) ? (
          <ShopCrate
            key={product.id}
            product={product}
            x={SHOP_CRATE_X[index]}
            stock={sim.stock[product.id]}
            price={sim.prices[product.id]}
            buying={!pricingMode}
            pricing={pricingMode}
            onServe={() => onServeCrate(product.id)}
            onBuy={() => onBuyPack(product.id)}
            onBuySingle={() => onBuySingle(product.id)}
            onPrice={(delta) => onBumpPrice(product.id, delta)}
          />
        ) : (
          <group key={product.id} position={[SHOP_CRATE_X[index], SHOP_COUNTER_TOP, SHOP_COUNTER_Z]}>
            <SolidBox args={[0.84, 0.16, 0.66]} color="#d9dde3" position={[0, 0.08, 0]} />
            <Text color="#f3efe6" fontSize={0.13} position={[0, -0.2, 0.42]} anchorX="center" anchorY="middle">
              {product.name}
            </Text>
            <Text color="#f3efe6" fontSize={0.13} position={[0, -0.36, 0.42]} anchorX="center" anchorY="middle">
              {`Day ${product.unlockDay}`}
            </Text>
            <group position={[0, 0.62 - SHOP_COUNTER_TOP, -0.48]} rotation={[0, Math.PI, 0]}>
              <SolidBox args={[0.66, 0.5, 0.04]} color="#d9dde3" castShadow={false} />
              <Text color="#6b7785" fontSize={0.14} position={[0, 0, 0.03]} anchorX="center" anchorY="middle">
                Soon
              </Text>
            </group>
          </group>
        ),
      )}
      {/* walking shoppers with thought bubbles + patience bars */}
      {scene.map((item) => {
        const want = item.want ? productById(item.want) : null;
        const isFront = front !== undefined && item.id === front.id;
        return (
          <group key={item.id} ref={(g) => attachShopper(item.id, g)}>
            <LowPolyPerson shirt={item.color} scale={0.85} />
            {want && (
              <group position={[0, 1.55, 0]}>
                <SolidBox args={[0.24, 0.24, 0.24]} color={want.color} position={[0, 0.14, 0]} castShadow={false} />
                {isFront && (
                  <Text color="#123" fontSize={0.18} position={[0, 0.46, 0]} anchorX="center" anchorY="middle">
                    {want.name}
                  </Text>
                )}
                <SolidBox
                  ref={(m) => attachShopBar(item.id, m)}
                  args={[0.6, 0.06, 0.04]}
                  color="#7dce82"
                  position={[0, -0.08, 0]}
                  castShadow={false}
                />
              </group>
            )}
          </group>
        );
      })}
    </>
  );
}

// One counter crate (Corner Shop pattern): stock cubes, price tag facing
// the customers, buy-pack button in keeper mode, +/- in pricing mode, and
// a tap-to-serve hitbox. Tapping serves the FRONT shopper with this crate.
function ShopCrate({
  product,
  x,
  stock,
  price,
  buying,
  pricing,
  onServe,
  onBuy,
  onBuySingle,
  onPrice,
}: {
  product: (typeof PRODUCTS)[number];
  x: number;
  stock: number;
  price: number;
  buying: boolean;
  pricing: boolean;
  onServe: () => void;
  onBuy: () => void;
  onBuySingle: () => void;
  onPrice: (delta: number) => void;
}) {
  const CRATE_W = 0.84;
  const CUBE = 0.16;
  const GAP = 0.19;
  const COLS = 4;
  const ROWS = 2;
  return (
    <group position={[x, SHOP_COUNTER_TOP, SHOP_COUNTER_Z]}>
      <SolidBox args={[CRATE_W, 0.16, 0.66]} color="#e8d2b0" position={[0, 0.08, 0]} />
      {Array.from({ length: stock }, (_, i) => {
        const per = COLS * ROWS;
        const layer = Math.floor(i / per);
        const row = Math.floor((i % per) / COLS);
        const col = i % COLS;
        return (
          <SolidBox
            key={i}
            args={[CUBE, CUBE, CUBE]}
            color={product.color}
            position={[(col - (COLS - 1) / 2) * GAP, 0.16 + CUBE / 2 + layer * GAP, (row - (ROWS - 1) / 2) * GAP]}
          />
        );
      })}
      {/* Tap-to-serve hitbox. In pricing mode it is removed entirely — the
          +/− buttons sit on the tag BEHIND the crate, and this box (nearer
          the camera) would eat those taps before they reach the tag. */}
      {!pricing && (
        <SolidBox
          args={[CRATE_W + 0.04, 0.8, 0.8]}
          position={[0, 0.4, 0]}
          opacity={0}
          castShadow={false}
          receiveShadow={false}
          onClick={(event) => {
            event.stopPropagation();
            onServe();
          }}
        />
      )}
      <Text color="#123" fontSize={0.13} position={[0, -0.2, 0.42]} anchorX="center" anchorY="middle">
        {product.name}
      </Text>
      <Text color="#123" fontSize={0.13} position={[0, -0.36, 0.42]} anchorX="center" anchorY="middle">
        {`${stock} · $${price}`}
      </Text>
      {/* Price tag faces the customer side (−z, rotated π): customers read
          prices from there, and SET PRICES orbits the camera over to that
          side (Corner Shop pattern) where the +/− face you. */}
      <group position={[0, 0.62 - SHOP_COUNTER_TOP, -0.48]} rotation={[0, Math.PI, 0]}>
        <SolidBox args={[0.66, 0.5, 0.04]} color="#ffffff" castShadow={false} />
        <SolidBox args={[0.66, 0.06, 0.05]} color={product.color} position={[0, 0.22, 0.005]} castShadow={false} />
        <Text color="#123" fontSize={0.26} position={[0, 0.04, 0.03]} anchorX="center" anchorY="middle">
          {`$${price}`}
        </Text>
        <Text color="#456" fontSize={0.1} position={[0, -0.16, 0.03]} anchorX="center" anchorY="middle">
          {product.name}
        </Text>
        {pricing && (
          <>
            <Button3D args={[0.3, 0.24, 0.08]} position={[-0.17, -0.42, 0.02]} label="-" fontSize={0.2} onPress={() => onPrice(-1)} />
            <Button3D args={[0.3, 0.24, 0.08]} position={[0.17, -0.42, 0.02]} label="+" fontSize={0.2} onPress={() => onPrice(1)} />
          </>
        )}
      </group>
      {buying && (
        <>
          <Button3D
            args={[0.38, 0.22, 0.1]}
            position={[-0.2, -0.56, 0.46]}
            label={`+${product.packSize} $${product.packCost}`}
            fontSize={0.11}
            onPress={onBuy}
          />
          <Button3D
            args={[0.38, 0.22, 0.1]}
            position={[0.2, -0.56, 0.46]}
            color="#7dce82"
            label={`+1 $${product.unitCost}`}
            fontSize={0.11}
            onPress={onBuySingle}
          />
        </>
      )}
    </group>
  );
}

export function MetroGreensGame() {
  const { pausedRef, playSoundEffect, setOrbitLocked, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const city = useRef<City>(freshCity());
  const sim = useRef<Sim>(freshSim());
  const phaseRef = useRef<Phase>("start");
  const toolRef = useRef<ToolId>("house");
  const recap = useRef<Recap | null>(null);
  const citizens = useRef<CitizenState[]>([]);
  const nextCitizenId = useRef(1);
  const citizenBodies = useRef(new Map<number, Group>());
  const districtIndex = useRef(0);
  // Slice 2 open-phase refs.
  const dayClock = useRef(0); // in-game minutes since 07:00 (the PC clock)
  const dayShownMinute = useRef(-1);
  const shopTimer = useRef(0);
  const kitchenTimer = useRef(0);
  const shoppers = useRef<Shopper[]>([]);
  const diners = useRef<Diner[]>([]);
  const orders = useRef<Order[]>([]);
  const nextShopperId = useRef(1);
  const daySold = useRef(0);
  const dayEarned = useRef(0);
  const dayKitchen = useRef(0);
  const dayLost = useRef(0);
  // Slice 3 refs: vans, bag queue, pond line.
  const vans = useRef<Van[]>([]);
  const bags = useRef<Bag[]>([]);
  const dayDeliveries = useRef(0);
  const dayFish = useRef(0);
  const dayFishCount = useRef(0);
  const pondPhase = useRef<PondPhase>("idle");
  const pondPower = useRef(0);
  const pondDir = useRef(1);
  const pondCastTimer = useRef(0);
  const pondBiteTimer = useRef(0);
  const pondNibbleTimer = useRef(0);
  const pondFight = useRef<Fight | null>(null);
  const pondFish = useRef<Fish | null>(null);
  const pondCatchTimer = useRef(0);
  const pondReeling = useRef(false);
  const pondHoldingPointer = useRef(false);
  const pondHoldingKey = useRef(false);
  const pondBobberPos = useRef<{ x: number; z: number; visible: boolean }>({ ...EMPTY_BOBBER });
  const pondSpot = useRef<{ x: number; z: number } | null>(null);
  const [view, setView] = useState<City>(() => freshCity());
  const [phase, setPhase] = useState<Phase>("start");
  usePauseGate(phase === "day" || phase === "closing");
  const [tool, setTool] = useState<ToolId>("house");
  const [hover, setHover] = useState<{ x: number; z: number } | null>(null);
  const [bests, setBests] = useState<Bests>({});
  const [pickedMode, setPickedMode] = useState<RunMode>("week");
  const [ending, setEnding] = useState<Ending>("week");
  const [recapView, setRecapView] = useState<{ lines: string[]; shown: number } | null>(null);
  const [crowd, setCrowd] = useState<CitizenState[]>([]);
  const [simView, setSimView] = useState<Sim>(() => freshSim());
  const [openLines, setOpenLines] = useState<{ timeLeft: number; shoppers: number; diners: number; vans: number; pendingBag: string | null } | null>(null);
  const [vanView, setVanView] = useState<{ id: number; x: number; z: number; yaw: number; ready: boolean }[]>([]);
  const [bagCode, setBagCode] = useState("");
  const [pondView, setPondView] = useState<PondView | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [plantPlotIdx, setPlantPlotIdx] = useState(0);
  // Dock + sheet UI (UI_PATTERNS.md §1–2): which system's sheet is open, and
  // the collapsible stats strip. desiredPanel is what the player last asked
  // for — kept across phase changes so the Kitchen sheet reopens its pond
  // sister next morning, but it never forces a sheet open during Open
  // unless the customer/keyboard auto-open rules below say so.
  const [panel, setPanel] = useState<"build" | "shop" | "kitchen" | "depot" | "pond" | "customers" | null>("build");
  const [desiredPanel, setDesiredPanel] = useState<"shop" | "kitchen" | "depot" | "pond" | "customers" | null>(null);
  const [statsOpen, setStatsOpen] = useState(false);
  const panelRef = useRef(panel);
  const desiredPanelRef = useRef(desiredPanel);
  // Morning latch: once the player closes the sheet by hand, the morning
  // default (build / checklist) must not keep reopening it. Cleared when a
  // new day starts (finishDay) or a tab is tapped.
  const morningClosedRef = useRef(false);
  panelRef.current = panel;
  desiredPanelRef.current = desiredPanel;
  const bestsRef = useRef(bests);
  bestsRef.current = bests;
  // First-morning HUD reveal: pieces fade/slide in one by one instead of all at
  // once. Armed in beginRun and cleared once the build phase settles.
  const [hudReveal, setHudReveal] = useState(false);
  const hudRevealTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const codeField = useRef<HTMLInputElement>(null);

  const bestForMode = bests[view.mode] ?? 0;

  const syncCity = () => setView(cloneCity(city.current));
  const syncSim = () => setSimView(cloneSim(sim.current));

  // --- Dock/sheet helpers (UI_PATTERNS.md §1–2) ---
  // togglePanel is the ONLY way the player opens/closes sheets by hand.
  const togglePanel = (
    next: "build" | "shop" | "kitchen" | "depot" | "pond" | "customers",
  ) => {
    if (panelRef.current === next) {
      morningClosedRef.current = true;
      setPanel(null);
      return;
    }
    morningClosedRef.current = false;
    setPanel(next);
    if (next !== "build") setDesiredPanel(next);
    playSoundEffect(SFX.click, 0.4);
  };

  // Auto-open-once rules. Early returns: first matching condition wins.
  // Customers sheet opens when the first customer arrives (Open only).
  // Keyboard sheet opens when a van waits (bag code visible) — once per bag.
  const wantedAutoSheet = useRef<string | null>(null);
  const tryAutoOpen = (isOpenPhase: boolean, hasWaitingBag: boolean, customerCount: number) => {
    if (!isOpenPhase) return;
    if (hasWaitingBag && wantedAutoSheet.current !== "depot") {
      wantedAutoSheet.current = "depot";
      setPanel("depot");
      setDesiredPanel("depot");
      return;
    }
    if (customerCount > 0 && wantedAutoSheet.current !== "customers") {
      wantedAutoSheet.current = "customers";
      setPanel("customers");
      setDesiredPanel("customers");
    }
    // Note: auto-open never closes a sheet the player opened by hand.
  };

  const goTo = (next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  };

  const setToolBoth = (next: ToolId) => {
    toolRef.current = next;
    setTool(next);
  };

  const syncCrowd = () => setCrowd(citizens.current.map((c) => ({ ...c })));

  // --- PC clock: one continuous day, 07:00 -> 19:00 (1s = 1 in-game minute) ---
  const clockMinutes = () => Math.min(DAY_MINUTES, Math.round(dayClock.current));
  const clockLabel = () => {
    const mins = clockMinutes();
    const h = DAY_START_HOUR + Math.floor(mins / 60);
    const m = mins % 60;
    return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
  };
  const clockLeft = () => Math.max(0, DAY_MINUTES - clockMinutes());
  // businesses ticks (shoppers/diners/vans/pond) only run while the town is
  // awake: after the 07:00 opening crowd arrives, before the 19:00 settle.
  // Building/stocking stays available all day; the day itself never resets
  // to a "morning" phase — 19:00 is night, then 07:00 of the next day.
  const townAwake = () => phaseRef.current === "day" && dayClock.current >= 0;

  // --- Shop scene (Corner Shop page inside the town) ---
  // viewMode swaps the town board for the shop interior. The day clock and
  // every town economy keep running while you are inside; only the camera
  // and the rendered set change.
  const [viewMode, setViewMode] = useState<"town" | "shop">("town");
  const viewModeRef = useRef<"town" | "shop">("town");
  // Bounded map orbit (town view): the Reset-view chip bumps this so the
  // camera rig glides home. The shop camera is scripted — orbit locks there.
  const [resetTick, setResetTick] = useState(0);
  useEffect(() => {
    setOrbitLocked(viewMode === "shop");
    return () => setOrbitLocked(false);
  }, [setOrbitLocked, viewMode]);
  const enterShop = () => {
    if (pausedRef.current || phaseRef.current !== "day") return;
    if (countTiles(city.current.grid, "shop") === 0) {
      playSoundEffect(SFX.error, 0.5);
      showSnackbar("Build a Shop tile first");
      return;
    }
    viewModeRef.current = "shop";
    setViewMode("shop");
    setPanel(null);
    playSoundEffect(SFX.door, 0.5);
  };
  const exitShop = () => {
    viewModeRef.current = "town";
    setViewMode("town");
    morningClosedRef.current = true;
    setPanel(null);
    playSoundEffect(SFX.click, 0.4);
  };
  const shopBodies = useRef(new Map<number, Group>());
  const mapBodies = useRef(new Map<number, Group>());
  const shopBars = useRef(new Map<number, Mesh>());
  const shopKeeperBody = useRef<Group>(null);
  const shopKeeper = useRef<KeeperState>({ x: SHOP_KEEPER_HOME[0], z: SHOP_KEEPER_HOME[1], facing: Math.PI });
  const shopErrand = useRef<{ id: ProductId; shopperId: number; picked: boolean } | null>(null);
  const [shopScene, setShopScene] = useState<ShopSceneView[]>([]);
  const [carrying, setCarrying] = useState<ProductId | null>(null);
  const [pricingMode, setPricingMode] = useState(false);
  const syncShopScene = () => {
    const front = shoppers.current.find((c) => !c.leaving);
    setShopScene(
      shoppers.current.map((c) => ({
        id: c.id,
        color: c.color,
        want: c.leaving ? null : c.want,
        mapWant: c.leaving ? null : c.want,
        label: c === front,
      })),
    );
  };
  const attachShopper = (id: number, group: Group | null) => {
    if (!group) {
      shopBodies.current.delete(id);
      return;
    }
    shopBodies.current.set(id, group);
    const shopper = shoppers.current.find((c) => c.id === id);
    if (shopper) group.position.set(shopper.x, 0, shopper.z);
  };
  const attachMapShopper = (id: number, group: Group | null) => {
    if (!group) {
      mapBodies.current.delete(id);
      return;
    }
    mapBodies.current.set(id, group);
    const shopper = shoppers.current.find((c) => c.id === id);
    if (shopper) group.position.set(shopper.mx, 0, shopper.mz);
  };
  const attachShopBar = (id: number, mesh: Mesh | null) => {
    if (!mesh) {
      shopBars.current.delete(id);
      return;
    }
    shopBars.current.set(id, mesh);
  };

  const seedCitizens = () => {
    citizens.current = [];
    citizens.current = adjustCrowdForPopulation(citizens.current, city.current.population, nextCitizenId.current, Math.random);
    nextCitizenId.current += citizens.current.length;
    syncCrowd();
  };

  const businessSeededDay = useRef(-1);
  const beginRun = (next: City, nextSim: Sim, message: string, startMinutes = 0) => {
    city.current = next;
    sim.current = nextSim;
    // Fresh runs start at 07:00; a restored save resumes mid-day where the
    // player left off (see loadCity + the per-minute persist in useFrame).
    dayClock.current = startMinutes;
    dayShownMinute.current = -1;
    shoppers.current = [];
    diners.current = [];
    orders.current = [];
    vans.current = [];
    bags.current = [];
    shopErrand.current = null;
    shopKeeper.current = { x: SHOP_KEEPER_HOME[0], z: SHOP_KEEPER_HOME[1], facing: Math.PI };
    viewModeRef.current = "town";
    setViewMode("town");
    setShopScene([]);
    setCarrying(null);
    setPricingMode(false);
    setVanView([]);
    setPondView(null);
    setOpenLines(null);
    recap.current = null;
    setRecapView(null);
    setOpenLines(null);
    districtIndex.current = districtForProgress(next.day).index;
    syncCity();
    syncSim();
    seedCitizens();
    // Stagger the first-morning HUD in (see .hudReveal in the CSS module), then
    // settle to the normal HUD. Later days and Open skip this entirely.
    setHudReveal(true);
    if (hudRevealTimer.current) clearTimeout(hudRevealTimer.current);
    hudRevealTimer.current = setTimeout(() => setHudReveal(false), 2600);
    businessSeededDay.current = -1;
    goTo("day");
    playSoundEffect(SFX.start, 0.5);
    showSnackbar(message, 2600);
  };

  const startGame = (mode: RunMode = pickedMode) => {
    setToolBoth("house");
    beginRun(freshCity(mode), freshSim(), "Day 1. Found your town — lay a road first");
  };

  const abandonRun = () => {
    if (!window.confirm("Start a new town from day 1? Current sim progress will be lost.")) return;
    startGame(city.current.mode);
  };

  const handleStart = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    if (phaseRef.current === "day" || phaseRef.current === "closing") {
      playSoundEffect(BAD);
      showSnackbar("Game is already in progress!");
      return;
    }
    startGame();
  };

  const endGame = (result: Ending, message: string) => {
    setEnding(result);
    const state = city.current;
    state.score = finalScore(state.cash, state.earnedTotal);
    setBests((current) => {
      const next = {
        ...current,
        [state.mode]: keepBest(current[state.mode] ?? 0, state.score),
      };
      writeGameRecord(GAME_ID, {
        best: next.week ?? 0,
        progress: state.day,
        save: { city: state, sim: sim.current, tool: toolRef.current, bests: next },
      });
      return next;
    });
    syncCity();
    goTo("over");
    if (result === "week") {
      playSoundEffect(SFX.cheer, 0.6);
    } else {
      playSoundEffect(BAD);
    }
    showSnackbar(message, 3200);
  };

  const finishDay = (bankrupt: boolean, report: NightReport) => {
    const state = city.current;
    setRecapView(null);
    if (bankrupt) {
      endGame("bankrupt", `Upkeep was $${toScore(report.upkeep)}. The town went broke`);
      return;
    }
    const cfg = levelConfig(state.level);
    const cleared = state.cash >= cfg.cashGoal && state.happiness >= cfg.happinessFloor;
    if (cleared) {
      goTo("clear");
      playSoundEffect(SFX.cheer, 0.6);
      showSnackbar(`Level ${cfg.level} clear — ${cfg.name}`, 3400);
      return;
    }
    if (isFinalDay(state.mode, state.day)) {
      const days = modeDays(state.mode);
      const label = days === 3 ? "Sprint complete" : "Week complete";
      endGame("week", `${label}. Final score $${toScore(state.score)}`);
      return;
    }
    state.day += 1;
    dayClock.current = 0;
    dayShownMinute.current = -1;
    citizens.current = adjustCrowdForPopulation(citizens.current, state.population, nextCitizenId.current, Math.random);
    nextCitizenId.current += 1;
    syncCrowd();
    syncCity();
    // Next morning on the same continuous clock: reopen the system the
    // player used last (kept across nights).
    morningClosedRef.current = false;
    setPanel(desiredPanelRef.current ?? "build");
    goTo("day");
    playSoundEffect(SFX.start, 0.5);
    const district = districtForProgress(state.day);
    if (district.index !== districtIndex.current) {
      districtIndex.current = district.index;
      showSnackbar(`Day ${state.day}. ${district.name}`, 2800);
    } else {
      showSnackbar(`Day ${state.day}. Keep building`, 2400);
    }
  };

  // ----- Morning (slice 2): restock spoils, grow gardens, clear the open phase -----

  const advanceMorning = () => {
    const s = sim.current;
    // Spoils perish overnight (Corner Shop pattern).
    for (const product of PRODUCTS) {
      if (product.spoils) s.stock[product.id] = 0;
    }
    s.plots = growOvernight(s.plots);
    shoppers.current = [];
    diners.current = [];
    orders.current = [];
    vans.current = [];
    bags.current = [];
    setVanView([]);
    daySold.current = 0;
    dayEarned.current = 0;
    dayKitchen.current = 0;
    dayLost.current = 0;
    dayDeliveries.current = 0;
    dayFish.current = 0;
    dayFishCount.current = 0;
    pondPhase.current = "idle";
    pondFight.current = null;
    pondFish.current = null;
    pondBobberPos.current = { ...EMPTY_BOBBER };
    pondSpot.current = null;
    setPondView(null);
    setBagCode("");
    syncSim();
  };

  const openDay = () => {
    // Retained for the "Close & pay bills" button: jumping the clock to
    // 19:00 settles the day exactly like waiting for the clock to reach it.
    if (pausedRef.current || phaseRef.current !== "day") return;
    if (viewModeRef.current === "shop") {
      playSoundEffect(SFX.error, 0.4);
      showSnackbar("Leave the shop first (Back to town), then close the day");
      return;
    }
    dayClock.current = DAY_MINUTES;
  };
  const startBusinessDay = () => {
    if (pausedRef.current || phaseRef.current !== "day") return;
    const s = sim.current;
    const shopCount = countTiles(city.current.grid, "shop");
    const gardenCount = countTiles(city.current.grid, "garden");
    const pondCount = countTiles(city.current.grid, "pond");
    const depotCount = countTiles(city.current.grid, "depot");
    if (shopCount === 0 && gardenCount === 0 && pondCount === 0 && depotCount === 0) {
      return; // quiet empty town — businesses seed themselves once built
    }
    // Business starts clean: no sheet forced; customers/depot auto-open when
    // their first event arrives (tryAutoOpen). desiredPanel keeps memory.
    setPanel(null);
    wantedAutoSheet.current = null;
    // First customer walks in after a drawn-out beat, not instantly — the
    // shop should feel discovered, not flooded, on day one.
    shopTimer.current = shopSpawnGap(s.rep, city.current.day);
    kitchenTimer.current = 1.2;
    // Slice 3: vans + bag queue spawn with the day (one van per depot).
    vans.current = startVans(depotCount);
    bags.current = makeBagQueue(depotCount);
    vans.current.forEach((van, i) => {
      van.bagIndex = i;
      van.pay = bags.current[i]?.points ?? 0;
    });
    pondPhase.current = "idle";
    pondFight.current = null;
    pondFish.current = null;
    setPondView({ phase: "idle", power: 0, tension: 0, distance: 0, surging: false, fish: null, bobber: null, spot: null });
    setOpenLines({ timeLeft: DAY_MINUTES, shoppers: 0, diners: 0, vans: vans.current.length, pendingBag: null });
    // startBusinessDay only seeds vans/bags; the phase stays "day" all day.
    playSoundEffect(SFX.door, 0.5);
    showSnackbar("Town awake — build, stock and serve until 19:00", 2400);
  };

  const closeDay = () => {
    if (pausedRef.current || phaseRef.current !== "day") return;
    // Night recap owns the screen; close any sheet first (reopens next
    // morning via desiredPanel).
    setPanel(null);
    const state = city.current;
    const report = nightReport(state.grid, state.happiness);
    const rent = rentFor(state.day, state.mode);
    const simIncome = dayEarned.current + dayKitchen.current + dayDeliveries.current + dayFish.current;
    const net = simIncome + report.net - rent;
    const bankrupt = state.cash + net < 0;
    const sold = daySold.current;
    const earned = dayEarned.current;
    const kitchen = dayKitchen.current;
    const deliveries = dayDeliveries.current;
    const fishCash = dayFish.current;
    const fishCount = dayFishCount.current;
    const lost = dayLost.current;

    const lines: RecapLine[] = [
      { text: `Night ${state.day} — the town settles` },
      {
        text: `Shops sold $${toScore(earned)} · kitchens $${toScore(kitchen)} · vans $${toScore(deliveries)} · pond $${toScore(fishCash)}`,
        sound: simIncome > 0 ? SFX.sale : undefined,
        act: () => {
          state.cash += simIncome;
          state.earnedTotal += simIncome;
          state.score = finalScore(state.cash, state.earnedTotal);
          syncCity();
        },
      },
      {
        text: `Rent & taxes $${toScore(report.income)} · upkeep $${report.upkeep} + city bills $${rent}`,
        sound: BAD,
        act: () => {
          state.cash += report.income;
          state.cash -= report.upkeep + rent;
          state.happiness = report.happiness;
          state.population = report.population;
          syncCity();
        },
      },
      {
        text: `Population ${report.population} · Happiness ${report.happiness}% · reputation ${toScore(sim.current.rep)}`,
        sound: SFX.line,
      },
      {
        text: `Served ${sold} shoppers · ${fishCount} fish · ${lost} walked out`,
      },
      bankrupt
        ? { text: `Bills $${toScore(report.upkeep + rent)}. You had $${toScore(state.cash + simIncome + report.income)}. Bankrupt`, sound: SFX.error }
        : { text: `Cash left $${toScore(state.cash + net)}`, sound: SFX.coins },
    ];

    recap.current = { lines, shown: 0, timer: RECAP_START, finish: () => finishDay(bankrupt, report) };
    setRecapView({ lines: lines.map((l) => l.text), shown: 0 });
    setOpenLines(null);
    goTo("closing");
    playSoundEffect(SFX.clock, 0.6);
  };

  const runRecap = (dt: number) => {
    const task = recap.current;
    if (!task) return;
    task.timer -= dt;
    if (task.timer > 0) return;
    if (task.shown >= task.lines.length) {
      recap.current = null;
      advanceMorning();
      task.finish();
      return;
    }
    const line = task.lines[task.shown];
    task.shown += 1;
    task.timer = task.shown >= task.lines.length ? RECAP_HOLD : RECAP_GAP;
    line.act?.();
    playSoundEffect(line.sound ?? SFX.line, 0.5);
    setRecapView((current) => current && { ...current, shown: task.shown });
  };

  const advanceLevel = () => {
    if (pausedRef.current || phaseRef.current !== "clear") return;
    const state = city.current;
    state.level += 1;
    const cfg = levelConfig(state.level);
    syncCity();
    dayClock.current = 0;
    dayShownMinute.current = -1;
    businessSeededDay.current = -1;
    goTo("day");
    playSoundEffect(SFX.start, 0.5);
    showSnackbar(`Level ${cfg.level}: ${cfg.name} — ${cfg.goal}`, 3000);
  };

  // ----- Build interactions -----

  const tapTile = (x: number, z: number) => {
    if (pausedRef.current || phaseRef.current !== "day" || viewModeRef.current === "shop") return;
    const state = city.current;
    const current = state.grid[z][x];
    const selected = toolRef.current;

    if (selected === "bulldoze") {
      if (current === "empty") return;
      if (state.cash < BULLDOZE_COST) {
        playSoundEffect(SFX.error, 0.5);
        showSnackbar("Not enough cash to bulldoze");
        return;
      }
      state.cash -= BULLDOZE_COST;
      state.grid[z][x] = "empty";
      playSoundEffect(SFX.build, 0.5);
      syncCity();
      showSnackbar(`${buildingById(current).name} demolished`, 1400);
      return;
    }

    if (current !== "empty") {
      // Tap-a-building bubble (UI_PATTERNS.md §3): tapping your own
      // shop/garden/pond/depot opens its sheet instead of erroring.
      // Houses/roads/etc. still explain themselves. Tool must be a build
      // tool here — bulldoze already returned above.
      const sheetFor: Partial<Record<TileKind, "shop" | "kitchen" | "pond" | "depot">> = {
        shop: "shop",
        garden: "kitchen",
        pond: "pond",
        depot: "depot",
      };
      const sheet = sheetFor[current];
      if (sheet) {
        if (current === "shop") {
          enterShop();
          return;
        }
        togglePanel(sheet);
        return;
      }
      playSoundEffect(SFX.error, 0.4);
      showSnackbar("Tile occupied — bulldoze it first");
      return;
    }
    if (!isBuildable(z)) {
      playSoundEffect(SFX.error, 0.4);
      showSnackbar("That row is locked all game — build on the front 3 rows (greyed tiles at the back)");
      return;
    }
    const building = BUILDINGS.find((b) => b.id === selected);
    if (!building) return;
    if (state.cash < building.cost) {
      playSoundEffect(SFX.error, 0.5);
      showSnackbar("Not enough cash");
      return;
    }
    state.cash -= building.cost;
    state.grid[z][x] = building.id;
    playSoundEffect(SFX.build, 0.5);
    syncCity();
    if (building.id === "road") showSnackbar("Road laid. Houses and shops next to roads earn more", 2000);
    else if (building.id === "house") showSnackbar("House built. It needs a road and jobs to thrive", 2000);
    else if (building.id === "shop") showSnackbar("Shop opened. Adjacent roads boost its income. Stock it from the Shop tab", 2000);
    else if (building.id === "park") showSnackbar("Park planted. Nearby homes earn more and feel happier", 2000);
    else if (building.id === "garden") showSnackbar("Garden planted. Plant and water plots in the Kitchen tab", 2000);
    else if (building.id === "pond") showSnackbar("Pond dug. During Open Day, cast from the Pond tab and fish for cash", 2200);
    else if (building.id === "depot") showSnackbar("Depot raised. During Open Day, type each van's bag code to dispatch it", 2200);
    else if (building.id === "plaza") showSnackbar("Plaza paved. Echo bonuses come in a later slice", 2000);
    else showSnackbar("Factory built. It needs a road to earn", 2000);
  };

  const pickTool = (next: ToolId) => {
    if (pausedRef.current || phaseRef.current !== "day" || viewModeRef.current === "shop") return;
    setToolBoth(next);
    playSoundEffect(SFX.click, 0.4);
    // Picking a tool means "now place it" — close the Build sheet so the
    // front-row tiles underneath are exposed and tappable. Without this the
    // sheet covers exactly the rows you're meant to click and every tap
    // lands on the sheet (or the visible locked back rows).
    morningClosedRef.current = true;
    setPanel(null);
  };

  // ----- Morning desk handlers (build phase) -----

  // Buying/pricing run from BOTH the town Shop sheet and the in-shop crates,
  // so no viewMode guard here — only the paused/phase gates.
  const buyPack = (id: ProductId) => {
    if (pausedRef.current || phaseRef.current !== "day") return;
    const s = sim.current;
    const product = productById(id);
    if (city.current.cash < product.packCost) {
      playSoundEffect(SFX.error, 0.5);
      showSnackbar("Not enough cash");
      return;
    }
    if (s.stock[id] + product.packSize > MAX_STOCK) {
      playSoundEffect(SFX.error, 0.5);
      showSnackbar("Stock is full");
      return;
    }
    city.current.cash -= product.packCost;
    s.stock[id] += product.packSize;
    playSoundEffect(SFX.pickUp, 0.5);
    syncCity();
    syncSim();
  };

  // Singles: top up one unit at unitCost (for the last customer before a
  // pack makes sense). Same guards as buyPack, one item at a time.
  const buySingle = (id: ProductId) => {
    if (pausedRef.current || phaseRef.current !== "day") return;
    const s = sim.current;
    const product = productById(id);
    if (city.current.cash < product.unitCost) {
      playSoundEffect(SFX.error, 0.5);
      showSnackbar("Not enough cash");
      return;
    }
    if (s.stock[id] + 1 > MAX_STOCK) {
      playSoundEffect(SFX.error, 0.5);
      showSnackbar("Stock is full");
      return;
    }
    city.current.cash -= product.unitCost;
    s.stock[id] += 1;
    playSoundEffect(SFX.pickUp, 0.5);
    syncCity();
    syncSim();
  };

  const bumpPrice = (id: ProductId, delta: number) => {
    if (pausedRef.current || phaseRef.current !== "day") return;
    const s = sim.current;
    const next = Math.max(MIN_PRICE, Math.min(MAX_PRICE, s.prices[id] + delta));
    if (next === s.prices[id]) return;
    s.prices[id] = next;
    playSoundEffect(SFX.click, 0.4);
    syncSim();
  };

  const plantPlot = (index: number, crop: CropId) => {
    if (pausedRef.current || phaseRef.current !== "day" || viewModeRef.current === "shop") return;
    const s = sim.current;
    const plot = s.plots[index];
    if (!plot || plot.crop) return;
    const seed = cropById(crop);
    if (city.current.cash < seed.seedCost) {
      playSoundEffect(SFX.error, 0.5);
      showSnackbar("Not enough cash for seeds");
      return;
    }
    city.current.cash -= seed.seedCost;
    s.plots[index] = { crop, age: 0, watered: false, dry: 0 };
    playSoundEffect(SFX.plant, 0.5);
    syncCity();
    syncSim();
  };

  const waterPlot = (index: number) => {
    if (pausedRef.current || phaseRef.current !== "day" || viewModeRef.current === "shop") return;
    const s = sim.current;
    const plot = s.plots[index];
    if (!plot?.crop || plot.watered) return;
    s.plots[index] = { ...plot, watered: true };
    playSoundEffect(SFX.water, 0.5);
    syncSim();
  };

  const harvestPlot = (index: number) => {
    if (pausedRef.current || phaseRef.current !== "day" || viewModeRef.current === "shop") return;
    const s = sim.current;
    const plot = s.plots[index];
    if (!plot?.crop || !isRipe(plot)) return;
    const crop = cropById(plot.crop);
    const room = MAX_PANTRY - (s.pantry.tomato + s.pantry.basil + s.pantry.pepper);
    if (room <= 0) {
      showSnackbar("Pantry is full", 1600);
      return;
    }
    const taken = Math.min(crop.harvest, room);
    s.pantry[plot.crop] += taken;
    s.plots[index] = { crop: null, age: 0, watered: false, dry: 0 };
    playSoundEffect(SFX.harvest[Math.floor(Math.random() * SFX.harvest.length)], 0.5);
    syncSim();
  };

  const buyBigOven = () => {
    if (pausedRef.current || phaseRef.current !== "day" || viewModeRef.current === "shop") return;
    const s = sim.current;
    if (s.ovenSlots >= BIG_OVEN_SLOTS) {
      showSnackbar("Oven already upgraded", 1600);
      return;
    }
    if (city.current.cash < BIG_OVEN_COST) {
      playSoundEffect(SFX.error, 0.5);
      showSnackbar("Not enough cash for the big oven");
      return;
    }
    city.current.cash -= BIG_OVEN_COST;
    s.ovenSlots = BIG_OVEN_SLOTS;
    playSoundEffect(SFX.sale, 0.5);
    syncCity();
    syncSim();
    showSnackbar("Big oven installed — kitchens bake twice as fast", 2200);
  };

  // ----- Open-phase stepping (serving) -----

  // ----- Slice 3: vans, bag codes, pond fishing -----

  const firstPondSpot = (): { x: number; z: number } | null => {
    const grid = city.current.grid;
    for (let z = 0; z < GRID; z += 1) {
      for (let x = 0; x < GRID; x += 1) {
        if (grid[z][x] === "pond") {
          const [wx, wz] = toWorld(x, z);
          return { x: wx, z: wz };
        }
      }
    }
    return null;
  };

  const firstDoorSpot = (): { x: number; z: number } | null => {
    const grid = city.current.grid;
    for (let z = 0; z < GRID; z += 1) {
      for (let x = 0; x < GRID; x += 1) {
        const kind = grid[z][x];
        if (kind === "house" || kind === "shop") {
          const [wx, wz] = toWorld(x, z);
          return { x: wx, z: wz };
        }
      }
    }
    return null;
  };

  const firstDepotSpot = (): { x: number; z: number } | null => {
    const grid = city.current.grid;
    for (let z = 0; z < GRID; z += 1) {
      for (let x = 0; x < GRID; x += 1) {
        if (grid[z][x] === "depot") {
          const [wx, wz] = toWorld(x, z);
          return { x: wx, z: wz };
        }
      }
    }
    return null;
  };

  const syncVanView = () => {
    setVanView(
      vans.current.map((van) => {
        const place = vanPlace(van);
        return { id: van.id, x: place.x, z: place.z, yaw: vanYaw(van), ready: van.state === "waiting" };
      }),
    );
  };

  const syncPond = () => {
    const fight = pondFight.current;
    setPondView({
      phase: pondPhase.current,
      power: pondPower.current,
      tension: fight?.tension ?? 0,
      distance: fight?.distance ?? 0,
      surging: fight?.surging ?? false,
      fish: pondFish.current ?? fight?.fish ?? null,
      bobber: { ...pondBobberPos.current },
      spot: pondSpot.current,
    });
  };

  const submitBagCode = () => {
    if (pausedRef.current || phaseRef.current !== "day") return;
    const van = vans.current.find((v) => v.state === "waiting");
    if (!van) return;
    const bag = bags.current[van.bagIndex];
    if (!bag) return;
    const result = tryBagCode(bagCode, bag);
    if (result === "empty") {
      showSnackbar("Type the bag code first", 1400);
      return;
    }
    if (result === "wrong") {
      playSoundEffect(BAD, 0.5);
      showSnackbar(`Wrong code. This bag's code is ${prettyCode(bag.code)}`, 2200);
      return;
    }
    van.state = "delivering";
    van.pay = bag.points;
    if (bag.bonusSeconds > 0) {
      // priority bags buy a little more day (minutes on the PC clock)
      dayClock.current = Math.max(0, dayClock.current - bag.bonusSeconds);
    }
    setBagCode("");
    if (codeField.current) codeField.current.value = "";
    playSoundEffect(SFX.dispatch, 0.5);
    showSnackbar(`Dispatched ${BAG_KIND_LABEL[bag.kind]} bag — $${bag.points} on delivery`, 2000);
    syncVanView();
  };

  const pondSetPhase = (next: PondPhase) => {
    pondPhase.current = next;
    syncPond();
  };

  const pondPress = () => {
    if (pausedRef.current || phaseRef.current !== "day") return;
    const current = pondPhase.current;
    if (current === "idle") {
      pondPower.current = 0;
      pondDir.current = 1;
      pondSetPhase("charging");
      playSoundEffect(SFX.click, 0.4);
      return;
    }
    if (current === "nibble") {
      const fish = pondFish.current;
      if (!fish) {
        pondSetPhase("idle");
        return;
      }
      pondFight.current = startFight(fish);
      pondSetPhase("fight");
      playSoundEffect(SFX.sale, 0.6);
      showSnackbar(`${fish.name} on the line! Hold to reel, ease off in surges`, 2400);
      return;
    }
    if (current === "waiting") {
      // Too soon — the fish spooks and you recast.
      pondFish.current = null;
      pondBobberPos.current = { ...EMPTY_BOBBER };
      pondSetPhase("idle");
      playSoundEffect(SFX.error, 0.5);
      showSnackbar("Too soon! Fish scared off", 2000);
    }
  };

  const pondRelease = () => {
    if (pausedRef.current || phaseRef.current !== "day") return;
    if (pondPhase.current !== "charging") return;
    const power = Math.max(POWER_MIN, Math.min(1, pondPower.current));
    const zone = zoneForPower(power);
    const fish = fishForZone(zone);
    pondFish.current = fish;
    const spot = pondSpot.current ?? firstPondSpot() ?? { x: 0, z: 0 };
    pondSpot.current = spot;
    const cast = pickZoneSpot(zone);
    // Bobber lands inside the pond tile area (kept in world coords near the tile).
    pondBobberPos.current = {
      x: spot.x + cast.x * 0.06,
      z: spot.z - cast.distance * 0.04,
      visible: true,
    };
    pondBiteTimer.current = randomBiteDelay();
    pondCastTimer.current = 0;
    pondSetPhase("waiting");
    playSoundEffect(SFX.castSnap, 0.5);
    showSnackbar(`Landed in the ${ZONE_LABELS[zone]}. Wait for a bite…`, 2200);
  };

  const pondFinishFight = (result: "landed" | "snapped") => {
    const fight = pondFight.current;
    const fish = fight?.fish ?? pondFish.current;
    pondFight.current = null;
    pondFish.current = null;
    pondBobberPos.current = { ...EMPTY_BOBBER };
    if (result === "snapped" || !fish) {
      pondSetPhase("idle");
      playSoundEffect(SFX.error, 0.6);
      showSnackbar(fish ? `Line snapped! The ${fish.name} got away` : "Line snapped!", 2200);
      return;
    }
    const worth = fishWorth(fish, fight?.tension ?? 0);
    dayFish.current += worth;
    dayFishCount.current += 1;
    sim.current.rep = clampKitchenRep(sim.current.rep + 1);
    pondCatchTimer.current = CATCH_HOLD;
    pondSetPhase("caught");
    playSoundEffect(SFX.coins, 0.7);
    if (fish.id === ("golden" as FishId)) playSoundEffect(SFX.cheer, 0.7);
    showSnackbar(`Caught ${fish.name} +$${worth}`, 2400);
    syncSim();
  };

  const stepPond = (dt: number) => {
    const current = pondPhase.current;
    if (current === "charging") {
      pondPower.current += pondDir.current * POWER_SWEEP * dt;
      if (pondPower.current >= 1) {
        pondPower.current = 1;
        pondDir.current = -1;
      }
      if (pondPower.current <= 0) {
        pondPower.current = 0;
        pondDir.current = 1;
      }
      syncPond();
      return;
    }
    if (current === "waiting") {
      pondBiteTimer.current -= dt;
      if (pondBiteTimer.current <= 0) {
        pondNibbleTimer.current = NIBBLE_WINDOW;
        pondSetPhase("nibble");
        playSoundEffect(SFX.pass, 0.5);
      }
      return;
    }
    if (current === "nibble") {
      pondNibbleTimer.current -= dt;
      if (pondNibbleTimer.current <= 0) {
        pondBiteTimer.current = randomNibbleGap();
        pondSetPhase("waiting");
      }
      return;
    }
    if (current === "fight") {
      const fight = pondFight.current;
      if (!fight) return;
      const result = stepFight(fight, pondReeling.current, dt);
      syncPond();
      if (result) pondFinishFight(result);
      return;
    }
    if (current === "caught") {
      pondCatchTimer.current -= dt;
      if (pondCatchTimer.current <= 0) pondSetPhase("idle");
    }
  };

  // One step of the living day: shoppers, diners, vans and the pond all tick
  // while the town is awake. Called every frame in the "day" phase; the
  // shop scene reuses the same shoppers (with bodies) — see stepShopScene.
  const stepDay = (dt: number) => {
    const state = city.current;
    const s = sim.current;
    const shopCount = countTiles(state.grid, "shop");
    const gardenCount = countTiles(state.grid, "garden");
    if (!townAwake()) return;

    // Shoppers (Corner Shop pattern) — gradual pacing: early days space
    // customers far apart (dayPace) and active shoppers are capped by town
    // size (houses = residents who shop), so a brand-new shop draws a
    // trickle, not a flood. Spawn-delayed at the cap, not dropped.
    if (shopCount > 0) {
      shopTimer.current -= dt;
      if (shopTimer.current <= 0) {
        const cap = maxActiveShoppers(state.population, shopCount, state.day);
        if (shoppers.current.length < cap) {
          shopTimer.current = shopSpawnGap(s.rep, state.day) / Math.max(1, shopCount);
          const want = randomWant(state.day);
          // The map twin starts at a random house (or the board edge when the
          // town is still empty) and walks to the first shop tile's door.
          const mapStart = shopperMapStart(state.grid, nextShopperId.current);
          const shopDoor = shopperMapDoor(state.grid) ?? mapStart;
          shoppers.current.push({
            id: nextShopperId.current++,
            color: pickShopperColor(nextShopperId.current),
            want,
            pay: willingToPay(productById(want), s.rep),
            patience: shopperPatience(state.day),
            maxPatience: shopperPatience(state.day),
            served: false,
            taken: false,
            x: SHOP_ENTER[0],
            z: SHOP_ENTER[1],
            facing: 0,
            checked: false,
            leaving: false,
            path: [SHOP_DOORWAY],
            mx: mapStart[0],
            mz: mapStart[1],
            mfacing: 0,
            mpath: [shopDoor],
          });
          syncShopScene();
        } else {
          // At cap: wait a short beat, then re-check (start-of-day pacing).
          shopTimer.current = shopSpawnGap(s.rep, state.day) * 0.8;
        }
      }
    }

    // Diners (Pizza Garden pattern).
    if (gardenCount > 0) {
      kitchenTimer.current -= dt;
      if (kitchenTimer.current <= 0) {
        kitchenTimer.current = kitchenSpawnGap(s.rep) / Math.max(1, gardenCount);
        diners.current.push({
          id: nextShopperId.current++,
          color: "#7dce82",
          order: randomOrder(),
          patience: KITCHEN_PAT,
        });
      }
    }

    // Patience + serving. A shopper who waits too long storms out through
    // the shop-scene exit and walks home on the map.
    for (const shopper of shoppers.current) {
      if (shopper.leaving || shopper.served) continue;
      shopper.patience -= dt;
      if (shopper.patience <= 0) {
        s.rep = clampKitchenRep(s.rep - 1);
        dayLost.current += 1;
        playSoundEffect(BAD, 0.4);
        shopper.leaving = true;
        shopper.path = [[SHOP_EXIT_X, shopper.z], ...SHOP_EXIT_PATH];
        shopper.mpath = [shopperMapStart(state.grid, shopper.id)];
        syncShopScene();
      }
    }
    shoppers.current = shoppers.current.filter((c) => !c.leaving || c.mpath.length > 0);
    syncShopScene();

    // Synced map twins: walk the streets toward the shop door (or home when
    // leaving) so the board shows the same shoppers entering the shop.
    for (const shopper of shoppers.current) {
      if (!shopper.mpath.length) continue;
      const [x, z] = shopper.mpath[0];
      if (walkMapShopper(shopper, x, z, dt)) shopper.mpath.shift();
    }

    const stillDiners: Diner[] = [];
    for (const diner of diners.current) {
      diner.patience -= dt;
      if (diner.patience <= 0) {
        s.rep = clampKitchenRep(s.rep - 1);
        dayLost.current += 1;
        playSoundEffect(BAD, 0.4);
        continue;
      }
      stillDiners.push(diner);
    }
    diners.current = stillDiners;

    // Bake orders in flight.
    const stillOrders: Order[] = [];
    for (const order of orders.current) {
      if (order.stage === "bake") {
        order.bake -= dt;
        if (order.bake <= 0) order.stage = "ready";
      }
      stillOrders.push(order);
    }
    orders.current = stillOrders;

    // Slice 3: vans run depot → door while a bag code is waited out.
    const depot = firstDepotSpot();
    const door = firstDoorSpot();
    let firstWaitingCode: string | null = null;
    for (const van of vans.current) {
      if (van.state === "done") continue;
      if (van.state === "toDepot") {
        if (!depot) {
          van.state = "waiting";
          continue;
        }
        if (stepVan(van, depot.x, depot.z, dt)) van.state = "waiting";
      } else if (van.state === "delivering") {
        if (!door) {
          van.state = "done";
          dayDeliveries.current += van.pay;
          daySold.current += 1;
          continue;
        }
        if (stepVan(van, door.x, door.z, dt)) {
          van.state = "done";
          dayDeliveries.current += van.pay;
          daySold.current += 1;
          s.rep = clampKitchenRep(s.rep + 1);
          playSoundEffect(SFX.coins, 0.4);
        }
      }
      if (van.state === "waiting" && firstWaitingCode === null) {
        const bag = bags.current[van.bagIndex];
        if (bag) firstWaitingCode = prettyCode(bag.code);
      }
    }
    if (vans.current.length > 0) {
      // "waiting" vans keep circulating toward the depot in the background.
      for (const van of vans.current) {
        if (van.state === "waiting" && depot) stepVan(van, depot.x, depot.z, dt);
      }
      syncVanView();
    }

    // Pond line ticks with the day clock.
    stepPond(dt);

    // Auto-open: depot sheet when a van waits (keyboard visible fast),
    // otherwise the customers sheet at the first arrival. Once per day.
    const customerCount = shoppers.current.length + diners.current.length + orders.current.length;
    tryAutoOpen(true, firstWaitingCode !== null, customerCount);

    setOpenLines({
      timeLeft: clockLeft(),
      shoppers: shoppers.current.length,
      diners: diners.current.length,
      vans: vans.current.filter((v) => v.state !== "done").length,
      pendingBag: firstWaitingCode,
    });
  };

  // Shop-scene serving (Corner Shop pattern): tap the front shopper's crate
  // and the keeper runs the errand — walk to the crate, pick the item up,
  // walk to the counter and hand it over. The sale only lands on hand-over.
  const stepKeeperTo = (x: number, z: number, dt: number) => {
    const k = shopKeeper.current;
    const dx = x - k.x;
    const dz = z - k.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.01) {
      k.facing = Math.PI;
      return true;
    }
    const step = Math.min(dist, SHOP_KEEPER_SPEED * dt);
    k.x += (dx / dist) * step;
    k.z += (dz / dist) * step;
    k.facing = Math.atan2(dx, dz);
    return dist - step < 0.01;
  };
  const pickUpShopItem = (task: { id: ProductId; shopperId: number; picked: boolean }) => {
    task.picked = true;
    sim.current.stock[task.id] -= 1;
    setCarrying(task.id);
    playSoundEffect(SFX.pickUp, 0.5);
    syncSim();
  };
  const handOverShopItem = (task: { id: ProductId; shopperId: number; picked: boolean }) => {
    shopErrand.current = null;
    setCarrying(null);
    const s = sim.current;
    const product = productById(task.id);
    const shopper = shoppers.current.find((c) => c.id === task.shopperId && !c.leaving);
    if (!shopper) {
      s.stock[task.id] += 1;
      syncSim();
      showSnackbar(`They left. ${product.name} goes back on the shelf`, 1200);
      return;
    }
    const price = s.prices[task.id];
    daySold.current += 1;
    dayEarned.current += price;
    s.rep = clampKitchenRep(s.rep + 1);
    shopper.served = true;
    shopper.leaving = true;
    shopper.path = [[SHOP_EXIT_X, shopper.z], ...SHOP_EXIT_PATH];
    shopper.mpath = [shopperMapStart(city.current.grid, shopper.id)];
    playSoundEffect(SFX.sale, 0.5);
    showSnackbar(`Sold ${product.name} +${price}`, 1200);
    syncSim();
    syncShopScene();
  };
  const runShopKeeper = (dt: number) => {
    const task = shopErrand.current;
    const lane = SHOP_KEEPER_HOME[1];
    if (!task) {
      stepKeeperTo(SHOP_KEEPER_HOME[0], lane, dt);
      return;
    }
    const crateX = SHOP_CRATE_X[PRODUCTS.findIndex((p) => p.id === task.id)];
    const targetX = task.picked ? SHOP_QUEUE[0][0] : crateX;
    if (!stepKeeperTo(targetX, lane, dt)) return;
    if (!task.picked) {
      pickUpShopItem(task);
      return;
    }
    handOverShopItem(task);
  };
  const shopFront = () => shoppers.current.find((c) => !c.leaving);
  const serveShopper = (shopperId: number) => {
    if (pausedRef.current || phaseRef.current !== "day") return;
    const s = sim.current;
    const shopper = shoppers.current.find((c) => c.id === shopperId);
    if (!shopper || shopper.served || shopper.leaving) return;
    if (shopErrand.current) {
      playSoundEffect(SFX.error, 0.3);
      showSnackbar("Hands full. One customer at a time", 1200);
      return;
    }
    const front = shopFront();
    if (!front || front !== shopper || !front.checked) {
      playSoundEffect(SFX.error, 0.3);
      showSnackbar("No one at the counter yet", 1200);
      return;
    }
    // Crate tapped (serveShopper is called with the crate's product):
    // handOver still checks the till below before the keeper moves.
    const product = productById(shopper.want);
    if (s.stock[shopper.want] <= 0) {
      playSoundEffect(SFX.error, 0.5);
      showSnackbar(`Out of ${product.name}`, 1600);
      return;
    }
    if (s.prices[shopper.want] > shopper.pay) {
      playSoundEffect(SFX.pass, 0.5);
      showSnackbar(`Too pricey — ${product.name} is ${s.prices[shopper.want]}`, 1800);
      return;
    }
    shopErrand.current = { id: shopper.want, shopperId: shopper.id, picked: false };
  };
  // Crate tap inside the shop scene: serve the FRONT shopper with that crate.
  const serveFrontWith = (id: ProductId) => {
    if (pausedRef.current || phaseRef.current !== "day") return;
    const s = sim.current;
    const product = productById(id);
    if (!shopUnlocked(product, city.current.day)) return;
    if (shopErrand.current) {
      playSoundEffect(SFX.error, 0.3);
      showSnackbar("Hands full. One customer at a time", 1200);
      return;
    }
    const front = shopFront();
    if (!front || !front.checked) {
      playSoundEffect(SFX.error, 0.3);
      showSnackbar("No one at the counter yet", 1200);
      return;
    }
    if (front.want !== id) {
      playSoundEffect(SFX.error, 0.5);
      front.patience -= 2;
      s.rep = clampKitchenRep(s.rep - 1);
      syncSim();
      showSnackbar(`They want ${productById(front.want).name}`, 1200);
      return;
    }
    if (s.stock[id] <= 0) {
      playSoundEffect(SFX.error, 0.5);
      showSnackbar(`Out of ${product.name}`, 1200);
      return;
    }
    shopErrand.current = { id, shopperId: front.id, picked: false };
  };

  const serveDiner = (dinerId: number) => {
    if (pausedRef.current || phaseRef.current !== "day") return;
    const s = sim.current;
    const diner = diners.current.find((c) => c.id === dinerId);
    if (!diner) return;
    const pizza = pizzaById(diner.order);
    const missing = missingTopping(pizza, s.pantry);
    if (missing) {
      playSoundEffect(SFX.error, 0.5);
      showSnackbar(`No ${missing} in the pantry`, 1800);
      return;
    }
    const busySlots = new Set(orders.current.map((o) => o.slot));
    let slot = -1;
    for (let i = 0; i < s.ovenSlots; i += 1) {
      if (!busySlots.has(i)) {
        slot = i;
        break;
      }
    }
    if (slot < 0) {
      playSoundEffect(SFX.error, 0.5);
      showSnackbar("Oven is busy", 1600);
      return;
    }
    for (const need of pizza.needs) s.pantry[need] -= 1;
    orders.current.push({ pizza: diner.order, dinerId, stage: "bake", bake: BAKE_SECONDS, slot });
    diners.current = diners.current.filter((c) => c.id !== dinerId);
    playSoundEffect(SFX.oven, 0.5);
    syncSim();
    showSnackbar(`Baking ${pizza.name}…`, 1400);
  };

  const claimOrder = (dinerId: number) => {
    if (pausedRef.current || phaseRef.current !== "day") return;
    const s = sim.current;
    const order = orders.current.find((o) => o.dinerId === dinerId);
    if (!order || order.stage !== "ready") return;
    const pizza = pizzaById(order.pizza);
    const tip = tipFor(KITCHEN_PAT);
    dayKitchen.current += pizza.price + tip;
    s.rep = clampKitchenRep(s.rep + 1);
    playSoundEffect(SFX.pizzaSale, 0.5);
    syncSim();
    orders.current = orders.current.filter((o) => o.dinerId !== dinerId);
    showSnackbar(`Served ${pizza.name} +$${pizza.price + tip}`, 1600);
  };

  const pickShopperColor = (id: number) => ["#ff8a65", "#7dce82", "#7ad7ff", "#ffd166", "#b39ddb", "#ff9900"][id % 6];
  // Town-map twin positions (grid coords → world): where a shopper appears
  // (a random house tile, or the south board edge when the town is empty) and
  // where they enter (the first shop tile, offset so they stop at its door).
  const shopperMapStart = (grid: TileKind[][], seed: number): [number, number] => {
    const houses = grid.flatMap((row, gz) => row.map((kind, gx) => (kind === "house" ? { x: gx, z: gz } : null))).filter((spot): spot is { x: number; z: number } => spot !== null);
    if (houses.length === 0) return toWorld(GRID / 2, GRID - 1);
    const house = houses[seed % houses.length];
    return toWorld(house.x, house.z);
  };
  const shopperMapDoor = (grid: TileKind[][]): [number, number] | null => {
    const shop = grid.flatMap((row, gz) => row.map((kind, gx) => (kind === "shop" ? { x: gx, z: gz } : null))).find((spot): spot is { x: number; z: number } => spot !== null);
    if (!shop) return null;
    const [wx, wz] = toWorld(shop.x, shop.z);
    return [wx, wz + TILE * 0.6];
  };
  const walkShopper = (shopper: Shopper, x: number, z: number, dt: number) => {
    const dx = x - shopper.x;
    const dz = z - shopper.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.01) {
      if (!shopper.leaving) shopper.facing = 0;
      return true;
    }
    const step = Math.min(dist, SHOP_WALK_SPEED * dt);
    shopper.x += (dx / dist) * step;
    shopper.z += (dz / dist) * step;
    shopper.facing = Math.atan2(dx, dz);
    return dist - step < 0.01;
  };
  // Moves the town-map twin toward its next waypoint (streets walk). Returns
  // true on arrival, mirroring walkShopper for the shop-scene body.
  const walkMapShopper = (shopper: Shopper, x: number, z: number, dt: number) => {
    const dx = x - shopper.mx;
    const dz = z - shopper.mz;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.05) return true;
    const step = Math.min(dist, SHOP_WALK_SPEED * 0.8 * dt);
    shopper.mx += (dx / dist) * step;
    shopper.mz += (dz / dist) * step;
    shopper.mfacing = Math.atan2(dx, dz);
    return dist - step < 0.05;
  };
  // Moves every shopper through the shop-scene queue. Runs whenever the
  // town is awake (bodies only render inside the shop, but checking prices
  // at the counter happens either way so town-board shoppers behave too).
  const stepShopScene = (dt: number) => {
    const s = sim.current;
    const line = shoppers.current.filter((c) => !c.leaving);
    line.forEach((shopper, index) => {
      const entering = shopper.path.length > 0;
      const queueSpot = SHOP_QUEUE[Math.min(index, SHOP_QUEUE.length - 1)];
      const [spotX, spotZ] = entering ? shopper.path[0] : queueSpot;
      const reached = walkShopper(shopper, spotX, spotZ, dt);
      if (reached && entering) shopper.path.shift();
      const arrived = reached && !entering;
      if (index !== 0 || !arrived || shopper.checked) return;
      shopper.checked = true;
      const product = productById(shopper.want);
      if (s.stock[shopper.want] <= 0) {
        shopper.leaving = true;
        shopper.path = [[SHOP_EXIT_X, shopper.z], ...SHOP_EXIT_PATH];
        shopper.mpath = [shopperMapStart(city.current.grid, shopper.id)];
        s.rep = clampKitchenRep(s.rep - 3);
        dayLost.current += 1;
        playSoundEffect(BAD, 0.5);
        showSnackbar(`Out of ${product.name}. They left`, 1400);
        return;
      }
      if (s.prices[shopper.want] > shopper.pay) {
        shopper.leaving = true;
        shopper.path = [[SHOP_EXIT_X, shopper.z], ...SHOP_EXIT_PATH];
        shopper.mpath = [shopperMapStart(city.current.grid, shopper.id)];
        s.rep = clampKitchenRep(s.rep - 3);
        dayLost.current += 1;
        playSoundEffect(BAD, 0.5);
        showSnackbar(`Too pricey — ${product.name} is ${s.prices[shopper.want]}`, 1400);
      }
    });
    shoppers.current.forEach((shopper) => {
      if (!shopper.leaving || !shopper.path.length) return;
      const [x, z] = shopper.path[0];
      if (walkShopper(shopper, x, z, dt)) shopper.path.shift();
    });
    const before = shoppers.current.length;
    // A shopper is gone only when BOTH bodies finished (scene exit + map walk home).
    shoppers.current = shoppers.current.filter((c) => !c.leaving || c.path.length > 0 || c.mpath.length > 0);
    if (viewModeRef.current === "shop" && shoppers.current.length !== before) syncShopScene();
  };

  const attachCitizen = (id: number, group: Group | null) => {
    if (!group) {
      citizenBodies.current.delete(id);
      return;
    }
    citizenBodies.current.set(id, group);
    const citizen = citizens.current.find((c) => c.id === id);
    if (citizen) group.position.set(citizen.x * TILE, 0, citizen.z * TILE);
  };

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    if (!pausedRef.current && phaseRef.current === "closing") runRecap(dt);
    if (!pausedRef.current && phaseRef.current === "day") {
      // The PC clock is the day: 1 real second = 1 in-game minute.
      dayClock.current += dt;
      const minute = Math.floor(dayClock.current);
      if (minute !== dayShownMinute.current) {
        dayShownMinute.current = minute;
        setOpenLines((prev) => (prev ? { ...prev, timeLeft: clockLeft() } : prev));
        // Persist the clock once per in-game minute so a refresh resumes
        // mid-day instead of restarting at 07:00. best/progress are left
        // untouched (writeGameRecord merges), so this never clobbers them.
        writeGameRecord(GAME_ID, {
          save: {
            city: city.current,
            sim: sim.current,
            tool: toolRef.current,
            bests: bestsRef.current,
            dayMinutes: minute,
          } satisfies Save,
        });
      }
      if (dayClock.current >= DAY_MINUTES) {
        dayClock.current = DAY_MINUTES;
        stepShopScene(dt);
        closeDay();
      } else {
        if (businessSeededDay.current !== city.current.day) {
          businessSeededDay.current = city.current.day;
          startBusinessDay();
        }
        stepDay(dt);
        stepShopScene(dt);
        // The keeper errand runs in BOTH views: the town Customers sheet
        // starts errands via serveShopper, and gating this to shop view left
        // shopErrand stuck forever ("Hands full") until you entered the shop.
        runShopKeeper(dt);
      }
    }
    if (!pausedRef.current && (phaseRef.current === "day" || phaseRef.current === "closing")) {
      citizens.current.forEach((citizen) => {
        walkCitizen(citizen, dt, GRID);
        const body = citizenBodies.current.get(citizen.id);
        if (body) {
          body.position.set(citizen.x * TILE, 0, citizen.z * TILE);
          body.rotation.y = citizen.facing;
        }
      });
    }
    // Shop-scene bodies follow their shoppers (only mounted in shop view).
    shoppers.current.forEach((shopper) => {
      const body = shopBodies.current.get(shopper.id);
      if (body) {
        body.position.set(shopper.x, 0, shopper.z);
        body.rotation.y = shopper.facing;
      }
      const bar = shopBars.current.get(shopper.id);
      if (bar) bar.scale.x = Math.max(0.02, shopper.patience / shopper.maxPatience);
    });
    // Town-map twins follow the same shoppers (only mounted in town view).
    if (viewModeRef.current === "town") {
      shoppers.current.forEach((shopper) => {
        const body = mapBodies.current.get(shopper.id);
        if (body) {
          body.position.set(shopper.mx, 0, shopper.mz);
          body.rotation.y = shopper.mfacing;
        }
      });
    }
    const keeperGroup = shopKeeperBody.current;
    if (keeperGroup) {
      keeperGroup.position.set(shopKeeper.current.x, 0, shopKeeper.current.z);
      keeperGroup.rotation.y = shopKeeper.current.facing;
    }
  });

  // Fishing input (Fishing pattern): Space/Enter press + hold-to-reel, plus the
  // pond sheet buttons. Early returns keep this from firing outside Open Day.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (event.code === "Space" || event.code === "Enter") {
        if (phaseRef.current !== "day") return;
        event.preventDefault();
        pondHoldingKey.current = true;
        pondReeling.current = pondHoldingPointer.current || pondHoldingKey.current;
        pondPress();
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space" || event.code === "Enter") {
        pondHoldingKey.current = false;
        pondReeling.current = pondHoldingPointer.current || pondHoldingKey.current;
        pondRelease();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
    // pondPress/pondRelease read refs only, so one listener is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Restores once on mount.
  /* eslint-disable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */
  useEffect(() => {
    const stored = loadBests();
    setBests(stored);
    const save = loadCity();
    if (!save) return;
    setToolBoth(save.tool);
    setPickedMode(save.city.mode);
    beginRun(cloneCity(save.city), cloneSim(save.sim), `Welcome back. Day ${save.city.day}`, save.dayMinutes ?? 0);
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */

  useEffect(() => {
    if (phase === "over") {
      writeGameRecord(GAME_ID, { save: null, progress: view.day, best: bests.week ?? 0 });
      return;
    }
    if (phase !== "day") return;
    writeGameRecord(GAME_ID, {
      save: { city: view, sim: simView, tool, bests, dayMinutes: dayShownMinute.current } satisfies Save,
      progress: view.level,
      best: bests.week ?? 0,
    });
  }, [bests, phase, simView, tool, view]);

  useLayoutEffect(() => {
    const totalDays = modeDays(view.mode);
    const modeLabel = RUN_MODES.find((e) => e.id === view.mode)?.label ?? "Week";
    const cfg = levelConfig(view.level);
    const district = districtForProgress(view.day);

    if (phase === "over" || phase === "clear") {
      const cleared = phase === "clear";
      const finished = ending === "week";
      const title = cleared
        ? `Level ${cfg.level} clear`
        : finished
          ? view.mode === "sprint"
            ? "Sprint complete"
            : "Week complete"
          : "Bankrupt";
      setHud(
        <div
          className={styles.gameOver}
          style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}
        >
          <p className={styles.gameOverTitle}>{title}</p>
          <p className={styles.gameOverCopy}>
            {cleared
              ? `${cfg.name} — ${cfg.goal}. Population ${view.population} · Happiness ${view.happiness}% · ${modeLabel}`
              : finished
                ? `Population ${view.population} · Happiness ${view.happiness}% · ${modeLabel}`
              : `The treasury ran dry on day ${view.day}. Population ${view.population} · ${modeLabel}`}
          </p>
          <p className={styles.gameOverScore}>{toScore(view.score)}</p>
          {bestForMode > 0 && (
            <p className={styles.gameOverBest}>Best ({modeLabel}) {toScore(bestForMode)}</p>
          )}
          {cleared ? (
            <>
              <button className={styles.nextLevel} type="button" onClick={advanceLevel}>
                Next level
              </button>
              <button className={styles.restart} type="button" onClick={() => startGame(view.mode)}>
                Restart from level 1
              </button>
            </>
          ) : (
            <button className={styles.restart} type="button" onClick={() => startGame(view.mode)}>
              Restart
            </button>
          )}
        </div>
      );
      return () => setHud(null);
    }

    if (phase === "start") {
      // Start card goes through the HUD portal as a real component element —
      // HTML directly inside <Canvas> crashes R3F, and pushing raw JSX would
      // freeze the mode buttons at their first-render closures. As a component
      // it reconciles normally, so pickedMode/bests updates repaint the card.
      setHud(
        <StartCard
          pickedMode={pickedMode}
          bests={bests}
          onPick={(mode) => {
            setPickedMode(mode);
            playSoundEffect(SFX.click, 0.5);
          }}
          onPlay={() => startGame(pickedMode)}
        />,
      );
      return () => setHud(null);
    }

    const dayLabel = totalDays ? `Day ${view.day}/${totalDays}` : `Day ${view.day}`;
    const report = nightReport(view.grid, view.happiness);
    const rent = rentFor(view.day, view.mode);
    const shopCount = countTiles(view.grid, "shop");
    const gardenCount = countTiles(view.grid, "garden");
    const pondCount = countTiles(view.grid, "pond");
    const depotCount = countTiles(view.grid, "depot");
    const waitingVan = phase === "day" ? vans.current.find((v) => v.state === "waiting") : undefined;
    const waitingBag = waitingVan ? bags.current[waitingVan.bagIndex] : undefined;
    const roadCount = countTiles(view.grid, "road");
    const houseCount = countTiles(view.grid, "house");
    let earningHouses = 0;
    view.grid.forEach((row, z) =>
      row.forEach((kind, x) => {
        if (kind === "house" && servedByRoad(view.grid, x, z)) earningHouses += 1;
      }),
    );
    const stockTotal = PRODUCTS.reduce((sum, p) => sum + simView.stock[p.id], 0);
    const ripeCount = simView.plots.filter((p) => isRipe(p)).length;
    const thirstyCount = simView.plots.filter((p) => p.crop && !p.watered && !isRipe(p)).length;
    const hasEmptyPlot = simView.plots.some((p) => !p.crop);
    const phaseName =
      phase === "day"
        ? viewMode === "shop"
          ? "In the shop — serve the queue"
          : "Daytime — build & serve (07:00–19:00)"
        : "Night";

    // Essentials (Road/House/Shop) get a labelled chip — name + price — so
    // the first build reads at a glance. Extras (and Bulldoze) stay compact
    // icon+price chips on the second row; their names live in aria-label/
    // title and the ? help modal's table.
    const renderTool = (entry: (typeof TOOLS)[number], labelled = false) => {
      const selected = tool === entry.id;
      const isDanger = entry.id === "bulldoze";
      const afford = view.cash >= entry.cost;
      return (
        <button
          key={entry.id}
          className={[
            styles.tool,
            labelled ? styles.toolEssential : "",
            selected ? styles.toolSelected : "",
            isDanger ? styles.toolDanger : "",
            afford ? "" : styles.toolLocked,
          ].join(" ")}
          type="button"
          disabled={phase !== "day"}
          aria-label={entry.name}
          title={entry.name}
          onClick={() => pickTool(entry.id)}
        >
          <span className={styles.toolIcon} aria-hidden="true">
            {entry.icon}
          </span>{" "}
          {labelled ? <span className={styles.toolName}>{entry.name}</span> : null} ${entry.cost}
        </button>
      );
    };

    // One obvious next step. Early returns keep this readable as the day logic.
    const nextStepFor = () => {
      if (phase === "day" && viewMode === "shop") {
        return {
          title: "In the shop",
          text: "Tap the crate the front customer wants (the one with their name) and the keeper fetches it. Buy packs and set prices right on the counter. Back to town when you're done.",
        };
      }
      if (phase !== "day") {
        return { title: "Night", text: "The town settles — rent and bills are added up in the recap." };
      }
      if (roadCount === 0) {
        return {
          title: "Start here",
          text: "Pick Road ($4) below, then click a front-row tile. Houses and Shops touching a road earn at night.",
        };
      }
      if (houseCount === 0) {
        return {
          title: "Next",
          text: "Build a House ($12) touching that road — it brings citizens who pay rent at night.",
        };
      }
      if (earningHouses === 0) {
        return {
          title: "Nothing earned yet",
          text: "Houses and Shops only earn at night when a road touches them. Lay a road next to your house.",
        };
      }
      if (shopCount === 0) {
        return {
          title: "Next",
          text: "Build a Shop ($20) touching a road. Once it exists, tap the Shop tile to step inside and stock the counter.",
        };
      }
      if (stockTotal === 0) {
        return {
          title: "Stock up",
          text: "Your Shop is empty. Tap your Shop tile (or the Shop tab) to step inside and buy a pack (Apples $5 is cheapest) — the keeper stocks from the counter.",
        };
      }
      if (gardenCount > 0 && ripeCount > 0) {
        return {
          title: "Harvest time",
          text: `${ripeCount} crop${ripeCount === 1 ? "" : "s"} ready — Harvest into the pantry (floating buttons over the board, or the Kitchen tab).`,
        };
      }
      if (gardenCount > 0 && thirstyCount > 0) {
        return {
          title: "Water your crops",
          text: "Tap Water on thirsty plots — unwatered plants dry out and die after 2 nights.",
        };
      }
      if (gardenCount > 0 && hasEmptyPlot) {
        return {
          title: "Empty plot",
          text: "Select an empty plot in the Kitchen tab below, then Plant. Remember to water after planting.",
        };
      }
      if (tool === "bulldoze") {
        return { title: "Bulldoze", text: "Click a built tile to clear it for $2." };
      }
      return {
        title: "Ready when you are",
        text: "Keep building and serving — the day ends at 19:00. Tonight's bills are shown above — make sure rent + upkeep are covered.",
      };
    };
    const nextStep = nextStepFor();

    // --- Dock tabs + sheet (UI_PATTERNS.md §1–2) ---
    // Effective panel: the player's open sheet, gated by what exists and the
    // phase. Morning defaults to the last-used sheet (desiredPanel); Open
    // defaults to the customers sheet. Tabs only render for owned systems.
    const hasBusiness = shopCount + gardenCount + pondCount + depotCount > 0;
    const morningPanel =
      phase === "day"
        ? panel ??
          (morningClosedRef.current
            ? null
            : (desiredPanelRef.current ??
              (shopCount > 0 ? "shop" : gardenCount > 0 ? "kitchen" : pondCount > 0 ? "pond" : depotCount > 0 ? "depot" : "build")))
        : panel;
    const activeSheet: typeof panel =
      phase === "day"
        ? morningPanel ?? "customers"
        : null;
    const customerBadge =
      phase === "day"
        ? shoppers.current.length + diners.current.length + orders.current.length
        : 0;
    const shopBadge = shopCount > 0 && stockTotal === 0 && phase === "day" && viewMode !== "shop" ? "!" : null;
    const kitchenBadge =
      gardenCount > 0 && (ripeCount + thirstyCount) > 0 ? `${ripeCount + thirstyCount}` : null;
    const depotBadge = waitingBag ? "!" : null;
    const pondBadge =
      pondCount > 0 && pondView?.phase === "nibble" ? "!" : null;

    const renderDockTab = (
      id: "build" | "shop" | "kitchen" | "depot" | "pond" | "customers",
      label: string,
      badge: string | number | null,
      badgeWarn = false,
    ) => {
      const active = activeSheet === id || (id === "build" && activeSheet === null && phase === "day");
      return (
        <button
          key={id}
          className={[styles.dockTab, active ? styles.dockTabActive : ""].join(" ")}
          type="button"
          aria-pressed={active}
          onClick={() => togglePanel(id)}
        >
          {label}
          {badge !== null && badge !== 0 ? (
            <span className={[styles.dockBadge, badgeWarn ? styles.dockBadgeWarn : ""].join(" ")}>
              {badge}
            </span>
          ) : null}
        </button>
      );
    };

    const closeSheet = () => {
      morningClosedRef.current = true;
      setPanel(null);
    };
    // Sheet wrapper: handle + title + close. Scrim tap (outside card) closes.
    const renderSheet = (title: string, body: React.ReactNode) => (
      <div className={styles.sheetScrim} onClick={closeSheet}>
        <div className={styles.sheet} onClick={(event) => event.stopPropagation()}>
          <div className={styles.sheetHandle} aria-hidden="true" />
          <div className={styles.sheetHead}>
            <div className={styles.sheetTitle}>{title}</div>
            <button className={styles.sheetClose} type="button" onClick={closeSheet} aria-label="Close panel">
              ✕ Close
            </button>
          </div>
          {body}
        </div>
      </div>
    );

    setHud(
      <div className={[styles.hud, hudReveal ? styles.hudReveal : ""].join(" ")}>
        <div className={styles.topBar}>
          <div className={styles.dayPill}>
            <div className={styles.dayLabel}>
              {dayLabel} · {modeLabel}
            </div>
            <div className={styles.phaseLabel}>{phaseName}</div>
            {phase === "day" ? <div className={styles.clockLabel}>🕖 {clockLabel()} — ends 19:00</div> : null}
            {phase === "day" && viewMode === "shop" ? (
              <div className={styles.shopBanner}>🛒 You're in the shop — town keeps running</div>
            ) : null}
            <div className={styles.cashLabel}>${toScore(view.cash)} cash</div>
            <div className={styles.scoreLabel}>
              Score {toScore(view.score)}
              {bestForMode > 0 ? <span className={styles.scoreBest}> · Best {toScore(bestForMode)}</span> : null}
            </div>
          </div>
          <div className={styles.goalCard}>
            <div className={styles.goalTitle}>
              Level {cfg.level}: {cfg.name}
            </div>
            <div className={styles.goalText}>
              {cfg.goal} — you have ${toScore(view.cash)} · {district.name}
            </div>
            <div className={styles.goalDanger}>Below $0 after tonight’s bills = bankrupt</div>
          </div>
          {/* Stats strip + next-step bar flow INSIDE topBar (flex-basis: 100%
              rows) so they always sit below the pill at its real height —
              they previously used fixed magic offsets (52+64px) that the
              taller pill (clock/cash lines) outgrew, causing overlap. */}
          <div
            className={[styles.statsStrip, statsOpen ? styles.statsExpanded : styles.statsCollapsed].join(" ")}
            role="button"
            tabIndex={0}
            aria-expanded={statsOpen}
            aria-label={statsOpen ? "Collapse town stats" : "Expand town stats"}
            onClick={() => setStatsOpen((open) => !open)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                setStatsOpen((open) => !open);
              }
            }}
          >
            <div className={styles.statsMainLine}>
              Pop {toScore(view.population)} · Jobs {toScore(report.jobs)} · Happy {toScore(view.happiness)}% · ★{" "}
              {toScore(simView.rep)}{" "}
              <span className={styles.statsToggle}>{statsOpen ? "▲ less" : "▼ more"}</span>
            </div>
            <div>
              Tonight: +${toScore(report.income)} rent/tax − ${toScore(report.upkeep + rent)} upkeep & city bills (more
              rating = more customers & tips)
            </div>
            {phase === "day" ? (
              <div>
                🕖 {clockLabel()} · {openLines ? <>shoppers {openLines.shoppers} · diners {openLines.diners}</> : null}
                {openLines && openLines.vans > 0 ? <> · vans {openLines.vans}</> : null}
                {openLines?.pendingBag ? <> · next bag {openLines.pendingBag}</> : null}
              </div>
            ) : null}
          </div>
          <div className={styles.nextStep}>
            <span className={styles.nextStepTitle}>{nextStep.title} — </span>
            {nextStep.text}
          </div>
        </div>

        <div className={styles.bottomStack}>
        {/* Morning: build tools live in the Build sheet. Open: serving only. */}
        {phase === "day" && viewMode === "town" && activeSheet === "build" ? (
          <div className={styles.sheetScrim} onClick={closeSheet}>
            <div className={styles.sheet} onClick={(event) => event.stopPropagation()}>
              <div className={styles.sheetHandle} aria-hidden="true" />
              <div className={styles.sheetHead}>
                <div className={styles.sheetTitle}>Build — pick a tool, then tap a front-row tile</div>
                <button
                  className={styles.sheetHelp}
                  type="button"
                  onClick={() => setShowHelp(true)}
                  aria-label="What does each tool do?"
                  title="What does each tool do?"
                >
                  ?
                </button>
                <button className={styles.sheetClose} type="button" onClick={closeSheet} aria-label="Close build panel">
                  ✕ Close
                </button>
              </div>
              <div className={styles.toolbar} onMouseDown={(event) => event.preventDefault()}>
                {/* Essentials first, labelled: Road → House → Shop (the
                    morning checklist order). Extras + Bulldoze follow compact. */}
                <div className={styles.toolbarRow} role="group" aria-label="Essentials">
                  {ESSENTIAL_TOOLS.map((entry) => renderTool(entry, true))}
                </div>
                <div className={styles.toolbarRow} role="group" aria-label="More buildings">
                  {EXTRA_TOOLS.map((entry) => renderTool(entry))}
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {/* Dock: stable category strip (owned systems only). The town runs
            all day on the PC clock; the Shop tab steps into the shop scene
            instead of opening a sheet. */}
        <div className={styles.dockTabs}>
          {phase === "day" && viewMode === "town" ? (
            <>
              {renderDockTab("build", "🔨 Build", null)}
              {shopCount > 0 ? (
                <button
                  className={[styles.dockTab, styles.dockTabShop].join(" ")}
                  type="button"
                  onClick={enterShop}
                >
                  🛒 Enter shop ×{shopCount}
                  {shopBadge !== null ? (
                    <span className={[styles.dockBadge, styles.dockBadgeWarn].join(" ")}>{shopBadge}</span>
                  ) : null}
                  {customerBadge > 0 ? <span className={styles.dockBadge}>{customerBadge}</span> : null}
                </button>
              ) : null}
              {renderDockTab("customers", "👥 Customers", customerBadge > 0 ? customerBadge : null)}
              {gardenCount > 0
                ? renderDockTab("kitchen", `🍕 Kitchen ×${gardenCount}`, kitchenBadge, true)
                : null}
              {depotCount > 0 ? renderDockTab("depot", `🚐 Depot ×${depotCount}`, depotBadge, true) : null}
              {pondCount > 0 ? renderDockTab("pond", `🎣 Pond ×${pondCount}`, pondBadge, true) : null}
              <button className={styles.endDay} type="button" onClick={openDay}>
                End day ▶
              </button>
            </>
          ) : null}
          {phase === "day" && viewMode === "shop" ? (
            <>
              <button className={styles.endDay} type="button" onClick={exitShop}>
                ◀ Back to town
              </button>
              <span className={styles.dockHint}>Tap the front shopper's crate to serve · clock runs to 19:00</span>
            </>
          ) : null}
        </div>

        {phase === "day" && viewMode === "town" && !hasBusiness && activeSheet !== "build" && !morningClosedRef.current ? (
          <div className={styles.sheetScrim} onClick={closeSheet}>
            <div className={styles.sheet} onClick={(event) => event.stopPropagation()}>
              <div className={styles.sheetHandle} aria-hidden="true" />
              <div className={styles.sheetHead}>
                <div className={styles.sheetTitle}>Morning checklist — no businesses built yet</div>
                <button className={styles.sheetClose} type="button" onClick={closeSheet} aria-label="Close checklist">
                  ✕ Close
                </button>
              </div>
              <div className={styles.simHint}>
                1. Road ($4) on a front-row tile → 2. House ($12) touching it → 3. Shop ($20) touching a road. Then a Shop
                tab appears below to buy stock. Garden / Pond / Depot tabs appear once you build those tiles.
              </div>
            </div>
          </div>
        ) : null}

        {false && activeSheet === "shop" && shopCount > 0
          ? renderSheet(
              `Shop ×${shopCount} — stock & prices`,
              <>
                <div className={styles.simHint} style={{ marginTop: 0, marginBottom: 6 }}>
                  Buy packs in the morning; shoppers buy during Open.
                </div>
              {PRODUCTS.map((product) => {
                const unlocked = shopUnlocked(product, view.day);
                return (
                  <div key={product.id} className={styles.simRow}>
                    <span className={styles.simDot} style={{ background: product.color }} />
                    <span className={styles.simName}>{product.name}</span>
                    <span className={styles.simVal}>×{simView.stock[product.id]}</span>
                    <span className={styles.simVal}>${simView.prices[product.id]}</span>
                    {unlocked ? (
                      <button
                        className={styles.miniBtn}
                        type="button"
                        disabled={phase !== "day"}
                        onClick={() => buyPack(product.id)}
                      >
                        Buy pack (${product.packSize}) ${product.packCost}
                      </button>
                    ) : (
                      <span className={styles.simVal}>Day {product.unlockDay}</span>
                    )}
                    <button
                      className={styles.miniBtn}
                      type="button"
                      disabled={phase !== "day"}
                      onClick={() => bumpPrice(product.id, -1)}
                      aria-label={`Lower ${product.name} price`}
                    >
                      −
                    </button>
                    <button
                      className={styles.miniBtn}
                      type="button"
                      disabled={phase !== "day"}
                      onClick={() => bumpPrice(product.id, 1)}
                      aria-label={`Raise ${product.name} price`}
                    >
                      +
                    </button>
                  </div>
                );
              })}
              <div className={styles.simHint}>
                Price above what a shopper will pay and they walk away. Bread &amp; milk spoil overnight.
              </div>
              </>
            )
          : null}

        {activeSheet === "kitchen" && gardenCount > 0
          ? renderSheet(
              `Kitchen ×${gardenCount} — pantry: tomato ${simView.pantry.tomato} · basil ${simView.pantry.basil} · pepper ${simView.pantry.pepper}`,
              <>
              <div className={styles.simRowWrap}>
                {simView.plots.map((plot, index) => (
                  <span
                    key={index}
                    className={[styles.plotChip, plot.crop ? "" : styles.plotChipEmpty].join(" ")}
                    style={plantPlotIdx === index && !plot.crop ? { outline: "2px solid #0099ff" } : undefined}
                  >
                    {plot.crop ? `${cropById(plot.crop).name} ${plot.age}d${plot.watered ? " 💧" : ""}` : `📍 Plot ${index + 1} · empty`}
                    {plot.crop && !plot.watered ? (
                      <button className={styles.miniBtn} type="button" disabled={phase !== "day" || viewMode === "shop"} onClick={() => waterPlot(index)}>
                        Water
                      </button>
                    ) : null}
                    {plot.crop && isRipe(plot) ? (
                      <button className={styles.miniBtn} type="button" disabled={phase !== "day" || viewMode === "shop"} onClick={() => harvestPlot(index)}>
                        Harvest
                      </button>
                    ) : null}
                    {!plot.crop ? (
                      <button
                        className={styles.miniBtn}
                        type="button"
                        disabled={phase !== "day"}
                        onClick={() => setPlantPlotIdx(index)}
                      >
                        {plantPlotIdx === index ? "Selected" : "Select"}
                      </button>
                    ) : null}
                  </span>
                ))}
              </div>
              <div className={styles.simRowWrap} style={{ marginTop: 6 }}>
                <span className={styles.simHint} style={{ marginTop: 0 }}>
                  Plant into {simView.plots[plantPlotIdx]?.crop ? "— pick an empty plot first" : `plot ${plantPlotIdx + 1}`}:{" "}
                </span>
                {CROPS.map((crop) => (
                  <button
                    key={crop.id}
                    className={styles.miniBtn}
                    type="button"
                    disabled={phase !== "day" || !!simView.plots[plantPlotIdx]?.crop}
                    onClick={() => plantPlot(plantPlotIdx, crop.id)}
                  >
                    Plant {crop.name} ${crop.seedCost}
                  </button>
                ))}
                <button
                  className={styles.miniBtn}
                  type="button"
                  disabled={phase !== "day" || simView.ovenSlots >= BIG_OVEN_SLOTS}
                  onClick={buyBigOven}
                >
                  {simView.ovenSlots >= BIG_OVEN_SLOTS ? "Big oven installed" : `Big oven $${BIG_OVEN_COST}`}
                </button>
              </div>
              <div className={styles.simHint}>
                {PIZZAS.map((p) => `${p.name} $${p.price}`).join(" · ")} — during Open, tap a diner to start baking, tap again when
                ready to serve.
              </div>
              </>
            )
          : null}

        {activeSheet === "depot" && depotCount > 0
          ? renderSheet(
              `Depot ×${depotCount} — vans ${openLines?.vans ?? 0}${waitingBag ? ` · bag ${prettyCode(waitingBag.code)} · ${BAG_KIND_LABEL[waitingBag.kind]} $${waitingBag.points}` : ""}`,
              <>
              {phase === "day" && viewMode === "town" && waitingBag ? (
                <form
                  className={styles.simRowWrap}
                  onSubmit={(event) => {
                    event.preventDefault();
                    submitBagCode();
                  }}
                >
                  <input
                    ref={codeField}
                    className={styles.codeField}
                    value={bagCode}
                    onChange={(event) => setBagCode(event.currentTarget.value.slice(0, 16))}
                    autoCapitalize="off"
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    inputMode="text"
                    enterKeyHint="go"
                    aria-label="Bag code"
                    placeholder="Bag code"
                  />
                  <button className={styles.miniBtn} type="submit">
                    Dispatch
                  </button>
                </form>
              ) : (
                <div className={styles.simHint}>
                  {phase === "day" ? "Vans are on the ring roads — a code appears when the next van reaches the depot." : "The town is awake — type each bag code to dispatch its van."}
                </div>
              )}
              {phase === "day" && viewMode === "town" && waitingBag?.kind === "priority" ? (
                <div className={styles.simHint}>Priority bag — dispatching adds +{waitingBag.bonusSeconds}s to the day.</div>
              ) : null}
              </>
            )
          : null}

        {activeSheet === "pond" && pondCount > 0
          ? renderSheet(
              `Pond ×${pondCount} — fishing ${pondView ? pondView.phase : "idle"}${pondView?.fish ? ` · ${pondView.fish.name}` : ""}`,
              <>
              {phase === "day" && pondView ? (
                <>
                  {pondView.phase === "charging" ? (
                    <div className={styles.meterWrap}>
                      <div className={styles.meterLabel}>
                        Cast power — releases in the {ZONE_LABELS[zoneForPower(Math.max(POWER_MIN, pondView.power))]} zone
                      </div>
                      <div className={styles.meter}>
                        <div className={styles.zoneBand} style={{ left: "0%", width: "33.3%", background: "#7ec8e3" }} />
                        <div className={styles.zoneBand} style={{ left: "33.3%", width: "33.4%", background: "#4aa8cc" }} />
                        <div className={styles.zoneBand} style={{ left: "66.6%", width: "33.4%", background: "#2a7fb8" }} />
                        <div className={styles.meterFill} style={{ width: `${Math.round(pondView.power * 100)}%` }} />
                      </div>
                    </div>
                  ) : null}
                  {pondView.phase === "fight" ? (
                    <div className={styles.meterWrap}>
                      <div className={styles.meterLabel}>
                        {pondView.surging ? "It's surging — let off the reel!" : "Hold to reel it in."}
                        {pondView.fish ? ` ${pondView.fish.name}` : ""}
                      </div>
                      <div className={styles.meter}>
                        <div
                          className={styles.meterFill}
                          style={{
                            width: `${Math.round(Math.min(100, pondView.tension * 100))}%`,
                            background: pondView.surging ? "#e63946" : "#ff9900",
                          }}
                        />
                      </div>
                      <div className={styles.simHint}>Distance {Math.max(0, pondView.distance).toFixed(1)}</div>
                    </div>
                  ) : null}
                  <div className={styles.simRowWrap}>
                    {pondView.phase === "idle" ? (
                      <button className={styles.miniBtn} type="button" onClick={pondPress}>
                        Cast (hold)
                      </button>
                    ) : null}
                    {pondView.phase === "charging" ? (
                      <button
                        className={styles.miniBtn}
                        type="button"
                        onPointerDown={() => pondRelease()}
                      >
                        Release cast
                      </button>
                    ) : null}
                    {pondView.phase === "waiting" ? (
                      <button className={styles.miniBtn} type="button" onClick={pondPress}>
                        Set hook (too soon!)
                      </button>
                    ) : null}
                    {pondView.phase === "nibble" ? (
                      <button className={styles.miniBtn} type="button" onClick={pondPress}>
                        Set hook!
                      </button>
                    ) : null}
                    {pondView.phase === "fight" ? (
                      <button
                        className={styles.miniBtn}
                        type="button"
                        onPointerDown={(event) => {
                          pondHoldingPointer.current = true;
                          pondReeling.current = true;
                          event.currentTarget.setPointerCapture(event.pointerId);
                        }}
                        onPointerUp={() => {
                          pondHoldingPointer.current = false;
                          pondReeling.current = pondHoldingKey.current;
                        }}
                        onPointerLeave={() => {
                          pondHoldingPointer.current = false;
                          pondReeling.current = pondHoldingKey.current;
                        }}
                        onPointerCancel={() => {
                          pondHoldingPointer.current = false;
                          pondReeling.current = pondHoldingKey.current;
                        }}
                      >
                        Hold to reel
                      </button>
                    ) : null}
                    {pondView.phase === "caught" ? <span className={styles.simHint}>Nice catch.</span> : null}
                  </div>
                  <div className={styles.simHint}>
                    {pondView.phase === "idle"
                      ? "Hold Cast, release to throw. Further casts reach bigger fish."
                      : pondView.phase === "waiting"
                        ? "Watch the bobber…"
                        : pondView.phase === "nibble"
                          ? "It bit! Press Set hook now!"
                          : ""}
                    {" "}Space/Enter works too.
                  </div>
                </>
              ) : (
                <div className={styles.simHint}>Open the day, then cast from the pond — landed fish sell for cash.</div>
              )}
              </>
            )
          : null}

        {phase === "day" && viewMode === "town" && activeSheet === "customers" ? (
          <div className={styles.sheetScrim} onClick={closeSheet}>
            <div className={styles.sheet} onClick={(event) => event.stopPropagation()}>
              <div className={styles.sheetHandle} aria-hidden="true" />
              <div className={styles.sheetHead}>
                <div className={styles.sheetTitle}>Customers — tap to serve before patience runs out</div>
                <button className={styles.sheetClose} type="button" onClick={closeSheet} aria-label="Close customers panel">
                  ✕ Close
                </button>
              </div>
              <div className={styles.simRowWrap}>
                {shoppers.current.map((shopper) => (
                  <button
                    key={shopper.id}
                    className={styles.miniBtn}
                    type="button"
                    onClick={() => serveShopper(shopper.id)}
                  >
                    {productById(shopper.want).name} — sell ${simView.prices[shopper.want]} (pays up to ${shopper.pay}) ·{" "}
                    {Math.ceil(shopper.patience)}s
                  </button>
                ))}
                {diners.current.map((diner) => (
                  <button
                    key={diner.id}
                    className={styles.miniBtn}
                    type="button"
                    onClick={() => serveDiner(diner.id)}
                  >
                    {pizzaById(diner.order).name} — tap to bake · {Math.ceil(diner.patience)}s left
                  </button>
                ))}
                {orders.current.map((order) => (
                  <button
                    key={order.dinerId}
                    className={[styles.miniBtn, order.stage === "ready" ? styles.miniBtnReady : ""].join(" ")}
                    type="button"
                    disabled={order.stage !== "ready"}
                    onClick={() => claimOrder(order.dinerId)}
                  >
                    {order.stage === "ready"
                      ? `✅ Serve ${pizzaById(order.pizza).name} +$${pizzaById(order.pizza).price + tipFor(KITCHEN_PAT)}`
                      : `Baking ${pizzaById(order.pizza).name}…`}
                  </button>
                ))}
                {shoppers.current.length === 0 && diners.current.length === 0 && orders.current.length === 0 ? (
                  <span className={styles.simHint}>
                    Customers arriving… (the people walking on the board are just townsfolk — customers are these buttons.)
                  </span>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
        </div>

        <button className={styles.newGame} type="button" onClick={abandonRun}>
          New town
        </button>

        <button
          className={styles.helpBtn}
          type="button"
          aria-label="How to play"
          onClick={() => setShowHelp(true)}
        >
          ?
        </button>

        {/* Reset the bounded town orbit back to the default framing.
            Town view only — the shop camera is scripted. */}
        {viewMode === "town" ? (
          <button
            className={styles.resetViewBtn}
            type="button"
            aria-label="Reset view"
            title="Reset view"
            onClick={() => {
              setResetTick((tick) => tick + 1);
              playSoundEffect(SFX.click, 0.4);
            }}
          >
            ⌂
          </button>
        ) : null}

        {showHelp ? (
          <div className={styles.helpOverlay} onClick={() => setShowHelp(false)}>
            <div className={styles.helpCard} onClick={(event) => event.stopPropagation()}>
              <h2 className={styles.helpTitle}>How to play Metro Greens</h2>
              <p className={styles.helpSub}>
                Build a tiny town each morning, serve its customers by day, and pay the bills at night. Survive the run and
                hit each level’s cash goal.
              </p>

              <h3 className={styles.helpH}>Each day has 3 steps</h3>
              <ol className={styles.helpSteps}>
                <li>
                  <strong>Morning — build.</strong> The town is awake from 07:00. Open the <strong>🔨 Build tab</strong> below, pick a tool, tap a{" "}
                  <strong>front-row</strong> tile. Buy stock from the <strong>Shop tab</strong>, plant &amp; water in the{" "}
                  <strong>Kitchen tab</strong>. Tapping a built Shop/Garden/Pond/Depot tile opens its tab. The{" "}
                  <strong>back 3 rows are locked</strong> all game (greyed) — build up front. Drag to orbit/pan the town,
                  scroll or pinch to zoom — a tap still builds; <strong>⌂</strong> resets the view.
                </li>
                <li>
                  <strong>One day on the town clock (07:00 → 19:00).</strong> There's no separate build/open switch — build,
                  stock, cook, fish and deliver all day while the clock runs (1 real second = 1 in-game minute). Tap a{" "}
                  <strong>Shop tile</strong> to step into the shop: tap the crate the front shopper wants and the keeper
                  fetches it. Everyone else keeps working while you're inside. At 19:00 the day settles.
                </li>
                <li>
                  <strong>Night.</strong> Earnings land, then rent/tax + upkeep + city bills are paid. Below $0 = bankrupt, run
                  over.
                </li>
              </ol>

              <h3 className={styles.helpH}>Money in / money out</h3>
              <div className={styles.helpBody}>
                <strong>In:</strong> night rent from road-served Houses/Shops (+50% near a road, +50% more next to a Park/Plaza);
                shop sales, pizza sales + tips, van deliveries, fish sales during Open.
                <br />
                <strong>Out:</strong> building costs upfront; every night each building’s upkeep + city bills (rent rises each
                day). Level goals: hold the cash shown top-right at closing (Level 1: $80) to clear the level.
              </div>

              <h3 className={styles.helpH}>Buildings</h3>
              <table className={styles.helpTable}>
                <thead>
                  <tr>
                    <th>Building</th>
                    <th>Cost</th>
                    <th>What it does</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>🛣️ Road</td>
                    <td>$4</td>
                    <td>Neighbours earn at night. Lay roads first.</td>
                  </tr>
                  <tr>
                    <td>🏠 House</td>
                    <td>$12</td>
                    <td>Houses 3 citizens; rent at night if beside a road.</td>
                  </tr>
                  <tr>
                    <td>🛒 Shop</td>
                    <td>$20</td>
                    <td>4 jobs; night rent + you stock it and serve shoppers during Open.</td>
                  </tr>
                  <tr>
                    <td>🌳 Park</td>
                    <td>$8</td>
                    <td>+happiness; neighbours earn +50% more.</td>
                  </tr>
                  <tr>
                    <td>🥕 Garden</td>
                    <td>$16</td>
                    <td>6 plots → pantry → pizzas during Open. Water crops or they dry out in 2 nights.</td>
                  </tr>
                  <tr>
                    <td>🎣 Pond</td>
                    <td>$18</td>
                    <td>Fishing mini-game during Open: hold Cast, release, wait for the nibble, Hold to reel — ease off in surges. Space/Enter works too.</td>
                  </tr>
                  <tr>
                    <td>🚐 Depot</td>
                    <td>$24</td>
                    <td>During Open, type each van’s bag code shown in the Depot tab to dispatch it for cash.</td>
                  </tr>
                  <tr>
                    <td>⛲ Plaza</td>
                    <td>$14</td>
                    <td>+5 happiness; neighbours earn +50% more (like a Park).</td>
                  </tr>
                  <tr>
                    <td>🏭 Factory</td>
                    <td>$30</td>
                    <td>Big night income if beside a road; −1 happiness.</td>
                  </tr>
                  <tr>
                    <td>🚜 Bulldoze</td>
                    <td>$2</td>
                    <td>Clear a tile.</td>
                  </tr>
                </tbody>
              </table>

              <h3 className={styles.helpH}>Watch out</h3>
              <div className={styles.helpBody}>
                Bread &amp; milk spoil overnight — buy only what you’ll sell. Prices too high = shoppers refuse. Candy unlocks
                Day 2, Milk Day 3, Soap Day 4. Score = cash on hand + everything you’ve earned all run.
              </div>

              <button className={styles.helpClose} type="button" onClick={() => setShowHelp(false)}>
                Got it — back to town
              </button>
            </div>
          </div>
        ) : null}
      </div>
    );
    return () => setHud(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bestForMode, bests, ending, openLines, panel, phase, pickedMode, setHud, simView, statsOpen, tool, view, viewMode]);

  const district = districtForProgress(view.day);

  return (
    <>
      {/* No in-canvas GameHud on the start phase: it pushes through the same
          HUD slot as StartCard and would race/clobber the mode picker. */}
      <MetroLights />
      <MetroCamera phase={phase} viewMode={viewMode} pricingMode={pricingMode} resetTick={resetTick} />

      {viewMode === "shop" ? (
        <>
          {/* Shop interior (Corner Shop pattern): room, counter, crates,
              keeper and the walking queue. The town board is hidden; the
              town clock and economies keep running behind this scene. */}
          <ShopScene
            sim={simView}
            day={view.day}
            pricingMode={pricingMode}
            scene={shopScene}
            carrying={carrying}
            onServeCrate={serveFrontWith}
            onBuyPack={buyPack}
            onBuySingle={buySingle}
            onBumpPrice={bumpPrice}
            onTogglePricing={() => {
              setPricingMode((p) => !p);
              playSoundEffect(SFX.pass, 0.5);
            }}
            onExit={exitShop}
            attachShopper={attachShopper}
            attachShopBar={attachShopBar}
            keeperRef={shopKeeperBody}
          />
        </>
      ) : (
        <>
          <CityGround tint={district.tint} />

          {view.grid.map((row, z) =>
            row.map((kind, x) => {
              const [wx, wz] = toWorld(x, z);
              return (
                <group key={tileKey(x, z)} position={[wx, 0, wz]}>
                  <TileBuilding kind={kind} />
                </group>
              );
            }),
          )}

          {phase === "day" &&
            view.grid.map((_, z) =>
              view.grid[z].map((_, x) => (
                <TileHit
                  key={`hit-${tileKey(x, z)}`}
                  x={x}
                  z={z}
                  onTap={tapTile}
                  onHover={(hx, hz) => setHover(hx >= 0 && hz >= 0 ? { x: hx, z: hz } : null)}
                />
              )),
            )}

          {hover && phase === "day" && isBuildable(hover.z) && <HoverTile x={hover.x} z={hover.z} />}
          {phase === "day" ? <LockedRows lock={BACK_ROW_LOCK} /> : null}

          {crowd.map((citizen) => (
            <Citizen
              key={citizen.id}
              color={citizen.color}
              ref={(group) => attachCitizen(citizen.id, group)}
            />
          ))}

          {/* Synced customers: the same shoppers as the shop scene, walking
              the streets to the shop door with their want bubble. */}
          {phase === "day" &&
            shopScene.map((item) => (
              <MapShopper
                key={item.id}
                color={item.color}
                wantColor={item.mapWant ? productById(item.mapWant).color : null}
                label={item.label && item.mapWant ? productById(item.mapWant).name : null}
                ref={(group) => attachMapShopper(item.id, group)}
              />
            ))}

          {/* Slice 3: delivery vans circulate while the town is awake. */}
          {phase === "day" &&
            vanView.map((van) => <DeliveryVan key={van.id} x={van.x} z={van.z} yaw={van.yaw} ready={van.ready} />)}
        </>
      )}

      {/* Slice 3: pond bobber while fishing is live. */}
      {viewMode === "town" && phase === "day" && pondView?.bobber?.visible && pondView.bobber ? (
        <PondBobber x={pondView.bobber.x} z={pondView.bobber.z} phase={pondView.phase} />
      ) : null}

      {/* Slice 3: 3D cast button over the board during Open Day. */}
      {viewMode === "town" && phase === "day" && countTiles(view.grid, "pond") > 0 && pondView?.phase === "idle" ? (
        <group position={[pondView.spot?.x ?? 0, 1.0, pondView.spot?.z ?? 1]}>
          <Button3D
            args={[1.1, 0.3, 0.55]}
            position={[0, 0, 0]}
            color="#0099ff"
            ink="#fff"
            label="Cast"
            fontSize={0.16}
            onPress={pondPress}
          />
        </group>
      ) : null}

      {/* Slice 2: garden helper buttons float over the board (water/harvest).
          Anchored to the first Garden tile in the *view* grid (state, not refs)
          so buttons sit on the garden you built. */}
      {viewMode === "town" && phase === "day" &&
        countTiles(view.grid, "garden") > 0 &&
        simView.plots.map((plot, index) => {
          const gardenTile = view.grid
            .flatMap((row, gz) => row.map((kind, gx) => (kind === "garden" ? { x: gx, z: gz } : null)))
            .find((spot): spot is { x: number; z: number } => spot !== null);
          const gardenWorld = gardenTile ? toWorld(gardenTile.x, gardenTile.z) : null;
          const [wx, wz] = gardenWorld
            ? [gardenWorld[0] + ((index % 3) - 1) * 0.35, gardenWorld[1] + (Math.floor(index / 3) - 0.5) * 0.35]
            : toWorld(index % GRID, GRID - 1 - Math.floor(index / GRID));
          if (plot.crop && isRipe(plot)) {
            return (
              <group key={`plot-${index}`} position={[wx, 1.05, wz]}>
                <Button3D
                  args={[1.0, 0.26, 0.5]}
                  position={[0, 0, 0]}
                  color="#7dce82"
                  ink="#123"
                  label={`Harvest ${cropById(plot.crop).name}`}
                  fontSize={0.12}
                  onPress={() => harvestPlot(index)}
                />
              </group>
            );
          }
          if (plot.crop && !plot.watered) {
            return (
              <group key={`plot-${index}`} position={[wx, 1.05, wz]}>
                <Button3D
                  args={[1.0, 0.26, 0.5]}
                  position={[0, 0, 0]}
                  color="#7ec8e3"
                  ink="#123"
                  label="Water"
                  fontSize={0.13}
                  onPress={() => waterPlot(index)}
                />
              </group>
            );
          }
          return null;
        })}

      {phase === "closing" && recapView && (
        <group position={[0, 2.4, 1.5]} rotation={[-0.35, 0, 0]}>
          <SolidBox args={[3.6, 0.4 + recapView.lines.length * 0.3, 0.04]} color="#ffffff" opacity={0.94} castShadow={false} receiveShadow={false} />
          {recapView.lines.slice(0, recapView.shown).map((line, index) => (
            <Text
              key={index}
              color={index === 0 ? "#0077cc" : "#123"}
              fontSize={index === 0 ? 0.24 : 0.18}
              position={[0, 0.2 + (recapView.lines.length - 1 - index) * 0.3, 0.03]}
              anchorX="center"
              anchorY="middle"
            >
              {line}
            </Text>
          ))}
        </group>
      )}

      {phase === "start" && (
        <>
          <SolidBox
            args={[1.4, 0.28, 0.7]}
            color="#0099ff"
            position={[1.9, 0.3, 3.4]}
            onClick={handleStart}
          />
          <Text
            color="#fff"
            fontSize={0.15}
            position={[1.9, 0.28, 3.4]}
            rotation={[-Math.PI / 2, 0, 0]}
            anchorX="center"
            onClick={handleStart}
          >
            Play
          </Text>
          <Text
            color="#0077cc"
            fontSize={0.17}
            position={[1.9, 0.78, 3.4]}
            anchorX="center"
            anchorY="middle"
            onClick={handleStart}
          >
            {`Chosen: ${RUN_MODES.find((entry) => entry.id === pickedMode)?.label ?? "7-Day Week"}`}
          </Text>
          <Text
            color="#123"
            fontSize={0.2}
            maxWidth={4.2}
            textAlign="center"
            position={[-2.8, 1.75, -2]}
            rotation={[-0.3, 0, 0]}
            anchorX="center"
            anchorY="middle"
          >
            {pickedMode === "endless"
              ? "Endless town. No finish line.\nBuild, earn, and survive as many nights as you can.\nUpkeep rises every night."
              : `Found a town for ${modeDays(pickedMode)} days.\nRoads first, then houses and shops.\nEarn rent every night to pay the bills.`}
          </Text>
          {RUN_MODES.map((entry, index) => {
            const selected = pickedMode === entry.id;
            const bestForModeEntry = bests[entry.id] ?? 0;
            return (
              <group key={entry.id}>
                <SolidBox
                  args={[2.3, 0.3, 0.72]}
                  color={selected ? "#ff9900" : "#d9dde3"}
                  position={[-2.8, 0.25, -1 + index * 0.82]}
                  onClick={(event) => {
                    event.stopPropagation();
                    setPickedMode(entry.id);
                    playSoundEffect(SFX.click, 0.5);
                  }}
                />
                <Text
                  color={selected ? "#fff" : "#123"}
                  fontSize={0.16}
                  position={[-2.8, 0.22, -1 + index * 0.82]}
                  rotation={[-Math.PI / 2, 0, 0]}
                  anchorX="center"
                  onClick={(event) => {
                    event.stopPropagation();
                    setPickedMode(entry.id);
                    playSoundEffect(SFX.click, 0.5);
                  }}
                >
                  {`${selected ? "✓ " : ""}${entry.label}${bestForModeEntry > 0 ? ` · Best ${toScore(bestForModeEntry)}` : ""}`}
                </Text>
                {selected ? (
                  <Text
                    color="#d97b00"
                    fontSize={0.15}
                    position={[-2.8, 0.62, -1 + index * 0.82]}
                    anchorX="center"
                    anchorY="middle"
                  >
                    Selected
                  </Text>
                ) : null}
              </group>
            );
          })}
        </>
      )}
    </>
  );
}

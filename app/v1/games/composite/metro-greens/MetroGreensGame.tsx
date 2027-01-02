// MetroGreensGame — wiring only: state → module steps → render.
// One continuous day runs on the PC clock (07:00–19:00; 6 in-game minutes
// per real second, so a full day is 2 real minutes). There is no separate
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

import { forwardRef, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Line, Text } from "@react-three/drei";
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
  buildingAnchor,
  buildingById,
  canPlace,
  emptyGrid,
  footprintCells,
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
  starterStock,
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
  dinerPatience,
  maxActiveDiners,
  tipFor,
  type Pizza,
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
import { DeliveryVan, LockedRows, MapShopper, TILE, Citizen, CityGround, HoverTile, HoverToolIcon, TileBuilding, TileHitPlane, toWorld } from "./actors/CityActors";
import { Angler, Bobber, Dock, FishShape, LoftedFigure, Pond, Rod, WATER_Y } from "../../sim/fishing/FishingActors";
import styles from "./metro-greens.module.css";

const GAME_ID = "metro-greens";
const BAD = "/v1/sfx/short/badbip.wav";
const SFX = {
  start: "/v1/sfx/short/start.mp3",
  intros: [
    "/v1/sfx/intros/piano intro (1).mp3",
    "/v1/sfx/intros/piano intro (2).mp3",
    "/v1/sfx/intros/piano intro (3).mp3",
    "/v1/sfx/intros/piano intro (4).mp3",
  ],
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
// One continuous day on the PC clock: 07:00 → 19:00 at 6 in-game minutes
// per real second (2 real minutes per day). The shop scene and every town
// economy tick off this one clock, so serving shoppers never pauses the town.
const DAY_START_HOUR = 7;
const DAY_END_HOUR = 19;
const DAY_MINUTES = (DAY_END_HOUR - DAY_START_HOUR) * 60;
const DAY_MINUTES_PER_SECOND = 6;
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
// Too-pricey bargain window: seconds at the counter before a shopper whose
// price is still above their pay limit walks out (haggled down in time and
// they stay to buy).
const BARGAIN_SECONDS = 5;
const SHOP_KEEPER_SPEED = 4;
const SHOP_KEEPER_HOME: [number, number] = [3.3, 2.8];
// Kitchen scene (Pizza Garden pattern, inside the town): diners queue at the
// counter like shoppers, the chef ferries toppings menu → pantry → oven →
// counter, and the garden plots sit behind the back wall (through the gate).
const KITCHEN_COUNTER_Z = 2;
const KITCHEN_COUNTER_TOP = 1;
const KITCHEN_MENU_X = [-1.6, 0, 1.6];
const KITCHEN_LANE = 2.9;
const KITCHEN_CHEF_HOME: [number, number] = [0.7, 3.75];
const KITCHEN_PANTRY_X = -2.75;
const KITCHEN_OVEN_X = 2.75;
const KITCHEN_BACK_WALL_Z = 4.4;
const KITCHEN_PLOT_SPOTS: [number, number][] = [
  [-2, 6.3],
  [0, 6.3],
  [2, 6.3],
  [-2, 8],
  [0, 8],
  [2, 8],
];
const KITCHEN_GATE_IN: [number, number] = [0, 3.9];
const KITCHEN_GATE_OUT: [number, number] = [0, 4.95];
const KITCHEN_PANTRY_SPOT: [number, number] = [KITCHEN_PANTRY_X, KITCHEN_LANE];
const KITCHEN_OVEN_SPOT: [number, number] = [KITCHEN_OVEN_X, KITCHEN_LANE];
const FACE_BACK = 0;
const FACE_FRONT = Math.PI;
const KITCHEN_OVEN_BAR = 0.9;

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
  // Seconds left in the too-pricey bargain window (0 = not bargaining).
  // While > 0 the shopper waits at the counter: lower the price to their
  // pay limit in time and they buy; still too high at 0 and they walk out.
  bargain: number;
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
type ShopSceneView = { id: number; color: string; want: ProductId | null; mapWant: ProductId | null; label: boolean; bargain: number };
type KeeperState = { x: number; z: number; facing: number };

type Diner = {
  id: number;
  color: string;
  order: PizzaId;
  patience: number;
  // Kitchen-scene body (Pizza Garden pattern): walks in through the doorway,
  // queues at the counter, leaves by the exit path once served/gone. The
  // town Customers sheet serves the same diner without needing the body.
  x: number;
  z: number;
  facing: number;
  checked: boolean;
  served: boolean;
  leaving: boolean;
  path: [number, number][];
};

type KitchenSceneView = { id: number; color: string; order: PizzaId | null; label: boolean };
type ChefState = { x: number; z: number; facing: number };
type ChefCarry =
  | { kind: "toppings"; colors: string[] }
  | { kind: "pizza"; pizza: PizzaId }
  | null;

// wait: toppings are promised in the pantry (reserved at tap time). carry:
// the chef holds the toppings. bake and ready: in an oven slot. deliver:
// the chef carries the finished pizza to the diner. The town-board sheet
// shortcuts bake → serve via serveDiner/claimOrder, sharing this queue.
type Order = {
  pizza: PizzaId;
  dinerId: number;
  stage: "wait" | "carry" | "bake" | "ready" | "deliver";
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
const POND_CAST_TIME = 0.55;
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
  // Bought-but-not-yet-placed tools: picking a tool in the Build sheet buys
  // one copy into this inventory (charged at pick time); placing a tile
  // consumes one. Bulldoze is never bought — it stays free to select and
  // is charged per demolition at tap time (see tapTile).
  inventory: Partial<Record<ToolId, number>>;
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

type Save = { city: City; sim: Sim; tool: ToolId; bests?: Bests; dayMinutes?: number; sfxEnabled?: boolean };
type Recap = { lines: RecapLine[]; shown: number; timer: number; finish: () => void };
// Held after the reveal completes, until the player taps "Start Day N":
// carries the finish closure (finishDay with its captured args) so
// dismissRecap can run advanceMorning + finish on that tap.
type PendingRecapFinish = { finish: () => void };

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
    inventory: {},
  };
}

// Menu backdrop town: a tiny finished corner (road with houses + shop +
// garden + park beside it) so the start screen shows what the game looks
// like instead of a bare board with floating buttons. Display-only — the
// initial view seeds from it, and starting a run replaces it wholesale.
function menuBackdropGrid(): TileKind[][] {
  const grid = emptyGrid();
  const put = (x: number, z: number, kind: TileKind) => {
    grid[z][x] = kind;
  };
  // A road along the front row, buildings touching it (they earn at night).
  for (let x = 0; x < GRID; x++) put(x, 5, "road");
  put(1, 4, "house");
  put(2, 4, "house");
  put(3, 4, "shop");
  // Garden is 1×2: anchor at (4,4), second cell behind it at (4,3).
  put(4, 4, "garden");
  put(4, 3, "garden");
  put(3, 3, "park");
  put(1, 3, "house");
  return grid;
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
  return { ...city, grid: cloneGrid(city.grid), inventory: { ...city.inventory } };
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
      : { position: [3, 5, 11], look: [0, 0.5, -1], fov };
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

// Kitchen framing (Pizza Garden pattern): the counter, menu pizzas, pantry
// table and oven in view at turn 0. In garden mode (turn PI) the camera
// swings to the far side and looks DOWN at the plot rows — the plots are
// the subject there, not the counter — so planting/watering/harvesting
// reads at a glance. Both ends ease through the shared turn mix.
function kitchenView(aspect: number, turn: number): View {
  const mobile = aspect < 0.8;
  const kitchen = mobile
    ? { distance: 7.6, height: 6.2, ahead: 3, lookY: -0.2, fov: 62 }
    : { distance: 4.8, height: 3.6, ahead: 2.8, lookY: -0.2, fov: 50 };
  // Garden end: anchored on the plots themselves (rows at z 6.3 / 8), the
  // camera sits beyond the far row, high enough to look down over both
  // rows with the back wall + kitchen behind the view.
  const plotCenterZ = (KITCHEN_PLOT_SPOTS[0][1] + KITCHEN_PLOT_SPOTS[KITCHEN_PLOT_SPOTS.length - 1][1]) / 2;
  const garden = mobile
    ? { pos: [0, 8.5, plotCenterZ + 5.2] as [number, number, number], look: [0, 0, plotCenterZ] as [number, number, number], fov: 62 }
    : { pos: [0, 6.8, plotCenterZ + 4.6] as [number, number, number], look: [0, 0, plotCenterZ] as [number, number, number], fov: 50 };
  const t = (1 - Math.cos(turn)) / 2;
  const mix = (a: number, b: number) => a + (b - a) * t;
  // Kitchen end (turn 0): in front of the counter, looking at it.
  const kitchenPos: [number, number, number] = [0, KITCHEN_COUNTER_TOP + kitchen.height, KITCHEN_COUNTER_Z + kitchen.distance];
  const kitchenLook: [number, number, number] = [0, KITCHEN_COUNTER_TOP + kitchen.lookY, KITCHEN_COUNTER_Z - kitchen.ahead];
  return {
    position: [mix(kitchenPos[0], garden.pos[0]), mix(kitchenPos[1], garden.pos[1]), mix(kitchenPos[2], garden.pos[2])],
    look: [mix(kitchenLook[0], garden.look[0]), mix(kitchenLook[1], garden.look[1]), mix(kitchenLook[2], garden.look[2])],
    fov: mix(kitchen.fov, garden.fov),
  };
}

// Initial menu screen (DOM, pushed through the HUD slot). Rendered as a
// component element so it reconciles like normal DOM — the picked run mode
// stays visibly highlighted and the Play button names the chosen
// sprint/week/endless. Views: main (Continue / New Game / Settings),
// new-game (run-mode picker + Play), settings (SFX on/off).
function StartCard({
  pickedMode,
  bests,
  savedRun,
  sfxEnabled,
  onPick,
  onPlay,
  onContinue,
  onSetSfx,
}: {
  pickedMode: RunMode;
  bests: Bests;
  savedRun: Save | null;
  sfxEnabled: boolean;
  onPick: (mode: RunMode) => void;
  onPlay: () => void;
  onContinue: () => void;
  onSetSfx: (next: boolean) => void;
}) {
  const [menuView, setMenuView] = useState<"main" | "new" | "settings">("main");
  const picked = RUN_MODES.find((entry) => entry.id === pickedMode);
  const pickedKey = picked?.id ?? "week";
  return (
    <div className={styles.hud}>
      <div className={styles.startCard}>
        <h1 className={styles.startTitle}>Metro Greens</h1>
        <p className={styles.startTagline}>
          Build a town each morning, serve its customers by day, pay the bills at night.
        </p>
        {menuView === "main" ? (
          <>
            <div className={styles.startMenuRow}>
              {savedRun ? (
                <button className={styles.startPlay} type="button" onClick={onContinue}>
                  Continue — Day {savedRun.city.day}
                </button>
              ) : null}
              <button
                className={[styles.startPlay, styles.startPlayGreen].join(" ")}
                type="button"
                onClick={() => setMenuView("new")}
              >
                {`Play — ${picked?.label ?? "7-Day Week"}`}
              </button>
              <button className={styles.startMenuBtn} type="button" onClick={() => setMenuView("settings")}>
                ⚙ Settings — SFX {sfxEnabled ? "on" : "off"}
              </button>
            </div>
            <details className={styles.startDetails}>
              <summary className={styles.startSummary}>How to play — the 3 steps of a day</summary>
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
            </details>
          </>
        ) : menuView === "new" ? (
          <>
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
              ▶ Start new town — {picked?.label ?? "7-Day Week"}
              {picked?.days ? ` (${picked.days} ${picked.days === 1 ? "day" : "days"})` : " (no finish line)"}
            </button>
            <p className={styles.startChosen}>
              Chosen: <strong>{picked?.label ?? "7-Day Week"}</strong>
              {picked?.days
                ? ` — ${picked.days} days to build, serve & pay bills each night.`
                : " — endless: survive as many nights as you can; bills rise after day 7."}
              {(bests[pickedKey] ?? 0) > 0 ? ` Best score ${toScore(bests[pickedKey] ?? 0)}.` : ""}
            </p>
            <button className={styles.startBackBtn} type="button" onClick={() => setMenuView("main")}>
              ← Back to menu
            </button>
          </>
        ) : (
          <>
            <div className={styles.startSettingsRow}>
              <span className={styles.startSettingLabel}>🔊 Sound effects (SFX)</span>
              <button
                className={[styles.startToggleBtn, sfxEnabled ? styles.startToggleOn : ""].join(" ")}
                type="button"
                aria-pressed={sfxEnabled}
                onClick={() => onSetSfx(!sfxEnabled)}
              >
                {sfxEnabled ? "On" : "Off"}
              </button>
            </div>
            <p className={styles.startChosen}>Turning SFX off silences builds, sales, clicks and the night recap. Saved automatically.</p>
            <button className={styles.startBackBtn} type="button" onClick={() => setMenuView("main")}>
              ← Back to menu
            </button>
          </>
        )}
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
  viewMode: "town" | "shop" | "kitchen" | "pond";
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
  const inKitchen = viewMode === "kitchen";
  const inPond = viewMode === "pond";
  const inInterior = inShop || inKitchen || inPond;

  // Entering an interior locks the orbit; back in town it unlocks and re-frames.
  useEffect(() => {
    if (!inInterior) return;
    framed.current = false;
    framedView.current = "";
  }, [inInterior]);

  // R3F cameras/controls are updated in place inside useFrame.
  // eslint-disable-next-line react-hooks/immutability
  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const view = inShop
      ? counterView(aspect, turn.current)
      : inKitchen
        ? kitchenView(aspect, turn.current)
        : inPond
          ? aspect < 0.8
            ? { position: [0, 14, 18] as [number, number, number], look: [0, 0.7, -3] as [number, number, number], fov: 60 }
            : { position: [0, 7, 10] as [number, number, number], look: [0, 0.7, -3] as [number, number, number], fov: 50 }
          : cameraView(phase, aspect);
    const viewKey = inShop
      ? `shop-${pricingMode ? "front" : "behind"}-${Math.round(aspect * 10)}`
      : inKitchen
        ? `kitchen-${pricingMode ? "garden" : "inside"}-${Math.round(aspect * 10)}`
        : `town-${phase}-${Math.round(aspect * 10)}`;

    if (inInterior) {
      turn.current = damp(turn.current, pricingMode ? Math.PI : 0, 3, dt);
    } else if (resetTick !== resetSeen.current) {
      // Reset chip: drop the free view and glide home (town only).
      resetSeen.current = resetTick;
      framed.current = false;
      framedView.current = "";
    }

    if (controls) controls.enabled = !inInterior;

    // eslint-disable-next-line react-hooks/immutability
    camera.fov = damp(camera.fov, view.fov, 4, dt);

    if (!inInterior && framed.current) {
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
    // Only sync the target while driving in town. Calling update() in the
    // shop would re-clamp the scripted price-side view (180° azimuth,
    // short distance) back to the town orbit limits (±63°, 6–22) — the
    // camera would pin at the azimuth limit and never fully rotate.
    if (controls && !inInterior) {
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
    if (!inInterior && arrived) {
      framed.current = true;
      framedView.current = viewKey;
    } else if (inInterior) {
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
      grid: (() => {
        const grid = cloneGrid(save.city.grid ?? emptyGrid());
        // Legacy saves (pre-1×2 Garden) hold a lone garden cell: backfill
        // the second footprint cell behind it when that cell is free, so
        // the wide model renders whole. Occupied cells are left alone —
        // buildingAnchor falls back gracefully either way.
        for (let z = 0; z < GRID; z += 1) {
          for (let x = 0; x < GRID; x += 1) {
            if (grid[z][x] !== "garden") continue;
            const partnerAbove = z + 1 < GRID && grid[z + 1][x] === "garden";
            const partnerBelow = z - 1 >= 0 && grid[z - 1][x] === "garden";
            if (!partnerAbove && !partnerBelow) {
              if (z - 1 >= 0 && grid[z - 1][x] === "empty") grid[z - 1][x] = "garden";
              else if (z + 1 < GRID && grid[z + 1][x] === "empty") grid[z + 1][x] = "garden";
            }
          }
        }
        return grid;
      })(),
      // Pre-inventory saves have no bought tools — start empty.
      inventory: { ...(save.city.inventory ?? {}) },
    },
    sim: {
      ...fallback,
      ...(save.sim ?? {}),
      // Towns whose Shop was placed before opening stock existed restore
      // with all-zero staples — backfill so they open stocked like a new
      // Shop (1 apple / 1 lemonade / 1 bread). Only when a shop exists.
      stock: (() => {
        const restored = { ...emptyStock(), ...(save.sim?.stock ?? {}) };
        const grid = cloneGrid(save.city.grid ?? emptyGrid());
        const hasShop = grid.some((row) => row.includes("shop"));
        const starter = starterStock();
        for (const product of PRODUCTS) {
          if (hasShop && starter[product.id] > 0 && restored[product.id] <= 0) {
            restored[product.id] = starter[product.id];
          }
        }
        return restored;
      })(),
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
                    {item.bargain > 0 ? `Too pricey ${Math.ceil(item.bargain)}s` : want.name}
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

// ---------- Kitchen scene (Pizza Garden pattern, inside the town) ----------
// A standalone interior mirroring ShopScene: room + counter + menu pizzas,
// pantry table and oven behind the counter, garden plots behind the back
// wall (through the gate the chef walks), a walking queue of diners with
// order bubbles + patience bars, and the chef who ferries toppings → oven
// → counter. Reuses the same pantry/plots/oven sim as the town Kitchen
// sheet it replaces; the town still advances diners in the background.
function KitchenScene({
  sim,
  scene,
  oven,
  carrying,
  pickingPlot,
  onServePizza,
  onTapPlot,
  onPlant,
  onBuyOven,
  onToggleGarden,
  gardenMode,
  onExit,
  attachDiner,
  attachDinerBar,
  attachOvenBar,
  chefRef,
}: {
  sim: Sim;
  scene: KitchenSceneView[];
  oven: { slot: number; pizza: PizzaId; ready: boolean }[];
  carrying: ChefCarry;
  pickingPlot: number | null;
  onServePizza: (id: PizzaId) => void;
  onTapPlot: (index: number) => void;
  onPlant: (index: number, crop: CropId) => void;
  onBuyOven: () => void;
  onToggleGarden: () => void;
  gardenMode: boolean;
  onExit: () => void;
  attachDiner: (id: number, group: Group | null) => void;
  attachDinerBar: (id: number, mesh: Mesh | null) => void;
  attachOvenBar: (slot: number, mesh: Mesh | null) => void;
  chefRef: React.RefObject<Group | null>;
}) {
  const slots: ({ pizza: Pizza; ready: boolean } | null)[] = Array.from({ length: sim.ovenSlots }, (_, slot) => {
    const item = oven.find((entry) => entry.slot === slot);
    return item ? { pizza: pizzaById(item.pizza), ready: item.ready } : null;
  });
  return (
    <>
      {/* room: floor, back wall with doorway, side walls, counter — same shell as the shop, garden behind */}
      <SolidBox args={[30, 0.2, 30]} color="#eef3f8" position={[0, -0.2, 2]} castShadow={false} />
      <SolidBox args={[9, 0.16, 8.4]} color="#f3efe6" position={[0, -0.08, 0.2]} castShadow={false} />
      <SolidBox args={[9, 0.1, 2]} color="#d9dde3" position={[0, -0.13, -5.1]} castShadow={false} />
      <SolidBox args={[3.8, 2.2, 0.2]} color="#f1e3cf" position={[-2.6, 1.1, -4]} />
      <SolidBox args={[3.8, 2.2, 0.2]} color="#f1e3cf" position={[2.6, 1.1, -4]} />
      <SolidBox args={[1.4, 0.5, 0.2]} color="#f1e3cf" position={[0, 1.95, -4]} />
      <SolidBox args={[0.12, 1.7, 0.26]} color="#333333" position={[-0.76, 0.85, -4]} />
      <SolidBox args={[0.12, 1.7, 0.26]} color="#333333" position={[0.76, 0.85, -4]} />
      <SolidBox args={[0.2, 1.4, 8.4]} color="#f1e3cf" position={[-4.5, 0.7, 0.2]} />
      <SolidBox args={[0.2, 1.4, 8.4]} color="#f1e3cf" position={[4.5, 0.7, 0.2]} />
      <SolidBox args={[3.8, 1.1, 0.2]} color="#f1e3cf" position={[-2.6, 0.55, KITCHEN_BACK_WALL_Z]} />
      <SolidBox args={[3.8, 1.1, 0.2]} color="#f1e3cf" position={[2.6, 0.55, KITCHEN_BACK_WALL_Z]} />
      <SolidBox args={[2.8, 0.55, 0.12]} color="#e63946" position={[0, 2.6, -4.12]} />
      <Text color="#fff" fontSize={0.3} position={[0, 2.6, -4.2]} rotation={[0, Math.PI, 0]} anchorX="center" anchorY="middle">
        METRO GARDEN
      </Text>
      <SolidBox args={[5.4, KITCHEN_COUNTER_TOP - 0.06, 0.8]} color="#c47a3a" position={[0, (KITCHEN_COUNTER_TOP - 0.06) / 2, KITCHEN_COUNTER_Z]} />
      <SolidBox args={[5.6, 0.06, 0.9]} color="#f3efe6" position={[0, KITCHEN_COUNTER_TOP - 0.03, KITCHEN_COUNTER_Z]} />
      {/* garden yard behind the back wall */}
      <SolidBox args={[9, 0.1, 5.4]} color="#a8d98a" position={[0, -0.11, 7.2]} castShadow={false} />
      <SolidBox args={[0.1, 0.5, 5.4]} color="#ffffff" position={[-4.5, 0.25, 7.2]} />
      <SolidBox args={[0.1, 0.5, 5.4]} color="#ffffff" position={[4.5, 0.25, 7.2]} />
      <SolidBox args={[9.1, 0.5, 0.1]} color="#ffffff" position={[0, 0.25, 9.9]} />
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
      {/* Garden / Kitchen swing (mirrors the shop's pricing swing). Offset
          right of the counter so it never covers the front diner or their
          order bubble in the queue. In garden view the camera looks down
          at the plots from beyond the far row, so this counter-side button
          is behind the view — the garden-side return below is the way back. */}
      {!gardenMode ? (
        <Button3D
          args={[1.9, 0.34, 0.1]}
          position={[2.25, 2.15, KITCHEN_COUNTER_Z]}
          color="#7dce82"
          ink="#123"
          label="🥕 VIEW PLOTS"
          fontSize={0.16}
          onPress={onToggleGarden}
        />
      ) : null}
      {/* Garden-side return (mirrors the BUY OVEN button on the other side
          of this wall): mounted on the wall's garden face, facing the
          garden camera, so it's always in view while tending plots. */}
      {gardenMode ? (
        <Button3D
          args={[2.1, 0.42, 0.1]}
          position={[1.9, 0.72, KITCHEN_BACK_WALL_Z + 0.16]}
          color="#7dce82"
          ink="#123"
          label="⌂ BACK TO PIZZA"
          fontSize={0.15}
          onPress={onToggleGarden}
        />
      ) : null}
      {/* menu pizzas on the counter — tap to serve the next diner */}
      {PIZZAS.map((pizza, index) => (
        <KitchenMenuPizza key={pizza.id} pizza={pizza} x={KITCHEN_MENU_X[index]} onServe={() => onServePizza(pizza.id)} />
      ))}
      {/* pantry table + oven behind the counter */}
      <KitchenPantryTable pantry={sim.pantry} />
      <KitchenOven slots={slots} barRef={attachOvenBar} />
      {sim.ovenSlots < BIG_OVEN_SLOTS ? (
        <Button3D
          args={[2.1, 0.42, 0.1]}
          position={[-1.9, 0.72, KITCHEN_BACK_WALL_Z + 0.16]}
          color="#ff9900"
          ink="#fff"
          label={`BUY 2-PIZZA OVEN $${BIG_OVEN_COST}`}
          fontSize={0.15}
          onPress={onBuyOven}
        />
      ) : null}
      {/* chef (ferries toppings/pizzas between pantry, oven and counter) */}
      <KitchenChef ref={chefRef} carrying={carrying} />
      {/* garden plots behind the back wall */}
      {sim.plots.map((plot, index) => (
        <KitchenPlot
          key={index}
          plot={plot}
          index={index}
          picking={pickingPlot === index}
          onTap={() => onTapPlot(index)}
          onPlant={(crop) => onPlant(index, crop.id)}
        />
      ))}
      {/* walking diners with order bubbles + patience bars */}
      {scene.map((item) => {
        const order = item.order ? pizzaById(item.order) : null;
        return (
          <group key={item.id} ref={(g) => attachDiner(item.id, g)}>
            <LowPolyPerson shirt={item.color} scale={0.85} />
            {order && (
              <group position={[0, 1.55, 0]}>
                <group position={[0, 0.06, 0]} rotation={[0.5, 0, 0]}>
                  <PizzaModel pizza={order} radius={0.2} />
                </group>
                {item.label && (
                  <Text color="#123" fontSize={0.18} position={[0, 0.46, 0]} anchorX="center" anchorY="middle">
                    {order.name}
                  </Text>
                )}
                <SolidBox
                  ref={(m) => attachDinerBar(item.id, m)}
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

// A flat pizza with its toppings scattered on top (Pizza Garden pattern).
function PizzaModel({ pizza, radius = 0.36 }: { pizza: Pizza; radius?: number }) {
  const toppings = pizza.needs.filter((id) => id !== "tomato").map((id) => cropById(id).color);
  const bits = Array.from({ length: 6 }, (_, index) => {
    const angle = (index / 6) * Math.PI * 2;
    return { angle, color: toppings[index % toppings.length] };
  });
  return (
    <group>
      <mesh position={[0, 0.025, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[radius, radius, 0.05, 12]} />
        <meshStandardMaterial color="#e9b872" flatShading />
      </mesh>
      <mesh position={[0, 0.054, 0]} receiveShadow>
        <cylinderGeometry args={[radius * 0.84, radius * 0.84, 0.01, 12]} />
        <meshStandardMaterial color="#d1495b" flatShading />
      </mesh>
      <mesh position={[0, 0.062, 0]} receiveShadow>
        <cylinderGeometry args={[radius * 0.7, radius * 0.7, 0.01, 10]} />
        <meshStandardMaterial color="#fff3c4" flatShading />
      </mesh>
      {bits.map((bit) => (
        <mesh
          key={bit.angle}
          position={[Math.cos(bit.angle) * radius * 0.45, 0.08, Math.sin(bit.angle) * radius * 0.45]}
          castShadow
        >
          <boxGeometry args={[radius * 0.2, radius * 0.08, radius * 0.2]} />
          <meshStandardMaterial color={bit.color} />
        </mesh>
      ))}
    </group>
  );
}

function KitchenMenuPizza({ pizza, x, onServe }: { pizza: Pizza; x: number; onServe: () => void }) {
  const press = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    onServe();
  };
  return (
    <group position={[x, KITCHEN_COUNTER_TOP, KITCHEN_COUNTER_Z]}>
      <SolidBox args={[1.2, 0.05, 0.66]} color="#ffffff" position={[0, 0.025, 0]} />
      <group position={[0, 0.05, 0]}>
        <PizzaModel pizza={pizza} radius={0.28} />
      </group>
      <SolidBox
        args={[1.4, 0.6, 0.8]}
        position={[0, 0.3, 0]}
        opacity={0}
        castShadow={false}
        receiveShadow={false}
        onClick={press}
      />
      <Text color="#123" fontSize={0.15} position={[0, -0.24, 0.42]} anchorX="center" anchorY="middle">
        {`${pizza.name} $${pizza.price}`}
      </Text>
      <Text color="#5b2f12" fontSize={0.1} position={[0, -0.42, 0.42]} anchorX="center" anchorY="middle">
        {pizza.needs.map((id) => cropById(id).name).join(" + ")}
      </Text>
    </group>
  );
}

const KITCHEN_BIN_X = [-0.65, 0, 0.65];
const KITCHEN_BIT = 0.1;
const KITCHEN_BIT_GAP = 0.12;

function KitchenPantryTable({ pantry }: { pantry: Pantry }) {
  return (
    <group position={[KITCHEN_PANTRY_X, 0, 3.75]}>
      <SolidBox args={[2, 0.08, 0.8]} color="#c9a27a" position={[0, 0.86, 0]} />
      <SolidBox args={[0.1, 0.82, 0.1]} color="#8a6a4a" position={[-0.9, 0.41, -0.3]} />
      <SolidBox args={[0.1, 0.82, 0.1]} color="#8a6a4a" position={[-0.9, 0.41, 0.3]} />
      <SolidBox args={[0.1, 0.82, 0.1]} color="#8a6a4a" position={[0.9, 0.41, -0.3]} />
      <SolidBox args={[0.1, 0.82, 0.1]} color="#8a6a4a" position={[0.9, 0.41, 0.3]} />
      {CROPS.map((crop, index) => (
        <group key={crop.id} position={[KITCHEN_BIN_X[index], 0.9, 0]}>
          <SolidBox args={[0.56, 0.08, 0.56]} color="#f3efe6" position={[0, 0.04, 0]} />
          {Array.from({ length: Math.min(pantry[crop.id], MAX_PANTRY) }, (_, bit) => {
            const layer = Math.floor(bit / 16);
            const row = Math.floor((bit % 16) / 4);
            const col = bit % 4;
            return (
              <SolidBox
                key={bit}
                args={[KITCHEN_BIT, KITCHEN_BIT, KITCHEN_BIT]}
                color={crop.color}
                position={[(col - 1.5) * KITCHEN_BIT_GAP, 0.08 + KITCHEN_BIT / 2 + layer * KITCHEN_BIT_GAP, (row - 1.5) * KITCHEN_BIT_GAP]}
              />
            );
          })}
          <Text color="#123" fontSize={0.11} position={[0, 0.42, 0.3]} rotation={[-0.6, 0, 0]} anchorX="center" anchorY="middle">
            {`${crop.name} ${pantry[crop.id]}`}
          </Text>
        </group>
      ))}
    </group>
  );
}

type KitchenOvenSlot = { pizza: Pizza; ready: boolean } | null;
const KITCHEN_SLOT_GAP = 0.42;

function KitchenOven({
  slots,
  barRef,
}: {
  slots: KitchenOvenSlot[];
  barRef: (slot: number, mesh: Mesh | null) => void;
}) {
  const double = slots.length > 1;
  const doorWidth = double ? 0.5 : 0.7;
  const hot = slots.some((slot) => slot !== null);
  return (
    <group position={[KITCHEN_OVEN_X, 0, 3.75]}>
      <SolidBox args={[1.3, 1.1, 0.9]} color="#b5523b" position={[0, 0.55, 0]} />
      <SolidBox args={[1.1, 0.12, 0.8]} color="#8f3d2c" position={[0, 1.16, 0]} />
      <SolidBox args={[0.26, 0.7, 0.26]} color="#5c6770" position={[0.4, 1.55, 0.15]} />
      {slots.map((item, slot) => (
        <mesh key={slot} position={[double ? (slot - 0.5) * 0.6 : 0, 0.62, -0.46]}>
          <boxGeometry args={[doorWidth, 0.36, 0.04]} />
          <meshStandardMaterial
            color={item ? "#ffb347" : "#2b1d14"}
            emissive={item ? "#ff7a1a" : "#000000"}
            emissiveIntensity={item ? 2 : 0}
          />
        </mesh>
      ))}
      {hot && <pointLight position={[0, 0.9, -0.8]} color="#ff9a3c" intensity={3} distance={4} />}
      {slots.map(
        (item, slot) =>
          item && (
            <group key={slot} position={[0, slot * KITCHEN_SLOT_GAP, 0]}>
              <Text color="#123" fontSize={0.14} position={[0, 1.72, 0.55]} rotation={[-0.6, 0, 0]} anchorX="center" anchorY="middle">
                {item.ready ? `${item.pizza.name} ready` : `Baking ${item.pizza.name}`}
              </Text>
              <group position={[0, 1.5, 0.55]} rotation={[-0.6, 0, 0]}>
                <SolidBox args={[0.9, 0.08, 0.04]} color="#d9dde3" castShadow={false} />
                <SolidBox
                  ref={(mesh) => barRef(slot, mesh)}
                  args={[KITCHEN_OVEN_BAR, 0.08, 0.05]}
                  color="#ff9900"
                  position={[0, 0, 0.01]}
                  castShadow={false}
                />
              </group>
            </group>
          ),
      )}
    </group>
  );
}

const KITCHEN_PLOT_SIZE: [number, number] = [1.4, 1.2];
const KITCHEN_LEAF = "#6cbf5a";
const KITCHEN_DRY_LEAF = "#c9b458";
const KITCHEN_SOIL = "#8a5a3b";
const KITCHEN_WET_SOIL = "#5b3a24";
const KITCHEN_PICK_SOIL = "#b07a52";
const KITCHEN_TILT: [number, number, number] = [-0.6, 0, 0];

function KitchenPlant({ x, height, leaf, fruit }: { x: number; height: number; leaf: string; fruit: string | null }) {
  return (
    <group position={[x, 0, 0]}>
      <SolidBox args={[0.05, height, 0.05]} color={leaf} position={[0, height / 2, 0]} />
      <SolidBox args={[0.3 * (0.5 + height), 0.05, 0.1]} color={leaf} position={[0, height * 0.6, 0]} />
      <SolidBox args={[0.1, 0.05, 0.3 * (0.5 + height)]} color={leaf} position={[0, height * 0.85, 0]} />
      {fruit && (
        <>
          <SolidBox args={[0.13, 0.13, 0.13]} color={fruit} position={[0.1, height * 0.7, 0.08]} />
          <SolidBox args={[0.13, 0.13, 0.13]} color={fruit} position={[-0.1, height * 0.95, -0.06]} />
        </>
      )}
    </group>
  );
}

function kitchenPlotNote(plot: Plot) {
  if (!plot.crop) return "Empty · tap to plant";
  const crop = cropById(plot.crop);
  if (isRipe(plot)) return `${crop.name} ripe · tap to pick`;
  if (!plot.watered) return `${crop.name} · tap to water`;
  return `${crop.name} · grows tonight`;
}

function KitchenPlot({
  plot,
  index,
  picking,
  onTap,
  onPlant,
}: {
  plot: Plot;
  index: number;
  picking: boolean;
  onTap: () => void;
  onPlant: (crop: (typeof CROPS)[number]) => void;
}) {
  const [x, z] = KITCHEN_PLOT_SPOTS[index];
  const tap = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    onTap();
  };
  const crop = plot.crop ? cropById(plot.crop) : null;
  const ripe = isRipe(plot);
  const growth = crop ? Math.min(1, plot.age / crop.growDays) : 0;
  const leaf = plot.dry > 0 && !plot.watered ? KITCHEN_DRY_LEAF : KITCHEN_LEAF;
  const soil = picking ? KITCHEN_PICK_SOIL : plot.watered ? KITCHEN_WET_SOIL : KITCHEN_SOIL;
  return (
    <group position={[x, 0, z]}>
      <SolidBox args={[KITCHEN_PLOT_SIZE[0], 0.12, KITCHEN_PLOT_SIZE[1]]} color={soil} position={[0, 0, 0]} />
      {crop &&
        [-0.35, 0.35].map((plantX) => (
          <KitchenPlant
            key={plantX}
            x={plantX}
            height={0.18 + growth * 0.42}
            leaf={leaf}
            fruit={ripe ? crop.color : null}
          />
        ))}
      <SolidBox
        args={[KITCHEN_PLOT_SIZE[0], 0.7, KITCHEN_PLOT_SIZE[1]]}
        position={[0, 0.35, 0]}
        opacity={0}
        castShadow={false}
        receiveShadow={false}
        onClick={tap}
      />
      <Text
        color="#123"
        fontSize={0.13}
        maxWidth={1.6}
        textAlign="center"
        position={[0, picking ? 1.2 : 0.95, 0]}
        rotation={KITCHEN_TILT}
        anchorX="center"
        anchorY="middle"
      >
        {picking ? "Pick a seed" : kitchenPlotNote(plot)}
      </Text>
      {picking &&
        CROPS.map((seed, seedIndex) => (
          <Button3D
            key={seed.id}
            args={[0.62, 0.3, 0.06]}
            position={[(seedIndex - 1) * 0.68, 0.8, 0.1]}
            rotation={KITCHEN_TILT}
            color={seed.color}
            ink="#fff"
            label={`${seed.name} $${seed.seedCost}`}
            fontSize={0.1}
            onPress={() => onPlant(seed)}
          />
        ))}
    </group>
  );
}

// The chef in whites (Pizza Garden pattern): carries toppings on the way to
// the oven, a finished pizza on the way back to the counter.
const KitchenChef = forwardRef<Group, { carrying: ChefCarry }>(function KitchenChef({ carrying }, ref) {
  const carryPizza = carrying?.kind === "pizza" ? pizzaById(carrying.pizza) : null;
  return (
    <group ref={ref} position={[KITCHEN_CHEF_HOME[0], 0, KITCHEN_CHEF_HOME[1]]} rotation={[0, Math.PI, 0]}>
      <LowPolyPerson shirt="#ffffff" carrying={carrying !== null}>
        <mesh position={[0, 1.58, 0]} castShadow>
          <cylinderGeometry args={[0.15, 0.15, 0.08, 8]} />
          <meshStandardMaterial color="#f7f7f7" flatShading />
        </mesh>
        <mesh position={[0, 1.7, 0]} castShadow>
          <sphereGeometry args={[0.18, 7, 5]} />
          <meshStandardMaterial color="#f7f7f7" flatShading />
        </mesh>
      </LowPolyPerson>
      {carrying?.kind === "toppings" &&
        carrying.colors.map((color, index) => (
          <SolidBox
            key={`${color}-${index}`}
            args={[0.12, 0.12, 0.12]}
            color={color}
            position={[(index - (carrying.colors.length - 1) / 2) * 0.15, 1.02, 0.42]}
          />
        ))}
      {carryPizza && (
        <group position={[0, 0.98, 0.42]}>
          <PizzaModel pizza={carryPizza} radius={0.26} />
        </group>
      )}
    </group>
  );
});

export function MetroGreensGame() {
  const { pausedRef, playSoundEffect: playSound, setOrbitLocked, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const city = useRef<City>(freshCity());
  const sim = useRef<Sim>(freshSim());
  const phaseRef = useRef<Phase>("start");
  const toolRef = useRef<ToolId>("house");
  const recap = useRef<Recap | null>(null);
  const pendingRecapFinish = useRef<PendingRecapFinish | null>(null);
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
  const pondCastFrom = useRef({ x: 0.2, z: 4.2 });
  const pondCastTo = useRef({ x: 0, z: -2.2 });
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
  // Initial view seeds with the menu backdrop town (see menuBackdropGrid);
  // beginRun replaces it with the real run on Play/Continue.
  const [view, setView] = useState<City>(() => ({ ...freshCity(), grid: menuBackdropGrid() }));
  const [phase, setPhase] = useState<Phase>("start");
  usePauseGate(phase === "day" || phase === "closing");
  const [tool, setTool] = useState<ToolId>("house");
  const [hover, setHover] = useState<{ x: number; z: number } | null>(null);
  // Mouse position for the selected-tool cursor badge (emoji that follows
  // the pointer anywhere on the town view, not just over a tile).
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);
  const [bests, setBests] = useState<Bests>({});
  const [pickedMode, setPickedMode] = useState<RunMode>("week");
  // Settings (menu screen): SFX on/off, persisted in the save record so the
  // choice survives reloads. The ref mirrors state for use inside frame
  // loops / timers that can't read react state. Default ON; old saves
  // without the flag also mean ON.
  const [sfxEnabled, setSfxEnabled] = useState(true);
  const sfxEnabledRef = useRef(true);
  // Saved run offered by the menu's Continue button (loaded on mount, not
  // auto-resumed — the menu is the entry point now).
  const [savedRun, setSavedRun] = useState<Save | null>(null);
  const [ending, setEnding] = useState<Ending>("week");
  // Night recap (DOM card via the HUD portal, not 3D text): labelled rows
  // revealed one by one by runRecap's timer; `revealed` gates the button.
  const [recapView, setRecapView] = useState<{
    day: number;
    rows: { label: string; value: string; tone?: "good" | "bad" }[];
    finalText: string;
    bankrupt: boolean;
    shown: number;
    revealed: boolean;
  } | null>(null);
  const [crowd, setCrowd] = useState<CitizenState[]>([]);
  const [simView, setSimView] = useState<Sim>(() => freshSim());
  // Live "Sold today" readout for the day pill: mirrors the day* refs on
  // every sale-ish event (and once a minute) so the HUD shows today's
  // takings mid-day instead of only in the 19:00 night recap.
  const [dayView, setDayView] = useState({ sold: 0, earned: 0, kitchen: 0, deliveries: 0, fish: 0, fishCount: 0, lost: 0 });
  const [openLines, setOpenLines] = useState<{ timeLeft: number; shoppers: number; diners: number; vans: number; pendingBag: string | null } | null>(null);
  const [vanView, setVanView] = useState<{ id: number; x: number; z: number; yaw: number; ready: boolean }[]>([]);
  const [bagCode, setBagCode] = useState("");
  const [pondView, setPondView] = useState<PondView | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  // Dock + sheet UI (UI_PATTERNS.md §1–2): which system's sheet is open, and
  // the collapsible stats strip. desiredPanel is what the player last asked
  // for — kept across phase changes so the Kitchen sheet reopens its pond
  // sister next morning, but it never forces a sheet open during Open
  // unless the customer/keyboard auto-open rules below say so.
  const [panel, setPanel] = useState<"build" | "shop" | "depot" | "pond" | "customers" | null>("build");
  const [desiredPanel, setDesiredPanel] = useState<"shop" | "depot" | "pond" | "customers" | null>(null);
  // Build-sheet sub-tab: essentials (Road/House/Shop) shown first; the
  // extras (Park/Garden/Pond/Depot/Plaza/Factory + Bulldoze) live on a
  // second tab in the same sheet. Resets to essentials on a fresh run.
  const [buildTab, setBuildTab] = useState<"essentials" | "more">("essentials");
  const [statsOpen, setStatsOpen] = useState(false);
  // Mobile top-stack compaction: the day pill and level card collapse to
  // one-line pills (Day 1/7 · clock · cash / Level N: name); tap either to
  // expand its details. The compact classes only hide inside the ≤768px
  // media query, so desktop always shows the full cards.
  const [dayOpen, setDayOpen] = useState(false);
  const [goalOpen, setGoalOpen] = useState(false);
  const [nextOpen, setNextOpen] = useState(false);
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
  // Gated SFX player: same signature as GameCore's, but silent while the
  // settings toggle is off. Every call site uses this instead of
  // playSound directly, so one switch mutes the whole game.
  const playSfx = (path: string, volume = 1) => {
    if (!sfxEnabledRef.current) return;
    playSound(path, volume);
  };
  const setSfx = (next: boolean) => {
    sfxEnabledRef.current = next;
    setSfxEnabled(next);
    // Persist by merging into the stored save (if any) — writing the live
    // refs from the menu would clobber a real town's dayMinutes with the
    // menu's -1, and must never fabricate a save where none exists (that
    // would make Continue offer an empty town). With no stored save, the
    // day-phase / per-minute writers include the flag from state/ref once
    // a run actually starts.
    const storedSave = readGameRecord<Save>(GAME_ID)?.save;
    if (storedSave) {
      writeGameRecord(GAME_ID, { save: { ...storedSave, sfxEnabled: next } satisfies Save });
    }
  };
  // First-morning HUD reveal: pieces fade/slide in one by one instead of all at
  // once. Armed in beginRun and cleared once the build phase settles.
  const [hudReveal, setHudReveal] = useState(false);
  const hudRevealTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const codeField = useRef<HTMLInputElement>(null);

  const bestForMode = bests[view.mode] ?? 0;

  const syncCity = () => setView(cloneCity(city.current));
  const syncSim = () => setSimView(cloneSim(sim.current));
  // Mirror the day* refs into HUD state (see dayView). Called on every
  // sale/loss event below and once per in-game minute from the frame loop.
  const syncDay = () =>
    setDayView({
      sold: daySold.current,
      earned: dayEarned.current,
      kitchen: dayKitchen.current,
      deliveries: dayDeliveries.current,
      fish: dayFish.current,
      fishCount: dayFishCount.current,
      lost: dayLost.current,
    });

  // --- Dock/sheet helpers (UI_PATTERNS.md §1–2) ---
  // togglePanel is the ONLY way the player opens/closes sheets by hand.
  const togglePanel = (
    next: "build" | "shop" | "depot" | "pond" | "customers",
  ) => {
    if (panelRef.current === next) {
      morningClosedRef.current = true;
      setPanel(null);
      return;
    }
    morningClosedRef.current = false;
    setPanel(next);
    if (next !== "build") setDesiredPanel(next);
    playSfx(SFX.click, 0.4);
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
    // Customers exist only once a business does — never auto-open the
    // serve sheet on an empty board (shopCount/garden/pond/depot all 0).
    const hasBusiness =
      countTiles(city.current.grid, "shop") +
        countTiles(city.current.grid, "garden") +
        countTiles(city.current.grid, "pond") +
        countTiles(city.current.grid, "depot") >
      0;
    if (hasBusiness && customerCount > 0 && wantedAutoSheet.current !== "customers") {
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
    // Keep the selected tool on the visible Build sub-tab: an extra tool
    // (e.g. restored from a save) must not hide behind the essentials tab.
    setBuildTab(ESSENTIAL_TOOLS.some((entry) => entry.id === next) ? "essentials" : "more");
  };

  const syncCrowd = () => setCrowd(citizens.current.map((c) => ({ ...c })));

  // --- PC clock: one continuous day, 07:00 -> 19:00 (6 in-game min per real second) ---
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

  // --- Interiors (Corner Shop / Pizza Garden pages inside the town) ---
  // viewMode swaps the town board for the shop or kitchen interior. The day
  // clock and every town economy keep running while you are inside; only the
  // camera and the rendered set change.
  const [viewMode, setViewMode] = useState<"town" | "shop" | "kitchen" | "pond">("town");
  const viewModeRef = useRef<"town" | "shop" | "kitchen" | "pond">("town");
  // Bounded map orbit (town view): the Reset-view chip bumps this so the
  // camera rig glides home. Interior cameras are scripted — orbit locks there.
  const [resetTick, setResetTick] = useState(0);
  useEffect(() => {
    setOrbitLocked(viewMode !== "town");
    return () => setOrbitLocked(false);
  }, [setOrbitLocked, viewMode]);
  // Track the pointer for the selected-tool cursor badge. Pointermove (not
  // hover) so it follows anywhere; touch devices simply never emit it.
  useEffect(() => {
    const onMove = (event: PointerEvent) => setCursorPos({ x: event.clientX, y: event.clientY });
    const onLeave = () => setCursorPos(null);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, []);
  const enterShop = () => {
    if (pausedRef.current || phaseRef.current !== "day") return;
    if (countTiles(city.current.grid, "shop") === 0) {
      playSfx(SFX.error, 0.5);
      showSnackbar("Build a Shop tile first");
      return;
    }
    viewModeRef.current = "shop";
    setViewMode("shop");
    setPanel(null);
    playSfx(SFX.door, 0.5);
  };
  const exitShop = () => {
    viewModeRef.current = "town";
    setViewMode("town");
    morningClosedRef.current = true;
    setPanel(null);
    playSfx(SFX.click, 0.4);
  };
  const enterKitchen = () => {
    if (pausedRef.current || phaseRef.current !== "day") return;
    if (countTiles(city.current.grid, "garden") === 0) {
      playSfx(SFX.error, 0.5);
      showSnackbar("Build a Garden tile first");
      return;
    }
    viewModeRef.current = "kitchen";
    setViewMode("kitchen");
    setPanel(null);
    syncKitchenScene();
    playSfx(SFX.door, 0.5);
  };
  const exitKitchen = () => {
    viewModeRef.current = "town";
    setViewMode("town");
    morningClosedRef.current = true;
    setPanel(null);
    playSfx(SFX.click, 0.4);
  };
  const enterPond = () => {
    if (pausedRef.current || phaseRef.current !== "day") return;
    if (countTiles(city.current.grid, "pond") === 0) {
      playSfx(SFX.error, 0.5);
      showSnackbar("Build a Pond tile first");
      return;
    }
    viewModeRef.current = "pond";
    setViewMode("pond");
    setPanel(null);
    pondSpot.current = firstPondSpot();
    syncPond();
    playSfx(SFX.door, 0.5);
  };
  const exitPond = () => {
    pondHoldingPointer.current = false;
    pondHoldingKey.current = false;
    pondReeling.current = false;
    pondPhase.current = "idle";
    pondFight.current = null;
    pondFish.current = null;
    pondBobberPos.current = { ...EMPTY_BOBBER };
    pondSpot.current = null;
    syncPond();
    viewModeRef.current = "town";
    setViewMode("town");
    morningClosedRef.current = true;
    setPanel(null);
    playSfx(SFX.click, 0.4);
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
  // Kitchen scene (Pizza Garden pattern): diner bodies, the chef who ferries
  // toppings/pizzas, oven slot view for the actor bars, and a plot picker for
  // the in-scene seed buttons.
  const kitchenBodies = useRef(new Map<number, Group>());
  const kitchenBars = useRef(new Map<number, Mesh>());
  const chefBody = useRef<Group>(null);
  const chef = useRef<ChefState>({ x: KITCHEN_CHEF_HOME[0], z: KITCHEN_CHEF_HOME[1], facing: FACE_FRONT });
  const ovenBarsRef = useRef(new Map<number, Mesh>());
  const [kitchenScene, setKitchenScene] = useState<KitchenSceneView[]>([]);
  const [chefCarrying, setChefCarrying] = useState<ChefCarry>(null);
  const [ovenView, setOvenView] = useState<{ slot: number; pizza: PizzaId; ready: boolean }[]>([]);
  const [pickingPlot, setPickingPlot] = useState<number | null>(null);
  const pickingPlotRef = useRef<number | null>(null);
  const attachDiner = (id: number, group: Group | null) => {
    if (!group) {
      kitchenBodies.current.delete(id);
      return;
    }
    kitchenBodies.current.set(id, group);
    const diner = diners.current.find((c) => c.id === id);
    if (diner) group.position.set(diner.x, 0, diner.z);
  };
  const attachDinerBar = (id: number, mesh: Mesh | null) => {
    if (!mesh) {
      kitchenBars.current.delete(id);
      return;
    }
    kitchenBars.current.set(id, mesh);
  };
  const attachOvenBar = (slot: number, mesh: Mesh | null) => {
    if (!mesh) {
      ovenBarsRef.current.delete(slot);
      return;
    }
    ovenBarsRef.current.set(slot, mesh);
    const order = orders.current.find((item) => item.slot === slot && (item.stage === "bake" || item.stage === "ready"));
    fillOvenBar(mesh, order ? order.bake : BAKE_SECONDS);
  };
  const syncKitchenScene = () => {
    const line = diners.current.filter((c) => !c.leaving);
    const labeled = line.slice(0, sim.current.ovenSlots);
    setKitchenScene(
      diners.current.map((c) => ({
        id: c.id,
        color: c.color,
        order: c.leaving ? null : c.order,
        label: labeled.includes(c),
      })),
    );
  };
  const syncOvenView = () => {
    setOvenView(
      orders.current
        .filter((o) => o.stage === "bake" || o.stage === "ready")
        .map((o) => ({ slot: o.slot, pizza: o.pizza, ready: o.stage === "ready" })),
    );
  };
  const syncShopScene = () => {
    const front = shoppers.current.find((c) => !c.leaving);
    setShopScene(
      shoppers.current.map((c) => ({
        id: c.id,
        color: c.color,
        want: c.leaving ? null : c.want,
        mapWant: c.leaving ? null : c.want,
        label: c === front,
        bargain: c.bargain,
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
  const beginRun = (next: City, nextSim: Sim, message: string, startMinutes = 0, intro = false) => {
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
    chef.current = { x: KITCHEN_CHEF_HOME[0], z: KITCHEN_CHEF_HOME[1], facing: FACE_FRONT };
    viewModeRef.current = "town";
    setViewMode("town");
    setShopScene([]);
    setKitchenScene([]);
    setChefCarrying(null);
    setOvenView([]);
    setPickingPlot(null);
    setCarrying(null);
    setPricingMode(false);
    setVanView([]);
    setPondView(null);
    setOpenLines(null);
    recap.current = null;
    pendingRecapFinish.current = null;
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
    playSfx(intro ? SFX.intros[Math.floor(Math.random() * SFX.intros.length)] : SFX.start, 0.5);
    showSnackbar(message, 2600);
  };

  const startGame = (mode: RunMode = pickedMode) => {
    setToolBoth("house");
    beginRun(freshCity(mode), freshSim(), "Day 1. Found your town — lay a road first", 0, true);
  };

  // Menu "Continue": resume the parked save exactly where it was left
  // (same restore the mount effect used to do automatically).
  const continueGame = () => {
    if (!savedRun) return;
    setToolBoth(savedRun.tool);
    setPickedMode(savedRun.city.mode);
    beginRun(cloneCity(savedRun.city), cloneSim(savedRun.sim), `Welcome back. Day ${savedRun.city.day}`, savedRun.dayMinutes ?? 0);
  };

  const abandonRun = () => {
    if (!window.confirm("Start a new town from day 1? Current sim progress will be lost.")) return;
    startGame(city.current.mode);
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
      playSfx(SFX.cheer, 0.6);
    } else {
      playSfx(BAD);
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
      playSfx(SFX.cheer, 0.6);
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
    // Next morning on the same continuous clock: no sheet opens by default
    // (player taps Build / a system tab). desiredPanel keeps the memory.
    morningClosedRef.current = true;
    setPanel(null);
    goTo("day");
    playSfx(SFX.start, 0.5);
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
    chef.current = { x: KITCHEN_CHEF_HOME[0], z: KITCHEN_CHEF_HOME[1], facing: FACE_FRONT };
    setChefCarrying(null);
    setKitchenScene([]);
    setOvenView([]);
    setPickingPlot(null);
    setVanView([]);
    daySold.current = 0;
    dayEarned.current = 0;
    dayKitchen.current = 0;
    dayLost.current = 0;
    dayDeliveries.current = 0;
    dayFish.current = 0;
    dayFishCount.current = 0;
    syncDay();
    pondPhase.current = "idle";
    pondFight.current = null;
    pondFish.current = null;
    pondBobberPos.current = { ...EMPTY_BOBBER };
    pondSpot.current = null;
    pondHoldingPointer.current = false;
    pondHoldingKey.current = false;
    pondReeling.current = false;
    setPondView(null);
    setBagCode("");
    syncSim();
  };

  const openDay = () => {
    // Retained for the "Close & pay bills" button: jumping the clock to
    // 19:00 settles the day exactly like waiting for the clock to reach it.
    if (pausedRef.current || phaseRef.current !== "day") return;
    if (viewModeRef.current !== "town") {
      playSfx(SFX.error, 0.4);
      showSnackbar("Leave the shop, garden or pond first (Back to town), then close the day");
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
    kitchenTimer.current = kitchenSpawnGap(s.rep, city.current.day);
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
    playSfx(SFX.door, 0.5);
    showSnackbar("Town awake — build, stock and serve until 19:00", 2400);
  };

  const closeDay = () => {
    if (pausedRef.current || phaseRef.current !== "day") return;
    if (viewModeRef.current === "pond") exitPond();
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
        text: `Shops sold $${toScore(earned)} · gardens $${toScore(kitchen)} · vans $${toScore(deliveries)} · pond $${toScore(fishCash)}`,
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
    // Same numbers as the recap lines above, as labelled rows for the card.
    // The cash/happiness acts stay on `lines` + runRecap timers; only the
    // display moved from 3D text to a DOM overlay (readable, no overlap).
    setRecapView({
      day: state.day,
      // Zero-amount income rows (Kitchens/Vans/Pond, and Shops/Rent at $0)
      // are hidden so the card only lists money that actually moved.
      // Population/happiness and served/fish/walked-out always show.
      rows: [
        ...(earned > 0 ? [{ label: "Shops sold", value: `$${toScore(earned)}`, tone: "good" as const }] : []),
        ...(kitchen > 0 ? [{ label: "Gardens", value: `$${toScore(kitchen)}` }] : []),
        ...(deliveries > 0 ? [{ label: "Vans", value: `$${toScore(deliveries)}` }] : []),
        ...(fishCash > 0 ? [{ label: "Pond", value: `$${toScore(fishCash)}` }] : []),
        ...(report.income > 0
          ? [{ label: "Rent & taxes in", value: `$${toScore(report.income)}`, tone: "good" as const }]
          : []),
        { label: "Upkeep + bills out", value: `−$${toScore(report.upkeep + rent)}`, tone: "bad" as const },
        {
          label: "Population · Happiness · ★",
          value: `${report.population} · ${report.happiness}% · ${toScore(sim.current.rep)}`,
        },
        { label: "Served · fish · walked out", value: `${sold} · ${fishCount} · ${lost}` },
      ],
      finalText: bankrupt
        ? `Bills $${toScore(report.upkeep + rent)}. You had $${toScore(state.cash + simIncome + report.income)}. Bankrupt`
        : `Cash left $${toScore(state.cash + net)}`,
      bankrupt,
      shown: 0,
      revealed: false,
    });
    setOpenLines(null);
    goTo("closing");
    playSfx(SFX.clock, 0.6);
  };

  const runRecap = (dt: number) => {
    const task = recap.current;
    if (!task) return;
    task.timer -= dt;
    if (task.timer > 0) return;
    if (task.shown >= task.lines.length) {
      // All lines revealed: stop auto-advancing and wait for the player's
      // "Start Day N" tap (see dismissRecap) instead of flipping straight
      // to morning. finish() + advanceMorning run on that tap.
      pendingRecapFinish.current = { finish: task.finish };
      recap.current = null;
      setRecapView((current) => (current ? { ...current, revealed: true } : current));
      return;
    }
    const line = task.lines[task.shown];
    task.shown += 1;
    task.timer = task.shown >= task.lines.length ? RECAP_HOLD : RECAP_GAP;
    line.act?.();
    playSfx(line.sound ?? SFX.line, 0.5);
    setRecapView((current) => current && { ...current, shown: task.shown });
  };

  // "Start Day N" tap on the recap card: runs the deferred morning
  // (spoils, gardens, timers) then finishDay (next day / clear / over).
  const dismissRecap = () => {
    const pending = pendingRecapFinish.current;
    if (!pending || phaseRef.current !== "closing") return;
    pendingRecapFinish.current = null;
    advanceMorning();
    pending.finish();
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
    playSfx(SFX.start, 0.5);
    showSnackbar(`Level ${cfg.level}: ${cfg.name} — ${cfg.goal}`, 3000);
  };

  // ----- Build interactions -----

  const tapTile = (x: number, z: number) => {
    if (pausedRef.current || phaseRef.current !== "day" || viewModeRef.current !== "town") return;
    const state = city.current;
    const current = state.grid[z][x];
    const selected = toolRef.current;

    if (selected === "bulldoze") {
      if (current === "empty") return;
      if (state.cash < BULLDOZE_COST) {
        playSfx(SFX.error, 0.5);
        showSnackbar("Not enough cash to bulldoze");
        return;
      }
      state.cash -= BULLDOZE_COST;
      // Wide buildings (Garden 1×2) clear ALL their footprint cells.
      const anchor = buildingAnchor(state.grid, x, z);
      if (anchor) {
        for (const cell of footprintCells(current, anchor.x, anchor.z)) {
          if (cell.x >= 0 && cell.x < GRID && cell.z >= 0 && cell.z < GRID) state.grid[cell.z][cell.x] = "empty";
        }
      } else {
        state.grid[z][x] = "empty";
      }
      playSfx(SFX.build, 0.5);
      syncCity();
      showSnackbar(`${buildingById(current).name} demolished`, 1400);
      return;
    }

    if (current !== "empty") {
      // Tap-a-building bubble (UI_PATTERNS.md §3): tapping your own
      // shop/garden/pond/depot opens its sheet instead of erroring.
      // Houses/roads/etc. still explain themselves. Tool must be a build
      // tool here — bulldoze already returned above.
      const sheetFor: Partial<Record<TileKind, "shop" | "pond" | "depot" | "garden">> = {
        shop: "shop",
        pond: "pond",
        depot: "depot",
        garden: "garden",
      };
      const sheet = sheetFor[current];
      if (sheet) {
        if (current === "shop") {
          enterShop();
          return;
        }
        if (current === "garden") {
          enterKitchen();
          return;
        }
        if (current === "pond") {
          enterPond();
          return;
        }
        // The depot opens its sheet; the other businesses open their scenes.
        togglePanel(sheet as "shop" | "pond" | "depot");
        return;
      }
      playSfx(SFX.error, 0.4);
      showSnackbar("Tile occupied — bulldoze it first");
      return;
    }
    if (!isBuildable(z)) {
      playSfx(SFX.error, 0.4);
      showSnackbar("That row is locked all game — build on the front 3 rows (greyed tiles at the back)");
      return;
    }
    const building = BUILDINGS.find((b) => b.id === selected);
    if (!building) return;
    // Wide buildings (Garden 1×2) need every footprint cell free + in
    // bounds — the anchor alone being empty isn't enough.
    if (!canPlace(state.grid, building.id, x, z)) {
      playSfx(SFX.error, 0.4);
      showSnackbar(`${building.name} needs ${building.cells ? `${building.cells.w}×${building.cells.d} cells` : "space"} — the cell behind (and beside) it must be free`);
      return;
    }
    // Placing consumes a bought copy from inventory (paid in pickTool).
    // Without one there is nothing to place — buy it in the Build sheet.
    const owned = state.inventory[selected] ?? 0;
    if (owned <= 0) {
      playSfx(SFX.error, 0.5);
      showSnackbar(`No ${building.name} bought yet — pick ${building.name} ($${building.cost}) in Build first`);
      return;
    }
    state.inventory = { ...state.inventory, [selected]: owned - 1 };
    for (const cell of footprintCells(building.id, x, z)) {
      state.grid[cell.z][cell.x] = building.id;
    }
    // A new Shop opens stocked: +1 apple, +1 lemonade, +1 bread (capped).
    if (building.id === "shop") {
      const starter = starterStock();
      const s = sim.current;
      for (const product of PRODUCTS) {
        s.stock[product.id] = Math.min(MAX_STOCK, s.stock[product.id] + starter[product.id]);
      }
      syncSim();
    }
    playSfx(SFX.build, 0.5);
    syncCity();
    if (building.id === "road") showSnackbar("Road laid. Houses and shops next to roads earn more", 2000);
    else if (building.id === "house") showSnackbar("House built. It needs a road and jobs to thrive", 2000);
    else if (building.id === "shop") showSnackbar("Shop opened with 1 apple, 1 lemonade & 1 bread. Roads boost its income — tap it to step inside", 2000);
    else if (building.id === "park") showSnackbar("Park planted. Nearby homes earn more and feel happier", 2000);
    else if (building.id === "garden") showSnackbar("Garden planted. Tap it to step inside — plant, water and bake in the garden", 2000);
    else if (building.id === "pond") showSnackbar("Pond dug. Tap it to go fishing for cash", 2200);
    else if (building.id === "depot") showSnackbar("Depot raised. During Open Day, type each van's bag code to dispatch it", 2200);
    else if (building.id === "plaza") showSnackbar("Plaza paved. Echo bonuses come in a later slice", 2000);
    else showSnackbar("Factory built. It needs a road to earn", 2000);
  };

  const pickTool = (next: ToolId) => {
    if (pausedRef.current || phaseRef.current !== "day" || viewModeRef.current !== "town") return;
    // Buy-first: picking a building buys copies into inventory (charged
    // now); Bulldoze stays free to select and is charged per demolition.
    // Roads are bought 2 at a time for the same $4 as one — every other
    // building is still one at a time at its listed price.
    if (next !== "bulldoze") {
      const building = BUILDINGS.find((b) => b.id === next);
      if (!building) return;
      const state = city.current;
      const copies = next === "road" ? 2 : 1;
      if (state.cash < building.cost) {
        playSfx(SFX.error, 0.5);
        showSnackbar(`Not enough cash for ${building.name} ($${building.cost})`);
        return;
      }
      state.cash -= building.cost;
      state.inventory = { ...state.inventory, [next]: (state.inventory[next] ?? 0) + copies };
      syncCity();
    }
    setToolBoth(next);
    playSfx(SFX.click, 0.4);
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
      playSfx(SFX.error, 0.5);
      showSnackbar("Not enough cash");
      return;
    }
    if (s.stock[id] + product.packSize > MAX_STOCK) {
      playSfx(SFX.error, 0.5);
      showSnackbar("Stock is full");
      return;
    }
    city.current.cash -= product.packCost;
    s.stock[id] += product.packSize;
    playSfx(SFX.pickUp, 0.5);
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
      playSfx(SFX.error, 0.5);
      showSnackbar("Not enough cash");
      return;
    }
    if (s.stock[id] + 1 > MAX_STOCK) {
      playSfx(SFX.error, 0.5);
      showSnackbar("Stock is full");
      return;
    }
    city.current.cash -= product.unitCost;
    s.stock[id] += 1;
    playSfx(SFX.pickUp, 0.5);
    syncCity();
    syncSim();
  };

  const bumpPrice = (id: ProductId, delta: number) => {
    if (pausedRef.current || phaseRef.current !== "day") return;
    const s = sim.current;
    const next = Math.max(MIN_PRICE, Math.min(MAX_PRICE, s.prices[id] + delta));
    if (next === s.prices[id]) return;
    s.prices[id] = next;
    playSfx(SFX.click, 0.4);
    syncSim();
  };

  const plantPlot = (index: number, crop: CropId) => {
    if (pausedRef.current || phaseRef.current !== "day") return;
    const s = sim.current;
    const plot = s.plots[index];
    if (!plot || plot.crop) return;
    const seed = cropById(crop);
    if (city.current.cash < seed.seedCost) {
      playSfx(SFX.error, 0.5);
      showSnackbar("Not enough cash for seeds");
      return;
    }
    city.current.cash -= seed.seedCost;
    s.plots[index] = { crop, age: 0, watered: false, dry: 0 };
    playSfx(SFX.plant, 0.5);
    syncCity();
    syncSim();
  };

  const waterPlot = (index: number) => {
    if (pausedRef.current || phaseRef.current !== "day") return;
    const s = sim.current;
    const plot = s.plots[index];
    if (!plot?.crop || plot.watered) return;
    s.plots[index] = { ...plot, watered: true };
    playSfx(SFX.water, 0.5);
    syncSim();
  };

  const harvestPlot = (index: number) => {
    if (pausedRef.current || phaseRef.current !== "day") return;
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
    playSfx(SFX.harvest[Math.floor(Math.random() * SFX.harvest.length)], 0.5);
    syncSim();
  };

  // In-scene plot tap (Pizza Garden pattern): empty opens the seed picker,
  // ripe harvests, thirsty waters. The town floating buttons stay as a
  // shortcut; both write to the same sim plots.
  const tapKitchenPlot = (index: number) => {
    if (pausedRef.current || phaseRef.current !== "day") return;
    const plot = sim.current.plots[index];
    if (!plot) return;
    if (!plot.crop) {
      const next = pickingPlotRef.current === index ? null : index;
      pickingPlotRef.current = next;
      setPickingPlot(next);
      if (next !== null) playSfx(SFX.click, 0.4);
      return;
    }
    pickingPlotRef.current = null;
    setPickingPlot(null);
    if (isRipe(plot)) {
      harvestPlot(index);
      return;
    }
    if (plot.watered) {
      playSfx(SFX.click, 0.4);
      showSnackbar("Already watered. It grows tonight", 1200);
      return;
    }
    waterPlot(index);
  };
  const plantKitchenSeed = (index: number, crop: CropId) => {
    plantPlot(index, crop);
    pickingPlotRef.current = null;
    setPickingPlot(null);
  };

  const buyBigOven = () => {
    if (pausedRef.current || phaseRef.current !== "day") return;
    const s = sim.current;
    if (s.ovenSlots >= BIG_OVEN_SLOTS) {
      showSnackbar("Oven already upgraded", 1600);
      return;
    }
    if (city.current.cash < BIG_OVEN_COST) {
      playSfx(SFX.error, 0.5);
      showSnackbar("Not enough cash for the big oven");
      return;
    }
    city.current.cash -= BIG_OVEN_COST;
    s.ovenSlots = BIG_OVEN_SLOTS;
    playSfx(SFX.sale, 0.5);
    syncCity();
    syncSim();
    showSnackbar("Big oven installed — gardens bake twice as fast", 2200);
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
      playSfx(BAD, 0.5);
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
    playSfx(SFX.dispatch, 0.5);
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
      playSfx(SFX.click, 0.4);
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
      playSfx(SFX.sale, 0.6);
      showSnackbar(`${fish.name} on the line! Hold to reel, ease off in surges`, 2400);
      return;
    }
    if (current === "waiting") {
      // Too soon — the fish spooks and you recast.
      pondFish.current = null;
      pondBobberPos.current = { ...EMPTY_BOBBER };
      pondSetPhase("idle");
      playSfx(SFX.error, 0.5);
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
    // The fishing scene uses the same pond-local coordinates as the standalone game.
    pondCastFrom.current = { x: 0.2, z: 4.2 };
    pondCastTo.current = { x: cast.x, z: -cast.distance };
    pondBobberPos.current = { ...pondCastFrom.current, visible: true };
    pondCastTimer.current = 0;
    pondSetPhase("casting");
    playSfx(SFX.castSnap, 0.5);
  };

  const pondFinishFight = (result: "landed" | "snapped") => {
    const fight = pondFight.current;
    const fish = fight?.fish ?? pondFish.current;
    pondFight.current = null;
    pondFish.current = result === "landed" ? fish : null;
    pondBobberPos.current = { ...EMPTY_BOBBER };
    if (result === "snapped" || !fish) {
      pondSetPhase("idle");
      playSfx(SFX.error, 0.6);
      showSnackbar(fish ? `Line snapped! The ${fish.name} got away` : "Line snapped!", 2200);
      return;
    }
    const worth = fishWorth(fish, fight?.tension ?? 0);
    dayFish.current += worth;
    dayFishCount.current += 1;
    syncDay();
    sim.current.rep = clampKitchenRep(sim.current.rep + 1);
    pondCatchTimer.current = CATCH_HOLD;
    pondSetPhase("caught");
    playSfx(SFX.coins, 0.7);
    if (fish.id === ("golden" as FishId)) playSfx(SFX.cheer, 0.7);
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
    if (current === "casting") {
      pondCastTimer.current += dt;
      const progress = Math.min(1, pondCastTimer.current / POND_CAST_TIME);
      const eased = 1 - (1 - progress) * (1 - progress);
      pondBobberPos.current = {
        x: pondCastFrom.current.x + (pondCastTo.current.x - pondCastFrom.current.x) * eased,
        z: pondCastFrom.current.z + (pondCastTo.current.z - pondCastFrom.current.z) * eased,
        visible: true,
      };
      if (progress >= 1) {
        pondBiteTimer.current = randomBiteDelay();
        pondSetPhase("waiting");
        playSfx(SFX.castSnap, 0.5);
        showSnackbar(`Landed in the ${ZONE_LABELS[zoneForPower(pondPower.current)]}. Wait for a bite…`, 2200);
      } else {
        syncPond();
      }
      return;
    }
    if (current === "waiting") {
      pondBiteTimer.current -= dt;
      if (pondBiteTimer.current <= 0) {
        pondNibbleTimer.current = NIBBLE_WINDOW;
        pondSetPhase("nibble");
        playSfx(SFX.pass, 0.5);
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
      if (pondCatchTimer.current <= 0) {
        pondFish.current = null;
        pondSetPhase("idle");
      }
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
            bargain: 0,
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

    // Diners (Pizza Garden pattern) — gradual pacing like shoppers: early
    // days space diners far apart (dayPace) and active diners are capped by
    // town size (houses = residents who dine), so a brand-new kitchen draws
    // a trickle, not a flood. Spawn-delayed at the cap, not dropped.
    if (gardenCount > 0) {
      kitchenTimer.current -= dt;
      if (kitchenTimer.current <= 0) {
        const cap = maxActiveDiners(state.population, gardenCount, state.day);
        if (diners.current.length < cap) {
          kitchenTimer.current = kitchenSpawnGap(s.rep, state.day) / Math.max(1, gardenCount);
          diners.current.push({
            id: nextShopperId.current++,
            color: pickShopperColor(nextShopperId.current),
            order: randomOrder(),
            patience: dinerPatience(state.day),
            x: SHOP_ENTER[0],
            z: SHOP_ENTER[1],
            facing: 0,
            checked: false,
            served: false,
            leaving: false,
            path: [SHOP_DOORWAY],
          });
          syncKitchenScene();
        } else {
          // At cap: wait a short beat, then re-check (start-of-day pacing).
          kitchenTimer.current = kitchenSpawnGap(s.rep, state.day) * 0.8;
        }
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
        syncDay();
        playSfx(BAD, 0.4);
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

    // Diners queue like shoppers (Pizza Garden pattern): patience ticks
    // unless served, walk-outs leave through the exit path. The town sheet
    // serves the same diners, so this runs in both views.
    for (const diner of diners.current) {
      if (diner.leaving || diner.served) continue;
      diner.patience -= dt;
      if (diner.patience <= 0) {
        s.rep = clampKitchenRep(s.rep - 1);
        dayLost.current += 1;
        syncDay();
        playSfx(BAD, 0.4);
        diner.leaving = true;
        diner.path = [[SHOP_EXIT_X, diner.z], ...SHOP_EXIT_PATH];
        syncKitchenScene();
      }
    }
    diners.current = diners.current.filter((c) => !c.leaving || c.path.length > 0);
    syncKitchenScene();

    // Bake orders in flight (the chef errand in the kitchen scene and the
    // town-sheet shortcut share this queue — see runChef/runOven below).
    for (const order of orders.current) {
      if (order.stage === "bake") {
        order.bake -= dt;
        if (order.bake <= 0) {
          order.stage = "ready";
          playSfx(SFX.dispatch, 0.5);
          syncOvenView();
        }
      }
    }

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
          syncDay();
          continue;
        }
        if (stepVan(van, door.x, door.z, dt)) {
          van.state = "done";
          dayDeliveries.current += van.pay;
          daySold.current += 1;
          syncDay();
          s.rep = clampKitchenRep(s.rep + 1);
          playSfx(SFX.coins, 0.4);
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
    playSfx(SFX.pickUp, 0.5);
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
    const price = Math.min(s.prices[task.id], shopper.pay);
    daySold.current += 1;
    dayEarned.current += price;
    syncDay();
    s.rep = clampKitchenRep(s.rep + 1);
    shopper.served = true;
    shopper.leaving = true;
    shopper.path = [[SHOP_EXIT_X, shopper.z], ...SHOP_EXIT_PATH];
    shopper.mpath = [shopperMapStart(city.current.grid, shopper.id)];
    playSfx(SFX.sale, 0.5);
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
      playSfx(SFX.error, 0.3);
      showSnackbar("Hands full. One customer at a time", 1200);
      return;
    }
    const front = shopFront();
    if (!front || front !== shopper || !front.checked) {
      playSfx(SFX.error, 0.3);
      showSnackbar("No one at the counter yet", 1200);
      return;
    }
    // Crate tapped (serveShopper is called with the crate's product):
    // handOver still checks the till below before the keeper moves.
    const product = productById(shopper.want);
    if (s.stock[shopper.want] <= 0) {
      playSfx(SFX.error, 0.5);
      showSnackbar(`Out of ${product.name}`, 1600);
      return;
    }
    if (s.prices[shopper.want] > shopper.pay) {
      // Tap-to-serve on a pricey item: open (or keep) the bargain window
      // instead of just blocking — stepShopScene ticks it down and makes
      // them leave only if the price is still too high when it closes.
      if (shopper.bargain <= 0) shopper.bargain = BARGAIN_SECONDS;
      playSfx(SFX.pass, 0.5);
      showSnackbar(`Too pricey — ${product.name} is ${s.prices[shopper.want]}. Lower it within ${Math.max(1, Math.ceil(shopper.bargain))}s or they leave`, 1800);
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
      playSfx(SFX.error, 0.3);
      showSnackbar("Hands full. One customer at a time", 1200);
      return;
    }
    const front = shopFront();
    if (!front || !front.checked) {
      playSfx(SFX.error, 0.3);
      showSnackbar("No one at the counter yet", 1200);
      return;
    }
    if (front.want !== id) {
      playSfx(SFX.error, 0.5);
      front.patience -= 2;
      s.rep = clampKitchenRep(s.rep - 1);
      syncSim();
      showSnackbar(`They want ${productById(front.want).name}`, 1200);
      return;
    }
    if (s.stock[id] <= 0) {
      playSfx(SFX.error, 0.5);
      showSnackbar(`Out of ${product.name}`, 1200);
      return;
    }
    shopErrand.current = { id, shopperId: front.id, picked: false };
  };

  // ----- Kitchen serving (Pizza Garden pattern) -----
  // Toppings promised to orders the chef has not picked up yet ("wait" stage).
  const freePantry = () => {
    const pantry = { ...sim.current.pantry };
    orders.current.forEach((order) => {
      if (order.stage !== "wait") return;
      pizzaById(order.pizza).needs.forEach((id) => {
        pantry[id] -= 1;
      });
    });
    return pantry;
  };
  const kitchenInOven = (order: Order) => order.stage === "bake" || order.stage === "ready";
  const kitchenFreeSlot = () => {
    const used = orders.current.filter(kitchenInOven).map((o) => o.slot);
    for (let slot = 0; slot < sim.current.ovenSlots; slot += 1) {
      if (!used.includes(slot)) return slot;
    }
    return 0;
  };
  const kitchenLeave = (diner: Diner, repChange: number) => {
    diner.leaving = true;
    diner.path = [[SHOP_EXIT_X, diner.z], ...SHOP_EXIT_PATH];
    sim.current.rep = clampKitchenRep(sim.current.rep + repChange);
  };
  // Menu tap (kitchen scene): the next diner without an order gets a "wait"
  // ticket — toppings are reserved now, the chef fetches them when free.
  const servePizza = (id: PizzaId) => {
    if (pausedRef.current || phaseRef.current !== "day") return;
    const s = sim.current;
    const pizza = pizzaById(id);
    if (orders.current.length >= s.ovenSlots) {
      playSfx(SFX.error, 0.4);
      showSnackbar("The chef is busy. One pizza at a time", 1200);
      return;
    }
    const line = diners.current.filter((c) => !c.leaving);
    const index = line.findIndex((c) => !c.served);
    if (index < 0) {
      playSfx(SFX.error, 0.4);
      showSnackbar("No one at the counter yet", 1200);
      return;
    }
    const next = line[index];
    if (index === 0 && !next.checked) {
      playSfx(SFX.error, 0.4);
      showSnackbar("No one at the counter yet", 1200);
      return;
    }
    if (index > 0 && next.path.length > 0) {
      playSfx(SFX.error, 0.4);
      showSnackbar("No one at the counter yet", 1200);
      return;
    }
    if (next.order !== id) {
      playSfx(SFX.error, 0.5);
      next.patience -= 2;
      s.rep = clampKitchenRep(s.rep - 1);
      syncSim();
      showSnackbar(`They want ${pizzaById(next.order).name}`, 1200);
      return;
    }
    const missing = missingTopping(pizza, freePantry());
    if (missing) {
      playSfx(SFX.error, 0.5);
      showSnackbar(`Out of ${cropById(missing).name}`, 1200);
      return;
    }
    next.served = true;
    playSfx(SFX.pickUp, 0.5);
    orders.current.push({ pizza: id, dinerId: next.id, stage: "wait", bake: 0, slot: 0 });
    syncKitchenScene();
  };
  // Town-board shortcut (Customers sheet): tap a diner to start baking now.
  const serveDiner = (dinerId: number) => {
    if (pausedRef.current || phaseRef.current !== "day") return;
    const s = sim.current;
    const diner = diners.current.find((c) => c.id === dinerId);
    if (!diner || diner.served || diner.leaving) return;
    const pizza = pizzaById(diner.order);
    const missing = missingTopping(pizza, freePantry());
    if (missing) {
      playSfx(SFX.error, 0.5);
      showSnackbar(`No ${missing} in the pantry`, 1800);
      return;
    }
    const busySlots = new Set(orders.current.filter(kitchenInOven).map((o) => o.slot));
    let slot = -1;
    for (let i = 0; i < s.ovenSlots; i += 1) {
      if (!busySlots.has(i)) {
        slot = i;
        break;
      }
    }
    if (slot < 0) {
      playSfx(SFX.error, 0.5);
      showSnackbar("Oven is busy", 1600);
      return;
    }
    for (const need of pizza.needs) s.pantry[need] -= 1;
    diner.served = true;
    diner.leaving = true;
    diner.path = [[SHOP_EXIT_X, diner.z], ...SHOP_EXIT_PATH];
    orders.current.push({ pizza: diner.order, dinerId, stage: "bake", bake: BAKE_SECONDS, slot });
    playSfx(SFX.oven, 0.5);
    syncSim();
    syncOvenView();
    syncKitchenScene();
    showSnackbar(`Baking ${pizza.name}…`, 1400);
  };
  // Hand-over lands the sale (chef errand in-scene; claimOrder calls this
  // for ready pizzas from the town sheet).
  const kitchenHandOver = (order: Order) => {
    orders.current = orders.current.filter((o) => o !== order);
    setChefCarrying(null);
    const pizza = pizzaById(order.pizza);
    const diner = diners.current.find((c) => c.id === order.dinerId && !c.leaving);
    if (!diner) {
      return;
    }
    const tip = tipFor(diner.patience);
    dayKitchen.current += pizza.price + tip;
    syncDay();
    kitchenLeave(diner, 2);
    playSfx(SFX.pizzaSale, 0.5);
    showSnackbar(`Served ${pizza.name} +$${pizza.price}${tip ? ` · $${tip} tip` : ""}`, 1400);
    syncSim();
    syncKitchenScene();
    syncOvenView();
  };
  const claimOrder = (dinerId: number) => {
    if (pausedRef.current || phaseRef.current !== "day") return;
    const s = sim.current;
    const order = orders.current.find((o) => o.dinerId === dinerId);
    if (!order || order.stage !== "ready") return;
    const diner = diners.current.find((c) => c.id === dinerId);
    if (!diner) {
      orders.current = orders.current.filter((o) => o !== order);
      syncOvenView();
      return;
    }
    const pizza = pizzaById(order.pizza);
    const tip = tipFor(diner.patience);
    dayKitchen.current += pizza.price + tip;
    syncDay();
    s.rep = clampKitchenRep(s.rep + 1);
    diner.leaving = true;
    diner.path = [[SHOP_EXIT_X, diner.z], ...SHOP_EXIT_PATH];
    playSfx(SFX.pizzaSale, 0.5);
    syncSim();
    orders.current = orders.current.filter((o) => o !== order);
    syncOvenView();
    syncKitchenScene();
    showSnackbar(`Served ${pizza.name} +$${pizza.price}${tip ? ` · $${tip} tip` : ""}`, 1600);
  };
  const fillOvenBar = (bar: Mesh, bakeLeft: number) => {
    const done = Math.min(1, Math.max(0.02, 1 - bakeLeft / BAKE_SECONDS));
    bar.scale.x = done;
    bar.position.x = -(1 - done) * KITCHEN_OVEN_BAR * 0.5;
  };
  // Pizzas bake on their own — the chef preps the next one meanwhile.
  const runKitchenOven = (dt: number) => {
    orders.current.forEach((order) => {
      if (order.stage !== "bake") return;
      order.bake -= dt;
      const bar = ovenBarsRef.current.get(order.slot);
      if (bar) fillOvenBar(bar, order.bake);
      if (order.bake > 0) return;
      order.stage = "ready";
      playSfx(SFX.dispatch, 0.7);
      syncOvenView();
    });
  };
  const stepChefTo = (x: number, z: number, face: number, dt: number) => {
    const walker = chef.current;
    const dx = x - walker.x;
    const dz = z - walker.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.01) {
      walker.facing = face;
      return true;
    }
    const step = Math.min(dist, SHOP_KEEPER_SPEED * dt);
    walker.x += (dx / dist) * step;
    walker.z += (dz / dist) * step;
    walker.facing = Math.atan2(dx, dz);
    return dist - step < 0.01;
  };
  // The chef goes through the back gate when switching between kitchen and garden.
  const kitchenRouteStep = (target: [number, number]): [number, number] => {
    const walker = chef.current;
    const inGarden = walker.z > KITCHEN_BACK_WALL_Z;
    if (inGarden === (target[1] > KITCHEN_BACK_WALL_Z)) return target;
    const [near, far] = inGarden ? [KITCHEN_GATE_OUT, KITCHEN_GATE_IN] : [KITCHEN_GATE_IN, KITCHEN_GATE_OUT];
    return Math.abs(walker.x - near[0]) > 0.02 ? near : far;
  };
  const moveChefTo = (target: [number, number], face: number, dt: number) => {
    const step = kitchenRouteStep(target);
    if (step !== target) {
      stepChefTo(step[0], step[1], chef.current.facing, dt);
      return false;
    }
    return stepChefTo(target[0], target[1], face, dt);
  };
  // Priority: finish what the chef holds, take out ready pizzas, prep
  // waiting orders, then watch the oven / garden spot.
  const runChef = (dt: number) => {
    const list = orders.current;
    const held = list.find((o) => o.stage === "carry" || o.stage === "deliver");

    if (held?.stage === "carry") {
      if (!moveChefTo(KITCHEN_OVEN_SPOT, FACE_BACK, dt)) return;
      held.stage = "bake";
      held.bake = BAKE_SECONDS;
      held.slot = kitchenFreeSlot();
      playSfx(SFX.oven, 0.7);
      setChefCarrying(null);
      syncOvenView();
      return;
    }
    if (held) {
      if (!moveChefTo([SHOP_QUEUE[0][0], KITCHEN_LANE], FACE_FRONT, dt)) return;
      kitchenHandOver(held);
      return;
    }
    const ready = list.find((o) => o.stage === "ready");
    if (ready) {
      if (!moveChefTo(KITCHEN_OVEN_SPOT, FACE_BACK, dt)) return;
      ready.stage = "deliver";
      setChefCarrying({ kind: "pizza", pizza: ready.pizza });
      syncOvenView();
      return;
    }
    const waiting = list.find((o) => o.stage === "wait");
    if (waiting) {
      if (!moveChefTo(KITCHEN_PANTRY_SPOT, FACE_BACK, dt)) return;
      const pizza = pizzaById(waiting.pizza);
      pizza.needs.forEach((id) => {
        sim.current.pantry[id] -= 1;
      });
      waiting.stage = "carry";
      playSfx(SFX.pickUp, 0.6);
      setChefCarrying({ kind: "toppings", colors: pizza.needs.map((id) => cropById(id).color) });
      syncSim();
      return;
    }
    if (list.length) {
      moveChefTo(KITCHEN_OVEN_SPOT, FACE_BACK, dt);
      return;
    }
    const spot = pickingPlotRef.current !== null ? KITCHEN_PLOT_SPOTS[pickingPlotRef.current] : null;
    if (spot) moveChefTo([spot[0], spot[1] - 0.85], FACE_BACK, dt);
    else moveChefTo(KITCHEN_CHEF_HOME, FACE_FRONT, dt);
  };
  const walkDiner = (diner: Diner, x: number, z: number, dt: number) => {
    const dx = x - diner.x;
    const dz = z - diner.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.01) {
      if (!diner.leaving) diner.facing = 0;
      return true;
    }
    const step = Math.min(dist, SHOP_WALK_SPEED * dt);
    diner.x += (dx / dist) * step;
    diner.z += (dz / dist) * step;
    diner.facing = Math.atan2(dx, dz);
    return dist - step < 0.01;
  };
  // Diners through the kitchen queue (Pizza Garden pattern): walk in, wait
  // at the counter, check the pantry at the front, leave when served/gone.
  const stepKitchenScene = (dt: number) => {
    const line = diners.current.filter((c) => !c.leaving);
    line.forEach((diner, index) => {
      const entering = diner.path.length > 0;
      const queueSpot = SHOP_QUEUE[Math.min(index, SHOP_QUEUE.length - 1)];
      const [spotX, spotZ] = entering ? diner.path[0] : queueSpot;
      const reached = walkDiner(diner, spotX, spotZ, dt);
      if (reached && entering) diner.path.shift();
      const arrived = reached && !entering;
      if (index !== 0 || !arrived || diner.checked) return;
      diner.checked = true;
      if (diner.served) return;
      const missing = missingTopping(pizzaById(diner.order), freePantry());
      if (!missing) return;
      kitchenLeave(diner, -3);
      dayLost.current += 1;
      syncDay();
      playSfx(BAD, 0.5);
      showSnackbar(`No ${cropById(missing).name} for a ${pizzaById(diner.order).name}. They left`, 1600);
      syncKitchenScene();
    });
    diners.current.forEach((diner) => {
      if (!diner.leaving || !diner.path.length) return;
      const [x, z] = diner.path[0];
      if (walkDiner(diner, x, z, dt)) diner.path.shift();
    });
    const before = diners.current.length;
    diners.current = diners.current.filter((c) => !c.leaving || c.path.length > 0);
    if (viewModeRef.current === "kitchen" && diners.current.length !== before) syncKitchenScene();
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
      if (index !== 0 || !arrived) return;
      // A bargaining shopper stays at the counter and is re-checked every
      // frame: tick the window down, and once it closes check the price
      // again — still too high and they walk out (same penalties as the
      // out-of-stock walk-out below); haggled down in time and the bargain
      // clears so they can be served.
      if (shopper.bargain > 0) {
        shopper.bargain -= dt;
        if (shopper.bargain > 0) {
          // Window still open: haggled down in time clears the bargain,
          // otherwise keep waiting at the counter.
          if (s.prices[shopper.want] <= shopper.pay) shopper.bargain = 0;
          else return;
        } else {
          // Window closed — final price check on this same frame.
          shopper.bargain = 0;
          if (s.prices[shopper.want] > shopper.pay) {
            const product = productById(shopper.want);
            shopper.leaving = true;
            shopper.path = [[SHOP_EXIT_X, shopper.z], ...SHOP_EXIT_PATH];
            shopper.mpath = [shopperMapStart(city.current.grid, shopper.id)];
            s.rep = clampKitchenRep(s.rep - 3);
            dayLost.current += 1;
            syncDay();
            playSfx(BAD, 0.5);
            showSnackbar(`Too pricey — ${product.name} is ${s.prices[shopper.want]}. They left`, 1400);
            return;
          }
          shopper.checked = false;
        }
      }
      if (shopper.checked) return;
      shopper.checked = true;
      const product = productById(shopper.want);
      if (s.stock[shopper.want] <= 0) {
        shopper.leaving = true;
        shopper.path = [[SHOP_EXIT_X, shopper.z], ...SHOP_EXIT_PATH];
        shopper.mpath = [shopperMapStart(city.current.grid, shopper.id)];
        s.rep = clampKitchenRep(s.rep - 3);
        dayLost.current += 1;
        syncDay();
        playSfx(BAD, 0.5);
        showSnackbar(`Out of ${product.name}. They left`, 1400);
        return;
      }
      if (s.prices[shopper.want] > shopper.pay) {
        // Too pricey: open the bargain window instead of leaving at once.
        shopper.bargain = BARGAIN_SECONDS;
        playSfx(SFX.pass, 0.5);
        showSnackbar(`Too pricey — ${product.name} is ${s.prices[shopper.want]}. Lower it within ${BARGAIN_SECONDS}s or they leave`, 2000);
      }
    });
    shoppers.current.forEach((shopper) => {
      if (!shopper.leaving || !shopper.path.length) return;
      const [x, z] = shopper.path[0];
      if (walkShopper(shopper, x, z, dt)) shopper.path.shift();
    });
    const before = shoppers.current.length;
    const bargainBefore = shoppers.current.find((c) => c.bargain > 0)?.bargain ?? 0;
    // A shopper is gone only when BOTH bodies finished (scene exit + map walk home).
    shoppers.current = shoppers.current.filter((c) => !c.leaving || c.path.length > 0 || c.mpath.length > 0);
    // Keep the in-scene bubble + sheet countdown in step with the bargain
    // timer while the window is open (cheap: only while someone bargains).
    const bargaining = shoppers.current.some((c) => c.bargain > 0);
    if (bargaining && shoppers.current.length === before) syncShopScene();
    else if (viewModeRef.current === "shop" && (shoppers.current.length !== before || bargainBefore > 0)) syncShopScene();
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
      // The PC clock is the day: 6 in-game minutes per real second.
      dayClock.current += dt * DAY_MINUTES_PER_SECOND;
      const minute = Math.floor(dayClock.current);
      if (minute !== dayShownMinute.current) {
        dayShownMinute.current = minute;
        // Keep the "Sold today" readout fresh even on quiet minutes.
        syncDay();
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
            sfxEnabled: sfxEnabledRef.current,
          } satisfies Save,
        });
      }
      if (dayClock.current >= DAY_MINUTES) {
        dayClock.current = DAY_MINUTES;
        stepShopScene(dt);
        stepKitchenScene(dt);
        closeDay();
      } else {
        if (businessSeededDay.current !== city.current.day) {
          businessSeededDay.current = city.current.day;
          startBusinessDay();
        }
        stepDay(dt);
        stepShopScene(dt);
        stepKitchenScene(dt);
        // The keeper + chef errands run in BOTH views: town sheets start
        // errands (serveShopper/serveDiner), and gating them to their scenes
        // left orders stuck ("Hands full" / oven busy) until you entered.
        runShopKeeper(dt);
        runKitchenOven(dt);
        runChef(dt);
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
    // Kitchen bodies follow their diners + chef (only mounted in kitchen view).
    diners.current.forEach((diner) => {
      const body = kitchenBodies.current.get(diner.id);
      if (body) {
        body.position.set(diner.x, 0, diner.z);
        body.rotation.y = diner.facing;
      }
      const bar = kitchenBars.current.get(diner.id);
      if (bar) bar.scale.x = Math.max(0.02, diner.patience / KITCHEN_PAT);
    });
    const chefGroup = chefBody.current;
    if (chefGroup) {
      chefGroup.position.set(chef.current.x, 0, chef.current.z);
      chefGroup.rotation.y = chef.current.facing;
    }
  });

  // Fishing input (Fishing pattern): Space/Enter press + hold-to-reel, plus the
  // in-scene controls. Early returns keep this from firing outside the pond.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (event.code === "Space" || event.code === "Enter") {
        if (phaseRef.current !== "day" || viewModeRef.current !== "pond" || pausedRef.current) return;
        const target = event.target as HTMLElement | null;
        if (target?.closest("input, textarea, select, button, [contenteditable='true']")) return;
        event.preventDefault();
        if (pondPhase.current === "charging") return;
        pondHoldingKey.current = true;
        pondReeling.current = pondHoldingPointer.current || pondHoldingKey.current;
        pondPress();
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space" || event.code === "Enter") {
        const wasHolding = pondHoldingKey.current;
        pondHoldingKey.current = false;
        pondReeling.current = pondHoldingPointer.current || pondHoldingKey.current;
        if (wasHolding && viewModeRef.current === "pond") pondRelease();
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
    const saveRaw = loadCity();
    // Settings: restore the SFX choice even before a town exists (old saves
    // without the flag default to ON). Applied to both state and ref so the
    // frame loop's gated player is correct from the first sound.
    const rawRecord = readGameRecord<Save>(GAME_ID);
    const sfxPref = rawRecord?.save?.sfxEnabled ?? true;
    sfxEnabledRef.current = sfxPref;
    setSfxEnabled(sfxPref);
    // Menu screen: park any saved town behind Continue instead of
    // auto-resuming — the player lands on the menu first.
    if (!saveRaw) return;
    setSavedRun(saveRaw);
    setPickedMode(saveRaw.city.mode);
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */

  useEffect(() => {
    if (phase === "over") {
      writeGameRecord(GAME_ID, { save: null, progress: view.day, best: bests.week ?? 0 });
      return;
    }
    if (phase !== "day") return;
    writeGameRecord(GAME_ID, {
      save: { city: view, sim: simView, tool, bests, dayMinutes: dayShownMinute.current, sfxEnabled } satisfies Save,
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

    if (phase === "closing" && recapView) {
      // Night recap card (DOM, replaces the old 3D Text billboard that
      // overlapped the top bar): backdrop + centred card, rows reveal one
      // by one (recapView.shown, driven by runRecap's timer + acts), then
      // the final cash line and a "Start Day N" button once revealed.
      // finishDay/advanceMorning run on that tap (dismissRecap).
      const nextDayLabel = recapView.bankrupt ? "See result" : `Start Day ${recapView.day + 1} ▶`;
      setHud(
        <div className={styles.recapBackdrop}>
          <div className={styles.recapCard} role="dialog" aria-label={`Night ${recapView.day} recap`}>
            <div className={styles.recapTitle}>🌙 Night {recapView.day} — the town settles</div>
            <div className={styles.recapRows}>
              {recapView.rows.slice(0, recapView.shown).map((row, index) => (
                <div key={index} className={styles.recapRow}>
                  <span className={styles.recapLabel}>{row.label}</span>
                  <span
                    className={[
                      styles.recapValue,
                      row.tone === "good" ? styles.recapGood : "",
                      row.tone === "bad" ? styles.recapBad : "",
                    ].join(" ")}
                  >
                    {row.value}
                  </span>
                </div>
              ))}
            </div>
            {recapView.revealed ? (
              <>
                <div className={[styles.recapFinal, recapView.bankrupt ? styles.recapBad : styles.recapGood].join(" ")}>
                  {recapView.finalText}
                </div>
                <button className={styles.recapButton} type="button" onClick={dismissRecap}>
                  {nextDayLabel}
                </button>
              </>
            ) : (
              <div className={styles.recapWaiting}>Counting up…</div>
            )}
          </div>
        </div>,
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
          savedRun={savedRun}
          sfxEnabled={sfxEnabled}
          onPick={(mode) => {
            setPickedMode(mode);
            playSfx(SFX.click, 0.5);
          }}
          onPlay={() => startGame(pickedMode)}
          onContinue={() => continueGame()}
          onSetSfx={(next) => setSfx(next)}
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
          : viewMode === "kitchen"
            ? "In the garden — bake & tend the plots"
            : viewMode === "pond"
              ? "At the pond — fish for cash"
              : "Daytime — build & serve (07:00–19:00)"
        : "Night";

    // Essentials (Road/House/Shop) get a labelled chip — name + price — so
    // the first build reads at a glance. Extras (and Bulldoze) stay compact
    // icon+price chips on the More buildings tab; their names live in
    // aria-label/title and the ? help modal's table.
    const renderTool = (entry: (typeof TOOLS)[number], labelled = false) => {
      const selected = tool === entry.id;
      const isDanger = entry.id === "bulldoze";
      const afford = view.cash >= entry.cost;
      // Bought-but-unplaced count (bulldoze is never bought, stays unbadged).
      const owned = view.inventory[entry.id] ?? 0;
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
          aria-label={`${entry.name}${"cells" in entry && entry.cells ? `, ${entry.cells.w}×${entry.cells.d} cells` : ""}${owned > 0 ? `, ${owned} owned` : ""}`}
          title={"cells" in entry && entry.cells ? `${entry.name} — takes ${entry.cells.w}×${entry.cells.d} cells` : entry.name}
          onClick={() => pickTool(entry.id)}
        >
          <span className={styles.toolIcon} aria-hidden="true">
            {entry.icon}
          </span>{" "}
          {labelled ? <span className={styles.toolName}>{entry.name}</span> : null} ${entry.cost}
          {owned > 0 ? <span className={styles.toolOwned}>×{owned}</span> : null}
        </button>
      );
    };

    // One obvious next step. Early returns keep this readable as the day logic.
    const nextStepFor = () => {
      if (phase === "day" && viewMode === "pond") {
        return {
          title: "At the pond",
          text: "Charge and release your cast, set the hook when the bobber bites, then hold to reel and ease off during surges. Catches earn cash for town.",
        };
      }
      if (phase === "day" && viewMode === "shop") {
        return {
          title: "In the shop",
          text: "Tap the crate the front customer wants (the one with their name) and the keeper fetches it. Buy packs and set prices right on the counter. Back to town when you're done.",
        };
      }
      if (phase === "day" && viewMode === "kitchen") {
        return {
          title: "In the garden",
          text: "Tap the menu pizza the front diner wants — the chef grabs toppings, bakes, and serves. Tap a garden plot (🥕 GARDEN) to plant, water and harvest. Back to town when you're done.",
        };
      }
      if (phase !== "day") {
        return { title: "Night", text: "The town settles — rent and bills are added up in the recap." };
      }
      if (roadCount === 0) {
        return {
          title: "Start here",
          text: "Tap Road ($4) in Build to buy one, then tap a front-row tile to place it — the emoji on your cursor means you have one ready. Houses and Shops touching a road earn at night.",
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
          text: "Build a Shop ($20) touching a road. It opens with 1 apple, 1 lemonade & 1 bread — tap the Shop tile to step inside and serve.",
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
          text: `${ripeCount} crop${ripeCount === 1 ? "" : "s"} ready — Harvest into the pantry (floating buttons over the board, or step into the Garden and tap the plot).`,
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
          text: "Step into the Garden (🍕 Enter garden below), tap an empty plot, then pick a seed. Remember to water after planting.",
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
              (shopCount > 0 ? "shop" : depotCount > 0 ? "depot" : "build")))
        : panel;
    // Customers only exists once a business does: before the first
    // Shop/Garden/Pond/Depot is placed there is nobody to serve, so the
    // "tap to serve" sheet (and its fallback below) must stay hidden.
    // A remembered "customers" desiredPanel reopens it next morning only
    // when a business exists (hasBusiness gate on the fallback).
    const activeSheet: typeof panel =
      phase === "day"
        ? morningPanel ?? (hasBusiness ? "customers" : null)
        : null;
    const customerBadge =
      phase === "day"
        ? shoppers.current.length + diners.current.length + orders.current.length
        : 0;
    const shopBadge =
      shopCount > 0 && stockTotal === 0 && phase === "day" && viewMode === "town" ? "!" : null;
    const kitchenBadge =
      gardenCount > 0 && (ripeCount + thirstyCount) > 0 ? `${ripeCount + thirstyCount}` : null;
    const depotBadge = waitingBag ? "!" : null;
    const pondBadge =
      pondCount > 0 && pondView?.phase === "nibble" ? "!" : null;

    const renderDockTab = (
      id: "build" | "shop" | "depot" | "pond" | "customers",
      label: string,
      badge: string | number | null,
      badgeWarn = false,
    ) => {
      const active = activeSheet === id;
      const main = id === "build";
      return (
        <button
          key={id}
          className={[styles.dockTab, active ? styles.dockTabActive : "", main ? styles.dockTabMain : ""].join(" ")}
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
        {/* Cursor badge: the selected tool's emoji follows the mouse
            (offset so it doesn't cover the tile under the pointer) — but
            only while you actually hold a bought copy to place. No copy
            owned (or Bulldoze selected) = no badge. Town view only. */}
        {phase === "day" && viewMode === "town" && cursorPos && (view.inventory[tool] ?? 0) > 0 ? (
          <div
            className={styles.cursorBadge}
            style={{ left: cursorPos.x + 14, top: cursorPos.y + 14 }}
            aria-hidden="true"
          >
            {TOOLS.find((entry) => entry.id === tool)?.icon}
            <span className={styles.cursorBadgeCount}>×{view.inventory[tool]}</span>
          </div>
        ) : null}
        <div className={styles.topBar}>
          {/* Left column: day pill with the stats strip nested directly
              under it, so the strip always sits below the pill at its real
              height and width (no flex-basis row that can drift beside the
              goal card at other widths). */}
          <div className={styles.leftColumn}>
          <div
            className={[styles.dayPill, dayOpen ? styles.dayPillOpen : styles.dayPillCompact].join(" ")}
            role="button"
            tabIndex={0}
            aria-expanded={dayOpen}
            aria-label={dayOpen ? "Collapse day details" : "Expand day details: cash, sales, score"}
            onClick={() => setDayOpen((open) => !open)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                setDayOpen((open) => !open);
              }
            }}
          >
            <div className={styles.dayLabel}>
              {dayLabel} · {modeLabel} <span className={styles.dayToggle}>{dayOpen ? "▲" : "▼"}</span>
            </div>
            <div className={styles.phaseLabel}>{phaseName}</div>
            {phase === "day" ? (
              <div className={styles.clockLabel}>
                🕖 {clockLabel()} — ends 19:00 <span className={styles.dayToggle}>{dayOpen ? "▲" : "▼"}</span>
              </div>
            ) : null}
            {/* Mobile compact readout (top-left mini bar): cash + clock on
                one line. Hidden on desktop, where the full pill + stats
                strip already show these numbers (pop/happy/rep live in the
                stats line below, so no duplication here). */}
            <span className={styles.dayStatsLine}>
              ${toScore(view.cash)} cash · 🕖 {clockLabel()}
            </span>
            {phase === "day" && viewMode === "shop" ? (
              <div className={styles.shopBanner}>🛒 You're in the shop — town keeps running</div>
            ) : null}
            {phase === "day" && viewMode === "kitchen" ? (
              <div className={styles.shopBanner}>🍕 You're in the garden — town keeps running</div>
            ) : null}
            {phase === "day" && viewMode === "pond" ? (
              <div className={styles.shopBanner}>🎣 You&apos;re at the pond — town keeps running</div>
            ) : null}
            <div className={styles.cashLabel}>${toScore(view.cash)} cash</div>
            <div className={styles.dayExtra}>
            {phase === "day" ? (
              <div className={styles.soldToday}>
                Sold today ${toScore(dayView.earned)} · {dayView.sold} items
                {dayView.kitchen > 0 ? ` · garden $${toScore(dayView.kitchen)}` : null}
                {dayView.deliveries > 0 ? ` · vans $${toScore(dayView.deliveries)}` : null}
                {dayView.fish > 0 ? ` · pond $${toScore(dayView.fish)} (${dayView.fishCount})` : null}
                {dayView.lost > 0 ? ` · ${dayView.lost} walked out` : null}
              </div>
            ) : null}
            {/* Shop stock visible in town view (crates inside the shop show
                it too): a new Shop opens with 1 apple / 1 lemonade / 1 bread. */}
            {phase === "day" && shopCount > 0 ? (
              <div className={styles.stockLine}>
                🍎×{simView.stock.apples} 🍋×{simView.stock.lemonade} 🍞×{simView.stock.bread}
                {simView.stock.candy > 0 ? ` 🍬×${simView.stock.candy}` : null}
                {simView.stock.milk > 0 ? ` 🥛×${simView.stock.milk}` : null}
                {simView.stock.soap > 0 ? ` 🧼×${simView.stock.soap}` : null}
              </div>
            ) : null}
            <div className={styles.scoreLabel}>
              Score {toScore(view.score)}
              {bestForMode > 0 ? <span className={styles.scoreBest}> · Best {toScore(bestForMode)}</span> : null}
            </div>
            </div>
          </div>
          {/* Stats strip nested under the day pill (inside .leftColumn). */}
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
            <div className={styles.statsTonightLine}>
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
          </div>
          {/* Right column: goal card on top, next-step bar nested directly
              under it so it always sits below the level card at the right. */}
          <div className={styles.rightColumn}>
          <div
            className={[styles.goalCard, goalOpen ? styles.goalCardOpen : styles.goalCardCompact].join(" ")}
            role="button"
            tabIndex={0}
            aria-expanded={goalOpen}
            aria-label={goalOpen ? "Collapse level details" : "Expand level details: goal and tonight's bills"}
            onClick={() => setGoalOpen((open) => !open)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                setGoalOpen((open) => !open);
              }
            }}
          >
            <div className={styles.goalTitle}>
              Level {cfg.level}: {cfg.name} <span className={styles.goalToggle}>{goalOpen ? "▲" : "▼"}</span>
            </div>
            <div className={styles.goalText}>
              {cfg.goal} — you have ${toScore(view.cash)} · {district.name}
            </div>
            <div className={styles.goalDanger}>Below $0 after tonight’s bills = bankrupt</div>
            <div className={styles.goalTonight}>
              Tonight: +${toScore(report.income)} rent/tax − ${toScore(report.upkeep + rent)} upkeep & city bills
            </div>
          </div>
          <div
            className={[styles.nextStep, nextOpen ? styles.nextStepOpen : ""].join(" ")}
            role="button"
            tabIndex={0}
            aria-expanded={nextOpen}
            aria-label={nextOpen ? "Collapse next step" : "Expand next step"}
            onClick={() => setNextOpen((open) => !open)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                setNextOpen((open) => !open);
              }
            }}
          >
            <span className={styles.nextStepTitle}>{nextStep.title} — </span>
            {nextStep.text}
          </div>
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
              {/* Build sub-tabs in the same sheet: Essentials (Road/House/
                  Shop) first; the circled extras + Bulldoze only show on
                  the second tab. Clicking a tool still closes the sheet
                  via pickTool, whichever tab it came from. */}
              <div className={styles.buildTabs} role="tablist" aria-label="Building tools">
                <button
                  className={[styles.buildTab, buildTab === "essentials" ? styles.buildTabActive : ""].join(" ")}
                  type="button"
                  role="tab"
                  aria-selected={buildTab === "essentials"}
                  onClick={() => setBuildTab("essentials")}
                >
                  Essentials
                </button>
                <button
                  className={[styles.buildTab, buildTab === "more" ? styles.buildTabActive : ""].join(" ")}
                  type="button"
                  role="tab"
                  aria-selected={buildTab === "more"}
                  onClick={() => setBuildTab("more")}
                >
                  More buildings
                </button>
              </div>
              <div className={styles.toolbar} onMouseDown={(event) => event.preventDefault()}>
                {buildTab === "essentials" ? (
                  <div className={styles.toolbarRow} role="group" aria-label="Essentials">
                    {ESSENTIAL_TOOLS.map((entry) => renderTool(entry, true))}
                  </div>
                ) : (
                  <div className={styles.toolbarRow} role="group" aria-label="More buildings">
                    {EXTRA_TOOLS.map((entry) => renderTool(entry))}
                  </div>
                )}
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
              <div className={styles.dockSystems}>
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
              {hasBusiness ? renderDockTab("customers", "👥 Customers", customerBadge > 0 ? customerBadge : null) : null}
              {gardenCount > 0 ? (
                <button
                  className={[styles.dockTab, styles.dockTabKitchen].join(" ")}
                  type="button"
                  onClick={enterKitchen}
                >
                  🍕 Enter garden ×{gardenCount}
                  {kitchenBadge !== null ? (
                    <span className={[styles.dockBadge, styles.dockBadgeWarn].join(" ")}>{kitchenBadge}</span>
                  ) : null}
                </button>
              ) : null}
              {depotCount > 0 ? renderDockTab("depot", `🚐 Depot ×${depotCount}`, depotBadge, true) : null}
              {pondCount > 0 ? (
                <button className={styles.dockTab} type="button" onClick={enterPond}>
                  🎣 Enter pond ×{pondCount}
                  {pondBadge ? <span className={[styles.dockBadge, styles.dockBadgeWarn].join(" ")}>{pondBadge}</span> : null}
                </button>
              ) : null}
              </div>
              {/* End day stays at the far edge of the thumb baseline; Build is
                  the primary action, with other systems in the row above. */}
              <button className={[styles.endDay, styles.endDayDock].join(" ")} type="button" onClick={openDay}>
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
          {phase === "day" && viewMode === "kitchen" ? (
            <>
              <button className={styles.endDay} type="button" onClick={exitKitchen}>
                ◀ Back to town
              </button>
              <span className={styles.dockHint}>
                Tap a menu pizza to bake · 🥕 GARDEN tends plots behind the wall · clock runs to 19:00
              </span>
            </>
          ) : null}
          {phase === "day" && viewMode === "pond" ? (
            <>
              <button className={styles.endDay} type="button" onClick={exitPond}>◀ Back to town</button>
              <span className={styles.dockHint}>Cast, hook and reel · the town clock keeps running</span>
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

        {viewMode === "pond" && pondCount > 0 && phase === "day" ? (
          <div className={styles.pondControls}>
            <div className={styles.sheetTitle}>Fishing {pondView?.fish && pondView.phase !== "waiting" && pondView.phase !== "nibble" ? `· ${pondView.fish.name}` : ""}</div>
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
                    {pondView.phase === "idle" || pondView.phase === "charging" ? (
                      <button
                        className={styles.miniBtn}
                        type="button"
                        onPointerDown={(event) => {
                          if (pondPhase.current !== "idle") return;
                          event.currentTarget.setPointerCapture(event.pointerId);
                          pondPress();
                        }}
                        onPointerUp={() => {
                          if (pondPhase.current === "charging") pondRelease();
                        }}
                        onPointerCancel={() => {
                          if (pondPhase.current === "charging") pondRelease();
                        }}
                      >
                        {pondView.phase === "charging" ? "Release cast" : "Hold to cast"}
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
                      ? "Start charging, then release to cast. Further casts reach bigger fish."
                      : pondView.phase === "waiting"
                        ? "Watch the bobber…"
                        : pondView.phase === "nibble"
                          ? "It bit! Press Set hook now!"
                          : ""}
                    {" "}Space/Enter works too.
                  </div>
                </>
              ) : (
                <div className={styles.simHint}>Open the day to fish — landed fish sell for cash.</div>
              )}
              </>
          </div>
        ) : null}

        {phase === "day" && viewMode === "town" && hasBusiness && activeSheet === "customers" ? (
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
                    {shopper.bargain > 0
                      ? `${productById(shopper.want).name} — TOO PRICEY $${simView.prices[shopper.want]} (pays $${shopper.pay}) — lower within ${Math.ceil(shopper.bargain)}s or they leave`
                      : `${productById(shopper.want).name} — sell $${simView.prices[shopper.want]} (pays up to $${shopper.pay}) · ${Math.ceil(shopper.patience)}s`}
                  </button>
                ))}
                {diners.current.map((diner) => (
                  <button
                    key={diner.id}
                    className={styles.miniBtn}
                    type="button"
                    disabled={diner.served || diner.leaving}
                    onClick={() => serveDiner(diner.id)}
                  >
                    {diner.leaving
                      ? `${pizzaById(diner.order).name} — leaving`
                      : diner.served
                        ? `${pizzaById(diner.order).name} — baking…`
                        : `${pizzaById(diner.order).name} — tap to bake · ${Math.ceil(diner.patience)}s left`}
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
                      : order.stage === "bake"
                        ? `Baking ${pizzaById(order.pizza).name}…`
                        : order.stage === "wait"
                          ? `Queued ${pizzaById(order.pizza).name} — chef fetching toppings…`
                          : order.stage === "carry"
                            ? `Chef carrying toppings for ${pizzaById(order.pizza).name}…`
                            : `Chef serving ${pizzaById(order.pizza).name}…`}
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

        {/* "New town" (restart run) lives in the ? help modal only — it
            used to float bottom-left and collide with the dock. */}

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
              playSfx(SFX.click, 0.4);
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
                  <strong>front-row</strong> tile. Tap a built <strong>Shop</strong> or <strong>Garden</strong> tile to step inside it; Pond/Depot
                  tiles open their tab. The{" "}
                  <strong>back 3 rows are locked</strong> all game (greyed) — build up front. Drag to orbit/pan the town,
                  scroll or pinch to zoom — a tap still builds; <strong>⌂</strong> resets the view.
                </li>
                <li>
                  <strong>One day on the town clock (07:00 → 19:00).</strong> There's no separate build/open switch — build,
                  stock, cook, fish and deliver all day while the clock runs (6 in-game minutes per real second). Tap a{" "}
                  <strong>Shop tile</strong> to step into the shop: tap the crate the front shopper wants and the keeper
                  fetches it. Tap a <strong>Garden tile</strong> to step into the garden: tap the menu pizza the front diner
                  wants and the chef bakes it; tap a plot behind the wall to plant, water and harvest. Everyone else
                  keeps working while you&apos;re inside. At 19:00 the day settles.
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
                    <td>Enter the 3D pond during the day: hold to cast, set the hook on a bite, then reel while managing fish surges.</td>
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

              <div className={styles.helpActions}>
                <button className={styles.helpClose} type="button" onClick={() => setShowHelp(false)}>
                  Got it — back to town
                </button>
                <button
                  className={styles.helpNewTown}
                  type="button"
                  onClick={() => {
                    setShowHelp(false);
                    abandonRun();
                  }}
                >
                  New town (restart run)
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    );
    return () => setHud(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bestForMode, bests, cursorPos, dayView, dayOpen, ending, goalOpen, nextOpen, openLines, panel, phase, pickedMode, pondView, recapView, savedRun, setHud, sfxEnabled, simView, statsOpen, tool, view, viewMode]);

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
              playSfx(SFX.pass, 0.5);
            }}
            onExit={exitShop}
            attachShopper={attachShopper}
            attachShopBar={attachShopBar}
            keeperRef={shopKeeperBody}
          />
        </>
      ) : viewMode === "kitchen" ? (
        <>
          {/* Kitchen interior (Pizza Garden pattern): counter with menu
              pizzas, pantry + oven, garden plots behind the back wall, and
              the walking diner queue. Town keeps running behind it. */}
          <KitchenScene
            sim={simView}
            scene={kitchenScene}
            oven={ovenView}
            carrying={chefCarrying}
            pickingPlot={pickingPlot}
            onServePizza={servePizza}
            onTapPlot={tapKitchenPlot}
            onPlant={plantKitchenSeed}
            onBuyOven={buyBigOven}
            onToggleGarden={() => {
              setPricingMode((p) => !p);
              playSfx(SFX.pass, 0.5);
            }}
            gardenMode={pricingMode}
            onExit={exitKitchen}
            attachDiner={attachDiner}
            attachDinerBar={attachDinerBar}
            attachOvenBar={attachOvenBar}
            chefRef={chefBody}
          />
        </>
      ) : viewMode === "pond" ? (
        <>
          <Pond />
          <Dock />
          <LoftedFigure facing={Math.PI} />
          <Angler facing={Math.PI} position={[4, WATER_Y - 0.02, -0.4]} />
          <group position={[-0.28, WATER_Y + 1.65, 4.45]} rotation={[0, Math.PI, 0]}>
            <Rod />
          </group>
          {pondView?.bobber?.visible && (
            <>
              <Bobber x={pondView.bobber.x} z={pondView.bobber.z} />
              <Line points={[[0.32, WATER_Y + 1.65, 4.35], [pondView.bobber.x, WATER_Y + 0.25, pondView.bobber.z]]} color="#123" lineWidth={1} />
            </>
          )}
          {pondView?.phase === "fight" && pondView.fish && pondView.bobber?.visible && (
            <group position={[pondView.bobber.x, WATER_Y + 0.08, pondView.bobber.z]} rotation={[0, pondView.surging ? 0.5 : 0, 0]}>
              <FishShape fish={pondView.fish} size={1.25} />
            </group>
          )}
          {pondView?.phase === "caught" && pondView.fish && (
            <group position={[0, 2.5, 3]}>
              <FishShape fish={pondView.fish} size={1.15} />
              <Text color="#123" fontSize={0.22} position={[0, -0.5, 0]}>{pondView.fish.name}</Text>
            </group>
          )}
        </>
      ) : (
        <>
          <CityGround tint={district.tint} />

          {view.grid.map((row, z) =>
            row.map((kind, x) => {
              // Wide buildings (Garden 1×2) render ONCE at their anchor;
              // the other footprint cells hold the same kind but must not
              // draw a second model.
              const anchor = buildingAnchor(view.grid, x, z);
              if (!anchor || anchor.x !== x || anchor.z !== z) return null;
              const [wx, wz] = toWorld(x, z);
              return (
                <group key={tileKey(x, z)} position={[wx, 0, wz]}>
                  <TileBuilding kind={kind} />
                </group>
              );
            }),
          )}

          {/* Ground-plane picker: cell under the cursor is read from the
              ray's ground hit point (worldToCell) — no tall per-tile hit
              boxes to steal hovers for the tile behind. */}
          {phase === "day" && (
            <TileHitPlane
              onTap={tapTile}
              onHover={(hx, hz) => setHover(hx >= 0 && hz >= 0 ? { x: hx, z: hz } : null)}
            />
          )}

          {hover &&
            phase === "day" &&
            isBuildable(hover.z) &&
            tool !== "bulldoze" &&
            (() => {
              // Ghost emoji only while you hold a bought copy to place
              // (matches the cursor badge); blue tiles show the hover —
              // every footprint cell for wide buildings (Garden 1×2).
              const owned = (view.inventory[tool] ?? 0) > 0;
              const icon = owned ? TOOLS.find((entry) => entry.id === tool)?.icon : undefined;
              const cells = footprintCells(tool, hover.x, hover.z);
              return (
                <>
                  {cells.map((cell) => (
                    <HoverTile key={tileKey(cell.x, cell.z)} x={cell.x} z={cell.z} />
                  ))}
                  {icon ? <HoverToolIcon x={hover.x} z={hover.z} icon={icon} /> : null}
                </>
              );
            })()}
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

      {/* Night recap is a DOM card in the HUD (see the `closing` branch in
          the HUD effect) — the old 3D Text billboard overlapped the top bar.
          Start phase 3D controls (like the other v1 games): run-mode
          buttons + Play/Continue laid across the front of the board,
          facing the standing camera, with the backdrop town behind them.
          The DOM menu card mirrors the same actions. */}
      {phase === "start" ? (
        <>
          {RUN_MODES.map((entry, index) => {
            const selected = pickedMode === entry.id;
            const best = bests[entry.id] ?? 0;
            return (
              <Button3D
                key={entry.id}
                args={[1.7, 0.34, 0.55]}
                position={[-1.85 + index * 1.85, 0.55, 4.35]}
                rotation={[-0.55, 0, 0]}
                color={selected ? "#ff9900" : "#dfe6ee"}
                ink={selected ? "#ffffff" : "#123"}
                label={`${selected ? "✓ " : ""}${entry.label}${best > 0 ? ` · Best ${toScore(best)}` : ""}`}
                fontSize={0.185}
                onPress={() => {
                  setPickedMode(entry.id);
                  playSfx(SFX.click, 0.5);
                }}
              />
            );
          })}
          {savedRun ? (
            <Button3D
              args={[2.5, 0.4, 0.65]}
              position={[-1.3, 0.5, 5.55]}
              rotation={[-0.55, 0, 0]}
              color="#0099ff"
              ink="#ffffff"
              label={`Continue — Day ${savedRun.city.day}`}
              fontSize={0.22}
              onPress={() => continueGame()}
            />
          ) : null}
          <Button3D
            args={[2.5, 0.4, 0.65]}
            position={[savedRun ? 1.3 : 0, 0.5, 5.55]}
            rotation={[-0.55, 0, 0]}
            color="#2a9d4b"
            ink="#ffffff"
            label={`Play — ${RUN_MODES.find((entry) => entry.id === pickedMode)?.label ?? "7-Day Week"}`}
            fontSize={0.22}
            onPress={() => startGame(pickedMode)}
          />
        </>
      ) : null}
    </>
  );
}

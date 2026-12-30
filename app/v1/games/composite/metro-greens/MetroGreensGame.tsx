// MetroGreensGame — wiring only: state → module steps → render.
// Slice 2 adds the sim economies on top of slice 1 (build → open → closing):
// shops (Corner Shop: buy packs, set prices, serve shoppers)
// gardens/kitchens (Pizza Garden: plant/water/harvest, bake, serve diners)
// Slice 3 adds the living city on the same open phase:
// traffic + depots (Night Courier vans, Dock Door bag codes)
// ponds (Fishing: cast → nibble → reel fight, catch sells for cash)
// All economies scale with the matching tile count and pay into
// cash + reputation, which feed the night report at closing.
//
// Pattern: sim/city-builder/CityBuilderGame.tsx (shell flow) +
// sim/corner-shop & sim/pizza-garden (morning → open → closing days).

"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { Vector3, type Group, type PerspectiveCamera } from "three";
import { damp, keepBest, toScore } from "@/lib/v1/math/scalar.js";
import { readGameRecord, writeGameRecord } from "@/lib/v1/storage";
import { GameHud } from "@/components/v1/GameHud";
import { Button3D } from "@/components/v1/Button3D";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore, usePauseGate } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import {
  BACK_ROW_LOCK,
  BUILDINGS,
  BULLDOZE_COST,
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
  MIN_PRICE,
  PRODUCTS,
  emptyStock,
  fairPrices,
  isUnlocked as shopUnlocked,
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
import { DeliveryVan, LockedRows, PondBobber, TILE, Citizen, CityGround, HoverTile, TileBuilding, TileHit, toWorld } from "./actors/CityActors";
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
};
// Pattern: cityBuilderEconomy START_CASH / START_HAPPINESS.
const START_CASH = 60;
const START_HAPPINESS = 50;
const OPEN_SECONDS = 45;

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
  served: boolean;
  taken: boolean;
};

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

type Save = { city: City; sim: Sim; tool: ToolId; bests?: Bests };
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

function MetroCamera({ phase }: { phase: Phase }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const aspect = useThree((state) => state.size.width / state.size.height);
  const look = useRef(new Vector3(0, 0.5, -1));

  // R3F cameras are updated in place inside useFrame.
  // eslint-disable-next-line react-hooks/immutability
  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const view = cameraView(phase, aspect);
    // eslint-disable-next-line react-hooks/immutability
    camera.fov = damp(camera.fov, view.fov, 4, dt);
    // eslint-disable-next-line react-hooks/immutability
    camera.position.x = damp(camera.position.x, view.position[0], 4, dt);
    camera.position.y = damp(camera.position.y, view.position[1], 4, dt);
    camera.position.z = damp(camera.position.z, view.position[2], 4, dt);
    look.current.x = damp(look.current.x, view.look[0], 4, dt);
    look.current.y = damp(look.current.y, view.look[1], 4, dt);
    look.current.z = damp(look.current.z, view.look[2], 4, dt);
    camera.lookAt(look.current);
    camera.updateProjectionMatrix();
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
  return {
    tool: save.tool ?? "house",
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

export function MetroGreensGame() {
  const { pausedRef, playSoundEffect, showSnackbar } = useGameCore();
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
  const openTimer = useRef(0);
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
  usePauseGate(phase === "build" || phase === "open" || phase === "closing");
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
  const codeField = useRef<HTMLInputElement>(null);

  const bestForMode = bests[view.mode] ?? 0;

  const syncCity = () => setView(cloneCity(city.current));
  const syncSim = () => setSimView(cloneSim(sim.current));

  const goTo = (next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  };

  const setToolBoth = (next: ToolId) => {
    toolRef.current = next;
    setTool(next);
  };

  const syncCrowd = () => setCrowd(citizens.current.map((c) => ({ ...c })));

  const seedCitizens = () => {
    citizens.current = [];
    citizens.current = adjustCrowdForPopulation(citizens.current, city.current.population, nextCitizenId.current, Math.random);
    nextCitizenId.current += citizens.current.length;
    syncCrowd();
  };

  const beginRun = (next: City, nextSim: Sim, message: string) => {
    city.current = next;
    sim.current = nextSim;
    recap.current = null;
    setRecapView(null);
    setOpenLines(null);
    districtIndex.current = districtForProgress(next.day).index;
    syncCity();
    syncSim();
    seedCitizens();
    goTo("build");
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
    if (phaseRef.current === "build" || phaseRef.current === "open" || phaseRef.current === "closing") {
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
    citizens.current = adjustCrowdForPopulation(citizens.current, state.population, nextCitizenId.current, Math.random);
    nextCitizenId.current += 1;
    syncCrowd();
    syncCity();
    goTo("build");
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
    if (pausedRef.current || phaseRef.current !== "build") return;
    const shopCount = countTiles(city.current.grid, "shop");
    const gardenCount = countTiles(city.current.grid, "garden");
    const pondCount = countTiles(city.current.grid, "pond");
    const depotCount = countTiles(city.current.grid, "depot");
    if (shopCount === 0 && gardenCount === 0 && pondCount === 0 && depotCount === 0) {
      playSoundEffect(SFX.error, 0.5);
      showSnackbar("Build a Shop, Garden, Pond or Depot first — nothing to open");
      return;
    }
    openTimer.current = OPEN_SECONDS;
    shopTimer.current = 0.4;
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
    setOpenLines({ timeLeft: OPEN_SECONDS, shoppers: 0, diners: 0, vans: vans.current.length, pendingBag: null });
    goTo("open");
    playSoundEffect(SFX.door, 0.5);
    showSnackbar("The city is open — serve shoppers, diners, vans and ponds", 2400);
  };

  const closeDay = () => {
    if (pausedRef.current || phaseRef.current !== "open") return;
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
    goTo("build");
    playSoundEffect(SFX.start, 0.5);
    showSnackbar(`Level ${cfg.level}: ${cfg.name} — ${cfg.goal}`, 3000);
  };

  // ----- Build interactions -----

  const tapTile = (x: number, z: number) => {
    if (pausedRef.current || phaseRef.current !== "build") return;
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
    else if (building.id === "shop") showSnackbar("Shop opened. Adjacent roads boost its income. Stock it in the morning desk", 2000);
    else if (building.id === "park") showSnackbar("Park planted. Nearby homes earn more and feel happier", 2000);
    else if (building.id === "garden") showSnackbar("Garden planted. Plant and water plots in the morning desk", 2000);
    else if (building.id === "pond") showSnackbar("Pond dug. During Open Day, cast from the pond card and fish for cash", 2200);
    else if (building.id === "depot") showSnackbar("Depot raised. During Open Day, type each van's bag code to dispatch it", 2200);
    else if (building.id === "plaza") showSnackbar("Plaza paved. Echo bonuses come in a later slice", 2000);
    else showSnackbar("Factory built. It needs a road to earn", 2000);
  };

  const pickTool = (next: ToolId) => {
    if (pausedRef.current || phaseRef.current !== "build") return;
    setToolBoth(next);
    playSoundEffect(SFX.click, 0.4);
  };

  // ----- Morning desk handlers (build phase) -----

  const buyPack = (id: ProductId) => {
    if (pausedRef.current || phaseRef.current !== "build") return;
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

  const bumpPrice = (id: ProductId, delta: number) => {
    if (pausedRef.current || phaseRef.current !== "build") return;
    const s = sim.current;
    const next = Math.max(MIN_PRICE, Math.min(MAX_PRICE, s.prices[id] + delta));
    if (next === s.prices[id]) return;
    s.prices[id] = next;
    playSoundEffect(SFX.click, 0.4);
    syncSim();
  };

  const plantPlot = (index: number, crop: CropId) => {
    if (pausedRef.current || phaseRef.current !== "build") return;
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
    playSoundEffect(SFX.pickUp, 0.5);
    syncCity();
    syncSim();
  };

  const waterPlot = (index: number) => {
    if (pausedRef.current || phaseRef.current !== "build") return;
    const s = sim.current;
    const plot = s.plots[index];
    if (!plot?.crop || plot.watered) return;
    s.plots[index] = { ...plot, watered: true };
    playSoundEffect(SFX.pickUp, 0.5);
    syncSim();
  };

  const harvestPlot = (index: number) => {
    if (pausedRef.current || phaseRef.current !== "build") return;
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
    playSoundEffect(SFX.sale, 0.5);
    syncSim();
  };

  const buyBigOven = () => {
    if (pausedRef.current || phaseRef.current !== "build") return;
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
    if (pausedRef.current || phaseRef.current !== "open") return;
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
      openTimer.current += bag.bonusSeconds;
    }
    setBagCode("");
    if (codeField.current) codeField.current.value = "";
    playSoundEffect(SFX.door, 0.5);
    showSnackbar(`Dispatched ${BAG_KIND_LABEL[bag.kind]} bag — $${bag.points} on delivery`, 2000);
    syncVanView();
  };

  const pondSetPhase = (next: PondPhase) => {
    pondPhase.current = next;
    syncPond();
  };

  const pondPress = () => {
    if (pausedRef.current || phaseRef.current !== "open") return;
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
    if (pausedRef.current || phaseRef.current !== "open") return;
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
    playSoundEffect(SFX.pass, 0.5);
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

  const stepOpen = (dt: number) => {
    const state = city.current;
    const s = sim.current;
    const shopCount = countTiles(state.grid, "shop");
    const gardenCount = countTiles(state.grid, "garden");
    openTimer.current -= dt;
    if (openTimer.current <= 0) {
      closeDay();
      return;
    }

    // Shoppers (Corner Shop pattern).
    if (shopCount > 0) {
      shopTimer.current -= dt;
      if (shopTimer.current <= 0) {
        shopTimer.current = shopSpawnGap(s.rep) / Math.max(1, shopCount);
        const want = randomWant(state.day);
        shoppers.current.push({
          id: nextShopperId.current++,
          color: "#ffd166",
          want,
          pay: willingToPay(productById(want), s.rep),
          patience: 15,
          served: false,
          taken: false,
        });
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

    // Patience + serving.
    const stillShoppers: Shopper[] = [];
    for (const shopper of shoppers.current) {
      shopper.patience -= dt;
      if (shopper.patience <= 0) {
        s.rep = clampKitchenRep(s.rep - 1);
        dayLost.current += 1;
        playSoundEffect(BAD, 0.4);
        continue;
      }
      stillShoppers.push(shopper);
    }
    shoppers.current = stillShoppers;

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

    setOpenLines({
      timeLeft: Math.max(0, Math.ceil(openTimer.current)),
      shoppers: shoppers.current.length,
      diners: diners.current.length,
      vans: vans.current.filter((v) => v.state !== "done").length,
      pendingBag: firstWaitingCode,
    });
  };

  const serveShopper = (shopperId: number) => {
    if (pausedRef.current || phaseRef.current !== "open") return;
    const s = sim.current;
    const shopper = shoppers.current.find((c) => c.id === shopperId);
    if (!shopper || shopper.served) return;
    if (s.stock[shopper.want] <= 0) {
      playSoundEffect(SFX.error, 0.5);
      showSnackbar(`Out of ${productById(shopper.want).name}`, 1600);
      return;
    }
    if (s.prices[shopper.want] > shopper.pay) {
      playSoundEffect(SFX.pass, 0.5);
      showSnackbar(`Too pricey — ${productById(shopper.want).name} is $${s.prices[shopper.want]}`, 1800);
      return;
    }
    s.stock[shopper.want] -= 1;
    shopper.served = true;
    const price = s.prices[shopper.want];
    daySold.current += 1;
    dayEarned.current += price;
    s.rep = clampKitchenRep(s.rep + 1);
    playSoundEffect(SFX.sale, 0.5);
    syncSim();
    shoppers.current = shoppers.current.filter((c) => c.id !== shopperId);
  };

  const serveDiner = (dinerId: number) => {
    if (pausedRef.current || phaseRef.current !== "open") return;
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
    playSoundEffect(SFX.pickUp, 0.5);
    syncSim();
    showSnackbar(`Baking ${pizza.name}…`, 1400);
  };

  const claimOrder = (dinerId: number) => {
    if (pausedRef.current || phaseRef.current !== "open") return;
    const s = sim.current;
    const order = orders.current.find((o) => o.dinerId === dinerId);
    if (!order || order.stage !== "ready") return;
    const pizza = pizzaById(order.pizza);
    const tip = tipFor(KITCHEN_PAT);
    dayKitchen.current += pizza.price + tip;
    s.rep = clampKitchenRep(s.rep + 1);
    playSoundEffect(SFX.sale, 0.5);
    syncSim();
    orders.current = orders.current.filter((o) => o.dinerId !== dinerId);
    showSnackbar(`Served ${pizza.name} +$${pizza.price + tip}`, 1600);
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
    if (!pausedRef.current && phaseRef.current === "open") stepOpen(dt);
    if (!pausedRef.current && (phaseRef.current === "build" || phaseRef.current === "open" || phaseRef.current === "closing")) {
      citizens.current.forEach((citizen) => {
        walkCitizen(citizen, dt, GRID);
        const body = citizenBodies.current.get(citizen.id);
        if (body) {
          body.position.set(citizen.x * TILE, 0, citizen.z * TILE);
          body.rotation.y = citizen.facing;
        }
      });
    }
  });

  // Fishing input (Fishing pattern): Space/Enter press + hold-to-reel, plus the
  // pond card buttons. Early returns keep this from firing outside Open Day.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (event.code === "Space" || event.code === "Enter") {
        if (phaseRef.current !== "open") return;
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
    beginRun(cloneCity(save.city), cloneSim(save.sim), `Welcome back. Day ${save.city.day}`);
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */

  useEffect(() => {
    if (phase === "over") {
      writeGameRecord(GAME_ID, { save: null, progress: view.day, best: bests.week ?? 0 });
      return;
    }
    if (phase !== "build" && phase !== "open") return;
    writeGameRecord(GAME_ID, {
      save: { city: view, sim: simView, tool, bests } satisfies Save,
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
      // Start card must go through the HUD portal — HTML inside <Canvas> crashes R3F.
      setHud(
        <div className={styles.hud}>
          <div className={styles.startCard}>
            <h1 className={styles.startTitle}>Metro Greens</h1>
            <p className={styles.startTagline}>
              Build a town each morning, serve its customers by day, pay the bills at night.
            </p>
            <ol className={styles.startSteps}>
              <li>
                <strong>1 · Morning:</strong> place Roads, Houses &amp; Shops (front rows), stock the shop.
              </li>
              <li>
                <strong>2 · Open (45s):</strong> click customer buttons to sell, bake, deliver &amp; fish.
              </li>
              <li>
                <strong>3 · Night:</strong> rent arrives, bills are paid — below $0 is bankrupt.
              </li>
            </ol>
            <p className={styles.startModes}>
              {RUN_MODES.map((entry) => `${entry.label} — ${entry.blurb}`).join(" · ")}
            </p>
            <p className={styles.startHint}>
              Pick a run length on the board, then hit the blue Play button. Full rules: the ? button in-game.
            </p>
          </div>
        </div>,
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
    const waitingVan = phase === "open" ? vans.current.find((v) => v.state === "waiting") : undefined;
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
      phase === "build" ? "Morning — build" : phase === "open" ? "Open — serve customers" : "Night";

    const renderTool = (entry: (typeof TOOLS)[number]) => {
      const selected = tool === entry.id;
      const isDanger = entry.id === "bulldoze";
      const afford = view.cash >= entry.cost;
      const small =
        entry.id === "house"
          ? "homes · road = earning"
          : entry.id === "shop"
            ? "jobs · road = earning"
            : entry.id === "park"
              ? "+happiness"
              : entry.id === "road"
                ? "connects buildings"
                : entry.id === "garden"
                  ? "pizza plots"
                  : entry.id === "pond"
                    ? "fishing spot"
                    : entry.id === "depot"
                      ? "deliveries"
                      : entry.id === "plaza"
                        ? "+happiness"
                        : entry.id === "factory"
                          ? "big income"
                          : "clear tile";
      return (
        <button
          key={entry.id}
          className={[
            styles.tool,
            selected ? styles.toolSelected : "",
            isDanger ? styles.toolDanger : "",
            afford ? "" : styles.toolLocked,
          ].join(" ")}
          type="button"
          disabled={phase !== "build"}
          onClick={() => pickTool(entry.id)}
        >
          <span>{entry.name}</span>
          <span className={styles.toolSmall}>
            ${entry.cost} · {small}
          </span>
        </button>
      );
    };

    // One obvious next step. Early returns keep this readable as the day logic.
    const nextStepFor = () => {
      if (phase === "open") {
        return {
          title: "Town is open",
          text: "Click a customer's button below before their patience runs out. Fast service = tips + ★ Rating.",
        };
      }
      if (phase !== "build") {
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
          text: "Build a Shop ($20) touching a road. Once it exists, a Shop card appears here to buy stock.",
        };
      }
      if (stockTotal === 0) {
        return {
          title: "Stock up",
          text: "Your Shop is empty. Buy a pack in the Shop card (Apples $5 is cheapest), keep prices fair, then press Open town.",
        };
      }
      if (gardenCount > 0 && ripeCount > 0) {
        return {
          title: "Harvest time",
          text: `${ripeCount} crop${ripeCount === 1 ? "" : "s"} ready — Harvest into the pantry (floating buttons over the board, or the Kitchen card).`,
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
          text: "Click an empty plot in the Kitchen card, then Plant. Remember to water after planting.",
        };
      }
      if (tool === "bulldoze") {
        return { title: "Bulldoze", text: "Click a built tile to clear it for $2." };
      }
      return {
        title: "Ready when you are",
        text: "Keep building, or press Open town. Tonight's bills are shown above — make sure rent + upkeep are covered.",
      };
    };
    const nextStep = nextStepFor();

    setHud(
      <div className={styles.hud}>
        <div className={styles.topBar}>
          <div className={styles.dayPill}>
            <div className={styles.dayLabel}>
              {dayLabel} · {modeLabel}
            </div>
            <div className={styles.phaseLabel}>{phaseName}</div>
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
        </div>
        <div className={styles.statsStrip}>
          Population {toScore(view.population)} · Jobs {toScore(report.jobs)} · Happy {toScore(view.happiness)}% · ★ Rating{" "}
          {toScore(simView.rep)} (more rating = more customers & tips)
          <br />
          Tonight: +${toScore(report.income)} rent/tax − ${toScore(report.upkeep + rent)} upkeep & city bills
          {phase === "open" && openLines ? (
            <>
              <br />
              Open {openLines.timeLeft}s left · shoppers {openLines.shoppers} · diners {openLines.diners}
              {openLines.vans > 0 ? <> · vans {openLines.vans}</> : null}
              {openLines.pendingBag ? <> · next bag {openLines.pendingBag}</> : null}
            </>
          ) : null}
        </div>
        <div className={styles.nextStep}>
          <span className={styles.nextStepTitle}>{nextStep.title} — </span>
          {nextStep.text}
        </div>

        <div className={styles.toolbar} onMouseDown={(event) => event.preventDefault()}>
          {phase === "build" ? (
            <>
              <div className={styles.toolGroup}>
                <div className={styles.groupLabel}>Town</div>
                {TOOLS.filter((e) => e.id === "road" || e.id === "house" || e.id === "shop" || e.id === "park").map(renderTool)}
              </div>
              <div className={styles.toolGroup}>
                <div className={styles.groupLabel}>Earn</div>
                {TOOLS.filter((e) => e.id === "garden" || e.id === "pond" || e.id === "depot" || e.id === "factory").map(renderTool)}
              </div>
              <div className={styles.toolGroup}>
                <div className={styles.groupLabel}>Extras</div>
                {TOOLS.filter((e) => e.id === "plaza").map(renderTool)}
                {TOOLS.filter((e) => e.id === "bulldoze").map(renderTool)}
              </div>
              <button className={styles.endDay} type="button" onClick={openDay}>
                Open town ▶
              </button>
            </>
          ) : null}
          {phase === "open" ? (
            <button className={styles.endDay} type="button" onClick={closeDay}>
              Close &amp; pay bills
            </button>
          ) : null}
        </div>

        <div className={styles.simDesk}>
          {phase === "build" && shopCount === 0 && gardenCount === 0 && pondCount === 0 && depotCount === 0 ? (
            <div className={styles.simCard}>
              <div className={styles.simTitle}>Morning checklist — no businesses built yet</div>
              <div className={styles.simHint}>
                1. Road ($4) on a front-row tile → 2. House ($12) touching it → 3. Shop ($20) touching a road. Then this dock
                shows a Shop card to buy stock. Garden / Pond / Depot cards appear once you build those tiles.
              </div>
            </div>
          ) : null}

          {shopCount > 0 ? (
            <div className={styles.simCard}>
              <div className={styles.simTitle}>
                Shop ×{shopCount} — stock &amp; prices{" "}
                <span style={{ fontWeight: 600, color: "#789" }}>(buy packs in the morning; shoppers buy during Open)</span>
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
                        disabled={phase !== "build"}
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
                      disabled={phase !== "build"}
                      onClick={() => bumpPrice(product.id, -1)}
                      aria-label={`Lower ${product.name} price`}
                    >
                      −
                    </button>
                    <button
                      className={styles.miniBtn}
                      type="button"
                      disabled={phase !== "build"}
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
            </div>
          ) : null}

          {gardenCount > 0 ? (
            <div className={styles.simCard}>
              <div className={styles.simTitle}>
                Kitchen ×{gardenCount} — pantry: tomato {simView.pantry.tomato} · basil {simView.pantry.basil} · pepper{" "}
                {simView.pantry.pepper}
              </div>
              <div className={styles.simRowWrap}>
                {simView.plots.map((plot, index) => (
                  <span
                    key={index}
                    className={[styles.plotChip, plot.crop ? "" : styles.plotChipEmpty].join(" ")}
                    style={plantPlotIdx === index && !plot.crop ? { outline: "2px solid #0099ff" } : undefined}
                  >
                    {plot.crop ? `${cropById(plot.crop).name} ${plot.age}d${plot.watered ? " 💧" : ""}` : `📍 Plot ${index + 1} · empty`}
                    {plot.crop && !plot.watered ? (
                      <button className={styles.miniBtn} type="button" disabled={phase !== "build"} onClick={() => waterPlot(index)}>
                        Water
                      </button>
                    ) : null}
                    {plot.crop && isRipe(plot) ? (
                      <button className={styles.miniBtn} type="button" disabled={phase !== "build"} onClick={() => harvestPlot(index)}>
                        Harvest
                      </button>
                    ) : null}
                    {!plot.crop ? (
                      <button
                        className={styles.miniBtn}
                        type="button"
                        disabled={phase !== "build"}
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
                    disabled={phase !== "build" || !!simView.plots[plantPlotIdx]?.crop}
                    onClick={() => plantPlot(plantPlotIdx, crop.id)}
                  >
                    Plant {crop.name} ${crop.seedCost}
                  </button>
                ))}
                <button
                  className={styles.miniBtn}
                  type="button"
                  disabled={phase !== "build" || simView.ovenSlots >= BIG_OVEN_SLOTS}
                  onClick={buyBigOven}
                >
                  {simView.ovenSlots >= BIG_OVEN_SLOTS ? "Big oven installed" : `Big oven $${BIG_OVEN_COST}`}
                </button>
              </div>
              <div className={styles.simHint}>
                {PIZZAS.map((p) => `${p.name} $${p.price}`).join(" · ")} — during Open, tap a diner to start baking, tap again when
                ready to serve.
              </div>
            </div>
          ) : null}

          {depotCount > 0 && (
            <div className={styles.simCard}>
              <div className={styles.simTitle}>
                Depot ×{depotCount} — vans {openLines?.vans ?? 0}
                {waitingBag ? ` · bag ${prettyCode(waitingBag.code)} · ${BAG_KIND_LABEL[waitingBag.kind]} $${waitingBag.points}` : ""}
              </div>
              {phase === "open" && waitingBag ? (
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
                  {phase === "open" ? "Vans are on the ring roads — a code appears when the next van reaches the depot." : "Open the day to run deliveries — type each bag code to dispatch its van."}
                </div>
              )}
              {phase === "open" && waitingBag?.kind === "priority" ? (
                <div className={styles.simHint}>Priority bag — dispatching adds +{waitingBag.bonusSeconds}s to the day.</div>
              ) : null}
            </div>
          )}

          {pondCount > 0 && (
            <div className={styles.simCard}>
              <div className={styles.simTitle}>
                Pond ×{pondCount} — fishing {pondView ? pondView.phase : "idle"}
                {pondView?.fish ? ` · ${pondView.fish.name}` : ""}
              </div>
              {phase === "open" && pondView ? (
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
            </div>
          )}

          {phase === "open" && (
            <div className={styles.simCard}>
              <div className={styles.simTitle}>Customers — click to serve before patience runs out</div>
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
          )}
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
                  <strong>Morning — build.</strong> Pick a tool below, click a <strong>front-row</strong> tile. Stock the Shop,
                  plant &amp; water crops. The <strong>back 3 rows are locked</strong> all game (greyed) — build up front.
                </li>
                <li>
                  <strong>Open town (45 seconds).</strong> Customers appear as <strong>buttons in the dock below</strong> — click
                  them to sell / bake / serve before their patience runs out. The people walking on the board are just townsfolk,
                  not customers. Fast service earns tips and ★ Rating.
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
                    <td>Road</td>
                    <td>$4</td>
                    <td>Neighbours earn at night. Lay roads first.</td>
                  </tr>
                  <tr>
                    <td>House</td>
                    <td>$12</td>
                    <td>Houses 3 citizens; rent at night if beside a road.</td>
                  </tr>
                  <tr>
                    <td>Shop</td>
                    <td>$20</td>
                    <td>4 jobs; night rent + you stock it and serve shoppers during Open.</td>
                  </tr>
                  <tr>
                    <td>Park</td>
                    <td>$8</td>
                    <td>+happiness; neighbours earn +50% more.</td>
                  </tr>
                  <tr>
                    <td>Garden</td>
                    <td>$16</td>
                    <td>6 plots → pantry → pizzas during Open. Water crops or they dry out in 2 nights.</td>
                  </tr>
                  <tr>
                    <td>Pond</td>
                    <td>$18</td>
                    <td>Fishing mini-game during Open: hold Cast, release, wait for the nibble, Hold to reel — ease off in surges. Space/Enter works too.</td>
                  </tr>
                  <tr>
                    <td>Depot</td>
                    <td>$24</td>
                    <td>During Open, type each van’s bag code shown in the Depot card to dispatch it for cash.</td>
                  </tr>
                  <tr>
                    <td>Plaza</td>
                    <td>$14</td>
                    <td>+5 happiness; neighbours earn +50% more (like a Park).</td>
                  </tr>
                  <tr>
                    <td>Factory</td>
                    <td>$30</td>
                    <td>Big night income if beside a road; −1 happiness.</td>
                  </tr>
                  <tr>
                    <td>Bulldoze</td>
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
  }, [bestForMode, ending, openLines, phase, setHud, simView, tool, view]);

  const district = districtForProgress(view.day);

  return (
    <>
      {phase === "start" ? (
        <GameHud score={0} best={bests[pickedMode] ?? 0} playing={false} prompt="Build" />
      ) : null}
      <MetroCamera phase={phase} />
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

      {phase === "build" &&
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

      {hover && phase === "build" && <HoverTile x={hover.x} z={hover.z} />}
      {phase === "build" ? <LockedRows lock={BACK_ROW_LOCK} /> : null}

      {crowd.map((citizen) => (
        <Citizen
          key={citizen.id}
          color={citizen.color}
          ref={(group) => attachCitizen(citizen.id, group)}
        />
      ))}

      {/* Slice 3: delivery vans circulate during Open Day. */}
      {phase === "open" &&
        vanView.map((van) => <DeliveryVan key={van.id} x={van.x} z={van.z} yaw={van.yaw} ready={van.ready} />)}

      {/* Slice 3: pond bobber while fishing is live. */}
      {phase === "open" && pondView?.bobber?.visible && pondView.bobber ? (
        <PondBobber x={pondView.bobber.x} z={pondView.bobber.z} phase={pondView.phase} />
      ) : null}

      {/* Slice 3: 3D cast button over the board during Open Day. */}
      {phase === "open" && countTiles(view.grid, "pond") > 0 && pondView?.phase === "idle" ? (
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
      {phase === "build" &&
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
            fontSize={0.16}
            position={[1.9, 0.28, 3.4]}
            rotation={[-Math.PI / 2, 0, 0]}
            anchorX="center"
            onClick={handleStart}
          >
            Play
          </Text>
          <Text
            color="#123"
            fontSize={0.2}
            maxWidth={4.2}
            textAlign="center"
            position={[-2.8, 1.6, -2]}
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
                  args={[1.9, 0.3, 0.62]}
                  color={selected ? "#ff9900" : "#d9dde3"}
                  position={[-2.8, 0.25, -1 + index * 0.72]}
                  onClick={(event) => {
                    event.stopPropagation();
                    setPickedMode(entry.id);
                    playSoundEffect(SFX.click, 0.5);
                  }}
                />
                <Text
                  color={selected ? "#fff" : "#123"}
                  fontSize={0.16}
                  position={[-2.8, 0.22, -1 + index * 0.72]}
                  rotation={[-Math.PI / 2, 0, 0]}
                  anchorX="center"
                  onClick={handleStart}
                >
                  {`${entry.label}${bestForModeEntry > 0 ? ` · Best ${toScore(bestForModeEntry)}` : ""}`}
                </Text>
              </group>
            );
          })}
        </>
      )}
    </>
  );
}

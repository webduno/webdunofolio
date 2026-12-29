"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { Vector3, type Group, type Mesh, type PerspectiveCamera } from "three";
import { keepBest, pick, toScore } from "@/lib/v1/math/scalar.js";
import { migrateLegacyGame, readGameRecord, writeGameRecord } from "@/lib/v1/storage";
import { GameHud } from "@/components/v1/GameHud";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore, usePauseGate } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import {
  BACK_WALL_Z,
  CHEF_HOME,
  Chef,
  Diner,
  GardenPlot,
  LANE,
  MENU_X,
  MenuPizza,
  OVEN_X,
  OpenSign,
  Oven,
  OvenUpgrade,
  PANTRY_X,
  PLOT_SPOTS,
  PantryTable,
  PizzaLights,
  PizzaRoom,
  TutorialText,
  type Carry,
  type OvenSlot,
  type TipSpot,
} from "./PizzaGardenActors";
import {
  BAKE_SECONDS,
  BIG_OVEN_COST,
  BIG_OVEN_SLOTS,
  DAY_SECONDS,
  DAYS,
  DRY_LIMIT,
  MAX_PANTRY,
  PATIENCE,
  PIZZAS,
  PLOT_COUNT,
  START_CASH,
  START_REP,
  clampRep,
  cropById,
  emptyPlots,
  isRipe,
  missingTopping,
  pizzaById,
  randomOrder,
  rentFor,
  spawnGap,
  startPantry,
  tipFor,
  type Crop,
  type Pantry,
  type PizzaId,
  type Plot,
} from "./pizzaGardenEconomy";
import styles from "./pizza-garden.module.css";

// Trimmed cuts from the v1-sfx library (public/v1-sfx/pizza). The raw files are
// long stereo recordings, so scripts/_prep-pizza-sfx.mjs trims each event to a
// short mono clip; playSoundEffect just plays the file at the given volume.
const SFX = {
  seed: "/v1-sfx/pizza/seed.wav",
  plant: "/v1-sfx/pizza/plant.wav",
  water: "/v1-sfx/pizza/water.wav",
  harvest: ["/v1-sfx/pizza/harvest1.wav", "/v1-sfx/pizza/harvest2.wav", "/v1-sfx/pizza/harvest3.wav"],
  prize: "/v1-sfx/pizza/prize.wav",
  ding: "/v1-sfx/pizza/ding.wav",
  toppings: "/v1-sfx/pizza/toppings.wav",
  oven: "/v1-sfx/pizza/oven.wav",
  sale: "/v1-sfx/pizza/sale.wav",
  coin: "/v1-sfx/pizza/coin.wav",
  snap: "/v1-sfx/pizza/snap.wav",
  clap: "/v1-sfx/pizza/clap.wav",
  step: "/v1-sfx/pizza/step.wav",
  door: "/v1-sfx/pizza/door.wav",
  error: "/v1-sfx/pizza/error.wav",
  leave: "/v1-sfx/pizza/leave.wav",
  page: "/v1-sfx/pizza/page.wav",
  tick: "/v1-sfx/pizza/tick.wav",
  bad: "/v1/sfx/short/badbip.wav",
};
const GARDEN_AMBIENCE = "/v1-sfx/pizza/garden-ambience.wav";
const WALK_SPEED = 2.2;
const CHEF_SPEED = 4;
const QUEUE: [number, number][] = [
  [0, 1.05],
  [-0.9, 0.55],
  [-1.75, 0],
  [-2.4, -0.7],
  [-2.7, -1.6],
];
const ENTER: [number, number] = [0, -5.4];
const DOORWAY: [number, number] = [0, -3.3];
const EXIT_X = 1.4;
const EXIT_PATH: [number, number][] = [
  [EXIT_X, -3.2],
  [0.2, -4.3],
  [0.2, -5.6],
];
const DINER_COLORS = ["#ff8a65", "#7dce82", "#7ad7ff", "#ffd166", "#b39ddb", "#ff9900"];
const GATE_IN: [number, number] = [0, 3.9];
const GATE_OUT: [number, number] = [0, 4.95];
const PANTRY_SPOT: [number, number] = [PANTRY_X, LANE];
const OVEN_SPOT: [number, number] = [OVEN_X, LANE];
const FACE_BACK = 0;
const FACE_FRONT = Math.PI;
const OVEN_BAR = 0.9;
const MIN_ZOOM = 0.45;
const MAX_ZOOM = 1.6;
const WHEEL_ZOOM = 0.0012;
const TIPS: { text: string; spot: TipSpot }[] = [
  { text: "Grow toppings for your pizzas. Tap an empty plot, then pick a seed.", spot: "garden" },
  { text: "Seeds only grow overnight if watered. Tap the new plant to water it.", spot: "garden" },
  { text: "The pantry already has toppings for today. Tap OPEN PIZZERIA on the wall.", spot: "garden" },
  {
    text: "Tap the pizza the front customer wants. The chef grabs toppings, bakes, and serves. Keys 1, 2, 3 work too.",
    spot: "front",
  },
];
const TIP_WATER = 1;
const TIP_OPEN = 2;
const TIP_SERVE = 3;
const TIP_DONE = TIPS.length;
const DAY_TIPS: Record<number, string> = {
  2: "Ripe plants show fruit. Tap them to pick the toppings into the pantry.",
  3: "Dry plants stop growing, and two dry nights kill them. Water every morning.",
  4: "Every pizza needs tomato, so keep some growing.",
};

type Phase = "start" | "morning" | "open" | "over";
type Ending = "evicted" | "week";
type View = { position: [number, number, number]; look: [number, number, number]; fov: number };

type Customer = {
  id: number;
  color: string;
  order: PizzaId;
  x: number;
  z: number;
  facing: number;
  patience: number;
  checked: boolean;
  served: boolean;
  leaving: boolean;
  path: [number, number][];
};

type Walker = { x: number; z: number; facing: number };
// wait: toppings are reserved in the pantry. carry: the chef holds the toppings. bake and ready: in an oven slot.
type Order = {
  pizza: PizzaId;
  customerId: number;
  stage: "wait" | "carry" | "bake" | "ready" | "deliver";
  bake: number;
  slot: number;
};
type OvenItem = { slot: number; pizza: PizzaId; ready: boolean };

type Shop = {
  day: number;
  cash: number;
  rep: number;
  score: number;
  pantry: Pantry;
  plots: Plot[];
  ovenSlots: number;
};
type CrowdItem = { id: number; color: string; order: PizzaId | null; label: boolean };

function freshShop(): Shop {
  return {
    day: 1,
    cash: START_CASH,
    rep: START_REP,
    score: 0,
    pantry: startPantry(),
    plots: emptyPlots(),
    ovenSlots: 1,
  };
}

function inOven(order: Order) {
  return order.stage === "bake" || order.stage === "ready";
}

const GAME_ID = "pizza-garden";
type Save = { shop: Shop; tip: number };

function prepareStorage() {
  migrateLegacyGame(GAME_ID, { saveKey: "pizza-garden-save", bestKey: "pizza-garden-best" });
}

// Only morning snapshots are saved, so a refresh mid-service restarts that day's morning.
function loadSave(): Save | null {
  prepareStorage();
  const save = readGameRecord<Save>(GAME_ID)?.save;
  if (!save) return null;
  const saved = save.shop;
  if (!saved || typeof saved.day !== "number") return null;
  if (!Array.isArray(saved.plots) || saved.plots.length !== PLOT_COUNT) return null;
  return {
    tip: Number(save.tip) || 0,
    shop: { ...freshShop(), ...saved, pantry: { ...startPantry(), ...saved.pantry } },
  };
}

function loadBest() {
  prepareStorage();
  return readGameRecord(GAME_ID)?.best || 0;
}

function emptyPlot(): Plot {
  return { crop: null, age: 0, watered: false, dry: 0 };
}

function cameraView(phase: Phase, aspect: number): View {
  const mobile = aspect < 0.8;
  const fov = mobile ? 62 : 50;

  if (phase === "start") {
    return mobile
      ? { position: [6.5, 5, -13], look: [0, 1.2, -3], fov }
      : { position: [5.5, 3, -9.5], look: [0, 1.2, -3], fov };
  }

  if (phase === "morning") {
    return mobile
      ? { position: [0, 11, 17.5], look: [0, 0, 6.6], fov }
      : { position: [0, 6.5, 13.8], look: [0, 0.2, 6.6], fov };
  }

  if (phase === "over") {
    return mobile
      ? { position: [0, 22, 8], look: [0, 0, 2.5], fov }
      : { position: [0, 16, 7], look: [0, 0, 2.5], fov };
  }

  return mobile
    ? { position: [0, 13, 14], look: [0, 0, 0.8], fov }
    : { position: [0, 6, 9], look: [0, 0.6, 0.5], fov };
}

function clampZoom(value: number) {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
}

function touchGap(touches: TouchList) {
  return Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
}

function PizzaCamera({ phase }: { phase: Phase }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const element = useThree((state) => state.gl.domElement);
  const aspect = useThree((state) => state.size.width / state.size.height);
  const look = useRef(new Vector3(0, 1.2, -3));
  const zoom = useRef(1);

  // Zoom scales the camera's distance from the point it looks at, so every phase view keeps its framing.
  useEffect(() => {
    let pinch = 0;

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      zoom.current = clampZoom(zoom.current * Math.exp(event.deltaY * WHEEL_ZOOM));
    };

    const handleTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 2) return;
      pinch = touchGap(event.touches);
    };

    const handleTouchMove = (event: TouchEvent) => {
      if (event.touches.length !== 2 || !pinch) return;
      event.preventDefault();
      const gap = touchGap(event.touches);
      zoom.current = clampZoom(zoom.current * (pinch / gap));
      pinch = gap;
    };

    const handleTouchEnd = (event: TouchEvent) => {
      if (event.touches.length < 2) pinch = 0;
    };

    element.addEventListener("wheel", handleWheel, { passive: false });
    element.addEventListener("touchstart", handleTouchStart, { passive: true });
    element.addEventListener("touchmove", handleTouchMove, { passive: false });
    element.addEventListener("touchend", handleTouchEnd);
    element.addEventListener("touchcancel", handleTouchEnd);
    return () => {
      element.removeEventListener("wheel", handleWheel);
      element.removeEventListener("touchstart", handleTouchStart);
      element.removeEventListener("touchmove", handleTouchMove);
      element.removeEventListener("touchend", handleTouchEnd);
      element.removeEventListener("touchcancel", handleTouchEnd);
    };
  }, [element]);

  // R3F cameras are updated in place inside useFrame.
  // eslint-disable-next-line react-hooks/immutability
  useFrame(() => {
    const view = cameraView(phase, aspect);
    const scale = zoom.current;
    const targetX = view.look[0] + (view.position[0] - view.look[0]) * scale;
    const targetY = view.look[1] + (view.position[1] - view.look[1]) * scale;
    const targetZ = view.look[2] + (view.position[2] - view.look[2]) * scale;
    // eslint-disable-next-line react-hooks/immutability
    camera.fov += (view.fov - camera.fov) * 0.08;
    // eslint-disable-next-line react-hooks/immutability
    camera.position.x += (targetX - camera.position.x) * 0.06;
    camera.position.y += (targetY - camera.position.y) * 0.06;
    camera.position.z += (targetZ - camera.position.z) * 0.06;
    look.current.x += (view.look[0] - look.current.x) * 0.06;
    look.current.y += (view.look[1] - look.current.y) * 0.06;
    look.current.z += (view.look[2] - look.current.z) * 0.06;
    camera.lookAt(look.current);
    camera.updateProjectionMatrix();
  });

  return null;
}

// Steps a customer toward a point. Returns true once they stand on it.
function walk(customer: Customer, x: number, z: number, dt: number) {
  const dx = x - customer.x;
  const dz = z - customer.z;
  const distance = Math.hypot(dx, dz);
  if (distance < 0.01) {
    if (!customer.leaving) customer.facing = 0;
    return true;
  }
  const step = Math.min(distance, WALK_SPEED * dt);
  customer.x += (dx / distance) * step;
  customer.z += (dz / distance) * step;
  customer.facing = Math.atan2(dx, dz);
  return distance - step < 0.01;
}

// Steps the chef toward a point and turns to `face` on arrival. Returns true once they stand on it.
function stepChef(chef: Walker, x: number, z: number, face: number, dt: number) {
  const dx = x - chef.x;
  const dz = z - chef.z;
  const distance = Math.hypot(dx, dz);
  if (distance < 0.01) {
    chef.facing = face;
    return true;
  }
  const step = Math.min(distance, CHEF_SPEED * dt);
  chef.x += (dx / distance) * step;
  chef.z += (dz / distance) * step;
  chef.facing = Math.atan2(dx, dz);
  return distance - step < 0.01;
}

// The next point toward a target. The chef goes through the back gate when switching between kitchen and garden.
function routeStep(chef: Walker, target: [number, number]): [number, number] {
  const inGarden = chef.z > BACK_WALL_Z;
  if (inGarden === target[1] > BACK_WALL_Z) return target;
  const [near, far] = inGarden ? [GATE_OUT, GATE_IN] : [GATE_IN, GATE_OUT];
  return Math.abs(chef.x - near[0]) > 0.02 ? near : far;
}

function moveChef(chef: Walker, target: [number, number], face: number, dt: number) {
  const step = routeStep(chef, target);
  if (step !== target) {
    stepChef(chef, step[0], step[1], chef.facing, dt);
    return false;
  }
  return stepChef(chef, target[0], target[1], face, dt);
}

export function PizzaGardenGame() {
  const { pausedRef, playSoundEffect, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const shop = useRef<Shop>(freshShop());
  const phaseRef = useRef<Phase>("start");
  const customers = useRef<Customer[]>([]);
  const nextId = useRef(1);
  const spawnTimer = useRef(0);
  const timeLeft = useRef(DAY_SECONDS);
  const shownSecond = useRef(DAY_SECONDS);
  const bodies = useRef(new Map<number, Group>());
  const bars = useRef(new Map<number, Mesh>());
  const chef = useRef<Walker>({ x: CHEF_HOME[0], z: CHEF_HOME[1], facing: FACE_FRONT });
  const orders = useRef<Order[]>([]);
  const gardenSpot = useRef<[number, number] | null>(null);
  const chefBody = useRef<Group>(null);
  const ovenBars = useRef(new Map<number, Mesh>());
  // Looping ambience needs its own element: playSoundEffect creates a fresh
  // Audio per call and cannot loop or stop it.
  const ambienceRef = useRef<HTMLAudioElement | null>(null);
  const harvestIndex = useRef(0);
  // Footstep cadence is distance-based; see useFrame.
  const prevChefPos = useRef<{ x: number; z: number } | null>(null);
  const stepAccum = useRef(0);
  // Last clock second already ticked, so the final-seconds tick fires once per second.
  const tickedSecond = useRef(-1);
  const [carrying, setCarrying] = useState<Carry>(null);
  const [oven, setOven] = useState<OvenItem[]>([]);
  const [gardenView, setGardenView] = useState(false);
  const [phase, setPhase] = useState<Phase>("start");
  usePauseGate(phase === "morning" || phase === "open");
  const [view, setView] = useState<Shop>(() => freshShop());
  const [seconds, setSeconds] = useState(DAY_SECONDS);
  const [crowd, setCrowd] = useState<CrowdItem[]>([]);
  const [best, setBest] = useState(0);
  const [ending, setEnding] = useState<Ending>("week");
  const tipRef = useRef(0);
  const [tip, setTip] = useState(0);
  const [picking, setPicking] = useState<number | null>(null);

  const reachTip = (step: number) => {
    if (tipRef.current >= step) return;
    tipRef.current = step;
    setTip(step);
  };

  const goTo = (next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  };

  const syncShop = () => {
    const state = shop.current;
    setView({ ...state, pantry: { ...state.pantry }, plots: state.plots.map((plot) => ({ ...plot })) });
  };

  const inLine = () => customers.current.filter((customer) => !customer.leaving);

  const canTend = () => !pausedRef.current && (phaseRef.current === "morning" || phaseRef.current === "open");

  const syncCrowd = () => {
    const line = inLine();
    const labeled = line.slice(0, shop.current.ovenSlots);
    setCrowd(
      customers.current.map((customer) => ({
        id: customer.id,
        color: customer.color,
        order: customer.leaving ? null : customer.order,
        label: labeled.includes(customer),
      }))
    );
  };

  const syncOven = () => {
    setOven(
      orders.current
        .filter(inOven)
        .map((order) => ({ slot: order.slot, pizza: order.pizza, ready: order.stage === "ready" }))
    );
  };

  // The pantry minus toppings already promised to orders the chef has not picked up yet.
  const freePantry = () => {
    const pantry = { ...shop.current.pantry };
    orders.current.forEach((order) => {
      if (order.stage !== "wait") return;
      pizzaById(order.pizza).needs.forEach((id) => {
        pantry[id] -= 1;
      });
    });
    return pantry;
  };

  // The first customer in line without an order yet. The front one must have reached the counter.
  const nextToServe = () => {
    const line = inLine();
    const index = line.findIndex((customer) => !customer.served);
    if (index < 0) return null;
    const customer = line[index];
    if (index === 0 && !customer.checked) return null;
    if (index > 0 && customer.path.length > 0) return null;
    return customer;
  };

  const freeSlot = () => {
    const used = orders.current.filter(inOven).map((order) => order.slot);
    for (let slot = 0; slot < shop.current.ovenSlots; slot += 1) {
      if (!used.includes(slot)) return slot;
    }
    return 0;
  };

  const leave = (customer: Customer, repChange: number) => {
    customer.leaving = true;
    customer.path = [[EXIT_X, customer.z], ...EXIT_PATH];
    shop.current.rep = clampRep(shop.current.rep + repChange);
  };

  const dropOrders = () => {
    orders.current.forEach((order) => {
      if (order.stage !== "carry") return;
      pizzaById(order.pizza).needs.forEach((id) => {
        shop.current.pantry[id] += 1;
      });
    });
    orders.current = [];
    setCarrying(null);
    setOven([]);
  };

  const beginRun = (state: Shop, message: string) => {
    shop.current = state;
    customers.current = [];
    chef.current = { x: CHEF_HOME[0], z: CHEF_HOME[1], facing: FACE_FRONT };
    orders.current = [];
    gardenSpot.current = null;
    setCarrying(null);
    setOven([]);
    setPicking(null);
    shownSecond.current = DAY_SECONDS;
    syncShop();
    syncCrowd();
    setSeconds(DAY_SECONDS);
    goTo("morning");
    showSnackbar(message, 2400);
  };

  const startGame = () => beginRun(freshShop(), "Day 1. Plant the garden");

  const abandonRun = () => {
    if (!window.confirm("Start a new game from day 1? Current progress will be lost.")) return;
    startGame();
  };

  const handleStart = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    if (phaseRef.current === "morning" || phaseRef.current === "open") {
      playSoundEffect(SFX.bad);
      showSnackbar("Game is already in progress!");
      return;
    }
    startGame();
  };

  const endGame = (result: Ending, message: string) => {
    setEnding(result);
    setBest((current) => keepBest(current, shop.current.score));
    syncShop();
    goTo("over");
    // Week complete earns applause; eviction keeps the dull error buzz.
    playSoundEffect(result === "week" ? SFX.clap : SFX.bad, result === "week" ? 0.7 : 1);
    showSnackbar(message, 3200);
  };

  const harvest = (plot: Plot) => {
    if (!plot.crop) return;
    const state = shop.current;
    const crop = cropById(plot.crop);
    const room = MAX_PANTRY - state.pantry[crop.id];
    if (room <= 0) {
      playSoundEffect(SFX.error, 0.5);
      showSnackbar(`The pantry is full of ${crop.name}`);
      return;
    }
    const picked = Math.min(room, crop.harvest);
    state.pantry[crop.id] += picked;
    // Cycle the three fruit pulls so repeated picking does not repeat one clip.
    harvestIndex.current = (harvestIndex.current + 1) % SFX.harvest.length;
    playSoundEffect(SFX.harvest[harvestIndex.current], 0.8);
    Object.assign(plot, emptyPlot());
    showSnackbar(`Picked ${picked} ${crop.name}`, 1200);
    syncShop();
  };

  const tapPlot = (index: number) => {
    if (!canTend()) return;
    const plot = shop.current.plots[index];
    const [x, z] = PLOT_SPOTS[index];
    gardenSpot.current = [x, z - 0.85];
    if (!plot.crop) {
      // Toggling the seed picker open gets a paper rustle; closing it is silent.
      if (picking !== index) playSoundEffect(SFX.page, 0.5);
      setPicking((current) => (current === index ? null : index));
      return;
    }
    setPicking(null);
    if (isRipe(plot)) {
      harvest(plot);
      return;
    }
    if (plot.watered) {
      playSoundEffect(SFX.tick, 0.4);
      showSnackbar("Already watered. It grows tonight", 1200);
      return;
    }
    plot.watered = true;
    playSoundEffect(SFX.water, 0.7);
    reachTip(TIP_OPEN);
    syncShop();
  };

  const plant = (index: number, crop: Crop) => {
    if (!canTend()) return;
    const state = shop.current;
    if (state.plots[index].crop) return;
    if (state.cash < crop.seedCost) {
      playSoundEffect(SFX.error, 0.5);
      showSnackbar("Not enough cash");
      return;
    }
    state.cash -= crop.seedCost;
    state.plots[index] = { crop: crop.id, age: 0, watered: false, dry: 0 };
    setPicking(null);
    reachTip(TIP_WATER);
    playSoundEffect(SFX.plant, 0.7);
    playSoundEffect(SFX.seed, 0.35);
    showSnackbar(`Planted ${crop.name}. Ready in ${crop.growDays} day${crop.growDays > 1 ? "s" : ""}`, 1400);
    syncShop();
  };

  const openShop = () => {
    if (pausedRef.current || phaseRef.current !== "morning") return;
    timeLeft.current = DAY_SECONDS;
    shownSecond.current = DAY_SECONDS;
    spawnTimer.current = 0.5;
    gardenSpot.current = null;
    setSeconds(DAY_SECONDS);
    setPicking(null);
    setGardenView(false);
    reachTip(TIP_SERVE);
    playSoundEffect(SFX.door, 0.6);
    goTo("open");
    showSnackbar("Open! Customers are coming in", 2400);
  };

  const buyOven = () => {
    if (!canTend()) return;
    const state = shop.current;
    if (state.ovenSlots >= BIG_OVEN_SLOTS) return;
    if (state.cash < BIG_OVEN_COST) {
      playSoundEffect(SFX.error, 0.5);
      showSnackbar("Not enough cash");
      return;
    }
    state.cash -= BIG_OVEN_COST;
    state.ovenSlots = BIG_OVEN_SLOTS;
    playSoundEffect(SFX.prize, 0.6);
    playSoundEffect(SFX.coin, 0.4);
    showSnackbar(`Bigger oven. ${BIG_OVEN_SLOTS} pizzas can bake at once`, 1800);
    syncShop();
    syncCrowd();
  };

  const closeDay = () => {
    dropOrders();
    customers.current = [];
    syncCrowd();
    const state = shop.current;
    let died = 0;
    state.plots = state.plots.map((plot) => {
      if (!plot.crop || isRipe(plot)) return { ...plot, watered: false };
      if (plot.watered) return { ...plot, age: plot.age + 1, watered: false, dry: 0 };
      if (plot.dry + 1 < DRY_LIMIT) return { ...plot, dry: plot.dry + 1 };
      died += 1;
      return emptyPlot();
    });
    const diedNote = died ? ` ${died} dry plant${died > 1 ? "s" : ""} died.` : "";
    const rent = rentFor(state.day);

    if (state.cash < rent) {
      endGame("evicted", `Rent was $${rent} and you had $${toScore(state.cash)}. Closed down`);
      return;
    }

    state.cash -= rent;
    if (state.day >= DAYS) {
      state.score += state.cash;
      endGame("week", `Week complete. $${toScore(state.cash)} left after rent`);
      return;
    }

    state.day += 1;
    syncShop();
    goTo("morning");
    showSnackbar(`Day ${state.day - 1} closed. Paid $${rent} rent.${diedNote}`, 3200);
  };

  const closeEarly = () => {
    if (pausedRef.current || phaseRef.current !== "open") return;
    closeDay();
  };

  const serve = (id: PizzaId) => {
    if (pausedRef.current || phaseRef.current !== "open") return;
    const state = shop.current;
    const pizza = pizzaById(id);
    if (orders.current.length >= state.ovenSlots) {
      const limit = state.ovenSlots > 1 ? `${state.ovenSlots} pizzas` : "One pizza";
      playSoundEffect(SFX.tick, 0.4);
      showSnackbar(`The chef is busy. ${limit} at a time`, 1000);
      return;
    }
    const next = nextToServe();
    if (!next) {
      playSoundEffect(SFX.tick, 0.4);
      showSnackbar("No one at the counter yet", 1000);
      return;
    }
    if (next.order !== id) {
      playSoundEffect(SFX.error, 0.5);
      next.patience -= 2;
      state.rep = clampRep(state.rep - 1);
      syncShop();
      showSnackbar(`They want ${pizzaById(next.order).name}`, 1200);
      return;
    }
    const missing = missingTopping(pizza, freePantry());
    if (missing) {
      playSoundEffect(SFX.error, 0.5);
      showSnackbar(`Out of ${cropById(missing).name}`, 1200);
      return;
    }
    next.served = true;
    playSoundEffect(SFX.snap, 0.6);
    gardenSpot.current = null;
    orders.current.push({ pizza: id, customerId: next.id, stage: "wait", bake: 0, slot: 0 });
  };

  const handOver = (task: Order) => {
    orders.current = orders.current.filter((order) => order !== task);
    setCarrying(null);
    const state = shop.current;
    const pizza = pizzaById(task.pizza);
    const customer = customers.current.find((item) => item.id === task.customerId && !item.leaving);
    if (!customer) {
      playSoundEffect(SFX.leave, 0.5);
      showSnackbar(`They left. The ${pizza.name} went cold`, 1200);
      return;
    }
    const tip = tipFor(customer.patience);
    state.cash += pizza.price + tip;
    state.score += pizza.price + tip;
    leave(customer, 2);
    reachTip(TIP_DONE);
    playSoundEffect(SFX.sale, 0.6);
    if (tip > 0) playSoundEffect(SFX.coin, 0.5);
    showSnackbar(`Sold ${pizza.name} +$${pizza.price}${tip ? ` · $${tip} tip` : ""}`, 1200);
    syncShop();
    syncCrowd();
  };

  const fillOvenBar = (bar: Mesh, bakeLeft: number) => {
    const done = Math.min(1, Math.max(0.02, 1 - bakeLeft / BAKE_SECONDS));
    bar.scale.x = done;
    bar.position.x = -(1 - done) * OVEN_BAR * 0.5;
  };

  // Pizzas bake on their own, so the chef can prep the next one meanwhile.
  const runOven = (dt: number) => {
    orders.current.forEach((order) => {
      if (order.stage !== "bake") return;
      order.bake -= dt;
      const bar = ovenBars.current.get(order.slot);
      if (bar) fillOvenBar(bar, order.bake);
      if (order.bake > 0) return;
      order.stage = "ready";
      playSoundEffect(SFX.ding, 0.7);
      syncOven();
    });
  };

  // Priority: finish what the chef holds, take out ready pizzas, prep waiting orders, then watch the oven.
  const runChef = (dt: number) => {
    const walker = chef.current;
    const list = orders.current;
    const held = list.find((order) => order.stage === "carry" || order.stage === "deliver");

    if (held?.stage === "carry") {
      if (!moveChef(walker, OVEN_SPOT, FACE_BACK, dt)) return;
      held.stage = "bake";
      held.bake = BAKE_SECONDS;
      held.slot = freeSlot();
      playSoundEffect(SFX.oven, 0.7);
      setCarrying(null);
      syncOven();
      return;
    }

    if (held) {
      if (!moveChef(walker, [QUEUE[0][0], LANE], FACE_FRONT, dt)) return;
      handOver(held);
      return;
    }

    const ready = list.find((order) => order.stage === "ready");
    if (ready) {
      if (!moveChef(walker, OVEN_SPOT, FACE_BACK, dt)) return;
      ready.stage = "deliver";
      setCarrying({ kind: "pizza", pizza: pizzaById(ready.pizza) });
      syncOven();
      return;
    }

    const waiting = list.find((order) => order.stage === "wait");
    if (waiting) {
      if (!moveChef(walker, PANTRY_SPOT, FACE_BACK, dt)) return;
      const pizza = pizzaById(waiting.pizza);
      pizza.needs.forEach((id) => {
        shop.current.pantry[id] -= 1;
      });
      waiting.stage = "carry";
      playSoundEffect(SFX.toppings, 0.6);
      setCarrying({ kind: "toppings", colors: pizza.needs.map((id) => cropById(id).color) });
      syncShop();
      return;
    }

    if (list.length) {
      moveChef(walker, OVEN_SPOT, FACE_BACK, dt);
      return;
    }

    const spot = canTend() ? gardenSpot.current : null;
    if (spot) moveChef(walker, spot, FACE_BACK, dt);
    else moveChef(walker, CHEF_HOME, FACE_FRONT, dt);
  };

  const spawnCustomer = () => {
    customers.current.push({
      id: nextId.current,
      color: pick(DINER_COLORS),
      order: randomOrder(),
      x: ENTER[0],
      z: ENTER[1],
      facing: 0,
      patience: PATIENCE,
      checked: false,
      served: false,
      leaving: false,
      path: [DOORWAY],
    });
    playSoundEffect(SFX.door, 0.35);
    nextId.current += 1;
  };

  const runShop = (dt: number) => {
    const state = shop.current;
    let crowdChanged = false;
    let shopChanged = false;

    timeLeft.current -= dt;
    const second = Math.max(0, Math.ceil(timeLeft.current));
    if (second !== shownSecond.current) {
      shownSecond.current = second;
      setSeconds(second);
      // Final five seconds tick down audibly, once per second.
      if (second <= 5 && second > 0 && second !== tickedSecond.current) {
        tickedSecond.current = second;
        playSoundEffect(SFX.tick, 0.5);
      }
    }
    if (timeLeft.current <= 0) {
      closeDay();
      return;
    }

    spawnTimer.current -= dt;
    if (spawnTimer.current <= 0) {
      spawnTimer.current = spawnGap(state.rep);
      if (inLine().length < QUEUE.length && timeLeft.current > 6) {
        spawnCustomer();
        crowdChanged = true;
      }
    }

    inLine().forEach((customer, index) => {
      const entering = customer.path.length > 0;
      const [spotX, spotZ] = entering ? customer.path[0] : QUEUE[index];
      const reached = walk(customer, spotX, spotZ, dt);
      if (reached && entering) customer.path.shift();
      const arrived = reached && !entering;
      if (!customer.served) customer.patience -= dt;
      if (customer.patience <= 0) {
        leave(customer, -4);
        playSoundEffect(SFX.leave, 0.6);
        showSnackbar("A customer got tired of waiting", 1400);
        crowdChanged = true;
        shopChanged = true;
        return;
      }
      if (index !== 0 || !arrived || customer.checked) return;
      customer.checked = true;
      if (customer.served) return;
      const missing = missingTopping(pizzaById(customer.order), freePantry());
      if (!missing) return;
      leave(customer, -3);
      playSoundEffect(SFX.leave, 0.6);
      showSnackbar(`No ${cropById(missing).name} for a ${pizzaById(customer.order).name}. They left`, 1600);
      crowdChanged = true;
      shopChanged = true;
    });

    customers.current.forEach((customer) => {
      if (!customer.leaving || !customer.path.length) return;
      const [x, z] = customer.path[0];
      if (walk(customer, x, z, dt)) customer.path.shift();
    });
    const staying = customers.current.filter((customer) => !customer.leaving || customer.path.length > 0);
    if (staying.length !== customers.current.length) {
      customers.current = staying;
      crowdChanged = true;
    }

    if (crowdChanged) syncCrowd();
    if (shopChanged) syncShop();
  };

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    if (!pausedRef.current && phaseRef.current === "open") runShop(dt);
    if (!pausedRef.current) runOven(dt);
    if (!pausedRef.current) runChef(dt);

    // Chef footsteps: distance-based, so the cadence follows his speed.
    // stepChef only moves the chef toward targets, so position deltas are his steps.
    if (!pausedRef.current) {
      const pos = prevChefPos.current;
      if (pos) {
        stepAccum.current += Math.hypot(chef.current.x - pos.x, chef.current.z - pos.z);
        if (stepAccum.current >= 0.85) {
          stepAccum.current = 0;
          playSoundEffect(SFX.step, 0.35);
        }
      }
      if (!pos) prevChefPos.current = { x: chef.current.x, z: chef.current.z };
      else {
        pos.x = chef.current.x;
        pos.z = chef.current.z;
      }
    } else {
      prevChefPos.current = null;
      stepAccum.current = 0;
    }

    const chefGroup = chefBody.current;
    if (chefGroup) {
      chefGroup.position.set(chef.current.x, 0, chef.current.z);
      chefGroup.rotation.y = chef.current.facing;
    }

    customers.current.forEach((customer) => {
      const body = bodies.current.get(customer.id);
      if (body) {
        body.position.set(customer.x, 0, customer.z);
        body.rotation.y = customer.facing;
      }
      const bar = bars.current.get(customer.id);
      if (bar) bar.scale.x = Math.max(0.02, customer.patience / PATIENCE);
    });
  });

  const attachBody = (id: number, group: Group | null) => {
    if (!group) {
      bodies.current.delete(id);
      return;
    }
    bodies.current.set(id, group);
    const customer = customers.current.find((item) => item.id === id);
    if (customer) group.position.set(customer.x, 0, customer.z);
  };

  const attachBar = (id: number, mesh: Mesh | null) => {
    if (!mesh) {
      bars.current.delete(id);
      return;
    }
    bars.current.set(id, mesh);
  };

  const attachOvenBar = (slot: number, mesh: Mesh | null) => {
    if (!mesh) {
      ovenBars.current.delete(slot);
      return;
    }
    ovenBars.current.set(slot, mesh);
    const order = orders.current.find((item) => inOven(item) && item.slot === slot);
    fillOvenBar(mesh, order ? order.bake : BAKE_SECONDS);
  };

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      const pizza = PIZZAS[Number(event.key) - 1];
      if (!pizza) return;
      serve(pizza.id);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
    // serve only reads refs and stable setters, so the listener is attached once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const storedBest = loadBest();
    if (storedBest > 0) setBest(storedBest);
    const save = loadSave();
    if (!save) return;
    tipRef.current = save.tip;
    setTip(save.tip);
    beginRun(save.shop, `Welcome back. Day ${save.shop.day}`);
    // Restores once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (phase === "over") {
      writeGameRecord(GAME_ID, { save: null, progress: view.day });
      return;
    }
    if (phase !== "morning") return;
    writeGameRecord(GAME_ID, { save: { shop: view, tip } satisfies Save, progress: view.day });
  }, [phase, tip, view]);

  useEffect(() => {
    if (best > 0) writeGameRecord(GAME_ID, { best });
  }, [best]);

  // Garden crickets while tending (morning/open). The shared playSoundEffect
  // helper cannot loop, so this owns a dedicated Audio element.
  useEffect(() => {
    const inGardenView = phase === "morning" || (phase === "open" && gardenView);
    const audio = ambienceRef.current ?? new Audio(GARDEN_AMBIENCE);
    ambienceRef.current = audio;
    audio.loop = true;
    audio.volume = 0.5;
    if (inGardenView) {
      audio.play().catch(() => {});
    } else {
      audio.pause();
    }
    return () => {
      audio.pause();
      ambienceRef.current = null;
    };
  }, [gardenView, phase]);

  useLayoutEffect(() => {
    if (phase === "over") {
      setHud(
        <div
          className={styles.gameOver}
          style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}
        >
          <p className={styles.gameOverTitle}>{ending === "week" ? "Week complete" : "Closed down"}</p>
          <p className={styles.gameOverCopy}>
            {ending === "week" ? "Sales plus the cash left after rent" : `Rent was due on day ${view.day}. Sales`}
          </p>
          <p className={styles.gameOverScore}>{toScore(view.score)}</p>
          {best > 0 && <p className={styles.gameOverBest}>{toScore(best)}</p>}
          <button className={styles.restart} type="button" onClick={startGame}>
            Restart
          </button>
        </div>
      );
      return () => setHud(null);
    }

    if (phase === "start") return;

    setHud(
      <div className={styles.hud}>
        <div className="game-hud">
          <div className="game-hud-score">{toScore(view.score)}</div>
          {best > 0 && <div className="game-hud-best">{toScore(best)}</div>}
        </div>
        <div className={styles.day}>
          Day {view.day}/{DAYS} · {phase === "open" ? `${seconds}s` : "Garden"}
        </div>
        <div className={styles.cash}>${toScore(view.cash)}</div>
        <div className={styles.rep}>
          Reputation {toScore(view.rep)} · Rent tonight ${rentFor(view.day)}
        </div>
        {phase === "open" && (
          <button
            className={styles.viewToggle}
            type="button"
            onClick={() => setGardenView((current) => !current)}
          >
            {gardenView ? "View shop" : "View garden"}
          </button>
        )}
        <button className={styles.newGame} type="button" onClick={abandonRun}>
          New game
        </button>
      </div>
    );
    return () => setHud(null);
  }, [best, ending, gardenView, phase, seconds, setHud, view]);

  const dayTip = DAY_TIPS[view.day];
  const pickTutorial = () => {
    if (phase === "morning" && tip < TIP_SERVE) return TIPS[tip];
    if (phase === "morning" && dayTip) return { text: dayTip, spot: "garden" as const };
    if (phase === "open" && tip === TIP_SERVE) return TIPS[TIP_SERVE];
    return null;
  };
  const tutorial = pickTutorial();
  const tending = phase === "morning" || phase === "open";
  const ovenSlots: OvenSlot[] = Array.from({ length: view.ovenSlots }, (_, slot) => {
    const item = oven.find((entry) => entry.slot === slot);
    return item ? { pizza: pizzaById(item.pizza), ready: item.ready } : null;
  });

  return (
    <>
      {phase === "start" ? <GameHud score={0} best={best} playing={false} prompt="Pizza" /> : null}
      <PizzaCamera phase={phase === "open" && gardenView ? "morning" : phase} />
      <PizzaLights />
      <PizzaRoom />
      <PantryTable pantry={view.pantry} />
      <Oven slots={ovenSlots} barRef={attachOvenBar} />
      {tending && view.ovenSlots < BIG_OVEN_SLOTS && <OvenUpgrade cost={BIG_OVEN_COST} onBuy={buyOven} />}
      <Chef ref={chefBody} carrying={carrying} />
      {PIZZAS.map((pizza, index) => (
        <MenuPizza key={pizza.id} pizza={pizza} x={MENU_X[index]} onServe={() => serve(pizza.id)} />
      ))}
      {view.plots.map((plot, index) => (
        <GardenPlot
          key={index}
          plot={plot}
          index={index}
          picking={tending && picking === index}
          onTap={() => tapPlot(index)}
          onPlant={(crop) => plant(index, crop)}
        />
      ))}
      <OpenSign
        state={phase === "morning" ? "ready" : phase === "open" ? "open" : "closed"}
        onPress={openShop}
        onClose={closeEarly}
      />
      {tutorial && <TutorialText text={tutorial.text} spot={tutorial.spot} />}
      {crowd.map((item) => (
        <Diner
          key={item.id}
          ref={(group) => attachBody(item.id, group)}
          barRef={(mesh) => attachBar(item.id, mesh)}
          color={item.color}
          order={item.order ? pizzaById(item.order) : null}
          label={item.label}
        />
      ))}
      {phase === "start" && (
        <>
          <SolidBox
            args={[1.4, 0.28, 0.7]}
            color="#0099ff"
            position={[1.9, 0.06, -5.4]}
            onClick={handleStart}
          />
          <Text
            color="#123"
            fontSize={0.24}
            position={[1.9, 0.62, -5.4]}
            rotation={[0, Math.PI, 0]}
            anchorX="center"
            onClick={handleStart}
          >
            Click the BLUE Button to Play
          </Text>
          <Text
            color="#123"
            fontSize={0.2}
            maxWidth={3.2}
            textAlign="center"
            position={[-2.6, 1.3, -4.12]}
            rotation={[0, Math.PI, 0]}
            anchorX="center"
            anchorY="middle"
          >
            {"Run the pizzeria for 7 days.\nGrow toppings out back, bake, and serve.\nRent is due every night."}
          </Text>
        </>
      )}
    </>
  );
}

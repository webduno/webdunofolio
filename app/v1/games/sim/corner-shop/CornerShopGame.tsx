"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { Vector3, type Group, type Mesh, type PerspectiveCamera } from "three";
import { clamp, damp, keepBest, pick, toScore } from "@/lib/v1/math/scalar.js";
import { migrateLegacyGame, readGameRecord, writeGameRecord } from "@/lib/v1/storage";
import { GameHud } from "@/components/v1/GameHud";
import { Button3D } from "@/components/v1/Button3D";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore, usePauseGate } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import {
  COUNTER_TOP,
  COUNTER_Z,
  CRATE_X,
  Crate,
  DayRecap,
  DoorSign,
  KEEPER_HOME,
  LockedCrate,
  Shopkeeper,
  Shopper,
  ShopLights,
  ShopRoom,
  TutorialText,
  type TipSpot,
} from "./CornerShopActors";
import {
  DAY_SECONDS,
  MAX_PRICE,
  MAX_STOCK,
  MIN_PRICE,
  PATIENCE,
  PRODUCTS,
  RUN_MODES,
  START_CASH,
  START_REP,
  clampRep,
  emptyStock,
  fairPrices,
  isFinalDay,
  isRunMode,
  isUnlocked,
  modeDays,
  productById,
  randomWant,
  rentFor,
  spawnGap,
  willingToPay,
  type ProductId,
  type RunMode,
  type Stock,
} from "./cornerShopEconomy";
import styles from "./corner-shop.module.css";

const BAD = "/v1/sfx/short/badbip.wav";
const SFX = {
  start: "/v1/sfx/short/start.mp3",
  coins: "/v1/sfx/short/coinss.mp3",
  click: "/v1/sfx/short/clicky.mp3",
  pass: "/v1/sfx/short/passbip.mp3",
  door: "/v1/sfx/short/wdoor.mp3",
  error: "/v1/sfx/short/errorbip.mp3",
  pickUp: "/v1/sfx/short/bop.mp3",
  sale: "/v1/sfx/short/kash.mp3",
  clock: "/v1/sfx/short/clock.mp3",
  line: "/v1/sfx/short/goodbip.wav",
  cheer: "/v1/sfx/short/cheer.mp3",
  confetti: "/v1/sfx/short/conff.mp3",
};
// Seconds before the first recap line, between lines, and after the last one.
const RECAP_START = 1.4;
const RECAP_GAP = 1.2;
const RECAP_HOLD = 2.6;
const WALK_SPEED = 2.2;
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
const SHOPPER_COLORS = ["#ff8a65", "#7dce82", "#7ad7ff", "#ffd166", "#b39ddb", "#ff9900"];
const KEEPER_SPEED = 4;
const TIPS: { text: string; spot: TipSpot }[] = [
  { text: "Stock the crates. Tap +1 or +5 on the counter under each one.", spot: "counter" },
  { text: "Customers see prices from the other side. Tap SET PRICES to look.", spot: "counter" },
  { text: "Customers read these tags. Use - and +, then tap DONE.\nToo pricey and they walk out.", spot: "pricing" },
  { text: "Ready? Tap the blue OPEN SHOP sign above the door.", spot: "door" },
  { text: "Tap the crate the front customer wants to sell it. Number keys work too.", spot: "front" },
];
const TIP_PRICING = 2;
const TIP_OPEN = 3;
const TIP_SELL = 4;
const TIP_DONE = TIPS.length;
const DAY_TIPS: Record<number, string> = {
  2: "Bread goes stale overnight, so only buy what you can sell.",
  3: "Rent goes up every night. Happy customers bring more customers.",
};

type Phase = "start" | "morning" | "open" | "closing" | "over";
type Ending = "evicted" | "week";
type View = { position: [number, number, number]; look: [number, number, number]; fov: number };

type Customer = {
  id: number;
  color: string;
  want: ProductId;
  pay: number;
  x: number;
  z: number;
  facing: number;
  patience: number;
  checked: boolean;
  served: boolean;
  leaving: boolean;
  path: [number, number][];
};

type Keeper = { x: number; z: number; facing: number };
type Errand = { id: ProductId; customerId: number; picked: boolean };
type DayStats = { sold: number; earned: number; lost: number };
type RecapLine = { text: string; sound?: string; act?: () => void };
type Recap = { lines: RecapLine[]; shown: number; timer: number; finish: () => void };

type Shop = { day: number; cash: number; rep: number; score: number; stock: Stock; prices: Stock; mode: RunMode };
type CrowdItem = { id: number; color: string; want: ProductId | null; label: boolean };

function freshShop(mode: RunMode = "week"): Shop {
  return { mode, day: 1, cash: START_CASH, rep: START_REP, score: 0, stock: emptyStock(), prices: fairPrices() };
}

const GAME_ID = "corner-shop";
type Bests = Partial<Record<RunMode, number>>;
type Save = { shop: Shop; tip: number; bests?: Bests };

function prepareStorage() {
  migrateLegacyGame(GAME_ID, { saveKey: "corner-shop-save", bestKey: "corner-shop-best" });
}

// Only morning snapshots are saved, so a refresh mid-day restarts that day's morning.
function loadSave(): Save | null {
  prepareStorage();
  const save = readGameRecord<Save>(GAME_ID)?.save;
  if (!save) return null;
  const saved = save.shop;
  if (!saved || typeof saved.day !== "number") return null;
  const mode = isRunMode(saved.mode) ? saved.mode : "week";
  return {
    tip: Number(save.tip) || 0,
    shop: {
      ...freshShop(mode),
      ...saved,
      mode,
      stock: { ...emptyStock(), ...saved.stock },
      prices: { ...fairPrices(), ...saved.prices },
    },
  };
}

function loadBests(): Bests {
  prepareStorage();
  const record = readGameRecord<Save>(GAME_ID);
  const stored = record?.save?.bests;
  if (stored && typeof stored === "object") return stored;
  const legacy = record?.best || 0;
  return legacy > 0 ? { week: legacy } : {};
}

function cameraView(phase: Phase, aspect: number): View {
  const mobile = aspect < 0.8;
  const fov = mobile ? 62 : 50;

  if (phase === "start") {
    return mobile
      ? { position: [6.5, 5, -13], look: [0, 1.2, -3], fov }
      : { position: [5.5, 3, -9.5], look: [0, 1.2, -3], fov };
  }

  if (phase === "over") {
    return mobile
      ? { position: [0, 16, 3], look: [0, 0, -0.5], fov }
      : { position: [0, 12, 2.5], look: [0, 0, -0.5], fov };
  }

  return mobile
    ? { position: [0, 7.2, 9.6], look: [0, 0.8, -1], fov }
    : { position: [0, 4.6, 6.8], look: [0, 0.8, -0.8], fov };
}

// Orbits around the counter. Turn 0 is the shopkeeper side, turn PI is the customer side.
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
    position: [dirX * distance, COUNTER_TOP + mix(behind.height, front.height), COUNTER_Z + dirZ * distance],
    look: [-dirX * ahead, COUNTER_TOP + mix(behind.lookY, front.lookY), COUNTER_Z - dirZ * ahead],
    fov: mix(behind.fov, front.fov),
  };
}

function ShopCamera({ phase, pricing }: { phase: Phase; pricing: boolean }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const aspect = useThree((state) => state.size.width / state.size.height);
  const look = useRef(new Vector3(0, 1.2, -3));
  const turn = useRef(0);

  // R3F cameras are updated in place inside useFrame.
  // eslint-disable-next-line react-hooks/immutability
  useFrame((_, delta) => {
    turn.current = damp(turn.current, pricing ? Math.PI : 0, 3, Math.min(delta, 1 / 30));
    const view = phase === "morning" ? counterView(aspect, turn.current) : cameraView(phase, aspect);
    // eslint-disable-next-line react-hooks/immutability
    camera.fov += (view.fov - camera.fov) * 0.08;
    // eslint-disable-next-line react-hooks/immutability
    camera.position.x += (view.position[0] - camera.position.x) * 0.06;
    camera.position.y += (view.position[1] - camera.position.y) * 0.06;
    camera.position.z += (view.position[2] - camera.position.z) * 0.06;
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

// Steps the shopkeeper along the lane behind the counter. Returns true once they stand on it.
function stepKeeper(keeper: Keeper, x: number, z: number, dt: number) {
  const dx = x - keeper.x;
  const dz = z - keeper.z;
  const distance = Math.hypot(dx, dz);
  if (distance < 0.01) {
    keeper.facing = Math.PI;
    return true;
  }
  const step = Math.min(distance, KEEPER_SPEED * dt);
  keeper.x += (dx / distance) * step;
  keeper.z += (dz / distance) * step;
  keeper.facing = Math.atan2(dx, dz);
  return distance - step < 0.01;
}

export function CornerShopGame() {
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
  const keeper = useRef<Keeper>({ x: KEEPER_HOME[0], z: KEEPER_HOME[1], facing: Math.PI });
  const errand = useRef<Errand | null>(null);
  const keeperBody = useRef<Group>(null);
  const dayStats = useRef<DayStats>({ sold: 0, earned: 0, lost: 0 });
  const recap = useRef<Recap | null>(null);
  const [recapView, setRecapView] = useState<{ lines: string[]; shown: number } | null>(null);
  const [carrying, setCarrying] = useState<ProductId | null>(null);
  const [phase, setPhase] = useState<Phase>("start");
  usePauseGate(phase === "morning" || phase === "open" || phase === "closing");
  const [view, setView] = useState<Shop>(() => freshShop());
  const [seconds, setSeconds] = useState(DAY_SECONDS);
  const [crowd, setCrowd] = useState<CrowdItem[]>([]);
  const [bests, setBests] = useState<Bests>({});
  const [pickedMode, setPickedMode] = useState<RunMode>("week");
  const [ending, setEnding] = useState<Ending>("week");
  const tipRef = useRef(0);
  const [tip, setTip] = useState(0);
  const [pricing, setPricing] = useState(false);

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
    setView({ ...state, stock: { ...state.stock }, prices: { ...state.prices } });
  };

  const inLine = () => customers.current.filter((customer) => !customer.leaving);

  const syncCrowd = () => {
    const front = inLine()[0];
    setCrowd(
      customers.current.map((customer) => ({
        id: customer.id,
        color: customer.color,
        want: customer.leaving ? null : customer.want,
        label: customer === front,
      }))
    );
  };

  const leave = (customer: Customer, repChange: number) => {
    customer.leaving = true;
    customer.path = [[EXIT_X, customer.z], ...EXIT_PATH];
    shop.current.rep = clampRep(shop.current.rep + repChange);
    if (repChange < 0) dayStats.current.lost += 1;
  };

  const dropErrand = () => {
    const task = errand.current;
    if (task?.picked) shop.current.stock[task.id] += 1;
    errand.current = null;
    setCarrying(null);
  };

  const beginRun = (state: Shop, message: string) => {
    shop.current = state;
    customers.current = [];
    keeper.current = { x: KEEPER_HOME[0], z: KEEPER_HOME[1], facing: Math.PI };
    errand.current = null;
    recap.current = null;
    setRecapView(null);
    setCarrying(null);
    shownSecond.current = DAY_SECONDS;
    syncShop();
    syncCrowd();
    setSeconds(DAY_SECONDS);
    setPricing(false);
    goTo("morning");
    playSoundEffect(SFX.start, 0.5);
    showSnackbar(message, 2400);
  };

  const startGame = (mode: RunMode = pickedMode) => beginRun(freshShop(mode), "Day 1. Get the shop ready");

  const abandonRun = () => {
    if (!window.confirm("Start a new game from day 1? Current progress will be lost.")) return;
    startGame(shop.current.mode);
  };

  const handleStart = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    if (phaseRef.current === "morning" || phaseRef.current === "open" || phaseRef.current === "closing") {
      playSoundEffect(BAD);
      showSnackbar("Game is already in progress!");
      return;
    }
    startGame();
  };

  const endGame = (result: Ending, message: string) => {
    setEnding(result);
    setBests((current) => {
      const next = { ...current, [shop.current.mode]: keepBest(current[shop.current.mode] ?? 0, shop.current.score) };
      writeGameRecord(GAME_ID, { best: next.week ?? 0, save: { shop: shop.current, tip: tipRef.current, bests: next } });
      return next;
    });
    syncShop();
    goTo("over");
    if (result === "week") {
      playSoundEffect(SFX.cheer, 0.6);
      playSoundEffect(SFX.confetti, 0.5);
    } else {
      playSoundEffect(BAD);
    }
    showSnackbar(message, 3200);
  };

  const buy = (id: ProductId, count: number, cost: number) => {
    if (pausedRef.current || phaseRef.current !== "morning") return;
    const product = productById(id);
    const state = shop.current;
    if (state.stock[id] + count > MAX_STOCK) {
      playSoundEffect(SFX.error, 0.5);
      showSnackbar(`The ${product.name} crate is full`);
      return;
    }
    if (state.cash < cost) {
      playSoundEffect(SFX.error, 0.5);
      showSnackbar("Not enough cash");
      return;
    }
    state.cash -= cost;
    state.stock[id] += count;
    reachTip(1);
    playSoundEffect(SFX.coins, 0.5);
    syncShop();
  };

  const changePrice = (id: ProductId, change: number) => {
    if (pausedRef.current || phaseRef.current !== "morning") return;
    const state = shop.current;
    state.prices[id] = clamp(state.prices[id] + change, MIN_PRICE, MAX_PRICE);
    playSoundEffect(SFX.click, 0.5);
    syncShop();
  };

  const startPricing = () => {
    if (pausedRef.current || phaseRef.current !== "morning") return;
    reachTip(TIP_PRICING);
    playSoundEffect(SFX.pass, 0.5);
    setPricing(true);
  };

  const finishPricing = () => {
    reachTip(TIP_OPEN);
    playSoundEffect(SFX.pass, 0.5);
    setPricing(false);
  };

  const openShop = () => {
    if (pausedRef.current || phaseRef.current !== "morning") return;
    const total = PRODUCTS.reduce((sum, product) => sum + shop.current.stock[product.id], 0);
    if (total <= 0) {
      playSoundEffect(SFX.error, 0.5);
      showSnackbar("Buy some stock first");
      return;
    }
    timeLeft.current = DAY_SECONDS;
    shownSecond.current = DAY_SECONDS;
    spawnTimer.current = 0.5;
    dayStats.current = { sold: 0, earned: 0, lost: 0 };
    setSeconds(DAY_SECONDS);
    reachTip(TIP_SELL);
    setPricing(false);
    goTo("open");
    playSoundEffect(SFX.door, 0.6);
    showSnackbar("Open! Customers are coming in", 2400);
  };

  const finishDay = (evicted: boolean, rent: number) => {
    const state = shop.current;
    setRecapView(null);

    if (evicted) {
      endGame("evicted", `Rent was $${rent} and you had $${toScore(state.cash)}. Evicted`);
      return;
    }

    if (isFinalDay(state.mode, state.day)) {
      state.score += state.cash;
      const label = modeDays(state.mode) === 3 ? "Sprint complete" : "Week complete";
      endGame("week", `${label}. $${toScore(state.cash)} left after rent`);
      return;
    }

    state.day += 1;
    syncShop();
    goTo("morning");
    playSoundEffect(SFX.start, 0.5);
    const learned = PRODUCTS.filter((product) => product.unlockDay === state.day);
    if (!learned.length) {
      showSnackbar(`Day ${state.day}. Get the shop ready`, 2400);
      return;
    }
    const stale = learned.some((product) => product.spoils) ? ". It goes stale overnight" : "";
    playSoundEffect(SFX.cheer, 0.4);
    showSnackbar(`Day ${state.day}. New item: ${learned.map((product) => product.name).join(", ")}${stale}`, 3600);
  };

  const closeDay = () => {
    dropErrand();
    customers.current = [];
    syncCrowd();
    const state = shop.current;
    const stats = dayStats.current;
    const rent = rentFor(state.day);
    const evicted = state.cash < rent;
    const lines: RecapLine[] = [
      { text: `Day ${state.day} closed` },
      {
        text: `Sold ${stats.sold} ${stats.sold === 1 ? "item" : "items"} for $${toScore(stats.earned)}`,
        sound: stats.sold > 0 ? SFX.sale : undefined,
      },
      {
        text: stats.lost ? `${stats.lost} ${stats.lost === 1 ? "customer" : "customers"} walked out` : "Nobody walked out",
        sound: stats.lost ? BAD : undefined,
      },
    ];
    const stale = PRODUCTS.filter((product) => product.spoils && state.stock[product.id] > 0);
    if (stale.length) {
      lines.push({
        text: `${stale.map((product) => `${state.stock[product.id]} ${product.name}`).join(", ")} went stale`,
        sound: BAD,
        act: () => {
          stale.forEach((product) => {
            state.stock[product.id] = 0;
          });
          syncShop();
        },
      });
    }
    if (evicted) {
      lines.push({ text: `Rent is $${rent}. You have $${toScore(state.cash)}`, sound: SFX.error });
    } else {
      lines.push({
        text: `Rent paid -$${rent}`,
        sound: SFX.coins,
        act: () => {
          state.cash -= rent;
          syncShop();
        },
      });
      lines.push({ text: `Cash left $${toScore(state.cash - rent)}`, sound: SFX.sale });
    }

    recap.current = { lines, shown: 0, timer: RECAP_START, finish: () => finishDay(evicted, rent) };
    setRecapView({ lines: lines.map((line) => line.text), shown: 0 });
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

  const serve = (id: ProductId) => {
    if (pausedRef.current || phaseRef.current !== "open") return;
    const state = shop.current;
    const product = productById(id);
    if (!isUnlocked(product, state.day)) return;
    if (errand.current) {
      playSoundEffect(SFX.error, 0.3);
      showSnackbar("Hands full. One customer at a time", 1000);
      return;
    }
    const front = inLine()[0];
    if (!front || !front.checked) {
      playSoundEffect(SFX.error, 0.3);
      showSnackbar("No one at the counter yet", 1000);
      return;
    }
    if (front.want !== id) {
      playSoundEffect(SFX.error, 0.5);
      front.patience -= 2;
      state.rep = clampRep(state.rep - 1);
      syncShop();
      showSnackbar(`They want ${productById(front.want).name}`, 1200);
      return;
    }
    if (state.stock[id] <= 0) {
      playSoundEffect(SFX.error, 0.5);
      showSnackbar(`Out of ${product.name}`, 1200);
      return;
    }
    front.served = true;
    errand.current = { id, customerId: front.id, picked: false };
  };

  const pickUp = (task: Errand) => {
    task.picked = true;
    shop.current.stock[task.id] -= 1;
    setCarrying(task.id);
    playSoundEffect(SFX.pickUp, 0.5);
    syncShop();
  };

  const handOver = (task: Errand) => {
    errand.current = null;
    setCarrying(null);
    const state = shop.current;
    const product = productById(task.id);
    const customer = customers.current.find((item) => item.id === task.customerId && !item.leaving);
    if (!customer) {
      state.stock[task.id] += 1;
      syncShop();
      showSnackbar(`They left. ${product.name} goes back in the crate`, 1200);
      return;
    }
    const price = state.prices[task.id];
    state.cash += price;
    state.score += price;
    dayStats.current.sold += 1;
    dayStats.current.earned += price;
    leave(customer, 2);
    reachTip(TIP_DONE);
    playSoundEffect(SFX.sale, 0.5);
    showSnackbar(`Sold ${product.name} +$${price}`, 1000);
    syncShop();
    syncCrowd();
  };

  const runKeeper = (dt: number) => {
    const task = errand.current;
    const lane = KEEPER_HOME[1];
    if (!task) {
      stepKeeper(keeper.current, KEEPER_HOME[0], lane, dt);
      return;
    }
    const crateX = CRATE_X[PRODUCTS.findIndex((product) => product.id === task.id)];
    const targetX = task.picked ? QUEUE[0][0] : crateX;
    if (!stepKeeper(keeper.current, targetX, lane, dt)) return;
    if (!task.picked) {
      pickUp(task);
      return;
    }
    handOver(task);
  };

  const spawnCustomer = () => {
    const want = randomWant(shop.current.day);
    customers.current.push({
      id: nextId.current,
      color: pick(SHOPPER_COLORS),
      want,
      pay: willingToPay(productById(want), shop.current.rep),
      x: ENTER[0],
      z: ENTER[1],
      facing: 0,
      patience: PATIENCE,
      checked: false,
      served: false,
      leaving: false,
      path: [DOORWAY],
    });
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
    }
    if (timeLeft.current <= 0) {
      closeDay();
      return;
    }

    spawnTimer.current -= dt;
    if (spawnTimer.current <= 0) {
      spawnTimer.current = spawnGap(state.rep);
      if (inLine().length < QUEUE.length && timeLeft.current > 5) {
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
        playSoundEffect(BAD, 0.4);
        showSnackbar("A customer got tired of waiting", 1400);
        crowdChanged = true;
        shopChanged = true;
        return;
      }
      if (index !== 0 || !arrived || customer.checked) return;
      customer.checked = true;
      const product = productById(customer.want);
      if (state.stock[customer.want] <= 0) {
        leave(customer, -3);
        playSoundEffect(BAD, 0.5);
        showSnackbar(`Out of ${product.name}. They left`, 1400);
        crowdChanged = true;
        shopChanged = true;
        return;
      }
      const price = state.prices[customer.want];
      if (price <= customer.pay) return;
      leave(customer, -3);
      playSoundEffect(BAD, 0.5);
      showSnackbar(`$${price} for ${product.name}? Too pricey`, 1400);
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
    if (!pausedRef.current && phaseRef.current === "closing") runRecap(dt);
    if (!pausedRef.current) runKeeper(dt);

    const keeperGroup = keeperBody.current;
    if (keeperGroup) {
      keeperGroup.position.set(keeper.current.x, 0, keeper.current.z);
      keeperGroup.rotation.y = keeper.current.facing;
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

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      const product = PRODUCTS[Number(event.key) - 1];
      if (!product) return;
      serve(product.id);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
    // serve only reads refs and stable setters, so the listener is attached once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setBests(loadBests());
    const save = loadSave();
    if (!save) return;
    tipRef.current = save.tip;
    setTip(save.tip);
    setPickedMode(save.shop.mode);
    beginRun(save.shop, `Welcome back. Day ${save.shop.day}`);
    // Restores once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (phase === "over") {
      writeGameRecord(GAME_ID, { save: null, progress: view.day, best: bests.week ?? 0 });
      return;
    }
    if (phase !== "morning") return;
    writeGameRecord(GAME_ID, { save: { shop: view, tip, bests } satisfies Save, progress: view.day, best: bests.week ?? 0 });
  }, [bests, phase, tip, view]);

  useLayoutEffect(() => {
    const modeBest = bests[view.mode] ?? 0;
    const totalDays = modeDays(view.mode);

    if (phase === "over") {
      const finished = ending === "week";
      const title = finished ? (view.mode === "sprint" ? "Sprint complete" : "Week complete") : "Evicted";
      const modeLabel = RUN_MODES.find((entry) => entry.id === view.mode)?.label ?? "Week";
      setHud(
        <div
          className={styles.gameOver}
          style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}
        >
          <p className={styles.gameOverTitle}>{title}</p>
          <p className={styles.gameOverCopy}>
            {finished
              ? `Sales plus the cash left after rent · ${modeLabel}`
              : `Rent was due on day ${view.day}. Sales · ${modeLabel}`}
          </p>
          <p className={styles.gameOverScore}>{toScore(view.score)}</p>
          {modeBest > 0 && <p className={styles.gameOverBest}>Best ({modeLabel}) {toScore(modeBest)}</p>}
          <button className={styles.restart} type="button" onClick={() => startGame(view.mode)}>
            Restart
          </button>
        </div>
      );
      return () => setHud(null);
    }

    if (phase === "start") return;

    const dayLabel = totalDays ? `Day ${view.day}/${totalDays}` : `Day ${view.day}`;
    const modeLabel = RUN_MODES.find((entry) => entry.id === view.mode)?.label ?? "";
    setHud(
      <div className={styles.hud}>
        <div className="game-hud">
          <div className="game-hud-score">{toScore(view.score)}</div>
          {modeBest > 0 && <div className="game-hud-best">{toScore(modeBest)}</div>}
        </div>
        <div className={styles.day}>
          {dayLabel} · {modeLabel} · {phase === "open" ? `${seconds}s` : phase === "closing" ? "Closed" : "Morning"}
        </div>
        <div className={styles.cash}>${toScore(view.cash)}</div>
        <div className={styles.rep}>
          Reputation {toScore(view.rep)} · Rent tonight ${rentFor(view.day)}
        </div>
        <button className={styles.newGame} type="button" onClick={abandonRun}>
          New game
        </button>
      </div>
    );
    return () => setHud(null);
  }, [bests, ending, phase, seconds, setHud, view]);

  const dayTip = DAY_TIPS[view.day];
  const pickTutorial = () => {
    if (phase === "morning" && pricing) return tip === TIP_PRICING ? TIPS[TIP_PRICING] : null;
    if (phase === "morning" && tip < TIP_SELL && tip !== TIP_PRICING) return TIPS[tip];
    if (phase === "morning" && dayTip) return { text: dayTip, spot: "counter" as const };
    if (phase === "open" && tip === TIP_SELL) return TIPS[TIP_SELL];
    return null;
  };
  const tutorial = pickTutorial();

  return (
    <>
      {phase === "start" ? <GameHud score={0} best={bests[pickedMode] ?? 0} playing={false} prompt="Shop" /> : null}
      <ShopCamera phase={phase} pricing={pricing} />
      <ShopLights />
      <ShopRoom />
      <Shopkeeper ref={keeperBody} carrying={carrying ? productById(carrying) : null} />
      {PRODUCTS.map((product, index) =>
        isUnlocked(product, view.day) ? (
          <Crate
            key={product.id}
            product={product}
            x={CRATE_X[index]}
            stock={view.stock[product.id]}
            price={view.prices[product.id]}
            buying={phase === "morning" && !pricing}
            pricing={phase === "morning" && pricing}
            onServe={() => serve(product.id)}
            onBuy={(count, cost) => buy(product.id, count, cost)}
            onPrice={(change) => changePrice(product.id, change)}
          />
        ) : (
          <LockedCrate key={product.id} product={product} x={CRATE_X[index]} />
        )
      )}
      <DoorSign
        state={phase === "morning" ? "ready" : phase === "open" ? "open" : "closed"}
        onPress={openShop}
      />
      {phase === "morning" && !pricing && (
        <Button3D
          args={[1.3, 0.34, 0.1]}
          position={[0, 2.15, COUNTER_Z]}
          color="#ff9900"
          ink="#fff"
          label="SET PRICES"
          fontSize={0.16}
          onPress={startPricing}
        />
      )}
      {phase === "morning" && pricing && (
        <Button3D
          args={[1, 0.32, 0.08]}
          position={[0, 2, COUNTER_Z - 0.55]}
          rotation={[0, Math.PI, 0]}
          color="#0099ff"
          ink="#fff"
          label="DONE"
          fontSize={0.16}
          onPress={finishPricing}
        />
      )}
      {tutorial && <TutorialText text={tutorial.text} spot={tutorial.spot} />}
      {phase === "closing" && recapView && <DayRecap lines={recapView.lines} shown={recapView.shown} />}
      {crowd.map((item) => (
        <Shopper
          key={item.id}
          ref={(group) => attachBody(item.id, group)}
          barRef={(mesh) => attachBar(item.id, mesh)}
          color={item.color}
          want={item.want ? productById(item.want) : null}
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
            maxWidth={3.4}
            textAlign="center"
            position={[-2.6, 1.3, -4.12]}
            rotation={[0, Math.PI, 0]}
            anchorX="center"
            anchorY="middle"
          >
            {pickedMode === "endless"
              ? "Endless shop. No finish line.\nSurvive as many days as you can.\nRent climbs every night."
              : `Run the shop for ${modeDays(pickedMode)} days.\nStock up, set prices, serve customers.\nRent is due every night.`}
          </Text>
          {RUN_MODES.map((entry, index) => {
            const selected = pickedMode === entry.id;
            const bestForMode = bests[entry.id] ?? 0;
            return (
              <group key={entry.id}>
                <SolidBox
                  args={[1.7, 0.3, 0.6]}
                  color={selected ? "#ff9900" : "#d9dde3"}
                  position={[-2.6, 0.08, -3.1 + index * 0.72]}
                  onClick={(event) => {
                    event.stopPropagation();
                    setPickedMode(entry.id);
                    playSoundEffect(SFX.click, 0.5);
                  }}
                />
                <Text
                  color={selected ? "#fff" : "#123"}
                  fontSize={0.16}
                  position={[-2.6, 0.06, -3.1 + index * 0.72]}
                  rotation={[-Math.PI / 2, 0, 0]}
                  anchorX="center"
                  onClick={(event) => {
                    event.stopPropagation();
                    setPickedMode(entry.id);
                    playSoundEffect(SFX.click, 0.5);
                  }}
                >
                  {`${entry.label}${bestForMode > 0 ? ` · Best ${toScore(bestForMode)}` : ""}`}
                </Text>
              </group>
            );
          })}
        </>
      )}
    </>
  );
}

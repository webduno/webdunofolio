"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { Vector3, type Group, type Mesh, type PerspectiveCamera } from "three";
import { keepBest, pick, toScore } from "@/lib/v1/math/scalar.js";
import { GameHud } from "@/components/v1/GameHud";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore } from "@/components/v1/GameCore";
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
  PANTRY_X,
  PLOT_SPOTS,
  PantryTable,
  PizzaLights,
  PizzaRoom,
  TutorialText,
  type Carry,
  type TipSpot,
} from "./PizzaGardenActors";
import {
  BAKE_SECONDS,
  DAY_SECONDS,
  DAYS,
  DRY_LIMIT,
  MAX_PANTRY,
  PATIENCE,
  PIZZAS,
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

const BAD = "/v1/sfx/short/badbip.wav";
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
type Errand = { pizza: PizzaId; customerId: number; stage: "pantry" | "oven" | "bake" | "deliver"; bake: number };

type Shop = { day: number; cash: number; rep: number; score: number; pantry: Pantry; plots: Plot[] };
type CrowdItem = { id: number; color: string; order: PizzaId | null; label: boolean };

function freshShop(): Shop {
  return { day: 1, cash: START_CASH, rep: START_REP, score: 0, pantry: startPantry(), plots: emptyPlots() };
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
  const { playSoundEffect, showSnackbar } = useGameCore();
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
  const errand = useRef<Errand | null>(null);
  const gardenSpot = useRef<[number, number] | null>(null);
  const chefBody = useRef<Group>(null);
  const ovenBar = useRef<Mesh | null>(null);
  const [carrying, setCarrying] = useState<Carry>(null);
  const [baking, setBaking] = useState<PizzaId | null>(null);
  const [phase, setPhase] = useState<Phase>("start");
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

  const syncCrowd = () => {
    const front = inLine()[0];
    setCrowd(
      customers.current.map((customer) => ({
        id: customer.id,
        color: customer.color,
        order: customer.leaving ? null : customer.order,
        label: customer === front,
      }))
    );
  };

  const leave = (customer: Customer, repChange: number) => {
    customer.leaving = true;
    customer.path = [[EXIT_X, customer.z], ...EXIT_PATH];
    shop.current.rep = clampRep(shop.current.rep + repChange);
  };

  const dropErrand = () => {
    const task = errand.current;
    if (task?.stage === "oven") {
      pizzaById(task.pizza).needs.forEach((id) => {
        shop.current.pantry[id] += 1;
      });
    }
    errand.current = null;
    setCarrying(null);
    setBaking(null);
  };

  const startGame = () => {
    shop.current = freshShop();
    customers.current = [];
    chef.current = { x: CHEF_HOME[0], z: CHEF_HOME[1], facing: FACE_FRONT };
    errand.current = null;
    gardenSpot.current = null;
    setCarrying(null);
    setBaking(null);
    setPicking(null);
    shownSecond.current = DAY_SECONDS;
    syncShop();
    syncCrowd();
    setSeconds(DAY_SECONDS);
    goTo("morning");
    showSnackbar("Day 1. Plant the garden", 2400);
  };

  const handleStart = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    if (phaseRef.current === "morning" || phaseRef.current === "open") {
      playSoundEffect(BAD);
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
    playSoundEffect(BAD);
    showSnackbar(message, 3200);
  };

  const harvest = (plot: Plot) => {
    if (!plot.crop) return;
    const state = shop.current;
    const crop = cropById(plot.crop);
    const room = MAX_PANTRY - state.pantry[crop.id];
    if (room <= 0) {
      playSoundEffect(BAD, 0.5);
      showSnackbar(`The pantry is full of ${crop.name}`);
      return;
    }
    const picked = Math.min(room, crop.harvest);
    state.pantry[crop.id] += picked;
    Object.assign(plot, emptyPlot());
    showSnackbar(`Picked ${picked} ${crop.name}`, 1200);
    syncShop();
  };

  const tapPlot = (index: number) => {
    if (phaseRef.current !== "morning") return;
    const plot = shop.current.plots[index];
    const [x, z] = PLOT_SPOTS[index];
    gardenSpot.current = [x, z - 0.85];
    if (!plot.crop) {
      setPicking((current) => (current === index ? null : index));
      return;
    }
    setPicking(null);
    if (isRipe(plot)) {
      harvest(plot);
      return;
    }
    if (plot.watered) {
      showSnackbar("Already watered. It grows tonight", 1200);
      return;
    }
    plot.watered = true;
    reachTip(TIP_OPEN);
    syncShop();
  };

  const plant = (index: number, crop: Crop) => {
    if (phaseRef.current !== "morning") return;
    const state = shop.current;
    if (state.plots[index].crop) return;
    if (state.cash < crop.seedCost) {
      playSoundEffect(BAD, 0.5);
      showSnackbar("Not enough cash");
      return;
    }
    state.cash -= crop.seedCost;
    state.plots[index] = { crop: crop.id, age: 0, watered: false, dry: 0 };
    setPicking(null);
    reachTip(TIP_WATER);
    showSnackbar(`Planted ${crop.name}. Ready in ${crop.growDays} day${crop.growDays > 1 ? "s" : ""}`, 1400);
    syncShop();
  };

  const openShop = () => {
    if (phaseRef.current !== "morning") return;
    timeLeft.current = DAY_SECONDS;
    shownSecond.current = DAY_SECONDS;
    spawnTimer.current = 0.5;
    gardenSpot.current = null;
    setSeconds(DAY_SECONDS);
    setPicking(null);
    reachTip(TIP_SERVE);
    goTo("open");
    showSnackbar("Open! Customers are coming in", 2400);
  };

  const closeDay = () => {
    dropErrand();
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
    if (phaseRef.current !== "open") return;
    closeDay();
  };

  const serve = (id: PizzaId) => {
    if (phaseRef.current !== "open") return;
    const state = shop.current;
    const pizza = pizzaById(id);
    if (errand.current) {
      showSnackbar("The chef is busy. One pizza at a time", 1000);
      return;
    }
    const front = inLine()[0];
    if (!front || !front.checked) {
      showSnackbar("No one at the counter yet", 1000);
      return;
    }
    if (front.order !== id) {
      playSoundEffect(BAD, 0.5);
      front.patience -= 2;
      state.rep = clampRep(state.rep - 1);
      syncShop();
      showSnackbar(`They want ${pizzaById(front.order).name}`, 1200);
      return;
    }
    const missing = missingTopping(pizza, state.pantry);
    if (missing) {
      playSoundEffect(BAD, 0.5);
      showSnackbar(`Out of ${cropById(missing).name}`, 1200);
      return;
    }
    front.served = true;
    errand.current = { pizza: id, customerId: front.id, stage: "pantry", bake: 0 };
  };

  const handOver = (task: Errand) => {
    errand.current = null;
    setCarrying(null);
    const state = shop.current;
    const pizza = pizzaById(task.pizza);
    const customer = customers.current.find((item) => item.id === task.customerId && !item.leaving);
    if (!customer) {
      showSnackbar(`They left. The ${pizza.name} went cold`, 1200);
      return;
    }
    const tip = tipFor(customer.patience);
    state.cash += pizza.price + tip;
    state.score += pizza.price + tip;
    leave(customer, 2);
    reachTip(TIP_DONE);
    playSoundEffect(BAD, 0.25);
    showSnackbar(`Sold ${pizza.name} +$${pizza.price}${tip ? ` · $${tip} tip` : ""}`, 1200);
    syncShop();
    syncCrowd();
  };

  const runChef = (dt: number) => {
    const walker = chef.current;
    const task = errand.current;
    if (!task) {
      const spot = phaseRef.current === "morning" ? gardenSpot.current : null;
      if (spot) moveChef(walker, spot, FACE_BACK, dt);
      else moveChef(walker, CHEF_HOME, FACE_FRONT, dt);
      return;
    }
    const pizza = pizzaById(task.pizza);

    if (task.stage === "pantry") {
      if (!moveChef(walker, PANTRY_SPOT, FACE_BACK, dt)) return;
      pizza.needs.forEach((id) => {
        shop.current.pantry[id] -= 1;
      });
      task.stage = "oven";
      setCarrying({ kind: "toppings", colors: pizza.needs.map((id) => cropById(id).color) });
      syncShop();
      return;
    }

    if (task.stage === "oven") {
      if (!moveChef(walker, OVEN_SPOT, FACE_BACK, dt)) return;
      task.stage = "bake";
      task.bake = BAKE_SECONDS;
      setCarrying(null);
      setBaking(task.pizza);
      return;
    }

    if (task.stage === "bake") {
      task.bake -= dt;
      const bar = ovenBar.current;
      if (bar) {
        const done = Math.max(0.02, 1 - task.bake / BAKE_SECONDS);
        bar.scale.x = done;
        bar.position.x = -(1 - done) * OVEN_BAR * 0.5;
      }
      if (task.bake > 0) return;
      task.stage = "deliver";
      setBaking(null);
      setCarrying({ kind: "pizza", pizza });
      return;
    }

    if (!moveChef(walker, [QUEUE[0][0], LANE], FACE_FRONT, dt)) return;
    handOver(task);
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
        showSnackbar("A customer got tired of waiting", 1400);
        crowdChanged = true;
        shopChanged = true;
        return;
      }
      if (index !== 0 || !arrived || customer.checked) return;
      customer.checked = true;
      const missing = missingTopping(pizzaById(customer.order), state.pantry);
      if (!missing) return;
      leave(customer, -3);
      playSoundEffect(BAD, 0.5);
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
    if (phaseRef.current === "open") runShop(dt);
    runChef(dt);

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

  const attachOvenBar = (mesh: Mesh | null) => {
    ovenBar.current = mesh;
    if (!mesh) return;
    mesh.scale.x = 0.02;
    mesh.position.x = -OVEN_BAR * 0.49;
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
      </div>
    );
    return () => setHud(null);
  }, [best, ending, phase, seconds, setHud, view]);

  const dayTip = DAY_TIPS[view.day];
  const pickTutorial = () => {
    if (phase === "morning" && tip < TIP_SERVE) return TIPS[tip];
    if (phase === "morning" && dayTip) return { text: dayTip, spot: "garden" as const };
    if (phase === "open" && tip === TIP_SERVE) return TIPS[TIP_SERVE];
    return null;
  };
  const tutorial = pickTutorial();

  return (
    <>
      {phase === "start" ? <GameHud score={0} best={best} playing={false} prompt="Pizza" /> : null}
      <PizzaCamera phase={phase} />
      <PizzaLights />
      <PizzaRoom />
      <PantryTable pantry={view.pantry} />
      <Oven baking={baking ? pizzaById(baking) : null} barRef={attachOvenBar} />
      <Chef ref={chefBody} carrying={carrying} />
      {PIZZAS.map((pizza, index) => (
        <MenuPizza key={pizza.id} pizza={pizza} x={MENU_X[index]} onServe={() => serve(pizza.id)} />
      ))}
      {view.plots.map((plot, index) => (
        <GardenPlot
          key={index}
          plot={plot}
          index={index}
          picking={phase === "morning" && picking === index}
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

import { clamp, pick, randRange } from "@/lib/v1/math/scalar.js";

export type CropId = "tomato" | "basil" | "pepper";
export type PizzaId = "margherita" | "pepper" | "garden";

export type Crop = {
  id: CropId;
  name: string;
  color: string;
  seedCost: number;
  growDays: number;
  harvest: number;
};

export type Pizza = {
  id: PizzaId;
  name: string;
  price: number;
  needs: CropId[];
};

export const CROPS: Crop[] = [
  { id: "tomato", name: "Tomato", color: "#e63946", seedCost: 2, growDays: 2, harvest: 5 },
  { id: "basil", name: "Basil", color: "#2f8f46", seedCost: 1, growDays: 1, harvest: 4 },
  { id: "pepper", name: "Pepper", color: "#f4a300", seedCost: 2, growDays: 2, harvest: 4 },
];

export const PIZZAS: Pizza[] = [
  { id: "margherita", name: "Margherita", price: 6, needs: ["tomato", "basil"] },
  { id: "pepper", name: "Pepper", price: 7, needs: ["tomato", "pepper"] },
  { id: "garden", name: "Garden", price: 10, needs: ["tomato", "basil", "pepper"] },
];

export const DAYS = 7;
export const DAY_SECONDS = 45;
export const START_CASH = 20;
export const START_REP = 50;
export const MAX_PANTRY = 16;
export const PATIENCE = 18;
export const BAKE_SECONDS = 2;
export const BIG_OVEN_COST = 30;
export const BIG_OVEN_SLOTS = 2;
export const PLOT_COUNT = 6;
// Plants that go this many nights without water die.
export const DRY_LIMIT = 2;

export type Pantry = Record<CropId, number>;

export type Plot = {
  crop: CropId | null;
  age: number;
  watered: boolean;
  dry: number;
};

export function cropById(id: CropId) {
  return CROPS.find((crop) => crop.id === id) ?? CROPS[0];
}

export function pizzaById(id: PizzaId) {
  return PIZZAS.find((pizza) => pizza.id === id) ?? PIZZAS[0];
}

export function startPantry(): Pantry {
  return { tomato: 6, basil: 3, pepper: 3 };
}

export function emptyPlots(): Plot[] {
  return Array.from({ length: PLOT_COUNT }, () => ({ crop: null, age: 0, watered: false, dry: 0 }));
}

export function isRipe(plot: Plot) {
  return plot.crop !== null && plot.age >= cropById(plot.crop).growDays;
}

// The first topping the pantry is missing for this pizza, or null when it can be made.
export function missingTopping(pizza: Pizza, pantry: Pantry) {
  return pizza.needs.find((id) => pantry[id] <= 0) ?? null;
}

export function rentFor(day: number) {
  return 6 + day * 5;
}

export function clampRep(rep: number) {
  return clamp(rep, 0, 100);
}

// Better reputation brings customers in faster.
export function spawnGap(rep: number) {
  return clamp(4.4 - rep * 0.028, 2, 4.4) * randRange(0.75, 1.25);
}

// A tip for fast service, from how much patience the customer had left.
export function tipFor(patience: number) {
  if (patience > PATIENCE * 0.6) return 2;
  if (patience > PATIENCE * 0.3) return 1;
  return 0;
}

export function randomOrder(): PizzaId {
  return pick(PIZZAS).id;
}

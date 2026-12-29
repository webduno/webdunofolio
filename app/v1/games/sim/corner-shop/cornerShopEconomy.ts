import { clamp, pick, randRange } from "@/lib/v1/math/scalar.js";

export type ProductId = "apples" | "lemonade" | "bread" | "candy" | "milk" | "soap";

export type Product = {
  id: ProductId;
  name: string;
  color: string;
  ink: string;
  unitCost: number;
  packSize: number;
  packCost: number;
  fair: number;
  spoils: boolean;
  // The shop learns to sell this item on the morning of this day.
  unlockDay: number;
};

export const PRODUCTS: Product[] = [
  { id: "apples", name: "Apples", color: "#ff0000", ink: "#fff", unitCost: 1, packSize: 5, packCost: 5, fair: 3, spoils: false, unlockDay: 1 },
  { id: "lemonade", name: "Lemonade", color: "#ffd166", ink: "#123", unitCost: 2, packSize: 5, packCost: 10, fair: 5, spoils: false, unlockDay: 1 },
  { id: "bread", name: "Bread", color: "#c47a3a", ink: "#fff", unitCost: 3, packSize: 5, packCost: 12, fair: 6, spoils: true, unlockDay: 1 },
  { id: "candy", name: "Candy", color: "#ff7ab6", ink: "#fff", unitCost: 1, packSize: 5, packCost: 4, fair: 2, spoils: false, unlockDay: 2 },
  { id: "milk", name: "Milk", color: "#cfe8ff", ink: "#123", unitCost: 2, packSize: 5, packCost: 8, fair: 4, spoils: true, unlockDay: 3 },
  { id: "soap", name: "Soap", color: "#3fbf7f", ink: "#fff", unitCost: 4, packSize: 5, packCost: 17, fair: 8, spoils: false, unlockDay: 4 },
];

export const DAYS = 7;
export const DAY_SECONDS = 40;

// How long a run lasts: quick 3-day sprint, the classic 7-day week, or endless.
export type RunMode = "sprint" | "week" | "endless";

export const RUN_MODES: { id: RunMode; label: string; blurb: string; days: number | null }[] = [
  { id: "sprint", label: "3-Day Sprint", blurb: "Fast run", days: 3 },
  { id: "week", label: "7-Day Week", blurb: "The classic week", days: 7 },
  { id: "endless", label: "Endless", blurb: "No finish — how far can you get?", days: null },
];

export function isRunMode(value: unknown): value is RunMode {
  return value === "sprint" || value === "week" || value === "endless";
}

export function modeDays(mode: RunMode) {
  return RUN_MODES.find((entry) => entry.id === mode)?.days ?? null;
}

export function isFinalDay(mode: RunMode, day: number) {
  const days = modeDays(mode);
  return days !== null && day >= days;
}
export const START_CASH = 40;
export const START_REP = 50;
export const MAX_STOCK = 20;
export const MIN_PRICE = 1;
export const MAX_PRICE = 15;
export const PATIENCE = 15;

export type Stock = Record<ProductId, number>;

export function productById(id: ProductId) {
  return PRODUCTS.find((product) => product.id === id) ?? PRODUCTS[0];
}

export function emptyStock(): Stock {
  return { apples: 0, lemonade: 0, bread: 0, candy: 0, milk: 0, soap: 0 };
}

export function fairPrices(): Stock {
  return { apples: 3, lemonade: 5, bread: 6, candy: 2, milk: 4, soap: 8 };
}

export function rentFor(day: number) {
  // Rent climbs all week, then keeps rising more slowly in endless runs.
  return day <= DAYS ? 8 + day * 6 : 50 + day * 3;
}

export function clampRep(rep: number) {
  return clamp(rep, 0, 100);
}

// Better reputation brings customers in faster.
export function spawnGap(rep: number) {
  return clamp(3.6 - rep * 0.024, 1.4, 3.6) * randRange(0.7, 1.3);
}

// The most a new customer will pay. Better reputation lets prices stretch a little.
export function willingToPay(product: Product, rep: number) {
  return Math.round(product.fair * randRange(0.85, 1.5) * (0.85 + rep / 400));
}

export function isUnlocked(product: Product, day: number) {
  return product.unlockDay <= day;
}

export function randomWant(day: number): ProductId {
  return pick(PRODUCTS.filter((product) => isUnlocked(product, day))).id;
}

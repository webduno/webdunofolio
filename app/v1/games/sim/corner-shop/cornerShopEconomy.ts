import { clamp, pick, randRange } from "@/lib/v1/math/scalar.js";

export type ProductId = "apples" | "lemonade" | "bread";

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
};

export const PRODUCTS: Product[] = [
  { id: "apples", name: "Apples", color: "#ff0000", ink: "#fff", unitCost: 1, packSize: 5, packCost: 5, fair: 3, spoils: false },
  { id: "lemonade", name: "Lemonade", color: "#ffd166", ink: "#123", unitCost: 2, packSize: 5, packCost: 10, fair: 5, spoils: false },
  { id: "bread", name: "Bread", color: "#c47a3a", ink: "#fff", unitCost: 3, packSize: 5, packCost: 12, fair: 6, spoils: true },
];

export const DAYS = 7;
export const DAY_SECONDS = 40;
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
  return { apples: 0, lemonade: 0, bread: 0 };
}

export function fairPrices(): Stock {
  return { apples: 3, lemonade: 5, bread: 6 };
}

export function rentFor(day: number) {
  return 8 + day * 6;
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

export function randomWant(): ProductId {
  return pick(PRODUCTS).id;
}

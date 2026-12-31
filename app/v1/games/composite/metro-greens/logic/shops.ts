// shops — city Shop tiles borrow Corner Shop's stock/prices/customers.
// Pattern: sim/corner-shop/cornerShopEconomy.ts (PRODUCTS with pack restock,
// fairPrices, willingToPay, randomWant, PATIENCE). Pure logic; the component
// owns the open-phase state and runs sales, spawn timers, and patience.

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
  // The shops learn to sell this item on the morning of this day.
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

// Every newly placed Shop opens with one of each Day-1 staple on the
// counter, so the first customers can be served before buying packs.
export function starterStock(): Stock {
  return { apples: 1, lemonade: 1, bread: 1, candy: 0, milk: 0, soap: 0 };
}

export function fairPrices(): Stock {
  return { apples: 3, lemonade: 5, bread: 6, candy: 2, milk: 4, soap: 8 };
}

// Early days run at a trickle so the first shop is learnable: Day 1 spaces
// customers ~6x apart (one at a time), easing back to the normal pace by
// Day 5. Patience stretches with the pace so the lone early customer is
// never rushed out by the slow spawn timer.
export function dayPace(day: number) {
  if (day <= 1) return 6;
  if (day === 2) return 3.5;
  if (day === 3) return 2;
  if (day === 4) return 1.4;
  return 1;
}

export function shopperPatience(day: number) {
  return Math.min(45, PATIENCE * dayPace(day));
}

// Better reputation brings customers in faster; the day pace slows the
// trickle on the first days.
export function spawnGap(rep: number, day = 99) {
  return clamp(3.6 - rep * 0.024, 1.4, 3.6) * randRange(0.7, 1.3) * dayPace(day);
}

// How many shoppers may be active at once. Gradual pacing, like citizens:
// a brand-new shop in an empty town draws a trickle (1–2), and the crowd
// thickens as houses (residents who shop) and shops are added. Hard-capped
// so the counter queue never floods the board.
export const MAX_ACTIVE_SHOPPERS = 12;
export function maxActiveShoppers(population: number, shopCount: number, day = 99) {
  if (day <= 1) return 1;
  if (day === 2) return 2;
  if (day === 3) return 3;
  const fromHouses = 1 + Math.floor(population / 3);
  const fromShops = shopCount * 2;
  return Math.min(MAX_ACTIVE_SHOPPERS, Math.max(2, fromHouses + fromShops));
}

// The most a new customer will pay. Better reputation stretches prices a little.
export function willingToPay(product: Product, rep: number) {
  return Math.round(product.fair * randRange(0.85, 1.5) * (0.85 + rep / 400));
}

export function isUnlocked(product: Product, day: number) {
  return product.unlockDay <= day;
}

export function randomWant(day: number): ProductId {
  return pick(PRODUCTS.filter((product) => isUnlocked(product, day))).id;
}

// kitchens — Garden produce becomes pizza orders, Pizza Garden style.
// Pattern: sim/pizza-garden/pizzaGardenEconomy.ts (PIZZAS with needs[],
// missingTopping as first-missing, tipFor, BAKE_SECONDS, oven slots,
// spawnGap, clampRep). Pure logic; the component owns the open-phase state.

import { clamp, pick, randRange } from "@/lib/v1/math/scalar.js";
import type { Pantry } from "./gardens";

export type PizzaId = "margherita" | "pepper" | "garden";

export type Pizza = {
  id: PizzaId;
  name: string;
  price: number;
  needs: (keyof Pantry)[];
};

export const PIZZAS: Pizza[] = [
  { id: "margherita", name: "Margherita", price: 6, needs: ["tomato", "basil"] },
  { id: "pepper", name: "Pepper", price: 7, needs: ["tomato", "pepper"] },
  { id: "garden", name: "Garden", price: 10, needs: ["tomato", "basil", "pepper"] },
];

export const BAKE_SECONDS = 2;
export const BIG_OVEN_COST = 30;
export const BIG_OVEN_SLOTS = 2;
export const PATIENCE = 18;
export const START_OVEN_SLOTS = 1;

export function pizzaById(id: PizzaId) {
  return PIZZAS.find((pizza) => pizza.id === id) ?? PIZZAS[0];
}

// The first topping the pantry is missing for this pizza, or null when it can be made.
export function missingTopping(pizza: Pizza, pantry: Pantry) {
  return pizza.needs.find((id) => pantry[id] <= 0) ?? null;
}

export function clampRep(rep: number) {
  return clamp(rep, 0, 100);
}

// Early days run at a trickle so the first kitchen is learnable: Day 1
// spaces diners far apart (one at a time), easing back to the normal pace
// by Day 5. Mirrors the shop's dayPace (shops.ts) so both businesses ramp
// together. Patience stretches with the pace so the lone early diner is
// never rushed out by the slow spawn timer.
export function dayPace(day: number) {
  if (day <= 1) return 6;
  if (day === 2) return 3.5;
  if (day === 3) return 2;
  if (day === 4) return 1.4;
  return 1;
}

export function dinerPatience(day: number) {
  return Math.min(60, PATIENCE * dayPace(day));
}

// Better reputation brings diners in faster; the day pace slows the
// trickle on the first days.
export function spawnGap(rep: number, day = 99) {
  return clamp(4.4 - rep * 0.028, 2, 4.4) * randRange(0.75, 1.25) * dayPace(day);
}

// How many diners may be active at once. A brand-new kitchen in an empty
// town draws a trickle (1–3); the crowd thickens as houses (residents who
// dine) and gardens are added. Hard-capped so the counter queue never
// floods. Mirrors maxActiveShoppers (shops.ts), slightly tighter — the
// oven is the real bottleneck.
export const MAX_ACTIVE_DINERS = 8;
export function maxActiveDiners(population: number, gardenCount: number, day = 99) {
  if (day <= 1) return 1;
  if (day === 2) return 2;
  if (day === 3) return 3;
  const fromHouses = 1 + Math.floor(population / 4);
  const fromGardens = gardenCount;
  return Math.min(MAX_ACTIVE_DINERS, Math.max(2, fromHouses + fromGardens));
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

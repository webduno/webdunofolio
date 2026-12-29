// ponds — a Pond tile borrows Fishing's cast → nibble → reel fight.
// Pattern: sim/fishing/fishingEconomy.ts (FISH with weight/strength/stamina/
// range/points, zoneForDistance/zoneForPower, fishForZone, startFight,
// stepFight, pickZoneSpot, bite/nibble timers). Pure logic; the component
// owns the mini-game state during the open phase and sells landed fish.

import { clamp, randRange } from "@/lib/v1/math/scalar.js";

export type FishId = "minnow" | "sunfish" | "trout" | "catfish" | "bass" | "koi" | "golden";

export type Fish = {
  id: FishId;
  name: string;
  color: string;
  // Cash a landed fish sells for at the pond stall.
  value: number;
  // Deeper water unlocks bigger, pricier fish.
  minZone: number;
  // Chance weight once the zone qualifies.
  weight: number;
  // How hard this fish fights: pull speed and stamina.
  strength: number;
  stamina: number;
  // Reel-in distance the fight starts from.
  range: number;
  // Score for landing it.
  points: number;
};

export const FISH: Fish[] = [
  { id: "minnow", name: "Minnow", color: "#b9d9e8", value: 3, minZone: 0, weight: 40, strength: 0.55, stamina: 4, range: 7, points: 5 },
  { id: "sunfish", name: "Sunfish", color: "#ffd166", value: 6, minZone: 0, weight: 30, strength: 0.8, stamina: 6, range: 8, points: 10 },
  { id: "trout", name: "Trout", color: "#7dce82", value: 12, minZone: 1, weight: 26, strength: 1.1, stamina: 8, range: 9, points: 20 },
  { id: "catfish", name: "Catfish", color: "#8a8fa3", value: 18, minZone: 1, weight: 16, strength: 1.5, stamina: 10, range: 10, points: 30 },
  { id: "bass", name: "Bass", color: "#4fae62", value: 28, minZone: 2, weight: 18, strength: 1.7, stamina: 11, range: 11, points: 45 },
  { id: "koi", name: "Koi", color: "#ff8a65", value: 45, minZone: 2, weight: 8, strength: 2.0, stamina: 13, range: 12, points: 70 },
  { id: "golden", name: "Golden Koi", color: "#ffcc33", value: 120, minZone: 2, weight: 2, strength: 2.4, stamina: 16, range: 13, points: 150 },
];

export const ZONE_COUNT = 3;
export const ZONE_LABELS = ["Shallows", "Reeds", "Deep Pool"];
export const ZONE_COLORS = ["#7ec8e3", "#4aa8cc", "#2a7fb8"];

// How far the bobber lands from the dock edge for a given cast power (0..1).
export const CAST_MIN = 2.2;
export const CAST_MAX = 10;

export function zoneForDistance(distance: number) {
  const t = clamp((distance - CAST_MIN) / (CAST_MAX - CAST_MIN), 0, 1);
  return Math.min(ZONE_COUNT - 1, Math.floor(t * ZONE_COUNT));
}

export function zoneForPower(power: number) {
  return zoneForDistance(CAST_MIN + (CAST_MAX - CAST_MIN) * power);
}

export function fishForZone(zone: number): Fish {
  const pool = FISH.filter((fish) => fish.minZone <= zone);
  const total = pool.reduce((sum, fish) => sum + fish.weight, 0);
  let roll = Math.random() * total;
  for (const fish of pool) {
    roll -= fish.weight;
    if (roll <= 0) return fish;
  }
  return pool[0];
}

export function fishById(id: FishId) {
  return FISH.find((fish) => fish.id === id) ?? FISH[0];
}

export type Fight = {
  fish: Fish;
  // Remaining distance to the dock. 0 means landed.
  distance: number;
  tension: number;
  staminaLeft: number;
  // True while the fish is surging (pulling away) instead of resting.
  surging: boolean;
  phase: number;
};

export function startFight(fish: Fish): Fight {
  return {
    fish,
    distance: fish.range,
    tension: 0.25,
    staminaLeft: fish.stamina,
    surging: false,
    phase: randRange(0, Math.PI * 2),
  };
}

// One tick of the reel fight. `reeling` is true while the hold button is down.
// Hold to reel in distance while the fish rests; easing off drops tension and
// lets it recover a little. Reeling through a surge spikes tension — ease off.
// Returns "landed" | "snapped" | null.
export function stepFight(fight: Fight, reeling: boolean, dt: number): "landed" | "snapped" | null {
  const fish = fight.fish;
  const tired = 1 - fight.staminaLeft / fish.stamina;
  fight.phase += dt * (1.8 + tired * 1.2);
  fight.surging = Math.sin(fight.phase) > 0.15 - tired * 0.35;

  // Pull is small while resting, strong during a surge.
  const pull = fish.strength * (fight.surging ? randRange(0.9, 1.1) : 0.3);
  if (reeling) {
    // Reeling against a surge is what snaps lines.
    fight.tension += (fight.surging ? 0.55 + pull * 0.3 : 0.22 + pull * 0.06) * dt;
    fight.distance -= (3.0 - pull * 0.35) * dt;
    fight.staminaLeft = Math.max(0, fight.staminaLeft - dt * (fight.surging ? 0.35 : 1.0));
  } else {
    fight.tension -= 1.6 * dt;
    fight.distance += pull * 0.4 * dt;
    // Resting fish slowly regains stamina, so you cannot stall forever.
    if (!fight.surging) fight.staminaLeft = Math.min(fish.stamina, fight.staminaLeft + dt * 0.4);
  }

  fight.tension = clamp(fight.tension, 0, 1.3);
  fight.distance = clamp(fight.distance, 0, fish.range + 4);
  if (fight.tension >= 1) return "snapped";
  if (fight.distance <= 0) return "landed";
  return null;
}

export function pickZoneSpot(zone: number): { x: number; distance: number } {
  const span = (CAST_MAX - CAST_MIN) / ZONE_COUNT;
  const distance = CAST_MIN + zone * span + randRange(0.4, span - 0.4);
  const x = randRange(-3.4, 3.4);
  return { x, distance };
}

export function randomBiteDelay() {
  return randRange(2.4, 6.5);
}

export function randomNibbleGap() {
  return randRange(0.9, 1.6);
}

// Cash for a landed fish: its stall value, plus a calm-line bonus.
export function fishWorth(fish: Fish, tension: number) {
  return Math.round(fish.value * (1 + Math.max(0, 1 - tension) * 0.25));
}

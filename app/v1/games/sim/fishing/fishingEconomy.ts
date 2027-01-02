import { clamp, pick, randRange } from "@/lib/v1/math/scalar.js";

export type FishId = "minnow" | "sunfish" | "trout" | "catfish" | "bass" | "koi" | "golden";

export type Fish = {
  id: FishId;
  name: string;
  color: string;
 _value: number;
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
  { id: "minnow", name: "Minnow", color: "#b9d9e8", _value: 3, minZone: 0, weight: 40, strength: 0.55, stamina: 4, range: 7, points: 5 },
  { id: "sunfish", name: "Sunfish", color: "#ffd166", _value: 6, minZone: 0, weight: 30, strength: 0.8, stamina: 6, range: 8, points: 10 },
  { id: "trout", name: "Trout", color: "#7dce82", _value: 12, minZone: 1, weight: 26, strength: 1.1, stamina: 8, range: 9, points: 20 },
  { id: "catfish", name: "Catfish", color: "#8a8fa3", _value: 18, minZone: 1, weight: 16, strength: 1.5, stamina: 10, range: 10, points: 30 },
  { id: "bass", name: "Bass", color: "#4fae62", _value: 28, minZone: 2, weight: 18, strength: 1.7, stamina: 11, range: 11, points: 45 },
  { id: "koi", name: "Koi", color: "#ff8a65", _value: 45, minZone: 2, weight: 8, strength: 2.0, stamina: 13, range: 12, points: 70 },
  { id: "golden", name: "Golden Koi", color: "#ffcc33", _value: 120, minZone: 2, weight: 2, strength: 2.4, stamina: 16, range: 13, points: 150 },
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
export function stepFight(fight: Fight, reeling: boolean, dt: number, tensionFactor = 1): "landed" | "snapped" | null {
  const fish = fight.fish;
  const tired = 1 - fight.staminaLeft / fish.stamina;
  fight.phase += dt * (1.8 + tired * 1.2);
  fight.surging = Math.sin(fight.phase) > 0.15 - tired * 0.35;

  // Pull is small while resting, strong during a surge.
  const pull = fish.strength * (fight.surging ? randRange(0.9, 1.1) : 0.3);
  if (reeling) {
    // Reeling against a surge is what snaps lines. A stronger line (tensionFactor
    // < 1 from the tackle shop) slows the build without changing the payoff.
    fight.tension += (fight.surging ? 0.55 + pull * 0.3 : 0.22 + pull * 0.06) * tensionFactor * dt;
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

// ---- Tackle shop ------------------------------------------------------------
// Permanent upgrades bought with coins earned from catches. Each level raises
// the cost; levels are persisted in the save slot next to the coin wallet.

export type UpgradeId = "line" | "lure" | "rod";

export type UpgradeLevel = {
  cost: number;
  // Human-readable effect at this level.
  effect: string;
};

export type UpgradeDef = {
  id: UpgradeId;
  name: string;
  blurb: string;
  levels: UpgradeLevel[];
};

export const UPGRADES: UpgradeDef[] = [
  {
    id: "line",
    name: "Stronger Line",
    blurb: "Tension builds slower, so surging fish snap the line less often.",
    levels: [
      { cost: 30, effect: "Tension +45% slower" },
      { cost: 90, effect: "Tension +65% slower" },
      { cost: 220, effect: "Tension +80% slower" },
    ],
  },
  {
    id: "lure",
    name: "Bigger Lure",
    blurb: "Fish find your bait sooner after every cast.",
    levels: [
      { cost: 25, effect: "Bites 25% sooner" },
      { cost: 80, effect: "Bites 45% sooner" },
      { cost: 200, effect: "Bites 60% sooner" },
    ],
  },
  {
    id: "rod",
    name: "Premium Rod",
    blurb: "Every landed fish pays more coins.",
    levels: [
      { cost: 40, effect: "+50% coins per catch" },
      { cost: 120, effect: "+100% coins per catch" },
      { cost: 300, effect: "+175% coins per catch" },
    ],
  },
];

// Multiplier applied to tension build while reeling (1 = stock line).
export function lineTensionFactor(level: number) {
  return [1, 0.55, 0.35, 0.2][clamp(level, 0, 3)] ?? 1;
}

// Multiplier applied to the bite delay after a cast (1 = stock lure).
export function lureBiteFactor(level: number) {
  return [1, 0.75, 0.55, 0.4][clamp(level, 0, 3)] ?? 1;
}

// Coins paid for a landed fish, scaled by the rod level.
export function coinPayout(fish: Fish, rodLevel: number) {
  const multiplier = [1, 1.5, 2, 2.75][clamp(rodLevel, 0, 3)] ?? 1;
  return Math.round(fish._value * multiplier);
}

export function upgradeById(id: UpgradeId): UpgradeDef {
  return UPGRADES.find((upgrade) => upgrade.id === id) ?? UPGRADES[0];
}

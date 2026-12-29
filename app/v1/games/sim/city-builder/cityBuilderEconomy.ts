import { clamp } from "@/lib/v1/math/scalar.js";

export type TileKind = "empty" | "house" | "shop" | "park" | "road";
export type ToolId = "house" | "shop" | "park" | "road" | "bulldoze";

export type Building = {
  id: TileKind;
  name: string;
  cost: number;
  upkeep: number;
  // Income per night. Roads and parks earn nothing directly.
  income: number;
  // Citizens housed / jobs provided.
  houses: number;
  jobs: number;
  happiness: number;
  color: string;
  accent: string;
};

export const BUILDINGS: Building[] = [
  { id: "house", name: "House", cost: 12, upkeep: 1, income: 6, houses: 3, jobs: 0, happiness: 0, color: "#f3efe6", accent: "#e63946" },
  { id: "shop", name: "Shop", cost: 20, upkeep: 2, income: 14, houses: 0, jobs: 4, happiness: 1, color: "#ffd166", accent: "#0099ff" },
  { id: "park", name: "Park", cost: 8, upkeep: 1, income: 0, houses: 0, jobs: 0, happiness: 4, color: "#7dce82", accent: "#2f8f46" },
  { id: "road", name: "Road", cost: 4, upkeep: 0, income: 0, houses: 0, jobs: 0, happiness: 0, color: "#5c6770", accent: "#fff" },
];

export type Tool = Building | { id: "bulldoze"; name: string; cost: number };

export const TOOLS: Tool[] = [
  ...BUILDINGS,
  { id: "bulldoze", name: "Bulldoze", cost: 2 },
];

export function buildingById(id: TileKind) {
  return BUILDINGS.find((building) => building.id === id) ?? BUILDINGS[0];
}

export const GRID = 6;
// Clicks are accepted on the front half of the board (nearest the camera).
export const BACK_ROW_LOCK = 3;
export const START_CASH = 60;
export const START_HAPPINESS = 50;
export const BULLDOZE_COST = 2;
// A house or shop needs a road next to it to earn anything.
export const ROAD_BONUS = 1.5;

export function emptyGrid(): TileKind[][] {
  return Array.from({ length: GRID }, () => Array.from({ length: GRID }, () => "empty" as TileKind));
}

export function tileAt(grid: TileKind[][], x: number, z: number): TileKind {
  if (x < 0 || z < 0 || x >= GRID || z >= GRID) return "empty";
  return grid[z][x];
}

function neighbours(grid: TileKind[][], x: number, z: number) {
  return [
    tileAt(grid, x + 1, z),
    tileAt(grid, x - 1, z),
    tileAt(grid, x, z + 1),
    tileAt(grid, x, z - 1),
  ];
}

export function servedByRoad(grid: TileKind[][], x: number, z: number) {
  return neighbours(grid, x, z).includes("road");
}

export function nearPark(grid: TileKind[][], x: number, z: number) {
  return neighbours(grid, x, z).includes("park");
}

export type NightReport = {
  income: number;
  upkeep: number;
  houses: number;
  jobs: number;
  population: number;
  happiness: number;
  net: number;
};

// Everything a finished board pays (or costs) overnight.
export function nightReport(grid: TileKind[][], happiness: number): NightReport {
  let income = 0;
  let upkeep = 0;
  let houses = 0;
  let jobs = 0;
  let parkBonus = 0;
  for (let z = 0; z < GRID; z += 1) {
    for (let x = 0; x < GRID; x += 1) {
      const tile = grid[z][x];
      if (tile === "empty") continue;
      const building = buildingById(tile);
      upkeep += building.upkeep;
      houses += building.houses;
      jobs += building.jobs;
      if (tile === "park") parkBonus += building.happiness;
      if ((tile === "house" || tile === "shop") && servedByRoad(grid, x, z)) {
        income += building.income * ROAD_BONUS;
        if (nearPark(grid, x, z)) income += building.income * 0.5;
      }
    }
  }
  const workers = Math.min(houses, jobs);
  const employed = houses > 0 ? Math.round((workers / houses) * 100) : 0;
  const happinessNext = clamp(
    happiness + parkBonus - Math.max(0, houses - workers) * 0.6 - upkeep * 0.05,
    0,
    100,
  );
  return {
    income: Math.round(income),
    upkeep,
    houses,
    jobs,
    population: houses,
    happiness: Math.round(happinessNext),
    net: Math.round(income - upkeep),
  };
}

// Run lengths, mirroring Corner Shop: sprint, classic week, endless.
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

// The city must cover nightly upkeep; deeper into a run it gets pricier.
export function upkeepFor(day: number, mode: RunMode) {
  const base = 4 + day * 2;
  return mode === "endless" && day > 7 ? base + (day - 7) * 2 : base;
}

// Score for a finished run: lifetime earnings banked plus cash on hand.
export function finalScore(cash: number, earnedTotal: number) {
  return Math.max(0, cash) + earnedTotal;
}

// Corners and edges of the board are locked behind the front rows on purpose:
// click targets stay reachable from the standing camera.
export function isBuildable(z: number) {
  return z >= BACK_ROW_LOCK;
}

export function tileKey(x: number, z: number) {
  return `${x},${z}`;
}

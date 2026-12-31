// cityGrid — tiles, tools, adjacency, and the nightly report.
// Pattern: sim/city-builder/cityBuilderEconomy.ts (BUILDINGS, TOOLS, nightReport).
// Pure logic only: no React, no three.js. MetroGreensGame owns state and calls in.

export type TileKind = "empty" | "house" | "shop" | "park" | "road" | "garden" | "pond" | "depot" | "plaza" | "factory";

// One placeable thing on the grid. `houses`/`jobs` feed citizens; `income` is
// paid overnight when servedByRoad (x ROAD_BONUS, +50% near a park).
export type Building = {
  id: Exclude<TileKind, "empty">;
  name: string;
  // Emoji shown on the compact build chip (icon + price).
  icon: string;
  cost: number;
  upkeep: number;
  income: number;
  houses: number;
  jobs: number;
  happiness: number;
  color: string;
  accent: string;
  // Grid footprint in cells (width × depth). Default 1×1; the Garden is
  // physically bigger than one tile, so it occupies 1×2 (two cells deep).
  cells?: { w: number; d: number };
  // Toolbar category. "essential" (house/road/shop) gets a labelled chip on
  // the Essentials tab; everything else stays a compact icon+price chip on
  // the More buildings tab.
  category?: "essential" | "extras";
};

// Seeded from City Builder BUILDINGS; garden/pond/depot/plaza/factory extend
// the same shape so borrowed economies (Pizza Garden, Fishing, Dock Door,
// Echo Room, Robot Queue) plug into the same nightly report.
// Essentials lead the array (house/road/shop) so the labelled Essentials
// tab reads Road → House → Shop via ESSENTIAL_TOOLS below; extras follow
// on the More buildings tab.
export const BUILDINGS: Building[] = [
  { id: "house", name: "House", icon: "🏠", cost: 12, upkeep: 1, income: 6, houses: 3, jobs: 0, happiness: 0, color: "#f3efe6", accent: "#e63946", category: "essential" },
  { id: "shop", name: "Shop", icon: "🛒", cost: 20, upkeep: 2, income: 14, houses: 0, jobs: 4, happiness: 1, color: "#ffd166", accent: "#0099ff", category: "essential" },
  { id: "park", name: "Park", icon: "🌳", cost: 8, upkeep: 1, income: 0, houses: 0, jobs: 0, happiness: 4, color: "#7dce82", accent: "#2f8f46" },
  { id: "road", name: "Road", icon: "🛣️", cost: 4, upkeep: 0, income: 0, houses: 0, jobs: 0, happiness: 0, color: "#5c6770", accent: "#fff", category: "essential" },
  { id: "garden", name: "Garden", icon: "🥕", cost: 16, upkeep: 1, income: 10, houses: 0, jobs: 2, happiness: 2, color: "#8ac926", accent: "#ffca3a", cells: { w: 1, d: 2 } },
  { id: "pond", name: "Pond", icon: "🎣", cost: 18, upkeep: 1, income: 8, houses: 0, jobs: 1, happiness: 3, color: "#7ec8e3", accent: "#2a7fb8" },
  { id: "depot", name: "Depot", icon: "🚐", cost: 24, upkeep: 2, income: 12, houses: 0, jobs: 3, happiness: 0, color: "#c9d3dd", accent: "#123" },
  { id: "plaza", name: "Plaza", icon: "⛲", cost: 14, upkeep: 1, income: 4, houses: 0, jobs: 0, happiness: 5, color: "#e8e3d9", accent: "#ff9900" },
  { id: "factory", name: "Factory", icon: "🏭", cost: 30, upkeep: 3, income: 20, houses: 0, jobs: 6, happiness: -1, color: "#9aa3ad", accent: "#333" },
];

export type Tool = Building | { id: "bulldoze"; name: string; icon: string; cost: number };

export const TOOLS: Tool[] = [...BUILDINGS, { id: "bulldoze", name: "Bulldoze", icon: "🚜", cost: 2 }];

// Build-sheet tabs: essentials (road/house/shop) first — labelled chips —
// then every other building plus Bulldoze as compact chips on the second
// tab. Order follows the morning checklist (Road → House → Shop), not
// BUILDINGS order.
const ESSENTIAL_ORDER: TileKind[] = ["road", "house", "shop"];
export const ESSENTIAL_TOOLS: Tool[] = ESSENTIAL_ORDER.map((id) => TOOLS.find((tool) => tool.id === id)!).filter(Boolean);
export const EXTRA_TOOLS: Tool[] = TOOLS.filter((tool) => !ESSENTIAL_TOOLS.some((essential) => essential.id === tool.id));

export const GRID = 6;
// Front rows are clickable from the standing camera; back rows are locked
// behind, same compromise as City Builder.
export const BACK_ROW_LOCK = 3;
export const BULLDOZE_COST = 2;
// A served building earns x ROAD_BONUS overnight; near a park it earns +50% more.
export const ROAD_BONUS = 1.5;

export function buildingById(id: TileKind): Building {
  return BUILDINGS.find((building) => building.id === id) ?? BUILDINGS[0];
}

export function emptyGrid(): TileKind[][] {
  return Array.from({ length: GRID }, () => Array.from({ length: GRID }, () => "empty" as TileKind));
}

export function tileAt(grid: TileKind[][], x: number, z: number): TileKind {
  if (x < 0 || z < 0 || x >= GRID || z >= GRID) return "empty";
  return grid[z][x];
}

// Footprint cells for a building anchored at (x, z) — the anchor is the
// front-left cell; a 1×2 Garden extends one cell toward the back (z-1).
export function footprintCells(kind: TileKind, x: number, z: number): { x: number; z: number }[] {
  if (kind === "empty") return [];
  const cells = buildingById(kind).cells ?? { w: 1, d: 1 };
  const out: { x: number; z: number }[] = [];
  for (let dz = 0; dz < cells.d; dz += 1) {
    for (let dx = 0; dx < cells.w; dx += 1) {
      out.push({ x: x + dx, z: z - dz });
    }
  }
  return out;
}

// True when a building of `kind` anchored at (x, z) fits: every footprint
// cell is in bounds and empty (or already the same kind — re-tapping a
// placed wide building's own cells shouldn't read as "occupied").
export function canPlace(grid: TileKind[][], kind: TileKind, x: number, z: number): boolean {
  const cells = footprintCells(kind, x, z);
  if (cells.length === 0) return false;
  return cells.every((c) => c.x >= 0 && c.x < GRID && c.z >= 0 && c.z < GRID && (grid[c.z][c.x] === "empty" || grid[c.z][c.x] === kind));
}

// Anchor (front-left cell) of the building occupying (x, z). Wide buildings
// store their kind in every footprint cell; the footprint extends from the
// anchor toward smaller z, so the anchor is the largest z of the contiguous
// same-kind span at this x. Falls back to the tapped cell when the span
// doesn't match the footprint depth (e.g. two same-kind buildings adjacent
// in old saves).
export function buildingAnchor(grid: TileKind[][], x: number, z: number): { x: number; z: number } | null {
  const kind = tileAt(grid, x, z);
  if (kind === "empty") return null;
  const depth = (buildingById(kind).cells ?? { w: 1, d: 1 }).d;
  if (depth <= 1) return { x, z };
  let front = z;
  while (front + 1 < GRID && tileAt(grid, x, front + 1) === kind) front += 1;
  let back = z;
  while (back - 1 >= 0 && tileAt(grid, x, back - 1) === kind) back -= 1;
  if (front - back + 1 === depth) return { x, z: front };
  return { x, z };
}

function neighbours(grid: TileKind[][], x: number, z: number) {
  return [tileAt(grid, x + 1, z), tileAt(grid, x - 1, z), tileAt(grid, x, z + 1), tileAt(grid, x, z - 1)];
}

export function servedByRoad(grid: TileKind[][], x: number, z: number) {
  return neighbours(grid, x, z).includes("road");
}

export function nearPark(grid: TileKind[][], x: number, z: number) {
  return neighbours(grid, x, z).includes("park") || neighbours(grid, x, z).includes("plaza");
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
// Pattern: cityBuilderEconomy.nightReport — garden/pond/depot/factory income
// is fed by their own modules (gardens/ponds/depots) via the report's inputs.
// Wide buildings (cells > 1×1, e.g. the 1×2 Garden) count ONCE, at their
// anchor cell; their other footprint cells only contribute road/park
// adjacency.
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
      const anchor = buildingAnchor(grid, x, z);
      const isAnchor = anchor !== null && anchor.x === x && anchor.z === z;
      if (isAnchor) {
        upkeep += building.upkeep;
        houses += building.houses;
        jobs += building.jobs;
        if (tile === "park" || tile === "plaza") parkBonus += building.happiness;
      }
      if (tile === "house" || tile === "shop" || tile === "factory") {
        if (servedByRoad(grid, x, z)) {
          income += building.income * ROAD_BONUS;
          if (nearPark(grid, x, z)) income += building.income * 0.5;
        }
      }
    }
  }
  const workers = Math.min(houses, jobs);
  const happinessNext = Math.max(0, Math.min(100, happiness + parkBonus - Math.max(0, houses - workers) * 0.6 - upkeep * 0.05));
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

export function isBuildable(z: number) {
  return z >= BACK_ROW_LOCK;
}

export function tileKey(x: number, z: number) {
  return `${x},${z}`;
}

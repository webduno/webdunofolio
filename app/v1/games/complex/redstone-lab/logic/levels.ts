// levels — named goals with a fixed board and a score bonus.
// Pattern: SOUL.md Levels (authored set, then scale past the end).
// Presets are `fixed` cells (power blocks, lamps, obstacles) the player
// wires up with the rest of the catalogue. Lamps are the win condition.

import { emptyGrid, type Cell, type Grid } from "./simulation";

export type LevelDef = {
  level: number;
  name: string;
  goal: string;
  budget: number; // starting cash
  bonus: number; // score for lighting every lamp
  place: (grid: Grid) => void;
};

function put(grid: Grid, x: number, z: number, el: string, rot = 0, on = false) {
  const cell: Cell = { el, rot, on, fixed: true };
  grid[z][x] = cell;
}

const AUTHORED: LevelDef[] = [
  {
    level: 1,
    name: "First Spark",
    goal: "Light the lamp",
    budget: 40,
    bonus: 10,
    place: (grid) => {
      put(grid, 2, 6, "power");
      put(grid, 9, 6, "lamp");
    },
  },
  {
    level: 2,
    name: "Long Haul",
    goal: "Carry power across the board",
    budget: 55,
    bonus: 20,
    place: (grid) => {
      put(grid, 1, 6, "power");
      put(grid, 10, 6, "lamp");
      // A solid spine blocks the straight line — route around it.
      for (let x = 5; x <= 6; x += 1) {
        for (let z = 4; z <= 8; z += 1) put(grid, x, z, "solid");
      }
    },
  },
  {
    level: 3,
    name: "Twin Lamps",
    goal: "Split one source to two lamps",
    budget: 60,
    bonus: 30,
    place: (grid) => {
      put(grid, 6, 6, "power");
      put(grid, 3, 2, "lamp");
      put(grid, 9, 10, "lamp");
    },
  },
  {
    level: 4,
    name: "Dark Room",
    goal: "Light the lamp — but not with the switch",
    budget: 65,
    bonus: 40,
    place: (grid) => {
      put(grid, 2, 6, "switch", 0, true);
      put(grid, 6, 6, "not", 1); // faces +x toward the lamp
      put(grid, 9, 6, "lamp");
    },
  },
  {
    level: 5,
    name: "Torch Relay",
    goal: "Boost the signal with torches",
    budget: 70,
    bonus: 50,
    place: (grid) => {
      put(grid, 1, 6, "power");
      put(grid, 11, 6, "lamp");
    },
  },
  {
    level: 6,
    name: "Caldera",
    goal: "Light all three lamps",
    budget: 80,
    bonus: 60,
    place: (grid) => {
      put(grid, 6, 6, "power");
      put(grid, 2, 2, "lamp");
      put(grid, 10, 2, "lamp");
      put(grid, 6, 10, "lamp");
      put(grid, 5, 5, "solid");
      put(grid, 6, 5, "solid");
      put(grid, 7, 6, "solid");
      put(grid, 6, 7, "solid");
    },
  },
];

export function authoredLevelCount() {
  return AUTHORED.length;
}

// Endlessly scale past the authored set (SOUL.md Levels pattern).
export function levelConfig(level: number): LevelDef {
  const clamped = Math.max(1, Math.floor(level));
  if (clamped <= AUTHORED.length) return AUTHORED[clamped - 1];
  const step = clamped - AUTHORED.length;
  const last = AUTHORED[AUTHORED.length - 1];
  return {
    level: clamped,
    name: `${last.name} +${step}`,
    goal: "Light all three lamps",
    budget: last.budget + step * 10,
    bonus: last.bonus + step * 10,
    place: last.place,
  };
}

export function levelBoard(level: number): Grid {
  const grid = emptyGrid();
  levelConfig(level).place(grid);
  return grid;
}

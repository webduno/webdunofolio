// levels — named goals with a fixed board and a score bonus.
// Pattern: SOUL.md Levels (authored set, then scale past the end).
// Presets are `fixed` cells (power blocks, lamps, obstacles, pre-placed
// gates and the wires feeding them) the player completes the circuit
// around. Lamps are the win condition; preset switches stay flippable.
//
// Two design rules keep every puzzle honest:
//
// 1. Sealed pockets. A gated lamp's four neighbours are solid except the
//    fixed gate cell facing it, so the lamp can ONLY be lit through that
//    gate. No empty gap cell means no switch/wire cheese next to the lamp.
// 2. Per-level shop (`shop`). Early boards hide advanced tools entirely
//    (e.g. no switches in the wiring tutorials), so the intended lesson
//    cannot be bypassed with a $5 switch beside the lamp. (This is layer
//    two; layer one is that the Power Block is a fixture and never sold
//    at all.) Every solution fits its budget with change (verified
//    against the simulator).
//
// NOT pockets need care: a NOT passes power while its back cell is dark,
// so the back cell must START powered via fixed wires — otherwise the
// level would clear itself before the player touches anything.

import { emptyGrid, type Cell, type Grid } from "./simulation";

export type LevelDef = {
  level: number;
  name: string;
  goal: string;
  budget: number; // starting cash
  bonus: number; // score for lighting every lamp
  shop?: string[]; // element ids on sale; omit = the full shop kit
  place: (grid: Grid) => void;
};

function put(grid: Grid, x: number, z: number, el: string, rot = 0, on = false) {
  const cell: Cell = { el, rot, on, fixed: true };
  grid[z][x] = cell;
}

function wireRun(grid: Grid, cells: [number, number][]) {
  for (const [x, z] of cells) put(grid, x, z, "wire");
}

// Seal a lamp whose only open neighbour is the west cell, where a fixed
// gate sits facing +x (rot 1) straight at the lamp. North, south and east
// get fixed solids, leaving the gate as the lamp's only possible feeder.
function sealEastLamp(grid: Grid, x: number, z: number) {
  put(grid, x, z - 1, "solid");
  put(grid, x, z + 1, "solid");
  put(grid, x + 1, z, "solid");
}

// Shared shape for the one-gate lessons: gate at (8,6) facing the lamp at
// (9,6), with two preset switches on rows 5 and 7 for the player to wire
// into the gate's side cells (8,5) and (8,7).
function gatePocket(grid: Grid, gateId: string) {
  put(grid, 8, 6, gateId, 1);
  put(grid, 9, 6, "lamp");
  sealEastLamp(grid, 9, 6);
  put(grid, 2, 5, "switch", 0, true);
  put(grid, 2, 7, "switch", 0, true);
}

const AUTHORED: LevelDef[] = [
  {
    level: 1,
    name: "First Spark",
    goal: "Wire the power block to the lamp",
    budget: 15,
    bonus: 10,
    shop: ["wire"],
    place: (grid) => {
      put(grid, 2, 6, "power");
      put(grid, 9, 6, "lamp");
    },
  },
  {
    level: 2,
    name: "Long Haul",
    goal: "Route around the wall — the long way needs a repeater",
    budget: 40,
    bonus: 20,
    shop: ["wire", "repeater", "solid"],
    place: (grid) => {
      put(grid, 1, 6, "power");
      put(grid, 10, 6, "lamp");
      // A tall solid spine: the detour is 19 steps, past wire death (15),
      // so a repeater along the way is mandatory.
      for (let x = 5; x <= 6; x += 1) {
        for (let z = 2; z <= 9; z += 1) put(grid, x, z, "solid");
      }
    },
  },
  {
    level: 3,
    name: "Twin Lamps",
    goal: "Split one source to two lamps",
    budget: 25,
    bonus: 30,
    shop: ["wire"],
    place: (grid) => {
      put(grid, 6, 6, "power");
      put(grid, 3, 2, "lamp");
      put(grid, 9, 10, "lamp");
    },
  },
  {
    level: 4,
    name: "Dark Room",
    goal: "Watch the NOT gate: flip the switch OFF and the lamp lights",
    budget: 5,
    bonus: 40,
    shop: ["wire", "repeater", "not", "solid"],
    place: (grid) => {
      // The NOT intro (a deliberate one-action demo): fixed wires carry the
      // ON switch into the NOT's back cell (7,6), so the lamp stays dark.
      // Flipping the switch off darkens the back cell and the NOT passes
      // power straight into the lamp. This is the whole lesson — L11 asks
      // you to build the same idea from scratch.
      put(grid, 2, 6, "switch", 0, true);
      wireRun(grid, [
        [3, 6],
        [4, 6],
        [5, 6],
        [6, 6],
        [7, 6],
      ]);
      put(grid, 8, 6, "not", 1);
      put(grid, 9, 6, "lamp");
      sealEastLamp(grid, 9, 6);
    },
  },
  {
    level: 5,
    name: "Signal Relay",
    goal: "Snake the wire through both gaps — repeaters keep it alive",
    budget: 60,
    bonus: 50,
    shop: ["wire", "repeater"],
    place: (grid) => {
      // Two staggered walls force a 24-step snake; plain wire dies at 15,
      // so repeaters placed along the run (rotated at the bends) are the
      // only way through. No toggles in the shop — no lamp-side cheese.
      put(grid, 1, 6, "power");
      put(grid, 11, 6, "lamp");
      for (let z = 0; z <= 8; z += 1) put(grid, 4, z, "solid");
      for (let z = 3; z <= 11; z += 1) put(grid, 8, z, "solid");
    },
  },
  {
    level: 6,
    name: "Caldera",
    goal: "Light all three lamps",
    budget: 45,
    bonus: 60,
    shop: ["wire", "repeater"],
    place: (grid) => {
      // The solid cross around the power block leaves only the west exit —
      // every route starts by doubling back.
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
  {
    level: 7,
    name: "Double Lock",
    goal: "AND gate: wire BOTH switches into its sides",
    budget: 30,
    bonus: 70,
    shop: ["wire", "switch", "lever", "repeater", "and", "solid"],
    place: (grid) => {
      gatePocket(grid, "and");
    },
  },
  {
    level: 8,
    name: "Either / Or",
    goal: "XOR gate: exactly ONE side powered",
    budget: 30,
    bonus: 80,
    shop: ["wire", "switch", "lever", "repeater", "xor", "solid"],
    place: (grid) => {
      // Same board as Double Lock, different gate: wiring both switches
      // now keeps the lamp DARK — wire one side, or flip one switch off.
      gatePocket(grid, "xor");
    },
  },
  {
    level: 9,
    name: "Locked Out",
    goal: "One power block, two AND inputs — split the wire",
    budget: 30,
    bonus: 90,
    shop: ["wire", "repeater", "solid"],
    place: (grid) => {
      put(grid, 8, 6, "and", 1);
      put(grid, 9, 6, "lamp");
      sealEastLamp(grid, 9, 6);
      put(grid, 2, 6, "power");
    },
  },
  {
    level: 10,
    name: "Double Dark",
    goal: "Kill BOTH feeds — the NOT needs total darkness",
    budget: 5,
    bonus: 100,
    shop: ["wire", "repeater", "solid"],
    place: (grid) => {
      // Both switches start ON and both routes are fixed wires into the
      // NOT's back cell (7,6). Either feed alone keeps the back lit and
      // the lamp dark, so the player must flip BOTH switches off. (If the
      // top route were left unwired, flipping only the first switch would
      // clear the level — the L4 solution — so both routes are preset.)
      put(grid, 8, 6, "not", 1);
      put(grid, 9, 6, "lamp");
      sealEastLamp(grid, 9, 6);
      put(grid, 2, 6, "switch", 0, true);
      wireRun(grid, [
        [3, 6],
        [4, 6],
        [5, 6],
        [6, 6],
        [7, 6],
      ]);
      put(grid, 2, 2, "switch", 0, true);
      wireRun(grid, [
        [3, 2],
        [4, 2],
        [5, 2],
        [6, 2],
        [7, 2],
        [7, 3],
        [7, 4],
        [7, 5],
      ]);
    },
  },
  {
    level: 11,
    name: "The Vault",
    goal: "AND feeds NOT (a NAND): the lamp is dark only while BOTH switches are on",
    budget: 25,
    bonus: 110,
    shop: ["wire", "repeater", "not", "and", "solid"],
    place: (grid) => {
      // Fixed wires power both AND sides (6,5)/(6,7) from the two ON
      // switches. The AND output lands on the fixed wire at (7,6) — which
      // is the NOT's back cell — so it reads lit and the lamp stays dark
      // until one switch breaks the AND. (The wire matters: an empty cell
      // stores no power and the NOT would read it as permanently dark.)
      put(grid, 6, 6, "and", 1);
      put(grid, 7, 6, "wire");
      put(grid, 8, 6, "not", 1);
      put(grid, 9, 6, "lamp");
      sealEastLamp(grid, 9, 6);
      put(grid, 2, 5, "switch", 0, true);
      put(grid, 2, 7, "switch", 0, true);
      wireRun(grid, [
        [3, 5],
        [4, 5],
        [5, 5],
        [6, 5],
      ]);
      wireRun(grid, [
        [3, 7],
        [4, 7],
        [5, 7],
        [6, 7],
      ]);
    },
  },
  {
    level: 12,
    name: "Grand Circuit",
    goal: "Three lamps: straight wire, an AND split, and an XOR pocket",
    budget: 70,
    bonus: 120,
    shop: ["wire", "repeater", "solid"],
    place: (grid) => {
      put(grid, 6, 6, "power");
      // Straight lamp — plain wiring.
      put(grid, 2, 2, "lamp");
      // AND pocket (sides at (8,1) and (8,3)) — split the power to both.
      put(grid, 8, 2, "and", 1);
      put(grid, 9, 2, "lamp");
      sealEastLamp(grid, 9, 2);
      // XOR pocket (sides at (8,9) and (8,11)). The (8,11) side is fed by
      // fixed wires from a preset switch that starts OFF: wire power to
      // (8,9) only, or flip the switch — but not both.
      put(grid, 8, 10, "xor", 1);
      put(grid, 9, 10, "lamp");
      sealEastLamp(grid, 9, 10);
      put(grid, 3, 11, "switch", 0, false);
      wireRun(grid, [
        [4, 11],
        [5, 11],
        [6, 11],
        [7, 11],
        [8, 11],
      ]);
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
    goal: "Light every lamp",
    budget: last.budget + step * 10,
    bonus: last.bonus + step * 10,
    shop: last.shop,
    place: last.place,
  };
}

export function levelBoard(level: number): Grid {
  const grid = emptyGrid();
  levelConfig(level).place(grid);
  return grid;
}

// simulation — tick-based signal propagation over a flat grid.
// Pattern: pure step functions like composite logic modules (no React).
//
// Power is an integer 0..15. Sources inject 15. Wire decay is 1 per cell,
// so a plain wire dies after 15 cells — a repeater refreshes to 15, and a
// solid block is a pure insulator (walls truly wall things off). Directional elements
// (repeater, NOT gate) only feed the cell they face; AND/XOR gates read
// their two side cells and feed only the faced cell. Iteration runs to a
// fixed point (max ticks) so splits, loops and gates settle every frame.

import { elementById } from "./elements";

export const GRID = 12;
export const MAX_POWER = 15;
export const MAX_TICKS = 40;

// Fixed-point settle typically converges in a handful of ticks; allow an
// early exit once the board has been stable this many ticks in a row.
export const SETTLE_QUIET_TICKS = 3;

export type Cell = {
  el: string | null;
  rot: number; // 0..3 (0 = +z, 1 = +x, 2 = -z, 3 = -x)
  on: boolean; // toggle state (switch / lever; ignored for other kinds)
  fixed: boolean; // level preset: cannot be erased or overwritten (toggles stay clickable)
};

export type Grid = Cell[][];

export function emptyGrid(): Grid {
  return Array.from({ length: GRID }, () =>
    Array.from({ length: GRID }, () => ({ el: null, rot: 0, on: false, fixed: false })),
  );
}

export function cloneGrid(grid: Grid): Grid {
  return grid.map((row) => row.map((cell) => ({ ...cell })));
}

export function inBounds(x: number, z: number) {
  return x >= 0 && z >= 0 && x < GRID && z < GRID;
}

export function cellAt(grid: Grid, x: number, z: number): Cell | null {
  return inBounds(x, z) ? grid[z][x] : null;
}

// Direction vectors by facing index: 0 = +z, 1 = +x, 2 = -z, 3 = -x.
export const DIRS = [
  { x: 0, z: 1 },
  { x: 1, z: 0 },
  { x: 0, z: -1 },
  { x: -1, z: 0 },
] as const;

export function faceCell(x: number, z: number, rot: number) {
  const dir = DIRS[((rot % 4) + 4) % 4];
  return { x: x + dir.x, z: z + dir.z };
}

export function backCell(x: number, z: number, rot: number) {
  return faceCell(x, z, rot + 2);
}

// The two cells perpendicular to a facing — the input sides of AND/XOR gates.
export function sideCells(x: number, z: number, rot: number) {
  return [faceCell(x, z, rot + 1), faceCell(x, z, rot + 3)];
}

export function kindOf(cell: Cell | null): string {
  if (!cell?.el) return "";
  return elementById(cell.el)?.kind ?? "";
}

function gateInput(power: number[][], x: number, z: number) {
  return inBounds(x, z) ? power[z][x] : 0;
}

// Power emitted by cell (x,z) into a specific neighbour (tx,tz).
// Directional elements only feed the cell they face; the rest radiate.
// Toggles (switch/lever) and the power-block fixture radiate. Gates read
// their input cells from the shared `power` snapshot this tick.
// `power` is every cell's level from the previous tick.
function contributionTo(
  grid: Grid,
  power: number[][],
  x: number,
  z: number,
  tx: number,
  tz: number,
): number {
  const cell = cellAt(grid, x, z);
  if (!cell?.el) return 0;
  const kind = kindOf(cell);
  const here = power[z][x];

  switch (kind) {
    case "source":
      return MAX_POWER;
    case "toggle":
      return cell.on ? MAX_POWER : 0;
    case "wire":
      return here > 0 ? here - 1 : 0;
    case "repeater": {
      const face = faceCell(x, z, cell.rot);
      if (face.x !== tx || face.z !== tz) return 0;
      const back = backCell(x, z, cell.rot);
      const input = gateInput(power, back.x, back.z);
      return input > 0 ? MAX_POWER - 1 : 0;
    }
    case "not": {
      const face = faceCell(x, z, cell.rot);
      if (face.x !== tx || face.z !== tz) return 0;
      const back = backCell(x, z, cell.rot);
      const input = gateInput(power, back.x, back.z);
      return input === 0 ? MAX_POWER - 1 : 0;
    }
    case "and": {
      const face = faceCell(x, z, cell.rot);
      if (face.x !== tx || face.z !== tz) return 0;
      const [left, right] = sideCells(x, z, cell.rot);
      const a = gateInput(power, left.x, left.z) > 0;
      const b = gateInput(power, right.x, right.z) > 0;
      return a && b ? MAX_POWER - 1 : 0;
    }
    case "xor": {
      const face = faceCell(x, z, cell.rot);
      if (face.x !== tx || face.z !== tz) return 0;
      const [left, right] = sideCells(x, z, cell.rot);
      const a = gateInput(power, left.x, left.z) > 0;
      const b = gateInput(power, right.x, right.z) > 0;
      return a !== b ? MAX_POWER - 1 : 0;
    }
    case "solid":
      // Insulator: a solid cell stores whatever power flows in (so it can
      // be read as "this side is live") but never passes any on. Without
      // this, powered seal blocks leak around corners into lamps and
      // multi-cell walls conduct straight through.
      return 0;
    default:
      return 0;
  }
}

// Settle the whole board. Returns per-cell power; lamps read > 0 as lit.
export function simulate(grid: Grid): number[][] {
  let power: number[][] = Array.from({ length: GRID }, () =>
    Array.from({ length: GRID }, () => 0),
  );

  let quietTicks = 0;

  for (let tick = 0; tick < MAX_TICKS; tick += 1) {
    // Seed source/toggle cells to their emission so back-reads (repeater /
    // NOT), gate side-reads and wire decay see what a source actually puts
    // out, not what fed into it.
    const seeded: number[][] = power.map((row) => [...row]);
    for (let z = 0; z < GRID; z += 1) {
      for (let x = 0; x < GRID; x += 1) {
        const cell = grid[z][x];
        if (!cell.el) continue;
        const kind = kindOf(cell);
        if (kind === "source") seeded[z][x] = MAX_POWER;
        else if (kind === "toggle") seeded[z][x] = cell.on ? MAX_POWER : 0;
      }
    }

    const next: number[][] = seeded.map((row) => [...row]);
    let changed = false;

    for (let z = 0; z < GRID; z += 1) {
      for (let x = 0; x < GRID; x += 1) {
        if (!grid[z][x].el) {
          if (next[z][x] !== 0) {
            next[z][x] = 0;
            changed = true;
          }
          continue;
        }
        let best = 0;
        for (const dir of DIRS) {
          const nx = x + dir.x;
          const nz = z + dir.z;
          if (!inBounds(nx, nz)) continue;
          const value = contributionTo(grid, seeded, nx, nz, x, z);
          if (value > best) best = value;
        }
        const value = Math.min(MAX_POWER, best);
        if (value !== next[z][x]) {
          next[z][x] = value;
          changed = true;
        }
      }
    }

    power = next;
    if (!changed) {
      quietTicks += 1;
      if (quietTicks >= SETTLE_QUIET_TICKS) break;
    } else {
      quietTicks = 0;
    }
  }

  return power;
}

export function isLampLit(power: number[][], x: number, z: number) {
  return (power[z]?.[x] ?? 0) > 0;
}

export function lampStates(grid: Grid, power: number[][]) {
  const lamps: { x: number; z: number; lit: boolean }[] = [];
  for (let z = 0; z < GRID; z += 1) {
    for (let x = 0; x < GRID; x += 1) {
      if (kindOf(grid[z][x]) === "lamp") {
        lamps.push({ x, z, lit: isLampLit(power, x, z) });
      }
    }
  }
  return lamps;
}

export function allLampsLit(grid: Grid, power: number[][]) {
  const lamps = lampStates(grid, power);
  return lamps.length > 0 && lamps.every((lamp) => lamp.lit);
}

export function countLamps(grid: Grid) {
  let n = 0;
  for (const row of grid) for (const cell of row) if (kindOf(cell) === "lamp") n += 1;
  return n;
}

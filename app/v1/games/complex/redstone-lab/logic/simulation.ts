// simulation — tick-based signal propagation over a flat grid.
// Pattern: pure step functions like composite logic modules (no React).
//
// Power is an integer 0..15. Sources inject 15. Wire decay is 1 per cell,
// so a plain wire dies after 15 cells — a repeater refreshes to 15, a solid
// block leaks weakly (half strength) around its sides. Directional elements
// (torch, repeater, NOT gate) only feed the cell they face. Iteration runs
// to a fixed point (max ticks) so splits, loops and gates settle every frame.

import { elementById } from "./elements";

export const GRID = 12;
export const MAX_POWER = 15;
export const SOLID_LEAK = 7;
export const MAX_TICKS = 40;

export type Cell = {
  el: string | null;
  rot: number; // 0..3 (0 = +z, 1 = +x, 2 = -z, 3 = -x)
  on: boolean; // switch state (ignored for other kinds)
  fixed: boolean; // level preset: cannot be erased or overwritten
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

export function kindOf(cell: Cell | null): string {
  if (!cell?.el) return "";
  return elementById(cell.el)?.kind ?? "";
}

// Power emitted by cell (x,z) into a specific neighbour (tx,tz).
// Directional elements only feed the cell they face; the rest radiate.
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
    case "switch":
      return cell.on ? MAX_POWER : 0;
    case "torch": {
      const face = faceCell(x, z, cell.rot);
      return face.x === tx && face.z === tz ? MAX_POWER : 0;
    }
    case "wire":
      return here > 0 ? here - 1 : 0;
    case "repeater": {
      const face = faceCell(x, z, cell.rot);
      if (face.x !== tx || face.z !== tz) return 0;
      const back = backCell(x, z, cell.rot);
      const input = inBounds(back.x, back.z) ? power[back.z][back.x] : 0;
      return input > 0 ? MAX_POWER - 1 : 0;
    }
    case "not": {
      const face = faceCell(x, z, cell.rot);
      if (face.x !== tx || face.z !== tz) return 0;
      const back = backCell(x, z, cell.rot);
      const input = inBounds(back.x, back.z) ? power[back.z][back.x] : 0;
      return input === 0 ? MAX_POWER - 1 : 0;
    }
    case "solid":
      return here > SOLID_LEAK ? SOLID_LEAK : 0;
    default:
      return 0;
  }
}

// Settle the whole board. Returns per-cell power; lamps read > 0 as lit.
export function simulate(grid: Grid): number[][] {
  let power: number[][] = Array.from({ length: GRID }, () =>
    Array.from({ length: GRID }, () => 0),
  );

  for (let tick = 0; tick < MAX_TICKS; tick += 1) {
    // Seed source cells to their emission so back-reads (repeater / NOT) and
    // wire decay see what a source actually puts out, not what fed into it.
    const seeded: number[][] = power.map((row) => [...row]);
    for (let z = 0; z < GRID; z += 1) {
      for (let x = 0; x < GRID; x += 1) {
        const cell = grid[z][x];
        if (!cell.el) continue;
        const kind = kindOf(cell);
        if (kind === "source") seeded[z][x] = MAX_POWER;
        else if (kind === "switch") seeded[z][x] = cell.on ? MAX_POWER : 0;
        else if (kind === "torch") seeded[z][x] = MAX_POWER;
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
    if (!changed) break;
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

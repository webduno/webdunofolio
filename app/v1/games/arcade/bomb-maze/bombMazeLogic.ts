import { pick } from "@/lib/v1/math/scalar.js";

export const COLS = 13;
export const ROWS = 11;
export const CELL = 0.6;

export type Tile = "floor" | "wall" | "crate";
export type Power = "bomb" | "fire";
export type Dir = { x: number; z: number };
export type Mover = { x: number; z: number; tx: number; tz: number; t: number; dir: Dir };
export type Enemy = Mover & { id: number; alive: boolean };
export type Bomb = { id: number; x: number; z: number; fuse: number; range: number };
export type Flame = { id: number; cells: number[]; life: number };
export type Pickup = { cell: number; kind: Power };
export type StageData = { tiles: Tile[]; exit: number; hidden: Pickup[]; enemies: Enemy[] };
export type Blast = { cells: number[]; crates: number[]; bombs: Bomb[] };

export const DIRS: Dir[] = [
  { x: 0, z: -1 },
  { x: 0, z: 1 },
  { x: -1, z: 0 },
  { x: 1, z: 0 },
];
export const START_CELL = { x: 1, z: 1 };

export function cellIndex(x: number, z: number) {
  return z * COLS + x;
}

export function cellX(cell: number) {
  return cell % COLS;
}

export function cellZ(cell: number) {
  return Math.floor(cell / COLS);
}

export function inGrid(x: number, z: number) {
  return x >= 0 && x < COLS && z >= 0 && z < ROWS;
}

export function cellPos(x: number, z: number, y = 0): [number, number, number] {
  return [(x - (COLS - 1) / 2) * CELL, y, (z - (ROWS - 1) / 2) * CELL];
}

export function makeMover(x: number, z: number): Mover {
  return { x, z, tx: x, tz: z, t: 0, dir: { x: 0, z: 1 } };
}

export function isMoving(mover: Mover) {
  return mover.tx !== mover.x || mover.tz !== mover.z;
}

export function moverCell(mover: Mover) {
  if (mover.t < 0.5) return cellIndex(mover.x, mover.z);
  return cellIndex(mover.tx, mover.tz);
}

export function moverPos(mover: Mover): [number, number] {
  return [mover.x + (mover.tx - mover.x) * mover.t, mover.z + (mover.tz - mover.z) * mover.t];
}

export function startMove(mover: Mover, dir: Dir) {
  mover.tx = mover.x + dir.x;
  mover.tz = mover.z + dir.z;
  mover.t = 0;
  mover.dir = dir;
}

export function reverseMove(mover: Mover) {
  const { x, z } = mover;
  mover.x = mover.tx;
  mover.z = mover.tz;
  mover.tx = x;
  mover.tz = z;
  mover.t = 1 - mover.t;
  mover.dir = { x: -mover.dir.x, z: -mover.dir.z };
}

export function stepMover(mover: Mover, speed: number, dt: number) {
  if (!isMoving(mover)) return false;
  mover.t += speed * dt;
  if (mover.t < 1) return false;
  mover.x = mover.tx;
  mover.z = mover.tz;
  mover.t = 0;
  return true;
}

function shuffle<T>(list: T[]) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function isWall(x: number, z: number) {
  if (x === 0 || z === 0 || x === COLS - 1 || z === ROWS - 1) return true;
  return x % 2 === 0 && z % 2 === 0;
}

export function makeStage(stage: number): StageData {
  const density = Math.min(0.62, 0.42 + stage * 0.04);
  const tiles: Tile[] = [];
  for (let z = 0; z < ROWS; z += 1) {
    for (let x = 0; x < COLS; x += 1) {
      if (isWall(x, z)) {
        tiles.push("wall");
        continue;
      }
      // The start corner stays open so the first bomb has an escape.
      if (x + z <= 3) {
        tiles.push("floor");
        continue;
      }
      tiles.push(Math.random() < density ? "crate" : "floor");
    }
  }

  const crates = shuffle(tiles.flatMap((tile, cell) => (tile === "crate" ? [cell] : [])));
  const exit = crates[0] ?? cellIndex(COLS - 2, ROWS - 2);
  tiles[exit] = "crate";
  const hidden = crates.slice(1, 4).map((cell, index): Pickup => ({
    cell,
    kind: index % 2 === 0 ? "bomb" : "fire",
  }));

  const far = shuffle(
    tiles.flatMap((tile, cell) => (tile === "floor" && cellX(cell) + cellZ(cell) >= 8 ? [cell] : []))
  );
  const count = Math.min(2 + stage, 8);
  const enemies = far.slice(0, count).map((cell, index): Enemy => ({
    ...makeMover(cellX(cell), cellZ(cell)),
    id: stage * 100 + index,
    alive: true,
  }));

  return { tiles, exit, hidden, enemies };
}

export function blastCells(bomb: Bomb, tiles: Tile[], bombs: Bomb[]): Blast {
  const blast: Blast = { cells: [cellIndex(bomb.x, bomb.z)], crates: [], bombs: [] };
  for (const dir of DIRS) {
    for (let step = 1; step <= bomb.range; step += 1) {
      const x = bomb.x + dir.x * step;
      const z = bomb.z + dir.z * step;
      if (!inGrid(x, z)) break;
      const cell = cellIndex(x, z);
      if (tiles[cell] === "wall") break;
      blast.cells.push(cell);
      if (tiles[cell] === "crate") {
        blast.crates.push(cell);
        break;
      }
      const hit = bombs.find((other) => other.x === x && other.z === z);
      if (hit) {
        blast.bombs.push(hit);
        break;
      }
    }
  }
  return blast;
}

export function enemyDir(enemy: Enemy, isOpen: (x: number, z: number) => boolean): Dir | null {
  const options = DIRS.filter((dir) => isOpen(enemy.x + dir.x, enemy.z + dir.z));
  if (!options.length) return null;
  const keep = options.find((dir) => dir.x === enemy.dir.x && dir.z === enemy.dir.z);
  if (keep && Math.random() < 0.7) return keep;
  const forward = options.filter((dir) => dir.x !== -enemy.dir.x || dir.z !== -enemy.dir.z);
  return pick(forward.length ? forward : options) as Dir;
}

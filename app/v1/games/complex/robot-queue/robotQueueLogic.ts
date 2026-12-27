export type Cmd = "F" | "L" | "R" | "J";
export type Tile = "." | "#" | "o" | "c" | "G";
export type Spot = { x: number; z: number };
export type Pose = { x: number; z: number; dir: number };
export type Crash = "wall" | "pit" | null;
export type Level = {
  name: string;
  w: number;
  h: number;
  tiles: Tile[][];
  start: Pose;
  goal: Spot;
  batteries: Spot[];
  par: number;
  slots: number;
};

export const CMDS: Cmd[] = ["F", "L", "R", "J"];
export const DX = [0, 1, 0, -1];
export const DZ = [-1, 0, 1, 0];
export const MAX_SLOTS = 14;

const START_DIRS: Record<string, number> = { "^": 0, ">": 1, v: 2, "<": 3 };

const HANDMADE: { name: string; rows: string[] }[] = [
  {
    name: "Forward",
    rows: [
      ".....",
      "..G..",
      ".....",
      ".....",
      "..^..",
    ],
  },
  {
    name: "Turn",
    rows: [
      "......",
      ".G....",
      "......",
      "....#.",
      "....^.",
    ],
  },
  {
    name: "Crate hop",
    rows: [
      "..G....",
      "ccccc..",
      ".......",
      "...^...",
    ],
  },
  {
    name: "Battery",
    rows: [
      ".......",
      ".b...G.",
      ".......",
      "...#...",
      "...^...",
    ],
  },
  {
    name: "Mind the pit",
    rows: [
      "G.o.b",
      ".###.",
      ".o...",
      "...^.",
    ],
  },
  {
    name: "Maze run",
    rows: [
      ".o.#..G",
      ".#.c.#.",
      ".#...b.",
      ".##o##.",
      "...^...",
    ],
  },
];

export function parseLevel(name: string, rows: string[], extra = 2): Level {
  const tiles: Tile[][] = [];
  const batteries: Spot[] = [];
  let start: Pose = { x: 0, z: 0, dir: 0 };
  let goal: Spot = { x: 0, z: 0 };
  rows.forEach((row, z) => {
    tiles.push(
      [...row].map((char, x): Tile => {
        if (char in START_DIRS) {
          start = { x, z, dir: START_DIRS[char] };
          return ".";
        }
        if (char === "b") {
          batteries.push({ x, z });
          return ".";
        }
        if (char === "G") goal = { x, z };
        return char as Tile;
      })
    );
  });
  const level: Level = { name, w: rows[0].length, h: rows.length, tiles, start, goal, batteries, par: 0, slots: 0 };
  level.par = solve(level);
  level.slots = Math.min(MAX_SLOTS, level.par + extra);
  return level;
}

export function tileAt(level: Level, x: number, z: number): Tile {
  if (x < 0 || z < 0 || x >= level.w || z >= level.h) return "#";
  return level.tiles[z][x];
}

export function batteryAt(level: Level, x: number, z: number) {
  return level.batteries.findIndex((battery) => battery.x === x && battery.z === z);
}

export function step(level: Level, pose: Pose, cmd: Cmd): { pose: Pose; crash: Crash } {
  if (cmd === "L") return { pose: { ...pose, dir: (pose.dir + 3) % 4 }, crash: null };
  if (cmd === "R") return { pose: { ...pose, dir: (pose.dir + 1) % 4 }, crash: null };

  const reach = cmd === "J" ? 2 : 1;
  const x = pose.x + DX[pose.dir] * reach;
  const z = pose.z + DZ[pose.dir] * reach;
  if (cmd === "J" && tileAt(level, pose.x + DX[pose.dir], pose.z + DZ[pose.dir]) === "#") {
    return { pose, crash: "wall" };
  }
  const land = tileAt(level, x, z);
  if (land === "#" || land === "c") return { pose, crash: "wall" };
  if (land === "o") return { pose: { ...pose, x, z }, crash: "pit" };
  return { pose: { ...pose, x, z }, crash: null };
}

export function collect(level: Level, pose: Pose, mask: number) {
  const index = batteryAt(level, pose.x, pose.z);
  return index < 0 ? mask : mask | (1 << index);
}

export function solved(level: Level, pose: Pose, mask: number) {
  return pose.x === level.goal.x && pose.z === level.goal.z && mask === (1 << level.batteries.length) - 1;
}

export function solve(level: Level, maxDepth = MAX_SLOTS) {
  const seen = new Set<string>();
  let frontier = [{ pose: level.start, mask: 0 }];
  for (let depth = 1; depth <= maxDepth; depth += 1) {
    const next: typeof frontier = [];
    for (const state of frontier) {
      for (const cmd of CMDS) {
        const result = step(level, state.pose, cmd);
        if (result.crash) continue;
        const mask = collect(level, result.pose, state.mask);
        if (solved(level, result.pose, mask)) return depth;
        const key = `${result.pose.x},${result.pose.z},${result.pose.dir},${mask}`;
        if (seen.has(key)) continue;
        seen.add(key);
        next.push({ pose: result.pose, mask });
      }
    }
    frontier = next;
  }
  return -1;
}

function randomRows(w: number, h: number) {
  const grid = Array.from({ length: h }, () => Array.from({ length: w }, () => "."));
  const free = () => {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const x = Math.floor(Math.random() * w);
      const z = Math.floor(Math.random() * h);
      if (grid[z][x] === ".") return { x, z };
    }
    return null;
  };
  grid[h - 1][Math.floor(Math.random() * w)] = "^";
  grid[Math.floor(Math.random() * 2)][Math.floor(Math.random() * w)] = "G";
  const batteries = 1 + Math.floor(Math.random() * 2);
  for (let index = 0; index < batteries; index += 1) {
    const spot = free();
    if (spot) grid[spot.z][spot.x] = "b";
  }
  for (let z = 0; z < h; z += 1) {
    for (let x = 0; x < w; x += 1) {
      if (grid[z][x] !== ".") continue;
      const roll = Math.random();
      if (roll < 0.16) grid[z][x] = "#";
      else if (roll < 0.24) grid[z][x] = "c";
      else if (roll < 0.32) grid[z][x] = "o";
    }
  }
  return grid.map((row) => row.join(""));
}

export function levelAt(index: number): Level {
  if (index < HANDMADE.length) {
    const { name, rows } = HANDMADE[index];
    return parseLevel(name, rows, index < 2 ? 3 : 2);
  }
  for (let attempt = 0; attempt < 300; attempt += 1) {
    const level = parseLevel(`Sector ${index + 1}`, randomRows(6, 7));
    if (level.par >= 6 && level.par <= 12) return level;
  }
  const fallback = HANDMADE[HANDMADE.length - 1];
  return parseLevel(`Sector ${index + 1}`, fallback.rows);
}

export function handmadeCount() {
  return HANDMADE.length;
}

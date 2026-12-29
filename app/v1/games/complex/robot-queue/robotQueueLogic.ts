export type Cmd = "F" | "L" | "R" | "J";
export type Tile = "." | "#" | "o" | "c" | "G";
export type Spot = { x: number; z: number };
export type Pose = { x: number; z: number; dir: number };
export type Crash = "wall" | "pit" | null;
export type Level = {
  name: string;
  tip: string;
  w: number;
  h: number;
  tiles: Tile[][];
  start: Pose;
  goal: Spot;
  batteries: Spot[];
  par: number;
  slots: number;
  solution: Cmd[];
};

export const CMDS: Cmd[] = ["F", "L", "R", "J"];
export const DX = [0, 1, 0, -1];
export const DZ = [-1, 0, 1, 0];
export const MAX_SLOTS = 14;

const START_DIRS: Record<string, number> = { "^": 0, ">": 1, v: 2, "<": 3 };

const HANDMADE: { name: string; tip: string; rows: string[] }[] = [
  {
    name: "Forward",
    tip: "Jump covers 2 tiles — one jump reaches the pad.",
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
    tip: "Turn left, hop across, then turn right toward the pad.",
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
    tip: "Jump clears crates — walk under them and turn left.",
    rows: [
      "..G....",
      "ccccc..",
      ".......",
      "...^...",
    ],
  },
  {
    name: "Battery",
    tip: "You must touch the orange battery first. Jump is faster than walking — walking takes 12 moves, but you only have 10 slots!",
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
    tip: "Jump the pits, grab the battery, then land on the pad.",
    rows: [
      "G.o.b",
      ".###.",
      ".o...",
      "...^.",
    ],
  },
  {
    name: "Maze run",
    tip: "Jump the gaps and slip past the crates.",
    rows: [
      ".o.#..G",
      ".#.c.#.",
      ".#...b.",
      ".##o##.",
      "...^...",
    ],
  },
  {
    name: "Twin charge",
    tip: "Two batteries this time — collect both before the pad. Walking takes 12 moves; jumping fits in 14 with room to spare.",
    rows: [
      "G..b...",
      ".......",
      "..#....",
      ".b.....",
      "..^....",
    ],
  },
  {
    name: "Crate ring",
    tip: "The battery is locked inside the crates. Jump in, grab it, jump out.",
    rows: [
      "..G....",
      ".ccccc.",
      ".c.bc..",
      ".c...c.",
      ".ccccc.",
      "..^....",
    ],
  },
  {
    name: "Detour",
    tip: "The wall blocks the direct route — go around the left side first.",
    rows: [
      "....G..",
      "....#.#",
      "....#..",
      "b...#..",
      "..^....",
    ],
  },
  {
    name: "Zigzag",
    tip: "Weave between the walls: left jump, right hop, then sprint to the pad.",
    rows: [
      "b....G.",
      "..##...",
      ".......",
      "...##..",
      "..^....",
    ],
  },
  {
    name: "Key corner",
    tip: "Short and sweet — turn left, jump the wall line, turn right.",
    rows: [
      "G.....",
      "......",
      ".####.",
      "......",
      "..^...",
    ],
  },
  {
    name: "Staircase",
    tip: "Two jumps up, then across. Jumps land 2 tiles away — count carefully.",
    rows: [
      ".....G",
      "......",
      "..#...",
      "..#...",
      ".^....",
    ],
  },
];

export function parseLevel(name: string, rows: string[], extra = 2, tip = ""): Level {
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
  const level: Level = { name, tip, w: rows[0].length, h: rows.length, tiles, start, goal, batteries, par: 0, slots: 0, solution: [] };
  level.solution = solve(level);
  level.par = level.solution.length;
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

export function solve(level: Level, maxDepth = MAX_SLOTS): Cmd[] {
  if (solved(level, level.start, 0)) return [];
  const seen = new Set<string>([`${level.start.x},${level.start.z},${level.start.dir},0`]);
  let frontier = [{ pose: level.start, mask: 0, path: [] as Cmd[] }];
  for (let depth = 1; depth <= maxDepth; depth += 1) {
    const next: typeof frontier = [];
    for (const state of frontier) {
      for (const cmd of CMDS) {
        const result = step(level, state.pose, cmd);
        if (result.crash) continue;
        const mask = collect(level, result.pose, state.mask);
        const path = [...state.path, cmd];
        if (solved(level, result.pose, mask)) return path;
        const key = `${result.pose.x},${result.pose.z},${result.pose.dir},${mask}`;
        if (seen.has(key)) continue;
        seen.add(key);
        next.push({ pose: result.pose, mask, path });
      }
    }
    frontier = next;
  }
  return [];
}

// First move of a shortest solving program continuing the player's queued
// commands, or null when the queue already solves it / cannot be fixed within slots.
export function nextHint(level: Level, queue: Cmd[]): Cmd | null {
  let pose = level.start;
  let mask = 0;
  for (const cmd of queue) {
    const result = step(level, pose, cmd);
    if (result.crash) return null;
    pose = result.pose;
    mask = collect(level, pose, mask);
  }
  if (solved(level, pose, mask) || queue.length >= level.slots) return null;
  const seen = new Set<string>([`${pose.x},${pose.z},${pose.dir},${mask}`]);
  let frontier = [{ pose, mask, path: [] as Cmd[] }];
  const budget = level.slots - queue.length;
  for (let depth = 1; depth <= budget; depth += 1) {
    const next: typeof frontier = [];
    for (const state of frontier) {
      for (const cmd of CMDS) {
        const result = step(level, state.pose, cmd);
        if (result.crash) continue;
        const nextMask = collect(level, result.pose, state.mask);
        const path = [...state.path, cmd];
        if (solved(level, result.pose, nextMask)) return path[0];
        const key = `${result.pose.x},${result.pose.z},${result.pose.dir},${nextMask}`;
        if (seen.has(key)) continue;
        seen.add(key);
        next.push({ pose: result.pose, mask: nextMask, path });
      }
    }
    frontier = next;
  }
  return null;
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
    const { name, tip, rows } = HANDMADE[index];
    return parseLevel(name, rows, index < 2 ? 3 : 2, tip);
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

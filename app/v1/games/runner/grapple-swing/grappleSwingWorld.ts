import { randRange } from "@/lib/v1/math/scalar.js";

export const GRAVITY = 20;
export const PUMP = 4.5;
export const MAX_SPEED = 22;
export const GRAB_RANGE = 10;
export const MIN_ROPE = 2.5;
export const SAFE_GAP = 2.4;
export const REEL = 14;
export const LAVA_Y = 0.4;
export const GEM_REACH = 0.9;
export const START = { x: 0, y: 3.4 };
export const LAUNCH = { x: 7.5, y: 9 };
export const ANCHOR_POOL = 10;
export const GEM_POOL = 10;
export const SKYLINE_POOL = 14;
export const SKYLINE_GAP = 6;

export type Biome = {
  name: string;
  hazard: string;
  floor: string;
  skyline: [string, string];
  heightScale: number;
};

// The run is sectioned into biome chunks: only the look changes at a chunk
// boundary, the swing physics stay the same in every biome.
export const BIOME_LENGTH = 180;
export const BIOMES: Biome[] = [
  { name: "Lava Fields", hazard: "lava", floor: "#ff3b1f", skyline: ["#ece5e0", "#ddd3ca"], heightScale: 1 },
  { name: "Poison Pools", hazard: "poison", floor: "#ffcf1f", skyline: ["#f2efdb", "#e7e4bf"], heightScale: 0.85 },
  { name: "Ice Drift", hazard: "ice", floor: "#46b8ff", skyline: ["#e6f5ff", "#c9e7ff"], heightScale: 1.35 },
  { name: "Swamp", hazard: "swamp", floor: "#2fbf4f", skyline: ["#e2efe4", "#ccddc9"], heightScale: 0.75 },
];

export function biomeIndexAt(x: number): number {
  const segment = Math.max(0, Math.floor(x / BIOME_LENGTH));
  return segment % BIOMES.length;
}

// Named runs (levels). Each run is a distance goal; the run's starting biome
// rotates so later runs open in Poison / Ice / Swamp instead of always Lava.
export type RunLevel = {
  name: string;
  goal: number;
  biomeOffset: number;
};

export const RUN_LEVELS: RunLevel[] = [
  { name: "First Swing", goal: 250, biomeOffset: 0 },
  { name: "Poison Trail", goal: 350, biomeOffset: 2 },
  { name: "Ice Run", goal: 500, biomeOffset: 3 },
  { name: "Swamp Sprint", goal: 700, biomeOffset: 4 },
  { name: "Lava Loop", goal: 900, biomeOffset: 1 },
];

export function runLevelFor(level: number): RunLevel {
  const clamped = Math.max(1, Math.floor(level));
  if (clamped <= RUN_LEVELS.length) return RUN_LEVELS[clamped - 1];
  const step = clamped - RUN_LEVELS.length;
  const last = RUN_LEVELS[RUN_LEVELS.length - 1];
  return {
    name: `Lava Loop +${step}`,
    goal: last.goal + step * 200,
    biomeOffset: last.biomeOffset + step,
  };
}

export function biomeIndexForRun(x: number, level: number): number {
  const segment = Math.max(0, Math.floor(x / BIOME_LENGTH));
  const offset = runLevelFor(level).biomeOffset;
  return (segment + offset) % BIOMES.length;
}

export type Anchor = { x: number; y: number };
export type Gem = { x: number; y: number; taken: boolean };
export type Body = { x: number; y: number; vx: number; vy: number };

export function firstAnchor(): Anchor {
  return { x: 6, y: 9.5 };
}

export function nextAnchor(last: Anchor): Anchor {
  const stretch = Math.min(3, last.x / 200);
  return { x: last.x + randRange(6, 8.5) + stretch, y: randRange(8, 11.5) };
}

export function gemBetween(a: Anchor, b: Anchor): Gem | null {
  if (Math.random() > 0.65) return null;
  return {
    x: (a.x + b.x) * 0.5 + randRange(-1, 1),
    y: Math.min(a.y, b.y) - randRange(3.5, 5.5),
    taken: false,
  };
}

export function pickTarget(body: Body, anchors: Anchor[]) {
  let best: Anchor | null = null;
  let bestDist = GRAB_RANGE;
  for (const anchor of anchors) {
    if (anchor.x < body.x - 1.5) continue;
    const dist = Math.hypot(anchor.x - body.x, anchor.y - body.y);
    if (dist >= bestDist) continue;
    best = anchor;
    bestDist = dist;
  }
  return best;
}

export function stepBody(body: Body, rope: { anchor: Anchor; length: number } | null, dt: number) {
  body.vy -= GRAVITY * dt;
  if (rope) {
    const safe = Math.max(MIN_ROPE, rope.anchor.y - SAFE_GAP);
    if (rope.length > safe) rope.length = Math.max(safe, rope.length - REEL * dt);
    const rx = body.x - rope.anchor.x;
    const ry = body.y - rope.anchor.y;
    const len = Math.hypot(rx, ry) || 1;
    let tx = -ry / len;
    let ty = rx / len;
    if (tx * body.vx + ty * body.vy < 0) {
      tx = -tx;
      ty = -ty;
    }
    body.vx += tx * PUMP * dt;
    body.vy += ty * PUMP * dt;
  }
  const speed = Math.hypot(body.vx, body.vy);
  if (speed > MAX_SPEED) {
    body.vx *= MAX_SPEED / speed;
    body.vy *= MAX_SPEED / speed;
  }
  body.x += body.vx * dt;
  body.y += body.vy * dt;
  if (!rope) return;

  const dx = body.x - rope.anchor.x;
  const dy = body.y - rope.anchor.y;
  const dist = Math.hypot(dx, dy) || 1;
  if (dist <= rope.length) return;
  const nx = dx / dist;
  const ny = dy / dist;
  body.x = rope.anchor.x + nx * rope.length;
  body.y = rope.anchor.y + ny * rope.length;
  const outward = body.vx * nx + body.vy * ny;
  if (outward <= 0) return;
  body.vx -= nx * outward;
  body.vy -= ny * outward;
}

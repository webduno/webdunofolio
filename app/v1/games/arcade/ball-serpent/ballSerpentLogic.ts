import { clamp, pick } from "@/lib/v1/math/scalar.js";

export type BallColor = 0 | 1 | 2 | 3 | 4;

export const BALL_COLORS = ["#ff3b30", "#ffcc00", "#34c759", "#0a84ff", "#bf5af2"] as const;

export const BALL_R = 0.27;
export const BALL_DIAMETER = BALL_R * 2;
export const SPACING = BALL_DIAMETER * 0.98;

// Board footprint (x/z on the ground plane). The spiral path lives inside it.
export const BOARD_HALF = 5.6;
export const SHOOTER_POS: [number, number] = [0, 0.2];

export type PathPoint = { x: number; z: number };

/** Rounded-rectangle spiral: outer loop, then inner loop, ending at the center pit. */
export function buildSpiralPath(): PathPoint[] {
  // Three loops: the innermost must clear the frog (radius ~0.48 at the center)
  // plus a ball radius, so its half-height stays >= ~1.0.
  const layers = [
    { halfW: 4.9, halfH: 3.6, r: 1.1 },
    { halfW: 3.7, halfH: 2.5, r: 0.9 },
    { halfW: 2.5, halfH: 1.45, r: 0.7 },
  ];
  const pts: PathPoint[] = [];
  const push = (x: number, z: number) => {
    const last = pts[pts.length - 1];
    if (pts.length && last && Math.hypot(x - last.x, z - last.z) < 0.01) return;
    pts.push({ x, z });
  };
  const line = (x0: number, z0: number, x1: number, z1: number, step = 0.18) => {
    const dist = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(1, Math.ceil(dist / step));
    // Always include the start point so chained segments have no jump.
    for (let i = 0; i <= n; i += 1) {
      const t = i / n;
      push(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t);
    }
  };
  const arc = (cx: number, cz: number, r: number, a0: number, a1: number, step = 0.16) => {
    const sweep = Math.abs(a1 - a0);
    const n = Math.max(1, Math.ceil((sweep * r) / step));
    for (let i = 0; i <= n; i += 1) {
      const a = a0 + (a1 - a0) * (i / n);
      push(cx + Math.cos(a) * r, cz + Math.sin(a) * r);
    }
  };

  // Entry from the left edge into the outer loop (start heading +x along the top).
  // Screen top is -z when the camera looks down from +z, so the top row is z = -halfH.
  // Ends at the top-left arc start (-hw, -halfH) so the first top edge flows into it.
  line(-BOARD_HALF - 0.6, -layers[0].halfH, -(layers[0].halfW - layers[0].r), -layers[0].halfH);
  for (let li = 0; li < layers.length; li += 1) {
    const { halfW, halfH, r } = layers[li];
    const hw = halfW - r;
    const hh = halfH - r;
    // Top edge left -> right, right arc down, bottom edge right -> left, left arc up.
    // On the last layer we stop mid-left-arc area and dive to the pit instead.
    if (li < layers.length - 1) {
      line(-hw, -halfH, hw, -halfH);
      arc(hw, -hh, r, -Math.PI / 2, 0);
      line(halfW, -hh, halfW, hh);
      arc(hw, hh, r, 0, Math.PI / 2);
      line(hw, halfH, -hw, halfH);
      arc(-hw, hh, r, Math.PI / 2, Math.PI);
      line(-halfW, hh, -halfW, -hh);
      arc(-hw, -hh, r, Math.PI, Math.PI * 1.5);
      // Connector into the next inner loop. The arc ends at (-hw, -halfH) heading +x;
      // cut diagonally to the inner loop's top edge so the spiral stays continuous.
      const next = layers[li + 1];
      const nhw = next.halfW - next.r;
      line(-hw, -halfH, -nhw, -next.halfH);
    } else {
      line(-hw, -halfH, hw, -halfH);
      arc(hw, -hh, r, -Math.PI / 2, 0);
      line(halfW, -hh, halfW, hh);
      arc(hw, hh, r, 0, Math.PI / 2);
      line(hw, halfH, -hw, halfH);
      arc(-hw, hh, r, Math.PI / 2, Math.PI);
      line(-halfW, hh, -halfW, 0);
      // Dive to the center pit: the level ends when the head reaches here.
      line(-halfW, 0, SHOOTER_POS[0], SHOOTER_POS[1] + 0.55, 0.16);
    }
  }
  return pts;
}

export function pathLength(path: PathPoint[]): number[] {
  const cum = [0];
  for (let i = 1; i < path.length; i += 1) {
    const d = Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
    cum.push(cum[i - 1] + d);
  }
  return cum;
}

function segmentAt(path: PathPoint[], cum: number[], dist: number): number {
  const total = cum[cum.length - 1];
  const d = clamp(dist, 0, total);
  let lo = 0;
  let hi = cum.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (cum[mid] <= d) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export function pointAt(path: PathPoint[], cum: number[], dist: number): PathPoint {
  const i = segmentAt(path, cum, dist);
  if (i >= path.length - 1) return path[path.length - 1];
  const segLen = cum[i + 1] - cum[i];
  const t = segLen > 0 ? (clamp(dist, 0, cum[cum.length - 1]) - cum[i]) / segLen : 0;
  const a = path[i];
  const b = path[i + 1];
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
}

export function tangentAt(path: PathPoint[], cum: number[], dist: number): PathPoint {
  const i = Math.min(segmentAt(path, cum, dist), path.length - 2);
  const a = path[i];
  const b = path[i + 1];
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return { x: (b.x - a.x) / len, z: (b.z - a.z) / len };
}

export type ChainBall = { id: number; color: BallColor; dist: number };

let nextId = 1;

export type LevelConfig = {
  name: string;
  // How many of BALL_COLORS are in play on this level (3–5).
  colorCount: number;
  total: number;
  speed: number;
};

const NAMED_LEVELS: LevelConfig[] = [
  { name: "First Coil", colorCount: 3, total: 34, speed: 0.62 },
  { name: "Double Trouble", colorCount: 3, total: 42, speed: 0.68 },
  { name: "Triple Threat", colorCount: 4, total: 48, speed: 0.74 },
  { name: "Long Serpent", colorCount: 4, total: 56, speed: 0.8 },
  { name: "Rainbow Rush", colorCount: 5, total: 60, speed: 0.86 },
  { name: "Serpent’s Sprint", colorCount: 5, total: 68, speed: 0.93 },
  { name: "The Pit Beckons", colorCount: 5, total: 76, speed: 1.0 },
  { name: "Final Coil", colorCount: 5, total: 84, speed: 1.08 },
];

export function levelConfig(level: number): LevelConfig {
  const clamped = Math.max(1, Math.floor(level));
  if (clamped <= NAMED_LEVELS.length) return NAMED_LEVELS[clamped - 1];
  const step = clamped - NAMED_LEVELS.length;
  const last = NAMED_LEVELS[NAMED_LEVELS.length - 1];
  return {
    name: `Final Coil +${step}`,
    colorCount: 5,
    total: last.total + step * 6,
    speed: last.speed + step * 0.07,
  };
}

export const TOTAL_NAMED_LEVELS = NAMED_LEVELS.length;

function randomColor(colorCount: number, avoid?: BallColor): BallColor {
  let c = Math.floor(Math.random() * colorCount) as BallColor;
  if (avoid !== undefined && colorCount > 1) {
    while (c === avoid) c = Math.floor(Math.random() * colorCount) as BallColor;
  }
  return c;
}

/** Groups of 2-4 same-color balls, like Zuma. */
export function makeChain(total: number, colorCount: number): ChainBall[] {
  const balls: ChainBall[] = [];
  while (balls.length < total) {
    const color = randomColor(colorCount, balls.length ? balls[balls.length - 1].color : undefined);
    const run = Math.min(2 + Math.floor(Math.random() * 3), total - balls.length);
    for (let i = 0; i < run; i += 1) {
      balls.push({ id: nextId++, color, dist: 0 });
    }
  }
  balls.forEach((ball, i) => {
    ball.dist = -i * SPACING;
  });
  return balls;
}

export type InsertResult = {
  chain: ChainBall[];
  popped: number;
  combo: number;
};

/** Insert `color` into the chain at `index`; pop runs of 3+. Returns new chain + pop count. */
export function insertBall(chain: ChainBall[], index: number, color: BallColor, insertedDist: number): InsertResult {
  const at = clamp(index, 0, chain.length);
  const ball: ChainBall = { id: nextId++, color, dist: insertedDist };
  const next = [...chain.slice(0, at), ball, ...chain.slice(at)];
  const { chain: cleared, popped, combo } = resolveMatches(next);
  return { chain: cleared, popped, combo };
}

export function matchRunAround(chain: ChainBall[], index: number): { start: number; end: number } | null {
  if (index < 0 || index >= chain.length) return null;
  const color = chain[index].color;
  let start = index;
  let end = index;
  while (start > 0 && chain[start - 1].color === color) start -= 1;
  while (end < chain.length - 1 && chain[end + 1].color === color) end += 1;
  if (end - start + 1 < 3) return null;
  return { start, end };
}

export function resolveMatches(chain: ChainBall[]): InsertResult {
  let current = [...chain];
  let popped = 0;
  let combo = 0;
  for (;;) {
    let removed = false;
    for (let i = 0; i < current.length; i += 1) {
      const run = matchRunAround(current, i);
      if (!run) continue;
      popped += run.end - run.start + 1;
      combo += 1;
      current = [...current.slice(0, run.start), ...current.slice(run.end + 1)];
      removed = true;
      break;
    }
    if (!removed) break;
  }
  return { chain: current, popped, combo };
}

export function chainBallAt(chain: ChainBall[], proj: number): { index: number; side: number } | null {
  if (!chain.length) return null;
  let best = 0;
  let bestDiff = Infinity;
  chain.forEach((ball, i) => {
    const diff = Math.abs(ball.dist - proj);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = i;
    }
  });
  const side = proj >= chain[best].dist ? 1 : -1;
  return { index: best, side };
}

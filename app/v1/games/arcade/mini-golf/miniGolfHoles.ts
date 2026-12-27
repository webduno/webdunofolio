// Rects are centered on x / z with a width (x) and depth (z).
export type Rect = { x: number; z: number; w: number; d: number };
export type Gate = Rect & { period: number; offset: number };
export type Hole = {
  name: string;
  par: number;
  tee: [number, number];
  cup: [number, number];
  greens: Rect[];
  blocks?: Rect[];
  sand?: Rect[];
  water?: Rect[];
  gates?: Gate[];
};
export type WallSegment = { x: number; z: number; w: number; d: number };

export const BALL = 0.24;
export const BALL_R = BALL / 2;
export const WALL = 0.2;
export const MAX_EXTRA_STROKES = 4;

export const HOLES: Hole[] = [
  {
    name: "Straight Shot",
    par: 2,
    tee: [0, 0],
    cup: [0, 9.5],
    greens: [{ x: 0, z: 5, w: 3, d: 12 }],
  },
  {
    name: "Bumpers",
    par: 2,
    tee: [0, 0],
    cup: [0, 11.5],
    greens: [{ x: 0, z: 6, w: 3.4, d: 14 }],
    blocks: [
      { x: -0.8, z: 5, w: 1.8, d: 0.4 },
      { x: 0.8, z: 8.2, w: 1.8, d: 0.4 },
    ],
  },
  {
    name: "Dogleg",
    par: 3,
    tee: [0, 0],
    cup: [4.6, 7.5],
    greens: [
      { x: 0, z: 4, w: 3, d: 10 },
      { x: 3.25, z: 7.5, w: 4.5, d: 3 },
    ],
  },
  {
    name: "Beach",
    par: 3,
    tee: [0, 0],
    cup: [0.8, 11.5],
    greens: [{ x: 0, z: 6, w: 4, d: 14 }],
    sand: [{ x: 0, z: 6, w: 4, d: 2.4 }],
    blocks: [{ x: -0.9, z: 9.4, w: 2.2, d: 0.4 }],
  },
  {
    name: "Pond",
    par: 3,
    tee: [0, 0],
    cup: [0, 11.5],
    greens: [{ x: 0, z: 6, w: 4, d: 14 }],
    water: [{ x: 0, z: 6, w: 2.4, d: 2.4 }],
  },
  {
    name: "Gatekeeper",
    par: 2,
    tee: [0, 0],
    cup: [0, 11.5],
    greens: [{ x: 0, z: 6, w: 3, d: 14 }],
    gates: [{ x: 0, z: 6, w: 3, d: 0.35, period: 2.4, offset: 0 }],
  },
  {
    name: "Zigzag",
    par: 3,
    tee: [0, 0],
    cup: [1.3, 14],
    greens: [{ x: 0, z: 7, w: 5, d: 16 }],
    blocks: [
      { x: -1, z: 4, w: 3, d: 0.4 },
      { x: 1, z: 8, w: 3, d: 0.4 },
      { x: -1, z: 12, w: 3, d: 0.4 },
    ],
  },
  {
    name: "Islands",
    par: 3,
    tee: [0, 0],
    cup: [0, 13.5],
    greens: [{ x: 0, z: 7, w: 5, d: 16 }],
    water: [
      { x: -1.2, z: 5, w: 2.6, d: 2 },
      { x: 1.2, z: 9.5, w: 2.6, d: 2 },
    ],
  },
  {
    name: "The U",
    par: 4,
    tee: [0, 0],
    cup: [7, 0.5],
    greens: [
      { x: 0, z: 5, w: 3, d: 12 },
      { x: 3.5, z: 10, w: 10, d: 2.4 },
      { x: 7, z: 4.5, w: 3, d: 11 },
    ],
    sand: [{ x: 7, z: 4.5, w: 3, d: 1.6 }],
    gates: [{ x: 3.5, z: 10, w: 0.35, d: 2.4, period: 2.2, offset: 0.5 }],
  },
];

export function inRect(rect: Rect, x: number, z: number) {
  return Math.abs(x - rect.x) <= rect.w / 2 && Math.abs(z - rect.z) <= rect.d / 2;
}

function onGreen(hole: Hole, x: number, z: number) {
  return hole.greens.some((rect) => inRect(rect, x, z));
}

export function ballFits(hole: Hole, x: number, z: number) {
  return (
    onGreen(hole, x - BALL_R, z - BALL_R) &&
    onGreen(hole, x + BALL_R, z - BALL_R) &&
    onGreen(hole, x - BALL_R, z + BALL_R) &&
    onGreen(hole, x + BALL_R, z + BALL_R)
  );
}

export function ballTouches(rect: Rect, x: number, z: number) {
  return Math.abs(x - rect.x) < rect.w / 2 + BALL_R && Math.abs(z - rect.z) < rect.d / 2 + BALL_R;
}

export function gateDown(gate: Gate, time: number) {
  const cycle = (time / gate.period + gate.offset) % 1;
  return cycle < 0.55;
}

export function holeBounds(hole: Hole) {
  const minX = Math.min(...hole.greens.map((rect) => rect.x - rect.w / 2));
  const maxX = Math.max(...hole.greens.map((rect) => rect.x + rect.w / 2));
  const minZ = Math.min(...hole.greens.map((rect) => rect.z - rect.d / 2));
  const maxZ = Math.max(...hole.greens.map((rect) => rect.z + rect.d / 2));
  return { minX, maxX, minZ, maxZ };
}

const SAMPLE = 0.05;

// Walls go on every green edge that does not open onto another green.
export function wallSegments(hole: Hole): WallSegment[] {
  const segments: WallSegment[] = [];
  const outside = (x: number, z: number) => !onGreen(hole, x, z);

  for (const rect of hole.greens) {
    const left = rect.x - rect.w / 2;
    const right = rect.x + rect.w / 2;
    const near = rect.z - rect.d / 2;
    const far = rect.z + rect.d / 2;
    const edges = [
      { along: "x" as const, fixed: near, normal: -1, from: left, to: right },
      { along: "x" as const, fixed: far, normal: 1, from: left, to: right },
      { along: "z" as const, fixed: left, normal: -1, from: near, to: far },
      { along: "z" as const, fixed: right, normal: 1, from: near, to: far },
    ];

    for (const edge of edges) {
      const point = (t: number, push: number): [number, number] =>
        edge.along === "x"
          ? [t, edge.fixed + edge.normal * push]
          : [edge.fixed + edge.normal * push, t];
      let runStart: number | null = null;
      const close = (end: number) => {
        if (runStart === null) return;
        const startOpen = outside(...point(runStart - WALL, WALL / 2));
        const endOpen = outside(...point(end + WALL, WALL / 2));
        const a = runStart - (startOpen ? WALL : 0);
        const b = end + (endOpen ? WALL : 0);
        const [x, z] = point((a + b) / 2, WALL / 2);
        segments.push(
          edge.along === "x" ? { x, z, w: b - a, d: WALL } : { x, z, w: WALL, d: b - a }
        );
        runStart = null;
      };

      for (let t = edge.from; t <= edge.to + 1e-6; t += SAMPLE) {
        const open = outside(...point(t, SAMPLE));
        if (open && runStart === null) runStart = t;
        if (!open) close(t - SAMPLE);
      }
      close(edge.to);
    }
  }

  return segments;
}

export function holeResult(strokes: number, par: number) {
  if (strokes === 1) return { label: "Hole in one", points: 6 };
  const diff = strokes - par;
  if (diff <= -2) return { label: "Eagle", points: 5 };
  if (diff === -1) return { label: "Birdie", points: 4 };
  if (diff === 0) return { label: "Par", points: 3 };
  if (diff === 1) return { label: "Bogey", points: 2 };
  if (diff === 2) return { label: "Double bogey", points: 1 };
  return { label: `+${diff}`, points: 0 };
}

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
export type CourseTheme = {
  green: string;
  wall: string;
  ground: string;
  background: string;
  fog: string;
  sand: string;
  water: string;
  block: string;
  gate: string;
};
export type CourseDef = {
  id: string;
  name: string;
  tagline: string;
  theme: CourseTheme;
  holes: Hole[];
  unlockAfter?: number;
};

export const BALL = 0.24;
export const BALL_R = BALL / 2;
export const WALL = 0.2;
export const MAX_EXTRA_STROKES = 4;

const MEADOW_HOLES: Hole[] = [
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

const NEON_HOLES: Hole[] = [
  {
    name: "Afterglow",
    par: 2,
    tee: [0, 0],
    cup: [0, 10],
    greens: [{ x: 0, z: 5.5, w: 3.4, d: 13 }],
    sand: [{ x: 0, z: 3, w: 3.4, d: 2 }],
  },
  {
    name: "Laser Lane",
    par: 3,
    tee: [0, 0],
    cup: [0, 12],
    greens: [{ x: 0, z: 6.5, w: 4.4, d: 15 }],
    gates: [
      { x: 0, z: 4.5, w: 4.4, d: 0.35, period: 2.2, offset: 0 },
      { x: 0, z: 9, w: 4.4, d: 0.35, period: 2.2, offset: 0.5 },
    ],
  },
  {
    name: "Twin Ponds",
    par: 3,
    tee: [0, 0],
    cup: [0, 12.5],
    greens: [{ x: 0, z: 6.5, w: 5.4, d: 15 }],
    water: [
      { x: -1.4, z: 5, w: 2.4, d: 3.4 },
      { x: 1.4, z: 9.5, w: 2.4, d: 3.4 },
    ],
    blocks: [{ x: 0, z: 7.2, w: 1.6, d: 0.4 }],
  },
  {
    name: "Hairpin",
    par: 4,
    tee: [0, 0],
    cup: [0, 1],
    greens: [
      { x: 0, z: 4.5, w: 3, d: 11 },
      { x: 0, z: 10, w: 6, d: 3 },
      { x: 0, z: 5, w: 3, d: 10 },
    ],
    sand: [{ x: 0, z: 10, w: 6, d: 1.2 }],
    gates: [{ x: 0, z: 10, w: 0.35, d: 3, period: 2, offset: 0.25 }],
  },
  {
    name: "Bumper Alley",
    par: 3,
    tee: [0, 0],
    cup: [0, 13],
    greens: [{ x: 0, z: 7, w: 5, d: 16 }],
    blocks: [
      { x: -1.2, z: 4, w: 2.6, d: 0.4 },
      { x: 1.2, z: 7.2, w: 2.6, d: 0.4 },
      { x: -1.2, z: 10.4, w: 2.6, d: 0.4 },
    ],
  },
  {
    name: "The Serpent",
    par: 4,
    tee: [0, 0],
    cup: [7, 15],
    greens: [
      { x: 0, z: 4, w: 3, d: 10 },
      { x: 3.5, z: 8, w: 10, d: 3 },
      { x: 7, z: 12, w: 3, d: 11 },
    ],
    water: [{ x: 3.5, z: 8, w: 3, d: 3 }],
    sand: [{ x: 7, z: 12, w: 3, d: 2 }],
  },
  {
    name: "Double Gate",
    par: 3,
    tee: [0, 0],
    cup: [0, 13],
    greens: [{ x: 0, z: 7, w: 3.6, d: 16 }],
    gates: [
      { x: 0, z: 5, w: 3.6, d: 0.35, period: 2.6, offset: 0 },
      { x: 0, z: 9.5, w: 3.6, d: 0.35, period: 2.6, offset: 0.5 },
    ],
  },
  {
    name: "Nightfall",
    par: 4,
    tee: [0, 0],
    cup: [0, 1],
    greens: [
      { x: 0, z: 5, w: 3, d: 12 },
      { x: 4, z: 10, w: 11, d: 3 },
      { x: 8.5, z: 5.5, w: 3, d: 12 },
    ],
    blocks: [{ x: 4, z: 10, w: 2.2, d: 0.4 }],
    sand: [{ x: 8.5, z: 4, w: 3, d: 2 }],
  },
  {
    name: "Neon Finale",
    par: 4,
    tee: [0, 0],
    cup: [0, 14],
    greens: [{ x: 0, z: 7.5, w: 5.4, d: 17 }],
    water: [
      { x: -1.6, z: 5, w: 2.2, d: 2.6 },
      { x: 1.6, z: 9, w: 2.2, d: 2.6 },
      { x: -1.6, z: 12.4, w: 2.2, d: 2.2 },
    ],
    gates: [{ x: 0, z: 10.8, w: 5.4, d: 0.35, period: 2.4, offset: 0.2 }],
  },
];

const BEACH_HOLES: Hole[] = [
  {
    name: "First Tide",
    par: 2,
    tee: [0, 0],
    cup: [0, 10.5],
    greens: [{ x: 0, z: 5.5, w: 4.2, d: 13 }],
    water: [{ x: 0, z: 4.2, w: 4.2, d: 2 }],
  },
  {
    name: "Sandbar",
    par: 3,
    tee: [0, 0],
    cup: [-1.2, 12.5],
    greens: [{ x: 0, z: 6.5, w: 5, d: 15 }],
    sand: [{ x: 0, z: 7.5, w: 5, d: 4 }],
    water: [
      { x: -1.5, z: 12, w: 2, d: 3 },
      { x: 1.5, z: 5, w: 2, d: 2.6 },
    ],
  },
  {
    name: "Lagoon Bend",
    par: 3,
    tee: [0, 0],
    cup: [5.2, 8],
    greens: [
      { x: 0, z: 4.5, w: 3.4, d: 11 },
      { x: 2.8, z: 8, w: 7.6, d: 3.4 },
    ],
    water: [{ x: 0, z: 10, w: 3.4, d: 2 }],
    sand: [{ x: 5.2, z: 8, w: 2.6, d: 3.4 }],
  },
  {
    name: "Tide Gates",
    par: 3,
    tee: [0, 0],
    cup: [0, 13],
    greens: [{ x: 0, z: 7, w: 4.6, d: 16 }],
    gates: [
      { x: 0, z: 5, w: 4.6, d: 0.35, period: 2.4, offset: 0 },
      { x: 0, z: 9.5, w: 4.6, d: 0.35, period: 2.4, offset: 0.5 },
    ],
  },
  {
    name: "Breakwater",
    par: 3,
    tee: [0, 0],
    cup: [0, 13.5],
    greens: [{ x: 0, z: 7, w: 5.2, d: 16 }],
    blocks: [
      { x: -1.4, z: 4.6, w: 2.8, d: 0.4 },
      { x: 1.4, z: 7.8, w: 2.8, d: 0.4 },
      { x: -1.4, z: 11, w: 2.8, d: 0.4 },
    ],
  },
  {
    name: "The Hook",
    par: 4,
    tee: [0, 0],
    cup: [-6, 12],
    greens: [
      { x: 0, z: 4.5, w: 3.4, d: 11 },
      { x: -3, z: 10, w: 10, d: 3.2 },
      { x: -6, z: 6, w: 3.2, d: 12 },
    ],
    water: [{ x: -3, z: 10, w: 3, d: 3.2 }],
    sand: [{ x: -6, z: 6, w: 3.2, d: 2 }],
  },
  {
    name: "Shell Cove",
    par: 4,
    tee: [0, 0],
    cup: [0, 1],
    greens: [
      { x: 0, z: 5, w: 3.2, d: 12 },
      { x: 3.7, z: 10.5, w: 10.6, d: 3 },
      { x: 7.4, z: 5.5, w: 3.2, d: 12 },
    ],
    sand: [{ x: 7.4, z: 2.4, w: 3.2, d: 1.8 }],
    gates: [{ x: 3.7, z: 10.5, w: 0.35, d: 3, period: 2.2, offset: 0.4 }],
  },
  {
    name: "Twin Lagoons",
    par: 4,
    tee: [0, 0],
    cup: [0, 14],
    greens: [{ x: 0, z: 7.5, w: 5.6, d: 17 }],
    water: [
      { x: -1.7, z: 5.5, w: 2.4, d: 3 },
      { x: 1.7, z: 9.5, w: 2.4, d: 3 },
      { x: -1.7, z: 13.2, w: 2.4, d: 2.4 },
    ],
    blocks: [{ x: 0, z: 7.5, w: 2, d: 0.4 }],
  },
  {
    name: "Last Wave",
    par: 4,
    tee: [0, 0],
    cup: [6.5, 13],
    greens: [
      { x: 0, z: 4.5, w: 3.4, d: 11 },
      { x: 3.4, z: 8, w: 10.2, d: 3.2 },
      { x: 6.5, z: 11.5, w: 3.4, d: 10.4 },
    ],
    water: [
      { x: 0, z: 8.5, w: 3.4, d: 2.2 },
      { x: 6.5, z: 13, w: 3.4, d: 2.4 },
    ],
    gates: [{ x: 3.4, z: 8, w: 0.35, d: 3.2, period: 2.4, offset: 0.3 }],
  },
];

const VOLCANO_HOLES: Hole[] = [
  {
    name: "Ember Tee",
    par: 2,
    tee: [0, 0],
    cup: [0, 10],
    greens: [{ x: 0, z: 5.5, w: 3.6, d: 13 }],
    sand: [{ x: 0, z: 3.2, w: 3.6, d: 1.8 }],
  },
  {
    name: "Lava Lane",
    par: 3,
    tee: [0, 0],
    cup: [0, 12.5],
    greens: [{ x: 0, z: 6.5, w: 4.6, d: 15 }],
    water: [
      { x: -1.3, z: 5.5, w: 2, d: 3 },
      { x: 1.3, z: 9.5, w: 2, d: 3 },
    ],
    blocks: [{ x: 0, z: 7.5, w: 1.8, d: 0.4 }],
  },
  {
    name: "Ashfall",
    par: 3,
    tee: [0, 0],
    cup: [0, 13],
    greens: [{ x: 0, z: 7, w: 5.2, d: 16 }],
    sand: [
      { x: 0, z: 4.5, w: 5.2, d: 2.2 },
      { x: 0, z: 11, w: 5.2, d: 2.2 },
    ],
    blocks: [{ x: 0, z: 7.7, w: 3, d: 0.4 }],
  },
  {
    name: "Caldera",
    par: 4,
    tee: [0, 0],
    cup: [5.5, 12.5],
    greens: [
      { x: 0, z: 4.5, w: 3.2, d: 11 },
      { x: 2.9, z: 9.5, w: 9, d: 3.2 },
      { x: 5.5, z: 10, w: 3.2, d: 10 },
    ],
    water: [{ x: 2.9, z: 9.5, w: 2.8, d: 3.2 }],
    sand: [{ x: 5.5, z: 12.5, w: 3.2, d: 2 }],
  },
  {
    name: "Magma Gates",
    par: 3,
    tee: [0, 0],
    cup: [0, 13],
    greens: [{ x: 0, z: 7, w: 4.8, d: 16 }],
    gates: [
      { x: 0, z: 5, w: 4.8, d: 0.35, period: 2.2, offset: 0 },
      { x: 0, z: 9.5, w: 4.8, d: 0.35, period: 2.2, offset: 0.5 },
    ],
  },
  {
    name: "Obsidian",
    par: 3,
    tee: [0, 0],
    cup: [0, 13.5],
    greens: [{ x: 0, z: 7, w: 5.4, d: 16 }],
    blocks: [
      { x: -1.5, z: 4.8, w: 3, d: 0.4 },
      { x: 1.5, z: 8, w: 3, d: 0.4 },
      { x: -1.5, z: 11.2, w: 3, d: 0.4 },
    ],
  },
  {
    name: "Crater Rim",
    par: 4,
    tee: [0, 0],
    cup: [-5.5, 12],
    greens: [
      { x: 0, z: 4.5, w: 3.2, d: 11 },
      { x: -2.9, z: 10, w: 9, d: 3.2 },
      { x: -5.5, z: 6, w: 3.2, d: 12 },
    ],
    water: [{ x: -2.9, z: 10, w: 3, d: 3.2 }],
    sand: [{ x: -5.5, z: 6, w: 3.2, d: 2 }],
  },
  {
    name: "Eruption",
    par: 4,
    tee: [0, 0],
    cup: [0, 1],
    greens: [
      { x: 0, z: 5, w: 3.2, d: 12 },
      { x: 3.9, z: 10.5, w: 11, d: 3 },
      { x: 7.8, z: 5.5, w: 3.2, d: 12 },
    ],
    water: [{ x: 3.9, z: 10.5, w: 3.2, d: 3 }],
    sand: [{ x: 7.8, z: 2.4, w: 3.2, d: 1.8 }],
    gates: [{ x: 3.9, z: 10.5, w: 0.35, d: 3, period: 2, offset: 0.25 }],
  },
  {
    name: "Summit Finale",
    par: 4,
    tee: [0, 0],
    cup: [0, 14.5],
    greens: [{ x: 0, z: 7.5, w: 5.8, d: 17 }],
    water: [
      { x: -1.8, z: 5.5, w: 2.4, d: 3 },
      { x: 1.8, z: 9.5, w: 2.4, d: 3 },
      { x: -1.8, z: 13.4, w: 2.4, d: 2.2 },
    ],
    gates: [{ x: 0, z: 11.4, w: 5.8, d: 0.35, period: 2.4, offset: 0.2 }],
  },
];

const FROST_HOLES: Hole[] = [
  {
    name: "First Frost",
    par: 2,
    tee: [0, 0],
    cup: [0, 10],
    greens: [{ x: 0, z: 5.5, w: 3.6, d: 13 }],
    water: [{ x: 0, z: 3.2, w: 3.6, d: 1.8 }],
  },
  {
    name: "Ice Lane",
    par: 3,
    tee: [0, 0],
    cup: [0, 12.5],
    greens: [{ x: 0, z: 6.5, w: 4.6, d: 15 }],
    water: [
      { x: -1.3, z: 5.5, w: 2, d: 3 },
      { x: 1.3, z: 9.5, w: 2, d: 3 },
    ],
    blocks: [{ x: 0, z: 7.5, w: 1.8, d: 0.4 }],
  },
  {
    name: "Glacier",
    par: 3,
    tee: [0, 0],
    cup: [0, 13],
    greens: [{ x: 0, z: 7, w: 5.2, d: 16 }],
    sand: [
      { x: 0, z: 4.5, w: 5.2, d: 2.2 },
      { x: 0, z: 11, w: 5.2, d: 2.2 },
    ],
    blocks: [{ x: 0, z: 7.7, w: 3, d: 0.4 }],
  },
  {
    name: "Iceberg",
    par: 4,
    tee: [0, 0],
    cup: [5.5, 12.5],
    greens: [
      { x: 0, z: 4.5, w: 3.2, d: 11 },
      { x: 2.9, z: 9.5, w: 9, d: 3.2 },
      { x: 5.5, z: 10, w: 3.2, d: 10 },
    ],
    water: [{ x: 2.9, z: 9.5, w: 2.8, d: 3.2 }],
    sand: [{ x: 5.5, z: 12.5, w: 3.2, d: 2 }],
  },
  {
    name: "Frost Gates",
    par: 3,
    tee: [0, 0],
    cup: [0, 13],
    greens: [{ x: 0, z: 7, w: 4.8, d: 16 }],
    gates: [
      { x: 0, z: 5, w: 4.8, d: 0.35, period: 2.2, offset: 0 },
      { x: 0, z: 9.5, w: 4.8, d: 0.35, period: 2.2, offset: 0.5 },
    ],
  },
  {
    name: "Crevasse",
    par: 3,
    tee: [0, 0],
    cup: [0, 13.5],
    greens: [{ x: 0, z: 7, w: 5.4, d: 16 }],
    blocks: [
      { x: -1.5, z: 4.8, w: 3, d: 0.4 },
      { x: 1.5, z: 8, w: 3, d: 0.4 },
      { x: -1.5, z: 11.2, w: 3, d: 0.4 },
    ],
  },
  {
    name: "Aurora Rim",
    par: 4,
    tee: [0, 0],
    cup: [-5.5, 12],
    greens: [
      { x: 0, z: 4.5, w: 3.2, d: 11 },
      { x: -2.9, z: 10, w: 9, d: 3.2 },
      { x: -5.5, z: 6, w: 3.2, d: 12 },
    ],
    water: [{ x: -2.9, z: 10, w: 3, d: 3.2 }],
    sand: [{ x: -5.5, z: 6, w: 3.2, d: 2 }],
  },
  {
    name: "Whiteout",
    par: 4,
    tee: [0, 0],
    cup: [0, 1],
    greens: [
      { x: 0, z: 5, w: 3.2, d: 12 },
      { x: 3.9, z: 10.5, w: 11, d: 3 },
      { x: 7.8, z: 5.5, w: 3.2, d: 12 },
    ],
    water: [{ x: 3.9, z: 10.5, w: 3.2, d: 3 }],
    sand: [{ x: 7.8, z: 2.4, w: 3.2, d: 1.8 }],
    gates: [{ x: 3.9, z: 10.5, w: 0.35, d: 3, period: 2, offset: 0.25 }],
  },
  {
    name: "Polar Finale",
    par: 4,
    tee: [0, 0],
    cup: [0, 14.5],
    greens: [{ x: 0, z: 7.5, w: 5.8, d: 17 }],
    water: [
      { x: -1.8, z: 5.5, w: 2.4, d: 3 },
      { x: 1.8, z: 9.5, w: 2.4, d: 3 },
      { x: -1.8, z: 13.4, w: 2.4, d: 2.2 },
    ],
    gates: [{ x: 0, z: 11.4, w: 5.8, d: 0.35, period: 2.4, offset: 0.2 }],
  },
];

export const COURSES: CourseDef[] = [
  {
    id: "meadow",
    name: "Meadow",
    tagline: "Classic daylight golf",
    theme: {
      green: "#7dce82",
      wall: "#ff9900",
      ground: "#eef3f8",
      background: "#ffffff",
      fog: "#ffffff",
      sand: "#e8d2b0",
      water: "#0099ff",
      block: "#ff0000",
      gate: "#456",
    },
    holes: MEADOW_HOLES,
  },
  {
    id: "neon",
    name: "Neon Nights",
    tagline: "Glowing dark course",
    theme: {
      green: "#0e9f6e",
      wall: "#e879f9",
      ground: "#111827",
      background: "#0b1020",
      fog: "#0b1020",
      sand: "#facc15",
      water: "#22d3ee",
      block: "#f43f5e",
      gate: "#a78bfa",
    },
    holes: NEON_HOLES,
    unlockAfter: 3,
  },
  {
    id: "beach",
    name: "Beach Cove",
    tagline: "Lagoon hazards and shore putts",
    theme: {
      green: "#3ec97e",
      wall: "#f97316",
      ground: "#fde68a",
      background: "#fef3c7",
      fog: "#fef3c7",
      sand: "#fbbf24",
      water: "#06b6d4",
      block: "#0ea5e9",
      gate: "#0369a1",
    },
    holes: BEACH_HOLES,
    unlockAfter: 1,
  },
  {
    id: "volcano",
    name: "Volcano",
    tagline: "Lava lakes and ash traps",
    theme: {
      green: "#4d7c0f",
      wall: "#78716c",
      ground: "#292524",
      background: "#1c1917",
      fog: "#1c1917",
      sand: "#a8a29e",
      water: "#f97316",
      block: "#dc2626",
      gate: "#facc15",
    },
    holes: VOLCANO_HOLES,
    unlockAfter: 5,
  },
  {
    id: "frostbite",
    name: "Frostbite",
    tagline: "Icy lakes and whiteout putts",
    theme: {
      green: "#a5d8e6",
      wall: "#2563eb",
      ground: "#f0f9ff",
      background: "#e0f2fe",
      fog: "#e0f2fe",
      sand: "#ffffff",
      water: "#0284c7",
      block: "#38bdf8",
      gate: "#0369a1",
    },
    holes: FROST_HOLES,
    unlockAfter: 7,
  },
];

export const HOLES = MEADOW_HOLES;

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

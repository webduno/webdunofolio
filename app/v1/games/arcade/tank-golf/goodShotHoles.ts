export type Range = [number, number];
export type Area = { minX: number; maxX: number; minZ: number; maxZ: number };
/** Walls end the shot on contact, so they must be cleared with a lob. `y` is the base height (for walls on platforms). */
export type Wall = { x: number; z: number; w: number; h: number; d: number; y?: number };
/** Water counts as a miss when the ball lands or rolls into it. `y` is the surface it sits on. */
export type Pond = { x: number; z: number; w: number; d: number; y?: number };
/** Sand kills the bounce and slows the roll to a stop. `y` is the surface it sits on. */
export type Sand = { x: number; z: number; w: number; d: number; y?: number };
/** Trees block low shots like walls. Lob over them. `y` is the surface it grows from. */
export type Tree = { x: number; z: number; y?: number };
/** Bumpers bounce the ball back instead of ending the shot. `y` is the surface it sits on. */
export type Bumper = { x: number; z: number; y?: number };
/** A raised flat surface the ball can land on, bounce on, and roll across. Top is at `y + h`. */
export type Platform = { x: number; z: number; w: number; d: number; h: number; y?: number };
export type RampDir = "north" | "south" | "east" | "west";
/** A wedge surface rising from `y` to `y + h` in `dir` (default north, toward the goal). */
export type Ramp = { x: number; z: number; w: number; d: number; h: number; dir?: RampDir; y?: number };
/** One end of a portal pair. `y` is the surface height the gate stands on. */
export type PortalPoint = { x: number; z: number; y?: number };
/** Bidirectional gates: flying or rolling through one end exits the other, velocity preserved. */
export type PortalPair = { a: PortalPoint; b: PortalPoint; r?: number };
export type WindMode = "calm" | "gusty" | "headwind" | "tailwind" | "sideways";

export type HoleMap = {
  name: string;
  fairway: Area;
  fairwayColor: string;
  goalX: Range;
  goalZ: Range;
  wind: Range;
  walls: Wall[];
  ponds: Pond[];
  sands?: Sand[];
  trees?: Tree[];
  bumpers?: Bumper[];
  platforms?: Platform[];
  ramps?: Ramp[];
  portals?: PortalPair[];
  windMode?: WindMode;
  goalSize?: number;
  shots?: number;
};

export const HOLES: HoleMap[] = [
  {
    name: "Ramp Rise",
    fairway: { minX: -3.1, maxX: 3.1, minZ: -1.5, maxZ: 18 },
    fairwayColor: "#eef3e6",
    goalX: [-0.6, 0.6],
    goalZ: [11.6, 12.4],
    wind: [0.15, 0.7],
    walls: [],
    ponds: [],
    ramps: [{ x: 0, z: 5.8, w: 2.6, d: 2.4, h: 1.1 }],
    platforms: [{ x: 0, z: 8.2, w: 2.6, d: 2.6, h: 1.1 }],
    trees: [
      { x: -2.4, z: 5 },
      { x: 2.4, z: 6.5 },
    ],
  },
  {
    name: "Twin Towers",
    fairway: { minX: -3.1, maxX: 3.1, minZ: -1.5, maxZ: 18 },
    fairwayColor: "#f3efe6",
    goalX: [-0.7, 0.7],
    goalZ: [12.2, 13.2],
    wind: [0.2, 0.9],
    walls: [],
    ponds: [],
    platforms: [
      { x: -1.6, z: 8.5, w: 2.2, d: 2.6, h: 1.4 },
      { x: 1.6, z: 11.5, w: 2.2, d: 2.6, h: 1.4 },
    ],
    ramps: [
      { x: -1.6, z: 6.4, w: 2.2, d: 1.6, h: 1.4 },
      { x: 1.6, z: 9.4, w: 2.2, d: 1.6, h: 1.4 },
    ],
  },
  {
    name: "Portal Leap",
    fairway: { minX: -3.1, maxX: 3.1, minZ: -1.5, maxZ: 18 },
    fairwayColor: "#ece7f5",
    goalX: [-0.5, 0.5],
    goalZ: [13.5, 14.5],
    wind: [0.2, 0.9],
    walls: [{ x: 0, z: 6.5, w: 6.2, h: 1.8, d: 0.4 }],
    ponds: [{ x: 0, z: 10.2, w: 3.4, d: 1.8 }],
    portals: [
      {
        a: { x: -1.6, z: 4.2 },
        b: { x: 1.4, z: 12.2 },
      },
    ],
  },
  {
    name: "Sky Bridge",
    fairway: { minX: -3.1, maxX: 3.1, minZ: -1.5, maxZ: 18 },
    fairwayColor: "#e8f1f2",
    goalX: [-0.6, 0.6],
    goalZ: [12.8, 13.8],
    wind: [0.3, 1.1],
    walls: [],
    ponds: [
      { x: 0, z: 7.5, w: 6.2, d: 2.2 },
      { x: 0, z: 11, w: 6.2, d: 2 },
    ],
    platforms: [{ x: 0, z: 9.2, w: 1.8, d: 3.2, h: 1.2 }],
    ramps: [
      { x: -0.9, z: 5.6, w: 1.8, d: 1.8, h: 1.2 },
      { x: 0.9, z: 12.8, w: 1.8, d: 1.8, h: 1.2, dir: "south", y: 1.2 },
    ],
    bumpers: [{ x: 0, z: 13.4, y: 1.2 }],
  },
  {
    name: "Downhill Derby",
    fairway: { minX: -3.1, maxX: 3.1, minZ: -1.5, maxZ: 18 },
    fairwayColor: "#f6ecd2",
    goalX: [-0.5, 0.5],
    goalZ: [13.8, 14.8],
    wind: [0.1, 0.6],
    windMode: "tailwind",
    walls: [],
    ponds: [],
    ramps: [{ x: 0, z: 6, w: 3, d: 2.6, h: 1.6, dir: "south" }],
    platforms: [{ x: 0, z: 8.6, w: 3, d: 2.8, h: 1.6 }],
    sands: [{ x: 0, z: 11.5, w: 3.4, d: 1.6 }],
    trees: [
      { x: -2.5, z: 12.5 },
      { x: 2.5, z: 12.5 },
    ],
  },
  {
    name: "Portal Gauntlet",
    fairway: { minX: -3.1, maxX: 3.1, minZ: -1.5, maxZ: 18 },
    fairwayColor: "#f1ebe2",
    goalX: [-0.4, 0.4],
    goalZ: [14.2, 15.2],
    wind: [0.4, 1.2],
    windMode: "gusty",
    goalSize: 0.95,
    walls: [{ x: 0, z: 8, w: 4.5, h: 1.5, d: 0.4 }],
    ponds: [{ x: -1.8, z: 5.5, w: 2.2, d: 2 }],
    platforms: [{ x: 1.7, z: 12.5, w: 2.2, d: 2.6, h: 1.3 }],
    portals: [
      { a: { x: -1.7, z: 3.6 }, b: { x: 1.7, z: 11.2, y: 1.3 } },
      { a: { x: 0, z: 13.2 }, b: { x: 0, z: 5.2 } },
    ],
    trees: [
      { x: -2.4, z: 9.5 },
      { x: 2.4, z: 9 },
    ],
  },
  {
    name: "Opening Drive",
    fairway: { minX: -3.1, maxX: 3.1, minZ: -1.5, maxZ: 18 },
    fairwayColor: "#f3efe6",
    goalX: [-1.7, 1.7],
    goalZ: [8.4, 10],
    wind: [0.1, 0.5],
    walls: [],
    ponds: [],
  },
  {
    name: "Short Pond",
    fairway: { minX: -3.1, maxX: 3.1, minZ: -1.5, maxZ: 18 },
    fairwayColor: "#f3efe6",
    goalX: [-1.5, 1.5],
    goalZ: [9.4, 11],
    wind: [0.15, 0.8],
    walls: [],
    ponds: [{ x: 0, z: 6.4, w: 4.6, d: 2.2 }],
  },
  {
    name: "Center Wall",
    fairway: { minX: -3.1, maxX: 3.1, minZ: -1.5, maxZ: 18 },
    fairwayColor: "#eef2e4",
    goalX: [-1, 1],
    goalZ: [10, 11.8],
    wind: [0.15, 0.9],
    walls: [{ x: 0, z: 6.2, w: 2.6, h: 1.4, d: 0.4 }],
    ponds: [],
  },
  {
    name: "Narrow Lane",
    fairway: { minX: -1.6, maxX: 1.6, minZ: -1.5, maxZ: 18 },
    fairwayColor: "#f3efe6",
    goalX: [-0.7, 0.7],
    goalZ: [10, 12.4],
    wind: [0.2, 1],
    walls: [],
    ponds: [],
  },
  {
    name: "Twin Ponds",
    fairway: { minX: -3.1, maxX: 3.1, minZ: -1.5, maxZ: 18 },
    fairwayColor: "#e8f1f2",
    goalX: [-0.4, 0.4],
    goalZ: [11, 12.6],
    wind: [0.2, 1],
    walls: [],
    ponds: [
      { x: -1.75, z: 8, w: 2.4, d: 2.6 },
      { x: 1.75, z: 8, w: 2.4, d: 2.6 },
    ],
  },
  {
    name: "Fortress",
    fairway: { minX: -3.1, maxX: 3.1, minZ: -1.5, maxZ: 18 },
    fairwayColor: "#f1ebe2",
    goalX: [-0.8, 0.8],
    goalZ: [11.4, 12.4],
    wind: [0.3, 1.15],
    walls: [
      { x: 0, z: 10.2, w: 3.2, h: 0.9, d: 0.3 },
      { x: -1.75, z: 11.8, w: 0.3, h: 0.9, d: 2.9 },
      { x: 1.75, z: 11.8, w: 0.3, h: 0.9, d: 2.9 },
    ],
    ponds: [],
  },
  {
    name: "Island Green",
    fairway: { minX: -3.1, maxX: 3.1, minZ: -1.5, maxZ: 18 },
    fairwayColor: "#e8f1f2",
    goalX: [-0.45, 0.45],
    goalZ: [11.6, 12.4],
    wind: [0.3, 1.2],
    walls: [],
    ponds: [
      { x: 0, z: 8.6, w: 6.2, d: 2.2 },
      { x: -2.1, z: 12, w: 2, d: 3 },
      { x: 2.1, z: 12, w: 2, d: 3 },
    ],
  },
  {
    name: "Long Drive",
    fairway: { minX: -2.4, maxX: 2.4, minZ: -1.5, maxZ: 18 },
    fairwayColor: "#f1ebe2",
    goalX: [-1.2, 1.2],
    goalZ: [12.4, 13.4],
    wind: [0.4, 1.3],
    walls: [{ x: -0.9, z: 5.4, w: 1.6, h: 1.2, d: 0.4 }],
    ponds: [{ x: 1, z: 9.4, w: 2.6, d: 2 }],
  },
  {
    name: "Sand Trap Alley",
    fairway: { minX: -3.1, maxX: 3.1, minZ: -1.5, maxZ: 18 },
    fairwayColor: "#f6ecd2",
    goalX: [-0.8, 0.8],
    goalZ: [11, 12.2],
    wind: [0.1, 0.5],
    windMode: "calm",
    walls: [],
    ponds: [],
    sands: [
      { x: 0, z: 7, w: 4.6, d: 1.8 },
      { x: -1.5, z: 10.2, w: 1.8, d: 1.2 },
    ],
  },
  {
    name: "Bumper Course",
    fairway: { minX: -3.1, maxX: 3.1, minZ: -1.5, maxZ: 18 },
    fairwayColor: "#eef2e4",
    goalX: [-0.6, 0.6],
    goalZ: [11.2, 12.4],
    wind: [0.2, 0.9],
    walls: [],
    ponds: [],
    bumpers: [
      { x: -1.3, z: 5.5 },
      { x: 1.3, z: 5.5 },
      { x: 0, z: 8.5 },
    ],
  },
  {
    name: "Orchard",
    fairway: { minX: -3.1, maxX: 3.1, minZ: -1.5, maxZ: 18 },
    fairwayColor: "#e9f2e2",
    goalX: [-0.5, 0.5],
    goalZ: [11.6, 12.6],
    wind: [0.2, 1],
    walls: [],
    ponds: [],
    trees: [
      { x: -2, z: 4 },
      { x: 2, z: 4.5 },
      { x: -1.2, z: 7 },
      { x: 1.4, z: 7.5 },
      { x: 0, z: 10 },
      { x: -2.2, z: 10.5 },
      { x: 2.2, z: 10.5 },
    ],
  },
  {
    name: "Headwind Ridge",
    fairway: { minX: -2.6, maxX: 2.6, minZ: -1.5, maxZ: 18 },
    fairwayColor: "#f1ebe2",
    goalX: [-1, 1],
    goalZ: [12.6, 13.6],
    wind: [0.5, 1.2],
    windMode: "headwind",
    walls: [],
    ponds: [{ x: 1.6, z: 9, w: 2, d: 2 }],
  },
  {
    name: "Gusty Coast",
    fairway: { minX: -3.1, maxX: 3.1, minZ: -1.5, maxZ: 18 },
    fairwayColor: "#e8f1f2",
    goalX: [0.4, 1.4],
    goalZ: [10.8, 12.2],
    wind: [0.4, 1.2],
    windMode: "gusty",
    walls: [],
    ponds: [{ x: -1.8, z: 7.5, w: 2.6, d: 2.4 }],
  },
  {
    name: "Crosswind Lane",
    fairway: { minX: -1.8, maxX: 1.8, minZ: -1.5, maxZ: 18 },
    fairwayColor: "#f7f0e3",
    goalX: [-0.5, 0.5],
    goalZ: [10.6, 12],
    wind: [0.5, 1.2],
    windMode: "sideways",
    walls: [],
    ponds: [],
  },
  {
    name: "Bumper Maze",
    fairway: { minX: -3.1, maxX: 3.1, minZ: -1.5, maxZ: 18 },
    fairwayColor: "#eef2e4",
    goalX: [-0.5, 0.5],
    goalZ: [11.4, 12.4],
    goalSize: 0.85,
    wind: [0.3, 1.1],
    walls: [{ x: 0, z: 6.2, w: 4.4, h: 1.1, d: 0.35 }],
    ponds: [],
    bumpers: [
      { x: -1.5, z: 4.5 },
      { x: 1.5, z: 4.5 },
      { x: 0, z: 9 },
    ],
  },
  {
    name: "The Vault",
    fairway: { minX: -3.1, maxX: 3.1, minZ: -1.5, maxZ: 18 },
    fairwayColor: "#f1ebe2",
    goalX: [-0.4, 0.4],
    goalZ: [11.8, 12.6],
    goalSize: 0.75,
    wind: [0.4, 1.3],
    windMode: "gusty",
    walls: [
      { x: 0, z: 10, w: 3.2, h: 0.9, d: 0.3 },
      { x: -1.75, z: 11.6, w: 0.3, h: 0.9, d: 2.6 },
      { x: 1.75, z: 11.6, w: 0.3, h: 0.9, d: 2.6 },
    ],
    ponds: [],
    sands: [{ x: 0, z: 7.5, w: 3.4, d: 1.4 }],
    trees: [
      { x: -2.4, z: 6 },
      { x: 2.4, z: 6 },
    ],
    bumpers: [
      { x: -1.4, z: 4.5 },
      { x: 1.4, z: 4.5 },
    ],
  },
];

export function holeMap(hole: number) {
  return HOLES[hole % HOLES.length];
}

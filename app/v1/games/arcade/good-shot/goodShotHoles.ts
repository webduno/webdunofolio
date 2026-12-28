export type Range = [number, number];
export type Area = { minX: number; maxX: number; minZ: number; maxZ: number };
/** Walls end the shot on contact, so they must be cleared with a lob. */
export type Wall = { x: number; z: number; w: number; h: number; d: number };
/** Water counts as a miss when the ball lands or rolls into it. */
export type Pond = { x: number; z: number; w: number; d: number };

export type HoleMap = {
  name: string;
  fairway: Area;
  fairwayColor: string;
  goalX: Range;
  goalZ: Range;
  wind: Range;
  walls: Wall[];
  ponds: Pond[];
};

export const HOLES: HoleMap[] = [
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
];

export function holeMap(hole: number) {
  return HOLES[hole % HOLES.length];
}

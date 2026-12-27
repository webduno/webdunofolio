import { overlaps2 } from "@/lib/v1/math/aabb.js";

export const TOWN = 10;
export const BUILDING = 3.6;
export const PLAYER_R = 0.3;
export const DEPOT_RADIUS = 1.4;
export const DOOR_REACH = 0.9;
export const VAN = { long: 1.3, wide: 0.7, lane: 0.55 };

const GRID = [-6, 0, 6];
const HEIGHTS = [2.2, 1.6, 2.8, 2, 2.6, 1.8, 3, 2.4];
const COLORS = ["#d9dde3", "#e8d2b0", "#c9d3dd", "#f3efe6"];
const FACES = [
  { nx: 0, nz: 1 },
  { nx: 1, nz: 0 },
  { nx: 0, nz: -1 },
  { nx: -1, nz: 0 },
];

export type Building = { x: number; z: number; h: number; color: string };
export type Door = { x: number; z: number; yaw: number; spotX: number; spotZ: number };
export type Van = { axis: "x" | "z"; lane: number; pos: number; dir: number; speed: number };

export const BUILDINGS: Building[] = GRID.flatMap((x) => GRID.map((z) => ({ x, z })))
  .filter((spot) => spot.x !== 0 || spot.z !== 0)
  .map((spot, index) => ({ ...spot, h: HEIGHTS[index], color: COLORS[index % COLORS.length] }));

export const DOORS: Door[] = BUILDINGS.flatMap((building) =>
  FACES.map((face) => {
    const half = BUILDING * 0.5;
    return {
      x: building.x + face.nx * (half + 0.03),
      z: building.z + face.nz * (half + 0.03),
      yaw: Math.atan2(face.nx, face.nz),
      spotX: building.x + face.nx * (half + 0.7),
      spotZ: building.z + face.nz * (half + 0.7),
    };
  })
);

export const ROADS = [-3, 3];

export function startVans(): Van[] {
  return [
    { axis: "x", lane: -3, pos: -8, dir: 1, speed: 3.4 },
    { axis: "x", lane: 3, pos: 6, dir: -1, speed: 3 },
    { axis: "z", lane: -3, pos: 7, dir: -1, speed: 3.2 },
    { axis: "z", lane: 3, pos: -5, dir: 1, speed: 3.6 },
  ];
}

export function vanPlace(van: Van) {
  if (van.axis === "x") return { x: van.pos, z: van.lane + van.dir * VAN.lane };
  return { x: van.lane - van.dir * VAN.lane, z: van.pos };
}

export function vanYaw(van: Van) {
  if (van.axis === "x") return van.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
  return van.dir > 0 ? 0 : Math.PI;
}

export function vanBox(van: Van) {
  const place = vanPlace(van);
  const w = van.axis === "x" ? VAN.long : VAN.wide;
  const d = van.axis === "x" ? VAN.wide : VAN.long;
  return { x: place.x - w * 0.5, y: place.z - d * 0.5, w, h: d };
}

export function bodyBox(x: number, z: number, r = PLAYER_R) {
  return { x: x - r, y: z - r, w: r * 2, h: r * 2 };
}

export function hitsBuilding(x: number, z: number, r = PLAYER_R) {
  const body = bodyBox(x, z, r);
  const half = BUILDING * 0.5;
  return BUILDINGS.some((building) =>
    overlaps2(body, { x: building.x - half, y: building.z - half, w: BUILDING, h: BUILDING })
  );
}

export function blocksCamera(x: number, z: number) {
  return Math.abs(x) > TOWN || Math.abs(z) > TOWN || hitsBuilding(x, z, 0.15);
}

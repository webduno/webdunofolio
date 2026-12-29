import { overlaps2 } from "@/lib/v1/math/aabb.js";

export const BUILDING = 3.6;
export const PLAYER_R = 0.3;
export const DEPOT_RADIUS = 1.4;
export const DOOR_REACH = 0.9;
export const VAN = { long: 1.3, wide: 0.7, lane: 0.55 };

const FACES = [
  { nx: 0, nz: 1 },
  { nx: 1, nz: 0 },
  { nx: 0, nz: -1 },
  { nx: -1, nz: 0 },
];

export type Building = { x: number; z: number; h: number; color: string; park?: boolean };
export type Door = { x: number; z: number; yaw: number; spotX: number; spotZ: number };
export type Van = { axis: "x" | "z"; lane: number; pos: number; dir: number; speed: number };

export type DistrictDef = {
  id: string;
  name: string;
  unlockAt: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  gridX: number[];
  gridZ: number[];
  park: { x: number; z: number } | null;
  roadsX: number[];
  roadsZ: number[];
  heights: number[];
  colors: string[];
  groundColor: string;
  roadColor: string;
  wallColor: string;
  depotColor: string;
  vanColor: string;
  vans: Van[];
  start: { x: number; z: number };
};

function buildBuildings(def: DistrictDef): Building[] {
  return def.gridX
    .flatMap((x) => def.gridZ.map((z) => ({ x, z })))
    .filter((spot) => spot.x !== 0 || spot.z !== 0)
    .map((spot, index) => ({
      x: spot.x,
      z: spot.z,
      h: def.heights[index % def.heights.length],
      color: def.colors[index % def.colors.length],
      park: def.park !== null && spot.x === def.park.x && spot.z === def.park.z,
    }))
    .filter((building) => !building.park);
}

function buildDoors(buildings: Building[]): Door[] {
  const half = BUILDING * 0.5;
  return buildings.flatMap((building) =>
    FACES.map((face) => ({
      x: building.x + face.nx * (half + 0.03),
      z: building.z + face.nz * (half + 0.03),
      yaw: Math.atan2(face.nx, face.nz),
      spotX: building.x + face.nx * (half + 0.7),
      spotZ: building.z + face.nz * (half + 0.7),
    }))
  );
}

export type District = DistrictDef & {
  buildings: Building[];
  doors: Door[];
};

function makeDistrict(def: DistrictDef): District {
  const buildings = buildBuildings(def);
  return { ...def, buildings, doors: buildDoors(buildings) };
}

export const DISTRICT_DEFS: DistrictDef[] = [
  {
    id: "old-town",
    name: "Old Town",
    unlockAt: 0,
    minX: -20,
    maxX: 20,
    minZ: -20,
    maxZ: 20,
    gridX: [-15, -9, -3, 3, 9, 15],
    gridZ: [-15, -9, -3, 3, 9, 15],
    park: null,
    roadsX: [-12, -6, 0, 6, 12],
    roadsZ: [-12, -6, 0, 6, 12],
    heights: [2.2, 1.6, 2.8, 2, 2.6, 1.8, 3, 2.4, 1.9, 2.5, 2.1, 2.9, 1.7, 2.3, 2.7, 2],
    colors: ["#d9dde3", "#e8d2b0", "#c9d3dd", "#f3efe6"],
    groundColor: "#e9edf1",
    roadColor: "#c4ccd4",
    wallColor: "#9aa3ad",
    depotColor: "#ff9900",
    vanColor: "#ff0000",
    vans: [
      { axis: "x", lane: -15, pos: -14, dir: 1, speed: 3.4 },
      { axis: "x", lane: 15, pos: 10, dir: -1, speed: 3 },
      { axis: "z", lane: -15, pos: 12, dir: -1, speed: 3.2 },
      { axis: "z", lane: 15, pos: -9, dir: 1, speed: 3.6 },
      { axis: "x", lane: -3, pos: 6, dir: -1, speed: 3.1 },
      { axis: "z", lane: 9, pos: -4, dir: 1, speed: 3.3 },
    ],
    start: { x: 0, z: -1 },
  },
  {
    id: "harbor",
    name: "Harbor Strip",
    unlockAt: 10,
    minX: -20,
    maxX: 20,
    minZ: -14,
    maxZ: 14,
    gridX: [-15, -9, -3, 3, 9, 15],
    gridZ: [-9, -3, 3, 9],
    park: { x: -9, z: 3 },
    roadsX: [-12, -6, 0, 6, 12],
    roadsZ: [-12, -6, 0, 6, 12],
    heights: [3.1, 2.7, 3.6, 2.9, 3.3, 2.5, 3, 3.8, 2.8, 3.2, 2.6, 3.5],
    colors: ["#ffd9c2", "#ffe9b8", "#d7ecec", "#f7d6d6"],
    groundColor: "#efe3d3",
    roadColor: "#b9c4c4",
    wallColor: "#7f8c8d",
    depotColor: "#ff5722",
    vanColor: "#1565c0",
    vans: [
      { axis: "x", lane: -12, pos: -6, dir: 1, speed: 3.6 },
      { axis: "x", lane: 12, pos: 4, dir: -1, speed: 3.2 },
      { axis: "z", lane: -18, pos: 4, dir: -1, speed: 3.4 },
      { axis: "z", lane: 18, pos: -8, dir: 1, speed: 3.8 },
      { axis: "x", lane: 0, pos: -14, dir: 1, speed: 3.3 },
      { axis: "z", lane: -12, pos: 6, dir: -1, speed: 3.5 },
    ],
    start: { x: 0, z: -1 },
  },
];

export const DISTRICTS: District[] = DISTRICT_DEFS.map(makeDistrict);

export function districtForScore(score: number): District {
  let current = DISTRICTS[0];
  for (const district of DISTRICTS) {
    if (score >= district.unlockAt) current = district;
  }
  return current;
}

export function hitsBuildingIn(x: number, z: number, district: District, r = PLAYER_R) {
  const half = BUILDING * 0.5;
  const body = { x: x - r, y: z - r, w: r * 2, h: r * 2 };
  return district.buildings.some((building) =>
    overlaps2(body, { x: building.x - half, y: building.z - half, w: BUILDING, h: BUILDING })
  );
}

export function blocksCameraIn(x: number, z: number, district: District) {
  return (
    x < district.minX ||
    x > district.maxX ||
    z < district.minZ ||
    z > district.maxZ ||
    hitsBuildingIn(x, z, district, 0.15)
  );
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

export function startVans(district: District): Van[] {
  return district.vans.map((van) => ({ ...van }));
}

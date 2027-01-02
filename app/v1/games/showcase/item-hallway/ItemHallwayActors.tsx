"use client";

import { useMemo, useRef, type ReactNode, type RefObject } from "react";
import { Text, TransformControls } from "@react-three/drei";
import { BufferGeometry, Float32BufferAttribute, type Group } from "three";
import { Button3D } from "@/components/v1/Button3D";
import { Cabinet } from "@/components/v1/Cabinet";
import { CapsuleBody } from "@/components/v1/CapsuleBody";
import { LowPolyPerson } from "@/components/v1/LowPolyPerson";
import { SolidBox } from "@/components/v1/SolidBox";
import { SolidCylinder } from "@/components/v1/SolidCylinder";
// --- shared parts (components/v1) ---
// Fridge Tower Defense (arcade/fridge-tower)
import { FridgeShrimp, FridgeSpark, IceMaker } from "../../arcade/fridge-tower/FridgeTowerGame";
// Bowling (arcade/bowling)
import { PinView } from "../../arcade/bowling/BowlingGame";
import { pinRack as bowlingPinRack } from "../../arcade/bowling/bowlingLogic";
// Fill the Bottle (arcade/bottle-sort)
import { Chest } from "../../arcade/bottle-sort/BottleBowling";
import { LIQUIDS, type Bottle } from "../../arcade/bottle-sort/bottleSortLogic";
// Ball Serpent (arcade/ball-serpent)
import { BALL_COLORS, BALL_R } from "../../arcade/ball-serpent/ballSerpentLogic";
// Mini Golf (arcade/mini-golf)
import { Course } from "../../arcade/mini-golf/MiniGolfActors";
import { COURSES, wallSegments } from "../../arcade/mini-golf/miniGolfHoles";
// Contour Golf (arcade/contour-golf)
import { TerrainMesh, TeeMarker } from "../../arcade/contour-golf/TerrainActors";
import { TERRAINS, buildTerrain } from "../../arcade/contour-golf/terrainField";
// Tank Golf (arcade/tank-golf)
import {
  PlatformBlock,
  RampBlock,
  PortalPairBlock,
  Tank,
  Goal,
  Tree,
  Bumper,
} from "../../arcade/tank-golf/GoodShotActors";
// Circuit Racer (arcade/circuit-racer)
import { Car } from "../../arcade/circuit-racer/CircuitRacerActors";
// Bomb Maze (arcade/bomb-maze)
import { PlayerBody, EnemyBody, BombBody, PickupBody } from "../../arcade/bomb-maze/BombMazeActors";
import { makeMover } from "../../arcade/bomb-maze/bombMazeLogic";
// Snake (arcade/snake) — board/snake/food proportions from SnakeGame.tsx
// Corner Shop (sim/corner-shop)
import { Crate, LockedCrate, Shopkeeper, Shopper, DoorSign } from "../../sim/corner-shop/CornerShopActors";
import { productById } from "../../sim/corner-shop/cornerShopEconomy";
// Pizza Garden (sim/pizza-garden)
import {
  PizzaModel,
  PantryTable,
  Oven,
  GardenPlot,
  Chef,
  Diner,
} from "../../sim/pizza-garden/PizzaGardenActors";
import { pizzaById, type Plot } from "../../sim/pizza-garden/pizzaGardenEconomy";
// Fishing (sim/fishing)
import { Angler, Bobber, FishShape, CaughtCard, Pond, Dock, Rod } from "../../sim/fishing/FishingActors";
import { CAST_MAX, CAST_MIN, ZONE_COLORS, ZONE_COUNT, fishById } from "../../sim/fishing/fishingEconomy";
// City Builder (sim/city-builder)
import { TileBuilding as CityTile } from "../../sim/city-builder/CityActors";
// Metro Greens (composite/metro-greens)
import { TileBuilding as MetroTile, DeliveryVan } from "../../composite/metro-greens/actors/CityActors";
// Night Courier (complex/night-courier)
import { Town, VanBody } from "../../complex/night-courier/NightCourierActors";
import { DISTRICTS } from "../../complex/night-courier/nightCourierWorld";
// Dock Door (complex/dock-door)
import { Pip as DockPip, LastBag, DockDoor } from "../../complex/dock-door/DockDoorActors";
// Last Stamp (runner/last-stamp)
import { Pip as StampPip, ParcelFoe, EnvelopeFoe, StampFoe } from "../../runner/last-stamp/LastStampActors";
// Cellar Watch (complex/cellar-watch)
import { Wren, Crawler, Sentry, Spitter, Dasher, Brute, Clerk, Warden } from "../../complex/cellar-watch/CellarWatchActors";
// Robot Queue (complex/robot-queue)
import { Board as RobotBoard, RobotBody } from "../../complex/robot-queue/RobotQueueActors";
import { levelAt } from "../../complex/robot-queue/robotQueueLogic";
// Redstone Lab (complex/redstone-lab)
import { CellBlock } from "../../complex/redstone-lab/CircuitActors";
// Echo Room (complex/echo-room)
import { RoomScene } from "../../complex/echo-room/EchoRoomActors";
import { ROOMS } from "../../complex/echo-room/echoRoomWorld";

// ---------------------------------------------------------------------------
// Hallway layout shared with ItemHallwayGame: exhibits alternate between the
// left wall (x = -2.4) and the right wall (x = 2.4), one bay every 1.6 units
// of -z (same-side bays are BAY_SPACING apart). The first bay starts 4 units
// down-hall so the spawn camera frames it instead of looming over it.
// ---------------------------------------------------------------------------

export const BAY_SPACING = 3.2;
export const BAY_X = 2.4;

// One door bay per hall group: the main hall is short (six doors), so doors
// sit a little wider apart than exhibit bays. Same wall alternation.
export const DOOR_SPACING = 3.6;

export function bayPosition(index: number): { x: number; z: number } {
  const side = index % 2 === 0 ? -1 : 1;
  return { x: side * BAY_X, z: -index * BAY_SPACING * 0.5 - 4 };
}

export function doorPosition(index: number): { x: number; z: number } {
  const side = index % 2 === 0 ? -1 : 1;
  return { x: side * BAY_X, z: -index * DOOR_SPACING * 0.5 - 4 };
}

export type Exhibit = {
  id: string;
  name: string;
  origin: string;
  source: string;
  note: string;
  render: () => ReactNode;
  // Optional editable blueprint (JSON spec). The editor rebuilds the item
  // from an inline `spec` if present, else from BAKED_SPECS below. The hall
  // itself always shows the hand-built `render` — specs never change it.
  spec?: ItemSpec;
};

// ---------------------------------------------------------------------------
// Editable item specs (the hallway editor's JSON format).
//
// An ItemSpec is a flat list of primitive parts. `size` means:
//   box:      [width, height, depth]
//   cylinder: [radiusTop, radiusBottom, height]
//   sphere:   [radius]
//   capsule:  [radius, length]
//   prism:    [width, height, depth] — triangular cross-section (gable roof);
//             ridge runs along z, peak centered on x.
//   wedge:    [width, height, depth] — right-triangle ramp; tall edge at -z,
//             sloping down toward +z.
//   taper:    [width, height, depth, topScale] — box whose top face is scaled
//             about its center (1 = plain box, 0 = pyramid point).
// `segments` is the radial segment count (polygon count) for round parts.
// `pos`/`rot` are local offsets in degrees for rotation. This is the
// format the editor exports, so a spec can be pasted into chat, handed
// back, and baked into EXHIBITS as `spec:` permanently.
// ---------------------------------------------------------------------------

export type PartKind = "box" | "cylinder" | "sphere" | "capsule" | "prism" | "wedge" | "taper";

export type ItemPart = {
  kind: PartKind;
  color: string;
  size: number[];
  pos: [number, number, number];
  rot: [number, number, number];
  segments: number;
  opacity?: number;
};

export type ItemSpec = {
  name: string;
  parts: ItemPart[];
};

// --- Baked editable specs ---------------------------------------------------
// One blueprint per exhibit, mirroring its hand-built `render` part for part
// (sizes, colors, positions lifted from each game's own actor files), so the
// editor opens the proper object for every item instead of a placeholder.
// The hall never reads these — it always shows `render()` — so baking a spec
// can never change how an exhibit looks in the hallway. To make an edit
// permanent, paste the exported JSON back here as that exhibit's `spec`.

const B = (
  color: string,
  size: [number, number, number],
  pos: [number, number, number],
  rot: [number, number, number] = [0, 0, 0],
  opacity = 1
): ItemPart => ({ kind: "box", color, size, pos, rot, segments: 16, opacity });
const CY = (
  color: string,
  size: [number, number, number],
  pos: [number, number, number],
  rot: [number, number, number] = [0, 0, 0],
  segments = 16,
  opacity = 1
): ItemPart => ({ kind: "cylinder", color, size, pos, rot, segments, opacity });
const SP = (
  color: string,
  r: number,
  pos: [number, number, number],
  segments = 16,
  opacity = 1
): ItemPart => ({ kind: "sphere", color, size: [r], pos, rot: [0, 0, 0], segments, opacity });
const CP = (
  color: string,
  r: number,
  len: number,
  pos: [number, number, number],
  rot: [number, number, number] = [0, 0, 0],
  segments = 16,
  opacity = 1
): ItemPart => ({ kind: "capsule", color, size: [r, len], pos, rot, segments, opacity });

// LowPolyPerson decomposed: shoes/legs/hips/torso/neck/head/hair/eyes/arms at
// scale 1, with skin/hair/pants resolved from the shirt-color seed exactly as
// the component does. Carrying arms swing forward (-71.6 deg about X).
function personParts(
  shirt: string,
  skin: string,
  hair: string,
  pants: string,
  opts: { carrying?: boolean; apron?: boolean; scale?: number; bodyRadius?: number } = {}
): ItemPart[] {
  const s = opts.scale ?? 1;
  const bx = (
    color: string,
    size: [number, number, number],
    pos: [number, number, number]
  ): ItemPart =>
    B(color, [size[0] * s, size[1] * s, size[2] * s], [pos[0] * s, pos[1] * s, pos[2] * s]);
  const sp = (color: string, r: number, pos: [number, number, number], segments = 12): ItemPart =>
    SP(color, r * s, [pos[0] * s, pos[1] * s, pos[2] * s], segments);
  const sides = [-1, 1];
  const parts: ItemPart[] = [
    ...sides.map((side) => bx("#222831", [0.15, 0.08, 0.24], [side * 0.095, 0.04, 0.03])),
    ...sides.map((side) => bx(pants, [0.14, 0.46, 0.16], [side * 0.095, 0.31, 0])),
    bx(pants, [0.36, 0.18, 0.22], [0, 0.6, 0]),
    sp(shirt, opts.bodyRadius ?? 0.2, [0, 0.9, 0], 8),
  ];
  if (opts.apron) parts.push(bx("#f7f4ee", [0.3, 0.42, 0.02], [0, 0.74, 0.15]));
  for (const side of sides) {
    if (opts.carrying) {
      parts.push(sp(shirt, 0.1, [side * 0.27, 1.057, 0.19], 6));
      parts.push(sp(skin, 0.06, [side * 0.27, 0.988, 0.399], 5));
    } else {
      parts.push(
        B(
          shirt,
          [0.15 * s, 0.4 * s, 0.15 * s],
          [side * 0.286 * s, 0.921 * s, 0],
          [0, 0, side * 4.58]
        )
      );
      parts.push(sp(skin, 0.06, [side * 0.304, 0.703, 0], 5));
    }
  }
  parts.push(
    CY(skin, [0.06 * s, 0.07 * s, 0.1 * s], [0, 1.2 * s, 0], [0, 0, 0], 6),
    sp(skin, 0.17, [0, 1.36, 0], 8),
    sp(hair, 0.18, [0, 1.38, -0.01 * s], 8),
    ...sides.map((side) => bx("#123", [0.04, 0.05, 0.02], [side * 0.06, 1.37, 0.17]))
  );
  return parts;
}

const stampFoeParts: ItemPart[] = [
  B("#ff0000", [0.42, 0.28, 0.36], [0, 0.14, 0]),
  B("#333333", [0.12, 0.28, 0.12], [0, 0.4, 0]),
  B("#333333", [0.28, 0.08, 0.18], [0, 0.56, 0]),
  B("#ffffff", [0.08, 0.08, 0.04], [-0.1, 0.16, 0.2]),
  B("#ffffff", [0.08, 0.08, 0.04], [0.1, 0.16, 0.2]),
  B("#123", [0.04, 0.04, 0.03], [-0.1, 0.16, 0.23]),
  B("#123", [0.04, 0.04, 0.03], [0.1, 0.16, 0.23]),
];

function pipParts(backpack: boolean, bagColor?: string): ItemPart[] {
  const parts: ItemPart[] = [
    B("#333333", [0.2, 0.1, 0.28], [-0.12, 0.05, 0.04]),
    B("#333333", [0.2, 0.1, 0.28], [0.12, 0.05, 0.04]),
    B("#ff9900", [0.14, 0.22, 0.16], [-0.12, 0.2, 0]),
    B("#ff9900", [0.14, 0.22, 0.16], [0.12, 0.2, 0]),
    B("#ff8a65", [0.46, 0.42, 0.32], [0, 0.5, 0]),
    B("#ffd166", [0.1, 0.28, 0.1], [-0.3, 0.48, 0.02]),
    B("#ffd166", [0.1, 0.28, 0.1], [0.3, 0.48, 0.02]),
    B("#ffe0b2", [0.34, 0.3, 0.3], [0, 0.84, 0.02]),
    B("#123", [0.05, 0.05, 0.04], [-0.08, 0.86, 0.17]),
    B("#123", [0.05, 0.05, 0.04], [0.08, 0.86, 0.17]),
    B("#0099ff", [0.4, 0.08, 0.34], [0, 1.02, 0]),
    B("#0099ff", [0.22, 0.06, 0.16], [0.16, 0.98, 0.16]),
  ];
  if (backpack) {
    parts.push(
      B("#c47a3a", [0.22, 0.28, 0.16], [0, 0.5, -0.24]),
      B("#ffd166", [0.16, 0.08, 0.08], [0, 0.62, -0.3])
    );
  }
  if (bagColor) parts.push(B(bagColor, [0.42, 0.32, 0.32], [0, 0.42, 0.38]));
  return parts;
}

// One mini-golf hole (green, walls from wallSegments, blocks, cup + flag),
// recentered on the green so it fits the editor frame.
function miniGolfCourseSpec(): ItemSpec {
  const hole = COURSES[0]?.holes[0];
  if (!hole) return { name: "Mini-Golf Course", parts: [B("#7dce82", [3.4, 0.1, 14], [0, 0.05, 0])] };
  const green = hole.greens[0] ?? { x: 0, z: 0, w: 3.4, d: 14 };
  const ox = green.x;
  const oz = green.z;
  const parts: ItemPart[] = hole.greens.map((rect) =>
    B("#7dce82", [rect.w, 0.1, rect.d], [rect.x - ox, -0.05, rect.z - oz])
  );
  for (const wall of wallSegments(hole)) {
    parts.push(B("#c9d3dd", [wall.w, 0.3, wall.d], [wall.x - ox, 0.1, wall.z - oz]));
  }
  for (const rect of hole.blocks ?? []) {
    parts.push(B("#9aa3ad", [rect.w, 0.35, rect.d], [rect.x - ox, 0.175, rect.z - oz]));
  }
  for (const rect of hole.sand ?? []) {
    parts.push(B("#e8d2b0", [rect.w, 0.02, rect.d], [rect.x - ox, 0.01, rect.z - oz]));
  }
  for (const rect of hole.water ?? []) {
    parts.push(B("#0099ff", [rect.w, 0.02, rect.d], [rect.x - ox, 0.01, rect.z - oz]));
  }
  const [cupX, cupZ] = hole.cup;
  parts.push(
    B("#123", [0.42, 0.02, 0.42], [cupX - ox, 0.012, cupZ - oz]),
    B("#d9dde3", [0.04, 1.3, 0.04], [cupX - ox, 0.65, cupZ - oz]),
    B("#ff0000", [0.03, 0.26, 0.42], [cupX - ox, 1.15, cupZ - oz - 0.21])
  );
  return { name: "Mini-Golf Course", parts };
}

// PantryTable: top, legs, three bins with ingredient bits (0.1 cubes).
function pantrySpec(): ItemSpec {
  const parts: ItemPart[] = [
    B("#c9a27a", [2, 0.08, 0.8], [0, 0.86, 0]),
    B("#8a6a4a", [0.1, 0.82, 0.1], [-0.9, 0.41, 0.3]),
    B("#8a6a4a", [0.1, 0.82, 0.1], [0.9, 0.41, 0.3]),
    B("#8a6a4a", [0.1, 0.82, 0.1], [-0.9, 0.41, -0.3]),
    B("#8a6a4a", [0.1, 0.82, 0.1], [0.9, 0.41, -0.3]),
  ];
  const binX = [-0.65, 0, 0.65];
  const cropColors = ["#ff9900", "#ff0000", "#00cc44"];
  const counts = [6, 4, 2];
  binX.forEach((x, bin) => {
    parts.push(B("#f3efe6", [0.56, 0.08, 0.56], [x, 0.94, 0]));
    for (let bit = 0; bit < (counts[bin] ?? 0); bit += 1) {
      const row = Math.floor(bit / 4);
      const col = bit % 4;
      parts.push(
        B(cropColors[bin] ?? "#ff9900", [0.1, 0.1, 0.1], [
          x + (col - 1.5) * 0.12,
          1.03,
          (row - 1.5) * 0.12,
        ])
      );
    }
  });
  return { name: "Pantry Table", parts };
}

// Night Courier "Old Town" district, scaled to 12% so the whole town fits
// the editor frame. Mirrors DISTRICT_DEFS[0] + buildBuildings/buildDoors.
function nightTownSpec(): ItemSpec {
  const s = 0.12;
  const heights = [2.2, 1.6, 2.8, 2, 2.6, 1.8, 3, 2.4, 1.9, 2.5, 2.1, 2.9, 1.7, 2.3, 2.7, 2];
  const colors = ["#d9dde3", "#e8d2b0", "#c9d3dd", "#f3efe6"];
  const grid = [-15, -9, -3, 3, 9, 15];
  const roads = [-12, -6, 0, 6, 12];
  const width = 40;
  const parts: ItemPart[] = [
    B("#e9edf1", [(width + 0.4) * s, 0.16 * s, (width + 0.4) * s], [0, -0.08 * s, 0]),
  ];
  for (const road of roads) {
    parts.push(B("#c4ccd4", [width * s, 0.02, 2.4 * s], [0, 0.01, road * s]));
    parts.push(B("#c4ccd4", [2.4 * s, 0.02, width * s], [road * s, 0.012, 0]));
  }
  // perimeter walls
  parts.push(
    B("#9aa3ad", [(width + 0.4) * s, 0.5 * s, 0.2 * s], [0, 0.25 * s, (-20 - 0.1) * s]),
    B("#9aa3ad", [(width + 0.4) * s, 0.5 * s, 0.2 * s], [0, 0.25 * s, (20 + 0.1) * s]),
    B("#9aa3ad", [0.2 * s, 0.5 * s, (width + 0.4) * s], [(-20 - 0.1) * s, 0.25 * s, 0]),
    B("#9aa3ad", [0.2 * s, 0.5 * s, (width + 0.4) * s], [(20 + 0.1) * s, 0.25 * s, 0])
  );
  const spots = grid
    .flatMap((x) => grid.map((z) => ({ x, z })))
    .filter((spot) => spot.x !== 0 || spot.z !== 0);
  spots.forEach((spot, index) => {
    const h = heights[index % heights.length] ?? 2;
    parts.push(
      B(colors[index % colors.length] ?? "#d9dde3", [3.6 * s, h * s, 3.6 * s], [
        spot.x * s,
        (h * s) / 2,
        spot.z * s,
      ])
    );
  });
  // depot slab + crate stack at the origin
  parts.push(
    B("#ff9900", [2.6 * s, 0.06, 2.6 * s], [0, 0.03, 0]),
    B("#e8d2b0", [0.5 * s, 0.4 * s, 0.5 * s], [-0.85 * s, 0.26 * s, -0.85 * s]),
    B("#e8d2b0", [0.5 * s, 0.4 * s, 0.5 * s], [0.85 * s, 0.26 * s, -0.85 * s]),
    B("#e8d2b0", [0.5 * s, 0.4 * s, 0.5 * s], [0.85 * s, 0.66 * s, -0.85 * s])
  );
  return { name: "Night Town", parts };
}

// Echo Room "Gatekeeper" room (ROOM=6) at 35% scale: perimeter, middle
// gate walls, the orange gate, a gate plate and the door plate.
function echoRoomSpec(): ItemSpec {
  const s = 0.35;
  const wallH = 0.9 * s;
  const midY = wallH / 2;
  const parts: ItemPart[] = [
    B("#e9edf1", [12.4 * s, 0.16 * s, 12.4 * s], [0, -0.08 * s, 0]),
    B("#9aa3ad", [12.4 * s, wallH, 0.2 * s], [0, midY, 6.1 * s]),
    B("#9aa3ad", [0.2 * s, wallH, 12.4 * s], [-6.1 * s, midY, 0]),
    B("#9aa3ad", [0.2 * s, wallH, 12.4 * s], [6.1 * s, midY, 0]),
    B("#9aa3ad", [5.4 * s, wallH, 0.2 * s], [-3.4 * s, midY, -6.1 * s]),
    B("#9aa3ad", [5.4 * s, wallH, 0.2 * s], [3.4 * s, midY, -6.1 * s]),
    B("#5c6770", [1.6 * s, 1.4 * s, 0.16 * s], [0, 0.7 * s, -6.1 * s]),
    B("#c9f2c9", [1.4 * s, 0.04, 1.2 * s], [0, 0.02, -5.3 * s]),
    B("#d6ecff", [1.6 * s, 0.03, 1 * s], [0, 0.015, 4.8 * s]),
    B("#c9d3dd", [5.2 * s, wallH, 0.4 * s], [-3.4 * s, midY, -1 * s]),
    B("#c9d3dd", [5.2 * s, wallH, 0.4 * s], [3.4 * s, midY, -1 * s]),
    B("#ff9900", [1.6 * s, 0.03, 0.4 * s], [0, 0.015, -1 * s]),
    B("#ff9900", [1.6 * s, 1.2 * s, 0.4 * s], [0, 0.6 * s, -1 * s], [0, 0, 0], 0.85),
    B("#ffd8a8", [1.1 * s, 0.08 * s, 1.1 * s], [-4 * s, 0.04 * s, 2 * s]),
    B("#9be59b", [1.1 * s, 0.08 * s, 1.1 * s], [4 * s, 0.04 * s, -3.5 * s]),
  ];
  return { name: "Echo Room", parts };
}

// Robot Queue level 1 ("Forward", 5x5): board, floor checker, start/goal
// pads, goal beam, and the robot waiting on the start tile facing up-board.
function robotBoardSpec(): ItemSpec {
  const rows = [".....", "..G..", ".....", ".....", "..^.."];
  const parts: ItemPart[] = [B("#9aa3ad", [5.4, 0.2, 5.4], [0, 0.1, 0])];
  rows.forEach((row, z) => {
    [...row].forEach((_, x) => {
      parts.push(
        B((x + z) % 2 === 0 ? "#f3f5f7" : "#e4e9ee", [0.96, 0.1, 0.96], [x - 2, 0.25, z - 2])
      );
    });
  });
  // start (2,4) -> world (0, 2); goal (2,1) -> world (0, -1)
  parts.push(
    B("#d6ecff", [0.8, 0.03, 0.8], [0, 0.315, 2]),
    B("#00ff00", [0.84, 0.04, 0.84], [0, 0.32, -1]),
    B("#00ff00", [0.3, 2.4, 0.3], [0, 1.5, -1], [0, 0, 0], 0.25),
    // robot on the start tile, facing -z (visor flipped toward the goal)
    B("#0099ff", [0.56, 0.36, 0.56], [0, 0.48, 2]),
    B("#ffffff", [0.42, 0.3, 0.42], [0, 0.82, 2]),
    B("#123", [0.3, 0.1, 0.06], [0, 0.85, 1.78]),
    B("#9aa3ad", [0.04, 0.2, 0.04], [0, 1.07, 2]),
    B("#ff0000", [0.1, 0.1, 0.1], [0, 1.2, 2]),
    B("#123", [0.12, 0.12, 0.6], [-0.3, 0.34, 2]),
    B("#123", [0.12, 0.12, 0.6], [0.3, 0.34, 2])
  );
  return { name: "Robot Board", parts };
}

// Redstone Lab kit: the ten elements in two rows of five, each built from
// its CircuitActors block (off / unpowered state).
function redstoneKitSpec(): ItemSpec {
  const cell = (index: number): [number, number] => [
    ((index % 5) - 2) * 0.95,
    Math.floor(index / 5) * 0.95,
  ];
  const at = (parts: ItemPart[], index: number, add: (x: number, z: number) => ItemPart[]) => {
    const [x, z] = cell(index);
    parts.push(...add(x, z));
  };
  const parts: ItemPart[] = [];
  // 0 power block
  at(parts, 0, (x, z) => [
    B("#e63946", [0.66, 0.56, 0.66], [x, 0.35, z]),
    B("#ffffff", [0.34, 0.2, 0.34], [x, 0.7, z]),
  ]);
  // 1 switch (off): paddle tipped down toward +z
  at(parts, 1, (x, z) => [
    B("#d9dde3", [0.56, 0.42, 0.56], [x, 0.28, z]),
    B("#374151", [0.5, 0.1, 0.18], [x, 0.54, z + 0.14], [-28.6, 0, 0]),
  ]);
  // 2 lever (off): stick pushed to +z
  at(parts, 2, (x, z) => [
    B("#c9b896", [0.56, 0.36, 0.56], [x, 0.26, z]),
    B("#8a5a2b", [0.12, 0.44, 0.12], [x, 0.6, z + 0.17], [51.6, 0, 0]),
    B("#374151", [0.22, 0.14, 0.22], [x, 0.73, z + 0.34], [51.6, 0, 0]),
  ]);
  // 3 wire (fully powered, arm to the right)
  at(parts, 3, (x, z) => [
    B("#7f1d1d", [0.78, 0.07, 0.78], [x, 0.06, z]),
    B("#ff6028", [0.6, 0.09, 0.6], [x, 0.1, z]),
    B("#ff6028", [0.42, 0.07, 0.2], [x + 0.48, 0.1, z]),
  ]);
  // 4 repeater (unpowered bar)
  at(parts, 4, (x, z) => [
    B("#9aa3ad", [0.7, 0.3, 0.5], [x, 0.22, z]),
    B("#5c4632", [0.5, 0.12, 0.2], [x, 0.42, z]),
    B("#e63946", [0.24, 0.1, 0.16], [x, 0.5, z + 0.34]),
  ]);
  // 5 NOT gate
  at(parts, 5, (x, z) => [
    B("#445566", [0.62, 0.34, 0.62], [x, 0.24, z]),
    B("#5c4632", [0.3, 0.14, 0.3], [x, 0.46, z]),
    B("#ffca3a", [0.12, 0.12, 0.12], [x, 0.5, z + 0.3]),
    B("#ffca3a", [0.24, 0.1, 0.16], [x, 0.5, z + 0.34]),
  ]);
  // 6 AND gate
  at(parts, 6, (x, z) => [
    B("#2f6f4e", [0.62, 0.34, 0.62], [x, 0.24, z]),
    B("#374151", [0.18, 0.16, 0.18], [x - 0.36, 0.3, z]),
    B("#374151", [0.18, 0.16, 0.18], [x + 0.36, 0.3, z]),
    B("#d9f99d", [0.12, 0.12, 0.12], [x, 0.5, z + 0.3]),
    B("#d9f99d", [0.24, 0.1, 0.16], [x, 0.5, z + 0.34]),
  ]);
  // 7 XOR gate
  at(parts, 7, (x, z) => [
    B("#6d4c9f", [0.62, 0.34, 0.62], [x, 0.24, z]),
    B("#374151", [0.18, 0.16, 0.18], [x - 0.36, 0.3, z]),
    B("#374151", [0.18, 0.16, 0.18], [x + 0.36, 0.3, z]),
    B("#e9d5ff", [0.12, 0.12, 0.12], [x, 0.5, z + 0.3]),
    B("#e9d5ff", [0.24, 0.1, 0.16], [x, 0.5, z + 0.34]),
  ]);
  // 8 lamp (off)
  at(parts, 8, (x, z) => [
    B("#f3efe6", [0.62, 0.5, 0.62], [x, 0.32, z]),
    B("#e8d2b0", [0.66, 0.1, 0.66], [x, 0.62, z]),
  ]);
  // 9 solid block
  at(parts, 9, (x, z) => [B("#5c6770", [0.8, 0.7, 0.8], [x, 0.42, z])]);
  return { name: "Redstone Kit", parts };
}

// Fishing pond at 30% scale: shore, sand strip, three depth bands, far
// shore, lilies and rocks (FishingActors Pond, WATER_Y=0.5 baked in).
function pondSpec(): ItemSpec {
  const s = 0.3;
  const parts: ItemPart[] = [
    B("#8fce6e", [16 * s, 0.3 * s, 4 * s], [0, 0.1, 5.8 * s]),
    B("#e8d2a0", [16 * s, 0.18 * s, 1.2 * s], [0, 0.13, 3 * s]),
  ];
  const zoneColors = ["#7ec8e3", "#4aa8cc", "#2a7fb8"];
  const depth = 10 - 2.2;
  zoneColors.forEach((color, zone) => {
    const span = depth / 3;
    parts.push(
      B(color, [16 * s, 0.12 * s, span * s], [0, 0.14, -(2.2 + span * (zone + 0.5)) * s])
    );
  });
  parts.push(
    B("#6db35a", [16 * s, 0.3 * s, 3 * s], [0, 0.12, (-11.6 - 1) * s]),
    B("#3f9e4d", [0.7 * s, 0.05, 0.7 * s], [-6.5 * s, 0.18, -2.5 * s]),
    B("#3f9e4d", [0.7 * s, 0.05, 0.7 * s], [6.2 * s, 0.18, -4.7 * s]),
    B("#3f9e4d", [0.7 * s, 0.05, 0.7 * s], [-5.4 * s, 0.18, -6.9 * s]),
    B("#9aa3ad", [1.2 * s, 0.5 * s, 0.9 * s], [-6.8 * s, 0.22, -8 * s]),
    B("#b4c0ce", [0.9 * s, 0.35 * s, 0.7 * s], [6.6 * s, 0.18, -7.2 * s])
  );
  return { name: "Fishing Pond Set", parts };
}

const BAKED_SPECS: Record<string, ItemSpec> = {
  "shared-parts": {
    name: "Shared Parts",
    parts: [
      B("#e63946", [0.4, 0.4, 0.4], [-0.75, 0.2, 0]),
      CY("#0099ff", [0.2, 0.2, 0.45], [-0.25, 0.225, 0]),
      SP("#34c759", 0.22, [0.25, 0.22, 0]),
      CP("#ff9900", 0.16, 0.3, [0.75, 0.31, 0]),
    ],
  },
  arcade: {
    name: "Arcade Wing",
    parts: [
      CY("#f5f1e8", [0.09, 0.19, 0.35], [-0.3, 0.175, 0], [0, 0, 0], 20),
      CY("#f5f1e8", [0.18, 0.13, 0.4], [-0.3, 0.55, 0], [0, 0, 0], 20),
      SP("#f5f1e8", 0.09, [-0.3, 0.8, 0], 16),
      SP("#123456", 0.32, [0.35, 0.32, 0], 20),
    ],
  },
  runner: { name: "Stamp Foe", parts: stampFoeParts },
  complex: {
    name: "Robot Body",
    parts: [
      B("#0099ff", [0.56, 0.36, 0.56], [0, 0.26, 0]),
      B("#ffffff", [0.42, 0.3, 0.42], [0, 0.6, 0]),
      B("#123", [0.3, 0.1, 0.06], [0, 0.63, 0.22]),
      B("#ff0000", [0.1, 0.1, 0.1], [0, 0.98, 0]),
    ],
  },
  sim: {
    name: "City House",
    parts: [
      B("#f3efe6", [0.72, 0.55, 0.72], [0, 0.28, 0]),
      B("#e63946", [0.86, 0.14, 0.86], [0, 0.63, 0]),
      B("#5c4632", [0.2, 0.32, 0.04], [0, 0.16, 0.38]),
    ],
  },
  composite: {
    name: "Delivery Van",
    parts: [
      B("#ff9900", [1.0, 0.42, 0.55], [0, 0.21, 0]),
      B("#d9e1e8", [0.3, 0.3, 0.5], [0.62, 0.18, 0]),
      B("#123", [0.22, 0.16, 0.06], [0.72, 0.34, 0.26]),
      B("#123", [0.22, 0.16, 0.06], [0.72, 0.34, -0.26]),
    ],
  },
  "capsule-body": {
    name: "Capsule Body",
    parts: [
      CP("#ff9900", 0.3, 0.8, [0, 0.7, 0]),
      B("#123", [0.39, 0.135, 0.12], [0, 0.924, 0.246]),
    ],
  },
  "capsule-ghost": {
    name: "Capsule Ghost",
    parts: [
      CP("#7ad7ff", 0.3, 0.8, [0, 0.7, 0], [0, 0, 0], 16, 0.45),
      B("#123", [0.39, 0.135, 0.12], [0, 0.924, 0.246], [0, 0, 0], 0.45),
    ],
  },
  "low-poly-person": {
    name: "Low-Poly Person",
    parts: personParts("#ff9900", "#a8714a", "#6b3e1e", "#4a4a4a", { bodyRadius: 0.3 }),
  },
  "low-poly-carrying": {
    name: "Low-Poly Carrying",
    parts: [
      ...personParts("#0099ff", "#a8714a", "#8a8a8a", "#5b4a3a", { carrying: true, apron: true }),
      B("#ff0000", [0.22, 0.22, 0.22], [0, 1.57, 0.42]),
    ],
  },
  "solid-box": {
    name: "Solid Box",
    parts: [B("#0099ff", [0.6, 0.6, 0.6], [0, 0.3, 0])],
  },
  "solid-cylinder-coin": {
    name: "Solid Cylinder Coin",
    parts: [CY("#ffcc33", [0.3, 0.3, 0.08], [0, 0.3, 0], [90, 0, 0], 24)],
  },
  "slope-shapes": {
    name: "Slope Shapes",
    parts: [
      { kind: "prism", color: "#e63946", size: [0.9, 0.5, 0.9], pos: [-0.95, 0.25, 0], rot: [0, 0, 0], segments: 16 },
      { kind: "wedge", color: "#0099ff", size: [0.9, 0.5, 0.9], pos: [0, 0.25, 0], rot: [0, 0, 0], segments: 16 },
      { kind: "taper", color: "#ff9900", size: [0.9, 0.6, 0.9, 0.5], pos: [0.95, 0.3, 0], rot: [0, 0, 0], segments: 16 },
    ],
  },
  cabinet: {
    name: "Cabinet",
    parts: [
      B("#eeeeee", [1.8, 0.12, 1.4], [0, 0.06, 0.55]),
      B("#333333", [2.1, 1.62, 0.15], [0, 1.1, 0]),
      B("#0099ff", [0.6, 0.2, 0.3], [0.5, 0.15, 0.4]),
    ],
  },
  "button-3d": {
    name: "Button 3D",
    parts: [
      CY("#9aa3ad", [0.05, 0.05, 0.5], [0, 0.25, 0]),
      B("#333333", [1.0, 0.55, 0.1], [0, 0.55, 0]),
      B("#e63946", [0.9, 0.42, 0.12], [0, 0.55, 0.02]),
    ],
  },
  "fridge-shrimp": {
    name: "Fridge Shrimp",
    parts: [
      SP("#ff8a65", 0.19, [-0.18, 0.24, 0], 10),
      SP("#ff8a65", 0.16, [0.02, 0.36, 0], 10),
      SP("#ff8a65", 0.13, [0.2, 0.44, 0], 10),
      B("#ff8a65", [0.2, 0.05, 0.2], [0.34, 0.5, 0], [0, 0, -30]),
      SP("#123", 0.035, [0.24, 0.5, 0.1], 8),
      SP("#123", 0.035, [0.24, 0.5, -0.1], 8),
    ],
  },
  "fridge-spark-fast": {
    name: "Fridge Spark (Fast)",
    parts: [
      B("#ff9900", [0.2, 0.2, 0.2], [0, 0.3, 0]),
      B("#ffcc33", [0.08, 0.42, 0.08], [0, 0.3, 0]),
      B("#ffcc33", [0.42, 0.08, 0.08], [0, 0.3, 0]),
      B("#ffcc33", [0.08, 0.42, 0.08], [0, 0.3, 0], [45, 0, 0]),
      B("#ffcc33", [0.42, 0.08, 0.08], [0, 0.3, 0], [0, 0, 45]),
    ],
  },
  "fridge-spark-slow": {
    name: "Fridge Spark (Slow)",
    parts: [
      B("#7ad7ff", [0.14, 0.14, 0.14], [0, 0.22, 0]),
      B("#b3e5fc", [0.06, 0.3, 0.06], [0, 0.22, 0]),
      B("#b3e5fc", [0.3, 0.06, 0.06], [0, 0.22, 0]),
      B("#b3e5fc", [0.06, 0.3, 0.06], [0, 0.22, 0], [45, 0, 0]),
    ],
  },
  "ice-maker": {
    name: "Ice Maker",
    parts: [
      B("#a5b6c5", [1.35, 0.85, 1.35], [0, 0.48, 0]),
      B("#ffa75e", [0.2, 0.72, 0.2], [0.5, 0.48, -0.5]),
      B("#e8fbff", [0.42, 0.42, 0.42], [0, 1.12, 0], [0, 0, 0], 0.85),
    ],
  },
  "ice-cube": {
    name: "Ice Cube",
    parts: [B("#e8fbff", [0.42, 0.42, 0.42], [0, 0.21, 0], [0, 0, 0], 0.8)],
  },
  "bowling-pin": {
    name: "Bowling Pin",
    parts: [
      CY("#f5f1e8", [0.21, 0.19, 0.04], [0, 0.02, 0], [0, 0, 0], 24),
      CY("#f5f1e8", [0.19, 0.21, 0.12], [0, 0.1, 0], [0, 0, 0], 24),
      CY("#f5f1e8", [0.16, 0.19, 0.12], [0, 0.22, 0], [0, 0, 0], 24),
      CY("#f5f1e8", [0.135, 0.16, 0.12], [0, 0.34, 0], [0, 0, 0], 24),
      CY("#f5f1e8", [0.125, 0.135, 0.1], [0, 0.46, 0], [0, 0, 0], 24),
      CY("#f5f1e8", [0.135, 0.125, 0.1], [0, 0.56, 0], [0, 0, 0], 24),
      CY("#f5f1e8", [0.17, 0.135, 0.08], [0, 0.65, 0], [0, 0, 0], 24),
      CY("#f5f1e8", [0.18, 0.17, 0.08], [0, 0.73, 0], [0, 0, 0], 24),
      CY("#f5f1e8", [0.165, 0.18, 0.1], [0, 0.81, 0], [0, 0, 0], 24),
      CY("#f5f1e8", [0.13, 0.165, 0.1], [0, 0.91, 0], [0, 0, 0], 24),
      CY("#f5f1e8", [0.09, 0.13, 0.08], [0, 1.0, 0], [0, 0, 0], 24),
      CY("#f5f1e8", [0.05, 0.09, 0.05], [0, 1.065, 0], [0, 0, 0], 24),
      SP("#f5f1e8", 0.05, [0, 1.12, 0], 16),
      CY("#cc2233", [0.145, 0.145, 0.04], [0, 0.56, 0], [0, 0, 0], 24),
      CY("#cc2233", [0.17, 0.17, 0.04], [0, 0.63, 0], [0, 0, 0], 24),
    ],
  },
  "bowling-ball": {
    name: "Bowling Ball",
    parts: [
      SP("#2b2b8f", 0.21, [0, 0.21, 0], 20),
      SP("#111111", 0.025, [0.05, 0.4, 0.03], 8),
      SP("#111111", 0.025, [-0.04, 0.41, -0.02], 8),
      SP("#111111", 0.025, [0.01, 0.39, -0.07], 8),
    ],
  },
  "prize-chest": {
    name: "Prize Chest",
    parts: [
      B("#8b5a2b", [1.4, 0.7, 0.9], [0, 0.35, 0]),
      B("#5b3a1b", [1.44, 0.12, 0.94], [0, 0.6, 0]),
      B("#8b5a2b", [1.4, 0.14, 0.9], [0, 1.13, -0.6], [-108.9, 0, 0]),
      B("#5b3a1b", [1.44, 0.08, 0.94], [0, 1.2, -0.66], [-108.9, 0, 0]),
    ],
  },
  bottle: {
    name: "Bottle",
    parts: [
      CY("#b4c0ce", [0.16, 0.16, 0.9], [0, 0.45, 0], [0, 0, 0], 16, 0.35),
      CY("#ff9900", [0.135, 0.135, 0.17], [0, 0.12, 0], [0, 0, 0], 16, 0.9),
      CY("#ff0000", [0.135, 0.135, 0.17], [0, 0.3, 0], [0, 0, 0], 16, 0.9),
      CY("#00cc44", [0.135, 0.135, 0.17], [0, 0.48, 0], [0, 0, 0], 16, 0.9),
      CY("#0099ff", [0.135, 0.135, 0.17], [0, 0.66, 0], [0, 0, 0], 16, 0.9),
      CY("#b4c0ce", [0.09, 0.13, 0.18], [0, 0.98, 0], [0, 0, 0], 16, 0.5),
    ],
  },
  "ball-serpent-ball": {
    name: "Ball Serpent Ball",
    parts: [
      SP("#ff3b30", 0.27, [0.5, 0.27, 0], 16),
      SP("#ffcc00", 0.27, [0, 0.27, 0], 16),
      SP("#34c759", 0.27, [-0.5, 0.27, 0], 16),
      SP("#0a84ff", 0.27, [-1.0, 0.27, 0], 16),
    ],
  },
  "mini-golf-course": miniGolfCourseSpec(),
  "contour-terrain": {
    name: "Contour Terrain",
    parts: [
      B("#4d9e57", [3, 0.25, 4.4], [0, 0.12, 0]),
      B("#7dce82", [1.6, 0.28, 4.2], [0, 0.14, 0]),
      SP("#7dce82", 0.7, [-1, 0, -1], 12),
      SP("#4d9e57", 0.9, [1.1, 0, 1.2], 12),
      B("#e8d2b0", [0.8, 0.3, 0.6], [0.8, 0.15, -0.5], [0, 20, 0]),
      B("#0099ff", [0.9, 0.3, 0.7], [-0.8, 0.15, -1.4]),
      CY("#ffffff", [0.3, 0.3, 0.03], [0, 0.3, -1.9], [0, 0, 0], 20),
      B("#d9dde3", [0.04, 1, 0.04], [0, 0.8, 1.9]),
      B("#ff0000", [0.03, 0.2, 0.32], [0, 1.2, 1.74]),
    ],
  },
  tank: {
    name: "Tank",
    parts: [
      B("#333333", [0.28, 0.16, 0.28], [-0.38, 0.08, 0.32]),
      B("#333333", [0.28, 0.16, 0.28], [0.38, 0.08, 0.32]),
      B("#333333", [0.28, 0.16, 0.28], [-0.38, 0.08, -0.32]),
      B("#333333", [0.28, 0.16, 0.28], [0.38, 0.08, -0.32]),
      B("#0072bc", [0.9, 0.42, 1.05], [0, 0.34, 0]),
      B("#00aeef", [0.42, 0.28, 0.42], [0, 0.64, -0.08]),
      B("#f4f4f4", [0.16, 0.16, 0.7], [0, 0.58, 0.62]),
    ],
  },
  "platform-block": {
    name: "Platform Block",
    parts: [
      B("#b9c4d0", [2, 0.6, 2], [0, 0.3, 0]),
      B("#eef3f8", [2.04, 0.14, 2.04], [0, 0.53, 0]),
      B("#8fd18a", [1.88, 0.05, 1.88], [0, 0.62, 0]),
    ],
  },
  "ramp-block": {
    name: "Ramp Block",
    parts: [
      B("#7ad7ff", [1.8, 0.1, 2.4], [0, 0.42, 0], [-26.6, 0, 0]),
      B("#445566", [0.12, 1, 0.12], [-0.84, 0.5, 1.0]),
      B("#445566", [0.12, 1, 0.12], [0.84, 0.5, 1.0]),
      B("#ffd166", [0.18, 0.18, 0.18], [-0.84, 1.09, 1.0]),
      B("#ffd166", [0.18, 0.18, 0.18], [0.84, 1.09, 1.0]),
    ],
  },
  "portal-gate": {
    name: "Portal Gate",
    parts: [
      CY("#b388ff", [0.62, 0.62, 0.09], [0, 0.72, 0], [90, 0, 0], 24),
      CY("#e1bee7", [0.55, 0.55, 0.02], [0, 0.72, 0], [90, 0, 0], 24, 0.55),
      B("#5e35b1", [0.16, 0.5, 0.16], [-0.62, 0.25, 0]),
      B("#5e35b1", [0.16, 0.5, 0.16], [0.62, 0.25, 0]),
      B("#ffffff", [0.18, 0.18, 0.18], [0, 1.48, 0]),
    ],
  },
  "goodshot-goal": {
    name: "GoodShot Goal",
    parts: [
      B("#c62828", [1.15, 1.15, 1.15], [0, 0.575, 0]),
      B("#ffd166", [0.414, 0.414, 0.414], [0, 1.357, 0]),
    ],
  },
  "goodshot-tree": {
    name: "GoodShot Tree",
    parts: [
      B("#8b5a2b", [0.22, 0.9, 0.22], [0, 0.45, 0]),
      B("#3d9b4f", [0.95, 0.95, 0.95], [0, 1.35, 0]),
    ],
  },
  bumper: {
    name: "Bumper",
    parts: [
      B("#ff9900", [0.55, 0.9, 0.55], [0, 0.45, 0]),
      B("#ffffff", [0.55, 0.18, 0.55], [0, 0.82, 0]),
    ],
  },
  "racer-car": {
    name: "Racer Car",
    parts: [
      B("#e63946", [1, 0.36, 1.9], [0, 0.36, 0]),
      B("#123", [0.8, 0.3, 0.9], [0, 0.66, -0.15]),
      B("#e63946", [1.1, 0.08, 0.3], [0, 0.62, -0.92]),
      B("#123", [0.18, 0.36, 0.4], [-0.52, 0.18, 0.62]),
      B("#123", [0.18, 0.36, 0.4], [0.52, 0.18, 0.62]),
      B("#123", [0.18, 0.36, 0.4], [-0.52, 0.18, -0.62]),
      B("#123", [0.18, 0.36, 0.4], [0.52, 0.18, -0.62]),
    ],
  },
  "bomb-maze-player": {
    name: "Bomb Maze Player",
    parts: [
      B("#ffffff", [0.336, 0.4, 0.336], [0, 0.22, 0]),
      B("#ff9900", [0.276, 0.22, 0.276], [0, 0.53, 0]),
      B("#123", [0.192, 0.08, 0.04], [0, 0.56, 0.144]),
    ],
  },
  "bomb-maze-enemy": {
    name: "Bomb Maze Enemy",
    parts: [
      B("#ff0000", [0.36, 0.36, 0.36], [0, 0.2, 0]),
      B("#ffffff", [0.084, 0.1, 0.04], [-0.072, 0.28, 0.18]),
      B("#ffffff", [0.084, 0.1, 0.04], [0.072, 0.28, 0.18]),
    ],
  },
  bomb: {
    name: "Bomb",
    parts: [
      B("#222831", [0.36, 0.36, 0.36], [0, 0.192, 0]),
      B("#ff9900", [0.06, 0.16, 0.06], [0, 0.44, 0]),
    ],
  },
  pickup: {
    name: "Pickup",
    parts: [
      B("#ffffff", [0.48, 0.04, 0.48], [0, 0.02, 0]),
      B("#ff9900", [0.216, 0.216, 0.216], [0, 0.28, 0], [0, 45, 0]),
    ],
  },
  snake: {
    name: "Snake",
    parts: [
      SP("#34c759", 0.17, [-0.55, 0.17, 0.3], 12),
      SP("#34c759", 0.17, [-0.25, 0.17, 0.05], 12),
      SP("#34c759", 0.17, [0.05, 0.17, -0.1], 12),
      SP("#34c759", 0.17, [0.35, 0.17, 0.05], 12),
      SP("#2f9e4f", 0.19, [0.62, 0.2, 0.2], 12),
      B("#ff0000", [0.16, 0.03, 0.03], [0.85, 0.2, 0.2]),
      SP("#123", 0.035, [0.68, 0.28, 0.32], 8),
      SP("#123", 0.035, [0.68, 0.28, 0.08], 8),
    ],
  },
  "snake-food": {
    name: "Snake Food",
    parts: [
      SP("#ff0000", 0.17, [0, 0.18, 0], 14),
      CY("#8a5a2b", [0.02, 0.03, 0.14], [0, 0.4, 0], [0, 0, -18], 8),
      B("#3f9e4d", [0.16, 0.03, 0.08], [0.1, 0.44, 0], [0, 30, 0]),
    ],
  },
  "air-hockey-table": {
    name: "Air Hockey Table",
    parts: [
      B("#123456", [2.2, 0.18, 1.2], [0, 0.35, 0]),
      B("#ffffff", [2.0, 0.05, 1.0], [0, 0.46, 0]),
      B("#ff0000", [2.0, 0.12, 0.05], [0, 0.5, -0.5]),
      B("#0099ff", [2.0, 0.12, 0.05], [0, 0.5, 0.5]),
      CY("#ff0000", [0.09, 0.11, 0.1], [-0.7, 0.53, 0], [0, 0, 0], 16),
      CY("#0099ff", [0.09, 0.11, 0.1], [0.7, 0.53, 0], [0, 0, 0], 16),
      CY("#123456", [0.06, 0.06, 0.03], [0, 0.5, 0.1], [0, 0, 0], 16),
      B("#5c6770", [0.18, 0.3, 0.18], [-0.9, 0.15, -0.4]),
      B("#5c6770", [0.18, 0.3, 0.18], [0.9, 0.15, -0.4]),
      B("#5c6770", [0.18, 0.3, 0.18], [-0.9, 0.15, 0.4]),
      B("#5c6770", [0.18, 0.3, 0.18], [0.9, 0.15, 0.4]),
    ],
  },
  "stack-tower-block": {
    name: "Stack Tower Block",
    parts: [
      B("#e63946", [0.9, 0.22, 0.45], [0, 0.11, 0]),
      B("#ff9900", [0.9, 0.22, 0.45], [0.08, 0.33, 0.02], [0, 6, 0]),
      B("#0099ff", [0.9, 0.22, 0.45], [-0.05, 0.55, -0.02], [0, -4, 0]),
    ],
  },
  "breakout-bricks": {
    name: "Breakout Bricks",
    parts: [
      B("#ff0000", [0.55, 0.18, 0.12], [-0.85, 0.75, 0]),
      B("#ff9900", [0.55, 0.18, 0.12], [-0.28, 0.75, 0]),
      B("#ffcc00", [0.55, 0.18, 0.12], [0.28, 0.75, 0]),
      B("#34c759", [0.55, 0.18, 0.12], [0.85, 0.75, 0]),
      B("#0099ff", [0.55, 0.18, 0.12], [-0.85, 0.53, 0]),
      B("#bf5af2", [0.55, 0.18, 0.12], [-0.28, 0.53, 0]),
      B("#ff3b30", [0.55, 0.18, 0.12], [0.28, 0.53, 0]),
      B("#7ad7ff", [0.55, 0.18, 0.12], [0.85, 0.53, 0]),
      B("#123456", [0.16, 0.06, 0.16], [0.3, 0.25, 0], [0, 45, 45]),
    ],
  },
  "type-battle-screen": {
    name: "Type Battle Screen",
    parts: [
      B("#123456", [1.3, 0.85, 0.06], [0, 0.85, 0]),
      B("#7ad7ff", [1.15, 0.7, 0.02], [0, 0.85, 0.04]),
      B("#5c6770", [0.12, 0.4, 0.08], [0, 0.28, 0]),
      B("#333333", [0.7, 0.05, 0.3], [0, 0.05, 0]),
      B("#d9dde3", [1.1, 0.05, 0.35], [0, 0.08, 0.45], [6, 0, 0]),
    ],
  },
  "lane-runner-set": {
    name: "Lane Runner Set",
    parts: [
      B("#5c6770", [0.8, 0.04, 3], [-0.9, 0.02, 0]),
      B("#7a7f87", [0.8, 0.04, 3], [0, 0.02, 0]),
      B("#5c6770", [0.8, 0.04, 3], [0.9, 0.02, 0]),
      B("#e63946", [0.55, 0.1, 0.05], [0, 0.2, -1.2]),
      CY("#ff9900", [0.06, 0.12, 0.3], [-0.9, 0.15, 0.8], [0, 0, 0], 12),
      CY("#ff9900", [0.06, 0.12, 0.3], [0.9, 0.15, -0.6], [0, 0, 0], 12),
    ],
  },
  "grapple-set": {
    name: "Grapple Set",
    parts: [
      CY("#9aa3ad", [0.04, 0.04, 1.3], [0, 0.75, 0], [0, 0, 24], 10),
      CY("#c9d3dd", [0.05, 0.02, 0.45], [0.3, 0.28, 0], [0, 0, 65], 10),
      CY("#c9d3dd", [0.05, 0.02, 0.45], [-0.05, 0.22, 0.18], [65, 0, -35], 10),
      B("#8b5a2b", [0.5, 0.35, 0.5], [0, 0.18, 0]),
      SP("#ffd166", 0.09, [-0.28, 1.32, 0], 10),
    ],
  },
  skater: {
    name: "Skater",
    parts: [
      ...personParts("#ff5a3c", "#a8714a", "#c9a05a", "#3d5a40", { scale: 0.85 }),
      B("#e63946", [0.7, 0.05, 0.22], [0, 0.08, 0]),
      CY("#123456", [0.06, 0.06, 0.04], [-0.25, 0.04, 0.09], [90, 0, 0], 12),
      CY("#123456", [0.06, 0.06, 0.04], [0.25, 0.04, 0.09], [90, 0, 0], 12),
      CY("#123456", [0.06, 0.06, 0.04], [-0.25, 0.04, -0.09], [90, 0, 0], 12),
      CY("#123456", [0.06, 0.06, 0.04], [0.25, 0.04, -0.09], [90, 0, 0], 12),
    ],
  },
  "skate-obstacles": {
    name: "Skate Obstacles",
    parts: [
      B("#9aa3ad", [1.4, 0.08, 1.2], [-0.8, 0.3, 0], [0, 0, 24]),
      CY("#c9d3dd", [0.03, 0.03, 1.6], [0.8, 0.55, 0], [0, 0, 90], 10),
      CY("#5c6770", [0.03, 0.03, 0.55], [0.15, 0.28, 0]),
      CY("#5c6770", [0.03, 0.03, 0.55], [1.45, 0.28, 0]),
      CY("#ff9900", [0.05, 0.14, 0.35], [0.8, 0.18, 0.7], [0, 0, 0], 12),
    ],
  },
  shopkeeper: {
    name: "Shopkeeper",
    parts: [
      ...personParts("#0099ff", "#a8714a", "#8a8a8a", "#5b4a3a", { carrying: true, apron: true }),
      B("#ff0000", [0.22, 0.22, 0.22], [0, 1.02, 0.42]),
    ],
  },
  shopper: {
    name: "Shopper",
    parts: personParts("#ff5a3c", "#a8714a", "#c9a05a", "#3d5a40"),
  },
  crate: {
    name: "Crate",
    parts: [
      B("#e8d2b0", [0.84, 0.16, 0.66], [0, 0.08, 0]),
      B("#ff9900", [0.16, 0.16, 0.16], [-0.285, 0.24, -0.095]),
      B("#ff9900", [0.16, 0.16, 0.16], [-0.095, 0.24, -0.095]),
      B("#ff9900", [0.16, 0.16, 0.16], [0.095, 0.24, -0.095]),
      B("#ff9900", [0.16, 0.16, 0.16], [0.285, 0.24, -0.095]),
      B("#ff9900", [0.16, 0.16, 0.16], [-0.285, 0.24, 0.095]),
      B("#ff9900", [0.16, 0.16, 0.16], [-0.095, 0.24, 0.095]),
      B("#ff9900", [0.16, 0.16, 0.16], [0.095, 0.24, 0.095]),
      B("#ff9900", [0.16, 0.16, 0.16], [0.285, 0.24, 0.095]),
    ],
  },
  "locked-crate": {
    name: "Locked Crate",
    parts: [
      B("#d9dde3", [0.84, 0.16, 0.66], [0, 0.08, 0]),
      B("#b4c0ce", [0.88, 0.8, 0.8], [0, 0.56, 0], [0, 0, 0], 0.5),
      B("#5c6770", [0.2, 0.14, 0.05], [0, 0.45, 0.43]),
    ],
  },
  "door-sign": {
    name: "Door Sign",
    parts: [
      B("#7dce82", [1.3, 0.42, 0.08], [0, 0.25, 0]),
      B("#5c4632", [0.08, 0.3, 0.08], [-0.55, 0.02, 0]),
      B("#5c4632", [0.08, 0.3, 0.08], [0.55, 0.02, 0]),
    ],
  },
  chef: {
    name: "Chef",
    parts: [
      ...personParts("#ffffff", "#6e4630", "#6b3e1e", "#5b4a3a", { carrying: true }),
      CY("#f7f7f7", [0.15, 0.15, 0.08], [0, 1.58, 0], [0, 0, 0], 8),
      SP("#f7f7f7", 0.18, [0, 1.7, 0], 7),
      CY("#e9b872", [0.26, 0.26, 0.05], [0, 1.0, 0.42], [0, 0, 0], 12),
      CY("#d1495b", [0.218, 0.218, 0.01], [0, 1.03, 0.42], [0, 0, 0], 12),
      CY("#fff3c4", [0.182, 0.182, 0.01], [0, 1.04, 0.42], [0, 0, 0], 10),
    ],
  },
  diner: {
    name: "Diner",
    parts: [
      ...personParts("#b39ddb", "#d9a37a", "#c9a05a", "#5b4a3a", { scale: 0.85 }),
      CY("#e9b872", [0.2, 0.2, 0.04], [0, 1.62, 0], [28.6, 0, 0], 12),
      CY("#d1495b", [0.168, 0.168, 0.01], [0, 1.63, 0.02], [28.6, 0, 0], 12),
      B("#7dce82", [0.6, 0.06, 0.04], [0, 1.47, 0]),
    ],
  },
  pizza: {
    name: "Pizza",
    parts: [
      CY("#e9b872", [0.36, 0.36, 0.05], [0, 0.025, 0], [0, 0, 0], 12),
      CY("#d1495b", [0.302, 0.302, 0.01], [0, 0.054, 0], [0, 0, 0], 12),
      CY("#fff3c4", [0.252, 0.252, 0.01], [0, 0.062, 0], [0, 0, 0], 10),
      B("#d1495b", [0.072, 0.029, 0.072], [0.162, 0.08, 0]),
      B("#6cbf5a", [0.072, 0.029, 0.072], [0.081, 0.08, 0.14]),
      B("#ffcc33", [0.072, 0.029, 0.072], [-0.081, 0.08, 0.14]),
      B("#d1495b", [0.072, 0.029, 0.072], [-0.162, 0.08, 0]),
      B("#6cbf5a", [0.072, 0.029, 0.072], [-0.081, 0.08, -0.14]),
      B("#ffcc33", [0.072, 0.029, 0.072], [0.081, 0.08, -0.14]),
    ],
  },
  "pantry-table": pantrySpec(),
  oven: {
    name: "Oven",
    parts: [
      B("#5c6770", [1.6, 1.0, 0.8], [0, 0.5, 0]),
      B("#123456", [1.3, 0.6, 0.06], [0, 0.5, 0.43]),
      CY("#9aa3ad", [0.03, 0.03, 1.1], [0, 0.88, 0.48], [0, 0, 90], 10),
      B("#333333", [0.4, 0.35, 0.4], [-0.4, 1.18, -0.1]),
      CY("#e9b872", [0.22, 0.22, 0.04], [0.35, 1.02, 0.1], [0, 0, 0], 12),
    ],
  },
  "garden-plot": {
    name: "Garden Plot",
    parts: [
      B("#8a5a3b", [1.4, 0.12, 1.2], [0, 0.06, 0]),
      B("#6cbf5a", [0.05, 0.5, 0.05], [-0.35, 0.37, 0]),
      B("#6cbf5a", [0.3, 0.05, 0.1], [-0.35, 0.32, 0]),
      B("#6cbf5a", [0.1, 0.05, 0.3], [-0.35, 0.45, 0]),
      B("#ff0000", [0.13, 0.13, 0.13], [-0.25, 0.57, 0.08]),
      B("#ff0000", [0.13, 0.13, 0.13], [-0.45, 0.62, -0.06]),
      B("#6cbf5a", [0.05, 0.5, 0.05], [0.35, 0.37, 0]),
      B("#6cbf5a", [0.3, 0.05, 0.1], [0.35, 0.32, 0]),
      B("#6cbf5a", [0.1, 0.05, 0.3], [0.35, 0.45, 0]),
      B("#ff0000", [0.13, 0.13, 0.13], [0.45, 0.57, 0.08]),
      B("#ff0000", [0.13, 0.13, 0.13], [0.25, 0.62, -0.06]),
    ],
  },
  angler: {
    name: "Angler",
    parts: [
      // Bare legs and feet below the tunic hem (tunic covers the hips).
      CP("#f3ac7d", 0.09, 0.38, [-0.11, 0.24, 0], [0, 0, 0], 14),
      CP("#f3ac7d", 0.09, 0.38, [0.11, 0.24, 0], [0, 0, 0], 14),
      SP("#f3ac7d", 0.1, [-0.11, 0.06, 0.08], 12),
      SP("#f3ac7d", 0.1, [0.11, 0.06, 0.08], 12),
      // Tapered cream tunic: the game uses flattened cylinders for these parts;
      // the editor uses cylinders because its spec has no per-mesh scale slot.
      CY("#f4e8c8", [0.26, 0.23, 0.48], [0, 1.02, 0], [0, 0, 0], 32),
      CY("#f4e8c8", [0.23, 0.27, 0.28], [0, 0.6, 0], [0, 0, 0], 32),
      // Shoulder balls, wide sleeves, bare forearms and round hands.
      SP("#f4e8c8", 0.11, [-0.27, 1.18, 0], 16),
      SP("#f4e8c8", 0.11, [0.27, 1.18, 0], 16),
      CY("#f4e8c8", [0.1, 0.115, 0.36], [-0.29, 0.97, 0], [0, 0, -3.4], 24),
      CY("#f4e8c8", [0.1, 0.115, 0.36], [0.29, 0.97, 0], [0, 0, 3.4], 24),
      CP("#f3ac7d", 0.075, 0.17, [-0.28, 0.67, 0.01], [0, 0, 0], 14),
      CP("#f3ac7d", 0.075, 0.17, [0.28, 0.67, 0.01], [0, 0, 0], 14),
      SP("#f3ac7d", 0.1, [-0.28, 0.46, 0.02], 16),
      SP("#f3ac7d", 0.1, [0.28, 0.46, 0.02], 16),
      // Rope belt with knot/tail.
      CY("#c9a05a", [0.245, 0.245, 0.075], [0, 0.76, 0], [0, 0, 0], 24),
      SP("#b98d4f", 0.055, [0.02, 0.74, 0.245], 12),
      B("#c9a05a", [0.045, 0.34, 0.055], [0.06, 0.57, 0.25], [0, 0, -10.3]),
      // Short neck bridging head (bottom ~1.28) and tunic collar (~1.26).
      CY("#f3ac7d", [0.11, 0.13, 0.16], [0, 1.3, 0], [0, 0, 0], 20),
      // Round head, ears, full hair cap/side hair and soft front locks.
      SP("#f3ac7d", 0.27, [0, 1.56, 0], 24),
      SP("#efa473", 0.052, [-0.26, 1.52, 0], 14),
      SP("#efa473", 0.052, [0.26, 1.52, 0], 14),
      SP("#5d4032", 0.278, [0, 1.74, -0.03], 22),
      // Back hair: solid sphere behind the head so the nape reads as hair.
      SP("#5d4032", 0.272, [0, 1.6, -0.06], 24),
      CP("#5d4032", 0.078, 0.14, [-0.235, 1.63, 0.02], [0, 0, 6.9], 14),
      CP("#5d4032", 0.078, 0.14, [0.235, 1.63, 0.02], [0, 0, -6.9], 14),
      ...[-0.19, -0.095, 0, 0.095, 0.19].map((x, i) =>
        CP(
          i % 2 ? "#6f4b39" : "#86604a",
          0.056,
          0.07,
          [x, 1.745 - (i % 2) * 0.01, 0.195 - Math.abs(x) * 0.25],
          [6.9, 0, (2 - i) * 8],
          16
        )
      ),
      // Face: large eyes sitting proud of the white, with highlights, brows, nose.
      ...[-1, 1].map((side) => SP("#ffffff", 0.05, [side * 0.1, 1.545, 0.235], 16)),
      ...[-1, 1].map((side) => SP("#4b2d1b", 0.035, [side * 0.1, 1.541, 0.277], 16)),
      ...[-1, 1].map((side) => SP("#ffffff", 0.008, [side * 0.089, 1.564, 0.31], 10)),
      ...[-1, 1].map((side) =>
        B("#513629", [0.078, 0.013, 0.016], [side * 0.1, 1.64, 0.27], [0, 0, -side * 3.4])
      ),
      SP("#efa473", 0.04, [0, 1.485, 0.27], 14),
      // Shallow smile hugging the face, just below the nose.
      B("#6b342c", [0.062, 0.014, 0.012], [-0.028, 1.415, 0.228], [0, 0, -19.5]),
      B("#6b342c", [0.062, 0.014, 0.012], [0.028, 1.415, 0.228], [0, 0, 19.5]),
    ],
  },
  rod: {
    name: "Rod",
    parts: [
      // Long shaft + reel block, angled out over the water. Origin at the
      // grip; the shaft runs along +Z before the tilt.
      B("#5c4632", [0.05, 0.05, 1.9], [0, 0, 0.85], [-28.6, 0, -14.3]),
      B("#123456", [0.09, 0.09, 0.09], [0, 0, 0.1], [-28.6, 0, -14.3]),
    ],
  },
  fish: {
    name: "Fish",
    parts: [
      B("#ff9900", [0.62, 0.3, 0.2], [0, 0.3, 0]),
      B("#ff9900", [0.3, 0.44, 0.06], [-0.44, 0.3, 0]),
      B("#123", [0.08, 0.08, 0.04], [0.22, 0.35, 0.11]),
    ],
  },
  "pond-set": pondSpec(),
  "caught-card": {
    name: "Caught Card",
    parts: [
      B("#ffffff", [2.6, 1.15, 0.06], [0, 0.58, 0], [0, 0, 0], 0.95),
      B("#ff9900", [0.713, 0.345, 0.23], [0, 0.8, 0.08]),
      B("#ff9900", [0.345, 0.506, 0.06], [-0.506, 0.8, 0.08]),
      B("#123", [0.08, 0.08, 0.04], [0.253, 0.86, 0.205]),
    ],
  },
  "city-house": {
    name: "City House",
    parts: [
      B("#f3efe6", [0.72, 0.55, 0.72], [0, 0.28, 0]),
      B("#e63946", [0.86, 0.14, 0.86], [0, 0.63, 0]),
      B("#5c4632", [0.2, 0.32, 0.04], [0, 0.16, 0.38]),
      B("#123", [0.16, 0.16, 0.04], [-0.2, 0.36, 0.38]),
      B("#123", [0.16, 0.16, 0.04], [0.2, 0.36, 0.38]),
    ],
  },
  "city-shop": {
    name: "City Shop",
    parts: [
      B("#ffd166", [0.8, 0.62, 0.8], [0, 0.31, 0]),
      B("#0099ff", [0.92, 0.16, 0.92], [0, 0.7, 0]),
      B("#7ec8e3", [0.5, 0.34, 0.04], [0, 0.2, 0.42]),
      B("#ffffff", [0.3, 0.12, 0.04], [0, 0.5, 0.42]),
    ],
  },
  "city-park-road": {
    name: "City Park + Road",
    parts: [
      B("#7dce82", [0.9, 0.06, 0.9], [-0.6, 0.03, 0]),
      CY("#8a5a2b", [0.05, 0.06, 0.34], [-0.8, 0.17, -0.1], [0, 0, 0], 10),
      CY("#3f9e4d", [0.24, 0.24, 0.1], [-0.8, 0.42, -0.1], [0, 0, 0], 12),
      CY("#8a5a2b", [0.04, 0.05, 0.26], [-0.35, 0.13, 0.18], [0, 0, 0], 10),
      CY("#5cb866", [0.18, 0.18, 0.1], [-0.35, 0.33, 0.18], [0, 0, 0], 12),
      B("#5c6770", [1.0, 0.04, 1.0], [0.6, 0.02, 0]),
      B("#ffcc33", [0.7, 0.02, 0.08], [0.6, 0.045, 0]),
    ],
  },
  "metro-house": {
    name: "Metro House",
    parts: [
      B("#f3efe6", [0.72, 0.55, 0.72], [0, 0.28, 0]),
      B("#e63946", [0.86, 0.14, 0.86], [0, 0.63, 0]),
      B("#5c4632", [0.2, 0.32, 0.04], [0, 0.16, 0.38]),
      B("#62c8dd", [0.16, 0.16, 0.04], [-0.21, 0.36, 0.36]),
      B("#64c8dc", [0.16, 0.16, 0.04], [0.2, 0.36, 0.36]),
      { kind: "prism", color: "#ff3946", size: [0.85, 0.35, 0.8], pos: [0, 0.86, 0], rot: [0, 0, 0], segments: 16 },
      B("#93a48a", [0.15, 0.7, 0.15], [-0.25, 0.81, -0.14]),
    ],
  },
  "metro-shop": {
    name: "Metro Shop",
    parts: [
      B("#ffd166", [0.8, 0.62, 0.8], [0, 0.31, 0]),
      B("#0099ff", [0.92, 0.14, 0.92], [0, 0.63, 0]),
      B("#7ec8e3", [0.5, 0.34, 0.04], [0, 0.2, 0.42]),
      B("#ffffff", [0.3, 0.12, 0.04], [0, 0.5, 0.42]),
    ],
  },
  "metro-park": {
    name: "Metro Park",
    parts: [
      B("#7dce82", [0.9, 0.06, 0.9], [0, 0.03, 0]),
      CY("#8a5a2b", [0.05, 0.06, 0.34], [-0.2, 0.17, -0.1], [0, 0, 0], 10),
      CY("#3f9e4d", [0.24, 0.24, 0.1], [-0.2, 0.42, -0.1], [0, 0, 0], 12),
      CY("#8a5a2b", [0.04, 0.05, 0.26], [0.25, 0.13, 0.18], [0, 0, 0], 10),
      CY("#5cb866", [0.18, 0.18, 0.1], [0.25, 0.33, 0.18], [0, 0, 0], 12),
    ],
  },
  "metro-road": {
    name: "Metro Road",
    parts: [
      B("#5c6770", [1.0, 0.04, 1.0], [0, 0.02, 0]),
      B("#ffcc33", [0.7, 0.02, 0.08], [0, 0.045, 0]),
    ],
  },
  "metro-garden-pond": {
    name: "Metro Garden + Pond",
    parts: [
      B("#7a5a33", [0.9, 0.08, 0.9], [-0.55, 0.04, 0]),
      CY("#8ac926", [0.13, 0.13, 0.16], [-0.83, 0.16, 0], [0, 0, 0], 12),
      CY("#8ac926", [0.13, 0.13, 0.16], [-0.55, 0.16, 0], [0, 0, 0], 12),
      CY("#8ac926", [0.13, 0.13, 0.16], [-0.27, 0.16, 0], [0, 0, 0], 12),
      B("#ffca3a", [0.3, 0.12, 0.3], [-0.55, 0.3, 0.28]),
      B("#4aa8cc", [0.95, 0.05, 0.95], [0.55, 0.025, 0]),
      CY("#7ec8e3", [0.3, 0.3, 0.04], [0.55, 0.06, 0], [0, 0, 0], 14),
      CY("#8a5a2b", [0.05, 0.06, 0.3], [0.21, 0.15, -0.3], [0, 0, 0], 10),
      B("#c9a05a", [0.34, 0.05, 0.1], [0.55, 0.3, -0.3]),
    ],
  },
  "metro-depot-plaza-factory": {
    name: "Metro Depot, Plaza + Factory",
    parts: [
      B("#c9d3dd", [0.85, 0.7, 0.85], [-0.85, 0.35, 0]),
      B("#123456", [0.95, 0.14, 0.95], [-0.85, 0.77, 0]),
      B("#123456", [0.5, 0.4, 0.04], [-0.85, 0.3, 0.44]),
      B("#e8e3d9", [0.95, 0.06, 0.95], [0, 0.03, 0]),
      CY("#ff9900", [0.2, 0.24, 0.5], [0, 0.28, 0], [0, 0, 0], 12),
      B("#9aa3ad", [0.9, 0.8, 0.8], [0.85, 0.4, 0]),
      B("#333333", [0.96, 0.14, 0.96], [0.85, 0.87, 0]),
      CY("#5c6770", [0.1, 0.12, 0.7], [1.13, 1.15, -0.2], [0, 0, 0], 12),
      B("#7ec8e3", [0.4, 0.3, 0.04], [0.85, 0.45, 0.42]),
    ],
  },
  "delivery-van": {
    name: "Delivery Van",
    parts: [
      B("#ff9900", [1.0, 0.42, 0.55], [0, 0.21, 0]),
      B("#d9e1e8", [0.3, 0.3, 0.5], [0.62, 0.18, 0]),
      B("#123", [0.22, 0.16, 0.06], [0.72, 0.34, 0.26]),
      B("#123", [0.22, 0.16, 0.06], [0.72, 0.34, -0.26]),
      B("#ffffff", [0.34, 0.2, 0.34], [-0.2, 0.53, 0]),
    ],
  },
  "night-town": nightTownSpec(),
  "van-body": {
    name: "Van Body",
    parts: [
      B("#ff0000", [0.7, 0.7, 1.3], [0, 0.45, 0]),
      B("#123", [0.63, 0.3, 0.06], [0, 0.6, 0.65]),
    ],
  },
  "dock-pip": { name: "Dock Pip", parts: pipParts(false, "#ff9900") },
  "last-bag": {
    name: "Last Bag",
    parts: [
      B("#ff9900", [0.7, 0.42, 0.5], [0, 0.21, 0]),
      B("#f4f4f4", [0.74, 0.06, 0.12], [0, 0.34, 0]),
      B("#7ad7ff", [0.28, 0.14, 0.04], [0.1, 0.18, 0.27]),
    ],
  },
  "dock-door": {
    name: "Dock Door",
    parts: [
      B("#333333", [1.7, 2.1, 0.18], [0, 1.05, 0]),
      B("#c47a3a", [1.35, 1.85, 0.1], [0, 0.95, 0.08]),
      B("#ffd166", [0.12, 0.12, 0.08], [0.46, 0.95, 0.16]),
    ],
  },
  "stamp-pip": { name: "Pip (Stamp Runner)", parts: pipParts(true) },
  "parcel-foe": {
    name: "Parcel Foe",
    parts: [
      B("#ff9900", [0.7, 0.52, 0.5], [0, 0.26, 0]),
      B("#f4f4f4", [0.74, 0.06, 0.12], [0, 0.4, 0]),
      B("#f4f4f4", [0.12, 0.06, 0.54], [0, 0.4, 0]),
      B("#7ad7ff", [0.28, 0.16, 0.04], [0.12, 0.22, 0.27]),
      B("#123", [0.08, 0.08, 0.04], [-0.14, 0.3, 0.27]),
      B("#123", [0.08, 0.08, 0.04], [0.14, 0.3, 0.27]),
    ],
  },
  "envelope-foe": {
    name: "Envelope Foe",
    parts: [
      B("#ffffff", [0.86, 0.28, 0.12], [0, 0.14, 0]),
      B("#ff8a65", [0.7, 0.08, 0.1], [0, 0.28, 0.02], [28.6, 0, 0]),
      B("#ff0000", [0.12, 0.12, 0.06], [0, 0.16, 0.08]),
      B("#123", [0.06, 0.06, 0.04], [-0.18, 0.16, 0.08]),
      B("#123", [0.06, 0.06, 0.04], [0.18, 0.16, 0.08]),
    ],
  },
  "stamp-foe": { name: "Stamp Foe", parts: stampFoeParts },
  wren: {
    name: "Wren",
    parts: [
      B("#333333", [0.18, 0.1, 0.26], [-0.12, 0.05, 0.04]),
      B("#333333", [0.18, 0.1, 0.26], [0.12, 0.05, 0.04]),
      B("#ff8a65", [0.42, 0.4, 0.3], [0, 0.36, 0]),
      B("#ffe0b2", [0.32, 0.28, 0.28], [0, 0.7, 0.02]),
      B("#123", [0.05, 0.05, 0.04], [-0.08, 0.72, 0.16]),
      B("#123", [0.05, 0.05, 0.04], [0.08, 0.72, 0.16]),
      B("#1f7a4d", [0.38, 0.08, 0.32], [0, 0.88, 0]),
      B("#cfd8dc", [0.08, 0.08, 0.42], [0.28, 0.42, 0.18]),
    ],
  },
  crawler: {
    name: "Crawler",
    parts: [
      B("#5d1a1a", [0.16, 0.1, 0.16], [-0.18, 0.05, 0.14]),
      B("#5d1a1a", [0.16, 0.1, 0.16], [0.18, 0.05, 0.14]),
      B("#5d1a1a", [0.16, 0.1, 0.16], [-0.18, 0.05, -0.14]),
      B("#5d1a1a", [0.16, 0.1, 0.16], [0.18, 0.05, -0.14]),
      B("#c62828", [0.5, 0.28, 0.42], [0, 0.24, 0]),
      B("#ffd166", [0.08, 0.08, 0.04], [-0.1, 0.28, 0.22]),
      B("#ffd166", [0.08, 0.08, 0.04], [0.1, 0.28, 0.22]),
    ],
  },
  sentry: {
    name: "Sentry",
    parts: [
      B("#333333", [0.18, 0.12, 0.24], [-0.12, 0.06, 0.02]),
      B("#333333", [0.18, 0.12, 0.24], [0.12, 0.06, 0.02]),
      B("#546e7a", [0.4, 0.5, 0.3], [0, 0.4, 0]),
      B("#cfd8dc", [0.3, 0.24, 0.26], [0, 0.76, 0.02]),
      B("#ff9900", [0.18, 0.06, 0.04], [0, 0.78, 0.16]),
      B("#90a4ae", [0.1, 0.1, 0.36], [0.26, 0.46, 0.12]),
    ],
  },
  spitter: {
    name: "Spitter",
    parts: [
      B("#263238", [0.16, 0.1, 0.2], [-0.14, 0.05, 0.1]),
      B("#263238", [0.16, 0.1, 0.2], [0.14, 0.05, 0.1]),
      B("#7e57c2", [0.44, 0.34, 0.4], [0, 0.27, 0]),
      B("#9575cd", [0.3, 0.24, 0.3], [0, 0.56, 0.02]),
      B("#d1c4e9", [0.18, 0.1, 0.16], [0, 0.5, 0.24]),
      B("#311b92", [0.16, 0.12, 0.2], [0, 0.48, 0.36]),
    ],
  },
  dasher: {
    name: "Dasher",
    parts: [
      B("#263238", [0.16, 0.1, 0.24], [-0.16, 0.05, -0.08]),
      B("#263238", [0.16, 0.1, 0.24], [0.16, 0.05, -0.08]),
      B("#fb8c00", [0.38, 0.3, 0.5], [0, 0.25, 0]),
      B("#ffa726", [0.28, 0.22, 0.26], [0, 0.44, 0.18]),
      B("#123", [0.06, 0.06, 0.05], [-0.07, 0.46, 0.32]),
      B("#123", [0.06, 0.06, 0.05], [0.07, 0.46, 0.32]),
      B("#e65100", [0.08, 0.2, 0.08], [-0.14, 0.42, -0.22]),
      B("#e65100", [0.08, 0.2, 0.08], [0.14, 0.42, -0.22]),
    ],
  },
  brute: {
    name: "Brute",
    parts: [
      B("#1b1b1b", [0.24, 0.14, 0.3], [-0.18, 0.07, 0.04]),
      B("#1b1b1b", [0.24, 0.14, 0.3], [0.18, 0.07, 0.04]),
      B("#6d4c41", [0.68, 0.66, 0.48], [0, 0.48, 0]),
      B("#8d6e63", [0.42, 0.34, 0.34], [0, 0.95, 0.02]),
      B("#ffd54f", [0.07, 0.07, 0.05], [-0.11, 0.98, 0.2]),
      B("#ffd54f", [0.07, 0.07, 0.05], [0.11, 0.98, 0.2]),
      B("#4e342e", [0.2, 0.26, 0.2], [-0.46, 0.5, 0.08]),
      B("#4e342e", [0.2, 0.26, 0.2], [0.46, 0.5, 0.08]),
    ],
  },
  "clerk-warden": {
    name: "Clerk + Warden",
    parts: [
      B("#2e7d32", [0.4, 0.42, 0.3], [-0.35, 0.34, 0]),
      B("#ffe0b2", [0.3, 0.26, 0.26], [-0.35, 0.68, 0.02]),
      B("#ffd166", [0.36, 0.08, 0.3], [-0.35, 0.84, 0]),
      B("#e8d2b0", [0.5, 0.16, 0.28], [-0.35, 0.16, 0.32]),
      B("#1565c0", [0.42, 0.48, 0.3], [0.35, 0.38, 0]),
      B("#ffe0b2", [0.3, 0.26, 0.26], [0.35, 0.74, 0.02]),
      B("#0d47a1", [0.38, 0.1, 0.32], [0.35, 0.92, 0]),
    ],
  },
  "robot-board": robotBoardSpec(),
  "robot-body": {
    name: "Robot Body",
    parts: [
      B("#0099ff", [0.56, 0.36, 0.56], [0, 0.26, 0]),
      B("#ffffff", [0.42, 0.3, 0.42], [0, 0.6, 0]),
      B("#123", [0.3, 0.1, 0.06], [0, 0.63, 0.22]),
      B("#9aa3ad", [0.04, 0.2, 0.04], [0, 0.85, 0]),
      B("#ff0000", [0.1, 0.1, 0.1], [0, 0.98, 0]),
      B("#123", [0.12, 0.12, 0.6], [-0.3, 0.12, 0]),
      B("#123", [0.12, 0.12, 0.6], [0.3, 0.12, 0]),
    ],
  },
  "redstone-kit": redstoneKitSpec(),
  "echo-room": echoRoomSpec(),
};

export function defaultSpecFor(exhibit: Exhibit): ItemSpec {
  const baked = exhibit.spec ?? BAKED_SPECS[exhibit.id];
  if (baked) return structuredClone(baked);
  return {
    name: exhibit.name,
    parts: [
      { kind: "box", color: "#0099ff", size: [0.5, 0.5, 0.5], pos: [0, 0.3, 0], rot: [0, 0, 0], segments: 16 },
    ],
  };
}

const PART_KINDS: PartKind[] = ["box", "cylinder", "sphere", "capsule", "prism", "wedge", "taper"];
const COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function num(value: unknown, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function vec3(value: unknown, fallback: [number, number, number]): [number, number, number] {
  if (!Array.isArray(value)) return fallback;
  return [num(value[0], fallback[0]), num(value[1], fallback[1]), num(value[2], fallback[2])];
}

// Flat-shaded prism/wedge/taper geometry from [w, h, d, ...] sizes.
// Shared by SpecPart and the hall's hand-built slope exhibits so both render
// identical shapes. Memoize the result per-part (sizes/colors are cheap to
// rebuild, but geometry churn on every gizmo tick is wasteful).
export function slopeGeometry(kind: "prism" | "wedge" | "taper", size: number[]): BufferGeometry {
  const w = Math.max(0.01, size[0] ?? 0.5);
  const h = Math.max(0.01, size[1] ?? 0.5);
  const d = Math.max(0.01, size[2] ?? 0.5);
  const hw = w / 2;
  const hh = h / 2;
  const hd = d / 2;
  // Each quad is two triangles from explicit corners; winding is outward.
  const quad = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    e: [number, number, number]
  ) => [...a, ...b, ...c, ...a, ...c, ...e];
  const tris: number[] = [];
  const add = (points: number[]) => tris.push(...points);

  if (kind === "prism") {
    // Ridge along z at x=0, y=+h/2; eaves at x=±w/2, y=-h/2.
    const l0: [number, number, number] = [-hw, -hh, -hd];
    const l1: [number, number, number] = [-hw, -hh, hd];
    const r0: [number, number, number] = [hw, -hh, -hd];
    const r1: [number, number, number] = [hw, -hh, hd];
    const t0: [number, number, number] = [0, hh, -hd];
    const t1: [number, number, number] = [0, hh, hd];
    add(quad(r0, r1, l1, l0)); // bottom
    add(quad(l0, l1, t1, t0)); // left slope
    add(quad(r1, r0, t0, t1)); // right slope
    add([...r0, ...l0, ...t0]); // back cap (-z)
    add([...l1, ...r1, ...t1]); // front cap (+z)
  } else if (kind === "wedge") {
    // Tall edge at -z (y=+h/2), ramp down to y=-h/2 at +z.
    const a: [number, number, number] = [-hw, -hh, -hd];
    const b: [number, number, number] = [hw, -hh, -hd];
    const c: [number, number, number] = [hw, hh, -hd];
    const e: [number, number, number] = [-hw, hh, -hd];
    const f: [number, number, number] = [-hw, -hh, hd];
    const g: [number, number, number] = [hw, -hh, hd];
    add(quad(a, b, g, f)); // bottom
    add(quad(b, a, e, c)); // back
    add(quad(c, e, f, g)); // ramp
    add([...a, ...f, ...e]); // left triangle
    add([...b, ...c, ...g]); // right triangle
  } else {
    // taper: top face scaled about its center by size[3] (default 1).
    const top = Math.max(0, size[3] ?? 1);
    const tw = hw * top;
    const td = hd * top;
    const bl0: [number, number, number] = [-hw, -hh, -hd];
    const bl1: [number, number, number] = [-hw, -hh, hd];
    const br0: [number, number, number] = [hw, -hh, -hd];
    const br1: [number, number, number] = [hw, -hh, hd];
    const tl0: [number, number, number] = [-tw, hh, -td];
    const tl1: [number, number, number] = [-tw, hh, td];
    const tr0: [number, number, number] = [tw, hh, -td];
    const tr1: [number, number, number] = [tw, hh, td];
    add(quad(br0, br1, bl1, bl0)); // bottom
    add(quad(tl0, tl1, tr1, tr0)); // top
    add(quad(bl0, bl1, tl1, tl0)); // -x side
    add(quad(br1, br0, tr0, tr1)); // +x side
    add(quad(br0, bl0, tl0, tr0)); // -z side
    add(quad(bl1, br1, tr1, tl1)); // +z side
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(tris, 3));
  geometry.computeVertexNormals();
  return geometry;
}

// Renders one spec part. Boxes reuse SolidBox (the shared part); round
// parts use plain meshes so `segments` (polygon count) is editable.
export type GizmoMode = "translate" | "rotate" | "scale";

type SpecPartHandlers = {
  onSelect?: (index: number) => void;
  onTransform?: (index: number, patch: Partial<Pick<ItemPart, "pos" | "rot" | "size">>) => void;
  onGizmoDragChange?: (dragging: boolean) => void;
  gizmoMode?: GizmoMode;
};

function SpecPart({ part, index, selected, onSelect, onTransform, onGizmoDragChange, gizmoMode = "translate" }: { part: ItemPart; index: number } & SpecPartHandlers & { selected?: boolean }) {
  const rotation: [number, number, number] = [
    (part.rot[0] * Math.PI) / 180,
    (part.rot[1] * Math.PI) / 180,
    (part.rot[2] * Math.PI) / 180,
  ];
  const opacity = part.opacity ?? 1;
  const groupRef = useRef<Group>(null);
  const slopeGeo = useMemo(
    () =>
      part.kind === "prism" || part.kind === "wedge" || part.kind === "taper"
        ? slopeGeometry(part.kind, part.size)
        : null,
    [part.kind, part.size]
  );
  // Click-select this part (the edit page's gizmo highlight). Hover is left
  // alone — the preview already uses pointer drag for orbiting.
  const pick = onSelect
    ? (event: { stopPropagation: () => void }) => {
        event.stopPropagation();
        onSelect(index);
      }
    : undefined;

  const handleObjectChange = () => {
    const group = groupRef.current;
    if (!group || !onTransform) return;
    if (gizmoMode === "translate") {
      const pos: [number, number, number] = [group.position.x, group.position.y, group.position.z];
      if (pos[0] === part.pos[0] && pos[1] === part.pos[1] && pos[2] === part.pos[2]) return;
      onTransform(index, { pos });
      return;
    }
    if (gizmoMode === "rotate") {
      const rot: [number, number, number] = [
        (group.rotation.x * 180) / Math.PI,
        (group.rotation.y * 180) / Math.PI,
        (group.rotation.z * 180) / Math.PI,
      ];
      onTransform(index, { rot });
      return;
    }
    // Scale: bake the gizmo's scale factor into `size`, then reset the group
    // scale so the next drag starts from 1 (size is the source of truth).
    const size: [number, number, number] = [
      (part.size[0] ?? 0.5) * group.scale.x,
      (part.size[1] ?? 0.5) * group.scale.y,
      (part.size[2] ?? 0.5) * group.scale.z,
    ];
    onTransform(index, { size });
    group.scale.set(1, 1, 1);
  };

  if (part.kind === "box") {
    // SolidBox has no rotation prop; orient it with a wrapper group.
    return (
      <>
        <group ref={groupRef} position={part.pos} rotation={rotation} onClick={pick}>
          <SolidBox
            args={[part.size[0] ?? 0.5, part.size[1] ?? 0.5, part.size[2] ?? 0.5]}
            color={part.color}
            opacity={opacity}
          />
        </group>
        {selected && onTransform ? (
          <TransformControls
            object={groupRef as RefObject<Group>}
            mode={gizmoMode}
            space="world"
            translationSnap={0.05}
            rotationSnap={Math.PI / 36}
            scaleSnap={0.05}
            onObjectChange={handleObjectChange}
            onMouseDown={() => onGizmoDragChange?.(true)}
            onMouseUp={() => onGizmoDragChange?.(false)}
          />
        ) : null}
      </>
    );
  }
  if (part.kind === "cylinder") {
    const height = part.size[2] ?? 0.5;
    return (
      <>
        <group ref={groupRef} position={part.pos} rotation={rotation} onClick={pick}>
          <mesh castShadow receiveShadow>
            <cylinderGeometry args={[part.size[0] ?? 0.25, part.size[1] ?? 0.25, height, part.segments]} />
            <meshStandardMaterial color={part.color} transparent={opacity < 1} opacity={opacity} />
          </mesh>
        </group>
        {selected && onTransform ? (
          <TransformControls
            object={groupRef as RefObject<Group>}
            mode={gizmoMode}
            space="world"
            translationSnap={0.05}
            rotationSnap={Math.PI / 36}
            scaleSnap={0.05}
            onObjectChange={handleObjectChange}
            onMouseDown={() => onGizmoDragChange?.(true)}
            onMouseUp={() => onGizmoDragChange?.(false)}
          />
        ) : null}
      </>
    );
  }
  if (part.kind === "sphere") {
    return (
      <>
        <group ref={groupRef} position={part.pos} rotation={rotation} onClick={pick}>
          <mesh castShadow receiveShadow>
            <sphereGeometry args={[part.size[0] ?? 0.3, part.segments, Math.max(4, Math.round(part.segments * 0.75))]} />
            <meshStandardMaterial color={part.color} transparent={opacity < 1} opacity={opacity} />
          </mesh>
        </group>
        {selected && onTransform ? (
          <TransformControls
            object={groupRef as RefObject<Group>}
            mode={gizmoMode}
            space="world"
            translationSnap={0.05}
            rotationSnap={Math.PI / 36}
            scaleSnap={0.05}
            onObjectChange={handleObjectChange}
            onMouseDown={() => onGizmoDragChange?.(true)}
            onMouseUp={() => onGizmoDragChange?.(false)}
          />
        ) : null}
      </>
    );
  }
  if (slopeGeo) {
    return (
      <>
        <group ref={groupRef} position={part.pos} rotation={rotation} onClick={pick}>
          <mesh geometry={slopeGeo} castShadow receiveShadow>
            <meshStandardMaterial color={part.color} transparent={opacity < 1} opacity={opacity} flatShading />
          </mesh>
        </group>
        {selected && onTransform ? (
          <TransformControls
            object={groupRef as RefObject<Group>}
            mode={gizmoMode}
            space="world"
            translationSnap={0.05}
            rotationSnap={Math.PI / 36}
            scaleSnap={0.05}
            onObjectChange={handleObjectChange}
            onMouseDown={() => onGizmoDragChange?.(true)}
            onMouseUp={() => onGizmoDragChange?.(false)}
          />
        ) : null}
      </>
    );
  }

  return (
    <>
      <group ref={groupRef} position={part.pos} rotation={rotation} onClick={pick}>
        <mesh castShadow receiveShadow>
          <capsuleGeometry args={[part.size[0] ?? 0.3, part.size[1] ?? 0.4, 4, part.segments]} />
          <meshStandardMaterial color={part.color} transparent={opacity < 1} opacity={opacity} />
        </mesh>
      </group>
      {selected && onTransform ? (
        <TransformControls
          object={groupRef as RefObject<Group>}
          mode={gizmoMode}
          space="world"
          translationSnap={0.05}
          rotationSnap={Math.PI / 36}
          scaleSnap={0.05}
          onObjectChange={handleObjectChange}
          onMouseDown={() => onGizmoDragChange?.(true)}
          onMouseUp={() => onGizmoDragChange?.(false)}
        />
      ) : null}
    </>
  );
}

// Builds a whole item from a spec, centered on its pedestal like the
// hand-built renders (parts are authored around y ≈ 0.3–1.0).
export function SpecModel({
  spec,
  selectedIndex,
  onSelect,
  onTransform,
  onGizmoDragChange,
  gizmoMode,
}: {
  spec: ItemSpec;
  selectedIndex?: number | null;
  onSelect?: (index: number) => void;
  onTransform?: (index: number, patch: Partial<Pick<ItemPart, "pos" | "rot" | "size">>) => void;
  onGizmoDragChange?: (dragging: boolean) => void;
  gizmoMode?: GizmoMode;
}) {
  return (
    <group position={[0, -0.1, 0]}>
      {spec.parts.map((part, index) => (
        <SpecPart
          key={index}
          part={part}
          index={index}
          selected={index === selectedIndex}
          onSelect={onSelect}
          onTransform={onTransform}
          onGizmoDragChange={onGizmoDragChange}
          gizmoMode={gizmoMode}
        />
      ))}
    </group>
  );
}

// Forgiving parser for pasted JSON: fills defaults, drops junk, clamps
// segments. Returns null when the text is not an item spec at all.
export function normalizeSpec(raw: unknown): ItemSpec | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as { name?: unknown; parts?: unknown };
  if (!Array.isArray(record.parts)) return null;

  const parts: ItemPart[] = [];
  for (const entry of record.parts) {
    if (!entry || typeof entry !== "object") continue;
    const p = entry as Partial<ItemPart>;
    const kind = (PART_KINDS as string[]).includes(p.kind as string) ? (p.kind as PartKind) : "box";
    const size = Array.isArray(p.size) ? p.size.map((v, slot) => (slot === 3 && kind === "taper" ? Math.max(0, num(v, 1)) : Math.abs(num(v, 0.3)) || 0.05)) : [0.5, 0.5, 0.5];
    const segments = Math.min(64, Math.max(3, Math.round(num(p.segments, 16))));
    const part: ItemPart = {
      kind,
      color: typeof p.color === "string" && COLOR_RE.test(p.color) ? p.color : "#0099ff",
      size: kind === "sphere" ? [size[0] ?? 0.3] : size,
      pos: vec3(p.pos, [0, 0.3, 0]),
      rot: vec3(p.rot, [0, 0, 0]),
      segments,
    };
    const opacity = num(p.opacity, 1);
    if (opacity < 1) part.opacity = Math.min(1, Math.max(0.05, opacity));
    parts.push(part);
  }
  if (!parts.length) return null;

  return {
    name: typeof record.name === "string" && record.name.trim() ? record.name.trim() : "Edited item",
    parts,
  };
}

// ---------------------------------------------------------------------------
// Session drafts for the /item-hallway/edit page. Nothing here persists:
// edits live in memory on the editor page only, and Export JSON is the
// way a build becomes permanent (paste it back and it lands in EXHIBITS
// as `spec:`). A "save as new" draft is a plain Exhibit whose render
// comes from its spec.
// ---------------------------------------------------------------------------

export function draftExhibitFrom(source: Exhibit, spec: ItemSpec, id: string): Exhibit {
  return {
    id,
    name: spec.name,
    origin: source.origin,
    source: source.source,
    note: "Unsaved editor draft — export its JSON to make it permanent.",
    spec,
    render: () => null,
  };
}

// Hall groups: one sub-hallway per source folder. `folder` is matched
// against the first path segment of each exhibit's `source`, so shared
// parts (components/v1) get their own hall.
export type HallGroup = {
  id: string;
  folder: string;
  title: string;
  color: string;
  blurb: string;
};

export const HALL_GROUPS: HallGroup[] = [
  {
    id: "shared-parts",
    folder: "components",
    title: "Shared Parts",
    color: "#0099ff",
    blurb: "Reusable parts from components/v1 — import these first.",
  },
  {
    id: "arcade",
    folder: "arcade",
    title: "Arcade",
    color: "#ff3b30",
    blurb: "Models from the arcade minigames.",
  },
  {
    id: "runner",
    folder: "runner",
    title: "Runner",
    color: "#ffcc00",
    blurb: "Models from the lane runners.",
  },
  {
    id: "complex",
    folder: "complex",
    title: "Complex",
    color: "#bf5af2",
    blurb: "Models from the larger studies.",
  },
  {
    id: "sim",
    folder: "sim",
    title: "Sim",
    color: "#30d158",
    blurb: "Models from the business sims.",
  },
  {
    id: "composite",
    folder: "composite",
    title: "Composite",
    color: "#64d2ff",
    blurb: "Models from the composite games.",
  },
];

export function exhibitsForGroup(groupId: string): Exhibit[] {
  const group = HALL_GROUPS.find((entry) => entry.id === groupId);
  if (!group) return [];
  return EXHIBITS.filter((exhibit) => exhibit.source.split("/")[0] === group.folder);
}

const refs = {
  gate: { current: [] as never[] } as unknown as RefObject<(never | null)[]>,
  plate: { current: [] as never[] } as unknown as RefObject<(never | null)[]>,
  toggle: { current: [] as never[] } as unknown as RefObject<(never | null)[]>,
  door: { current: null } as unknown as RefObject<never | null>,
};


// A player capsule standing on a plinth, reused for every character exhibit.
function OnPlinth({ children, lift = 0.55 }: { children: ReactNode; lift?: number }) {
  return <group position={[0, lift, 0]}>{children}</group>;
}

function BallMesh({ color, radius = BALL_R }: { color: number; radius?: number }) {
  return (
    <mesh castShadow receiveShadow>
      <sphereGeometry args={[radius * 1.6, 20, 16]} />
      <meshStandardMaterial color={BALL_COLORS[color % BALL_COLORS.length]} roughness={0.35} metalness={0.05} />
    </mesh>
  );
}

// Fill the Bottle bottle, proportions from BottleView in BottleSortGame.tsx.
const BOTTLE_UNIT = 0.42;
const BOTTLE_LIQUID_W = 0.58;
const BOTTLE_GLASS_W = 0.74;
const BOTTLE_BASE = 0.08;
const BOTTLE_BODY_H = BOTTLE_BASE + 4 * BOTTLE_UNIT + 0.14;
const BOTTLE_NECK_H = 0.24;

function BottleModel({ bottle }: { bottle: Bottle }) {
  return (
    <group>
      <SolidBox args={[BOTTLE_GLASS_W, BOTTLE_BASE, BOTTLE_GLASS_W]} color="#b4c0ce" position={[0, BOTTLE_BASE / 2, 0]} />
      {bottle.map((color, level) => (
        <SolidBox
          key={level}
          args={[BOTTLE_LIQUID_W, BOTTLE_UNIT, BOTTLE_LIQUID_W]}
          color={LIQUIDS[color % LIQUIDS.length]}
          position={[0, BOTTLE_BASE + BOTTLE_UNIT * (level + 0.5), 0]}
          castShadow={false}
        />
      ))}
      <SolidBox
        args={[BOTTLE_GLASS_W, BOTTLE_BODY_H, BOTTLE_GLASS_W]}
        color="#b4c0ce"
        position={[0, BOTTLE_BODY_H / 2, 0]}
        opacity={0.22}
        castShadow={false}
      />
      <SolidBox
        args={[0.34, BOTTLE_NECK_H, 0.34]}
        color="#b4c0ce"
        position={[0, BOTTLE_BODY_H + BOTTLE_NECK_H / 2, 0]}
        opacity={0.35}
        castShadow={false}
      />
    </group>
  );
}

// Bowling pin on a pin-view rig: PinView drives itself from a pins ref, so
// the hallway hands it a fresh rack and lets useFrame pose the pin upright.
function BowlingPin() {
  const pins = useRef(bowlingPinRack());
  return <PinView index={0} pinsRef={pins} />;
}

// Bomb Maze bodies place themselves from a grid cell. On a pedestal the
// player/enemy stay put, so hand PlayerBody a mover parked at the CENTER
// cell; its useFrame then parks it at the origin (cellPos of the center
// cell is [0, 0, 0]) instead of throwing it across the hall.
function MazePlayer() {
  const actor = useRef(makeMover(6, 5));
  return <PlayerBody actor={actor} />;
}

const terrainField = buildTerrain(TERRAINS[0], 101, 4);
const miniGolfTime = { current: 0 };
const gardenPlot: Plot = { crop: "tomato", age: 2, watered: true, dry: 0 };

export const EXHIBITS: Exhibit[] = [
  {
    id: "capsule-body",
    name: "CapsuleBody",
    origin: "shared part · components/v1",
    source: "components/v1/CapsuleBody.tsx",
    note: "Capsule character with visor. Used by Night Courier, Echo Room, Grapple Swing.",
    render: () => (
      <OnPlinth>
        <CapsuleBody />
      </OnPlinth>
    ),
  },
  {
    id: "capsule-ghost",
    name: "CapsuleBody ghost",
    origin: "Echo Room",
    source: "components/v1/CapsuleBody.tsx",
    note: "Opacity < 1 makes a see-through echo — the recorded ghosts in Echo Room.",
    render: () => (
      <OnPlinth>
        <CapsuleBody color="#7ad7ff" opacity={0.5} />
      </OnPlinth>
    ),
  },
  {
    id: "low-poly-person",
    name: "LowPolyPerson",
    origin: "shared part · components/v1",
    source: "components/v1/LowPolyPerson.tsx",
    note: "Flat-shaded person from spheres/boxes. Shirt color drives skin, hair, pants.",
    render: () => (
      <OnPlinth>
        <SpecModel spec={BAKED_SPECS["low-poly-person"]} />
      </OnPlinth>
    ),
  },
  {
    id: "low-poly-carrying",
    name: "LowPolyPerson carrying",
    origin: "Corner Shop · Pizza Garden",
    source: "components/v1/LowPolyPerson.tsx",
    note: "Arms reach forward while carrying. Shopkeeper and Chef are built on it.",
    render: () => (
      <OnPlinth>
        <LowPolyPerson shirt="#0099ff" apron carrying />
        <SolidBox args={[0.22, 0.22, 0.22]} color="#ff0000" position={[0, 1.57, 0.42]} />
      </OnPlinth>
    ),
  },
  {
    id: "solid-box",
    name: "SolidBox",
    origin: "shared part · components/v1",
    source: "components/v1/SolidBox.tsx",
    note: "The one-cube building block behind almost every model in the hall.",
    render: () => (
      <OnPlinth lift={0}>
        <SolidBox args={[0.8, 0.8, 0.8]} color="#ff9900" position={[0, 0.95, 0]} />
      </OnPlinth>
    ),
  },
  {
    id: "slope-shapes",
    name: "Slope shapes",
    origin: "shared part · components/v1",
    source: "components/v1/SolidBox.tsx",
    note: "Prism (gable roof), wedge (one-sided ramp) and taper (top-scaled box) — the editor's slope parts, also used to roof the Metro houses in the editor.",
    render: () => (
      <OnPlinth lift={0}>
        <group position={[0, 0.25, 0]} rotation={[0, Math.PI * 0.8, 0]}>
          <group position={[-0.95, 0, 0]}>
            <mesh geometry={slopeGeometry("prism", [0.9, 0.5, 0.9])} castShadow receiveShadow>
              <meshStandardMaterial color="#e63946" flatShading />
            </mesh>
          </group>
          <group position={[0, 0, 0]}>
            <mesh geometry={slopeGeometry("wedge", [0.9, 0.5, 0.9])} castShadow receiveShadow>
              <meshStandardMaterial color="#0099ff" flatShading />
            </mesh>
          </group>
          <group position={[0.95, 0.05, 0]}>
            <mesh geometry={slopeGeometry("taper", [0.9, 0.6, 0.9, 0.5])} castShadow receiveShadow>
              <meshStandardMaterial color="#ff9900" flatShading />
            </mesh>
          </group>
        </group>
      </OnPlinth>
    ),
  },
  {
    id: "solid-cylinder-coin",
    name: "SolidCylinder coin",
    origin: "shared part · components/v1",
    source: "components/v1/SolidCylinder.tsx",
    note: "Round pickup: a cylinder turned to face the camera (Grapple Swing gems).",
    render: () => (
      <group position={[0, 1.1, 0]}>
        <SolidCylinder args={[0.34, 0.34, 0.1, 24]} color="#ffcc00" rotation={[Math.PI / 2, 0, 0]} />
      </group>
    ),
  },
  {
    id: "cabinet",
    name: "Cabinet",
    origin: "Pong · Breakout · shared part",
    source: "components/v1/Cabinet.tsx",
    note: "Arcade cabinet: screen text, blue start button, children play on the screen.",
    render: () => (
      <Cabinet score={7} best={12} playing={false} onStart={() => {}}>
        <SolidBox args={[0.1, 0.1, 0.1]} color="#00ff00" scale={0.9} position={[0, 0.2, 0]} />
        <SolidBox args={[0.42, 0.1, 0.1]} color="#ff9900" position={[0, -0.75, 0]} />
      </Cabinet>
    ),
  },
  {
    id: "button-3d",
    name: "Button3D",
    origin: "shared part · components/v1",
    source: "components/v1/Button3D.tsx",
    note: "Tappable in-scene button with a label. Buy buttons, OPEN SHOP signs.",
    render: () => (
      <group position={[0, 1, 0]}>
        <Button3D
          args={[1.3, 0.42, 0.1]}
          position={[0, 0, 0]}
          color="#0099ff"
          ink="#fff"
          label="OPEN SHOP"
          fontSize={0.18}
          onPress={() => {}}
        />
      </group>
    ),
  },
  {
    id: "fridge-shrimp",
    name: "FridgeShrimp",
    origin: "Fridge Tower Defense",
    source: "arcade/fridge-tower/FridgeTowerGame.tsx",
    note: "Twelve shrimps guard the left column. Body is a chain of small merged spheres.",
    render: () => (
      <group scale={2.4} position={[0, 0.6, 0]}>
        <FridgeShrimp position={[0, 0, 0]} />
      </group>
    ),
  },
  {
    id: "fridge-spark-fast",
    name: "FridgeSpark fast",
    origin: "Fridge Tower Defense",
    source: "arcade/fridge-tower/FridgeTowerGame.tsx",
    note: "Fast spark enemy. Pulses and spins every frame via useFrame.",
    render: () => (
      <group scale={2} position={[0, 0.8, 0]}>
        <FridgeSpark type="fast" position={[0, 0, 0]} spin={0.6} />
      </group>
    ),
  },
  {
    id: "fridge-spark-slow",
    name: "FridgeSpark slow",
    origin: "Fridge Tower Defense",
    source: "arcade/fridge-tower/FridgeTowerGame.tsx",
    note: "Slow spark enemy — the other spark wave in Fridge Tower.",
    render: () => (
      <group scale={2} position={[0, 0.8, 0]}>
        <FridgeSpark type="slow" position={[0, 0, 0]} spin={1.4} />
      </group>
    ),
  },
  {
    id: "ice-maker",
    name: "IceMaker",
    origin: "Fridge Tower Defense",
    source: "arcade/fridge-tower/FridgeTowerGame.tsx",
    note: "Makes ice cubes, heats up when spammed. Color mixes cold blue to hot orange with heat.",
    render: () => (
      <group position={[0, 0.55, 0]}>
        <IceMaker heat={0.3} freezeProgress={0.5} freezing={false} full={false} playing={false} onTap={() => {}} />
      </group>
    ),
  },
  {
    id: "ice-cube",
    name: "Ice cube",
    origin: "Fridge Tower Defense",
    source: "arcade/fridge-tower/FridgeTowerGame.tsx",
    note: "Placed ice blocks sparks. Semi-transparent pale blue cube from SolidBox.",
    render: () => (
      <group position={[0, 1, 0]}>
        <SolidBox args={[0.5, 0.5, 0.5]} color="#b8f0ff" position={[0, 0, 0]} />
      </group>
    ),
  },
  {
    id: "bowling-pin",
    name: "Bowling pin",
    origin: "Bowling · Fill the Bottle",
    source: "arcade/bowling/BowlingGame.tsx",
    note: "LatheGeometry tenpin profile with torus neck stripes. PinView poses it.",
    render: () => (
      <group position={[0, 0.55, 0]}>
        <BowlingPin />
      </group>
    ),
  },
  {
    id: "bowling-ball",
    name: "Bowling ball",
    origin: "Bowling",
    source: "arcade/bowling/BowlingGame.tsx",
    note: "Purple sphere that rolls the lane. Lathe profile pins knock it around.",
    render: () => (
      <group position={[0, 0.95, 0]}>
        <mesh castShadow>
          <sphereGeometry args={[0.42, 32, 24]} />
          <meshStandardMaterial color="#4a3aff" roughness={0.25} />
        </mesh>
      </group>
    ),
  },
  {
    id: "prize-chest",
    name: "Prize chest",
    origin: "Fill the Bottle",
    source: "arcade/bottle-sort/BottleBowling.tsx",
    note: "Bowling bonus reward. Lid opens, loot lines rise above it.",
    render: () => (
      <group position={[0, -2.2, 0]}>
        <Chest
          prize={{ title: "Golden Haul", tier: "gold", undo: 1, mix: 1, bottle: 1, reset: 1, score: 50 }}
          open
        />
      </group>
    ),
  },
  {
    id: "bottle",
    name: "Bottle",
    origin: "Fill the Bottle",
    source: "arcade/bottle-sort/BottleSortGame.tsx",
    note: "Glass box + bottom base + neck. Liquid layers are stacked cubes inside.",
    render: () => (
      <group position={[0, 0.55, 0]}>
        <BottleModel bottle={[0, 0, 2, 3]} />
      </group>
    ),
  },
  {
    id: "ball-serpent-ball",
    name: "Ball Serpent ball",
    origin: "Ball Serpent",
    source: "arcade/ball-serpent/BallSerpentGame.tsx",
    note: "Colored sphere from the spiral chain. Five colors cycle through the snake.",
    render: () => (
      <group position={[0, 1, 0]}>
        <BallMesh color={0} />
        <group position={[0.5, -0.15, 0.2]}>
          <BallMesh color={2} radius={BALL_R * 0.8} />
        </group>
        <group position={[-0.45, 0.25, -0.15]}>
          <BallMesh color={4} radius={BALL_R * 0.7} />
        </group>
      </group>
    ),
  },
  {
    id: "mini-golf-course",
    name: "Mini-golf course",
    origin: "Mini Golf",
    source: "arcade/mini-golf/MiniGolfActors.tsx",
    note: "Greens, walls, sand, water, blocks and moving gate bars — one hole, shrunk.",
    render: () => (
      <group scale={0.45} position={[0, 0.55, 3.4]} rotation={[0, Math.PI, 0]}>
        <Course hole={COURSES[0].holes[1]} time={miniGolfTime} theme={COURSES[0].theme} />
      </group>
    ),
  },
  {
    id: "contour-terrain",
    name: "Contour terrain",
    origin: "Contour Golf",
    source: "arcade/contour-golf/TerrainActors.tsx",
    note: "Heightfield mesh with vertex-colored surfaces. Same heights drive the physics.",
    render: () => (
      <group scale={0.16} position={[0, 0.6, 4]}>
        <TerrainMesh field={terrainField} />
        <TeeMarker field={terrainField} />
      </group>
    ),
  },
  {
    id: "tank",
    name: "Tank",
    origin: "Tank Golf",
    source: "arcade/tank-golf/GoodShotActors.tsx",
    note: "Hull, turret and pivoting barrel from stacked boxes. Yaw + pitch aim it.",
    render: () => (
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI * 0.25, 0]}>
        <Tank yaw={0.4} pitch={0.35} />
      </group>
    ),
  },
  {
    id: "platform-block",
    name: "PlatformBlock",
    origin: "Tank Golf",
    source: "arcade/tank-golf/GoodShotActors.tsx",
    note: "Course platform with light trim and a green top cap.",
    render: () => (
      <group position={[0, 0.55, 0]}>
        <PlatformBlock x={0} z={0} w={1.4} d={1.4} h={0.9} />
      </group>
    ),
  },
  {
    id: "ramp-block",
    name: "RampBlock",
    origin: "Tank Golf",
    source: "arcade/tank-golf/GoodShotActors.tsx",
    note: "Custom wedge geometry rising toward +Z, with corner posts and gold caps.",
    render: () => (
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI * 0.75, 0]}>
        <RampBlock x={0} z={0} w={1.4} d={1.2} h={0.8} dir="north" />
      </group>
    ),
  },
  {
    id: "portal-gate",
    name: "PortalGate pair",
    origin: "Tank Golf",
    source: "arcade/tank-golf/GoodShotActors.tsx",
    note: "Torus ring + translucent disc + posts. Balls jump between the two gates.",
    render: () => (
      <group position={[0, 0.55, 0]}>
        <PortalPairBlock pair={{ a: { x: -0.9, z: 0 }, b: { x: 0.9, z: 0 } }} />
      </group>
    ),
  },
  {
    id: "goodshot-goal",
    name: "Goal",
    origin: "Tank Golf",
    source: "arcade/tank-golf/GoodShotActors.tsx",
    note: "Red cube with a gold cap cube floating above it — the hole target.",
    render: () => (
      <group position={[0, 0.55, 0]}>
        <Goal x={0} z={0} />
      </group>
    ),
  },
  {
    id: "goodshot-tree",
    name: "Tree",
    origin: "Tank Golf",
    source: "arcade/tank-golf/GoodShotActors.tsx",
    note: "Box trunk + box canopy. The whole course is boxes — even the trees.",
    render: () => (
      <group position={[0, 0.55, 0]} scale={1.15}>
        <Tree x={0} z={0} />
      </group>
    ),
  },
  {
    id: "bumper",
    name: "Bumper",
    origin: "Tank Golf",
    source: "arcade/tank-golf/GoodShotActors.tsx",
    note: "Orange pillar with a white cap that bounces balls off the course.",
    render: () => (
      <group position={[0, 0.55, 0]}>
        <Bumper x={0} z={0} />
      </group>
    ),
  },
  {
    id: "racer-car",
    name: "Car",
    origin: "Circuit Racer",
    source: "arcade/circuit-racer/CircuitRacerActors.tsx",
    note: "Low body, dark cabin, rear wing and four block wheels.",
    render: () => (
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI * 0.3, 0]}>
        <Car color="#ff3b30" />
      </group>
    ),
  },
  {
    id: "bomb-maze-player",
    name: "Maze player",
    origin: "Bomb Maze",
    source: "arcade/bomb-maze/BombMazeActors.tsx",
    note: "White block body with an orange cap and a dark visor strip.",
    render: () => (
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI * 0.8, 0]}>
        <MazePlayer />
      </group>
    ),
  },
  {
    id: "bomb-maze-enemy",
    name: "Maze enemy",
    origin: "Bomb Maze",
    source: "arcade/bomb-maze/BombMazeActors.tsx",
    note: "Red block with white eyes. Bobs up and down while it patrols.",
    render: () => (
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI * 0.8, 0]}>
        <EnemyBody enemy={makeMover(0, 0)} />
      </group>
    ),
  },
  {
    id: "bomb",
    name: "Bomb",
    origin: "Bomb Maze",
    source: "arcade/bomb-maze/BombMazeActors.tsx",
    note: "Dark cube with an orange fuse. Pulses as the fuse burns down.",
    spec: {
      name: "Bomb",
      parts: [
        { kind: "box", color: "#222831", size: [0.36, 0.36, 0.36], pos: [0, 0.18, 0], rot: [0, 0, 0], segments: 16 },
        { kind: "box", color: "#ff9900", size: [0.06, 0.16, 0.06], pos: [0, 0.44, 0], rot: [0, 0, 0], segments: 16 },
      ],
    },
    render: () => (
      <group position={[0, 0.55, 0]}>
        <BombBody x={6} z={5} />
      </group>
    ),
  },
  {
    id: "pickup",
    name: "Pickup",
    origin: "Bomb Maze",
    source: "arcade/bomb-maze/BombMazeActors.tsx",
    note: "Spinning power-up cube floating over a white pad. Bomb or fire kinds.",
    spec: {
      name: "Pickup",
      parts: [
        { kind: "box", color: "#ffffff", size: [0.48, 0.04, 0.48], pos: [0, 0.02, 0], rot: [0, 0, 0], segments: 16 },
        { kind: "box", color: "#222831", size: [0.22, 0.22, 0.22], pos: [0, 0.3, 0], rot: [0, 45, 0], segments: 16 },
      ],
    },
    render: () => (
      <group position={[0, 0.55, 0]}>
        <PickupBody x={6} z={5} kind="bomb" />
      </group>
    ),
  },
  {
    id: "snake",
    name: "Snake",
    origin: "Snake",
    source: "arcade/snake/SnakeGame.tsx",
    note: "Orange head, green body cubes. Cell size 0.48 on a 14x14 board.",
    spec: {
      name: "Snake",
      parts: [
        { kind: "box", color: "#ff9900", size: [0.34, 0.42, 0.34], pos: [0.55, 0.2, 0], rot: [0, 0, 0], segments: 16 },
        { kind: "box", color: "#00ff00", size: [0.34, 0.32, 0.34], pos: [0.2, 0.16, 0], rot: [0, 0, 0], segments: 16 },
        { kind: "box", color: "#00ff00", size: [0.34, 0.32, 0.34], pos: [-0.18, 0.16, 0], rot: [0, 0, 0], segments: 16 },
        { kind: "box", color: "#00ff00", size: [0.34, 0.32, 0.34], pos: [-0.56, 0.16, 0], rot: [0, 0, 0], segments: 16 },
      ],
    },
    render: () => (
      <group position={[0, 0.75, 0]}>
        {[
          [0.55, "#ff9900", 0.42],
          [0.2, "#00ff00", 0.32],
          [-0.18, "#00ff00", 0.32],
          [-0.56, "#00ff00", 0.32],
        ].map(([x, color, h], index) => (
          <SolidBox
            key={index}
            args={[0.34, h as number, 0.34]}
            color={color as string}
            position={[x as number, 0, 0]}
          />
        ))}
      </group>
    ),
  },
  {
    id: "snake-food",
    name: "Snake food",
    origin: "Snake",
    source: "arcade/snake/SnakeGame.tsx",
    note: "Red cube that grows the snake. Same red as every arcade food pellet.",
    spec: {
      name: "Snake food",
      parts: [
        { kind: "box", color: "#ff0000", size: [0.5, 0.5, 0.5], pos: [0, 0.3, 0], rot: [0, 0, 0], segments: 16 },
      ],
    },
    render: () => (
      <group position={[0, 0.85, 0]}>
        <SolidBox args={[0.5, 0.5, 0.5]} color="#ff0000" />
      </group>
    ),
  },
  {
    id: "air-hockey-table",
    name: "Air hockey table",
    origin: "Air Hockey",
    source: "arcade/air-hockey/AirHockeyGame.tsx",
    note: "Rails, goals and center line. Green puck, orange/red mallets slide on top.",
    render: () => (
      <group scale={0.62} position={[0, 0.6, 0]} rotation={[0, Math.PI / 2, 0]}>
        <SolidBox args={[4.6, 0.16, 7]} color="#d9dde3" position={[0, -0.08, 0]} />
        <SolidBox args={[4.2, 0.02, 0.06]} color="#7ad7ff" position={[0, 0.01, 0]} castShadow={false} />
        <SolidBox args={[0.2, 0.3, 7]} color="#9aa3ad" position={[-2.2, 0.15, 0]} />
        <SolidBox args={[0.2, 0.3, 7]} color="#9aa3ad" position={[2.2, 0.15, 0]} />
        <SolidBox args={[0.36, 0.12, 0.36]} color="#00ff00" position={[0, 0.06, 0]} />
        <SolidBox args={[0.56, 0.24, 0.56]} color="#ff9900" position={[0.6, 0.12, 1.8]} />
        <SolidBox args={[0.56, 0.24, 0.56]} color="#ff0000" position={[-0.6, 0.12, -1.8]} />
      </group>
    ),
  },
  {
    id: "stack-tower-block",
    name: "Stack tower block",
    origin: "Stack Tower",
    source: "arcade/stack-tower/StackTowerGame.tsx",
    note: "Sliding layer blocks (0.3 high). Perfect drops shave the block narrower.",
    render: () => (
      <group position={[0, 0.55, 0]}>
        <SolidBox args={[2.4, 0.3, 2.4]} color="#7ad7ff" position={[0, 0.15, 0]} />
        <SolidBox args={[2.4, 0.3, 2.4]} color="#ff9900" position={[0.15, 0.45, -0.1]} />
        <SolidBox args={[1.8, 0.3, 2.4]} color="#7dff9a" position={[-0.1, 0.75, 0.05]} />
      </group>
    ),
  },
  {
    id: "breakout-bricks",
    name: "Breakout bricks",
    origin: "Breakout",
    source: "arcade/breakout/BreakoutGame.tsx",
    note: "Cabinet brick grid: 0.28 x 0.1 bricks, row colors cycle. Ball + paddle below.",
    render: () => (
      <group position={[0, 1.5, 0]}>
        {["#ff8a65", "#ffd166", "#7ad7ff"].map((color, row) =>
          Array.from({ length: 6 }, (_, col) => (
            <SolidBox
              key={`${row}-${col}`}
              args={[0.28, 0.1, 0.1]}
              color={color}
              position={[(col - 2.5) * 0.32, -row * 0.14, 0]}
            />
          ))
        )}
        <SolidBox args={[0.1, 0.1, 0.1]} color="#00ff00" scale={0.9} position={[0.3, -0.55, 0]} />
        <SolidBox args={[0.42, 0.1, 0.1]} color="#ff9900" position={[0, -0.75, 0]} />
      </group>
    ),
  },
  {
    id: "type-battle-screen",
    name: "Type Battle screen",
    origin: "Text Typing Battle",
    source: "arcade/type-battle/TypeBattleGame.tsx",
    note: "Desk board + dark screen with the word to type. Letters tint as you type.",
    render: () => (
      <group position={[0, 0.55, 0]}>
        <SolidBox args={[2.4, 0.2, 1.8]} color="#e8d2b0" position={[0, -0.1, 0]} />
        <SolidBox args={[1.6, 1.1, 0.18]} color="#333333" position={[0, 0.7, -0.3]} />
        <Text color="#7ad7ff" fontSize={0.22} position={[0, 0.78, -0.19]} anchorX="center" anchorY="middle">
          TYPE!
        </Text>
      </group>
    ),
  },
  {
    id: "lane-runner-set",
    name: "Lane runner set",
    origin: "Lane Runner",
    source: "runner/lane-runner/LaneRunnerGame.tsx",
    note: "Green runner block, gold coin block, purple enemy, red obstacle block.",
    render: () => (
      <group position={[0, 0.8, 0]}>
        <SolidBox args={[0.55, 0.7, 0.55]} color="#00ff00" position={[-0.85, 0, 0]} />
        <SolidBox args={[0.34, 0.5, 0.34]} color="#ffd700" position={[0, 0.1, 0]} />
        <SolidBox args={[0.7, 0.9, 0.7]} color="#9333ea" position={[0.75, 0.1, 0]} />
        <SolidBox args={[0.7, 0.7, 0.7]} color="#ff0000" position={[1.55, 0, 0]} />
      </group>
    ),
  },
  {
    id: "grapple-set",
    name: "Grapple set",
    origin: "Grapple Swing",
    source: "runner/grapple-swing/GrappleSwingGame.tsx",
    note: "CapsuleBody swinger, orange anchor cube, gold coin cylinder, rope line.",
    render: () => (
      <group position={[0, 0.55, 0]}>
        <SolidBox args={[0.6, 0.6, 0.6]} color="#ff9900" position={[0, 1.7, 0]} />
        <SolidBox args={[0.07, 1.4, 0.07]} color="#123" position={[0, 0.95, 0]} castShadow={false} />
        <CapsuleBody position={[0, 0, 0]} />
        <group position={[0.9, 0.7, 0]}>
          <SolidCylinder args={[0.34, 0.34, 0.1, 24]} color="#ffcc00" rotation={[Math.PI / 2, 0, 0]} />
        </group>
      </group>
    ),
  },
  {
    id: "skater",
    name: "Skater + board",
    origin: "Flip Skate 360",
    source: "runner/flip-skate/FlipSkateGame.tsx",
    note: "LowPolyPerson on a flipping board. Board spins on X, yaws on Y.",
    render: () => (
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI * 0.85, 0]}>
        <LowPolyPerson shirt="#ff5a3c" scale={0.95} />
        <group position={[0, 0.06, 0]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[1.15, 0.07, 0.34]} />
            <meshStandardMaterial color="#ffb02e" />
          </mesh>
          <mesh position={[0, 0.045, 0]} castShadow>
            <boxGeometry args={[1.15, 0.02, 0.34]} />
            <meshStandardMaterial color="#ff5a3c" />
          </mesh>
          <SolidCylinder args={[0.07, 0.07, 0.06, 12]} color="#f5f1ff" position={[-0.36, -0.07, 0]} rotation={[Math.PI / 2, 0, 0]} />
          <SolidCylinder args={[0.07, 0.07, 0.06, 12]} color="#f5f1ff" position={[0.36, -0.07, 0]} rotation={[Math.PI / 2, 0, 0]} />
        </group>
      </group>
    ),
  },
  {
    id: "skate-obstacles",
    name: "Skate obstacles",
    origin: "Flip Skate 360",
    source: "runner/flip-skate/FlipSkateGame.tsx",
    note: "Wooden box and orange cone — the two obstacle kinds on the skate lane.",
    render: () => (
      <group position={[0, 0.55, 0]}>
        <SolidBox args={[0.78, 0.55, 0.6]} color="#8a6a3b" position={[-0.55, 0.28, 0]} />
        <mesh position={[0.55, 0.34, 0]} castShadow receiveShadow>
          <coneGeometry args={[0.3, 0.68, 12]} />
          <meshStandardMaterial color="#ff5a3c" />
        </mesh>
        <SolidBox args={[0.52, 0.08, 0.52]} color="#c73e28" position={[0.55, 0.04, 0]} />
      </group>
    ),
  },
  {
    id: "shopkeeper",
    name: "Shopkeeper",
    origin: "Corner Shop",
    source: "sim/corner-shop/CornerShopActors.tsx",
    note: "LowPolyPerson in an apron. Carries the product cube to the counter.",
    render: () => <Shopkeeper carrying={productById("bread")} />,
  },
  {
    id: "shopper",
    name: "Shopper",
    origin: "Corner Shop",
    source: "sim/corner-shop/CornerShopActors.tsx",
    note: "Customer with a thought-cube of the wanted product and a patience bar.",
    render: () => <Shopper color="#7dce82" want={productById("apples")} label barRef={() => {}} />,
  },
  {
    id: "crate",
    name: "Crate",
    origin: "Corner Shop",
    source: "sim/corner-shop/CornerShopActors.tsx",
    note: "Counter crate: stock cubes stacked in layers, price tag card, buy buttons.",
    render: () => (
      <group position={[0, 0.55, 0]}>
        <Crate
          product={productById("lemonade")}
          x={0}
          stock={8}
          price={5}
          buying={false}
          pricing={false}
          onServe={() => {}}
          onBuy={() => {}}
          onPrice={() => {}}
        />
      </group>
    ),
  },
  {
    id: "locked-crate",
    name: "LockedCrate",
    origin: "Corner Shop",
    source: "sim/corner-shop/CornerShopActors.tsx",
    note: "Greyed-out crate for products that unlock on a later day.",
    render: () => (
      <group position={[0, 0.55, 0]}>
        <LockedCrate product={productById("soap")} x={0} />
      </group>
    ),
  },
  {
    id: "door-sign",
    name: "DoorSign",
    origin: "Corner Shop",
    source: "sim/corner-shop/CornerShopActors.tsx",
    note: "OPEN / CLOSED sign over the door. The ready state is a tappable Button3D.",
    render: () => (
      <group position={[0, 1.1, 0]}>
        <DoorSign state="ready" onPress={() => {}} />
      </group>
    ),
  },
  {
    id: "chef",
    name: "Chef",
    origin: "Pizza Garden",
    source: "sim/pizza-garden/PizzaGardenActors.tsx",
    note: "White LowPolyPerson with a cylinder+sphere chef hat, carrying toppings or a pizza.",
    render: () => <Chef carrying={{ kind: "toppings", colors: ["#e63946", "#2f8f46", "#f4a300"] }} />,
  },
  {
    id: "diner",
    name: "Diner",
    origin: "Pizza Garden",
    source: "sim/pizza-garden/PizzaGardenActors.tsx",
    note: "Customer thinking of a pizza: mini PizzaModel overhead plus a patience bar.",
    render: () => <Diner color="#b39ddb" order={pizzaById("garden")} label barRef={() => {}} />,
  },
  {
    id: "pizza",
    name: "PizzaModel",
    origin: "Pizza Garden",
    source: "sim/pizza-garden/PizzaGardenActors.tsx",
    note: "Stacked cylinders (crust, sauce, cheese) with topping cubes scattered on top.",
    render: () => (
      <group position={[0, 0.7, 0]}>
        <PizzaModel pizza={pizzaById("pepper")} radius={0.55} />
      </group>
    ),
  },
  {
    id: "pantry-table",
    name: "PantryTable",
    origin: "Pizza Garden",
    source: "sim/pizza-garden/PizzaGardenActors.tsx",
    note: "Table with three topping bins. Stock is drawn as little cubes per layer.",
    render: () => (
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI, 0]}>
        <PantryTable pantry={{ tomato: 6, basil: 4, pepper: 3 }} />
      </group>
    ),
  },
  {
    id: "oven",
    name: "Oven",
    origin: "Pizza Garden",
    source: "sim/pizza-garden/PizzaGardenActors.tsx",
    note: "Brick oven with a glowing door while baking, plus bake progress bar.",
    render: () => (
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI, 0]}>
        <Oven slots={[{ pizza: pizzaById("margherita"), ready: false }]} barRef={() => {}} />
      </group>
    ),
  },
  {
    id: "garden-plot",
    name: "GardenPlot",
    origin: "Pizza Garden",
    source: "sim/pizza-garden/PizzaGardenActors.tsx",
    note: "Soil bed with two little plants. Fruit cubes appear when a crop is ripe.",
    render: () => (
      <group position={[0, 0.55, 0]}>
        <GardenPlot plot={gardenPlot} index={0} picking={false} onTap={() => {}} onPlant={() => {}} />
      </group>
    ),
  },
  {
    id: "angler",
    name: "Angler",
    origin: "Fishing",
    source: "sim/fishing/FishingActors.tsx",
    note: "Rounded character. Holds the Rod exhibit (separate pedestal).",
    render: () => (
      // Angler is built in Fishing-world coords (on the dock at DOCK_Z), so
      // offset it back to the pedestal origin and drop the dock height.
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI * 0.85, 0]}>
        <group position={[0, -0.8, -4.6]}>
          <Angler facing={0} />
        </group>
      </group>
    ),
  },
  {
    id: "rod",
    name: "Rod",
    origin: "Fishing",
    source: "sim/fishing/FishingActors.tsx",
    note: "Fishing rod: long shaft + reel block, angled out over the water. Held by the Angler in-game.",
    render: () => (
      // Rod origin is at the grip; lift it onto the pedestal and tilt it
      // diagonally so the full length reads at hallway scale.
      <group position={[0, 0.55, -0.4]} rotation={[0, Math.PI * 0.3, 0]}>
        <Rod />
      </group>
    ),
  },
  {
    id: "fish",
    name: "FishShape",
    origin: "Fishing",
    source: "sim/fishing/FishingActors.tsx",
    note: "Body box + tail fin + eye patch. Recolored per species (minnow to golden koi).",
    render: () => (
      <group position={[0, 1, 0]} rotation={[0, Math.PI * 0.3, 0]}>
        <FishShape fish={fishById("koi")} size={1.5} />
      </group>
    ),
  },
  {
    id: "pond-set",
    name: "Pond + Dock",
    origin: "Fishing",
    source: "sim/fishing/FishingActors.tsx",
    note: "Three depth-band water strips, lily pads, rocks, wooden dock and tackle boxes.",
    render: () => (
      // The pond is built 24×18 units wide, so show it at a smaller scale and
      // centered on the pedestal instead of spilling across the walkway.
      <group scale={0.09} position={[0, 0.55, -0.8]}>
        <Pond ground={false} />
        <Dock />
        <Bobber x={0} z={-4} />
      </group>
    ),
  },
  {
    id: "caught-card",
    name: "CaughtCard",
    origin: "Fishing",
    source: "sim/fishing/FishingActors.tsx",
    note: "Catch celebration card: white board, fish, name and points underneath.",
    render: () => (
      <group position={[0, 0.4, 0]}>
        <CaughtCard fish={fishById("bass")} points={45} />
      </group>
    ),
  },
  {
    id: "city-house",
    name: "House tile",
    origin: "City Builder",
    source: "sim/city-builder/CityActors.tsx",
    note: "Tile building: walls, flat roof slab, door and window patches.",
    render: () => (
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI * 0.8, 0]}>
        <CityTile kind="house" />
      </group>
    ),
  },
  {
    id: "city-shop",
    name: "Shop tile",
    origin: "City Builder",
    source: "sim/city-builder/CityActors.tsx",
    note: "Yellow shop tile with a big storefront window on the front face.",
    render: () => (
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI * 0.8, 0]}>
        <CityTile kind="shop" />
      </group>
    ),
  },
  {
    id: "city-park-road",
    name: "Park + Road tiles",
    origin: "City Builder",
    source: "sim/city-builder/CityActors.tsx",
    note: "Park uses SolidCylinder trees; road is a dark slab with a yellow dash.",
    render: () => (
      <group position={[0, 0.55, 0]}>
        <group position={[-0.6, 0, 0]}>
          <CityTile kind="park" />
        </group>
        <group position={[0.6, 0, 0]}>
          <CityTile kind="road" />
        </group>
      </group>
    ),
  },
  {
    id: "metro-house",
    name: "Metro house tile",
    origin: "Metro Greens",
    source: "composite/metro-greens/actors/CityActors.tsx",
    note: "The house placed on the Metro Greens grid: walls, flat roof slab under a red prism gable, chimney, door and pale-blue windows.",
    render: () => (
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI * 0.8, 0]}>
        <MetroTile kind="house" />
      </group>
    ),
  },
  {
    id: "metro-shop",
    name: "Metro shop tile",
    origin: "Metro Greens",
    source: "composite/metro-greens/actors/CityActors.tsx",
    note: "Grid shop: yellow body, blue roof slab, storefront window and sign strip.",
    render: () => (
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI * 0.8, 0]}>
        <MetroTile kind="shop" />
      </group>
    ),
  },
  {
    id: "metro-park",
    name: "Metro park tile",
    origin: "Metro Greens",
    source: "composite/metro-greens/actors/CityActors.tsx",
    note: "Grid park: green slab with two SolidCylinder trees.",
    render: () => (
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI * 0.8, 0]}>
        <MetroTile kind="park" />
      </group>
    ),
  },
  {
    id: "metro-road",
    name: "Metro road tile",
    origin: "Metro Greens",
    source: "composite/metro-greens/actors/CityActors.tsx",
    note: "Grid road: dark slab with a yellow dash.",
    render: () => (
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI * 0.8, 0]}>
        <MetroTile kind="road" />
      </group>
    ),
  },
  {
    id: "metro-garden-pond",
    name: "Metro garden + pond tiles",
    origin: "Metro Greens",
    source: "composite/metro-greens/actors/CityActors.tsx",
    note: "Grid extensions: crop garden and pond tiles borrowed into the city grid.",
    render: () => (
      <group position={[0, 0.55, 0]}>
        <group position={[-0.6, 0, 0]}>
          <MetroTile kind="garden" />
        </group>
        <group position={[0.6, 0, 0]}>
          <MetroTile kind="pond" />
        </group>
      </group>
    ),
  },
  {
    id: "metro-depot-plaza-factory",
    name: "Metro depot/plaza/factory",
    origin: "Metro Greens",
    source: "composite/metro-greens/actors/CityActors.tsx",
    note: "Depot door, plaza fountain cylinder, factory chimney — also on the grid.",
    render: () => (
      <group position={[0, 0.55, 0]}>
        <group position={[-1.25, 0, 0]}>
          <MetroTile kind="depot" />
        </group>
        <group position={[0, 0, 0]}>
          <MetroTile kind="plaza" />
        </group>
        <group position={[1.25, 0, 0]}>
          <MetroTile kind="factory" />
        </group>
      </group>
    ),
  },
  {
    id: "delivery-van",
    name: "DeliveryVan",
    origin: "Metro Greens",
    source: "composite/metro-greens/actors/CityActors.tsx",
    note: "Road-network van. Ready vans carry a white bag box on top.",
    render: () => (
      <group position={[0, 0.85, 0]} rotation={[0, Math.PI * 0.85, 0]}>
        <DeliveryVan x={0} z={0} yaw={0} ready />
      </group>
    ),
  },
  {
    id: "night-town",
    name: "Night town district",
    origin: "Night Courier",
    source: "complex/night-courier/NightCourierActors.tsx",
    note: "Whole district: roads, buildings, park, doors, depot pad and goal beam.",
    render: () => (
      <group scale={0.22} position={[0, 0.55, 1.2]} rotation={[0, Math.PI * 0.9, 0]}>
        <Town district={DISTRICTS[0]} targetDoor={0} />
      </group>
    ),
  },
  {
    id: "van-body",
    name: "VanBody",
    origin: "Night Courier",
    source: "complex/night-courier/NightCourierActors.tsx",
    note: "Traffic van: one body box plus a dark windshield slab on the front.",
    render: () => (
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI * 0.8, 0]}>
        <VanBody position={[0, 0, 0]} yaw={0} />
      </group>
    ),
  },
  {
    id: "dock-pip",
    name: "Pip (Dock Door)",
    origin: "Dock Door",
    source: "complex/dock-door/DockDoorActors.tsx",
    note: "Blocky courier with cap and backpack, carrying a colored bag in front.",
    render: () => (
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI * 0.85, 0]}>
        <DockPip x={0} z={0} facing={0} carrying bagKind="priority" />
      </group>
    ),
  },
  {
    id: "last-bag",
    name: "LastBag",
    origin: "Dock Door",
    source: "complex/dock-door/DockDoorActors.tsx",
    note: "Luggage box with tape strip and kind markings (fragile cross, priority tag).",
    render: () => (
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI * 0.85, 0]}>
        <LastBag x={0} z={0} kind="fragile" code="HARBOR" />
      </group>
    ),
  },
  {
    id: "dock-door",
    name: "DockDoor",
    origin: "Dock Door",
    source: "complex/dock-door/DockDoorActors.tsx",
    note: "Warehouse door swung open on its hinge, gold handle knob on the edge.",
    render: () => (
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI * 0.85, 0]}>
        <DockDoor open />
      </group>
    ),
  },
  {
    id: "stamp-pip",
    name: "Pip (Last Stamp)",
    origin: "Last Stamp",
    source: "runner/last-stamp/LastStampActors.tsx",
    note: "Runner version of Pip: blue cap, backpack, tilts sideways while running.",
    render: () => (
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI * 0.85, 0]}>
        <StampPip x={0} y={0} tilt={0.18} />
      </group>
    ),
  },
  {
    id: "parcel-foe",
    name: "ParcelFoe",
    origin: "Last Stamp",
    source: "runner/last-stamp/LastStampActors.tsx",
    note: "Angry parcel enemy: orange box with tape cross and a window eye.",
    render: () => (
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI * 0.85, 0]}>
        <ParcelFoe x={0} y={0} />
      </group>
    ),
  },
  {
    id: "envelope-foe",
    name: "EnvelopeFoe",
    origin: "Last Stamp",
    source: "runner/last-stamp/LastStampActors.tsx",
    note: "White envelope enemy with a folded flap lid and a red seal stamp.",
    render: () => (
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI * 0.85, 0]}>
        <EnvelopeFoe x={0} y={0} />
      </group>
    ),
  },
  {
    id: "stamp-foe",
    name: "StampFoe",
    origin: "Last Stamp",
    source: "runner/last-stamp/LastStampActors.tsx",
    note: "Red stamp enemy: blocky body, handle knob on top, googly eyes.",
    render: () => (
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI * 0.85, 0]}>
        <StampFoe x={0} y={0} />
      </group>
    ),
  },
  {
    id: "wren",
    name: "Wren",
    origin: "Cellar Watch",
    source: "complex/cellar-watch/CellarWatchActors.tsx",
    note: "Player character: orange body, pale head, green cap brim, side satchel.",
    render: () => (
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI * 0.85, 0]}>
        <Wren x={0} z={0} facing={0} flash={false} />
      </group>
    ),
  },
  {
    id: "crawler",
    name: "Crawler",
    origin: "Cellar Watch",
    source: "complex/cellar-watch/CellarWatchActors.tsx",
    note: "Four-legged red foe with yellow eyes, scuttling along the cellar floor.",
    render: () => (
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI * 0.85, 0]}>
        <Crawler x={0} z={0} facing={0} />
      </group>
    ),
  },
  {
    id: "sentry",
    name: "Sentry",
    origin: "Cellar Watch",
    source: "complex/cellar-watch/CellarWatchActors.tsx",
    note: "Grey guard with an orange visor slit, scanning the corridor.",
    render: () => (
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI * 0.85, 0]}>
        <Sentry x={0} z={0} facing={0} />
      </group>
    ),
  },
  {
    id: "spitter",
    name: "Spitter",
    origin: "Cellar Watch",
    source: "complex/cellar-watch/CellarWatchActors.tsx",
    note: "Purple foe with a pale snout block and a dark spitting mouth box.",
    render: () => (
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI * 0.85, 0]}>
        <Spitter x={0} z={0} facing={0} />
      </group>
    ),
  },
  {
    id: "dasher",
    name: "Dasher",
    origin: "Cellar Watch",
    source: "complex/cellar-watch/CellarWatchActors.tsx",
    note: "Orange charger with back fins, winding up to dash at the player.",
    render: () => (
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI * 0.85, 0]}>
        <Dasher x={0} z={0} facing={0} />
      </group>
    ),
  },
  {
    id: "brute",
    name: "Brute",
    origin: "Cellar Watch",
    source: "complex/cellar-watch/CellarWatchActors.tsx",
    note: "Big brown bruiser with heavy arms and glowing yellow eyes.",
    render: () => (
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI * 0.85, 0]}>
        <Brute x={0} z={0} facing={0} />
      </group>
    ),
  },
  {
    id: "clerk-warden",
    name: "Clerk + Warden",
    origin: "Cellar Watch",
    source: "complex/cellar-watch/CellarWatchActors.tsx",
    note: "NPC pair: green clerk with sloped cap, blue warden with flat cap.",
    render: () => (
      <group position={[0, 0.55, 0]}>
        <group position={[-0.7, 0, 0]} rotation={[0, Math.PI * 0.85, 0]}>
          <Clerk x={0} z={0} />
        </group>
        <group position={[0.7, 0, 0]} rotation={[0, Math.PI * 0.85, 0]}>
          <Warden x={0} z={0} />
        </group>
      </group>
    ),
  },
  {
    id: "robot-board",
    name: "Robot board",
    origin: "Robot Queue",
    source: "complex/robot-queue/RobotQueueActors.tsx",
    note: "Tile board with walls, crates, pits and battery pickups. One level, shrunk.",
    render: () => (
      <group scale={0.5} position={[0, 0.55, 0]} rotation={[0, Math.PI * 0.85, 0]}>
        <RobotBoard level={levelAt(0)} collected={0} />
      </group>
    ),
  },
  {
    id: "robot-body",
    name: "RobotBody",
    origin: "Robot Queue",
    source: "complex/robot-queue/RobotQueueActors.tsx",
    note: "Blue robot with white head, red antenna light and tank-track feet.",
    render: () => (
      <group position={[0, 0.55, 0]} rotation={[0, Math.PI * 0.85, 0]}>
        <RobotBody position={[0, 0, 0]} yaw={0} />
      </group>
    ),
  },
  {
    id: "redstone-kit",
    name: "Redstone kit",
    origin: "Redstone Lab",
    source: "complex/redstone-lab/CircuitActors.tsx",
    note: "Power block, switch, lever, wire, repeater, NOT, AND, XOR, lamp, solid.",
    render: () => (
      <group position={[0, 0.55, 0]}>
        {(
          [
            ["power", 0, -0.75],
            ["switch", 0.75, -0.75],
            ["lever", -0.75, 0],
            ["wire", 0.75, 0],
            ["repeater", 0, 0.75],
            ["not", 0.75, 0.75],
            ["and", -0.75, 0.75],
            ["lamp", 0, 0],
          ] as const
        ).map(([el, x, z], index) => (
          <group key={el} position={[x, 0, z]}>
            <CellBlock
              cell={{ el, rot: 0, on: index % 2 === 0, fixed: false }}
              x={6}
              z={6}
              power={8}
            />
          </group>
        ))}
      </group>
    ),
  },
  {
    id: "echo-room",
    name: "Echo room",
    origin: "Echo Room",
    source: "complex/echo-room/EchoRoomActors.tsx",
    note: "One room: walls, gates, pressure plates, twe-ins link, toggles and pads.",
    render: () => (
      <group scale={0.32} position={[0, 0.55, 0]}>
        <RoomScene
          room={ROOMS[0]}
          gateMeshes={refs.gate as never}
          plateMeshes={refs.plate as never}
          toggleMeshes={refs.toggle as never}
          doorMesh={refs.door as never}
        />
      </group>
    ),
  },
];

// One museum bay: pedestal + wall sign + the exhibit itself, facing the walkway.
// Local space: +x points from the wall toward the walkway, so the sign sits
// toward the wall (local -x) and the pedestal/exhibit toward the walkway
// (local +x). Right-hand bays rotate PI around Y (not a negative scale,
// which would flip normals and wind text backwards); children then keep
// constant local rotations — the exhibit always turns PI/2 so its front
// faces local +x, i.e. the walkway center on both sides.
export function ExhibitBay({
  exhibit,
  index,
}: {
  exhibit: Exhibit;
  index: number;
}) {
  const { x, z } = bayPosition(index);
  const side = x < 0 ? -1 : 1;
  const wallGroupRotation = side < 0 ? 0 : Math.PI;

  return (
    <group position={[x, 0, z]} rotation={[0, wallGroupRotation, 0]}>
      {/* wall sign: thin side against the wall, text facing the walkway (+x local) */}
      <group>
        <SolidBox args={[0.08, 1.5, 2.2]} color="#f7f4ee" position={[-1.05, 2.3, 0]} castShadow={false} />
        <Text
          color="#123"
          fontSize={0.3}
          position={[-0.98, 2.75, 0]}
          rotation={[0, Math.PI / 2, 0]}
          anchorX="center"
          anchorY="middle"
        >
          {exhibit.name}
        </Text>
        <Text
          color="#0099ff"
          fontSize={0.17}
          position={[-0.98, 2.35, 0]}
          rotation={[0, Math.PI / 2, 0]}
          anchorX="center"
          anchorY="middle"
        >
          {exhibit.origin}
        </Text>
        <Text
          color="#456"
          fontSize={0.13}
          maxWidth={2}
          position={[-0.98, 2.02, 0]}
          rotation={[0, Math.PI / 2, 0]}
          anchorX="center"
          anchorY="middle"
        >
          {exhibit.source}
        </Text>
        <Text
          color="#456"
          fontSize={0.12}
          maxWidth={2}
          position={[-0.98, 1.78, 0]}
          rotation={[0, Math.PI / 2, 0]}
          anchorX="center"
          anchorY="middle"
        >
          {exhibit.note}
        </Text>
      </group>

      {/* pedestal the model stands on */}
      <group>
        <SolidBox args={[1.7, 0.55, 1.7]} color="#9aa3ad" position={[0.55, 0.275, 0]} />
        <SolidBox args={[1.85, 0.08, 1.85]} color="#e8d2b0" position={[0.55, 0.59, 0]} />
      </group>

      {/* the exhibit, turned toward the walkway center — always the
          hand-built render, so baked specs can never change the hall */}
      <group position={[0.55, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
        {exhibit.render()}
      </group>
    </group>
  );
}

// One door in the main hall: a colored door slab in a frame, with a sign
// above it. Same local-space convention as ExhibitBay — children keep
// constant local rotations, the parent group mirrors for right-hand bays.
export function DoorBay({ group, index, count }: { group: HallGroup; index: number; count: number }) {
  const { x, z } = doorPosition(index);
  const side = x < 0 ? -1 : 1;
  const wallGroupRotation = side < 0 ? 0 : Math.PI;

  return (
    <group position={[x, 0, z]} rotation={[0, wallGroupRotation, 0]}>
      {/* door frame against the wall (local -x), door slab proud of it */}
      <SolidBox args={[0.34, 2.7, 0.22]} color="#5c6770" position={[-1.15, 1.35, -0.95]} castShadow={false} />
      <SolidBox args={[0.34, 2.7, 0.22]} color="#5c6770" position={[-1.15, 1.35, 0.95]} castShadow={false} />
      <SolidBox args={[0.34, 0.22, 2.12]} color="#5c6770" position={[-1.15, 2.75, 0]} castShadow={false} />
      <SolidBox args={[0.14, 2.5, 1.7]} color={group.color} position={[-1.02, 1.25, 0]} />
      <SolidBox args={[0.06, 0.3, 0.08]} color="#e8d2b0" position={[-0.9, 1.2, 0.62]} castShadow={false} />
      {/* welcome mat in front of the door */}
      <SolidBox args={[0.9, 0.04, 1.8]} color={group.color} position={[-0.35, 0.02, 0]} castShadow={false} />

      {/* sign above the door, facing the walkway (+x local) */}
      <group>
        <SolidBox args={[0.08, 0.9, 2.2]} color="#f7f4ee" position={[-1.1, 3.35, 0]} castShadow={false} />
        <Text
          color={group.color}
          fontSize={0.34}
          position={[-1.02, 3.5, 0]}
          rotation={[0, Math.PI / 2, 0]}
          anchorX="center"
          anchorY="middle"
        >
          {group.title}
        </Text>
        <Text
          color="#456"
          fontSize={0.15}
          maxWidth={2}
          position={[-1.02, 3.18, 0]}
          rotation={[0, Math.PI / 2, 0]}
          anchorX="center"
          anchorY="middle"
        >
          {`${count} exhibits · source: ${group.folder}/`}
        </Text>
      </group>
    </group>
  );
}

// The door back to the main hall, at the far end of every sub-hallway.
// Faces +z (toward players approaching down the hall); the mat sits on
// the hall side of the slab.
export function ReturnDoor({ label, length }: { label: string; length: number }) {
  return (
    <group position={[0, 0, -length + 0.5]}>
      <SolidBox args={[0.22, 2.7, 0.34]} color="#5c6770" position={[-0.95, 1.35, 0]} castShadow={false} />
      <SolidBox args={[0.22, 2.7, 0.34]} color="#5c6770" position={[0.95, 1.35, 0]} castShadow={false} />
      <SolidBox args={[2.12, 0.22, 0.34]} color="#5c6770" position={[0, 2.75, 0]} castShadow={false} />
      <SolidBox args={[1.7, 2.5, 0.14]} color="#0099ff" position={[0, 1.25, 0]} />
      <SolidBox args={[1.8, 0.04, 0.9]} color="#0099ff" position={[0, 0.02, 0.35]} castShadow={false} />
      <group position={[0, 3.35, 0.1]}>
        <SolidBox args={[2.2, 0.9, 0.08]} color="#f7f4ee" castShadow={false} />
        <Text color="#123" fontSize={0.3} position={[0, 0.16, 0.06]} anchorX="center" anchorY="middle">
          {label}
        </Text>
        <Text color="#0099ff" fontSize={0.15} position={[0, -0.2, 0.06]} anchorX="center" anchorY="middle">
          Press E to return
        </Text>
      </group>
    </group>
  );
}

export function HallwayShell({ length }: { length: number }) {
  const halfLength = length / 2;
  return (
    <group>
      {/* floor */}
      <SolidBox args={[7, 0.2, length]} color="#eef3f8" position={[0, -0.1, -halfLength]} castShadow={false} />
      {/* runner carpet down the middle */}
      <SolidBox args={[2.4, 0.04, length]} color="#7ad7ff" position={[0, 0.02, -halfLength]} castShadow={false} />
      {/* side walls */}
      <SolidBox args={[0.25, 3.4, length]} color="#d9dde3" position={[-3.65, 1.7, -halfLength]} />
      <SolidBox args={[0.25, 3.4, length]} color="#d9dde3" position={[3.65, 1.7, -halfLength]} />
      {/* end walls */}
      <SolidBox args={[7.5, 3.4, 0.25]} color="#d9dde3" position={[0, 1.7, 0.35]} />
      <SolidBox args={[7.5, 3.4, 0.25]} color="#d9dde3" position={[0, 1.7, -length - 0.35]} />
      {/* ceiling beams */}
      {Array.from({ length: Math.floor(length / 6) }, (_, index) => (
        <SolidBox
          key={index}
          args={[7.3, 0.25, 0.3]}
          color="#5c6770"
          position={[0, 3.35, -index * 6 - 3]}
          castShadow={false}
        />
      ))}
      {/* skirting strips along the walls */}
      <SolidBox args={[0.1, 0.25, length]} color="#9aa3ad" position={[-3.45, 0.12, -halfLength]} castShadow={false} />
      <SolidBox args={[0.1, 0.25, length]} color="#9aa3ad" position={[3.45, 0.12, -halfLength]} castShadow={false} />
    </group>
  );
}

import { overlaps2 } from "@/lib/v1/math/aabb.js";

export const ROOM = 6;
export const PLAYER_R = 0.3;
export const PLATE_R = 0.7;
export const EXIT_REACH = 0.8;
export const START = { x: 0, z: 4.8 };
export const EXIT = { x: 0, z: -5.3 };
export const DOOR_W = 1.6;
export const GATE_COLORS = ["#ff9900", "#c04dff"];

export type Box = { x: number; z: number; w: number; d: number };
export type Plate = { x: number; z: number; opens: "door" | number };
export type Room = {
  name: string;
  loopTime: number;
  echoes: number;
  walls: Box[];
  gates: Box[];
  plates: Plate[];
};
export type Sample = { t: number; x: number; z: number; yaw: number };
export type Echo = { samples: Sample[]; cursor: number; broken: boolean };

const MIDDLE_GATE: Box[] = [
  { x: -3.4, z: -1, w: 5.2, d: 0.4 },
  { x: 3.4, z: -1, w: 5.2, d: 0.4 },
];

export const ROOMS: Room[] = [
  {
    name: "First echo",
    loopTime: 12,
    echoes: 2,
    walls: [],
    gates: [],
    plates: [{ x: -3.5, z: 0, opens: "door" }],
  },
  {
    name: "Two hands",
    loopTime: 12,
    echoes: 3,
    walls: [],
    gates: [],
    plates: [
      { x: -4, z: -1, opens: "door" },
      { x: 4, z: -1, opens: "door" },
    ],
  },
  {
    name: "Gatekeeper",
    loopTime: 12,
    echoes: 3,
    walls: MIDDLE_GATE,
    gates: [{ x: 0, z: -1, w: 1.6, d: 0.4 }],
    plates: [
      { x: -4, z: 2, opens: 0 },
      { x: 4, z: -3.5, opens: "door" },
    ],
  },
  {
    name: "Order matters",
    loopTime: 12,
    echoes: 4,
    walls: [
      ...MIDDLE_GATE,
      { x: 2.6, z: 0.75, w: 0.4, d: 3.5 },
      { x: 2.6, z: 5.05, w: 0.4, d: 1.9 },
    ],
    gates: [
      { x: 0, z: -1, w: 1.6, d: 0.4 },
      { x: 2.6, z: 3.3, w: 0.4, d: 1.6 },
    ],
    plates: [
      { x: -4, z: 3, opens: 1 },
      { x: 4.4, z: 0.6, opens: 0 },
      { x: -4, z: -3.5, opens: "door" },
    ],
  },
  {
    name: "Crossfire",
    loopTime: 11,
    echoes: 5,
    walls: [
      { x: -5, z: 0, w: 2, d: 0.4 },
      { x: 0, z: 0, w: 4, d: 0.4 },
      { x: 5, z: 0, w: 2, d: 0.4 },
    ],
    gates: [
      { x: -3, z: 0, w: 2, d: 0.4 },
      { x: 3, z: 0, w: 2, d: 0.4 },
    ],
    plates: [
      { x: 4.5, z: 3, opens: 0 },
      { x: -4.5, z: 3, opens: 1 },
      { x: -4.5, z: -3.5, opens: "door" },
      { x: 4.5, z: -3.5, opens: "door" },
    ],
  },
  {
    name: "Triple lock",
    loopTime: 12,
    echoes: 4,
    walls: [],
    gates: [],
    plates: [
      { x: -4.5, z: -3, opens: "door" },
      { x: 0, z: -3.5, opens: "door" },
      { x: 4.5, z: -3, opens: "door" },
    ],
  },
  {
    name: "Double door",
    loopTime: 12,
    echoes: 4,
    walls: MIDDLE_GATE,
    gates: [{ x: 0, z: -1, w: 1.6, d: 0.4 }],
    plates: [
      { x: 4.5, z: 3, opens: 0 },
      { x: -4, z: -3.5, opens: "door" },
      { x: 4, z: -3.5, opens: "door" },
    ],
  },
  {
    name: "Long way round",
    loopTime: 13,
    echoes: 4,
    walls: [{ x: 0.8, z: -1, w: 10.4, d: 0.4 }],
    gates: [{ x: -5.2, z: -1, w: 1.6, d: 0.4 }],
    plates: [
      { x: 4.5, z: 3, opens: 0 },
      { x: -4.5, z: -3.5, opens: "door" },
      { x: 4, z: -3.5, opens: "door" },
    ],
  },
  {
    name: "Through both",
    loopTime: 13,
    echoes: 5,
    walls: [
      { x: -3.4, z: 1.5, w: 5.2, d: 0.4 },
      { x: 3.4, z: 1.5, w: 5.2, d: 0.4 },
      { x: -3.4, z: -2.5, w: 5.2, d: 0.4 },
      { x: 3.4, z: -2.5, w: 5.2, d: 0.4 },
    ],
    gates: [
      { x: 0, z: 1.5, w: 1.6, d: 0.4 },
      { x: 0, z: -2.5, w: 1.6, d: 0.4 },
    ],
    plates: [
      { x: 4.5, z: 4.5, opens: 0 },
      { x: -4.5, z: -0.5, opens: 1 },
      { x: -4, z: -4.5, opens: "door" },
      { x: 4, z: -4.5, opens: "door" },
    ],
  },
  {
    name: "Switchback",
    loopTime: 14,
    echoes: 5,
    walls: [
      { x: 0.8, z: 1.5, w: 10.4, d: 0.4 },
      { x: -0.8, z: -2.5, w: 10.4, d: 0.4 },
    ],
    gates: [
      { x: -5.2, z: 1.5, w: 1.6, d: 0.4 },
      { x: 5.2, z: -2.5, w: 1.6, d: 0.4 },
    ],
    plates: [
      { x: 4, z: 4.5, opens: 0 },
      { x: -4.5, z: -0.5, opens: 1 },
      { x: -4, z: -4.5, opens: "door" },
      { x: 4, z: -4.5, opens: "door" },
    ],
  },
];

export function roomAt(index: number) {
  const room = ROOMS[index % ROOMS.length];
  const lap = Math.floor(index / ROOMS.length);
  return { room, loopTime: Math.max(6, room.loopTime * 0.8 ** lap), lap };
}

export function bodyBox(x: number, z: number, r = PLAYER_R) {
  return { x: x - r, y: z - r, w: r * 2, h: r * 2 };
}

export function boxRect(box: Box) {
  return { x: box.x - box.w * 0.5, y: box.z - box.d * 0.5, w: box.w, h: box.d };
}

export function touches(x: number, z: number, box: Box, r = PLAYER_R) {
  return overlaps2(bodyBox(x, z, r), boxRect(box));
}

export function plateHeld(plate: Plate, spots: { x: number; z: number }[]) {
  return spots.some((spot) => Math.hypot(spot.x - plate.x, spot.z - plate.z) < PLATE_R);
}

export function echoSpot(echo: Echo, t: number) {
  const { samples } = echo;
  while (echo.cursor < samples.length - 1 && samples[echo.cursor + 1].t <= t) echo.cursor += 1;
  return samples[echo.cursor];
}

import { overlaps2 } from "@/lib/v1/math/aabb.js";

export const ROOM = 6;
export const PLAYER_R = 0.3;
export const PLATE_R = 0.7;
export const EXIT_REACH = 0.8;
export const START = { x: 0, z: 4.8 };
export const EXIT = { x: 0, z: -5.3 };
export const DOOR_W = 1.6;
export const GATE_COLORS = ["#ff9900", "#c04dff"];

// World 2 ("Echoes of the Relay") mechanics. All default off / absent in
// world 1 rooms, so existing rooms play exactly as before.
export const GHOST_OPACITY = 0.45;
export const TOGGLE_COLORS = ["#2fd4c4", "#8affc1"];
export const SPEED_COLOR = "#ffe14d";
export const BOOST_TIME = 2.5;
export const BOOST_MULT = 1.8;

export type Box = { x: number; z: number; w: number; d: number };
// gateTwin: this plate only counts while its twin link is also held this frame.
export type Plate = { x: number; z: number; opens: "door" | number; gateTwin?: number; ghost?: boolean };
export type Toggle = { x: number; z: number; opens: number };
// Speed pads {"x","z"}: while the spot moving through stands on one, it
// moves at SPEED * BOOST_MULT (and echo recordings capture that speed).
export type Room = {
  name: string;
  loopTime: number;
  echoes: number;
  walls: Box[];
  gates: Box[];
  plates: Plate[];
  speedPads?: Box[];
  toggles?: Toggle[];
  // ghostGates: gate indices whose plates must be held by an echo, not the
  // live player (the player cannot hold them open for themselves).
  ghostGates?: number[];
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
  {
    name: "East wing",
    loopTime: 12,
    echoes: 4,
    walls: [
      { x: 2.5, z: -3.5, w: 0.4, d: 5 },
      { x: 2.5, z: 3.5, w: 0.4, d: 5 },
    ],
    gates: [{ x: 2.5, z: 0, w: 0.4, d: 2 }],
    plates: [
      { x: -4.5, z: 2, opens: 0 },
      { x: 4.5, z: -3.5, opens: "door" },
      { x: 4.5, z: 3.5, opens: "door" },
    ],
  },
  {
    name: "Serpentine",
    loopTime: 13,
    echoes: 4,
    walls: [
      { x: -2, z: 1.5, w: 8, d: 0.4 },
      { x: 2, z: -2, w: 8, d: 0.4 },
    ],
    gates: [],
    plates: [
      { x: 4.5, z: 3.5, opens: "door" },
      { x: -4.5, z: -0.3, opens: "door" },
      { x: -4.5, z: -4.5, opens: "door" },
    ],
  },
  {
    name: "Four corners",
    loopTime: 12,
    echoes: 5,
    walls: [],
    gates: [],
    plates: [
      { x: -4.5, z: 3.5, opens: "door" },
      { x: 4.5, z: 3.5, opens: "door" },
      { x: -4.5, z: -3.5, opens: "door" },
      { x: 4.5, z: -3.5, opens: "door" },
    ],
  },
  {
    name: "Chain reaction",
    loopTime: 14,
    echoes: 5,
    walls: [
      { x: 0.8, z: 2.5, w: 10.4, d: 0.4 },
      { x: -1.5, z: -0.5, w: 9, d: 0.4 },
      { x: -0.8, z: -3, w: 10.4, d: 0.4 },
    ],
    gates: [
      { x: -5.2, z: 2.5, w: 1.6, d: 0.4 },
      { x: 5.2, z: -3, w: 1.6, d: 0.4 },
    ],
    plates: [
      { x: 4.5, z: 4.5, opens: 0 },
      { x: 4.5, z: -1.8, opens: 1 },
      { x: -4, z: -4.5, opens: "door" },
      { x: 4, z: -4.5, opens: "door" },
    ],
  },
  {
    name: "Departure",
    loopTime: 13,
    echoes: 3,
    walls: MIDDLE_GATE,
    gates: [{ x: 0, z: -1, w: 1.6, d: 0.4 }],
    plates: [
      { x: -4.5, z: 3, opens: 0 },
      { x: 4, z: -3.5, opens: "door" },
    ],
  },
  // --- World 2: Echoes of the Relay ---
  {
    name: "Twin keys",
    loopTime: 12,
    echoes: 4,
    walls: [
      { x: -3.4, z: -1, w: 5.2, d: 0.4 },
      { x: 3.4, z: -1, w: 5.2, d: 0.4 },
    ],
    gates: [{ x: 0, z: -1, w: 1.6, d: 0.4 }],
    plates: [
      { x: -4.5, z: 3.5, opens: 0, gateTwin: 1 },
      { x: 4.5, z: 3.5, opens: 0, gateTwin: 0 },
      { x: 4, z: -3.5, opens: "door" },
    ],
  },
  {
    name: "Ghost plate",
    loopTime: 12,
    echoes: 3,
    walls: [
      { x: -3.4, z: -1, w: 5.2, d: 0.4 },
      { x: 3.4, z: -1, w: 5.2, d: 0.4 },
    ],
    gates: [{ x: 0, z: -1, w: 1.6, d: 0.4 }],
    plates: [
      { x: -4.5, z: 3, opens: 0, ghost: true },
      { x: 4, z: -3.5, opens: "door" },
    ],
    ghostGates: [0],
  },
  {
    name: "Light switch",
    loopTime: 12,
    echoes: 3,
    walls: [
      { x: -3.4, z: -1, w: 5.2, d: 0.4 },
      { x: 3.4, z: -1, w: 5.2, d: 0.4 },
    ],
    gates: [{ x: 0, z: -1, w: 1.6, d: 0.4 }],
    plates: [{ x: 4, z: -3.5, opens: "door" }],
    toggles: [{ x: -4.5, z: 3, opens: 0 }],
  },
  {
    name: "Fast lane",
    loopTime: 10,
    echoes: 3,
    walls: MIDDLE_GATE,
    gates: [{ x: 0, z: -1, w: 1.6, d: 0.4 }],
    plates: [
      { x: -4.5, z: 3.5, opens: 0 },
      { x: 4.5, z: -1.8, opens: "door" },
      { x: 4.5, z: -4.5, opens: "door" },
    ],
    speedPads: [{ x: 0, z: 3.2, w: 2, d: 2.8 }],
  },
  {
    name: "Relay race",
    loopTime: 12,
    echoes: 4,
    walls: MIDDLE_GATE,
    gates: [{ x: 0, z: -1, w: 1.6, d: 0.4 }],
    plates: [
      { x: -4.5, z: 3.5, opens: 0 },
      { x: -4.5, z: -3.5, opens: "door" },
      { x: 4.5, z: -3.5, opens: "door" },
    ],
    speedPads: [{ x: 0, z: 1.6, w: 2, d: 3.6 }],
  },
  {
    name: "Mirror hall",
    loopTime: 13,
    echoes: 5,
    walls: [
      { x: 0, z: 2.2, w: 8, d: 0.4 },
      { x: 0, z: -1.8, w: 8, d: 0.4 },
    ],
    gates: [],
    plates: [
      { x: -4.5, z: 4.5, opens: "door" },
      { x: -4.5, z: 0.2, opens: "door" },
      { x: -4.5, z: -4.5, opens: "door" },
      { x: 4.5, z: 4.5, opens: "door" },
      { x: 4.5, z: -4.5, opens: "door" },
    ],
  },
];

// Worlds: the first WORLD1_COUNT rooms are world 1 ("The First Echo");
// the rest are world 2 ("Echoes of the Relay"). Lap scaling only shrinks
// loop times for world-1 rooms; world-2 rooms keep their designed times.
export const WORLD1_COUNT = 15;

export function roomAt(index: number) {
  const world = index < WORLD1_COUNT ? 1 : 2;
  const count = world === 1 ? WORLD1_COUNT : ROOMS.length - WORLD1_COUNT;
  const within = world === 1 ? index : index - WORLD1_COUNT;
  const room = ROOMS[world === 1 ? within : WORLD1_COUNT + (within % count)];
  const lap = Math.floor(within / count);
  const loopTime = world === 1 ? Math.max(6, room.loopTime * 0.8 ** lap) : room.loopTime;
  return { room, loopTime, lap, world };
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

export function onSpeedPad(room: Room, x: number, z: number) {
  return (room.speedPads ?? []).some((pad) => touches(x, z, pad));
}

export function echoSpot(echo: Echo, t: number) {
  const { samples } = echo;
  while (echo.cursor < samples.length - 1 && samples[echo.cursor + 1].t <= t) echo.cursor += 1;
  return samples[echo.cursor];
}

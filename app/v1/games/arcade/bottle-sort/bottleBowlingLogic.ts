import { clamp } from "@/lib/v1/math/scalar.js";
import { LIQUIDS } from "./bottleSortLogic";

export const PIN_COUNT = 10;
export const LANE_HALF = 1.3;
export const GUTTER_W = 0.4;
export const LANE_TOP = 0.16;
export const GUTTER_TOP = 0.04;
export const FOUL_Z = 3;
export const HEAD_Z = -4.5;
export const DECK_END = -7.2;
export const BALL_R = 0.28;
export const PIN_R = 0.21;
export const MAX_SIDE = 0.16;
export const WALL_X = LANE_HALF + GUTTER_W;
export const BACK_Z = DECK_END - 1.6;

const PIN_GAP = 0.62;
const ROW_DEPTH = 0.54;
const MIN_SPEED = 7;
const MAX_SPEED = 15;
const BALL_DECEL = 0.4;
const BALL_STOP = 0.3;
const PIN_FRICTION = 10;
const PIN_STILL = 0.05;
const WALL_BOUNCE = 0.3;
const KNOCK = 0.55;
const CARRY = 0.25;
const CHAIN = 0.5;
const CHAIN_REACH = 0.43;
const CHAIN_SPEED = 2.5;
const SUB_STEP = 0.05;

export type Pin = {
  x: number;
  z: number;
  vx: number;
  vz: number;
  down: boolean;
  gone: boolean;
  heading: number;
};

export type BowlBall = {
  x: number;
  z: number;
  vx: number;
  vz: number;
  rolling: boolean;
  gutter: boolean;
  spin: number;
};

export type ChestTier = "wood" | "silver" | "gold";

export type Prize = {
  title: string;
  tier: ChestTier;
  undo: number;
  mix: number;
  bottle: number;
  reset: number;
  score: number;
};

// Classic 1-2-3-4 rack, head pin closest to the ball.
export function pinRack(): Pin[] {
  const pins: Pin[] = [];
  for (let row = 0; row < 4; row += 1) {
    for (let slot = 0; slot <= row; slot += 1) {
      pins.push({
        x: (slot - row / 2) * PIN_GAP,
        z: HEAD_Z - row * ROW_DEPTH,
        vx: 0,
        vz: 0,
        down: false,
        gone: false,
        heading: 0,
      });
    }
  }
  return pins;
}

export function pinColor(index: number) {
  return LIQUIDS[index % LIQUIDS.length];
}

export function restingBall(): BowlBall {
  return { x: 0, z: FOUL_Z, vx: 0, vz: 0, rolling: false, gutter: false, spin: 0 };
}

export function throwBall(side: number, power: number): BowlBall {
  const dirX = clamp(side, -MAX_SIDE, MAX_SIDE);
  const speed = MIN_SPEED + (MAX_SPEED - MIN_SPEED) * clamp(power, 0, 1);
  return {
    ...restingBall(),
    vx: dirX * speed,
    vz: -Math.sqrt(1 - dirX * dirX) * speed,
    rolling: true,
  };
}

export function onLane(x: number, z: number) {
  return Math.abs(x) <= LANE_HALF && z >= DECK_END;
}

function hit(pin: Pin, nx: number, nz: number, push: number, fromVx: number, fromVz: number) {
  const wobble = 0.8 + Math.random() * 0.4;
  pin.vx = (nx * push + fromVx * CARRY) * wobble;
  pin.vz = (nz * push + fromVz * CARRY) * wobble;
  if (pin.down) return;
  pin.down = true;
  pin.heading = Math.atan2(pin.vx, pin.vz);
}

function moveBall(ball: BowlBall, pins: Pin[], step: number) {
  if (!ball.rolling) return 0;
  const speed = Math.hypot(ball.vx, ball.vz);
  if (speed < BALL_STOP || ball.z < DECK_END - 1) {
    ball.rolling = false;
    return 0;
  }

  const slow = Math.max(0, speed - BALL_DECEL * step) / speed;
  ball.vx *= slow;
  ball.vz *= slow;
  ball.x += ball.vx * step;
  ball.z += ball.vz * step;
  ball.spin += (speed * step) / BALL_R;

  if (!ball.gutter && Math.abs(ball.x) > LANE_HALF) {
    ball.gutter = true;
    ball.x = Math.sign(ball.x) * (LANE_HALF + GUTTER_W / 2);
    ball.vx = 0;
  }
  if (ball.gutter) return 0;

  let knocks = 0;
  const reach = BALL_R + PIN_R;
  for (const pin of pins) {
    if (pin.gone) continue;
    const dx = pin.x - ball.x;
    const dz = pin.z - ball.z;
    const dist = Math.hypot(dx, dz);
    if (dist >= reach || dist === 0) continue;
    const nx = dx / dist;
    const nz = dz / dist;
    pin.x = ball.x + nx * reach;
    pin.z = ball.z + nz * reach;
    if (!pin.down) knocks += 1;
    hit(pin, nx, nz, Math.hypot(ball.vx, ball.vz) * KNOCK, ball.vx, ball.vz);
    // The ball is much heavier than a bottle, so it only loses a little of its line.
    const into = ball.vx * nx + ball.vz * nz;
    ball.vx -= nx * into * 0.18;
    ball.vz -= nz * into * 0.18;
  }
  return knocks;
}

function movePins(pins: Pin[], step: number) {
  let knocks = 0;
  for (const pin of pins) {
    if (pin.gone || !pin.down) continue;
    const speed = Math.hypot(pin.vx, pin.vz);
    if (speed > 0) {
      const slow = Math.max(0, speed - PIN_FRICTION * step) / speed;
      pin.vx *= slow;
      pin.vz *= slow;
      pin.x += pin.vx * step;
      pin.z += pin.vz * step;
    }
    if (Math.abs(pin.x) > WALL_X - PIN_R) {
      pin.x = Math.sign(pin.x) * (WALL_X - PIN_R);
      pin.vx = -pin.vx * WALL_BOUNCE;
    }
    if (pin.z < BACK_Z + PIN_R) {
      pin.z = BACK_Z + PIN_R;
      pin.vz = -pin.vz * WALL_BOUNCE;
    }
    if (speed < CHAIN_SPEED) continue;

    for (const other of pins) {
      if (other === pin || other.gone) continue;
      const dx = other.x - pin.x;
      const dz = other.z - pin.z;
      const dist = Math.hypot(dx, dz);
      if (dist >= CHAIN_REACH || dist === 0) continue;
      const nx = dx / dist;
      const nz = dz / dist;
      const into = pin.vx * nx + pin.vz * nz;
      if (into <= 0) continue;
      other.x = pin.x + nx * CHAIN_REACH;
      other.z = pin.z + nz * CHAIN_REACH;
      if (!other.down) knocks += 1;
      hit(other, nx, nz, into * CHAIN, pin.vx, pin.vz);
      pin.vx -= nx * into * 0.6;
      pin.vz -= nz * into * 0.6;
    }
  }
  return knocks;
}

// Moves the ball and pins in place. Returns how many pins were newly knocked down.
export function stepBowling(ball: BowlBall, pins: Pin[], dt: number) {
  const fastest = pins.reduce(
    (top, pin) => Math.max(top, Math.hypot(pin.vx, pin.vz)),
    Math.hypot(ball.vx, ball.vz)
  );
  const steps = Math.max(1, Math.ceil((fastest * dt) / SUB_STEP));
  const step = dt / steps;
  let knocks = 0;
  for (let index = 0; index < steps; index += 1) {
    knocks += moveBall(ball, pins, step);
    knocks += movePins(pins, step);
  }
  return knocks;
}

export function isSettled(ball: BowlBall, pins: Pin[]) {
  if (ball.rolling) return false;
  return pins.every((pin) => pin.gone || Math.hypot(pin.vx, pin.vz) < PIN_STILL);
}

export function downCount(pins: Pin[]) {
  return pins.filter((pin) => pin.down).length;
}

// Clears knocked pins off the deck before the second roll.
export function sweepPins(pins: Pin[]) {
  return pins.map((pin) => (pin.down ? { ...pin, gone: true, vx: 0, vz: 0 } : pin));
}

export function prizeFor(pins: number, rolls: number): Prize {
  if (pins >= PIN_COUNT && rolls === 1) {
    return { title: "Strike!", tier: "gold", undo: 3, mix: 1, bottle: 1, reset: 1, score: 2 };
  }
  if (pins >= PIN_COUNT) {
    return { title: "Spare!", tier: "silver", undo: 2, mix: 1, bottle: 1, reset: 0, score: 1 };
  }
  if (pins >= 7) {
    return { title: `${pins} pins`, tier: "silver", undo: 2, mix: 1, bottle: 0, reset: 0, score: 0 };
  }
  if (pins >= 4) {
    return { title: `${pins} pins`, tier: "wood", undo: 2, mix: 0, bottle: 0, reset: 0, score: 0 };
  }
  return { title: pins ? `${pins} pins` : "Gutter", tier: "wood", undo: 1, mix: 0, bottle: 0, reset: 0, score: 0 };
}

export function prizeLines(prize: Prize) {
  const lines = [
    prize.undo ? `+${prize.undo} Undo` : "",
    prize.mix ? `+${prize.mix} Mix` : "",
    prize.bottle ? `+${prize.bottle} Bottle` : "",
    prize.reset ? `+${prize.reset} Reset` : "",
    prize.score ? `+${prize.score} Score` : "",
  ];
  return lines.filter(Boolean);
}

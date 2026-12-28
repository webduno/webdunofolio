import { clamp } from "@/lib/v1/math/scalar.js";
import {
  BACK_Z,
  BALL_R,
  DECK_END,
  FOUL_Z,
  HEAD_Z,
  LANE_HALF,
  MAX_SIDE,
  PIN_COUNT,
  WALL_X,
  type BowlBall,
  type Pin,
} from "../bottle-sort/bottleBowlingLogic";

export { PIN_COUNT };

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
const CHAIN_SPEED = 2.5;
const SUB_STEP = 0.05;

export type { BowlBall, Pin };

export const FRAMES = 10;
const PIN_R = 0.21;
const CHAIN_REACH = 0.43;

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

export function pinIsStanding(pin: Pin) {
  return !pin.down && !pin.gone;
}

export function standingCount(pins: Pin[]) {
  return pins.filter((pin) => pinIsStanding(pin)).length;
}

export function downCount(pins: Pin[]) {
  return pins.filter((pin) => pin.down).length;
}

export function restingBall(startX = 0): BowlBall {
  return { x: clamp(startX, -LANE_HALF, LANE_HALF), z: FOUL_Z, vx: 0, vz: 0, rolling: false, gutter: false, spin: 0 };
}

export function throwBall(ball: BowlBall, side: number, power: number): BowlBall {
  const dirX = clamp(side, -MAX_SIDE, MAX_SIDE);
  const speed = MIN_SPEED + (MAX_SPEED - MIN_SPEED) * clamp(power, 0, 1);
  return {
    ...ball,
    vx: dirX * speed,
    vz: -Math.sqrt(1 - dirX * dirX) * speed,
    rolling: true,
    spin: 0,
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
    ball.x = Math.sign(ball.x) * (LANE_HALF + 0.2);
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

export function sweepPins(pins: Pin[]) {
  return pins.map((pin) => (pin.down ? { ...pin, gone: true, vx: 0, vz: 0 } : pin));
}

export type RollMark = number;

// Standard marks: X strike, / spare, – gutter/zero.
export function rollLabel(frameIndex: number, ballIndex: number, rolls: RollMark[]) {
  const roll = rolls[ballIndex];
  if (roll === undefined) return "";
  if (frameIndex < 9) {
    if (ballIndex === 0) return roll === 10 ? "X" : roll === 0 ? "–" : String(roll);
    const first = rolls[0] ?? 0;
    if (first + roll === 10) return "/";
    return roll === 0 ? "–" : String(roll);
  }
  if (roll === 0) return "–";
  const first = rolls[0] ?? 0;
  const second = rolls[1];
  if (ballIndex === 0) return roll === 10 ? "X" : String(roll);
  if (ballIndex === 1) {
    if (first === 10) return roll === 10 ? "X" : String(roll);
    return first + roll === 10 ? "/" : String(roll);
  }
  if (second === 10) return roll === 10 ? "X" : String(roll);
  if (first === 10 && second !== 10 && second + roll === 10) return "/";
  return roll === 0 ? "–" : String(roll);
}

export function scoreFrames(allRolls: RollMark[][]) {
  const flat: number[] = [];
  allRolls.forEach((rolls) => {
    rolls.forEach((roll) => flat.push(roll));
  });
  let score = 0;
  let index = 0;
  for (let frame = 0; frame < FRAMES; frame += 1) {
    const rolls = allRolls[frame] ?? [];
    if (frame === 9) {
      for (const roll of rolls) score += roll;
      break;
    }
    if (index >= flat.length) break;
    const first = flat[index] ?? 0;
    if (first === 10) {
      score += 10 + (flat[index + 1] ?? 0) + (flat[index + 2] ?? 0);
      index += 1;
    } else if (first + (flat[index + 1] ?? 0) === 10) {
      score += 10 + (flat[index + 2] ?? 0);
      index += 2;
    } else {
      score += first + (flat[index + 1] ?? 0);
      index += 2;
    }
  }
  return score;
}

export function frameTotals(allRolls: RollMark[][]) {
  const totals: (number | null)[] = Array(FRAMES).fill(null);
  const flat: number[] = [];
  allRolls.forEach((rolls) => {
    rolls.forEach((roll) => flat.push(roll));
  });
  let score = 0;
  let index = 0;
  for (let frame = 0; frame < FRAMES; frame += 1) {
    const rolls = allRolls[frame] ?? [];
    if (frame === 9) {
      if (rolls.length < 2) break;
      const strike = rolls[0] === 10;
      const spare = !strike && rolls.length >= 2 && rolls[0] + rolls[1] === 10;
      if ((strike || spare) && rolls.length < 3) break;
      score += rolls.reduce((sum, roll) => sum + roll, 0);
      totals[frame] = score;
      break;
    }
    if (index >= flat.length) break;
    const first = flat[index] ?? 0;
    const second = flat[index + 1];
    if (first === 10) {
      const bonus1 = flat[index + 1];
      const bonus2 = flat[index + 2];
      if (bonus1 === undefined || bonus2 === undefined) break;
      score += 10 + bonus1 + bonus2;
      totals[frame] = score;
      index += 1;
    } else if (second !== undefined && first + second === 10) {
      const bonus = flat[index + 2];
      if (bonus === undefined) break;
      score += 10 + bonus;
      totals[frame] = score;
      index += 2;
    } else if (second !== undefined) {
      score += first + second;
      totals[frame] = score;
      index += 2;
    } else {
      break;
    }
  }
  return totals;
}

export function isComplete(allRolls: RollMark[][]) {
  const tenth = allRolls[9] ?? [];
  if (tenth.length < 2) return false;
  if (tenth[0] === 10 || tenth[0] + tenth[1] === 10) return tenth.length >= 3;
  return true;
}

export type NextBall = {
  frame: number;
  ball: number;
  freshRack: boolean;
  pinsStanding: number;
};

export function nextBall(allRolls: RollMark[][]): NextBall | null {
  for (let frame = 0; frame < 9; frame += 1) {
    const rolls = allRolls[frame] ?? [];
    if (rolls.length === 0) return { frame, ball: 0, freshRack: true, pinsStanding: PIN_COUNT };
    if (rolls[0] === 10) continue;
    if (rolls.length === 1) {
      return { frame, ball: 1, freshRack: false, pinsStanding: PIN_COUNT - rolls[0] };
    }
  }
  const tenth = allRolls[9] ?? [];
  if (tenth.length === 0) return { frame: 9, ball: 0, freshRack: true, pinsStanding: PIN_COUNT };
  if (tenth[0] === 10) {
    if (tenth.length === 1) return { frame: 9, ball: 1, freshRack: true, pinsStanding: PIN_COUNT };
    if (tenth.length === 2) {
      if (tenth[1] === 10) return { frame: 9, ball: 2, freshRack: true, pinsStanding: PIN_COUNT };
      return { frame: 9, ball: 2, freshRack: false, pinsStanding: PIN_COUNT - tenth[1] };
    }
    return null;
  }
  if (tenth.length === 1) {
    return { frame: 9, ball: 1, freshRack: false, pinsStanding: PIN_COUNT - tenth[0] };
  }
  if (tenth[0] + tenth[1] === 10) {
    return { frame: 9, ball: 2, freshRack: true, pinsStanding: PIN_COUNT };
  }
  return null;
}

// nightWatch — optional night wave defense, Fridge Tower style.
// Pattern: arcade/fridge-tower/FridgeTowerGame.tsx (wave spawn, ice freeze).
// Behind a toggle: at night, invaders march on the depots; freeze towers
// (plaza plates) hold them. Kept isolated so the core loop never depends on it.

export type Invader = {
  id: number;
  x: number;
  z: number;
  hp: number;
  frozen: number; // seconds remaining frozen
  speed: number;
};

export type Wave = {
  day: number;
  count: number;
  spawned: number;
};

export function waveForDay(day: number): Wave {
  return { day, count: 4 + day * 2, spawned: 0 };
}

export function spawnInvader(id: number, rand: () => number): Invader {
  return {
    id,
    x: -5,
    z: Math.floor(rand() * 6) - 2.5,
    hp: 3,
    frozen: 0,
    speed: 0.7,
  };
}

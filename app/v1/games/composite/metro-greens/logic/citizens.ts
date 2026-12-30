// citizens — the walking crowd on the streets.
// Pattern: CityBuilderGame.tsx CitizenState + walkCitizen (targets, waits,
// facing). Pure state stepping; CityActors renders it. Spawn count follows
// population (citizenTargetCount), capped so low-end phones stay smooth.

export type CitizenState = {
  id: number;
  color: string;
  x: number;
  z: number;
  facing: number;
  tx: number;
  tz: number;
  wait: number;
};

export const CITIZEN_COLORS = ["#ff8a65", "#7dce82", "#7ad7ff", "#ffd166", "#b39ddb", "#ff9900"];
export const WALK_SPEED = 1.6;

// Cap the crowd so low-end phones stay smooth; population still drives score.
export const MAX_CITIZENS = 24;

export function spawnCitizen(id: number, rand: () => number, boardSize = 6): CitizenState {
  const gx = Math.floor(rand() * boardSize);
  const gz = Math.floor(rand() * boardSize);
  const x = gx - (boardSize - 1) * 0.5;
  const z = gz - (boardSize - 1) * 0.5;
  return {
    id,
    color: CITIZEN_COLORS[id % CITIZEN_COLORS.length],
    x,
    z,
    facing: rand() * Math.PI * 2,
    tx: x,
    tz: z,
    wait: rand() * 2,
  };
}

// How many bodies to draw for a given population. Gradual pacing: an empty
// town is empty (0 bodies), the first houses bring a trickle, and the crowd
// thickens as the town grows — roughly one visible citizen per 3 residents.
export function citizenTargetCount(population: number) {
  return Math.min(MAX_CITIZENS, Math.floor(population / 3));
}

// Grow/shrink the crowd to match population. Existing citizens keep their
// positions; new ones spawn at the next id. Returns the (mutated) array.
export function adjustCrowdForPopulation(
  citizens: CitizenState[],
  population: number,
  nextId: number,
  rand: () => number,
): CitizenState[] {
  const target = citizenTargetCount(population);
  while (citizens.length < target) {
    citizens.push(spawnCitizen(nextId + citizens.length, rand));
  }
  if (citizens.length > target) citizens.length = target;
  return citizens;
}

// Advance one citizen toward its target; on arrival it waits, then picks a
// new random tile. Pattern: CityBuilderGame.walkCitizen.
export function walkCitizen(citizen: CitizenState, dt: number, boardSize = 6) {
  const dx = citizen.tx - citizen.x;
  const dz = citizen.tz - citizen.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.05) {
    citizen.wait -= dt;
    if (citizen.wait <= 0) {
      const gx = Math.floor(Math.random() * boardSize);
      const gz = Math.floor(Math.random() * boardSize);
      citizen.tx = gx - (boardSize - 1) * 0.5 + (Math.random() - 0.5) * 0.4;
      citizen.tz = gz - (boardSize - 1) * 0.5 + (Math.random() - 0.5) * 0.4;
      citizen.wait = 1 + Math.random() * 3;
    }
    return;
  }
  const step = Math.min(dist, WALK_SPEED * dt);
  citizen.x += (dx / dist) * step;
  citizen.z += (dz / dist) * step;
  citizen.facing = Math.atan2(dx, dz);
}

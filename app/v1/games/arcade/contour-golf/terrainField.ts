// Contour Golf — pure terrain generation + ball physics over a displaced heightfield.
// No React, no three.js, no third-party libraries: one seeded height grid drives
// BOTH the rendered mesh (TerrainActors) and the dynamics here, so what you see
// is exactly what the ball rolls on.

export type SurfaceKind = "fairway" | "rough" | "sand" | "water" | "green";

export type TerrainDef = {
  id: string;
  name: string;
  tagline: string;
  // Playable fairway rectangle, centered at (cx, cz).
  cx: number;
  cz: number;
  w: number;
  d: number;
  // Grid resolution across the play area.
  cols: number;
  rows: number;
  // Overall hill amplitude.
  amp: number;
  // Flat apron around the cup so putts can actually drop.
  cupFlatRadius: number;
  // Half-width of the mown corridor that follows the hole's bend.
  fairwayHalf: number;
  // Theme colors.
  fairway: string;
  rough: string;
  sand: string;
  water: string;
  wall: string;
  ground: string;
  background: string;
  fog: string;
};

export type HeightField = {
  def: TerrainDef;
  cols: number;
  rows: number;
  // (cols+1) x (rows+1) heights, row-major: heights[z * (cols+1) + x].
  heights: Float32Array;
  // Per-vertex surface kind, same layout as heights.
  surfaces: SurfaceKind[];
  tee: { x: number; z: number };
  cup: { x: number; z: number };
  par: number;
  seed: number;
};

// Small deterministic PRNG (mulberry32) so a seed always builds the same course.
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Smooth value noise: random lattice + bilinear smoothstep interpolation.
function makeNoise(rand: () => number, cellsX: number, cellsZ: number) {
  const values = new Float32Array((cellsX + 1) * (cellsZ + 1));
  for (let i = 0; i < values.length; i += 1) values[i] = rand() * 2 - 1;
  const at = (x: number, z: number) =>
    values[Math.min(cellsZ, Math.max(0, z)) * (cellsX + 1) + Math.min(cellsX, Math.max(0, x))];
  return (u: number, v: number) => {
    const fx = Math.min(cellsX - 0.001, Math.max(0, u * cellsX));
    const fz = Math.min(cellsZ - 0.001, Math.max(0, v * cellsZ));
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const tx = fx - ix;
    const tz = fz - iz;
    const sx = tx * tx * (3 - 2 * tx);
    const sz = tz * tz * (3 - 2 * tz);
    const top = at(ix, iz) + (at(ix + 1, iz) - at(ix, iz)) * sx;
    const bottom = at(ix, iz + 1) + (at(ix + 1, iz + 1) - at(ix, iz + 1)) * sx;
    return top + (bottom - top) * sz;
  };
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

// Heights live on (cols+1) x (rows+1) vertices spanning the play rectangle.
export function vertexXZ(def: TerrainDef, ix: number, iz: number) {
  return {
    x: def.cx - def.w / 2 + (ix / def.cols) * def.w,
    z: def.cz - def.d / 2 + (iz / def.rows) * def.d,
  };
}

// Surface is decided by where a vertex sits (corridor / hazard / rim), not by
// height alone: the old height bands painted every low hollow sand and water,
// crusting the fairway with ponds the ball kept splashing into.
export function surfaceForPlacement(
  offFairway: number,
  rim: number,
  hazard: number,
): SurfaceKind {
  if (hazard >= 0.55) return "water";
  if (hazard >= 0.35) return "sand";
  if (offFairway > 0.75) return "rough";
  return "fairway";
}

// Centerline of the hole: a gentle S-bend (two sine components) the fairway
// follows from tee to green. v runs 0 at the tee end to 1 at the cup end.
function centerlineX(def: TerrainDef, bendA: number, bendB: number, phaseB: number, v: number) {
  const taper = Math.sin(Math.PI * Math.min(1, Math.max(0, v)));
  return def.cx + (bendA * Math.sin(v * Math.PI * 1.35 + 0.4) + bendB * taper * Math.sin(v * Math.PI * 2.6 + phaseB)) * taper;
}

// Builds one playable hole. A mown corridor follows a meandering centerline
// from tee to cup; outside it the land stays rough, the rectangle's rim rises
// into hills, and a few authored lakes/bunkers sit off the line of play.
export function buildTerrain(def: TerrainDef, seed: number, par: number): HeightField {
  const rand = mulberry32(seed);
  const { cols, rows, d } = def;
  const heights = new Float32Array((cols + 1) * (rows + 1));
  const surfaces: SurfaceKind[] = new Array(heights.length).fill("fairway");

  const tee = { x: def.cx, z: def.cz - d / 2 + 3.2 };
  const cup = { x: def.cx, z: def.cz + d / 2 - 3.2 };
  const padR = 2.4;
  const cupFlatR = def.cupFlatRadius;
  const fairwayHalf = def.fairwayHalf;

  // The centerline passes through both ends, so offsets use fractions of d.
  const bendA = (rand() * 2 - 1) * (0.22 * d);
  const bendB = (rand() * 2 - 1) * (0.13 * d);
  const phaseB = rand() * Math.PI * 2;
  const centerX = (v: number) => centerlineX(def, bendA, bendB, phaseB, v);

  // Three noise octaves: landform, detail, and a micro layer for facet texture.
  const broad = makeNoise(rand, 4, 10);
  const fine = makeNoise(rand, 10, 18);
  const micro = makeNoise(rand, 22, 36);

  // Authored hazards, kept off the corridor so a sane line never crosses them.
  type Hazard = { x: number; z: number; rx: number; rz: number; kind: "water" | "sand" };
  const hazards: Hazard[] = [];
  const addHazard = (kind: "water" | "sand", vCenter: number, side: number, rx: number, rz: number) => {
    const z = def.cz - d / 2 + vCenter * d;
    const x = Math.min(
      def.cx + def.w / 2 - rx - 1.2,
      Math.max(def.cx - def.w / 2 + rx + 1.2, centerX(vCenter) + side * (fairwayHalf + rx + 3.5 + rand() * 2)),
    );
    hazards.push({ x, z, rx, rz, kind });
  };
  const hazardCount = 3 + Math.floor(rand() * 2);
  for (let i = 0; i < hazardCount; i += 1) {
    addHazard(i % 2 === 0 ? "water" : "sand", 0.22 + i * 0.19 + rand() * 0.06, i % 2 === 0 ? 1 : -1, 3 + rand() * 2, 4 + rand() * 3);
  }
  // A sand guard for the green, set beside (never on) the apron.
  addHazard("sand", 0.9, rand() > 0.5 ? 1 : -1, 3 + rand() * 1.5, 2.5 + rand() * 1.5);

  const hazardAt = (x: number, z: number) => {
    let best = 0;
    let kind: Hazard["kind"] | null = null;
    for (const hz of hazards) {
      const e = Math.hypot((x - hz.x) / hz.rx, (z - hz.z) / hz.rz);
      const level = 1 - e;
      if (level > best) {
        best = level;
        kind = hz.kind;
      }
    }
    return { level: best, kind };
  };

  for (let iz = 0; iz <= rows; iz += 1) {
    for (let ix = 0; ix <= cols; ix += 1) {
      const { x, z } = vertexXZ(def, ix, iz);
      const u = ix / cols;
      const v = iz / rows;
      const distEdge = Math.min(ix, cols - ix, iz, rows - iz);
      const rim = smoothstep(0, 3.2, distEdge); // 0 at edge -> 1 inside

      // Distance to the corridor, normalized: <1 inside the mown fairway.
      const offFairway = Math.abs(x - centerX(v)) / fairwayHalf;
      const corridor = smoothstep(0.85, 0.45, offFairway); // 1 on fairway -> 0 in rough

      // Landform: broad hills everywhere, damped on the fairway (gentle rolls
      // the ball can read), plus a slight downhill tilt toward the cup.
      let land = broad(u, v) * 0.75 + fine(u, v) * 0.25;
      let h = land * def.amp * (0.3 + 0.7 * (1 - corridor));
      h += micro(u, v) * 0.14 * def.amp * (1 - corridor * 0.6);
      h += (0.5 - v) * 0.9;
      // Rim hills: the border climbs so stray balls stay in play.
      h += rim * (1 - rim) * 3.2 + (1 - rim) * 2.4;

      // Hazards carve basins (water sinks, sand dips) with a matched rim.
      const { level, kind } = hazardAt(x, z);
      if (level > 0) {
        const basin = kind === "water" ? -1.5 : -0.7;
        h += basin * smoothstep(0, 0.65, level) + 0.35 * Math.max(0, level - 0.65) * (kind === "water" ? 2.2 : 1.4);
      }

      // Ease the land toward flat inside the corridor pads (tee / green).
      const dTee = Math.hypot(x - tee.x, z - tee.z);
      const dCup = Math.hypot(x - cup.x, z - cup.z);
      h *= smoothstep(padR * 0.45, padR, dTee);
      h *= smoothstep(cupFlatR * 0.4, cupFlatR, dCup);

      const index = iz * (cols + 1) + ix;
      heights[index] = h;
      surfaces[index] = surfaceForPlacement(offFairway, rim, level);
    }
  }

  // Blend tee and green areas to a flat pad at their local height (not y=0,
  // which left the tee sunken on later holes).
  const flattenPad = (cx: number, cz: number, radius: number, kind: SurfaceKind) => {
    let sum = 0;
    let count = 0;
    for (let iz = 0; iz <= rows; iz += 1) {
      for (let ix = 0; ix <= cols; ix += 1) {
        const each = vertexXZ(def, ix, iz);
        if (Math.hypot(each.x - cx, each.z - cz) <= radius) {
          sum += heights[iz * (cols + 1) + ix];
          count += 1;
        }
      }
    }
    if (count === 0) return;
    const padH = sum / count;
    for (let iz = 0; iz <= rows; iz += 1) {
      for (let ix = 0; ix <= cols; ix += 1) {
        const each = vertexXZ(def, ix, iz);
        const dist = Math.hypot(each.x - cx, each.z - cz);
        if (dist > radius * 1.5) continue;
        const index = iz * (cols + 1) + ix;
        const t = smoothstep(radius * 0.55, radius * 1.5, dist);
        heights[index] = heights[index] * t + padH * (1 - t);
        if (dist <= radius && surfaces[index] !== "water" && surfaces[index] !== "sand") surfaces[index] = kind;
      }
    }
  };
  flattenPad(tee.x, tee.z, padR * 0.55, "green");
  flattenPad(cup.x, cup.z, cupFlatR * 0.62, "green");

  return { def, cols, rows, heights, surfaces, tee, cup, par, seed };
}

// Bilinear height + surface lookup (the same sampling the physics uses).
export function sampleField(field: HeightField, x: number, z: number) {
  const { def, cols, rows, heights, surfaces } = field;
  const fx = ((x - (def.cx - def.w / 2)) / def.w) * cols;
  const fz = ((z - (def.cz - def.d / 2)) / def.d) * rows;
  const ix = Math.min(cols - 1, Math.max(0, Math.floor(fx)));
  const iz = Math.min(rows - 1, Math.max(0, Math.floor(fz)));
  const tx = Math.min(1, Math.max(0, fx - ix));
  const tz = Math.min(1, Math.max(0, fz - iz));
  const w00 = (cols + 1) * iz + ix;
  const w10 = w00 + 1;
  const w01 = w00 + cols + 1;
  const w11 = w01 + 1;
  const h =
    heights[w00] * (1 - tx) * (1 - tz) +
    heights[w10] * tx * (1 - tz) +
    heights[w01] * (1 - tx) * tz +
    heights[w11] * tx * tz;
  // Nearest-vertex surface is fine for friction banding.
  const nearest =
    heights.length > 0
      ? Math.round(fz) * (cols + 1) + Math.round(fx)
      : 0;
  return { height: h, surface: surfaces[Math.min(surfaces.length - 1, Math.max(0, nearest))] };
}

export function heightAt(field: HeightField, x: number, z: number) {
  return sampleField(field, x, z).height;
}

// Central-difference gradient of the heightfield at (x, z).
export function gradientAt(field: HeightField, x: number, z: number) {
  const e = 0.35;
  const gx = (heightAt(field, x + e, z) - heightAt(field, x - e, z)) / (2 * e);
  const gz = (heightAt(field, x, z + e) - heightAt(field, x, z - e)) / (2 * e);
  return { gx, gz };
}

// Slope magnitude drives friction too: steep faces grip less predictably.
export function slopeAt(field: HeightField, x: number, z: number) {
  const { gx, gz } = gradientAt(field, x, z);
  return Math.hypot(gx, gz);
}

export const FRICTION: Record<SurfaceKind, number> = {
  fairway: 1.0,
  green: 0.82,
  rough: 2.4,
  sand: 3.4,
  water: 0,
};

export function frictionAt(field: HeightField, x: number, z: number) {
  const { surface } = sampleField(field, x, z);
  const slope = slopeAt(field, x, z);
  return FRICTION[surface] * (1 + clamp01(slope - 0.25) * 0.5);
}

export const GRAVITY = 9.8;
export const BALL_R = 0.12;
export const CUP_R = 0.22;
export const SINK_SPEED = 5;

export type Ball = { x: number; z: number; vx: number; vz: number; moving: boolean; sunk: boolean };

export function holeResult(strokes: number, par: number) {
  if (strokes === 1) return { label: "Hole in one", points: 6 };
  const diff = strokes - par;
  if (diff <= -2) return { label: "Eagle", points: 5 };
  if (diff === -1) return { label: "Birdie", points: 4 };
  if (diff === 0) return { label: "Par", points: 3 };
  if (diff === 1) return { label: "Bogey", points: 2 };
  if (diff === 2) return { label: "Double bogey", points: 1 };
  return { label: `+${diff}`, points: 0 };
}

// One physics step: slope gravity + rolling friction + rim-wall bounce + cup capture.
// Returns "splash" when the ball rolls into water (caller resets to last lie).
export function stepBall(
  field: HeightField,
  ball: Ball,
  dt: number,
): "splash" | "sunk" | "rolling" | "rest" {
  if (ball.sunk) return "sunk";
  if (!ball.moving) return "rest";

  const speed = Math.hypot(ball.vx, ball.vz);
  if (speed < 0.02) {
    ball.vx = 0;
    ball.vz = 0;
    ball.moving = false;
    return "rest";
  }

  // Slope gravity accelerates the ball downhill.
  const { gx, gz } = gradientAt(field, ball.x, ball.z);
  ball.vx += -gx * GRAVITY * dt * 0.55;
  ball.vz += -gz * GRAVITY * dt * 0.55;

  // Rolling friction opposes motion (per-surface).
  const friction = frictionAt(field, ball.x, ball.z);
  const drag = Math.max(0, speed - friction * dt);
  const scale = speed > 0 ? drag / speed : 0;
  ball.vx *= scale;
  ball.vz *= scale;

  ball.x += ball.vx * dt;
  ball.z += ball.vz * dt;

  // Play-rectangle walls: bounce off the rim hills.
  const minX = field.def.cx - field.def.w / 2 + BALL_R;
  const maxX = field.def.cx + field.def.w / 2 - BALL_R;
  const minZ = field.def.cz - field.def.d / 2 + BALL_R;
  const maxZ = field.def.cz + field.def.d / 2 - BALL_R;
  if (ball.x < minX) {
    ball.x = minX;
    ball.vx = Math.abs(ball.vx) * 0.55;
  } else if (ball.x > maxX) {
    ball.x = maxX;
    ball.vx = -Math.abs(ball.vx) * 0.55;
  }
  if (ball.z < minZ) {
    ball.z = minZ;
    ball.vz = Math.abs(ball.vz) * 0.55;
  } else if (ball.z > maxZ) {
    ball.z = maxZ;
    ball.vz = -Math.abs(ball.vz) * 0.55;
  }

  const { surface } = sampleField(field, ball.x, ball.z);
  if (surface === "water") return "splash";

  const cupDist = Math.hypot(ball.x - field.cup.x, ball.z - field.cup.z);
  const newSpeed = Math.hypot(ball.vx, ball.vz);
  if (cupDist < CUP_R && newSpeed < SINK_SPEED) {
    ball.x = field.cup.x;
    ball.z = field.cup.z;
    ball.vx = 0;
    ball.vz = 0;
    ball.moving = false;
    ball.sunk = true;
    return "sunk";
  }

  if (newSpeed < 0.08 && friction > 0.5) {
    ball.vx = 0;
    ball.vz = 0;
    ball.moving = false;
    return "rest";
  }
  return "rolling";
}

// The fixed course: six holes, each a seed + par + theme.
// TerrainDefs share layout; seeds differ so every hole is a fresh landscape.
// Play areas roughly tripled (12x26 -> 26x64) with finer grids so the larger
// holes still roll smoothly; amplitude drops as holes grow longer.
export const TERRAINS: TerrainDef[] = [
  {
    id: "meadow-ridge",
    name: "Meadow Ridge",
    tagline: "Gentle hills, kind slopes",
    cx: 0, cz: 8, w: 26, d: 64, cols: 52, rows: 116, amp: 1.0, cupFlatRadius: 3.4, fairwayHalf: 5,
    fairway: "#7dce82", rough: "#4d9e57", sand: "#e8d2b0", water: "#0099ff",
    wall: "#ff9900", ground: "#eef3f8", background: "#ffffff", fog: "#ffffff",
  },
  {
    id: "dune-bowl",
    name: "Dune Bowl",
    tagline: "Sand basins and rollers",
    cx: 0, cz: 8, w: 26, d: 64, cols: 52, rows: 116, amp: 1.4, cupFlatRadius: 3.1, fairwayHalf: 4.8,
    fairway: "#3ec97e", rough: "#2f8f46", sand: "#fbbf24", water: "#06b6d4",
    wall: "#f97316", ground: "#fde68a", background: "#fef3c7", fog: "#fef3c7",
  },
  {
    id: "pine-saddle",
    name: "Pine Saddle",
    tagline: "A saddle you must thread",
    cx: 0, cz: 8, w: 26, d: 64, cols: 52, rows: 116, amp: 1.7, cupFlatRadius: 2.9, fairwayHalf: 4.5,
    fairway: "#22c55e", rough: "#166534", sand: "#d6c48f", water: "#0ea5e9",
    wall: "#78716c", ground: "#dcfce7", background: "#f0fdf4", fog: "#f0fdf4",
  },
  {
    id: "basalt-lake",
    name: "Basalt Lake",
    tagline: "Lava lakes, dark stone",
    cx: 0, cz: 8, w: 26, d: 64, cols: 52, rows: 116, amp: 2.0, cupFlatRadius: 2.7, fairwayHalf: 4.2,
    fairway: "#84cc16", rough: "#4d7c0f", sand: "#a8a29e", water: "#f97316",
    wall: "#292524", ground: "#1c1917", background: "#111827", fog: "#111827",
  },
  {
    id: "aurora-frost",
    name: "Aurora Frost",
    tagline: "Ice lakes, whiteout walls",
    cx: 0, cz: 8, w: 26, d: 64, cols: 52, rows: 116, amp: 2.3, cupFlatRadius: 2.6, fairwayHalf: 4,
    fairway: "#a5d8e6", rough: "#7dd3fc", sand: "#ffffff", water: "#0284c7",
    wall: "#2563eb", ground: "#f0f9ff", background: "#e0f2fe", fog: "#e0f2fe",
  },
  {
    id: "ember-caldera",
    name: "Ember Caldera",
    tagline: "The wildest terrain yet",
    cx: 0, cz: 8, w: 26, d: 64, cols: 52, rows: 116, amp: 2.7, cupFlatRadius: 2.4, fairwayHalf: 3.8,
    fairway: "#4d7c0f", rough: "#3f6212", sand: "#78716c", water: "#dc2626",
    wall: "#facc15", ground: "#292524", background: "#1c1917", fog: "#1c1917",
  },
];

export const HOLE_SEEDS = [101, 202, 303, 404, 505, 606];
export const HOLE_PARS = [4, 4, 5, 5, 5, 6];

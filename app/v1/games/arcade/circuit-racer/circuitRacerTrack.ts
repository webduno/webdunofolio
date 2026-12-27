import { CatmullRomCurve3, Vector3 } from "three";

export const SAMPLES = 120;
export const HALF_WIDTH = 3;
export const LAPS = 3;

// Each layout starts on a straight so the grid and start camera sit behind the line.
const LAYOUTS: { name: string; control: [number, number][] }[] = [
  {
    name: "Classic",
    control: [
      [0, 18],
      [18, 18],
      [28, 10],
      [26, -4],
      [14, -8],
      [8, -18],
      [-6, -20],
      [-20, -14],
      [-26, 0],
      [-18, 12],
    ],
  },
  {
    name: "Speed Oval",
    control: [
      [0, 16],
      [16, 16],
      [26, 8],
      [26, -8],
      [16, -16],
      [0, -16],
      [-16, -16],
      [-26, -8],
      [-26, 8],
      [-16, 16],
    ],
  },
  {
    name: "Hairpin",
    control: [
      [0, 18],
      [14, 18],
      [26, 12],
      [28, -2],
      [20, -14],
      [8, -18],
      [0, -4],
      [-8, -18],
      [-20, -14],
      [-28, -2],
      [-22, 14],
    ],
  },
  {
    name: "Esses",
    control: [
      [2, 18],
      [16, 18],
      [26, 10],
      [18, 2],
      [26, -6],
      [22, -16],
      [6, -18],
      [-10, -18],
      [-24, -14],
      [-26, -2],
      [-18, 6],
      [-26, 14],
      [-16, 18],
    ],
  },
];

export type TrackPoint = {
  x: number;
  z: number;
  heading: number;
  rightX: number;
  rightZ: number;
  len: number;
};

export type RaceTrack = {
  name: string;
  points: TrackPoint[];
  segment: number;
};

function buildTrack(name: string, control: [number, number][]): RaceTrack {
  const curve = new CatmullRomCurve3(
    control.map(([x, z]) => new Vector3(x, 0, z)),
    true,
    "centripetal"
  );

  const samples = curve.getSpacedPoints(SAMPLES).slice(0, SAMPLES);

  const points = samples.map((point, index) => {
    const next = samples[(index + 1) % SAMPLES];
    const dx = next.x - point.x;
    const dz = next.z - point.z;
    const len = Math.hypot(dx, dz) || 1;
    return {
      x: point.x,
      z: point.z,
      heading: Math.atan2(dx, dz),
      rightX: -dz / len,
      rightZ: dx / len,
      len,
    };
  });

  return { name, points, segment: curve.getLength() / SAMPLES };
}

export const TRACKS: RaceTrack[] = LAYOUTS.map(({ name, control }) => buildTrack(name, control));

export function wrap(index: number) {
  return ((index % SAMPLES) + SAMPLES) % SAMPLES;
}

export function nearestIndex(track: RaceTrack, x: number, z: number, around: number, window = 12) {
  let bestIndex = wrap(around);
  let bestDistance = Infinity;
  for (let step = -window; step <= window; step += 1) {
    const index = wrap(around + step);
    const point = track.points[index];
    const distance = (point.x - x) ** 2 + (point.z - z) ** 2;
    if (distance >= bestDistance) continue;
    bestDistance = distance;
    bestIndex = index;
  }
  return { index: bestIndex, distance: Math.sqrt(bestDistance) };
}

export function pointAt(track: RaceTrack, progress: number, offset: number) {
  const base = Math.floor(progress);
  const t = progress - base;
  const a = track.points[wrap(base)];
  const b = track.points[wrap(base + 1)];
  const x = a.x + (b.x - a.x) * t + a.rightX * offset;
  const z = a.z + (b.z - a.z) * t + a.rightZ * offset;
  const turn = Math.atan2(Math.sin(b.heading - a.heading), Math.cos(b.heading - a.heading));
  return { x, z, heading: a.heading + turn * t };
}

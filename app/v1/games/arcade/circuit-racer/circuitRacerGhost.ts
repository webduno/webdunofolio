import { TRACKS } from "./circuitRacerTrack";

// A recorded run ("ghost") that travels in the ?g= URL param: open the link
// and you race the sender's car, replayed in sync with your own countdown —
// fake multiplayer, no server involved.
//
// Encoding (kept tiny so the link stays pasteable in a chat):
// - Samples are taken at GHOST_SAMPLE_HZ while racing: t, x, z, heading,
//   progress. t is implicit (sample i is at i / GHOST_SAMPLE_HZ), because
//   recording is on that fixed grid.
// - Each value is quantized to 0.1 units (0.1 world units / 0.1 rad /
//   0.1 progress points), then stored as a delta from the previous sample.
//   Deltas are tiny (a car moves ~2 world units per sample), so zigzag +
//   varint packs almost every word into a single byte. Heading needs no seam
//   handling: the recorded heading is the car's integrated heading (never
//   normalized while driving), so its per-sample delta stays small even
//   after many laps.
// - Words: [version, trackIndex, timeTenths, place, sampleCount, then
//   dx, dz, dHeading, dProgress per sample].
// - Bytes are written as unpadded base64url, safe anywhere a URL goes.
// A typical 45s race lands around 2-3k characters.

export const GHOST_SAMPLE_HZ = 10;
export const GHOST_MAX_SAMPLES = 900; // 90 seconds at 10 Hz

export type GhostSample = {
  t: number;
  x: number;
  z: number;
  heading: number;
  progress: number;
};

export type GhostData = {
  trackIndex: number;
  time: number;
  place: number;
  samples: GhostSample[];
};

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

function zigzag(value: number) {
  return value >= 0 ? value * 2 : -value * 2 - 1;
}

function unzigzag(value: number) {
  return value % 2 === 0 ? value / 2 : -(value + 1) / 2;
}

function packWords(words: number[]): string {
  const bytes: number[] = [];
  for (const word of words) {
    let value = zigzag(Math.round(word));
    while (value >= 128) {
      bytes.push((value % 128) + 128);
      value = Math.floor(value / 128);
    }
    bytes.push(value);
  }

  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = bytes[i + 1] ?? 0;
    const c = bytes[i + 2] ?? 0;
    out += ALPHABET[a >> 2];
    out += ALPHABET[((a & 3) << 4) | (b >> 4)];
    if (i + 1 < bytes.length) out += ALPHABET[((b & 15) << 2) | (c >> 6)];
    if (i + 2 < bytes.length) out += ALPHABET[c & 63];
  }
  return out;
}

function unpackWords(code: string): number[] | null {
  const bytes: number[] = [];
  let acc = 0;
  let accBits = 0;
  for (const char of code) {
    const value = ALPHABET.indexOf(char);
    if (value < 0) return null;
    acc = (acc << 6) | value;
    accBits += 6;
    if (accBits < 8) continue;
    accBits -= 8;
    bytes.push((acc >> accBits) & 255);
    acc &= accBits === 0 ? 0 : (1 << accBits) - 1;
  }

  const words: number[] = [];
  let value = 0;
  let shift = 1;
  let pending = false;
  for (const byte of bytes) {
    pending = true;
    value += (byte & 127) * shift;
    if (byte < 128) {
      words.push(unzigzag(value));
      value = 0;
      shift = 1;
      pending = false;
    } else {
      shift *= 128;
    }
    if (shift > 2 ** 35) return null;
  }
  if (pending) return null;
  return words;
}

export function encodeGhost(ghost: GhostData): string {
  const samples = ghost.samples.slice(0, GHOST_MAX_SAMPLES);
  const words = [1, ghost.trackIndex, Math.round(ghost.time * 10), ghost.place, samples.length];

  let prevX = 0;
  let prevZ = 0;
  let prevHeading = 0;
  let prevProgress = 0;
  for (const sample of samples) {
    const x = Math.round(sample.x * 10);
    const z = Math.round(sample.z * 10);
    const heading = Math.round(sample.heading * 10);
    const progress = Math.round(sample.progress * 10);
    words.push(x - prevX, z - prevZ, heading - prevHeading, progress - prevProgress);
    prevX = x;
    prevZ = z;
    prevHeading = heading;
    prevProgress = progress;
  }

  return packWords(words);
}

export function decodeGhost(code: string): GhostData | null {
  const words = unpackWords(code.trim());
  if (!words || words.length < 5) return null;

  const [version, trackIndex, timeTenths, place, count] = words;
  if (version !== 1) return null;
  if (trackIndex < 0 || trackIndex >= TRACKS.length) return null;
  if (count < 1 || count > GHOST_MAX_SAMPLES) return null;
  if (words.length < 5 + count * 4) return null;

  const samples: GhostSample[] = [];
  let x = 0;
  let z = 0;
  let headingTenths = 0;
  let progressTenths = 0;
  for (let i = 0; i < count; i += 1) {
    x += words[5 + i * 4];
    z += words[5 + i * 4 + 1];
    headingTenths += words[5 + i * 4 + 2];
    progressTenths += words[5 + i * 4 + 3];
    // Stay near the circuit bounds drivePlayer clamps to; anything wilder
    // means the link was damaged or hand-made garbage.
    if (Math.abs(x) > 600 || Math.abs(z) > 500) return null;
    samples.push({
      t: i / GHOST_SAMPLE_HZ,
      x: x / 10,
      z: z / 10,
      heading: Math.atan2(Math.sin(headingTenths / 10), Math.cos(headingTenths / 10)),
      progress: progressTenths / 10,
    });
  }

  return {
    trackIndex,
    time: Math.max(timeTenths / 10, count / GHOST_SAMPLE_HZ),
    place: Math.min(4, Math.max(1, place)),
    samples,
  };
}

// Interpolated ghost pose at race time t (seconds since GO, matching the
// recording's raceTime). Before the first sample the ghost sits on the grid;
// after the last one it stays parked where the run ended.
export function ghostAt(ghost: GhostData, t: number): GhostSample | null {
  const { samples } = ghost;
  if (samples.length === 0) return null;
  if (t <= 0) return samples[0];

  const position = t * GHOST_SAMPLE_HZ;
  const index = Math.floor(position);
  if (index >= samples.length - 1) return samples[samples.length - 1];

  const a = samples[index];
  const b = samples[index + 1];
  const blend = position - index;
  const headingDelta = Math.atan2(Math.sin(b.heading - a.heading), Math.cos(b.heading - a.heading));
  return {
    t,
    x: a.x + (b.x - a.x) * blend,
    z: a.z + (b.z - a.z) * blend,
    heading: a.heading + headingDelta * blend,
    progress: a.progress + (b.progress - a.progress) * blend,
  };
}

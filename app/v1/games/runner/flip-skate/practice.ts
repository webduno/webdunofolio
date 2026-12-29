// Flip Skate — practice / gesture-profile data model.
//
// A practice run walks the player through labeled throws (ollie, shove-it,
// 180 shove-it, kickflip, heelflip, 360 flip). Each throw is recorded as a
// compact feature summary + a downsampled raw timeline, persisted in the v1
// game record (`save`), and distilled into a per-player gesture profile
// (typical peak/total rotation per axis per pattern). The profile feeds the
// live detection thresholds in FlipSkateGame, and the whole bundle exports
// as JSON so real throw signatures can become shared defaults for players
// who have never calibrated.

export type PracticePatternId =
  | "ollie"
  | "shoveit"
  | "shoveit360"
  | "kickflip"
  | "heelflip"
  | "flip360";

export type PracticePattern = {
  id: PracticePatternId;
  title: string;
  instruction: string;
};

export const PRACTICE_PATTERNS: PracticePattern[] = [
  {
    id: "ollie",
    title: "Ollie",
    instruction: "Flick the phone straight up (pitch), no spin. Catch it flat.",
  },
  {
    id: "shoveit",
    title: "Shove-it (180°)",
    instruction: "Twist the phone half a turn around the vertical axis, then catch flat.",
  },
  {
    id: "shoveit360",
    title: "360 shove-it",
    instruction: "Twist the phone a FULL turn around the vertical axis, then catch flat.",
  },
  {
    id: "kickflip",
    title: "Kickflip",
    instruction: "Flip the phone end-over-end one full turn, screen rolling away from you. Catch flat.",
  },
  {
    id: "heelflip",
    title: "Heelflip",
    instruction: "Flip the phone end-over-end one full turn the other way. Catch flat.",
  },
  {
    id: "flip360",
    title: "360 flip",
    instruction: "Flip + shove together: one full flip AND one full twist in a single throw. Catch flat.",
  },
];

export type PracticeSamplePoint = [
  tMs: number,
  alpha: number | null,
  beta: number | null,
  gamma: number | null,
  ax: number | null,
  ay: number | null,
  az: number | null,
  gx: number | null,
  gy: number | null,
  gz: number | null,
];

export type PracticeSample = {
  id: string;
  pattern: PracticePatternId;
  capturedAt: string;
  durationMs: number;
  // Peak |rotationRate| per axis (deg/s) and signed integrated travel (deg).
  peak: { alpha: number; beta: number; gamma: number };
  travel: { alpha: number; beta: number; gamma: number };
  // Longest continuous free-fall window (ms); 0 = never left the hand.
  freeFallMs: number;
  dominantAxis: "alpha" | "beta" | "gamma";
  dominantSign: 1 | -1;
  thrown: boolean;
  // Downsampled timeline: [tMs, alpha, beta, gamma, ax, ay, az, gx, gy, gz]
  points: PracticeSamplePoint[];
};

export type PatternProfile = {
  samples: number;
  peak: { alpha: number; beta: number; gamma: number };
  travel: { alpha: number; beta: number; gamma: number };
};

export type GestureProfile = {
  version: 1;
  updatedAt: string;
  patterns: Partial<Record<PracticePatternId, PatternProfile>>;
  // Effective live thresholds derived from the profile (see deriveThresholds).
  thresholds: PracticeThresholds;
};

export type PracticeThresholds = {
  gyroFlipMinDegS: number;
  pitchOllieMinDegS: number;
  landedFlipMin: number;
  shoveMin: number;
};

export type PracticeSaveData = {
  profile: GestureProfile | null;
  samples: PracticeSample[];
  // best line-mode score (line mode shares this record with practice data;
  // both writers preserve the other's fields — writeGameRecord patches).
  lineBest?: number;
};

export const DEFAULT_THRESHOLDS: PracticeThresholds = {
  gyroFlipMinDegS: 240,
  pitchOllieMinDegS: 340,
  landedFlipMin: 0.72,
  shoveMin: 0.65,
};

const round2 = (v: number) => Math.round(v * 100) / 100;
const round4 = (v: number) => Math.round(v * 10000) / 10000;

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

/**
 * Distill labeled samples into a profile + live detection thresholds.
 * Deliberately conservative: the profile may only move thresholds within
 * tight clamps around the defaults, so a bad practice run can never make
 * the game stricter or looser than the hand-tuned values by much.
 */
export function buildGestureProfile(samples: PracticeSample[]): GestureProfile {
  const patterns: Partial<Record<PracticePatternId, PatternProfile>> = {};
  for (const pattern of PRACTICE_PATTERNS) {
    const mine = samples.filter((s) => s.pattern === pattern.id);
    if (mine.length === 0) continue;
    patterns[pattern.id] = {
      samples: mine.length,
      peak: {
        alpha: round2(median(mine.map((s) => s.peak.alpha))),
        beta: round2(median(mine.map((s) => s.peak.beta))),
        gamma: round2(median(mine.map((s) => s.peak.gamma))),
      },
      travel: {
        alpha: round2(median(mine.map((s) => s.travel.alpha))),
        beta: round2(median(mine.map((s) => s.travel.beta))),
        gamma: round2(median(mine.map((s) => s.travel.gamma))),
      },
    };
  }
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    patterns,
    thresholds: deriveThresholds(patterns),
  };
}

export function deriveThresholds(
  patterns: Partial<Record<PracticePatternId, PatternProfile>>,
): PracticeThresholds {
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

  // Gyro flip minimum: ~55% of the median flip peak spin, clamped near default.
  const flipPeaks = [patterns.kickflip, patterns.heelflip, patterns.flip360]
    .filter(Boolean)
    .map((p) => Math.max(p!.peak.beta, p!.peak.gamma));
  const gyroFlipMinDegS =
    flipPeaks.length > 0
      ? clamp(median(flipPeaks) * 0.55, 160, 340)
      : DEFAULT_THRESHOLDS.gyroFlipMinDegS;

  // Pitch ollie minimum: ~50% of the median ollie pitch peak.
  const olliePeak = patterns.ollie?.peak.beta ?? 0;
  const pitchOllieMinDegS =
    olliePeak > 0
      ? clamp(olliePeak * 0.5, 240, 460)
      : DEFAULT_THRESHOLDS.pitchOllieMinDegS;

  // Landed-flip minimum: a completed user flip travel, expressed in turns,
  // discounted for measurement noise — clamped so defaults stay defaults.
  const flipTravels = [patterns.kickflip, patterns.heelflip]
    .filter(Boolean)
    .map((p) => Math.max(Math.abs(p!.travel.beta), Math.abs(p!.travel.gamma)));
  const landedFlipMin =
    flipTravels.length > 0
      ? clamp((median(flipTravels) / 360) * 0.8, 0.55, 0.85)
      : DEFAULT_THRESHOLDS.landedFlipMin;

  // Shove-it minimum: median 180 shove travel in half-turns, discounted.
  const shoveTravel = patterns.shoveit ? Math.abs(patterns.shoveit.travel.alpha) : 0;
  const shoveMin =
    shoveTravel > 0
      ? clamp((shoveTravel / 180) * 0.75, 0.45, 0.85)
      : DEFAULT_THRESHOLDS.shoveMin;

  return { gyroFlipMinDegS, pitchOllieMinDegS, landedFlipMin, shoveMin };
}

export function summarizeProfile(profile: GestureProfile | null): string[] {
  if (!profile) return ["No practice profile yet — defaults in use."];
  const lines: string[] = [];
  for (const pattern of PRACTICE_PATTERNS) {
    const p = profile.patterns[pattern.id];
    if (!p) continue;
    lines.push(
      `${pattern.title}: ${p.samples} sample${p.samples === 1 ? "" : "s"} · ` +
        `peak a/b/g ${Math.round(p.peak.alpha)}/${Math.round(p.peak.beta)}/${Math.round(p.peak.gamma)}°/s · ` +
        `travel a/b/g ${Math.round(p.travel.alpha)}/${Math.round(p.travel.beta)}/${Math.round(p.travel.gamma)}°`,
    );
  }
  const t = profile.thresholds;
  lines.push(
    `Thresholds — gyro flip ≥${Math.round(t.gyroFlipMinDegS)}°/s · ollie flick ≥${Math.round(t.pitchOllieMinDegS)}°/s · flip lands ≥${t.landedFlipMin.toFixed(2)} turns · shove ≥${t.shoveMin.toFixed(2)}`,
  );
  return lines;
}

// Bump whenever the capture/integration math changes, so an exported
// dataset always says which build recorded it. "quat1" = quaternion
// integrator active (seam-free travel); earlier exports have no stamp
// and used folding Euler differentiation (flip travel reads ~0).
export const PRACTICE_BUILD_VERSION = "quat1";

export function buildExportJson(
  profile: GestureProfile | null,
  samples: PracticeSample[],
): string {
  return JSON.stringify(
    {
      game: "flip-skate",
      kind: "practice-gesture-data",
      version: 1,
      buildVersion: PRACTICE_BUILD_VERSION,
      exportedAt: new Date().toISOString(),
      profile: profile
        ? { ...profile, thresholds: { ...profile.thresholds } }
        : null,
      defaults: DEFAULT_THRESHOLDS,
      samples: samples.map((s) => ({
        ...s,
        peak: {
          alpha: round2(s.peak.alpha),
          beta: round2(s.peak.beta),
          gamma: round2(s.peak.gamma),
        },
        travel: {
          alpha: round2(s.travel.alpha),
          beta: round2(s.travel.beta),
          gamma: round2(s.travel.gamma),
        },
        points: s.points.map((pt) => pt.map((v) => (typeof v === "number" ? round4(v) : v))),
      })),
    },
    null,
    2,
  );
}

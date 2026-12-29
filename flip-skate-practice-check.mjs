// Replay of the EXACT practice math from practice.ts + recorder integration
// in FlipSkateGame.tsx against synthetic labeled throws. The recorder port
// mirrors feedPracticeMotion/feedPracticeOrientation/pushPracticePoint,
// finishPracticeCapture feature extraction, buildGestureProfile,
// deriveThresholds, and the localStorage round-trip shape.
// Run: node flip-skate-practice-check.mjs
import { readFileSync } from "node:fs";

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// --- constants copied from practice.ts / FlipSkateGame.tsx ---
const PRACTICE_POST_MS = 450;
const PRACTICE_MAX_MS = 6000;
const PRACTICE_POINT_EVERY_MS = 33;
const FREE_FALL_MAX_G = 4.0;
const FREE_FALL_CONFIRM_MS = 40;
const DEFAULT_THRESHOLDS = {
  gyroFlipMinDegS: 240,
  pitchOllieMinDegS: 340,
  landedFlipMin: 0.72,
  shoveMin: 0.65,
};

// --- copied verbatim (logic) from practice.ts ---
const round2 = (v) => Math.round(v * 100) / 100;
const round4 = (v) => Math.round(v * 10000) / 10000;
function median(values) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}
function deriveThresholds(patterns) {
  const clampL = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const flipPeaks = [patterns.kickflip, patterns.heelflip, patterns.flip360]
    .filter(Boolean)
    .map((p) => Math.max(p.peak.beta, p.peak.gamma));
  const gyroFlipMinDegS =
    flipPeaks.length > 0
      ? clampL(median(flipPeaks) * 0.55, 160, 340)
      : DEFAULT_THRESHOLDS.gyroFlipMinDegS;
  const olliePeak = patterns.ollie?.peak.beta ?? 0;
  const pitchOllieMinDegS =
    olliePeak > 0 ? clampL(olliePeak * 0.5, 240, 460) : DEFAULT_THRESHOLDS.pitchOllieMinDegS;
  const flipTravels = [patterns.kickflip, patterns.heelflip]
    .filter(Boolean)
    .map((p) => Math.max(Math.abs(p.travel.beta), Math.abs(p.travel.gamma)));
  const landedFlipMin =
    flipTravels.length > 0
      ? clampL((median(flipTravels) / 360) * 0.8, 0.55, 0.85)
      : DEFAULT_THRESHOLDS.landedFlipMin;
  const shoveTravel = patterns.shoveit ? Math.abs(patterns.shoveit.travel.alpha) : 0;
  const shoveMin =
    shoveTravel > 0
      ? clampL((shoveTravel / 180) * 0.75, 0.45, 0.85)
      : DEFAULT_THRESHOLDS.shoveMin;
  return { gyroFlipMinDegS, pitchOllieMinDegS, landedFlipMin, shoveMin };
}
const PATTERN_IDS = ["ollie", "shoveit", "shoveit360", "kickflip", "heelflip", "flip360"];
function buildGestureProfile(samples) {
  const patterns = {};
  for (const id of PATTERN_IDS) {
    const mine = samples.filter((s) => s.pattern === id);
    if (mine.length === 0) continue;
    patterns[id] = {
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
function buildExportJson(profile, samples) {
  return JSON.stringify(
    {
      game: "flip-skate",
      kind: "practice-gesture-data",
      version: 1,
      exportedAt: new Date().toISOString(),
      profile: profile ? { ...profile } : null,
      defaults: DEFAULT_THRESHOLDS,
      samples: samples.map((s) => ({
        ...s,
        peak: { alpha: round2(s.peak.alpha), beta: round2(s.peak.beta), gamma: round2(s.peak.gamma) },
        travel: { alpha: round2(s.travel.alpha), beta: round2(s.travel.beta), gamma: round2(s.travel.gamma) },
        points: s.points.map((pt) => pt.map((v) => (typeof v === "number" ? round4(v) : v))),
      })),
    },
    null,
    2,
  );
}

// --- recorder port (mirrors FlipSkateGame.tsx practiceRef logic) ---
let nowMs = 60000;
const p = {
  active: false, pattern: null, startedAt: 0, quietSince: 0, moved: false, ended: false,
  points: [], lastPointAt: 0,
  peak: { alpha: 0, beta: 0, gamma: 0 },
  travel: { alpha: 0, beta: 0, gamma: 0 },
  lastRates: null, lastAt: 0, freeFallStart: 0, freeFallMaxMs: 0,
  latest: { alpha: null, beta: null, gamma: null, ax: null, ay: null, az: null },
};
const samples = [];
function startCapture(patternId) {
  const now = nowMs;
  p.active = true; p.pattern = patternId; p.startedAt = now; p.quietSince = now;
  p.moved = false; p.ended = false; p.points = []; p.lastPointAt = 0;
  p.peak = { alpha: 0, beta: 0, gamma: 0 };
  p.travel = { alpha: 0, beta: 0, gamma: 0 };
  p.lastRates = null; p.lastAt = now; p.freeFallStart = 0; p.freeFallMaxMs = 0;
}
function finishCapture() {
  if (!p.active || p.ended || !p.pattern) return;
  p.ended = true; p.active = false;
  if (!p.moved || p.points.length < 3) return;
  const entries = [["alpha", p.peak.alpha], ["beta", p.peak.beta], ["gamma", p.peak.gamma]];
  const dominant = entries.reduce((best, cur) => (cur[1] > best[1] ? cur : best));
  const sample = {
    id: `${p.pattern}-${nowMs}`,
    pattern: p.pattern,
    capturedAt: new Date(nowMs).toISOString(),
    durationMs: Math.round(nowMs - p.startedAt),
    peak: { ...p.peak },
    travel: { ...p.travel },
    freeFallMs: Math.round(p.freeFallMaxMs),
    dominantAxis: dominant[0],
    dominantSign: p.travel[dominant[0]] >= 0 ? 1 : -1,
    thrown: p.freeFallMaxMs >= FREE_FALL_CONFIRM_MS,
    points: p.points,
  };
  samples.push(sample);
}
function pushPoint(now) {
  if (p.points.length > 0 && now - p.lastPointAt < PRACTICE_POINT_EVERY_MS) return;
  p.lastPointAt = now;
  p.points.push([
    Math.round(now - p.startedAt),
    p.latest.alpha, p.latest.beta, p.latest.gamma,
    p.latest.ax, p.latest.ay, p.latest.az,
    p.lastRates?.alpha ?? null, p.lastRates?.beta ?? null, p.lastRates?.gamma ?? null,
  ]);
}
function feedMotion(ev) {
  if (!p.active || p.ended) return;
  const now = nowMs;
  const rr = ev.rotationRate, acc = ev.accelerationIncludingGravity;
  if (acc) { p.latest.ax = acc.x ?? null; p.latest.ay = acc.y ?? null; p.latest.az = acc.z ?? null; }
  if (rr && rr.alpha != null && rr.beta != null && rr.gamma != null) {
    const dtMs = p.lastAt ? now - p.lastAt : 0;
    const dt = clamp(dtMs / 1000, 0, 0.1);
    if (dt > 0 && p.lastRates) {
      p.travel.alpha += ((rr.alpha + p.lastRates.alpha) / 2) * dt;
      p.travel.beta += ((rr.beta + p.lastRates.beta) / 2) * dt;
      p.travel.gamma += ((rr.gamma + p.lastRates.gamma) / 2) * dt;
    }
    p.lastRates = { alpha: rr.alpha, beta: rr.beta, gamma: rr.gamma };
    p.peak.alpha = Math.max(p.peak.alpha, Math.abs(rr.alpha));
    p.peak.beta = Math.max(p.peak.beta, Math.abs(rr.beta));
    p.peak.gamma = Math.max(p.peak.gamma, Math.abs(rr.gamma));
    const spin = Math.max(Math.abs(rr.alpha), Math.abs(rr.beta), Math.abs(rr.gamma));
    if (spin >= 120) { p.moved = true; p.quietSince = now; }
  }
  if (acc && acc.x != null && acc.y != null && acc.z != null) {
    const g = Math.sqrt(acc.x * acc.x + acc.y * acc.y + acc.z * acc.z);
    if (g < FREE_FALL_MAX_G) {
      if (p.freeFallStart === 0) p.freeFallStart = now;
      p.freeFallMaxMs = Math.max(p.freeFallMaxMs, now - p.freeFallStart);
    } else p.freeFallStart = 0;
  }
  p.lastAt = now;
  pushPoint(now);
  if (p.moved && now - p.quietSince >= PRACTICE_POST_MS) finishCapture();
  else if (now - p.startedAt >= PRACTICE_MAX_MS) finishCapture();
}

const HELD = [0, 0, 9.8];
const FREE = [0.3, -0.4, 0.5];
function stream(segments) {
  for (const seg of segments) {
    const steps = Math.round(seg.ms / 16.7);
    for (let i = 0; i < steps; i++) {
      nowMs += 16.7;
      feedMotion({
        accelerationIncludingGravity: { x: seg.acc[0], y: seg.acc[1], z: seg.acc[2] },
        rotationRate: { alpha: seg.rate.alpha || 0, beta: seg.rate.beta || 0, gamma: seg.rate.gamma || 0 },
      });
    }
  }
}

let failures = 0;
function check(name, cond, detail) {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!cond) failures++;
}

// Guided suite: one throw per pattern, each followed by quiet padding so
// auto-end fires. Beta-dominant flip throws (your real style).
function recordThrow(patternId, segments) {
  startCapture(patternId);
  stream([...segments, { ms: 700, acc: HELD, rate: {} }]);
}

recordThrow("ollie", [{ ms: 250, acc: HELD, rate: { beta: -620 } }]);
recordThrow("shoveit", [{ ms: 450, acc: FREE, rate: { alpha: 420 } }]);
recordThrow("shoveit360", [{ ms: 800, acc: FREE, rate: { alpha: 460 } }]);
recordThrow("kickflip", [{ ms: 600, acc: FREE, rate: { beta: -650 } }]);
recordThrow("heelflip", [{ ms: 600, acc: FREE, rate: { beta: 650 } }]);
recordThrow("flip360", [{ ms: 700, acc: FREE, rate: { beta: -600, alpha: 420 } }]);

check("all 6 guided patterns captured", samples.length === 6, `samples=${samples.length}`);
check("ollie sample is beta-dominant, not thrown",
  samples[0]?.dominantAxis === "beta" && samples[0]?.thrown === false,
  JSON.stringify(samples[0] && { peak: samples[0].peak, thrown: samples[0].thrown }));
check("shoveit samples are alpha-dominant + thrown",
  samples[1]?.dominantAxis === "alpha" && samples[1]?.thrown === true &&
  samples[2]?.dominantAxis === "alpha" && samples[2]?.thrown === true);
check("kickflip/heelflip beta peaks ~650, opposite signs",
  Math.abs(samples[3].peak.beta - 650) < 1 && samples[3].dominantSign === -1 &&
  Math.abs(samples[4].peak.beta - 650) < 1 && samples[4].dominantSign === 1);
check("kickflip travel ~ -390deg (full turn)",
  Math.abs(samples[3].travel.beta) > 330 && Math.abs(samples[3].travel.beta) < 450,
  `travel.beta=${samples[3].travel.beta.toFixed(0)}`);
check("360 flip has both beta and alpha travel",
  Math.abs(samples[5].travel.beta) > 300 && Math.abs(samples[5].travel.alpha) > 250,
  `beta=${samples[5].travel.beta.toFixed(0)} alpha=${samples[5].travel.alpha.toFixed(0)}`);
check("timeline points recorded at ~30Hz", samples[3].points.length > 20,
  `kickflip points=${samples[3].points.length}`);

const profile = buildGestureProfile(samples);
const t = profile.thresholds;
console.log("  profile thresholds:", JSON.stringify(t));
check("profile has all 6 patterns", PATTERN_IDS.every((id) => profile.patterns[id]), "");
check("gyroFlipMin derived ~0.55*650=357 -> clamped 340",
  t.gyroFlipMinDegS === 340, `got ${t.gyroFlipMinDegS}`);
check("pitchOllieMin derived ~0.5*620=310",
  Math.abs(t.pitchOllieMinDegS - 310) < 1, `got ${t.pitchOllieMinDegS}`);
check("landedFlipMin within clamp [0.55,0.85]",
  t.landedFlipMin >= 0.55 && t.landedFlipMin <= 0.85, `got ${t.landedFlipMin.toFixed(2)}`);
check("shoveMin within clamp [0.45,0.85]",
  t.shoveMin >= 0.45 && t.shoveMin <= 0.85, `got ${t.shoveMin.toFixed(2)}`);

// Defaults safety: a wimpy practice run must never exceed clamp ceilings.
const wimpy = [
  { pattern: "kickflip", peak: { alpha: 10, beta: 200, gamma: 10 }, travel: { alpha: 0, beta: -200, gamma: 0 } },
  { pattern: "ollie", peak: { alpha: 0, beta: 300, gamma: 0 }, travel: { alpha: 0, beta: -80, gamma: 0 } },
];
const wt = buildGestureProfile(wimpy).thresholds;
check("wimpy profile clamps stay sane (never stricter than defaults by much)",
  wt.gyroFlipMinDegS >= 160 && wt.gyroFlipMinDegS <= 340 &&
  wt.pitchOllieMinDegS >= 240 && wt.pitchOllieMinDegS <= 460 &&
  wt.landedFlipMin >= 0.55 && wt.landedFlipMin <= 0.85,
  JSON.stringify(wt));

// localStorage round-trip shape (v1 record: {best, progress, save, updatedAt})
const stored = JSON.stringify({ best: 1234, progress: 1234, save: { profile, samples }, updatedAt: Date.now() });
const parsed = JSON.parse(stored);
check("storage round-trip preserves profile + samples",
  parsed.save.profile.thresholds.gyroFlipMinDegS === t.gyroFlipMinDegS &&
  parsed.save.samples.length === 6 && parsed.best === 1234);

// Export JSON: parseable, self-describing, contains profile + samples + defaults.
const json = buildExportJson(profile, samples);
const exp = JSON.parse(json);
check("export JSON parses with profile, samples, defaults",
  exp.game === "flip-skate" && exp.kind === "practice-gesture-data" &&
  exp.profile.version === 1 && exp.samples.length === 6 &&
  exp.defaults.gyroFlipMinDegS === 240 && exp.samples[3].pattern === "kickflip",
  `bytes=${json.length}`);

// Static guard: the real game file must contain the practice guards + hooks.
const src = readFileSync("app/v1/games/runner/flip-skate/FlipSkateGame.tsx", "utf8").replace(/\r\n/g, "\n");
check("game wires practice guards (record-only early returns)",
  src.includes("if (practiceRef.current.active) {\n      feedPracticeMotion(ev);") &&
  src.includes("if (practiceRef.current.active) {\n      feedPracticeOrientation"),
  "");
check("game uses profile thresholds in detection (5 sites)",
  (src.match(/thresholdsRef\.current\./g) || []).length >= 5,
  `sites=${(src.match(/thresholdsRef\.current\./g) || []).length}`);
check("game persists via v1 record save",
  src.includes("writeGameRecord<PracticeSaveData>(GAME_ID, { save })") &&
  src.includes("readGameRecord<PracticeSaveData>(GAME_ID)"), "");
check("export button + download flow present",
  src.includes("exportPracticeJson") && src.includes("flip-skate-practice.json") &&
  src.includes("buildExportJson("), "");
check("practice UI copy includes guided prompts + export",
  src.includes("Record {pattern.title}") && src.includes("Export JSON") &&
  src.includes("Practice + record my throws"), "");

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

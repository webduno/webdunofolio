// Replay of the FIXED practice recorder against the failure modes that
// produced the "0x Ollie · 0x Kickflip" report:
//   (a) phone delivers devicemotion with NO rotationRate (gyro absent),
//       orientation-only throws -> euler features must carry the sample.
//   (b) accel-only free-fall throw, no gyro, no orientation swing
//       -> free-fall must mark moved and save.
//   (c) totally still recording -> still correctly discarded.
//   (d) gyro path still works (regression).
// Port mirrors feedPracticeMotion/feedPracticeOrientation/
// finishPracticeCapture from FlipSkateGame.tsx AFTER the fix.
// Run: node flip-skate-practice-nogyro-check.mjs
import { readFileSync } from "node:fs";

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const angNorm180 = (a) => ((a + 540) % 360) - 180;
const angDelta = (fromDeg, toDeg) => angNorm180(toDeg - fromDeg);

const FREE_FALL_MAX_G = 4.0;
const FREE_FALL_CONFIRM_MS = 40;
const PRACTICE_POST_MS = 450;
const PRACTICE_MAX_MS = 6000;
const PRACTICE_POINT_EVERY_MS = 33;

let nowMs = 120000;
const p = {
  active: false, pattern: null, startedAt: 0, quietSince: 0, moved: false, ended: false,
  points: [], lastPointAt: 0,
  peak: { alpha: 0, beta: 0, gamma: 0 },
  travel: { alpha: 0, beta: 0, gamma: 0 },
  lastRates: null, lastAt: 0, freeFallStart: 0, freeFallMaxMs: 0,
  eulerPeak: { alpha: 0, beta: 0, gamma: 0 },
  eulerTravel: { alpha: 0, beta: 0, gamma: 0 },
  lastEuler: null, lastEulerAt: 0,
  latest: { alpha: null, beta: null, gamma: null, ax: null, ay: null, az: null },
  livePubAt: 0,
};
const samples = [];

function startCapture(patternId) {
  const now = nowMs;
  p.active = true; p.pattern = patternId; p.startedAt = now; p.quietSince = now;
  p.moved = false; p.ended = false; p.points = []; p.lastPointAt = 0;
  p.peak = { alpha: 0, beta: 0, gamma: 0 };
  p.travel = { alpha: 0, beta: 0, gamma: 0 };
  p.lastRates = null; p.lastAt = now; p.freeFallStart = 0; p.freeFallMaxMs = 0;
  p.eulerPeak = { alpha: 0, beta: 0, gamma: 0 };
  p.eulerTravel = { alpha: 0, beta: 0, gamma: 0 };
  p.lastEuler = null; p.lastEulerAt = now;
}

function finishCapture() {
  if (!p.active || p.ended || !p.pattern) return;
  p.ended = true; p.active = false;
  const eulerActive = p.eulerPeak.alpha > 0 || p.eulerPeak.beta > 0 || p.eulerPeak.gamma > 0;
  const anyMotion = p.moved || p.freeFallMaxMs >= FREE_FALL_CONFIRM_MS || eulerActive;
  if (!anyMotion || p.points.length < 2) return;
  const gyroPeakMax = Math.max(p.peak.alpha, p.peak.beta, p.peak.gamma);
  if (gyroPeakMax === 0 && eulerActive) {
    p.peak = { ...p.eulerPeak };
    p.travel = { ...p.eulerTravel };
  }
  const entries = [["alpha", p.peak.alpha], ["beta", p.peak.beta], ["gamma", p.peak.gamma]];
  const dominant = entries.reduce((best, cur) => (cur[1] > best[1] ? cur : best));
  samples.push({
    pattern: p.pattern,
    peak: { ...p.peak },
    travel: { ...p.travel },
    dominantAxis: dominant[0],
    thrown: p.freeFallMaxMs >= FREE_FALL_CONFIRM_MS,
    points: p.points,
  });
}

function pushPoint(now) {
  if (p.points.length > 0 && now - p.lastPointAt < PRACTICE_POINT_EVERY_MS) return;
  p.lastPointAt = now;
  p.points.push([Math.round(now - p.startedAt), p.latest.alpha, p.latest.beta, p.latest.gamma,
    p.latest.ax, p.latest.ay, p.latest.az,
    p.lastRates?.alpha ?? null, p.lastRates?.beta ?? null, p.lastRates?.gamma ?? null]);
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
      p.moved = true; p.quietSince = now;
      if (p.freeFallStart === 0) p.freeFallStart = now;
      p.freeFallMaxMs = Math.max(p.freeFallMaxMs, now - p.freeFallStart);
    } else p.freeFallStart = 0;
    if (Math.abs(g - 9.81) >= 8) { p.moved = true; p.quietSince = now; }
  }
  p.lastAt = now;
  pushPoint(now);
  if (p.moved && now - p.quietSince >= PRACTICE_POST_MS) finishCapture();
  else if (now - p.startedAt >= PRACTICE_MAX_MS) finishCapture();
}

function feedOrientation(yaw, pitch, roll) {
  if (!p.active || p.ended) return;
  if (yaw != null) p.latest.alpha = yaw;
  if (pitch != null) p.latest.beta = pitch;
  if (roll != null) p.latest.gamma = roll;
  const now = nowMs;
  if (yaw != null && pitch != null && roll != null) {
    if (p.lastEuler && p.lastEulerAt) {
      const dt = clamp((now - p.lastEulerAt) / 1000, 0.001, 0.1);
      const dA = angDelta(p.lastEuler.alpha, yaw);
      const dB = angDelta(p.lastEuler.beta, pitch);
      const dG = angDelta(p.lastEuler.gamma, roll);
      const vA = dA / dt, vB = dB / dt, vG = dG / dt;
      p.eulerPeak.alpha = Math.max(p.eulerPeak.alpha, Math.abs(vA));
      p.eulerPeak.beta = Math.max(p.eulerPeak.beta, Math.abs(vB));
      p.eulerPeak.gamma = Math.max(p.eulerPeak.gamma, Math.abs(vG));
      p.eulerTravel.alpha += dA; p.eulerTravel.beta += dB; p.eulerTravel.gamma += dG;
      if (Math.max(Math.abs(vA), Math.abs(vB), Math.abs(vG)) >= 60) { p.moved = true; p.quietSince = now; }
    }
    p.lastEuler = { alpha: yaw, beta: pitch, gamma: roll };
    p.lastEulerAt = now;
  }
  // orientation-only auto-end tail (mirrors the real fix)
  pushPoint(now);
  if (p.moved && now - p.quietSince >= PRACTICE_POST_MS) finishCapture();
  else if (now - p.startedAt >= PRACTICE_MAX_MS) finishCapture();
}

let failures = 0;
function check(name, cond, detail) {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!cond) failures++;
}

const HELD = [0, 0, 9.8];
const FREE = [0.3, -0.4, 0.5];

// (a) NO GYRO: devicemotion carries accel only (rotationRate null);
// orientation streams a pitch flip (beta sweeps a full turn in 600ms).
function caseA() {
  startCapture("kickflip");
  let beta = 0;
  for (let i = 0; i < 90; i++) {
    nowMs += 16.7;
    feedMotion({ accelerationIncludingGravity: { x: FREE[0], y: FREE[1], z: FREE[2] }, rotationRate: null });
    beta = angNorm180(beta + (360 / 36)); // 10deg per 16.7ms tick during flip
    feedOrientation(0, beta, 0);
  }
  // quiet padding in hand
  for (let i = 0; i < 45; i++) {
    nowMs += 16.7;
    feedMotion({ accelerationIncludingGravity: { x: HELD[0], y: HELD[1], z: HELD[2] }, rotationRate: null });
    feedOrientation(0, 0, 0);
  }
  return samples[samples.length - 1];
}

// (b) ACCEL-ONLY free fall, orientation flat the whole time.
function caseB() {
  const before = samples.length;
  startCapture("ollie");
  for (let i = 0; i < 25; i++) {
    nowMs += 16.7;
    feedMotion({ accelerationIncludingGravity: { x: FREE[0], y: FREE[1], z: FREE[2] }, rotationRate: null });
  }
  for (let i = 0; i < 45; i++) {
    nowMs += 16.7;
    feedMotion({ accelerationIncludingGravity: { x: HELD[0], y: HELD[1], z: HELD[2] }, rotationRate: null });
  }
  return samples.length > before ? samples[samples.length - 1] : null;
}

// (c) TOTALLY STILL: must be discarded.
function caseC() {
  const before = samples.length;
  startCapture("kickflip");
  for (let i = 0; i < 90; i++) {
    nowMs += 16.7;
    feedMotion({ accelerationIncludingGravity: { x: HELD[0], y: HELD[1], z: HELD[2] }, rotationRate: null });
    feedOrientation(0, 0.5, 0.3);
  }
  // force time-out path
  nowMs += PRACTICE_MAX_MS + 100;
  feedMotion({ accelerationIncludingGravity: { x: HELD[0], y: HELD[1], z: HELD[2] }, rotationRate: null });
  return samples.length === before;
}

// (d) GYRO regression: normal gyro flip still saves with gyro peaks.
function caseD() {
  startCapture("heelflip");
  for (let i = 0; i < 36; i++) {
    nowMs += 16.7;
    feedMotion({ accelerationIncludingGravity: { x: FREE[0], y: FREE[1], z: FREE[2] },
      rotationRate: { alpha: 0, beta: 650, gamma: 0 } });
  }
  for (let i = 0; i < 45; i++) {
    nowMs += 16.7;
    feedMotion({ accelerationIncludingGravity: { x: HELD[0], y: HELD[1], z: HELD[2] },
      rotationRate: { alpha: 0, beta: 0, gamma: 0 } });
  }
  return samples[samples.length - 1];
}

const a = caseA();
check("(a) no-gyro orientation flip SAVES", !!a && a.pattern === "kickflip",
  a ? `peak.beta=${a.peak.beta.toFixed(0)} travel.beta=${a.travel.beta.toFixed(0)} thrown=${a.thrown}` : "no sample");
check("(a) euler fallback produced real features",
  !!a && a.peak.beta > 200 && Math.abs(a.travel.beta) > 200,
  a ? `peak=${JSON.stringify(a.peak)}` : "");

const b = caseB();
check("(b) accel-only free-fall SAVES as thrown ollie",
  !!b && b.pattern === "ollie" && b.thrown === true,
  b ? `thrown=${b.thrown}` : "no sample");

const cStill = caseC();
check("(c) totally still recording is discarded", cStill === true);

const d = caseD();
check("(d) gyro flip still saves with gyro peak 650",
  !!d && d.pattern === "heelflip" && Math.abs(d.peak.beta - 650) < 1,
  d ? `peak.beta=${d.peak.beta}` : "no sample");

// Static guards on the real fix.
const src = readFileSync("app/v1/games/runner/flip-skate/FlipSkateGame.tsx", "utf8").replace(/\r\n/g, "\n");
check("free-fall marks moved (fix present)",
  src.includes("Free-fall alone proves a throw happened"), "");
check("orientation fallback features present",
  src.includes("eulerPeak") && src.includes("orientation-derived features"), "");
check("calibration-complete reads practiceStepRef + auto-arms recorder",
  src.includes("const step = practiceStepRef.current") &&
  src.includes("practiceArmPendingRef.current = true") &&
  src.includes("startPracticeCapture(PRACTICE_PATTERNS[step])"), "");
check("live sensor meter wired",
  src.includes("Sensor heard") && src.includes("setPracticeLivePeak"), "");

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

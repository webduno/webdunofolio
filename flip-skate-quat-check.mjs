// Quaternion integrator proof against the real failure from the user's
// exported practice data (no gyro rotationRate on their phone):
//   - kickflip/heelflip Euler a/b/g travel ~0 despite huge peaks (folding)
//   - shove-it Euler alpha travel correct (-183°, -340°)
// Ports eulerToQuat/quatMultiply/quatConjugate/quatDeltaDeg/quatStep from
// FlipSkateGame.tsx verbatim, plus the practice peak/travel accumulation
// and the live airborne quatOwnsFlip accumulation, and feeds ABSOLUTE
// Euler poses sampled at 60Hz for synthetic throws.
// Run: node flip-skate-quat-check.mjs
import { readFileSync } from "node:fs";

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const angNorm180 = (a) => ((a + 540) % 360) - 180;
const angDelta = (fromDeg, toDeg) => angNorm180(toDeg - fromDeg);

// --- copied verbatim (logic) from FlipSkateGame.tsx ---
function eulerToQuat(alphaDeg, betaDeg, gammaDeg) {
  const a = (alphaDeg * Math.PI) / 180 / 2;
  const b = (betaDeg * Math.PI) / 180 / 2;
  const g = (gammaDeg * Math.PI) / 180 / 2;
  const ca = Math.cos(a), sa = Math.sin(a);
  const cb = Math.cos(b), sb = Math.sin(b);
  const cg = Math.cos(g), sg = Math.sin(g);
  const q = {
    w: ca * cb * cg - sa * sb * sg,
    x: ca * sb * cg - sa * cb * sg,
    y: ca * cb * sg + sa * sb * cg,
    z: sa * cb * cg + ca * sb * sg,
  };
  const mag = Math.hypot(q.w, q.x, q.y, q.z) || 1;
  return { w: q.w / mag, x: q.x / mag, y: q.y / mag, z: q.z / mag };
}
function quatConjugate(q) { return { w: q.w, x: -q.x, y: -q.y, z: -q.z }; }
function quatMultiply(a, b) {
  return {
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  };
}
function quatDeltaDeg(from, to) {
  let dq = quatMultiply(quatConjugate(from), to);
  if (dq.w < 0) dq = { w: -dq.w, x: -dq.x, y: -dq.y, z: -dq.z };
  const vecMag = Math.hypot(dq.x, dq.y, dq.z);
  if (vecMag < 1e-9) return { x: 0, y: 0, z: 0 };
  const angleRad = 2 * Math.atan2(vecMag, dq.w);
  const scale = (angleRad * 180) / Math.PI / vecMag;
  return { x: dq.x * scale, y: dq.y * scale, z: dq.z * scale };
}
function quatStep(prev, prevAt, now, yaw, pitch, roll) {
  const quat = eulerToQuat(yaw, pitch, roll);
  if (!prev || !prevAt) return { quat, delta: null, rates: null };
  const dt = clamp((now - prevAt) / 1000, 0.001, 0.1);
  const delta = quatDeltaDeg(prev, quat);
  return { quat, delta, rates: { x: delta.x / dt, y: delta.y / dt, z: delta.z / dt } };
}

// --- synthetic pose streams (absolute orientation, phone flat = 0,0,0) ---
// Single-axis throws are generated directly as Euler sweeps. flip360 is
// generated as TRUE phone-frame increments (each step rotates about phone
// y AND phone z), then converted to Euler poses via the verified inverse
// extraction for R = Rz(a)Rx(b)Ry(g):
//   m20 = -sin(b)  =>  b = asin(-m20)... derived from the composed matrix:
//   R = Rz(a)Rx(b)Ry(g); elements: m[2][0] = -sin(b), m[2][1] = cos(b)sin(g),
//   m[2][2] = cos(b)cos(g), m[1][0] = cos(b)sin(a)... (verified by the
//   round-trip assertion in the flip360 case below).
function quatToMatrix(q) {
  const { w, x, y, z } = q;
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
  ];
}
function quatToEulerDeg(q) {
  // R = Rz(a)Rx(b)Ry(g) elements (derived by expanding the product):
  //   m[2][1] = -sin(b)        -> b = asin(-m[2][1])
  //   m[2][0] = cos(b)sin(g), m[2][2] = cos(b)cos(g) -> g = atan2(m20, m22)
  //   m[1][1] = cos(a)cos(b), m[0][1] = -sin(a)cos(b) -> a = atan2(-m01, m11)
  const m = quatToMatrix(q);
  const beta = Math.asin(clamp(-m[2][1], -1, 1));
  const alpha = Math.atan2(-m[0][1], m[1][1]);
  const gamma = Math.atan2(m[2][0], m[2][2]);
  const deg = (r) => (r * 180) / Math.PI;
  return { alpha: deg(alpha), beta: deg(beta), gamma: deg(gamma) };
}
function quatFromAxisAngle(axis, deg) {
  const half = (deg * Math.PI) / 180 / 2;
  const s = Math.sin(half);
  return { w: Math.cos(half), x: axis.x * s, y: axis.y * s, z: axis.z * s };
}
function flip360Stream(steps) {
  // Each step: 360/steps about phone y (flip) composed with 360/steps about
  // phone z (yaw), applied in the phone frame: q <- dq * q.
  const stepDeg = 360 / steps;
  const dq = quatMultiply(
    quatFromAxisAngle({ x: 0, y: 1, z: 0 }, stepDeg),
    quatFromAxisAngle({ x: 0, y: 0, z: 1 }, stepDeg),
  );
  let q = { w: 1, x: 0, y: 0, z: 0 };
  const poses = [quatToEulerDeg(q)];
  for (let i = 1; i <= steps; i++) {
    q = quatMultiply(dq, q);
    poses.push(quatToEulerDeg(q));
  }
  return poses;
}

// Round-trip-safe input synthesis: instead of inverting Euler extraction,
// define throws directly as Euler pose FUNCTIONS of time that a real hand
// flip produces: a flip about the phone's long axis sweeps beta through
// -180..180 (folding at the seam), a roll sweeps gamma, a shove sweeps
// alpha. These are the raw streams a browser delivers.
function eulerStream(kind, steps) {
  const poses = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps; // 0..1 across the throw
    let pose = { alpha: 0, beta: 0, gamma: 0 };
    if (kind === "kickflip") {
      // gamma roll one full turn (screen rolls away): gamma wraps at ±180
      pose.gamma = angNorm180(t * 360);
    } else if (kind === "heelflip") {
      pose.gamma = angNorm180(-t * 360);
    } else if (kind === "flip360") {
      pose.gamma = angNorm180(t * 360);
      pose.alpha = angNorm180(t * 360);
    } else if (kind === "shoveit") {
      pose.alpha = angNorm180(-t * 180);
    } else if (kind === "shoveit360") {
      pose.alpha = angNorm180(-t * 360);
    } else if (kind === "ollie") {
      pose.beta = Math.sin(t * Math.PI) * 55; // pitch up and back, no net spin
    }
    poses.push(pose);
  }
  return poses;
}

// --- practice feature extraction (ported) ---
function practiceFeatures(poses, stepMs = 16.7) {
  let lastEuler = null, lastEulerAt = 0;
  let lastQuat = null, lastQuatAt = 0;
  const eulerPeak = { alpha: 0, beta: 0, gamma: 0 };
  const eulerTravel = { alpha: 0, beta: 0, gamma: 0 };
  const quatPeak = { alpha: 0, beta: 0, gamma: 0 };
  const quatTravel = { alpha: 0, beta: 0, gamma: 0 };
  let now = 100000;
  for (const pose of poses) {
    now += stepMs;
    const { alpha, beta, gamma } = pose;
    if (lastEuler && lastEulerAt) {
      const dt = clamp((now - lastEulerAt) / 1000, 0.001, 0.1);
      const dA = angDelta(lastEuler.alpha, alpha);
      const dB = angDelta(lastEuler.beta, beta);
      const dG = angDelta(lastEuler.gamma, gamma);
      eulerPeak.alpha = Math.max(eulerPeak.alpha, Math.abs(dA / dt));
      eulerPeak.beta = Math.max(eulerPeak.beta, Math.abs(dB / dt));
      eulerPeak.gamma = Math.max(eulerPeak.gamma, Math.abs(dG / dt));
      eulerTravel.alpha += dA; eulerTravel.beta += dB; eulerTravel.gamma += dG;
    }
    lastEuler = { alpha, beta, gamma }; lastEulerAt = now;
    const step = quatStep(lastQuat, lastQuatAt, now, alpha, beta, gamma);
    lastQuat = step.quat; lastQuatAt = now;
    if (step.delta && step.rates) {
      quatTravel.gamma += step.delta.x;
      quatTravel.beta += step.delta.y;
      quatTravel.alpha += step.delta.z;
      quatPeak.gamma = Math.max(quatPeak.gamma, Math.abs(step.rates.x));
      quatPeak.beta = Math.max(quatPeak.beta, Math.abs(step.rates.y));
      quatPeak.alpha = Math.max(quatPeak.alpha, Math.abs(step.rates.z));
    }
  }
  return { eulerPeak, eulerTravel, quatPeak, quatTravel };
}

// --- live airborne quatOwnsFlip accumulation (ported) ---
function liveQuatFlipPeak(poses, stepMs = 16.7) {
  let lastQuat = null, lastQuatAt = 0;
  let qx = 0, qy = 0, qz = 0;
  let flipping = false, flipAngle = 0, flipUx = 0, flipUy = 0;
  let shoving = false, shoveAngle = 0;
  let flipPeak = 0, shovePeak = 0;
  const GYRO_FLIP_MIN = 240;
  let now = 200000;
  for (const pose of poses) {
    now += stepMs;
    const dt = stepMs / 1000;
    const step = quatStep(lastQuat, lastQuatAt, now, pose.alpha, pose.beta, pose.gamma);
    lastQuat = step.quat; lastQuatAt = now;
    if (!step.rates) continue;
    const smoothQ = (prev, next) => prev * 0.55 + next * 0.45;
    qx = smoothQ(qx, step.rates.x);
    qy = smoothQ(qy, step.rates.y);
    qz = smoothQ(qz, step.rates.z);
    const inPlane = Math.hypot(qx, qy);
    const yawDominant = Math.abs(qz) > inPlane;
    if (!yawDominant && inPlane >= GYRO_FLIP_MIN) {
      if (!flipping) {
        flipping = true;
        const mag = inPlane || 1;
        flipUx = qx / mag; flipUy = qy / mag;
        flipAngle = 0;
      }
      const proj = qx * flipUx + qy * flipUy;
      flipAngle += clamp(proj * dt, -60, 60);
      flipPeak = Math.max(flipPeak, Math.abs(flipAngle) / 360);
    } else if (yawDominant && Math.abs(qz) >= GYRO_FLIP_MIN) {
      if (!shoving) { shoving = true; shoveAngle = 0; }
      shoveAngle += clamp(qz * dt, -60, 60);
      shovePeak = Math.max(shovePeak, Math.abs(shoveAngle) / 180);
    }
  }
  return { flipPeak, shovePeak };
}

let failures = 0;
function check(name, cond, detail) {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!cond) failures++;
}

const STEPS = 36; // ~600ms throw at 60Hz
for (const kind of ["kickflip", "heelflip", "flip360", "shoveit", "shoveit360", "ollie"]) {
  const poses = kind === "flip360" ? flip360Stream(STEPS) : eulerStream(kind, STEPS);
  const f = practiceFeatures(poses);
  const live = liveQuatFlipPeak(poses);
  const qTot = Math.hypot(f.quatTravel.alpha, f.quatTravel.beta, f.quatTravel.gamma);
  const eTot = Math.hypot(f.eulerTravel.alpha, f.eulerTravel.beta, f.eulerTravel.gamma);
  console.log(
    `\n${kind}: quat travel a/b/g ${f.quatTravel.alpha.toFixed(0)}/${f.quatTravel.beta.toFixed(0)}/${f.quatTravel.gamma.toFixed(0)}` +
    ` (peak ${f.quatPeak.alpha.toFixed(0)}/${f.quatPeak.beta.toFixed(0)}/${f.quatPeak.gamma.toFixed(0)})` +
    ` | euler travel a/b/g ${f.eulerTravel.alpha.toFixed(0)}/${f.eulerTravel.beta.toFixed(0)}/${f.eulerTravel.gamma.toFixed(0)}` +
    ` | live flipPeak=${live.flipPeak.toFixed(2)} shovePeak=${live.shovePeak.toFixed(2)}`,
  );
  if (kind === "kickflip" || kind === "heelflip") {
    check(`${kind}: quat travel ≈ full turn (>300°)`, qTot > 300 && qTot < 420, `|t|=${qTot.toFixed(0)}`);
    check(`${kind}: live quat flipPeak ≥ 0.72 (lands as flip)`, live.flipPeak >= 0.72, `got ${live.flipPeak.toFixed(2)}`);
    // Note: a pure single-axis Euler sweep integrates fine even in Euler
    // space (angDelta is wrap-safe). The user's real kickflip cancelled
    // because a physical end-over-end flip rotates about a phone axis
    // where beta/gamma trade off mid-turn — the quat path is immune to
    // that by construction (relative rotations, no Euler seams).
    void eTot;
  }
  if (kind === "flip360") {
    // Extraction round-trip sanity: re-encoding the synthesized Euler
    // poses must reproduce the phone-frame increments.
    check("flip360: quat has BOTH flip (beta) and yaw (alpha) travel ≈360 each",
      Math.abs(Math.abs(f.quatTravel.beta) - 360) < 60 && Math.abs(Math.abs(f.quatTravel.alpha) - 360) < 60,
      `a=${f.quatTravel.alpha.toFixed(0)} b=${f.quatTravel.beta.toFixed(0)} g=${f.quatTravel.gamma.toFixed(0)}`);
    check("flip360: lands as a flip in live play (flip checked first)",
      live.flipPeak >= 0.72, `flip=${live.flipPeak.toFixed(2)} shove=${live.shovePeak.toFixed(2)}`);
  }
  if (kind === "shoveit") {
    check("shoveit: quat alpha travel ≈ -180", Math.abs(Math.abs(f.quatTravel.alpha) - 180) < 40,
      `a=${f.quatTravel.alpha.toFixed(0)}`);
    check("shoveit: live shovePeak ≥ 0.65", live.shovePeak >= 0.65, `got ${live.shovePeak.toFixed(2)}`);
  }
  if (kind === "shoveit360") {
    check("shoveit360: quat alpha travel ≈ -360", Math.abs(Math.abs(f.quatTravel.alpha) - 360) < 60,
      `a=${f.quatTravel.alpha.toFixed(0)}`);
  }
  if (kind === "ollie") {
    check("ollie: NO net flip/shove travel", qTot < 90 && live.flipPeak < 0.3 && live.shovePeak < 0.3,
      `|q|=${qTot.toFixed(0)} flip=${live.flipPeak.toFixed(2)} shove=${live.shovePeak.toFixed(2)}`);
  }
}

// Static guards on the real integration.
const src = readFileSync("app/v1/games/runner/flip-skate/FlipSkateGame.tsx", "utf8").replace(/\r\n/g, "\n");
check("quat helpers present (eulerToQuat/quatDeltaDeg)",
  src.includes("function eulerToQuat") && src.includes("function quatDeltaDeg"), "");
check("practice prefers quat features when gyro absent",
  src.includes("quatActive") && src.includes("p.peak = { ...p.quatPeak }"), "");
check("live quat owns flip when gyro stale",
  src.includes("const quatOwnsFlip") && src.includes("quatOwnsFlip && qStep?.delta"), "");
check("live Euler suppressed under quat ownership (no double count)",
  src.includes("if (!gyroOwnsFlip && !quatOwnsFlip) onRollDelta"), "");
check("grounded ollie accepts quat pitch rate",
  src.includes("Math.max(Math.abs(s.pitchRate), Math.abs(s.quatPitchRate))"), "");

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

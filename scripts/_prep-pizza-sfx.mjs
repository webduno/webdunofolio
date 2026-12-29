// One-off prep: trim the long v1-sfx recordings to short Pizza Garden event
// clips and write them to public/v1-sfx/pizza/ as 22050 Hz mono 16-bit WAVs.
// Browsers play every source format, but the raw library files are stereo
// 44.1kHz with seconds of handles, so events ship trimmed copies instead.
import fs from "node:fs";
import path from "node:path";

const OUT_SR = 22050;
const OUT_DIR = "public/v1-sfx/pizza";

function readWav(file) {
  const buf = fs.readFileSync(file);
  let off = 12, ch = 1, sr = 44100, bits = 16, fmt = 1, data = null;
  while (off < buf.length - 8) {
    const id = buf.toString("ascii", off, off + 4);
    const sz = buf.readUInt32LE(off + 4);
    if (id === "fmt ") {
      fmt = buf.readUInt16LE(off + 8);
      ch = buf.readUInt16LE(off + 10);
      sr = buf.readUInt32LE(off + 12);
      bits = buf.readUInt16LE(off + 22);
    }
    if (id === "data") { data = buf.subarray(off + 8, off + 8 + sz); break; }
    off += 8 + sz + (sz % 2);
  }
  if (!data || fmt !== 1 || bits !== 16) throw new Error(`Unsupported WAV: ${file} fmt=${fmt} bits=${bits}`);
  const n = Math.floor(data.length / (2 * ch));
  const s = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let v = 0;
    for (let c = 0; c < ch; c++) v += data.readInt16LE((i * ch + c) * 2) / 32768;
    s[i] = v / ch;
  }
  return { s, sr };
}

// Simple attack/release trim: first/last sample above threshold, plus padding.
function trim(s, sr, { pad = 0.02, threshold = 0.02, fadeOut = 0.05 } = {}) {
  let first = -1, last = -1;
  for (let i = 0; i < s.length; i++) {
    if (Math.abs(s[i]) > threshold) { if (first < 0) first = i; last = i; }
  }
  if (first < 0) return s.slice();
  const p = Math.floor(pad * sr);
  const a = Math.max(0, first - p);
  let b = Math.min(s.length, last + 1 + p);
  const out = s.slice(a, b);
  // Fade the tail so the cut never clicks.
  const f = Math.min(out.length, Math.floor(fadeOut * sr));
  for (let i = 0; i < f; i++) {
    const t = out.length - 1 - i;
    out[t] *= i / Math.max(1, f);
  }
  return out;
}

// Extract a window [start, start+dur) with a short crossfade-free eased head/tail.
function windowSnd(s, sr, startSec, durSec, { fadeIn = 0.03, fadeOut = 0.08 } = {}) {
  const a = Math.floor(startSec * sr);
  const b = Math.min(s.length, a + Math.floor(durSec * sr));
  const out = s.slice(a, b);
  const fi = Math.min(out.length, Math.floor(fadeIn * sr));
  for (let i = 0; i < fi; i++) out[i] *= i / Math.max(1, fi);
  const fo = Math.min(out.length, Math.floor(fadeOut * sr));
  for (let i = 0; i < fo; i++) out[out.length - 1 - i] *= i / Math.max(1, fo);
  return out;
}

// Downsample by averaging blocks (fine for these short, mostly tonal clips).
function resample(s, fromSr, toSr) {
  if (fromSr === toSr) return s;
  const ratio = fromSr / toSr;
  const n = Math.floor(s.length / ratio);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * ratio);
    const b = Math.max(a + 1, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = a; j < b && j < s.length; j++) sum += s[j];
    out[i] = sum / (b - a);
  }
  return out;
}

function writeWav(file, samples, sr) {
  const n = samples.length;
  const dataSize = n * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8, "ascii");
  buf.write("fmt ", 12, "ascii");
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36, "ascii");
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < n; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buf);
  return buf.length;
}

// Bring every one-shot to a similar level so volumes in game code stay predictable.
// Amplification is capped so very quiet recordings (paper, fruit) do not turn to hiss.
function normalize(s, target = 0.85, maxGain = 3) {
  let peak = 0;
  for (const v of s) peak = Math.max(peak, Math.abs(v));
  if (peak <= 0) return s;
  const gain = Math.min(maxGain, target / peak);
  if (gain === 1) return s;
  const out = new Float32Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s[i] * gain;
  return out;
}

function peakOf(s) {
  let peak = 0;
  for (const v of s) peak = Math.max(peak, Math.abs(v));
  return peak;
}

function save(name, file, make, { skipNormalize = false } = {}) {
  const { s, sr } = readWav(file);
  const clipped = make(s, sr);
  const leveled = skipNormalize ? clipped : normalize(clipped);
  const out = resample(leveled, sr, OUT_SR);
  const bytes = writeWav(`${OUT_DIR}/${name}`, out, OUT_SR);
  const srcDur = (s.length / sr).toFixed(2);
  console.log(`${name.padEnd(22)} src ${srcDur}s -> ${(out.length / OUT_SR).toFixed(2)}s  peak ${peakOf(out).toFixed(2)}  ${(bytes / 1024).toFixed(0)}KB  (src ${path.basename(file)})`);
}

const T = (s, sr) => trim(s, sr);

// Short event one-shots: auto-trim silence, keep the transient/ding only.
save("seed.wav", "public/v1-sfx/UI/UI_024.wav", T);
save("plant.wav", "public/v1-sfx/Impacts/tap.wav", T);
save("water.wav", "public/v1-sfx/Water/spray-bottle.wav", (s, sr) => windowSnd(s, sr, 0.62, 0.55));
save("harvest1.wav", "public/v1-sfx/Impacts/fruit1.wav", T);
save("harvest2.wav", "public/v1-sfx/Impacts/fruit2.wav", T);
save("harvest3.wav", "public/v1-sfx/Impacts/fruit3.wav", T);
save("prize.wav", "public/v1-sfx/UI/UI_001.wav", T);
save("ding.wav", "public/v1-sfx/Human/attention-whistle.wav", (s, sr) => windowSnd(s, sr, 0.1, 0.45));
save("toppings.wav", "public/v1-sfx/Impacts/slap2.wav", T);
save("oven.wav", "public/v1-sfx/Impacts/hit.wav", T);
save("sale.wav", "public/v1-sfx/UI/UI_040.wav", T);
save("coin.wav", "public/v1-sfx/UI/UI_023.wav", T);
save("snap.wav", "public/v1-sfx/Human/click-finger-snap.wav", T);
save("clap.wav", "public/v1-sfx/Human/solo-clap.wav", (s, sr) => trim(windowSnd(s, sr, 1.6, 0.5), sr));
save("step.wav", "public/v1-sfx/Footsteps/step1.wav", (s, sr) => windowSnd(s, sr, 0.1, 0.22));
save("door.wav", "public/v1-sfx/Technology/plugpull.wav", T);
save("error.wav", "public/v1-sfx/Impacts/gulp2.wav", T);
save("leave.wav", "public/v1-sfx/Impacts/gulp1.wav", T);
save("page.wav", "public/v1-sfx/Paper/pageturn1.wav", (s, sr) => trim(s, sr, { threshold: 0.012 }));
save("tick.wav", "public/v1-sfx/UI/UI_033.wav", (s, sr) => windowSnd(s, sr, 0, 0.3));

// Garden ambience: the crickets recording starts immediately (no long silence),
// so loop a 20s window with equal-power crossfades on both ends for a seamless loop.
save("garden-ambience.wav", "public/v1-sfx/Ambience/night-crickets-ambience-on-rural-property.wav", (s, sr) => {
  const len = Math.floor(20 * sr);
  const fade = Math.floor(1.5 * sr);
  const out = s.slice(0, len);
  const tail = Math.min(fade, len);
  for (let i = 0; i < tail; i++) {
    const t = i / tail;
    const a = Math.sin((1 - t) * Math.PI * 0.5);
    const b = Math.sin(t * Math.PI * 0.5);
    out[i] = out[i] * a + s[len + i] * b;
  }
  // The crickets recording is very quiet (peak ~0.04); lift it to a soft
  // background level. Game code plays it at volume 0.5 underneath everything.
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  const gain = peak > 0 ? 0.18 / peak : 1;
  for (let i = 0; i < out.length; i++) out[i] *= gain;
  return out;
}, { skipNormalize: true });

console.log("done ->", OUT_DIR);

#!/usr/bin/env node
/**
 * thumbnails.mjs — capture start-scene screenshots for every v1 game.
 *
 * Reusable thumbnail generator: it opens each game page in headless Chrome,
 * waits for the 3D scene to render, and saves one image per game
 * (public/thumbnails/<game-id>.png by default, served by Next at
 * /thumbnails/<game-id>.png).
 *
 * No extra dependencies: it speaks the Chrome DevTools Protocol over the
 * WebSocket/fetch APIs built into Node >= 22.
 *
 * Usage:
 *   node scripts/thumbnails.mjs [options] [gameId ...]
 *   npm run thumbnails -- snake pong
 *
 * Examples:
 *   node scripts/thumbnails.mjs                 # all games, 1280x720 PNG
 *   node scripts/thumbnails.mjs snake lane-runner
 *   node scripts/thumbnails.mjs --list          # just print discovered games
 *   node scripts/thumbnails.mjs --width 1920 --height 1080 --scale 2
 *   node scripts/thumbnails.mjs --format jpeg   # smaller .jpg files
 *   node scripts/thumbnails.mjs --base-url http://localhost:3000
 *   node scripts/thumbnails.mjs --prod          # serve an existing build instead of dev
 */

import { spawn, execSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const HELP = `Capture start-scene thumbnails for the v1 games.

Usage: node scripts/thumbnails.mjs [options] [gameId ...]

Options:
  --out <dir>        Output directory (default: public/thumbnails)
  --width <px>       Viewport width (default: 1280)
  --height <px>      Viewport height (default: 720)
  --scale <n>        Device pixel ratio multiplier (default: 1)
  --format <png|jpeg>  Image format (default: png)
  --wait <ms>        Extra settle time after the scene renders (default: 1200)
  --timeout <ms>     Per-game navigation timeout (default: 60000)
  --base-url <url>   Use an already-running server (default: reuse
                     http://localhost:3000 if it responds, otherwise start
                     a dev server on a free port)
  --prod             Serve the production build (next start) instead of dev.
                     Requires a prior "npm run build".
  --keep-chrome      Keep site chrome in the shot (the Hub back-link).
                     The Next.js dev indicator is always removed.
  --skip-existing    Skip games whose thumbnail file already exists
                     (by default existing files are overwritten)
  --list             Print the discovered games and exit
  -h, --help         Show this help

Positional args filter by game id or substring, e.g.:  snake lane
`;

// ---------------------------------------------------------------------------
// Args
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const opts = {
    width: 1280,
    height: 720,
    scale: 1,
    wait: 1200,
    timeout: 60000,
    format: "png",
    out: null,
    baseUrl: null,
    prod: false,
    keepChrome: false,
    skipExisting: false,
    list: false,
    help: false,
    filter: [],
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const nextValue = () => {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) {
        throw new Error(`Missing value for ${arg}`);
      }
      i += 1;
      return value;
    };
    switch (arg) {
      case "-h":
      case "--help":
        opts.help = true;
        break;
      case "--list":
        opts.list = true;
        break;
      case "--prod":
        opts.prod = true;
        break;
      case "--keep-chrome":
        opts.keepChrome = true;
        break;
      case "--skip-existing":
        opts.skipExisting = true;
        break;
      case "--overwrite":
        opts.skipExisting = false;
        break;
      case "--out":
        opts.out = nextValue();
        break;
      case "--base-url":
        opts.baseUrl = nextValue();
        break;
      case "--width":
        opts.width = Number(nextValue());
        break;
      case "--height":
        opts.height = Number(nextValue());
        break;
      case "--scale":
        opts.scale = Number(nextValue());
        break;
      case "--wait":
        opts.wait = Number(nextValue());
        break;
      case "--timeout":
        opts.timeout = Number(nextValue());
        break;
      case "--format":
        opts.format = nextValue().toLowerCase();
        break;
      default:
        if (arg.startsWith("--")) throw new Error(`Unknown option ${arg} (try --help)`);
        opts.filter.push(arg);
    }
  }

  if (!["png", "jpeg", "jpg"].includes(opts.format)) {
    throw new Error(`--format must be png or jpeg, got "${opts.format}"`);
  }
  if (opts.format === "jpg") opts.format = "jpeg";
  for (const key of ["width", "height", "scale", "wait", "timeout"]) {
    if (!Number.isFinite(opts[key]) || opts[key] <= 0) {
      throw new Error(`--${key} must be a positive number, got ${opts[key]}`);
    }
  }
  return opts;
}

// ---------------------------------------------------------------------------
// Game discovery: catalog.ts first, then the app/v1/games folders on disk.
// ---------------------------------------------------------------------------

function prettifyId(id) {
  return id
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function discoverGames(projectRoot) {
  const byHref = new Map();

  const catalogPath = path.join(projectRoot, "lib", "v1", "catalog.ts");
  if (existsSync(catalogPath)) {
    const text = readFileSync(catalogPath, "utf8");
    // Only scan the V1_GAMES array: V1_CATEGORIES above it also has
    // { id, title } entries, which would steal the first game's href.
    const gamesBlock = text.split("V1_GAMES")[1]?.split("];")[0] ?? text;
    const entryRe = /\{\s*id:\s*"([^"]+)",\s*title:\s*"([^"]+)"[\s\S]*?href:\s*"([^"]+)"/g;
    for (const match of gamesBlock.matchAll(entryRe)) {
      const [, id, title, href] = match;
      byHref.set(href, { id, title, href });
    }
  }

  // Any game folder that is not in the catalog yet still gets a thumbnail.
  const gamesRoot = path.join(projectRoot, "app", "v1", "games");
  if (existsSync(gamesRoot)) {
    for (const category of readdirSync(gamesRoot, { withFileTypes: true })) {
      if (!category.isDirectory()) continue;
      const categoryDir = path.join(gamesRoot, category.name);

      const addGame = (href, id) => {
        if (byHref.has(href)) return;
        byHref.set(href, { id, title: prettifyId(id), href });
      };

      for (const game of readdirSync(categoryDir, { withFileTypes: true })) {
        if (!game.isDirectory()) continue;
        if (!existsSync(path.join(categoryDir, game.name, "page.tsx"))) continue;
        addGame(`/v1/games/${category.name}/${game.name}`, game.name);
      }

      // A category folder with its own page.tsx (and no game sub-folders) is
      // a game too — none today, but keep it discoverable.
      const categoryGames = [...byHref.values()].filter((game) =>
        game.href.startsWith(`/v1/games/${category.name}`),
      );
      if (categoryGames.length === 0 && existsSync(path.join(categoryDir, "page.tsx"))) {
        addGame(`/v1/games/${category.name}`, category.name);
      }
    }
  }

  return [...byHref.values()];
}

function filterGames(games, filter) {
  if (!filter.length) return games;
  const needles = filter.map((value) => value.toLowerCase());
  return games.filter((game) =>
    needles.some(
      (needle) =>
        game.id.toLowerCase() === needle ||
        game.id.toLowerCase().includes(needle) ||
        game.title.toLowerCase().includes(needle),
    ),
  );
}

// ---------------------------------------------------------------------------
// Chrome discovery + launch (headless, software WebGL for the 3D scenes)
// ---------------------------------------------------------------------------

function findChrome() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }
  const candidates = [];
  const localAppData = process.env.LOCALAPPDATA || "";
  const programFiles = process.env.ProgramFiles || "C:\\Program Files";
  const programFilesX86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
  for (const base of [localAppData, programFiles, programFilesX86]) {
    if (!base) continue;
    candidates.push(path.join(base, "Google", "Chrome", "Application", "chrome.exe"));
    candidates.push(path.join(base, "Microsoft", "Edge", "Application", "msedge.exe"));
  }
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) {
    throw new Error(
      "No Chrome or Edge found. Install Chrome, or set CHROME_PATH to the browser executable.",
    );
  }
  return found;
}

function launchChrome(chromePath, { width, height, scale }) {
  const profileDir = mkdtempSync(path.join(os.tmpdir(), "v1-thumbnails-chrome-"));
  const args = [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${profileDir}`,
    `--window-size=${width},${height}`,
    `--force-device-scale-factor=${scale}`,
    "--hide-scrollbars",
    "--mute-audio",
    "--no-first-run",
    "--disable-extensions",
    "--disable-dev-shm-usage",
    // Software rendering so WebGL works headless on any machine.
    "--enable-unsafe-swiftshader",
    "--use-angle=swiftshader",
    "about:blank",
  ];
  const child = spawn(chromePath, args, { stdio: "ignore" });
  return { child, profileDir };
}

async function waitForDevToolsWsUrl(profileDir, chromeChild, timeoutMs = 30000) {
  const portFile = path.join(profileDir, "DevToolsActivePort");
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (chromeChild.exitCode !== null) {
      throw new Error(`Chrome exited early with code ${chromeChild.exitCode}`);
    }
    if (existsSync(portFile)) {
      const [port, wsPath] = readFileSync(portFile, "utf8").trim().split(/\r?\n/);
      if (port && wsPath) return `ws://127.0.0.1:${port}${wsPath}`;
    }
    await sleep(200);
  }
  throw new Error("Timed out waiting for Chrome DevTools port");
}

// ---------------------------------------------------------------------------
// Minimal CDP client over the built-in WebSocket
// ---------------------------------------------------------------------------

class CdpClient {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    ws.onmessage = (event) => {
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(`${message.error.message}`));
        else resolve(message.result);
        return;
      }
      if (message.method) {
        const handlers = this.listeners.get(message.method);
        if (handlers) {
          for (const handler of [...handlers]) handler(message.params, message.sessionId);
        }
      }
    };
  }

  send(method, params = {}, sessionId = undefined) {
    const id = this.nextId;
    this.nextId += 1;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload));
    });
  }

  on(method, handler) {
    if (!this.listeners.has(method)) this.listeners.set(method, new Set());
    this.listeners.get(method).add(handler);
  }

  off(method, handler) {
    this.listeners.get(method)?.delete(handler);
  }

  waitForEvent(method, sessionId, timeoutMs) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.off(method, handler);
        reject(new Error(`Timed out waiting for ${method}`));
      }, timeoutMs);
      const handler = (params, eventSessionId) => {
        if (sessionId && eventSessionId !== sessionId) return;
        clearTimeout(timer);
        this.off(method, handler);
        resolve(params);
      };
      this.on(method, handler);
    });
  }

  async evaluate(sessionId, expression) {
    const result = await this.send(
      "Runtime.evaluate",
      { expression, returnByValue: true, awaitPromise: true },
      sessionId,
    );
    if (result.exceptionDetails) {
      const detail =
        result.exceptionDetails.exception?.description || result.exceptionDetails.text || "error";
      throw new Error(`Page evaluate failed: ${detail}`);
    }
    return result.result.value;
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // already closed
    }
  }
}

function connectWebSocket(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.onopen = () => resolve(ws);
    ws.onerror = () => reject(new Error(`Could not connect to ${url}`));
  });
}

// ---------------------------------------------------------------------------
// Next.js dev/prod server management
// ---------------------------------------------------------------------------

function findFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function probeOk(url, timeoutMs = 2500) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    return response.ok;
  } catch {
    return false;
  }
}

async function waitForServer(url, child, output, timeoutMs = 120000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(
        `Server exited with code ${child.exitCode}:\n${output.tail() || "(no output)"}`,
      );
    }
    if (await probeOk(url, 3000)) return;
    await sleep(700);
  }
  throw new Error(`Server did not respond at ${url}:\n${output.tail() || "(no output)"}`);
}

function startNextServer(projectRoot, { prod, port }) {
  const nextBin = path.join(projectRoot, "node_modules", "next", "dist", "bin", "next");
  if (!existsSync(nextBin)) {
    throw new Error("Next.js is not installed here. Run `npm install` in the project first.");
  }
  if (prod && !existsSync(path.join(projectRoot, ".next", "BUILD_ID"))) {
    throw new Error("No production build found (.next/BUILD_ID). Run `npm run build` first.");
  }
  const args = [nextBin, prod ? "start" : "dev", "-p", String(port)];
  const child = spawn(process.execPath, args, { cwd: projectRoot, stdio: ["ignore", "pipe", "pipe"] });

  const chunks = [];
  const remember = (chunk) => {
    chunks.push(chunk.toString());
    if (chunks.length > 40) chunks.shift();
  };
  child.stdout.on("data", remember);
  child.stderr.on("data", remember);
  return { child, tail: () => chunks.join("").trim().slice(-3000) };
}

function killTree(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === "win32") {
    try {
      execSync(`taskkill /PID ${child.pid} /T /F`, { stdio: "ignore" });
      return;
    } catch {
      // fall through to plain kill
    }
  }
  try {
    child.kill("SIGTERM");
  } catch {
    // already gone
  }
}

function removeProfileDir(profileDir) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      rmSync(profileDir, { recursive: true, force: true });
      return;
    } catch {
      // Chrome may still be releasing files; retry briefly.
    }
  }
}

// ---------------------------------------------------------------------------
// In-page helpers (run inside the capture browser only)
// ---------------------------------------------------------------------------

// Hide site chrome that should not be in a thumbnail. The play shell's
// "Hub" back-link is the main one; the Next.js dev indicator portal is
// removed too. This only affects our throwaway capture browser.
function hideChromeExpression(keepChrome) {
  return `(() => {
    const remove = (selector) => document.querySelectorAll(selector).forEach((el) => el.remove());
    remove("nextjs-portal");
    ${keepChrome ? "" : 'remove(".back-link"); remove(".snackbar");'}
    return true;
  })()`;
}

// Sample the WebGL canvas: ready once it shows more than a white page.
// MiniGameStage sets preserveDrawingBuffer, so drawImage works any time.
const SCENE_SAMPLE_EXPRESSION = `(() => {
  const canvas = document.querySelector("canvas");
  if (!canvas || !canvas.width || !canvas.height) return { ready: false, reason: "no canvas" };
  try {
    const sample = document.createElement("canvas");
    sample.width = 64;
    sample.height = 36;
    const ctx = sample.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(canvas, 0, 0, 64, 36);
    const data = ctx.getImageData(0, 0, 64, 36).data;
    let nonWhite = 0;
    for (let i = 0; i < data.length; i += 4) {
      const luminance = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
      if (Math.abs(255 - luminance) > 12) nonWhite += 1;
    }
    const ratio = nonWhite / (data.length / 4);
    return { ready: ratio > 0.008, ratio: Number(ratio.toFixed(4)) };
  } catch (error) {
    return { ready: false, reason: String(error) };
  }
})()`;

// ---------------------------------------------------------------------------
// Capture flow
// ---------------------------------------------------------------------------

async function captureGame(client, sessionId, game, opts, baseUrl, outFile) {
  const separator = game.href.includes("?") ? "&" : "?";
  // ?norotate=1 stops cabinet auto-rotate (see MiniGameStage) so the
  // thumbnail always shows the game's intended start camera.
  const url = `${baseUrl}${game.href}${separator}norotate=1`;

  const loaded = client.waitForEvent("Page.loadEventFired", sessionId, opts.timeout);
  await client.send("Page.navigate", { url }, sessionId);
  await loaded;

  await client.evaluate(sessionId, hideChromeExpression(opts.keepChrome));

  // Wait for the 3D scene (Suspense models included) to be on screen.
  const minWait = 1200;
  const renderDeadline = Date.now() + 25000;
  let rendered = false;
  let lastSample = null;
  while (Date.now() < renderDeadline) {
    lastSample = await client.evaluate(sessionId, SCENE_SAMPLE_EXPRESSION);
    if (lastSample?.ready) {
      rendered = true;
      break;
    }
    await sleep(400);
  }
  const waitedMs = Date.now() - renderDeadline + 25000;
  if (rendered && waitedMs < minWait) await sleep(minWait - waitedMs);
  if (opts.wait > 0) await sleep(opts.wait);

  await client.evaluate(sessionId, hideChromeExpression(opts.keepChrome));

  const screenshotParams = { fromSurface: true, format: opts.format };
  if (opts.format === "jpeg") screenshotParams.quality = 88;
  let shot = await client.send("Page.captureScreenshot", screenshotParams, sessionId);
  if (!shot.data || shot.data.length < 1000) {
    await sleep(800);
    shot = await client.send("Page.captureScreenshot", screenshotParams, sessionId);
  }
  if (!shot.data) throw new Error("Chrome returned an empty screenshot");

  writeFileSync(outFile, Buffer.from(shot.data, "base64"));
  return { rendered, sample: lastSample };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(HELP);
    return 0;
  }

  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const projectRoot = path.resolve(scriptDir, "..");
  const allGames = discoverGames(projectRoot);
  if (!allGames.length) {
    throw new Error("No games found under app/v1/games (and none in lib/v1/catalog.ts).");
  }
  const games = filterGames(allGames, opts.filter);
  if (!games.length) {
    throw new Error(`No games match: ${opts.filter.join(", ")} (try --list)`);
  }

  if (opts.list) {
    for (const game of games) console.log(`${game.id.padEnd(20)} ${game.href}  ${game.title}`);
    console.log(`\n${games.length} game(s)`);
    return 0;
  }

  const defaultOutDir = path.join(projectRoot, "public", "thumbnails");
  const outDir = opts.out ? path.resolve(process.cwd(), opts.out) : defaultOutDir;
  const isDefaultOut = outDir === defaultOutDir;
  mkdirSync(outDir, { recursive: true });
  const extension = opts.format === "jpeg" ? "jpg" : "png";
  const fileNameFor = (game) => `${game.id}.${extension}`;

  // --- server ------------------------------------------------------------
  let baseUrl = opts.baseUrl?.replace(/\/$/, "") || null;
  let server = null;
  if (!baseUrl) {
    if (!opts.prod && (await probeOk("http://localhost:3000/v1"))) {
      baseUrl = "http://localhost:3000";
      console.log("Using running dev server at http://localhost:3000");
    } else {
      const port = await findFreePort();
      baseUrl = `http://localhost:${port}`;
      server = startNextServer(projectRoot, { prod: opts.prod, port });
      console.log(`Starting ${opts.prod ? "production" : "dev"} server at ${baseUrl} ...`);
      await waitForServer(`${baseUrl}/v1`, server.child, server);
    }
  }

  // --- browser -----------------------------------------------------------
  const chromePath = findChrome();
  const { child: chromeChild, profileDir } = launchChrome(chromePath, opts);
  let client = null;
  const cleanup = () => {
    client?.close();
    killTree(chromeChild);
    if (server) killTree(server.child);
    setTimeout(() => removeProfileDir(profileDir), 300);
  };
  process.once("SIGINT", () => {
    cleanup();
    process.exit(130);
  });

  const results = [];
  try {
    const wsUrl = await waitForDevToolsWsUrl(profileDir, chromeChild);
    client = new CdpClient(await connectWebSocket(wsUrl));

    const { targetId } = await client.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await client.send("Target.attachToTarget", {
      targetId,
      flatten: true,
    });
    await client.send("Page.enable", {}, sessionId);
    await client.send("Runtime.enable", {}, sessionId);
    await client.send(
      "Emulation.setDeviceMetricsOverride",
      {
        width: opts.width,
        height: opts.height,
        deviceScaleFactor: opts.scale,
        mobile: false,
      },
      sessionId,
    );

    let index = 0;
    for (const game of games) {
      index += 1;
      const fileName = fileNameFor(game);
      const outFile = path.join(outDir, fileName);
      const label = `[${index}/${games.length}] ${game.id}`;

      if (opts.skipExisting && existsSync(outFile)) {
        console.log(`${label} — skipped (exists)`);
        results.push({ game, fileName, status: "skipped" });
        continue;
      }

      try {
        const { rendered } = await captureGame(client, sessionId, game, opts, baseUrl, outFile);
        const size = statSync(outFile).size;
        console.log(
          `${label} — ${fileName} (${opts.width * opts.scale}x${opts.height * opts.scale}, ${Math.round(size / 1024)} KB)${rendered ? "" : " [warning: scene looked blank]"}`,
        );
        results.push({ game, fileName, status: rendered ? "ok" : "blank", bytes: size });
      } catch (error) {
        console.log(`${label} — FAILED: ${error.message}`);
        results.push({ game, fileName, status: "failed", error: error.message });
      }
    }
  } finally {
    cleanup();
  }

  // --- manifest + summary --------------------------------------------------
  const manifest = {
    generatedAt: new Date().toISOString(),
    baseUrl,
    width: opts.width * opts.scale,
    height: opts.height * opts.scale,
    format: opts.format,
    images: results.map((result) => ({
      id: result.game.id,
      title: result.game.title,
      href: result.game.href,
      file: result.fileName,
      url: isDefaultOut ? `/thumbnails/${result.fileName}` : result.fileName,
      status: result.status,
      ...(result.error ? { error: result.error } : {}),
    })),
  };
  writeFileSync(path.join(outDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);

  const okCount = results.filter((r) => r.status === "ok").length;
  const blank = results.filter((r) => r.status === "blank");
  const failed = results.filter((r) => r.status === "failed");
  console.log(`\nCaptured ${okCount}/${games.length} thumbnails into ${outDir}`);
  if (blank.length) {
    console.log(`Blank-looking (saved anyway, worth a look): ${blank.map((r) => r.game.id).join(", ")}`);
  }
  if (failed.length) {
    console.log(`Failed: ${failed.map((r) => `${r.game.id} (${r.error})`).join(", ")}`);
  }
  console.log(`Manifest: ${path.join(outDir, "manifest.json")}`);
  return failed.length ? 1 : 0;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    console.error(`\nError: ${error.message}`);
    process.exitCode = 1;
  });

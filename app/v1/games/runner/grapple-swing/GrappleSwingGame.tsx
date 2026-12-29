"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { Vector3, type Group, type Mesh, type MeshStandardMaterial, type PerspectiveCamera } from "three";
import { clamp, damp, keepBest, randRange, toScore } from "@/lib/v1/math/scalar.js";
import { readGameRecord, writeGameRecord } from "@/lib/v1/storage";
import { CapsuleBody } from "@/components/v1/CapsuleBody";
import { GameHud } from "@/components/v1/GameHud";
import { SolidBox } from "@/components/v1/SolidBox";
import { SolidCylinder } from "@/components/v1/SolidCylinder";
import { useGameCore, usePauseGate } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import { useKeyboardControls } from "@/components/v1/useKeyboardControls";
import {
  ANCHOR_POOL,
  BIOMES,
  GEM_POOL,
  GEM_REACH,
  GRAB_RANGE,
  LAUNCH,
  LAVA_Y,
  MIN_ROPE,
  SKYLINE_GAP,
  SKYLINE_POOL,
  START,
  biomeIndexForRun,
  firstAnchor,
  gemBetween,
  nextAnchor,
  pickTarget,
  runLevelFor,
  stepBody,
  type Anchor,
  type Biome,
  type Body,
  type Gem,
} from "./grappleSwingWorld";
import styles from "./grapple-swing.module.css";

const GEM_POINTS = 10;
const SUBSTEPS = 2;
const ANCHOR_COLOR = { idle: "#ff9900", target: "#7dff7d", held: "#00ff00" };
const SKYLINE_HEIGHTS = [5, 8, 6, 10, 7, 9, 5.5];
const COIN_ARGS: [number, number, number, number] = [0.34, 0.34, 0.1, 24];
const COIN_COLOR = "#ffcc00";
const FLOOR_CHUNK_LENGTH = 45;
const FLOOR_CHUNKS = 5;

type Phase = "start" | "play" | "pause" | "over" | "clear";

const GAME_ID = "grapple-swing";
type Rope = { anchor: Anchor; length: number };
type View = {
  position: [number, number, number];
  look: [number, number, number];
  fov: number;
};

const START_VIEWS: { desktop: View; mobile: View } = {
  desktop: { position: [2.5, 5, 11], look: [0.5, 3.8, 0], fov: 50 },
  mobile: { position: [1.5, 6, 16], look: [0.5, 4.2, 0], fov: 62 },
};

function isMobilePlay() {
  return window.matchMedia("(max-width: 768px)").matches;
}

function viewFor(phase: Phase, body: Body, mobile: boolean): View {
  if (phase === "start") return START_VIEWS[mobile ? "mobile" : "desktop"];
  const y = clamp(body.y * 0.55 + 3, 4.5, 12);
  if (phase === "over") {
    return mobile
      ? { position: [body.x - 11, y + 6, 7], look: [body.x, body.y * 0.5 + 2, 0], fov: 70 }
      : { position: [body.x - 9, y + 5, 5.5], look: [body.x, body.y * 0.5 + 2, 0], fov: 60 };
  }
  return mobile
    ? { position: [body.x - 10, y + 3, 6], look: [body.x + 6, y + 0.8, 0], fov: 72 }
    : { position: [body.x - 8, y + 2.5, 4.5], look: [body.x + 7, y + 1, 0], fov: 62 };
}

function SwingCamera({ phase, body }: { phase: Phase; body: { current: Body } }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const look = useRef(new Vector3(...START_VIEWS.desktop.look));

  // R3F cameras are updated in place inside useFrame.
  // eslint-disable-next-line react-hooks/immutability
  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const view = viewFor(phase, body.current, isMobilePlay());
    const rate = phase === "play" || phase === "pause" ? 6 : 3;
    // eslint-disable-next-line react-hooks/immutability
    camera.fov = damp(camera.fov, view.fov, 4, dt);
    // eslint-disable-next-line react-hooks/immutability
    camera.position.x = damp(camera.position.x, view.position[0], rate, dt);
    camera.position.y = damp(camera.position.y, view.position[1], rate, dt);
    camera.position.z = damp(camera.position.z, view.position[2], rate, dt);
    look.current.x = damp(look.current.x, view.look[0], rate, dt);
    look.current.y = damp(look.current.y, view.look[1], rate, dt);
    look.current.z = damp(look.current.z, view.look[2], rate, dt);
    camera.lookAt(look.current);
    camera.updateProjectionMatrix();
  });

  return null;
}

function startAnchors() {
  const anchors = [firstAnchor()];
  while (anchors.length < ANCHOR_POOL) anchors.push(nextAnchor(anchors[anchors.length - 1]));
  return anchors;
}

export function GrappleSwingGame() {
  const { paused, pausedRef, playSoundEffect, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const keys = useKeyboardControls();
  const playerGroup = useRef<Group>(null);
  const ropeMesh = useRef<Mesh>(null);
  const floorMeshes = useRef<(Mesh | null)[]>([]);
  const anchorMeshes = useRef<(Mesh | null)[]>([]);
  const gemGroups = useRef<(Group | null)[]>([]);
  const skylineMeshes = useRef<(Mesh | null)[]>([]);
  const body = useRef<Body>({ ...START, vx: 0, vy: 0 });
  const rope = useRef<Rope | null>(null);
  const target = useRef<Anchor | null>(null);
  const anchors = useRef<Anchor[]>(startAnchors());
  const gems = useRef<Gem[]>([]);
  const pointerHeld = useRef(false);
  const tilt = useRef(0);
  const maxX = useRef(0);
  const biomeIndex = useRef(0);
  const levelRef = useRef(1);
  const gemCount = useRef(0);
  const scoreRef = useRef(0);
  const scoreBase = useRef(0);
  const playingRef = useRef(false);
  const restart = useRef<() => void>(() => {});
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [level, setLevel] = useState(1);
  const [cleared, setCleared] = useState(false);
  const [dist, setDist] = useState(0);
  const [biome, setBiome] = useState<Biome>(BIOMES[0]);
  const [playing, setPlaying] = useState(false);
  const [over, setOver] = useState(false);
  usePauseGate(playing);

  // Holding pointer through a pause must not auto-grab on resume.
  useEffect(() => {
    if (paused) pointerHeld.current = false;
  }, [paused]);
  const phase: Phase = over ? "over" : cleared ? "clear" : paused ? "pause" : playing ? "play" : "start";

  useEffect(() => {
    const handleDown = (event: PointerEvent) => {
      if (!playingRef.current) return;
      if (pausedRef.current) return;
      if (event.target instanceof Element && event.target.closest("a, button")) return;
      pointerHeld.current = true;
    };

    const handleUp = () => {
      pointerHeld.current = false;
    };
    const handleMenu = (event: Event) => {
      if (playingRef.current) event.preventDefault();
    };
    window.addEventListener("pointerdown", handleDown);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
    window.addEventListener("contextmenu", handleMenu);
    return () => {
      window.removeEventListener("pointerdown", handleDown);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      window.removeEventListener("contextmenu", handleMenu);
    };
  }, [pausedRef]);

  const handleStart = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    if (playing) {
      playSoundEffect("/v1/sfx/short/badbip.wav");
      showSnackbar("Game is already in progress!");
      return;
    }
    startGame();
  };

  const startRun = (nextLevel: number, carryScore: number) => {
    const config = runLevelFor(nextLevel);
    levelRef.current = nextLevel;
    setLevel(nextLevel);
    body.current = { ...START, vx: LAUNCH.x, vy: LAUNCH.y };
    rope.current = null;
    target.current = null;
    anchors.current = startAnchors();
    gems.current = [];
    for (let index = 1; index < anchors.current.length; index += 1) {
      const gem = gemBetween(anchors.current[index - 1], anchors.current[index]);
      if (gem) gems.current.push(gem);
    }
    if (nextLevel % 2 === 0) {
      for (let index = 0; index < 5; index += 1) {
        gems.current.push({
          x: randRange(30, 160),
          y: randRange(4, 8),
          taken: false,
        });
      }
    }
    pointerHeld.current = false;
    tilt.current = 0;
    maxX.current = 0;
    biomeIndex.current = biomeIndexForRun(0, nextLevel);
    gemCount.current = 0;
    scoreBase.current = carryScore;
    scoreRef.current = carryScore;
    playingRef.current = true;
    setScore(carryScore);
    setDist(0);
    setBiome(BIOMES[biomeIndex.current]);
    setOver(false);
    setCleared(false);
    setPlaying(true);
    playSoundEffect("/v1/sfx/short/start.mp3");
    showSnackbar(
      `Run ${nextLevel}: ${config.name} — reach ${config.goal}m. Opens in ${BIOMES[biomeIndex.current].name}`,
      2600
    );
  };

  const startGame = () => {
    startRun(1, 0);
  };

  const nextRun = () => {
    startRun(levelRef.current + 1, scoreRef.current);
  };

  useLayoutEffect(() => {
    restart.current = startGame;
  });

  const saveRunProgress = (dist: number) => {
    const nextBest = keepBest(best, dist);
    setBest(nextBest);
    writeGameRecord(GAME_ID, {
      best: nextBest,
      progress: Math.max(readGameRecord(GAME_ID)?.progress || 0, levelRef.current),
    });
  };

  const endGame = () => {
    playingRef.current = false;
    rope.current = null;
    saveRunProgress(maxX.current);
    setPlaying(false);
    setOver(true);
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar(
      `Into the ${BIOMES[biomeIndex.current].hazard}. Run ${levelRef.current} (${runLevelFor(levelRef.current).name}) — distance ${toScore(maxX.current)} of ${runLevelFor(levelRef.current).goal}m`
    );
  };

  const clearRun = () => {
    playingRef.current = false;
    rope.current = null;
    saveRunProgress(maxX.current);
    setPlaying(false);
    setCleared(true);
    playSoundEffect("/v1/sfx/short/cheer.mp3", 0.7);
    const next = runLevelFor(levelRef.current + 1);
    showSnackbar(
      `Run ${levelRef.current} clear at ${toScore(maxX.current)}m! Next: ${next.name} — ${next.goal}m`,
      2600
    );
  };

  const spawnAhead = () => {
    const list = anchors.current;
    const { x } = body.current;
    while (list.length > 0 && list[0].x < x - 25 && list[0] !== rope.current?.anchor) list.shift();
    while (list.length < ANCHOR_POOL) {
      const last = list[list.length - 1];
      const next = nextAnchor(last);
      list.push(next);
      const gem = gemBetween(last, next);
      if (gem) gems.current.push(gem);
    }
    gems.current = gems.current.filter((gem) => gem.x > x - 25 && !gem.taken).slice(-GEM_POOL);
  };

  const stepPlay = (dt: number) => {
    const holding = keys.jump || pointerHeld.current;
    if (!holding && rope.current) rope.current = null;

    target.current = rope.current ? null : pickTarget(body.current, anchors.current);
    if (holding && !rope.current && target.current) {
      const anchor = target.current;
      const dist = Math.hypot(anchor.x - body.current.x, anchor.y - body.current.y);
      rope.current = { anchor, length: clamp(dist, MIN_ROPE, GRAB_RANGE) };
      target.current = null;
      playSoundEffect("/v1/sfx/short/clicky.mp3", 0.5);
    }

    const sub = dt / SUBSTEPS;
    for (let index = 0; index < SUBSTEPS; index += 1) stepBody(body.current, rope.current, sub);

    const { x, y } = body.current;
    for (const gem of gems.current) {
      if (gem.taken || Math.hypot(gem.x - x, gem.y - y) > GEM_REACH) continue;
      gem.taken = true;
      gemCount.current += 1;
      playSoundEffect("/v1/sfx/short/coinss.mp3", 0.6);
    }

    maxX.current = Math.max(maxX.current, x);
    const nextBiomeIndex = biomeIndexForRun(maxX.current, levelRef.current);
    if (nextBiomeIndex !== biomeIndex.current) {
      biomeIndex.current = nextBiomeIndex;
      const nextBiome = BIOMES[nextBiomeIndex];
      setBiome(nextBiome);
      showSnackbar(`${nextBiome.name} — watch for the ${nextBiome.hazard}`, 2200);
    }
    const nextScore = scoreBase.current + toScore(maxX.current + gemCount.current * GEM_POINTS);
    if (nextScore !== scoreRef.current) {
      scoreRef.current = nextScore;
      setScore(nextScore);
    }
    setDist(toScore(maxX.current));
    if (maxX.current >= runLevelFor(levelRef.current).goal) {
      clearRun();
      return;
    }

    spawnAhead();
    if (y < LAVA_Y + 0.3) endGame();
  };

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    if (playingRef.current && !pausedRef.current) stepPlay(dt);

    const { x, y, vx } = body.current;
    anchors.current.forEach((anchor, index) => {
      const mesh = anchorMeshes.current[index];
      if (!mesh) return;
      mesh.position.set(anchor.x, anchor.y, 0);
      const color =
        anchor === rope.current?.anchor
          ? ANCHOR_COLOR.held
          : anchor === target.current
            ? ANCHOR_COLOR.target
            : ANCHOR_COLOR.idle;
      (mesh.material as MeshStandardMaterial).color.set(color);
    });

    gemGroups.current.forEach((group, index) => {
      if (!group) return;
      const gem = gems.current[index];
      group.visible = Boolean(gem) && !gem.taken;
      if (!gem) return;
      group.position.set(gem.x, gem.y, 0);
      group.rotation.y += dt * 2;
    });

    const floorStart = Math.floor((x - 40) / FLOOR_CHUNK_LENGTH);
    floorMeshes.current.forEach((mesh, index) => {
      if (!mesh) return;
      const slot = floorStart + index;
      const center = slot * FLOOR_CHUNK_LENGTH + FLOOR_CHUNK_LENGTH * 0.5;
      mesh.position.set(center, LAVA_Y - 0.2, -1);
      (mesh.material as MeshStandardMaterial).color.set(BIOMES[biomeIndexForRun(center, levelRef.current)].floor);
    });

    const skyStart = Math.floor((x - 30) / SKYLINE_GAP);
    skylineMeshes.current.forEach((mesh, index) => {
      if (!mesh) return;
      const slot = skyStart + index;
      const slotX = slot * SKYLINE_GAP;
      const slotBiome = BIOMES[biomeIndexForRun(slotX, levelRef.current)];
      const baseHeight = SKYLINE_HEIGHTS[((slot % SKYLINE_HEIGHTS.length) + SKYLINE_HEIGHTS.length) % SKYLINE_HEIGHTS.length];
      const height = baseHeight * slotBiome.heightScale;
      mesh.position.set(slotX, height * 0.5, -14);
      mesh.scale.y = height;
      (mesh.material as MeshStandardMaterial).color.set(slotBiome.skyline[index % 2]);
    });

    const group = playerGroup.current;
    const line = ropeMesh.current;
    if (!group || !line) return;
    const held = rope.current;
    const aim = held
      ? -Math.atan2(held.anchor.x - x, held.anchor.y - y)
      : playingRef.current
        ? clamp(-vx * 0.04, -0.5, 0.5)
        : 0;
    tilt.current += Math.atan2(Math.sin(aim - tilt.current), Math.cos(aim - tilt.current)) * (1 - Math.exp(-12 * dt));
    group.position.set(x, y, 0);
    group.rotation.z = tilt.current;

    line.visible = Boolean(held);
    if (!held) return;
    const dx = held.anchor.x - x;
    const dy = held.anchor.y - y;
    line.position.set((x + held.anchor.x) * 0.5, (y + held.anchor.y) * 0.5, 0);
    line.rotation.z = -Math.atan2(dx, dy);
    line.scale.y = Math.hypot(dx, dy);
  });

  useLayoutEffect(() => {
    if (cleared) {
      const config = runLevelFor(level);
      const nextConfig = runLevelFor(level + 1);
      setHud(
        <div
          className={styles.gameOver}
          style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}
        >
          <p className={styles.gameOverTitle}>Run {level} clear!</p>
          <p className={styles.gameOverCopy}>
            {config.name} done at {dist}m · total {toScore(score)}
          </p>
          <p className={styles.gameOverCopy}>
            Next: Run {level + 1} {nextConfig.name} — {nextConfig.goal}m
          </p>
          {best > 0 && <p className={styles.gameOverBest}>{toScore(best)}</p>}
          <button className={styles.restart} type="button" onClick={nextRun}>
            Next run
          </button>
          <button className={styles.restart} type="button" onClick={() => restart.current()}>
            Restart from run 1
          </button>
        </div>
      );
      return () => setHud(null);
    }

    if (over) {
      setHud(
        <div
          className={styles.gameOver}
          style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}
        >
          <p className={styles.gameOverTitle}>Into the {biome.hazard}</p>
          <p className={styles.gameOverCopy}>
            Run {level} · {runLevelFor(level).name} — {dist}m of {runLevelFor(level).goal}m
          </p>
          <p className={styles.gameOverScore}>{toScore(score)}</p>
          {best > 0 && <p className={styles.gameOverBest}>{toScore(best)}</p>}
          <button className={styles.restart} type="button" onClick={() => restart.current()}>
            Restart
          </button>
        </div>
      );
      return () => setHud(null);
    }

    if (!playing) return;

    setHud(
      <div className={styles.hud}>
        <div className="game-hud">
          <div className="game-hud-score">{toScore(score)}</div>
          {best > 0 && <div className="game-hud-best">{toScore(best)}</div>}
        </div>
        <div className={styles.hint}>
          Run {level} · {runLevelFor(level).name} — reach {runLevelFor(level).goal}m ({dist}m). Hold to grab, let go to fling. Esc pauses.
          <span className={styles.biomeChip} style={{ background: biome.floor }}>
            {biome.name}
          </span>
        </div>
      </div>
    );

    return () => setHud(null);
  }, [best, biome, cleared, dist, level, over, playing, score, setHud]);

  return (
    <>
      {phase === "start" ? (
        <GameHud score={score} best={best} playing={playing} prompt="Swing" />
      ) : null}
      <SwingCamera phase={phase} body={body} />
      {Array.from({ length: FLOOR_CHUNKS }, (_, index) => (
        <SolidBox
          key={`floor-${index}`}
          ref={(mesh) => {
            floorMeshes.current[index] = mesh;
          }}
          args={[FLOOR_CHUNK_LENGTH, 0.4, 6]}
          color={BIOMES[0].floor}
          position={[index * FLOOR_CHUNK_LENGTH, LAVA_Y - 0.2, -1]}
          castShadow={false}
        />
      ))}
      {Array.from({ length: SKYLINE_POOL }, (_, index) => (
        <SolidBox
          key={`sky-${index}`}
          ref={(mesh) => {
            skylineMeshes.current[index] = mesh;
          }}
          args={[3.2, 1, 2]}
          color={BIOMES[0].skyline[index % 2]}
          position={[index * SKYLINE_GAP, 3, -14]}
          castShadow={false}
        />
      ))}
      <SolidBox args={[4, 0.4, 2.4]} color="#c9d3dd" position={[-0.5, 2.5, 0]} />
      <SolidBox args={[1, 2.3, 1]} color="#9aa3ad" position={[-0.5, 1.15, 0]} />
      {Array.from({ length: ANCHOR_POOL }, (_, index) => (
        <SolidBox
          key={`anchor-${index}`}
          ref={(mesh) => {
            anchorMeshes.current[index] = mesh;
          }}
          args={[0.6, 0.6, 0.6]}
          color={ANCHOR_COLOR.idle}
          position={[0, -10, 0]}
        />
      ))}
      {Array.from({ length: GEM_POOL }, (_, index) => (
        <group
          key={`coin-${index}`}
          ref={(group) => {
            gemGroups.current[index] = group;
          }}
          position={[0, -10, 0]}
        >
          <SolidCylinder args={COIN_ARGS} color={COIN_COLOR} rotation={[Math.PI / 2, 0, 0]} />
        </group>
      ))}
      <SolidBox ref={ropeMesh} args={[0.07, 1, 0.07]} color="#123" castShadow={false} />
      <group ref={playerGroup} position={[START.x, START.y, 0]}>
        <group position={[0, -0.7, 0]} rotation={[0, Math.PI * 0.5, 0]}>
          <CapsuleBody />
        </group>
      </group>
      {phase === "start" && (
        <>
          <SolidBox
            args={[1.2, 0.26, 0.7]}
            color="#0099ff"
            position={[-1.6, 2.83, 0.5]}
            onClick={handleStart}
          />
          <Text color="#0099ff" fontSize={0.32} position={[-0.5, 5.6, 0]} anchorX="center" onClick={handleStart}>
            Click the BLUE Button to Play
          </Text>
          <Text
            color="#123"
            fontSize={0.2}
            maxWidth={6}
            textAlign="center"
            position={[-0.5, 5.05, 0]}
            anchorX="center"
          >
            {"Hold to grab the green anchor, let go to fling.\nGrab coins and stay out of the hazard below."}
          </Text>
        </>
      )}
    </>
  );
}

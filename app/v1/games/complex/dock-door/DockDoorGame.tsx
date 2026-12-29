"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import type { PerspectiveCamera } from "three";
import { clamp, keepBest, randRange, toScore } from "@/lib/v1/math/scalar.js";
import { overlaps2 } from "@/lib/v1/math/aabb.js";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore, usePauseGate } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import { useKeyboardControls } from "@/components/v1/useKeyboardControls";
import { BAG_COLORS, DockDoor, LastBag, Pip, type BagKind } from "./DockDoorActors";
import { readGameRecord, writeGameRecord } from "@/lib/v1/storage";
import styles from "./dock-door.module.css";

const ROOM = { minX: -3.5, maxX: 3.5, minZ: -2.9, maxZ: 3.1 };
const PLAYER = { w: 0.5, d: 0.5 };
const SPEED = 2.5;
const CODE_WORDS = ["stamp", "harbor", "crane", "tide", "vault", "anchor", "lantern", "brine", "cargo", "wharf"];
const TIER_SIZE = 3;
const PRIORITY_TIME_BONUS = 6;

type LevelConfig = {
  name: string;
  quota: number;
  seconds: number;
  // Extra chance added to heavy / fragile / priority on top of the tier scaling.
  bias: { heavy: number; fragile: number; priority: number };
  weightBoost: number;
};

const LEVELS: LevelConfig[] = [
  { name: "Morning Shift", quota: 6, seconds: 70, bias: { heavy: 0, fragile: 0, priority: 0 }, weightBoost: 0 },
  { name: "Rush Hour", quota: 9, seconds: 65, bias: { heavy: 0.08, fragile: 0.08, priority: 0.05 }, weightBoost: 0.8 },
  { name: "Night Freight", quota: 12, seconds: 60, bias: { heavy: 0.16, fragile: 0.16, priority: 0.1 }, weightBoost: 1.6 },
];

function levelConfig(level: number): LevelConfig {
  const clamped = Math.max(1, Math.floor(level));
  if (clamped <= LEVELS.length) return LEVELS[clamped - 1];
  const step = clamped - LEVELS.length;
  const last = LEVELS[LEVELS.length - 1];
  return {
    name: `Night Freight +${step}`,
    quota: last.quota + step * 3,
    seconds: Math.max(45, last.seconds - step * 5),
    bias: {
      heavy: Math.min(0.35, last.bias.heavy + step * 0.04),
      fragile: Math.min(0.4, last.bias.fragile + step * 0.04),
      priority: Math.min(0.3, last.bias.priority + step * 0.03),
    },
    weightBoost: last.weightBoost + step * 0.8,
  };
}
const DOOR_OPEN = 0.9;
const DOOR = { x: 0, z: -2.55 };
const START = { x: 0, z: 2.1 };
const BAG_SPOTS = [
  { x: 2.3, z: 1.5 },
  { x: -1.7, z: 1.8 },
  { x: 2.15, z: -0.85 },
  { x: -0.15, z: -0.35 },
  { x: 2.45, z: 2.35 },
];
const START_CAMERA: [number, number, number] = [0, 6.2, 7.4];
const START_LOOK: [number, number, number] = [0, 0.4, 0.4];
const START_CAMERA_MOBILE: [number, number, number] = [0, 8.6, 9.4];
const PLAY_CAMERA: [number, number, number] = [0, 10.2, 5.4];
const PLAY_LOOK: [number, number, number] = [0, 0, 0];
const PLAY_CAMERA_MOBILE: [number, number, number] = [0, 13.6, 7.4];
const OVER_CAMERA: [number, number, number] = [3.6, 3.1, 1.4];
const OVER_LOOK: [number, number, number] = [0, 0.85, -2.8];
const OVER_CAMERA_MOBILE: [number, number, number] = [4.4, 4.2, 2.2];

const BLOCKS = [
  { x: -3.15, z: -0.2, w: 1.1, d: 2.2 },
  { x: 3.15, z: 0.4, w: 1.1, d: 1.8 },
  { x: -1.3, z: -1.5, w: 1.3, d: 0.7 },
];

type Phase = "start" | "play" | "over" | "clear";

const GAME_ID = "dock-door";
type TouchDir = { x: number; z: number };
type BagSpec = {
  kind: BagKind;
  weight: number;
  code: string;
  points: number;
};

const BAG_KIND_LABEL: Record<BagKind, string> = {
  standard: "Standard",
  heavy: "Heavy",
  fragile: "Fragile",
  priority: "Priority",
};

function pickCode(exclude: string): string {
  const options = CODE_WORDS.filter((word) => word !== exclude);
  return options[Math.floor(Math.random() * options.length)];
}

function makeBag(tier: number, config: LevelConfig, lastCode: string): BagSpec {
  const roll = Math.random();
  const weights = [
    { kind: "heavy" as BagKind, chance: Math.min(0.15 + tier * 0.03 + config.bias.heavy, 0.35) },
    { kind: "fragile" as BagKind, chance: Math.min(0.12 + tier * 0.04 + config.bias.fragile, 0.4) },
    { kind: "priority" as BagKind, chance: Math.min(0.15 + tier * 0.02 + config.bias.priority, 0.3) },
  ];
  let kind: BagKind = "standard";
  let covered = 0;
  for (const entry of weights) {
    covered += entry.chance;
    if (roll < covered) {
      kind = entry.kind;
      break;
    }
  }
  const baseWeight = kind === "heavy" ? randRange(9, 12) : kind === "standard" ? randRange(2, 5) : randRange(1.5, 6);
  const weight = Math.round((baseWeight + config.weightBoost + tier * randRange(0, 1.2)) * 10) / 10;
  const code = pickCode(lastCode);
  return { kind, weight, code, points: kind === "standard" ? 1 : kind === "priority" ? 2 : 3 };
}

function shuffledSpots(): number[] {
  const order = BAG_SPOTS.map((_, index) => index);
  for (let index = order.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [order[index], order[swap]] = [order[swap], order[index]];
  }
  return order;
}

function prettyCode(code: string): string {
  return code === "" ? "—" : code.toUpperCase();
}

function playerBox(x: number, z: number) {
  return { x: x - PLAYER.w * 0.5, y: z - PLAYER.d * 0.5, w: PLAYER.w, h: PLAYER.d };
}

function blockBox(block: { x: number; z: number; w: number; d: number }) {
  return { x: block.x - block.w * 0.5, y: block.z - block.d * 0.5, w: block.w, h: block.d };
}

function hitsBlock(x: number, z: number) {
  const body = playerBox(x, z);
  return BLOCKS.some((block) => overlaps2(body, blockBox(block)));
}

function near(ax: number, az: number, bx: number, bz: number, range: number) {
  const dx = ax - bx;
  const dz = az - bz;
  return dx * dx + dz * dz <= range * range;
}

function bagSpot(index: number) {
  return BAG_SPOTS[index % BAG_SPOTS.length];
}

function DockDoorCamera({ phase }: { phase: Phase }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const { setOrbitLocked } = useGameCore();

  useLayoutEffect(() => {
    setOrbitLocked(phase !== "start");
    return () => setOrbitLocked(false);
  }, [phase, setOrbitLocked]);

  useFrame(() => {
    const mobile = window.matchMedia("(max-width: 768px)").matches;

    if (phase === "play") {
      const playCamera = mobile ? PLAY_CAMERA_MOBILE : PLAY_CAMERA;
      camera.fov = mobile ? 62 : 46;
      camera.position.set(playCamera[0], playCamera[1], playCamera[2]);
      camera.lookAt(PLAY_LOOK[0], PLAY_LOOK[1], PLAY_LOOK[2]);
      camera.updateProjectionMatrix();
      return;
    }

    const position = phase === "over"
      ? (mobile ? OVER_CAMERA_MOBILE : OVER_CAMERA)
      : (mobile ? START_CAMERA_MOBILE : START_CAMERA);
    const look = phase === "over" ? OVER_LOOK : START_LOOK;
    camera.fov = phase === "over" ? (mobile ? 56 : 48) : (mobile ? 58 : 50);
    camera.position.x += (position[0] - camera.position.x) * 0.08;
    camera.position.y += (position[1] - camera.position.y) * 0.08;
    camera.position.z += (position[2] - camera.position.z) * 0.08;
    camera.lookAt(look[0], look[1], look[2]);
    camera.updateProjectionMatrix();
  });

  return null;
}

export function DockDoorGame() {
  const { pausedRef, playSoundEffect, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const keys = useKeyboardControls();
  const playingRef = useRef(false);
  const playerX = useRef(START.x);
  const playerZ = useRef(START.z);
  const facing = useRef(Math.PI);
  const hasBag = useRef(false);
  const levelRef = useRef(1);
  const bagSpec = useRef<BagSpec | null>(null);
  const bagScale = useRef(1);
  const deliveryCount = useRef(0);
  const spotOrder = useRef<number[]>([]);
  const spotCursor = useRef(0);
  const nearDoor = useRef(false);
  const touch = useRef<TouchDir>({ x: 0, z: 0 });
  const scoreRef = useRef(0);
  const codeRef = useRef("");
  const bagIndex = useRef(0);
  const bag = useRef(bagSpot(0));
  const timeLeft = useRef(LEVELS[0].seconds);
  const doorTimer = useRef(0);
  const shownSecond = useRef(LEVELS[0].seconds);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [level, setLevel] = useState(1);
  const [cleared, setCleared] = useState(false);
  const [playing, setPlaying] = useState(false);
  usePauseGate(playing);
  const [over, setOver] = useState(false);
  const [carrying, setCarrying] = useState(false);
  const [atDoor, setAtDoor] = useState(false);
  const [doorOpen, setDoorOpen] = useState(false);
  const [lastBag, setLastBag] = useState<BagSpec | null>(null);
  const [bagScaleDraw, setBagScaleDraw] = useState(1);
  const [seconds, setSeconds] = useState(LEVELS[0].seconds);
  const [bagDraw, setBagDraw] = useState(bagSpot(0));
  const [draw, setDraw] = useState({ x: START.x, z: START.z, facing: Math.PI });
  const phase: Phase = over ? "over" : cleared ? "clear" : playing ? "play" : "start";
  const fieldRef = useRef<HTMLInputElement>(null);

  const syncView = () => {
    setDraw({ x: playerX.current, z: playerZ.current, facing: facing.current });
    setCarrying(hasBag.current);
    setAtDoor(nearDoor.current);
    setBagDraw({ x: bag.current.x, z: bag.current.z });
  };

  const spawnBag = () => {
    const config = levelConfig(levelRef.current);
    const tier = Math.floor(deliveryCount.current / TIER_SIZE);
    const previous = bagSpec.current;
    const spec = makeBag(tier, config, previous?.code ?? "");
    bagSpec.current = spec;
    bagScale.current = clamp(0.8 + spec.weight * 0.045, 0.8, 1.35);
    if (spotCursor.current >= spotOrder.current.length) {
      spotOrder.current = shuffledSpots();
      spotCursor.current = 0;
    }
    const spot = BAG_SPOTS[spotOrder.current[spotCursor.current]];
    spotCursor.current += 1;
    bag.current = spot;
    bagIndex.current += 1;
    hasBag.current = false;
    setBagDraw({ x: bag.current.x, z: bag.current.z });
    setLastBag(spec);
    setBagScaleDraw(bagScale.current);
    return spec;
  };

  const startLevel = (nextLevel: number, carryScore: number) => {
    const config = levelConfig(nextLevel);
    levelRef.current = nextLevel;
    setLevel(nextLevel);
    playerX.current = START.x;
    playerZ.current = START.z;
    facing.current = Math.PI;
    nearDoor.current = false;
    touch.current = { x: 0, z: 0 };
    scoreRef.current = carryScore;
    deliveryCount.current = 0;
    bagIndex.current = 0;
    spotOrder.current = shuffledSpots();
    spotCursor.current = 0;
    bagSpec.current = null;
    codeRef.current = "";
    timeLeft.current = config.seconds;
    doorTimer.current = 0;
    shownSecond.current = config.seconds;
    playingRef.current = true;
    const first = spawnBag();
    setScore(carryScore);
    setSeconds(config.seconds);
    setDoorOpen(false);
    setOver(false);
    setCleared(false);
    setPlaying(true);
    syncView();
    showSnackbar(
      `Level ${nextLevel}: ${config.name} — deliver ${config.quota} bags` +
        (first ? `. First: ${BAG_KIND_LABEL[first.kind]} ${first.weight}kg — code ${prettyCode(first.code)}` : ""),
      2600
    );
  };

  const startGame = () => {
    startLevel(1, 0);
  };

  const nextLevel = () => {
    startLevel(levelRef.current + 1, scoreRef.current);
  };

  const handleStart = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    if (playing) {
      playSoundEffect("/v1/sfx/short/badbip.wav");
      showSnackbar("Game is already in progress!");
      return;
    }
    if (over) return;
    startGame();
  };

  const saveProgress = () => {
    const record = readGameRecord(GAME_ID);
    const nextBest = keepBest(record?.best || 0, scoreRef.current);
    writeGameRecord(GAME_ID, {
      best: nextBest,
      progress: Math.max(record?.progress || 0, levelRef.current),
    });
    setBest(nextBest);
  };

  const endShift = () => {
    playingRef.current = false;
    timeLeft.current = 0;
    shownSecond.current = 0;
    setSeconds(0);
    saveProgress();
    setPlaying(false);
    setOver(true);
    setAtDoor(false);
    setDoorOpen(true);
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar(
      `Shift over on level ${levelRef.current} (${levelConfig(levelRef.current).name}). ${deliveryCount.current} bags for ${toScore(scoreRef.current)} points`
    );
  };

  const clearLevel = () => {
    playingRef.current = false;
    saveProgress();
    setPlaying(false);
    setCleared(true);
    setAtDoor(false);
    setDoorOpen(true);
    playSoundEffect("/v1/sfx/short/cheer.mp3", 0.7);
    showSnackbar(
      `Level ${levelRef.current} clear! ${levelConfig(levelRef.current + 1).name} is next — quota ${levelConfig(levelRef.current + 1).quota}`,
      2600
    );
  };

  const deliverBag = () => {
    const spec = bagSpec.current;
    if (!spec) return;
    const tierBefore = Math.floor(deliveryCount.current / TIER_SIZE);
    scoreRef.current += spec.points;
    deliveryCount.current += 1;
    setScore(scoreRef.current);
    doorTimer.current = DOOR_OPEN;
    setDoorOpen(true);
    codeRef.current = "";
    if (fieldRef.current) fieldRef.current.value = "";
    playSoundEffect("/v1/sfx/short/coinss.mp3", 0.6);
    if (deliveryCount.current >= levelConfig(levelRef.current).quota) {
      clearLevel();
      syncView();
      return;
    }
    spawnBag();
    const next = bagSpec.current;
    const tierAfter = Math.floor(deliveryCount.current / TIER_SIZE);
    if (tierAfter > tierBefore) {
      showSnackbar(`Belt sped up — tier ${tierAfter + 1}. Heavier bags coming`, 2400);
    } else if (spec.kind === "priority") {
      showSnackbar(`Priority delivered +${spec.points}. +${PRIORITY_TIME_BONUS}s on the clock`, 2400);
    } else if (next) {
      showSnackbar(
        `Delivered +${spec.points}. Next: ${BAG_KIND_LABEL[next.kind]} ${next.weight}kg — code ${prettyCode(next.code)}`,
        2400
      );
    } else {
      showSnackbar(`Bag delivered. Score ${scoreRef.current}. Next bag is on the belt`);
    }
    if (spec.kind === "priority") {
      timeLeft.current = Math.min(levelConfig(levelRef.current).seconds, timeLeft.current + PRIORITY_TIME_BONUS);
      shownSecond.current = Math.ceil(timeLeft.current);
      setSeconds(shownSecond.current);
    }
    syncView();
  };

  const tryCode = () => {
    if (!playingRef.current || pausedRef.current || !nearDoor.current) return;
    if (!hasBag.current || !bagSpec.current) {
      showSnackbar("Pick up the next bag first");
      return;
    }
    const typed = (fieldRef.current?.value ?? codeRef.current).trim().toLowerCase();
    if (typed !== bagSpec.current.code) {
      playSoundEffect("/v1/sfx/short/badbip.wav");
      showSnackbar(`Wrong code. This bag's code is ${prettyCode(bagSpec.current.code)}`);
      return;
    }
    deliverBag();
  };

  const holdDir = (x: number, z: number) => {
    touch.current = { x, z };
  };

  useFrame((_, delta) => {
    if (!playingRef.current || pausedRef.current) return;
    const dt = Math.min(delta, 1 / 30);

    timeLeft.current = Math.max(0, timeLeft.current - dt);
    const nextSecond = Math.ceil(timeLeft.current);
    if (nextSecond !== shownSecond.current) {
      shownSecond.current = nextSecond;
      setSeconds(nextSecond);
    }
    if (timeLeft.current <= 0) {
      endShift();
      return;
    }

    if (doorTimer.current > 0) {
      doorTimer.current = Math.max(0, doorTimer.current - dt);
      if (doorTimer.current <= 0) setDoorOpen(false);
    }

    const typing = document.activeElement === fieldRef.current;
    const keyX = typing ? 0 : (keys.moveRight ? 1 : 0) - (keys.moveLeft ? 1 : 0);
    const keyZ = typing ? 0 : (keys.moveBackward ? 1 : 0) - (keys.moveForward ? 1 : 0);
    const axisX = keyX + touch.current.x;
    const axisZ = keyZ + touch.current.z;
    const moveX = clamp(axisX, -1, 1);
    const moveZ = clamp(axisZ, -1, 1);

    if (moveX !== 0 || moveZ !== 0) {
      facing.current = Math.atan2(moveX, moveZ);
      const cargo = bagSpec.current;
      const weightFactor = hasBag.current && cargo ? clamp(1 - cargo.weight * 0.045, 0.45, 1) : 1;
      const effectiveSpeed = SPEED * weightFactor;
      const nextX = clamp(playerX.current + moveX * effectiveSpeed * dt, ROOM.minX, ROOM.maxX);
      let bumpX = false;
      if (!hitsBlock(nextX, playerZ.current)) {
        playerX.current = nextX;
      } else if (hasBag.current && cargo?.kind === "fragile") {
        bumpX = true;
      }
      const nextZ = clamp(playerZ.current + moveZ * effectiveSpeed * dt, ROOM.minZ, ROOM.maxZ);
      let bumpZ = false;
      if (!hitsBlock(playerX.current, nextZ)) {
        playerZ.current = nextZ;
      } else if (hasBag.current && cargo?.kind === "fragile") {
        bumpZ = true;
      }
      if (bumpX || bumpZ) {
        hasBag.current = false;
        playSoundEffect("/v1/sfx/short/badbip.wav");
        showSnackbar("Fragile bag smashed on the shelf. Grab the next one", 2400);
        spawnBag();
      }
    }

    const bagBox = { x: bag.current.x - 0.5, y: bag.current.z - 0.45, w: 1, h: 0.9 };
    if (!hasBag.current && overlaps2(playerBox(playerX.current, playerZ.current), bagBox)) {
      hasBag.current = true;
      const picked = bagSpec.current;
      showSnackbar(
        picked
          ? `${BAG_KIND_LABEL[picked.kind]} bag picked up (${picked.weight}kg). Take it to the dock door`
          : "Bag picked up. Take it to the dock door"
      );
    }

    const doorClose = near(playerX.current, playerZ.current, DOOR.x, DOOR.z, 1.05);
    if (doorClose !== nearDoor.current) {
      nearDoor.current = doorClose;
      if (doorClose && !hasBag.current) showSnackbar("Pick up the next bag first");
      if (doorClose && hasBag.current) showSnackbar("Type the bag code from its tag");
    }

    syncView();
  });

  useLayoutEffect(() => {
    if (cleared) {
      const nextConfig = levelConfig(level + 1);
      setHud(
        <div
          className={styles.gameOver}
          style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}
        >
          <p className={styles.gameOverTitle}>Level {level} clear!</p>
          <p className={styles.gameOverCopy}>
            {levelConfig(level).name} done · {deliveryCount.current} bags · total {toScore(score)}
          </p>
          <p className={styles.gameOverCopy}>
            Next: Level {level + 1} {nextConfig.name} — quota {nextConfig.quota} in {nextConfig.seconds}s
          </p>
          {best > 0 && <p className={styles.gameOverBest}>{toScore(best)}</p>}
          <button className={styles.restart} type="button" onClick={nextLevel}>
            Next level
          </button>
          <button className={styles.restart} type="button" onClick={startGame}>
            Restart from level 1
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
          <p className={styles.gameOverTitle}>Shift over</p>
          <p className={styles.gameOverCopy}>
            Level {level} · {levelConfig(level).name} — {deliveryCount.current} / {levelConfig(level).quota} bags. Points from deliveries
          </p>
          <p className={styles.gameOverScore}>{toScore(score)}</p>
          {best > 0 && <p className={styles.gameOverBest}>{toScore(best)}</p>}
          <button className={styles.restart} type="button" onClick={startGame}>
            Restart
          </button>
        </div>
      );
      return () => setHud(null);
    }

    if (!playing) {
      setHud(null);
      return;
    }

    setHud(
      <div className={styles.hud}>
        <div className={styles.time}>{toScore(seconds)}</div>
        <div className={styles.goal}>
          Level {level} · {levelConfig(level).name} — deliver {deliveryCount.current} / {levelConfig(level).quota} bags
          {lastBag && (
            <span className={styles.manifest}>
              <span className={styles.manifestDot} style={{ background: BAG_COLORS[lastBag.kind] }} />
              {BAG_KIND_LABEL[lastBag.kind]} · {lastBag.weight}kg · code {prettyCode(lastBag.code)} · +{lastBag.points}
            </span>
          )}
        </div>
        <div className={styles.score}>{toScore(score)}</div>
        {best > 0 && <div className={styles.best}>{toScore(best)}</div>}
        <div className={styles.pad}>
          <button
            className={styles.up}
            type="button"
            aria-label="Walk up"
            onPointerDown={(event) => {
              holdDir(0, -1);
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerUp={() => holdDir(0, 0)}
            onPointerCancel={() => holdDir(0, 0)}
            onPointerLeave={() => holdDir(0, 0)}
          >
            ↑
          </button>
          <button
            className={styles.left}
            type="button"
            aria-label="Walk left"
            onPointerDown={(event) => {
              holdDir(-1, 0);
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerUp={() => holdDir(0, 0)}
            onPointerCancel={() => holdDir(0, 0)}
            onPointerLeave={() => holdDir(0, 0)}
          >
            ←
          </button>
          <button
            className={styles.right}
            type="button"
            aria-label="Walk right"
            onPointerDown={(event) => {
              holdDir(1, 0);
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerUp={() => holdDir(0, 0)}
            onPointerCancel={() => holdDir(0, 0)}
            onPointerLeave={() => holdDir(0, 0)}
          >
            →
          </button>
          <button
            className={styles.down}
            type="button"
            aria-label="Walk down"
            onPointerDown={(event) => {
              holdDir(0, 1);
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerUp={() => holdDir(0, 0)}
            onPointerCancel={() => holdDir(0, 0)}
            onPointerLeave={() => holdDir(0, 0)}
          >
            ↓
          </button>
        </div>
        {atDoor && carrying && (
          <form
            className={styles.lock}
            onSubmit={(event) => {
              event.preventDefault();
              tryCode();
            }}
          >
            <p>
              Bag code{lastBag ? ` — ${prettyCode(lastBag.code)}` : ""}
            </p>
            <input
              ref={fieldRef}
              defaultValue=""
              onInput={(event) => {
                const next = event.currentTarget.value.slice(0, 16);
                event.currentTarget.value = next;
                codeRef.current = next;
              }}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              autoFocus
              spellCheck={false}
              inputMode="text"
              enterKeyHint="go"
              aria-label="Bag code"
              placeholder="Tap to type"
            />
            <button type="submit">Unlock</button>
          </form>
        )}
      </div>
    );

    return () => setHud(null);
  }, [atDoor, best, carrying, cleared, lastBag, level, over, playing, score, seconds, setHud]);

  useLayoutEffect(() => {
    if (!playing || !atDoor || !carrying) return;
    fieldRef.current?.focus();
  }, [atDoor, carrying, playing]);

  return (
    <>
      <DockDoorCamera phase={phase} />
      <SolidBox args={[8.2, 0.16, 7.2]} color="#f3efe6" position={[0, -0.08, 0]} />
      <SolidBox args={[8.2, 1.4, 0.2]} color="#d9dde3" position={[0, 0.7, -3.55]} />
      <SolidBox
        args={[8.2, 1.4, 0.2]}
        color="#d9dde3"
        position={[0, 0.7, 3.55]}
        opacity={0.5}
        castShadow={false}
      />
      <SolidBox args={[0.2, 1.4, 7.2]} color="#d9dde3" position={[-4.05, 0.7, 0]} />
      <SolidBox args={[0.2, 1.4, 7.2]} color="#d9dde3" position={[4.05, 0.7, 0]} />
      <SolidBox args={[1.8, 0.08, 0.42]} color="#8d99a6" position={[2.45, 0.12, 2.35]} />
      <SolidBox args={[0.18, 0.18, 0.18]} color="#5c6770" position={[1.65, 0.2, 2.35]} />
      <SolidBox args={[0.18, 0.18, 0.18]} color="#5c6770" position={[3.25, 0.2, 2.35]} />
      {BLOCKS.map((block) => (
        <SolidBox
          key={`${block.x}-${block.z}`}
          args={[block.w, 0.8, block.d]}
          color="#e8d2b0"
          position={[block.x, 0.4, block.z]}
        />
      ))}
      <DockDoor open={doorOpen || phase === "over"} />
      {!carrying && phase !== "over" && phase !== "clear" && (
        <LastBag
          x={bagDraw.x}
          z={bagDraw.z}
          kind={lastBag?.kind ?? "standard"}
          scale={bagScaleDraw}
          code={lastBag?.code ?? ""}
        />
      )}
      <Pip
        x={draw.x}
        z={draw.z}
        facing={draw.facing}
        carrying={carrying && phase !== "start"}
        bagKind={lastBag?.kind ?? "standard"}
        bagScale={bagScaleDraw}
      />
      <Text
        color="#123"
        fontSize={0.22}
        position={[-3.15, 0.88, -0.2]}
        rotation={[-Math.PI / 2, 0, 0]}
        anchorX="center"
      >
        CODES
      </Text>
      {phase === "start" && (
        <>
          <SolidBox
            args={[1.7, 0.32, 0.7]}
            color="#0099ff"
            position={[0, 0.22, 0.7]}
            onClick={handleStart}
          />
          <Text
            color="#0099ff"
            fontSize={0.2}
            position={[0, 0.08, 1.35]}
            rotation={[-Math.PI / 2, 0, 0]}
            anchorX="center"
            onClick={handleStart}
          >
            Click the BLUE Button to Play
          </Text>
          <Text
            color="#456"
            fontSize={0.18}
            maxWidth={3.4}
            textAlign="center"
            position={[-1.7, 0.08, 2.15]}
            rotation={[-Math.PI / 2, 0, 0]}
            anchorX="center"
          >
            {"The belt is quiet.\nStart the shift and send bags through the door.\nEach bag has its own code, weight, and kind."}
          </Text>
        </>
      )}
    </>
  );
}

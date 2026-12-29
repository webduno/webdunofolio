"use client";

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { Vector3, type Group, type PerspectiveCamera } from "three";
import { damp, keepBest, toScore } from "@/lib/v1/math/scalar.js";
import { readGameRecord, writeGameRecord } from "@/lib/v1/storage";
import { unlockAchievements } from "@/lib/v1/achievements";
import { GameHud } from "@/components/v1/GameHud";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore, usePauseGate } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import {
  CAPACITY,
  LIQUIDS,
  addBottle,
  canPour,
  hasMoves,
  isSolvable,
  isSolved,
  makeLevel,
  mixBottles,
  pour,
  revealTop,
  stageFor,
  type Bottle,
  type Level,
} from "./bottleSortLogic";
import { BottleBowling } from "./BottleBowling";
import type { Prize } from "./bottleBowlingLogic";
import styles from "./bottle-sort.module.css";

const UNIT = 0.42;
const LIQUID_W = 0.58;
const GLASS_W = 0.74;
const GLASS_BASE = 0.08;
const BODY_H = GLASS_BASE + CAPACITY * UNIT + 0.14;
const NECK_H = 0.24;
const BOTTLE_H = BODY_H + NECK_H;
const SPACING = 1.15;
const ROW_GAP = 2.9;
const LIFT = 0.4;
const POUR_REACH = 1.9;
const POUR_TILT = 1.25;
const POUR_TIME = 0.75;
const TRANSFER_AT = 0.4;
const CLEAR_DELAY = 1.1;
const RESETS = 3;
const POWERUPS = { undo: 0, mix: 0, bottle: 0 };
const BONUS_EVERY = 3;
const GLASS = "#b4c0ce";
const HIDDEN = "#1b1f24";
const GAME_ID = "bottle-sort";

type BottleSave = {
  level: number;
  score: number;
  board: Level;
  levelStart: Level;
  resets: number;
  powers: Powerups;
  bonus: boolean;
};

function isBottleSave(value: unknown): value is BottleSave {
  if (!value || typeof value !== "object") return false;
  const save = value as Partial<BottleSave>;
  return (
    typeof save.level === "number" &&
    typeof save.score === "number" &&
    !!save.board &&
    Array.isArray(save.board.bottles) &&
    !!save.levelStart &&
    Array.isArray(save.levelStart.bottles)
  );
}

type Phase = "start" | "play" | "over";
type Powerups = typeof POWERUPS;
type Pour = { from: number; to: number; timer: number; done: boolean };
type Layout = { slots: [number, number][]; width: number; height: number; centerY: number };
type View = {
  position: [number, number, number];
  look: [number, number, number];
  fov: number;
};

function layoutFor(count: number, aspect: number): Layout {
  const maxPerRow = aspect < 0.8 ? 4 : 6;
  const rows = Math.ceil(count / maxPerRow);
  const perRow = Math.ceil(count / rows);
  const slots = Array.from({ length: count }, (_, index): [number, number] => {
    const row = Math.floor(index / perRow);
    const inRow = row === rows - 1 ? count - perRow * (rows - 1) : perRow;
    const column = index % perRow;
    return [(column - (inRow - 1) / 2) * SPACING, (rows - 1 - row) * ROW_GAP];
  });
  const height = (rows - 1) * ROW_GAP + BOTTLE_H;
  return { slots, width: perRow * SPACING, height, centerY: height / 2 };
}

function fitDistance(layout: Layout, aspect: number, fov: number) {
  const tan = Math.tan((fov * Math.PI) / 360);
  const high = (layout.height / 2 + 1.4) / tan;
  const wide = (layout.width / 2 + 0.8) / (tan * aspect);
  return Math.max(high, wide);
}

function cameraView(phase: Phase, layout: Layout, aspect: number): View {
  const fov = aspect < 0.8 ? 60 : 50;
  const distance = fitDistance(layout, aspect, fov);
  const centerY = layout.centerY;

  if (phase === "start") {
    return {
      position: [distance * 0.4, centerY + 2.2, distance * 1.05 + 1],
      look: [0, centerY - 0.4, 1],
      fov,
    };
  }

  if (phase === "play") {
    return { position: [0, centerY + 0.8, distance], look: [0, centerY + 0.3, 0], fov };
  }

  return {
    position: [0, centerY + distance * 0.9, distance * 0.55],
    look: [0, centerY * 0.4, 0],
    fov,
  };
}

function bottlePose(index: number, slots: [number, number][], lifted: boolean, active: Pour | null) {
  const [x, y] = slots[index];
  if (active && active.from === index) {
    const [targetX, targetY] = slots[active.to];
    const side = x <= targetX ? -1 : 1;
    return { x: targetX + side * POUR_REACH, y: targetY + BOTTLE_H, tilt: side * POUR_TILT };
  }
  return { x, y: lifted ? y + LIFT : y, tilt: 0 };
}

function SortCamera({ phase, layout }: { phase: Phase; layout: Layout }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const aspect = useThree((state) => state.size.width / state.size.height);
  const look = useRef(new Vector3(0, 1, 0));

  // R3F cameras are updated in place inside useFrame.
  // eslint-disable-next-line react-hooks/immutability
  useFrame(() => {
    const view = cameraView(phase, layout, aspect);
    // eslint-disable-next-line react-hooks/immutability
    camera.fov += (view.fov - camera.fov) * 0.08;
    // eslint-disable-next-line react-hooks/immutability
    camera.position.x += (view.position[0] - camera.position.x) * 0.08;
    camera.position.y += (view.position[1] - camera.position.y) * 0.08;
    camera.position.z += (view.position[2] - camera.position.z) * 0.08;
    look.current.x += (view.look[0] - look.current.x) * 0.08;
    look.current.y += (view.look[1] - look.current.y) * 0.08;
    look.current.z += (view.look[2] - look.current.z) * 0.08;
    camera.lookAt(look.current);
    camera.updateProjectionMatrix();
  });

  return null;
}

function BottleView({
  index,
  bottle,
  hidden,
  slots,
  lifted,
  pourRef,
  onTap,
}: {
  index: number;
  bottle: Bottle;
  hidden: number;
  slots: [number, number][];
  lifted: boolean;
  pourRef: RefObject<Pour | null>;
  onTap: (index: number) => void;
}) {
  const group = useRef<Group>(null);
  const [startX, startY] = slots[index];

  useFrame((_, delta) => {
    const body = group.current;
    if (!body) return;
    const dt = Math.min(delta, 1 / 30);
    const pose = bottlePose(index, slots, lifted, pourRef.current);
    body.position.x = damp(body.position.x, pose.x, 12, dt);
    body.position.y = damp(body.position.y, pose.y, 12, dt);
    body.rotation.z = damp(body.rotation.z, pose.tilt, 12, dt);
  });

  const handleTap = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    onTap(index);
  };

  return (
    <group ref={group} position={[startX, startY, 0]} onClick={handleTap}>
      <SolidBox args={[GLASS_W, GLASS_BASE, GLASS_W]} color={GLASS} position={[0, GLASS_BASE / 2, 0]} />
      {bottle.map((color, level) => (
        <SolidBox
          key={level}
          args={[LIQUID_W, UNIT, LIQUID_W]}
          color={level < hidden ? HIDDEN : LIQUIDS[color]}
          position={[0, GLASS_BASE + UNIT * (level + 0.5), 0]}
          castShadow={false}
        />
      ))}
      <SolidBox
        args={[GLASS_W, BODY_H, GLASS_W]}
        color={GLASS}
        position={[0, BODY_H / 2, 0]}
        opacity={0.22}
        castShadow={false}
      />
      <SolidBox
        args={[0.34, NECK_H, 0.34]}
        color={lifted ? "#0099ff" : GLASS}
        position={[0, BODY_H + NECK_H / 2, 0]}
        opacity={lifted ? 1 : 0.35}
        castShadow={false}
      />
    </group>
  );
}

export function BottleSortGame() {
  const { pausedRef, playSoundEffect, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const aspect = useThree((state) => state.size.width / state.size.height);
  const boardRef = useRef<Level>({ bottles: [], hidden: [] });
  const levelStart = useRef<Level>({ bottles: [], hidden: [] });
  const selectedRef = useRef<number | null>(null);
  const pourRef = useRef<Pour | null>(null);
  const clearTimer = useRef(0);
  const levelRef = useRef(1);
  const resetsRef = useRef(RESETS);
  const powersRef = useRef<Powerups>(POWERUPS);
  const historyRef = useRef<Level[]>([]);
  const scoreRef = useRef(0);
  const playingRef = useRef(false);
  const [board, setBoard] = useState<Level>(() => makeLevel(1));
  const bottles = board.bottles;
  const [selected, setSelected] = useState<number | null>(null);
  const [level, setLevel] = useState(1);
  const [resets, setResets] = useState(RESETS);
  const [powers, setPowers] = useState<Powerups>(POWERUPS);
  const [canUndo, setCanUndo] = useState(false);
  const [bonus, setBonus] = useState(false);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [playing, setPlaying] = useState(false);
  usePauseGate(playing);
  const [gameOver, setGameOver] = useState(false);
  const phase: Phase = gameOver ? "over" : playing ? "play" : "start";
  const layout = layoutFor(bottles.length, aspect);
  const floorWidth = layout.width + 1.2;
  const shelfRows = layout.slots
    .map(([, y]) => y)
    .filter((y, index, rows) => y > 0 && rows.indexOf(y) === index);

  const persistRun = (bonusNow: boolean) => {
    if (!playingRef.current) return;
    const reached = Math.max(readGameRecord(GAME_ID)?.progress || 0, levelRef.current);
    writeGameRecord<BottleSave>(GAME_ID, {
      progress: reached,
      save: {
        level: levelRef.current,
        score: scoreRef.current,
        board: boardRef.current,
        levelStart: levelStart.current,
        resets: resetsRef.current,
        powers: powersRef.current,
        bonus: bonusNow,
      },
    });
  };

  const showBoard = (next: Level, bonusNow = false) => {
    boardRef.current = next;
    setBoard(next);
    persistRun(bonusNow);
  };

  const select = (index: number | null) => {
    selectedRef.current = index;
    setSelected(index);
  };

  const setHistory = (next: Level[]) => {
    historyRef.current = next;
    setCanUndo(next.length > 0);
  };

  const spendPower = (kind: keyof Powerups) => {
    powersRef.current = { ...powersRef.current, [kind]: powersRef.current[kind] - 1 };
    setPowers(powersRef.current);
  };

  const canRecover = () => {
    const power = powersRef.current;
    if (resetsRef.current > 0 || power.mix > 0 || power.bottle > 0) return true;
    return power.undo > 0 && historyRef.current.length > 0;
  };

  const dealLevel = (nextLevel: number) => {
    const next = makeLevel(nextLevel);
    levelRef.current = nextLevel;
    levelStart.current = next;
    pourRef.current = null;
    setHistory([]);
    select(null);
    setLevel(nextLevel);
    showBoard(next);
    const stage = stageFor(nextLevel);
    if (stage.mystery) showSnackbar(`Level ${nextLevel}: hidden colors`, 2400);
    else if (stage.spare === 1) showSnackbar(`Level ${nextLevel}: one spare bottle`, 2400);
    persistRun(false);
  };

  const handleStart = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    if (playing) {
      playSoundEffect("/v1/sfx/short/badbip.wav");
      showSnackbar("Game is already in progress!");
      return;
    }
    startGame();
  };

  const startGame = () => {
    scoreRef.current = 0;
    resetsRef.current = RESETS;
    powersRef.current = POWERUPS;
    clearTimer.current = 0;
    playingRef.current = true;
    dealLevel(1);
    setScore(0);
    setResets(RESETS);
    setPowers(POWERUPS);
    setBonus(false);
    setGameOver(false);
    setPlaying(true);
    showSnackbar("Tap a bottle, then tap where to pour");
  };

  const endGame = (message = "No moves left") => {
    playingRef.current = false;
    pourRef.current = null;
    select(null);
    const nextBest = keepBest(readGameRecord(GAME_ID)?.best || 0, scoreRef.current);
    const reached = Math.max(readGameRecord(GAME_ID)?.progress || 0, levelRef.current);
    writeGameRecord(GAME_ID, { best: nextBest, progress: reached, save: null });
    setBest(nextBest);
    setPlaying(false);
    setGameOver(true);
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar(message);
  };

  const giveUp = () => {
    if (!playingRef.current || pausedRef.current || pourRef.current || clearTimer.current > 0) return;
    endGame("You gave up");
  };

  const resetLevel = () => {
    if (!playingRef.current || pausedRef.current || pourRef.current || clearTimer.current > 0) return;
    if (resetsRef.current <= 0) return;
    resetsRef.current -= 1;
    setResets(resetsRef.current);
    setHistory([]);
    select(null);
    showBoard(levelStart.current);
    showSnackbar(`Level reset. ${resetsRef.current} left`);
  };

  const undoStep = () => {
    if (!playingRef.current || pausedRef.current || pourRef.current || clearTimer.current > 0) return;
    const previous = historyRef.current[historyRef.current.length - 1];
    if (powersRef.current.undo <= 0 || !previous) return;
    spendPower("undo");
    setHistory(historyRef.current.slice(0, -1));
    select(null);
    showBoard(previous);
    showSnackbar(`Undo. ${powersRef.current.undo} left`);
  };

  const mixColors = () => {
    if (!playingRef.current || pausedRef.current || pourRef.current || clearTimer.current > 0) return;
    if (powersRef.current.mix <= 0) return;
    spendPower("mix");
    setHistory([]);
    select(null);
    showBoard(mixBottles(boardRef.current));
    showSnackbar("Colors mixed");
    settlePour();
  };

  const addSpare = () => {
    if (!playingRef.current || pausedRef.current || pourRef.current || clearTimer.current > 0) return;
    if (powersRef.current.bottle <= 0) return;
    spendPower("bottle");
    setHistory(historyRef.current.map(addBottle));
    levelStart.current = addBottle(levelStart.current);
    select(null);
    showBoard(addBottle(boardRef.current));
    showSnackbar("Extra bottle added");
  };

  const finishBonus = (prize: Prize) => {
    if (!playingRef.current) return;
    const power = powersRef.current;
    powersRef.current = {
      undo: power.undo + prize.undo,
      mix: power.mix + prize.mix,
      bottle: power.bottle + prize.bottle,
    };
    setPowers(powersRef.current);
    resetsRef.current += prize.reset;
    setResets(resetsRef.current);
    scoreRef.current += prize.score;
    setScore(scoreRef.current);
    setBonus(false);
    dealLevel(levelRef.current + 1);
  };

  useEffect(() => {
    const record = readGameRecord<BottleSave>(GAME_ID);
    if (record?.best) setBest(record.best);
    const save = record?.save;
    if (!isBottleSave(save)) return;

    levelRef.current = save.level;
    levelStart.current = save.levelStart;
    scoreRef.current = save.score;
    resetsRef.current = save.resets;
    powersRef.current = { ...POWERUPS, ...save.powers };
    pourRef.current = null;
    clearTimer.current = 0;
    playingRef.current = true;
    setLevel(save.level);
    setScore(save.score);
    setResets(save.resets);
    setPowers(powersRef.current);
    setBonus(!!save.bonus);
    setGameOver(false);
    setPlaying(true);
    setHistory([]);
    select(null);
    showBoard(save.board, !!save.bonus);
    showSnackbar(`Welcome back. Level ${save.level}`);
    // Restores once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tapBottle = (index: number) => {
    if (!playingRef.current || pausedRef.current || pourRef.current || clearTimer.current > 0) return;
    const current = boardRef.current.bottles;
    const picked = selectedRef.current;

    if (picked === null) {
      if (current[index].length) select(index);
      return;
    }

    if (picked === index) {
      select(null);
      return;
    }

    if (!canPour(current, picked, index)) {
      select(current[index].length ? index : null);
      return;
    }

    select(null);
    setHistory([...historyRef.current, boardRef.current]);
    pourRef.current = { from: picked, to: index, timer: 0, done: false };
  };

  const settlePour = () => {
    const current = boardRef.current.bottles;
    if (isSolved(current)) {
      scoreRef.current += 1;
      setScore(scoreRef.current);
      clearTimer.current = CLEAR_DELAY;
      showSnackbar(`Level ${levelRef.current} clear`);
      // Trophy shelf: first sort, a level-5 milestone, and hidden-color
      // stages (stageFor flags them; level 6 is the first mystery stage).
      const trophyIds = ["bs-first-pour", "site-first-step"];
      if (levelRef.current >= 5) trophyIds.push("bs-level-5");
      if (stageFor(levelRef.current).mystery) trophyIds.push("bs-hidden-colors");
      unlockAchievements(trophyIds);
      return;
    }

    if (canRecover()) {
      if (hasMoves(current)) return;
      showSnackbar("Stuck. Use Reset or a power-up", 2600);
      return;
    }
    if (!hasMoves(current)) {
      endGame();
      return;
    }
    if (isSolvable(current, true)) return;
    endGame("No way to solve this board");
  };

  useFrame((_, delta) => {
    if (!playingRef.current || pausedRef.current) return;
    const dt = Math.min(delta, 1 / 30);

    if (clearTimer.current > 0) {
      clearTimer.current -= dt;
      if (clearTimer.current > 0) return;
      if (levelRef.current % BONUS_EVERY === 0) {
        select(null);
        setBonus(true);
        persistRun(true);
        return;
      }
      dealLevel(levelRef.current + 1);
      return;
    }

    const active = pourRef.current;
    if (!active) return;
    active.timer += dt;
    if (!active.done && active.timer >= TRANSFER_AT) {
      active.done = true;
      const poured = pour(boardRef.current.bottles, active.from, active.to);
      showBoard({ bottles: poured, hidden: revealTop(boardRef.current.hidden, poured, active.from) });
    }
    if (active.timer < POUR_TIME) return;
    pourRef.current = null;
    settlePour();
  });

  useLayoutEffect(() => {
    if (gameOver) {
      setHud(
        <div
          className={styles.gameOver}
          style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}
        >
          <p className={styles.gameOverTitle}>Game over</p>
          <p className={styles.gameOverCopy}>No moves left on level {level}</p>
          <p className={styles.gameOverScore}>{toScore(score)}</p>
          {best > 0 && <p className={styles.gameOverBest}>{toScore(best)}</p>}
          <button className={styles.restart} type="button" onClick={startGame}>
            Restart
          </button>
        </div>
      );
      return () => setHud(null);
    }

    if (!playing || bonus) return;

    const stage = stageFor(level);
    const levelTag = stage.mystery ? "Hidden" : stage.spare === 1 ? "1 spare" : null;

    setHud(
      <div className={styles.hud}>
        <div className="game-hud">
          <div className="game-hud-score">{toScore(score)}</div>
          {best > 0 && <div className="game-hud-best">{toScore(best)}</div>}
        </div>
        <div className={styles.level}>
          Level {level}
          {levelTag && <span className={styles.levelTag}>{levelTag}</span>}
        </div>
        <div className={styles.powerups}>
          <button
            className={styles.power}
            type="button"
            disabled={powers.undo <= 0 || !canUndo}
            onClick={undoStep}
          >
            Undo {powers.undo}
          </button>
          <button className={styles.power} type="button" disabled={powers.mix <= 0} onClick={mixColors}>
            Mix {powers.mix}
          </button>
          <button
            className={styles.power}
            type="button"
            disabled={powers.bottle <= 0}
            onClick={addSpare}
          >
            + Bottle {powers.bottle}
          </button>
        </div>
        {resets > 0 ? (
          <button className={styles.reset} type="button" onClick={resetLevel}>
            Reset {resets}
          </button>
        ) : (
          <button className={styles.reset} type="button" onClick={giveUp}>
            Give up
          </button>
        )}
      </div>
    );
    return () => setHud(null);
  }, [best, bonus, canUndo, gameOver, level, playing, powers, resets, score, setHud]);

  return (
    <>
      {phase === "start" ? <GameHud score={0} best={best} playing={false} prompt="Sort" /> : null}
      <SolidBox args={[floorWidth + 8, 0.2, 9]} color="#e8d2b0" position={[0, -0.1, 0.6]} />
      {bonus ? (
        <BottleBowling score={score} best={best} onDone={finishBonus} />
      ) : (
        <>
          <SortCamera phase={phase} layout={layout} />
          {shelfRows.map((y) => (
            <SolidBox
              key={y}
              args={[floorWidth, 0.16, 1.1]}
              color="#9aa3ad"
              position={[0, y - 0.08, 0]}
            />
          ))}
          {shelfRows.length > 0 &&
            [-1, 1].map((side) => (
              <SolidBox
                key={side}
                args={[0.16, shelfRows[0], 0.16]}
                color="#9aa3ad"
                position={[side * (floorWidth / 2 - 0.08), shelfRows[0] / 2, -0.47]}
              />
            ))}
          {bottles.map((bottle, index) => (
            <BottleView
              key={index}
              index={index}
              bottle={bottle}
              hidden={board.hidden[index] ?? 0}
              slots={layout.slots}
              lifted={selected === index}
              pourRef={pourRef}
              onTap={tapBottle}
            />
          ))}
        </>
      )}
      {phase === "start" && (
        <>
          <SolidBox
            args={[1.4, 0.28, 0.7]}
            color="#0099ff"
            position={[0, 0.14, 2.2]}
            onClick={handleStart}
          />
          <Text
            color="#123"
            fontSize={0.22}
            position={[0, 0.6, 2.2]}
            anchorX="center"
            onClick={handleStart}
          >
            Click the BLUE Button to Play
          </Text>
        </>
      )}
    </>
  );
}

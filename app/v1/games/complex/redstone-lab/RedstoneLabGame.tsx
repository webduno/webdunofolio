// RedstoneLabGame — wiring only: board state → simulation step → render.
// Build on a 12×12 grid with the element catalogue, watch power settle live,
// and light every lamp to clear the level. The camera is fully free:
// OrbitControls (rotate/zoom/pan) plus Top / Iso / Side presets and an
// auto-spin toggle. Placing locks orbit only while the pointer is down.

"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Text } from "@react-three/drei";
import { keepBest, toScore } from "@/lib/v1/math/scalar.js";
import { readGameRecord, writeGameRecord } from "@/lib/v1/storage";
import { unlockAchievements } from "@/lib/v1/achievements";
import { GameHud } from "@/components/v1/GameHud";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore, usePauseGate } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import { ERASE_TOOL, ELEMENTS, ROLE_LABELS, SHOP_ELEMENTS, elementById, isRotatable, isToggle, type ToolId } from "./logic/elements";
import {
  GRID,
  allLampsLit,
  cloneGrid,
  countLamps,
  emptyGrid,
  lampStates,
  simulate,
  type Grid,
} from "./logic/simulation";
import { levelConfig } from "./logic/levels";
import { BoardBase, CAMERA_MODES, CameraRig, CellBlock, HoverGhost, TILE, toWorld, type CameraMode } from "./CircuitActors";
import styles from "./redstone-lab.module.css";

const GAME_ID = "redstone-lab";
const BAD = "/v1/sfx/short/badbip.wav";
const SFX = {
  start: "/v1/sfx/short/start.mp3",
  build: "/v1/sfx/short/bop.mp3",
  place: "/v1/sfx/short/clicky.mp3",
  coins: "/v1/sfx/short/coinss.mp3",
  click: "/v1/sfx/short/clicky.mp3",
  error: "/v1/sfx/short/errorbip.mp3",
  door: "/v1/sfx/short/wdoor.mp3",
  cheer: "/v1/sfx/short/cheer.mp3",
  line: "/v1/sfx/short/goodbip.wav",
};

type Phase = "start" | "build" | "clear" | "over";
type Save = { level: number; grid: Grid; cash: number; score: number; tool: ToolId; rot: number; camera: CameraMode; spin: boolean };

function buildBoard(level: number): Grid {
  const grid = emptyGrid();
  levelConfig(level).place(grid);
  return grid;
}

function goldFor(level: number) {
  return levelConfig(level).budget;
}

function scoreFor(level: number, cashLeft: number) {
  return levelConfig(level).bonus + Math.max(0, Math.floor(cashLeft));
}

export function RedstoneLabGame() {
  const { pausedRef, playSoundEffect, setOrbitLocked, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();

  const gridRef = useRef<Grid>(buildBoard(1));
  const cashRef = useRef(goldFor(1));
  const scoreRef = useRef(0);
  const levelRef = useRef(1);
  const toolRef = useRef<ToolId>("wire");
  const rotRef = useRef(0);
  const cameraRef = useRef<CameraMode>("orbit");
  const spinRef = useRef(false);
  const draggingRef = useRef(false);
  const dragToolRef = useRef<ToolId>("wire");
  const clearedRef = useRef(false);
  const phaseRef = useRef<Phase>("start");
  // Achievement bookkeeping (shared shelf in lib/v1/achievements).
  // Camera views visited this session (orbit counts from the start), plus a
  // separate spin flag — spin is a toggle, not a CameraMode.
  const cameraSeenRef = useRef<Set<CameraMode>>(new Set(["orbit"]));
  const spinSeenRef = useRef(false);
  const flipsRef = useRef(0);

  const [phase, setPhase] = useState<Phase>("start");
  const [grid, setGrid] = useState<Grid>(() => buildBoard(1));
  const [cash, setCash] = useState(() => goldFor(1));
  const [score, setScore] = useState(0);
  const [level, setLevel] = useState(1);
  const [tool, setTool] = useState<ToolId>("wire");
  const [rot, setRot] = useState(0);
  const [cameraMode, setCameraMode] = useState<CameraMode>("orbit");
  const [spin, setSpin] = useState(false);
  const [hover, setHover] = useState<{ x: number; z: number } | null>(null);
  const [best, setBest] = useState(0);
  usePauseGate(phase === "build");

  const power = useMemo(() => simulate(grid), [grid]);
  const lamps = useMemo(() => lampStates(grid, power), [grid, power]);
  const litCount = lamps.filter((lamp) => lamp.lit).length;
  const cfg = levelConfig(level);
  const toolDef = tool === ERASE_TOOL ? null : elementById(tool);
  const selectedDef = toolDef ?? ELEMENTS[0];
  // Per-level shop: fixtures are never sold, and a level may hide tools it
  // hasn't taught yet (cfg.shop) so its lesson can't be bypassed.
  const shopElements = cfg.shop
    ? SHOP_ELEMENTS.filter((element) => cfg.shop?.includes(element.id))
    : SHOP_ELEMENTS;
  const shopAllows = (id: ToolId) =>
    id === ERASE_TOOL || shopElements.some((element) => element.id === id);

  const setCashBoth = (next: number) => {
    cashRef.current = next;
    setCash(next);
  };

  const setPhaseBoth = (next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  };

  // Unlock trophies on the shared shelf; the global AchievementToast
  // announces whatever landed (lib/v1/achievements).
  const announceAchievements = (ids: string[]) => unlockAchievements(ids);

  const clearLevel = () => {
    if (clearedRef.current) return;
    clearedRef.current = true;
    const clearedLevel = levelRef.current;
    const gain = scoreFor(clearedLevel, cashRef.current);
    // Trophy shelf: first clear, the gate lesson of THIS level, level
    // milestones, and a clean solve ($20+ left).
    const trophyIds = ["rs-first-spark", "site-first-step"];
    if (clearedLevel === 2) trophyIds.push("rs-long-haul");
    if (clearedLevel === 3) trophyIds.push("rs-twin-lamps");
    if (clearedLevel === 4) trophyIds.push("rs-dark-room");
    if (clearedLevel === 5) trophyIds.push("rs-signal-relay");
    if (clearedLevel === 6) trophyIds.push("rs-caldera");
    if (clearedLevel === 7) trophyIds.push("rs-double-lock");
    if (clearedLevel === 8) trophyIds.push("rs-either-or");
    if (clearedLevel === 9) trophyIds.push("rs-locked-out");
    if (clearedLevel === 10) trophyIds.push("rs-double-dark");
    if (clearedLevel === 11) trophyIds.push("rs-vault");
    if (clearedLevel === 12) trophyIds.push("rs-grand-circuit");
    if (clearedLevel >= 5) trophyIds.push("rs-master-builder");
    if (clearedLevel >= 10) trophyIds.push("rs-circuit-bend", "site-decade");
    if (cashRef.current >= 20) trophyIds.push("rs-clean-solve");
    if (cfg.budget <= 5) trophyIds.push("rs-thrifty");
    announceAchievements(trophyIds);
    scoreRef.current += gain;
    setScore(scoreRef.current);
    const record = readGameRecord(GAME_ID);
    const nextBest = keepBest(record?.best || 0, scoreRef.current);
    setBest(nextBest);
    writeGameRecord(GAME_ID, {
      best: nextBest,
      progress: levelRef.current,
      save: { level: levelRef.current, grid: gridRef.current, cash: cashRef.current, score: scoreRef.current, tool: toolRef.current, rot: rotRef.current, camera: cameraRef.current, spin: spinRef.current } satisfies Save,
    });
    setPhaseBoth("clear");
    playSoundEffect(SFX.cheer, 0.6);
    showSnackbar(`Level ${levelRef.current} clear — +${gain}`, 3000);
  };

  useEffect(() => {
    if (phase !== "build") return;
    if (allLampsLit(grid, power)) {
      // Small delay so the last lamp's glow lands before the overlay.
      const timer = window.setTimeout(clearLevel, 650);
      return () => window.clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grid, power, phase]);

  const loadLevel = (nextLevel: number, keepScore: boolean) => {
    const board = buildBoard(nextLevel);
    levelRef.current = nextLevel;
    clearedRef.current = false;
    gridRef.current = board;
    setGrid(cloneGrid(board));
    setCashBoth(goldFor(nextLevel));
    // A tool this level doesn't sell can't stay selected.
    const nextShop = levelConfig(nextLevel).shop;
    const nextAllowed =
      nextShop === undefined || toolRef.current === ERASE_TOOL || nextShop.includes(toolRef.current);
    if (!nextAllowed) {
      toolRef.current = "wire";
      setTool("wire");
    }
    if (!keepScore) {
      scoreRef.current = 0;
      setScore(0);
    }
    setLevel(nextLevel);
    setPhaseBoth("build");
    const c = levelConfig(nextLevel);
    showSnackbar(`Level ${c.level}: ${c.name} — ${c.goal}`, 3000);
    playSoundEffect(SFX.start, 0.5);
  };

  const startGame = () => {
    loadLevel(readGameRecord<Save>(GAME_ID)?.progress ?? 1, false);
  };

  const nextLevel = () => {
    loadLevel(levelRef.current + 1, true);
  };

  const restartRun = () => {
    loadLevel(1, false);
  };

  const handleStart = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    if (phase === "build") {
      playSoundEffect(BAD);
      showSnackbar("Game is already in progress!");
      return;
    }
    startGame();
  };

  const applyToCell = (x: number, z: number, toolId: ToolId) => {
    if (pausedRef.current || phaseRef.current !== "build") return;
    const current = gridRef.current[z][x];
    if (current.fixed) {
      showSnackbar("That block is fixed by the level", 1200);
      return;
    }
    const def = toolId === ERASE_TOOL ? null : elementById(toolId);
    if (!def && toolId !== ERASE_TOOL) return;
    // A tool the level doesn't sell can't be placed (also guards stray
    // drags after a level switch with a stale tool selected).
    if (!shopAllows(toolId)) return;

    if (toolId === ERASE_TOOL) {
      if (!current.el) return;
      const refund = Math.floor((elementById(current.el)?.cost ?? 0) / 2);
      const next = cloneGrid(gridRef.current);
      next[z][x] = { el: null, rot: 0, on: false, fixed: false };
      gridRef.current = next;
      setGrid(cloneGrid(next));
      if (refund > 0) setCashBoth(cashRef.current + refund);
      playSoundEffect(SFX.build, 0.5);
      return;
    }

    if (!def) return;
    if (cashRef.current < def.cost) {
      playSoundEffect(SFX.error, 0.5);
      showSnackbar("Not enough cash for " + def.name, 1600);
      return;
    }
    if (current.el === def.id) return;
    const next = cloneGrid(gridRef.current);
    next[z][x] = { el: def.id, rot: rotRef.current, on: def.kind === "toggle", fixed: false };
    gridRef.current = next;
    setGrid(cloneGrid(next));
    setCashBoth(cashRef.current - def.cost);
    playSoundEffect(SFX.place, 0.4);
  };

  const cellDown = (x: number, z: number) => {
    if (pausedRef.current || phaseRef.current !== "build") return;
    const cell = gridRef.current[z][x];
    // Clicking a placed toggle (switch/lever) flips it — including
    // level-placed ones, which stay locked against erase/replace but are
    // exactly what the NOT puzzles ask you to flip. Clicking a rotatable
    // with the same tool rotates in place (handy on touch, where R is
    // unavailable).
    if (cell.el && isToggle(cell.el) && toolRef.current !== ERASE_TOOL) {
      const next = cloneGrid(gridRef.current);
      next[z][x] = { ...next[z][x], on: !next[z][x].on };
      gridRef.current = next;
      setGrid(cloneGrid(next));
      playSoundEffect(SFX.door, 0.4);
      flipsRef.current += 1;
      if (flipsRef.current >= 10) announceAchievements(["rs-flip-flop"]);
      return;
    }
    if (cell.el && isRotatable(cell.el) && toolRef.current === cell.el) {
      const next = cloneGrid(gridRef.current);
      next[z][x] = { ...next[z][x], rot: (next[z][x].rot + 1) % 4 };
      gridRef.current = next;
      setGrid(cloneGrid(next));
      playSoundEffect(SFX.click, 0.4);
      return;
    }
    draggingRef.current = true;
    dragToolRef.current = toolRef.current;
    setOrbitLocked(true);
    applyToCell(x, z, toolRef.current);
  };

  const cellEnter = (x: number, z: number) => {
    setHover({ x, z });
    if (!draggingRef.current) return;
    applyToCell(x, z, dragToolRef.current);
  };

  const cellLeave = () => {
    setHover(null);
  };

  useEffect(() => {
    const endDrag = () => {
      if (!draggingRef.current) return;
      draggingRef.current = false;
      setOrbitLocked(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat) return;
      const key = event.key.toLowerCase();
      if (key === "r") {
        rotRef.current = (rotRef.current + 1) % 4;
        setRot(rotRef.current);
        playSoundEffect(SFX.click, 0.4);
      }
      if (key === "e") {
        toolRef.current = ERASE_TOOL;
        setTool(ERASE_TOOL);
      }
    };
    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerup", endDrag);
      window.removeEventListener("pointercancel", endDrag);
      window.removeEventListener("keydown", onKey);
    };
  }, [playSoundEffect, setOrbitLocked]);

  const pickTool = (next: ToolId) => {
    if (pausedRef.current || phaseRef.current !== "build") return;
    if (!shopAllows(next)) return;
    toolRef.current = next;
    setTool(next);
    playSoundEffect(SFX.click, 0.4);
  };

  const rotateTool = () => {
    rotRef.current = (rotRef.current + 1) % 4;
    setRot(rotRef.current);
    playSoundEffect(SFX.click, 0.4);
  };

  const setCameraBoth = (next: CameraMode) => {
    cameraRef.current = next;
    setCameraMode(next);
    playSoundEffect(SFX.click, 0.4);
    cameraSeenRef.current.add(next);
    const seen = cameraSeenRef.current;
    if (seen.has("top") && seen.has("iso") && seen.has("side")) {
      announceAchievements(["rs-camera-tour"]);
    }
    if (seen.has("top") && seen.has("iso") && seen.has("side") && seen.has("orbit") && spinSeenRef.current) {
      announceAchievements(["rs-full-tour"]);
    }
  };

  const setSpinBoth = (next: boolean) => {
    spinRef.current = next;
    setSpin(next);
    if (!next) return;
    spinSeenRef.current = true;
    announceAchievements(["rs-spin-doctor"]);
    const seen = cameraSeenRef.current;
    if (seen.has("top") && seen.has("iso") && seen.has("side") && seen.has("orbit")) {
      announceAchievements(["rs-full-tour"]);
    }
  };

  const clearBoard = () => {
    const board = buildBoard(levelRef.current);
    gridRef.current = board;
    setGrid(cloneGrid(board));
    setCashBoth(goldFor(levelRef.current));
    showSnackbar("Board cleared — only the level blocks remain", 1800);
  };

  // Restore best + board once on mount (like other v1 games).
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const record = readGameRecord<Save>(GAME_ID);
    setBest(record?.best ?? 0);
    const save = record?.save;
    if (!save?.grid) return;
    const sanitized: Grid = Array.from({ length: GRID }, (_, z) =>
      Array.from({ length: GRID }, (_, x) => {
        const cell = save.grid[z]?.[x];
        return cell && typeof cell === "object"
          ? { el: cell.el ?? null, rot: cell.rot ?? 0, on: cell.on ?? false, fixed: cell.fixed ?? false }
          : { el: null, rot: 0, on: false, fixed: false };
      }),
    );
    levelRef.current = save.level ?? 1;
    gridRef.current = sanitized;
    setGrid(cloneGrid(sanitized));
    setCashBoth(save.cash ?? goldFor(save.level ?? 1));
    scoreRef.current = save.score ?? 0;
    setScore(scoreRef.current);
    setLevel(save.level ?? 1);
    toolRef.current = save.tool ?? "wire";
    setTool(toolRef.current);
    rotRef.current = save.rot ?? 0;
    setRot(rotRef.current);
    cameraRef.current = save.camera ?? "orbit";
    setCameraMode(cameraRef.current);
    spinRef.current = save.spin ?? false;
    setSpin(spinRef.current);
    setPhaseBoth("build");
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

    // Autosave while building so a refresh keeps the circuit.
  useEffect(() => {
    if (phase !== "build") return;
    writeGameRecord(GAME_ID, {
      best,
      progress: level,
      save: { level, grid, cash, score, tool, rot, camera: cameraMode, spin } satisfies Save,
    });
  }, [best, cameraMode, cash, grid, level, phase, rot, score, spin, tool]);

  // If a level's shop hides the selected tool, fall back to wire so the
  // toolbar always has a valid, visible selection.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (tool !== ERASE_TOOL && !shopAllows(tool)) {
      toolRef.current = "wire";
      setTool("wire");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- shopAllows derives from cfg.shop, listed here
  }, [cfg.shop, tool]);
  /* eslint-enable react-hooks/set-state-in-effect */

  useLayoutEffect(() => {
    if (phase === "clear") {
      setHud(
        <div className={styles.gameOver} style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}>
          <p className={styles.gameOverTitle}>Level {cfg.level} clear</p>
          <p className={styles.gameOverCopy}>
            {cfg.name} — every lamp is lit. Score {toScore(score)}
          </p>
          {best > 0 ? <p className={styles.gameOverBest}>Best {toScore(best)}</p> : null}
          <button className={styles.nextLevel} type="button" onClick={nextLevel}>
            Next level
          </button>
          <button className={styles.restart} type="button" onClick={restartRun}>
            Restart from level 1
          </button>
        </div>,
      );
      return () => setHud(null);
    }
    if (phase !== "build") {
      // start phase: let GameHud + the scene button speak.
      return;
    }

    setHud(
      <div className={styles.hud}>
        <div className="game-hud">
          <div className="game-hud-score">{toScore(score)}</div>
          {best > 0 ? <div className="game-hud-best">{toScore(best)}</div> : null}
        </div>
        <div className={styles.day}>Level {cfg.level} · {cfg.name}</div>
        <div className={styles.cash}>${toScore(cash)}</div>
        <div className={styles.rep}>
          Lamps {litCount}/{lamps.length || countLamps(grid)} · {cfg.goal}
          <br />
          {selectedDef.hint}
        </div>
        <div className={styles.levelGoal}>
          {cfg.goal}
          <br />
          Bonus +{cfg.bonus} · tap a placed switch or lever to flip it
        </div>

        <div className={styles.camRow} onMouseDown={(event) => event.preventDefault()}>
          {CAMERA_MODES.map((mode) => (
            <button
              key={mode.id}
              className={`${styles.camBtn} ${cameraMode === mode.id ? styles.camBtnActive : ""}`}
              type="button"
              aria-pressed={cameraMode === mode.id}
              onClick={() => setCameraBoth(mode.id)}
            >
              {mode.label}
            </button>
          ))}
          <button
            className={`${styles.camBtn} ${spin ? styles.camBtnActive : ""}`}
            type="button"
            aria-pressed={spin}
            onClick={() => setSpinBoth(!spin)}
          >
            Spin
          </button>
          {isRotatable(tool) ? (
            <button className={styles.camBtn} type="button" onClick={rotateTool}>
              Rotate {rot * 90}°
            </button>
          ) : null}
        </div>

        <div className={styles.toolbar} onMouseDown={(event) => event.preventDefault()}>
          {shopElements.map((element) => {
            const selected = tool === element.id;
            const afford = cash >= element.cost;
            return (
              <button
                key={element.id}
                className={`${styles.tool} ${selected ? styles.toolSelected : ""}`}
                type="button"
                aria-pressed={selected}
                disabled={!afford}
                onClick={() => pickTool(element.id)}
              >
                <span>{element.name}</span>
                <span className={styles.toolSmall}>{ROLE_LABELS[element.role]} · ${element.cost}</span>
              </button>
            );
          })}
          {SHOP_ELEMENTS.filter((element) => !shopAllows(element.id)).map((element) => (
            <span key={element.id} className={`${styles.tool} ${styles.toolStock}`} aria-hidden="true">
              <span>{element.name}</span>
              <span className={styles.toolSmall}>Not stocked here</span>
            </span>
          ))}
          <button
            className={`${styles.tool} ${tool === ERASE_TOOL ? styles.toolSelected : ""} ${styles.toolDanger}`}
            type="button"
            aria-pressed={tool === ERASE_TOOL}
            onClick={() => pickTool(ERASE_TOOL)}
          >
            <span>Erase</span>
            <span className={styles.toolSmall}>refund ½</span>
          </button>
          <button className={styles.endDay} type="button" onClick={clearBoard}>
            Clear board
          </button>
        </div>
      </div>,
    );
    return () => setHud(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [best, cameraMode, cash, cfg, grid, lamps.length, level, litCount, phase, rot, score, selectedDef, setHud, spin, tool]);

  const hoverCell = hover ? grid[hover.z][hover.x] : null;
  // Red only where placing is truly blocked: a fixed cell is fine to flip
  // when it's a toggle (preset switches stay flippable by design).
  const hoverOk =
    !hoverCell?.fixed || (hoverCell.el !== null && isToggle(hoverCell.el));

  return (
    <>
      {phase === "start" ? <GameHud score={0} best={best} playing={false} prompt="Build" /> : null}
      <CameraRig mode={cameraMode} spin={spin} />
      <BoardBase />

      {/* Board cells (rendered only when occupied) */}
      {grid.map((row, z) =>
        row.map((cell, x) =>
          cell.el ? <CellBlock key={`${x}-${z}`} cell={cell} x={x} z={z} power={power[z][x]} grid={grid} powerMap={power} /> : null,
        ),
      )}

      {/* Invisible hit cells for paint / rotate / erase */}
      {phase === "build" &&
        grid.map((_, z) =>
          grid[z].map((_, x) => {
            const [wx, wz] = toWorld(x, z);
            return (
              <SolidBox
                key={`hit-${x}-${z}`}
                args={[TILE, 0.9, TILE]}
                color="#fff"
                position={[wx, 0.45, wz]}
                opacity={0}
                castShadow={false}
                receiveShadow={false}
                onClick={(event) => {
                  event.stopPropagation();
                  cellDown(x, z);
                }}
                onPointerOver={(event) => {
                  event.stopPropagation();
                  cellEnter(x, z);
                }}
                onPointerOut={(event) => {
                  event.stopPropagation();
                  cellLeave();
                }}
              />
            );
          }),
        )}

      {hover && phase === "build" && tool !== ERASE_TOOL ? (
        <HoverGhost x={hover.x} z={hover.z} rot={rot} ok={hoverOk} />
      ) : null}

      {phase === "start" && (
        <>
          <SolidBox args={[1.4, 0.28, 0.7]} color="#0099ff" position={[2.2, 0.3, 3.2]} onClick={handleStart} />
          <Text color="#fff" fontSize={0.16} position={[2.2, 0.28, 3.2]} rotation={[-Math.PI / 2, 0, 0]} anchorX="center" anchorY="middle" onClick={handleStart}>
            Play
          </Text>
          <Text color="#123" fontSize={0.22} position={[2.2, 0.85, 3.2]} rotation={[0, 0, 0]} anchorX="center" anchorY="middle" onClick={handleStart}>
            Click the BLUE Button to Play
          </Text>
          <Text color="#123" fontSize={0.2} maxWidth={4.6} textAlign="center" position={[-2.6, 1.7, -1.5]} rotation={[-0.35, 0, 0]} anchorX="center" anchorY="middle">
            {"Place wires, switches and gates.\nSpin the camera freely — Top, Iso or Side.\nLight every lamp to clear the level."}
          </Text>
        </>
      )}
    </>
  );
}

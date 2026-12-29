"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { Vector3, type Group, type PerspectiveCamera } from "three";
import { clamp, damp, keepBest, pick, toScore } from "@/lib/v1/math/scalar.js";
import { migrateLegacyGame, readGameRecord, writeGameRecord } from "@/lib/v1/storage";
import { GameHud } from "@/components/v1/GameHud";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore, usePauseGate } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import {
  BUILDINGS,
  BULLDOZE_COST,
  GRID,
  RUN_MODES,
  START_CASH,
  START_HAPPINESS,
  TOOLS,
  buildingById,
  emptyGrid,
  finalScore,
  isBuildable,
  isFinalDay,
  isRunMode,
  modeDays,
  nightReport,
  tileKey,
  upkeepFor,
  type RunMode,
  type TileKind,
  type ToolId,
} from "./cityBuilderEconomy";
import { Citizen, CityGround, HoverTile, TileBuilding, TileHit, toWorld } from "./CityActors";
import styles from "./city-builder.module.css";

const GAME_ID = "city-builder";
const BAD = "/v1/sfx/short/badbip.wav";
const SFX = {
  start: "/v1/sfx/short/start.mp3",
  build: "/v1/sfx/short/bop.mp3",
  coins: "/v1/sfx/short/coinss.mp3",
  click: "/v1/sfx/short/clicky.mp3",
  error: "/v1/sfx/short/errorbip.mp3",
  sale: "/v1/sfx/short/kash.mp3",
  clock: "/v1/sfx/short/clock.mp3",
  line: "/v1/sfx/short/goodbip.wav",
  cheer: "/v1/sfx/short/cheer.mp3",
};
const RECAP_START = 1.2;
const RECAP_GAP = 1.1;
const RECAP_HOLD = 2.4;
const WALK_SPEED = 1.6;
const CITIZEN_COLORS = ["#ff8a65", "#7dce82", "#7ad7ff", "#ffd166", "#b39ddb", "#ff9900"];

type Phase = "start" | "build" | "closing" | "over";
type Ending = "bankrupt" | "week";

type City = {
  mode: RunMode;
  day: number;
  cash: number;
  happiness: number;
  score: number;
  earnedTotal: number;
  population: number;
  grid: TileKind[][];
};

type Bests = Partial<Record<RunMode, number>>;
type Save = { city: City; tool: ToolId; bests?: Bests };
type RecapLine = { text: string; sound?: string; act?: () => void };
type Recap = { lines: RecapLine[]; shown: number; timer: number; finish: () => void };
type CitizenState = {
  id: number;
  color: string;
  x: number;
  z: number;
  facing: number;
  tx: number;
  tz: number;
  wait: number;
};

function freshCity(mode: RunMode = "week"): City {
  return {
    mode,
    day: 1,
    cash: START_CASH,
    happiness: START_HAPPINESS,
    score: 0,
    earnedTotal: 0,
    population: 0,
    grid: emptyGrid(),
  };
}

function cloneGrid(grid: TileKind[][]) {
  return grid.map((row) => [...row]);
}

function cloneCity(city: City): City {
  return { ...city, grid: cloneGrid(city.grid) };
}

type View = { position: [number, number, number]; look: [number, number, number]; fov: number };

function cameraView(phase: Phase, aspect: number): View {
  const mobile = aspect < 0.8;
  const fov = mobile ? 62 : 50;
  if (phase === "start") {
    return mobile
      ? { position: [5, 6, 10], look: [0, 0.5, -1], fov }
      : { position: [4, 5, 9], look: [0, 0.5, -1], fov };
  }
  if (phase === "over") {
    return mobile
      ? { position: [-4, 8, 10], look: [0, 0.5, -0.5], fov }
      : { position: [-3, 7, 9], look: [0, 0.5, -0.5], fov };
  }
  return mobile
    ? { position: [0, 8.5, 10.5], look: [0, 0, 0.5], fov }
    : { position: [0, 7.5, 9.5], look: [0, 0, 0.5], fov };
}

function CityCamera({ phase }: { phase: Phase }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const aspect = useThree((state) => state.size.width / state.size.height);
  const look = useRef(new Vector3(0, 0.5, -1));

  // R3F cameras are updated in place inside useFrame.
  // eslint-disable-next-line react-hooks/immutability
  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const view = cameraView(phase, aspect);
    // eslint-disable-next-line react-hooks/immutability
    camera.fov = damp(camera.fov, view.fov, 4, dt);
    // eslint-disable-next-line react-hooks/immutability
    camera.position.x = damp(camera.position.x, view.position[0], 4, dt);
    // eslint-disable-next-line react-hooks/immutability
    camera.position.y = damp(camera.position.y, view.position[1], 4, dt);
    // eslint-disable-next-line react-hooks/immutability
    camera.position.z = damp(camera.position.z, view.position[2], 4, dt);
    look.current.x = damp(look.current.x, view.look[0], 4, dt);
    look.current.y = damp(look.current.y, view.look[1], 4, dt);
    look.current.z = damp(look.current.z, view.look[2], 4, dt);
    camera.lookAt(look.current);
    camera.updateProjectionMatrix();
  });

  return null;
}

function prepareStorage() {
  migrateLegacyGame(GAME_ID, { bestKey: "city-builder-best" });
}

function loadBests(): Bests {
  prepareStorage();
  const record = readGameRecord<Save>(GAME_ID);
  const stored = record?.save?.bests;
  if (stored && typeof stored === "object") return stored;
  const legacy = record?.best || 0;
  return legacy > 0 ? { week: legacy } : {};
}

function loadCity(): Save | null {
  prepareStorage();
  const save = readGameRecord<Save>(GAME_ID)?.save;
  if (!save?.city || typeof save.city.day !== "number") return null;
  const mode = isRunMode(save.city.mode) ? save.city.mode : "week";
  return {
    tool: save.tool ?? "house",
    city: {
      ...freshCity(mode),
      ...save.city,
      mode,
      grid: cloneGrid(save.city.grid ?? emptyGrid()),
    },
  };
}

function walkCitizen(citizen: CitizenState, dt: number) {
  const dx = citizen.tx - citizen.x;
  const dz = citizen.tz - citizen.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.05) {
    citizen.wait -= dt;
    if (citizen.wait <= 0) {
      const gx = Math.floor(Math.random() * GRID);
      const gz = Math.floor(Math.random() * GRID);
      const [wx, wz] = toWorld(gx, gz);
      citizen.tx = wx + (Math.random() - 0.5) * 0.4;
      citizen.tz = wz + (Math.random() - 0.5) * 0.4;
      citizen.wait = 1 + Math.random() * 3;
    }
    return;
  }
  const step = Math.min(dist, WALK_SPEED * dt);
  citizen.x += (dx / dist) * step;
  citizen.z += (dz / dist) * step;
  citizen.facing = Math.atan2(dx, dz);
}

export function CityBuilderGame() {
  const { pausedRef, playSoundEffect, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const city = useRef<City>(freshCity());
  const phaseRef = useRef<Phase>("start");
  const toolRef = useRef<ToolId>("house");
  const recap = useRef<Recap | null>(null);
  const citizens = useRef<CitizenState[]>([]);
  const nextCitizenId = useRef(1);
  const citizenBodies = useRef(new Map<number, Group>());
  const [view, setView] = useState<City>(() => freshCity());
  const [phase, setPhase] = useState<Phase>("start");
  usePauseGate(phase === "build" || phase === "closing");
  const [tool, setTool] = useState<ToolId>("house");
  const [hover, setHover] = useState<{ x: number; z: number } | null>(null);
  const [bests, setBests] = useState<Bests>({});
  const [pickedMode, setPickedMode] = useState<RunMode>("week");
  const [ending, setEnding] = useState<Ending>("week");
  const [recapView, setRecapView] = useState<{ lines: string[]; shown: number } | null>(null);
  const [crowd, setCrowd] = useState<CitizenState[]>([]);

  const bestForMode = bests[view.mode] ?? 0;

  const syncCity = () => setView(cloneCity(city.current));

  const goTo = (next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  };

  const setToolBoth = (next: ToolId) => {
    toolRef.current = next;
    setTool(next);
  };

  const syncCitizens = () => setCrowd(citizens.current.map((c) => ({ ...c })));

  const seedCitizens = () => {
    citizens.current = Array.from({ length: 5 }, (_, i) => {
      const gx = Math.floor(Math.random() * GRID);
      const gz = Math.floor(Math.random() * GRID);
      const [wx, wz] = toWorld(gx, gz);
      return {
        id: nextCitizenId.current++,
        color: CITIZEN_COLORS[i % CITIZEN_COLORS.length],
        x: wx,
        z: wz,
        facing: Math.random() * Math.PI * 2,
        tx: wx,
        tz: wz,
        wait: Math.random() * 2,
      };
    });
    syncCitizens();
  };

  const beginRun = (next: City, message: string) => {
    city.current = next;
    recap.current = null;
    setRecapView(null);
    setHover(null);
    syncCity();
    seedCitizens();
    goTo("build");
    playSoundEffect(SFX.start, 0.5);
    showSnackbar(message, 2600);
  };

  const startGame = (mode: RunMode = pickedMode) => {
    setToolBoth("house");
    beginRun(freshCity(mode), "Day 1. Found your town — lay a road first");
  };

  const abandonRun = () => {
    if (!window.confirm("Start a new town from day 1? Current progress will be lost.")) return;
    startGame(city.current.mode);
  };

  const handleStart = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    if (phaseRef.current === "build" || phaseRef.current === "closing") {
      playSoundEffect(BAD);
      showSnackbar("Game is already in progress!");
      return;
    }
    startGame();
  };

  const endGame = (result: Ending, message: string) => {
    setEnding(result);
    const state = city.current;
    state.score = finalScore(state.cash, state.earnedTotal);
    setBests((current) => {
      const next = {
        ...current,
        [state.mode]: keepBest(current[state.mode] ?? 0, state.score),
      };
      writeGameRecord(GAME_ID, {
        best: next.week ?? 0,
        progress: state.day,
        save: { city: state, tool: toolRef.current, bests: next },
      });
      return next;
    });
    syncCity();
    goTo("over");
    if (result === "week") {
      playSoundEffect(SFX.cheer, 0.6);
    } else {
      playSoundEffect(BAD);
    }
    showSnackbar(message, 3200);
  };

  const finishDay = (bankrupt: boolean, report: ReturnType<typeof nightReport>) => {
    const state = city.current;
    setRecapView(null);
    if (bankrupt) {
      endGame("bankrupt", `Upkeep was $${toScore(report.upkeep)}. The town went broke`);
      return;
    }
    if (isFinalDay(state.mode, state.day)) {
      const days = modeDays(state.mode);
      const label = days === 3 ? "Sprint complete" : "Week complete";
      endGame("week", `${label}. Final score $${toScore(state.score)}`);
      return;
    }
    state.day += 1;
    syncCity();
    goTo("build");
    playSoundEffect(SFX.start, 0.5);
    showSnackbar(`Day ${state.day}. Keep building`, 2400);
  };

  const endDay = () => {
    if (pausedRef.current || phaseRef.current !== "build") return;
    const state = city.current;
    const report = nightReport(state.grid, state.happiness);
    const upkeep = upkeepFor(state.day, state.mode);
    const net = report.net - upkeep;
    const bankrupt = state.cash + net < 0;

    const lines: RecapLine[] = [
      { text: `Night ${state.day} — the town settles` },
      {
        text: `Earned $${toScore(report.income)} in rent and taxes`,
        sound: report.income > 0 ? SFX.sale : undefined,
        act: () => {
          state.cash += report.income;
          state.earnedTotal += report.income;
          state.score = finalScore(state.cash, state.earnedTotal);
          syncCity();
        },
      },
      {
        text: `Upkeep $${report.upkeep} + city bills $${upkeep}`,
        sound: BAD,
        act: () => {
          state.cash -= report.upkeep + upkeep;
          state.happiness = report.happiness;
          state.population = report.population;
          syncCity();
        },
      },
      {
        text: `Population ${report.population} · Happiness ${report.happiness}%`,
        sound: SFX.line,
      },
      bankrupt
        ? { text: `Bills $${toScore(report.upkeep + upkeep)}. You had $${toScore(state.cash + report.income)}. Bankrupt`, sound: SFX.error }
        : { text: `Cash left $${toScore(state.cash + net)}`, sound: SFX.coins },
    ];

    recap.current = { lines, shown: 0, timer: RECAP_START, finish: () => finishDay(bankrupt, report) };
    setRecapView({ lines: lines.map((l) => l.text), shown: 0 });
    goTo("closing");
    playSoundEffect(SFX.clock, 0.6);
  };

  const runRecap = (dt: number) => {
    const task = recap.current;
    if (!task) return;
    task.timer -= dt;
    if (task.timer > 0) return;
    if (task.shown >= task.lines.length) {
      recap.current = null;
      task.finish();
      return;
    }
    const line = task.lines[task.shown];
    task.shown += 1;
    task.timer = task.shown >= task.lines.length ? RECAP_HOLD : RECAP_GAP;
    line.act?.();
    playSoundEffect(line.sound ?? SFX.line, 0.5);
    setRecapView((current) => current && { ...current, shown: task.shown });
  };

  const tapTile = (x: number, z: number) => {
    if (pausedRef.current || phaseRef.current !== "build") return;
    const state = city.current;
    const current = state.grid[z][x];
    const selected = toolRef.current;

    if (selected === "bulldoze") {
      if (current === "empty") return;
      if (state.cash < BULLDOZE_COST) {
        playSoundEffect(SFX.error, 0.5);
        showSnackbar("Not enough cash to bulldoze");
        return;
      }
      state.cash -= BULLDOZE_COST;
      state.grid[z][x] = "empty";
      playSoundEffect(SFX.build, 0.5);
      syncCity();
      showSnackbar(`${buildingById(current).name} demolished`, 1400);
      return;
    }

    if (current !== "empty") {
      playSoundEffect(SFX.error, 0.4);
      showSnackbar("Tile occupied — bulldoze it first");
      return;
    }
    if (!isBuildable(z)) {
      playSoundEffect(SFX.error, 0.4);
      showSnackbar("Back rows unlock as the town grows — build up front");
      return;
    }
    const building = BUILDINGS.find((b) => b.id === selected);
    if (!building) return;
    if (state.cash < building.cost) {
      playSoundEffect(SFX.error, 0.5);
      showSnackbar("Not enough cash");
      return;
    }
    state.cash -= building.cost;
    state.grid[z][x] = building.id;
    playSoundEffect(SFX.build, 0.5);
    syncCity();
    if (building.id === "road") showSnackbar("Road laid. Houses and shops next to roads earn more", 2000);
    else if (building.id === "house") showSnackbar("House built. It needs a road and jobs to thrive", 2000);
    else if (building.id === "shop") showSnackbar("Shop opened. Adjacent roads boost its income", 2000);
    else if (building.id === "park") showSnackbar("Park planted. Nearby homes earn more and feel happier", 2000);
  };

  const pickTool = (next: ToolId) => {
    if (pausedRef.current || phaseRef.current !== "build") return;
    setToolBoth(next);
    playSoundEffect(SFX.click, 0.4);
  };

  const attachCitizen = (id: number, group: Group | null) => {
    if (!group) {
      citizenBodies.current.delete(id);
      return;
    }
    citizenBodies.current.set(id, group);
    const citizen = citizens.current.find((c) => c.id === id);
    if (citizen) group.position.set(citizen.x, 0, citizen.z);
  };

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    if (!pausedRef.current && phaseRef.current === "closing") runRecap(dt);
    if (!pausedRef.current && (phaseRef.current === "build" || phaseRef.current === "closing")) {
      citizens.current.forEach((citizen) => {
        walkCitizen(citizen, dt);
        const body = citizenBodies.current.get(citizen.id);
        if (body) {
          body.position.set(citizen.x, 0, citizen.z);
          body.rotation.y = citizen.facing;
        }
      });
    }
  });

  useEffect(() => {
    const stored = loadBests();
    setBests(stored);
    const save = loadCity();
    if (!save) return;
    setToolBoth(save.tool);
    setPickedMode(save.city.mode);
    beginRun(cloneCity(save.city), `Welcome back. Day ${save.city.day}`);
    // Restores once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (phase === "over") {
      writeGameRecord(GAME_ID, { save: null, progress: view.day, best: bests.week ?? 0 });
      return;
    }
    if (phase !== "build") return;
    writeGameRecord(GAME_ID, {
      save: { city: view, tool, bests } satisfies Save,
      progress: view.day,
      best: bests.week ?? 0,
    });
  }, [bests, phase, tool, view]);

  useLayoutEffect(() => {
    const totalDays = modeDays(view.mode);
    const modeLabel = RUN_MODES.find((e) => e.id === view.mode)?.label ?? "Week";

    if (phase === "over") {
      const finished = ending === "week";
      const title = finished
        ? view.mode === "sprint"
          ? "Sprint complete"
          : "Week complete"
        : "Bankrupt";
      setHud(
        <div
          className={styles.gameOver}
          style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}
        >
          <p className={styles.gameOverTitle}>{title}</p>
          <p className={styles.gameOverCopy}>
            {finished
              ? `Population ${view.population} · Happiness ${view.happiness}% · ${modeLabel}`
              : `The treasury ran dry on day ${view.day}. Population ${view.population} · ${modeLabel}`}
          </p>
          <p className={styles.gameOverScore}>{toScore(view.score)}</p>
          {bestForMode > 0 && (
            <p className={styles.gameOverBest}>Best ({modeLabel}) {toScore(bestForMode)}</p>
          )}
          <button className={styles.restart} type="button" onClick={() => startGame(view.mode)}>
            Restart
          </button>
        </div>
      );
      return () => setHud(null);
    }

    if (phase === "start") return;

    const dayLabel = totalDays ? `Day ${view.day}/${totalDays}` : `Day ${view.day}`;
    const report = nightReport(view.grid, view.happiness);
    const toolBuilding = tool === "bulldoze" ? null : buildingById(tool);
    const tip =
      tool === "bulldoze"
        ? "Bulldoze clears a tile for $2."
        : toolBuilding?.id === "road"
          ? "Roads let houses and shops earn. Lay one first."
          : toolBuilding?.id === "house"
            ? "Houses hold citizens. They need roads and jobs nearby."
            : toolBuilding?.id === "shop"
              ? "Shops need roads beside them to earn."
              : "Parks make nearby homes earn more and lift happiness.";

    setHud(
      <div className={styles.hud}>
        <div className="game-hud">
          <div className="game-hud-score">{toScore(view.score)}</div>
          {bestForMode > 0 && <div className="game-hud-best">{toScore(bestForMode)}</div>}
        </div>
        <div className={styles.day}>
          {dayLabel} · {modeLabel}
        </div>
        <div className={styles.cash}>${toScore(view.cash)}</div>
        <div className={styles.rep}>
          Population {toScore(view.population)} · Jobs {toScore(report.jobs)} · Happiness{" "}
          {toScore(view.happiness)}%
          <br />
          Tonight: earn ~${toScore(report.income)} · upkeep ${toScore(report.upkeep + upkeepFor(view.day, view.mode))}
        </div>
        <div className={styles.tip}>{tip}</div>

        <div className={styles.toolbar} onMouseDown={(event) => event.preventDefault()}>
          {TOOLS.map((entry) => {
            const selected = tool === entry.id;
            const isDanger = entry.id === "bulldoze";
            const name = entry.name;
            const cost = entry.cost;
            const small =
              entry.id === "house"
                ? "Homes · road = earning"
                : entry.id === "shop"
                  ? "Jobs · road = earning"
                  : entry.id === "park"
                    ? "+happiness"
                    : entry.id === "road"
                      ? "connects buildings"
                      : "clear tile";
            return (
              <button
                key={entry.id}
                className={[
                  styles.tool,
                  selected ? styles.toolSelected : "",
                  isDanger ? styles.toolDanger : "",
                ].join(" ")}
                type="button"
                disabled={phase !== "build"}
                onClick={() => pickTool(entry.id as ToolId)}
              >
                <span>{name}</span>
                <span className={styles.toolSmall}>
                  ${cost} · {small}
                </span>
              </button>
            );
          })}
          <button
            className={styles.endDay}
            type="button"
            disabled={phase !== "build"}
            onClick={endDay}
          >
            End Day
          </button>
        </div>

        <button className={styles.newGame} type="button" onClick={abandonRun}>
          New town
        </button>
      </div>
    );
    return () => setHud(null);
  }, [bestForMode, ending, phase, setHud, tool, view]);

  return (
    <>
      {phase === "start" ? (
        <GameHud score={0} best={bests[pickedMode] ?? 0} playing={false} prompt="Build" />
      ) : null}
      <CityCamera phase={phase} />
      <CityGround />

      {view.grid.map((row, z) =>
        row.map((kind, x) => {
          const [wx, wz] = toWorld(x, z);
          return (
            <group key={tileKey(x, z)} position={[wx, 0, wz]}>
              <TileBuilding kind={kind} />
            </group>
          );
        }),
      )}

      {phase === "build" &&
        view.grid.map((_, z) =>
          view.grid[z].map((_, x) => (
            <TileHit key={`hit-${tileKey(x, z)}`} x={x} z={z} onTap={tapTile} />
          )),
        )}

      {hover && phase === "build" && <HoverTile x={hover.x} z={hover.z} />}

      {crowd.map((citizen) => (
        <Citizen
          key={citizen.id}
          color={citizen.color}
          ref={(group) => attachCitizen(citizen.id, group)}
        />
      ))}

      {phase === "closing" && recapView && (
        <group position={[0, 2.4, 1.5]} rotation={[-0.35, 0, 0]}>
          <SolidBox args={[3.6, 0.4 + recapView.lines.length * 0.3, 0.04]} color="#ffffff" opacity={0.94} castShadow={false} receiveShadow={false} />
          {recapView.lines.slice(0, recapView.shown).map((line, index) => (
            <Text
              key={index}
              color={index === 0 ? "#0077cc" : "#123"}
              fontSize={index === 0 ? 0.24 : 0.18}
              position={[0, 0.2 + (recapView.lines.length - 1 - index) * 0.3, 0.03]}
              anchorX="center"
              anchorY="middle"
            >
              {line}
            </Text>
          ))}
        </group>
      )}

      {phase === "start" && (
        <>
          <SolidBox
            args={[1.4, 0.28, 0.7]}
            color="#0099ff"
            position={[1.9, 0.3, 3.4]}
            onClick={handleStart}
          />
          <Text
            color="#fff"
            fontSize={0.16}
            position={[1.9, 0.28, 3.4]}
            rotation={[-Math.PI / 2, 0, 0]}
            anchorX="center"
            onClick={handleStart}
          >
            Play
          </Text>
          <Text
            color="#123"
            fontSize={0.22}
            position={[1.9, 0.85, 3.4]}
            rotation={[0, 0, 0]}
            anchorX="center"
            onClick={handleStart}
          >
            Click the BLUE Button to Play
          </Text>
          <Text
            color="#123"
            fontSize={0.2}
            maxWidth={4.2}
            textAlign="center"
            position={[-2.8, 1.6, -2]}
            rotation={[-0.3, 0, 0]}
            anchorX="center"
            anchorY="middle"
          >
            {pickedMode === "endless"
              ? "Endless town. No finish line.\nBuild, earn, and survive as many nights as you can.\nUpkeep rises every night."
              : `Found a town for ${modeDays(pickedMode)} days.\nRoads first, then houses and shops.\nEarn rent every night to pay the bills.`}
          </Text>
          {RUN_MODES.map((entry, index) => {
            const selected = pickedMode === entry.id;
            const bestForModeEntry = bests[entry.id] ?? 0;
            return (
              <group key={entry.id}>
                <SolidBox
                  args={[1.9, 0.3, 0.62]}
                  color={selected ? "#ff9900" : "#d9dde3"}
                  position={[-2.8, 0.25, -1 + index * 0.72]}
                  onClick={(event) => {
                    event.stopPropagation();
                    setPickedMode(entry.id);
                    playSoundEffect(SFX.click, 0.5);
                  }}
                />
                <Text
                  color={selected ? "#fff" : "#123"}
                  fontSize={0.16}
                  position={[-2.8, 0.22, -1 + index * 0.72]}
                  rotation={[-Math.PI / 2, 0, 0]}
                  anchorX="center"
                  onClick={(event) => {
                    event.stopPropagation();
                    setPickedMode(entry.id);
                    playSoundEffect(SFX.click, 0.5);
                  }}
                >
                  {`${entry.label}${bestForModeEntry > 0 ? ` · Best ${toScore(bestForModeEntry)}` : ""}`}
                </Text>
              </group>
            );
          })}
        </>
      )}
    </>
  );
}

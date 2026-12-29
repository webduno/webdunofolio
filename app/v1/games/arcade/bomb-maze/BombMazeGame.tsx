"use client";

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { useFrame } from "@react-three/fiber";
import { keepBest, toScore } from "@/lib/v1/math/scalar.js";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore, usePauseGate } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import { useKeyboardControls } from "@/components/v1/useKeyboardControls";
import {
  BombBody,
  EnemyBody,
  MazeCamera,
  PickupBody,
  PlayerBody,
  StartSign,
  type Phase,
} from "./BombMazeActors";
import {
  CELL,
  COLS,
  ROWS,
  START_CELL,
  blastCells,
  cellIndex,
  cellPos,
  cellX,
  cellZ,
  enemyDir,
  inGrid,
  isMoving,
  makeMover,
  makeStage,
  moverCell,
  moverPos,
  reverseMove,
  startMove,
  stepMover,
  type Bomb,
  type Dir,
  type Enemy,
  type Flame,
  type Mover,
  type Pickup,
  type Tile,
} from "./bombMazeLogic";
import styles from "./bomb-maze.module.css";

const PLAYER_SPEED = 4.2;
const FUSE = 2.2;
const FLAME_LIFE = 0.5;
const START_BOMBS = 1;
const START_RANGE = 2;
const MAX_BOMBS = 5;
const MAX_RANGE = 6;
const CRATE_POINTS = 1;
const PICKUP_POINTS = 2;
const ENEMY_POINTS = 5;
const STAGE_POINTS = 10;
const TOUCH_RANGE = 0.6;
const IDLE: Dir = { x: 0, z: 0 };

function enemySpeed(stage: number) {
  return Math.min(3, 1.5 + stage * 0.15);
}

type StageTheme = {
  name: string;
  floorA: string;
  floorB: string;
  wall: string;
  crate: string;
  base: string;
};

// One palette per environment; later stages cycle back through them.
const STAGE_THEMES: StageTheme[] = [
  {
    name: "Meadow",
    floorA: "#def2bc",
    floorB: "#c9e29b",
    wall: "#8fa382",
    crate: "#e0a458",
    base: "#a9c97f",
  },
  {
    name: "Desert",
    floorA: "#f7e3ac",
    floorB: "#f0d28a",
    wall: "#c19a5b",
    crate: "#b0622f",
    base: "#dfb96e",
  },
  {
    name: "Frost",
    floorA: "#e8f6fb",
    floorB: "#d2ecf6",
    wall: "#8fc3d9",
    crate: "#5f9fc4",
    base: "#b5ddef",
  },
  {
    name: "Canyon",
    floorA: "#f9dcc0",
    floorB: "#f3c9a0",
    wall: "#a97c5f",
    crate: "#c65b32",
    base: "#e29a68",
  },
  {
    name: "Crystal",
    floorA: "#b0b6e2",
    floorB: "#9ea5d8",
    wall: "#5a609e",
    crate: "#cfbdf2",
    base: "#8389c2",
  },
  {
    name: "Magma",
    floorA: "#e8b09a",
    floorB: "#dda088",
    wall: "#96604c",
    crate: "#4a3226",
    base: "#bb7f63",
  },
];

function themeForStage(stage: number): StageTheme {
  const index = (((stage - 1) % STAGE_THEMES.length) + STAGE_THEMES.length) % STAGE_THEMES.length;
  return STAGE_THEMES[index];
}

export function BombMazeGame() {
  const { pausedRef, playSoundEffect, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const keys = useKeyboardControls();
  const [firstStage] = useState(() => makeStage(1));
  const tilesRef = useRef<Tile[]>(firstStage.tiles);
  const exitRef = useRef(firstStage.exit);
  const exitShownRef = useRef(false);
  const hiddenRef = useRef<Pickup[]>(firstStage.hidden);
  const pickupsRef = useRef<Pickup[]>([]);
  const enemiesRef = useRef<Enemy[]>(firstStage.enemies);
  const playerRef = useRef<Mover>(makeMover(START_CELL.x, START_CELL.z));
  const bombsRef = useRef<Bomb[]>([]);
  const flamesRef = useRef<Flame[]>([]);
  const maxBombs = useRef(START_BOMBS);
  const rangeRef = useRef(START_RANGE);
  const stageRef = useRef(1);
  const scoreRef = useRef(0);
  const nextId = useRef(1);
  const playingRef = useRef(false);
  const dirty = useRef(false);
  const touchDir = useRef<Dir>(IDLE);
  const bombQueued = useRef(false);
  const jumpHeld = useRef(false);
  const enterHeld = useRef(false);
  const startGameRef = useRef(() => {});
  const exitHint = useRef(-1);
  const [tiles, setTiles] = useState<Tile[]>(firstStage.tiles);
  const [enemies, setEnemies] = useState<Enemy[]>(firstStage.enemies);
  const [bombs, setBombs] = useState<Bomb[]>([]);
  const [flames, setFlames] = useState<Flame[]>([]);
  const [pickups, setPickups] = useState<Pickup[]>([]);
  const [exitShown, setExitShown] = useState(false);
  const [exitCell, setExitCell] = useState(firstStage.exit);
  const [power, setPower] = useState({ bombs: START_BOMBS, range: START_RANGE });
  const [stage, setStage] = useState(1);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [playing, setPlaying] = useState(false);
  usePauseGate(playing);
  const [gameOver, setGameOver] = useState(false);
  const [overCopy, setOverCopy] = useState("");
  const phase: Phase = gameOver ? "over" : playing ? "play" : "start";

  const syncView = () => {
    dirty.current = false;
    setTiles(tilesRef.current);
    setEnemies(enemiesRef.current.filter((enemy) => enemy.alive));
    setBombs([...bombsRef.current]);
    setFlames([...flamesRef.current]);
    setPickups([...pickupsRef.current]);
    setExitShown(exitShownRef.current);
    setExitCell(exitRef.current);
    setPower({ bombs: maxBombs.current, range: rangeRef.current });
    setStage(stageRef.current);
    setScore(toScore(scoreRef.current));
  };

  const loadStage = (next: number) => {
    const data = makeStage(next);
    tilesRef.current = data.tiles;
    exitRef.current = data.exit;
    exitShownRef.current = false;
    hiddenRef.current = data.hidden;
    pickupsRef.current = [];
    enemiesRef.current = data.enemies;
    playerRef.current = makeMover(START_CELL.x, START_CELL.z);
    bombsRef.current = [];
    flamesRef.current = [];
    stageRef.current = next;
    exitHint.current = -1;
    syncView();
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
    maxBombs.current = START_BOMBS;
    rangeRef.current = START_RANGE;
    touchDir.current = IDLE;
    bombQueued.current = false;
    jumpHeld.current = keys.jump;
    playingRef.current = true;
    loadStage(1);
    setGameOver(false);
    setPlaying(true);
    showSnackbar("Blast the crates and find the exit");
  };

  useEffect(() => {
    startGameRef.current = startGame;
  });

  const endGame = (copy: string) => {
    syncView();
    const finalScore = toScore(scoreRef.current);
    playingRef.current = false;
    touchDir.current = IDLE;
    setScore(finalScore);
    setBest((current) => keepBest(current, finalScore));
    setOverCopy(copy);
    setPlaying(false);
    setGameOver(true);
    playSoundEffect("/v1/sfx/short/badbip.wav");
  };

  const isOpen = (x: number, z: number) => {
    if (!inGrid(x, z)) return false;
    if (tilesRef.current[cellIndex(x, z)] !== "floor") return false;
    return !bombsRef.current.some((bomb) => bomb.x === x && bomb.z === z);
  };

  const heldDir = (): Dir => {
    const touch = touchDir.current;
    if (touch.x || touch.z) return touch;
    if (keys.moveForward) return { x: 0, z: -1 };
    if (keys.moveBackward) return { x: 0, z: 1 };
    if (keys.moveLeft) return { x: -1, z: 0 };
    if (keys.moveRight) return { x: 1, z: 0 };
    return IDLE;
  };

  const placeBomb = () => {
    const cell = moverCell(playerRef.current);
    if (bombsRef.current.length >= maxBombs.current) return;
    if (bombsRef.current.some((bomb) => cellIndex(bomb.x, bomb.z) === cell)) return;
    const bomb: Bomb = {
      id: nextId.current++,
      x: cellX(cell),
      z: cellZ(cell),
      fuse: FUSE,
      range: rangeRef.current,
    };
    bombsRef.current = [...bombsRef.current, bomb];
    dirty.current = true;
  };

  const breakCrate = (cell: number) => {
    const next = [...tilesRef.current];
    next[cell] = "floor";
    tilesRef.current = next;
    scoreRef.current += CRATE_POINTS;
    if (cell === exitRef.current) {
      exitShownRef.current = true;
      showSnackbar("Exit found");
    }
    const found = hiddenRef.current.find((pickup) => pickup.cell === cell);
    if (!found) return;
    hiddenRef.current = hiddenRef.current.filter((pickup) => pickup !== found);
    pickupsRef.current = [...pickupsRef.current, found];
  };

  const explodeBombs = () => {
    let lit = bombsRef.current.filter((bomb) => bomb.fuse <= 0);
    while (lit.length) {
      for (const bomb of lit) {
        bombsRef.current = bombsRef.current.filter((other) => other.id !== bomb.id);
        const blast = blastCells(bomb, tilesRef.current, bombsRef.current);
        for (const cell of blast.crates) breakCrate(cell);
        for (const hit of blast.bombs) hit.fuse = 0;
        flamesRef.current = [
          ...flamesRef.current,
          { id: nextId.current++, cells: blast.cells, life: FLAME_LIFE },
        ];
      }
      lit = bombsRef.current.filter((bomb) => bomb.fuse <= 0);
    }
    dirty.current = true;
  };

  const movePlayer = (dt: number) => {
    const player = playerRef.current;
    const dir = heldDir();
    const turning = dir.x || dir.z;
    if (turning && isMoving(player) && dir.x === -player.dir.x && dir.z === -player.dir.z) {
      reverseMove(player);
    }
    if (turning && !isMoving(player)) {
      player.dir = dir;
      if (isOpen(player.x + dir.x, player.z + dir.z)) startMove(player, dir);
    }
    stepMover(player, PLAYER_SPEED, dt);
  };

  const moveEnemies = (dt: number) => {
    const speed = enemySpeed(stageRef.current);
    for (const enemy of enemiesRef.current) {
      if (!enemy.alive) continue;
      if (!isMoving(enemy)) {
        const dir = enemyDir(enemy, isOpen);
        if (dir) startMove(enemy, dir);
      }
      stepMover(enemy, speed, dt);
    }
  };

  const burnEnemies = (burning: Set<number>) => {
    for (const enemy of enemiesRef.current) {
      if (!enemy.alive || !burning.has(moverCell(enemy))) continue;
      enemy.alive = false;
      scoreRef.current += ENEMY_POINTS;
      dirty.current = true;
      if (enemiesRef.current.some((other) => other.alive)) continue;
      showSnackbar(exitShownRef.current ? "Exit is open" : "All clear. Find the exit");
    }
  };

  const collectPickup = (cell: number) => {
    const found = pickupsRef.current.find((pickup) => pickup.cell === cell);
    if (!found) return;
    pickupsRef.current = pickupsRef.current.filter((pickup) => pickup !== found);
    scoreRef.current += PICKUP_POINTS;
    dirty.current = true;
    if (found.kind === "bomb") {
      maxBombs.current = Math.min(MAX_BOMBS, maxBombs.current + 1);
      showSnackbar("Extra bomb");
      return;
    }
    rangeRef.current = Math.min(MAX_RANGE, rangeRef.current + 1);
    showSnackbar("Bigger blast");
  };

  const checkExit = (cell: number) => {
    if (!exitShownRef.current || cell !== exitRef.current) {
      exitHint.current = -1;
      return false;
    }
    if (enemiesRef.current.some((enemy) => enemy.alive)) {
      if (exitHint.current === cell) return false;
      exitHint.current = cell;
      showSnackbar("Clear the creeps to open the exit");
      return false;
    }
    if (isMoving(playerRef.current)) return false;
    scoreRef.current += STAGE_POINTS;
    const next = stageRef.current + 1;
    loadStage(next);
    showSnackbar(`Stage ${next} · ${themeForStage(next).name}`);
    return true;
  };

  // Enter joins Space as a start key; useKeyboardControls only tracks Space.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Enter" || event.repeat || enterHeld.current) return;
      enterHeld.current = true;
      if (!playingRef.current && !gameOver) startGameRef.current();
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Enter") enterHeld.current = false;
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [gameOver]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    if (keys.jump && !jumpHeld.current && !pausedRef.current) bombQueued.current = true;
    jumpHeld.current = keys.jump;

    if (pausedRef.current) return;

    if (!playingRef.current) {
      // A fresh Space press on the sign starts the game (startGame re-arms
      // jumpHeld, so the same press can't also drop a bomb).
      if (!gameOver && bombQueued.current) {
        bombQueued.current = false;
        startGame();
      }
      return;
    }

    if (bombQueued.current) {
      bombQueued.current = false;
      placeBomb();
    }

    movePlayer(dt);
    moveEnemies(dt);

    for (const bomb of bombsRef.current) bomb.fuse -= dt;
    if (bombsRef.current.some((bomb) => bomb.fuse <= 0)) explodeBombs();

    for (const flame of flamesRef.current) flame.life -= dt;
    const liveFlames = flamesRef.current.filter((flame) => flame.life > 0);
    if (liveFlames.length !== flamesRef.current.length) {
      flamesRef.current = liveFlames;
      dirty.current = true;
    }

    const burning = new Set(flamesRef.current.flatMap((flame) => flame.cells));
    burnEnemies(burning);

    const player = playerRef.current;
    const cell = moverCell(player);
    if (burning.has(cell)) {
      endGame("Caught in the blast");
      return;
    }

    const [px, pz] = moverPos(player);
    const caught = enemiesRef.current.some((enemy) => {
      if (!enemy.alive) return false;
      const [ex, ez] = moverPos(enemy);
      return Math.hypot(ex - px, ez - pz) < TOUCH_RANGE;
    });
    if (caught) {
      endGame("Caught by a creep");
      return;
    }

    collectPickup(cell);
    if (checkExit(cell)) return;
    if (dirty.current) syncView();
  });

  const holdDir = (x: number, z: number) => {
    touchDir.current = { x, z };
  };

  const padButton = (className: string, label: string, x: number, z: number, arrow: string) => (
    <button
      className={className}
      type="button"
      aria-label={label}
      onPointerDown={(event: PointerEvent<HTMLButtonElement>) => {
        holdDir(x, z);
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerUp={() => holdDir(0, 0)}
      onPointerCancel={() => holdDir(0, 0)}
    >
      {arrow}
    </button>
  );

  useLayoutEffect(() => {
    if (gameOver) {
      setHud(
        <div
          className={styles.gameOver}
          style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}
        >
          <p className={styles.gameOverTitle}>Game over</p>
          <p className={styles.gameOverCopy}>{`${overCopy} on stage ${stage}`}</p>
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
        <div className={styles.stage}>{`Stage ${stage} · ${themeForStage(stage).name}`}</div>
        <div className={styles.stats}>
          {`Creeps ${enemies.length} · Bombs ${power.bombs} · Blast ${power.range}`}
        </div>
        <div className={styles.score}>{toScore(score)}</div>
        {best > 0 && <div className={styles.best}>{toScore(best)}</div>}
        <div className={styles.pad}>
          {padButton(styles.up, "Walk up", 0, -1, "↑")}
          {padButton(styles.left, "Walk left", -1, 0, "←")}
          {padButton(styles.right, "Walk right", 1, 0, "→")}
          {padButton(styles.down, "Walk down", 0, 1, "↓")}
        </div>
        <button
          className={styles.bomb}
          type="button"
          aria-label="Drop bomb"
          onPointerDown={(event) => {
            bombQueued.current = true;
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
        >
          Bomb
        </button>
      </div>
    );

    return () => setHud(null);
  }, [best, enemies.length, gameOver, overCopy, playing, power, score, setHud, stage]);

  const enemiesLeft = enemies.length;
  const boardW = COLS * CELL;
  const boardD = ROWS * CELL;
  const theme = themeForStage(stage);

  return (
    <>
      <MazeCamera phase={phase} />
      <SolidBox args={[boardW + 0.3, 0.2, boardD + 0.3]} color={theme.base} position={[0, -0.1, 0]} />
      {tiles.map((tile, cell) => {
        const x = cellX(cell);
        const z = cellZ(cell);
        if (tile === "wall") {
          return (
            <SolidBox
              key={`wall-${cell}`}
              args={[CELL, 0.6, CELL]}
              color={theme.wall}
              position={cellPos(x, z, 0.3)}
            />
          );
        }
        if (tile === "crate") {
          return (
            <SolidBox
              key={`crate-${cell}`}
              args={[CELL * 0.86, 0.5, CELL * 0.86]}
              color={theme.crate}
              position={cellPos(x, z, 0.25)}
            />
          );
        }
        return (
          <SolidBox
            key={`floor-${cell}`}
            args={[CELL * 0.94, 0.04, CELL * 0.94]}
            color={(x + z) % 2 === 0 ? theme.floorA : theme.floorB}
            position={cellPos(x, z, 0.02)}
          />
        );
      })}
      {exitShown && (
        <SolidBox
          args={[CELL * 0.8, 0.08, CELL * 0.8]}
          color={enemiesLeft ? "#7dce82" : "#00ff00"}
          position={cellPos(cellX(exitCell), cellZ(exitCell), 0.05)}
        />
      )}
      {pickups.map((pickup) => (
        <PickupBody key={`pickup-${pickup.cell}`} x={cellX(pickup.cell)} z={cellZ(pickup.cell)} kind={pickup.kind} />
      ))}
      {bombs.map((bomb) => (
        <BombBody key={bomb.id} x={bomb.x} z={bomb.z} />
      ))}
      {flames.map((flame) =>
        flame.cells.map((cell) => (
          <SolidBox
            key={`flame-${flame.id}-${cell}`}
            args={[CELL * 0.92, 0.34, CELL * 0.92]}
            color={flame.cells[0] === cell ? "#ff0000" : "#ff9900"}
            position={cellPos(cellX(cell), cellZ(cell), 0.2)}
            opacity={0.85}
            castShadow={false}
          />
        ))
      )}
      {enemies.map((enemy) => (
        <EnemyBody key={enemy.id} enemy={enemy} />
      ))}
      <PlayerBody actor={playerRef} />
      {phase === "start" && <StartSign onStart={handleStart} />}
    </>
  );
}

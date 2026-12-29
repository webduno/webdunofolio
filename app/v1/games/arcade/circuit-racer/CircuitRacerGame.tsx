"use client";

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { Vector3, type Group, type PerspectiveCamera } from "three";
import { clamp, keepBest, toScore } from "@/lib/v1/math/scalar.js";
import { readGameRecord, writeGameRecord } from "@/lib/v1/storage";
import { SolidBox } from "@/components/v1/SolidBox";
import { ThirdPersonCamera } from "@/components/v1/ThirdPersonCamera";
import { useGameCore, usePauseGate } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import { useKeyboardControls } from "@/components/v1/useKeyboardControls";
import { Car, GRID_SLOTS, Track } from "./CircuitRacerActors";
import {
  HALF_WIDTH,
  LAPS,
  SAMPLES,
  TRACKS,
  nearestIndex,
  pointAt,
  wrap,
  type RaceTrack,
  type TrackPoint,
} from "./circuitRacerTrack";
import {
  HISTORY_CHAPTERS,
  HISTORY_EPILOGUE,
  HISTORY_QUALIFY_PLACE,
  historyRivalScale,
  type RacerSave,
} from "./circuitRacerHistory";
import styles from "./circuit-racer.module.css";

const ACCEL = 14;
const BRAKE = 22;
const REVERSE = 8;
const DRAG = 5;
const TOP_SPEED = 19;
const GRASS_SPEED = 7;
const STEER = 2.2;
const BUMP_RANGE = 1.5;
const COUNTDOWN = 3;
const GO_TIME = 0.7;
const FINISH = LAPS * SAMPLES;
const POINTS = [10, 6, 3, 1];
const PLAYER_SLOT = GRID_SLOTS[3];
const RIVALS = [
  { slot: GRID_SLOTS[0], speed: 17, color: "#ff0000" },
  { slot: GRID_SLOTS[1], speed: 16.2, color: "#00ff00" },
  { slot: GRID_SLOTS[2], speed: 15.4, color: "#7ad7ff" },
];
const GAME_ID = "circuit-racer";
const DEFAULT_SAVE: RacerSave = { historyUnlocked: 0, historyPlaces: [], historyDone: [] };

type RaceMode = "practice" | "history";
type Phase = "start" | "play" | "over";
type PlayerCar = { x: number; z: number; heading: number; speed: number; progress: number; index: number };
type RivalCar = { progress: number; offset: number; speed: number };
type Pedals = { left: boolean; right: boolean; gas: boolean; brake: boolean };
type Result = { place: number; time: number; points: number; qualified: boolean; chapter: number };
type View = {
  position: [number, number, number];
  look: [number, number, number];
  fov: number;
};

type IdleViews = Record<"start" | "over", { desktop: View; mobile: View }>;
type TrackScene = { buttonX: number; buttonZ: number; buttonHeading: number; views: IdleViews };

function gridView(
  spot: TrackPoint,
  back: number,
  up: number,
  side: number,
  lookSide: number,
  fov: number
): View {
  const { x, z, heading, rightX, rightZ } = spot;
  return {
    position: [
      x - Math.sin(heading) * back + rightX * side,
      up,
      z - Math.cos(heading) * back + rightZ * side,
    ],
    look: [
      x + Math.sin(heading) * 4 + rightX * lookSide,
      0.4,
      z + Math.cos(heading) * 4 + rightZ * lookSide,
    ],
    fov,
  };
}

function trackScene(track: RaceTrack): TrackScene {
  const gridSpot = track.points[SAMPLES - 6];
  const buttonSpot = track.points[SAMPLES - 4];
  return {
    buttonX: buttonSpot.x + buttonSpot.rightX * (HALF_WIDTH + 2.2),
    buttonZ: buttonSpot.z + buttonSpot.rightZ * (HALF_WIDTH + 2.2),
    buttonHeading: buttonSpot.heading,
    views: {
      start: {
        desktop: gridView(gridSpot, 6, 3.6, 4, 0, 54),
        mobile: gridView(gridSpot, 10, 6, 5, 4.5, 64),
      },
      over: {
        desktop: { position: [0, 48, 34], look: [0, 0, -1], fov: 55 },
        mobile: { position: [0, 80, 40], look: [0, 0, -1], fov: 62 },
      },
    },
  };
}

const SCENES = TRACKS.map(trackScene);

function isMobilePlay() {
  return window.matchMedia("(max-width: 768px)").matches;
}

function startCar(track: RaceTrack): PlayerCar {
  const spot = pointAt(track, PLAYER_SLOT.progress, PLAYER_SLOT.offset);
  return {
    x: spot.x,
    z: spot.z,
    heading: spot.heading,
    speed: 0,
    progress: PLAYER_SLOT.progress,
    index: wrap(PLAYER_SLOT.progress),
  };
}

function startRivals(scale = 1): RivalCar[] {
  return RIVALS.map((rival) => ({
    progress: rival.slot.progress,
    offset: rival.slot.offset,
    speed: rival.speed * scale,
  }));
}

function RacerIdleCamera({ phase, views }: { phase: "start" | "over"; views: IdleViews }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const look = useRef(new Vector3(...views.start.desktop.look));

  // R3F cameras are updated in place inside useFrame.
  // eslint-disable-next-line react-hooks/immutability
  useFrame(() => {
    const view = views[phase][isMobilePlay() ? "mobile" : "desktop"];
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

function RacerPlayCamera({
  target,
  yaw,
}: {
  target: { current: { x: number; z: number } };
  yaw: { current: number };
}) {
  const [mobile, setMobile] = useState(false);

  useLayoutEffect(() => {
    const query = window.matchMedia("(max-width: 768px)");
    const sync = () => setMobile(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  return (
    <ThirdPersonCamera
      target={target}
      yaw={yaw}
      distance={mobile ? 7.4 : 6}
      height={mobile ? 4.6 : 2.6}
      lookHeight={0.8}
      fov={mobile ? 70 : 62}
    />
  );
}

export function CircuitRacerGame() {
  const { pausedRef, playSoundEffect, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const keys = useKeyboardControls();
  const [save, setSave] = useState<RacerSave>(DEFAULT_SAVE);
  const [mode, setMode] = useState<RaceMode>("practice");
  const [chapter, setChapter] = useState(0);
  const modeRef = useRef<RaceMode>("practice");
  const chapterRef = useRef(0);
  const [trackIndex, setTrackIndex] = useState(0);
  const track = TRACKS[trackIndex];
  const scene = SCENES[trackIndex];
  const carMesh = useRef<Group>(null);
  const rivalMeshes = useRef<(Group | null)[]>([]);
  const car = useRef<PlayerCar>(startCar(track));
  const camYaw = useRef(car.current.heading);
  const rivals = useRef<RivalCar[]>(startRivals());
  const pedals = useRef<Pedals>({ left: false, right: false, gas: false, brake: false });
  const countdown = useRef(0);
  const goTimer = useRef(0);
  const shownLabel = useRef<string | null>(null);
  const raceTime = useRef(0);
  const shownSecond = useRef(0);
  const shownLap = useRef(1);
  const shownPlace = useRef(4);
  const bumpTimer = useRef(0);
  const playingRef = useRef(false);
  const [best, setBest] = useState(0);
  const [lore, setLore] = useState<string | null>(null);
  const [lap, setLap] = useState(1);
  const [place, setPlace] = useState(4);
  const [seconds, setSeconds] = useState(0);
  const [label, setLabel] = useState<string | null>(null);
  const [loreVisible, setLoreVisible] = useState(false);
  const loreTimer = useRef<number | undefined>(undefined);
  const [result, setResult] = useState<Result | null>(null);
  const [playing, setPlaying] = useState(false);
  usePauseGate(playing);
  const [gasOn, setGasOn] = useState(false);
  const phase: Phase = result ? "over" : playing ? "play" : "start";
  const activeChapter = HISTORY_CHAPTERS[chapter];
  const allHistoryDone = save.historyDone.every(Boolean) && save.historyDone.length === HISTORY_CHAPTERS.length;

  // The lore card shows at race start, then fades away so the track stays
  // visible; it comes back on the next race.
  useEffect(() => {
    return () => {
      if (loreTimer.current !== undefined) window.clearTimeout(loreTimer.current);
    };
  }, []);

  useEffect(() => {
    const record = readGameRecord<RacerSave>(GAME_ID);
    if (!record) return;
    if (record.best) setBest(record.best);
    const saved = record.save;
    if (!saved) return;
    const places = Array.isArray(saved.historyPlaces) ? saved.historyPlaces : [];
    const done = Array.isArray(saved.historyDone) ? saved.historyDone : [];
    const unlocked = Math.min(
      Math.max(Number(saved.historyUnlocked) || 0, 0),
      HISTORY_CHAPTERS.length - 1
    );
    setSave({ historyUnlocked: unlocked, historyPlaces: places, historyDone: done });
    setChapter(unlocked);
    chapterRef.current = unlocked;
    if (TRACKS[HISTORY_CHAPTERS[unlocked].trackIndex]) {
      const nextTrack = HISTORY_CHAPTERS[unlocked].trackIndex;
      car.current = startCar(TRACKS[nextTrack]);
      camYaw.current = car.current.heading;
      rivals.current = startRivals(historyRivalScale(unlocked));
      setTrackIndex(nextTrack);
    }
  }, []);

  const placeOnGrid = (trackToPark: RaceTrack, scale: number) => {
    car.current = startCar(trackToPark);
    camYaw.current = car.current.heading;
    rivals.current = startRivals(scale);
  };

  const commitSave = (next: RacerSave, nextBest?: number) => {
    const previous = readGameRecord<RacerSave>(GAME_ID);
    const mergedBest = nextBest !== undefined ? Math.max(nextBest, previous?.best || 0) : previous?.best;
    writeGameRecord<RacerSave>(GAME_ID, {
      best: mergedBest,
      progress: next.historyUnlocked,
      save: next,
    });
    setSave(next);
    if (mergedBest !== undefined) setBest(mergedBest);
  };

  const switchMode = (next: RaceMode) => {
    if (playing) {
      playSoundEffect("/v1/sfx/short/badbip.wav");
      showSnackbar("Finish the race first!");
      return;
    }
    modeRef.current = next;
    setMode(next);
    setResult(null);
    setLore(null);
    if (next === "history") {
      const target = HISTORY_CHAPTERS[chapterRef.current];
      placeOnGrid(TRACKS[target.trackIndex], historyRivalScale(chapterRef.current));
      setTrackIndex(target.trackIndex);
      showSnackbar(target.title);
    } else {
      placeOnGrid(track, 1);
    }
  };

  const selectChapter = (step: number) => {
    if (playing) return;
    const unlocked = save.historyUnlocked;
    const next = Math.min(Math.max(chapterRef.current + step, 0), unlocked);
    if (next === chapterRef.current) return;
    chapterRef.current = next;
    setChapter(next);
    const target = HISTORY_CHAPTERS[next];
    placeOnGrid(TRACKS[target.trackIndex], historyRivalScale(next));
    setTrackIndex(target.trackIndex);
    setResult(null);
    setLore(null);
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

  const selectTrack = (step: number) => {
    if (playing || modeRef.current !== "practice") return;
    const next = (trackIndex + step + TRACKS.length) % TRACKS.length;
    placeOnGrid(TRACKS[next], 1);
    setTrackIndex(next);
  };

  const startGame = () => {
    const scale = modeRef.current === "history" ? historyRivalScale(chapterRef.current) : 1;
    placeOnGrid(track, scale);
    if (modeRef.current === "history") showLore(HISTORY_CHAPTERS[chapterRef.current].lore);
    pedals.current = { left: false, right: false, gas: false, brake: false };
    setGasOn(false);
    countdown.current = COUNTDOWN;
    goTimer.current = 0;
    shownLabel.current = String(COUNTDOWN);
    raceTime.current = 0;
    shownSecond.current = 0;
    shownLap.current = 1;
    shownPlace.current = 4;
    bumpTimer.current = 0;
    playingRef.current = true;
    setLap(1);
    setPlace(4);
    setSeconds(0);
    setLabel(String(COUNTDOWN));
    setResult(null);
    setPlaying(true);
  };

  const showLore = (text: string) => {
    setLore(text);
    setLoreVisible(true);
    if (loreTimer.current !== undefined) window.clearTimeout(loreTimer.current);
    loreTimer.current = window.setTimeout(() => setLoreVisible(false), 9000);
  };

  const finishRace = (finalPlace: number) => {
    const raceMode = modeRef.current;
    const raceChapter = chapterRef.current;
    const points = POINTS[finalPlace - 1] ?? 0;
    playingRef.current = false;
    setPlaying(false);
    setLore(null);

    if (raceMode === "practice") {
      const storedBest = readGameRecord<RacerSave>(GAME_ID)?.best || best;
      const nextBest = keepBest(storedBest, points);
      commitSave(save, nextBest);
      setResult({ place: finalPlace, time: toScore(raceTime.current), points, qualified: false, chapter: raceChapter });
      playSoundEffect("/v1/sfx/short/badbip.wav");
      showSnackbar(finalPlace === 1 ? "You won the race" : `Finished P${finalPlace}`);
      return;
    }

    const qualified = finalPlace <= HISTORY_QUALIFY_PLACE;
    const places = [...save.historyPlaces];
    places[raceChapter] = finalPlace;
    const done = [...save.historyDone];
    done[raceChapter] = qualified || done[raceChapter] === true;
    const nextUnlocked = qualified
      ? Math.min(raceChapter + 1, HISTORY_CHAPTERS.length - 1)
      : save.historyUnlocked;
    const finishedAll = done.length === HISTORY_CHAPTERS.length && done.every(Boolean);
    const nextSave: RacerSave = {
      historyUnlocked: nextUnlocked,
      historyPlaces: places,
      historyDone: done,
    };
    commitSave(nextSave);

    if (qualified && raceChapter + 1 < HISTORY_CHAPTERS.length && nextUnlocked === raceChapter + 1) {
      chapterRef.current = raceChapter + 1;
      setChapter(raceChapter + 1);
      const nextChapter = HISTORY_CHAPTERS[raceChapter + 1];
      placeOnGrid(TRACKS[nextChapter.trackIndex], historyRivalScale(raceChapter + 1));
      setTrackIndex(nextChapter.trackIndex);
      showLore(nextChapter.lore);
      showSnackbar(`${nextChapter.title} unlocked!`);
    } else if (finishedAll) {
      showSnackbar(HISTORY_EPILOGUE);
    } else if (qualified) {
      showSnackbar("Chapter complete — replay to chase P1!");
    } else {
      showSnackbar(`P${finalPlace} — finish top ${HISTORY_QUALIFY_PLACE} to unlock the next chapter`);
    }

    setResult({ place: finalPlace, time: toScore(raceTime.current), points, qualified, chapter: raceChapter });
    playSoundEffect("/v1/sfx/short/badbip.wav");
  };

  const showLabel = (next: string | null) => {
    if (shownLabel.current === next) return;
    shownLabel.current = next;
    setLabel(next);
  };

  const holdPedal = (pedal: keyof Pedals, down: boolean) => {
    pedals.current = { ...pedals.current, [pedal]: down };
  };

  const pedalProps = (pedal: keyof Pedals) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      holdPedal(pedal, true);
    },
    onPointerUp: () => holdPedal(pedal, false),
    onPointerCancel: () => holdPedal(pedal, false),
  });

  const toggleGas = (event: PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    const next = !pedals.current.gas;
    holdPedal("gas", next);
    setGasOn(next);
  };

  const driveRivals = (dt: number) => {
    const mine = car.current.progress;
    for (const rival of rivals.current) {
      const gap = rival.progress - mine;
      const pace = gap > 12 ? 0.9 : gap < -12 ? 1.08 : 1;
      rival.progress += (rival.speed * pace * dt) / track.segment;
    }
  };

  const drivePlayer = (dt: number) => {
    const me = car.current;
    const steer =
      (keys.moveRight || pedals.current.right ? 1 : 0) - (keys.moveLeft || pedals.current.left ? 1 : 0);
    const gas = keys.moveForward || pedals.current.gas;
    const brake = keys.moveBackward || pedals.current.brake;

    if (gas) me.speed += ACCEL * dt;
    if (brake) me.speed -= (me.speed > 0 ? BRAKE : REVERSE) * dt;
    if (!gas && !brake) me.speed -= Math.sign(me.speed) * Math.min(Math.abs(me.speed), DRAG * dt);

    const near = nearestIndex(track, me.x, me.z, me.index);
    const limit = near.distance > HALF_WIDTH + 0.3 ? GRASS_SPEED : TOP_SPEED;
    if (me.speed > limit) me.speed = Math.max(limit, me.speed - 20 * dt);
    me.speed = Math.max(-5, me.speed);

    me.heading -= steer * STEER * dt * clamp(me.speed / 8, -1, 1);
    me.x = clamp(me.x + Math.sin(me.heading) * me.speed * dt, -44, 44);
    me.z = clamp(me.z + Math.cos(me.heading) * me.speed * dt, -34, 34);

    let step = near.index - me.index;
    if (step > SAMPLES / 2) step -= SAMPLES;
    if (step < -SAMPLES / 2) step += SAMPLES;
    me.progress += step;
    me.index = near.index;
  };

  const bumpRivals = (dt: number) => {
    bumpTimer.current = Math.max(0, bumpTimer.current - dt);
    const me = car.current;
    for (const rival of rivals.current) {
      const spot = pointAt(track, rival.progress, rival.offset);
      const dx = me.x - spot.x;
      const dz = me.z - spot.z;
      const distance = Math.hypot(dx, dz);
      if (distance >= BUMP_RANGE || distance === 0) continue;
      me.x = spot.x + (dx / distance) * BUMP_RANGE;
      me.z = spot.z + (dz / distance) * BUMP_RANGE;
      if (bumpTimer.current > 0) continue;
      me.speed *= 0.6;
      bumpTimer.current = 0.4;
    }
  };

  const stepRace = (dt: number) => {
    if (countdown.current > 0) {
      countdown.current = Math.max(0, countdown.current - dt);
      if (countdown.current > 0) {
        showLabel(String(Math.ceil(countdown.current)));
        return;
      }
      goTimer.current = GO_TIME;
      showLabel("GO");
    }

    if (goTimer.current > 0) {
      goTimer.current -= dt;
      if (goTimer.current <= 0) showLabel(null);
    }

    raceTime.current += dt;
    const nextSecond = toScore(raceTime.current);
    if (nextSecond !== shownSecond.current) {
      shownSecond.current = nextSecond;
      setSeconds(nextSecond);
    }

    drivePlayer(dt);
    driveRivals(dt);
    bumpRivals(dt);

    const me = car.current;
    const nextPlace = 1 + rivals.current.filter((rival) => rival.progress > me.progress).length;
    if (nextPlace !== shownPlace.current) {
      shownPlace.current = nextPlace;
      setPlace(nextPlace);
    }

    if (me.progress >= FINISH) {
      finishRace(nextPlace);
      return;
    }

    const nextLap = clamp(Math.floor(me.progress / SAMPLES) + 1, 1, LAPS);
    if (nextLap === shownLap.current) return;
    shownLap.current = nextLap;
    setLap(nextLap);
    showSnackbar(nextLap === LAPS ? "Final lap" : `Lap ${nextLap}`);
  };

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    if (playingRef.current && !pausedRef.current) stepRace(dt);
    camYaw.current = car.current.heading;

    rivals.current.forEach((rival, index) => {
      const mesh = rivalMeshes.current[index];
      if (!mesh) return;
      const spot = pointAt(track, rival.progress, rival.offset);
      mesh.position.set(spot.x, 0, spot.z);
      mesh.rotation.y = spot.heading;
    });

    const body = carMesh.current;
    if (!body) return;
    body.position.set(car.current.x, 0, car.current.z);
    body.rotation.y = car.current.heading;
  });

  useLayoutEffect(() => {
    // Clear on every re-render so a phase change never leaves the previous
    // screen's HUD on top (effect cleanups only run on unmount here).
    return () => setHud(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeChapter, best, chapter, gasOn, label, lap, lore, loreVisible, mode, place, playing, result, save, seconds, setHud, trackIndex, allHistoryDone]);

  useLayoutEffect(() => {
    const trackPicker = (
      <div className={styles.trackPicker}>
        <button
          className={styles.trackArrow}
          type="button"
          aria-label="Previous track"
          onClick={() => selectTrack(-1)}
        >
          ◀
        </button>
        <div className={styles.trackName}>{track.name}</div>
        <button
          className={styles.trackArrow}
          type="button"
          aria-label="Next track"
          onClick={() => selectTrack(1)}
        >
          ▶
        </button>
      </div>
    );

    const chapterPicker = (
      <div className={styles.trackPicker}>
        <button
          className={styles.trackArrow}
          type="button"
          aria-label="Previous chapter"
          onClick={() => selectChapter(-1)}
        >
          ◀
        </button>
        <div className={styles.trackName}>{activeChapter.title}</div>
        <button
          className={styles.trackArrow}
          type="button"
          aria-label="Next chapter"
          onClick={() => selectChapter(1)}
        >
          ▶
        </button>
      </div>
    );

    const modePicker = (
      <div className={`${styles.modeHud} ${styles.modeTop}`}>
        <button
          className={`${styles.modeButton} ${mode === "practice" ? styles.modeButtonOn : ""}`}
          type="button"
          onClick={() => switchMode("practice")}
        >
          Practice
        </button>
        <button
          className={`${styles.modeButton} ${mode === "history" ? styles.modeButtonOn : ""}`}
          type="button"
          onClick={() => switchMode("history")}
        >
          History{allHistoryDone ? " ✓" : ""}
        </button>
      </div>
    );

    const bottomPicker = mode === "history" ? chapterPicker : trackPicker;

    if (result) {
      const finishedChapter = HISTORY_CHAPTERS[result.chapter];
      setHud(
        <>
          <div
            className={styles.gameOver}
            style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}
          >
            <div className={styles.gameOverCard}>
              <p className={styles.gameOverTitle}>Finished P{result.place}</p>
              <p className={styles.gameOverCopy}>
                {finishedChapter.title}
                {result.qualified ? " · ✓" : ""}
              </p>
              <p className={styles.gameOverCopy}>Race time {result.time}s</p>
              <div className={styles.gameOverStats}>
                <span className={styles.pill}>
                  Points <span className={styles.pillBig}>{toScore(result.points)}</span>
                </span>
                {best > 0 && (
                  <span className={`${styles.pill} ${styles.pillGold}`}>
                    Best {toScore(best)}
                  </span>
                )}
              </div>
              <button className={styles.restart} type="button" onClick={startGame}>
                Restart
              </button>
            </div>
          </div>
          {modePicker}
          {bottomPicker}
        </>
      );
      return () => setHud(null);
    }

    if (!playing) {
      setHud(
        <>
          <div className={styles.idleCard}>
            <div className={styles.idleTitle}>
              {mode === "history" ? activeChapter.title : "Practice"}
            </div>
            <div className={styles.idleMeta}>
              {mode === "history" && save.historyDone[chapter] && (
                <span className={`${styles.pill} ${styles.pillGreen}`}>Chapter ✓</span>
              )}
              {mode === "history" && save.historyPlaces[chapter] && (
                <span className={`${styles.pill} ${styles.pillGold}`}>
                  Best P{save.historyPlaces[chapter]}
                </span>
              )}
              {best > 0 && (
                <span className={`${styles.pill} ${styles.pillGold}`}>Best {toScore(best)}</span>
              )}
            </div>
            <button className={styles.playButton} type="button" onClick={startGame}>
              Start race
            </button>
          </div>
          {modePicker}
          {bottomPicker}
        </>
      );
      return () => setHud(null);
    }

    setHud(
      <div className={styles.hud}>
        <div className={styles.stats}>
          <span className={styles.pill}>
            Lap {lap}/{LAPS}
          </span>
          <span className={styles.pill}>{toScore(seconds)}s</span>
          {mode === "practice" && <span className={`${styles.pill} ${styles.pillGreen}`}>Practice</span>}
          {best > 0 && <span className={`${styles.pill} ${styles.pillGold}`}>Best {toScore(best)}</span>}
        </div>
        <div className={styles.place}>P{place}</div>
        {mode === "history" && loreVisible && !label && (
          <div className={styles.loreCard}>
            <div className={styles.loreTitle}>{activeChapter.title}</div>
            {lore && <div className={styles.lore}>{lore}</div>}
          </div>
        )}
        {label && <div className={styles.countdown}>{label}</div>}
        <div className={styles.pedals}>
          <div className={styles.pedalGroup}>
            <button className={styles.left} type="button" aria-label="Steer left" {...pedalProps("left")}>
              ◀
            </button>
            <button className={styles.right} type="button" aria-label="Steer right" {...pedalProps("right")}>
              ▶
            </button>
          </div>
          <div className={styles.pedalGroup}>
            <button className={styles.brake} type="button" aria-label="Brake" {...pedalProps("brake")}>
              Brake
            </button>
            <button
              className={`${styles.gas} ${gasOn ? styles.gasOn : ""}`}
              type="button"
              role="checkbox"
              aria-checked={gasOn}
              aria-label="Gas"
              onPointerDown={toggleGas}
            >
              {gasOn ? "✓ Gas" : "Gas"}
            </button>
          </div>
        </div>
      </div>
    );

    return () => setHud(null);
  }, [
    activeChapter,
    best,
    chapter,
    gasOn,
    label,
    lap,
    lore,
    loreVisible,
    mode,
    place,
    playing,
    result,
    save,
    seconds,
    setHud,
    trackIndex,
    allHistoryDone,
  ]);

  const startSpot = startCar(track);

  return (
    <>
      {phase === "play" ? (
        <RacerPlayCamera target={car} yaw={camYaw} />
      ) : (
        <RacerIdleCamera phase={phase} views={scene.views} />
      )}
      <Track track={track} />
      {RIVALS.map((rival, index) => {
        const spot = pointAt(track, rival.slot.progress, rival.slot.offset);
        return (
          <Car
            key={rival.color}
            ref={(mesh) => {
              rivalMeshes.current[index] = mesh;
            }}
            color={rival.color}
            position={[spot.x, 0, spot.z]}
            heading={spot.heading}
          />
        );
      })}
      <Car
        ref={carMesh}
        color="#ff9900"
        position={[startSpot.x, 0, startSpot.z]}
        heading={startSpot.heading}
      />
      {phase === "start" && (
        <>
          <SolidBox
            args={[1.4, 0.28, 0.7]}
            color="#0099ff"
            position={[scene.buttonX, 0.2, scene.buttonZ]}
            onClick={handleStart}
          />
          <Text
            color="#123"
            fontSize={0.34}
            position={[scene.buttonX, 0.8, scene.buttonZ]}
            rotation={[0, scene.buttonHeading + Math.PI, 0]}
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

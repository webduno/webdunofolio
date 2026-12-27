"use client";

import { useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { Vector3, type Group, type PerspectiveCamera } from "three";
import { clamp, keepBest, toScore } from "@/lib/v1/math/scalar.js";
import { SolidBox } from "@/components/v1/SolidBox";
import { ThirdPersonCamera } from "@/components/v1/ThirdPersonCamera";
import { useGameCore } from "@/components/v1/GameCore";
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

type Phase = "start" | "play" | "over";
type PlayerCar = { x: number; z: number; heading: number; speed: number; progress: number; index: number };
type RivalCar = { progress: number; offset: number; speed: number };
type Pedals = { left: boolean; right: boolean; gas: boolean; brake: boolean };
type Result = { place: number; time: number; points: number };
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

function startRivals(): RivalCar[] {
  return RIVALS.map((rival) => ({
    progress: rival.slot.progress,
    offset: rival.slot.offset,
    speed: rival.speed,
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
  const { playSoundEffect, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const keys = useKeyboardControls();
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
  const [lap, setLap] = useState(1);
  const [place, setPlace] = useState(4);
  const [seconds, setSeconds] = useState(0);
  const [label, setLabel] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [playing, setPlaying] = useState(false);
  const [gasOn, setGasOn] = useState(false);
  const phase: Phase = result ? "over" : playing ? "play" : "start";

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
    const next = (trackIndex + step + TRACKS.length) % TRACKS.length;
    car.current = startCar(TRACKS[next]);
    camYaw.current = car.current.heading;
    rivals.current = startRivals();
    setTrackIndex(next);
  };

  const startGame = () => {
    car.current = startCar(track);
    camYaw.current = car.current.heading;
    rivals.current = startRivals();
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

  const finishRace = (finalPlace: number) => {
    const points = POINTS[finalPlace - 1] ?? 0;
    playingRef.current = false;
    setBest((current) => keepBest(current, points));
    setResult({ place: finalPlace, time: toScore(raceTime.current), points });
    setPlaying(false);
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar(finalPlace === 1 ? "You won the race" : `Finished P${finalPlace}`);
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
    if (playingRef.current) stepRace(dt);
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

    if (result) {
      setHud(
        <>
          <div
            className={styles.gameOver}
            style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}
          >
            <p className={styles.gameOverTitle}>Finished P{result.place}</p>
            <p className={styles.gameOverCopy}>Race time {result.time}s</p>
            <p className={styles.gameOverScore}>{toScore(result.points)}</p>
            {best > 0 && <p className={styles.gameOverBest}>{toScore(best)}</p>}
            <button className={styles.restart} type="button" onClick={startGame}>
              Restart
            </button>
          </div>
          {trackPicker}
        </>
      );
      return () => setHud(null);
    }

    if (!playing) {
      setHud(
        <>
          <div className="game-hud">
            <div className="game-hud-score">Race</div>
            {best > 0 && <div className="game-hud-best">{toScore(best)}</div>}
          </div>
          {trackPicker}
        </>
      );
      return () => setHud(null);
    }

    setHud(
      <div className={styles.hud}>
        <div className={styles.lap}>
          Lap {lap}/{LAPS}
        </div>
        <div className={styles.time}>{toScore(seconds)}s</div>
        <div className={styles.place}>P{place}</div>
        {best > 0 && <div className={styles.best}>{toScore(best)}</div>}
        {label && <div className={styles.countdown}>{label}</div>}
        <button className={styles.left} type="button" aria-label="Steer left" {...pedalProps("left")}>
          ◀
        </button>
        <button className={styles.right} type="button" aria-label="Steer right" {...pedalProps("right")}>
          ▶
        </button>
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
    );

    return () => setHud(null);
  }, [best, gasOn, label, lap, place, playing, result, seconds, setHud, trackIndex]);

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

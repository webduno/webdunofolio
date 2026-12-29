"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { Vector3, type Group, type Mesh, type MeshStandardMaterial, type PerspectiveCamera } from "three";
import { clamp, damp, keepBest, toScore } from "@/lib/v1/math/scalar.js";
import { CapsuleBody } from "@/components/v1/CapsuleBody";
import { GameHud } from "@/components/v1/GameHud";
import { SolidBox } from "@/components/v1/SolidBox";
import { TouchJoystick } from "@/components/v1/TouchJoystick";
import { useGameCore, usePauseGate } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import { useKeyboardControls } from "@/components/v1/useKeyboardControls";
import { RoomScene, plateColor, toggleColor } from "./EchoRoomActors";
import {
  BOOST_MULT,
  BOOST_TIME,
  EXIT,
  EXIT_REACH,
  PLAYER_R,
  ROOM,
  START,
  echoSpot,
  onSpeedPad,
  plateHeld,
  roomAt,
  touches,
  type Echo,
  type Sample,
} from "./echoRoomWorld";
import styles from "./echo-room.module.css";

const SPEED = 4.2;
const MAX_ECHOES = 5;
const ECHO_COLOR = "#7ad7ff";
const START_YAW = Math.PI;

type Phase = "start" | "play" | "over";
type Spot = { x: number; z: number; yaw: number };
type View = {
  position: [number, number, number];
  look: [number, number, number];
  fov: number;
};

const IDLE_VIEWS: Record<"start" | "over", { desktop: View; mobile: View }> = {
  start: {
    desktop: { position: [0, 9, 10], look: [0, 0, 1.5], fov: 54 },
    mobile: { position: [0, 16, 13], look: [0, 0, 1], fov: 66 },
  },
  over: {
    desktop: { position: [9, 15, 11], look: [0, 0, 0], fov: 52 },
    mobile: { position: [11, 20, 14], look: [0, 0, 0], fov: 64 },
  },
};

function isMobilePlay() {
  return window.matchMedia("(max-width: 768px)").matches;
}

function playView(target: { x: number; z: number }, mobile: boolean): View {
  const x = target.x * 0.35;
  const z = target.z * 0.35;
  if (mobile) return { position: [x, 17, z + 8.5], look: [x, 0, z - 0.4], fov: 64 };
  return { position: [x, 12.5, z + 7.5], look: [x, 0, z - 0.6], fov: 54 };
}

function EchoCamera({ phase, target }: { phase: Phase; target: { current: { x: number; z: number } } }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const look = useRef(new Vector3(...IDLE_VIEWS.start.desktop.look));

  // R3F cameras are updated in place inside useFrame.
  // eslint-disable-next-line react-hooks/immutability
  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const mobile = isMobilePlay();
    const view = phase === "play" ? playView(target.current, mobile) : IDLE_VIEWS[phase][mobile ? "mobile" : "desktop"];
    // eslint-disable-next-line react-hooks/immutability
    camera.fov = damp(camera.fov, view.fov, 5, dt);
    // eslint-disable-next-line react-hooks/immutability
    camera.position.x = damp(camera.position.x, view.position[0], 5, dt);
    camera.position.y = damp(camera.position.y, view.position[1], 5, dt);
    camera.position.z = damp(camera.position.z, view.position[2], 5, dt);
    look.current.x = damp(look.current.x, view.look[0], 5, dt);
    look.current.y = damp(look.current.y, view.look[1], 5, dt);
    look.current.z = damp(look.current.z, view.look[2], 5, dt);
    camera.lookAt(look.current);
    camera.updateProjectionMatrix();
  });

  return null;
}

export function EchoRoomGame() {
  const { pausedRef, playSoundEffect, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const keys = useKeyboardControls();
  const playerMesh = useRef<Group>(null);
  const echoMeshes = useRef<(Group | null)[]>([]);
  const gateMeshes = useRef<(Mesh | null)[]>([]);
  const plateMeshes = useRef<(Mesh | null)[]>([]);
  const toggleMeshes = useRef<(Mesh | null)[]>([]);
  const doorMesh = useRef<Mesh | null>(null);
  const player = useRef({ ...START });
  const facing = useRef(START_YAW);
  const stick = useRef({ x: 0, y: 0 });
  const echoRequest = useRef(false);
  const jumpWas = useRef(false);
  const roomRef = useRef(0);
  const echoes = useRef<Echo[]>([]);
  const echoSpots = useRef<(Spot | null)[]>([]);
  const samples = useRef<Sample[]>([]);
  const loopT = useRef(0);
  const shownSecond = useRef(0);
  const echoesLeftRef = useRef(0);
  const gateOpen = useRef<boolean[]>([]);
  const platesHeld = useRef<boolean[]>([]);
  const toggleActive = useRef<boolean[]>([]);
  const toggleHeldPrev = useRef<boolean[]>([]);
  const boostUntil = useRef(0);
  const doorHeldRef = useRef(0);
  const scoreRef = useRef(0);
  const playingRef = useRef(false);
  const [roomIndex, setRoomIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [echoesLeft, setEchoesLeft] = useState(0);
  const [doorHeld, setDoorHeld] = useState(0);
  const [playing, setPlaying] = useState(false);
  usePauseGate(playing);
  const [over, setOver] = useState(false);
  const phase: Phase = over ? "over" : playing ? "play" : "start";
  const { room, lap, world } = roomAt(roomIndex);
  const doorNeed = room.plates.filter((plate) => plate.opens === "door").length;

  const resetLoop = () => {
    const { loopTime } = roomAt(roomRef.current);
    player.current = { ...START };
    facing.current = START_YAW;
    samples.current = [{ t: 0, x: START.x, z: START.z, yaw: START_YAW }];
    loopT.current = 0;
    boostUntil.current = 0;
    toggleActive.current = (roomAt(roomRef.current).room.toggles ?? []).map(() => false);
    toggleHeldPrev.current = (roomAt(roomRef.current).room.toggles ?? []).map(() => false);
    for (const echo of echoes.current) {
      echo.cursor = 0;
      echo.broken = false;
    }
    echoSpots.current = echoes.current.map((echo) => echo.samples[0]);
    shownSecond.current = Math.ceil(loopTime);
    setSeconds(shownSecond.current);
  };

  const loadRoom = (index: number) => {
    const next = roomAt(index).room;
    roomRef.current = index;
    echoes.current = [];
    echoesLeftRef.current = next.echoes;
    gateOpen.current = next.gates.map(() => false);
    platesHeld.current = next.plates.map(() => false);
    doorHeldRef.current = 0;
    setRoomIndex(index);
    setEchoesLeft(next.echoes);
    setDoorHeld(0);
    resetLoop();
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
    stick.current = { x: 0, y: 0 };
    echoRequest.current = false;
    jumpWas.current = false;
    scoreRef.current = 0;
    playingRef.current = true;
    loadRoom(0);
    setScore(0);
    setOver(false);
    setPlaying(true);
    playSoundEffect("/v1/sfx/short/start.mp3");
    showSnackbar("Stand on the green plate, then press Echo", 2600);
  };

  const endGame = () => {
    playingRef.current = false;
    setBest((current) => keepBest(current, scoreRef.current));
    setPlaying(false);
    setOver(true);
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar(`Out of echoes. Score ${scoreRef.current}`);
  };

  const endLoop = (byTimer: boolean) => {
    if (echoesLeftRef.current <= 0) {
      if (byTimer) {
        endGame();
        return;
      }
      playSoundEffect("/v1/sfx/short/errorbip.mp3");
      showSnackbar("No echoes left. Reach the door");
      return;
    }
    echoes.current.push({ samples: samples.current, cursor: 0, broken: false });
    echoesLeftRef.current -= 1;
    setEchoesLeft(echoesLeftRef.current);
    playSoundEffect("/v1/sfx/short/clicky.mp3");
    showSnackbar(`Echo ${echoes.current.length} recorded${byTimer ? " (time up)" : ""}`);
    resetLoop();
  };

  const clearRoom = () => {
    const points = 1 + echoesLeftRef.current;
    scoreRef.current += points;
    setScore(scoreRef.current);
    playSoundEffect("/v1/sfx/short/cheer.mp3");
    const next = roomRef.current + 1;
    const prevWorld = roomAt(roomRef.current);
    const nextInfo = roomAt(next);
    showSnackbar(
      nextInfo.world > prevWorld.world
        ? `World 1 cleared +${points}. Welcome to world 2: new mechanics`
        : nextInfo.lap > prevWorld.lap
          ? `All rooms cleared +${points}. Loops get shorter`
          : `Room cleared +${points}`
    );
    loadRoom(next);
  };

  const solidAt = (x: number, z: number, skip: Set<number>) => {
    const current = roomAt(roomRef.current).room;
    if (current.walls.some((wall) => touches(x, z, wall))) return true;
    return current.gates.some((gate, index) => !gateOpen.current[index] && !skip.has(index) && touches(x, z, gate));
  };

  const tryMove = (dx: number, dz: number) => {
    const current = roomAt(roomRef.current).room;
    const { x, z } = player.current;
    const inside = new Set(current.gates.map((gate, index) => (touches(x, z, gate) ? index : -1)));
    const edge = ROOM - PLAYER_R;
    const nextX = clamp(x + dx, -edge, edge);
    if (!solidAt(nextX, z, inside)) player.current.x = nextX;
    const nextZ = clamp(z + dz, -edge, edge);
    if (!solidAt(player.current.x, nextZ, inside)) player.current.z = nextZ;
  };

  const stepPlay = (dt: number) => {
    const { room: current, loopTime } = roomAt(roomRef.current);
    loopT.current += dt;
    if (loopT.current >= loopTime) {
      endLoop(true);
      return;
    }
    const nextSecond = Math.ceil(loopTime - loopT.current);
    if (nextSecond !== shownSecond.current) {
      shownSecond.current = nextSecond;
      setSeconds(nextSecond);
    }

    const jumpPressed = keys.jump && !jumpWas.current;
    jumpWas.current = keys.jump;
    if (jumpPressed || echoRequest.current) {
      echoRequest.current = false;
      endLoop(false);
      return;
    }

    // Speed pads: standing on one (re)starts a boost window; the boost
    // applies to this and later movement until it expires. Echoes replaying
    // a boosted run move at the recorded speed between samples.
    const boosted = loopT.current < boostUntil.current;
    if (onSpeedPad(current, player.current.x, player.current.z)) boostUntil.current = loopT.current + BOOST_TIME;
    const speedNow = boosted || loopT.current < boostUntil.current ? SPEED * BOOST_MULT : SPEED;

    const keyX = (keys.moveRight ? 1 : 0) - (keys.moveLeft ? 1 : 0);
    const keyY = (keys.moveForward ? 1 : 0) - (keys.moveBackward ? 1 : 0);
    const sideways = clamp(keyX + stick.current.x, -1, 1);
    const ahead = clamp(keyY + stick.current.y, -1, 1);
    const amount = Math.min(1, Math.hypot(sideways, ahead));
    if (amount > 0.12) {
      const length = Math.hypot(sideways, ahead) || 1;
      facing.current = Math.atan2(sideways, -ahead);
      tryMove((sideways / length) * amount * speedNow * dt, (-ahead / length) * amount * speedNow * dt);
    }
    samples.current.push({ t: loopT.current, x: player.current.x, z: player.current.z, yaw: facing.current });

    echoSpots.current = echoes.current.map((echo) => (echo.broken ? null : echoSpot(echo, loopT.current)));
    const echoPositions: { x: number; z: number }[] = [];
    for (const spot of echoSpots.current) {
      if (spot) echoPositions.push(spot);
    }
    const spots: { x: number; z: number }[] = [player.current, ...echoPositions];

    // Toggle switches latch on the rising edge of being held by anyone.
    (current.toggles ?? []).forEach((toggle, toggleIndex) => {
      const heldNow = plateHeld(toggle, spots);
      if (heldNow && !toggleHeldPrev.current[toggleIndex]) {
        toggleActive.current[toggleIndex] = !toggleActive.current[toggleIndex];
        playSoundEffect("/v1/sfx/short/bop.mp3", 0.6);
      }
      toggleHeldPrev.current[toggleIndex] = heldNow;
    });

    // Plates: raw hold, then twin link (both must be held), then ghost
    // filter (echoes only - the live player cannot hold a ghost plate).
    const rawHeld = current.plates.map((plate) => plateHeld(plate, spots));
    platesHeld.current = current.plates.map((plate, index) => {
      if (!rawHeld[index]) return false;
      if (plate.gateTwin !== undefined && !rawHeld[plate.gateTwin]) return false;
      if (plate.ghost) return plateHeld(plate, echoPositions);
      return true;
    });
    gateOpen.current = current.gates.map((_, index) =>
      current.plates.some((plate, plateIndex) => plate.opens === index && platesHeld.current[plateIndex]) ||
      (current.toggles ?? []).some((toggle, toggleIndex) => toggle.opens === index && toggleActive.current[toggleIndex])
    );

    // Echoes ignore ghost gates entirely (they pass through them).
    const ghostGates = new Set(current.ghostGates ?? []);
    echoes.current.forEach((echo, index) => {
      const spot = echoSpots.current[index];
      if (!spot) return;
      const blocked = current.gates.some((gate, gateIndex) => !gateOpen.current[gateIndex] && !ghostGates.has(gateIndex) && touches(spot.x, spot.z, gate, 0.2));
      if (!blocked) return;
      echo.broken = true;
      echoSpots.current[index] = null;
      playSoundEffect("/v1/sfx/short/errorbip.mp3");
      showSnackbar(`Paradox! Echo ${index + 1} walked into a closed gate`);
    });

    const held = current.plates.filter((plate, index) => plate.opens === "door" && platesHeld.current[index]).length;
    if (held !== doorHeldRef.current) {
      if (held > doorHeldRef.current) playSoundEffect("/v1/sfx/short/bop.mp3", 0.6);
      doorHeldRef.current = held;
      setDoorHeld(held);
    }
    const need = current.plates.filter((plate) => plate.opens === "door").length;
    if (held < need) return;
    if (Math.hypot(player.current.x - EXIT.x, player.current.z - EXIT.z) < EXIT_REACH) clearRoom();
  };

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    if (playingRef.current && !pausedRef.current) stepPlay(dt);

    const current = roomAt(roomRef.current).room;
    for (let index = 0; index < MAX_ECHOES; index += 1) {
      const mesh = echoMeshes.current[index];
      if (!mesh) continue;
      const spot = echoSpots.current[index];
      mesh.visible = Boolean(spot) && playingRef.current;
      if (!spot) continue;
      mesh.position.set(spot.x, 0, spot.z);
      mesh.rotation.y = spot.yaw;
    }

    current.plates.forEach((plate, index) => {
      const mesh = plateMeshes.current[index];
      if (!mesh) return;
      const held = Boolean(platesHeld.current[index]);
      (mesh.material as MeshStandardMaterial).color.set(plateColor(plate.opens, held, plate.ghost));
      mesh.position.y = held ? 0.015 : 0.04;
    });

    (current.toggles ?? []).forEach((toggle, index) => {
      const mesh = toggleMeshes.current[index];
      if (!mesh) return;
      const active = Boolean(toggleActive.current[index]);
      (mesh.material as MeshStandardMaterial).color.set(toggleColor(toggle.opens, active));
      mesh.position.y = active ? 0.04 : 0.07;
    });

    current.gates.forEach((_, index) => {
      const mesh = gateMeshes.current[index];
      if (!mesh) return;
      mesh.visible = !gateOpen.current[index];
    });

    const door = doorMesh.current;
    const body = playerMesh.current;
    if (!door || !body) return;
    const doorPlates = current.plates.filter((plate) => plate.opens === "door").length;
    door.visible = doorHeldRef.current < doorPlates;
    body.position.set(player.current.x, 0, player.current.z);
    body.rotation.y = facing.current;
  });

  useLayoutEffect(() => {
    if (over) {
      setHud(
        <div
          className={styles.gameOver}
          style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}
        >
          <p className={styles.gameOverTitle}>Out of echoes</p>
          <p className={styles.gameOverCopy}>Rooms cleared {roomIndex}</p>
          <p className={styles.gameOverScore}>{toScore(score)}</p>
          {best > 0 && <p className={styles.gameOverBest}>{toScore(best)}</p>}
          <button className={styles.restart} type="button" onClick={startGame}>
            Restart
          </button>
        </div>
      );
      return () => setHud(null);
    }

    if (!playing) return;

    const doorOpen = doorHeld >= doorNeed;
    const goal = doorOpen
      ? "Door open. Reach the exit"
      : room.ghostGates?.length
        ? `Ghost gate: leave an echo on the pale plate. Green ${doorHeld}/${doorNeed}. Echoes ${echoesLeft}`
        : room.toggles?.length
          ? `Flip ${doorHeld >= doorNeed ? "the switch" : "a switch"} to latch the gate. Green ${doorHeld}/${doorNeed}. Echoes ${echoesLeft}`
          : room.speedPads?.length
            ? `Yellow pads boost your speed. Green ${doorHeld}/${doorNeed}. Echoes ${echoesLeft}`
            : `Green plates ${doorHeld}/${doorNeed}. Echoes left ${echoesLeft}`;
    setHud(
      <div className={styles.hud}>
        <div className={styles.time}>{toScore(seconds)}</div>
        <div className={styles.room}>
          {world === 2 ? "World 2 · Relay: " : ""}Room {roomIndex + 1}: {room.name}
          {lap > 0 ? ` (lap ${lap + 1})` : ""}
        </div>
        <div className={styles.goal}>{goal}</div>
        <div className={styles.score}>{toScore(score)}</div>
        {best > 0 && <div className={styles.best}>{toScore(best)}</div>}
        <TouchJoystick
          onMove={(x, y) => {
            stick.current = { x, y };
          }}
        />
        <button
          className={styles.echoButton}
          type="button"
          onPointerDown={(event) => {
            event.preventDefault();
            echoRequest.current = true;
          }}
        >
          Echo
          <span className={styles.echoCount}>{echoesLeft}</span>
        </button>
      </div>
    );

    return () => setHud(null);
  }, [best, doorHeld, doorNeed, echoesLeft, lap, over, playing, room, roomIndex, score, seconds, setHud, world]);

  return (
    <>
      {phase === "start" ? (
        <GameHud score={score} best={best} playing={playing} prompt="Echo" />
      ) : null}
      <EchoCamera phase={phase} target={player} />
      <RoomScene
        key={roomIndex}
        room={room}
        gateMeshes={gateMeshes}
        plateMeshes={plateMeshes}
        toggleMeshes={toggleMeshes}
        doorMesh={doorMesh}
      />
      {Array.from({ length: MAX_ECHOES }, (_, index) => (
        <group
          key={index}
          ref={(mesh) => {
            echoMeshes.current[index] = mesh;
          }}
          visible={false}
        >
          <CapsuleBody color={ECHO_COLOR} opacity={0.5} />
        </group>
      ))}
      <CapsuleBody ref={playerMesh} position={[START.x, 0, START.z]} />
      {phase === "start" && (
        <>
          <SolidBox
            args={[1.4, 0.28, 0.7]}
            color="#0099ff"
            position={[0, 0.2, 2.7]}
            onClick={handleStart}
          />
          <Text
            color="#0099ff"
            fontSize={0.32}
            position={[0, 0.08, 1.8]}
            rotation={[-Math.PI / 2, 0, 0]}
            anchorX="center"
            onClick={handleStart}
          >
            Click the BLUE Button to Play
          </Text>
          <Text
            color="#123"
            fontSize={0.22}
            maxWidth={7}
            textAlign="center"
            position={[0, 0.08, 0.9]}
            rotation={[-Math.PI / 2, 0, 0]}
            anchorX="center"
          >
            {
              world === 2
                ? "World 2 introduces new mechanics each room.\nLinked plates need both held. Ghost plates only count echoes.\nSwitches latch gates. Yellow pads boost your speed."
                : "Press Echo to save your run. Next loop your echo replays it.\nHold every green plate to open the door. Orange plates open gates."
            }
          </Text>
        </>
      )}
    </>
  );
}

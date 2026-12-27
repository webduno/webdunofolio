"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { Vector3, type Group, type PerspectiveCamera } from "three";
import { clamp, keepBest, pick, toScore } from "@/lib/v1/math/scalar.js";
import { overlaps2 } from "@/lib/v1/math/aabb.js";
import { CapsuleBody } from "@/components/v1/CapsuleBody";
import { GameHud } from "@/components/v1/GameHud";
import { SolidBox } from "@/components/v1/SolidBox";
import { ThirdPersonCamera } from "@/components/v1/ThirdPersonCamera";
import { TouchJoystick } from "@/components/v1/TouchJoystick";
import { useGameCore } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import { useKeyboardControls } from "@/components/v1/useKeyboardControls";
import { Town, VanBody } from "./NightCourierActors";
import {
  DEPOT_RADIUS,
  DOORS,
  DOOR_REACH,
  PLAYER_R,
  TOWN,
  blocksCamera,
  bodyBox,
  hitsBuilding,
  startVans,
  vanBox,
  vanPlace,
  vanYaw,
  type Van,
} from "./nightCourierWorld";
import styles from "./night-courier.module.css";

const SPEED = 4.2;
const START_TIME = 45;
const HIT_PENALTY = 5;
const SAFE_TIME = 1.2;
const LOOK_SPEED = 0.006;
const FOLLOW_TURN = 2.4;
const QUOTA_STEP = 5;
const START_VANS = startVans();
const PLAYER_START = { x: 0, z: -0.5 };

type Phase = "start" | "play" | "over";
type View = {
  position: [number, number, number];
  look: [number, number, number];
  fov: number;
};

const IDLE_VIEWS: Record<"start" | "over", { desktop: View; mobile: View }> = {
  start: {
    desktop: { position: [0, 6.5, 5.2], look: [0, 0, 0.5], fov: 54 },
    mobile: { position: [0, 7.5, 4.2], look: [0, 0, 0.5], fov: 64 },
  },
  over: {
    desktop: { position: [11, 12, 11], look: [0, 0, 0], fov: 52 },
    mobile: { position: [14, 18, 14], look: [0, 0, 0], fov: 64 },
  },
};

function isMobilePlay() {
  return window.matchMedia("(max-width: 768px)").matches;
}

function turnToward(current: number, target: number, rate: number, dt: number) {
  const diff = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + diff * (1 - Math.exp(-rate * dt));
}

function NightIdleCamera({ phase }: { phase: "start" | "over" }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const look = useRef(new Vector3(...IDLE_VIEWS.start.desktop.look));

  // R3F cameras are updated in place inside useFrame.
  // eslint-disable-next-line react-hooks/immutability
  useFrame(() => {
    const view = IDLE_VIEWS[phase][isMobilePlay() ? "mobile" : "desktop"];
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

function NightPlayCamera({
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
      distance={mobile ? 6.4 : 4.2}
      height={mobile ? 4 : 2.6}
      fov={mobile ? 66 : 60}
      blocked={blocksCamera}
    />
  );
}

export function NightCourierGame() {
  const { playSoundEffect, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const keys = useKeyboardControls();
  const playerMesh = useRef<Group>(null);
  const arrowMesh = useRef<Group>(null);
  const vanMeshes = useRef<(Group | null)[]>([]);
  const player = useRef({ ...PLAYER_START });
  const facing = useRef(Math.PI);
  const camYaw = useRef(Math.PI);
  const stick = useRef({ x: 0, y: 0 });
  const lookDrag = useRef<{ id: number; x: number } | null>(null);
  const vans = useRef<Van[]>(startVans());
  const carryingRef = useRef(false);
  const targetRef = useRef<number | null>(null);
  const lastDoor = useRef(-1);
  const timeLeft = useRef(START_TIME);
  const shownSecond = useRef(START_TIME);
  const safeTimer = useRef(0);
  const scoreRef = useRef(0);
  const playingRef = useRef(false);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [seconds, setSeconds] = useState(START_TIME);
  const [carrying, setCarrying] = useState(false);
  const [targetDoor, setTargetDoor] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [over, setOver] = useState(false);
  const phase: Phase = over ? "over" : playing ? "play" : "start";

  useEffect(() => {
    const handleDown = (event: PointerEvent) => {
      if (!playingRef.current || lookDrag.current) return;
      if (!(event.target instanceof HTMLCanvasElement)) return;
      lookDrag.current = { id: event.pointerId, x: event.clientX };
    };
    const handleMove = (event: PointerEvent) => {
      const drag = lookDrag.current;
      if (!drag || drag.id !== event.pointerId) return;
      camYaw.current -= (event.clientX - drag.x) * LOOK_SPEED;
      drag.x = event.clientX;
    };
    const handleUp = (event: PointerEvent) => {
      if (lookDrag.current?.id !== event.pointerId) return;
      lookDrag.current = null;
    };
    window.addEventListener("pointerdown", handleDown);
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
    return () => {
      window.removeEventListener("pointerdown", handleDown);
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
    };
  }, []);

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
    player.current = { ...PLAYER_START };
    facing.current = Math.PI;
    camYaw.current = Math.PI;
    stick.current = { x: 0, y: 0 };
    lookDrag.current = null;
    vans.current = startVans();
    carryingRef.current = false;
    targetRef.current = null;
    lastDoor.current = -1;
    timeLeft.current = START_TIME;
    shownSecond.current = START_TIME;
    safeTimer.current = 0;
    scoreRef.current = 0;
    playingRef.current = true;
    setScore(0);
    setSeconds(START_TIME);
    setCarrying(false);
    setTargetDoor(null);
    setOver(false);
    setPlaying(true);
  };

  const endGame = () => {
    playingRef.current = false;
    setBest((current) => keepBest(current, scoreRef.current));
    setPlaying(false);
    setOver(true);
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar(`Night over. Packages delivered ${scoreRef.current}`);
  };

  const pickUp = () => {
    const options = DOORS.map((_, index) => index).filter((index) => index !== lastDoor.current);
    const door = pick(options);
    carryingRef.current = true;
    targetRef.current = door;
    setCarrying(true);
    setTargetDoor(door);
    showSnackbar("Package picked up. Find the green door");
  };

  const deliver = (door: number) => {
    const spot = DOORS[door];
    const bonus = 8 + Math.round(Math.hypot(spot.spotX, spot.spotZ) / 3);
    timeLeft.current += bonus;
    scoreRef.current += 1;
    carryingRef.current = false;
    targetRef.current = null;
    lastDoor.current = door;
    setScore(scoreRef.current);
    setCarrying(false);
    setTargetDoor(null);
    if (scoreRef.current % QUOTA_STEP === 0) {
      showSnackbar(`Quota ${scoreRef.current} met. Vans speed up`);
      return;
    }
    showSnackbar(`Delivered +${bonus}s. Back to the depot`);
  };

  const tryMove = (dx: number, dz: number) => {
    const edge = TOWN - PLAYER_R;
    const nextX = clamp(player.current.x + dx, -edge, edge);
    if (!hitsBuilding(nextX, player.current.z)) player.current.x = nextX;
    const nextZ = clamp(player.current.z + dz, -edge, edge);
    if (!hitsBuilding(player.current.x, nextZ)) player.current.z = nextZ;
  };

  const hitByVan = (van: Van) => {
    const place = vanPlace(van);
    const awayX = player.current.x - place.x;
    const awayZ = player.current.z - place.z;
    const length = Math.hypot(awayX, awayZ) || 1;
    tryMove((awayX / length) * 1.1, (awayZ / length) * 1.1);
    timeLeft.current = Math.max(0, timeLeft.current - HIT_PENALTY);
    safeTimer.current = SAFE_TIME;
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar(`Hit by a van -${HIT_PENALTY}s`);
  };

  const stepPlay = (dt: number) => {
    timeLeft.current = Math.max(0, timeLeft.current - dt);
    const nextSecond = Math.ceil(timeLeft.current);
    if (nextSecond !== shownSecond.current) {
      shownSecond.current = nextSecond;
      setSeconds(nextSecond);
    }
    if (timeLeft.current <= 0) {
      endGame();
      return;
    }

    const keyX = (keys.moveRight ? 1 : 0) - (keys.moveLeft ? 1 : 0);
    const keyY = (keys.moveForward ? 1 : 0) - (keys.moveBackward ? 1 : 0);
    const sideways = clamp(keyX + stick.current.x, -1, 1);
    const ahead = clamp(keyY + stick.current.y, -1, 1);
    const amount = Math.min(1, Math.hypot(sideways, ahead));
    if (amount > 0.12) {
      const yaw = camYaw.current;
      const moveX = Math.sin(yaw) * ahead - Math.cos(yaw) * sideways;
      const moveZ = Math.cos(yaw) * ahead + Math.sin(yaw) * sideways;
      const length = Math.hypot(moveX, moveZ) || 1;
      facing.current = Math.atan2(moveX, moveZ);
      tryMove((moveX / length) * amount * SPEED * dt, (moveZ / length) * amount * SPEED * dt);
      if (ahead > -0.3 && !lookDrag.current) {
        camYaw.current = turnToward(camYaw.current, facing.current, FOLLOW_TURN * amount, dt);
      }
    }

    const rush = Math.min(2, scoreRef.current * 0.15);
    const edge = TOWN - 0.8;
    for (const van of vans.current) {
      van.pos += van.dir * (van.speed + rush) * dt;
      if (Math.abs(van.pos) <= edge) continue;
      van.pos = clamp(van.pos, -edge, edge);
      van.dir *= -1;
    }

    if (safeTimer.current > 0) {
      safeTimer.current -= dt;
    } else {
      const body = bodyBox(player.current.x, player.current.z);
      const hit = vans.current.find((van) => overlaps2(body, vanBox(van)));
      if (hit) hitByVan(hit);
    }

    const { x, z } = player.current;
    if (!carryingRef.current && Math.hypot(x, z) < DEPOT_RADIUS) {
      pickUp();
      return;
    }
    const door = targetRef.current;
    if (!carryingRef.current || door === null) return;
    if (Math.hypot(x - DOORS[door].spotX, z - DOORS[door].spotZ) < DOOR_REACH) deliver(door);
  };

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    if (playingRef.current) stepPlay(dt);

    vans.current.forEach((van, index) => {
      const mesh = vanMeshes.current[index];
      if (!mesh) return;
      const place = vanPlace(van);
      mesh.position.set(place.x, 0, place.z);
      mesh.rotation.y = vanYaw(van);
    });

    const body = playerMesh.current;
    const arrow = arrowMesh.current;
    if (!body || !arrow) return;
    const { x, z } = player.current;
    body.position.set(x, 0, z);
    body.rotation.y = facing.current;
    body.visible = safeTimer.current <= 0 || Math.floor(safeTimer.current * 10) % 2 === 0;

    const door = targetRef.current;
    const goalX = door === null ? 0 : DOORS[door].spotX;
    const goalZ = door === null ? 0 : DOORS[door].spotZ;
    arrow.visible = playingRef.current;
    arrow.position.set(x, 2, z);
    arrow.rotation.y = Math.atan2(goalX - x, goalZ - z);
  });

  useLayoutEffect(() => {
    if (over) {
      setHud(
        <div
          className={styles.gameOver}
          style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}
        >
          <p className={styles.gameOverTitle}>Night over</p>
          <p className={styles.gameOverCopy}>Packages delivered</p>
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

    setHud(
      <div className={styles.hud}>
        <div className={styles.time}>{toScore(seconds)}</div>
        <div className={styles.goal}>
          {carrying ? "Deliver to the green door" : "Pick up at the orange depot"}
        </div>
        <div className={styles.score}>{toScore(score)}</div>
        {best > 0 && <div className={styles.best}>{toScore(best)}</div>}
        <TouchJoystick
          onMove={(x, y) => {
            stick.current = { x, y };
          }}
        />
      </div>
    );

    return () => setHud(null);
  }, [best, carrying, over, playing, score, seconds, setHud]);

  return (
    <>
      {phase === "start" ? (
        <GameHud score={score} best={best} playing={playing} prompt="Deliver" />
      ) : null}
      {phase === "play" ? (
        <NightPlayCamera target={player} yaw={camYaw} />
      ) : (
        <NightIdleCamera phase={phase} />
      )}
      <Town targetDoor={phase === "play" ? targetDoor : null} />
      {START_VANS.map((van, index) => {
        const place = vanPlace(van);
        return (
          <VanBody
            key={index}
            ref={(mesh) => {
              vanMeshes.current[index] = mesh;
            }}
            position={[place.x, 0, place.z]}
            yaw={vanYaw(van)}
          />
        );
      })}
      <CapsuleBody ref={playerMesh} position={[PLAYER_START.x, 0, PLAYER_START.z]}>
        {carrying && <SolidBox args={[0.45, 0.35, 0.45]} color="#e8d2b0" position={[0, 1.6, 0]} />}
      </CapsuleBody>
      <group ref={arrowMesh} visible={false}>
        <SolidBox
          args={[0.14, 0.08, 0.6]}
          color={carrying ? "#00ff00" : "#ff9900"}
          position={[0, 0, 0.55]}
          castShadow={false}
        />
      </group>
      {phase === "start" && (
        <>
          <SolidBox
            args={[1.4, 0.28, 0.7]}
            color="#0099ff"
            position={[0, 0.2, 1.9]}
            onClick={handleStart}
          />
          <Text
            color="#0099ff"
            fontSize={0.2}
            position={[0, 0.08, 0.85]}
            rotation={[-Math.PI / 2, 0, 0]}
            anchorX="center"
            onClick={handleStart}
          >
            Click the BLUE Button to Play
          </Text>
          <Text
            color="#123"
            fontSize={0.13}
            maxWidth={3.4}
            textAlign="center"
            position={[0, 0.08, 0.35]}
            rotation={[-Math.PI / 2, 0, 0]}
            anchorX="center"
          >
            {"Pick up packages at the orange depot.\nDeliver them to the green door before time runs out."}
          </Text>
        </>
      )}
    </>
  );
}

"use client";

import { useRef, type RefObject } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { Vector3, type Group, type PerspectiveCamera } from "three";
import { SolidBox } from "@/components/v1/SolidBox";
import { CELL, ROWS, cellPos, moverPos, type Mover, type Power } from "./bombMazeLogic";

export type Phase = "start" | "play" | "over";

type View = {
  position: [number, number, number];
  look: [number, number, number];
  fov: number;
};

function isMobilePlay() {
  return window.matchMedia("(max-width: 768px)").matches;
}

function cameraView(phase: Phase, mobile: boolean): View {
  if (phase === "start") {
    return mobile
      ? { position: [0, 6.4, 13.5], look: [0, 0, 2.2], fov: 62 }
      : { position: [0, 4.2, 9.6], look: [0, 0, 2.2], fov: 50 };
  }

  if (phase === "play") {
    return mobile
      ? { position: [0, 15.5, 5], look: [0, 0, 1.6], fov: 62 }
      : { position: [0, 9.4, 5.6], look: [0, 0, 0.4], fov: 50 };
  }

  return mobile
    ? { position: [9, 11, 12], look: [0, 0, 0], fov: 62 }
    : { position: [6.5, 6.5, 7.5], look: [0, 0, 0], fov: 50 };
}

export function MazeCamera({ phase }: { phase: Phase }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const look = useRef(new Vector3(0, 0, 2.2));

  // R3F cameras are updated in place inside useFrame.
  // eslint-disable-next-line react-hooks/immutability
  useFrame(() => {
    const view = cameraView(phase, isMobilePlay());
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

function placeMover(body: Group, mover: Mover) {
  const [x, z] = moverPos(mover);
  const [px, , pz] = cellPos(x, z);
  body.position.set(px, 0, pz);
  body.rotation.y = Math.atan2(mover.dir.x, mover.dir.z);
}

export function PlayerBody({ actor }: { actor: RefObject<Mover> }) {
  const group = useRef<Group>(null);

  useFrame(() => {
    const body = group.current;
    if (!body) return;
    placeMover(body, actor.current);
  });

  return (
    <group ref={group}>
      <SolidBox args={[CELL * 0.56, 0.4, CELL * 0.56]} color="#ffffff" position={[0, 0.22, 0]} />
      <SolidBox args={[CELL * 0.46, 0.22, CELL * 0.46]} color="#ff9900" position={[0, 0.53, 0]} />
      <SolidBox args={[CELL * 0.32, 0.08, 0.04]} color="#123" position={[0, 0.56, CELL * 0.24]} />
    </group>
  );
}

export function EnemyBody({ enemy }: { enemy: Mover }) {
  const group = useRef<Group>(null);

  useFrame(({ clock }) => {
    const body = group.current;
    if (!body) return;
    placeMover(body, enemy);
    body.position.y = Math.abs(Math.sin(clock.elapsedTime * 8)) * 0.06;
  });

  return (
    <group ref={group}>
      <SolidBox args={[CELL * 0.6, 0.36, CELL * 0.6]} color="#ff0000" position={[0, 0.2, 0]} />
      <SolidBox args={[CELL * 0.14, 0.1, 0.04]} color="#ffffff" position={[-CELL * 0.12, 0.28, CELL * 0.3]} />
      <SolidBox args={[CELL * 0.14, 0.1, 0.04]} color="#ffffff" position={[CELL * 0.12, 0.28, CELL * 0.3]} />
    </group>
  );
}

export function BombBody({ x, z }: { x: number; z: number }) {
  const group = useRef<Group>(null);

  useFrame(({ clock }) => {
    const body = group.current;
    if (!body) return;
    body.scale.setScalar(1 + Math.sin(clock.elapsedTime * 12) * 0.08);
  });

  return (
    <group ref={group} position={cellPos(x, z)}>
      <SolidBox args={[CELL * 0.6, CELL * 0.6, CELL * 0.6]} color="#222831" position={[0, CELL * 0.32, 0]} />
      <SolidBox args={[0.06, 0.16, 0.06]} color="#ff9900" position={[0, CELL * 0.7, 0]} />
    </group>
  );
}

export function StartSign({ onStart }: { onStart: (event: ThreeEvent<MouseEvent>) => void }) {
  const button = useRef<Group>(null);

  useFrame(({ clock }) => {
    const press = button.current;
    if (!press) return;
    // Gentle pulse so the button reads as the way in.
    press.scale.setScalar(1 + Math.sin(clock.elapsedTime * 3) * 0.05);
  });

  const z = (ROWS * CELL) / 2 + 2.35;

  return (
    <group position={[0, 0, z]}>
      {/* Two posts and a dark board, standing upright facing the camera. */}
      <SolidBox args={[0.14, 1.9, 0.14]} color="#456" position={[-2.2, 0.95, -0.16]} />
      <SolidBox args={[0.14, 1.9, 0.14]} color="#456" position={[2.2, 0.95, -0.16]} />
      <SolidBox args={[5, 2.5, 0.18]} color="#123" position={[0, 1.75, 0]} />
      <SolidBox args={[5.24, 0.14, 0.26]} color="#0099ff" position={[0, 3.06, 0]} />
      <SolidBox args={[5.24, 0.14, 0.26]} color="#0099ff" position={[0, 0.44, 0]} />
      <Text
        color="#ffffff"
        fontSize={0.62}
        anchorX="center"
        anchorY="middle"
        position={[0, 2.62, 0.12]}
      >
        BOMB MAZE
      </Text>
      <Text
        color="#9fd8ff"
        fontSize={0.2}
        anchorX="center"
        anchorY="middle"
        position={[0, 2.14, 0.12]}
      >
        {"Blast the crates. Find the exit."}
      </Text>
      <group ref={button} position={[0, 1.35, 0.12]}>
        <SolidBox args={[2.5, 0.62, 0.14]} color="#0099ff" onClick={onStart} />
        <Text
          color="#ffffff"
          fontSize={0.38}
          anchorX="center"
          anchorY="middle"
          position={[0, 0, 0.09]}
          onClick={onStart}
        >
          PLAY
        </Text>
      </group>
      <Text
        color="#bcd3e8"
        fontSize={0.17}
        anchorX="center"
        anchorY="middle"
        position={[0, 0.82, 0.12]}
      >
        {"WASD / arrows to move · Space or Enter to start"}
      </Text>
    </group>
  );
}

export function PickupBody({ x, z, kind }: { x: number; z: number; kind: Power }) {
  const group = useRef<Group>(null);

  useFrame(({ clock }) => {
    const body = group.current;
    if (!body) return;
    body.rotation.y = clock.elapsedTime * 2;
    body.position.y = 0.28 + Math.sin(clock.elapsedTime * 4) * 0.05;
  });

  const [px, , pz] = cellPos(x, z);
  return (
    <>
      <SolidBox args={[CELL * 0.8, 0.04, CELL * 0.8]} color="#ffffff" position={[px, 0.03, pz]} />
      <group ref={group} position={[px, 0.28, pz]}>
        <SolidBox
          args={[CELL * 0.36, CELL * 0.36, CELL * 0.36]}
          color={kind === "bomb" ? "#222831" : "#ff9900"}
        />
      </group>
    </>
  );
}

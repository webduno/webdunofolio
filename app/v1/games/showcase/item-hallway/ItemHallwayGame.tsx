"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useRouter } from "next/navigation";
import { Effects, Text } from "@react-three/drei";
import type { Group } from "three";
import { clamp, damp } from "@/lib/v1/math/scalar.js";
import { CapsuleBody } from "@/components/v1/CapsuleBody";
import { ThirdPersonCamera } from "@/components/v1/ThirdPersonCamera";
import { TouchJoystick } from "@/components/v1/TouchJoystick";
import { useKeyboardControls } from "@/components/v1/useKeyboardControls";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import {
  EXHIBITS,
  HALL_GROUPS,
  exhibitsForGroup,
  ExhibitBay,
  DoorBay,
  ReturnDoor,
  HallwayShell,
  BAY_SPACING,
  BAY_X,
  DOOR_SPACING,
  bayPosition,
  doorPosition,
  type Exhibit,
} from "./ItemHallwayActors";
import styles from "./item-hallway.module.css";

// The hallway runs from z = 0 (entrance) toward -z. Two modes share this
// component: the main hall ("index") is a row of doors, one per source
// folder, and each door loads a sub-hallway page for that folder. Passing
// through a door is a plain Next.js navigation (E key or the HUD button).

const WALK_SPEED = 4.2;
const TURN_SPEED = 2.4;
const DRAG_TURN_SPEED = 0.005;
const DRAG_PITCH_SPEED = 0.0035;
const MAX_PITCH = 0.45;
const BOUND_X = 3.2;
const DOOR_RANGE = 3.2;
// Spawn a few units down-hall so the trailing camera has room behind the
// player before it hits the entrance wall (otherwise it clamps to 0.8).
const SPAWN_Z = -3;

// Fisheye barrel pass: samples the rendered frame pushed outward from
// the center, so straight lines bow like a wide-angle lens photo.
// Out-of-frame corners fill with the scene background (white fog).
const FISHEYE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FISHEYE_FRAGMENT = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform float uStrength;
  uniform float uAspect;
  varying vec2 vUv;

  void main() {
    vec2 uv = vUv - 0.5;
    uv.x *= uAspect;
    float r2 = dot(uv, uv);
    vec2 distorted = vUv + vec2(uv.x / uAspect, uv.y) * (uStrength * r2);
    if (distorted.x < 0.0 || distorted.x > 1.0 || distorted.y < 0.0 || distorted.y > 1.0) {
      gl_FragColor = vec4(1.0);
    } else {
      gl_FragColor = texture2D(tDiffuse, distorted);
    }
  }
`;

type Pose = { x: number; z: number; yaw: number };

type DoorTarget = { label: string; href: string; x: number; z: number };

export function ItemHallwayGame({ groupId }: { groupId?: string } = {}) {
  const group = HALL_GROUPS.find((entry) => entry.id === groupId) ?? null;
  const exhibits = group ? exhibitsForGroup(group.id) : [];
  const mode = group ? "category" : "index";

  const hallLength = group
    ? exhibits.length * BAY_SPACING * 0.5 + 9
    : HALL_GROUPS.length * DOOR_SPACING * 0.5 + 9;

  const keys = useKeyboardControls();
  const setHud = useGameHudSetter();
  const router = useRouter();
  const playerRef = useRef<Group>(null);
  const pose = useRef<Pose>({ x: 0, z: SPAWN_Z, yaw: Math.PI });
  const target = useRef({ x: 0, z: SPAWN_Z });
  const yaw = useRef(Math.PI);
  const stick = useRef({ x: 0, y: 0 });
  const drag = useRef<{ pointerId: number; lastX: number; lastY: number } | null>(null);
  const pitch = useRef(0);
  const enterHeld = useRef(false);
  const [nearDoor, setNearDoor] = useState<DoorTarget | null>(null);
  const [nearest, setNearest] = useState<string | null>(null);
  // Edits live only on the editor page (session drafts, never saved),
  // so the hallway always shows the exhibit's own model/spec.
  const nearExhibitRef = useRef<{ exhibit: Exhibit; index: number } | null>(null);

  // Doors in this mode: the six category doors in the main hall, or the
  // single return door in a sub-hallway. Fixed per page; computed inline
  // (a handful of small objects per render is cheaper than memo fights).
  const doors: DoorTarget[] = group
    ? [
        {
          label: "Back to main hall",
          href: "/v1/games/showcase/item-hallway",
          x: 0,
          z: -hallLength + 0.5,
        },
      ]
    : HALL_GROUPS.map((entry, index) => {
        const pos = doorPosition(index);
        return {
          label: entry.title,
          href: `/v1/games/showcase/item-hallway/${entry.id}`,
          x: pos.x - Math.sign(pos.x) * 0.9,
          z: pos.z,
        };
      });

  const enterDoor = (door: DoorTarget) => {
    router.push(door.href);
  };

  const hallExhibits: Exhibit[] = group ? exhibits : [];
  // Category hall length follows the exhibit list; the index hall is fixed.
  const hallLengthNow = group ? hallExhibits.length * BAY_SPACING * 0.5 + 9 : hallLength;
  const boundZNow = -hallLengthNow + 1.2;

  // Editing happens on the dedicated editor page; the hall just hands
  // over the exhibit (and hall) ids and lets the router carry us there.
  // The keydown listener is registered once, so it calls through a ref
  // that is synced every render.
  const openEditorRef = useRef<() => void>(() => {});
  const openEditor = () => {
    const near = nearExhibitRef.current;
    if (!near || !group) return;
    router.push(
      `/v1/games/showcase/item-hallway/edit?exhibit=${encodeURIComponent(near.exhibit.id)}&hall=${group.id}`
    );
  };
  useEffect(() => {
    openEditorRef.current = openEditor;
  });

  // Aspect-corrected distortion radius; keyed remount on resize keeps the
  // pass's cloned uniforms in sync without reaching into pass instances.
  const aspect = useThree((state) => state.size.width / state.size.height);
  const fisheyeShader = useMemo(
    () => ({
      uniforms: {
        tDiffuse: { value: null },
        uStrength: { value: 0.5 },
        uAspect: { value: aspect },
      },
      vertexShader: FISHEYE_VERTEX,
      fragmentShader: FISHEYE_FRAGMENT,
    }),
    [aspect]
  );

  // Touch stick + WASD both feed the same walk intent (mirrors Echo Room).
  useEffect(() => {
    setHud(
      <div className={styles.hud}>
        <div className={styles.title}>{group ? `Item Hallway — ${group.title}` : "Item Hallway"}</div>
        <div className={styles.hint}>
          Drag to look around · W/S or ↑/↓ to walk · A/D or ←/→ to turn · stick: up walks, sideways turns
        </div>
        {nearDoor ? (
          <button
            type="button"
            className={styles.enterButton}
            onClick={() => enterDoor(nearDoor)}
          >
            {mode === "index" ? `E — Enter ${nearDoor.label}` : "E — Back to main hall"}
          </button>
        ) : nearest ? (
          <>
            <div className={styles.nearest}>{nearest}</div>
            <button type="button" className={styles.enterButton} onClick={openEditor}>
              F — Edit item
            </button>
          </>
        ) : null}
        <TouchJoystick
          onMove={(x, y) => {
            stick.current = { x, y };
          }}
        />
      </div>
    );
    return () => setHud(null);
    // enterDoor/openEditor read refs + router only; nearDoor drives render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nearDoor, nearest, group, mode, setHud]);

  // Drag on the canvas rotates the camera (ThirdPersonCamera trails yaw).
  // Pointer events on window so the drag survives leaving the canvas; the
  // joystick and HUD button keep their own pointer handlers.
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const target = event.target as HTMLElement | null;
      if (target?.closest(".touch-joystick") || target?.closest("button")) return;
      drag.current = { pointerId: event.pointerId, lastX: event.clientX, lastY: event.clientY };
    };
    const onPointerMove = (event: PointerEvent) => {
      const active = drag.current;
      if (!active || active.pointerId !== event.pointerId) return;
      const dx = event.clientX - active.lastX;
      const dy = event.clientY - active.lastY;
      active.lastX = event.clientX;
      active.lastY = event.clientY;
      // Dragging right orbits the camera right around the walker; dragging
      // up/down tilts the view a little (camera rises/falls), clamped so
      // it stays inside the hall.
      yaw.current -= dx * DRAG_TURN_SPEED;
      pitch.current = clamp(pitch.current + dy * DRAG_PITCH_SPEED, -MAX_PITCH, MAX_PITCH);
    };
    const onPointerEnd = (event: PointerEvent) => {
      if (drag.current?.pointerId === event.pointerId) drag.current = null;
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerEnd);
    window.addEventListener("pointercancel", onPointerEnd);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerEnd);
      window.removeEventListener("pointercancel", onPointerEnd);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      // Typing in the editor panel must not drive the walker or doors.
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")) {
        return;
      }
      if (event.code === "KeyF") {
        openEditorRef.current();
        return;
      }
      enterHeld.current = event.code === "KeyE" || event.code === "Enter";
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "KeyE" || event.code === "Enter") enterHeld.current = false;
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const current = pose.current;

    // Camera-relative controls: the camera yaw is the source of truth.
    // Dragging, A/D (or the arrows), and the stick's x axis rotate the
    // camera; W/S and the stick's y axis walk along where the camera
    // looks, and the walker turns to face its travel direction.
    const keyTurn = (keys.moveLeft ? 1 : 0) - (keys.moveRight ? 1 : 0);
    const turn = clamp(keyTurn - stick.current.x, -1, 1);
    yaw.current += turn * TURN_SPEED * dt;

    const keyWalk = (keys.moveForward ? 1 : 0) - (keys.moveBackward ? 1 : 0);
    const walk = clamp(keyWalk + stick.current.y, -1, 1);
    if (Math.abs(walk) > 0.01) {
      const step = walk * WALK_SPEED * dt;
      // Camera forward is the CapsuleBody visor direction at this yaw:
      // local +z rotated by yaw gives (sin yaw, cos yaw).
      current.x = clamp(current.x + Math.sin(yaw.current) * step, -BOUND_X, BOUND_X);
      current.z = clamp(current.z + Math.cos(yaw.current) * step, boundZNow, 0.5);
      // Face the way we are walking (walking backward turns around).
      const faceYaw = walk >= 0 ? yaw.current : yaw.current + Math.PI;
      current.yaw = turnToward(current.yaw, faceYaw, 10, dt);
    }

    target.current.x = current.x;
    target.current.z = current.z;
    const body = playerRef.current;
    if (body) {
      body.position.set(current.x, damp(body.position.y, 0, 12, dt), current.z);
      body.rotation.y = current.yaw;
    }

    // Nearest door wins over the nearest exhibit so the prompt is stable.
    const door = nearestDoor(current, doors);
    if (door && enterHeld.current) {
      enterHeld.current = false;
      enterDoor(door);
      return;
    }
    setNearDoor((prev) => (prev?.href === door?.href ? prev : door));
    if (!door) {
      const near = mode === "category" ? nearestExhibit(current, hallExhibits) : null;
      nearExhibitRef.current = near;
      const look = near ? `${near.exhibit.name} — ${near.exhibit.origin}` : null;
      setNearest((prev) => (prev === look ? prev : look));
    } else {
      nearExhibitRef.current = null;
      setNearest((prev) => (prev === null ? prev : null));
    }
  });

  return (
    <>
      <ThirdPersonCamera
        target={target}
        yaw={yaw}
        pitch={pitch}
        distance={3.4}
        height={2.1}
        lookHeight={0.9}
        fov={88}
        blocked={(x, z) => Math.abs(x) > 3.35 || z > 0.2 || z < boundZNow - 0.2}
      />
      <HallwayShell length={hallLengthNow} />
      <group ref={playerRef} position={[0, 0, SPAWN_Z]}>
        <CapsuleBody color="#0099ff" />
      </group>
      <EntranceSign group={group} />
      {group ? (
        <>
          {hallExhibits.map((exhibit, index) => (
            <ExhibitBay
              key={exhibit.id}
              exhibit={exhibit}
              index={index}
            />
          ))}
          <ReturnDoor label="MAIN HALL" length={hallLengthNow} />
        </>
      ) : (
        <>
          {HALL_GROUPS.map((entry, index) => (
            <DoorBay key={entry.id} group={entry} index={index} count={exhibitsForGroup(entry.id).length} />
          ))}
          <MainEndSign length={hallLength} />
        </>
      )}
      <Effects>
        <shaderPass key={aspect} args={[fisheyeShader]} />
      </Effects>
    </>
  );
}

function turnToward(current: number, target: number, rate: number, dt: number) {
  const diff = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + diff * (1 - Math.exp(-rate * dt));
}

function nearestDoor(pose: Pose, doors: DoorTarget[]): DoorTarget | null {
  let best: DoorTarget | null = null;
  let bestDist = DOOR_RANGE;
  doors.forEach((door) => {
    const dist = Math.hypot(pose.x - door.x, pose.z - door.z);
    if (dist < bestDist) {
      bestDist = dist;
      best = door;
    }
  });
  return best;
}

function nearestExhibit(
  pose: Pose,
  exhibits: Exhibit[]
): { exhibit: Exhibit; index: number } | null {
  let best: { exhibit: Exhibit; index: number } | null = null;
  let bestDist = 3.2;
  exhibits.forEach((exhibit, index) => {
    const pos = bayPosition(index);
    const bx = Math.sign(pos.x) * (BAY_X - 0.55);
    const bz = pos.z;
    const dist = Math.hypot(pose.x - bx, pose.z - bz);
    if (dist < bestDist) {
      bestDist = dist;
      best = { exhibit, index };
    }
  });
  return best;
}

function EntranceSign({ group }: { group: (typeof HALL_GROUPS)[number] | null }) {
  return (
    // Rotated PI so the text faces -z, into the hall (readable when the
    // player turns back toward the entrance wall).
    <group position={[0, 2.4, 0.2]} rotation={[0, Math.PI, 0]}>
      <Text color="#123" fontSize={0.5} anchorX="center" anchorY="middle">
        {group ? group.title.toUpperCase() : "ITEM HALLWAY"}
      </Text>
      <Text color="#456" fontSize={0.22} position={[0, -0.5, 0]} anchorX="center" anchorY="middle">
        {group
          ? group.blurb
          : "Pick a door — every model built from primitives, grouped by category"}
      </Text>
    </group>
  );
}

function MainEndSign({ length }: { length: number }) {
  return (
    // No rotation: default Text faces +z, toward players approaching
    // down the hall.
    <group position={[0, 2.4, -length + 0.6]}>
      <Text color="#123" fontSize={0.5} anchorX="center" anchorY="middle">
        END OF THE MAIN HALL
      </Text>
      <Text color="#456" fontSize={0.22} position={[0, -0.5, 0]} anchorX="center" anchorY="middle">
        {`${EXHIBITS.length} exhibits behind ${HALL_GROUPS.length} doors · reuse any of them in a new game`}
      </Text>
    </group>
  );
}

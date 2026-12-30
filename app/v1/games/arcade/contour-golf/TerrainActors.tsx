"use client";

import { useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Fog,
  MeshStandardMaterial,
  SphereGeometry,
  type Group,
  type Mesh,
} from "three";
import { SolidBox } from "@/components/v1/SolidBox";
import {
  sampleField,
  stepBall,
  vertexXZ,
  type Ball,
  type HeightField,
  type SurfaceKind,
} from "./terrainField";

const AIM_DOTS = 24;

export type Aim = { active: boolean; dirX: number; dirZ: number; power: number };

// Applies the hole theme to the scene background and fog.
export function SceneTheme({ field }: { field: HeightField }) {
  useFrame(({ scene }) => {
    scene.background = new Color(field.def.background);
    scene.fog = new Fog(field.def.fog, 70, 160);
  });
  return null;
}

function surfaceColor(field: HeightField, kind: SurfaceKind) {
  switch (kind) {
    case "rough":
      return field.def.rough;
    case "sand":
      return field.def.sand;
    case "water":
      return field.def.water;
    case "green":
      return field.def.fairway;
    default:
      return field.def.fairway;
  }
}

// Flat-shaded displaced terrain: one triangle per heightfield cell, vertex
// colors by surface band. The same heights drive the physics in terrainField.
export function TerrainMesh({ field }: { field: HeightField }) {
  const { geometry, cupPos } = useMemo(() => {
    const { def, cols, rows, heights, surfaces } = field;
    const positions: number[] = [];
    const colors: number[] = [];
    const color = new Color();

    const pushVertex = (index: number) => {
      const iz = Math.floor(index / (cols + 1));
      const ix = index % (cols + 1);
      const { x, z } = vertexXZ(def, ix, iz);
      positions.push(x, heights[index], z);
      color.set(surfaceColor(field, surfaces[index]));
      // Slight per-vertex jitter so flat facets read as hand-placed.
      const jitter = 0.94 + ((index * 7) % 13) * 0.01;
      colors.push(color.r * jitter, color.g * jitter, color.b * jitter);
    };

    for (let iz = 0; iz < rows; iz += 1) {
      for (let ix = 0; ix < cols; ix += 1) {
        const a = iz * (cols + 1) + ix;
        const b = a + 1;
        const c = a + cols + 1;
        const d = c + 1;
        pushVertex(a);
        pushVertex(c);
        pushVertex(b);
        pushVertex(b);
        pushVertex(c);
        pushVertex(d);
      }
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
    geometry.computeVertexNormals();

    const cupHeight = sampleField(field, field.cup.x, field.cup.z).height;
    return { geometry, cupPos: { x: field.cup.x, y: cupHeight, z: field.cup.z } };
  }, [field]);

  return (
    <group>
      <mesh geometry={geometry} receiveShadow>
        <meshStandardMaterial vertexColors flatShading roughness={0.95} metalness={0} />
      </mesh>
      {/* Cup marker rides the terrain height. */}
      <SolidBox
        args={[0.42, 0.03, 0.42]}
        color="#123"
        position={[cupPos.x, cupPos.y + 0.02, cupPos.z]}
        castShadow={false}
      />
      <SolidBox
        args={[0.04, 1.3, 0.04]}
        color="#d9dde3"
        position={[cupPos.x, cupPos.y + 0.65, cupPos.z]}
      />
      <SolidBox
        args={[0.03, 0.26, 0.42]}
        color="#ff0000"
        position={[cupPos.x, cupPos.y + 1.15, cupPos.z - 0.21]}
      />
    </group>
  );
}

// Tee marker: a flat disc on the tee pad.
export function TeeMarker({ field }: { field: HeightField }) {
  const y = sampleField(field, field.tee.x, field.tee.z).height;
  return (
    <mesh position={[field.tee.x, y + 0.02, field.tee.z]} receiveShadow>
      <cylinderGeometry args={[0.45, 0.45, 0.03, 20]} />
      <meshStandardMaterial color="#ffffff" roughness={0.8} />
    </mesh>
  );
}

const BALL_GEOMETRY = new SphereGeometry(0.12, 20, 14);
const BALL_MATERIAL = new MeshStandardMaterial({ color: "#ffffff", roughness: 0.35 });

// The ball; its height comes straight from the heightfield every frame.
export function BallMesh({
  ball,
  field,
}: {
  ball: RefObject<{ x: number; z: number }>;
  field: HeightField;
}) {
  const mesh = useRef<Mesh>(null);
  useFrame(() => {
    if (!mesh.current) return;
    const { x, z } = ball.current;
    mesh.current.position.set(x, sampleField(field, x, z).height + 0.12, z);
  });
  return <mesh ref={mesh} geometry={BALL_GEOMETRY} material={BALL_MATERIAL} castShadow />;
}

export function AimDots({
  ball,
  aim,
  field,
}: {
  ball: RefObject<{ x: number; z: number }>;
  aim: RefObject<Aim>;
  field: HeightField;
}) {
  const group = useRef<Group>(null);
  const dots = useRef<(Mesh | null)[]>([]);

  useFrame(() => {
    const holder = group.current;
    if (!holder) return;
    const { active, dirX, dirZ, power } = aim.current;
    holder.visible = active && power > 0.02;
    if (!holder.visible) return;
    // Roll the shot out with the real physics so the preview bends over
    // slopes and stops in hazards exactly as the putt will.
    const speed = power * 26;
    const sim: Ball = { x: ball.current.x, z: ball.current.z, vx: dirX * speed, vz: dirZ * speed, moving: true, sunk: false };
    const step = 1 / 60;
    let dotIndex = 0;
    for (let i = 0; i < AIM_DOTS * 16 && dotIndex < AIM_DOTS; i += 1) {
      const outcome = stepBall(field, sim, step);
      if (outcome !== "rolling") break;
      if (i % 4 !== 0) continue;
      const dot = dots.current[dotIndex];
      if (!dot) break;
      dot.position.set(sim.x, sampleField(field, sim.x, sim.z).height + 0.1, sim.z);
      dotIndex += 1;
    }
    for (; dotIndex < AIM_DOTS; dotIndex += 1) {
      const dot = dots.current[dotIndex];
      if (dot) dot.position.set(sim.x, sampleField(field, sim.x, sim.z).height + 0.1, sim.z);
    }
  });

  return (
    <group ref={group} visible={false}>
      {Array.from({ length: AIM_DOTS }, (_, index) => (
        <SolidBox
          key={index}
          ref={(mesh) => {
            dots.current[index] = mesh;
          }}
          args={[0.09, 0.04, 0.09]}
          color={index === AIM_DOTS - 1 ? "#ff0000" : "#ffffff"}
          castShadow={false}
        />
      ))}
    </group>
  );
}

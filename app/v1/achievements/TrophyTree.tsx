"use client";

// TrophyTree — the /v1/achievements page's 3D trophy tree (opened from the
// "View trophy tree" button). Rendered inside the R3F Canvas: one radial
// branch per game (site-wide trophies fan out on the near-left), with the
// four tiers as concentric rings — bronze nearest the trunk out to
// platinum — so the shelf reads as one tree at a glance. Clicking a trophy
// orb selects it and the DOM side panel (rendered by the page) shows the
// details. The scene is read-only: it never mutates the shelf.

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Html, Line, OrbitControls, Text } from "@react-three/drei";
import type { Group } from "three";
import {
  ACHIEVEMENTS,
  TIER_LABELS,
  TIER_POINTS,
  gameTitle,
  type AchievementDef,
  type AchievementState,
  type AchievementTier,
} from "@/lib/v1/achievements";
import { clamp } from "@/lib/v1/math/scalar.js";
import styles from "./achievements.module.css";

const TIER_ORDER: AchievementTier[] = ["bronze", "silver", "gold", "platinum"];

// Ring radius per tier: bronze nearest the trunk, platinum outermost.
const TIER_RADIUS: Record<AchievementTier, number> = {
  bronze: 2.4,
  silver: 5.2,
  gold: 8.0,
  platinum: 10.8,
};

const TIER_COLORS: Record<AchievementTier, string> = {
  bronze: "#b07d4f",
  silver: "#8fa3b8",
  gold: "#e6b325",
  platinum: "#22b8cf",
};

// One muted clay tone per game branch, echoed by the branch label.
const BRANCH_COLORS = [
  "#d97706",
  "#2563eb",
  "#059669",
  "#dc2626",
  "#7c3aed",
  "#db2777",
  "#0891b2",
  "#4d7c0f",
  "#b45309",
];

// How far out a branch's label sits (past the widest ring it holds).
const LABEL_RADIUS = 12.6;

// Trunk: a short trunk under the grounds, a golden root orb, and the tier
// ring labels — the "click a trophy" hint lives in the DOM panel instead.
function TreeTrunk() {
  return (
    <group>
      <mesh position={[0, -1.5, 0]}>
        <cylinderGeometry args={[0.55, 0.95, 3, 18]} />
        <meshStandardMaterial color="#7a5c3e" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.9, 0]}>
        <sphereGeometry args={[0.85, 32, 24]} />
        <meshStandardMaterial color="#ff9900" metalness={0.55} roughness={0.35} />
      </mesh>
      <Text color="#123" fontSize={0.62} position={[0, 0.9, 1.05]} anchorX="center" anchorY="middle">
        🏆
      </Text>
      {TIER_ORDER.map((tier) => (
        <Text
          key={tier}
          color={TIER_COLORS[tier]}
          fontSize={0.55}
          position={[0, 0, -TIER_RADIUS[tier] - 0.85]}
          anchorX="center"
          anchorY="middle"
        >
          {TIER_LABELS[tier].toUpperCase()}
        </Text>
      ))}
    </group>
  );
}

// Thin guide circles the orbs sit on (one per tier radius).
function TierRings() {
  return (
    <group>
      {TIER_ORDER.map((tier) => (
        <mesh key={tier} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
          <ringGeometry args={[TIER_RADIUS[tier] - 0.035, TIER_RADIUS[tier] + 0.035, 96]} />
          <meshBasicMaterial color={TIER_COLORS[tier]} transparent opacity={0.35} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

// One trophy orb: a tier-colored sphere with its emoji on a flat disc,
// bobbing gently. Earned trophies pop bigger; locked stay muted and small.
// A thin ring marks the currently selected trophy.
function TrophyOrb({
  def,
  position,
  earned,
  selected,
  onSelect,
}: {
  def: AchievementDef;
  position: [number, number, number];
  earned: boolean;
  selected: boolean;
  onSelect: (def: AchievementDef) => void;
}) {
  const group = useRef<Group>(null);
  const [hovered, setHovered] = useState(false);
  // Deterministic bob offset from the trophy id (stable per render).
  const phase = useMemo(() => {
    let hash = 0;
    for (const ch of def.id) hash = (hash * 31 + ch.codePointAt(0)!) % 997;
    return (hash / 997) * Math.PI * 2;
  }, [def.id]);
  useEffect(() => {
    document.body.style.cursor = hovered ? "pointer" : "";
    return () => {
      document.body.style.cursor = "";
    };
  }, [hovered]);
  useFrame((state) => {
    if (!group.current) return;
    group.current.position.y = position[1] + Math.sin(state.clock.elapsedTime * 1.4 + phase) * 0.08;
    const target = earned ? 1.18 : 0.92;
    const current = group.current.scale.x;
    group.current.scale.setScalar(current + (target - current) * 0.12);
  });
  return (
    <group
      ref={group}
      position={position}
      onClick={(event) => {
        event.stopPropagation();
        onSelect(def);
      }}
      onPointerOver={(event) => {
        event.stopPropagation();
        setHovered(true);
      }}
      onPointerOut={() => setHovered(false)}
    >
      <mesh castShadow>
        <sphereGeometry args={[0.42, 28, 22]} />
        <meshStandardMaterial
          color={earned ? TIER_COLORS[def.tier] : "#9db2c6"}
          metalness={earned ? 0.65 : 0.1}
          roughness={earned ? 0.35 : 0.7}
          transparent={!earned}
          opacity={earned ? 1 : 0.75}
        />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.43, 0]}>
        <circleGeometry args={[0.3, 28]} />
        <meshBasicMaterial color={earned ? "#ffffff" : "#c7d3e0"} />
      </mesh>
      <Text color="#123" fontSize={0.4} position={[0, 0.45, 0]} rotation={[-Math.PI / 2, 0, 0]} anchorX="center" anchorY="middle">
        {def.icon}
      </Text>
      {selected ? (
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.62, 0.72, 40]} />
          <meshBasicMaterial color="#ff9900" side={2} />
        </mesh>
      ) : null}
      {hovered ? (
        <Html distanceFactor={10} position={[0, 0.75, 0]} center occlude={false} zIndexRange={[30, 0]}>
          <div className={styles.treeTip}>
            <strong>{def.icon} {def.name}</strong>
            <span>{gameTitle(def.gameId)} · {def.how}</span>
            <span>{earned ? "Earned" : "Locked"} · {TIER_POINTS[def.tier]} pts</span>
          </div>
        </Html>
      ) : null}
    </group>
  );
}

// One game branch: a line from the trunk to each tier ring, a label at the
// rim, and the trophy orbs arranged along the branch by tier.
function Branch({
  gameId,
  defs,
  angle,
  color,
  unlocked,
  selectedId,
  onSelect,
}: {
  gameId: string | null;
  defs: AchievementDef[];
  angle: number;
  color: string;
  unlocked: AchievementState;
  selectedId: string | null;
  onSelect: (def: AchievementDef) => void;
}) {
  const byTier = useMemo(() => {
    const map = new Map<AchievementTier, AchievementDef[]>();
    for (const def of defs) {
      const list = map.get(def.tier) ?? [];
      list.push(def);
      map.set(def.tier, list);
    }
    return map;
  }, [defs]);
  const dirX = Math.cos(angle);
  const dirZ = Math.sin(angle);
  const labelPosition: [number, number, number] = [dirX * LABEL_RADIUS, 0.4, dirZ * LABEL_RADIUS];
  return (
    <group>
      {TIER_ORDER.map((tier) => {
        const list = byTier.get(tier);
        if (!list?.length) return null;
        const radius = TIER_RADIUS[tier];
        return (
          <Line
            key={tier}
            points={[
              [dirX * 0.9, 0.35, dirZ * 0.9],
              [dirX * radius, 0.35, dirZ * radius],
            ]}
            color={color}
            lineWidth={1.4}
            transparent
            opacity={0.55}
          />
        );
      })}
      <Text color="#123" fontSize={0.6} position={labelPosition} anchorX="center" anchorY="middle">
        {gameTitle(gameId)}
      </Text>
      {TIER_ORDER.map((tier) => {
        const list = byTier.get(tier) ?? [];
        const radius = TIER_RADIUS[tier];
        return list.map((def, index) => {
          const spread = list.length > 1 ? (index / (list.length - 1) - 0.5) * 0.5 : 0;
          const a = angle + spread;
          const x = Math.cos(a) * radius;
          const z = Math.sin(a) * radius;
          const y = clamp(radius * 0.06, 0.35, 0.9);
          return (
            <TrophyOrb
              key={def.id}
              def={def}
              position={[x, y, z]}
              earned={def.id in unlocked}
              selected={selectedId === def.id}
              onSelect={onSelect}
            />
          );
        });
      })}
    </group>
  );
}

// Ground disc under the tree plus a few scattered felt-lawn lumps, so the
// radial layout reads as a scene instead of floating rings.
function TreeGround() {
  const lumps = useMemo(
    () =>
      Array.from({ length: 14 }, (_, index) => {
        const angle = (index / 14) * Math.PI * 2 + 0.35;
        const radius = 13.5 + (index % 3) * 2.2;
        return {
          position: [Math.cos(angle) * radius, -0.55, Math.sin(angle) * radius] as [number, number, number],
          scale: 1 + (index % 4) * 0.35,
        };
      }),
    []
  );
  return (
    <group>
      <mesh receiveShadow position={[0, -0.35, 0]}>
        <cylinderGeometry args={[16.5, 17.5, 0.7, 64]} />
        <meshStandardMaterial color="#dfe9f2" roughness={0.95} />
      </mesh>
      {lumps.map((lump, index) => (
        <mesh key={index} position={lump.position} scale={lump.scale}>
          <sphereGeometry args={[1.1, 20, 14]} />
          <meshStandardMaterial color="#c9d9e6" roughness={1} />
        </mesh>
      ))}
    </group>
  );
}

export type TrophyTreeProps = {
  unlocked: AchievementState;
  selectedId: string | null;
  onSelect: (def: AchievementDef | null) => void;
  spin: boolean;
};

export function TrophyTree({ unlocked, selectedId, onSelect, spin }: TrophyTreeProps) {
  // Group by game (site-wide first, then catalog order), fanning each
  // game's branch around the full circle.
  const branches = useMemo(() => {
    const byGame = new Map<string | null, AchievementDef[]>();
    for (const def of ACHIEVEMENTS) {
      const list = byGame.get(def.gameId) ?? [];
      list.push(def);
      byGame.set(def.gameId, list);
    }
    const keys: Array<string | null> = [null, ...[...byGame.keys()].filter((key) => key !== null)];
    return keys.map((gameId, index) => ({
      gameId,
      defs: byGame.get(gameId) ?? [],
      angle: -Math.PI / 2 + (2 * Math.PI * index) / Math.max(1, keys.length),
      color: BRANCH_COLORS[index % BRANCH_COLORS.length],
    }));
  }, []);
  return (
    <div className={styles.treeStage}>
      <Canvas
        shadows
        camera={{ fov: 50, position: [17, 12, 17], near: 0.1, far: 200 }}
        gl={{ antialias: true, alpha: false }}
        onCreated={(state) => state.gl.setClearColor("#e6edf4")}
        onPointerMissed={() => onSelect(null)}
      >
        <ambientLight intensity={0.55} />
        <hemisphereLight args={["#ffffff", "#b4c0ce", 0.9]} />
        <directionalLight
          position={[14, 22, 10]}
          intensity={2.1}
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-18}
          shadow-camera-right={18}
          shadow-camera-top={18}
          shadow-camera-bottom={-18}
        />
        <TreeGround />
        <TierRings />
        <TreeTrunk />
        {branches.map((branch) => (
          <Branch
            key={branch.gameId ?? "site"}
            gameId={branch.gameId}
            defs={branch.defs}
            angle={branch.angle}
            color={branch.color}
            unlocked={unlocked}
            selectedId={selectedId}
            onSelect={onSelect}
          />
        ))}
        <OrbitControls
          makeDefault
          enableDamping
          dampingFactor={0.12}
          rotateSpeed={0.55}
          autoRotate={spin}
          autoRotateSpeed={0.7}
          minDistance={4}
          maxDistance={55}
          maxPolarAngle={Math.PI / 2.15}
        />
      </Canvas>
    </div>
  );
}

"use client";

import { forwardRef, useMemo } from "react";
import { Text } from "@react-three/drei";
import { BufferGeometry, Float32BufferAttribute, type Group } from "three";
import { SolidBox } from "@/components/v1/SolidBox";
import { CAST_MAX, CAST_MIN, ZONE_COLORS, ZONE_COUNT, type Fish } from "./fishingEconomy";

export const WATER_Z = 0;
export const DOCK_Z = 4.6;
export const DOCK_EDGE_Z = 2.6;
export const WATER_Y = 0.5;
export const SHORE_Z = -CAST_MAX - 1.6;

// ---- Organic pond outline (procedural polygon geometry) -------------------
// The pond's shoreline is a hand-authored wobbly polygon instead of a
// rectangle, built with the same custom BufferGeometry approach as the
// lofted figures below: polygon points are clipped/triangulated in code
// (no ShapeGeometry, no primitives). The FISHING ZONES stay rectangular
// distance bands — each zone's water polygon is this outline clipped to
// its straight z-band (see Pond), so bobber/zone gameplay is unchanged;
// only the shoreline where water meets sand is organic. The outer bands
// extend a touch past CAST_MIN/CAST_MAX so the near/far shoreline curves
// survive instead of being sliced straight.
type PondPoint = { x: number; z: number; clip?: boolean };

const POND_CENTER_Z = -6.1;
// Clockwise around the pond (far edge west→east, near edge east→west).
// Near edge stays south of z=-2.2 and far edge north of z=-10 across the
// casting lane (|x| <= 3.4), so every legal bobber landing is on water.
const POND_OUTLINE: PondPoint[] = [
  { x: -6.7, z: -10.2 },
  { x: -4.5, z: -11.25 },
  { x: -1.5, z: -10.6 },
  { x: 1.2, z: -11.4 },
  { x: 4.0, z: -10.55 },
  { x: 6.5, z: -11.1 },
  { x: 7.7, z: -9.7 },
  { x: 7.0, z: -8.5 },
  { x: 8.3, z: -7.2 },
  { x: 7.1, z: -5.8 },
  { x: 8.2, z: -4.4 },
  { x: 7.1, z: -3.2 },
  { x: 7.6, z: -2.45 },
  { x: 6.4, z: -1.95 },
  { x: 4.2, z: -2.25 },
  { x: 2.0, z: -1.85 },
  { x: -0.5, z: -2.15 },
  { x: -2.8, z: -1.8 },
  { x: -5.0, z: -2.3 },
  { x: -6.6, z: -2.0 },
  { x: -7.7, z: -2.7 },
  { x: -7.0, z: -3.8 },
  { x: -8.3, z: -5.2 },
  { x: -7.1, z: -6.6 },
  { x: -8.2, z: -8.0 },
  { x: -7.0, z: -9.0 },
];

function pondSignedArea(poly: PondPoint[]): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a.x * b.z - b.x * a.z;
  }
  return sum / 2;
}

// CCW in the (x, z) plane — the orientation the triangulator and the
// slab's outward skirt winding both assume.
function pondCCW(poly: PondPoint[]): PondPoint[] {
  return pondSignedArea(poly) < 0 ? [...poly].reverse() : poly;
}

// Sutherland–Hodgman half-plane clip against a horizontal line z = bound.
// Intersection points are flagged `clip` so the slab builder can skip the
// skirt along artificial band edges (only real shoreline gets a skirt).
function clipPondZ(poly: PondPoint[], bound: number, keepBelow: boolean): PondPoint[] {
  const inside = (p: PondPoint) => (keepBelow ? p.z <= bound : p.z >= bound);
  const intersect = (a: PondPoint, b: PondPoint): PondPoint => {
    const t = (bound - a.z) / (b.z - a.z);
    return { x: a.x + (b.x - a.x) * t, z: bound, clip: true };
  };
  const out: PondPoint[] = [];
  for (let i = 0; i < poly.length; i += 1) {
    const curr = poly[i];
    const prev = poly[(i + poly.length - 1) % poly.length];
    const currIn = inside(curr);
    const prevIn = inside(prev);
    if (currIn) {
      if (!prevIn) out.push(intersect(prev, curr));
      out.push(curr);
    } else if (prevIn) {
      out.push(intersect(prev, curr));
    }
  }
  return out;
}

function pondCross(ux: number, uz: number, vx: number, vz: number): number {
  return ux * vz - uz * vx;
}

function pondPointInTriangle(p: PondPoint, a: PondPoint, b: PondPoint, c: PondPoint): boolean {
  const eps = -1e-9;
  return (
    pondCross(b.x - a.x, b.z - a.z, p.x - a.x, p.z - a.z) >= eps &&
    pondCross(c.x - b.x, c.z - b.z, p.x - b.x, p.z - b.z) >= eps &&
    pondCross(a.x - c.x, a.z - c.z, p.x - c.x, p.z - c.z) >= eps
  );
}

// Ear-clipping triangulation of a simple (possibly concave) polygon.
// Input must be CCW in (x, z). Collinear vertices (common along clip
// lines) are dropped without emitting a degenerate triangle.
function triangulatePond(poly: PondPoint[]): [number, number, number][] {
  const tris: [number, number, number][] = [];
  const idx = poly.map((_, i) => i);
  let guard = 0;
  while (idx.length > 3 && guard < idx.length * idx.length * 4 + 16) {
    guard += 1;
    let progressed = false;
    for (let pos = 0; pos < idx.length; pos += 1) {
      const prev = poly[idx[(pos + idx.length - 1) % idx.length]];
      const curr = poly[idx[pos]];
      const next = poly[idx[(pos + 1) % idx.length]];
      const cross = pondCross(curr.x - prev.x, curr.z - prev.z, next.x - curr.x, next.z - curr.z);
      if (cross < -1e-9) continue; // reflex vertex, not an ear
      if (cross <= 1e-9) {
        idx.splice(pos, 1); // collinear point on an edge: just remove it
        progressed = true;
        break;
      }
      let ear = true;
      for (const other of idx) {
        if (other === idx[pos] || other === idx[(pos + idx.length - 1) % idx.length] || other === idx[(pos + 1) % idx.length]) continue;
        if (pondPointInTriangle(poly[other], prev, curr, next)) {
          ear = false;
          break;
        }
      }
      if (!ear) continue;
      tris.push([idx[(pos + idx.length - 1) % idx.length], idx[pos], idx[(pos + 1) % idx.length]]);
      idx.splice(pos, 1);
      progressed = true;
      break;
    }
    if (!progressed) break;
  }
  if (idx.length === 3) {
    tris.push([idx[0], idx[1], idx[2]]);
  } else if (idx.length > 3) {
    // Fallback (shouldn't happen for this outline): fan the remainder.
    for (let i = 1; i < idx.length - 1; i += 1) tris.push([idx[0], idx[i], idx[i + 1]]);
  }
  return tris;
}

// Flat polygon slab: triangulated top face at topY plus a vertical skirt
// down to bottomY along real shoreline edges (artificial clip edges get
// no skirt when skipClipEdges is set, so neighbouring zone slabs meet
// flush). Top and skirt use separate vertices so computeVertexNormals
// keeps the top dead flat and the skirt facing outward.
function polygonSlabGeometry(
  input: PondPoint[],
  topY: number,
  bottomY: number,
  skipClipEdges = false
): BufferGeometry {
  const poly = pondCCW(input);
  const positions: number[] = [];
  const indices: number[] = [];
  for (const p of poly) positions.push(p.x, topY, p.z);
  for (const [a, b, c] of triangulatePond(poly)) {
    // (a, c, b): CCW in (x, z) winds clockwise seen from above, which is
    // what makes the 3D normal point +Y.
    indices.push(a, c, b);
  }
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if (skipClipEdges && a.clip && b.clip && Math.abs(a.z - b.z) < 1e-6) continue;
    const base = positions.length / 3;
    positions.push(a.x, topY, a.z, b.x, topY, b.z, b.x, bottomY, b.z, a.x, bottomY, a.z);
    indices.push(base, base + 2, base + 3, base, base + 1, base + 2);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// Raised bank follows the same outline as the beach rather than hiding it
// behind straight-sided boxes. Separate top and inner face keep the grassy
// cap and the dirt cliff flat-shaded.
function pondBankGeometry(innerInput: PondPoint[], outerInput: PondPoint[]) {
  const inner = pondCCW(innerInput);
  const outer = pondSignedArea(innerInput) < 0 ? [...outerInput].reverse() : outerInput;
  const top: number[] = [];
  const cliff: number[] = [];
  const addTriangle = (target: number[], a: number[], b: number[], c: number[]) => {
    target.push(...a, ...b, ...c);
  };
  for (let i = 0; i < inner.length; i += 1) {
    const next = (i + 1) % inner.length;
    // Leave the near shore open for the dock and the sandy approach.
    if (inner[i].z > -2.5 || inner[next].z > -2.5) continue;
    const a = [inner[i].x, 0.78, inner[i].z];
    const b = [inner[next].x, 0.78, inner[next].z];
    const c = [outer[next].x, 0.78, outer[next].z];
    const d = [outer[i].x, 0.78, outer[i].z];
    const lowA = [inner[i].x, WATER_Y - 0.06, inner[i].z];
    const lowB = [inner[next].x, WATER_Y - 0.06, inner[next].z];
    addTriangle(top, a, b, c);
    addTriangle(top, a, c, d);
    addTriangle(cliff, a, lowB, b);
    addTriangle(cliff, a, lowA, lowB);
  }
  const makeGeometry = (positions: number[]) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    return geometry;
  };
  return { bankTopGeo: makeGeometry(top), bankCliffGeo: makeGeometry(cliff) };
}

export function Pond({ ground = true }: { ground?: boolean }) {
  // Zone water slabs + sand rim, built once from the outline polygon.
  // Bands are straight z ranges (rectangular fishing zones); the outer
  // edges extend past CAST_MIN/CAST_MAX so the shoreline stays curved.
  const { sandGeo, zoneGeos, bankTopGeo, bankCliffGeo } = useMemo(() => {
    const span = (CAST_MAX - CAST_MIN) / ZONE_COUNT;
    const zSouthOuter = Math.max(...POND_OUTLINE.map((point) => point.z)) + 1;
    const zNorthOuter = Math.min(...POND_OUTLINE.map((point) => point.z)) - 1;
    const bands: [number, number][] = [
      [zSouthOuter, -(CAST_MIN + span)],
      [-(CAST_MIN + span), -(CAST_MIN + span * 2)],
      [-(CAST_MIN + span * 2), zNorthOuter],
    ];
    const zoneGeos = bands.map(([zMax, zMin]) =>
      polygonSlabGeometry(clipPondZ(clipPondZ(POND_OUTLINE, zMax, true), zMin, false), WATER_Y, WATER_Y - 0.08, true)
    );
    // Sand rim: the same outline scaled up about the pond centre, top a
    // hair below the water so a sand beach rings the shoreline.
    const sandOutline = POND_OUTLINE.map((p) => ({
      x: p.x * 1.09,
      z: POND_CENTER_Z + (p.z - POND_CENTER_Z) * 1.14,
    }));
    const sandGeo = polygonSlabGeometry(sandOutline, WATER_Y - 0.06, 0.28);
    const bankOutline = sandOutline.map((p) => ({
      x: p.x * 1.28,
      z: POND_CENTER_Z + (p.z - POND_CENTER_Z) * 1.3,
    }));
    const { bankTopGeo, bankCliffGeo } = pondBankGeometry(sandOutline, bankOutline);
    return { sandGeo, zoneGeos, bankTopGeo, bankCliffGeo };
  }, []);
  return (
    <>
      {/* Grass ground under the whole pond so it sits on land instead of
          floating in the clear color. Top at y=0.28, just under the shore
          strips (0.32–0.38) and water (0.44), so nothing z-fights. The Item
          Hallway passes ground={false} so this slab doesn't cover its floor. */}
      {ground && <SolidBox args={[80, 0.2, 80]} color="#8fce6e" position={[0, 0.18, -4]} castShadow={false} />}
      {/* Raised dirt banks with grass caps around the water (far + sides),
          so the pond sits in a small cliff-edged hollow: bank tops at y=0.78
          stand above the water (0.5) and the outer grass (0.28). Their inner
          edges follow the polygon beach instead of masking it with straight
          boxes. The south-centre stays open for the dock approach. */}
      <mesh geometry={bankCliffGeo} receiveShadow>
        <meshStandardMaterial color="#9c7248" roughness={0.95} />
      </mesh>
      <mesh geometry={bankTopGeo} receiveShadow>
        <meshStandardMaterial color="#6db35a" roughness={0.95} />
      </mesh>
      {/* sand rim ringing the polygon shoreline (custom slab geometry,
          top just below the water so a beach reads around the pond) */}
      <mesh geometry={sandGeo} receiveShadow>
        <meshStandardMaterial color="#e0bd85" roughness={0.95} />
      </mesh>
      {/* shore the angler stands on */}
      <SolidBox args={[16, 0.3, 4]} color="#8fce6e" position={[0, WATER_Y - 0.18, DOCK_Z + 1.2]} castShadow={false} />
      <SolidBox args={[16, 0.18, 1.2]} color="#e8d2a0" position={[0, WATER_Y - 0.12, DOCK_EDGE_Z + 0.4]} castShadow={false} />
      {/* water: the outline polygon clipped into straight rectangular
          z-bands, one slab per depth zone (see POND_OUTLINE helpers) */}
      {zoneGeos.map((geo, zone) => (
        <mesh key={zone} geometry={geo} receiveShadow={false}>
          <meshStandardMaterial color={ZONE_COLORS[zone]} roughness={0.6} />
        </mesh>
      ))}
      {/* lilies and rocks for flavour, kept clear of the casting lane */}
      {[-6.5, 6.2, -5.4].map((x, index) => (
        <SolidBox
          key={index}
          args={[0.7, 0.05, 0.7]}
          color="#3f9e4d"
          position={[x, WATER_Y + 0.03, -2.5 - index * 2.2]}
          castShadow={false}
        />
      ))}
      <SolidBox args={[1.2, 0.5, 0.9]} color="#9aa3ad" position={[-6.8, WATER_Y + 0.2, -8]} />
      <SolidBox args={[0.9, 0.35, 0.7]} color="#b4c0ce" position={[6.6, WATER_Y + 0.12, -7.2]} />
      {ground && <PondDecor />}
    </>
  );
}

// Simple low-poly pond dressing, echoing the reference look: chunky
// faceted trees on the far bank, a few rocks at the water's edge, and reed
// tufts in the shallows. Flat-shaded primitives only, all kept clear of
// the casting lane (|x| > 3) and the dock approach. Game-only: the
// hallway passes ground={false} so the editor floor stays plain.
function PondDecor() {
  const trees: { x: number; z: number; s: number; rot: number }[] = [
    { x: -9.5, z: -12.5, s: 1.25, rot: 0.4 },
    { x: 8.6, z: -13.4, s: 1.5, rot: 2.1 },
    { x: 12.2, z: -9.4, s: 1.05, rot: 1.2 },
    { x: -12.4, z: -6.2, s: 0.95, rot: 2.8 },
  ];
  const rocks: { pos: [number, number, number]; args: [number, number, number]; rot: number }[] = [
    { pos: [-7.9, WATER_Y + 0.05, -1.9], args: [1.15, 0.7, 0.95], rot: 0.4 },
    { pos: [7.9, WATER_Y + 0.02, -1.7], args: [0.95, 0.55, 0.8], rot: 1.1 },
    { pos: [-7.4, WATER_Y + 0.02, -9.6], args: [0.85, 0.5, 0.7], rot: 2.2 },
    { pos: [7.6, WATER_Y - 0.02, -9.8], args: [1.05, 0.6, 0.85], rot: 0.8 },
    { pos: [-3.6, WATER_Y - 0.05, -10.3], args: [0.7, 0.42, 0.6], rot: 1.7 },
    { pos: [4.4, WATER_Y - 0.06, -10.2], args: [0.6, 0.36, 0.5], rot: 0.2 },
  ];
  // Reed tufts in the shallows: three leaning blades + brown seed head,
  // repeated past each other so one clump reads as a tuft.
  const reeds: { x: number; z: number }[] = [
    { x: -7.2, z: -2.4 },
    { x: 7.3, z: -3.1 },
    { x: -6.9, z: -9.2 },
    { x: 6.8, z: -8.8 },
  ];
  const bladeTilts = [-0.16, 0, 0.14];
  return (
    <>
      {trees.map((tree, index) => (
        <group key={`tree-${index}`} position={[tree.x, 0.78, tree.z]} rotation={[0, tree.rot, 0]} scale={tree.s}>
          <mesh position={[0, 0.55, 0]} castShadow>
            <cylinderGeometry args={[0.17, 0.26, 1.1, 7]} />
            <meshStandardMaterial color="#6e4a2f" roughness={0.9} flatShading />
          </mesh>
          <mesh position={[0, 1.75, 0]} scale={[1.15, 0.95, 1.15]} castShadow>
            <icosahedronGeometry args={[1, 0]} />
            <meshStandardMaterial color="#4fae62" roughness={0.9} flatShading />
          </mesh>
          <mesh position={[0.72, 1.28, 0.25]} scale={[0.72, 0.6, 0.72]} castShadow>
            <icosahedronGeometry args={[1, 0]} />
            <meshStandardMaterial color="#5fbf74" roughness={0.9} flatShading />
          </mesh>
        </group>
      ))}
      {rocks.map((rock, index) => (
        <mesh
          key={`rock-${index}`}
          position={rock.pos}
          rotation={[0, rock.rot, 0]}
          scale={[rock.args[0] / 1.2, rock.args[1] / 1.2, rock.args[2] / 1.2]}
          castShadow
          receiveShadow
        >
          <icosahedronGeometry args={[0.6, 0]} />
          <meshStandardMaterial color={index % 2 ? "#b4c0ce" : "#9aa3ad"} roughness={0.95} flatShading />
        </mesh>
      ))}
      {reeds.map((reed, index) => (
        <group key={`reed-${index}`} position={[reed.x, WATER_Y - 0.06, reed.z]}>
          {bladeTilts.map((tilt, blade) => (
            <mesh key={blade} position={[blade * 0.14 - 0.14, 0.5, blade * 0.08]} rotation={[tilt, 0, tilt * 0.7]} castShadow={false}>
              <coneGeometry args={[0.045, 1.0, 5]} />
              <meshStandardMaterial color="#3f9e4d" roughness={0.9} flatShading />
            </mesh>
          ))}
          <mesh position={[0.1, 1.02, 0.05]} rotation={[0.1, 0, 0.12]} castShadow={false}>
            <capsuleGeometry args={[0.055, 0.22, 3, 6]} />
            <meshStandardMaterial color="#8a5a2b" roughness={0.9} flatShading />
          </mesh>
        </group>
      ))}
      {/* A little landscape behind the dock, aimed at the reverse bobber
          camera shot: flank the fisher with low-poly trees, shrubs, rocks,
          and flowers without putting anything in the water/casting lane. */}
      {[
        { x: -7.1, z: 10.2, s: 1.05, rot: 0.3 },
        { x: 7.2, z: 11.1, s: 1.25, rot: 1.8 },
        { x: -10.2, z: 7.6, s: 0.82, rot: 2.4 },
        { x: 10.5, z: 8.5, s: 0.9, rot: 0.9 },
      ].map((tree, index) => (
        <group key={`back-tree-${index}`} position={[tree.x, 0.28, tree.z]} rotation={[0, tree.rot, 0]} scale={tree.s}>
          <mesh position={[0, 0.68, 0]} castShadow>
            <cylinderGeometry args={[0.13, 0.2, 1.35, 7]} />
            <meshStandardMaterial color="#765033" roughness={0.95} flatShading />
          </mesh>
          <mesh position={[0, 1.62, 0]} castShadow>
            <icosahedronGeometry args={[0.85, 0]} />
            <meshStandardMaterial color="#4fae62" roughness={0.95} flatShading />
          </mesh>
          <mesh position={[0.52, 1.28, 0.12]} scale={[0.65, 0.62, 0.65]} castShadow>
            <icosahedronGeometry args={[0.75, 0]} />
            <meshStandardMaterial color="#65bd6e" roughness={0.95} flatShading />
          </mesh>
        </group>
      ))}
      {[
        { x: -5.2, z: 8.1, s: 1 },
        { x: -3.3, z: 9.4, s: 0.72 },
        { x: 3.4, z: 9.2, s: 0.82 },
        { x: 5.0, z: 8.0, s: 1.08 },
      ].map((bush, index) => (
        <group key={`back-bush-${index}`} position={[bush.x, 0.3, bush.z]} scale={bush.s}>
          <mesh position={[0, 0.28, 0]} scale={[0.72, 0.38, 0.5]} castShadow>
            <icosahedronGeometry args={[0.7, 0]} />
            <meshStandardMaterial color={index % 2 ? "#68b85d" : "#57a951"} roughness={0.95} flatShading />
          </mesh>
          <mesh position={[0.36, 0.22, 0.12]} scale={[0.46, 0.3, 0.4]} castShadow>
            <icosahedronGeometry args={[0.65, 0]} />
            <meshStandardMaterial color="#78c36b" roughness={0.95} flatShading />
          </mesh>
        </group>
      ))}
      {[
        { x: -5.7, z: 7.4, color: "#f5d56e" },
        { x: -4.7, z: 9.2, color: "#f2a1a8" },
        { x: 4.5, z: 9.4, color: "#f5d56e" },
        { x: 5.9, z: 7.3, color: "#f2a1a8" },
      ].map((flower, index) => (
        <group key={`back-flower-${index}`} position={[flower.x, 0.31, flower.z]}>
          <mesh position={[0, 0.18, 0]} castShadow={false}>
            <cylinderGeometry args={[0.018, 0.024, 0.36, 5]} />
            <meshStandardMaterial color="#4b9b4f" roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.39, 0]} castShadow={false}>
            <dodecahedronGeometry args={[0.105, 0]} />
            <meshStandardMaterial color={flower.color} roughness={0.8} flatShading />
          </mesh>
        </group>
      ))}
      {[
        { x: -8.8, z: 7.0, scale: [0.55, 0.3, 0.42] as [number, number, number] },
        { x: 8.9, z: 7.1, scale: [0.62, 0.34, 0.46] as [number, number, number] },
      ].map((rock, index) => (
        <mesh key={`back-rock-${index}`} position={[rock.x, 0.48, rock.z]} scale={rock.scale} rotation={[0.1, index * 0.8, 0.08]} castShadow receiveShadow>
          <icosahedronGeometry args={[0.6, 0]} />
          <meshStandardMaterial color="#9aa3ad" roughness={0.95} flatShading />
        </mesh>
      ))}
    </>
  );
}

export function Dock() {
  return (
    <group>
      {/* Posts/crates sit a hair into the deck (bottoms at WATER_Y+0.29, deck
          top at WATER_Y+0.30): resting exactly flush on the top face z-fights. */}
      <SolidBox args={[3.2, 0.16, 2.4]} color="#c47a3a" position={[0, WATER_Y + 0.22, DOCK_Z - 0.4]} />
      <SolidBox args={[0.18, 0.5, 0.18]} color="#8a5a2b" position={[-1.4, WATER_Y + 0.04, DOCK_Z - 1.3]} />
      <SolidBox args={[0.18, 0.5, 0.18]} color="#8a5a2b" position={[1.4, WATER_Y + 0.04, DOCK_Z - 1.3]} />
      <SolidBox args={[0.18, 0.5, 0.18]} color="#8a5a2b" position={[-1.4, WATER_Y + 0.04, DOCK_Z + 0.5]} />
      <SolidBox args={[0.18, 0.5, 0.18]} color="#8a5a2b" position={[1.4, WATER_Y + 0.04, DOCK_Z + 0.5]} />
      <SolidBox args={[0.5, 0.34, 0.5]} color="#0099ff" position={[-1.1, WATER_Y + 0.46, DOCK_Z + 0.6]} />
      <SolidBox args={[0.36, 0.24, 0.36]} color="#ff9900" position={[1.15, WATER_Y + 0.41, DOCK_Z + 0.5]} />
    </group>
  );
}

export const Angler = forwardRef<Group, { facing: number; position?: [number, number, number] }>(function Angler({ facing, position }, ref) {
  const skin = "#f3ac7d";
  const skinDark = "#efa473";
  const shirt = "#f4e8c8";
  const hair = "#5d4032";
  const hairLight = "#6f4b39";
  const hairMid = "#86604a";
  return (
    <group ref={ref} position={position ?? [0, WATER_Y + 0.3, DOCK_Z]} rotation={[0, facing, 0]}>
      {/* Tapered cream tunic: slimmer shoulders, narrow waist, flared hem */}
      <mesh position={[0, 1.02, 0]} scale={[1, 1, 0.74]} castShadow receiveShadow>
        <cylinderGeometry args={[0.26, 0.23, 0.48, 32]} />
        <meshStandardMaterial color={shirt} roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.6, 0]} scale={[1, 1, 0.74]} castShadow>
        <cylinderGeometry args={[0.23, 0.27, 0.28, 32]} />
        <meshStandardMaterial color={shirt} roughness={0.85} />
      </mesh>
      {/* Rounded shoulder balls and wide cream sleeves reaching the wrists */}
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * 0.27, 1.18, 0]} scale={[0.11, 0.11, 0.11]} castShadow>
            <sphereGeometry args={[1, 18, 14]} />
            <meshStandardMaterial color={shirt} roughness={0.85} />
          </mesh>
          <mesh position={[side * 0.29, 0.97, 0]} rotation={[0, 0, side * 0.06]} scale={[1, 1, 0.92]} castShadow>
            <cylinderGeometry args={[0.1, 0.115, 0.36, 24]} />
            <meshStandardMaterial color={shirt} roughness={0.85} />
          </mesh>
          {/* Bare forearm and round hand below the sleeve, raised a bit */}
          <mesh position={[side * 0.28, 0.67, 0.01]} scale={[0.075, 0.17, 0.08]} castShadow>
            <sphereGeometry args={[1, 16, 12]} />
            <meshStandardMaterial color={skin} roughness={0.8} />
          </mesh>
          <mesh position={[side * 0.28, 0.46, 0.02]} scale={[0.1, 0.11, 0.1]} castShadow>
            <sphereGeometry args={[1, 18, 14]} />
            <meshStandardMaterial color={skin} roughness={0.8} />
          </mesh>
        </group>
      ))}
      {/* Rope belt with a front knot and hanging tail */}
      <mesh position={[0, 0.76, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 0.74, 1]} castShadow>
        <torusGeometry args={[0.235, 0.038, 10, 28]} />
        <meshStandardMaterial color="#c9a05a" roughness={0.85} />
      </mesh>
      <mesh position={[0.02, 0.74, 0.185]} scale={[0.055, 0.055, 0.045]} castShadow>
        <sphereGeometry args={[1, 14, 10]} />
        <meshStandardMaterial color="#b98d4f" roughness={0.85} />
      </mesh>
      <mesh position={[0.06, 0.57, 0.19]} rotation={[0, 0, -0.18]} castShadow>
        <boxGeometry args={[0.045, 0.34, 0.035]} />
        <meshStandardMaterial color="#c9a05a" roughness={0.85} />
      </mesh>
      {/* Bare legs and simple rounded feet below the tunic hem */}
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * 0.11, 0.24, 0]} scale={[0.09, 0.34, 0.095]} castShadow>
            <sphereGeometry args={[1, 16, 12]} />
            <meshStandardMaterial color={skin} roughness={0.8} />
          </mesh>
          <mesh position={[side * 0.11, 0.06, 0.08]} scale={[0.1, 0.06, 0.17]} castShadow>
            <sphereGeometry args={[1, 14, 10]} />
            <meshStandardMaterial color={skinDark} roughness={0.8} />
          </mesh>
        </group>
      ))}
      {/* Short neck bridging head (bottom ~1.28) and tunic collar (~1.26) */}
      <mesh position={[0, 1.3, 0]} castShadow>
        <cylinderGeometry args={[0.11, 0.13, 0.16, 20]} />
        <meshStandardMaterial color={skin} roughness={0.75} />
      </mesh>
      {/* Round peach head with small ears */}
      <mesh position={[0, 1.56, 0]} scale={[0.27, 0.285, 0.245]} castShadow receiveShadow>
        <sphereGeometry args={[1, 26, 20]} />
        <meshStandardMaterial color={skin} roughness={0.75} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * 0.26, 1.52, 0]} scale={[0.048, 0.078, 0.057]} castShadow>
          <sphereGeometry args={[1, 16, 12]} />
          <meshStandardMaterial color={skinDark} roughness={0.75} />
        </mesh>
      ))}
      {/* Brown hair: full cap wrapping the back/sides, four soft front locks */}
      <mesh position={[0, 1.56, 0]} scale={[0.277, 0.294, 0.251]} castShadow>
        <sphereGeometry args={[1, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.36]} />
        <meshStandardMaterial color={hair} roughness={0.9} />
      </mesh>
      {/* Back-half hair skirt. SphereGeometry puts z = sin(phi), so the
          back (-Z) is phi in [π, 2π]: start at Math.PI, sweep Math.PI.
          (An earlier -π/2 start covered the model's left half instead,
          front included — its edge cut straight down the face.) */}
      <mesh position={[0, 1.56, 0]} scale={[0.277, 0.294, 0.251]} castShadow>
        <sphereGeometry args={[1, 32, 24, Math.PI, Math.PI, Math.PI * 0.35, Math.PI * 0.42]} />
        <meshStandardMaterial color={hair} roughness={0.9} />
      </mesh>
      {/* Back hair: solid sphere tucked behind the head so the nape reads
          as hair from behind, not bare skin. Slightly larger than the head
          and offset back; the front pokes through the face area is covered
          by the head sphere in front of it from the front view. */}
      <mesh position={[0, 1.6, -0.06]} scale={[0.272, 0.29, 0.246]} castShadow>
        <sphereGeometry args={[1, 32, 24]} />
        <meshStandardMaterial color={hair} roughness={0.9} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          position={[side * 0.235, 1.63, 0.02]}
          rotation={[0, 0, side * 0.12]}
          scale={[0.078, 0.155, 0.14]}
          castShadow
        >
          <sphereGeometry args={[1, 16, 12]} />
          <meshStandardMaterial color={hair} roughness={0.9} />
        </mesh>
      ))}
      {[-0.19, -0.095, 0, 0.095, 0.19].map((x, index) => (
        <mesh
          key={x}
          position={[x, 1.745 - (index % 2) * 0.01, 0.195 - Math.abs(x) * 0.25]}
          rotation={[0.12, 0, (2 - index) * 0.14]}
          scale={[0.06, 0.105, 0.04]}
          castShadow
        >
          <sphereGeometry args={[1, 18, 14]} />
          <meshStandardMaterial
            color={index % 2 ? hairLight : hairMid}
            roughness={0.9}
          />
        </mesh>
      ))}
      {/* Face: large brown eyes sitting proud of the white, with highlights */}
      {[-1, 1].map((side) => (
        <group key={side} position={[side * 0.1, 1.545, 0.235]}>
          <mesh scale={[0.05, 0.073, 0.012]}>
            <sphereGeometry args={[1, 20, 16]} />
            <meshStandardMaterial color="#ffffff" roughness={0.35} />
          </mesh>
          <mesh position={[0, -0.004, 0.011]} scale={[0.035, 0.056, 0.008]}>
            <sphereGeometry args={[1, 18, 14]} />
            <meshStandardMaterial color="#4b2d1b" roughness={0.3} />
          </mesh>
          <mesh position={[-0.011, 0.023, 0.019]} scale={0.008}>
            <sphereGeometry args={[1, 12, 10]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
          <mesh position={[0.011, -0.014, 0.019]} scale={0.0045}>
            <sphereGeometry args={[1, 10, 8]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
        </group>
      ))}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * 0.1, 1.64, 0.245]} rotation={[0, 0, -side * 0.06]}>
          <boxGeometry args={[0.078, 0.013, 0.016]} />
          <meshStandardMaterial color="#513629" roughness={0.9} />
        </mesh>
      ))}
      <mesh position={[0, 1.485, 0.252]} scale={[0.04, 0.034, 0.031]}>
        <sphereGeometry args={[1, 16, 12]} />
        <meshStandardMaterial color={skinDark} roughness={0.75} />
      </mesh>
      {/* Shallow smile hugging the face, just below the nose */}
      <mesh position={[-0.028, 1.415, 0.228]} rotation={[0, 0, -0.34]}>
        <boxGeometry args={[0.062, 0.014, 0.012]} />
        <meshStandardMaterial color="#6b342c" roughness={0.8} />
      </mesh>
      <mesh position={[0.028, 1.415, 0.228]} rotation={[0, 0, 0.34]}>
        <boxGeometry args={[0.062, 0.014, 0.012]} />
        <meshStandardMaterial color="#6b342c" roughness={0.8} />
      </mesh>
      {/* rod is its own exhibit (Rod below) — the Angler just holds position */}
    </group>
  );
});

// Fishing rod as a standalone item: long shaft + reel block, angled out
// over the water when held. Origin at the grip so the hallway/editor
// can place it without the Angler's world offsets. `rotation` overrides
// the held tilt (e.g. [0, 0, 0] to lay it flat on the dock).
export function Rod({ rotation = [-0.5, 0, -0.25] }: { rotation?: [number, number, number] } = {}) {
  return (
    <group rotation={rotation}>
      <SolidBox args={[0.05, 0.05, 1.9]} color="#5c4632" position={[0, 0, 0.85]} castShadow={false} />
      <SolidBox args={[0.09, 0.09, 0.09]} color="#123" position={[0, 0, 0.1]} castShadow={false} />
    </group>
  );
}

// ---------------------------------------------------------------------------
// LoftedFigure — a second dock figure built entirely from procedural custom
// geometry (hand-made BufferGeometry), not primitive meshes. One function
// lofts a stack of elliptical rings into a continuous surface with capped
// ends; the head is a lofted sphere profile and the hat a cone profile, so
// every part comes from the same vertex math. Proportions mirror the
// primitive Angler (feet at y=0, head center ~1.56, top ~1.85, faces +Z);
// the palette differs (blue coat, straw hat) so the pair reads apart. Like
// the Angler it takes `facing` (yaw) and a forwarded group ref so the game
// can sway/turn it in useFrame. The Item Hallway editor can't read custom
// geometry — this figure stays game-only, no BAKED_SPECS entry.
// ---------------------------------------------------------------------------

type LoftRing = { y: number; rx: number; rz: number };

function loftGeometry(rings: LoftRing[], radialSegments = 24): BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const ringCount = rings.length;
  // Side walls: one quad (two triangles) per segment per ring pair. The
  // sweep starts at +X and runs through +Z, so angle 0 faces +X and the
  // front (+Z) sits a quarter turn in — lofted parts are radially symmetric,
  // so only off-center parts (nose) care about this convention. Winding is
  // outward (CCW seen from outside) so front faces and normals point away
  // from the loft axis; the reverse order renders inside-out.
  for (let r = 0; r < ringCount - 1; r += 1) {
    const lower = rings[r];
    const upper = rings[r + 1];
    for (let s = 0; s < radialSegments; s += 1) {
      const a0 = (s / radialSegments) * Math.PI * 2;
      const a1 = ((s + 1) / radialSegments) * Math.PI * 2;
      const base = positions.length / 3;
      positions.push(lower.rx * Math.cos(a0), lower.y, lower.rz * Math.sin(a0));
      positions.push(lower.rx * Math.cos(a1), lower.y, lower.rz * Math.sin(a1));
      positions.push(upper.rx * Math.cos(a0), upper.y, upper.rz * Math.sin(a0));
      positions.push(upper.rx * Math.cos(a1), upper.y, upper.rz * Math.sin(a1));
      // For this +X → +Z ring sweep, (lower-angle → upper-angle) gives
      // the outward normal; angle → height points inward. Keep each quad's
      // two triangles wound toward the outside of the loft.
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  }
  // End caps: a center vertex fanned to the first/last ring so the loft is
  // watertight where a part ends mid-air (head top, foot front).
  const cap = (ringIndex: number, flip: boolean) => {
    const ring = rings[ringIndex];
    const center = positions.length / 3;
    positions.push(0, ring.y, 0);
    const start = positions.length / 3;
    for (let s = 0; s < radialSegments; s += 1) {
      const a = (s / radialSegments) * Math.PI * 2;
      positions.push(ring.rx * Math.cos(a), ring.y, ring.rz * Math.sin(a));
    }
    for (let s = 0; s < radialSegments; s += 1) {
      const next = (s + 1) % radialSegments;
      // The ring sweep's angle order points cap normals inward when used
      // directly. These cap orders make the bottom face -Y and the top +Y.
      if (flip) indices.push(center, start + s, start + next);
      else indices.push(center, start + next, start + s);
    }
  };
  cap(0, true);
  cap(ringCount - 1, false);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// A custom indexed ellipsoid for face details: latitudes run from the top
// pole to the bottom, longitudes sweep around Y, and each quad is wound
// outward. Unlike the skinny Y-axis lofts, this geometry already faces +Z
// as an ordinary flattened ellipsoid when scaled in X/Y/Z.
function featureSphereGeometry(widthSegments = 20, heightSegments = 14): BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let y = 0; y <= heightSegments; y += 1) {
    const theta = (y / heightSegments) * Math.PI;
    for (let x = 0; x <= widthSegments; x += 1) {
      const phi = (x / widthSegments) * Math.PI * 2;
      positions.push(
        -Math.cos(phi) * Math.sin(theta),
        Math.cos(theta),
        Math.sin(phi) * Math.sin(theta)
      );
    }
  }
  for (let y = 0; y < heightSegments; y += 1) {
    for (let x = 0; x < widthSegments; x += 1) {
      const a = y * (widthSegments + 1) + x;
      const b = a + widthSegments + 1;
      // At the front (+Z), phi increases toward -X while theta increases
      // toward -Y. Reverse the parameter-order winding so normals face +Z.
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// One figure part's colors, shared by its mesh material.
type LoftPart = { color: string; roughness: number };

function LoftMesh({
  geometry,
  part,
  position,
  rotation,
  scale,
}: {
  geometry: BufferGeometry;
  part: LoftPart;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
}) {
  return (
    <mesh geometry={geometry} position={position} rotation={rotation} scale={scale} castShadow receiveShadow>
      <meshStandardMaterial color={part.color} roughness={part.roughness} />
    </mesh>
  );
}

export const LoftedFigure = forwardRef<Group, { facing: number; position?: [number, number, number] }>(function LoftedFigure({ facing, position }, ref) {
  const skin: LoftPart = { color: "#c97e52", roughness: 0.75 };
  const skinDark: LoftPart = { color: "#b96f45", roughness: 0.75 };
  const coat: LoftPart = { color: "#3a6ea5", roughness: 0.85 };
  const trousers: LoftPart = { color: "#5b4a3a", roughness: 0.9 };
  const straw: LoftPart = { color: "#e3c878", roughness: 0.9 };
  const strawDark: LoftPart = { color: "#c9a95c", roughness: 0.9 };

  // Every part profile below is authored once in useMemo (stable across
  // renders) and placed by the mesh position/rotation/scale props. Ring
  // radii overlap at the joints (SOUL overlap rule): coat skirt buries the
  // trouser tops, the neck loft buries into both coat collar and head, the
  // hat brim buries into the crown loft and the crown into the head top.
  const geos = useMemo(() => {
    // Coat: two stacked lofts (chest + flared skirt), flattened front-back
    // via mesh scale, mirroring the Angler's cylinder tunic.
    const coatUpper = loftGeometry(
      [
        { y: 0, rx: 0.25, rz: 0.19 },
        { y: 0.24, rx: 0.27, rz: 0.205 },
        { y: 0.48, rx: 0.245, rz: 0.185 },
      ],
      24
    );
    const coatSkirt = loftGeometry(
      [
        { y: 0, rx: 0.245, rz: 0.185 },
        { y: 0.14, rx: 0.255, rz: 0.195 },
        { y: 0.28, rx: 0.285, rz: 0.215 },
      ],
      24
    );
    // Neck: short loft buried in collar and head.
    const neck = loftGeometry(
      [
        { y: 0, rx: 0.115, rz: 0.115 },
        { y: 0.08, rx: 0.105, rz: 0.105 },
        { y: 0.16, rx: 0.115, rz: 0.115 },
      ],
      18
    );
    // Head: custom latitude/longitude sphere with shared vertices and
    // smooth interpolated normals. Keep this skin surface smooth while the
    // coat/hat lofts remain faceted low-poly.
    const head = featureSphereGeometry(40, 28);
    // Ear: smooth flattened ellipsoid; scaled thin in X at use site.
    const ear = featureSphereGeometry(28, 20);
    // Nose: small tapered loft pointing +Z (rotated from +Y), placed proud
    // of the face surface at head center height minus a touch.
    const nose = loftGeometry(
      [
        { y: 0, rx: 0.042, rz: 0.042 },
        { y: 0.05, rx: 0.034, rz: 0.034 },
        { y: 0.09, rx: 0.018, rz: 0.018 },
      ],
      14
    );
    // Arm: shoulder-to-wrist loft (sleeve bulk then hand taper), hung from
    // the shoulder pivot like the Angler's arms.
    const arm = loftGeometry(
      [
        { y: 0, rx: 0.115, rz: 0.115 },
        { y: 0.22, rx: 0.105, rz: 0.105 },
        { y: 0.4, rx: 0.082, rz: 0.082 },
        { y: 0.52, rx: 0.088, rz: 0.088 },
      ],
      18
    );
    const hairBand = loftGeometry(
      [
        { y: 0, rx: 0.272, rz: 0.252 },
        { y: 0.1, rx: 0.276, rz: 0.256 },
        { y: 0.2, rx: 0.26, rz: 0.24 },
      ],
      28
    );
    const hatBrim = loftGeometry(
      [
        { y: 0, rx: 0.44, rz: 0.44 },
        { y: 0.03, rx: 0.43, rz: 0.43 },
        { y: 0.055, rx: 0.27, rz: 0.27 },
      ],
      28
    );
    const hatCrown = loftGeometry(
      [
        { y: 0, rx: 0.265, rz: 0.265 },
        { y: 0.1, rx: 0.245, rz: 0.245 },
        { y: 0.18, rx: 0.19, rz: 0.19 },
        { y: 0.24, rx: 0.001, rz: 0.001 },
      ],
      28
    );
    const leg = loftGeometry(
      [
        { y: 0, rx: 0.085, rz: 0.09 },
        { y: 0.22, rx: 0.09, rz: 0.095 },
        { y: 0.44, rx: 0.095, rz: 0.1 },
      ],
      16
    );
    // Shoe/foot: smooth elongated ellipsoid, flattened in Y at use site.
    const shoe = featureSphereGeometry(32, 22);
    // Eyes: white + pupil as small flattened lofts, layered proud of the
    // head surface like the Angler's (Z from the ellipsoid at that offset).
    const eyeWhite = loftGeometry(
      [
        { y: 0, rx: 0.05, rz: 0.012 },
        { y: 0.04, rx: 0.052, rz: 0.014 },
        { y: 0.08, rx: 0.04, rz: 0.01 },
      ],
      16
    );
    const pupil = loftGeometry(
      [
        { y: 0, rx: 0.034, rz: 0.008 },
        { y: 0.03, rx: 0.036, rz: 0.009 },
        { y: 0.06, rx: 0.028, rz: 0.007 },
      ],
      14
    );
    const brow = loftGeometry(
      [
        { y: -0.012, rx: 0.008, rz: 0.045 },
        { y: 0, rx: 0.012, rz: 0.05 },
        { y: 0.012, rx: 0.008, rz: 0.045 },
      ],
      10
    );
    const faceOval = featureSphereGeometry(24, 16);
    const faceDisk = featureSphereGeometry(18, 12);
    const hand = featureSphereGeometry(28, 20);
    return { coatUpper, coatSkirt, neck, head, ear, nose, arm, hairBand, hatBrim, hatCrown, leg, shoe, eyeWhite, pupil, brow, faceOval, faceDisk, hand };
  }, []);

  return (
    <group ref={ref} position={position ?? [0, WATER_Y + 0.3, DOCK_Z]} rotation={[0, facing, 0]}>
      {/* Trousers + shoes below the coat hem */}
      {[-1, 1].map((side) => (
        <group key={side}>
            <LoftMesh geometry={geos.leg} part={trousers} position={[side * 0.11, 0.02, 0]} />
          <LoftMesh geometry={geos.shoe} part={skinDark} position={[side * 0.11, 0.055, 0.045]} scale={[0.09, 0.055, 0.16]} />
        </group>
      ))}
      {/* Coat: chest loft over a flared skirt loft, both flattened */}
      <LoftMesh geometry={geos.coatUpper} part={coat} position={[0, 0.78, 0]} scale={[1, 1, 0.74]} />
      <LoftMesh geometry={geos.coatSkirt} part={coat} position={[0, 0.42, 0]} scale={[1, 1, 0.74]} />
      {/* Arms hung from shoulder pivots, slight outward tilt */}
      {[-1, 1].map((side) => (
        <group key={side} position={[side * 0.27, 1.22, 0]} rotation={[0, 0, side * 0.1]}>
          <LoftMesh geometry={geos.arm} part={coat} position={[0, -0.52, 0]} />
          {/* Skin hand overlapping the sleeve end so no seam shows. */}
          <LoftMesh geometry={geos.hand} part={skin} position={[0, -0.53, 0]} scale={[0.095, 0.115, 0.095]} />
        </group>
      ))}
      {/* Neck buried between collar and head */}
      <LoftMesh geometry={geos.neck} part={skin} position={[0, 1.22, 0]} />
      {/* Head + ears + nose */}
      <mesh geometry={geos.head} position={[0, 1.56, 0]} scale={[0.27, 0.285, 0.25]} castShadow receiveShadow>
        <meshStandardMaterial color={skin.color} roughness={skin.roughness} />
      </mesh>
      {[-1, 1].map((side) => (
        <group key={side} position={[side * 0.262, 1.53, 0]}>
          <LoftMesh geometry={geos.ear} part={skinDark} scale={[0.035, 0.062, 0.05]} />
        </group>
      ))}
      <LoftMesh geometry={geos.nose} part={skinDark} position={[0, 1.5, 0.235]} rotation={[Math.PI / 2, 0, 0]} />
      {/* Hair band peeking under the hat brim, back and sides */}
      <LoftMesh geometry={geos.hairBand} part={{ color: "#2b1d14", roughness: 0.9 }} position={[0, 1.64, 0]} />
      {/* Straw hat: wide brim loft + tapered crown loft, tilted like the
          Angler's hair locks so it sits jauntily */}
      <LoftMesh geometry={geos.hatBrim} part={straw} position={[0, 1.78, 0]} rotation={[0.08, 0, 0.06]} />
      <LoftMesh geometry={geos.hatCrown} part={strawDark} position={[0, 1.82, 0]} rotation={[0.08, 0, 0.06]} />
      {/* Face: eye geometry is a true ellipsoid built from latitude /
          longitude vertices, scaled wide/tall and thin in Z to face +Z. */}
      {[-1, 1].map((side) => (
        <group key={side}>
          <LoftMesh geometry={geos.faceOval} part={{ color: "#ffffff", roughness: 0.35 }} position={[side * 0.1, 1.51, 0.226]} scale={[0.05, 0.071, 0.018]} />
          <LoftMesh geometry={geos.faceOval} part={{ color: "#2b1d14", roughness: 0.3 }} position={[side * 0.1, 1.505, 0.244]} scale={[0.033, 0.05, 0.014]} />
          <LoftMesh geometry={geos.faceDisk} part={{ color: "#ffffff", roughness: 0.25 }} position={[side * 0.1 - 0.01, 1.53, 0.257]} scale={[0.009, 0.011, 0.006]} />
          <LoftMesh geometry={geos.brow} part={{ color: "#2b1d14", roughness: 0.9 }} position={[side * 0.1, 1.64, 0.24]} rotation={[0, 0, Math.PI / 2 - side * 0.06]} />
        </group>
      ))}
      {/* Small mouth stripe using the same custom ellipsoid mesh. */}
      <LoftMesh
        geometry={geos.faceOval}
        part={{ color: "#6b342c", roughness: 0.8 }}
        position={[0, 1.415, 0.242]}
        scale={[0.043, 0.009, 0.006]}
      />
    </group>
  );
});

export function Bobber({ x, z, y = WATER_Y }: { x: number; z: number; y?: number }) {
  return (
    <group position={[x, y, z]}>
      <SolidBox args={[0.16, 0.16, 0.16]} color="#ff3333" position={[0, 0.08, 0]} castShadow={false} />
      <SolidBox args={[0.16, 0.08, 0.16]} color="#ffffff" position={[0, 0.2, 0]} castShadow={false} />
    </group>
  );
}

type FishBodyRing = { x: number; ry: number; rz: number };

function fishBodyGeometry(rings: FishBodyRing[], segments = 16): BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const ring of rings) {
    for (let segment = 0; segment < segments; segment += 1) {
      const angle = (segment / segments) * Math.PI * 2;
      positions.push(ring.x, ring.ry * Math.cos(angle), ring.rz * Math.sin(angle));
    }
  }
  for (let ring = 0; ring < rings.length - 1; ring += 1) {
    for (let segment = 0; segment < segments; segment += 1) {
      const next = (segment + 1) % segments;
      const a = ring * segments + segment;
      const b = ring * segments + next;
      const c = (ring + 1) * segments + segment;
      const d = (ring + 1) * segments + next;
      indices.push(a, b, c, b, d, c);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function fishFinGeometry(points: [number, number, number][]): BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const point of points) positions.push(...point);
  for (let i = 1; i < points.length - 1; i += 1) indices.push(0, i, i + 1);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function FishShape({ fish, size = 1 }: { fish: Pick<Fish, "id" | "color">; size?: number }) {
  const body = useMemo(() => fishBodyGeometry([
    { x: -0.55, ry: 0.015, rz: 0.015 },
    { x: -0.39, ry: 0.105, rz: 0.075 },
    { x: -0.2, ry: 0.19, rz: 0.13 },
    { x: 0.04, ry: 0.235, rz: 0.16 },
    { x: 0.25, ry: 0.19, rz: 0.14 },
    { x: 0.43, ry: 0.12, rz: 0.1 },
    { x: 0.53, ry: 0.055, rz: 0.06 },
    { x: 0.56, ry: 0.012, rz: 0.015 },
  ]), []);
  const fins = useMemo(() => ({
    tail: fishFinGeometry([
      [-0.48, 0, 0], [-0.79, 0.24, 0], [-0.7, 0.04, 0], [-0.79, -0.23, 0],
    ]),
    dorsal: fishFinGeometry([
      [-0.32, 0.12, 0], [-0.16, 0.37, 0], [-0.02, 0.27, 0], [0.19, 0.17, 0],
    ]),
    pelvic: fishFinGeometry([
      [-0.2, -0.15, 0], [-0.08, -0.31, 0], [0.04, -0.2, 0], [0.17, -0.16, 0],
    ]),
    pectoral: fishFinGeometry([
      [0.12, -0.02, 0.12], [0.38, -0.18, 0.24], [0.27, 0.04, 0.14],
    ]),
    barbels: [-1, 1].map((side) => fishFinGeometry([
      [0.48, -0.025, side * 0.055], [0.7, -0.12, side * 0.14], [0.51, -0.07, side * 0.07],
    ])),
    eye: featureSphereGeometry(16, 12),
  }), []);
  const finColor = fish.id === "golden" ? "#e99a19" : fish.id === "koi" ? "#d75d46" : "#456d78";
  const accent = fish.id === "golden" ? "#fff0a3" : fish.id === "koi" ? "#fff0df" : fish.color;

  return (
    <group scale={size}>
      <mesh geometry={fins.tail} position={[-0.03, 0, 0]} castShadow>
        <meshStandardMaterial color={finColor} roughness={0.72} flatShading side={2} />
      </mesh>
      <mesh geometry={body} castShadow receiveShadow>
        <meshStandardMaterial color={fish.color} roughness={0.62} flatShading />
      </mesh>
      <mesh geometry={fins.dorsal} position={[0, 0, 0]} castShadow>
        <meshStandardMaterial color={finColor} roughness={0.75} flatShading side={2} />
      </mesh>
      <mesh geometry={fins.pelvic} castShadow>
        <meshStandardMaterial color={finColor} roughness={0.75} flatShading side={2} />
      </mesh>
      <mesh geometry={fins.pectoral} scale={[1, 1, -1]} castShadow>
        <meshStandardMaterial color={finColor} roughness={0.74} flatShading side={2} />
      </mesh>
      <mesh geometry={fins.pectoral} castShadow>
        <meshStandardMaterial color={accent} roughness={0.74} flatShading side={2} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={`eye-${side}`} geometry={fins.eye} position={[0.39, 0.075, side * 0.088]} scale={[0.045, 0.045, 0.035]}>
          <meshStandardMaterial color="#fff8e8" roughness={0.35} />
        </mesh>
      ))}
      {[-1, 1].map((side) => (
        <mesh key={`pupil-${side}`} geometry={fins.eye} position={[0.405, 0.075, side * 0.115]} scale={[0.021, 0.025, 0.014]}>
          <meshBasicMaterial color="#15232b" />
        </mesh>
      ))}
      {fish.id === "catfish" && fins.barbels.map((geometry, index) => (
        <mesh key={`barbel-${index}`} geometry={geometry}>
          <meshStandardMaterial color={finColor} roughness={0.8} side={2} />
        </mesh>
      ))}
    </group>
  );
}

export function CaughtCard({ fish, points }: { fish: Fish; points: number }) {
  return (
    <group position={[0, 2.6, 1.2]} rotation={[-0.3, 0, 0]}>
      <SolidBox args={[2.6, 1.15, 0.06]} color="#ffffff" opacity={0.95} castShadow={false} receiveShadow={false} />
      <group position={[0, 0.22, 0.08]}>
        <FishShape fish={fish} size={1.15} />
      </group>
      <Text color="#123" fontSize={0.2} position={[0, -0.22, 0.08]} anchorX="center" anchorY="middle">
        {fish.name}
      </Text>
      <Text color="#0099ff" fontSize={0.16} position={[0, -0.42, 0.08]} anchorX="center" anchorY="middle">
        {`+${points}`}
      </Text>
    </group>
  );
}

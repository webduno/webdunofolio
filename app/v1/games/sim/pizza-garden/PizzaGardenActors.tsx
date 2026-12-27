"use client";

import { forwardRef } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import type { Group, Mesh } from "three";
import { Button3D } from "@/components/v1/Button3D";
import { LowPolyPerson } from "@/components/v1/LowPolyPerson";
import { SolidBox } from "@/components/v1/SolidBox";
import { CROPS, MAX_PANTRY, cropById, isRipe, type Pantry, type Pizza, type Plot } from "./pizzaGardenEconomy";

export const COUNTER_Z = 2;
export const COUNTER_TOP = 1;
export const MENU_X = [-1.6, 0, 1.6];
export const LANE = 2.9;
// Sits between the Pepper and Garden labels as seen from the counter camera, so it covers neither.
export const CHEF_HOME: [number, number] = [0.7, 3.75];
export const PANTRY_X = -2.75;
export const OVEN_X = 2.75;
export const BACK_WALL_Z = 4.4;
export const PLOT_SPOTS: [number, number][] = [
  [-2, 6.3],
  [0, 6.3],
  [2, 6.3],
  [-2, 8],
  [0, 8],
  [2, 8],
];

const KITCHEN_Z = 3.75;
const PLOT_SIZE: [number, number] = [1.4, 1.2];
const LEAF = "#6cbf5a";
const DRY_LEAF = "#c9b458";
const SOIL = "#8a5a3b";
const WET_SOIL = "#5b3a24";
const PICK_SOIL = "#b07a52";
const TILT: [number, number, number] = [-0.6, 0, 0];

export type TipSpot = "garden" | "front";
export type Carry = { kind: "toppings"; colors: string[] } | { kind: "pizza"; pizza: Pizza } | null;

const TIP_SPOTS: Record<
  TipSpot,
  {
    position: [number, number, number];
    rotation: [number, number, number];
    width: number;
    height: number;
    fontSize: number;
    ink: string;
    board: boolean;
  }
> = {
  garden: { position: [0, 2.2, 5], rotation: [-0.5, 0, 0], width: 4.6, height: 0.66, fontSize: 0.17, ink: "#123", board: true },
  front: { position: [0, 0.26, COUNTER_Z + 0.42], rotation: [0, 0, 0], width: 5.2, height: 0.3, fontSize: 0.12, ink: "#fff", board: false },
};

export function PizzaRoom() {
  return (
    <>
      <SolidBox args={[34, 0.2, 34]} color="#eef3f8" position={[0, -0.2, 2]} castShadow={false} />
      <SolidBox args={[9, 0.16, 8.4]} color="#f3efe6" position={[0, -0.08, 0.2]} castShadow={false} />
      <SolidBox args={[9, 0.1, 2]} color="#d9dde3" position={[0, -0.13, -5.1]} castShadow={false} />
      <SolidBox args={[3.8, 2.2, 0.2]} color="#f1e3cf" position={[-2.6, 1.1, -4]} />
      <SolidBox args={[3.8, 2.2, 0.2]} color="#f1e3cf" position={[2.6, 1.1, -4]} />
      <SolidBox args={[1.4, 0.5, 0.2]} color="#f1e3cf" position={[0, 1.95, -4]} />
      <SolidBox args={[0.12, 1.7, 0.26]} color="#333333" position={[-0.76, 0.85, -4]} />
      <SolidBox args={[0.12, 1.7, 0.26]} color="#333333" position={[0.76, 0.85, -4]} />
      <SolidBox args={[0.2, 1.4, 8.4]} color="#f1e3cf" position={[-4.5, 0.7, 0.2]} />
      <SolidBox args={[0.2, 1.4, 8.4]} color="#f1e3cf" position={[4.5, 0.7, 0.2]} />
      <SolidBox args={[3.8, 1.1, 0.2]} color="#f1e3cf" position={[-2.6, 0.55, BACK_WALL_Z]} />
      <SolidBox args={[3.8, 1.1, 0.2]} color="#f1e3cf" position={[2.6, 0.55, BACK_WALL_Z]} />
      <SolidBox args={[2.8, 0.55, 0.12]} color="#e63946" position={[0, 2.6, -4.12]} />
      <Text
        color="#fff"
        fontSize={0.3}
        position={[0, 2.6, -4.2]}
        rotation={[0, Math.PI, 0]}
        anchorX="center"
        anchorY="middle"
      >
        PIZZA GARDEN
      </Text>
      {[-3.4, 3.4].map((x) => (
        <group key={x} position={[x, 0, -1.8]}>
          <SolidBox args={[0.9, 0.06, 0.9]} color="#ffffff" position={[0, 0.75, 0]} />
          <SolidBox args={[0.12, 0.72, 0.12]} color="#5c6770" position={[0, 0.36, 0]} />
          <SolidBox args={[0.34, 0.4, 0.34]} color="#e63946" position={[0, 0.2, 0.75]} />
          <SolidBox args={[0.34, 0.4, 0.34]} color="#e63946" position={[0, 0.2, -0.75]} />
        </group>
      ))}
      <SolidBox args={[5.4, COUNTER_TOP - 0.06, 0.8]} color="#c47a3a" position={[0, (COUNTER_TOP - 0.06) / 2, COUNTER_Z]} />
      <SolidBox args={[5.6, 0.06, 0.9]} color="#f3efe6" position={[0, COUNTER_TOP - 0.03, COUNTER_Z]} />
      <SolidBox args={[9, 0.1, 5.4]} color="#a8d98a" position={[0, -0.11, 7.2]} castShadow={false} />
      <SolidBox args={[0.1, 0.5, 5.4]} color="#ffffff" position={[-4.5, 0.25, 7.2]} />
      <SolidBox args={[0.1, 0.5, 5.4]} color="#ffffff" position={[4.5, 0.25, 7.2]} />
      <SolidBox args={[9.1, 0.5, 0.1]} color="#ffffff" position={[0, 0.25, 9.9]} />
    </>
  );
}

const LAMP_X = [-1.5, 1.5];
const FRAME_Z = COUNTER_Z - 0.55;
const FRAME_TOP = 3.75;

export function PizzaLights() {
  return (
    <>
      <directionalLight
        position={[6, 10, 7]}
        intensity={1}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-12}
        shadow-camera-right={12}
        shadow-camera-top={12}
        shadow-camera-bottom={-12}
        shadow-camera-near={1}
        shadow-camera-far={34}
        shadow-bias={-0.0005}
      />
      <SolidBox args={[0.1, FRAME_TOP, 0.1]} color="#5c6770" position={[-2.95, FRAME_TOP / 2, FRAME_Z]} />
      <SolidBox args={[0.1, FRAME_TOP, 0.1]} color="#5c6770" position={[2.95, FRAME_TOP / 2, FRAME_Z]} />
      <SolidBox args={[6, 0.1, 0.1]} color="#5c6770" position={[0, FRAME_TOP - 0.05, FRAME_Z]} />
      {LAMP_X.map((x) => (
        <group key={x} position={[x, 0, FRAME_Z]}>
          <SolidBox args={[0.03, 0.9, 0.03]} color="#5c6770" position={[0, 3.25, 0]} castShadow={false} />
          <SolidBox args={[0.44, 0.14, 0.44]} color="#5c6770" position={[0, 2.74, 0]} castShadow={false} />
          <mesh position={[0, 2.64, 0]}>
            <boxGeometry args={[0.28, 0.06, 0.28]} />
            <meshStandardMaterial color="#ffe2b0" emissive="#ffd08a" emissiveIntensity={2} />
          </mesh>
          <pointLight position={[0, 2.5, 0]} color="#ffd8a8" intensity={2.5} distance={6} />
        </group>
      ))}
    </>
  );
}

// A flat pizza with its toppings scattered on top. Sits on y = 0.
export function PizzaModel({ pizza, radius = 0.36 }: { pizza: Pizza; radius?: number }) {
  const toppings = pizza.needs.filter((id) => id !== "tomato").map((id) => cropById(id).color);
  const bits = Array.from({ length: 6 }, (_, index) => {
    const angle = (index / 6) * Math.PI * 2;
    return { angle, color: toppings[index % toppings.length] };
  });

  return (
    <group>
      <mesh position={[0, 0.025, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[radius, radius, 0.05, 12]} />
        <meshStandardMaterial color="#e9b872" flatShading />
      </mesh>
      <mesh position={[0, 0.054, 0]} receiveShadow>
        <cylinderGeometry args={[radius * 0.84, radius * 0.84, 0.01, 12]} />
        <meshStandardMaterial color="#d1495b" flatShading />
      </mesh>
      <mesh position={[0, 0.062, 0]} receiveShadow>
        <cylinderGeometry args={[radius * 0.7, radius * 0.7, 0.01, 10]} />
        <meshStandardMaterial color="#fff3c4" flatShading />
      </mesh>
      {bits.map((bit) => (
        <mesh
          key={bit.angle}
          position={[Math.cos(bit.angle) * radius * 0.45, 0.08, Math.sin(bit.angle) * radius * 0.45]}
          castShadow
        >
          <boxGeometry args={[radius * 0.2, radius * 0.08, radius * 0.2]} />
          <meshStandardMaterial color={bit.color} />
        </mesh>
      ))}
    </group>
  );
}

export function MenuPizza({ pizza, x, onServe }: { pizza: Pizza; x: number; onServe: () => void }) {
  const serve = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    onServe();
  };

  return (
    <group position={[x, COUNTER_TOP, COUNTER_Z]}>
      <SolidBox args={[1.2, 0.05, 0.66]} color="#ffffff" position={[0, 0.025, 0]} />
      <group position={[0, 0.05, 0]}>
        <PizzaModel pizza={pizza} radius={0.28} />
      </group>
      <SolidBox
        args={[1.4, 0.6, 0.8]}
        position={[0, 0.3, 0]}
        opacity={0}
        castShadow={false}
        receiveShadow={false}
        onClick={serve}
      />
      <Text color="#123" fontSize={0.15} position={[0, -0.24, 0.42]} anchorX="center" anchorY="middle">
        {`${pizza.name} $${pizza.price}`}
      </Text>
      <Text color="#5b2f12" fontSize={0.1} position={[0, -0.42, 0.42]} anchorX="center" anchorY="middle">
        {pizza.needs.map((id) => cropById(id).name).join(" + ")}
      </Text>
    </group>
  );
}

const BIN_X = [-0.65, 0, 0.65];
const BIT = 0.1;
const BIT_GAP = 0.12;

export function PantryTable({ pantry }: { pantry: Pantry }) {
  return (
    <group position={[PANTRY_X, 0, KITCHEN_Z]}>
      <SolidBox args={[2, 0.08, 0.8]} color="#c9a27a" position={[0, 0.86, 0]} />
      <SolidBox args={[0.1, 0.82, 0.1]} color="#8a6a4a" position={[-0.9, 0.41, -0.3]} />
      <SolidBox args={[0.1, 0.82, 0.1]} color="#8a6a4a" position={[0.9, 0.41, -0.3]} />
      <SolidBox args={[0.1, 0.82, 0.1]} color="#8a6a4a" position={[-0.9, 0.41, 0.3]} />
      <SolidBox args={[0.1, 0.82, 0.1]} color="#8a6a4a" position={[0.9, 0.41, 0.3]} />
      {CROPS.map((crop, index) => (
        <group key={crop.id} position={[BIN_X[index], 0.9, 0]}>
          <SolidBox args={[0.56, 0.08, 0.56]} color="#f3efe6" position={[0, 0.04, 0]} />
          {Array.from({ length: Math.min(pantry[crop.id], MAX_PANTRY) }, (_, bit) => {
            const layer = Math.floor(bit / 16);
            const row = Math.floor((bit % 16) / 4);
            const col = bit % 4;
            return (
              <SolidBox
                key={bit}
                args={[BIT, BIT, BIT]}
                color={crop.color}
                position={[(col - 1.5) * BIT_GAP, 0.08 + BIT / 2 + layer * BIT_GAP, (row - 1.5) * BIT_GAP]}
              />
            );
          })}
          <Text color="#123" fontSize={0.11} position={[0, 0.42, 0.3]} rotation={TILT} anchorX="center" anchorY="middle">
            {`${crop.name} ${pantry[crop.id]}`}
          </Text>
        </group>
      ))}
    </group>
  );
}

export type OvenSlot = { pizza: Pizza; ready: boolean } | null;

const SLOT_GAP = 0.42;

export function Oven({
  slots,
  barRef,
}: {
  slots: OvenSlot[];
  barRef: (slot: number, mesh: Mesh | null) => void;
}) {
  const double = slots.length > 1;
  const doorWidth = double ? 0.5 : 0.7;
  const hot = slots.some((slot) => slot !== null);

  return (
    <group position={[OVEN_X, 0, KITCHEN_Z]}>
      <SolidBox args={[1.3, 1.1, 0.9]} color="#b5523b" position={[0, 0.55, 0]} />
      <SolidBox args={[1.1, 0.12, 0.8]} color="#8f3d2c" position={[0, 1.16, 0]} />
      <SolidBox args={[0.26, 0.7, 0.26]} color="#5c6770" position={[0.4, 1.55, 0.15]} />
      {slots.map((item, slot) => (
        <mesh key={slot} position={[double ? (slot - 0.5) * 0.6 : 0, 0.62, -0.46]}>
          <boxGeometry args={[doorWidth, 0.36, 0.04]} />
          <meshStandardMaterial
            color={item ? "#ffb347" : "#2b1d14"}
            emissive={item ? "#ff7a1a" : "#000000"}
            emissiveIntensity={item ? 2 : 0}
          />
        </mesh>
      ))}
      {hot && <pointLight position={[0, 0.9, -0.8]} color="#ff9a3c" intensity={3} distance={4} />}
      {slots.map(
        (item, slot) =>
          item && (
            <group key={slot} position={[0, slot * SLOT_GAP, 0]}>
              <Text color="#123" fontSize={0.14} position={[0, 1.72, 0.55]} rotation={TILT} anchorX="center" anchorY="middle">
                {item.ready ? `${item.pizza.name} ready` : `Baking ${item.pizza.name}`}
              </Text>
              <group position={[0, 1.5, 0.55]} rotation={TILT}>
                <SolidBox args={[0.9, 0.08, 0.04]} color="#d9dde3" castShadow={false} />
                <SolidBox
                  ref={(mesh) => barRef(slot, mesh)}
                  args={[0.9, 0.08, 0.05]}
                  color="#ff9900"
                  position={[0, 0, 0.01]}
                  castShadow={false}
                />
              </group>
            </group>
          )
      )}
    </group>
  );
}

export function OvenUpgrade({ cost, onBuy }: { cost: number; onBuy: () => void }) {
  return (
    <Button3D
      args={[1.7, 0.42, 0.1]}
      position={[-1.9, 0.72, BACK_WALL_Z + 0.16]}
      color="#ff9900"
      ink="#fff"
      label={`2-PIZZA OVEN $${cost}`}
      fontSize={0.15}
      onPress={onBuy}
    />
  );
}

function Plant({ x, height, leaf, fruit }: { x: number; height: number; leaf: string; fruit: string | null }) {
  return (
    <group position={[x, 0, 0]}>
      <SolidBox args={[0.05, height, 0.05]} color={leaf} position={[0, height / 2, 0]} />
      <SolidBox args={[0.3 * (0.5 + height), 0.05, 0.1]} color={leaf} position={[0, height * 0.6, 0]} />
      <SolidBox args={[0.1, 0.05, 0.3 * (0.5 + height)]} color={leaf} position={[0, height * 0.85, 0]} />
      {fruit && (
        <>
          <SolidBox args={[0.13, 0.13, 0.13]} color={fruit} position={[0.1, height * 0.7, 0.08]} />
          <SolidBox args={[0.13, 0.13, 0.13]} color={fruit} position={[-0.1, height * 0.95, -0.06]} />
        </>
      )}
    </group>
  );
}

function plotNote(plot: Plot) {
  if (!plot.crop) return "Empty · tap to plant";
  const crop = cropById(plot.crop);
  if (isRipe(plot)) return `${crop.name} ripe · tap to pick`;
  if (!plot.watered) return `${crop.name} · tap to water`;
  return `${crop.name} · grows tonight`;
}

export function GardenPlot({
  plot,
  index,
  picking,
  onTap,
  onPlant,
}: {
  plot: Plot;
  index: number;
  picking: boolean;
  onTap: () => void;
  onPlant: (crop: (typeof CROPS)[number]) => void;
}) {
  const [x, z] = PLOT_SPOTS[index];
  const tap = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    onTap();
  };
  const crop = plot.crop ? cropById(plot.crop) : null;
  const ripe = isRipe(plot);
  const growth = crop ? Math.min(1, plot.age / crop.growDays) : 0;
  const leaf = plot.dry > 0 && !plot.watered ? DRY_LEAF : LEAF;
  const soil = picking ? PICK_SOIL : plot.watered ? WET_SOIL : SOIL;

  return (
    <group position={[x, 0, z]}>
      <SolidBox args={[PLOT_SIZE[0], 0.12, PLOT_SIZE[1]]} color={soil} position={[0, 0, 0]} />
      {crop &&
        [-0.35, 0.35].map((plantX) => (
          <Plant
            key={plantX}
            x={plantX}
            height={0.18 + growth * 0.42}
            leaf={leaf}
            fruit={ripe ? crop.color : null}
          />
        ))}
      <SolidBox
        args={[PLOT_SIZE[0], 0.7, PLOT_SIZE[1]]}
        position={[0, 0.35, 0]}
        opacity={0}
        castShadow={false}
        receiveShadow={false}
        onClick={tap}
      />
      <Text
        color="#123"
        fontSize={0.13}
        maxWidth={1.6}
        textAlign="center"
        position={[0, picking ? 1.2 : 0.95, 0]}
        rotation={TILT}
        anchorX="center"
        anchorY="middle"
      >
        {picking ? "Pick a seed" : plotNote(plot)}
      </Text>
      {picking &&
        CROPS.map((seed, seedIndex) => (
          <Button3D
            key={seed.id}
            args={[0.62, 0.3, 0.06]}
            position={[(seedIndex - 1) * 0.68, 0.8, 0.1]}
            rotation={TILT}
            color={seed.color}
            ink="#fff"
            label={`${seed.name} $${seed.seedCost}`}
            fontSize={0.1}
            onPress={() => onPlant(seed)}
          />
        ))}
    </group>
  );
}

export function OpenSign({
  state,
  onPress,
  onClose,
}: {
  state: "closed" | "ready" | "open";
  onPress: () => void;
  onClose: () => void;
}) {
  const position: [number, number, number] = [1.9, 0.72, BACK_WALL_Z + 0.16];
  if (state === "open") {
    return (
      <Button3D
        args={[1.7, 0.42, 0.1]}
        position={position}
        color="#7dce82"
        ink="#123"
        label="CLOSE FOR TODAY"
        fontSize={0.15}
        onPress={onClose}
      />
    );
  }

  if (state === "ready") {
    return (
      <Button3D
        args={[1.7, 0.42, 0.1]}
        position={position}
        color="#0099ff"
        ink="#fff"
        label="OPEN PIZZERIA"
        fontSize={0.16}
        onPress={onPress}
      />
    );
  }

  return (
    <group position={position}>
      <SolidBox args={[1.7, 0.42, 0.1]} color="#d9dde3" />
      <Text color="#123" fontSize={0.16} position={[0, 0, 0.06]} anchorX="center" anchorY="middle">
        CLOSED
      </Text>
    </group>
  );
}

export function TutorialText({ text, spot }: { text: string; spot: TipSpot }) {
  const place = TIP_SPOTS[spot];

  return (
    <group position={place.position} rotation={place.rotation}>
      {place.board && (
        <SolidBox
          args={[place.width, place.height, 0.03]}
          color="#ffffff"
          opacity={0.9}
          castShadow={false}
          receiveShadow={false}
        />
      )}
      <Text
        color={place.ink}
        fontSize={place.fontSize}
        maxWidth={place.width - 0.3}
        textAlign="center"
        position={[0, 0, 0.03]}
        anchorX="center"
        anchorY="middle"
      >
        {text}
      </Text>
    </group>
  );
}

export const Chef = forwardRef<Group, { carrying: Carry }>(function Chef({ carrying }, ref) {
  return (
    <group ref={ref} position={[CHEF_HOME[0], 0, CHEF_HOME[1]]} rotation={[0, Math.PI, 0]}>
      <LowPolyPerson shirt="#ffffff" carrying={carrying !== null}>
        <mesh position={[0, 1.58, 0]} castShadow>
          <cylinderGeometry args={[0.15, 0.15, 0.08, 8]} />
          <meshStandardMaterial color="#f7f7f7" flatShading />
        </mesh>
        <mesh position={[0, 1.7, 0]} castShadow>
          <sphereGeometry args={[0.18, 7, 5]} />
          <meshStandardMaterial color="#f7f7f7" flatShading />
        </mesh>
      </LowPolyPerson>
      {carrying?.kind === "toppings" &&
        carrying.colors.map((color, index) => (
          <SolidBox
            key={color}
            args={[0.12, 0.12, 0.12]}
            color={color}
            position={[(index - (carrying.colors.length - 1) / 2) * 0.15, 1.02, 0.42]}
          />
        ))}
      {carrying?.kind === "pizza" && (
        <group position={[0, 0.98, 0.42]}>
          <PizzaModel pizza={carrying.pizza} radius={0.26} />
        </group>
      )}
    </group>
  );
});

type DinerProps = {
  color: string;
  order: Pizza | null;
  label: boolean;
  barRef: (mesh: Mesh | null) => void;
};

export const Diner = forwardRef<Group, DinerProps>(function Diner({ color, order, label, barRef }, ref) {
  return (
    <group ref={ref}>
      <LowPolyPerson shirt={color} scale={0.85} />
      {order && (
        <group position={[0, 1.55, 0]}>
          <group position={[0, 0.06, 0]} rotation={[0.5, 0, 0]}>
            <PizzaModel pizza={order} radius={0.2} />
          </group>
          {label && (
            <Text color="#123" fontSize={0.18} position={[0, 0.46, 0]} anchorX="center" anchorY="middle">
              {order.name}
            </Text>
          )}
          <SolidBox ref={barRef} args={[0.6, 0.06, 0.04]} color="#7dce82" position={[0, -0.08, 0]} castShadow={false} />
        </group>
      )}
    </group>
  );
});

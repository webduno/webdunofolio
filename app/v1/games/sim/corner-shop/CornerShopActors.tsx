"use client";

import { forwardRef } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import type { Group, Mesh } from "three";
import { Button3D } from "@/components/v1/Button3D";
import { LowPolyPerson } from "@/components/v1/LowPolyPerson";
import { SolidBox } from "@/components/v1/SolidBox";
import type { Product } from "./cornerShopEconomy";

export const COUNTER_Z = 2;
export const COUNTER_TOP = 1;
export const CRATE_X = [-2.3, -1.38, -0.46, 0.46, 1.38, 2.3];

const CRATE_WIDTH = 0.84;
const CUBE = 0.16;
const CUBE_GAP = 0.19;
const CUBE_COLS = 4;
const CUBE_ROWS = 2;
const SIGN_POSITION: [number, number, number] = [0, 1.95, -3.84];
const SIGN_SIZE: [number, number, number] = [1.3, 0.42, 0.08];

export type TipSpot = "counter" | "door" | "front" | "pricing";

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
  counter: { position: [0, 2.75, 2.1], rotation: [-0.5, 0, 0], width: 4, height: 0.62, fontSize: 0.17, ink: "#123", board: true },
  door: { position: [0, 1, -3.7], rotation: [0, 0, 0], width: 3.2, height: 0.8, fontSize: 0.25, ink: "#123", board: true },
  front: { position: [0, 0.38, COUNTER_Z + 0.42], rotation: [0, 0, 0], width: 5.2, height: 0.3, fontSize: 0.15, ink: "#fff", board: false },
  pricing: { position: [0, 2.48, COUNTER_Z - 0.5], rotation: [0, Math.PI, 0], width: 3.2, height: 0.42, fontSize: 0.11, ink: "#123", board: true },
};

export function ShopRoom() {
  return (
    <>
      <SolidBox args={[30, 0.2, 30]} color="#eef3f8" position={[0, -0.2, 0]} castShadow={false} />
      <SolidBox args={[9, 0.16, 8]} color="#f3efe6" position={[0, -0.08, 0]} castShadow={false} />
      <SolidBox args={[9, 0.1, 2]} color="#d9dde3" position={[0, -0.13, -5.1]} castShadow={false} />
      <SolidBox args={[3.8, 2.2, 0.2]} color="#d9dde3" position={[-2.6, 1.1, -4]} />
      <SolidBox args={[3.8, 2.2, 0.2]} color="#d9dde3" position={[2.6, 1.1, -4]} />
      <SolidBox args={[1.4, 0.5, 0.2]} color="#d9dde3" position={[0, 1.95, -4]} />
      <SolidBox args={[0.12, 1.7, 0.26]} color="#333333" position={[-0.76, 0.85, -4]} />
      <SolidBox args={[0.12, 1.7, 0.26]} color="#333333" position={[0.76, 0.85, -4]} />
      <SolidBox args={[0.2, 1.4, 8]} color="#d9dde3" position={[-4.5, 0.7, 0]} />
      <SolidBox args={[0.2, 1.4, 8]} color="#d9dde3" position={[4.5, 0.7, 0]} />
      <SolidBox args={[2.8, 0.55, 0.12]} color="#ff9900" position={[0, 2.6, -4.12]} />
      <Text
        color="#fff"
        fontSize={0.3}
        position={[0, 2.6, -4.2]}
        rotation={[0, Math.PI, 0]}
        anchorX="center"
        anchorY="middle"
      >
        CORNER SHOP
      </Text>
      <SolidBox args={[0.5, 1.2, 2.4]} color="#e8d2b0" position={[-4.1, 0.6, -1.6]} />
      <SolidBox args={[0.5, 1.2, 2.4]} color="#e8d2b0" position={[4.1, 0.6, -1.6]} />
      <SolidBox args={[5.4, COUNTER_TOP - 0.06, 0.8]} color="#c47a3a" position={[0, (COUNTER_TOP - 0.06) / 2, COUNTER_Z]} />
      <SolidBox args={[5.6, 0.06, 0.9]} color="#f3efe6" position={[0, COUNTER_TOP - 0.03, COUNTER_Z]} />
    </>
  );
}

export const KEEPER_HOME: [number, number] = [3.3, 2.8];

export const Shopkeeper = forwardRef<Group, { carrying: Product | null }>(function Shopkeeper({ carrying }, ref) {
  return (
    <group ref={ref} position={[KEEPER_HOME[0], 0, KEEPER_HOME[1]]} rotation={[0, Math.PI, 0]}>
      <LowPolyPerson shirt="#0099ff" apron carrying={carrying !== null} />
      {carrying && (
        <SolidBox args={[0.22, 0.22, 0.22]} color={carrying.color} position={[0, 1.02, 0.42]} />
      )}
    </group>
  );
});

const LAMP_X = [-1.5, 1.5];
const FRAME_Z = COUNTER_Z - 0.55;
// The beam stays above the camera's line of sight to the OPEN SHOP sign.
const FRAME_TOP = 3.75;

export function ShopLights() {
  return (
    <>
      <directionalLight
        position={[6, 10, 5]}
        intensity={1}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-9}
        shadow-camera-right={9}
        shadow-camera-top={9}
        shadow-camera-bottom={-9}
        shadow-camera-near={1}
        shadow-camera-far={30}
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

export function Crate({
  product,
  x,
  stock,
  price,
  buying,
  pricing,
  onServe,
  onBuy,
  onPrice,
}: {
  product: Product;
  x: number;
  stock: number;
  price: number;
  buying: boolean;
  pricing: boolean;
  onServe: () => void;
  onBuy: (count: number, cost: number) => void;
  onPrice: (change: number) => void;
}) {
  const serve = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    onServe();
  };

  return (
    <group position={[x, COUNTER_TOP, COUNTER_Z]}>
      <SolidBox args={[CRATE_WIDTH, 0.16, 0.66]} color="#e8d2b0" position={[0, 0.08, 0]} />
      {Array.from({ length: stock }, (_, index) => {
        const perLayer = CUBE_COLS * CUBE_ROWS;
        const layer = Math.floor(index / perLayer);
        const row = Math.floor((index % perLayer) / CUBE_COLS);
        const col = index % CUBE_COLS;
        return (
          <SolidBox
            key={index}
            args={[CUBE, CUBE, CUBE]}
            color={product.color}
            position={[
              (col - (CUBE_COLS - 1) / 2) * CUBE_GAP,
              0.16 + CUBE / 2 + layer * CUBE_GAP,
              (row - (CUBE_ROWS - 1) / 2) * CUBE_GAP,
            ]}
          />
        );
      })}
      <SolidBox
        args={[CRATE_WIDTH + 0.04, 0.8, 0.8]}
        position={[0, 0.4, 0]}
        opacity={0}
        castShadow={false}
        receiveShadow={false}
        onClick={serve}
      />
      <Text color="#123" fontSize={0.13} position={[0, -0.2, 0.42]} anchorX="center" anchorY="middle">
        {product.name}
      </Text>
      <Text color="#123" fontSize={0.13} position={[0, -0.36, 0.42]} anchorX="center" anchorY="middle">
        {`${stock} · $${price}`}
      </Text>
      <group position={[0, 0.62 - COUNTER_TOP, -0.48]} rotation={[0, Math.PI, 0]}>
        <SolidBox args={[0.66, 0.5, 0.04]} color="#ffffff" castShadow={false} />
        <SolidBox args={[0.66, 0.06, 0.05]} color={product.color} position={[0, 0.22, 0.005]} castShadow={false} />
        <Text color="#123" fontSize={0.26} position={[0, 0.04, 0.03]} anchorX="center" anchorY="middle">
          {`$${price}`}
        </Text>
        <Text color="#456" fontSize={0.1} position={[0, -0.16, 0.03]} anchorX="center" anchorY="middle">
          {product.name}
        </Text>
        {pricing && (
          <>
            <Button3D args={[0.3, 0.24, 0.08]} position={[-0.17, -0.42, 0.02]} label="-" fontSize={0.2} onPress={() => onPrice(-1)} />
            <Button3D args={[0.3, 0.24, 0.08]} position={[0.17, -0.42, 0.02]} label="+" fontSize={0.2} onPress={() => onPrice(1)} />
          </>
        )}
      </group>
      {buying && (
        <>
          <Button3D
            args={[0.74, 0.22, 0.1]}
            position={[0, -0.56, 0.46]}
            label={`+1 $${product.unitCost}`}
            fontSize={0.13}
            onPress={() => onBuy(1, product.unitCost)}
          />
          <Button3D
            args={[0.74, 0.22, 0.1]}
            position={[0, -0.8, 0.46]}
            label={`+${product.packSize} $${product.packCost}`}
            fontSize={0.13}
            onPress={() => onBuy(product.packSize, product.packCost)}
          />
        </>
      )}
    </group>
  );
}

const LOCKED_INK = "#6b7785";
const LOCKED_LABEL = "#f3efe6";

export function LockedCrate({ product, x }: { product: Product; x: number }) {
  return (
    <group position={[x, COUNTER_TOP, COUNTER_Z]}>
      <SolidBox args={[CRATE_WIDTH, 0.16, 0.66]} color="#d9dde3" position={[0, 0.08, 0]} />
      <Text color={LOCKED_LABEL} fontSize={0.13} position={[0, -0.2, 0.42]} anchorX="center" anchorY="middle">
        {product.name}
      </Text>
      <Text color={LOCKED_LABEL} fontSize={0.13} position={[0, -0.36, 0.42]} anchorX="center" anchorY="middle">
        {`Day ${product.unlockDay}`}
      </Text>
      <group position={[0, 0.62 - COUNTER_TOP, -0.48]} rotation={[0, Math.PI, 0]}>
        <SolidBox args={[0.66, 0.5, 0.04]} color="#d9dde3" castShadow={false} />
        <Text color={LOCKED_INK} fontSize={0.14} position={[0, 0, 0.03]} anchorX="center" anchorY="middle">
          Soon
        </Text>
      </group>
    </group>
  );
}

export function DoorSign({ state, onPress }: { state: "closed" | "ready" | "open"; onPress: () => void }) {
  if (state === "ready") {
    return (
      <Button3D
        args={SIGN_SIZE}
        position={SIGN_POSITION}
        color="#0099ff"
        ink="#fff"
        label="OPEN SHOP"
        fontSize={0.18}
        onPress={onPress}
      />
    );
  }

  return (
    <group position={SIGN_POSITION}>
      <SolidBox args={SIGN_SIZE} color={state === "open" ? "#7dce82" : "#d9dde3"} />
      <Text
        color={state === "open" ? "#123" : "#456"}
        fontSize={0.18}
        position={[0, 0, SIGN_SIZE[2] / 2 + 0.01]}
        anchorX="center"
        anchorY="middle"
      >
        {state === "open" ? "OPEN" : "CLOSED"}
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

const RECAP_LINE = 0.3;

// The board keeps its full size from the start so lines appear without it resizing.
export function DayRecap({ lines, shown }: { lines: string[]; shown: number }) {
  const height = 0.4 + lines.length * RECAP_LINE;

  return (
    <group position={[0, 2.25, COUNTER_Z + 0.45]} rotation={[-0.5, 0, 0]}>
      <SolidBox args={[3.4, height, 0.03]} color="#ffffff" opacity={0.92} castShadow={false} receiveShadow={false} />
      {lines.slice(0, shown).map((line, index) => (
        <Text
          key={index}
          color={index === 0 ? "#0077cc" : "#123"}
          fontSize={index === 0 ? 0.24 : 0.18}
          position={[0, height / 2 - 0.2 - (index + 0.5) * RECAP_LINE, 0.03]}
          anchorX="center"
          anchorY="middle"
        >
          {line}
        </Text>
      ))}
    </group>
  );
}

type ShopperProps = {
  color: string;
  want: Product | null;
  label: boolean;
  barRef: (mesh: Mesh | null) => void;
};

export const Shopper = forwardRef<Group, ShopperProps>(function Shopper({ color, want, label, barRef }, ref) {
  return (
    <group ref={ref}>
      <LowPolyPerson shirt={color} scale={0.85} />
      {want && (
        <group position={[0, 1.55, 0]}>
          <SolidBox args={[0.24, 0.24, 0.24]} color={want.color} position={[0, 0.14, 0]} castShadow={false} />
          {label && (
            <Text color="#123" fontSize={0.18} position={[0, 0.46, 0]} anchorX="center" anchorY="middle">
              {want.name}
            </Text>
          )}
          <SolidBox ref={barRef} args={[0.6, 0.06, 0.04]} color="#7dce82" position={[0, -0.08, 0]} castShadow={false} />
        </group>
      )}
    </group>
  );
});

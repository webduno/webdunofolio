"use client";

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { Plane, Raycaster, Vector2, Vector3, type Group, type Mesh, type PerspectiveCamera } from "three";
import { clamp, damp, toScore } from "@/lib/v1/math/scalar.js";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore, usePauseGate } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import {
  BACK_Z,
  BALL_R,
  DECK_END,
  FOUL_Z,
  GUTTER_TOP,
  GUTTER_W,
  HEAD_Z,
  LANE_HALF,
  LANE_TOP,
  MAX_SIDE,
  PIN_COUNT,
  WALL_X,
  downCount,
  isSettled,
  onLane,
  pinColor,
  pinRack,
  prizeFor,
  prizeLines,
  restingBall,
  stepBowling,
  sweepPins,
  throwBall,
  type BowlBall,
  type ChestTier,
  type Pin,
  type Prize,
} from "./bottleBowlingLogic";
import styles from "./bottle-sort.module.css";

const PIN_W = 0.38;
const PIN_BODY = 0.8;
const PIN_NECK = 0.24;
const BALL = BALL_R * 2;
const MAX_DRAG = 3;
const MIN_POWER = 0.08;
const AIM_TURN = 0.3;
const AIM_DOTS = 14;
const ROLL_LIMIT = 6;
const SWEEP_DELAY = 1.4;
const CHEST_Z = -2.2;
const LID_OPEN = -1.9;
const LANE_FRONT = FOUL_Z + 1.5;
const LANE_LENGTH = LANE_FRONT - DECK_END;
const LANE_CENTER = (LANE_FRONT + DECK_END) / 2;
const GLASS = "#b4c0ce";
const GROUND = new Plane(new Vector3(0, 1, 0), -LANE_TOP);
const CHEST_COLORS: Record<ChestTier, [string, string]> = {
  wood: ["#8b5a2b", "#5b3a1b"],
  silver: ["#b4c0ce", "#5b6470"],
  gold: ["#ffdd00", "#ff9900"],
};

type Step = "aim" | "roll" | "sweep" | "chest" | "open" | "done";
type Aim = { active: boolean; side: number; power: number };

function BowlCamera({ step }: { step: Step }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const aspect = useThree((state) => state.size.width / state.size.height);
  const look = useRef<Vector3 | null>(null);

  // R3F cameras are updated in place inside useFrame.
  // eslint-disable-next-line react-hooks/immutability
  useFrame(() => {
    if (!look.current) {
      look.current = camera.getWorldDirection(new Vector3()).multiplyScalar(8).add(camera.position);
    }
    const mobile = aspect < 0.8;
    const fov = mobile ? 62 : 50;
    const chest = step === "chest" || step === "open" || step === "done";
    const position = chest
      ? [0, 2.8, CHEST_Z + (mobile ? 6.4 : 5.2)]
      : [0, mobile ? 4 : 3.2, FOUL_Z + (mobile ? 4 : 3.6)];
    const target = chest ? [0, 1.5, CHEST_Z] : [0, 0, -2];
    // eslint-disable-next-line react-hooks/immutability
    camera.fov += (fov - camera.fov) * 0.08;
    // eslint-disable-next-line react-hooks/immutability
    camera.position.x += (position[0] - camera.position.x) * 0.08;
    camera.position.y += (position[1] - camera.position.y) * 0.08;
    camera.position.z += (position[2] - camera.position.z) * 0.08;
    look.current.x += (target[0] - look.current.x) * 0.08;
    look.current.y += (target[1] - look.current.y) * 0.08;
    look.current.z += (target[2] - look.current.z) * 0.08;
    camera.lookAt(look.current);
    camera.updateProjectionMatrix();
  });

  return null;
}

function Lane() {
  const railX = WALL_X + 0.06;
  const deckWidth = railX * 2 + 0.12;

  return (
    <>
      <SolidBox
        args={[LANE_HALF * 2, LANE_TOP, LANE_LENGTH]}
        color="#f0c27a"
        position={[0, LANE_TOP / 2, LANE_CENTER]}
        castShadow={false}
      />
      {[-1, 1].map((side) => (
        <group key={side}>
          <SolidBox
            args={[GUTTER_W, GUTTER_TOP, LANE_LENGTH]}
            color="#5b6470"
            position={[side * (LANE_HALF + GUTTER_W / 2), GUTTER_TOP / 2, LANE_CENTER]}
            castShadow={false}
          />
          <SolidBox
            args={[0.12, 0.3, LANE_LENGTH]}
            color="#9aa3ad"
            position={[side * railX, 0.15, LANE_CENTER]}
          />
        </group>
      ))}
      <SolidBox
        args={[LANE_HALF * 2, 0.01, 0.06]}
        color="#ff0000"
        position={[0, LANE_TOP + 0.005, FOUL_Z - 0.6]}
        castShadow={false}
      />
      {[-0.8, -0.4, 0, 0.4, 0.8].map((x) => (
        <SolidBox
          key={x}
          args={[0.08, 0.01, 0.3]}
          color="#ff9900"
          position={[x, LANE_TOP + 0.005, FOUL_Z - 2.6 - Math.abs(x) * 0.8]}
          castShadow={false}
        />
      ))}
      <SolidBox
        args={[deckWidth, GUTTER_TOP, DECK_END - BACK_Z]}
        color="#1b1f24"
        position={[0, GUTTER_TOP / 2, (DECK_END + BACK_Z) / 2]}
        castShadow={false}
      />
      {[-1, 1].map((side) => (
        <SolidBox
          key={side}
          args={[0.12, 1.4, DECK_END - BACK_Z]}
          color="#5b6470"
          position={[side * railX, 0.7, (DECK_END + BACK_Z) / 2]}
        />
      ))}
      <SolidBox args={[deckWidth, 1.4, 0.2]} color="#5b6470" position={[0, 0.7, BACK_Z - 0.1]} />
    </>
  );
}

function PinView({ index, pinsRef }: { index: number; pinsRef: RefObject<Pin[]> }) {
  const outer = useRef<Group>(null);
  const inner = useRef<Group>(null);

  useFrame((_, delta) => {
    const body = outer.current;
    const tilt = inner.current;
    const pin = pinsRef.current[index];
    if (!body || !tilt || !pin) return;
    const dt = Math.min(delta, 1 / 30);
    body.visible = !pin.gone;
    body.position.set(pin.x, onLane(pin.x, pin.z) ? LANE_TOP : GUTTER_TOP, pin.z);
    body.rotation.y = pin.heading;
    tilt.rotation.x = damp(tilt.rotation.x, pin.down ? Math.PI / 2 : 0, 9, dt);
  });

  return (
    <group ref={outer}>
      <group ref={inner}>
        <SolidBox
          args={[PIN_W * 0.75, PIN_BODY * 0.8, PIN_W * 0.75]}
          color={pinColor(index)}
          position={[0, PIN_BODY * 0.4 + 0.03, 0]}
          castShadow={false}
        />
        <SolidBox
          args={[PIN_W, PIN_BODY, PIN_W]}
          color={GLASS}
          position={[0, PIN_BODY / 2, 0]}
          opacity={0.3}
          castShadow={false}
        />
        <SolidBox
          args={[0.16, PIN_NECK, 0.16]}
          color={GLASS}
          position={[0, PIN_BODY + PIN_NECK / 2, 0]}
          opacity={0.6}
          castShadow={false}
        />
      </group>
    </group>
  );
}

function AimDots({ aimRef, stepRef }: { aimRef: RefObject<Aim>; stepRef: RefObject<Step> }) {
  const group = useRef<Group>(null);
  const dots = useRef<(Mesh | null)[]>([]);

  useFrame(() => {
    const holder = group.current;
    if (!holder) return;
    const { active, side, power } = aimRef.current;
    holder.visible = active && stepRef.current === "aim";
    if (!holder.visible) return;
    const forward = Math.sqrt(1 - side * side);
    const length = (FOUL_Z - HEAD_Z) / forward;
    const shown = Math.max(2, Math.ceil(power * AIM_DOTS));
    dots.current.forEach((dot, index) => {
      if (!dot) return;
      const t = ((index + 1) / AIM_DOTS) * length;
      dot.visible = index < shown;
      dot.position.set(side * t, LANE_TOP + 0.03, FOUL_Z - forward * t);
    });
  });

  return (
    <group ref={group} visible={false}>
      {Array.from({ length: AIM_DOTS }, (_, index) => (
        <SolidBox
          key={index}
          ref={(mesh) => {
            dots.current[index] = mesh;
          }}
          args={[0.1, 0.04, 0.1]}
          color={index === AIM_DOTS - 1 ? "#ff0000" : "#ffffff"}
          castShadow={false}
        />
      ))}
    </group>
  );
}

export function Chest({ prize, open }: { prize: Prize; open: boolean }) {
  const body = useRef<Group>(null);
  const lid = useRef<Group>(null);
  const loot = useRef<Group>(null);
  const [color, trim] = CHEST_COLORS[prize.tier];
  const lines = prizeLines(prize);

  useFrame((state, delta) => {
    const box = body.current;
    const cover = lid.current;
    const prizes = loot.current;
    if (!box || !cover || !prizes) return;
    const dt = Math.min(delta, 1 / 30);
    box.position.y = damp(box.position.y, LANE_TOP, 6, dt);
    box.rotation.z = open ? damp(box.rotation.z, 0, 10, dt) : Math.sin(state.clock.elapsedTime * 9) * 0.05;
    cover.rotation.x = damp(cover.rotation.x, open ? LID_OPEN : 0, 8, dt);
    prizes.visible = open;
    prizes.position.y = damp(prizes.position.y, open ? 1.25 : 0.4, 4, dt);
  });

  return (
    <group ref={body} position={[0, 4, CHEST_Z]}>
      <SolidBox args={[1.4, 0.7, 0.9]} color={color} position={[0, 0.35, 0]} />
      <SolidBox args={[1.44, 0.12, 0.94]} color={trim} position={[0, 0.6, 0]} />
      {[-0.5, 0.5].map((x) => (
        <SolidBox key={x} args={[0.16, 0.72, 0.94]} color={trim} position={[x, 0.35, 0]} />
      ))}
      {open && (
        <SolidBox args={[1.2, 0.1, 0.7]} color="#ffdd00" position={[0, 0.72, 0]} castShadow={false} />
      )}
      <group ref={lid} position={[0, 0.7, -0.45]}>
        <SolidBox args={[1.44, 0.26, 0.94]} color={color} position={[0, 0.13, 0.47]} />
        <SolidBox args={[0.22, 0.24, 0.06]} color={trim} position={[0, 0.06, 0.96]} />
      </group>
      <group ref={loot} position={[0, 0.4, 0.7]} visible={false}>
        <Text
          color="#ff9900"
          fontSize={0.3}
          position={[0, lines.length * 0.24 + 0.16, 0]}
          anchorX="center"
          outlineWidth={0.02}
          outlineColor="#ffffff"
        >
          {prize.title}
        </Text>
        {lines.map((line, index) => (
          <Text
            key={line}
            color="#123"
            fontSize={0.19}
            position={[0, (lines.length - 1 - index) * 0.24, 0]}
            anchorX="center"
            outlineWidth={0.015}
            outlineColor="#ffffff"
          >
            {line}
          </Text>
        ))}
      </group>
    </group>
  );
}

export function BottleBowling({
  score,
  best,
  onDone,
}: {
  score: number;
  best: number;
  onDone: (prize: Prize) => void;
}) {
  const { pausedRef, playSoundEffect, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const getThree = useThree((state) => state.get);
  const ballRef = useRef<BowlBall>(restingBall());
  const pinsRef = useRef<Pin[]>(pinRack());
  const aimRef = useRef<Aim>({ active: false, side: 0, power: 0 });
  const dragStart = useRef<{ x: number; z: number } | null>(null);
  const stepRef = useRef<Step>("aim");
  const rollRef = useRef(0);
  const timer = useRef(0);
  const prizeRef = useRef<Prize | null>(null);
  const ballMesh = useRef<Mesh>(null);
  const [step, setStepState] = useState<Step>("aim");
  usePauseGate(step !== "done");
  const [roll, setRoll] = useState(0);
  const [down, setDown] = useState(0);
  const [prize, setPrize] = useState<Prize | null>(null);

  const setStep = (next: Step) => {
    stepRef.current = next;
    setStepState(next);
  };

  useEffect(() => {
    playSoundEffect("/v1/sfx/short/start.mp3", 0.6);
    showSnackbar("Bonus round! Drag back and release to bowl", 3200);
  }, [playSoundEffect, showSnackbar]);

  const bowl = () => {
    const aim = aimRef.current;
    aimRef.current = { ...aim, active: false };
    if (pausedRef.current || stepRef.current !== "aim" || aim.power < MIN_POWER) return;
    ballRef.current = throwBall(aim.side, aim.power);
    timer.current = 0;
    setStep("roll");
    playSoundEffect("/v1/sfx/short/bop.mp3", 0.6);
  };

  const finishRoll = () => {
    const count = downCount(pinsRef.current);
    setDown(count);
    if (rollRef.current === 0 && count < PIN_COUNT) {
      const gutter = ballRef.current.gutter && count === 0;
      showSnackbar(gutter ? "Gutter ball. One more roll" : `${count} down. One more roll`);
      timer.current = SWEEP_DELAY;
      setStep("sweep");
      return;
    }
    const result = prizeFor(count, rollRef.current + 1);
    prizeRef.current = result;
    setPrize(result);
    setStep("chest");
    playSoundEffect(result.tier === "gold" ? "/v1/sfx/short/cheer.mp3" : "/v1/sfx/short/goodbip.wav");
    showSnackbar(`${result.title} Tap to open the chest`, 3000);
  };

  const nextRoll = () => {
    pinsRef.current = sweepPins(pinsRef.current);
    ballRef.current = restingBall();
    rollRef.current = 1;
    setRoll(1);
    setStep("aim");
  };

  const openChest = () => {
    if (stepRef.current !== "chest") return;
    setStep("open");
    playSoundEffect("/v1/sfx/short/coinss.mp3");
  };

  const collect = () => {
    const result = prizeRef.current;
    if (stepRef.current !== "open" || !result) return;
    setStep("done");
    playSoundEffect("/v1/sfx/short/kash.mp3");
    onDone(result);
  };

  useEffect(() => {
    const raycaster = new Raycaster();
    const pointer = new Vector2();
    const hit = new Vector3();

    const groundPoint = (event: PointerEvent) => {
      const { camera, gl } = getThree();
      const rect = gl.domElement.getBoundingClientRect();
      pointer.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(pointer, camera);
      if (!raycaster.ray.intersectPlane(GROUND, hit)) return null;
      return { x: hit.x, z: hit.z };
    };

    const handleDown = (event: PointerEvent) => {
      if (!(event.target instanceof HTMLCanvasElement)) return;
      if (pausedRef.current) return;
      if (stepRef.current === "chest") {
        openChest();
        return;
      }
      if (stepRef.current !== "aim") return;
      dragStart.current = groundPoint(event);
    };

    const handleMove = (event: PointerEvent) => {
      const start = dragStart.current;
      if (!start || pausedRef.current || stepRef.current !== "aim") return;
      const now = groundPoint(event);
      if (!now) return;
      const pullX = start.x - now.x;
      const pullZ = start.z - now.z;
      const length = Math.hypot(pullX, pullZ);
      if (pullZ >= 0 || length < 0.001) {
        aimRef.current = { active: false, side: 0, power: 0 };
        return;
      }
      aimRef.current = {
        active: true,
        side: clamp((pullX / length) * AIM_TURN, -MAX_SIDE, MAX_SIDE),
        power: clamp(length / MAX_DRAG, 0, 1),
      };
    };

    const handleUp = () => {
      if (!dragStart.current) return;
      dragStart.current = null;
      bowl();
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
    // Handlers only read refs, so they are attached once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getThree]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const ball = ballRef.current;

    if (!pausedRef.current && stepRef.current === "roll") {
      const knocks = stepBowling(ball, pinsRef.current, dt);
      if (knocks > 0) playSoundEffect("/v1/sfx/short/clicky.mp3", Math.min(1, 0.3 + knocks * 0.15));
      timer.current += dt;
      if (isSettled(ball, pinsRef.current) || timer.current > ROLL_LIMIT) finishRoll();
    } else if (!pausedRef.current && stepRef.current === "sweep") {
      timer.current -= dt;
      if (timer.current <= 0) nextRoll();
    }

    const mesh = ballMesh.current;
    if (!mesh) return;
    mesh.visible = ball.z > DECK_END - 0.8;
    mesh.position.set(ball.x, (ball.gutter ? GUTTER_TOP : LANE_TOP) + BALL_R, ball.z);
    mesh.rotation.x = -ball.spin;
  });

  useLayoutEffect(() => {
    setHud(
      <div className={styles.hud}>
        <div className="game-hud">
          <div className="game-hud-score">{toScore(score)}</div>
          {best > 0 && <div className="game-hud-best">{toScore(best)}</div>}
        </div>
        <div className={styles.level}>
          Bonus
          <span className={styles.levelTag}>Bottle Bowling</span>
        </div>
        <div className={styles.bonusInfo}>
          Roll {roll + 1}/2 · {down}/{PIN_COUNT} down
        </div>
        {step === "open" && (
          <button className={styles.collect} type="button" onClick={collect}>
            Collect
          </button>
        )}
      </div>
    );
    return () => setHud(null);
  }, [best, down, roll, score, setHud, step]);

  return (
    <>
      <BowlCamera step={step} />
      <Lane />
      {Array.from({ length: PIN_COUNT }, (_, index) => (
        <PinView key={index} index={index} pinsRef={pinsRef} />
      ))}
      <SolidBox
        ref={ballMesh}
        args={[BALL, BALL, BALL]}
        color="#0099ff"
        position={[0, LANE_TOP + BALL_R, FOUL_Z]}
      />
      <AimDots aimRef={aimRef} stepRef={stepRef} />
      {prize && <Chest prize={prize} open={step === "open" || step === "done"} />}
    </>
  );
}

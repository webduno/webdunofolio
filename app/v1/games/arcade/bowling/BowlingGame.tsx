"use client";

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Plane, Raycaster, Vector2, Vector3, type Group, type Mesh, type PerspectiveCamera } from "three";
import { clamp, damp, toScore } from "@/lib/v1/math/scalar.js";
import { readGameRecord, writeGameRecord } from "@/lib/v1/storage";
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
  WALL_X,
} from "../bottle-sort/bottleBowlingLogic";
import {
  FRAMES,
  PIN_COUNT,
  downCount,
  frameTotals,
  isComplete,
  isSettled,
  nextBall,
  pinRack,
  restingBall,
  rollLabel,
  scoreFrames,
  standingCount,
  stepBowling,
  sweepPins,
  throwBall,
  type BowlBall,
  type Pin,
  type RollMark,
} from "./bowlingLogic";
import styles from "./bowling.module.css";

const GAME_ID = "bowling";
const MAX_DRAG = 3;
const MIN_POWER = 0.08;
const AIM_TURN = 0.3;
const AIM_DOTS = 14;
const ROLL_LIMIT = 6;
const SWEEP_DELAY = 1.4;
const LANE_FRONT = FOUL_Z + 1.5;
const LANE_LENGTH = LANE_FRONT - DECK_END;
const LANE_CENTER = (LANE_FRONT + DECK_END) / 2;
const PIN_COLOR = "#f5f1e8";
const PIN_STRIPE = "#cc2233";
// Classic tenpin profile (radius, height), base at y=0. LatheGeometry turns
// this silhouette into the pin body; the red neck bands are separate tori.
const PIN_PROFILE: [number, number][] = [
  [0, 0],
  [0.19, 0],
  [0.21, 0.04],
  [0.21, 0.16],
  [0.19, 0.28],
  [0.16, 0.4],
  [0.135, 0.52],
  [0.125, 0.62],
  [0.135, 0.7],
  [0.17, 0.78],
  [0.18, 0.86],
  [0.165, 0.96],
  [0.13, 1.06],
  [0.09, 1.14],
  [0.05, 1.19],
  [0.02, 1.21],
  [0, 1.22],
];
const GROUND = new Plane(new Vector3(0, 1, 0), -LANE_TOP);

type Step = "aim" | "roll" | "sweep" | "over";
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
    const position = step === "over" ? [0, 6.5, 5.5] : [0, mobile ? 4 : 3.2, FOUL_Z + (mobile ? 4 : 3.6)];
    const target = step === "over" ? [0, 0, -4] : [0, 0, -2];
    // eslint-disable-next-line react-hooks/immutability
    camera.fov += (fov - camera.fov) * 0.08;
    // eslint-disable-next-line react-hooks/immutability
    camera.position.x += (position[0] - camera.position.x) * 0.08;
    // eslint-disable-next-line react-hooks/immutability
    camera.position.y += (position[1] - camera.position.y) * 0.08;
    // eslint-disable-next-line react-hooks/immutability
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

export function PinView({ index, pinsRef }: { index: number; pinsRef: RefObject<Pin[]> }) {
  const outer = useRef<Group>(null);
  const inner = useRef<Group>(null);

  useFrame((_, delta) => {
    const body = outer.current;
    const tilt = inner.current;
    const pin = pinsRef.current[index];
    if (!body || !tilt || !pin) return;
    const dt = Math.min(delta, 1 / 30);
    body.visible = !pin.gone;
    body.position.set(pin.x, pin.z >= DECK_END && Math.abs(pin.x) <= LANE_HALF ? LANE_TOP : GUTTER_TOP, pin.z);
    body.rotation.y = pin.heading;
    tilt.rotation.x = damp(tilt.rotation.x, pin.down ? Math.PI / 2 : 0, 9, dt);
  });

  return (
    <group ref={outer}>
      <group ref={inner}>
        <mesh castShadow={false} receiveShadow>
          <latheGeometry args={[PIN_PROFILE.map(([r, y]) => new Vector2(r, y)), 24]} />
          <meshStandardMaterial color={PIN_COLOR} roughness={0.35} />
        </mesh>
        {[0.68, 0.75].map((y) => (
          <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow={false}>
            <torusGeometry args={[0.138, 0.018, 8, 24]} />
            <meshStandardMaterial color={PIN_STRIPE} roughness={0.4} />
          </mesh>
        ))}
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

export function BowlingGame() {
  const { pausedRef, playSoundEffect, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const getThree = useThree((state) => state.get);
  const ballRef = useRef<BowlBall>(restingBall());
  const pinsRef = useRef<Pin[]>(pinRack());
  const aimRef = useRef<Aim>({ active: false, side: 0, power: 0 });
  const dragStart = useRef<{ x: number; z: number } | null>(null);
  const stepRef = useRef<Step>("aim");
  const timer = useRef(0);
  const rollsRef = useRef<RollMark[][]>(Array.from({ length: FRAMES }, () => []));
  const ballMesh = useRef<Mesh>(null);
  const [step, setStepState] = useState<Step>("aim");
  usePauseGate(step !== "over");
  const [rolls, setRolls] = useState<RollMark[][]>(Array.from({ length: FRAMES }, () => []));
  const [down, setDown] = useState(0);
  const [best, setBest] = useState(0);

  const setStep = (next: Step) => {
    stepRef.current = next;
    setStepState(next);
  };

  useEffect(() => {
    const record = readGameRecord(GAME_ID);
    if (record?.best) setBest(record.best);
  }, []);

  const currentBall = () => nextBall(rollsRef.current);

  const bowl = () => {
    const aim = aimRef.current;
    aimRef.current = { ...aim, active: false };
    if (pausedRef.current || stepRef.current !== "aim" || aim.power < MIN_POWER) return;
    ballRef.current = throwBall(ballRef.current, aim.side, aim.power);
    timer.current = 0;
    setStep("roll");
    playSoundEffect("/v1/sfx/short/bop.mp3", 0.6);
  };

  const finishRoll = () => {
    const next = currentBall();
    if (!next) {
      setStep("over");
      return;
    }
    const pinsDown = Math.max(0, Math.min(next.pinsStanding, next.pinsStanding - standingCount(pinsRef.current)));

    const all = rollsRef.current.map((frameRolls) => [...frameRolls]);
    all[next.frame].push(pinsDown);
    rollsRef.current = all;
    setRolls(all);
    setDown(downCount(pinsRef.current));

    if (isComplete(all)) {
      const finalScore = scoreFrames(all);
      const record = readGameRecord(GAME_ID);
      const nextBest = Math.max(record?.best || 0, finalScore);
      writeGameRecord(GAME_ID, { best: nextBest, progress: finalScore });
      setBest(nextBest);
      setStep("over");
      playSoundEffect(finalScore >= 150 ? "/v1/sfx/short/cheer.mp3" : "/v1/sfx/short/goodbip.wav");
      showSnackbar(`Game over — ${finalScore}`, 3000);
      return;
    }

    const following = nextBall(all);
    if (!following) {
      setStep("over");
      return;
    }

    if (next.frame < 9 && next.ball === 0 && pinsDown === 10) {
      showSnackbar("Strike!");
    } else if (next.frame < 9 && next.ball === 1 && next.pinsStanding - pinsDown === 0) {
      showSnackbar("Spare!");
    } else if (pinsDown === 0) {
      showSnackbar(ballRef.current.gutter ? "Gutter ball" : "No pins");
    } else {
      showSnackbar(`${pinsDown} down`);
    }

    timer.current = SWEEP_DELAY;
    setStep("sweep");
  };

  const nextRoll = () => {
    const next = nextBall(rollsRef.current);
    if (!next) {
      setStep("over");
      return;
    }
    if (next.freshRack) {
      pinsRef.current = pinRack();
    } else {
      pinsRef.current = sweepPins(pinsRef.current);
    }
    ballRef.current = restingBall();
    setDown(downCount(pinsRef.current));
    setStep("aim");
  };

  const restart = () => {
    rollsRef.current = Array.from({ length: FRAMES }, () => []);
    setRolls(rollsRef.current);
    pinsRef.current = pinRack();
    ballRef.current = restingBall();
    aimRef.current = { active: false, side: 0, power: 0 };
    setDown(0);
    setStep("aim");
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
      if (pausedRef.current || stepRef.current !== "aim") return;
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

  const totals = frameTotals(rolls);
  const liveScore = scoreFrames(rolls);
  const next = currentBall();
  const finalScore = step === "over" ? liveScore : 0;

  useLayoutEffect(() => {
    setHud(
      <div className={styles.hud}>
        <div className="game-hud">
          <div className="game-hud-score">{toScore(liveScore)}</div>
          {best > 0 && <div className="game-hud-best">{toScore(best)}</div>}
        </div>
        <div className={styles.frame}>
          {step === "over" ? "Game over" : next ? `Frame ${next.frame + 1}` : "Game over"}
          <span className={styles.frameTag}>Bowling</span>
        </div>
        <div className={styles.info}>
          {step === "over"
            ? `Final ${liveScore}`
            : next
              ? `Ball ${next.ball + 1} · ${next.pinsStanding} standing · ${down}/${PIN_COUNT} down`
              : ""}
        </div>
        <div className={styles.scoreboard}>
          {Array.from({ length: 2 }, (_, row) => (
            <div key={row} className={styles.scoreRow}>
              {Array.from({ length: 5 }, (_, col) => {
                const frameIndex = row * 5 + col;
                const frameRolls = rolls[frameIndex] ?? [];
                const active = next?.frame === frameIndex && step !== "over";
                return (
                  <div
                    key={frameIndex}
                    className={`${styles.scoreCell} ${active ? styles.scoreCellActive : ""}`}
                  >
                    <div className={styles.scoreMarks}>
                      {frameIndex < 9
                        ? `${rollLabel(frameIndex, 0, frameRolls)}${rollLabel(frameIndex, 1, frameRolls)}`
                        : `${rollLabel(frameIndex, 0, frameRolls)}${rollLabel(frameIndex, 1, frameRolls)}${rollLabel(frameIndex, 2, frameRolls)}`}
                    </div>
                    <div className={styles.scoreTotal}>{totals[frameIndex] ?? ""}</div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        {step === "over" && (
          <div className={styles.gameOver}>
            <p className={styles.gameOverTitle}>Game over</p>
            <p className={styles.gameOverCopy}>Final score</p>
            <p className={styles.gameOverScore}>{toScore(finalScore)}</p>
            {best > 0 && <p className={styles.gameOverBest}>{toScore(best)}</p>}
            <button className={styles.restart} type="button" onClick={restart}>
              Play again
            </button>
          </div>
        )}
      </div>
    );
    return () => setHud(null);
  }, [best, down, liveScore, next, rolls, step, totals]);

  return (
    <>
      <BowlCamera step={step} />
      <Lane />
      {Array.from({ length: PIN_COUNT }, (_, index) => (
        <PinView key={index} index={index} pinsRef={pinsRef} />
      ))}
      <mesh ref={ballMesh} position={[0, LANE_TOP + BALL_R, FOUL_Z]} castShadow>
        <sphereGeometry args={[BALL_R, 32, 24]} />
        <meshStandardMaterial color="#4a3aff" roughness={0.25} />
      </mesh>
      <AimDots aimRef={aimRef} stepRef={stepRef} />
    </>
  );
}

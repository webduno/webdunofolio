"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Line, Text } from "@react-three/drei";
import { Vector3, type Group, type PerspectiveCamera } from "three";
import { clamp, damp, keepBest, toScore } from "@/lib/v1/math/scalar.js";
import { readGameRecord, writeGameRecord } from "@/lib/v1/storage";
import { unlockAchievements } from "@/lib/v1/achievements";
import { GameHud } from "@/components/v1/GameHud";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore, usePauseGate } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import {
  CAST_MAX,
  CAST_MIN,
  ZONE_LABELS,
  fishById,
  fishForZone,
  pickZoneSpot,
  randomBiteDelay,
  randomNibbleGap,
  startFight,
  stepFight,
  zoneForPower,
  type Fight,
  type Fish,
} from "./fishingEconomy";
import { Angler, Bobber, CaughtCard, Dock, FishShape, Pond, WATER_Y } from "./FishingActors";
import styles from "./fishing.module.css";

const GAME_ID = "fishing";
const SFX = {
  start: "/v1/sfx/short/start.mp3",
  splash: "/v1/sfx/short/bop.mp3",
  bite: "/v1/sfx/short/passbip.mp3",
  hook: "/v1/sfx/short/kash.mp3",
  land: "/v1/sfx/short/coinss.mp3",
  snap: "/v1/sfx/short/errorbip.mp3",
  cheer: "/v1/sfx/short/cheer.mp3",
  bad: "/v1/sfx/short/badbip.wav",
  click: "/v1/sfx/short/clicky.mp3",
};
const POWER_SWEEP = 1.5;
const POWER_MIN = 0.12;
const CAST_TIME = 0.55;
const CATCH_HOLD = 2.2;
const NIBBLE_WINDOW = 0.55;
// Early returns keep the wait screen from firing actions in the wrong phase.
type Phase = "start" | "idle" | "charging" | "casting" | "waiting" | "nibble" | "fight" | "caught" | "over";
type BobberState = { x: number; z: number; visible: boolean };
type FightView = { tension: number; distance: number; surging: boolean; fish: Fish };

const EMPTY_BOBBER: BobberState = { x: 0, z: -CAST_MIN, visible: false };

function PondCamera({ phase }: { phase: Phase }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const look = useRef(new Vector3(0, 1, -3));
  const isMobile = () => window.matchMedia("(max-width: 768px)").matches;

  // R3F cameras are updated in place inside useFrame.
  // eslint-disable-next-line react-hooks/immutability
  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const mobile = isMobile();
    const views: Record<Phase, { position: [number, number, number]; look: [number, number, number]; fov: number }> = {
      start: mobile
        ? { position: [5.5, 4.5, 8.5], look: [0, 1, -2], fov: 60 }
        : { position: [4, 3.2, 7], look: [0, 1, -2], fov: 50 },
      idle: mobile
        ? { position: [0, 6.5, 9], look: [0, 1, -1], fov: 58 }
        : { position: [0, 5, 8], look: [0, 1, -1], fov: 50 },
      charging: mobile
        ? { position: [1.5, 3.4, 6.5], look: [0, 1.4, 1], fov: 58 }
        : { position: [1.2, 2.8, 6], look: [0, 1.4, 1], fov: 50 },
      casting: mobile
        ? { position: [0, 6.5, 9], look: [0, 1, -1], fov: 58 }
        : { position: [0, 5, 8], look: [0, 1, -1], fov: 50 },
      waiting: mobile
        ? { position: [0, 6.5, 9], look: [0, 1, -2], fov: 58 }
        : { position: [0, 5, 8], look: [0, 1, -2], fov: 50 },
      nibble: mobile
        ? { position: [0, 6.5, 9], look: [0, 1, -2], fov: 58 }
        : { position: [0, 5, 8], look: [0, 1, -2], fov: 50 },
      fight: mobile
        ? { position: [0, 6.5, 9], look: [0, 1, -2], fov: 58 }
        : { position: [0, 5, 8], look: [0, 1, -2], fov: 50 },
      caught: mobile
        ? { position: [3, 3.5, 7], look: [0, 1.6, 0], fov: 56 }
        : { position: [2.5, 3, 6], look: [0, 1.6, 0], fov: 50 },
      over: mobile
        ? { position: [5, 6, 8], look: [0, 1, -1], fov: 60 }
        : { position: [4, 5, 7], look: [0, 1, -1], fov: 50 },
    };
    const view = views[phase];
    // eslint-disable-next-line react-hooks/immutability
    camera.fov = damp(camera.fov, view.fov, 4, dt);
    // eslint-disable-next-line react-hooks/immutability
    camera.position.x = damp(camera.position.x, view.position[0], 4, dt);
    // eslint-disable-next-line react-hooks/immutability
    camera.position.y = damp(camera.position.y, view.position[1], 4, dt);
    // eslint-disable-next-line react-hooks/immutability
    camera.position.z = damp(camera.position.z, view.position[2], 4, dt);
    look.current.x = damp(look.current.x, view.look[0], 4, dt);
    look.current.y = damp(look.current.y, view.look[1], 4, dt);
    look.current.z = damp(look.current.z, view.look[2], 4, dt);
    camera.lookAt(look.current);
    camera.updateProjectionMatrix();
  });

  return null;
}

export function FishingGame() {
  const { pausedRef, playSoundEffect, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const phaseRef = useRef<Phase>("start");
  const powerRef = useRef(0);
  const powerDirRef = useRef(1);
  const castTimer = useRef(0);
  const castFrom = useRef({ x: 0, z: 4.2 });
  const castTo = useRef({ x: 0, z: -CAST_MIN });
  const biteTimer = useRef(0);
  const nibbleTimer = useRef(0);
  const hookedFish = useRef<Fish | null>(null);
  const fight = useRef<Fight | null>(null);
  const bobber = useRef<BobberState>(EMPTY_BOBBER);
  const catchTimer = useRef(0);
  const caughtFish = useRef<Fish | null>(null);
  const reelingRef = useRef(false);
  const holdingPointer = useRef(false);
  const holdingKey = useRef(false);
  const scoreRef = useRef(0);
  const caughtCountRef = useRef(0);
  const anglerRef = useRef<Group>(null);
  const bobberRef = useRef<Group>(null);
  const fishRef = useRef<Group>(null);
  const [phase, setPhase] = useState<Phase>("start");
  usePauseGate(phase !== "start" && phase !== "over");
  const [power, setPower] = useState(0);
  const [fightView, setFightView] = useState<FightView | null>(null);
  const [score, setScore] = useState(0);
  const [caughtCount, setCaughtCount] = useState(0);
  const [best, setBest] = useState(0);
  const [lastFish, setLastFish] = useState<Fish | null>(null);
  const [lastPoints, setLastPoints] = useState(0);
  const [bobberVisible, setBobberVisible] = useState(false);

  const goTo = (next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  };

  const setBobber = (next: BobberState) => {
    bobber.current = next;
    setBobberVisible(next.visible);
  };

  const syncReeling = () => {
    reelingRef.current = holdingPointer.current || holdingKey.current;
  };

  const startGame = () => {
    scoreRef.current = 0;
    caughtCountRef.current = 0;
    powerRef.current = 0;
    powerDirRef.current = 1;
    hookedFish.current = null;
    fight.current = null;
    caughtFish.current = null;
    setFightView(null);
    setLastFish(null);
    setScore(0);
    setCaughtCount(0);
    setBobber(EMPTY_BOBBER);
    goTo("idle");
    playSoundEffect(SFX.start, 0.5);
    showSnackbar("Hold Cast, release to throw", 2600);
  };

  const handleStart = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    if (phaseRef.current !== "start" && phaseRef.current !== "over") {
      playSoundEffect(SFX.bad);
      showSnackbar("Game is already in progress!");
      return;
    }
    startGame();
  };

  const beginCharge = () => {
    if (pausedRef.current || phaseRef.current !== "idle") return;
    powerRef.current = 0;
    powerDirRef.current = 1;
    goTo("charging");
    playSoundEffect(SFX.click, 0.4);
  };

  const releaseCast = () => {
    if (pausedRef.current || phaseRef.current !== "charging") return;
    const locked = clamp(powerRef.current, POWER_MIN, 1);
    const zone = zoneForPower(locked);
    const spot = pickZoneSpot(zone);
    castFrom.current = { x: 0.2, z: 4.2 };
    castTo.current = { x: spot.x, z: -spot.distance };
    castTimer.current = 0;
    goTo("casting");
    playSoundEffect(SFX.bite, 0.5);
  };

  const landCast = () => {
    const zone = zoneForPower(clamp(powerRef.current, POWER_MIN, 1));
    // Trophy shelf: a full-power cast that reaches the far (Deep Pool) zone.
    if (zone >= 2 && powerRef.current >= 1) unlockAchievements(["fi-far-cast"]);
    hookedFish.current = fishForZone(zone);
    setBobber({ x: castTo.current.x, z: castTo.current.z, visible: true });
    biteTimer.current = randomBiteDelay();
    goTo("waiting");
    playSoundEffect(SFX.splash, 0.5);
    showSnackbar(`Landed in the ${ZONE_LABELS[zone]}. Wait for a bite…`, 2400);
  };

  const startNibble = () => {
    nibbleTimer.current = NIBBLE_WINDOW;
    goTo("nibble");
    playSoundEffect(SFX.bite, 0.5);
  };

  const setHook = (success: boolean) => {
    const fish = hookedFish.current;
    if (!success || !fish) {
      hookedFish.current = null;
      setBobber(EMPTY_BOBBER);
      goTo("idle");
      playSoundEffect(SFX.snap, 0.5);
      showSnackbar(success ? "It slipped away" : "Too soon! Fish scared off", 2200);
      return;
    }
    fight.current = startFight(fish);
    setFightView({ tension: fight.current.tension, distance: fight.current.distance, surging: false, fish });
    goTo("fight");
    playSoundEffect(SFX.hook, 0.6);
    showSnackbar(`${fish.name} on the line! Hold to reel, ease off in surges`, 2800);
  };

  const finishFight = (result: "landed" | "snapped") => {
    const active = fight.current;
    const fish = active?.fish ?? hookedFish.current;
    fight.current = null;
    hookedFish.current = null;
    if (result === "snapped" || !fish) {
      setFightView(null);
      setBobber(EMPTY_BOBBER);
      goTo("idle");
      playSoundEffect(SFX.snap, 0.6);
      showSnackbar(fish ? `Line snapped! The ${fish.name} got away` : "Line snapped!", 2400);
      return;
    }
    const points = Math.round(fish.points * (1 + Math.max(0, 1 - active!.tension) * 0.25));
    scoreRef.current += points;
    caughtCountRef.current += 1;
    // Trophy shelf: first catch, a 10-fish run, and the rare Golden Koi.
    if (caughtCountRef.current === 1) unlockAchievements(["fi-first-catch", "site-first-step"]);
    if (caughtCountRef.current >= 10) unlockAchievements(["fi-ten-caught"]);
    if (fish.id === "golden") unlockAchievements(["fi-golden-koi"]);
    setScore(scoreRef.current);
    setCaughtCount(caughtCountRef.current);
    setLastFish(fish);
    setLastPoints(points);
    caughtFish.current = fish;
    catchTimer.current = CATCH_HOLD;
    goTo("caught");
    playSoundEffect(SFX.land, 0.7);
    if (fish.id === "golden") playSoundEffect(SFX.cheer, 0.7);
    setFightView(null);
    setBobber(EMPTY_BOBBER);
    showSnackbar(`Caught ${fish.name} +${points}`, 2600);
  };

  const endRun = () => {
    const nextBest = keepBest(readGameRecord(GAME_ID)?.best || 0, scoreRef.current);
    writeGameRecord(GAME_ID, { best: nextBest, progress: caughtCountRef.current, save: null });
    setBest(nextBest);
    setBobber(EMPTY_BOBBER);
    goTo("over");
    playSoundEffect(SFX.cheer, 0.6);
  };

  const pressAction = () => {
    if (pausedRef.current) return;
    const current = phaseRef.current;
    if (current === "idle") beginCharge();
    else if (current === "nibble") setHook(true);
    else if (current === "waiting") {
      setHook(false);
    }
  };

  const releaseAction = () => {
    if (pausedRef.current) return;
    const current = phaseRef.current;
    if (current === "charging") releaseCast();
  };

  useEffect(() => {
    const record = readGameRecord(GAME_ID);
    if (record?.best) setBest(record.best);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (event.code === "Space" || event.code === "Enter") {
        event.preventDefault();
        holdingKey.current = true;
        syncReeling();
        pressAction();
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space" || event.code === "Enter") {
        holdingKey.current = false;
        syncReeling();
        releaseAction();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
    // pressAction/releaseAction read refs only, so one listener is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const current = phaseRef.current;

    if (!pausedRef.current && current === "charging") {
      powerRef.current += powerDirRef.current * POWER_SWEEP * dt;
      if (powerRef.current >= 1) {
        powerRef.current = 1;
        powerDirRef.current = -1;
      }
      if (powerRef.current <= 0) {
        powerRef.current = 0;
        powerDirRef.current = 1;
      }
      setPower(powerRef.current);
    }

    if (!pausedRef.current && current === "casting") {
      castTimer.current += dt;
      const t = clamp(castTimer.current / CAST_TIME, 0, 1);
      const x = castFrom.current.x + (castTo.current.x - castFrom.current.x) * t;
      const z = castFrom.current.z + (castTo.current.z - castFrom.current.z) * t;
      const y = WATER_Y + Math.sin(t * Math.PI) * 1.4;
      setBobber({ x, z, visible: true });
      if (t >= 1) landCast();
    }

    if (!pausedRef.current && current === "waiting") {
      biteTimer.current -= dt;
      if (biteTimer.current <= 0) startNibble();
    }

    if (!pausedRef.current && current === "nibble") {
      nibbleTimer.current -= dt;
      if (nibbleTimer.current <= 0) {
        // Missed the window: fish nibbles again after a pause.
        biteTimer.current = randomNibbleGap();
        goTo("waiting");
      }
    }

    if (!pausedRef.current && current === "fight") {
      const active = fight.current;
      if (!active) return;
      const result = stepFight(active, reelingRef.current, dt);
      setFightView({
        tension: active.tension,
        distance: active.distance,
        surging: active.surging,
        fish: active.fish,
      });
      const fishGroup = fishRef.current;
      if (fishGroup) {
        const spot = bobber.current;
        fishGroup.position.set(spot.x, WATER_Y - 0.18, spot.z);
        fishGroup.rotation.y = active.surging ? Math.sin(active.phase * 3) * 0.7 : 0;
      }
      if (result) finishFight(result);
    }

    if (!pausedRef.current && current === "caught") {
      catchTimer.current -= dt;
      if (catchTimer.current <= 0) {
        caughtFish.current = null;
        goTo("idle");
      }
    }

    const angler = anglerRef.current;
    if (angler) {
      const t = performance.now() / 1000;
      const sway = current === "fight" ? Math.sin(t * 9) * 0.08 : Math.sin(t * 1.6) * 0.03;
      angler.position.y = WATER_Y + 0.3 + Math.sin(t * 2) * 0.015;
      angler.rotation.y = Math.PI + sway;
      angler.rotation.x = current === "fight" ? 0.12 : 0;
    }

    const bob = bobberRef.current;
    if (bob && bobber.current.visible) {
      const t = performance.now() / 1000;
      const dip = current === "nibble" ? -0.14 : current === "fight" ? -0.08 : 0;
      bob.position.set(
        bobber.current.x,
        WATER_Y + Math.sin(t * 2.4) * 0.04 + dip,
        bobber.current.z,
      );
    }
  });

  useLayoutEffect(() => {
    if (phase === "over") {
      setHud(
        <div
          className={styles.gameOver}
          style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}
        >
          <p className={styles.gameOverTitle}>Day's catch</p>
          <p className={styles.gameOverCopy}>
            {caughtCount} {caughtCount === 1 ? "fish" : "fish"} landed
          </p>
          <p className={styles.gameOverScore}>{toScore(score)}</p>
          {best > 0 && <p className={styles.gameOverBest}>{toScore(best)}</p>}
          <button className={styles.restart} type="button" onClick={startGame}>
            Restart
          </button>
        </div>
      );
      return () => setHud(null);
    }

    if (phase === "start") return;

    const zone = zoneForPower(clamp(power, POWER_MIN, 1));
    const tip =
      phase === "idle"
        ? "Hold Cast, release to throw. Further casts reach bigger fish."
        : phase === "charging"
          ? `Release in the ${ZONE_LABELS[zone]} zone.`
          : phase === "waiting"
            ? "Watch the bobber…"
            : phase === "nibble"
              ? "It bit! Press Set Hook now!"
              : phase === "fight" && fightView
                ? fightView.surging
                  ? "It's surging — let off the reel!"
                  : "Hold to reel it in."
                : phase === "caught"
                  ? "Nice catch. Cast again when ready."
                  : "";

    setHud(
      <div className={styles.hud}>
        <div className="game-hud">
          <div className="game-hud-score">{toScore(score)}</div>
          {best > 0 && <div className="game-hud-best">{toScore(best)}</div>}
        </div>
        <div className={styles.info}>
          Caught {caughtCount} · {phase === "fight" && fightView ? fightView.fish.name : "Fishing"}
        </div>
        {tip ? <div className={styles.tip}>{tip}</div> : null}
        {(phase === "charging" || phase === "fight") && (
          <div className={styles.meterWrap}>
            {phase === "charging" ? (
              <>
                <div className={styles.meterLabel}>Cast power</div>
                <div className={styles.meter}>
                  <div className={`${styles.zoneBand} ${styles.zoneBand1}`} style={{ left: "0%", width: "33.3%" }} />
                  <div className={`${styles.zoneBand} ${styles.zoneBand2}`} style={{ left: "33.3%", width: "33.3%" }} />
                  <div className={`${styles.zoneBand} ${styles.zoneBand3}`} style={{ left: "66.6%", width: "33.4%" }} />
                  <div className={styles.meterFill} style={{ width: `${Math.round(power * 100)}%` }} />
                </div>
                <div className={styles.zoneText}>
                  {ZONE_LABELS.map((label) => (
                    <span key={label}>{label}</span>
                  ))}
                </div>
              </>
            ) : fightView ? (
              <>
                <div className={styles.meterLabel}>
                  {fightView.surging ? "Surging! Ease off!" : `${fightView.fish.name} — ${Math.max(0, Math.round(fightView.distance))}m to go`}
                </div>
                <div className={styles.meter}>
                  <div
                    className={styles.tensionFill}
                    style={{
                      width: `${Math.round(clamp(fightView.tension, 0, 1) * 100)}%`,
                      background: fightView.tension > 0.75 ? "#ff5252" : fightView.surging ? "#ff9900" : "#7dce82",
                    }}
                  />
                </div>
              </>
            ) : null}
          </div>
        )}
        <div className={styles.actions} onMouseDown={(event) => event.preventDefault()}>
          {phase === "idle" && (
            <button
              className={styles.action}
              type="button"
              onMouseDown={() => {
                holdingPointer.current = true;
                syncReeling();
                pressAction();
              }}
              onMouseUp={() => {
                holdingPointer.current = false;
                syncReeling();
                releaseAction();
              }}
              onMouseLeave={() => {
                holdingPointer.current = false;
                syncReeling();
                releaseAction();
              }}
              onTouchStart={(event) => {
                event.preventDefault();
                holdingPointer.current = true;
                syncReeling();
                pressAction();
              }}
              onTouchEnd={(event) => {
                event.preventDefault();
                holdingPointer.current = false;
                syncReeling();
                releaseAction();
              }}
            >
              Hold to Cast
            </button>
          )}
          {phase === "charging" && (
            <button
              className={styles.action}
              type="button"
              onMouseUp={() => {
                holdingPointer.current = false;
                syncReeling();
                releaseAction();
              }}
              onTouchEnd={(event) => {
                event.preventDefault();
                holdingPointer.current = false;
                syncReeling();
                releaseAction();
              }}
            >
              Release to Throw
            </button>
          )}
          {phase === "nibble" && (
            <button className={`${styles.action} ${styles.actionWarn}`} type="button" onClick={() => setHook(true)}>
              Set Hook!
            </button>
          )}
          {phase === "waiting" && (
            <button className={styles.action} type="button" onClick={() => setHook(false)}>
              Reel In
            </button>
          )}
          {phase === "fight" && (
            <button
              className={styles.action}
              type="button"
              onMouseDown={() => {
                holdingPointer.current = true;
                syncReeling();
              }}
              onMouseUp={() => {
                holdingPointer.current = false;
                syncReeling();
              }}
              onMouseLeave={() => {
                holdingPointer.current = false;
                syncReeling();
              }}
              onTouchStart={(event) => {
                event.preventDefault();
                holdingPointer.current = true;
                syncReeling();
              }}
              onTouchEnd={(event) => {
                event.preventDefault();
                holdingPointer.current = false;
                syncReeling();
              }}
            >
              Hold to Reel
            </button>
          )}
          {(phase === "idle" || phase === "caught") && (
            <button className={styles.action} type="button" onClick={endRun}>
              End Day
            </button>
          )}
        </div>
      </div>
    );
    return () => setHud(null);
  }, [best, caughtCount, fightView, phase, power, score, setHud]);

  const fightFish = phase === "fight" && fightView ? fightView.fish : null;
  const linePoints =
    bobber.current.visible && (phase === "waiting" || phase === "nibble" || phase === "fight")
      ? [
          [0.32, WATER_Y + 1.65, 4.35],
          [bobber.current.x, WATER_Y + 0.25, bobber.current.z],
        ].map((point) => new Vector3(point[0], point[1], point[2]))
      : [];

  return (
    <>
      {phase === "start" ? <GameHud score={0} best={best} playing={false} prompt="Fish" /> : null}
      <PondCamera phase={phase} />
      <Pond />
      <Dock />
      <Angler ref={anglerRef} facing={Math.PI} />
      {bobberVisible && (
        // The ref group is positioned every frame in useFrame, so the Bobber
        // itself stays at the origin — passing x/z here would double the offset.
        <group ref={bobberRef}>
          <Bobber x={0} z={0} y={0} />
        </group>
      )}
      {linePoints.length === 2 && <Line points={linePoints} color="#123" lineWidth={1} />}
      {fightFish && (
        <group ref={fishRef}>
          <FishShape fish={fightFish} size={1.25} />
        </group>
      )}
      {phase === "caught" && lastFish && <CaughtCard fish={lastFish} points={lastPoints} />}
      {phase === "start" && (
        <>
          <SolidBox
            args={[1.4, 0.28, 0.7]}
            color="#0099ff"
            position={[0, 1.6, 3.2]}
            onClick={handleStart}
          />
          <Text
            color="#123"
            fontSize={0.24}
            position={[0, 2.15, 3.2]}
            rotation={[0, 0, 0]}
            anchorX="center"
            onClick={handleStart}
          >
            Click the BLUE Button to Play
          </Text>
          <Text
            color="#123"
            fontSize={0.2}
            maxWidth={4.6}
            textAlign="center"
            position={[0, 2.9, -3]}
            rotation={[-0.25, 0, 0]}
            anchorX="center"
            anchorY="middle"
          >
            {"Cast far for bigger fish.\nWait for the bobber, set the hook,\nthen reel without snapping the line."}
          </Text>
        </>
      )}
    </>
  );
}

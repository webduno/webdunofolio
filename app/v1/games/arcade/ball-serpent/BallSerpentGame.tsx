"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { Plane, Raycaster, Vector2, Vector3, type Group, type Mesh, type PerspectiveCamera } from "three";
import { clamp, keepBest, pick, toScore } from "@/lib/v1/math/scalar.js";
import { readGameRecord, writeGameRecord } from "@/lib/v1/storage";
import type { OrbitControls as OrbitControlsImpl } from "three/examples/jsm/controls/OrbitControls.js";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore, usePauseGate } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import {
  BALL_COLORS,
  BALL_R,
  BOARD_HALF,
  SHOOTER_POS,
  SPACING,
  TOTAL_NAMED_LEVELS,
  buildSpiralPath,
  chainBallAt,
  insertBall,
  levelConfig,
  makeChain,
  pathLength,
  pointAt,
  resolveMatches,
  tangentAt,
  type BallColor,
  type ChainBall,
} from "./ballSerpentLogic";
import styles from "./ball-serpent.module.css";

const GAME_ID = "ball-serpent";
const PLANE = new Plane(new Vector3(0, 1, 0), -0.3);
const PROJECTILE_SPEED = 13;
const PROJECTILE_LIFE = 2.2;
const GAP_CLOSE_SPEED = 7;
const AIM_CLICK_SLOP = 8;
const DANGER_DIST = 1.6;
const MAX_BALLS = 90;
const AIM_DOTS = 16;

type Shot = { id: number; x: number; z: number; vx: number; vz: number; color: BallColor; life: number };
type PopFx = { id: number; x: number; z: number; color: BallColor; life: number };
type Phase = "start" | "play" | "over" | "won";

function BallMesh({ color, radius = BALL_R, opacity = 1 }: { color: BallColor; radius?: number; opacity?: number }) {
  return (
    <mesh castShadow receiveShadow>
      <sphereGeometry args={[radius, 20, 16]} />
      <meshStandardMaterial color={BALL_COLORS[color]} roughness={0.35} metalness={0.05} transparent={opacity < 1} opacity={opacity} />
    </mesh>
  );
}

function SerpentCamera({ phase }: { phase: Phase }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const controls = useThree((state) => state.controls) as OrbitControlsImpl | null;
  const aspect = useThree((state) => state.size.width / state.size.height);
  const look = useRef<Vector3 | null>(null);
  const framed = useRef(false);

  // R3F cameras are updated in place inside useFrame.
  // eslint-disable-next-line react-hooks/immutability
  useFrame(() => {
    if (!look.current) look.current = new Vector3(0, 0, 0.4);
    const mobile = aspect < 0.9;
    const fov = mobile ? 64 : 50;
    const dist = mobile ? 13.5 : 11.5;
    const position: [number, number, number] = phase === "start" ? [0, dist * 0.88, dist * 0.59] : [0, dist * 0.82, dist * 0.62];
    const target: [number, number, number] = [0, 0, 0.4];
    // eslint-disable-next-line react-hooks/immutability
    camera.fov += (fov - camera.fov) * 0.08;
    if (phase !== "start" && framed.current) {
      camera.updateProjectionMatrix();
      return;
    }
    // eslint-disable-next-line react-hooks/immutability
    camera.position.x += (position[0] - camera.position.x) * 0.08;
    camera.position.y += (position[1] - camera.position.y) * 0.08;
    camera.position.z += (position[2] - camera.position.z) * 0.08;
    look.current.x += (target[0] - look.current.x) * 0.08;
    look.current.y += (target[1] - look.current.y) * 0.08;
    look.current.z += (target[2] - look.current.z) * 0.08;
    camera.lookAt(look.current);
    camera.updateProjectionMatrix();
    if (controls) {
      controls.target.copy(look.current);
      controls.update();
    }
    if (phase !== "start") {
      const dx = position[0] - camera.position.x;
      const dy = position[1] - camera.position.y;
      const dz = position[2] - camera.position.z;
      if (Math.hypot(dx, dy, dz) <= 0.12) framed.current = true;
    } else {
      framed.current = false;
    }
  });

  return null;
}

export function BallSerpentGame() {
  const { pausedRef, playSoundEffect, setOrbitLocked, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const getThree = useThree((state) => state.get);
  const path = useMemo(() => buildSpiralPath(), []);
  const cum = useMemo(() => pathLength(path), [path]);
  const pathTotal = cum[cum.length - 1];

  const chainRef = useRef<ChainBall[]>([]);
  const shotsRef = useRef<Shot[]>([]);
  const popsRef = useRef<PopFx[]>([]);
  const aimRef = useRef<{ x: number; z: number }>({ x: SHOOTER_POS[0], z: SHOOTER_POS[1] - 4 });
  const angleRef = useRef(-Math.PI / 2);
  const currentRef = useRef<BallColor>(0);
  const nextRef = useRef<BallColor>(0);
  const scoreRef = useRef(0);
  const levelRef = useRef(1);
  const speedRef = useRef(0.6);
  const colorCountRef = useRef(3);
  const phaseRef = useRef<Phase>("start");
  const stallRef = useRef(false);
  const recoilRef = useRef(0);
  const shotId = useRef(1);
  const popId = useRef(1);
  const shooterGroup = useRef<Group>(null);
  const aimDots = useRef<(Mesh | null)[]>([]);
  const aimGroup = useRef<Group>(null);
  const dangerRef = useRef<Mesh>(null);

  const [phase, setPhaseState] = useState<Phase>("start");
  usePauseGate(phase === "play");
  useEffect(() => {
    setOrbitLocked(phase === "play");
    return () => setOrbitLocked(false);
  }, [phase, setOrbitLocked]);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [level, setLevel] = useState(1);
  const [currentColor, setCurrentColor] = useState<BallColor>(0);
  const [nextColor, setNextColor] = useState<BallColor>(0);
  const [chainView, setChainView] = useState<ChainBall[]>([]);
  const [shotsView, setShotsView] = useState<Shot[]>([]);
  const [popsView, setPopsView] = useState<PopFx[]>([]);
  const [cleared, setCleared] = useState(0);

  const setPhase = (next: Phase) => {
    phaseRef.current = next;
    setPhaseState(next);
  };

  const randomShooterColor = (): BallColor => {
    const colors = Array.from({ length: colorCountRef.current }, (_, i) => i as BallColor);
    // Bias toward colors currently in the chain so shots stay useful.
    const inChain = [...new Set(chainRef.current.map((b) => b.color))];
    const pool = inChain.length ? inChain : colors;
    return pick(pool) as BallColor;
  };

  const dealLevel = (lvl: number) => {
    const cfg = levelConfig(lvl);
    levelRef.current = lvl;
    colorCountRef.current = cfg.colorCount;
    speedRef.current = cfg.speed;
    chainRef.current = makeChain(cfg.total, cfg.colorCount);
    shotsRef.current = [];
    popsRef.current = [];
    stallRef.current = false;
    setLevel(lvl);
    setCleared(0);
    currentRef.current = randomShooterColor();
    nextRef.current = randomShooterColor();
    setCurrentColor(currentRef.current);
    setNextColor(nextRef.current);
    syncChain();
    setShotsView([]);
    setPopsView([]);
  };

  const syncChain = () => setChainView(chainRef.current.map((b) => ({ ...b })));

  const startGame = () => {
    scoreRef.current = 0;
    setScore(0);
    dealLevel(1);
    setPhase("play");
    playSoundEffect("/v1/sfx/short/start.mp3", 0.7);
    showSnackbar("Aim, click to shoot. Drag to rotate, scroll to zoom. Match 3+!");
  };

  const endGame = (won: boolean) => {
    const finalScore = toScore(scoreRef.current);
    const nextBest = keepBest(readGameRecord(GAME_ID)?.best || 0, finalScore);
    writeGameRecord(GAME_ID, { best: nextBest, progress: Math.max(readGameRecord(GAME_ID)?.progress || 0, levelRef.current) });
    setBest(nextBest);
    setPhase(won ? "won" : "over");
    playSoundEffect(won ? "/v1/sfx/short/cheer.mp3" : "/v1/sfx/short/badbip.wav");
    if (won && levelRef.current >= TOTAL_NAMED_LEVELS) {
      showSnackbar(`All ${TOTAL_NAMED_LEVELS} levels cleared! Final Coil mastered`, 2600);
    } else if (won) {
      showSnackbar(`Level ${levelRef.current} (${levelConfig(levelRef.current).name}) clear!`, 2200);
    } else {
      showSnackbar("The serpent reached the pit!");
    }
  };

  const stopGame = () => {
    if (phaseRef.current !== "play" || pausedRef.current) return;
    endGame(false);
  };

  const handleStart = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    if (phaseRef.current === "play") {
      playSoundEffect("/v1/sfx/short/badbip.wav");
      showSnackbar("Game is already in progress!");
      return;
    }
    startGame();
  };

  useEffect(() => {
    const record = readGameRecord(GAME_ID);
    if (record?.best) setBest(record.best);
    const cfg = levelConfig(1);
    colorCountRef.current = cfg.colorCount;
    chainRef.current = makeChain(cfg.total, cfg.colorCount);
    currentRef.current = randomShooterColor();
    nextRef.current = randomShooterColor();
    setCurrentColor(currentRef.current);
    setNextColor(nextRef.current);
    syncChain();
    // Preview only; loop runs in useFrame once playing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pointer aim + fire (canvas only, so HUD buttons stay clickable).
  useEffect(() => {
    const raycaster = new Raycaster();
    const pointer = new Vector2();
    const hit = new Vector3();

    const groundPoint = (event: PointerEvent) => {
      if (!(event.target instanceof HTMLCanvasElement)) return null;
      const { camera, gl } = getThree();
      const rect = gl.domElement.getBoundingClientRect();
      pointer.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(pointer, camera);
      if (!raycaster.ray.intersectPlane(PLANE, hit)) return null;
      return { x: hit.x, z: hit.z };
    };

    const handleMove = (event: PointerEvent) => {
      const p = groundPoint(event);
      if (!p) return;
      aimRef.current = { x: p.x, z: p.z };
    };

    let pressStart: { x: number; y: number } | null = null;

    const handleDown = (event: PointerEvent) => {
      if (!(event.target instanceof HTMLCanvasElement) || event.button !== 0) return;
      pressStart = { x: event.clientX, y: event.clientY };
    };

    const handleUp = (event: PointerEvent) => {
      const start = pressStart;
      pressStart = null;
      if (!start || event.button !== 0) return;
      // A drag rotates the camera; only a click (press + release in place) shoots.
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > AIM_CLICK_SLOP) return;
      if (phaseRef.current !== "play" || pausedRef.current) return;
      const p = groundPoint(event);
      if (!p) return;
      aimRef.current = { x: p.x, z: p.z };
      const dx = p.x - SHOOTER_POS[0];
      const dz = p.z - SHOOTER_POS[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.001) return;
      const ux = dx / len;
      const uz = dz / len;
      shotsRef.current = [
        ...shotsRef.current,
        { id: shotId.current++, x: SHOOTER_POS[0] + ux * 0.55, z: SHOOTER_POS[1] + uz * 0.55, vx: ux * PROJECTILE_SPEED, vz: uz * PROJECTILE_SPEED, color: currentRef.current, life: PROJECTILE_LIFE },
      ];
      currentRef.current = nextRef.current;
      nextRef.current = randomShooterColor();
      setCurrentColor(currentRef.current);
      setNextColor(nextRef.current);
      recoilRef.current = 1;
      playSoundEffect("/v1/sfx/short/bop.mp3", 0.5);
    };

    const handleCancel = () => {
      pressStart = null;
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerdown", handleDown);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleCancel);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerdown", handleDown);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleCancel);
    };
    // Handlers only read refs + stable setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getThree, playSoundEffect]);

  // Space swaps current / next ball.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== "Space") return;
      event.preventDefault();
      if (phaseRef.current !== "play" || pausedRef.current) return;
      const c = currentRef.current;
      currentRef.current = nextRef.current;
      nextRef.current = c;
      setCurrentColor(currentRef.current);
      setNextColor(nextRef.current);
      playSoundEffect("/v1/sfx/short/clicky.mp3", 0.5);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playSoundEffect]);

  useFrame((state, delta) => {
    if (pausedRef.current) return;
    const dt = Math.min(delta, 1 / 30);
    const chain = chainRef.current;

    // Shooter aims at the pointer.
    const aim = aimRef.current;
    const targetAngle = Math.atan2(aim.z - SHOOTER_POS[1], aim.x - SHOOTER_POS[0]);
    let diff = targetAngle - angleRef.current;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    angleRef.current += diff * Math.min(1, dt * 18);
    recoilRef.current = Math.max(0, recoilRef.current - dt * 6);

    const shooter = shooterGroup.current;
    if (shooter) {
      // Local -z faces the aim direction: yaw = -pi/2 - angle maps -z onto (cos a, sin a).
      shooter.rotation.y = -Math.PI / 2 - angleRef.current;
      const kick = recoilRef.current * 0.12;
      shooter.position.set(SHOOTER_POS[0] - Math.cos(angleRef.current) * kick, 0.3, SHOOTER_POS[1] - Math.sin(angleRef.current) * kick);
    }

    const aimHolder = aimGroup.current;
    if (aimHolder) {
      aimHolder.visible = phaseRef.current === "play";
      if (aimHolder.visible) {
        aimHolder.rotation.y = -Math.PI / 2 - angleRef.current;
        aimDots.current.forEach((dot, i) => {
          if (!dot) return;
          const t = 0.9 + i * 0.38;
          dot.position.set(0, 0.34, -t);
          dot.visible = i < AIM_DOTS;
        });
      }
    }

    const danger = dangerRef.current;
    if (danger) {
      const headDist = chain.length ? chain[0].dist : -Infinity;
      danger.visible = phaseRef.current === "play" && headDist > pathTotal - DANGER_DIST - 6;
      if (danger.visible) {
        const pulse = 1 + Math.sin(state.clock.elapsedTime * 6) * 0.25;
        danger.scale.setScalar(pulse);
      }
    }

    if (phaseRef.current !== "play") {
      // Idle preview: slow crawl so the start screen feels alive.
      if (phaseRef.current === "start" && chain.length) {
        const step = dt * 0.35;
        chain.forEach((b) => {
          b.dist += step;
        });
        const head = chain[0];
        if (head && head.dist > pathTotal - 2) {
          chain.forEach((b, i) => {
            b.dist = -i * SPACING;
          });
        }
        syncChain();
      }
      return;
    }

    // --- Advance the chain ---
    // Ball i sits at dist = headDist - i*SPACING when the chain is packed.
    // A pop opens a gap: the head segment keeps crawling at chain speed while the
    // tail segment rushes forward to close it (Zuma-style). Negative distances
    // (balls still off-screen at the entry) just follow the same rule.
    if (chain.length) {
      const speed = speedRef.current;
      let gapIndex = -1;
      let gapAhead = 0;
      for (let i = 1; i < chain.length; i += 1) {
        const gap = chain[i - 1].dist - chain[i].dist - SPACING;
        if (gap > 0.01) {
          gapIndex = i;
          gapAhead = gap;
          break;
        }
      }
      if (gapAhead > 0.01 && gapIndex > 0) {
        const close = Math.min(gapAhead, GAP_CLOSE_SPEED * dt);
        for (let i = 0; i < gapIndex; i += 1) chain[i].dist += speed * dt;
        for (let i = gapIndex; i < chain.length; i += 1) chain[i].dist += close;
      } else {
        chain.forEach((b) => {
          b.dist += speed * dt;
        });
      }
    }

    if (chain.length && chain[0].dist >= pathTotal - 0.4) {
      endGame(false);
      return;
    }

    // --- Projectiles ---
    let nextShots: Shot[] = [];
    for (const shot of shotsRef.current) {
      shot.x += shot.vx * dt;
      shot.z += shot.vz * dt;
      shot.life -= dt;
      if (shot.life <= 0 || Math.abs(shot.x) > BOARD_HALF + 1.2 || Math.abs(shot.z) > BOARD_HALF + 1.2) continue;

      // Nearest chain ball in range?
      let bestIndex = -1;
      let bestDist = Infinity;
      let bestPos: { x: number; z: number } | null = null;
      chain.forEach((b, i) => {
        if (b.dist < -0.5 || b.dist >= pathTotal) return;
        const p = pointAt(path, cum, b.dist);
        const d = Math.hypot(shot.x - p.x, shot.z - p.z);
        if (d < bestDist) {
          bestDist = d;
          bestIndex = i;
          bestPos = p;
        }
      });

      const hitPos = bestPos as { x: number; z: number } | null;
      if (bestIndex >= 0 && hitPos && bestDist <= BALL_R * 2 * 0.95) {
        const projBall = chain[bestIndex];
        const tangent = tangentAt(path, cum, projBall.dist);
        const relX = shot.x - (hitPos as { x: number }).x;
        const relZ = shot.z - (hitPos as { z: number }).z;
        const along = relX * tangent.x + relZ * tangent.z;
        const entry = chainBallAt(chain, projBall.dist + along);
        const insertAt = entry ? (entry.side > 0 ? entry.index + 1 : entry.index) : bestIndex;
        // The new ball sits half a spacing behind the entry point; the tail
        // segment behind it is pushed back by one spacing (gap-close brings
        // it forward again), leaving the head segment untouched.
        const insertedDist = projBall.dist + along - (entry && entry.side > 0 ? SPACING * 0.5 : -SPACING * 0.5);
        const result = insertBall(chain, insertAt, shot.color, insertedDist);
        const newChain = result.chain;
        if (insertAt < newChain.length) {
          // Push the tail segment (from the insert point onward) back one slot.
          for (let i = insertAt; i < newChain.length; i += 1) newChain[i].dist -= SPACING;
        }

        if (result.popped > 0) {
          const kept = new Set(newChain.map((b) => b.id));
          chain.forEach((b) => {
            if (!kept.has(b.id)) {
              const p = pointAt(path, cum, b.dist);
              popsRef.current.push({ id: popId.current++, x: p.x, z: p.z, color: b.color, life: 0.45 });
            }
          });
          const gained = result.popped * 10 * (result.combo > 1 ? result.combo : 1);
          scoreRef.current += gained;
          setScore(scoreRef.current);
          setCleared((c) => c + result.popped);
          playSoundEffect("/v1/sfx/short/goodbip.wav", 0.8);
          if (result.combo > 1) showSnackbar(`Combo x${result.combo}! +${gained}`);
        } else {
          playSoundEffect("/v1/sfx/short/clicky.mp3", 0.4);
        }

        chainRef.current = newChain;

        if (!newChain.length) {
          endGame(true);
          return;
        }
        continue;
      }
      nextShots.push(shot);
    }
    shotsRef.current = nextShots;

    // --- Pop effects ---
    popsRef.current = popsRef.current.filter((p) => {
      p.life -= dt;
      return p.life > 0;
    });

    // --- Auto-resolve any accidental runs (e.g. after gap close) ---
    const resolved = resolveMatches(chainRef.current);
    if (resolved.popped > 0 && resolved.chain.length !== chainRef.current.length) {
      const kept = new Set(resolved.chain.map((b) => b.id));
      chainRef.current.forEach((b) => {
        if (!kept.has(b.id)) {
          const p = pointAt(path, cum, b.dist);
          popsRef.current.push({ id: popId.current++, x: p.x, z: p.z, color: b.color, life: 0.45 });
        }
      });
      const gained = resolved.popped * 10 * (resolved.combo > 1 ? resolved.combo : 1);
      scoreRef.current += gained;
      setScore(scoreRef.current);
      setCleared((c) => c + resolved.popped);
      chainRef.current = resolved.chain;
      playSoundEffect("/v1/sfx/short/goodbip.wav", 0.8);
      if (!chainRef.current.length) {
        endGame(true);
        return;
      }
    }

    syncChain();
    setShotsView(shotsRef.current.map((s) => ({ ...s })));
    setPopsView(popsRef.current.map((p) => ({ ...p })));
  });

  const headDist = chainView.length ? chainView[0].dist : 0;
  const progress = clamp(headDist / pathTotal, 0, 1);
  const danger = phase === "play" && progress > 0.75;

  useLayoutEffect(() => {
    if (phase === "over") {
      setHud(
        <div className={styles.gameOver} style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}>
          <p className={styles.gameOverTitle}>Game over</p>
          <p className={styles.gameOverCopy}>The serpent reached the pit on level {level}</p>
          <p className={styles.gameOverScore}>{toScore(score)}</p>
          {best > 0 && <p className={styles.gameOverBest}>Best {toScore(best)}</p>}
          <button className={styles.restart} type="button" onClick={startGame}>
            Play again
          </button>
        </div>
      );
      return () => setHud(null);
    }
    if (phase === "won") {
      const isFinal = level >= TOTAL_NAMED_LEVELS;
      setHud(
        <div className={styles.gameOver} style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}>
          <p className={styles.gameOverTitle}>{isFinal ? "All levels cleared!" : "Level clear!"}</p>
          <p className={styles.gameOverCopy}>
            Level {level} · {levelConfig(level).name} — Score {toScore(score)}
          </p>
          {!isFinal && (
            <p className={styles.gameOverCopy}>
              Next: Level {level + 1} · {levelConfig(level + 1).name}
            </p>
          )}
          <p className={styles.gameOverScore}>{toScore(score)}</p>
          {best > 0 && <p className={styles.gameOverBest}>Best {toScore(best)}</p>}
          <button className={styles.restart} type="button" onClick={nextLevel}>
            {isFinal ? "Endless levels" : "Next level"}
          </button>
          <button className={styles.secondaryRestart} type="button" onClick={startGame}>
            Restart from level 1
          </button>
        </div>
      );
      return () => setHud(null);
    }
    if (phase === "start") {
      setHud(null);
      return;
    }
    setHud(
      <div className={styles.hud}>
        <div className="game-hud">
          <div className="game-hud-score">{toScore(score)}</div>
          {best > 0 && <div className="game-hud-best">{toScore(best)}</div>}
        </div>
        <div className={styles.level}>
          Level {level} · {levelConfig(level).name}
          <span className={styles.levelTag}>{cleared} popped</span>
        </div>
        <div className={styles.progressWrap}>
          <div className={styles.progressLabel}>{danger ? "Danger! Serpent near the pit" : "Serpent progress"}</div>
          <div className={styles.progressTrack}>
            <div className={styles.progressFill} style={{ width: `${Math.round(progress * 100)}%`, background: danger ? "#ff3b30" : "#0099ff" }} />
          </div>
        </div>
        <div className={styles.shooterInfo}>
          <span className={styles.shooterDot} style={{ background: BALL_COLORS[currentColor] }} />
          <span>Next</span>
          <span className={styles.shooterDot} style={{ background: BALL_COLORS[nextColor] }} />
          <button className={styles.swap} type="button" onClick={swapColors}>
            Swap (Space)
          </button>
          <button className={styles.stopGame} type="button" onClick={stopGame}>
            Stop game
          </button>
        </div>
      </div>
    );
    return () => setHud(null);
    // startGame / nextLevel / swapColors read refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [best, cleared, currentColor, danger, level, nextColor, phase, progress, score, setHud]);

  const swapColors = () => {
    if (phaseRef.current !== "play" || pausedRef.current) return;
    const c = currentRef.current;
    currentRef.current = nextRef.current;
    nextRef.current = c;
    setCurrentColor(currentRef.current);
    setNextColor(nextRef.current);
  };

  const nextLevel = () => {
    dealLevel(levelRef.current + 1);
    setPhase("play");
    showSnackbar(`Level ${levelRef.current}: ${levelConfig(levelRef.current).name}`);
  };

  const trackPoints = useMemo(() => {
    const pts: { x: number; z: number }[] = [];
    for (let d = 0; d <= pathTotal; d += 0.3) pts.push(pointAt(path, cum, d));
    return pts;
  }, [path, cum, pathTotal]);

  return (
    <>
      <SerpentCamera phase={phase} />
      {/* Board */}
      <SolidBox args={[BOARD_HALF * 2 + 1.6, 0.18, BOARD_HALF * 2 + 1.6]} color="#10131a" position={[0, -0.12, 0]} castShadow={false} />
      <SolidBox args={[BOARD_HALF * 2 + 0.9, 0.1, BOARD_HALF * 2 + 0.9]} color="#1d2433" position={[0, -0.02, 0]} castShadow={false} />
      {/* Track groove */}
      {trackPoints.map((p, i) => (
        <SolidBox key={i} args={[0.62, 0.04, 0.62]} color="#2c3648" position={[p.x, 0.05, p.z]} castShadow={false} />
      ))}
      {/* Entry + pit markers */}
      <SolidBox args={[0.7, 0.3, 0.9]} color="#ff9900" position={[-BOARD_HALF - 0.2, 0.15, -3.6]} />
      <Text color="#ffffff" fontSize={0.22} anchorX="center" position={[-BOARD_HALF - 0.2, 0.5, -3.6]}>
        IN
      </Text>
      {/* Center pit visual behind the shooter */}
      <mesh position={[SHOOTER_POS[0], 0.06, SHOOTER_POS[1]]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[0.85, 28]} />
        <meshStandardMaterial color="#0b0e14" roughness={0.9} />
      </mesh>
      <mesh ref={dangerRef} position={[SHOOTER_POS[0], 0.12, SHOOTER_POS[1]]} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <ringGeometry args={[0.9, 1.05, 28]} />
        <meshBasicMaterial color="#ff3b30" transparent opacity={0.85} />
      </mesh>

      {/* Chain balls */}
      {chainView.map((ball) => {
        const p = pointAt(path, cum, ball.dist);
        const isHead = ball === chainView[0];
        return (
          <group key={ball.id} position={[p.x, 0.3, p.z]}>
            <BallMesh color={ball.color} radius={isHead ? BALL_R * 1.08 : BALL_R} />
            {isHead && (
              <>
                <SolidBox args={[0.09, 0.09, 0.09]} color="#ffffff" position={[-0.1, BALL_R * 0.55, BALL_R * 0.85]} castShadow={false} />
                <SolidBox args={[0.09, 0.09, 0.09]} color="#ffffff" position={[0.1, BALL_R * 0.55, BALL_R * 0.85]} castShadow={false} />
              </>
            )}
          </group>
        );
      })}

      {/* Projectiles */}
      {shotsView.map((shot) => (
        <group key={shot.id} position={[shot.x, 0.3, shot.z]}>
          <BallMesh color={shot.color} />
        </group>
      ))}

      {/* Pop effects */}
      {popsView.map((pop) => (
        <group key={pop.id} position={[pop.x, 0.3 + (0.45 - pop.life) * 0.8, pop.z]}>
          <BallMesh color={pop.color} radius={BALL_R * (0.6 + pop.life)} opacity={Math.max(0, pop.life / 0.45)} />
        </group>
      ))}

      {/* Shooter (frog) */}
      <group ref={shooterGroup} position={[SHOOTER_POS[0], 0.3, SHOOTER_POS[1]]}>
        <mesh castShadow receiveShadow>
          <sphereGeometry args={[0.48, 22, 16]} />
          <meshStandardMaterial color="#1f9d4d" roughness={0.5} />
        </mesh>
        {/* Belly */}
        <mesh position={[0, -0.08, 0.18]} castShadow={false}>
          <sphereGeometry args={[0.36, 18, 12]} />
          <meshStandardMaterial color="#cdeac0" roughness={0.6} />
        </mesh>
        {/* Eyes (face -z locally; group yaw points -z along aim) */}
        <group position={[0, 0.3, -0.3]}>
          <mesh castShadow={false}>
            <sphereGeometry args={[0.13, 14, 10]} />
            <meshStandardMaterial color="#ffffff" roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.02, -0.09]} castShadow={false}>
            <sphereGeometry args={[0.06, 10, 8]} />
            <meshStandardMaterial color="#10131a" roughness={0.3} />
          </mesh>
        </group>
        <group position={[-0.28, 0.3, -0.2]}>
          <mesh castShadow={false}>
            <sphereGeometry args={[0.13, 14, 10]} />
            <meshStandardMaterial color="#ffffff" roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.02, -0.09]} castShadow={false}>
            <sphereGeometry args={[0.06, 10, 8]} />
            <meshStandardMaterial color="#10131a" roughness={0.3} />
          </mesh>
        </group>
        <group position={[0.28, 0.3, -0.2]}>
          <mesh castShadow={false}>
            <sphereGeometry args={[0.13, 14, 10]} />
            <meshStandardMaterial color="#ffffff" roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.02, -0.09]} castShadow={false}>
            <sphereGeometry args={[0.06, 10, 8]} />
            <meshStandardMaterial color="#10131a" roughness={0.3} />
          </mesh>
        </group>
        {/* Mouth / barrel */}
        <SolidBox args={[0.34, 0.18, 0.5]} color="#14632f" position={[0, 0.05, -0.45]} />
        {/* Loaded ball */}
        <group position={[0, 0.28, -0.62]}>
          <BallMesh color={currentColor} />
        </group>
        {/* Next ball on its back */}
        <group position={[0, 0.52, 0.15]}>
          <BallMesh color={nextColor} radius={BALL_R * 0.7} />
        </group>
      </group>

      {/* Aim dots */}
      <group ref={aimGroup} position={[SHOOTER_POS[0], 0, SHOOTER_POS[1]]} visible={false}>
        {Array.from({ length: AIM_DOTS }, (_, i) => (
          <SolidBox
            key={i}
            ref={(mesh: Mesh | null) => {
              aimDots.current[i] = mesh;
            }}
            args={[0.09, 0.05, 0.09]}
            color="#ffffff"
            castShadow={false}
          />
        ))}
      </group>

      {phase === "start" && (
        <>
          {/* Start block sits in the board's front margin (z=4.75), inside the camera frustum. */}
          <SolidBox args={[1.6, 0.32, 0.7]} color="#0099ff" position={[0, 0.16, BOARD_HALF - 0.85]} onClick={handleStart} />
          <Text color="#0099ff" fontSize={0.24} anchorX="center" position={[0, 0.08, BOARD_HALF - 0.3]} rotation={[-Math.PI / 2, 0, 0]} onClick={handleStart}>
            Click the BLUE Button to Play
          </Text>
          <Text color="#123" fontSize={0.3} anchorX="center" position={[0, 0.7, BOARD_HALF - 0.85]}>
            Ball Serpent
          </Text>
          <Text color="#456" fontSize={0.16} anchorX="center" position={[0, 0.42, BOARD_HALF - 0.85]}>
            Shoot matching colors into the chain. 3+ pops!
          </Text>
        </>
      )}
    </>
  );
}

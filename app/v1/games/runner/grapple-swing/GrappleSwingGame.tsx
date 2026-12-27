"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { Vector3, type Group, type Mesh, type MeshStandardMaterial, type PerspectiveCamera } from "three";
import { clamp, damp, keepBest, toScore } from "@/lib/v1/math/scalar.js";
import { CapsuleBody } from "@/components/v1/CapsuleBody";
import { GameHud } from "@/components/v1/GameHud";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import { useKeyboardControls } from "@/components/v1/useKeyboardControls";
import {
  ANCHOR_POOL,
  GEM_POOL,
  GEM_REACH,
  GRAB_RANGE,
  LAUNCH,
  LAVA_Y,
  MIN_ROPE,
  SKYLINE_GAP,
  SKYLINE_POOL,
  START,
  firstAnchor,
  gemBetween,
  nextAnchor,
  pickTarget,
  stepBody,
  type Anchor,
  type Body,
  type Gem,
} from "./grappleSwingWorld";
import styles from "./grapple-swing.module.css";

const GEM_POINTS = 10;
const SUBSTEPS = 2;
const ANCHOR_COLOR = { idle: "#ff9900", target: "#7dff7d", held: "#00ff00" };
const SKYLINE_HEIGHTS = [5, 8, 6, 10, 7, 9, 5.5];

type Phase = "start" | "play" | "over";
type Rope = { anchor: Anchor; length: number };
type View = {
  position: [number, number, number];
  look: [number, number, number];
  fov: number;
};

const START_VIEWS: { desktop: View; mobile: View } = {
  desktop: { position: [2.5, 5, 11], look: [0.5, 3.8, 0], fov: 50 },
  mobile: { position: [1.5, 6, 16], look: [0.5, 4.2, 0], fov: 62 },
};

function isMobilePlay() {
  return window.matchMedia("(max-width: 768px)").matches;
}

function viewFor(phase: Phase, body: Body, mobile: boolean): View {
  if (phase === "start") return START_VIEWS[mobile ? "mobile" : "desktop"];
  const y = clamp(body.y * 0.55 + 3, 4.5, 12);
  if (phase === "over") {
    return mobile
      ? { position: [body.x - 6, y + 6, 24], look: [body.x, body.y * 0.5 + 2, 0], fov: 60 }
      : { position: [body.x - 7, y + 4, 15], look: [body.x, body.y * 0.5 + 2, 0], fov: 50 };
  }
  return mobile
    ? { position: [body.x + 4.5, y + 0.5, 30], look: [body.x + 4.5, y + 0.8, 0], fov: 60 }
    : { position: [body.x + 5, y + 1.2, 19], look: [body.x + 5, y + 1.8, 0], fov: 50 };
}

function SwingCamera({ phase, body }: { phase: Phase; body: { current: Body } }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const look = useRef(new Vector3(...START_VIEWS.desktop.look));

  // R3F cameras are updated in place inside useFrame.
  // eslint-disable-next-line react-hooks/immutability
  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const view = viewFor(phase, body.current, isMobilePlay());
    const rate = phase === "play" ? 6 : 3;
    // eslint-disable-next-line react-hooks/immutability
    camera.fov = damp(camera.fov, view.fov, 4, dt);
    // eslint-disable-next-line react-hooks/immutability
    camera.position.x = damp(camera.position.x, view.position[0], rate, dt);
    camera.position.y = damp(camera.position.y, view.position[1], rate, dt);
    camera.position.z = damp(camera.position.z, view.position[2], rate, dt);
    look.current.x = damp(look.current.x, view.look[0], rate, dt);
    look.current.y = damp(look.current.y, view.look[1], rate, dt);
    look.current.z = damp(look.current.z, view.look[2], rate, dt);
    camera.lookAt(look.current);
    camera.updateProjectionMatrix();
  });

  return null;
}

function startAnchors() {
  const anchors = [firstAnchor()];
  while (anchors.length < ANCHOR_POOL) anchors.push(nextAnchor(anchors[anchors.length - 1]));
  return anchors;
}

export function GrappleSwingGame() {
  const { playSoundEffect, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const keys = useKeyboardControls();
  const playerGroup = useRef<Group>(null);
  const ropeMesh = useRef<Mesh>(null);
  const lavaMesh = useRef<Mesh>(null);
  const anchorMeshes = useRef<(Mesh | null)[]>([]);
  const gemMeshes = useRef<(Mesh | null)[]>([]);
  const skylineMeshes = useRef<(Mesh | null)[]>([]);
  const body = useRef<Body>({ ...START, vx: 0, vy: 0 });
  const rope = useRef<Rope | null>(null);
  const target = useRef<Anchor | null>(null);
  const anchors = useRef<Anchor[]>(startAnchors());
  const gems = useRef<Gem[]>([]);
  const pointerHeld = useRef(false);
  const tilt = useRef(0);
  const maxX = useRef(0);
  const gemCount = useRef(0);
  const scoreRef = useRef(0);
  const playingRef = useRef(false);
  const restart = useRef<() => void>(() => {});
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [over, setOver] = useState(false);
  const phase: Phase = over ? "over" : playing ? "play" : "start";

  useEffect(() => {
    const handleDown = (event: PointerEvent) => {
      if (!playingRef.current) return;
      if (event.target instanceof Element && event.target.closest("a, button")) return;
      pointerHeld.current = true;
    };
    const handleUp = () => {
      pointerHeld.current = false;
    };
    const handleMenu = (event: Event) => {
      if (playingRef.current) event.preventDefault();
    };
    window.addEventListener("pointerdown", handleDown);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
    window.addEventListener("contextmenu", handleMenu);
    return () => {
      window.removeEventListener("pointerdown", handleDown);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      window.removeEventListener("contextmenu", handleMenu);
    };
  }, []);

  const handleStart = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    if (playing) {
      playSoundEffect("/v1/sfx/short/badbip.wav");
      showSnackbar("Game is already in progress!");
      return;
    }
    startGame();
  };

  const startGame = () => {
    body.current = { ...START, vx: LAUNCH.x, vy: LAUNCH.y };
    rope.current = null;
    target.current = null;
    anchors.current = startAnchors();
    gems.current = [];
    for (let index = 1; index < anchors.current.length; index += 1) {
      const gem = gemBetween(anchors.current[index - 1], anchors.current[index]);
      if (gem) gems.current.push(gem);
    }
    pointerHeld.current = false;
    tilt.current = 0;
    maxX.current = 0;
    gemCount.current = 0;
    scoreRef.current = 0;
    playingRef.current = true;
    setScore(0);
    setOver(false);
    setPlaying(true);
    playSoundEffect("/v1/sfx/short/start.mp3");
    showSnackbar("Hold to grab the green anchor. Let go to fling", 2600);
  };

  useLayoutEffect(() => {
    restart.current = startGame;
  });

  const endGame = () => {
    playingRef.current = false;
    rope.current = null;
    setBest((current) => keepBest(current, scoreRef.current));
    setPlaying(false);
    setOver(true);
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar(`Into the lava. Distance ${toScore(maxX.current)}`);
  };

  const spawnAhead = () => {
    const list = anchors.current;
    const { x } = body.current;
    while (list.length > 0 && list[0].x < x - 25 && list[0] !== rope.current?.anchor) list.shift();
    while (list.length < ANCHOR_POOL) {
      const last = list[list.length - 1];
      const next = nextAnchor(last);
      list.push(next);
      const gem = gemBetween(last, next);
      if (gem) gems.current.push(gem);
    }
    gems.current = gems.current.filter((gem) => gem.x > x - 25 && !gem.taken).slice(-GEM_POOL);
  };

  const stepPlay = (dt: number) => {
    const holding = keys.jump || pointerHeld.current;
    if (!holding && rope.current) rope.current = null;

    target.current = rope.current ? null : pickTarget(body.current, anchors.current);
    if (holding && !rope.current && target.current) {
      const anchor = target.current;
      const dist = Math.hypot(anchor.x - body.current.x, anchor.y - body.current.y);
      rope.current = { anchor, length: clamp(dist, MIN_ROPE, GRAB_RANGE) };
      target.current = null;
      playSoundEffect("/v1/sfx/short/clicky.mp3", 0.5);
    }

    const sub = dt / SUBSTEPS;
    for (let index = 0; index < SUBSTEPS; index += 1) stepBody(body.current, rope.current, sub);

    const { x, y } = body.current;
    for (const gem of gems.current) {
      if (gem.taken || Math.hypot(gem.x - x, gem.y - y) > GEM_REACH) continue;
      gem.taken = true;
      gemCount.current += 1;
      playSoundEffect("/v1/sfx/short/coinss.mp3", 0.6);
    }

    maxX.current = Math.max(maxX.current, x);
    const nextScore = toScore(maxX.current + gemCount.current * GEM_POINTS);
    if (nextScore !== scoreRef.current) {
      scoreRef.current = nextScore;
      setScore(nextScore);
    }

    spawnAhead();
    if (y < LAVA_Y + 0.3) endGame();
  };

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    if (playingRef.current) stepPlay(dt);

    const { x, y, vx } = body.current;
    anchors.current.forEach((anchor, index) => {
      const mesh = anchorMeshes.current[index];
      if (!mesh) return;
      mesh.position.set(anchor.x, anchor.y, 0);
      const color =
        anchor === rope.current?.anchor
          ? ANCHOR_COLOR.held
          : anchor === target.current
            ? ANCHOR_COLOR.target
            : ANCHOR_COLOR.idle;
      (mesh.material as MeshStandardMaterial).color.set(color);
    });

    gemMeshes.current.forEach((mesh, index) => {
      if (!mesh) return;
      const gem = gems.current[index];
      mesh.visible = Boolean(gem) && !gem.taken;
      if (!gem) return;
      mesh.position.set(gem.x, gem.y, 0);
      mesh.rotation.y += dt * 2;
    });

    const lava = lavaMesh.current;
    if (lava) lava.position.x = x;

    const skyStart = Math.floor((x - 30) / SKYLINE_GAP);
    skylineMeshes.current.forEach((mesh, index) => {
      if (!mesh) return;
      const slot = skyStart + index;
      const height = SKYLINE_HEIGHTS[((slot % SKYLINE_HEIGHTS.length) + SKYLINE_HEIGHTS.length) % SKYLINE_HEIGHTS.length];
      mesh.position.set(slot * SKYLINE_GAP, height * 0.5, -14);
      mesh.scale.y = height;
    });

    const group = playerGroup.current;
    const line = ropeMesh.current;
    if (!group || !line) return;
    const held = rope.current;
    const aim = held
      ? -Math.atan2(held.anchor.x - x, held.anchor.y - y)
      : playingRef.current
        ? clamp(-vx * 0.04, -0.5, 0.5)
        : 0;
    tilt.current += Math.atan2(Math.sin(aim - tilt.current), Math.cos(aim - tilt.current)) * (1 - Math.exp(-12 * dt));
    group.position.set(x, y, 0);
    group.rotation.z = tilt.current;

    line.visible = Boolean(held);
    if (!held) return;
    const dx = held.anchor.x - x;
    const dy = held.anchor.y - y;
    line.position.set((x + held.anchor.x) * 0.5, (y + held.anchor.y) * 0.5, 0);
    line.rotation.z = -Math.atan2(dx, dy);
    line.scale.y = Math.hypot(dx, dy);
  });

  useLayoutEffect(() => {
    if (over) {
      setHud(
        <div
          className={styles.gameOver}
          style={{ backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" }}
        >
          <p className={styles.gameOverTitle}>Into the lava</p>
          <p className={styles.gameOverCopy}>Distance plus gems</p>
          <p className={styles.gameOverScore}>{toScore(score)}</p>
          {best > 0 && <p className={styles.gameOverBest}>{toScore(best)}</p>}
          <button className={styles.restart} type="button" onClick={() => restart.current()}>
            Restart
          </button>
        </div>
      );
      return () => setHud(null);
    }

    if (!playing) return;

    setHud(
      <div className={styles.hud}>
        <div className="game-hud">
          <div className="game-hud-score">{toScore(score)}</div>
          {best > 0 && <div className="game-hud-best">{toScore(best)}</div>}
        </div>
        <div className={styles.hint}>Hold Space, click, or touch to grab. Let go to fling.</div>
      </div>
    );

    return () => setHud(null);
  }, [best, over, playing, score, setHud]);

  return (
    <>
      {phase === "start" ? (
        <GameHud score={score} best={best} playing={playing} prompt="Swing" />
      ) : null}
      <SwingCamera phase={phase} body={body} />
      <SolidBox ref={lavaMesh} args={[160, 0.4, 6]} color="#ff3b1f" position={[0, LAVA_Y - 0.2, -1]} />
      {Array.from({ length: SKYLINE_POOL }, (_, index) => (
        <SolidBox
          key={`sky-${index}`}
          ref={(mesh) => {
            skylineMeshes.current[index] = mesh;
          }}
          args={[3.2, 1, 2]}
          color={index % 2 === 0 ? "#eef1f4" : "#e6eaee"}
          position={[index * SKYLINE_GAP, 3, -14]}
          castShadow={false}
        />
      ))}
      <SolidBox args={[4, 0.4, 2.4]} color="#c9d3dd" position={[-0.5, 2.5, 0]} />
      <SolidBox args={[1, 2.3, 1]} color="#9aa3ad" position={[-0.5, 1.15, 0]} />
      {Array.from({ length: ANCHOR_POOL }, (_, index) => (
        <SolidBox
          key={`anchor-${index}`}
          ref={(mesh) => {
            anchorMeshes.current[index] = mesh;
          }}
          args={[0.6, 0.6, 0.6]}
          color={ANCHOR_COLOR.idle}
          position={[0, -10, 0]}
        />
      ))}
      {Array.from({ length: GEM_POOL }, (_, index) => (
        <SolidBox
          key={`gem-${index}`}
          ref={(mesh) => {
            gemMeshes.current[index] = mesh;
          }}
          args={[0.42, 0.42, 0.42]}
          color="#ffcc00"
          position={[0, -10, 0]}
        />
      ))}
      <SolidBox ref={ropeMesh} args={[0.07, 1, 0.07]} color="#123" castShadow={false} />
      <group ref={playerGroup} position={[START.x, START.y, 0]}>
        <group position={[0, -0.7, 0]} rotation={[0, Math.PI * 0.5, 0]}>
          <CapsuleBody />
        </group>
      </group>
      {phase === "start" && (
        <>
          <SolidBox
            args={[1.2, 0.26, 0.7]}
            color="#0099ff"
            position={[-1.6, 2.83, 0.5]}
            onClick={handleStart}
          />
          <Text color="#0099ff" fontSize={0.32} position={[-0.5, 5.6, 0]} anchorX="center" onClick={handleStart}>
            Click the BLUE Button to Play
          </Text>
          <Text
            color="#123"
            fontSize={0.2}
            maxWidth={6}
            textAlign="center"
            position={[-0.5, 5.05, 0]}
            anchorX="center"
          >
            {"Hold to grab the green anchor, let go to fling.\nGrab gems and stay out of the lava."}
          </Text>
        </>
      )}
    </>
  );
}

"use client";

import { Suspense, createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { OrbitControls } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { Fog } from "three";
import { GameCoreProvider, useGameCore } from "./GameCore";

const HudSetterContext = createContext<(node: ReactNode) => void>(() => {});

export function useGameHudSetter() {
  return useContext(HudSetterContext);
}

type OrbitOptions = {
  autoRotate?: boolean;
  minAzimuth?: number;
  maxAzimuth?: number;
  minPolar?: number;
  maxPolar?: number;
  minDistance?: number;
  maxDistance?: number;
  enablePan?: boolean;
  target?: [number, number, number];
};

type MiniGameStageProps = {
  children: ReactNode;
  camera?: {
    fov?: number;
    position?: [number, number, number];
  };
  fog?: [number, number] | false;
  orbit?: boolean | OrbitOptions;
  // Per-game fill level (hemisphere intensity). Defaults to the shared rig
  // value, so games that don't pass it render exactly as before.
  hemisphere?: number;
  // Extra class on the shared snackbar toast (e.g. a CSS-module override
  // lifting it above a game's bottom dock). Default: shared .snackbar only.
  snackbarClassName?: string;
};

function StageCanvas({
  children,
  camera,
  fog,
  orbit,
  hemisphere,
  snackbarClassName,
}: MiniGameStageProps) {
  const { paused, pausedRef, pauseArmedRef, setPaused, snackbar, orbitLocked, togglePaused } = useGameCore();
  const [hud, setHud] = useState<ReactNode>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Escape") return;
      if (!pauseArmedRef.current && !pausedRef.current) return;
      event.preventDefault();
      togglePaused();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [pauseArmedRef, pausedRef, togglePaused]);
  const noAutoRotate =
    typeof window !== "undefined" && new URLSearchParams(window.location.search).has("norotate");
  const isSmallDevice =
    typeof window !== "undefined" && window.matchMedia("only screen and (max-width: 768px)").matches;
  const cameraX = isSmallDevice ? 5 : 2.5;
  const cameraFov = camera?.fov ?? 50;
  const cameraPosition = camera?.position ?? [cameraX, 1, 0];
  const fogRange = fog === undefined ? [4, 8] : fog;
  const orbitOptions: OrbitOptions = orbit && orbit !== true ? orbit : {};
  const orbitEnabled = orbit !== false;
  const cabinetOrbit = orbit === undefined;

  return (
    <HudSetterContext.Provider value={setHud}>
      <Canvas
        style={{ width: "100vw", height: "100vh", touchAction: "none" }}
        shadows
        camera={{ fov: cameraFov, position: cameraPosition }}
        gl={{ preserveDrawingBuffer: true }}
        onCreated={(state) => {
          state.gl.setClearColor("#ffffff");
          if (fogRange) state.scene.fog = new Fog("#ffffff", fogRange[0], fogRange[1]);
        }}
      >
        {orbitEnabled && (
          <OrbitControls
            makeDefault
            enabled={!orbitLocked && !paused}
            rotateSpeed={0.1}
            autoRotateSpeed={0.15}
            autoRotate={!orbitLocked && !paused && cabinetOrbit && !noAutoRotate && (orbitOptions.autoRotate ?? true)}
            dampingFactor={0.2}
            minAzimuthAngle={orbitOptions.minAzimuth ?? (cabinetOrbit ? Math.PI * 2 : -Infinity)}
            maxAzimuthAngle={orbitOptions.maxAzimuth ?? (cabinetOrbit ? Math.PI * 2 : Infinity)}
            minPolarAngle={orbitOptions.minPolar ?? (cabinetOrbit ? 0.5 : 0.2)}
            maxPolarAngle={orbitOptions.maxPolar ?? (cabinetOrbit ? 1.75 : Math.PI / 2.1)}
            minDistance={orbitOptions.minDistance}
            maxDistance={orbitOptions.maxDistance}
            enablePan={orbitOptions.enablePan}
            target={orbitOptions.target ?? [0, 0, 0]}
          />
        )}
        <ambientLight intensity={0.02} />
        <pointLight position={[2, 2, 2]} />
        <hemisphereLight args={["#ffffff", "#666666", hemisphere ?? 1.4]} />
        <directionalLight position={[4, 6, 3]} intensity={2.2} />
        <Suspense fallback={null}>{children}</Suspense>
      </Canvas>
      {hud}
      {paused ? (
        <div className="pause-overlay">
          <p className="pause-title">Paused</p>
          <button className="pause-resume" type="button" onClick={() => setPaused(false)}>
            Resume
          </button>
          <p className="pause-hint">Press Esc to resume</p>
        </div>
      ) : null}
      {snackbar ? <div className={["snackbar", snackbarClassName].filter(Boolean).join(" ")}>{snackbar}</div> : null}
    </HudSetterContext.Provider>
  );
}

export function MiniGameStage(props: MiniGameStageProps) {
  return (
    <GameCoreProvider>
      <StageCanvas {...props} />
    </GameCoreProvider>
  );
}

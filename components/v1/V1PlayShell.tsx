"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import type { ReactNode } from "react";
import "./game.css";

const MiniGameStage = dynamic(
  () => import("./MiniGameStage").then((mod) => mod.MiniGameStage),
  { ssr: false },
);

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

type V1PlayShellProps = {
  children: ReactNode;
  camera?: {
    fov?: number;
    position?: [number, number, number];
  };
  fog?: [number, number] | false;
  orbit?: boolean | OrbitOptions;
  hemisphere?: number;
  snackbarClassName?: string;
};

export default function V1PlayShell({ children, camera, fog, orbit, hemisphere, snackbarClassName }: V1PlayShellProps) {
  return (
    <div className="play-shell">
      <Link className="back-link" href="/v1">
        Hub
      </Link>
      <MiniGameStage camera={camera} fog={fog} orbit={orbit} hemisphere={hemisphere} snackbarClassName={snackbarClassName}>
        {children}
      </MiniGameStage>
    </div>
  );
}

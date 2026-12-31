import type { Metadata } from "next";
import V1PlayShell from "@/components/v1/V1PlayShell";
import { MetroGreensGame } from "./MetroGreensGame";
import styles from "./metro-greens.module.css";

export const metadata: Metadata = {
  title: "Metro Greens — Composite city builder",
  description:
    "A modular city builder composed from every v1 game: build by day, sell, grow, fish, and deliver by night.",
};

export default function Page() {
  return (
    <V1PlayShell
      camera={{ fov: 50, position: [4, 5, 9] }}
      fog={[28, 70]}
      // Bounded map orbit (town view): pan/rotate/zoom stay over the 6×6 board.
      // Azimuth ±63° around the south default, polar 20°–77° (never top-down,
      // never below the horizon), distance 6–22. MetroCamera drives while
      // framing / in the shop scene, then hands over to these limits; the pan
      // target is clamped to the board there too.
      orbit={{
        autoRotate: false,
        enablePan: true,
        minDistance: 6,
        maxDistance: 22,
        minPolar: 0.35,
        maxPolar: 1.35,
        minAzimuth: -1.1,
        maxAzimuth: 1.1,
        target: [0, 0, 0.5],
      }}
      hemisphere={0.55}
      // Lift the shared snackbar above this game's bottom dock/toolbar.
      snackbarClassName={styles.snackbarLift}
    >
      <MetroGreensGame />
    </V1PlayShell>
  );
}

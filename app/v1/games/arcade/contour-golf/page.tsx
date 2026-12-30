import V1PlayShell from "@/components/v1/V1PlayShell";
import { ContourGolfGame } from "./ContourGolfGame";
import { migrateLegacyGame } from "@/lib/v1/storage";

export const metadata = {
  title: "Contour Golf",
};

// One-time migration of saves made while the game was called "terrain-golf".
// Must run at module scope so it fires on the first load of the new route
// (storage.ts is a no-op on the server). Idempotent: only writes when the
// new key is still empty.
migrateLegacyGame("contour-golf", { bestKey: "v1:terrain-golf" });

export default function ContourGolfPage() {
  return (
    <V1PlayShell
      camera={{ fov: 50, position: [-20, 30, -30] }}
      fog={[70, 160]}
      orbit={{
        autoRotate: false,
        enablePan: false,
        minDistance: 2,
        maxDistance: 110,
        minPolar: 0.15,
        maxPolar: Math.PI / 2.1,
      }}
    >
      <ContourGolfGame />
    </V1PlayShell>
  );
}

import V1PlayShell from "@/components/v1/V1PlayShell";
import { RedstoneLabGame } from "./RedstoneLabGame";

export const metadata = {
  title: "Redstone Lab",
};

// Orbit is ON for this game (free rotate + zoom + pan). The game locks it
// only while a cell drag is in progress, so placing never fights the camera.
export default function RedstoneLabPage() {
  return (
    <V1PlayShell
      camera={{ fov: 50, position: [7, 7, 9] }}
      fog={[34, 80]}
      orbit={{ enablePan: true, minDistance: 3, maxDistance: 30, minPolar: 0.12, maxPolar: Math.PI / 2.05 }}
    >
      <RedstoneLabGame />
    </V1PlayShell>
  );
}

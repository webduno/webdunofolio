import V1PlayShell from "@/components/v1/V1PlayShell";
import { MiniGolfGame } from "./MiniGolfGame";

export const metadata = {
  title: "Mini Golf",
};

export default function MiniGolfPage() {
  return (
    <V1PlayShell
      camera={{ fov: 50, position: [-6, 4.5, -5] }}
      fog={[30, 70]}
      orbit={{
        autoRotate: false,
        enablePan: false,
        minDistance: 2,
        maxDistance: 40,
        minPolar: 0.15,
        maxPolar: Math.PI / 2.1,
      }}
    >
      <MiniGolfGame />
    </V1PlayShell>
  );
}

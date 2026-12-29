import V1PlayShell from "@/components/v1/V1PlayShell";
import { GoodShotGame } from "./GoodShotGame";

export const metadata = {
  title: "Tank Golf",
};

export default function GoodShotPage() {
  return (
    <V1PlayShell
      camera={{ fov: 50, position: [4.8, 5.2, -5.4] }}
      fog={[22, 40]}
      orbit={{
        autoRotate: false,
        enablePan: false,
        minDistance: 2.5,
        maxDistance: 18,
        minPolar: 0.15,
        maxPolar: Math.PI / 2.1,
        target: [0, 0.5, 0],
      }}
    >
      <GoodShotGame />
    </V1PlayShell>
  );
}

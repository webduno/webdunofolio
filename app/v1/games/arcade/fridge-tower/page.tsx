import V1PlayShell from "@/components/v1/V1PlayShell";
import { FridgeTowerGame } from "./FridgeTowerGame";

export const metadata = {
  title: "Fridge Tower Defense",
};

export default function FridgeTowerPage() {
  return (
    <V1PlayShell
      camera={{ fov: 80, position: [0, 10, 5] }}
      fog={[18, 32]}
      orbit={{
        autoRotate: false,
        minDistance: 1,
        maxDistance: 35,
        minPolar: 0,
        maxPolar: Math.PI / 2.1,
        target: [0, 0, 0],
      }}
    >
      <FridgeTowerGame />
    </V1PlayShell>
  );
}

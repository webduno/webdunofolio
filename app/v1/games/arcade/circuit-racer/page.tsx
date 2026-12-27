import V1PlayShell from "@/components/v1/V1PlayShell";
import { CircuitRacerGame } from "./CircuitRacerGame";

export const metadata = {
  title: "Circuit Racer",
};

export default function CircuitRacerPage() {
  return (
    <V1PlayShell camera={{ fov: 54, position: [-24, 3.6, 4] }} fog={[40, 110]} orbit={false}>
      <CircuitRacerGame />
    </V1PlayShell>
  );
}

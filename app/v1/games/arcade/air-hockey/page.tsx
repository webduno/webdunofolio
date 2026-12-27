import V1PlayShell from "@/components/v1/V1PlayShell";
import { AirHockeyGame } from "./AirHockeyGame";

export const metadata = {
  title: "Air Hockey",
};

export default function AirHockeyPage() {
  return (
    <V1PlayShell camera={{ fov: 54, position: [0, 3.2, 7.8] }} fog={[14, 30]} orbit={false}>
      <AirHockeyGame />
    </V1PlayShell>
  );
}

import V1PlayShell from "@/components/v1/V1PlayShell";
import { LaneRunnerGame } from "./LaneRunnerGame";

export const metadata = {
  title: "Lane Runner",
};

export default function LaneRunnerPage() {
  return (
    <V1PlayShell camera={{ fov: 60, position: [0, 3.4, 7.2] }} fog={[18, 32]} orbit={false}>
      <LaneRunnerGame />
    </V1PlayShell>
  );
}

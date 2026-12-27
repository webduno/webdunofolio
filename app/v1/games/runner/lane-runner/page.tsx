import V1PlayShell from "@/components/v1/V1PlayShell";
import { LaneRunnerGame } from "./LaneRunnerGame";

export const metadata = {
  title: "Lane Runner",
};

export default function LaneRunnerPage() {
  return (
    <V1PlayShell camera={{ fov: 54, position: [0, 2.8, 8.8] }} fog={[18, 32]} orbit={false}>
      <LaneRunnerGame />
    </V1PlayShell>
  );
}

import V1PlayShell from "@/components/v1/V1PlayShell";
import { RobotQueueGame } from "./RobotQueueGame";

export const metadata = {
  title: "Robot Queue",
};

export default function RobotQueuePage() {
  return (
    <V1PlayShell camera={{ fov: 50, position: [1.6, 6.4, 8.6] }} fog={[20, 40]} orbit={false}>
      <RobotQueueGame />
    </V1PlayShell>
  );
}

import V1PlayShell from "@/components/v1/V1PlayShell";
import { LastStampGame } from "./LastStampGame";

export const metadata = {
  title: "Last Stamp",
};

export default function LastStampPage() {
  return (
    <V1PlayShell camera={{ fov: 50, position: [0.4, 1.7, 6.4] }} fog={[16, 30]} orbit={false}>
      <LastStampGame />
    </V1PlayShell>
  );
}

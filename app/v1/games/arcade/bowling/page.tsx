import V1PlayShell from "@/components/v1/V1PlayShell";
import { BowlingGame } from "./BowlingGame";

export const metadata = {
  title: "Bowling",
};

export default function BowlingPage() {
  return (
    <V1PlayShell camera={{ fov: 50, position: [0, 3.2, 6.6] }} fog={[24, 60]} orbit={false}>
      <BowlingGame />
    </V1PlayShell>
  );
}

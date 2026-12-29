import V1PlayShell from "@/components/v1/V1PlayShell";
import { FlipSkateGame } from "./FlipSkateGame";

export const metadata = {
  title: "Flip Skate 360",
};

export default function FlipSkatePage() {
  return (
    <V1PlayShell camera={{ fov: 54, position: [0, 2.4, 8.5] }} fog={[18, 34]} orbit={false}>
      <FlipSkateGame />
    </V1PlayShell>
  );
}

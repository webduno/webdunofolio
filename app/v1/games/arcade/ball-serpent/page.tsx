import V1PlayShell from "@/components/v1/V1PlayShell";
import { BallSerpentGame } from "./BallSerpentGame";

export const metadata = {
  title: "Ball Serpent",
};

export default function BallSerpentPage() {
  return (
    <V1PlayShell camera={{ fov: 50, position: [0, 9.5, 7.2] }} fog={false} orbit={false}>
      <BallSerpentGame />
    </V1PlayShell>
  );
}

import V1PlayShell from "@/components/v1/V1PlayShell";
import { BombMazeGame } from "./BombMazeGame";

export const metadata = {
  title: "Bomb Maze",
};

export default function BombMazePage() {
  return (
    <V1PlayShell camera={{ fov: 50, position: [0, 4.2, 9.6] }} fog={[22, 40]} orbit={false}>
      <BombMazeGame />
    </V1PlayShell>
  );
}

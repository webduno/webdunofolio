import V1PlayShell from "@/components/v1/V1PlayShell";
import { SnakeGame } from "./SnakeGame";

export const metadata = {
  title: "Snake",
};

export default function SnakePage() {
  return (
    <V1PlayShell camera={{ fov: 48, position: [0, 11, 7.4] }} fog={[16, 28]} orbit={false}>
      <SnakeGame />
    </V1PlayShell>
  );
}

import V1PlayShell from "@/components/v1/V1PlayShell";
import { TypeBattleGame } from "./TypeBattleGame";

export const metadata = {
  title: "Text Typing Battle",
};

export default function TypeBattlePage() {
  return (
    <V1PlayShell camera={{ fov: 50, position: [0, 1.2, 5.4] }} fog={[12, 24]} orbit={false}>
      <TypeBattleGame />
    </V1PlayShell>
  );
}

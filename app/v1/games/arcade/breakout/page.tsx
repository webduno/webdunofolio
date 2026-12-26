import V1PlayShell from "@/components/v1/V1PlayShell";
import { BreakoutGame } from "./BreakoutGame";

export const metadata = {
  title: "Breakout",
};

export default function BreakoutPage() {
  return (
    <V1PlayShell>
      <BreakoutGame />
    </V1PlayShell>
  );
}

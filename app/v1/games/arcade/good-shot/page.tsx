import V1PlayShell from "@/components/v1/V1PlayShell";
import { GoodShotGame } from "./GoodShotGame";

export const metadata = {
  title: "Good Good Shot",
};

export default function GoodShotPage() {
  return (
    <V1PlayShell camera={{ fov: 50, position: [4.8, 5.2, -5.4] }} fog={[22, 40]} orbit={false}>
      <GoodShotGame />
    </V1PlayShell>
  );
}

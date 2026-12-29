import V1PlayShell from "@/components/v1/V1PlayShell";
import { FishingGame } from "./FishingGame";

export const metadata = {
  title: "Fishing",
};

export default function FishingPage() {
  return (
    <V1PlayShell camera={{ fov: 50, position: [4, 3.2, 7] }} fog={[24, 60]} orbit={false}>
      <FishingGame />
    </V1PlayShell>
  );
}

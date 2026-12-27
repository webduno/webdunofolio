import V1PlayShell from "@/components/v1/V1PlayShell";
import { CellarWatchGame } from "./CellarWatchGame";

export const metadata = {
  title: "Cellar Watch",
};

export default function CellarWatchPage() {
  return (
    <V1PlayShell camera={{ fov: 50, position: [0, 6.4, 7.6] }} fog={[18, 32]} orbit={false}>
      <CellarWatchGame />
    </V1PlayShell>
  );
}

import V1PlayShell from "@/components/v1/V1PlayShell";
import { DockDoorGame } from "./DockDoorGame";

export const metadata = {
  title: "Dock Door",
};

export default function DockDoorPage() {
  return (
    <V1PlayShell camera={{ fov: 50, position: [0, 6.2, 7.4] }} fog={[18, 32]} orbit={false}>
      <DockDoorGame />
    </V1PlayShell>
  );
}

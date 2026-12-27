import V1PlayShell from "@/components/v1/V1PlayShell";
import { StackTowerGame } from "./StackTowerGame";

export const metadata = {
  title: "Stack Tower",
};

export default function StackTowerPage() {
  return (
    <V1PlayShell camera={{ fov: 54, position: [3, 1.6, 7.2] }} fog={[14, 34]} orbit={false}>
      <StackTowerGame />
    </V1PlayShell>
  );
}

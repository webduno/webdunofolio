import V1PlayShell from "@/components/v1/V1PlayShell";
import { BottleSortGame } from "./BottleSortGame";

export const metadata = {
  title: "Fill the Bottle",
};

export default function BottleSortPage() {
  return (
    <V1PlayShell camera={{ fov: 50, position: [3, 3.4, 8] }} fog={[24, 60]} orbit={false}>
      <BottleSortGame />
    </V1PlayShell>
  );
}

import V1PlayShell from "@/components/v1/V1PlayShell";
import { ItemHallwayGame } from "../ItemHallwayGame";

export const metadata = {
  title: "Item Hallway — Composite",
};

export default function CompositeHallwayPage() {
  return (
    <V1PlayShell camera={{ fov: 88, position: [0, 2.1, 0.4] }} fog={[26, 70]} orbit={false}>
      <ItemHallwayGame groupId="composite" />
    </V1PlayShell>
  );
}

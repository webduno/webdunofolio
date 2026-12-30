import V1PlayShell from "@/components/v1/V1PlayShell";
import { ItemHallwayGame } from "../ItemHallwayGame";

export const metadata = {
  title: "Item Hallway — Shared Parts",
};

export default function SharedPartsHallwayPage() {
  return (
    <V1PlayShell camera={{ fov: 88, position: [0, 2.1, 0.4] }} fog={[26, 70]} orbit={false}>
      <ItemHallwayGame groupId="shared-parts" />
    </V1PlayShell>
  );
}

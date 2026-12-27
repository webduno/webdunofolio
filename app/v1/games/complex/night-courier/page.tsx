import V1PlayShell from "@/components/v1/V1PlayShell";
import { NightCourierGame } from "./NightCourierGame";

export const metadata = {
  title: "Night Courier",
};

export default function NightCourierPage() {
  return (
    <V1PlayShell camera={{ fov: 54, position: [0, 6.5, 5.2] }} fog={[22, 44]} orbit={false}>
      <NightCourierGame />
    </V1PlayShell>
  );
}

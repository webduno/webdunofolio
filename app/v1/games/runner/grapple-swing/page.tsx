import V1PlayShell from "@/components/v1/V1PlayShell";
import { GrappleSwingGame } from "./GrappleSwingGame";

export const metadata = {
  title: "Grapple Swing",
};

export default function GrappleSwingPage() {
  return (
    <V1PlayShell camera={{ fov: 50, position: [2.5, 5, 11] }} fog={[30, 60]} orbit={false}>
      <GrappleSwingGame />
    </V1PlayShell>
  );
}

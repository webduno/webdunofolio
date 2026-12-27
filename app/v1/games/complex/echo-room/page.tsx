import V1PlayShell from "@/components/v1/V1PlayShell";
import { EchoRoomGame } from "./EchoRoomGame";

export const metadata = {
  title: "Echo Room",
};

export default function EchoRoomPage() {
  return (
    <V1PlayShell camera={{ fov: 54, position: [0, 9, 10] }} fog={[24, 46]} orbit={false}>
      <EchoRoomGame />
    </V1PlayShell>
  );
}

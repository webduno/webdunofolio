import V1PlayShell from "@/components/v1/V1PlayShell";
import { PongGame } from "./PongGame";

export const metadata = {
  title: "Pong",
};

export default function PongPage() {
  return (
    <V1PlayShell fog={false}>
      <PongGame />
    </V1PlayShell>
  );
}

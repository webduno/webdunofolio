import type { Metadata } from "next";
import V1PlayShell from "@/components/v1/V1PlayShell";
import { MetroGreensGame } from "./MetroGreensGame";

export const metadata: Metadata = {
  title: "Metro Greens — Composite city builder",
  description:
    "A modular city builder composed from every v1 game: build by day, sell, grow, fish, and deliver by night.",
};

export default function Page() {
  return (
    <V1PlayShell camera={{ fov: 50, position: [4, 5, 9] }} fog={[28, 70]} orbit={false} hemisphere={0.85}>
      <MetroGreensGame />
    </V1PlayShell>
  );
}

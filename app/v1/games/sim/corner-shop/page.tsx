import V1PlayShell from "@/components/v1/V1PlayShell";
import { CornerShopGame } from "./CornerShopGame";

export const metadata = {
  title: "Corner Shop",
};

export default function CornerShopPage() {
  return (
    <V1PlayShell camera={{ fov: 50, position: [5.5, 3, -9.5] }} fog={[30, 70]} orbit={false}>
      <CornerShopGame />
    </V1PlayShell>
  );
}

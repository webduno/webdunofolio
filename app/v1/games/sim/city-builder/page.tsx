import V1PlayShell from "@/components/v1/V1PlayShell";
import { CityBuilderGame } from "./CityBuilderGame";

export const metadata = {
  title: "City Builder",
};

export default function CityBuilderPage() {
  return (
    <V1PlayShell camera={{ fov: 50, position: [4, 5, 9] }} fog={[28, 70]} orbit={false}>
      <CityBuilderGame />
    </V1PlayShell>
  );
}

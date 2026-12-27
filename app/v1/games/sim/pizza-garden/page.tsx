import V1PlayShell from "@/components/v1/V1PlayShell";
import { PizzaGardenGame } from "./PizzaGardenGame";

export const metadata = {
  title: "Pizza Garden",
};

export default function PizzaGardenPage() {
  return (
    <V1PlayShell camera={{ fov: 50, position: [5.5, 3, -9.5] }} fog={[30, 70]} orbit={false}>
      <PizzaGardenGame />
    </V1PlayShell>
  );
}

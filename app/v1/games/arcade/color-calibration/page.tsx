import V1PlayShell from "@/components/v1/V1PlayShell";
import { ColorCalibrationGame } from "./ColorCalibrationGame";

export const metadata = {
  title: "Color Calibration",
};

export default function ColorCalibrationPage() {
  return (
    <V1PlayShell camera={{ fov: 50, position: [0.2, 1.7, 4.1] }} fog={[10, 22]} orbit={false}>
      <ColorCalibrationGame />
    </V1PlayShell>
  );
}

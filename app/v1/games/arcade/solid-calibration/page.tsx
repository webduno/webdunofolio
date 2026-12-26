import V1PlayShell from "@/components/v1/V1PlayShell";
import { SolidCalibrationGame } from "./SolidCalibrationGame";

export const metadata = {
  title: "Solid Calibration",
};

export default function SolidCalibrationPage() {
  return (
    <V1PlayShell camera={{ fov: 48, position: [0, 2.8, 5.2] }} fog={[12, 24]} orbit={false}>
      <SolidCalibrationGame />
    </V1PlayShell>
  );
}

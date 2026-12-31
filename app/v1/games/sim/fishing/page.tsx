import V1PlayShell from "@/components/v1/V1PlayShell";
import { FishingGame } from "./FishingGame";
import styles from "./fishing.module.css";

export const metadata = {
  title: "Fishing",
};

export default function FishingPage() {
  return (
    <V1PlayShell
      camera={{ fov: 50, position: [4, 3.2, 7] }}
      fog={[24, 60]}
      orbit={false}
      // Lift the shared snackbar ("Caught Bass +53", ...) above the bottom buttons.
      snackbarClassName={styles.snackbarLift}
    >
      <FishingGame />
    </V1PlayShell>
  );
}

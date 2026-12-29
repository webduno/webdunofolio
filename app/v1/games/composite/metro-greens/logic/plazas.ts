// plazas — echo pressure plates for park/plaza bonuses.
// Pattern: complex/echo-room/EchoRoomGame.tsx plates + echo conductors.
// Standing on a plaza plate charges an echo; charged echoes raise the
// happiness the square contributes to the night report.

export type Plate = {
  id: number;
  x: number;
  z: number;
  charge: number; // 0..1, filled while a citizen stands on it
};

export const PLATE_CHARGE_SECONDS = 1.5;

export function plateBonus(plates: Plate[]) {
  return plates.reduce((bonus, plate) => bonus + plate.charge * 2, 0);
}

export function stepPlates(plates: Plate[], occupiedIds: Set<number>, dt: number) {
  for (const plate of plates) {
    const delta = dt / PLATE_CHARGE_SECONDS;
    plate.charge = occupiedIds.has(plate.id)
      ? Math.min(1, plate.charge + delta)
      : Math.max(0, plate.charge - delta * 0.5);
  }
}

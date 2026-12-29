// festival — the quota-met bonus round, Fill the Bottle style.
// Pattern: arcade/bottle-sort/BottleBowling.tsx + bottleBowlingLogic.ts.
// After a level quota is met, one bonus roll pays out before Next level.

export type Prize = { id: string; label: string; cash: number };

export const PRIZES: Prize[] = [
  { id: "coins", label: "Coin shower", cash: 15 },
  { id: "crate", label: "Crate bonus", cash: 25 },
  { id: "jackpot", label: "Festival jackpot", cash: 60 },
];

export function prizeForRoll(roll: number): Prize {
  // roll is a 0..1 luck value from the bonus mini-game.
  if (roll >= 0.9) return PRIZES[2];
  if (roll >= 0.55) return PRIZES[1];
  return PRIZES[0];
}

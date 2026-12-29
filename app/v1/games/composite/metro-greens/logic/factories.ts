// factories — a Factory tile runs Robot Queue's program-the-robot mini-game.
// Pattern: complex/robot-queue/RobotQueueGame.tsx (command queue, stepAnim).
// Queue the bot's moves, run the program, crates ship for cash.

export type BotCommand = "left" | "right" | "up" | "down" | "grab";

export type BotProgram = {
  steps: BotCommand[];
  running: boolean;
  cursor: number;
};

export function emptyProgram(): BotProgram {
  return { steps: [], running: false, cursor: 0 };
}

export function programPayout(steps: BotCommand[]) {
  // One crate per grab; longer correct programs pay a small bonus.
  const grabs = steps.filter((step) => step === "grab").length;
  return grabs * 8 + Math.max(0, steps.length - 3) * 2;
}

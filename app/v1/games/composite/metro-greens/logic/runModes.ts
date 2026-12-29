// runModes — sprint / week / endless configs and per-mode bests.
// Pattern: cornerShopEconomy.ts RUN_MODES + cityBuilderEconomy.ts run modes.

export type RunMode = "sprint" | "week" | "endless";

export type Bests = Partial<Record<RunMode, number>>;

export const RUN_MODES: { id: RunMode; label: string; blurb: string; days: number | null }[] = [
  { id: "sprint", label: "3-Day Sprint", blurb: "Fast run", days: 3 },
  { id: "week", label: "7-Day Week", blurb: "The classic week", days: 7 },
  { id: "endless", label: "Endless", blurb: "No finish — how far can you get?", days: null },
];

export type Save = { city: unknown; tool: string; bests?: Bests };

export function isRunMode(value: unknown): value is RunMode {
  return value === "sprint" || value === "week" || value === "endless";
}

export function modeDays(mode: RunMode) {
  return RUN_MODES.find((entry) => entry.id === mode)?.days ?? null;
}

export function isFinalDay(mode: RunMode, day: number) {
  const days = modeDays(mode);
  return days !== null && day >= days;
}

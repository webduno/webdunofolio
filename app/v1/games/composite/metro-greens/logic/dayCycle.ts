// dayCycle — the single "day" phase (PC clock 07:00–19:00), the night
// closing recap, and the next morning.
// Pattern: City Builder closing recap (lines with timers/acts) + Corner Shop
// rentFor(day). The component feeds a NightReport in and reads recap lines out.

import type { NightReport } from "./cityGrid";
import { isFinalDay, type RunMode } from "./runModes";

export type Phase = "start" | "day" | "closing" | "over" | "clear";

export type RecapLine = { text: string; sound?: string; act?: () => void };

export const RECAP_START = 1.2;
export const RECAP_GAP = 1.1;
export const RECAP_HOLD = 2.4;

// Nightly rent on top of building upkeep; deeper into a run it gets pricier.
export function rentFor(day: number, mode: RunMode) {
  const base = 4 + day * 2;
  return mode === "endless" && day > 7 ? base + (day - 7) * 2 : base;
}

// The city must cover rent + upkeep every night or the run ends bankrupt.
export function closingLines(report: NightReport, rent: number, day: number, mode: RunMode): RecapLine[] {
  const lines: RecapLine[] = [
    { text: `Night ${day} — income ${report.income} · upkeep ${report.upkeep + rent}`, sound: "coins" },
    { text: `Population ${report.population} · jobs ${report.jobs} · happiness ${report.happiness}` },
  ];
  if (report.net - rent >= 0 && isFinalDay(mode, day)) {
    lines.push({ text: "The week is yours.", sound: "cheer" });
  }
  return lines;
}

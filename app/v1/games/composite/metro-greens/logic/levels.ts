// levels — named levels: a goal plus a budget, scaled past the authored set.
// Pattern (SOUL.md Levels): one levelConfig(level) returns the config for any
// level number; authored levels first, then +N scaling endlessly.

export type LevelConfig = {
  level: number;
  name: string;
  goal: string;
  // Cash the district must hold at closing to clear.
  cashGoal: number;
  // Happiness floor at closing to clear.
  happinessFloor: number;
};

const AUTHORED: LevelConfig[] = [
  { level: 1, name: "First Streets", goal: "Hold 80 cash at closing", cashGoal: 80, happinessFloor: 0 },
  { level: 2, name: "Busy Corner", goal: "Hold 140 cash, happiness 50+", cashGoal: 140, happinessFloor: 50 },
  { level: 3, name: "Harbor Town", goal: "Hold 220 cash, happiness 60+", cashGoal: 220, happinessFloor: 60 },
];

export function levelConfig(level: number): LevelConfig {
  if (level <= AUTHORED.length) return AUTHORED[level - 1];
  const extra = level - AUTHORED.length;
  return {
    level,
    name: `District +${extra}`,
    goal: `Hold ${220 + extra * 60} cash`,
    cashGoal: 220 + extra * 60,
    happinessFloor: 60 + extra * 2,
  };
}

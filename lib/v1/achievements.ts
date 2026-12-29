// achievements — the shared trophy shelf for every v1 game.
// Pattern: lib/v1/storage.ts (v1: prefix, read/write with fallbacks), kept
// pure here so any game can call unlockAchievements() from its own loop.
//
// One record under "v1:achievements" (the colon keeps it out of
// listGameProgress, which treats every other v1: key as a game record):
//
//   { unlocked: { [achievementId]: number /* epoch ms when earned */ } }
//
// Definitions live in ACHIEVEMENTS below: a stable id, the game it belongs
// to (null = site-wide), a name, a one-line how-to, an icon, and a tier
// (bronze/silver/gold/platinum — worth 10/25/50/100 points). Games unlock
// by id; unlockAchievements also evaluates the derived site-wide badges
// (halfway, explorer, completionist) and dispatches each fresh trophy as
// a window event, which AchievementToast (mounted in the root layout)
// renders as a popup — so games never announce trophies themselves.
//
// Adding an achievement to a game: add a row here, then call
// unlockAchievements([...ids]) at the moment the feat happens. Done.

import { V1_GAMES } from "./catalog";
import { gameStorageKey, listGameProgress } from "./storage";

export type AchievementTier = "bronze" | "silver" | "gold" | "platinum";

export const TIER_POINTS: Record<AchievementTier, number> = {
  bronze: 10,
  silver: 25,
  gold: 50,
  platinum: 100,
};

export const TIER_LABELS: Record<AchievementTier, string> = {
  bronze: "Bronze",
  silver: "Silver",
  gold: "Gold",
  platinum: "Platinum",
};

export type AchievementDef = {
  id: string;
  gameId: string | null; // null = site-wide
  name: string;
  how: string; // one line: how to earn it
  icon: string; // short glyph shown on the badge
  tier: AchievementTier;
};

export const ACHIEVEMENTS: AchievementDef[] = [
  // ---- Redstone Lab ----
  {
    id: "rs-first-spark",
    gameId: "redstone-lab",
    name: "First Spark",
    how: "Clear any Redstone Lab level",
    icon: "⚡",
    tier: "bronze",
  },
  {
    id: "rs-dark-room",
    gameId: "redstone-lab",
    name: "Dark Room",
    how: "Clear a level whose lamp is behind a NOT gate (Level 4)",
    icon: "🌑",
    tier: "bronze",
  },
  {
    id: "rs-double-lock",
    gameId: "redstone-lab",
    name: "Double Lock",
    how: "Light a lamp through an AND gate (Level 7)",
    icon: "🔒",
    tier: "silver",
  },
  {
    id: "rs-either-or",
    gameId: "redstone-lab",
    name: "Either / Or",
    how: "Light a lamp through an XOR gate (Level 8)",
    icon: "⊕",
    tier: "silver",
  },
  {
    id: "rs-vault",
    gameId: "redstone-lab",
    name: "The Vault",
    how: "Clear the AND-feeds-NOT vault (Level 11)",
    icon: "🏦",
    tier: "gold",
  },
  {
    id: "rs-grand-circuit",
    gameId: "redstone-lab",
    name: "Grand Circuit",
    how: "Clear the Grand Circuit (Level 12)",
    icon: "🏆",
    tier: "platinum",
  },
  {
    id: "rs-clean-solve",
    gameId: "redstone-lab",
    name: "Clean Solve",
    how: "Clear a level with at least $20 left unspent",
    icon: "💎",
    tier: "silver",
  },
  {
    id: "rs-master-builder",
    gameId: "redstone-lab",
    name: "Master Builder",
    how: "Reach level 5 in Redstone Lab",
    icon: "🧱",
    tier: "bronze",
  },
  {
    id: "rs-circuit-bend",
    gameId: "redstone-lab",
    name: "Circuit Bender",
    how: "Reach level 10 in Redstone Lab",
    icon: "🌀",
    tier: "gold",
  },
  {
    id: "rs-camera-tour",
    gameId: "redstone-lab",
    name: "Camera Tour",
    how: "View the board from Top, Iso and Side in Redstone Lab",
    icon: "📷",
    tier: "bronze",
  },
  {
    id: "rs-flip-flop",
    gameId: "redstone-lab",
    name: "Flip Flop",
    how: "Flip a placed switch or lever 10 times in Redstone Lab",
    icon: "🔀",
    tier: "bronze",
  },
  // ---- Site-wide (called directly by games) ----
  {
    id: "site-first-step",
    gameId: null,
    name: "First Step",
    how: "Clear level 1 of any game that tracks progress",
    icon: "👣",
    tier: "bronze",
  },
  {
    id: "site-decade",
    gameId: null,
    name: "Decade",
    how: "Reach level 10 of any game",
    icon: "🔟",
    tier: "silver",
  },
  // ---- Site-wide (derived automatically — see derivedToUnlock) ----
  {
    id: "site-explorer",
    gameId: null,
    name: "Explorer",
    how: "Play at least 3 different games",
    icon: "🧭",
    tier: "bronze",
  },
  {
    id: "site-halfway",
    gameId: null,
    name: "Halfway There",
    how: "Earn half of all achievements on the shelf",
    icon: "🏁",
    tier: "gold",
  },
  {
    id: "site-completionist",
    gameId: null,
    name: "Completionist",
    how: "Earn every achievement of a single game",
    icon: "👑",
    tier: "platinum",
  },
];

export type AchievementState = Record<string, number>;

// Window event fired once per newly-unlocked trophy; AchievementToast
// listens. Detail is the full definition.
export const ACHIEVEMENT_UNLOCKED_EVENT = "v1:achievement-unlocked";

const ACHIEVEMENTS_KEY = "v1:achievements";

function canUseStorage() {
  return typeof window !== "undefined";
}

export function achievementById(id: string): AchievementDef | undefined {
  return ACHIEVEMENTS.find((achievement) => achievement.id === id);
}

export function achievementsForGame(gameId: string): AchievementDef[] {
  return ACHIEVEMENTS.filter((achievement) => achievement.gameId === gameId);
}

export function readAchievements(): AchievementState {
  if (!canUseStorage()) return {};
  try {
    const raw = window.localStorage.getItem(ACHIEVEMENTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as { unlocked?: unknown };
    if (!parsed || typeof parsed !== "object" || !parsed.unlocked) return {};
    const unlocked = parsed.unlocked as Record<string, unknown>;
    const state: AchievementState = {};
    for (const [id, at] of Object.entries(unlocked)) {
      if (typeof at === "number" && achievementById(id)) state[id] = at;
    }
    return state;
  } catch {
    return {};
  }
}

function writeAchievements(state: AchievementState) {
  if (!canUseStorage()) return;
  try {
    window.localStorage.setItem(ACHIEVEMENTS_KEY, JSON.stringify({ unlocked: state }));
  } catch {
    // Storage can be full or blocked. Trophies just won't persist.
  }
}

export function hasAchievement(id: string): boolean {
  return id in readAchievements();
}

export function earnedCount(state: AchievementState = readAchievements()): number {
  return Object.keys(state).length;
}

export function earnedPoints(state: AchievementState = readAchievements()): number {
  let points = 0;
  for (const id of Object.keys(state)) {
    const def = achievementById(id);
    if (def) points += TIER_POINTS[def.tier];
  }
  return points;
}

export function tierCounts(state: AchievementState = readAchievements()): Record<AchievementTier, number> {
  const counts: Record<AchievementTier, number> = { bronze: 0, silver: 0, gold: 0, platinum: 0 };
  for (const id of Object.keys(state)) {
    const def = achievementById(id);
    if (def) counts[def.tier] += 1;
  }
  return counts;
}

// Derived site-wide badges: satisfied by the shelf as a whole, so they
// unlock themselves inside unlockAchievements. Pure over (state,
// gamesPlayed) so any caller — or a future server — can evaluate it.
export function derivedToUnlock(state: AchievementState, gamesPlayed: number): string[] {
  const out: string[] = [];
  const ids = ACHIEVEMENTS.map((achievement) => achievement.id);
  const earned = ids.filter((id) => id in state).length;
  if (earned >= Math.ceil(ids.length / 2)) out.push("site-halfway");
  if (gamesPlayed >= 3) out.push("site-explorer");
  // Completionist: every achievement of any one game.
  const byGame = new Map<string, string[]>();
  for (const def of ACHIEVEMENTS) {
    if (!def.gameId) continue;
    const list = byGame.get(def.gameId) ?? [];
    list.push(def.id);
    byGame.set(def.gameId, list);
  }
  for (const list of byGame.values()) {
    if (list.length > 0 && list.every((id) => id in state)) {
      out.push("site-completionist");
      break;
    }
  }
  return out.filter((id) => !(id in state));
}

function dispatchUnlocked(fresh: AchievementDef[]) {
  if (typeof window === "undefined") return;
  for (const def of fresh) {
    try {
      window.dispatchEvent(new CustomEvent(ACHIEVEMENT_UNLOCKED_EVENT, { detail: def }));
    } catch {
      // No listener, no problem — the trophy is saved either way.
    }
  }
}

// Unlock the given ids (ids not in the registry are ignored), then let the
// derived site-wide badges unlock themselves. Returns the definitions
// that were newly unlocked.
export function unlockAchievements(ids: string[]): AchievementDef[] {
  const state = readAchievements();
  const fresh: AchievementDef[] = [];
  const add = (id: string) => {
    const def = achievementById(id);
    if (!def || id in state) return false;
    state[id] = Date.now();
    fresh.push(def);
    return true;
  };
  for (const id of ids) add(id);
  // Derived badges can unlock derived badges (halfway counts everything),
  // so loop until the shelf stops changing.
  let added = true;
  let guard = 0;
  while (added && guard < 4) {
    added = false;
    guard += 1;
    for (const id of derivedToUnlock(state, listGameProgress().length)) {
      if (add(id)) added = true;
    }
  }
  if (fresh.length > 0) {
    writeAchievements(state);
    dispatchUnlocked(fresh);
  }
  return fresh;
}

export function gameTitle(gameId: string | null): string {
  if (!gameId) return "Everywhere";
  return V1_GAMES.find((game) => game.id === gameId)?.title ?? gameId;
}

// The storage key games already persist under, re-exported so achievement
// code never hardcodes the prefix twice.
export { gameStorageKey };

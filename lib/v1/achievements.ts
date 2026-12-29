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
// Game-specific rows are unlocked directly by that game; rows under the
// "Site-wide (derived…)" banner have no game caller — derivedToUnlock
// evaluates them from the whole shelf (trophy count, games played,
// best/progress highs) inside every unlockAchievements call. The
// /v1/achievements page also offers a 3D trophy tree (app/v1/achievements/
// TrophyTree.tsx) that lays these rows out by game and tier.

import { V1_GAMES } from "./catalog";
import { gameStorageKey, listGameProgress, type GameProgress } from "./storage";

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
  {
    id: "rs-long-haul",
    gameId: "redstone-lab",
    name: "Long Haul",
    how: "Clear Long Haul (Level 2) — route around the wall with a repeater",
    icon: "🛣️",
    tier: "bronze",
  },
  {
    id: "rs-twin-lamps",
    gameId: "redstone-lab",
    name: "Twin Lamps",
    how: "Clear Twin Lamps (Level 3) — one source, two lamps",
    icon: "🪔",
    tier: "bronze",
  },
  {
    id: "rs-signal-relay",
    gameId: "redstone-lab",
    name: "Signal Relay",
    how: "Clear Signal Relay (Level 5) — snake through both wall gaps",
    icon: "📡",
    tier: "silver",
  },
  {
    id: "rs-caldera",
    gameId: "redstone-lab",
    name: "Caldera",
    how: "Clear Caldera (Level 6) — light all three lamps",
    icon: "🌋",
    tier: "silver",
  },
  {
    id: "rs-locked-out",
    gameId: "redstone-lab",
    name: "Locked Out",
    how: "Clear Locked Out (Level 9) — split one source into an AND gate",
    icon: "🚪",
    tier: "silver",
  },
  {
    id: "rs-double-dark",
    gameId: "redstone-lab",
    name: "Double Dark",
    how: "Clear Double Dark (Level 10) — kill both feeds to the NOT gate",
    icon: "🌚",
    tier: "gold",
  },
  {
    id: "rs-thrifty",
    gameId: "redstone-lab",
    name: "Thrifty",
    how: "Clear a level on a $5 budget (Dark Room or Double Dark)",
    icon: "🪙",
    tier: "gold",
  },
  {
    id: "rs-spin-doctor",
    gameId: "redstone-lab",
    name: "Spin Doctor",
    how: "Turn on auto-spin in Redstone Lab",
    icon: "🌀",
    tier: "bronze",
  },
  {
    id: "rs-full-tour",
    gameId: "redstone-lab",
    name: "Full Tour",
    how: "Use Top, Iso, Side, free orbit and auto-spin in Redstone Lab",
    icon: "🎥",
    tier: "silver",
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
  // ---- Bottle Sort (called by BottleSortGame) ----
  {
    id: "bs-first-pour",
    gameId: "bottle-sort",
    name: "First Pour",
    how: "Sort your first bottle in Fill the Bottle",
    icon: "🧴",
    tier: "bronze",
  },
  {
    id: "bs-level-5",
    gameId: "bottle-sort",
    name: "Getting Mixed Up",
    how: "Reach level 5 in Fill the Bottle",
    icon: "🎨",
    tier: "silver",
  },
  {
    id: "bs-hidden-colors",
    gameId: "bottle-sort",
    name: "Hidden Colors",
    how: "Clear a hidden-colors level in Fill the Bottle",
    icon: "🫣",
    tier: "gold",
  },
  // ---- Stack Tower (called by StackTowerGame) ----
  {
    id: "st-first-block",
    gameId: "stack-tower",
    name: "First Block",
    how: "Clear level 1 in Stack Tower",
    icon: "🧱",
    tier: "bronze",
  },
  {
    id: "st-level-5",
    gameId: "stack-tower",
    name: "Feeling Gusty",
    how: "Clear level 5 in Stack Tower",
    icon: "💨",
    tier: "silver",
  },
  {
    id: "st-skyline",
    gameId: "stack-tower",
    name: "Skyline",
    how: "Clear level 10 in Stack Tower",
    icon: "🏙️",
    tier: "gold",
  },
  {
    id: "st-perfect",
    gameId: "stack-tower",
    name: "Perfect Fit",
    how: "Land a perfect block in Stack Tower",
    icon: "🎯",
    tier: "bronze",
  },
  // ---- Flip Skate 360 (called by FlipSkateGame) ----
  {
    id: "fs-first-kickflip",
    gameId: "flip-skate",
    name: "First Kickflip",
    how: "Land a kickflip by rolling your phone 360° in Flip Skate 360",
    icon: "🛹",
    tier: "bronze",
  },
  {
    id: "fs-first-heelflip",
    gameId: "flip-skate",
    name: "Heel Side",
    how: "Land a heelflip (roll the phone the other way) in Flip Skate 360",
    icon: "👟",
    tier: "silver",
  },
  {
    id: "fs-first-shoveit",
    gameId: "flip-skate",
    name: "Shove It",
    how: "Land a shove-it by twisting your phone in Flip Skate 360",
    icon: "↻",
    tier: "bronze",
  },
  {
    id: "fs-five-flips",
    gameId: "flip-skate",
    name: "Five Flips",
    how: "Land 5 flips in one Flip Skate 360 session",
    icon: "5️⃣",
    tier: "silver",
  },
  {
    id: "fs-ten-flips",
    gameId: "flip-skate",
    name: "Ten Flips",
    how: "Land 10 flips in one Flip Skate 360 session",
    icon: "🔟",
    tier: "gold",
  },
  // ---- Snake (called by SnakeGame) ----
  {
    id: "sn-first-snack",
    gameId: "snake",
    name: "First Snack",
    how: "Eat your first snack in Snake",
    icon: "🍎",
    tier: "bronze",
  },
  {
    id: "sn-level-1",
    gameId: "snake",
    name: "Appetite",
    how: "Advance to level 2 in Snake",
    icon: "🐍",
    tier: "silver",
  },
  {
    id: "sn-full-board",
    gameId: "snake",
    name: "Full Board",
    how: "Fill the board in Snake (eat every last cell)",
    icon: "🏆",
    tier: "platinum",
  },
  // ---- Pong (called by PongGame) ----
  {
    id: "po-first-return",
    gameId: "pong",
    name: "First Return",
    how: "Return the ball 10 times in one Pong rally",
    icon: "🏓",
    tier: "bronze",
  },
  {
    id: "po-rally-25",
    gameId: "pong",
    name: "Long Rally",
    how: "Return the ball 25 times in one Pong rally",
    icon: "↔️",
    tier: "silver",
  },
  {
    id: "po-hard-mode",
    gameId: "pong",
    name: "Hard Mode",
    how: "Start a Pong game on Hard difficulty",
    icon: "🔥",
    tier: "bronze",
  },
  {
    id: "po-score-50",
    gameId: "pong",
    name: "Paddle Master",
    how: "Score 50 points in one Pong run",
    icon: "🏆",
    tier: "gold",
  },
  // ---- Breakout (called by BreakoutGame) ----
  {
    id: "bo-first-brick",
    gameId: "breakout",
    name: "First Brick",
    how: "Smash your first brick in Breakout",
    icon: "🧱",
    tier: "bronze",
  },
  {
    id: "bo-level-5",
    gameId: "breakout",
    name: "Wall Breaker",
    how: "Reach level 5 in Breakout",
    icon: "💥",
    tier: "silver",
  },
  {
    id: "bo-perfect-board",
    gameId: "breakout",
    name: "Perfect Board",
    how: "Clear a Breakout board without losing a life",
    icon: "✨",
    tier: "gold",
  },
  {
    id: "bo-all-levels",
    gameId: "breakout",
    name: "Demolition Expert",
    how: "Clear every Breakout level",
    icon: "🏆",
    tier: "platinum",
  },
  // ---- Mini Golf (called by MiniGolfGame) ----
  {
    id: "mg-first-hole",
    gameId: "mini-golf",
    name: "First Hole",
    how: "Sink your first hole in Mini Golf",
    icon: "⛳",
    tier: "bronze",
  },
  {
    id: "mg-hole-in-1",
    gameId: "mini-golf",
    name: "Hole in One",
    how: "Sink a Mini Golf hole in a single stroke",
    icon: "🕳️",
    tier: "gold",
  },
  {
    id: "mg-course-clear",
    gameId: "mini-golf",
    name: "Course Clear",
    how: "Finish a full Mini Golf course",
    icon: "🏌️",
    tier: "silver",
  },
  {
    id: "mg-tourist",
    gameId: "mini-golf",
    name: "Golf Tourist",
    how: "Finish the Neon Night course in Mini Golf",
    icon: "🌃",
    tier: "gold",
  },
  // ---- Fishing (called by FishingGame) ----
  {
    id: "fi-first-catch",
    gameId: "fishing",
    name: "First Catch",
    how: "Land your first fish in Fishing",
    icon: "🐟",
    tier: "bronze",
  },
  {
    id: "fi-ten-caught",
    gameId: "fishing",
    name: "Old Salt",
    how: "Catch 10 fish in one Fishing run",
    icon: "🧂",
    tier: "silver",
  },
  {
    id: "fi-golden-koi",
    gameId: "fishing",
    name: "Golden Touch",
    how: "Catch the rare Golden Koi in Fishing",
    icon: "🌟",
    tier: "platinum",
  },
  {
    id: "fi-far-cast",
    gameId: "fishing",
    name: "Long Cast",
    how: "Reach the far zone with a full-power cast in Fishing",
    icon: "🎣",
    tier: "bronze",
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
    id: "site-globetrotter",
    gameId: null,
    name: "Globetrotter",
    how: "Play at least 8 different games",
    icon: "🌍",
    tier: "silver",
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
  {
    id: "site-high-scorer",
    gameId: null,
    name: "High Scorer",
    how: "Score 100 or more in any game",
    icon: "💯",
    tier: "bronze",
  },
  {
    id: "site-record-breaker",
    gameId: null,
    name: "Record Breaker",
    how: "Score 500 or more in any game",
    icon: "🚀",
    tier: "gold",
  },
  {
    id: "site-well-versed",
    gameId: null,
    name: "Well Versed",
    how: "Reach level 10 or more in two different games",
    icon: "📚",
    tier: "silver",
  },
  {
    id: "site-grand-tour",
    gameId: null,
    name: "Grand Tour",
    how: "Play at least 15 different games",
    icon: "🧳",
    tier: "gold",
  },
  {
    id: "site-quarter",
    gameId: null,
    name: "Quarter There",
    how: "Earn a quarter of all achievements on the shelf",
    icon: "🌱",
    tier: "bronze",
  },
  {
    id: "site-three-quarters",
    gameId: null,
    name: "Almost There",
    how: "Earn three-quarters of all achievements on the shelf",
    icon: "🚀",
    tier: "gold",
  },
  {
    id: "site-full-shelf",
    gameId: null,
    name: "Full Shelf",
    how: "Earn every achievement on the shelf",
    icon: "🏆",
    tier: "platinum",
  },
  {
    id: "site-legend",
    gameId: null,
    name: "Legend",
    how: "Score 1,000 or more in any game",
    icon: "👑",
    tier: "platinum",
  },
  {
    id: "site-points-500",
    gameId: null,
    name: "500 Club",
    how: "Earn 500 trophy points",
    icon: "💠",
    tier: "silver",
  },
  {
    id: "site-points-1000",
    gameId: null,
    name: "1,000 Club",
    how: "Earn 1,000 trophy points",
    icon: "💎",
    tier: "gold",
  },
  {
    id: "site-double-completionist",
    gameId: null,
    name: "Double Completionist",
    how: "Complete every achievement of two different games",
    icon: "✖️",
    tier: "platinum",
  },
  {
    id: "site-shelf-clearer",
    gameId: null,
    name: "Shelf Clearer",
    how: "Earn every achievement of every game on the shelf",
    icon: "🌌",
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
// progress) so any caller — or a future server — can evaluate it.
// `progress` is every game's stored record (best/progress highs), so a
// badge can also be earned by past play that predates the trophy.
// Completion badges count fully-earned GAMES (see the completion check at
// the bottom) rather than the shelf as a whole.
export function derivedToUnlock(state: AchievementState, progress: GameProgress[]): string[] {
  const out: string[] = [];
  const ids = ACHIEVEMENTS.map((achievement) => achievement.id);
  const earned = ids.filter((id) => id in state).length;
  if (earned >= Math.ceil(ids.length / 4)) out.push("site-quarter");
  if (earned >= Math.ceil(ids.length / 2)) out.push("site-halfway");
  if (earned >= Math.ceil((ids.length * 3) / 4)) out.push("site-three-quarters");
  if (ids.length > 0 && earned >= ids.length) out.push("site-full-shelf");
  if (progress.length >= 3) out.push("site-explorer");
  if (progress.length >= 8) out.push("site-globetrotter");
  if (progress.length >= 15) out.push("site-grand-tour");
  const bestHigh = Math.max(0, ...progress.map((row) => row.best));
  if (bestHigh >= 100) out.push("site-high-scorer");
  if (bestHigh >= 500) out.push("site-record-breaker");
  if (bestHigh >= 1000) out.push("site-legend");
  const deepGames = progress.filter((row) => row.progress >= 10).length;
  if (deepGames >= 2) out.push("site-well-versed");
  const points = earnedPoints(state);
  if (points >= 500) out.push("site-points-500");
  if (points >= 1000) out.push("site-points-1000");
  // Completion badges count games whose every achievement is earned.
  const byGame = new Map<string, string[]>();
  for (const def of ACHIEVEMENTS) {
    if (!def.gameId) continue;
    const list = byGame.get(def.gameId) ?? [];
    list.push(def.id);
    byGame.set(def.gameId, list);
  }
  const gameLists = [...byGame.values()];
  const completedGames = gameLists.filter(
    (list) => list.length > 0 && list.every((id) => id in state)
  ).length;
  if (completedGames >= 1) out.push("site-completionist");
  if (completedGames >= 2) out.push("site-double-completionist");
  if (gameLists.length > 0 && completedGames >= gameLists.length) out.push("site-shelf-clearer");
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
    for (const id of derivedToUnlock(state, listGameProgress())) {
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

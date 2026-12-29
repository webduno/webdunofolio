# City Builder — roadmap

Status snapshot: **playable core, no levels yet, no trophies yet.** This doc is the plan for what comes next, for this game and for the city-builder line it started. The composite follow-up is Metro Greens — see [`app/v1/games/composite/README.md`](../../../composite/README.md) for its module plan.

## Where the game is now

- **Loop:** build by day (houses/shops/parks/roads on a 6×6 grid, front rows only) → End Day → closing recap (income, upkeep, population, happiness) → next day, week complete, or bankrupt.
- **Run modes:** 3-Day Sprint, 7-Day Week, Endless — mirroring Corner Shop. Best score saved per mode; the run saves/resumes via shared storage (`v1:city-builder`).
- **Feel:** five citizens wander the board; camera eases between start/build/game-over views; Esc pause armed while playing.
- **Reuse:** the `BUILDINGS`/`TOOLS` + `nightReport` shape was copied by Redstone Lab (elements) and Metro Greens (`cityGrid.ts`) — changes here echo there.

## Gaps against SOUL.md

City Builder is a `sim` game with goals, so per `lib/v1/SOUL.md` it should have named levels, not just run modes. It also has no achievements wired in (only Redstone Lab contributes trophies today). The phases below close those gaps in dependency order.

## Phase 1 — Named levels (next)

Convert run modes into named levels with a goal + budget each, following the SOUL.md Levels pattern:

- One `levelConfig(level)` in `cityBuilderEconomy.ts` returning `{ name, days, upkeepScale, goalText }` for any level number (author ~5 named levels, then scale endlessly with a `+N` suffix).
- Clear flow: quota/goal met → level-clear screen with **Next level** and **Restart from level 1**; miss → game over naming the level and progress (e.g. `Population 12 of 18`).
- Announce with snackbars: `Level 2: Rush Hour — reach 15 citizens by day 5`.
- Save highest level reached in storage `progress` (day already does this; bump it to level).
- Difficulty by numbers only: higher upkeep scale, tighter day budget, goal grows. Core mechanic unchanged.

Metro Greens already prototypes this in `logic/levels.ts` — port the shape back, don't reinvent it.

## Phase 2 — Unlock the back rows

`BACK_ROW_LOCK = 3` locks rows 0–2 permanently so tiles stay clickable from the standing camera. Make the lock a progression reward instead of a rule:

- Earn row unlocks by population or level clear (e.g. row 2 at population 9, row 1 at 18, row 0 at level clear).
- Keep the guarantee that unlocked tiles remain clickable: the build camera already looks down enough at the front rows; verify each newly unlocked row on mobile portrait before shipping it.
- Update the locked-tile snackbar to name the next unlock condition.

Depends on Phase 1 levels (unlocks hang off level/population goals).

## Phase 3 — Achievements

Register City Builder trophies in `lib/v1/achievements.ts` and call `unlockAchievements([...])` at the feat moment (Redstone Lab is the reference wiring):

| Trophy (draft) | Condition | Tier |
| --- | --- | --- |
| First Road | Lay your first road | bronze |
| Full Street | Fill all 18 buildable tiles | silver |
| Happy Town | Reach 90% happiness at closing | silver |
| Jobs for All | House citizens == jobs for a full night | gold |
| Week Survived | Finish a 7-Day Week | gold |
| Endless Mayor | Reach day 14 in Endless | platinum |

Add `achievements` to the game's `parts` in `lib/v1/catalog.ts` when wired.

## Phase 4 — Deeper economy (optional, borrow don't build)

Systems that already exist in sibling sims and could slot in behind new tiles/tools, one pure module each (the Metro Greens pattern):

- **Shop stock & prices** from Corner Shop (`cornerShopEconomy.ts`) — a Shop tile gains a stocked shelf and a price you set.
- **Garden plots** from Pizza Garden — a Garden tile grows produce for pantry income.
- **Pond fishing** from Fishing — a Pond tile hosts the cast/nibble/reel mini-game during the day.

Each lands only if it fits the build → closing → upkeep loop without a parallel economy.

## Phase 5 — Polish

- Biome-style district reskins across long Endless runs (SOUL.md Biome chunks): tint the ground/board per day-band so week 2 doesn't look like day 1. Metro Greens' `districts.ts` is the prototype.
- Sound pass: distinct build/pop sounds per tool (SFX already exists for build/coins/clock/cheer).
- Thumbnail refresh after any camera/board change: `npm run thumbnails -- city-builder`.

## What grew out of this game: Metro Greens

Metro Greens (`app/v1/games/composite/metro-greens/`) is this loop grown up — same build-by-day rhythm, every sibling system as its own pure module. Its build order, from `app/v1/games/composite/README.md`:

1. **Core loop — done:** `cityGrid` + `dayCycle` + `runModes` + citizens + HUD.
2. **Economy depth — done:** `shops`, `gardens`/`kitchens`.
3. **Living city — done:** `traffic` + `depots` (vans + bag codes), `ponds` (fishing).
4. **Meta — partly in:** `districts` and named `levels` are wired; `festival` (quota bonus roll) is written but not yet called.
5. **Optional — stubbed:** `plazas` (echo plates), `factories` (Robot Queue mini-game), `nightWatch` (night wave defense) exist as logic modules with no gameplay wired in yet.

Rule of thumb: prove a system in Metro Greens first; port the winners back here only if the small game stays small.

## Out of scope

- Multiplayer / server saves — storage stays local (`v1:` prefix), per SOUL.md.
- New third-party libraries — no new deps without asking.
- Bigger boards than 6×6 in this game — grid growth belongs to Metro Greens.

# City Builder

City Builder is the original `sim` city-builder study in the v1 gamification project: zone a small 3D grid by day, watch citizens wander the streets, then survive each night's upkeep. It lives at `/v1/games/sim/city-builder` and is listed in `lib/v1/catalog.ts` as a playable game.

This README is the home base for the game. For the forward plan — what's done, what's next for this game, and how its systems grew into the composite game Metro Greens — see [docs/roadmap.md](./docs/roadmap.md).

## Play

| Run mode | Length | How it ends |
| --- | --- | --- |
| 3-Day Sprint | 3 days | Finish day 3, or go bankrupt |
| 7-Day Week | 7 days | Finish day 7, or go bankrupt |
| Endless | No finish line | Bankrupt (upkeep rises faster after day 7) |

Each day: build on the front half of the 6×6 board, then press **End Day**. A night recap rolls in line by line — rent and taxes earned, upkeep and city bills paid, population and happiness — and the game checks whether the treasury covers the bills. Score is cash on hand plus lifetime earnings banked; best score is kept per run mode.

## Buildings and tools

| Tool | Cost | Upkeep/night | Income/night | Effect |
| --- | --- | --- | --- | --- |
| House | $12 | $1 | $6 (+50% with a road beside it, +50% more near a park) | Houses 3 citizens |
| Shop | $20 | $2 | $14 (same road/park bonuses) | Provides 4 jobs, +1 happiness |
| Park | $8 | $1 | $0 | +4 happiness/night, boosts neighbours |
| Road | $4 | $0 | $0 | Houses/shops beside a road earn |
| Bulldoze | $2 | — | — | Clears a built tile |

A house or shop earns **nothing** unless a road sits orthogonally next to it. Parks lift town happiness and add a neighbour income bonus. Happiness also falls when housed citizens outnumber jobs and slowly with total upkeep. On top of per-building upkeep, every night charges city bills via `upkeepFor(day, mode)`.

Only rows `z >= 3` accept buildings (`BACK_ROW_LOCK = 3`): the back rows are locked on purpose so click targets stay reachable from the standing camera. The snackbar explains this when you try.

## Files

| File | Owns |
| --- | --- |
| `page.tsx` | Metadata + `V1PlayShell` (camera `fov 50`, position `[4, 5, 9]`, fog `[28, 70]`, orbit off) |
| `CityBuilderGame.tsx` | Phases (`start` → `build` → `closing` recap → `over`), city state in a ref, HUD, citizens, saves |
| `cityBuilderEconomy.ts` | Pure economy: `BUILDINGS`/`TOOLS`, `nightReport()`, `upkeepFor()`, `RUN_MODES`, `finalScore()` |
| `CityActors.tsx` | 3D tile bodies (`House`, `Shop`, `Park`, `RoadTile`), `TileHit`, `HoverTile`, `Citizen`/`Walker` |
| `city-builder.module.css` | HUD/toolbar/game-over styles (touch-safe, `user-select: none`) |
| `docs/` | Design and roadmap docs — start with [docs/roadmap.md](./docs/roadmap.md) |

Patterns borrowed elsewhere: Metro Greens (`app/v1/games/composite/`) grew this loop up into composable modules, and Redstone Lab copied the `BUILDINGS`/`TOOLS` shape for its elements. If you change a number here, check those two games still agree.

## Run it

From the repo root (`webdunofolio/`):

```bash
npm run dev
```

Then open <http://127.0.0.1:3000/v1/games/sim/city-builder>. Pick a run mode on the start board, click the blue **Play** button, build, and end the day.

## Rules for changes

Per [`lib/v1/SOUL.md`](../../../../../lib/v1/SOUL.md): keep live play state in refs and HUD in state, clamp frame delta, reuse `SolidBox`/`LowPolyPerson`/`GameHud` and shared math, keep scores integer via `toScore`/`keepBest`, keep it mobile-playable, and arm Esc pause with `usePauseGate`. Economy rules stay pure in `cityBuilderEconomy.ts` — the component only wires state → step → render.

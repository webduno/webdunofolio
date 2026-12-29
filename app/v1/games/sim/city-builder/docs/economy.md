# City Builder — economy reference

The numbers behind `cityBuilderEconomy.ts`. Pure rules only — no React, no rendering. `CityBuilderGame.tsx` wires state → step → render; this module owns the math.

## Constants

| Constant | Value | Meaning |
| --- | --- | --- |
| `GRID` | 6 | Board is 6×6 tiles (`grid[z][x]`) |
| `BACK_ROW_LOCK` | 3 | Only rows `z >= 3` accept buildings (18 buildable tiles) |
| `START_CASH` | 60 | Treasury on day 1 |
| `START_HAPPINESS` | 50 | Town starts neither thrilled nor furious |
| `BULLDOZE_COST` | 2 | Clearing a built tile |
| `ROAD_BONUS` | 1.5 | Income multiplier when a road is orthogonally adjacent |

## Buildings (`BUILDINGS`)

| id | name | cost | upkeep | income | houses | jobs | happiness |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `house` | House | 12 | 1 | 6 | 3 | 0 | 0 |
| `shop` | Shop | 20 | 2 | 14 | 0 | 4 | 1 |
| `park` | Park | 8 | 1 | 0 | 0 | 0 | 4 |
| `road` | Road | 4 | 0 | 0 | 0 | 0 | 0 |

`TOOLS` = the four buildings plus `{ id: "bulldoze", cost: 2 }`. `buildingById(id)` falls back to the first building for unknown ids.

## Night report (`nightReport(grid, happiness)`)

Walk every tile and total:

- **upkeep** — sum of per-building upkeep.
- **houses / jobs / population** — `population` is housed citizens (`houses`); workers = `min(houses, jobs)`.
- **income** — a house or shop earns `income × 1.5` only if `servedByRoad()` (an orthogonal neighbour is a road); add another `income × 0.5` if `nearPark()` (an orthogonal neighbour is a park). No road → no income at all.
- **parkBonus** — sum of park happiness (+4 each).

Happiness next:

```
happiness' = clamp(happiness + parkBonus − max(0, houses − workers) × 0.6 − upkeep × 0.05, 0, 100)
```

Unemployed citizens (housed but no job) drag happiness; upkeep itself nibbles it. `employed %` is computed for display. Returns `{ income, upkeep, houses, jobs, population, happiness, net }` with `net = income − upkeep` (before city bills — see below).

## City bills (`upkeepFor(day, mode)`)

Every night also charges city-wide bills on top of building upkeep:

- `base = 4 + day × 2`
- Endless past day 7: `base + (day − 7) × 2` (ramps faster)

Bankruptcy check in the component: `cash + net − bills < 0` ends the run.

## Run modes (`RUN_MODES`)

| id | label | days | Notes |
| --- | --- | --- | --- |
| `sprint` | 3-Day Sprint | 3 | `isFinalDay` at day 3 |
| `week` | 7-Day Week | 7 | The classic week |
| `endless` | Endless | `null` | No finish; upkeep escalates |

best score is stored per mode (`bests[mode]` inside the save); the record's top-level `best` mirrors the week best for hub/achievement readers.

## Score (`finalScore(cash, earnedTotal)`)

`max(0, cash) + earnedTotal` — cash on hand plus lifetime night income banked. Spending doesn't reduce it (earnings already banked stay banked), so big late-game towns score big even if they end broke.

## Adjacency helpers

- `tileAt(grid, x, z)` — out-of-bounds reads as `"empty"`.
- `servedByRoad(grid, x, z)` — any orthogonal neighbour is a road.
- `nearPark(grid, x, z)` — any orthogonal neighbour is a park.
- `isBuildable(z)` — `z >= BACK_ROW_LOCK`.
- `emptyGrid()`, `tileKey(x, z)` (`"${x},${z}"` React keys).

## Where else these numbers live

- Metro Greens `logic/cityGrid.ts` seeds from this file's `BUILDINGS` (garden/pond/depot/plaza/factory extend it) — keep the base four in sync.
- Redstone Lab `logic/elements.ts` copied the `BUILDINGS`/`TOOLS` array pattern for circuit elements.

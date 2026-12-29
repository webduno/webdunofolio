# City Builder — architecture

How the game is wired, following the shared v1 shape in [`lib/v1/SOUL.md`](../../../../../../lib/v1/SOUL.md): `page.tsx` mounts `V1PlayShell`, the game component owns refs (live play) + state (HUD), pure logic stays in the economy module, and actors render state.

## Flow

```mermaid
flowchart TD
    PAGE["page.tsx<br/>metadata + V1PlayShell<br/>camera fov 50 · [4,5,9] · fog [28,70] · orbit off"]
    PAGE --> SHELL["V1PlayShell → MiniGameStage<br/>Canvas · lights · fog · HUD slot · snackbar · Esc pause"]
    SHELL --> GAME["CityBuilderGame.tsx<br/>refs: city · phase · tool · recap · citizens<br/>state: view · phase · tool · crowd · bests"]
    GAME --> ECON["cityBuilderEconomy.ts (pure)<br/>BUILDINGS · TOOLS · nightReport · upkeepFor · RUN_MODES"]
    GAME --> ACT["CityActors.tsx<br/>TileBuilding · TileHit · HoverTile · Citizen"]
    GAME --> STORE["lib/v1/storage.ts<br/>v1:city-builder record<br/>best · progress(day) · save{city, tool, bests}"]
    GAME --> CORE["GameCore (useGameCore)<br/>snackbar · sfx · pausedRef"]
    SHELL --> HUD["HUD slot (useGameHudSetter)<br/>day · cash · rep · tonight · toolbar · End Day"]
```

## Phases

| Phase | What happens | Camera |
| --- | --- | --- |
| `start` | Mode pick buttons (Sprint/Week/Endless) + blue in-scene Play button; best per mode shown | Start view `[4, 5, 9]` look `[0, 0.5, -1]` |
| `build` | Tap tiles to build/bulldoze with the selected tool; citizens wander; End Day available | Play view `[0, 7.5, 9.5]` look `[0, 0, 0.5]` |
| `closing` | Night recap lines appear one by one (timers in `runRecap`); each line's `act` applies cash/happiness changes | Play view (recap board floats mid-scene) |
| `over` | Blur overlay: "Week complete" / "Sprint complete" / "Bankrupt", score + best, 2D Restart button | Over view `[-3, 7, 9]` look `[0, 0.5, -0.5]` |

`CityCamera` damps fov/position/look between views every frame (`cameraView(phase, aspect)`); mobile portrait (`aspect < 0.8`) widens fov to 62 and pulls back. Esc pause is armed with `usePauseGate(phase === "build" || phase === "closing")` and every mutating handler checks `pausedRef`.

## Day step

`endDay()` (build phase only):

1. `report = nightReport(grid, happiness)`, `bills = upkeepFor(day, mode)`, `net = report.net − bills`, `bankrupt = cash + net < 0`.
2. Build recap lines: title → income line (act: `cash += income`, `earnedTotal += income`, score recompute) → upkeep line (act: `cash −= upkeep + bills`, happiness/population update) → population/happiness line → cash-left or bankrupt line.
3. `runRecap(dt)` reveals lines on timers (`RECAP_START 1.2s`, `RECAP_GAP 1.1s`, `RECAP_HOLD 2.4s`), playing each line's sound.
4. `finishDay(bankrupt, report)` → bankrupt or final day calls `endGame(...)`; otherwise `day += 1` and back to `build`.

## Building

`tapTile(x, z)` (build phase only):

- Bulldoze tool: costs $2 if the tile is built; clears it.
- Building tool on an occupied tile: error snackbar ("bulldoze it first").
- `!isBuildable(z)`: error snackbar (back rows locked — see roadmap Phase 2).
- Otherwise: check cash, deduct, set `grid[z][x]`, play build sound, per-building tip snackbar.

Hover shows a translucent blue `HoverTile`; hit boxes (`TileHit`) exist only during `build` so taps can't land during recap/start.

## Citizens

Five `CitizenState` entries seeded per run (`seedCitizens`): each has a colour, position, facing, target tile, and wait timer. `walkCitizen` steps them toward a random target at `WALK_SPEED 1.6`, then waits 1–4s. Bodies are `LowPolyPerson` via the `Citizen` actor; positions are written straight to the Three groups in `useFrame` (no re-render per step). Citizens are ambience — they don't affect the economy.

## Persistence

One record under `v1:city-builder` (`readGameRecord`/`writeGameRecord`, legacy key migrated by `migrateLegacyGame(GAME_ID, { bestKey: "city-builder-best" })`):

- `best` — mirrors the week mode best (hub-facing).
- `progress` — current day.
- `save` — `{ city, tool, bests }` where `city` is the full `City` (mode, day, cash, happiness, score, earnedTotal, population, grid). Written on every build-phase change; cleared (`save: null`) on game over. On mount, a valid save resumes the run ("Welcome back. Day N").

Adding levels (roadmap Phase 1) should bump `progress` to the highest level reached and list `storage` — already in the catalog parts — plus `achievements` when trophies land.

## Sounds

All under `/v1/sfx/short/`: `start`, `bop` (build), `coinss`, `kash` (income), `clock` (closing), `goodbip` (recap line), `cheer` (week complete), `badbip` (upkeep/already-playing), `errorbip`, `clicky` (tool/mode pick) — played via `playSoundEffect` from `useGameCore`.

## Mobile

Toolbar buttons are `touch-action: manipulation` with `user-select: none`/`-webkit-touch-callout: none`; HUD text layers are pointer-events-none except the toolbar and buttons. The build camera widens on portrait so front-row tiles stay tappable. No keyboard input is required (pointer/tap only), but Esc pause works on desktop.

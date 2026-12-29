# Composite — games assembled from other games

`composite` is the fifth v1 category: games whose whole design is **composition**. Each composite game reuses the loops, economies, actors, and presentation tricks of the earlier categories (`arcade`, `runner`, `complex`, `sim`) and recombines them into a larger experience — instead of writing one mechanic from scratch.

The first composite game is **Metro Greens**, a city builder. It is the `sim/city-builder` loop grown up: same build-by-day rhythm, but every system is a module borrowed from a game that already proved it.

This file is the plan. It fixes the rules, the reuse map, and the module contracts before code lands, so the game can be built piece by piece without redesigning.

## Rules (inherited from SOUL.md, plus composite-specific)

- A composite game keeps the standard shape: `page.tsx` mounting `V1PlayShell`, `<Name>Game.tsx`, refs for live play, state for HUD, blue in-scene start button, game-over/level-clear blur screens, integer scores via `toScore`/`keepBest`, mobile playable, Esc-to-pause via `usePauseGate`.
- **Reuse before rewrite.** If a system exists in another game, import its logic or copy the *pattern* into a small module here — never reinvent a parallel version. Logic modules stay pure (no React) so they can be unit-reasoned and swapped.
- **One module per system.** Every borrowed system gets its own file with a single exported contract (see Module contracts). The game component only wires modules together: state → step → render.
- **No new third-party libraries.** Same stack as every other v1 game.
- New shared R3F pieces go in `components/v1` and get listed in `lib/v1/catalog.ts`; game-only pieces stay in the game folder.

## The reuse map

Metro Greens is a city builder. Each row is a system the existing games already solved, and where that system lives once composed here.

| City system | Borrowed from | Original home | Composite module |
| --- | --- | --- | --- |
| Grid, tiles, tools, build/bulldoze | City Builder (sim) | `sim/city-builder/cityBuilderEconomy.ts` | `cityGrid.ts` |
| Day cycle: day → closing recap → rent/upkeep → next day | City Builder + Corner Shop | `sim/city-builder`, `cornerShopEconomy.ts` (`rentFor`, `RUN_MODES`) | `dayCycle.ts` |
| Run modes (sprint / week / endless) + saved bests per mode | Corner Shop + City Builder | `cornerShopEconomy.ts` `RUN_MODES`, `cityBuilderEconomy.ts` | `runModes.ts` |
| Night report: income, upkeep, happiness | City Builder | `cityBuilderEconomy.ts` `nightReport` | `cityGrid.ts` + `dayCycle.ts` |
| Citizens walking the streets | City Builder | `CityBuilderGame.tsx` citizens + `CityActors.tsx` | `citizens.ts` + `CityActors.tsx` |
| Shop stock, prices, customers | Corner Shop (sim) | `cornerShopEconomy.ts` (`PRODUCTS`, `willingToPay`, `randomWant`) | `shops.ts` |
| Garden plots: grow → harvest → pantry | Pizza Garden (sim) | `pizzaGardenEconomy.ts` (`CROPS`, `emptyPlots`, `isRipe`) | `gardens.ts` |
| Cooking queue: orders → oven time → serve | Pizza Garden | `pizzaGardenEconomy.ts` (`PIZZAS`, `missingTopping`) | `kitchens.ts` |
| Fishing spot mini-game (cast → nibble → reel fight) as a park attraction | Fishing (sim) | `fishingEconomy.ts` (`startFight`, `stepFight`, zones) | `ponds.ts` |
| Delivery vans on roads (pick up → deliver → paid) | Night Courier (complex) | `nightCourierWorld.ts` (`Van`, `vanPlace`, districts) | `traffic.ts` |
| Code entry for deliveries (bag code → typed → delivered) | Dock Door (complex) | `DockDoorGame.tsx` `tryCode` | `depots.ts` |
| Pacifist pressure plates / echo conductors | Echo Room (complex) | `EchoRoomGame.tsx` plates + echoes | `plazas.ts` |
| Program-the-robot command queue as a factory mini-game | Robot Queue (complex) | `RobotQueueGame.tsx` queue + `stepAnim` | `factories.ts` |
| Wave defense of the city at night (optional mode) | Fridge Tower Defense (arcade) | `FridgeTowerGame.tsx` waves + ice | `nightWatch.ts` |
| Bowling bonus round after a quota (rewards chest) | Fill the Bottle (arcade) | `BottleBowling.tsx` + `bottleBowlingLogic.ts` | `festival.ts` |
| Biome-chunked long runs (district themes cycle by progress) | Grapple Swing (runner) | `grappleSwingWorld.ts` biomes | `districts.ts` |
| Named levels with goal + budget, Next level flow | All goal games (SOUL.md Levels) | per-game `levelConfig` / `runLevelFor` | `levels.ts` |
| Storage: best / progress / save per game | Shared | `lib/v1/storage.ts` | (via `useGameCore` + storage helpers) |
| Stage, fog, orbit, HUD slot, snackbar, pause overlay | Shared | `components/v1/MiniGameStage.tsx`, `GameCore.tsx` | (via `V1PlayShell`) |
| People, capsule walker, 3D buttons | Shared | `components/v1/{CapsuleBody,LowPolyPerson,Button3D}.tsx` | `CityActors.tsx` composes them |
| Math: clamp, damp, pick, randRange, toScore, keepBest | Shared | `lib/v1/math/scalar.js` | (imported everywhere) |

## How a composite game is assembled

```mermaid
flowchart TD
    subgraph SRC["Existing games — proven systems"]
        SIM["sim<br/>City Builder · Corner Shop<br/>Pizza Garden · Fishing"]
        CX["complex<br/>Night Courier · Dock Door<br/>Echo Room · Robot Queue"]
        ARC["arcade<br/>Fridge Tower · Fill the Bottle<br/>Bowling · Chain reactions"]
        RUN["runner<br/>Grapple Swing biomes"]
    end

    subgraph MOD["Metro Greens modules — one file per system"]
        GRID["cityGrid.ts<br/>tiles · tools · night report"]
        DAY["dayCycle.ts<br/>build → closing → upkeep → next day"]
        PEO["citizens.ts ← City Builder<br/>shops.ts ← Corner Shop"]
        FOOD["gardens.ts + kitchens.ts<br/>← Pizza Garden"]
        EXTRA["ponds.ts ← Fishing · traffic.ts ← Night Courier<br/>depots.ts ← Dock Door · plazas.ts ← Echo Room<br/>factories.ts ← Robot Queue"]
        META["districts.ts · levels.ts · runModes.ts"]
    end

    subgraph SHELL["Shared shell — untouched"]
        STAGE["V1PlayShell → MiniGameStage<br/>Canvas · fog · orbit · HUD · snackbar · Esc pause"]
        CORE["GameCore<br/>score · best · storage · sfx"]
    end

    SIM -->|"grid, day cycle, shop/garden/fishing economies"| MOD
    CX -->|"traffic, codes, plates, queues"| MOD
    ARC -->|"night defense, bonus festival"| MOD
    RUN -->|"biome chunks → districts"| MOD
    MOD --> GAME["MetroGreensGame.tsx<br/>wires modules: state → step → render"]
    STAGE --> GAME
    CORE --> GAME
```

## The loop

```mermaid
flowchart LR
    BUILD["Build phase<br/>place tiles, set prices,<br/>staff the city"] --> OPEN["Open phase<br/>citizens walk, shops sell,<br/>vans deliver, ponds fish"]
    OPEN --> CLOSE["Closing recap<br/>night report lines appear"]
    CLOSE --> UPKEEP{"Cash covers upkeep?"}
    UPKEEP -->|"yes"| NEXT["Next day<br/>district may change (biome)"]
    UPKEEP -->|"no"| OVER["Game over<br/>bankrupt — run summary"]
    NEXT --> BUILD
    BUILD -->|level goal met| CLEAR["Level clear<br/>Next district / Restart"]
    CLEAR --> BUILD
```

- **Short-term goal:** fill today's orders — shoppers served, pizzas baked, deliveries made, fish landed.
- **Reward:** cash + reputation; both feed the next day's prices and upkeep.
- **Long-term goal:** survive the run mode (3-day sprint, 7-day week, endless) and bank the best score; each level is a district with a quota.

## Module contracts

Each module is a pure `.ts` file exporting types + step/pure functions only. The game component owns refs/state and calls `stepX(state, dt)` once per frame; actors render state. Swapping a system means replacing one file.

| Module | Owns | Key exports (planned) | Source pattern |
| --- | --- | --- | --- |
| `cityGrid.ts` | Tiles, tools, adjacency, night report | `TileKind`, `TOOLS`, `nightReport()`, `servedByRoad()` | `cityBuilderEconomy.ts` |
| `dayCycle.ts` | Phase machine + recap lines + rent | `Phase`, `runRecap()`, `rentFor()` | City Builder closing + Corner Shop `rentFor` |
| `runModes.ts` | Sprint/week/endless config + bests | `RUN_MODES`, `modeDays()`, `isFinalDay()` | `cornerShopEconomy.ts` |
| `citizens.ts` | Walking crowd state | `CitizenState`, `walkCitizen()`, `spawnCitizen()` | City Builder citizens |
| `shops.ts` | City shop stock/prices/customers | `PRODUCTS`, `randomWant()`, `willingToPay()` | `cornerShopEconomy.ts` |
| `gardens.ts` | Plots, crops, pantry | `CROPS`, `emptyPlots()`, `isRipe()` | `pizzaGardenEconomy.ts` |
| `kitchens.ts` | Pizza orders + oven queue | `PIZZAS`, `missingTopping()` | `pizzaGardenEconomy.ts` |
| `ponds.ts` | Park pond fishing mini-game | `startFight()`, `stepFight()`, zones | `fishingEconomy.ts` |
| `traffic.ts` | Road vans: spawn, move, deliver, pay | `Van`, `vanPlace()`, `stepTraffic()` | `nightCourierWorld.ts` |
| `depots.ts` | Delivery codes at the depot | bag code state, `tryCode()` | `DockDoorGame.tsx` |
| `plazas.ts` | Echo plates for park bonuses | plate/echo state | `EchoRoomGame.tsx` |
| `factories.ts` | Robot queue mini-game (bonus cash) | queue step machine | `RobotQueueGame.tsx` |
| `nightWatch.ts` | Optional night wave defense | wave spawner + freeze | `FridgeTowerGame.tsx` |
| `festival.ts` | Quota-met bonus round entry/exit | prize table | `BottleBowling.tsx` |
| `districts.ts` | Biome-style district theming by progress | `DISTRICTS`, `districtForProgress()` | `grappleSwingWorld.ts` |
| `levels.ts` | Named levels: goal + budget, scaling | `levelConfig(level)` | SOUL.md Levels pattern |

Actors (`CityActors.tsx`) compose shared pieces (`SolidBox`, `CapsuleBody`, `LowPolyPerson`, `Button3D`) into tile buildings, citizens, vans, and props — no new shared component unless another game needs it too.

## Folder layout

```text
app/v1/games/composite/
  README.md                  this plan
  metro-greens/
    page.tsx                 metadata + V1PlayShell (camera/fog/orbit)
    MetroGreensGame.tsx      wiring only: state, step calls, HUD phases
    metro-greens.module.css  HUD / overlay styles (pause/port of sim patterns)
    logic/
      cityGrid.ts  dayCycle.ts  runModes.ts  districts.ts  levels.ts
      citizens.ts  shops.ts    gardens.ts   kitchens.ts   ponds.ts
      traffic.ts   depots.ts   plazas.ts    factories.ts  nightWatch.ts  festival.ts
    actors/
      CityActors.tsx         tile buildings, citizens, vans, props
```

## Build order

1. **Core loop (slice 1 — done):** `cityGrid` + `dayCycle` + `runModes` + citizens + HUD phases — a playable city builder identical in feel to `sim/city-builder`, proving the module seams.
2. **Economy depth (slice 2 — done):** `shops`, `gardens`/`kitchens` (Corner Shop + Pizza Garden economies drive daily income/reputation). Build → morning desk (buy packs, set prices, plant/water/harvest, big oven) → Open Day (serve shoppers & diners for cash + rep) → closing recap folds sim earnings into the night report; spoils perish and gardens grow overnight.
3. **Living city (slice 3 — done):** `traffic` + `depots` (Night Courier vans circle the ring roads during Open Day; type each waiting van's bag code at the dispatch desk — wrong code buzzes, right code dispatches and pays on delivery, priority bags add open seconds) and `ponds` (Fishing mini-game on Pond tiles: hold Cast to charge power by zone, release, wait for the nibble, set the hook, then hold-to-reel through surges; landed fish sell for cash + rep). Both fold into the closing recap alongside shops/kitchens.
4. **Meta:** `districts` (biome cycling), `levels` (named goals), `festival` bonus round.
5. **Optional systems:** `plazas`, `factories`, `nightWatch` — each lands behind its own tile/tool so it can be cut without touching the core loop.

Each slice ends playable: start button → build/open phases → recap → next day/game over, with Esc pause armed throughout.

# Report 01 — Games, Categories, Parts & Routes (In-Depth)

> **Scope:** everything under `webdunofolio/app/v1/games/**` cross-checked against
> `webdunofolio/lib/v1/catalog.ts` (`V1_CATEGORIES`, `V1_GAMES`, `V1_SHARED_PARTS`).
> Catalog says it, disk says it — both agree (see §7).
> **Deleted:** the `r3f` / "React Three Fiber" category was removed from
> `V1_CATEGORIES` (it was empty — see §2). `stack: "r3f"` and the `r3f-stage`
> part remain: that's the **tech**, not a category.

---

## 1. Executive summary

| Metric | Value |
|---|---|
| Defined categories (`V1_CATEGORIES`) | **4** (`arcade`, `runner`, `complex`, `sim`) |
| Catalog games (`V1_GAMES`) | **26** |
| On-disk game folders | **26** (perfect 1:1 with catalog) |
| Games with a `page.tsx` mounting `V1PlayShell` | **26 / 26** |
| Games whose catalog `href` resolves to a real folder | **26 / 26** |
| Total game files (tsx + ts + css + json) | **109** |
| Total lines (all game code + data) | **29,025** |
| Code lines only (`.ts`/`.tsx`/`.css`, excl. JSON data) | **27,122** |
| JSON data lines (only `type-battle`) | **1,903** |
| Categories with **no** games | **0** — every category has ≥ 3 games |
| Games with `status: "playable"` | **26 / 26** |
| Stacks in use | **1** — all `"r3f"` (no vanilla-Three game yet) |
| Categories removed | `r3f` (React Three Fiber) — was defined, 0 games filed under it |

**Headline:** arcade is more than half the library (14/26). Sim is the smallest by
count but the heaviest per game (1,495 avg lines). Every category is now
populated; nothing dangles.

---

## 2. What was removed: the `r3f` category (and what was NOT)

| `r3f` entry | Before | After |
|---|---|---|
| `V1_CATEGORIES` row | `{ id: "r3f", title: "React Three Fiber", … }` | **deleted** |
| `lib/v1/SOUL.md` line | "`arcade`, `runner`, `r3f`, `complex`, and `sim`" | "`arcade`, `runner`, `complex`, and `sim`" |
| Games filed under it | **0** | n/a (nothing to migrate) |
| `stack: "r3f"` on each game | present on all 26 | **kept** — it's the rendering stack |
| `r3f-stage` part id | used by all 26 games | **kept** — shared part, not a category |
| Hub sections (`app/v1/page.tsx` maps `V1_CATEGORIES`) | rendered an empty "React Three Fiber" section | now renders exactly the 4 headed sections |

Why it was empty and why removing it is safe: `r3f` described the **stack**, and
every game uses that stack, so no game could ever be uniquely "r3f-category".
The category is gone; the stack label stays on every game row.

---

## 3. Category rollup (in-depth)

| # | Category id | Title | Games | Share | Files | Lines (all) | Code lines | Avg / game | Biggest game | Smallest game | w/ storage | w/ keyboard | w/ pointer | Distinct parts |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `arcade` | Arcade | 14 | 53.8% | 55 | 15,525 | 13,622 | 1,109 | Text Typing Battle (2,247*) | Pong (317) | 5 | 6 | 9 | 13 |
| 2 | `complex` | Complex | 5 | 19.2% | 23 | 5,434 | 5,434 | 1,087 | Robot Queue (1,307) | Echo Room (927) | 1 | 4 | 5 | 9 |
| 3 | `sim` | Sim | 4 | 15.4% | 20 | 5,980 | 5,980 | 1,495 | Pizza Garden (1,881) | Fishing (1,139) | 4 | 0 | 4 | 9 |
| 4 | `runner` | Runner | 3 | 11.5% | 11 | 2,086 | 2,086 | 695 | Grapple Swing (819) | Lane Runner (617) | 1 | 3 | 2 | 11 |
| | **Total** | | **26** | **100%** | **109** | **29,025** | **27,122** | **1,116** | | | **11** | **13** | **20** | **20 distinct** |

\\* Type Battle's 2,247 includes 1,903 JSON data lines; its code is only 344 lines.

Reading the rollup:

- **Arcade (14)** dominates by count and total lines but its average (1,109) is
  mid-pack because it contains both the tiniest games (Pong 317, Breakout 323)
  and the data-heaviest (Type Battle).
- **Sim (4)** is the only category where *every* game uses `storage` (4/4) and
  the only one with **zero keyboard** games — all pointer-driven management.
- **Runner (3)** is the smallest category and the lightest per game (695 avg),
  yet it has *all three* of its games on keyboard and the widest part spread
  (11 distinct parts across just 3 games).
- **Complex (5)** is pointer-heavy (5/5) and keyboard-heavy (4/5) but only 1/5
  persists via `storage` — most complex games are session runs, not saves.

---

## 4. Master inventory — every game, route, stack, parts, and code size

Source of truth for ids/titles/categories/stacks/parts: `V1_GAMES` in
`catalog.ts`. File counts and line counts: measured on disk 2026-12-29.

| # | Title | Id | Category | Route (`href`) | Stack | Status | Parts (n) | Shared parts used | Files | Lines | Code lines | Composition | `page.tsx` | Storage? | Controls |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Pong | `pong` | arcade | `/v1/games/arcade/pong` | r3f | playable | 3 | r3f-stage, paddle, ball | 2 | 317 | 317 | 2 tsx · 0 ts · 0 css | ✓ | — | — |
| 2 | Breakout | `breakout` | arcade | `/v1/games/arcade/breakout` | r3f | playable | 4 | r3f-stage, paddle, ball, bricks | 2 | 323 | 323 | 2 tsx · 0 ts · 0 css | ✓ | — | — |
| 3 | Fridge Tower Defense | `fridge-tower` | arcade | `/v1/games/arcade/fridge-tower` | r3f | playable | 2 | r3f-stage, storage | 3 | 938 | 938 | 2 tsx · 0 ts · 1 css | ✓ | yes | — |
| 4 | Text Typing Battle | `type-battle` | arcade | `/v1/games/arcade/type-battle` | r3f | playable | 1 | r3f-stage | 4 | 2,247 | 344 | 2 tsx · 0 ts · 0 css · 2 json | ✓ | — | — |
| 5 | Lane Runner | `lane-runner` | runner | `/v1/games/runner/lane-runner` | r3f | playable | 8 | r3f-stage, lane-mover, spawner, chase-camera, keyboard, solid-box, pointer, game-hud | 3 | 617 | 617 | 2 tsx · 0 ts · 1 css | ✓ | — | keyboard + pointer |
| 6 | Snake | `snake` | arcade | `/v1/games/arcade/snake` | r3f | playable | 5 | r3f-stage, keyboard, solid-box, look-at, storage | 3 | 684 | 684 | 2 tsx · 0 ts · 1 css | ✓ | yes | keyboard |
| 7 | Last Stamp | `last-stamp` | runner | `/v1/games/runner/last-stamp` | r3f | playable | 5 | r3f-stage, keyboard, solid-box, spawner, game-hud | 4 | 650 | 650 | 3 tsx · 0 ts · 1 css | ✓ | — | keyboard |
| 8 | Dock Door | `dock-door` | complex | `/v1/games/complex/dock-door` | r3f | playable | 5 | r3f-stage, keyboard, solid-box, pointer, storage | 4 | 1,104 | 1,104 | 3 tsx · 0 ts · 1 css | ✓ | yes | keyboard + pointer |
| 9 | Tank Golf | `tank-golf` | arcade | `/v1/games/arcade/tank-golf` | r3f | playable | 5 | r3f-stage, keyboard, solid-box, pointer, low-poly-person | 5 | 1,613 | 1,613 | 3 tsx · 1 ts · 1 css | ✓ | — | keyboard + pointer |
| 10 | Cellar Watch | `cellar-watch` | complex | `/v1/games/complex/cellar-watch` | r3f | playable | 4 | r3f-stage, keyboard, solid-box, pointer | 4 | 1,111 | 1,111 | 3 tsx · 0 ts · 1 css | ✓ | — | keyboard + pointer |
| 11 | Air Hockey | `air-hockey` | arcade | `/v1/games/arcade/air-hockey` | r3f | playable | 8 | r3f-stage, paddle, ball, arena, keyboard, solid-box, pointer, game-hud | 3 | 732 | 732 | 2 tsx · 0 ts · 1 css | ✓ | — | keyboard + pointer |
| 12 | Stack Tower | `stack-tower` | arcade | `/v1/games/arcade/stack-tower` | r3f | playable | 5 | r3f-stage, keyboard, solid-box, pointer, game-hud | 3 | 578 | 578 | 2 tsx · 0 ts · 1 css | ✓ | — | keyboard + pointer |
| 13 | Night Courier | `night-courier` | complex | `/v1/games/complex/night-courier` | r3f | playable | 8 | r3f-stage, capsule, third-person-camera, touch-joystick, keyboard, solid-box, pointer, game-hud | 5 | 985 | 985 | 3 tsx · 1 ts · 1 css | ✓ | — | keyboard + pointer |
| 14 | Circuit Racer | `circuit-racer` | arcade | `/v1/games/arcade/circuit-racer` | r3f | playable | 6 | r3f-stage, third-person-camera, keyboard, solid-box, pointer, game-hud | 6 | 1,378 | 1,378 | 3 tsx · 2 ts · 1 css | ✓ | — | keyboard + pointer |
| 15 | Fill the Bottle | `bottle-sort` | arcade | `/v1/games/arcade/bottle-sort` | r3f | playable | 5 | r3f-stage, solid-box, pointer, game-hud, storage | 6 | 1,840 | 1,840 | 3 tsx · 2 ts · 1 css | ✓ | yes | pointer |
| 16 | Bowling | `bowling` | arcade | `/v1/games/arcade/bowling` | r3f | playable | 5 | r3f-stage, solid-box, pointer, game-hud, storage | 4 | 1,054 | 1,054 | 2 tsx · 1 ts · 1 css | ✓ | yes | pointer |
| 17 | Mini Golf | `mini-golf` | arcade | `/v1/games/arcade/mini-golf` | r3f | playable | 4 | r3f-stage, solid-box, pointer, game-hud | 5 | 1,473 | 1,473 | 3 tsx · 1 ts · 1 css | ✓ | — | pointer |
| 18 | Bomb Maze | `bomb-maze` | arcade | `/v1/games/arcade/bomb-maze` | r3f | playable | 4 | r3f-stage, keyboard, solid-box, pointer | 5 | 1,179 | 1,179 | 3 tsx · 1 ts · 1 css | ✓ | — | keyboard + pointer |
| 19 | Corner Shop | `corner-shop` | sim | `/v1/games/sim/corner-shop` | r3f | playable | 7 | r3f-stage, solid-box, low-poly-person, button-3d, pointer, game-hud, storage | 5 | 1,608 | 1,608 | 3 tsx · 1 ts · 1 css | ✓ | yes | pointer |
| 20 | Pizza Garden | `pizza-garden` | sim | `/v1/games/sim/pizza-garden` | r3f | playable | 7 | r3f-stage, solid-box, low-poly-person, button-3d, pointer, game-hud, storage | 5 | 1,881 | 1,881 | 3 tsx · 1 ts · 1 css | ✓ | yes | pointer |
| 21 | Fishing | `fishing` | sim | `/v1/games/sim/fishing` | r3f | playable | 6 | r3f-stage, solid-box, low-poly-person, pointer, game-hud, storage | 5 | 1,139 | 1,139 | 3 tsx · 1 ts · 1 css | ✓ | yes | pointer |
| 22 | City Builder | `city-builder` | sim | `/v1/games/sim/city-builder` | r3f | playable | 8 | r3f-stage, solid-box, solid-cylinder, low-poly-person, capsule, pointer, game-hud, storage | 5 | 1,352 | 1,352 | 3 tsx · 1 ts · 1 css | ✓ | yes | pointer |
| 23 | Echo Room | `echo-room` | complex | `/v1/games/complex/echo-room` | r3f | playable | 7 | r3f-stage, capsule, touch-joystick, keyboard, solid-box, pointer, game-hud | 5 | 927 | 927 | 3 tsx · 1 ts · 1 css | ✓ | — | keyboard + pointer |
| 24 | Robot Queue | `robot-queue` | complex | `/v1/games/complex/robot-queue` | r3f | playable | 4 | r3f-stage, solid-box, pointer, game-hud | 5 | 1,307 | 1,307 | 3 tsx · 1 ts · 1 css | ✓ | — | pointer |
| 25 | Grapple Swing | `grapple-swing` | runner | `/v1/games/runner/grapple-swing` | r3f | playable | 9 | r3f-stage, capsule, spawner, keyboard, solid-box, solid-cylinder, pointer, game-hud, storage | 4 | 819 | 819 | 2 tsx · 1 ts · 1 css | ✓ | yes | keyboard + pointer |
| 26 | Ball Serpent | `ball-serpent` | arcade | `/v1/games/arcade/ball-serpent` | r3f | playable | 5 | r3f-stage, ball, pointer, game-hud, storage | 4 | 1,169 | 1,169 | 2 tsx · 1 ts · 1 css | ✓ | yes | pointer |

**Notes on the master table**

- **"Parts"** = the catalog `parts[]` list (plus count). **"Files/Lines/Code"** = measured
  from disk, so Type Battle's JSON words don't inflate its code size.
- **Controls** derived from `parts` (`keyboard`/`pointer` membership).
- Two games have **no CSS module at all** (Pong, Breakout, Type Battle — the
  original inline-styled toys). Every newer game ships one.
- Every game, without exception, has: `page.tsx` (mounts `V1PlayShell`) +
  `<Name>Game.tsx`. The splits beyond that vary (see §5).

---

## 5. Per-category deep dive — structure & shape

### 5a. Arcade (14 games · 55 files · 15,525 lines)

| Game | Id | Files | Code lines | Has logic `.ts`? | Has actors `.tsx`? | Has CSS? | Shape |
|---|---|---|---|---|---|---|---|
| Pong | `pong` | 2 | 317 | — | — | — | single-file toy |
| Breakout | `breakout` | 2 | 323 | — | — | — | single-file toy |
| Fridge Tower Defense | `fridge-tower` | 3 | 938 | — | — | ✓ | Game + css |
| Text Typing Battle | `type-battle` | 4 | 344 (+1,903 json) | — | — | — | Game + word JSON |
| Tank Golf | `tank-golf` | 5 | 1,613 | ✓ holes | ✓ | ✓ | split (actors+logic) |
| Air Hockey | `air-hockey` | 3 | 732 | — | — | ✓ | Game + css |
| Stack Tower | `stack-tower` | 3 | 578 | — | — | ✓ | Game + css |
| Circuit Racer | `circuit-racer` | 6 | 1,378 | ✓ track+history | ✓ | ✓ | split (2 logic files) |
| Fill the Bottle | `bottle-sort` | 6 | 1,840 | ✓ sort+bowling | ✓ | ✓ | split; biggest arcade code |
| Bowling | `bowling` | 4 | 1,054 | ✓ logic | — | ✓ | Game + logic + css |
| Mini Golf | `mini-golf` | 5 | 1,473 | ✓ holes | ✓ | ✓ | split (actors+logic) |
| Bomb Maze | `bomb-maze` | 5 | 1,179 | ✓ logic | ✓ | ✓ | split (actors+logic) |
| Snake | `snake` | 3 | 684 | — | — | ✓ | Game + css |
| Ball Serpent | `ball-serpent` | 4 | 1,169 | ✓ logic | — | ✓ | Game + logic + css |

Arcade spans the full maturity spectrum: 2-file prototypes (Pong/Breakout) up to
6-file split games (Circuit Racer, Fill the Bottle). 5/14 persist (`storage`).

### 5b. Runner (3 games · 11 files · 2,086 lines)

| Game | Id | Files | Code lines | Has logic `.ts`? | Has actors `.tsx`? | Has CSS? | Shape |
|---|---|---|---|---|---|---|---|
| Lane Runner | `lane-runner` | 3 | 617 | — | — | ✓ | Game + css |
| Last Stamp | `last-stamp` | 4 | 650 | — | ✓ | ✓ | Game + actors + css |
| Grapple Swing | `grapple-swing` | 4 | 819 | ✓ world | — | ✓ | Game + world + css |

Smallest category; all three are keyboard-first. Only Grapple Swing persists.

### 5c. Complex (5 games · 23 files · 5,434 lines)

| Game | Id | Files | Code lines | Has logic `.ts`? | Has actors `.tsx`? | Has CSS? | Shape |
|---|---|---|---|---|---|---|---|
| Dock Door | `dock-door` | 4 | 1,104 | — | ✓ | ✓ | Game + actors + css |
| Cellar Watch | `cellar-watch` | 4 | 1,111 | — | ✓ | ✓ | Game + actors + css |
| Night Courier | `night-courier` | 5 | 985 | ✓ world | ✓ | ✓ | split (actors+world) |
| Echo Room | `echo-room` | 5 | 927 | ✓ world | ✓ | ✓ | split (actors+world) |
| Robot Queue | `robot-queue` | 5 | 1,307 | ✓ logic | ✓ | ✓ | split (actors+logic) |

Uniform 4–5 file shape. Only Dock Door persists — the rest are session runs.

### 5d. Sim (4 games · 20 files · 5,980 lines)

| Game | Id | Files | Code lines | Has logic `.ts`? | Has actors `.tsx`? | Has CSS? | Shape |
|---|---|---|---|---|---|---|---|
| Corner Shop | `corner-shop` | 5 | 1,608 | ✓ economy | ✓ | ✓ | actors + economy |
| Pizza Garden | `pizza-garden` | 5 | 1,881 | ✓ economy | ✓ | ✓ | actors + economy; biggest sim |
| Fishing | `fishing` | 5 | 1,139 | ✓ economy | ✓ | ✓ | actors + economy |
| City Builder | `city-builder` | 5 | 1,352 | ✓ economy | ✓ | ✓ | actors + economy |

The only category with a perfectly uniform shape: every sim is
`page + Game + Actors + *Economy.ts + css`, all pointer-only, all persistent.

---

## 6. Shared-parts matrix — what games actually reuse

Defined in `V1_SHARED_PARTS` (`catalog.ts`); counted from each game's `parts[]`.

| # | Part | Used by | Share | Categories touched | Games |
|---|---|---|---|---|---|
| 1 | `r3f-stage` | 26 | 100% | arcade, runner, complex, sim | all 26 |
| 2 | `solid-box` | 21 | 81% | runner, arcade, complex, sim | lane-runner, snake, last-stamp, dock-door, tank-golf, cellar-watch, air-hockey, stack-tower, night-courier, circuit-racer, bottle-sort, bowling, mini-golf, bomb-maze, corner-shop, pizza-garden, fishing, city-builder, echo-room, robot-queue, grapple-swing |
| 3 | `pointer` | 20 | 77% | runner, complex, arcade, sim | lane-runner, dock-door, tank-golf, cellar-watch, air-hockey, stack-tower, night-courier, circuit-racer, bottle-sort, bowling, mini-golf, bomb-maze, corner-shop, pizza-garden, fishing, city-builder, echo-room, robot-queue, grapple-swing, ball-serpent |
| 4 | `game-hud` | 17 | 65% | runner, arcade, complex, sim | lane-runner, last-stamp, air-hockey, stack-tower, night-courier, circuit-racer, bottle-sort, bowling, mini-golf, corner-shop, pizza-garden, fishing, city-builder, echo-room, robot-queue, grapple-swing, ball-serpent |
| 5 | `keyboard` | 13 | 50% | runner, arcade, complex | lane-runner, snake, last-stamp, dock-door, tank-golf, cellar-watch, air-hockey, stack-tower, night-courier, circuit-racer, bomb-maze, echo-room, grapple-swing |
| 6 | `storage` | 11 | 42% | arcade, complex, sim, runner | fridge-tower, snake, dock-door, bottle-sort, bowling, corner-shop, pizza-garden, fishing, city-builder, grapple-swing, ball-serpent |
| 7 | `low-poly-person` | 5 | 19% | arcade, sim | tank-golf, corner-shop, pizza-garden, fishing, city-builder |
| 8 | `ball` | 4 | 15% | arcade | pong, breakout, air-hockey, ball-serpent |
| 9 | `capsule` | 4 | 15% | complex, sim, runner | night-courier, city-builder, echo-room, grapple-swing |
| 10 | `paddle` | 3 | 12% | arcade | pong, breakout, air-hockey |
| 11 | `spawner` | 3 | 12% | runner | lane-runner, last-stamp, grapple-swing |
| 12 | `third-person-camera` | 2 | 8% | complex, arcade | night-courier, circuit-racer |
| 13 | `touch-joystick` | 2 | 8% | complex | night-courier, echo-room |
| 14 | `button-3d` | 2 | 8% | sim | corner-shop, pizza-garden |
| 15 | `solid-cylinder` | 2 | 8% | sim, runner | city-builder, grapple-swing |
| 16 | `bricks` | 1 | 4% | arcade | breakout |
| 17 | `lane-mover` | 1 | 4% | runner | lane-runner |
| 18 | `chase-camera` | 1 | 4% | runner | lane-runner |
| 19 | `look-at` | 1 | 4% | arcade | snake |
| 20 | `arena` | 1 | 4% | arcade | air-hockey |

**Defined but unused by any game** (in `V1_SHARED_PARTS`, in **zero** `parts[]` lists):

| Part | Status |
|---|---|
| `cabinet` | defined, unused |
| `score` | defined, unused |
| `score-hud` | defined, unused |
| `math` | defined, unused (but `lib/v1/math/*` is imported directly by games) |

So: **24 defined parts → 20 used by ≥1 game, 4 unused.**

---

## 7. Catalog ↔ disk reconciliation

| Check | Result |
|---|---|
| Catalog games with no folder on disk | **0** |
| Folders on disk with no catalog entry | **0** |
| Catalog `href` not matching `app/v1/games/<cat>/<id>` | **0** |
| Missing `page.tsx` | **0 / 26** |
| Missing `<Game>.tsx` | **0 / 26** |
| `category` values outside `V1_CATEGORIES` | **0** (after `r3f` removal) |
| `stack` values other than `"r3f"` | **0** |

The hub (`app/v1/page.tsx`) renders one section per `V1_CATEGORIES` entry and
one card per `V1_GAMES` entry, so removing the `r3f` category also removed its
(empty) hub section. No links dangle.

---

## 8. Stacks & game-type taxonomy (context)

- **Stacks local:** only `r3f` (26/26). There is no vanilla-Three game locally,
  even though `lib/v1/parts/` and the `score-hud` part exist for that future.
- **Game types** in `V1_GAME_TYPES` (Player / Player+Goal / Player+Goal+World)
  are the idea-form taxonomy on the hub, not folders — they don't file games.

---

## 9. So what's left to build?

| Gap | Evidence | Suggestion |
|---|---|---|
| Sim is pointer-only, no keyboard | 0/4 keyboard in sim | a keyboard-first management toy, or accept pointer-only |
| Complex barely persists | 1/5 storage in complex | add saves/best-scores to Night Courier / Echo Room / Robot Queue |
| Runner is thin | 3 games vs arcade's 14 | 1–2 more runners would balance the shelf |
| 4 defined parts unused | `cabinet`, `score`, `score-hud`, `math` | either adopt or prune from `V1_SHARED_PARTS` |
| First non-r3f stack | 26/26 `stack: "r3f"` | a vanilla-Three game would justify a second stack |
| 3 games lack CSS modules | pong, breakout, type-battle | cosmetic; leave or normalize |


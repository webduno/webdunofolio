# v1 soul

This is the 3D game study inside the Next.js portfolio. The portfolio stays at the repo root.

Games are small, playable studies. They share math, helpers, and parts so later bots can assemble new games from the same pieces.

Read this file before adding or changing a game. `catalog.ts` is the hub list. `README.md` is how to run and where things live.

When the user talks about a game ("in pondgame…", "the player in fishing…", a screenshot, a bug report), they mean the **v1 library game** in this repo — `webdunofolio/app/v1/games/...` (here, Fishing). Look there first and answer/fix from that code. Other folders in the workspace (e.g. `marina-heorine`, `goodgoodshot`) are reference material only — useful for ideas or patterns, but never assume the user means them, and don't answer from them when a v1 game matches. If no v1 game matches (or it's genuinely ambiguous), say so and name the candidate before digging into a reference codebase.

When the user says "add a game" (or "make a new game"), it always goes in the v1 folder
— `app/v1/games/<category>/<id>/` with a `page.tsx` + `<Name>Game.tsx`, listed in
`catalog.ts` so the hub can open it. Never drop a new game as a standalone folder
outside v1. And it is supposed to reuse a lot of the existing v1 code: import the shared
math, core, parts, storage, achievements, and the `V1PlayShell` / `MiniGameStage` shell
instead of rewriting them. Only truly game-specific logic stays in the game folder.

## Architecture diagram

How a click travels from the hub to a running game, and what each game reuses. The same diagram lives in [README.md](./README.md).

```mermaid
flowchart TD
    HUB["Hub<br/>app/v1/page.tsx"] -->|"reads"| CAT["catalog.ts<br/>V1_GAMES · categories · parts"]
    CAT -->|"renders cards"| HUB
    HUB -->|"/v1/games/&lt;category&gt;/&lt;id&gt;"| PAGE

    subgraph GAME["One game — app/v1/games/&lt;category&gt;/&lt;id&gt;/"]
        PAGE["page.tsx<br/>metadata + V1PlayShell + camera/fog"] --> SHELL
        SHELL["V1PlayShell → MiniGameStage<br/>(Canvas, white bg, lights, fog, orbit, HUD slot, snackbar)"] --> GAMECOMP
        GAMECOMP["&lt;Name&gt;Game.tsx<br/>refs for live play · state for HUD<br/>start → play → game over"] --> ACTORS["Actors + logic<br/>in the same folder"]
    end

    GAMECOMP -->|"imports"| PARTS
    GAMECOMP -->|"imports"| MATH
    GAMECOMP -->|"imports"| STORAGE
    GAMECOMP -->|"plays"| SFX

    subgraph PARTS["Shared R3F parts — components/v1/"]
        P1["SolidBox · Button3D<br/>LowPolyPerson · CapsuleBody"]
        P2["Cabinet · GameHud<br/>ChaseCamera · TouchJoystick"]
    end

    subgraph MATH["Shared math — lib/v1/math/"]
        M1["scalar.js: clamp · damp · pick<br/>randRange · toScore · keepBest"]
        M2["vec.js · aabb.js (overlap checks)"]
    end

    subgraph STORAGE["Shared storage — lib/v1/storage.ts"]
        S1["readGameRecord / writeGameRecord<br/>best · progress · save (v1: prefix)"]
    end

    subgraph SFX["Sounds — public/v1/sfx/"]
        AU["short/*.mp3 wav<br/>start · coins · cheer · badbip…"]
    end

    GAMECOMP -->|"useGameCore:<br/>snackbar + audio"| CORE["GameCore provider"]
```

```mermaid
flowchart LR
    subgraph CATS["Categories"]
        A["arcade<br/>Pong · Breakout · Snake · Air Hockey · Ball Serpent…"]
        R["runner<br/>Lane Runner · Last Stamp · Grapple Swing"]
        X["complex<br/>Night Courier · Dock Door · Cellar Watch · Echo Room · Robot Queue · Redstone Lab"]
        S["sim<br/>Corner Shop · Pizza Garden · Fishing · City Builder"]
        C["composite<br/>Metro Greens"]
    end

    A --> SHELL2["V1PlayShell + MiniGameStage"]
    R --> SHELL2
    X --> SHELL2
    S --> SHELL2
    C --> SHELL2
    SHELL2 --> LOOP["Game loop:<br/>start btn → play (refs + useFrame, Esc pause)<br/>→ score/best → game over → restart"]
```

## Reuse first

Import existing math, core, parts, and R3F pieces before writing a new copy. A new game
reuses most of the v1 plumbing — stage, HUD, pause, storage, score helpers, snackbar/
sounds, achievements — and only writes the parts that are actually new to that game.

- Shared math lives in `lib/v1/math`.
- Shared R3F stage pieces live in `components/v1`.
- Shared vanilla parts live in `lib/v1/parts`.
- New shared pieces go in the matching folder and get listed in `lib/v1/catalog.ts`.
- Game-only logic stays in that game folder.

Do not add a third-party library unless it is already part of the study stack or it was asked for.

## Folder rules

- Hub: `app/v1/page.tsx`
- Games: `app/v1/games/<category>/<id>/`
- Shared R3F: `components/v1/`
- Shared math, core, parts, catalog: `lib/v1/`
- Sound: `public/v1/sfx/`

Current categories are `arcade`, `runner`, `complex`, `sim`, and `composite`.

`composite` games are assembled from the proven systems of the other categories: one pure logic module per borrowed loop (see `app/v1/games/composite/README.md`), wired together by the game component. Keep modules pure (no React) so systems stay swappable; the component only owns state, steps modules, and renders.

A playable R3F game keeps:

- `page.tsx` that mounts `V1PlayShell`
- `<Name>Game.tsx`

The hub links to `/v1/games/<category>/<id>`. The Hub link on each game returns to `/v1`.

## Current game look

Shared style is the lighting, white background, boxy `SolidBox` pieces, and the same start / score flow. Camera and viewpoint belong to each game.

- `MiniGameStage` for canvas, white clear color, lights, optional fog, optional orbit, snackbar, and a per-game camera
- `Cabinet` for table games that play on the arcade screen
- `GameHud` for score on games that do not use the cabinet camera
- A blue `SolidBox` start button in the scene, not an overlay Play button
- A start camera that is different from the play camera and the game-over camera
- A game-over camera and a 2D on-screen restart button
- A very low opacity black see-through game-over screen with a couple pixels of blur
- `SolidBox` for paddles, balls, bricks, tiles, lanes, and runners
- `ChaseCamera` for runner follow views
- `CapsuleBody`, `ThirdPersonCamera`, and `TouchJoystick` for third-person walkers
- `useKeyboardControls` for WASD / arrows / space
- `useGameCore` for snackbar and `/v1/sfx/short/badbip.wav`
- Shared Esc-to-pause (see Pause below)

Keep the white background, shared lights, boxy orange / red / green / white pieces, and integer scores. Give each game the camera that fits its play: cabinet side view for Pong and Breakout, overhead board for Fridge Tower Defense, chase view for Lane Runner, and a standing view for typing.

`page.tsx` mounts the game inside `V1PlayShell` and passes that game's camera.

## Game loop

- Put live play state in refs.
- Use React state for score, best, playing, and lists that must re-render.
- Clamp frame delta to `1 / 30`.
- Early-return when meshes are missing.
- Start from the blue button. Reset score and play state on start.
- The Play button lives in the 3D scene so the start feels part of the game.
- Cabinet games start from the cabinet button. Other games start from a blue `SolidBox` in the scene.
- Do not start a game from an overlay Play button.
- The start scene uses its own camera, different from play and from game over.
- Game over switches to a different camera so the round does not look paused.
- Game over puts a very low opacity black see-through screen over the view, with a couple pixels of blur, so the finish sits apart from play.
- Game over uses a 2D button on the screen to restart. That break from the 3D scene finishes the round and starts the next one.
- Do not use the 2D restart button as the first Play button.
- End with a sound. Use a snackbar when the result needs a short message.

## Pause

Every game supports Esc-to-pause while a run is in progress. The pause state lives in `GameCore` (`paused` state plus a `pausedRef` that is safe to read inside `useFrame`), and `MiniGameStage` owns the Esc listener and the shared pause overlay (Resume button), locking orbit while paused.

A game opts in with `usePauseGate(active)`, passing its existing `playing` state (or the equivalent phases, such as `phase === "play"`), and gates its step with `!pausedRef.current` — the same way it already gates on `playingRef`. Handlers that mutate state outside the frame loop (typing, drags, queued actions) check `pausedRef.current` too, so nothing acts behind the overlay.

When the game disarms (run ends or restarts), the shared pause clears automatically. Do not add per-game Esc handlers or pause overlays; reuse the shared one.

## Complex game loop

A game loop is the repeating play cycle: chase a short-term goal, take the reward, then chase the next short-term goal toward a long-term goal.

Simple games can loop one small action, such as a rally, a dodge, or a typed word.

A complex game is not ready if play is one action and then the round is over. Complex games need a real game loop, with rewards and goals that last past the first success.

- A short-term goal is the next clear task, such as pick up a bag, reach a door, or type a code.
- A reward follows that short-term goal: score, a snackbar, a sound, or the next task.
- A long-term goal chains those short goals into a run, such as a shift, a quota, or a best score.
- Score grows as the loop continues. A finished complex round can score more than 1.
- Best keeps the strongest run, so the long-term goal still matters after the first win.

## Achievements

One shared trophy shelf for every game (`lib/v1/achievements.ts`), stored under `v1:achievements` (the colon keeps it out of `listGameProgress`).

- Definitions live in the `ACHIEVEMENTS` array: stable id, owning game (or `null` for site-wide), name, one-line how-to, icon, and tier (bronze/silver/gold/platinum = 10/25/50/100 points).
- A game earns by calling `unlockAchievements([...ids])` at the feat moment — that's all. It returns only the newly-unlocked definitions, dispatches each as `v1:achievement-unlocked`, and the global `AchievementToast` (root layout) pops the badge. Games never snackbar trophies themselves.
- Site-wide badges can be **derived**: `derivedToUnlock(state, gamesPlayed)` is evaluated inside `unlockAchievements` (halfway, explorer, completionist), so they unlock themselves with no per-game code.
- `/v1/achievements` lists the whole shelf with points, tier counts, and a progress bar; the hub nav shows an earned-count chip (`AchievementBadge`).
- To add trophies to a game: add rows to the registry, then call `unlockAchievements` from the game's clear/milestone handlers. Redstone Lab is the reference wiring.

## Score

Scores are whole numbers on screen and in best.

- Convert with `toScore` from `lib/v1/math/scalar.js`.
- Keep best with `keepBest`.
- Cabinet already floors score and best through `toScore`.
- If a game accumulates a float, store the float in a ref and show `toScore`.

## Biome chunks (long runs)

An endless or long progress run must not stay one look from start to finish. Section the progress into chunks — biomes — so the same loop feels like new levels without new mechanics.

- Split the run by distance or time into chunks, and give each chunk its own look: floor or ground color, background tint, and silhouettes.
- Read the chunk off player progress (for example `biomeIndexAt(maxX)`), and cycle the themes instead of ending at the last one.
- Keep the core mechanic identical in every chunk. Only the look changes first, then optionally the chunk length, silhouette height, or spawn spacing.
- Announce the chunk change: a snackbar such as `Poison Pools — watch for the poison`, plus a small HUD chip naming the current biome.
- A chunked run can reuse the same hazard with a new skin: lava becomes poison, ice, swamp, and so on under the player, while the death rule stays.
- Example order from Grapple Swing: Lava Fields (orange-red floor) → Poison Pools (yellow) → Ice Drift (blue) → Swamp (green), then it loops.

Apply this to every game with a long run, especially runners and endless modes, before adding new mechanics or levels. Re-skinning chunks is the cheap way to vary levels and keep the game from feeling repetitive.

## Levels

A game with a goal needs levels, not just one endless score run. Define named levels with a clear condition, and let the player advance through them.

- Each level is a named config: a goal plus a budget, such as quota + time, distance to reach, or balls to pop. Keep one `levelConfig(level)` (or `runLevelFor(level)`) that returns the config for any level number.
- Author a small set of named levels first (for example 3 shifts, 5 runs, 8 coils), then scale past the last one endlessly (+N suffix) so finishing the authored set is not the end of the game.
- Clear flow: quota/goal met → level-clear screen (blurred see-through overlay) with **Next level** and **Restart from level 1**; miss the budget → game over with the level name and progress (for example `3 / 6 bags`, `412m of 500m`).
- Announce the level on start and on clear with a snackbar: `Level 2: Rush Hour — deliver 9 bags`.
- Save the highest level reached in storage `progress` (and score `best`) via `readGameRecord` / `writeGameRecord`, and list `storage` in the game's catalog parts.
- Difficulty rises between levels by numbers only: shorter time, bigger quota, heavier or more fragile items, faster chains. Keep the core mechanic identical in every level.
- Inside a long level or endless run, section the progress into biome chunks (see above) so the look changes even before the level does.

## Mobile

A game is not ready if it is not playable on mobile. Use the mobile HUD/control layout from `marina-heorine` as a visual reference when useful, but implement controls with the v1 game's own inputs and components; do not copy code or add a dependency from the reference game.

- Every game must be playable on a phone.
- Start by identifying the actual touch actions needed (move, look/aim, jump, shoot, select, confirm); don't add desktop-only affordances to the phone layout.
- Place frequent actions in a stable, dedicated thumb-reachable bottom control zone. For movement/look games, use the Marina pattern as reference: movement on the lower left, an optional primary action in the lower center, and look/rotate on the lower right. Keep distinct touch targets and enough spacing so simultaneous gestures work.
- Group secondary actions in a compact row above or beside the primary controls; don't let floating buttons overlap the main controls, text, or playfield. Keep contextual sheets above the fixed control baseline and constrain their height with internal scrolling.
- Account for mobile browser/system safe areas (`env(safe-area-inset-*)`) and dynamic viewport height (`100dvh` with a `100vh` fallback). Verify portrait and a short viewport; keep the playfield visible.
- Make the primary action visually obvious and controls large enough to hit, with readable labels/icons and adequate spacing.
- Touch and on-screen controls must not select text or open the long-press menu when tapped or held. Give them `user-select: none`, `-webkit-user-select: none`, and `-webkit-touch-callout: none`, and use `touch-action: none` for continuous/drag controls (`touch-action: manipulation` for simple taps).
- HUD text that is only for reading, such as score or a prompt, should not take taps. Use `pointer-events: none` so taps reach the canvas or the real control under it; opt interactive HUD cards/buttons back into pointer events explicitly.
- Any text input in a game must open the mobile keyboard and accept typed text.
- Complex games will ask for text, such as a password for a scene. That input must work on mobile.

## UI tips (from fixing Metro Greens)

Lessons from the Metro Greens HUD/build/recap fixes — apply to any game UI:

- **Text-heavy screens belong in DOM, not 3D.** Floating drei `<Text>` billboards
  tilt with the camera, collide with HUD pills, and shrink on small screens.
  Push readable screens (recaps, results, menus) through the HUD portal as a
  real DOM card: dimmed/blurred backdrop, centred card, `pointer-events: auto`
  only on the card/buttons. Reserve 3D text for short in-world labels (names,
  prices on tags) that the player reads at a glance. The night recap's DOM
  card (`recapBackdrop`/`recapCard`) now reads cleanly where the 3D billboard
  overlapped everything.
- **Labelled rows beat sentences.** A recap/score line like
  "Shops $20 · kitchens $0 · vans $0 · pond $0" is hard to scan. Use one row
  per quantity — label left in muted grey, value right in bold, tabular
  numbers — and colour-code direction (green = gained, red = lost/charged).
  The final total gets its own emphasized line (bigger, separated by a rule).
- **One obvious next action, then a button.** A timed recap that auto-flips
  to the next day rushes the player. Reveal rows one by one (same sounds/
  timing), then hold with a single clear button ("Start Day 2 ▶" / "See
  result") that runs the deferred step. The player controls when play resumes.
- **Buy-first, then place — show what you hold.** Picking a tool should charge
  and put a copy in inventory; placing consumes it. Show the owned count on
  the chip (`×N` pill) AND on the cursor (emoji badge trailing the mouse,
  offset so it doesn't cover the tile), plus a 3D ghost emoji over the
  hovered tile. No copy owned = no cursor emoji, so the cursor always says
  "you have something to place". Bulldoze-style free tools stay exempt
  (charged per use). Persist the inventory in the save; old saves start empty.
- **Show stock/counts where the player already looks.** Stock added on
  placement was invisible because it only showed on crates inside the shop
  scene. Surface it in the always-visible HUD (day pill: `🍎×1 🍋×1 🍞×1`,
  later unlocks only when > 0) as well as in-scene. Newly placed shops open
  stocked (1/1/1) so the first customers can be served before buying packs.
- **Gate tips/sheets on the thing existing.** A "tap to serve" tip or a
  Customers sheet must not appear before the first Shop/Garden/Pond/Depot is
  placed — gate the fallback panel, the sheet render, the dock tab, AND the
  auto-open on `hasBusiness`. Otherwise the serve tip shows on an empty board.
- **Backfill old saves.** When a feature starts granting something (starter
  stock, inventory), restore-time backfill in `loadCity` so existing towns
  get it too (a shop with 0 staples restores to 1/1/1) instead of staying
  broken until the player rebuilds.
- **Don't highlight everything blue.** Selected/active states read through a
  light fill (`#e6f5ff`), not a saturated blue outline on every chip — the
  outline made every essential tool and the active tab look "selected" at
  once. Reserve strong outlines/borders for the one true selected item.
- **Group extras behind a second tab in the same sheet.** Essentials
  (Road/House/Shop) show first, labelled; extras + Bulldoze sit on a
  "More buildings" sub-tab inside the same Build sheet. Keep the selected
  tool on the visible tab (`setToolBoth` moves the tab to match), so a
  restored extra tool never hides behind the essentials tab.
- **Emoji ghosts need canvas textures, not drei `<Text>`.** drei Text is SDF
  and can't render emoji reliably. Draw the glyph on a `<canvas>`, wrap it in
  a `CanvasTexture`, and billboard a white disc + plane over the hovered tile
  so it faces the camera and stays readable over any tile. DOM emoji (chips,
  HUD pills, cursor badge) renders natively — use that for HUD waits.

## Catalog

When a game is added or changed:

1. Add or update the game in `lib/v1/catalog.ts`.
2. List the shared parts it actually uses.

Hub cards come from `catalog.ts`. Keep hrefs as Next routes such as `/v1/games/arcade/pong`.

## Stacks

Current playable games are R3F and share the Next.js app dependencies.

Vanilla Three / HTML parts still exist for later games. Those games should reuse `lib/v1/math`, `lib/v1/core`, and `lib/v1/parts`.

R3F games import shared code with `@/components/v1/...` and `@/lib/v1/math/...`.

## Checklist

A new game follows the same rules when:

- It lives in `app/v1/games/<category>/<id>/`
- It reuses shared math and stage pieces
- Scores are integers through `toScore` / `keepBest`
- It is playable on mobile
- Esc pauses during play through `usePauseGate`, with the step gated on `pausedRef`
- Text input opens the mobile keyboard
- A complex game has a game loop with short-term goals, rewards, and a long-term goal
- A long or endless run is sectioned into biome chunks, so the look changes as progress advances, even when the mechanic stays the same
- A goal game has named levels with a clear condition, a Next level flow, and progress saved in storage
- It is listed in `lib/v1/catalog.ts`
- The hub can open it

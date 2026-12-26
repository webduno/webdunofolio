# v1 soul

This is the 3D game study inside the Next.js portfolio. The portfolio stays at the repo root.

Games are small, playable studies. They share math, helpers, and parts so later bots can assemble new games from the same pieces.

Read this file before adding or changing a game. `catalog.ts` is the hub list. `README.md` is how to run and where things live.

## Reuse first

Import existing math, core, parts, and R3F pieces before writing a new copy.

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

Current categories are `arcade`, `runner`, `r3f`, and `complex`.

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
- `SolidBox` for paddles, balls, bricks, tiles, lanes, and runners
- `ChaseCamera` for runner follow views
- `useKeyboardControls` for WASD / arrows / space
- `useGameCore` for snackbar and `/v1/sfx/short/badbip.wav`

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
- End with a sound. Use a snackbar when the result needs a short message.

## Score

Scores are whole numbers on screen and in best.

- Convert with `toScore` from `lib/v1/math/scalar.js`.
- Keep best with `keepBest`.
- Cabinet already floors score and best through `toScore`.
- If a game accumulates a float, store the float in a ref and show `toScore`.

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
- It is listed in `lib/v1/catalog.ts`
- The hub can open it

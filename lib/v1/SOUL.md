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

Current categories are `arcade`, `runner`, `r3f`, `complex`, and `sim`.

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

## Complex game loop

A game loop is the repeating play cycle: chase a short-term goal, take the reward, then chase the next short-term goal toward a long-term goal.

Simple games can loop one small action, such as a rally, a dodge, or a typed word.

A complex game is not ready if play is one action and then the round is over. Complex games need a real game loop, with rewards and goals that last past the first success.

- A short-term goal is the next clear task, such as pick up a bag, reach a door, or type a code.
- A reward follows that short-term goal: score, a snackbar, a sound, or the next task.
- A long-term goal chains those short goals into a run, such as a shift, a quota, or a best score.
- Score grows as the loop continues. A finished complex round can score more than 1.
- Best keeps the strongest run, so the long-term goal still matters after the first win.

## Score

Scores are whole numbers on screen and in best.

- Convert with `toScore` from `lib/v1/math/scalar.js`.
- Keep best with `keepBest`.
- Cabinet already floors score and best through `toScore`.
- If a game accumulates a float, store the float in a ref and show `toScore`.

## Mobile

A game is not ready if it is not playable on mobile.

- Every game must be playable on a phone.
- Touch and on-screen controls belong in the game when a phone has no mouse or physical keyboard.
- On-screen controls and HUD text must not select or open the long-press menu when tapped or held. Give them `user-select: none`, `-webkit-user-select: none`, and `-webkit-touch-callout: none`, and keep `touch-action: none` on hold buttons.
- HUD text that is only for reading, such as score or a prompt, should not take taps. Use `pointer-events: none` so taps reach the canvas or the real control under it.
- Any text input in a game must open the mobile keyboard and accept typed text.
- Complex games will ask for text, such as a password for a scene. That input must work on mobile.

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
- Text input opens the mobile keyboard
- A complex game has a game loop with short-term goals, rewards, and a long-term goal
- It is listed in `lib/v1/catalog.ts`
- The hub can open it

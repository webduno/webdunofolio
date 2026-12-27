# 3D Game Study

v1 is the gamification study. It lives in the Next.js app: hub and games under `app/v1`, shared R3F under `components/v1`, and math / parts / catalog under `lib/v1`.

Game rules live in [SOUL.md](./SOUL.md). The hub list lives in [catalog.ts](./catalog.ts).

## Run

From the webdunofolio repo root:

```bash
npm run dev
```

Then open:

- Hub: `http://127.0.0.1:3000/v1`
- Pong: `http://127.0.0.1:3000/v1/games/arcade/pong`
- Breakout: `http://127.0.0.1:3000/v1/games/arcade/breakout`
- Fridge Tower Defense: `http://127.0.0.1:3000/v1/games/arcade/fridge-tower`
- Text Typing Battle: `http://127.0.0.1:3000/v1/games/arcade/type-battle`
- Lane Runner: `http://127.0.0.1:3000/v1/games/runner/lane-runner`
- Snake: `http://127.0.0.1:3000/v1/games/arcade/snake`
- Last Stamp: `http://127.0.0.1:3000/v1/games/runner/last-stamp`
- Dock Door: `http://127.0.0.1:3000/v1/games/complex/dock-door`
- Good Good Shot: `http://127.0.0.1:3000/v1/games/arcade/good-shot`
- Cellar Watch: `http://127.0.0.1:3000/v1/games/complex/cellar-watch`
- Bomb Maze: `http://127.0.0.1:3000/v1/games/arcade/bomb-maze`
- Corner Shop: `http://127.0.0.1:3000/v1/games/sim/corner-shop`
- Pizza Garden: `http://127.0.0.1:3000/v1/games/sim/pizza-garden`
- Echo Room: `http://127.0.0.1:3000/v1/games/complex/echo-room`
- Robot Queue: `http://127.0.0.1:3000/v1/games/complex/robot-queue`
- Grapple Swing: `http://127.0.0.1:3000/v1/games/runner/grapple-swing`

## Layout

```text
app/v1/page.tsx
app/v1/games/<category>/<id>/
components/v1/
lib/v1/math/
lib/v1/core/
lib/v1/parts/
lib/v1/catalog.ts
public/v1/sfx/
```

## Add an R3F game

1. Create `app/v1/games/<category>/<id>/`.
2. Copy a playable game: `page.tsx` and a game component.
3. Reuse `MiniGameStage` through `V1PlayShell`, `SolidBox`, keyboard, game core, and shared math. Use `Cabinet` for table games, or a blue in-scene start button plus that game's own camera for other views.
4. List the game in `lib/v1/catalog.ts`.
5. Open `/v1` and play the game.

Keep game-only logic in that game folder. Put reused pieces in `components/v1` or `lib/v1` and list them in the catalog.

## Shared pieces

- Math: `lib/v1/math/scalar.js`, `vec.js`, `aabb.js`
- Score helpers: `toScore`, `keepBest`
- R3F: `MiniGameStage`, `Cabinet`, `GameHud`, `ChaseCamera`, `CameraLookAt`, `SolidBox`, `LowPolyPerson`, `Button3D`, `GameCore`, `useKeyboardControls`
- Sound: `public/v1/sfx/short/badbip.wav`
- Vanilla parts: `lib/v1/parts/` for later Three / JS games

## Current games

| Game | Folder | Stack |
| --- | --- | --- |
| Pong | `app/v1/games/arcade/pong` | R3F |
| Breakout | `app/v1/games/arcade/breakout` | R3F |
| Fridge Tower Defense | `app/v1/games/arcade/fridge-tower` | R3F |
| Text Typing Battle | `app/v1/games/arcade/type-battle` | R3F |
| Lane Runner | `app/v1/games/runner/lane-runner` | R3F |
| Snake | `app/v1/games/arcade/snake` | R3F |
| Last Stamp | `app/v1/games/runner/last-stamp` | R3F |
| Dock Door | `app/v1/games/complex/dock-door` | R3F |
| Good Good Shot | `app/v1/games/arcade/good-shot` | R3F |
| Cellar Watch | `app/v1/games/complex/cellar-watch` | R3F |
| Bomb Maze | `app/v1/games/arcade/bomb-maze` | R3F |
| Corner Shop | `app/v1/games/sim/corner-shop` | R3F |
| Pizza Garden | `app/v1/games/sim/pizza-garden` | R3F |
| Echo Room | `app/v1/games/complex/echo-room` | R3F |
| Robot Queue | `app/v1/games/complex/robot-queue` | R3F |
| Grapple Swing | `app/v1/games/runner/grapple-swing` | R3F |

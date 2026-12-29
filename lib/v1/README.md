# 3D Game Study

v1 is the gamification study. It lives in the Next.js app: hub and games under `app/v1`, shared R3F under `components/v1`, and math / parts / catalog under `lib/v1`.

Game rules live in [SOUL.md](./SOUL.md). The hub list lives in [catalog.ts](./catalog.ts).

## Architecture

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

Full diagram and design rules: [SOUL.md](./SOUL.md).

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
- Tank Golf: `http://127.0.0.1:3000/v1/games/arcade/tank-golf`
- Cellar Watch: `http://127.0.0.1:3000/v1/games/complex/cellar-watch`
- Bomb Maze: `http://127.0.0.1:3000/v1/games/arcade/bomb-maze`
- Corner Shop: `http://127.0.0.1:3000/v1/games/sim/corner-shop`
- Pizza Garden: `http://127.0.0.1:3000/v1/games/sim/pizza-garden`
- Fishing: `http://127.0.0.1:3000/v1/games/sim/fishing`
- City Builder: `http://127.0.0.1:3000/v1/games/sim/city-builder`
- Echo Room: `http://127.0.0.1:3000/v1/games/complex/echo-room`
- Robot Queue: `http://127.0.0.1:3000/v1/games/complex/robot-queue`
- Grapple Swing: `http://127.0.0.1:3000/v1/games/runner/grapple-swing`
- Air Hockey: `http://127.0.0.1:3000/v1/games/arcade/air-hockey`
- Stack Tower: `http://127.0.0.1:3000/v1/games/arcade/stack-tower`
- Night Courier: `http://127.0.0.1:3000/v1/games/complex/night-courier`
- Circuit Racer: `http://127.0.0.1:3000/v1/games/arcade/circuit-racer`
- Fill the Bottle: `http://127.0.0.1:3000/v1/games/arcade/bottle-sort`
- Bowling: `http://127.0.0.1:3000/v1/games/arcade/bowling`
- Mini Golf: `http://127.0.0.1:3000/v1/games/arcade/mini-golf`
- Ball Serpent: `http://127.0.0.1:3000/v1/games/arcade/ball-serpent`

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
- Pause: every game supports Esc-to-pause. `MiniGameStage` owns the Esc listener and the shared pause overlay; a game arms it while playing with `usePauseGate(playing)` (see SOUL.md) and gates its step with `pausedRef` from `useGameCore`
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
| Tank Golf | `app/v1/games/arcade/tank-golf` | R3F |
| Cellar Watch | `app/v1/games/complex/cellar-watch` | R3F |
| Bomb Maze | `app/v1/games/arcade/bomb-maze` | R3F |
| Corner Shop | `app/v1/games/sim/corner-shop` | R3F |
| Pizza Garden | `app/v1/games/sim/pizza-garden` | R3F |
| Fishing | `app/v1/games/sim/fishing` | R3F |
| City Builder | `app/v1/games/sim/city-builder` | R3F |
| Echo Room | `app/v1/games/complex/echo-room` | R3F |
| Robot Queue | `app/v1/games/complex/robot-queue` | R3F |
| Grapple Swing | `app/v1/games/runner/grapple-swing` | R3F |
| Air Hockey | `app/v1/games/arcade/air-hockey` | R3F |
| Stack Tower | `app/v1/games/arcade/stack-tower` | R3F |
| Night Courier | `app/v1/games/complex/night-courier` | R3F |
| Circuit Racer | `app/v1/games/arcade/circuit-racer` | R3F |
| Fill the Bottle | `app/v1/games/arcade/bottle-sort` | R3F |
| Bowling | `app/v1/games/arcade/bowling` | R3F |
| Mini Golf | `app/v1/games/arcade/mini-golf` | R3F |
| Ball Serpent | `app/v1/games/arcade/ball-serpent` | R3F |

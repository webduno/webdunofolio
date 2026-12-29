# Webduno Portfolio

A personal portfolio site built with Next.js, featuring **Webduno v1** — a study of small, playable 3D games built with React Three Fiber (R3F). Every game shares the same stage, math helpers, HUD, sounds, and storage, so each one is a small experiment composed from the same reusable pieces.

- Portfolio: `http://127.0.0.1:3000`
- Game hub: `http://127.0.0.1:3000/v1`

Game rules and architecture live in [`lib/v1/SOUL.md`](./lib/v1/SOUL.md); run instructions and layout live in [`lib/v1/README.md`](./lib/v1/README.md). The hub list is generated from [`lib/v1/catalog.ts`](./lib/v1/catalog.ts).

## Getting started

```bash
npm install
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000) with your browser.

## The games (29)

All games live under `app/v1/games/<category>/<id>/`, are playable on desktop and mobile, and support **Esc to pause** (with an on-screen Resume button) while a run is in progress.

### Arcade
| Game | Route | What it is |
| --- | --- | --- |
| Pong | `/v1/games/arcade/pong` | Cabinet paddle rally against the computer. |
| Breakout | `/v1/games/arcade/breakout` | Smash the brick wall with paddle and ball. |
| Air Hockey | `/v1/games/arcade/air-hockey` | Solo practice or versus, first to score. |
| Snake | `/v1/games/arcade/snake` | Classic snake, growing with every bite. |
| Ball Serpent | `/v1/games/arcade/ball-serpent` | Zuma-style spiral: shoot to match 3+ of a color. |
| Bomb Maze | `/v1/games/arcade/bomb-maze` | Drop bombs to blast walls and reach the goal. |
| Stack Tower | `/v1/games/arcade/stack-tower` | Slide and drop blocks to stack a tower level by level. |
| Fill the Bottle | `/v1/games/arcade/bottle-sort` | Sort colored liquids between bottles; earn a bowling bonus round. |
| Bowling | `/v1/games/arcade/bowling` | Full 10-frame game — drag, aim, and roll for strikes. |
| Mini Golf | `/v1/games/arcade/mini-golf` | Drag-to-aim putts across hand-built holes. |
| Tank Golf | `/v1/games/arcade/tank-golf` | Aim a tank's shot through ramps, portals, and bumpers. |
| Circuit Racer | `/v1/games/arcade/circuit-racer` | Lap racing against rival cars on a 3D circuit. |
| Fridge Tower Defense | `/v1/games/arcade/fridge-tower` | Freeze invaders with ice makers to defend the fridge. |
| Text Typing Battle | `/v1/games/arcade/type-battle` | Type the shown word before the timer runs out. |

### Runner
| Game | Route | What it is |
| --- | --- | --- |
| Lane Runner | `/v1/games/runner/lane-runner` | Dodge obstacles across three lanes. |
| Last Stamp | `/v1/games/runner/last-stamp` | Endless belt runner — jump gaps, stomp parcels. |
| Grapple Swing | `/v1/games/runner/grapple-swing` | Hold to grapple anchors, let go to fling across biomes. |
| Flip Skate 360 | `/v1/games/runner/flip-skate` | Your phone IS the board — roll it 360° mid-air to land kickflips. |

### Complex
| Game | Route | What it is |
| --- | --- | --- |
| Night Courier | `/v1/games/complex/night-courier` | Third-person van deliveries against the clock. |
| Dock Door | `/v1/games/complex/dock-door` | Pick up bags, type their code, deliver before the shift ends. |
| Cellar Watch | `/v1/games/complex/cellar-watch` | Top-down dungeon crawler across floors of rooms. |
| Echo Room | `/v1/games/complex/echo-room` | Record echoes of yourself to hold pressure plates. |
| Robot Queue | `/v1/games/complex/robot-queue` | Program a robot with a command queue to clear each level. |
| Redstone Lab | `/v1/games/complex/redstone-lab` | Build a glowing circuit on a grid, then light every lamp. |

### Sim
| Game | Route | What it is |
| --- | --- | --- |
| Corner Shop | `/v1/games/sim/corner-shop` | Stock, price, and serve customers day by day. |
| Pizza Garden | `/v1/games/sim/pizza-garden` | Grow ingredients, bake pizzas, serve the queue. |
| Fishing | `/v1/games/sim/fishing` | Cast, wait for the nibble, and win the reel fight. |
| City Builder | `/v1/games/sim/city-builder` | Zone a grid, grow happiness, survive each night's upkeep. |

### Composite
| Game | Route | What it is |
| --- | --- | --- |
| Metro Greens | `/v1/games/composite/metro-greens` | Modular city builder assembled from every other game's proven systems (see `app/v1/games/composite/README.md`). |

## Layout

```text
app/v1/                  hub + games
app/v1/games/<cat>/<id>/
components/v1/           shared R3F stage, HUD, cameras, controls
lib/v1/                  catalog, math, storage, vanilla parts, rules
public/v1/sfx/           short sound effects
```

## Learn more

- [Next.js Documentation](https://nextjs.org/docs) — framework features and API.
- [Learn Next.js](https://nextjs.org/learn) — interactive tutorial.

Deploy on Vercel: see the [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying).

export type V1Game = {
  id: string;
  title: string;
  category: string;
  stack: string;
  href: string;
  parts: string[];
  status: string;
};

export type V1Category = {
  id: string;
  title: string;
  summary: string;
};

export const V1_CATEGORIES: V1Category[] = [
  {
    id: "arcade",
    title: "Arcade",
    summary: "Pong-like minigames that share paddles, balls, arenas, and score.",
  },
  {
    id: "runner",
    title: "Runner",
    summary: "Lane runners that share lane movement, spawners, and chase cameras.",
  },
  {
    id: "complex",
    title: "Complex",
    summary: "Larger studies with a game loop, short-term goals, rewards, and a long-term goal.",
  },
  {
    id: "sim",
    title: "Sim",
    summary: "Management games that run a small business day by day: stock, prices, customers, and rent.",
  },
  {
    id: "composite",
    title: "Composite",
    summary:
      "Games assembled from the proven systems of the other categories — one pure logic module per borrowed loop, wired together by the game component.",
  },
  {
    id: "showcase",
    title: "Showcase",
    summary:
      "Walk-through galleries, not games: a main hall of doors, each opening onto a sub-hallway of models built from primitives, grouped by the category they came from.",
  },
];

export const V1_GAMES: V1Game[] = [
  {
    id: "pong",
    title: "Pong",
    category: "arcade",
    stack: "r3f",
    href: "/v1/games/arcade/pong",
    parts: ["r3f-stage", "paddle", "ball", "cabinet", "storage", "achievements"],
    status: "playable",
  },
  {
    id: "breakout",
    title: "Breakout",
    category: "arcade",
    stack: "r3f",
    href: "/v1/games/arcade/breakout",
    parts: ["r3f-stage", "paddle", "ball", "bricks", "cabinet", "storage", "achievements"],
    status: "playable",
  },
  {
    id: "fridge-tower",
    title: "Fridge Tower Defense",
    category: "arcade",
    stack: "r3f",
    href: "/v1/games/arcade/fridge-tower",
    parts: ["r3f-stage", "storage"],
    status: "playable",
  },
  {
    id: "type-battle",
    title: "Text Typing Battle",
    category: "arcade",
    stack: "r3f",
    href: "/v1/games/arcade/type-battle",
    parts: ["r3f-stage"],
    status: "playable",
  },
  {
    id: "lane-runner",
    title: "Lane Runner",
    category: "runner",
    stack: "r3f",
    href: "/v1/games/runner/lane-runner",
    parts: ["r3f-stage", "lane-mover", "spawner", "chase-camera", "keyboard", "solid-box", "pointer", "game-hud"],
    status: "playable",
  },
  {
    id: "snake",
    title: "Snake",
    category: "arcade",
    stack: "r3f",
    href: "/v1/games/arcade/snake",
    parts: ["r3f-stage", "keyboard", "solid-box", "look-at", "storage", "achievements"],
    status: "playable",
  },
  {
    id: "last-stamp",
    title: "Last Stamp",
    category: "runner",
    stack: "r3f",
    href: "/v1/games/runner/last-stamp",
    parts: ["r3f-stage", "keyboard", "solid-box", "spawner", "game-hud"],
    status: "playable",
  },
  {
    id: "dock-door",
    title: "Dock Door",
    category: "complex",
    stack: "r3f",
    href: "/v1/games/complex/dock-door",
    parts: ["r3f-stage", "keyboard", "solid-box", "pointer", "storage"],
    status: "playable",
  },
  {
    id: "redstone-lab",
    title: "Redstone Lab",
    category: "complex",
    stack: "r3f",
    href: "/v1/games/complex/redstone-lab",
    parts: ["r3f-stage", "solid-box", "pointer", "game-hud", "storage", "achievements"],
    status: "playable",
  },
  {
    id: "tank-golf",
    title: "Tank Golf",
    category: "arcade",
    stack: "r3f",
    href: "/v1/games/arcade/tank-golf",
    parts: ["r3f-stage", "keyboard", "solid-box", "pointer", "low-poly-person"],
    status: "playable",
  },
  {
    id: "cellar-watch",
    title: "Cellar Watch",
    category: "complex",
    stack: "r3f",
    href: "/v1/games/complex/cellar-watch",
    parts: ["r3f-stage", "keyboard", "solid-box", "pointer"],
    status: "playable",
  },
  {
    id: "air-hockey",
    title: "Air Hockey",
    category: "arcade",
    stack: "r3f",
    href: "/v1/games/arcade/air-hockey",
    parts: ["r3f-stage", "paddle", "ball", "arena", "keyboard", "solid-box", "pointer", "game-hud"],
    status: "playable",
  },
  {
    id: "stack-tower",
    title: "Stack Tower",
    category: "arcade",
    stack: "r3f",
    href: "/v1/games/arcade/stack-tower",
    parts: ["r3f-stage", "keyboard", "solid-box", "pointer", "game-hud", "achievements"],
    status: "playable",
  },
  {
    id: "night-courier",
    title: "Night Courier",
    category: "complex",
    stack: "r3f",
    href: "/v1/games/complex/night-courier",
    parts: [
      "r3f-stage",
      "capsule",
      "third-person-camera",
      "touch-joystick",
      "keyboard",
      "solid-box",
      "pointer",
      "game-hud",
    ],
    status: "playable",
  },
  {
    id: "circuit-racer",
    title: "Circuit Racer",
    category: "arcade",
    stack: "r3f",
    href: "/v1/games/arcade/circuit-racer",
    parts: ["r3f-stage", "third-person-camera", "keyboard", "solid-box", "pointer", "game-hud", "storage"],
    status: "playable",
  },
  {
    id: "bottle-sort",
    title: "Fill the Bottle",
    category: "arcade",
    stack: "r3f",
    href: "/v1/games/arcade/bottle-sort",
    parts: ["r3f-stage", "solid-box", "pointer", "game-hud", "storage"],
    status: "playable",
  },
  {
    id: "bowling",
    title: "Bowling",
    category: "arcade",
    stack: "r3f",
    href: "/v1/games/arcade/bowling",
    parts: ["r3f-stage", "solid-box", "pointer", "game-hud", "storage", "achievements"],
    status: "playable",
  },
  {
    id: "mini-golf",
    title: "Mini Golf",
    category: "arcade",
    stack: "r3f",
    href: "/v1/games/arcade/mini-golf",
    parts: ["r3f-stage", "solid-box", "pointer", "game-hud", "storage", "achievements"],
    status: "playable",
  },
  {
    id: "contour-golf",
    title: "Contour Golf",
    category: "arcade",
    stack: "r3f",
    href: "/v1/games/arcade/contour-golf",
    parts: ["r3f-stage", "solid-box", "pointer", "game-hud", "storage"],
    status: "playable",
  },
  {
    id: "bomb-maze",
    title: "Bomb Maze",
    category: "arcade",
    stack: "r3f",
    href: "/v1/games/arcade/bomb-maze",
    parts: ["r3f-stage", "keyboard", "solid-box", "pointer"],
    status: "playable",
  },
  {
    id: "corner-shop",
    title: "Corner Shop",
    category: "sim",
    stack: "r3f",
    href: "/v1/games/sim/corner-shop",
    parts: ["r3f-stage", "solid-box", "low-poly-person", "button-3d", "pointer", "game-hud", "storage"],
    status: "playable",
  },
  {
    id: "pizza-garden",
    title: "Pizza Garden",
    category: "sim",
    stack: "r3f",
    href: "/v1/games/sim/pizza-garden",
    parts: ["r3f-stage", "solid-box", "low-poly-person", "button-3d", "pointer", "game-hud", "storage"],
    status: "playable",
  },
  {
    id: "fishing",
    title: "Fishing",
    category: "sim",
    stack: "r3f",
    href: "/v1/games/sim/fishing",
    parts: ["r3f-stage", "solid-box", "low-poly-person", "pointer", "game-hud", "storage", "achievements"],
    status: "playable",
  },
  {
    id: "city-builder",
    title: "City Builder",
    category: "sim",
    stack: "r3f",
    href: "/v1/games/sim/city-builder",
    parts: ["r3f-stage", "solid-box", "solid-cylinder", "low-poly-person", "capsule", "pointer", "game-hud", "storage"],
    status: "playable",
  },
  {
    id: "echo-room",
    title: "Echo Room",
    category: "complex",
    stack: "r3f",
    href: "/v1/games/complex/echo-room",
    parts: ["r3f-stage", "capsule", "touch-joystick", "keyboard", "solid-box", "pointer", "game-hud"],
    status: "playable",
  },
  {
    id: "robot-queue",
    title: "Robot Queue",
    category: "complex",
    stack: "r3f",
    href: "/v1/games/complex/robot-queue",
    parts: ["r3f-stage", "solid-box", "pointer", "game-hud"],
    status: "playable",
  },
  {
    id: "grapple-swing",
    title: "Grapple Swing",
    category: "runner",
    stack: "r3f",
    href: "/v1/games/runner/grapple-swing",
    parts: ["r3f-stage", "capsule", "spawner", "keyboard", "solid-box", "solid-cylinder", "pointer", "game-hud", "storage"],
    status: "playable",
  },
  {
    id: "ball-serpent",
    title: "Ball Serpent",
    category: "arcade",
    stack: "r3f",
    href: "/v1/games/arcade/ball-serpent",
    parts: ["r3f-stage", "ball", "pointer", "game-hud", "storage"],
    status: "playable",
  },
  {
    id: "metro-greens",
    title: "Metro Greens",
    category: "composite",
    stack: "r3f",
    href: "/v1/games/composite/metro-greens",
    parts: ["r3f-stage", "solid-box", "solid-cylinder", "low-poly-person", "pointer", "game-hud", "storage"],
    status: "playable",
  },
  {
    id: "flip-skate",
    title: "Flip Skate 360",
    category: "runner",
    stack: "r3f",
    href: "/v1/games/runner/flip-skate",
    parts: ["r3f-stage", "solid-box", "solid-cylinder", "low-poly-person", "keyboard", "pointer", "game-hud", "storage", "achievements"],
    status: "playable",
  },
  {
    id: "item-hallway",
    title: "Item Hallway",
    category: "showcase",
    stack: "r3f",
    href: "/v1/games/showcase/item-hallway",
    parts: ["r3f-stage", "capsule", "third-person-camera", "touch-joystick", "keyboard", "solid-box", "pointer"],
    status: "playable",
  },
];

export const V1_PARTS = [
  "r3f-stage",
  "paddle",
  "ball",
  "arena",
  "bricks",
  "lane-mover",
  "spawner",
  "chase-camera",
  "score-hud",
];

export const V1_REUSE =
  "Import existing math, core, and parts before writing a new copy. New parts go in lib/v1/parts and get listed here.";

export type V1SharedPart = {
  id: string;
  title: string;
  group: "stage" | "player" | "goal" | "world";
  summary: string;
  canBuild: string;
};

export const V1_SHARED_PARTS: V1SharedPart[] = [
  {
    id: "r3f-stage",
    title: "R3F stage",
    group: "stage",
    summary:
      "V1PlayShell and MiniGameStage give every game the same canvas, white background, lights, fog, optional orbit, snackbar, and camera slot.",
    canBuild: "Any new 3D study can start here without rebuilding the scene setup.",
  },
  {
    id: "solid-box",
    title: "SolidBox",
    group: "world",
    summary:
      "A boxy mesh used for paddles, balls, bricks, tiles, lanes, runners, and simple props.",
    canBuild: "Arcade tables, boards, tracks, and blocky characters.",
  },
  {
    id: "solid-cylinder",
    title: "SolidCylinder",
    group: "world",
    summary:
      "A cylinder mesh with the same color, shadow, and opacity props as SolidBox. Rotate it on X to face the camera as a round pickup, such as a coin.",
    canBuild: "Coins, wheels, barrels, and any round prop that SolidBox cannot round.",
  },
  {
    id: "cabinet",
    title: "Cabinet",
    group: "world",
    summary:
      "An arcade cabinet with a side camera, score, best score, and a blue start button on the machine.",
    canBuild: "Pong-like table games that play on the cabinet screen.",
  },
  {
    id: "game-hud",
    title: "GameHud",
    group: "goal",
    summary:
      "A corner HUD for score and best. Used when the game is not inside the cabinet.",
    canBuild: "Standing, overhead, or chase games that still need the same score flow.",
  },
  {
    id: "keyboard",
    title: "Keyboard controls",
    group: "player",
    summary:
      "WASD, arrows, and space through useKeyboardControls. Vanilla input.js covers keys and pointer for later Three games.",
    canBuild: "Paddle slides, lane switches, board movement, and jump or confirm actions.",
  },
  {
    id: "pointer",
    title: "Pointer and click",
    group: "player",
    summary:
      "R3F click hits on SolidBox and cabinet buttons. Games can also follow the pointer on a play plane.",
    canBuild: "Click-to-place boards, cabinet start buttons, and mouse-follow paddles.",
  },
  {
    id: "score",
    title: "Score and best",
    group: "goal",
    summary:
      "toScore and keepBest keep scores as whole numbers. GameCore adds snackbars and the fail beep.",
    canBuild: "Short goals such as rally points, cleared bricks, typed words, or survived obstacles.",
  },
  {
    id: "paddle",
    title: "Paddle",
    group: "player",
    summary:
      "Shared paddle state and movement for table games. Pong and Breakout already slide a paddle on the cabinet.",
    canBuild: "Any left-right paddle toy, including air hockey or a keeper wall.",
  },
  {
    id: "ball",
    title: "Ball",
    group: "world",
    summary:
      "Ball step, wall bounce, and paddle bounce. Pair it with AABB overlap checks from the shared math.",
    canBuild: "Rally games, brick breakers, and simple bounce toys.",
  },
  {
    id: "arena",
    title: "Arena",
    group: "world",
    summary:
      "Table bounds and arena meshes for cabinet play. The current R3F games rebuild the same idea with SolidBox walls.",
    canBuild: "Closed tables where a ball or player stays inside the edges.",
  },
  {
    id: "bricks",
    title: "Bricks",
    group: "world",
    summary:
      "A brick grid that can be hit and removed. Breakout is the current playable example.",
    canBuild: "Clear-the-board goals, breakable walls, and simple target rows.",
  },
  {
    id: "lane-mover",
    title: "Lane mover",
    group: "player",
    summary:
      "Lane positions and smooth lane shifts. Lane Runner already moves a runner across three lanes.",
    canBuild: "Endless runners, lane dodgers, and left-right traffic toys.",
  },
  {
    id: "spawner",
    title: "Spawner",
    group: "world",
    summary:
      "Timed obstacle or enemy spawn. Lane Runner sends blocks down the track; Fridge Tower sends invaders in waves.",
    canBuild: "NPCs, hazards, and wave goals that keep coming until the run ends.",
  },
  {
    id: "chase-camera",
    title: "Chase camera",
    group: "world",
    summary:
      "A follow camera that damps toward the runner and looks ahead down the track.",
    canBuild: "Runner and chase views where the world moves toward the player.",
  },
  {
    id: "look-at",
    title: "Look-at camera",
    group: "world",
    summary:
      "CameraLookAt holds a standing view on a target. Type Battle uses this kind of fixed viewpoint.",
    canBuild: "Desk, board, or character views that stay readable without orbit.",
  },
  {
    id: "score-hud",
    title: "Score HUD",
    group: "goal",
    summary:
      "A vanilla DOM score HUD for later Three / JS games. Current R3F games use Cabinet or GameHud instead.",
    canBuild: "HTML score overlays on non-R3F studies that still share the same score rules.",
  },
  {
    id: "capsule",
    title: "CapsuleBody",
    group: "player",
    summary:
      "A capsule character with a dark visor that shows which way it faces. Children ride on it, such as a carried package. Opacity below 1 makes a see-through ghost or echo.",
    canBuild: "Third-person walkers, chasers, and any game that needs a simple person.",
  },
  {
    id: "low-poly-person",
    title: "LowPolyPerson",
    group: "player",
    summary:
      "A flat-shaded person built from parts: sphere head with hair, stretched sphere torso, arms, box pants, and shoes. Skin, hair, and pants follow the shirt color. Arms reach forward when carrying.",
    canBuild: "Shopkeepers, customers, chefs, and any crowd that should read as people.",
  },
  {
    id: "button-3d",
    title: "Button3D",
    group: "player",
    summary: "A SolidBox with a label that takes taps inside the scene, so game actions stay in 3D.",
    canBuild: "Buy buttons, signs, seed pickers, and any in-scene control that works on mobile.",
  },
  {
    id: "third-person-camera",
    title: "Third-person camera",
    group: "world",
    summary:
      "ThirdPersonCamera sits behind and above a target at a yaw, damps toward it, and pulls in when a wall blocks the view.",
    canBuild: "Walking, delivery, and exploration games seen from behind the character.",
  },
  {
    id: "touch-joystick",
    title: "Touch joystick",
    group: "player",
    summary:
      "TouchJoystick is an on-screen stick for phones. It reports x and y from -1 to 1 and resets when released.",
    canBuild: "Any game with free movement on mobile, next to keyboard controls on desktop.",
  },
  {
    id: "math",
    title: "Shared math",
    group: "stage",
    summary:
      "Scalar helpers for clamp, lerp, damp, random, pick, score, and best. AABB helpers cover 2D and 3D overlap.",
    canBuild: "Movement, collision, spawning, and camera follow without new math copies.",
  },
  {
    id: "storage",
    title: "Shared progress",
    group: "goal",
    summary:
      "localStorage records live under the v1: prefix, one key per game. Each record keeps best, progress, and an optional save, and listGameProgress reads every game for the same player.",
    canBuild: "Saved runs and cross-game progress checks, such as Pizza Garden reading Fridge Tower or bottle progress.",
  },
  {
    id: "achievements",
    title: "Achievements",
    group: "goal",
    summary:
      "One shared trophy shelf (v1:achievements) for every game. Definitions live in lib/v1/achievements.ts; games call unlockAchievements and announce what is new, and /v1/achievements lists the shelf.",
    canBuild: "First-clear, milestone, and skill trophies that carry across games.",
  },
];

export const V1_GAME_TYPES = [
  {
    id: "toy",
    title: "Toy",
    formula: "Player",
    summary: "Controls and stats only. The fun is in moving, bouncing, or scoring with no larger mission.",
  },
  {
    id: "sandbox",
    title: "Sandbox",
    formula: "Player + Goal",
    summary: "The player has short or long goals, but the world can stay small.",
  },
  {
    id: "mission",
    title: "Mission",
    formula: "Player + Goal + World",
    summary: "Controls, stats, goals, a model, and NPCs or hazards together.",
  },
];

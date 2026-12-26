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
    id: "r3f",
    title: "React Three Fiber",
    summary: "Later games that reuse the same math and rules with an R3F view.",
  },
  {
    id: "complex",
    title: "Complex",
    summary: "Larger studies built from the same shared parts.",
  },
];

export const V1_GAMES: V1Game[] = [
  {
    id: "pong",
    title: "Pong",
    category: "arcade",
    stack: "r3f",
    href: "/v1/games/arcade/pong",
    parts: ["r3f-stage", "paddle", "ball"],
    status: "playable",
  },
  {
    id: "breakout",
    title: "Breakout",
    category: "arcade",
    stack: "r3f",
    href: "/v1/games/arcade/breakout",
    parts: ["r3f-stage", "paddle", "ball", "bricks"],
    status: "playable",
  },
  {
    id: "fridge-tower",
    title: "Fridge Tower Defense",
    category: "arcade",
    stack: "r3f",
    href: "/v1/games/arcade/fridge-tower",
    parts: ["r3f-stage"],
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
    id: "solid-calibration",
    title: "Solid Calibration",
    category: "arcade",
    stack: "r3f",
    href: "/v1/games/arcade/solid-calibration",
    parts: ["r3f-stage"],
    status: "playable",
  },
  {
    id: "color-calibration",
    title: "Color Calibration",
    category: "arcade",
    stack: "r3f",
    href: "/v1/games/arcade/color-calibration",
    parts: ["r3f-stage"],
    status: "playable",
  },
  {
    id: "lane-runner",
    title: "Lane Runner",
    category: "runner",
    stack: "r3f",
    href: "/v1/games/runner/lane-runner",
    parts: ["r3f-stage", "lane-mover", "spawner", "chase-camera"],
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

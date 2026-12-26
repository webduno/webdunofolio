"use client";

import { useMemo, useState } from "react";
import { V1_GAME_TYPES } from "@/lib/v1/catalog";
import styles from "./hub.module.css";

const PACE = ["Slow", "Steady", "Brisk", "Fast", "Wild"];
const DIFFICULTY = ["Easy", "Fair", "Tricky", "Hard", "Brutal"];
const SESSION = ["Toy loop", "Short run", "A few waves", "Long run", "Campaign"];
const WORLD_SIZE = ["Tiny", "Small", "Medium", "Wide", "Huge"];

type IdeaState = {
  keyboard: boolean;
  pointer: boolean;
  score: boolean;
  lives: boolean;
  shortGoal: boolean;
  longGoal: boolean;
  model: boolean;
  npcs: boolean;
  cabinet: boolean;
  chase: boolean;
  pace: number;
  difficulty: number;
  session: number;
  worldSize: number;
};

const START: IdeaState = {
  keyboard: true,
  pointer: false,
  score: true,
  lives: false,
  shortGoal: true,
  longGoal: false,
  model: true,
  npcs: false,
  cabinet: false,
  chase: false,
  pace: 3,
  difficulty: 2,
  session: 2,
  worldSize: 2,
};

function gameKind(idea: IdeaState) {
  const hasPlayer = idea.keyboard || idea.pointer || idea.score || idea.lives;
  const hasGoal = idea.shortGoal || idea.longGoal;
  const hasWorld = idea.model || idea.npcs || idea.cabinet || idea.chase;
  if (hasPlayer && hasGoal && hasWorld) return V1_GAME_TYPES[2];
  if (hasPlayer && hasGoal) return V1_GAME_TYPES[1];
  if (hasPlayer) return V1_GAME_TYPES[0];
  return null;
}

function suggestedParts(idea: IdeaState) {
  const parts = ["r3f-stage", "solid-box", "math"];
  if (idea.cabinet) parts.push("cabinet", "paddle", "ball", "arena");
  if (!idea.cabinet) parts.push("game-hud");
  if (idea.keyboard) parts.push("keyboard");
  if (idea.pointer) parts.push("pointer");
  if (idea.score || idea.shortGoal || idea.longGoal) parts.push("score");
  if (idea.chase) parts.push("lane-mover", "chase-camera");
  if (idea.npcs) parts.push("spawner");
  if (idea.model && !idea.chase && !idea.cabinet) parts.push("look-at");
  return parts;
}

function sketchLine(idea: IdeaState) {
  const kind = gameKind(idea);
  if (!kind) return "Turn on a player control or stat to start a toy.";

  const controls = [
    idea.keyboard ? "keyboard" : "",
    idea.pointer ? "pointer" : "",
  ].filter(Boolean);
  const stats = [idea.score ? "score" : "", idea.lives ? "lives" : ""].filter(Boolean);
  const goals = [
    idea.shortGoal ? "short goals" : "",
    idea.longGoal ? "long goals" : "",
  ].filter(Boolean);
  const world = [
    idea.model ? "a 3D model" : "",
    idea.npcs ? "NPCs or hazards" : "",
    idea.cabinet ? "a cabinet table" : "",
    idea.chase ? "a chase track" : "",
  ].filter(Boolean);

  const controlText = controls.length ? controls.join(" and ") : "simple controls";
  const statText = stats.length ? stats.join(" and ") : "no extra stats";
  const goalText = goals.length ? goals.join(" and ") : "no goal yet";
  const worldText = world.length ? world.join(", ") : "almost no world";

  return `${kind.title}: ${PACE[idea.pace - 1].toLowerCase()} pace, ${DIFFICULTY[idea.difficulty - 1].toLowerCase()} difficulty, ${SESSION[idea.session - 1].toLowerCase()}, ${WORLD_SIZE[idea.worldSize - 1].toLowerCase()} world. The player uses ${controlText} and ${statText}, chases ${goalText}, and plays with ${worldText}.`;
}

export function GameIdeaForm() {
  const [idea, setIdea] = useState<IdeaState>(START);
  const kind = gameKind(idea);
  const parts = useMemo(() => suggestedParts(idea), [idea]);
  const sketch = sketchLine(idea);

  const setFlag = (key: keyof IdeaState, value: boolean) => {
    setIdea((current) => ({ ...current, [key]: value }));
  };

  const setSlider = (key: "pace" | "difficulty" | "session" | "worldSize", value: number) => {
    setIdea((current) => ({ ...current, [key]: value }));
  };

  return (
    <section className={styles.ideaBlock}>
      <h2>Imagine a new game</h2>
      <p className={styles.muted}>
        A game is Player + Goal + World. Player is controls and stats. Goal is short and long.
        World is the model and NPCs. Player alone is a toy, player plus goal is a sandbox, and all
        three make a mission.
      </p>

      <div className={styles.ideaGrid}>
        <fieldset className={styles.ideaCard}>
          <legend>Player</legend>
          <label>
            <input
              type="checkbox"
              checked={idea.keyboard}
              onChange={(event) => setFlag("keyboard", event.target.checked)}
            />
            Keyboard controls
          </label>
          <label>
            <input
              type="checkbox"
              checked={idea.pointer}
              onChange={(event) => setFlag("pointer", event.target.checked)}
            />
            Pointer or click
          </label>
          <label>
            <input
              type="checkbox"
              checked={idea.score}
              onChange={(event) => setFlag("score", event.target.checked)}
            />
            Score stats
          </label>
          <label>
            <input
              type="checkbox"
              checked={idea.lives}
              onChange={(event) => setFlag("lives", event.target.checked)}
            />
            Lives or health
          </label>
        </fieldset>

        <fieldset className={styles.ideaCard}>
          <legend>Goal</legend>
          <label>
            <input
              type="checkbox"
              checked={idea.shortGoal}
              onChange={(event) => setFlag("shortGoal", event.target.checked)}
            />
            Short goal
          </label>
          <label>
            <input
              type="checkbox"
              checked={idea.longGoal}
              onChange={(event) => setFlag("longGoal", event.target.checked)}
            />
            Long goal
          </label>
        </fieldset>

        <fieldset className={styles.ideaCard}>
          <legend>World</legend>
          <label>
            <input
              type="checkbox"
              checked={idea.model}
              onChange={(event) => setFlag("model", event.target.checked)}
            />
            3D model
          </label>
          <label>
            <input
              type="checkbox"
              checked={idea.npcs}
              onChange={(event) => setFlag("npcs", event.target.checked)}
            />
            NPCs or hazards
          </label>
          <label>
            <input
              type="checkbox"
              checked={idea.cabinet}
              onChange={(event) => setFlag("cabinet", event.target.checked)}
            />
            Cabinet table
          </label>
          <label>
            <input
              type="checkbox"
              checked={idea.chase}
              onChange={(event) => setFlag("chase", event.target.checked)}
            />
            Chase track
          </label>
        </fieldset>
      </div>

      <div className={styles.sliderGrid}>
        <label>
          Pace: {PACE[idea.pace - 1]}
          <input
            type="range"
            min={1}
            max={5}
            value={idea.pace}
            onChange={(event) => setSlider("pace", Number(event.target.value))}
          />
        </label>
        <label>
          Difficulty: {DIFFICULTY[idea.difficulty - 1]}
          <input
            type="range"
            min={1}
            max={5}
            value={idea.difficulty}
            onChange={(event) => setSlider("difficulty", Number(event.target.value))}
          />
        </label>
        <label>
          Session: {SESSION[idea.session - 1]}
          <input
            type="range"
            min={1}
            max={5}
            value={idea.session}
            onChange={(event) => setSlider("session", Number(event.target.value))}
          />
        </label>
        <label>
          World size: {WORLD_SIZE[idea.worldSize - 1]}
          <input
            type="range"
            min={1}
            max={5}
            value={idea.worldSize}
            onChange={(event) => setSlider("worldSize", Number(event.target.value))}
          />
        </label>
      </div>

      <div className={styles.sketchCard}>
        <p className={styles.eyebrow}>{kind ? `${kind.formula} = ${kind.title}` : "Need a player"}</p>
        <p>{sketch}</p>
        <p className={styles.muted}>Already available parts for this sketch:</p>
        <div className={styles.parts}>
          {parts.map((part) => (
            <span className={styles.pill} key={part}>
              {part}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

"use client";

import { useLayoutEffect } from "react";
import { toScore } from "@/lib/v1/math/scalar.js";
import { useGameHudSetter } from "./MiniGameStage";

type GameHudProps = {
  score: number;
  best: number;
  playing: boolean;
  prompt?: string;
};

export function GameHud({
  score,
  best,
  playing,
  prompt = "Play",
}: GameHudProps) {
  const setHud = useGameHudSetter();

  useLayoutEffect(() => {
    setHud(
      <div className="game-hud">
        <div className="game-hud-score">{playing ? toScore(score) : prompt}</div>
        {best > 0 && <div className="game-hud-best">{toScore(best)}</div>}
      </div>
    );

    return () => setHud(null);
  }, [score, best, playing, prompt, setHud]);

  return null;
}

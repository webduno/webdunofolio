"use client";

import { useLayoutEffect } from "react";
import { toScore } from "@/lib/v1/math/scalar.js";
import { useGameCore } from "./GameCore";
import { useGameHudSetter } from "./MiniGameStage";

type GameHudProps = {
  score: number;
  best: number;
  playing: boolean;
  prompt?: string;
  onStart: () => void;
};

export function GameHud({
  score,
  best,
  playing,
  prompt = "Play",
  onStart,
}: GameHudProps) {
  const setHud = useGameHudSetter();
  const { playSoundEffect, showSnackbar } = useGameCore();

  useLayoutEffect(() => {
    const handleStart = () => {
      if (playing) {
        playSoundEffect("/v1/sfx/short/badbip.wav");
        showSnackbar("Game is already in progress!");
        return;
      }
      onStart();
    };

    setHud(
      <div className="game-hud">
        <div className="game-hud-score">{playing ? toScore(score) : prompt}</div>
        {best > 0 && <div className="game-hud-best">{toScore(best)}</div>}
        {!playing && (
          <button className="game-hud-start" type="button" onClick={handleStart}>
            Play
          </button>
        )}
      </div>
    );

    return () => setHud(null);
  }, [score, best, playing, prompt, onStart, playSoundEffect, showSnackbar, setHud]);

  return null;
}

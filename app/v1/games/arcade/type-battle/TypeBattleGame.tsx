"use client";

import { useEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { keepBest, pick, toScore } from "@/lib/v1/math/scalar.js";
import { CameraLookAt } from "@/components/v1/CameraLookAt";
import { SolidBox } from "@/components/v1/SolidBox";
import { useGameCore, usePauseGate } from "@/components/v1/GameCore";
import { useGameHudSetter } from "@/components/v1/MiniGameStage";
import adjectives from "./adjectives.json";
import nouns from "./nouns.json";

const ADJECTIVES = (adjectives as string[]).map((word) => word.trim().toLowerCase());
const NOUNS = (nouns as string[]).map((word) => word.trim().toLowerCase());

function timeForWord(word: string, score: number) {
  const baseTime = Math.max(2, word.length);
  const timeReduction = (score / 15) * (baseTime / 2);
  return Math.max(2, baseTime - timeReduction);
}

function nextWord(score: number) {
  const adjectiveFirst = Math.random() > 0.5;
  const first = pick(adjectiveFirst ? ADJECTIVES : NOUNS);
  if (score >= 20 && Math.random() > 0.5) {
    const second = pick(adjectiveFirst ? NOUNS : ADJECTIVES);
    return { word: `${first} ${second}`, combined: true };
  }
  return { word: first, combined: false };
}

function letterColor(word: string, typed: string, index: number) {
  if (index >= typed.length) return "#d0d7de";
  return typed[index] === word[index] ? "#3ddc84" : "#ff6b6b";
}

export function TypeBattleGame() {
  const { pausedRef, playSoundEffect, showSnackbar } = useGameCore();
  const setHud = useGameHudSetter();
  const playingRef = useRef(false);
  const wordRef = useRef("");
  const inputRef = useRef("");
  const fieldRef = useRef<HTMLInputElement>(null);
  const scoreRef = useRef(0);
  const livesRef = useRef(3);
  const passesRef = useRef(3);
  const timeRef = useRef(0);
  const combinedRef = useRef(false);
  const reversedRef = useRef(false);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [playing, setPlaying] = useState(false);
  usePauseGate(playing);
  const [word, setWord] = useState("");
  const [typed, setTyped] = useState("");
  const [lives, setLives] = useState(3);
  const [passes, setPasses] = useState(3);
  const [timeLeft, setTimeLeft] = useState(0);
  const [combined, setCombined] = useState(false);
  const [reversed, setReversed] = useState(false);

  const showWord = () => {
    setWord(wordRef.current);
    setTyped(inputRef.current);
    setLives(livesRef.current);
    setPasses(passesRef.current);
    setTimeLeft(timeRef.current);
    setCombined(combinedRef.current);
    setReversed(reversedRef.current);
    setScore(toScore(scoreRef.current));
  };

  const dealWord = () => {
    const dealt = nextWord(scoreRef.current);
    wordRef.current = dealt.word;
    combinedRef.current = dealt.combined;
    reversedRef.current = scoreRef.current > 7 && Math.random() > 0.5;
    inputRef.current = "";
    timeRef.current = timeForWord(dealt.word, scoreRef.current);
    showWord();
  };

  const focusField = () => {
    fieldRef.current?.focus({ preventScroll: true });
  };

  const endGame = () => {
    playingRef.current = false;
    setBest((current) => keepBest(current, scoreRef.current));
    setPlaying(false);
    fieldRef.current?.blur();
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar(`Score ${toScore(scoreRef.current)}`);
  };

  const loseLife = () => {
    livesRef.current -= 1;
    if (livesRef.current <= 0) {
      showWord();
      endGame();
      return;
    }
    playSoundEffect("/v1/sfx/short/badbip.wav");
    showSnackbar(`Lives ${livesRef.current}`);
    dealWord();
  };

  const handleStart = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    if (playing) {
      playSoundEffect("/v1/sfx/short/badbip.wav");
      showSnackbar("Game is already in progress!");
      return;
    }
    startGame();
  };

  const startGame = () => {
    scoreRef.current = 0;
    livesRef.current = 3;
    passesRef.current = 3;
    playingRef.current = true;
    setPlaying(true);
    dealWord();
    focusField();
    showSnackbar("Type the word. Enter passes.");
  };

  const tryPass = () => {
    if (!playingRef.current || pausedRef.current) return;
    if (inputRef.current.trim() === wordRef.current) return;
    if (passesRef.current <= 0) {
      showSnackbar("No passes left");
      return;
    }
    passesRef.current -= 1;
    showSnackbar("Pass used");
    dealWord();
  };

  const applyTyped = (value: string) => {
    if (!playingRef.current || pausedRef.current) return;
    const next = value.toLowerCase().slice(0, 40);
    inputRef.current = next;
    if (next.trim() === wordRef.current) {
      scoreRef.current += 1;
      dealWord();
      return;
    }
    showWord();
  };

  useEffect(() => {
    setHud(
      <input
        ref={fieldRef}
        value={typed}
        onChange={(event) => applyTyped(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          tryPass();
        }}
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        inputMode="text"
        enterKeyHint="go"
        aria-label="Type the word"
        style={{
          position: "fixed",
          left: "50%",
          top: 8,
          width: 24,
          height: 24,
          opacity: 0.02,
          fontSize: 16,
          border: 0,
          padding: 0,
          zIndex: 8,
        }}
      />
    );
    return () => setHud(null);
  }, [setHud, typed]);

  useEffect(() => {
    if (!playing) return;
    focusField();
    const keepFocus = () => focusField();
    window.addEventListener("pointerdown", keepFocus);
    return () => window.removeEventListener("pointerdown", keepFocus);
  }, [playing]);

  useFrame((_, delta) => {
    if (!playingRef.current || pausedRef.current) return;
    const dt = Math.min(delta, 1 / 30);
    timeRef.current -= dt;
    if (timeRef.current <= 0) {
      timeRef.current = 0;
      loseLife();
      return;
    }
    setTimeLeft(timeRef.current);
  });

  const shown = reversed ? word.split("").reverse().join("") : word;
  const shownTyped = typed;

  return (
    <>
      <CameraLookAt target={[0, 0.7, 0]} />
      <SolidBox args={[8, 0.2, 6]} color="#e8d2b0" position={[0, -0.1, 0]} />
      <SolidBox args={[4.6, 2.4, 0.18]} color="#333333" position={[0, 1.2, -0.4]} />
      <SolidBox
        args={[1.4, 0.28, 0.7]}
        color="#0099ff"
        position={[0, 0.16, 1.55]}
        onClick={handleStart}
      />
      <Text
        color="#0099ff"
        fontSize={playing ? 0.28 : 0.16}
        position={playing ? [-1.35, 0.28, 1.55] : [0, 0.42, 1.58]}
        anchorX="center"
        onClick={handleStart}
      >
        {playing ? String(toScore(score)) : "Click the BLUE Button to Play"}
      </Text>
      {best > 0 && (
        <Text
          color="#ff9900"
          fontSize={0.18}
          position={playing ? [1.35, 0.28, 1.55] : [1.35, 0.42, 1.58]}
          anchorX="center"
        >
          {toScore(best)}
        </Text>
      )}
      {playing && (
        <Text
          color="#456"
          fontSize={0.12}
          maxWidth={4.2}
          textAlign="center"
          position={[0, 0.05, 1.95]}
          anchorX="center"
        >
          Type the word. Enter skips.
        </Text>
      )}
      {!playing && (
        <Text
          color="#dbeafe"
          fontSize={0.16}
          maxWidth={3.8}
          textAlign="center"
          position={[0, 1.2, -0.28]}
          anchorX="center"
        >
          {"Type the word on the screen.\nEnter skips a word.\n3 lives and 3 passes."}
        </Text>
      )}
      {playing && (
        <>
          <Text
            color={reversed ? "#ff9900" : "#dbeafe"}
            fontSize={0.22}
            position={[0, 1.9, -0.28]}
            anchorX="center"
          >
            {combined
              ? reversed
                ? "double trouble <<< backwards"
                : "double trouble"
              : reversed
                ? "<<< backwards <<<"
                : "type this"}
          </Text>
          {reversed && (
            <>
              <SolidBox
                args={[shown.length * 0.24 + 0.2, 0.05, 0.02]}
                color="#ff9900"
                position={[0, 1.02, -0.3]}
                castShadow={false}
              />
              {[-1, 1].map((side) => (
                <Text
                  key={side}
                  color="#ff9900"
                  fontSize={0.26}
                  position={[side * (shown.length * 0.12 + 0.3), 1.25, -0.28]}
                  anchorX="center"
                >
                  {"<"}
                </Text>
              ))}
            </>
          )}
          <group position={[0, 1.25, -0.28]}>
            {shown.split("").map((letter, index) => {
              const sourceIndex = reversed ? shown.length - 1 - index : index;
              return (
                <Text
                  key={`${letter}-${index}`}
                  color={letterColor(word, shownTyped, sourceIndex)}
                  fontSize={0.32}
                  position={[(index - (shown.length - 1) / 2) * 0.24, 0, 0]}
                  anchorX="center"
                >
                  {letter === " " ? "·" : letter}
                </Text>
              );
            })}
          </group>
          <Text color="#7ad7ff" fontSize={0.24} position={[0, 0.7, -0.28]} anchorX="center">
            {typed || " "}
          </Text>
          <Text color="#ffffff" fontSize={0.16} position={[0, 0.28, -0.28]} anchorX="center">
            {`time ${Math.ceil(timeLeft)}   lives ${lives}   pass ${passes}`}
          </Text>
        </>
      )}
    </>
  );
}

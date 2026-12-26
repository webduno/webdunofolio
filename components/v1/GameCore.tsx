"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";

type GameCoreValue = {
  snackbar: string;
  orbitLocked: boolean;
  setOrbitLocked: (locked: boolean) => void;
  showSnackbar: (message: string, autoClose?: number) => void;
  playSoundEffect: (soundPath: string, volume?: number) => void;
};

const GameCoreContext = createContext<GameCoreValue | null>(null);

export function GameCoreProvider({ children }: { children: ReactNode }) {
  const [snackbar, setSnackbar] = useState("");
  const [orbitLocked, setOrbitLocked] = useState(false);
  const timeoutRef = useRef(0);

  const showSnackbar = useCallback((message: string, autoClose = 1800) => {
    setSnackbar(message);
    window.clearTimeout(timeoutRef.current);
    timeoutRef.current = window.setTimeout(() => setSnackbar(""), autoClose);
  }, []);

  const playSoundEffect = useCallback((soundPath: string, volume = 1) => {
    const audio = new Audio(soundPath);
    audio.volume = volume;
    audio.play().catch(() => {});
  }, []);

  const value = useMemo(
    () => ({ snackbar, orbitLocked, setOrbitLocked, showSnackbar, playSoundEffect }),
    [snackbar, orbitLocked, showSnackbar, playSoundEffect]
  );

  return <GameCoreContext.Provider value={value}>{children}</GameCoreContext.Provider>;
}

export function useGameCore() {
  const context = useContext(GameCoreContext);
  if (!context) {
    throw new Error("useGameCore must be used within a GameCoreProvider");
  }
  return context;
}

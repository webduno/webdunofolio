"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from "react";

type GameCoreValue = {
  snackbar: string;
  orbitLocked: boolean;
  setOrbitLocked: (locked: boolean) => void;
  showSnackbar: (message: string, autoClose?: number) => void;
  playSoundEffect: (soundPath: string, volume?: number) => void;
  paused: boolean;
  pausedRef: MutableRefObject<boolean>;
  pauseArmedRef: MutableRefObject<boolean>;
  setPaused: (next: boolean) => void;
  togglePaused: () => void;
  setPauseArmed: (armed: boolean) => void;
};

const GameCoreContext = createContext<GameCoreValue | null>(null);

export function GameCoreProvider({ children }: { children: ReactNode }) {
  const [snackbar, setSnackbar] = useState("");
  const [orbitLocked, setOrbitLocked] = useState(false);
  const [paused, setPausedState] = useState(false);
  const pausedRef = useRef(false);
  const pauseArmedRef = useRef(false);
  const pauseArmCount = useRef(0);
  const timeoutRef = useRef(0);

  const setPaused = useCallback((next: boolean) => {
    pausedRef.current = next;
    setPausedState(next);
  }, []);

  const togglePaused = useCallback(() => {
    setPaused(!pausedRef.current);
  }, [setPaused]);

  const setPauseArmed = useCallback(
    (armed: boolean) => {
      pauseArmCount.current = Math.max(0, pauseArmCount.current + (armed ? 1 : -1));
      pauseArmedRef.current = pauseArmCount.current > 0;
      if (!pauseArmedRef.current) setPaused(false);
    },
    [setPaused]
  );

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
    () => ({
      snackbar,
      orbitLocked,
      setOrbitLocked,
      showSnackbar,
      playSoundEffect,
      paused,
      pausedRef,
      pauseArmedRef,
      setPaused,
      togglePaused,
      setPauseArmed,
    }),
    [snackbar, orbitLocked, showSnackbar, playSoundEffect, paused, setPaused, togglePaused, setPauseArmed]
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

// Arms the shared Esc-to-pause while `active` is true (e.g. the game's
// existing `playing` state). Games gate their step with `pausedRef`.
export function usePauseGate(active: boolean) {
  const { setPauseArmed } = useGameCore();

  useEffect(() => {
    if (!active) return;
    setPauseArmed(true);
    return () => setPauseArmed(false);
  }, [active, setPauseArmed]);
}

"use client";

import { useEffect, useState } from "react";

export type KeyboardControls = {
  moveForward: boolean;
  moveBackward: boolean;
  moveLeft: boolean;
  moveRight: boolean;
  jump: boolean;
};

const idleKeys: KeyboardControls = {
  moveForward: false,
  moveBackward: false,
  moveLeft: false,
  moveRight: false,
  jump: false,
};

function applyKey(code: string, pressed: boolean, keys: KeyboardControls): KeyboardControls {
  if (code === "KeyW" || code === "ArrowUp") return { ...keys, moveForward: pressed };
  if (code === "KeyS" || code === "ArrowDown") return { ...keys, moveBackward: pressed };
  if (code === "KeyA" || code === "ArrowLeft") return { ...keys, moveLeft: pressed };
  if (code === "KeyD" || code === "ArrowRight") return { ...keys, moveRight: pressed };
  if (code === "Space") return { ...keys, jump: pressed };
  return keys;
}

export function useKeyboardControls(): KeyboardControls {
  const [keys, setKeys] = useState<KeyboardControls>(idleKeys);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(event.code)) {
        event.preventDefault();
      }
      setKeys((prev) => applyKey(event.code, true, prev));
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      setKeys((prev) => applyKey(event.code, false, prev));
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, []);

  return keys;
}

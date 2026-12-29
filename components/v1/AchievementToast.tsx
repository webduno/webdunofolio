"use client";

// AchievementToast — the Steam-style popup for the shared trophy shelf.
// Mounted once in the root layout; listens for ACHIEVEMENT_UNLOCKED_EVENT
// (dispatched by unlockAchievements in lib/v1/achievements) and shows a
// badge card top-center for a few seconds. Games never announce
// trophies themselves anymore — unlock and the toast takes care of it.

import { useEffect, useRef, useState } from "react";
import {
  ACHIEVEMENT_UNLOCKED_EVENT,
  TIER_LABELS,
  TIER_POINTS,
  type AchievementDef,
} from "@/lib/v1/achievements";

type Toast = { def: AchievementDef; key: number };

export function AchievementToast() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const counterRef = useRef(0);

  useEffect(() => {
    const onUnlock = (event: Event) => {
      const def = (event as CustomEvent<AchievementDef>).detail;
      if (!def?.id) return;
      counterRef.current += 1;
      const key = counterRef.current;
      setToasts((current) => [...current.slice(-2), { def, key }]);
      window.setTimeout(() => {
        setToasts((current) => current.filter((toast) => toast.key !== key));
      }, 4200);
    };
    window.addEventListener(ACHIEVEMENT_UNLOCKED_EVENT, onUnlock);
    return () => window.removeEventListener(ACHIEVEMENT_UNLOCKED_EVENT, onUnlock);
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div
      style={{
        position: "fixed",
        top: 16,
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 60,
        display: "flex",
        flexDirection: "column",
        gap: 8,
        pointerEvents: "none",
        fontFamily: "'Segoe UI', sans-serif",
      }}
    >
      {toasts.map(({ def, key }) => (
        <div
          key={key}
          role="status"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            background: "#ffffff",
            border: "2px solid #ff9900",
            borderRadius: 10,
            boxShadow: "4px 4px 0 #b4c0ce",
            padding: "8px 12px",
            maxWidth: "min(300px, calc(100vw - 32px))",
          }}
        >
          <span
            aria-hidden="true"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 40,
              height: 40,
              borderRadius: "50%",
              background: "#e6edf4",
              boxShadow: "inset 3px 3px 0 #c5d0dc",
              fontSize: 20,
              flex: "0 0 auto",
            }}
          >
            {def.icon}
          </span>
          <span style={{ minWidth: 0 }}>
            <span style={{ display: "block", fontWeight: 700, fontSize: 12, color: "#ff9900" }}>
              Achievement unlocked
            </span>
            <span style={{ display: "block", fontWeight: 700, fontSize: 14, color: "#123" }}>
              {def.name}
            </span>
            <span style={{ display: "block", fontSize: 11, color: "#456" }}>
              {TIER_LABELS[def.tier]} · +{TIER_POINTS[def.tier]} pts — {def.how}
            </span>
          </span>
        </div>
      ))}
    </div>
  );
}

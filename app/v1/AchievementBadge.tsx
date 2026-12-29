"use client";

// AchievementBadge — the hub nav chip: how many trophies (and points) the
// player has earned so far. Reads the shared shelf once on mount.

import { useEffect, useState } from "react";
import Link from "next/link";
import { ACHIEVEMENT_UNLOCKED_EVENT, earnedPoints, readAchievements } from "@/lib/v1/achievements";

export function AchievementBadge() {
  const [summary, setSummary] = useState<{ count: number; points: number } | null>(null);

  useEffect(() => {
    const refresh = () => {
      const state = readAchievements();
      setSummary({ count: Object.keys(state).length, points: earnedPoints(state) });
    };
    refresh();
    window.addEventListener(ACHIEVEMENT_UNLOCKED_EVENT, refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener(ACHIEVEMENT_UNLOCKED_EVENT, refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  return (
    <Link href="/v1/achievements">
      🏆 Achievements
      {summary ? ` · ${summary.count} · ${summary.points} pts` : ""}
    </Link>
  );
}

"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  ACHIEVEMENTS,
  TIER_LABELS,
  TIER_POINTS,
  earnedPoints,
  gameTitle,
  readAchievements,
  tierCounts,
} from "@/lib/v1/achievements";
import styles from "./achievements.module.css";

// The 3D tree modal pulls in the R3F Canvas; load it on demand so the
// shelf page itself stays light until the button is pressed.
const TrophyTreeModal = dynamic(
  () => import("./TrophyTreeModal").then((mod) => mod.TrophyTreeModal),
  { ssr: false }
);

const FILTERS = [
  { id: "all", label: "All" },
  { id: "earned", label: "Earned" },
  { id: "locked", label: "Locked" },
] as const;

type FilterId = (typeof FILTERS)[number]["id"];

export default function AchievementsPage() {
  const [filter, setFilter] = useState<FilterId>("all");
  const [treeOpen, setTreeOpen] = useState(false);
  // Snapshot once on mount: localStorage is the source of truth, and this
  // page never mutates it.
  const [unlocked] = useState(() => readAchievements());
  const earned = useMemo(() => Object.keys(unlocked).length, [unlocked]);
  const points = useMemo(() => earnedPoints(unlocked), [unlocked]);
  const tiers = useMemo(() => tierCounts(unlocked), [unlocked]);
  const totalPoints = ACHIEVEMENTS.reduce((sum, def) => sum + TIER_POINTS[def.tier], 0);
  const pct = Math.round((earned / Math.max(1, ACHIEVEMENTS.length)) * 100);

  const visible = ACHIEVEMENTS.filter((achievement) => {
    const has = achievement.id in unlocked;
    if (filter === "earned") return has;
    if (filter === "locked") return !has;
    return true;
  });

  // Group by game, site-wide first.
  const groups = useMemo(() => {
    const map = new Map<string, typeof visible>();
    for (const achievement of visible) {
      const key = achievement.gameId ?? "site";
      const list = map.get(key) ?? [];
      list.push(achievement);
      map.set(key, list);
    }
    return [...map.entries()].sort((a, b) => {
      if (a[0] === "site") return -1;
      if (b[0] === "site") return 1;
      return a[0].localeCompare(b[0]);
    });
  }, [visible]);

  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <Link className={styles.brand} href="/v1">
          3D Game Study
        </Link>
        <nav className={styles.nav}>
          <Link href="/v1">Games</Link>
          <Link href="/">Portfolio</Link>
        </nav>
      </header>

      <main className={styles.main}>
        <section className={styles.hero}>
          <p className={styles.eyebrow}>trophy shelf</p>
          <h1>Achievements</h1>
          <p className={styles.lead}>
            Every trophy across every game, on one shelf. Earned {earned} of {ACHIEVEMENTS.length}{" "}
            ({pct}%) for {points} of {totalPoints} points — clear levels, build clever circuits,
            and flip every switch.
          </p>
          <p className={styles.tierRow}>
            {(Object.keys(TIER_LABELS) as Array<keyof typeof TIER_LABELS>).map((tier) => (
              <span key={tier} className={`${styles.tierChip} ${styles[`tier_${tier}`]}`}>
                {TIER_LABELS[tier]} ×{tiers[tier]} · {TIER_POINTS[tier]} pts
              </span>
            ))}
          </p>
          <div className={styles.bar} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div className={styles.barFill} style={{ width: `${pct}%` }} />
          </div>
          <div className={styles.filters} role="tablist" aria-label="Filter achievements">
            {FILTERS.map((option) => (
              <button
                key={option.id}
                type="button"
                role="tab"
                aria-selected={filter === option.id}
                className={`${styles.filterBtn} ${filter === option.id ? styles.filterBtnActive : ""}`}
                onClick={() => setFilter(option.id)}
              >
                {option.label}
              </button>
            ))}
          </div>
          <button type="button" className={styles.treeBtn} onClick={() => setTreeOpen(true)}>
            🌳 View trophy tree
          </button>
        </section>

        {treeOpen ? <TrophyTreeModal unlocked={unlocked} onClose={() => setTreeOpen(false)} /> : null}

        {groups.length === 0 ? (
          <p className={styles.empty}>Nothing here yet — go earn something.</p>
        ) : null}

        {groups.map(([gameId, list]) => (
          <section className={styles.group} key={gameId}>
            <h2>{gameTitle(gameId === "site" ? null : gameId)}</h2>
            <div className={styles.grid}>
              {list.map((achievement) => {
                const at = unlocked[achievement.id];
                const has = at !== undefined;
                return (
                  <article
                    key={achievement.id}
                    className={`${styles.card} ${has ? styles.cardEarned : styles.cardLocked}`}
                  >
                    <div className={styles.badge} aria-hidden="true">
                      {achievement.icon}
                    </div>
                    <h3>{achievement.name}</h3>
                    <p className={`${styles.tierChip} ${styles[`tier_${achievement.tier}`]}`}>
                      {TIER_LABELS[achievement.tier]} · {TIER_POINTS[achievement.tier]} pts
                    </p>
                    <p className={styles.how}>{achievement.how}</p>
                    <p className={styles.state}>
                      {has
                        ? `Earned ${new Date(at).toLocaleDateString()}`
                        : "Locked"}
                    </p>
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      </main>
    </div>
  );
}

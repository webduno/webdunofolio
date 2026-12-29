"use client";

// TrophyTreeModal — the dialog the achievements page opens from its
// "View trophy tree" button. Frames the 3D trophy tree (TrophyTree.tsx):
// header with the earned summary, the canvas, and a detail panel for the
// clicked trophy orb. Closes on the backdrop, the Close button, or Escape.

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ACHIEVEMENTS,
  TIER_LABELS,
  TIER_POINTS,
  earnedPoints,
  gameTitle,
  type AchievementDef,
  type AchievementState,
} from "@/lib/v1/achievements";
import { TrophyTree } from "./TrophyTree";
import styles from "./achievements.module.css";

export type TrophyTreeModalProps = {
  unlocked: AchievementState;
  onClose: () => void;
};

export function TrophyTreeModal({ unlocked, onClose }: TrophyTreeModalProps) {
  const [selected, setSelected] = useState<AchievementDef | null>(null);
  const [spin, setSpin] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  const earned = Object.keys(unlocked).length;
  const points = earnedPoints(unlocked);
  const totalPoints = ACHIEVEMENTS.reduce((sum, def) => sum + TIER_POINTS[def.tier], 0);
  const pct = Math.round((earned / Math.max(1, ACHIEVEMENTS.length)) * 100);
  const selectedAt = selected ? unlocked[selected.id] : undefined;

  // Escape closes; focus the close button so keyboard users land inside.
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const detail = useMemo(() => {
    if (!selected) return null;
    return {
      ...selected,
      title: gameTitle(selected.gameId),
      earnedAt: selectedAt !== undefined ? new Date(selectedAt).toLocaleDateString() : null,
    };
  }, [selected, selectedAt]);

  return (
    <div
      className={styles.treeBackdrop}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={styles.treeDialog} role="dialog" aria-modal="true" aria-labelledby="trophy-tree-title">
        <div className={styles.treeHead}>
          <div>
            <p className={styles.eyebrow}>trophy tree</p>
            <h2 id="trophy-tree-title">Trophy Tree</h2>
            <p className={styles.treeSummary}>
              {earned} of {ACHIEVEMENTS.length} earned ({pct}%) · {points} of {totalPoints} pts — drag
              to orbit, scroll to zoom, right-drag to pan. Click a trophy for details.
            </p>
          </div>
          <div className={styles.treeActions}>
            <button
              type="button"
              className={`${styles.filterBtn} ${spin ? styles.filterBtnActive : ""}`}
              aria-pressed={spin}
              onClick={() => setSpin((current) => !current)}
            >
              {spin ? "Stop spin" : "Auto-spin"}
            </button>
            <button ref={closeRef} type="button" className={styles.treeClose} onClick={onClose} aria-label="Close trophy tree">
              ✕
            </button>
          </div>
        </div>

        <TrophyTree unlocked={unlocked} selectedId={selected?.id ?? null} onSelect={setSelected} spin={spin} />

        <div className={styles.treePanel} aria-live="polite">
          {detail ? (
            <>
              <span className={styles.treePanelBadge} aria-hidden="true">
                {detail.icon}
              </span>
              <div className={styles.treePanelBody}>
                <h3>{detail.name}</h3>
                <p className={`${styles.tierChip} ${styles[`tier_${detail.tier}`]}`}>
                  {TIER_LABELS[detail.tier]} · {TIER_POINTS[detail.tier]} pts
                </p>
                <p className={styles.how}>
                  {detail.title} — {detail.how}.{" "}
                  {detail.earnedAt ? `Earned ${detail.earnedAt}.` : "Locked."}
                </p>
              </div>
            </>
          ) : (
            <p className={styles.how}>
              Pick a trophy orb to see how to earn it. Bright orbs are earned; pale ones are still
              locked.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

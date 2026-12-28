import { TRACKS } from "./circuitRacerTrack";

export type HistoryChapter = {
  trackIndex: number;
  title: string;
  lore: string;
};

// History follows a fixed list of tracks. Finish on the podium to unlock
// the next chapter; practice mode ignores this list and can test any track.
export const HISTORY_QUALIFY_PLACE = 3;

const CHAPTER_LAYOUT: { track: string; title: string; lore: string }[] = [
  {
    track: "Classic",
    title: "Chapter 1 · Home Turf",
    lore: "The old Classic circuit behind the Webduno garage, where every driver learns to brake late. The crew painted the kerbs red and white the night before your first race — now go earn your first chapter.",
  },
  {
    track: "Esses",
    title: "Chapter 2 · The S Curves",
    lore: "Beyond the garage road the Esses twist like a river. Old-timers say the car dances here: left, right, left — whoever keeps the rhythm keeps the lead.",
  },
  {
    track: "Hairpin",
    title: "Chapter 3 · The Long Way Round",
    lore: "A delivery route turned racetrack. One hairpin so tight the marshals chalked a warning on the asphalt: brake early, roll through, then floor it home.",
  },
  {
    track: "Speed Oval",
    title: "Chapter 4 · Flat Out",
    lore: "The fastest loop in the valley, built for one thing — speed. Win the finale and the garage roof gets your name in chalk, next to the legends.",
  },
];

export const HISTORY_CHAPTERS: HistoryChapter[] = CHAPTER_LAYOUT.map((chapter) => {
  const trackIndex = TRACKS.findIndex((track) => track.name === chapter.track);
  return {
    trackIndex: trackIndex >= 0 ? trackIndex : 0,
    title: chapter.title,
    lore: chapter.lore,
  };
});

export const HISTORY_EPILOGUE =
  "History complete — every kerb, every esse, every lap is yours now. Practice any track, or replay the finale chasing a perfect P1.";

export function historyRivalScale(chapter: number) {
  return 0.92 + Math.min(Math.max(chapter, 0), HISTORY_CHAPTERS.length - 1) * 0.05;
}

export type RacerSave = {
  historyUnlocked: number;
  historyPlaces: number[];
  historyDone: boolean[];
};

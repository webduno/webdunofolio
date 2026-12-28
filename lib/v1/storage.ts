export const V1_STORAGE_PREFIX = "v1:";

export type GameRecord<TSave = unknown> = {
  best: number;
  progress: number;
  save: TSave | null;
  updatedAt: number;
};

export type GameProgress = {
  gameId: string;
  best: number;
  progress: number;
  updatedAt: number;
};

type GamePatch<TSave> = {
  best?: number;
  progress?: number;
  save?: TSave | null;
};

export function gameStorageKey(gameId: string) {
  return `${V1_STORAGE_PREFIX}${gameId}`;
}

function canUseStorage() {
  return typeof window !== "undefined";
}

function readRaw(key: string) {
  if (!canUseStorage()) return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeRaw(key: string, value: string | null) {
  if (!canUseStorage()) return;
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Storage can be full or blocked. Progress just won't persist.
  }
}

function parseRecord<TSave>(raw: string | null): GameRecord<TSave> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<GameRecord<TSave>>;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      best: Number(parsed.best) || 0,
      progress: Number(parsed.progress) || 0,
      save: parsed.save ?? null,
      updatedAt: Number(parsed.updatedAt) || 0,
    };
  } catch {
    return null;
  }
}

export function readGameRecord<TSave = unknown>(gameId: string): GameRecord<TSave> | null {
  return parseRecord<TSave>(readRaw(gameStorageKey(gameId)));
}

export function writeGameRecord<TSave>(gameId: string, patch: GamePatch<TSave>) {
  const current = readGameRecord<TSave>(gameId) ?? {
    best: 0,
    progress: 0,
    save: null,
    updatedAt: 0,
  };
  const next: GameRecord<TSave> = {
    best: patch.best ?? current.best,
    progress: patch.progress ?? current.progress,
    save: patch.save === undefined ? current.save : patch.save,
    updatedAt: Date.now(),
  };
  writeRaw(gameStorageKey(gameId), JSON.stringify(next));
  return next;
}

export function readGameProgress(gameId: string): GameProgress | null {
  const record = readGameRecord(gameId);
  if (!record) return null;
  return {
    gameId,
    best: record.best,
    progress: record.progress,
    updatedAt: record.updatedAt,
  };
}

export function listGameProgress(): GameProgress[] {
  if (!canUseStorage()) return [];
  const rows: GameProgress[] = [];
  try {
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      if (!key?.startsWith(V1_STORAGE_PREFIX)) continue;
      const gameId = key.slice(V1_STORAGE_PREFIX.length);
      if (!gameId || gameId.includes(":")) continue;
      const progress = readGameProgress(gameId);
      if (progress) rows.push(progress);
    }
  } catch {
    return [];
  }
  return rows.sort((a, b) => a.gameId.localeCompare(b.gameId));
}

export function migrateLegacyGame(
  gameId: string,
  legacy: { saveKey?: string; bestKey?: string }
) {
  if (!canUseStorage()) return;
  if (readRaw(gameStorageKey(gameId))) return;

  const best = legacy.bestKey ? Number(readRaw(legacy.bestKey)) || 0 : 0;
  let save: unknown = null;
  if (legacy.saveKey) {
    const raw = readRaw(legacy.saveKey);
    if (raw) {
      try {
        save = JSON.parse(raw);
      } catch {
        save = null;
      }
    }
  }
  if (!best && save == null) return;

  writeGameRecord(gameId, { best, progress: best, save });
  if (legacy.saveKey) writeRaw(legacy.saveKey, null);
  if (legacy.bestKey) writeRaw(legacy.bestKey, null);
}

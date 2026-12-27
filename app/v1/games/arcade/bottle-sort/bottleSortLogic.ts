export const CAPACITY = 4;
export const LIQUIDS = [
  "#ff9900",
  "#ff0000",
  "#00cc44",
  "#0099ff",
  "#ffdd00",
  "#aa44ff",
  "#ff66cc",
  "#00d5c4",
  "#8b5a2b",
  "#1f3a93",
  "#b8f000",
  "#5b6470",
];

const SOLVE_LIMIT = 40000;
const DEAL_TRIES = 40;

// Bottom to top, each entry is an index into LIQUIDS.
export type Bottle = number[];

// Mystery stages hide every layer under the top one until it is uncovered.
export type Stage = { colors: number; spare: number; mystery: boolean };

// One-spare stages stay at 7 colors or fewer; bigger random deals are almost never solvable.
// Levels past the end of the list repeat the last stage.
export const STAGES: Stage[] = [
  { colors: 3, spare: 2, mystery: false },
  { colors: 4, spare: 2, mystery: false },
  { colors: 5, spare: 2, mystery: false },
  { colors: 4, spare: 1, mystery: false },
  { colors: 6, spare: 2, mystery: false },
  { colors: 5, spare: 2, mystery: true },
  { colors: 7, spare: 2, mystery: false },
  { colors: 5, spare: 1, mystery: false },
  { colors: 8, spare: 2, mystery: false },
  { colors: 7, spare: 2, mystery: true },
  { colors: 9, spare: 2, mystery: false },
  { colors: 6, spare: 1, mystery: false },
  { colors: 10, spare: 2, mystery: false },
  { colors: 9, spare: 2, mystery: true },
  { colors: 11, spare: 2, mystery: false },
  { colors: 7, spare: 1, mystery: false },
  { colors: 12, spare: 2, mystery: false },
  { colors: 10, spare: 2, mystery: true },
  { colors: 6, spare: 1, mystery: true },
  { colors: 12, spare: 2, mystery: true },
];

export type Level = { bottles: Bottle[]; hidden: number[] };

export function stageFor(level: number) {
  return STAGES[Math.min(Math.max(level, 1), STAGES.length) - 1];
}

function topRun(bottle: Bottle) {
  if (!bottle.length) return 0;
  const top = bottle[bottle.length - 1];
  let run = 0;
  for (let index = bottle.length - 1; index >= 0 && bottle[index] === top; index -= 1) run += 1;
  return run;
}

export function isSorted(bottle: Bottle) {
  return bottle.length === CAPACITY && bottle.every((color) => color === bottle[0]);
}

export function isSolved(bottles: Bottle[]) {
  return bottles.every((bottle) => bottle.length === 0 || isSorted(bottle));
}

export function canPour(bottles: Bottle[], from: number, to: number) {
  if (from === to) return false;
  const source = bottles[from];
  const target = bottles[to];
  if (!source.length) return false;
  if (target.length >= CAPACITY) return false;
  if (!target.length) return true;
  return target[target.length - 1] === source[source.length - 1];
}

export function pour(bottles: Bottle[], from: number, to: number) {
  const next = bottles.map((bottle) => [...bottle]);
  const source = next[from];
  const target = next[to];
  const amount = Math.min(topRun(source), CAPACITY - target.length);
  for (let step = 0; step < amount; step += 1) target.push(source.pop() as number);
  return next;
}

function isUseful(bottles: Bottle[], from: number, to: number) {
  if (!canPour(bottles, from, to)) return false;
  const source = bottles[from];
  // Moving a whole one-color bottle into an empty one changes nothing.
  return !(bottles[to].length === 0 && topRun(source) === source.length);
}

export function hasMoves(bottles: Bottle[]) {
  for (let from = 0; from < bottles.length; from += 1) {
    for (let to = 0; to < bottles.length; to += 1) {
      if (isUseful(bottles, from, to)) return true;
    }
  }
  return false;
}

function stateKey(bottles: Bottle[]) {
  return bottles
    .map((bottle) => bottle.join(","))
    .sort()
    .join("|");
}

// onLimit is the answer given when the search gives up before finishing.
export function isSolvable(start: Bottle[], onLimit = false) {
  const seen = new Set<string>();
  const open = [start];
  while (open.length) {
    const bottles = open.pop() as Bottle[];
    if (isSolved(bottles)) return true;
    const key = stateKey(bottles);
    if (seen.has(key)) continue;
    seen.add(key);
    if (seen.size > SOLVE_LIMIT) return onLimit;
    for (let from = 0; from < bottles.length; from += 1) {
      for (let to = 0; to < bottles.length; to += 1) {
        if (!isUseful(bottles, from, to)) continue;
        open.push(pour(bottles, from, to));
      }
    }
  }
  return false;
}

function shuffle<T>(list: T[]) {
  for (let index = list.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [list[index], list[swap]] = [list[swap], list[index]];
  }
  return list;
}

function dealOnce({ colors, spare }: Pick<Stage, "colors" | "spare">) {
  const units = shuffle(Array.from({ length: colors * CAPACITY }, (_, index) => index % colors));
  const bottles: Bottle[] = [];
  for (let index = 0; index < colors; index += 1) {
    bottles.push(units.slice(index * CAPACITY, (index + 1) * CAPACITY));
  }
  for (let index = 0; index < spare; index += 1) bottles.push([]);
  return bottles;
}

function dealSolvable(colors: number, spare: number): Bottle[] {
  for (let attempt = 0; attempt < DEAL_TRIES; attempt += 1) {
    const bottles = dealOnce({ colors, spare });
    if (!bottles.some(isSorted) && isSolvable(bottles)) return bottles;
  }
  return dealSolvable(colors, spare + 1);
}

export function makeLevel(level: number): Level {
  const stage = stageFor(level);
  const bottles = dealSolvable(stage.colors, stage.spare);
  const hidden = bottles.map((bottle) => (stage.mystery ? Math.max(0, bottle.length - 1) : 0));
  return { bottles, hidden };
}

// Hidden layers sit at the bottom of a bottle. Pouring out of it uncovers the new top.
export function revealTop(hidden: number[], bottles: Bottle[], from: number) {
  return hidden.map((count, index) =>
    index === from ? Math.min(count, Math.max(0, bottles[index].length - 1)) : count
  );
}

// Shuffles the layers of every unsorted bottle between them. Each bottle keeps its fill height,
// so hidden counts stay valid.
export function mixBottles({ bottles, hidden }: Level): Level {
  const loose = bottles.map((bottle) => bottle.length > 0 && !isSorted(bottle));
  const units = bottles.flatMap((bottle, index) => (loose[index] ? bottle : []));
  let next = bottles;
  for (let attempt = 0; attempt < DEAL_TRIES; attempt += 1) {
    const pool = shuffle([...units]);
    next = bottles.map((bottle, index) => (loose[index] ? pool.splice(0, bottle.length) : bottle));
    if (isSolvable(next, true)) break;
  }
  return { bottles: next, hidden };
}

export function addBottle({ bottles, hidden }: Level): Level {
  return { bottles: [...bottles, []], hidden: [...hidden, 0] };
}

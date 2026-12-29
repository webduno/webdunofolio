// depots — bag codes at the Depot, Dock Door style.
// Pattern: complex/dock-door/DockDoorGame.tsx (code words, kind/weight/points
// per bag, tryCode checks the typed code, wrong code buzzes). Here a van
// waits at the depot dispatch desk until its bag code is typed; the code is
// spoken by the HUD bag chip and the typed text box works on mobile.

export type BagKind = "standard" | "heavy" | "fragile" | "priority";

export const BAG_KIND_LABEL: Record<BagKind, string> = {
  standard: "Standard",
  heavy: "Heavy",
  fragile: "Fragile",
  priority: "Priority",
};

// Single-word codes, easy to type on a phone. Picked without repeating the last.
export const CODE_WORDS = ["stamp", "harbor", "crane", "tide", "vault", "anchor", "lantern", "brine", "cargo", "wharf"];

export type Bag = {
  kind: BagKind;
  weight: number;
  code: string;
  // Cash paid on a delivered bag.
  points: number;
  // Extra open seconds a priority delivery adds.
  bonusSeconds: number;
};

// Delivery pay by kind (Dock Door points pattern, scaled to city cash).
export const BAG_PAY: Record<BagKind, number> = {
  standard: 6,
  heavy: 10,
  fragile: 12,
  priority: 14,
};

export const PRIORITY_TIME_BONUS = 6;

export function pickCode(exclude: string): string {
  const options = CODE_WORDS.filter((word) => word !== exclude);
  return options[Math.floor(Math.random() * options.length)];
}

function makeBag(lastCode: string): Bag {
  const roll = Math.random();
  let kind: BagKind = "standard";
  if (roll < 0.18) kind = "heavy";
  else if (roll < 0.3) kind = "fragile";
  else if (roll < 0.45) kind = "priority";
  const weight =
    kind === "heavy"
      ? 9 + Math.random() * 3
      : kind === "standard"
        ? 2 + Math.random() * 3
        : 1.5 + Math.random() * 4.5;
  return {
    kind,
    weight: Math.round(weight * 10) / 10,
    code: pickCode(lastCode),
    points: BAG_PAY[kind],
    bonusSeconds: kind === "priority" ? PRIORITY_TIME_BONUS : 0,
  };
}

export type CodeResult = "ok" | "wrong" | "empty";

// Returns "ok" on an exact case-insensitive match (hybrid games accept the
// typed text box on mobile too — see SOUL.md Mobile).
export function tryCode(input: string, bag: Bag): CodeResult {
  const typed = input.trim().toLowerCase();
  if (!typed) return "empty";
  return typed === bag.code ? "ok" : "wrong";
}

export function prettyCode(code: string): string {
  return code === "" ? "—" : code.toUpperCase();
}

// One bag per open van; codes never repeat back-to-back.
export function makeBagQueue(count: number): Bag[] {
  const bags: Bag[] = [];
  let last = "";
  for (let i = 0; i < count; i += 1) {
    const bag = makeBag(last);
    bags.push(bag);
    last = bag.code;
  }
  return bags;
}

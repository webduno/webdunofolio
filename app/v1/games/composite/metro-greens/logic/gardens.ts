// gardens — Garden tiles borrow Pizza Garden's plots → pantry growth.
// Pattern: sim/pizza-garden/pizzaGardenEconomy.ts (CROPS with seedCost /
// growDays / harvest, emptyPlots, isRipe, DRY_LIMIT). Pure logic: the
// component owns the day state and calls growOvernight at each recap.

export type CropId = "tomato" | "basil" | "pepper";

export type Crop = {
  id: CropId;
  name: string;
  color: string;
  seedCost: number;
  growDays: number;
  harvest: number;
};

export const CROPS: Crop[] = [
  { id: "tomato", name: "Tomato", color: "#e63946", seedCost: 2, growDays: 2, harvest: 5 },
  { id: "basil", name: "Basil", color: "#2f8f46", seedCost: 1, growDays: 1, harvest: 4 },
  { id: "pepper", name: "Pepper", color: "#f4a300", seedCost: 2, growDays: 2, harvest: 4 },
];

export const PLOT_COUNT = 6;
export const MAX_PANTRY = 16;
// Plants that go this many nights without water die.
export const DRY_LIMIT = 2;

export type Pantry = Record<CropId, number>;

export type Plot = {
  crop: CropId | null;
  age: number;
  watered: boolean;
  dry: number;
};

export function cropById(id: CropId) {
  return CROPS.find((crop) => crop.id === id) ?? CROPS[0];
}

export function startPantry(): Pantry {
  return { tomato: 6, basil: 3, pepper: 3 };
}

export function emptyPlots(): Plot[] {
  return Array.from({ length: PLOT_COUNT }, () => ({ crop: null, age: 0, watered: false, dry: 0 }));
}

export function isRipe(plot: Plot) {
  return plot.crop !== null && plot.age >= cropById(plot.crop).growDays;
}

// Overnight step: watered plants age, unwatered plants dry out and die after
// DRY_LIMIT nights. Returns a fresh plots array (does not mutate the input).
export function growOvernight(plots: Plot[]): Plot[] {
  return plots.map((plot) => {
    if (!plot.crop) return { crop: null, age: 0, watered: false, dry: 0 };
    if (plot.watered) {
      return { crop: plot.crop, age: plot.age + 1, watered: false, dry: 0 };
    }
    const dry = plot.dry + 1;
    if (dry >= DRY_LIMIT) return { crop: null, age: 0, watered: false, dry: 0 };
    return { ...plot, dry };
  });
}

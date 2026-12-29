// districts — biome-style theming cycled by city progress.
// Pattern: runner/grapple-swing/grappleSwingWorld.ts biomes (Lava Fields →
// Poison Pools → Ice Drift → Swamp). Here districts re-skin the city while
// the build/open/closing loop stays identical in every district.

export type DistrictDef = {
  id: string;
  name: string;
  ground: string;
  tint: string;
  accent: string;
};

export const DISTRICT_DEFS: DistrictDef[] = [
  { id: "meadow", name: "Meadow District", ground: "#9acd32", tint: "#dff5d2", accent: "#2f8f46" },
  { id: "market", name: "Market District", ground: "#e8c872", tint: "#fdf3d3", accent: "#ff9900" },
  { id: "harbor", name: "Harbor District", ground: "#7ec8e3", tint: "#e3f4fb", accent: "#0099ff" },
  { id: "ember", name: "Ember District", ground: "#d98c5f", tint: "#fbe9d9", accent: "#e63946" },
];

export type District = DistrictDef & { index: number };

export function districtForProgress(progress: number): District {
  const index = Math.abs(Math.floor(progress)) % DISTRICT_DEFS.length;
  return { ...DISTRICT_DEFS[index], index };
}

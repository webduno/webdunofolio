// elements — the catalogue of placeable blocks.
// Pattern: sim/city-builder + composite BUILDINGS/TOOLS shape (one array,
// name + cost), kept pure here so the game owns state and calls in.
//
// Every element gets a stable short id used by levels and saves. `kind` is
// the simulation role read by simulation.ts. Rotatable elements (torch,
// repeater) carry a facing 0..3 (0 = +z/south, 1 = +x/east, 2 = -z/north,
// 3 = -x/west); the wire and lamp just connect / glow.

export type ElKind =
  | "source" // always on (power block)
  | "torch" // powers the cell it faces
  | "wire" // carries power, decays per cell
  | "repeater" // passes power forward, refreshed to full
  | "not" // inverts the cell behind it
  | "lamp" // glows while powered
  | "solid" // plain block, conducts weakly around it
  | "switch"; // clickable on/off source

export type ElementDef = {
  id: string;
  name: string;
  kind: ElKind;
  cost: number;
  color: string;
  accent: string;
  rotatable: boolean;
  hint: string;
};

export const ELEMENTS: ElementDef[] = [
  {
    id: "power",
    name: "Power Block",
    kind: "source",
    cost: 8,
    color: "#e63946",
    accent: "#7f1d1d",
    rotatable: false,
    hint: "Always on. Feeds the cells around it.",
  },
  {
    id: "torch",
    name: "Torch",
    kind: "torch",
    cost: 4,
    color: "#ffca3a",
    accent: "#b45309",
    rotatable: true,
    hint: "Click to rotate. Powers the cell it faces.",
  },
  {
    id: "switch",
    name: "Switch",
    kind: "switch",
    cost: 5,
    color: "#d9dde3",
    accent: "#e63946",
    rotatable: false,
    hint: "Click the placed block to flip it on/off.",
  },
  {
    id: "wire",
    name: "Wire",
    kind: "wire",
    cost: 1,
    color: "#b91c1c",
    accent: "#7f1d1d",
    rotatable: false,
    hint: "Carries power. Fades one step per cell.",
  },
  {
    id: "repeater",
    name: "Repeater",
    kind: "repeater",
    cost: 6,
    color: "#9aa3ad",
    accent: "#e63946",
    rotatable: true,
    hint: "Click to rotate. Boosts power back to full.",
  },
  {
    id: "not",
    name: "NOT Gate",
    kind: "not",
    cost: 7,
    color: "#456",
    accent: "#ffca3a",
    rotatable: true,
    hint: "Click to rotate. Inverts: on only while its back cell is dark.",
  },
  {
    id: "lamp",
    name: "Lamp",
    kind: "lamp",
    cost: 5,
    color: "#f3efe6",
    accent: "#e8d2b0",
    rotatable: false,
    hint: "Glows while powered. This is the goal.",
  },
  {
    id: "solid",
    name: "Solid Block",
    kind: "solid",
    cost: 2,
    color: "#5c6770",
    accent: "#374151",
    rotatable: false,
    hint: "Plain block. Conducts weakly around its sides.",
  },
];

export const elementById = (id: string): ElementDef | undefined =>
  ELEMENTS.find((element) => element.id === id);

export type ToolId = string | "erase";

export const ERASE_TOOL: ToolId = "erase";

export function isRotatable(id: string) {
  return elementById(id)?.rotatable ?? false;
}

// elements — the catalogue of placeable blocks.
// Pattern: sim/city-builder + composite BUILDINGS/TOOLS shape (one array,
// name + cost), kept pure here so the game owns state and calls in.
//
// Every element gets a stable short id used by levels and saves. `kind` is
// the simulation role read by simulation.ts. Each element carries a short
// `role` label shown under its name in the toolbar, plus a longer `hint`
// that spells out exactly how it behaves — the sim is the rules, and these
// labels are how a player learns them without reading code.
//
// Roles:
//   fixture — level-placed only (Power Block, Lamp). Not in the toolbar:
//             a player-placed power block next to any lamp would
//             trivialise every puzzle, so generators in the shop are
//             deliberately gated behind switches the player must manage.
//   source  — player-placeable, always-on while present (Switch, Lever).
//             Click a placed one to flip it on/off.
//   carry   — Wire, Repeater: move/refresh power between cells.
//   logic   — NOT, AND, XOR gates with strict input(s) and one output.
//   output  — Lamp (also a fixture).
//   misc    — Solid Block: cheap filler / weak conductor.
//
// Rotatable elements (repeater, NOT, AND, XOR) carry a facing 0..3
// (0 = +z/south, 1 = +x/east, 2 = -z/north, 3 = -x/west). NOT, AND and XOR
// read their inputs from the cells perpendicular to (or behind) their
// facing; the wire and lamp just connect / glow.

export type ElKind =
  | "source" // always on (power block, fixture)
  | "toggle" // clickable on/off source (switch, lever)
  | "wire" // carries power, decays per cell
  | "repeater" // passes power forward, refreshed to full
  | "not" // inverts the cell behind it
  | "and" // on only while both side cells are powered
  | "xor" // on only while exactly one side cell is powered
  | "lamp" // glows while powered
  | "solid"; // plain block, conducts weakly around it

export type ElementRole = "fixture" | "source" | "carry" | "logic" | "output" | "misc";

export type ElementDef = {
  id: string;
  name: string;
  kind: ElKind;
  role: ElementRole;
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
    role: "fixture",
    cost: 8,
    color: "#e63946",
    accent: "#7f1d1d",
    rotatable: false,
    hint: "Level fixture — always on, feeds every cell around it. Placed by the level, never in the shop.",
  },
  {
    id: "switch",
    name: "Switch",
    kind: "toggle",
    role: "source",
    cost: 5,
    color: "#d9dde3",
    accent: "#e63946",
    rotatable: false,
    hint: "Click the placed block to flip it on/off. Radiates 15 to all four neighbours while on.",
  },
  {
    id: "lever",
    name: "Lever",
    kind: "toggle",
    role: "source",
    cost: 6,
    color: "#c9b896",
    accent: "#e63946",
    rotatable: false,
    hint: "A steadier switch: click to flip on/off. Works like the Switch, costs a little more.",
  },
  {
    id: "wire",
    name: "Wire",
    kind: "wire",
    role: "carry",
    cost: 1,
    color: "#b91c1c",
    accent: "#7f1d1d",
    rotatable: false,
    hint: "Carries power and passes it on minus 1 per cell — a lone wire dies after 15 cells.",
  },
  {
    id: "repeater",
    name: "Repeater",
    kind: "repeater",
    role: "carry",
    cost: 6,
    color: "#9aa3ad",
    accent: "#e63946",
    rotatable: true,
    hint: "Click (or press R) to rotate. Reads the cell behind it; if powered, feeds the faced cell at full strength. A one-way booster.",
  },
  {
    id: "not",
    name: "NOT Gate",
    kind: "not",
    role: "logic",
    cost: 7,
    color: "#456",
    accent: "#ffca3a",
    rotatable: true,
    hint: "Click (or press R) to rotate. Reads the cell behind it; outputs full power only while that cell is dark, nothing while it's lit.",
  },
  {
    id: "and",
    name: "AND Gate",
    kind: "and",
    role: "logic",
    cost: 9,
    color: "#2f6f4e",
    accent: "#d9f99d",
    rotatable: true,
    hint: "Click (or press R) to rotate. Inputs are the two side cells — outputs only while BOTH sides are powered.",
  },
  {
    id: "xor",
    name: "XOR Gate",
    kind: "xor",
    role: "logic",
    cost: 9,
    color: "#6d4c9f",
    accent: "#e9d5ff",
    rotatable: true,
    hint: "Click (or press R) to rotate. Inputs are the two side cells — outputs only while exactly ONE side is powered.",
  },
  {
    id: "lamp",
    name: "Lamp",
    kind: "lamp",
    role: "output",
    cost: 0,
    color: "#f3efe6",
    accent: "#e8d2b0",
    rotatable: false,
    hint: "Level fixture — lights while any neighbour feeds it power. Lighting every lamp clears the level, so it isn't sold in the shop.",
  },
  {
    id: "solid",
    name: "Solid Block",
    kind: "solid",
    role: "misc",
    cost: 2,
    color: "#5c6770",
    accent: "#374151",
    rotatable: false,
    hint: "Plain wall block. Power never passes through it — use it to seal off a lamp's pocket or wall a circuit in.",
  },
];

// Short role labels shown under each tool name in the toolbar.
export const ROLE_LABELS: Record<ElementRole, string> = {
  fixture: "Fixture",
  source: "Source",
  carry: "Carry",
  logic: "Logic",
  output: "Output",
  misc: "Utility",
};

// The shop: fixtures (Power Block) are level-placed only, and the Lamp
// (role "output") is the goal rather than a tool, so the toolbar holds
// exactly the player-buildable kit.
export const SHOP_ELEMENTS: ElementDef[] = ELEMENTS.filter(
  (element) => element.role !== "fixture" && element.role !== "output",
);

export const elementById = (id: string): ElementDef | undefined =>
  ELEMENTS.find((element) => element.id === id);

export type ToolId = string | "erase";

export const ERASE_TOOL: ToolId = "erase";

export function isRotatable(id: string) {
  return elementById(id)?.rotatable ?? false;
}

export function isToggle(id: string) {
  return elementById(id)?.kind === "toggle";
}

// traffic — delivery vans run the road network, Night Courier style.
// Pattern: complex/night-courier/nightCourierWorld.ts (Van placed on a lane
// with vanPlace/vanYaw/vanBox). Here the grid's road rows/cols define lanes;
// each open-phase van drives depot → door, waits for its bag code at the
// dispatch desk (depots.ts), then pays out on arrival.

export const VAN = { long: 1.3, wide: 0.7, lane: 0.55 };
export const DEPOT_RADIUS = 1.4;

export type VanState = "toDepot" | "waiting" | "delivering" | "done";

export type Van = {
  id: number;
  axis: "x" | "z";
  lane: number;
  pos: number;
  dir: number;
  speed: number;
  state: VanState;
  // World-space target the van is currently heading for (depot or door).
  tx: number;
  tz: number;
  bagIndex: number;
  pay: number;
};

// World placement of a lane van (Night Courier pattern): axis + lane + pos,
// offset to the driving side of the lane by dir.
export function vanPlace(van: Van): { x: number; z: number } {
  if (van.axis === "x") return { x: van.pos, z: van.lane + van.dir * VAN.lane };
  return { x: van.lane - van.dir * VAN.lane, z: van.pos };
}

export function vanYaw(van: Van): number {
  if (van.axis === "x") return van.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
  return van.dir > 0 ? 0 : Math.PI;
}

export type VanBox = { x: number; y: number; w: number; h: number };

export function vanBox(van: Van): VanBox {
  const place = vanPlace(van);
  const w = van.axis === "x" ? VAN.long : VAN.wide;
  const d = van.axis === "x" ? VAN.wide : VAN.long;
  return { x: place.x - w * 0.5, y: place.z - d * 0.5, w, h: d };
}

// Spawn vans on the outer ring roads of the board (world coords around the
// 6×6 grid, TILE=1.15, so the ring sits at ±3.2). One van per depot tile.
export function startVans(count: number): Van[] {
  const ring = 3.2;
  const seeds: { axis: "x" | "z"; lane: number; pos: number; dir: number }[] = [
    { axis: "x", lane: -ring, pos: -2, dir: 1 },
    { axis: "x", lane: ring, pos: 2, dir: -1 },
    { axis: "z", lane: -ring, pos: 2, dir: -1 },
    { axis: "z", lane: ring, pos: -2, dir: 1 },
    { axis: "x", lane: 0, pos: -3, dir: 1 },
    { axis: "z", lane: 0, pos: 3, dir: -1 },
  ];
  return Array.from({ length: Math.max(0, count) }, (_, i) => {
    const seed = seeds[i % seeds.length];
    return {
      id: i,
      axis: seed.axis,
      lane: seed.lane,
      pos: seed.pos,
      dir: seed.dir,
      speed: 1.6 + (i % 3) * 0.25,
      state: "toDepot",
      tx: 0,
      tz: 0,
      bagIndex: i,
      pay: 0,
    };
  });
}

export function distTo(x: number, z: number, tx: number, tz: number) {
  const dx = tx - x;
  const dz = tz - z;
  return Math.hypot(dx, dz);
}

// Advance one van along its lane toward (tx, tz). Returns true when it has
// arrived (within DEPOT_RADIUS of the target). The caller owns the state
// machine (toDepot → waiting → delivering → done).
export function stepVan(van: Van, tx: number, tz: number, dt: number) {
  van.tx = tx;
  van.tz = tz;
  const place = vanPlace(van);
  const dist = distTo(place.x, place.z, tx, tz);
  if (dist <= DEPOT_RADIUS) return true;
  van.pos += van.dir * van.speed * dt;
  // Wrap around the block so vans keep circulating while waiting for a code.
  if (van.pos > 4.4) van.pos = -4.4;
  if (van.pos < -4.4) van.pos = 4.4;
  return false;
}

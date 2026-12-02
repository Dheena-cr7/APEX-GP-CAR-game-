// ─────────────────────────────────────────────────────────────
//  House layout — single source of truth for the floor plan (expanded house, ~72 × 56).
//  Top-down: +X = east (right), +Z = south (down on the minimap).
//  Used by the house builder, minimap, bots, match rules (client AND server) and tests.
// ─────────────────────────────────────────────────────────────

export const WALL_H = 6;
export const WALL_T = 0.6;
export const DOOR = { width: 4, height: 4.6 };
// Mouse holes: fit a mouse (r 0.27, h 0.58) but NOT the cat (r 0.75, h 1.9)
export const HOLE = { width: 1.3, height: 1.1 };

// ── Parkour height standard ──
// Mouse jump apex ≈ 1.11 + step 0.3 → it can climb ~1.4 per jump. Every designed climb is ≤ 1.3.
// Cat reaches ~2.35 per jump, so it can chase onto most furniture — but not into shelf gaps or mouse holes.
export const PARKOUR = { step: 1.25, table: 2.5, high: 3.75 };

export const HOUSE = { minX: -36, maxX: 36, minZ: -30, maxZ: 26 };

export const ROOMS = [
  { id: 'kitchen',  name: 'Kitchen',     minX: -36, maxX: -5, minZ: -30, maxZ: -2, color: '#f4c27a' },
  { id: 'dining',   name: 'Dining Room', minX: 5,   maxX: 36, minZ: -30, maxZ: -2, color: '#e79a7a' },
  { id: 'living',   name: 'Living Room', minX: 5,   maxX: 36, minZ: -2,  maxZ: 26, color: '#9cc98a' },
  { id: 'bathroom', name: 'Bathroom & Laundry', minX: -36, maxX: -5, minZ: -2, maxZ: 26, color: '#8fc6d9' },
  { id: 'hallway',  name: 'Hallway — Route A (danger!)', minX: -5, maxX: 5, minZ: -30, maxZ: 26, color: '#d9c6a5' },
  { id: 'base',     name: 'Mouse Base',  minX: -16, maxX: 16, minZ: 26,  maxZ: 34, color: '#c99a5b' },
  { id: 'tunnelN',  name: 'Route C — North Pipe Tunnel', minX: -38.6, maxX: 26.2, minZ: -32.6, maxZ: -30.3, color: '#7d93b8', tunnel: true },
  { id: 'tunnelW',  name: 'Route C — West Wall Tunnel',  minX: -38.6, maxX: -36.3, minZ: -32.6, maxZ: 28.6, color: '#7d93b8', tunnel: true },
  { id: 'tunnelS',  name: 'Route C — South Tunnel',      minX: -38.6, maxX: -16.3, minZ: 26.3, maxZ: 28.6, color: '#7d93b8', tunnel: true },
];

// Walls. `axis: 'x'` = runs along X at fixed z. Openings are centred at `at`.
export const WALLS = [
  { axis: 'x', at: -30, from: -36, to: 36, openings: [{ at: 24, type: 'hole' }] },                                   // north (dining → pipe tunnel)
  { axis: 'x', at: 26,  from: -36, to: 36, openings: [{ at: 0, type: 'hole', route: 'A' }, { at: 13, type: 'hole', route: 'B' }] }, // south → base
  { axis: 'z', at: -36, from: -30, to: 26, openings: [{ at: -20, type: 'hole' }, { at: 16, type: 'hole' }] },         // west → wall tunnel
  { axis: 'z', at: 36,  from: -30, to: 26, openings: [] },                                                           // east
  { axis: 'z', at: -5, from: -30, to: 26, openings: [{ at: -16, type: 'door' }, { at: 12, type: 'door' }] },
  { axis: 'z', at: 5,  from: -30, to: 26, openings: [{ at: -16, type: 'door' }, { at: 12, type: 'door' }] },
  { axis: 'x', at: -2, from: -36, to: -5, openings: [{ at: -28, type: 'hole' }] },   // kitchen ↔ bathroom mouse shortcut
  { axis: 'x', at: -2, from: 5,   to: 36, openings: [{ at: 20, type: 'door' }] },     // dining ↔ living
];

export const TUNNELS = {
  // inner faces of the wall cavities (the house walls form the other side)
  west: { x0: -38.6, x1: -36.3, z0: -32.6, z1: 28.6 },
  north: { z0: -32.6, z1: -30.3, x0: -38.6, x1: 26.2 },
  south: { z0: 26.3, z1: 28.6, x0: -38.6, x1: -16.3 },
};

export const BASE = { minX: -16, maxX: 16, minZ: 26, maxZ: 34, holeZ: 27.45, counterZ: 31.4, counterX: [-8, 0, 8] };

// The three entrances to the mouse base
export const BASE_ENTRANCES = [
  { route: 'A', x: 0,   z: 26,    color: '#e0533d', label: 'A' },
  { route: 'B', x: 13,  z: 26,    color: '#f2b631', label: 'B' },
  { route: 'C', x: -16, z: 27.45, color: '#4d8fd6', label: 'C' },
];

export const ROUTES = {
  A: { name: 'Route A — The Hallway', desc: 'Short and dangerous. Straight down the open hallway, in full view of the cat.', color: '#e0533d',
       path: [[0, -16], [0, 0], [0, 25]] },
  B: { name: 'Route B — The Living Room', desc: 'Medium. Duck under the sofa and coffee table, slip past the bookcases to the hole near the sofa.', color: '#f2b631',
       path: [[20, -6], [20, -1], [20, 8], [18, 23], [13, 25]] },
  C: { name: 'Route C — The Wall Tunnels', desc: 'Long but safe. Narrow cavities inside the walls — the cat cannot fit. Entrances in the kitchen, dining room and bathroom.', color: '#4d8fd6',
       path: [[24, -29], [24, -31.45], [-37.45, -31.45], [-37.45, 27.45], [-17, 27.45]] },
};

// ─────────────────────────────────────────────────────────────
//  Elevated cheese. Every spot sits on top of furniture and has a designed jump route:
//  route[0] is the floor approach point, then each platform the mouse lands on, ending at the cheese.
//  `gap: true` marks a same-height jump across a gap. Tiers: easy = 1 jump, medium = 2, hard = 3.
//  The same data drives the bots, the tests and the trail markers players see.
// ─────────────────────────────────────────────────────────────
export const CHEESE_SPOTS = [
  // ── KITCHEN ──
  { id: 'K1', room: 'kitchen', tier: 'hard', name: 'Top of the fridge', x: -33.4, y: 3.75, z: -28.2,
    route: [{ x: -30.1, z: -23.6, y: 0 }, { x: -30.1, z: -26.1, y: 1.2 }, { x: -30.2, z: -28.4, y: 2.5 }, { x: -33.4, z: -28.2, y: 3.75 }] },
  { id: 'K2', room: 'kitchen', tier: 'medium', name: 'Kitchen island', x: -20.4, y: 2.5, z: -16.6,
    route: [{ x: -20, z: -11.4, y: 0 }, { x: -20, z: -13.6, y: 1.25 }, { x: -20.4, z: -16.6, y: 2.5 }] },
  { id: 'K3', room: 'kitchen', tier: 'medium', name: 'Breakfast table', x: -10.8, y: 2.5, z: -8.3,
    route: [{ x: -14.3, z: -5.4, y: 0 }, { x: -14.3, z: -8, y: 1.25 }, { x: -11.2, z: -8.2, y: 2.5 }] },
  { id: 'K4', room: 'kitchen', tier: 'hard', name: 'Top wall shelf', x: -34.9, y: 3.6, z: -7.9,
    route: [{ x: -33, z: -13.25, y: 0 }, { x: -34.9, z: -13.25, y: 1.2 }, { x: -34.9, z: -10.75, y: 2.4 }, { x: -34.9, z: -7.9, y: 3.6 }] },
  { id: 'K5', room: 'kitchen', tier: 'easy', name: 'Vegetable crate', x: -8.2, y: 1.0, z: -25,
    route: [{ x: -8.2, z: -22.6, y: 0 }, { x: -8.2, z: -25, y: 1.0 }] },
  // ── DINING ROOM ──
  { id: 'D1', room: 'dining', tier: 'medium', name: 'Dining table (west)', x: 16.8, y: 2.5, z: -17,
    route: [{ x: 14.2, z: -21.4, y: 0 }, { x: 16.5, z: -20.2, y: 1.25 }, { x: 16.7, z: -17.4, y: 2.5 }] },
  { id: 'D2', room: 'dining', tier: 'medium', name: 'Dining table (east)', x: 26.8, y: 2.5, z: -15.2,
    route: [{ x: 29.2, z: -18.6, y: 0 }, { x: 29.2, z: -16, y: 1.25 }, { x: 26.8, z: -15.4, y: 2.5 }] },
  { id: 'D3', room: 'dining', tier: 'hard', name: 'China cabinet', x: 32.6, y: 3.65, z: -28.8,
    route: [{ x: 30.6, z: -21.2, y: 0 }, { x: 32.9, z: -21.2, y: 1.2 }, { x: 34.9, z: -22.6, y: 2.45 }, { x: 34.9, z: -26.6, y: 2.45 }, { x: 32.6, z: -28.8, y: 3.65 }] },
  { id: 'D4', room: 'dining', tier: 'hard', name: 'Plant stand (chair hop)', x: 7.5, y: 2.5, z: -22.6,
    route: [{ x: 10, z: -27.5, y: 0 }, { x: 7.6, z: -27.5, y: 1.25 }, { x: 7.6, z: -24.7, y: 1.25, gap: true }, { x: 7.5, z: -22.6, y: 2.5 }] },
  { id: 'D5', room: 'dining', tier: 'easy', name: 'Low bench', x: 11.5, y: 1.05, z: -3.65,
    route: [{ x: 10.5, z: -6.4, y: 0 }, { x: 11.5, z: -3.65, y: 1.05 }] },
  // ── LIVING ROOM ──
  { id: 'L1', room: 'living', tier: 'medium', name: 'Sofa back', x: 12.9, y: 2.5, z: 13.4,
    route: [{ x: 18, z: 13.4, y: 0 }, { x: 15, z: 13.4, y: 1.25 }, { x: 12.9, z: 13.4, y: 2.5 }] },
  { id: 'L2', room: 'living', tier: 'hard', name: 'Bookcase (sofa → shelves)', x: 14.1, y: 3.75, z: 20.4,
    route: [{ x: 18, z: 16.4, y: 0 }, { x: 15, z: 16.4, y: 1.25 }, { x: 14.3, z: 18.85, y: 2.5 }, { x: 14.1, z: 20.4, y: 3.75 }] },
  { id: 'L3', room: 'living', tier: 'easy', name: 'Coffee table', x: 20.5, y: 1.25, z: 13,
    route: [{ x: 23.2, z: 13, y: 0 }, { x: 20.5, z: 13, y: 1.25 }] },
  { id: 'L4', room: 'living', tier: 'hard', name: 'Shelf above the TV stand', x: 35, y: 3.0, z: 17,
    route: [{ x: 31, z: 13.8, y: 0 }, { x: 33.3, z: 13.8, y: 1.0 }, { x: 34.6, z: 14.3, y: 1.8 }, { x: 35, z: 17, y: 3.0 }] },
  { id: 'L5', room: 'living', tier: 'medium', name: 'Lamp table by the armchair', x: 29.4, y: 2.2, z: 21.4,
    route: [{ x: 27, z: 18.4, y: 0 }, { x: 27, z: 21.3, y: 1.25 }, { x: 29.4, z: 21.4, y: 2.2 }] },

  // ── 15 more pieces (30 in total, one per location, never respawned) ──
  { id: 'K6', room: 'kitchen', tier: 'easy', name: 'Crate by the pantry', x: -26.5, y: 1.0, z: -6.0,
    route: [{ x: -26.5, z: -8.6, y: 0 }, { x: -26.5, z: -6.0, y: 1.0 }] },
  { id: 'K7', room: 'kitchen', tier: 'medium', name: 'Counter by the sink', x: -24.5, y: 2.5, z: -27.8,
    route: [{ x: -30.1, z: -23.6, y: 0 }, { x: -30.1, z: -26.1, y: 1.2 }, { x: -29.6, z: -27.8, y: 2.5 }, { x: -24.5, z: -27.8, y: 2.5 }] },
  { id: 'K8', room: 'kitchen', tier: 'easy', name: 'Breakfast chair seat', x: -7.7, y: 1.25, z: -8.0,
    route: [{ x: -7.7, z: -10.6, y: 0 }, { x: -7.7, z: -8.0, y: 1.25 }] },
  { id: 'K9', room: 'kitchen', tier: 'easy', name: 'Trolley lower shelf', x: -8.4, y: 1.12, z: -19.5,
    route: [{ x: -8.4, z: -17.2, y: 0 }, { x: -8.4, z: -19.5, y: 1.12 }] },
  { id: 'D6', room: 'dining', tier: 'medium', name: 'End of the sideboard', x: 34.9, y: 2.45, z: -20.7,
    route: [{ x: 30.6, z: -21.2, y: 0 }, { x: 32.9, z: -21.2, y: 1.2 }, { x: 34.9, z: -20.9, y: 2.45 }] },
  { id: 'D7', room: 'dining', tier: 'medium', name: 'Middle of the dining table', x: 21.4, y: 2.5, z: -17.6,
    route: [{ x: 19.1, z: -20.3, y: 0 }, { x: 21, z: -20.2, y: 1.25 }, { x: 21.2, z: -17.8, y: 2.5 }] },
  { id: 'D8', room: 'dining', tier: 'medium', name: 'Far side of the dining table', x: 21, y: 2.5, z: -14.4,
    route: [{ x: 22.9, z: -11.7, y: 0 }, { x: 21, z: -11.8, y: 1.25 }, { x: 21, z: -14.2, y: 2.5 }] },
  { id: 'D9', room: 'dining', tier: 'easy', name: 'Bar cart bottom shelf', x: 31, y: 1.02, z: -7.2,
    route: [{ x: 31, z: -9.5, y: 0 }, { x: 31, z: -7.2, y: 1.02 }] },
  { id: 'L6', room: 'living', tier: 'easy', name: 'Sofa cushion', x: 14.7, y: 1.25, z: 11.0,
    route: [{ x: 18, z: 11, y: 0 }, { x: 14.9, z: 11, y: 1.25 }] },
  { id: 'L7', room: 'living', tier: 'easy', name: 'Blue ottoman', x: 9.8, y: 1.25, z: 3.2,
    route: [{ x: 9.8, z: 6.0, y: 0 }, { x: 9.8, z: 3.2, y: 1.25 }] },
  { id: 'L8', room: 'living', tier: 'easy', name: 'Toy chest', x: 9.5, y: 1.1, z: 23.8,
    route: [{ x: 9.5, z: 21.4, y: 0 }, { x: 9.5, z: 23.8, y: 1.1 }] },
  { id: 'L9', room: 'living', tier: 'medium', name: 'End of the TV stand', x: 34.5, y: 1.8, z: 8.2,
    route: [{ x: 31, z: 13.8, y: 0 }, { x: 33.3, z: 13.8, y: 1.0 }, { x: 34.5, z: 13.0, y: 1.8 }, { x: 34.5, z: 8.4, y: 1.8 }] },
  { id: 'L10', room: 'living', tier: 'medium', name: 'Toy block tower', x: 24.7, y: 1.4, z: 6.4,
    route: [{ x: 22.3, z: 6.5, y: 0 }, { x: 23.75, z: 6.5, y: 0.7 }, { x: 24.7, z: 6.4, y: 1.4 }] },
  { id: 'H1', room: 'hallway', tier: 'medium', name: 'Hall console table', x: -3.9, y: 2.6, z: -5.0,
    route: [{ x: -1.6, z: -8.6, y: 0 }, { x: -3.9, z: -8.6, y: 1.3 }, { x: -3.9, z: -6.6, y: 2.6 }, { x: -3.9, z: -5.0, y: 2.6 }] },
  { id: 'H2', room: 'hallway', tier: 'easy', name: 'Hallway bench', x: -4.0, y: 1.1, z: 18,
    route: [{ x: -1.6, z: 18, y: 0 }, { x: -4.0, z: 18, y: 1.1 }] },
];
export const TIER_COLORS = { easy: '#7fe08a', medium: '#ffd84a', hard: '#ff8a5c' };

// Jail: a cage at the north end of the hallway.
export const JAIL = {
  x: 0, z: -26.5, half: 1.3,
  slots: [{ x: -0.5, z: -26.8 }, { x: 0.5, z: -26.8 }, { x: 0, z: -26.1 }],
  exits: [{ x: -2.6, z: -23.6, facing: 0 }, { x: 2.6, z: -23.6, facing: 0 }],
};

export const SPAWNS = {
  mouse: { x: 0, z: 29.5, facing: Math.PI },
  cat:   { x: 20, z: -6,  facing: Math.PI },   // dining room, away from the base exits
  mice:  [{ x: -3, z: 29.6, facing: Math.PI }, { x: 0, z: 29.2, facing: Math.PI }, { x: 3, z: 29.6, facing: Math.PI }],
};

// Points the bots use (hiding places, route entries, cat patrol)
export const BOT_POINTS = {
  safe: [{ x: 14.6, z: 12 }, { x: 20.5, z: 14.5 }, { x: -29.7, z: 23.7 }, { x: -37.45, z: -10 }, { x: -37.45, z: 8 }, { x: 10, z: -31.45 }, { x: 0, z: 30 }, { x: -11, z: -8 },
    { x: 16.5, z: -11.8 }, { x: 25.5, z: -20.2 }, { x: -20, z: -13.6 }, { x: 12.8, z: -16 }],  // under dining chairs / kitchen stool (the cat can't reach under)
  routeEntries: { A: [{ x: 0, z: 24.6 }], B: [{ x: 13, z: 24.6 }], C: [{ x: -34.8, z: -20 }, { x: 24, z: -28.6 }, { x: -34.8, z: 16 }] },
  patrol: [{ x: -20, z: -11 }, { x: -26, z: -22 }, { x: -11, z: -13 }, { x: 11, z: -10 }, { x: 21, z: -9 }, { x: 31, z: -24 }, { x: 11, z: -24 },
           { x: 19, z: 6 }, { x: 26, z: 16 }, { x: 30, z: 4 }, { x: 0, z: -18 }, { x: 0, z: 0 }, { x: 0, z: 18 }, { x: -18, z: 10 }, { x: -27, z: 16 }, { x: -12, z: 3 }, { x: -30, z: 6 }],
};

export const NAV_BOUNDS = { minX: -39, maxX: 36.5, minZ: -33, maxZ: 34.5 };
export const CLOCK_POS = { x: 4.05, z: 2 };

export function roomAt(x, z) {
  for (const r of ROOMS) {
    if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) return r;
  }
  return null;
}

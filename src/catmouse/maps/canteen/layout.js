// ─────────────────────────────────────────────────────────────
//  COLLEGE CANTEEN — the second map. Pure data + small lookups (no Three.js), shared by the browser,
//  the server, the bots and the tests. The 3D level is built from this by ./build.js.
//
//  Surface (y = 0): a big hall (72 × 56) with four food shops — Burger (red) and Juice (green) on the back
//  (north) wall, Pizza (blue) on the west wall, Noodles (orange) on the east wall — a central dining area,
//  pillars, a balcony with stairs (south-west) and the jail in front of the notice board.
//  Underground (y = −3): arched mouse holes in the four shop counters (and two hidden wall holes) lead
//  down little staircases into a tunnel network that ends in the Mouse Basement (delivery + spawn).
//
//  Coordinates: x → east, z → south (the hall is seen from the south balcony), y up.
// ─────────────────────────────────────────────────────────────
import { FOOD_WORDS } from '../house.js';

export const HALL = { minX: -36, maxX: 36, minZ: -28, maxZ: 28, wallH: 9, wallT: 0.6 };
export const UNDER_Y = -3;              // tunnel / basement floor
export const TUNNEL_CEIL = -1.2;        // underside of the tunnel ceilings (1.8 tall: mice only)
export const BASEMENT_CEIL = -0.4;      // the basement is taller
export const HOLE = { w: 1.3, h: 1.1 };   // arched mouse holes (the cat is 1.9 tall — it can't get in)

// ── Shops: a local frame per wall. u runs left→right as seen from the hall, v from the shop front (v = 0) into the wall.
//    front = the world coordinate of the v = 0 line; c = the centre along the wall.
export function frameXZ(side, c, front, u, v) {
  switch (side) {
    case 'N': return { x: c + u, z: front - v };
    case 'S': return { x: c - u, z: front + v };
    case 'W': return { x: front - v, z: c - u };
    case 'E': return { x: front + v, z: c + u };
  }
}
/** Local rectangle (u0..u1, v0..v1) → world axis-aligned rect { minX, maxX, minZ, maxZ }. */
export function frameRect(side, c, front, u0, u1, v0, v1) {
  const a = frameXZ(side, c, front, u0, v0), b = frameXZ(side, c, front, u1, v1);
  return { minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z) };
}
/** Facing angle (atan2 convention: 0 = +z) pointing from the shop out into the hall. */
export const OUT_FACING = { N: 0, S: Math.PI, W: Math.PI / 2, E: -Math.PI / 2 };

export const SHOP = { width: 18, depth: 10, counterDepth: 1.6, counterU: 8, counterH: 2.5, holeU: -3, doorV: [3, 7] };
// ramp inside the counter: landing, 11 steps of 0.25 down (0.36 deep), then the shaft bottom where a tunnel leaves
export const RAMP = { landing: [-0.65, 0.4], step: 0.36, steps: 11, drop: 0.25, bottom: 1.24, corridor: [0.2, 1.4] };

export const SHOPS = [
  { id: 'burger',  name: 'Burger Corner',     side: 'N', c: -21, front: -18, color: '#c9453a', trim: '#f4f1ea', base: '#b5392f', awning: ['#d9372c', '#fff4e6'], sign: '🍔', kinds: ['burger', 'bread'] },
  { id: 'juice',   name: 'Fresh Juice Bar',   side: 'N', c: 21,  front: -18, color: '#5aa84a', trim: '#f4f1ea', base: '#e2a24a', awning: ['#4f9d3f', '#fff4e6'], sign: '🧃', kinds: ['lettuceSandwich', 'donut'] },
  { id: 'pizza',   name: 'Pizza Point',       side: 'W', c: 3,   front: -26, color: '#3f78c0', trim: '#f4f1ea', base: '#5a8fd0', awning: ['#2f67b6', '#fff4e6'], sign: '🍕', kinds: ['pizza', 'bread'] },
  { id: 'noodles', name: 'Noodle & Snack Hut', side: 'E', c: 5,  front: 26,  color: '#e8932e', trim: '#f4f1ea', base: '#e07f22', awning: ['#ef8a1e', '#fff4e6'], sign: '🍜', kinds: ['samosa', 'vegSandwich'] },
];

// two hidden holes in the hall walls (behind a planter by the notice board, and in the dark corner under the balcony)
export const WALL_HOLES = [
  { id: 'notice',  name: 'hole by the notice board', side: 'N', c: 6,   front: -28, rampDir: 1 },
  { id: 'balcony', name: 'hole under the balcony',   side: 'S', c: -20, front: 28,  rampDir: -1 },
];

/** Geometry of one ramp (shop counter or wall hole), all in world coordinates. */
export function rampInfo(h, kind) {
  const isWall = kind === 'wall';
  const side = h.side, c = h.c, front = h.front, dir = isWall ? h.rampDir : 1;
  const holeU = isWall ? 0 : SHOP.holeU;
  const v0 = isWall ? 0.6 : RAMP.corridor[0], v1 = isWall ? 1.8 : RAMP.corridor[1];
  const U = k => holeU + dir * k;                                        // distance along the ramp from the hole centre
  const span = (a, b) => [Math.min(U(a), U(b)), Math.max(U(a), U(b))];
  const land = span(RAMP.landing[0], RAMP.landing[1]);
  const rampEnd = RAMP.landing[1] + RAMP.steps * RAMP.step;              // 4.36
  const bottom = span(rampEnd, rampEnd + RAMP.bottom);
  const steps = [];
  for (let i = 0; i < RAMP.steps; i++) {
    const [a, b] = span(RAMP.landing[1] + i * RAMP.step, RAMP.landing[1] + (i + 1) * RAMP.step);
    steps.push({ rect: frameRect(side, c, front, a, b, v0, v1), top: -RAMP.drop * (i + 1) });
  }
  const all = span(RAMP.landing[0], rampEnd + RAMP.bottom);
  const vm = (v0 + v1) / 2;
  const P = (u, v = vm) => frameXZ(side, c, front, U(u), v);
  return {
    side, c, front, dir, v0, v1,
    hole: frameXZ(side, c, front, holeU, isWall ? 0 : 0),                 // centre of the opening on the hall side
    shaft: frameRect(side, c, front, all[0], all[1], v0, v1),             // landing + steps + bottom: floor is −3 here
    landing: frameRect(side, c, front, land[0], land[1], v0, v1),
    steps,
    bottom: frameRect(side, c, front, bottom[0], bottom[1], v0, v1),
    // waypoints: outside the hole (on the floor) → landing → down the steps → shaft bottom
    path: [
      { ...frameXZ(side, c, front, holeU, isWall ? -1.0 : -1.0), y: 0 },
      { ...P(0), y: 0 },
      { ...P((RAMP.landing[1] + rampEnd) / 2), y: -1.5 },
      { ...P(rampEnd + RAMP.bottom / 2), y: UNDER_Y },
    ],
    bottomCenter: { ...P(rampEnd + RAMP.bottom / 2), y: UNDER_Y },
    // the tunnel leaves the shaft bottom toward the hall (−v)
    exitSpan: bottom,
  };
}
export const RAMPS = [
  ...SHOPS.map(s => ({ id: s.id, name: `hole under the ${s.name} counter`, ...rampInfo(s, 'shop') })),
  ...WALL_HOLES.map(h => ({ id: h.id, name: h.name, ...rampInfo(h, 'wall') })),
];

// ── Underground: tunnels (1.8 tall) and the basement. Openings between touching rectangles are automatic.
const R = (minX, maxX, minZ, maxZ, extra = {}) => ({ minX, maxX, minZ, maxZ, ...extra });
const rb = id => RAMPS.find(r => r.id === id).bottom;
export const BASEMENT = R(-12, 12, 18, 27, { id: 'basement' });
export const TUNNELS = [
  R(-24, 24, -15.2, -12.8, { id: 'north', name: 'North tunnel' }),
  R(-25.2, -22.8, -15.2, 23.2, { id: 'west', name: 'West tunnel' }),
  R(22.8, 25.2, -15.2, 23.2, { id: 'east', name: 'East tunnel' }),
  R(-0.65, 0.65, -12.8, 18, { id: 'centre', name: 'Narrow centre passage', narrow: true }),
  R(-22.8, -0.65, 4.6, 6.0, { id: 'crossW', name: 'Narrow cross passage', narrow: true }),
  R(0.65, 22.8, -4.2, -2.8, { id: 'crossE', name: 'Narrow cross passage', narrow: true }),
  R(-22.8, -12, 21.8, 23.2, { id: 'sw', name: 'Basement tunnel (west)', narrow: true }),
  R(12, 22.8, 20.8, 23.2, { id: 'se', name: 'Basement tunnel (east)' }),
  // spurs from each ramp bottom to the network
  R(rb('burger').minX, rb('burger').maxX, rb('burger').maxZ, -15.2, { id: 'spurBurger', name: 'Burger tunnel', narrow: true }),
  R(rb('juice').minX, rb('juice').maxX, rb('juice').maxZ, -15.2, { id: 'spurJuice', name: 'Juice tunnel', narrow: true }),
  R(rb('pizza').maxX, -25.2, rb('pizza').minZ, rb('pizza').maxZ, { id: 'spurPizza', name: 'Pizza tunnel', narrow: true }),
  R(25.2, rb('noodles').minX, rb('noodles').minZ, rb('noodles').maxZ, { id: 'spurNoodles', name: 'Noodle tunnel', narrow: true }),
  R(rb('notice').minX, rb('notice').maxX, rb('notice').maxZ, -15.2, { id: 'spurNotice', name: 'Notice-board tunnel', narrow: true }),
  R(rb('balcony').minX, rb('balcony').maxX, 23.2, rb('balcony').minZ, { id: 'spurBalcony', name: 'Balcony tunnel', narrow: true }),
];
/** Everything walkable underground (tunnels, basement, ramp shafts). */
export const UNDER_RECTS = [BASEMENT, ...TUNNELS, ...RAMPS.map(r => ({ ...r.shaft, id: 'shaft-' + r.id, shaft: true }))];
const inR = (r, x, z, m = 0) => x >= r.minX - m && x <= r.maxX + m && z >= r.minZ - m && z <= r.maxZ + m;
export const inShaft = (x, z) => RAMPS.some(r => inR(r.shaft, x, z));
export const inUnder = (x, z, m = 0) => UNDER_RECTS.some(r => inR(r, x, z, m));

/** The floor under (x, z) for something at height y (physics, throws, camera). */
export function floorAt(x, z, y = 0) {
  if (inShaft(x, z)) return UNDER_Y;                       // ramp shafts: the steps are colliders on top of this
  if (y < -0.6 && inUnder(x, z, 0.4)) return UNDER_Y;      // in the tunnels / basement
  return 0;
}
/** Camera ceiling when underground (null on the surface). */
const SHOP_SHAFT_CEIL = 2.05, WALL_SHAFT_CEIL = 1.45;   // inside a counter / the passage behind a wall hole
export function ceilAt(x, z, y = 0) {
  const r = RAMPS.find(q => inR(q.shaft, x, z));
  if (r) return WALL_HOLES.some(h => h.id === r.id) ? WALL_SHAFT_CEIL : SHOP_SHAFT_CEIL;
  if (y > -0.6) return null;
  if (inR(BASEMENT, x, z)) return BASEMENT_CEIL;
  return TUNNEL_CEIL;
}

// ── Surface layout
export const PILLARS = [{ x: -21, z: -10 }, { x: 21, z: -10 }, { x: -21, z: 18 }, { x: 21, z: 18 }];   // 2.2 × 2.2
export const BALCONY = { minX: -36, maxX: -10, minZ: 22, maxZ: 28, y: 3.75 };
export const STAIRS = { minX: -36, maxX: -32.8, z0: 14.6, z1: 22, steps: 15 };             // rises toward +z, 0.25 per step
export const TABLE = { w: 4.4, d: 3.0, h: 2.5, chairDx: 1.1, chairDz: 2.3 };
export const TABLES = [
  { id: 'T1', x: -14, z: -8 }, { id: 'T2', x: 14, z: -8 }, { id: 'T3', x: -15, z: 4 }, { id: 'T4', x: 15, z: 4 },
  { id: 'T5', x: -12, z: 15 }, { id: 'T6', x: 12, z: 15 }, { id: 'T7', x: 0, z: -10 }, { id: 'T8', x: 2, z: 16 },
];
export const LONG_TABLE = { x: 0, z: 3, len: 11, d: 2.4, benchD: 1.0, benchZ: 2.05 };
export const JAIL = {
  x: 0, z: -22.4, half: 1.3,
  slots: [{ x: -0.5, z: -22.7 }, { x: 0.5, z: -22.7 }, { x: 0, z: -22.0 }],
  exits: [{ x: -2.6, z: -19.5, facing: 0 }, { x: 2.6, z: -19.5, facing: 0 }],
};
// in front of each counter: a crate to climb onto the counter; inside each kitchen: a stool
export const counterCrate = s => ({ ...frameXZ(s.side, s.c, s.front, 5, -1.3), size: 1.2, h: 1.25 });
export const kitchenStool = s => ({ ...frameXZ(s.side, s.c, s.front, -2, 6.9), size: 1.0, h: 1.25 });
export const CRATES = [   // extra climbable crates / bins around the hall (x, z, size, h)
  { x: 31.4, z: -15.6, size: 1.6, h: 1.25 }, { x: 33.2, z: -15.6, size: 1.6, h: 2.5 },        // stack by the juice bar
  { x: -32.6, z: -15.4, size: 1.5, h: 1.0 },                                                 // near the burger shop
  { x: 9.6, z: 25.6, size: 1.4, h: 1.25 },                                                   // by the south wall
  { x: -6, z: -26.4, size: 1.1, h: 1.25, bin: true }, { x: 30.6, z: 20.8, size: 1.1, h: 1.25, bin: true },
];

// ── Food spots (34). Every spot has a jump route: route[0] on the floor, then each platform, ending at the food.
//    Tiers: easy = 1 jump, medium = 2, hard = 3+. `kind` is the food item shown there.
const spots = [];
const S = (id, room, tier, kind, name, p, route) => spots.push({ id, room, tier, kind, name, x: p.x, y: p.y, z: p.z, route });
for (const s of SHOPS) {
  const F = (u, v, y) => ({ ...frameXZ(s.side, s.c, s.front, u, v), y });
  const k = s.kinds, L = s.id[0].toUpperCase();
  const cr = counterCrate(s);
  // front counter (crate → counter)
  S(L + '1', s.id, 'medium', k[0], `${s.name} counter`, F(5, 0.8, 2.5), [F(5, -3.1, 0), { x: cr.x, z: cr.z, y: 1.25 }, F(5, 0.8, 2.5)]);
  // kitchen worktop at the back (stool → worktop)
  S(L + '2', s.id, 'medium', k[1], `${s.name} kitchen worktop`, F(0.5, 8.9, 2.5), [F(-2, 5.3, 0), F(-2, 6.9, 1.25), F(-1.2, 8.9, 2.5), F(0.5, 8.9, 2.5)]);
  // wall shelf above the worktop (stool → worktop → shelf)
  S(L + '3', s.id, 'hard', k[0], `${s.name} spice shelf`, F(-3.4, 9.55, 3.75), [F(-2, 5.3, 0), F(-2, 6.9, 1.25), F(-2.4, 8.75, 2.5), F(-2.6, 9.55, 3.75), F(-3.4, 9.55, 3.75)]);
  // top of the tall fridge (… shelf → fridge)
  S(L + '4', s.id, 'hard', k[1], `top of the ${s.name} fridge`, F(-7.9, 9.0, 5.0), [F(-2, 5.3, 0), F(-2, 6.9, 1.25), F(-2.4, 8.75, 2.5), F(-2.6, 9.55, 3.75), F(-5.6, 9.55, 3.75), F(-7.8, 9.1, 5.0)]);
}
const MIX = ['burger', 'pizza', 'lettuceSandwich', 'samosa', 'vegSandwich', 'donut', 'bread', 'pizza'];
TABLES.forEach((t, i) => {
  // approach the outer chair from the side, hop on the seat, then onto the table top
  const sx = t.x + TABLE.chairDx, sz = t.z + TABLE.chairDz * (i % 2 ? 1 : -1);
  S(t.id, 'dining', 'medium', MIX[i], `Dining table ${i + 1}`, { x: t.x + 0.8, y: TABLE.h, z: t.z + 0.4 * (i % 2 ? 1 : -1) },
    [{ x: sx + 1.5, z: sz, y: 0 }, { x: sx, z: sz, y: 1.25 }, { x: t.x + 0.9, z: t.z + 1.0 * (i % 2 ? 1 : -1), y: TABLE.h }, { x: t.x + 0.8, z: t.z + 0.4 * (i % 2 ? 1 : -1), y: TABLE.h }]);
});
{
  const L = LONG_TABLE;
  S('LT', 'dining', 'medium', 'pizza', 'Long table', { x: L.x - 3, y: 2.5, z: L.z },
    [{ x: L.x - 3, z: L.z + L.benchZ + 1.4, y: 0 }, { x: L.x - 3, z: L.z + L.benchZ, y: 1.25 }, { x: L.x - 3, z: L.z + 0.6, y: 2.5 }, { x: L.x - 3, z: L.z, y: 2.5 }]);
  S('LB1', 'dining', 'easy', 'bread', 'Bench (north side)', { x: L.x + 3.5, y: 1.25, z: L.z - L.benchZ },
    [{ x: L.x + 3.5, z: L.z - L.benchZ - 1.4, y: 0 }, { x: L.x + 3.5, z: L.z - L.benchZ, y: 1.25 }]);
  S('LB2', 'dining', 'easy', 'samosa', 'Bench (south side)', { x: L.x + 1, y: 1.25, z: L.z + L.benchZ },
    [{ x: L.x + 1, z: L.z + L.benchZ + 1.4, y: 0 }, { x: L.x + 1, z: L.z + L.benchZ, y: 1.25 }]);
}
S('C1', 'dining', 'easy', 'donut', 'Crate by the juice bar', { x: 31.4, y: 1.25, z: -15.6 }, [{ x: 29.4, z: -15.6, y: 0 }, { x: 31.4, z: -15.6, y: 1.25 }]);
S('C2', 'dining', 'medium', 'burger', 'Crate stack by the juice bar', { x: 33.2, y: 2.5, z: -15.6 }, [{ x: 29.4, z: -15.6, y: 0 }, { x: 31.4, z: -15.6, y: 1.25 }, { x: 33.2, z: -15.6, y: 2.5 }]);
S('C3', 'dining', 'easy', 'lettuceSandwich', 'Crate by the south wall', { x: 9.6, y: 1.25, z: 25.6 }, [{ x: 9.6, z: 23.6, y: 0 }, { x: 9.6, z: 25.6, y: 1.25 }]);
S('C4', 'dining', 'easy', 'vegSandwich', 'Bin by the notice board', { x: -6, y: 1.25, z: -26.4 }, [{ x: -6, z: -24.4, y: 0 }, { x: -6, z: -26.4, y: 1.25 }]);
S('BA1', 'balcony', 'easy', 'pizza', 'Balcony (west end)', { x: -29, y: BALCONY.y, z: 25.5 }, [{ x: -34.4, z: 13.6, y: 0 }, { x: -34.4, z: 18, y: 1.75 }, { x: -34.4, z: 22.8, y: BALCONY.y }, { x: -29, z: 25.5, y: BALCONY.y }]);
S('BA2', 'balcony', 'easy', 'samosa', 'Balcony (east end)', { x: -13, y: BALCONY.y, z: 26 }, [{ x: -34.4, z: 13.6, y: 0 }, { x: -34.4, z: 18, y: 1.75 }, { x: -34.4, z: 22.8, y: BALCONY.y }, { x: -13, z: 26, y: BALCONY.y }]);
S('BA3', 'balcony', 'hard', 'burger', 'Planter on the balcony', { x: -20.5, y: BALCONY.y + 1.25, z: 27 }, [{ x: -34.4, z: 13.6, y: 0 }, { x: -34.4, z: 18, y: 1.75 }, { x: -34.4, z: 22.8, y: BALCONY.y }, { x: -20.5, z: 25.2, y: BALCONY.y }, { x: -20.5, z: 27, y: BALCONY.y + 1.25 }]);
export const FOOD_SPOTS = spots;

// ── Rooms (for the HUD name, landing checks and the cat bot)
const shopRoom = s => ({ id: s.id, name: s.name, ...frameRect(s.side, s.c, s.front, -9, 9, 0, SHOP.depth), color: s.color });
export const ROOMS = [
  ...SHOPS.map(shopRoom),
  { id: 'dining', name: 'Dining Hall', ...HALL, color: '#e9d9bf' },
];
const UNDER_ROOM = { id: 'tunnel', name: 'Underground Tunnels — mice only', tunnel: true };
const BASE_ROOM = { id: 'base', name: 'Mouse Basement — safe!', tunnel: true };
const BALCONY_ROOM = { id: 'balcony', name: 'Balcony' };
export function roomAt(x, z, y = 0) {
  if (inShaft(x, z)) return UNDER_ROOM;                            // inside a counter / behind a wall hole
  if (y < -0.6) return inR(BASEMENT, x, z) ? BASE_ROOM : (inUnder(x, z, 0.4) ? UNDER_ROOM : null);
  if (y > 3 && inR(BALCONY, x, z)) return BALCONY_ROOM;
  for (const r of ROOMS) if (inR(r, x, z)) return r;
  return null;
}

// ── Spawns, bot points
export const SPAWNS = {
  mice: [{ x: -3, y: UNDER_Y, z: 20.4, facing: Math.PI }, { x: 0, y: UNDER_Y, z: 20.0, facing: Math.PI }, { x: 3, y: UNDER_Y, z: 20.4, facing: Math.PI }],
  cat: { x: 0, y: 0, z: 9.5, facing: Math.PI },
};
export const COUNTERS_POS = [{ x: -8, z: 25.4 }, { x: 0, z: 25.4 }, { x: 8, z: 25.4 }];
const U = (x, z) => ({ x, z, y: UNDER_Y });
export const BOT = {
  // underground hiding places (the cat can never get there) + under the long benches
  safe: [U(0, 21), U(-24, 0), U(24, 0), U(-10, -14), U(10, -14), U(0, -4), U(-24, 20), U(24, 20), U(-12, 5.3), U(12, -3.5)],
  routeEntries: {},
  patrol: [{ x: -21, z: -14 }, { x: 21, z: -14 }, { x: -20, z: 6 }, { x: 20, z: 6 }, { x: 0, z: -15 }, { x: 0, z: 9 }, { x: -6, z: 21 },
           { x: 10, z: 22 }, { x: -24, z: -2 }, { x: 24, z: 12 }, { x: -8, z: -2 }, { x: 8, z: 10 }, { x: -28, z: 18 }, { x: 30, z: -10 },
           { ...frameXZ('N', -21, -18, 7.3, 5), y: 0 }, { ...frameXZ('N', 21, -18, 7.3, 5), y: 0 }, { ...frameXZ('W', 3, -26, 7.3, 5), y: 0 }, { ...frameXZ('E', 5, 26, 7.3, 5), y: 0 }],
  // where the cat waits to ambush: in front of the counter holes
  holes: RAMPS.map(r => r.path[0]),
  // a mouse here can't be reached by the cat (no need to flee)
  inSafe: p => p.y < -0.6 || inShaft(p.x, p.z),
};

// ── The map definition used by the game
export const CANTEEN_MAP = {
  id: 'canteen',
  name: 'College Canteen',
  food: FOOD_WORDS.food,
  spots: FOOD_SPOTS,
  jail: JAIL,
  spawns: SPAWNS,
  bot: BOT,
  rooms: ROOMS,
  clock: null,
  baseLabel: 'your shelf in the Mouse Basement',
  roomAt,
  floorAt,
  ceilAt,
  mouseOnly: p => p.y < -0.6 || inShaft(p.x, p.z),
  safeFromCat: p => p.y < -0.6 || inShaft(p.x, p.z),
  minimapBounds: { minX: -39, maxX: 39, minZ: -33, maxZ: 33 },
};

// The original House map, described as a map definition. Pure data — it simply re-exports the house layout
// (src/world/layout.js), which is unchanged. The 3D house itself is still built by src/world/house.js.
import { SPAWNS, CHEESE_SPOTS, JAIL, BOT_POINTS, NAV_BOUNDS, ROOMS, CLOCK_POS, roomAt } from '../world/layout.js';

export const FOOD_WORDS = {
  cheese: { word: 'cheese', Word: 'Cheese', WORD: 'CHEESE', icon: '🧀' },
  food:   { word: 'food',   Word: 'Food',   WORD: 'FOOD',   icon: '🍔' },
};

export const HOUSE_MAP = {
  id: 'house',
  name: 'House',
  food: FOOD_WORDS.cheese,
  spots: CHEESE_SPOTS,          // [{ id, room, tier, x, y, z, route }]
  jail: JAIL,
  spawns: SPAWNS,
  bot: BOT_POINTS,              // { safe, routeEntries, patrol }
  navBounds: NAV_BOUNDS,
  rooms: ROOMS,
  clock: CLOCK_POS,             // the ticking grandfather clock
  baseLabel: 'your counter in the Mouse Base',
  roomAt: (x, z) => roomAt(x, z),
  /** places only a mouse fits (explore mode: switching to the cat there would get it stuck) */
  mouseOnly: p => p.z > 18.2 || p.z < -22.2 || p.x < -24.2,
};

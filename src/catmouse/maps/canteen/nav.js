import { NavGrid } from '../../game/nav.js';
import { CONFIG } from '../../config.js';
import * as L from './layout.js';

// Bot navigation for the College Canteen.
//  • The cat only ever walks the hall floor → one ordinary NavGrid.
//  • Mice use two grids — the hall floor (y = 0) and the tunnels (y = −3) — joined by the six ramps
//    (counter holes + wall holes). findPath() takes start/target heights and, when they are on different
//    levels, goes surface → hole → down the hidden steps → tunnels (or the reverse) through the best ramp.

const SURF_BOUNDS = { minX: -37, maxX: 37, minZ: -29, maxZ: 29 };
const UNDER_BOUNDS = { minX: -28, maxX: 28, minZ: -31, maxZ: 31 };
const UNDER = -0.6;                                   // below this a body is "underground"

const shifted = (cols, dy) => cols.map(c => ({ min: { x: c.min.x, y: c.min.y + dy, z: c.min.z }, max: { x: c.max.x, y: c.max.y + dy, z: c.max.z }, tag: c.tag }));
const inR = (r, x, z) => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;
// the balcony is a raised floor over the hall: from up there, first walk to the stairs and down them
const STAIR_TOP = { x: -34.4, z: 23.6 }, STAIR_BOTTOM = { x: -34.4, z: 13.8 };
function fromBalcony(nav, sx, sz, tx, tz, sy, ty) {
  const S = L.STAIRS, onStairs = sy > 0.6 && sx >= S.minX - 0.3 && sx <= S.maxX + 0.4 && sz >= S.z0 - 0.2 && sz <= S.z1 + 0.2;
  if (onStairs) {                                     // on the stairs: straight up to the deck or straight down to the floor
    if (ty > 2.5 && inR(L.BALCONY, tx, tz)) return [{ x: sx, z: sz }, STAIR_TOP, { x: tx, z: tz }];
    const rest = nav.findPath(STAIR_BOTTOM.x, STAIR_BOTTOM.z, tx, tz, 0, ty);
    return rest ? [{ x: sx, z: sz }, ...rest] : null;
  }
  if (!(sy > 2.5 && inR(L.BALCONY, sx, sz))) return undefined;
  if (ty > 2.5 && inR(L.BALCONY, tx, tz)) return [{ x: sx, z: sz }, { x: tx, z: tz }];     // open deck: straight there
  const rest = nav.findPath(STAIR_BOTTOM.x, STAIR_BOTTOM.z, tx, tz, 0, ty);
  return rest ? [{ x: sx, z: sz }, { x: sx, z: STAIR_TOP.z }, STAIR_TOP, ...rest] : null;
}

/** The cat's floor grid + the balcony rule. */
export class CatNav {
  constructor(grid) { this.grid = grid; }
  walkableAt(x, z) { return this.grid.walkableAt(x, z); }
  nearest(x, z, r) { return this.grid.nearest(x, z, r); }
  center(i, j) { return this.grid.center(i, j); }
  los(ax, az, bx, bz) { return this.grid.los(ax, az, bx, bz); }
  findPath(sx, sz, tx, tz, sy = 0, ty = 0) {
    const b = fromBalcony(this, sx, sz, tx, tz, sy, ty ?? 0);
    return b !== undefined ? b : this.grid.findPath(sx, sz, tx, tz);
  }
}

export class LayeredNav {
  constructor(surface, under) {
    this.surface = surface; this.under = under;
    // a ramp: outside the hole on the hall floor → … → the shaft bottom in the tunnels
    this.ramps = L.RAMPS.map(r => ({ id: r.id, top: r.path[0], down: r.path.slice(1), bottom: r.bottomCenter }))
      .filter(r => surface.walkableAt(r.top.x, r.top.z) && under.walkableAt(r.bottom.x, r.bottom.z));
  }
  level(x, z, y) { return (y != null && y < UNDER) || (L.inShaft(x, z) && y != null && y < -0.1) ? 'under' : 'surface'; }
  grid(lv) { return lv === 'under' ? this.under : this.surface; }
  // the cat-facing helpers act on the hall floor (only mice use this nav)
  walkableAt(x, z) { return this.surface.walkableAt(x, z); }
  nearest(x, z, r) { return this.surface.nearest(x, z, r); }
  center(i, j) { return this.surface.center(i, j); }
  los(ax, az, bx, bz) { return this.surface.los(ax, az, bx, bz); }

  static len(path) { let d = 0; for (let i = 1; i < path.length; i++) d += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z); return d; }

  findPath(sx, sz, tx, tz, sy = 0, ty = 0) {
    const bal = fromBalcony(this, sx, sz, tx, tz, sy, ty ?? 0);
    if (bal !== undefined) return bal;
    const a = this.level(sx, sz, sy), b = this.level(tx, tz, ty ?? 0);
    // inside a shaft: first walk to its top or its bottom, whichever level we are going to
    if (L.inShaft(sx, sz)) {
      const r = this.ramps.find(q => inR(L.RAMPS.find(k => k.id === q.id).shaft, sx, sz));
      if (r) {
        const toUnder = b === 'under';
        const rest = toUnder ? this.under.findPath(r.bottom.x, r.bottom.z, tx, tz) : this.surface.findPath(r.top.x, r.top.z, tx, tz);
        // the corridor is straight: walk directly to its bottom, or up to the landing and out of the hole
        if (rest) return toUnder ? [{ x: sx, z: sz }, ...rest] : [{ x: sx, z: sz }, r.down[0], ...rest];
      }
    }
    if (a === b) return this.grid(a).findPath(sx, sz, tx, tz);
    // different levels: try each ramp, keep the shortest total
    let best = null, bl = Infinity;
    const cands = this.ramps.map(r => {
      const entry = a === 'surface' ? r.top : r.bottom, exit = a === 'surface' ? r.bottom : r.top;
      return { r, est: Math.hypot(entry.x - sx, entry.z - sz) + Math.hypot(exit.x - tx, exit.z - tz) };
    }).sort((p, q) => p.est - q.est).slice(0, 3);       // the three most promising ramps
    for (const { r } of cands) {
      const down = a === 'surface';
      const p1 = down ? this.surface.findPath(sx, sz, r.top.x, r.top.z) : this.under.findPath(sx, sz, r.bottom.x, r.bottom.z);
      if (!p1) continue;
      const p2 = down ? this.under.findPath(r.bottom.x, r.bottom.z, tx, tz) : this.surface.findPath(r.top.x, r.top.z, tx, tz);
      if (!p2) continue;
      const mid = down ? r.down : [...r.down].reverse().slice(1).concat([r.top]);
      const path = [...p1, ...mid, ...p2.slice(1)];
      const l = LayeredNav.len(path);
      if (l < bl) { bl = l; best = path; }
    }
    return best;
  }
}

export function buildCanteenNav(world) {
  const cols = world.colliders;
  const notShaft = (x, z) => !L.inShaft(x, z);
  const catGrid = new NavGrid(cols, { radius: 0.8, height: CONFIG.cat.height, passableMaxY: CONFIG.cat.stepHeight + 0.02, bounds: SURF_BOUNDS, allow: notShaft });
  const surfMouse = new NavGrid(cols, { radius: CONFIG.mouse.radius + 0.03, height: CONFIG.mouse.height, passableMaxY: 0.7, bounds: SURF_BOUNDS, allow: notShaft });
  // tunnels: same colliders lifted by 3 so the tunnel floor is "0"; only the dug-out pieces count (+ the shaft bottoms)
  const bottoms = L.RAMPS.map(r => r.bottom);
  const underAllow = (x, z) => L.inUnder(x, z) && (!L.inShaft(x, z) || bottoms.some(b => inR(b, x, z)));
  const underMouse = new NavGrid(shifted(cols, -L.UNDER_Y), { radius: CONFIG.mouse.radius + 0.03, height: CONFIG.mouse.height, passableMaxY: 0.7, cell: 0.25, bounds: UNDER_BOUNDS, allow: underAllow });
  return { navCat: new CatNav(catGrid), navMouse: new LayeredNav(surfMouse, underMouse) };
}

// Cheese throwing physics, shared by the server (authoritative landing spot), every client (the same
// flight animation) and the aiming preview (trajectory dots). Pure functions, no Three.js needed.
import { CONFIG } from '../config.js';
// The floor height comes from the map (colliders.floorAt): 0 everywhere in the house; the College Canteen
// also has an underground level. `y` = the height we are coming from (picks the level).
const floorOf = colliders => (colliders && colliders.floorAt) ? colliders.floorAt : () => 0;

const inBox = (x, y, z, b, r) => x > b.min.x - r && x < b.max.x + r && z > b.min.z - r && z < b.max.z + r && y > b.min.y && y < b.max.y;

/** Launch velocity for a throw toward `yaw` (0 = +z) with `power` 0..1. */
export function throwVelocity(yaw, power) {
  const T = CONFIG.throw, sp = T.minSpeed + (T.maxSpeed - T.minSpeed) * Math.max(0, Math.min(1, power));
  const c = Math.cos(T.pitch) * sp;
  return { x: Math.sin(yaw) * c, y: Math.sin(T.pitch) * sp, z: Math.cos(yaw) * c };
}

/**
 * Fly a cheese from `from` with velocity `vel` through the house: it bounces off walls and the sides of furniture
 * and comes to rest on the first top surface (or floor) it drops onto.
 * Returns { points: [[x,y,z]...] every 1/30 s, land: {x,y,z}, t: flight seconds, box: the collider it landed on or null }.
 */
export function simulateThrow(colliders, from, vel, { maxT = CONFIG.throw.maxFlight } = {}) {
  const g = CONFIG.throw.gravity, dt = 1 / 120, r = 0.12, floorAt = floorOf(colliders);
  let x = from.x, y = from.y, z = from.z, vx = vel.x, vy = vel.y, vz = vel.z, t = 0, k = 0;
  const points = [[x, y, z]];
  while (t < maxT) {
    t += dt; k++;
    vy -= g * dt;
    let nx = x + vx * dt, ny = y + vy * dt, nz = z + vz * dt;
    let hit = null;
    for (const b of colliders) if (inBox(nx, ny, nz, b, r)) { hit = b; break; }
    if (hit) {
      if (y >= hit.max.y - 0.02) {                                         // came down onto its top: rest here
        points.push([nx, hit.max.y, nz]);
        return { points, land: { x: nx, y: hit.max.y, z: nz }, t, box: hit };
      }
      // bounced off a side (or the underside)
      const outX = x <= hit.min.x - r || x >= hit.max.x + r, outZ = z <= hit.min.z - r || z >= hit.max.z + r;
      if (outX) vx = -vx * 0.35;
      if (outZ) vz = -vz * 0.35;
      if (!outX && !outZ) vy = -Math.abs(vy) * 0.3;
      vx *= 0.8; vz *= 0.8;
      nx = x; ny = y; nz = z;
    }
    const fl = floorAt(nx, nz, y);
    if (ny <= fl) { points.push([nx, fl, nz]); return { points, land: { x: nx, y: fl, z: nz }, t, box: null }; }
    x = nx; y = ny; z = nz;
    if (k % 4 === 0) points.push([x, y, z]);
  }
  const fl = floorAt(x, z, y);
  return { points, land: { x, y: fl, z }, t, box: null };
}

/**
 * Which furniture tops can a mouse actually get onto? Floors are always reachable; a top is reachable if it is
 * at most one jump (≈1.35) above the floor or above another reachable top no more than a short hop away.
 * Cached on the colliders array (built once per world).
 */
export function reachableTops(colliders) {
  if (colliders._reach) return colliders._reach;
  const floorAt = floorOf(colliders);
  const tops = colliders.filter(b => {
    const w = b.max.x - b.min.x, d = b.max.z - b.min.z, cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
    const rel = b.max.y - floorAt(cx, cz, b.min.y + 0.01);
    if (rel < 0.05 || rel > 4.2 || Math.min(w, d) < 0.4) return false;
    // something sitting right on top of the middle of it (e.g. a worktop over a cupboard) → not a top
    return !colliders.some(o => o !== b && o.min.y <= b.max.y + 0.05 && o.max.y > b.max.y + 0.05 && cx > o.min.x && cx < o.max.x && cz > o.min.z && cz < o.max.z);
  });
  const reach = new Set(tops.filter(b => b.max.y - floorAt((b.min.x + b.max.x) / 2, (b.min.z + b.max.z) / 2, b.min.y + 0.01) <= 1.35));
  const gap = (a, b) => Math.hypot(Math.max(a.min.x - b.max.x, 0, b.min.x - a.max.x), Math.max(a.min.z - b.max.z, 0, b.min.z - a.max.z));
  for (let changed = true; changed;) {
    changed = false;
    for (const b of tops) {
      if (reach.has(b)) continue;
      for (const r of reach) if (b.max.y - r.max.y <= 1.35 && gap(b, r) <= 1.0) { reach.add(b); changed = true; break; }
    }
  }
  colliders._reach = reach;
  return reach;
}

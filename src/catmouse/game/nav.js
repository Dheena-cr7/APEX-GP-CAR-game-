import { NAV_BOUNDS } from '../world/layout.js';
// Grid navigation built automatically from the level colliders.
// One grid per body size: the mouse grid includes holes, tunnels and under-furniture space,
// the cat grid doesn't. A* + line-of-sight smoothing gives bots natural paths.

export class NavGrid {
  /** allow(x, z) (optional): extra mask of where walking is possible at all (e.g. only inside tunnels underground). */
  constructor(colliders, { radius, height, passableMaxY, cell = 0.5, bounds = NAV_BOUNDS, allow = null }) {
    this.cell = cell;
    this.b = bounds;
    this.w = Math.ceil((bounds.maxX - bounds.minX) / cell);
    this.h = Math.ceil((bounds.maxZ - bounds.minZ) / cell);
    this.walk = new Uint8Array(this.w * this.h);
    // only colliders that would block this body at floor level
    const blockers = colliders.filter(c => c.min.y < height && c.max.y > passableMaxY);
    const r2 = radius * radius;
    for (let j = 0; j < this.h; j++) {
      const z = bounds.minZ + (j + 0.5) * cell;
      const row = blockers.filter(c => c.min.z - radius < z && c.max.z + radius > z);
      for (let i = 0; i < this.w; i++) {
        const x = bounds.minX + (i + 0.5) * cell;
        let ok = allow && !allow(x, z) ? 0 : 1;
        if (ok) for (const c of row) {
          const cx = Math.max(c.min.x, Math.min(x, c.max.x)), cz = Math.max(c.min.z, Math.min(z, c.max.z));
          if ((x - cx) ** 2 + (z - cz) ** 2 < r2) { ok = 0; break; }
        }
        this.walk[j * this.w + i] = ok;
      }
    }
    // Keep only the largest connected area: pockets this body can't reach (for the cat: the mouse
    // tunnels and the base) must never be picked as a goal, or the bot would stand still forever.
    const comp = new Int32Array(this.w * this.h).fill(-1), sizes = [];
    for (let k0 = 0; k0 < comp.length; k0++) {
      if (!this.walk[k0] || comp[k0] >= 0) continue;
      const id = sizes.length, stack = [k0]; comp[k0] = id; let n = 0;
      while (stack.length) {
        const k = stack.pop(); n++;
        const i = k % this.w, j = (k - i) / this.w;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const ni = i + di, nj = j + dj, nk = nj * this.w + ni;
          if (ni < 0 || nj < 0 || ni >= this.w || nj >= this.h || !this.walk[nk] || comp[nk] >= 0) continue;
          comp[nk] = id; stack.push(nk);
        }
      }
      sizes.push(n);
    }
    const main = sizes.indexOf(Math.max(...sizes));
    for (let k = 0; k < comp.length; k++) if (this.walk[k] && comp[k] !== main) this.walk[k] = 2;
  }

  ix(x) { return Math.floor((x - this.b.minX) / this.cell); }
  iz(z) { return Math.floor((z - this.b.minZ) / this.cell); }
  ok(i, j) { return i >= 0 && j >= 0 && i < this.w && j < this.h && this.walk[j * this.w + i] === 1; }
  walkableAt(x, z) { return this.ok(this.ix(x), this.iz(z)); }
  center(i, j) { return { x: this.b.minX + (i + 0.5) * this.cell, z: this.b.minZ + (j + 0.5) * this.cell }; }

  /** Nearest walkable cell (spiral search) — used when a target sits inside furniture. */
  nearest(x, z, maxR = 8) {
    const i0 = this.ix(x), j0 = this.iz(z);
    if (this.ok(i0, j0)) return [i0, j0];
    for (let r = 1; r <= maxR; r++) {
      let best = null, bd = Infinity;
      for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        if (this.ok(i0 + di, j0 + dj)) { const d = di * di + dj * dj; if (d < bd) { bd = d; best = [i0 + di, j0 + dj]; } }
      }
      if (best) return best;
    }
    return null;
  }

  los(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / (this.cell * 0.4));
    for (let k = 1; k < n; k++) if (!this.walkableAt(ax + (bx - ax) * k / n, az + (bz - az) * k / n)) return false;
    return true;
  }

  /** Returns a smoothed list of {x, z} points, or null if unreachable. */
  findPath(sx, sz, tx, tz) {
    const s = this.nearest(sx, sz), t = this.nearest(tx, tz);
    if (!s || !t) return null;
    const W = this.w, start = s[1] * W + s[0], goal = t[1] * W + t[0];
    const g = new Float32Array(W * this.h).fill(Infinity);
    const came = new Int32Array(W * this.h).fill(-1);
    const closed = new Uint8Array(W * this.h);
    const heap = new MinHeap();
    const hfn = idx => { const dx = Math.abs((idx % W) - t[0]), dz = Math.abs(((idx / W) | 0) - t[1]); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    g[start] = 0; heap.push(start, hfn(start));
    const N = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
    let found = false, iter = 0;
    while (heap.size && iter++ < 90000) {
      const cur = heap.pop();
      if (cur === goal) { found = true; break; }
      if (closed[cur]) continue;
      closed[cur] = 1;
      const ci = cur % W, cj = (cur / W) | 0;
      for (const [di, dj, cost] of N) {
        const ni = ci + di, nj = cj + dj;
        if (!this.ok(ni, nj)) continue;
        if (di && dj && (!this.ok(ci + di, cj) || !this.ok(ci, cj + dj))) continue; // no corner cutting
        const n = nj * W + ni, ng = g[cur] + cost;
        if (ng < g[n]) { g[n] = ng; came[n] = cur; heap.push(n, ng + hfn(n)); }
      }
    }
    if (!found) return null;
    const raw = [];
    for (let c = goal; c !== -1; c = came[c]) raw.push(this.center(c % W, (c / W) | 0));
    raw.reverse();
    raw[raw.length - 1] = this.walkableAt(tx, tz) ? { x: tx, z: tz } : raw[raw.length - 1];
    // line-of-sight smoothing
    const out = [raw[0]];
    let a = 0;
    while (a < raw.length - 1) {
      let b = raw.length - 1;
      while (b > a + 1 && !this.los(raw[a].x, raw[a].z, raw[b].x, raw[b].z)) b--;
      out.push(raw[b]); a = b;
    }
    return out;
  }
}

class MinHeap {
  constructor() { this.k = []; this.p = []; }
  get size() { return this.k.length; }
  push(key, pri) {
    const k = this.k, p = this.p; k.push(key); p.push(pri);
    let i = k.length - 1;
    while (i > 0) { const par = (i - 1) >> 1; if (p[par] <= p[i]) break; [k[i], k[par]] = [k[par], k[i]]; [p[i], p[par]] = [p[par], p[i]]; i = par; }
  }
  pop() {
    const k = this.k, p = this.p, top = k[0], lk = k.pop(), lp = p.pop();
    if (k.length) {
      k[0] = lk; p[0] = lp; let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < k.length && p[l] < p[m]) m = l;
        if (r < k.length && p[r] < p[m]) m = r;
        if (m === i) break;
        [k[i], k[m]] = [k[m], k[i]]; [p[i], p[m]] = [p[m], p[i]]; i = m;
      }
    }
    return top;
  }
}

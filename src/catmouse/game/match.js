import { CONFIG } from '../config.js';
import { HOUSE_MAP } from '../maps/house.js';
import { throwVelocity, simulateThrow, reachableTops } from './throw.js';

// ─────────────────────────────────────────────────────────────
//  Match rules. Pure game logic: no rendering, no input.
//  Every important action (pickup, delivery, catch, rescue) is decided here,
//  so the same file can run on a multiplayer server later for validation.
//  It communicates with the rest of the game through emitted events.
// ─────────────────────────────────────────────────────────────

const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;

export class Match {
  /**
   * agents:   [{ id, role, name, color, index, mover, isHuman }]
   * spots:    [{ x, z }] cheese spawn points
   * counters: [{ x, z }] delivery counter per mouse index
   */
  constructor({ agents, spots, counters, duration, colliders = null, map = HOUSE_MAP }) {
    const M = CONFIG.match;
    this.cfg = M;
    this.map = map;                       // which level: jail, rooms, bot points… (the House unless told otherwise)
    this.jailDef = map.jail;
    this.floorAt = (colliders && colliders.floorAt) || (() => 0);
    this.timeLeft = duration ?? M.durationSeconds;
    this.agents = agents.map(a => ({
      ...a, carrying: null, delivered: 0, jailed: false, jailSlot: -1,
      invuln: 0, rescueHold: false, rescueProgress: 0, catchCooldown: 0, caughtCount: 0, rescues: 0,
      // bag + temporary effects
      traps: a.role === 'cat' ? CONFIG.traps.perMatch : 0,
      oil: a.role === 'mouse' ? CONFIG.oil.perMouse : 0, oilCd: 0,
      stun: 0,          // mouse: dizzy after smashing into something
      slip: 0,          // cat: scrambling on oil
      trapped: null,    // mouse: { id, x, z, hold, t } while stuck in glue
      escapeHold: false,
      throwCd: 0, aiming: false,   // mouse: cheese throwing
    }));
    for (const a of this.agents) if (a.mover) a.mover.onBonk = () => this.bonk(a);
    // every cheese exists exactly once: picked-up spots never refill
    this.spots = spots.map((s, i) => ({ id: i, key: s.id, tier: s.tier, x: s.x, y: s.y || 0, z: s.z, ready: true, ...(s.kind ? { kind: s.kind } : {}) }));
    this.kindOf = new Map();  // cheese id → food kind (maps with several kinds of food)
    this.target = Math.min(M.teamTarget, this.spots.length);
    this.traps = new Map();   // id → { id, x, z, by }
    this.oils = new Map();    // id → { id, x, z, life, by }
    this.nextFxId = 1;
    this.colliders = colliders; // used to stop pickups through walls / furniture (line of sight)
    this.counters = counters;
    this.dropped = new Map(); // id → { id, x, y, z }
    this.nextCheeseId = 1;
    this.state = 'playing';
    this.winner = null;
    this.listeners = [];
  }

  on(fn) { this.listeners.push(fn); }
  emit(type, data = {}) { for (const fn of this.listeners) fn(type, data); }

  get mice() { return this.agents.filter(a => a.role === 'mouse'); }
  get cat() { return this.agents.find(a => a.role === 'cat'); }
  pos(a) { return a.mover.body.pos; }
  teamDelivered() { return this.mice.reduce((s, m) => s + m.delivered, 0); }
  teamTarget() { return this.target; }
  teamDone() { return this.teamDelivered() >= this.target; }
  /** cheese still somewhere in the house (on a spot, on the floor, or being carried) */
  cheeseLeft() { return this.spots.filter(s => s.ready).length + this.dropped.size + this.mice.filter(m => m.carrying).length; }
  /** may this agent move right now? (jail, glue, dizzy, slipping all hold it in place) */
  held(a) { return a.jailed || !!a.trapped || a.stun > 0 || a.slip > 0; }
  jailed() { return this.mice.filter(m => m.jailed); }
  allJailed() { return this.cfg.catWinsIfAllJailed && this.mice.length > 0 && this.mice.every(m => m.jailed); }

  // ── Cheese ──
  /**
   * Can a mouse at `p` really reach cheese at `c`? It must stand on (about) the same surface — no grabbing
   * from below or above — and nothing solid may sit between the mouse and the cheese (no grabbing through walls).
   */
  canReach(p, c) {
    if (Math.abs(p.y - (c.y || 0)) > this.cfg.pickupHeightTolerance) return false;
    return this.clearLine(p.x, p.y + 0.35, p.z, c.x, (c.y || 0) + 0.35, c.z);
  }

  /** Segment vs. every collider (slab test). True when nothing blocks the line. */
  clearLine(ax, ay, az, bx, by, bz) {
    if (!this.colliders) return true;
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const minX = Math.min(ax, bx), maxX = Math.max(ax, bx), minY = Math.min(ay, by), maxY = Math.max(ay, by), minZ = Math.min(az, bz), maxZ = Math.max(az, bz);
    for (const b of this.colliders) {
      if (b.max.x < minX || b.min.x > maxX || b.max.y < minY || b.min.y > maxY || b.max.z < minZ || b.min.z > maxZ) continue;
      let t0 = 0.02, t1 = 0.98, ok = true;
      for (const [o, d, lo, hi] of [[ax, dx, b.min.x, b.max.x], [ay, dy, b.min.y, b.max.y], [az, dz, b.min.z, b.max.z]]) {
        if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { ok = false; break; } continue; }
        let ta = (lo - o) / d, tb = (hi - o) / d;
        if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
        if (t0 > t1) { ok = false; break; }
      }
      if (ok) return false;
    }
    return true;
  }

  /** What cheese (if any) could this mouse pick up right now? */
  pickupCandidate(m) {
    if (m.role !== 'mouse' || m.jailed || m.trapped || m.carrying || this.state !== 'playing') return null;
    const p = this.pos(m), r2 = this.cfg.pickupRadius ** 2;
    let best = null, bd = r2;
    for (const s of this.spots) {
      if (!s.ready) continue;
      const d = dist2(p, s);
      if (d < bd && this.canReach(p, s)) { bd = d; best = { kind: 'spot', ref: s }; }
    }
    for (const c of this.dropped.values()) {
      if (c.air > 0) continue;                       // thrown cheese still flying
      const d = dist2(p, c);
      if (d < bd && this.canReach(p, c)) { bd = d; best = { kind: 'dropped', ref: c }; }
    }
    return best;
  }

  /** A ready cheese close by horizontally but out of reach (e.g. up on furniture) — used for a HUD hint. */
  nearbyOutOfReach(m) {
    const p = this.pos(m);
    return this.spots.find(s => s.ready && dist2(p, s) < 2.6 ** 2 && s.y > p.y + 0.6) || null;
  }

  tryPickup(m) {
    const c = this.pickupCandidate(m);
    if (!c) return false;
    if (c.kind === 'spot') {
      c.ref.ready = false;                 // gone for the rest of the match
      m.carrying = this.nextCheeseId++;
      if (c.ref.kind) this.kindOf.set(m.carrying, c.ref.kind);
      this.emit('pickup', { agent: m, spot: c.ref });
    } else {
      this.dropped.delete(c.ref.id);
      m.carrying = c.ref.id;
      this.emit('pickupDropped', { agent: m, cheese: c.ref });
    }
    return true;
  }

  // ── Catching ──
  /** Returns { target, hiding } describing what the cat could catch right now. */
  catchCandidate(cat) {
    if (!cat || cat.catchCooldown > 0 || cat.slip > 0 || this.state !== 'playing') return { target: null };
    const cp = this.pos(cat), f = cat.mover.facing;
    const fx = Math.sin(f), fz = Math.cos(f);
    let best = null, bd = Infinity, hiding = null;
    const R2 = this.cfg.catchRadius ** 2, RT2 = CONFIG.traps.catchRadius ** 2;
    for (const m of this.mice) {
      if (m.jailed || m.invuln > 0) continue;
      const mp = this.pos(m);
      const d = dist2(cp, mp);
      if (d >= bd || Math.abs(mp.y - cp.y) > 1.6) continue;
      if (this.map.safeFromCat && this.map.safeFromCat(mp)) continue;   // inside a counter hole / the tunnels
      // a mouse stuck in glue can't dodge: no facing / cover checks, slightly longer reach
      if (m.trapped) { if (d < RT2) { bd = d; best = m; } continue; }
      if (d > R2) continue;
      const len = Math.sqrt(d) || 1;
      const dot = ((mp.x - cp.x) * fx + (mp.z - cp.z) * fz) / len;
      if (d > 0.8 && dot < Math.cos(this.cfg.catchAngleDeg * Math.PI / 180)) continue; // must be in front
      if (m.mover.isUnderCover()) { hiding = m; continue; } // under sofa / tub etc. = safe
      bd = d; best = m;
    }
    return { target: best, hiding };
  }

  tryCatch(cat) {
    if (!cat || cat.catchCooldown > 0 || cat.slip > 0 || this.state !== 'playing') return null; // still cooling down
    const { target } = this.catchCandidate(cat);
    // success → long capture cooldown (no chain catches); a whiff only has a tiny one
    cat.catchCooldown = target ? this.cfg.catchCooldown : this.cfg.missCooldown;
    this.emit('pounce', { agent: cat, success: !!target });
    if (!target) return null;
    this.jail(target, cat);
    return target;
  }

  jail(m, cat) {
    const q = this.pos(m), p = { x: q.x, y: q.y, z: q.z };   // copy: the teleport below moves the body
    if (m.carrying) {
      const c = { id: m.carrying, x: p.x, y: p.y, z: p.z };
      this.dropped.set(c.id, c);
      m.carrying = null;
      this.emit('drop', { agent: m, cheese: c });
    }
    const used = new Set(this.jailed().map(j => j.jailSlot));
    let slot = 0; while (used.has(slot)) slot++;
    m.jailed = true; m.jailSlot = slot; m.caughtCount++;
    m.rescueHold = false; m.rescueProgress = 0;
    m.trapped = null; m.escapeHold = false; m.stun = 0; m.aiming = false;
    const s = this.jailDef.slots[slot % this.jailDef.slots.length];
    m.mover.teleport(s.x, s.z, Math.PI);
    m.mover.frozen = true;
    this.emit('caught', { agent: m, by: cat, at: { x: p.x, z: p.z } });
    // the last free mouse just went behind bars: the cat wins right now (no time left for a rescue)
    if (this.allJailed()) this.finish('cat', 'allJailed');
  }

  // ── Rescue ──
  canRescue(m) {
    if (m.role !== 'mouse' || m.jailed || this.state !== 'playing' || !this.jailed().length) return false;
    return dist2(this.pos(m), this.jailDef) < this.cfg.rescueRadius ** 2;
  }

  release(m, by) {
    m.jailed = false; m.jailSlot = -1;
    m.mover.frozen = false;
    m.invuln = this.cfg.invulnAfterRescue;
    const out = this.jailDef.exits[Math.floor(Math.random() * this.jailDef.exits.length)];
    m.mover.teleport(out.x, out.z, out.facing);
    if (by) by.rescues++;
    this.emit('rescued', { agent: m, by });
  }

  // ── Glue traps (cat) ──
  canPlaceTrap(cat) {
    if (!cat || cat.role !== 'cat' || cat.traps <= 0 || cat.slip > 0 || this.state !== 'playing') return false;
    const p = this.pos(cat), T = CONFIG.traps;
    if (!cat.mover.body.grounded || p.y > 0.25) return false;                       // floor only
    if (dist2(p, this.jailDef) < 4 ** 2) return false;                                      // not on the jail doorstep
    for (const t of this.traps.values()) if (dist2(p, t) < T.minSpacing ** 2) return false;
    return true;
  }

  placeTrap(cat) {
    if (!this.canPlaceTrap(cat)) return null;
    const p = this.pos(cat);
    const t = { id: this.nextFxId++, x: p.x, z: p.z, by: cat.id };
    this.traps.set(t.id, t);
    cat.traps--;
    this.emit('trapPlaced', { agent: cat, trap: t, left: cat.traps });
    return t;
  }

  /** A mouse got stuck: hold it, consume the trap, and fling any carried cheese away. */
  stick(m, t) {
    this.traps.delete(t.id);
    const p = this.pos(m);
    m.trapped = { id: t.id, x: t.x, z: t.z, hold: 0, t: 0 };
    m.escapeHold = false; m.stun = 0; m.rescueHold = false; m.rescueProgress = 0;
    m.mover.teleport(t.x, t.z, m.mover.facing, 0);
    this.emit('trapped', { agent: m, trap: t, at: { x: t.x, z: t.z } });
    if (m.carrying) this.throwCheese(m, p);
  }

  unstick(m) {
    if (!m.trapped) return;
    m.trapped = null; m.escapeHold = false;
    m.invuln = Math.max(m.invuln, CONFIG.traps.graceAfterEscape);
    this.emit('trapEscaped', { agent: m });
  }

  /** Throw the carried cheese a few units away onto clear, reachable floor (never into furniture or through walls). */
  throwCheese(m, from) {
    const T = CONFIG.traps, id = m.carrying;
    m.carrying = null;
    const spot = this.landingSpot(from.x, from.z, T.throwMin, T.throwMax) || { x: from.x, z: from.z };
    const c = { id, x: spot.x, y: 0, z: spot.z };
    this.dropped.set(c.id, c);
    this.emit('drop', { agent: m, cheese: c, thrown: true, from: { x: from.x, y: from.y + 0.6, z: from.z } });
  }

  landingSpot(x0, z0, dMin, dMax, rand = Math.random) {
    for (let tries = 0; tries < 40; tries++) {
      const shrink = tries < 24 ? 1 : 0.6;                    // fall back to shorter throws in cramped spots
      const a = rand() * Math.PI * 2, d = (dMin + rand() * (dMax - dMin)) * shrink;
      const x = x0 + Math.sin(a) * d, z = z0 + Math.cos(a) * d;
      if (this.floorClear(x, z) && this.clearLine(x0, 0.35, z0, x, 0.35, z)) return { x, z };
    }
    return null;
  }

  /** Open floor a mouse can stand on: inside a room / tunnel, and no furniture occupying it. */
  floorClear(x, z, r = 0.45, y = 0) {
    if (!this.map.roomAt(x, z, y)) return false;
    const J = this.jailDef, fl = this.floorAt(x, z, y);
    if (fl > -0.5 && Math.abs(x - J.x) < J.half + 0.6 && Math.abs(z - J.z) < J.half + 0.6) return false; // not inside the cage
    if (!this.colliders) return true;
    for (const b of this.colliders) {
      if (b.max.y < fl + 0.05 || b.min.y > fl + 0.75) continue;  // ignore floor-level rugs and things high overhead
      const cx = Math.max(b.min.x, Math.min(x, b.max.x)), cz = Math.max(b.min.z, Math.min(z, b.max.z));
      if ((x - cx) ** 2 + (z - cz) ** 2 < r * r) return false;
    }
    for (const t of this.traps.values()) if (dist2({ x, z }, t) < 1.5 ** 2) return false;
    return true;
  }

  // ── Oil (mice) ──
  canPourOil(m) {
    if (!m || m.role !== 'mouse' || m.jailed || m.trapped || m.stun > 0 || m.oil <= 0 || m.oilCd > 0 || this.state !== 'playing') return false;
    return this.pos(m).y < 0.25;                                   // only on the floor
  }

  pourOil(m) {
    if (!this.canPourOil(m)) return null;
    const p = this.pos(m), f = m.mover.facing, O = CONFIG.oil;
    const o = { id: this.nextFxId++, x: p.x - Math.sin(f) * O.behind, z: p.z - Math.cos(f) * O.behind, life: O.lifetime, by: m.id };
    this.oils.set(o.id, o);
    m.oil--; m.oilCd = O.cooldown;
    this.emit('oilPoured', { agent: m, oil: o, left: m.oil });
    return o;
  }

  // ── Cartoon smash (mice running into things) ──
  // ── Throwing cheese (mice) ──
  canThrow(m) {
    return !!m && m.role === 'mouse' && m.carrying != null && !m.jailed && !m.trapped && m.stun <= 0 && m.throwCd <= 0 && this.state === 'playing';
  }

  /** Where a throw from this mouse would go: { from, vel, sim } (also used for the aiming dots). */
  planThrow(m, yaw, power) {
    const p = this.pos(m), T = CONFIG.throw;
    const from = { x: p.x + Math.sin(yaw) * 0.25, y: p.y + T.handHeight, z: p.z + Math.cos(yaw) * 0.25 };
    const vel = throwVelocity(yaw, power);
    return { from, vel, sim: simulateThrow(this.colliders || [], from, vel) };
  }

  /** Throw the carried cheese. Lands where physics puts it — but always somewhere a mouse can get to. */
  tossCheese(m, yaw, power) {
    if (!this.canThrow(m) || !Number.isFinite(yaw) || !Number.isFinite(power)) return null;
    const { from, vel, sim } = this.planThrow(m, yaw, power);
    const land = this.safeLanding(sim, m);
    const id = m.carrying;
    m.carrying = null; m.throwCd = CONFIG.throw.cooldown; m.aiming = false;
    const c = { id, x: land.x, y: land.y, z: land.z, air: sim.t };
    this.dropped.set(id, c);
    this.emit('tossed', { agent: m, cheese: c, from, vel, flight: sim.t, moved: land.moved || false });
    return c;
  }

  /** A landing spot nobody can reach (top of a wardrobe, inside the jail…) becomes the floor beside it. */
  safeLanding(sim, m) {
    const L = sim.land;
    const ly = Math.min(L.y, this.pos(m).y);                  // which level we are on (the canteen has two)
    const fy = (x, z) => this.floorAt(x, z, ly + 0.01);
    if (sim.box) {
      if (this.colliders && reachableTops(this.colliders).has(sim.box)) return L;
      // roll off the edge back toward the thrower
      const p = this.pos(m), b = sim.box;
      let dx = p.x - L.x, dz = p.z - L.z; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
      for (let s = 0.2; s < 8; s += 0.2) {
        const x = L.x + dx * s, z = L.z + dz * s;
        if (x > b.min.x - 0.5 && x < b.max.x + 0.5 && z > b.min.z - 0.5 && z < b.max.z + 0.5) continue;
        if (this.floorClear(x, z, 0.3, ly)) return { x, y: fy(x, z), z, moved: true };
      }
    } else if (this.floorClear(L.x, L.z, 0.3, ly)) return L;
    else {
      for (let rr = 0.4; rr <= 1.6; rr += 0.4) for (let a = 0; a < 6.28; a += 0.8) {
        const x = L.x + Math.sin(a) * rr, z = L.z + Math.cos(a) * rr;
        if (this.floorClear(x, z, 0.3, ly)) return { x, y: fy(x, z), z, moved: true };
      }
    }
    const p = this.pos(m);
    return { x: p.x, y: p.y, z: p.z, moved: true };          // worst case: it drops at the thrower's feet
  }

  bonk(m) {
    if (!m || m.role !== 'mouse' || m.jailed || m.trapped || m.stun > 0 || this.state !== 'playing') return false;
    m.stun = CONFIG.bonk.stunSeconds;
    m.rescueHold = false; m.rescueProgress = 0;
    this.emit('bonk', { agent: m });
    return true;
  }

  // ── Tick ──
  update(dt) {
    if (this.state !== 'playing') return;
    this.timeLeft = Math.max(0, this.timeLeft - dt);

    const cat = this.cat, T = CONFIG.traps;
    for (const c of this.dropped.values()) if (c.air > 0) c.air = Math.max(0, c.air - dt);   // thrown cheese in flight

    for (const a of this.agents) {
      a.catchCooldown = Math.max(0, a.catchCooldown - dt);
      a.throwCd = Math.max(0, (a.throwCd || 0) - dt);
      a.invuln = Math.max(0, a.invuln - dt);
      a.stun = Math.max(0, a.stun - dt);
      a.slip = Math.max(0, a.slip - dt);
      a.oilCd = Math.max(0, a.oilCd - dt);
      if (a.role !== 'mouse' || a.jailed) continue;

      // glue: stepping on a trap (floor level, not while protected)
      if (!a.trapped && a.invuln <= 0) {
        const p = this.pos(a);
        if (p.y < 0.25) for (const t of this.traps.values()) if (dist2(p, t) < T.radius ** 2) { this.stick(a, t); break; }
      }
      // escape: E must be held continuously; letting go resets the progress
      if (a.trapped) {
        const tr = a.trapped;
        tr.t += dt;
        tr.hold = a.escapeHold ? tr.hold + dt : 0;
        if (tr.hold >= T.escapeHoldSeconds || (T.autoReleaseSeconds > 0 && tr.t >= T.autoReleaseSeconds)) this.unstick(a);
        else continue;                                            // stuck: no delivery / rescue this tick
      }

      // delivery: automatic when a carrying mouse reaches its own counter
      if (a.carrying) {
        const c = this.counters[a.index];
        if (dist2(this.pos(a), c) < this.cfg.deliverRadius ** 2 && (c.y == null || Math.abs(this.pos(a).y - c.y) < 1.5)) {
          a.carrying = null;
          a.delivered++;
          this.emit('deliver', { agent: a, count: a.delivered, team: this.teamDelivered() });
        }
      }

      // rescue: hold E near the jail
      if (a.rescueHold && a.stun <= 0 && this.canRescue(a)) {
        a.rescueProgress += dt;
        if (a.rescueProgress >= this.cfg.rescueSeconds) {
          a.rescueProgress = 0;
          const prisoner = this.jailed().sort((x, y) => x.jailSlot - y.jailSlot)[0];
          this.release(prisoner, a);
        }
      } else a.rescueProgress = 0;
    }

    // the cat reaching a glued mouse catches it at once (escape was resolved first, so never both)
    if (cat && cat.catchCooldown <= 0 && cat.slip <= 0) {
      const cp = this.pos(cat);
      const stuck = this.mice.find(m => m.trapped && !m.jailed && dist2(cp, this.pos(m)) < T.catchRadius ** 2 && Math.abs(this.pos(m).y - cp.y) < 1.6);
      if (stuck) { cat.catchCooldown = this.cfg.catchCooldown; this.emit('pounce', { agent: cat, success: true, auto: true }); this.jail(stuck, cat); }
    }

    // oil: the cat stepping in a puddle scrambles for a moment; the puddle is used up
    for (const o of this.oils.values()) {
      o.life -= dt;
      if (o.life <= 0) { this.oils.delete(o.id); this.emit('oilGone', { oil: o }); continue; }
      if (cat && cat.slip <= 0) {
        const cp = this.pos(cat);
        if (cp.y < 0.3 && dist2(cp, o) < (CONFIG.oil.radius + cat.mover.cfg.radius * 0.4) ** 2) {
          this.oils.delete(o.id);
          cat.slip = CONFIG.oil.slipSeconds;
          this.emit('slip', { agent: cat, oil: o });
        }
      }
    }

    for (const a of this.agents) if (a.mover) a.mover.held = this.held(a);

    // stalemate breaker: if every mouse is in jail, one escapes after a while
    if (this.cfg.allJailedEscapeSeconds > 0 && this.mice.length && this.mice.every(m => m.jailed)) {
      this.allJailedT = (this.allJailedT || 0) + dt;
      if (this.allJailedT >= this.cfg.allJailedEscapeSeconds && !this.cfg.catWinsIfAllJailed) {
        this.allJailedT = 0;
        const lucky = this.mice[Math.floor(Math.random() * this.mice.length)];
        this.release(lucky, null);
        this.emit('escaped', { agent: lucky });
      }
    } else this.allJailedT = 0;

    // victory checks
    if (this.teamDone()) this.finish('mice', 'cheese');
    else if (this.allJailed()) this.finish('cat', 'allJailed');
    else if (this.timeLeft <= 0) this.finish('cat', 'time');
  }

  finish(winner, reason = winner === 'mice' ? 'cheese' : 'time') {
    if (this.state === 'over') return;
    this.state = 'over';                       // timer, pickups, catches, rescues, items: all stop here
    this.winner = winner; this.reason = reason;
    for (const m of this.mice) { m.rescueHold = false; m.rescueProgress = 0; m.escapeHold = false; }
    this.emit('gameOver', { winner, reason });
  }
}

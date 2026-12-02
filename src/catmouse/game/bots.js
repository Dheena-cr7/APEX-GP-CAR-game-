import { CONFIG } from '../config.js';

// AI for the local test mode and for filling empty online slots. Bots use the same Mover physics
// and the same Match rules as humans: no teleporting, no special jumping powers.

const d2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
const rand = (a, b) => a + Math.random() * (b - a);
const TIER_COST = { easy: 0, medium: 5, hard: 11 };

class Bot {
  constructor(agent, match, nav, skill) {
    this.a = agent; this.m = match; this.nav = nav; this.skill = skill;
    this.path = null; this.pathI = 0; this.goal = null; this.repathT = 0;
    this.thinkT = rand(0, 0.3);
    this.lastPos = { x: 0, z: 0 }; this.stuckT = 0; this.progressT = 0;
    this.jump = false;
    agent.bot = this;
  }
  get mover() { return this.a.mover; }
  get p() { return this.a.mover.body.pos; }
  get colliders() { return this.mover.world.colliders; }

  /** y (optional) says which level the goal is on — only maps with an underground level care. */
  setGoal(x, z, y) {
    if (!this.goal || (this.goal.x - x) ** 2 + (this.goal.z - z) ** 2 > 1 || (y !== undefined && Math.abs((this.goal.y ?? 0) - y) > 1)) this.repathT = 0;
    this.goal = { x, z, y };
  }

  /** Follows the current floor path; returns desired [mx, mz]. */
  steer(dt) {
    if (!this.goal) return [0, 0];
    this.repathT -= dt;
    if (this.repathT <= 0 || !this.path) {
      this.path = this.nav.findPath(this.p.x, this.p.z, this.goal.x, this.goal.z, this.p.y, this.goal.y);
      this.pathI = 1;
      this.repathT = rand(0.6, 1.0);
    }
    if (!this.path) return [0, 0];
    const arrive = this.a.role === 'cat' ? 0.6 : 0.35;
    while (this.pathI < this.path.length && d2(this.p, this.path[this.pathI]) < arrive * arrive) this.pathI++;
    if (this.pathI >= this.path.length) return [0, 0];
    const t = this.path[this.pathI];
    const dx = t.x - this.p.x, dz = t.z - this.p.z, len = Math.hypot(dx, dz) || 1;
    return [dx / len, dz / len];
  }

  /** Something solid just ahead that is climbable with one jump (top within `reach` above our feet)? */
  blockedAhead(mx, mz, reach) {
    const cfg = this.mover.cfg, p = this.p;
    const ax = p.x + mx * (cfg.radius + 0.35), az = p.z + mz * (cfg.radius + 0.35);
    for (const c of this.colliders) {
      if (c.max.y > p.y + cfg.stepHeight && c.max.y <= p.y + reach && c.min.y < p.y + cfg.height &&
          ax > c.min.x - 0.05 && ax < c.max.x + 0.05 && az > c.min.z - 0.05 && az < c.max.z + 0.05) return true;
    }
    return false;
  }

  /** Height of the highest surface under (x, z) that is not above our feet (0 = floor). */
  groundAt(x, z) {
    const p = this.p, cols = this.colliders; let top = cols.floorAt ? cols.floorAt(x, z, p.y) : 0;
    for (const c of this.colliders) {
      if (c.max.y <= p.y + 0.05 && c.max.y > top && x > c.min.x && x < c.max.x && z > c.min.z && z < c.max.z) top = c.max.y;
    }
    return top;
  }

  /** Bend a floor direction around glue traps lying ahead (bots can see them, just like players). */
  avoidTraps(mx, mz) {
    if (!(mx || mz) || this.p.y > 0.3) return [mx, mz];
    for (const t of this.m.traps.values()) {
      const dx = t.x - this.p.x, dz = t.z - this.p.z, d = Math.hypot(dx, dz);
      if (d > 2.4 || d < 0.01) continue;
      const ahead = (dx * mx + dz * mz) / d;
      if (ahead < 0.2) continue;
      const side = dx * mz - dz * mx > 0 ? 1 : -1;               // step to the side away from the trap
      const k = (2.4 - d) / 2.4 * 1.6;
      let nx = mx - side * mz * k, nz = mz + side * mx * k;
      const l = Math.hypot(nx, nz) || 1; return [nx / l, nz / l];
    }
    return [mx, mz];
  }

  /** Jump over low obstacles (pipes, caps) and wiggle free when stuck. */
  handleObstacles(dt, mx, mz) {
    this.jump = false;
    if ((mx || mz) && this.blockedAhead(mx, mz, 0.75)) this.jump = true;
    const p = this.p;
    this.progressT += dt;
    if (this.progressT > 0.5) {
      const moved = Math.sqrt(d2(p, this.lastPos));
      const wanted = (mx || mz) ? 1 : 0;
      this.stuckT = wanted && moved < 0.25 ? this.stuckT + this.progressT : 0;
      this.lastPos = { x: p.x, z: p.z }; this.progressT = 0;
      if (this.stuckT > 0.5) this.jump = true;
      if (this.stuckT > 1.5) { this.repathT = 0; this.stuckT = 0; this.wiggle = 0.4; this.wiggleDir = rand(0, Math.PI * 2); }
    }
    if (this.wiggle > 0) { this.wiggle -= dt; return [Math.sin(this.wiggleDir), Math.cos(this.wiggleDir)]; }
    return [mx, mz];
  }
}

// ─────────────────────────────────────────────────────────────
//  Mouse bot: fetch cheese (including parkour climbs), deliver via a chosen route, flee, hide, rescue.
// ─────────────────────────────────────────────────────────────
export class MouseBot extends Bot {
  constructor(...args) {
    super(...args);
    this.mode = 'idle'; this.hideT = 0; this.entry = null; this.claim = null;
    this.climb = null;           // { spot, i, t, minY, still, lastP }
    this.spotCooldown = {};      // spot key → time until we try it again (after failed climbs)
    this.clock = 0;
  }

  think() {
    const m = this.m, a = this.a, cat = m.cat, p = this.p;
    a.rescueHold = false;
    if (a.jailed || m.state !== 'playing') { this.mode = 'jail'; this.goal = null; this.climb = null; a.escapeHold = false; return; }
    // stuck in glue: hold E without letting go
    if (a.trapped) { this.mode = 'stuck'; this.goal = null; this.climb = null; this.claim = null; a.escapeHold = true; return; }
    a.escapeHold = false;
    if (a.stun > 0) { this.climb = null; return; }
    const cp = cat ? m.pos(cat) : { x: 999, y: 0, z: 999 };
    const dCat = Math.sqrt(d2(p, cp));
    const covered = this.mover.isUnderCover();
    const inTunnelOrBase = this.m.map.bot.inSafe ? this.m.map.bot.inSafe(p) : (p.z > 26.2 || p.z < -30.2 || p.x < -36.2);
    const catCanReach = p.y - cp.y < 2.2; // high up on furniture = out of the cat's pounce

    // 1) Danger → hide / flee (abandon a climb if the cat can get us)
    const huntingMe = cat?.bot ? cat.bot.target === a : dCat < 9;      // (a human cat: assume it's after us when close)
    if (a.invuln <= 0 && !inTunnelOrBase && (dCat < 6.5 || (huntingMe && dCat < 11)) && catCanReach) {
      this.climb = null;
      if (covered) { this.mode = 'hide'; this.goal = null; this.hideT += 0.25; if (this.hideT < 7) return; }
      else {
        let best = null, bs = -Infinity;
        // run for the NEAREST shelter that doesn't mean running past the cat (long corridors are deadly: the cat is faster)
        const cx = cp.x - p.x, cz = cp.z - p.z, cl = Math.hypot(cx, cz) || 1;
        for (const s of this.m.map.bot.safe) {
          const sx = s.x - p.x, sz = s.z - p.z, sl = Math.hypot(sx, sz) || 1;
          const towardCat = (sx * cx + sz * cz) / (sl * cl);
          const score = Math.sqrt(d2(s, cp)) - sl * 1.6 - (towardCat > 0.3 ? 25 * towardCat : 0);
          if (score > bs) { bs = score; best = s; }
        }
        this.mode = 'flee'; this.setGoal(best.x, best.z, best.y); this.run = true; this.sneak = false;
        // the cat is right behind us: spill the oil
        if (dCat < 4.5 && m.canPourOil(a) && Math.random() < (this.skill.oilChance ?? 0.6)) {
          const f = this.mover.facing, behind = (cp.x - p.x) * Math.sin(f) + (cp.z - p.z) * Math.cos(f) < 0;
          if (behind) m.pourOil(a);
        }
        return;
      }
    } else this.hideT = 0;
    if (this.climb) { this.mode = 'climb'; return; } // the climb routine drives movement
    this.run = dCat < 12 || a.carrying != null;
    const hunted = cat?.bot?.target === a;
    this.sneak = !a.carrying && !hunted && dCat >= 6.5 && dCat < 9.5 && !covered;
    if (this.sneak) this.run = false;

    // 2) Carrying → take a route home (unless the team is one catch from losing: then rescue comes first)
    if (a.carrying && m.jailed().length < m.mice.length - 1) {
      if (this.mode !== 'deliver') { this.entry = this.pickRoute(cp); this.mode = 'deliver'; }
      const counter = m.counters[a.index];
      if (this.entry && d2(p, this.entry) < 1.5) this.entry = null;
      if (this.entry) this.setGoal(this.entry.x, this.entry.z);
      else this.setGoal(counter.x, counter.z - 1.6, counter.y);
      return;
    }

    // 3) Rescue jailed teammates (if done, or if I'm the closest free bot)
    const jailed = m.jailed();
    if (jailed.length) {
      // two of us locked up = one more catch loses the match: whoever is still free goes to the jail, cheese or not
      const urgent = jailed.length >= m.mice.length - 1;
      const free = m.mice.filter(x => !x.jailed && (urgent || !x.carrying) && !x.isHuman);
      const closest = free.sort((x, y) => d2(m.pos(x), this.m.jailDef) - d2(m.pos(y), this.m.jailDef))[0];
      if (closest === a) {
        // don't walk into a cat camping at the jail: wait nearby until it leaves — or until it has just caught
        // someone (then it can't catch for a while: that is the moment to go in)
        const catAtJail = cat && Math.sqrt(d2(cp, this.m.jailDef)) < 8 && cat.catchCooldown < 3 && cat.slip <= 0;
        if (catAtJail && Math.sqrt(d2(p, this.m.jailDef)) > 3) {
          this.mode = 'rescue-wait'; a.rescueHold = false;
          const away = this.m.map.bot.safe.reduce((b, s) => { const sc = Math.sqrt(d2(s, cp)) - Math.sqrt(d2(s, p)) * 0.8; return sc > b.sc ? { s, sc } : b; }, { s: null, sc: -Infinity }).s;
          if (away) this.setGoal(away.x, away.z, away.y);
          return;
        }
        this.mode = 'rescue';
        if (d2(p, this.m.jailDef) < (CONFIG.match.rescueRadius - 0.2) ** 2) { a.rescueHold = true; this.goal = null; }
        else { const ang = Math.PI / 2 + (a.index - 1) * 0.6; this.setGoal(this.m.jailDef.x + Math.cos(ang) * 1.95, this.m.jailDef.z + Math.sin(ang) * 1.95); }
        return;
      }
    }

    // 4) Fetch cheese: pick a spot (cost = walking distance + difficulty + danger), walk to the route start, climb
    {
      if (m.pickupCandidate(a)) { m.tryPickup(a); this.mode = 'deliver'; this.entry = this.pickRoute(cp); return; }
      const claimed = new Set(m.mice.filter(o => o !== a && o.bot?.claim).map(o => o.bot.claim));
      let best = null, bs = Infinity;
      for (const s of m.spots) {
        if (!s.ready || claimed.has(s) || (this.spotCooldown[s.key] || 0) > this.clock) continue;
        const def = this.m.map.spots[s.id], start = def.route[0];
        const catNear = Math.sqrt(d2(start, cp)) < 6 ? 25 : 0;
        const score = Math.sqrt(d2(start, p)) + TIER_COST[def.tier] + catNear;
        if (score < bs) { bs = score; best = s; }
      }
      // dropped cheese on the floor is a free grab
      for (const c of m.dropped.values()) {
        if (c.y > 0.4 || claimed.has(c)) continue;
        const score = Math.sqrt(d2(c, p)) - 3;
        if (score < bs) { bs = score; best = c; }
      }
      this.claim = best;
      if (best) {
        this.mode = 'fetch';
        if (best.key) {
          const start = this.m.map.spots[best.id].route[0];
          if (d2(p, start) < 0.8 ** 2 && p.y < 0.4) { this.climb = { spot: best, route: this.m.map.spots[best.id].route, i: 1, t: 0, minY: 0, still: 0, lastP: { x: p.x, z: p.z } }; this.goal = null; }
          else this.setGoal(start.x, start.z);
        } else this.setGoal(best.x, best.z, best.y);
        return;
      }
    }
    this.mode = 'wait'; this.setGoal(m.counters[a.index].x, m.counters[a.index].z - 1.8, m.counters[a.index].y);
  }

  abortClimb(cooldown) {
    if (this.climb && cooldown) this.spotCooldown[this.climb.spot.key] = this.clock + cooldown;
    this.climb = null; this.claim = null; this.goal = null; this.thinkT = 0;
  }

  /** One step of the parkour routine. Returns [mx, mz, jump]. */
  climbStep(dt) {
    const c = this.climb, r = c.route, p = this.p, b = this.mover.body, cfg = this.mover.cfg;
    c.t += dt;
    if (c.t > 20 || !c.spot.ready) { this.abortClimb(c.spot.ready ? 25 : 0); return [0, 0, false]; }
    // fell off the route?
    if (b.grounded && p.y < c.minY - 0.5) {
      const k = c.spot.key; this.spotFails = this.spotFails || {};
      this.spotFails[k] = (this.spotFails[k] || 0) + 1;
      if (this.spotFails[k] > 2) { this.spotFails[k] = 0; this.abortClimb(30); } else { this.climb = null; this.thinkT = 0; } // walk back to the start and retry
      return [0, 0, false];
    }
    const w = r[c.i];
    const dx = w.x - p.x, dz = w.z - p.z, dist = Math.hypot(dx, dz);
    const last = c.i === r.length - 1;
    if (b.grounded && Math.abs(p.y - w.y) < 0.3 && dist < (last ? 0.9 : 0.45)) {
      c.minY = w.y; c.i++;
      if (c.i >= r.length) { if (this.m.pickupCandidate(this.a)) this.m.tryPickup(this.a); this.climb = null; this.claim = null; this.thinkT = 0; this.entry = this.pickRoute(this.m.cat ? this.m.pos(this.m.cat) : { x: 999, z: 999 }); this.mode = 'deliver'; }
      return [0, 0, false];
    }
    let mx = dist > 0.12 ? dx / dist : 0, mz = dist > 0.12 ? dz / dist : 0;
    let jump = false;
    if (b.grounded) {
      const need = w.y - p.y;
      // the box we want to land on, and how far its nearest edge is
      w.box ||= this.colliders.find(k => Math.abs(k.max.y - w.y) < 0.06 && w.x > k.min.x && w.x < k.max.x && w.z > k.min.z && w.z < k.max.z) || null;
      let edge = dist;
      if (w.box) {
        const ex = Math.max(w.box.min.x - p.x, 0, p.x - w.box.max.x), ez = Math.max(w.box.min.z - p.z, 0, p.z - w.box.max.z);
        edge = Math.hypot(ex, ez);
        // ended up underneath it (tables have room below)? back out first
        if (edge === 0 && need > 0.3) { const cx = (w.box.min.x + w.box.max.x) / 2, cz = (w.box.min.z + w.box.max.z) / 2, ox = p.x - cx, oz = p.z - cz, ol = Math.hypot(ox, oz) || 1; return [ox / ol, oz / ol, false]; }
      }
      if (need > 0.3 && (edge < 0.62 || this.blockedAhead(mx, mz, 1.4))) jump = true;                // up onto the next platform
      else if (need > -0.3 && p.y > 0.3 && dist > 0.6 &&
               this.groundAt(p.x + mx * (cfg.radius + 0.25), p.z + mz * (cfg.radius + 0.25)) < p.y - 0.4) jump = true; // gap hop at an edge
      // stuck against something? hop
      c.still += dt;
      if ((p.x - c.lastP.x) ** 2 + (p.z - c.lastP.z) ** 2 > 0.02) { c.still = 0; c.lastP = { x: p.x, z: p.z }; }
      if (c.still > 0.8) { jump = true; c.still = 0; }
    }
    return [mx, mz, jump];
  }

  pickRoute(catPos) {
    const p = this.p, base = this.m.counters[this.a.index];
    let best = null, bs = Infinity;
    for (const k of Object.keys(this.m.map.bot.routeEntries)) for (const e of this.m.map.bot.routeEntries[k]) {
      const len = Math.sqrt(d2(p, e)) + Math.sqrt(d2(e, base)) * (k === 'C' ? 1.25 : 1);
      const danger = Math.sqrt(d2(e, catPos)) < 9 ? 30 : 0;
      const s = len + danger + rand(0, 10);
      if (s < bs) { bs = s; best = e; }
    }
    return best;
  }

  update(dt) {
    this.clock += dt;
    this.thinkT -= dt;
    if (this.thinkT <= 0) { this.thinkT = 0.25; this.think(); }
    if (this.a.trapped || this.a.stun > 0) { this.mover.move(dt, 0, 0, false, false, false); return; }
    if (this.climb && !this.a.jailed) {
      const [mx, mz, jump] = this.climbStep(dt);
      this.mover.move(dt, mx, mz, false, jump, false);
      return;
    }
    if (this.a.carrying == null && this.mode === 'fetch' && this.m.pickupCandidate(this.a)) this.m.tryPickup(this.a);
    let [mx, mz] = this.a.jailed ? [0, 0] : this.steer(dt);
    [mx, mz] = this.avoidTraps(mx, mz);
    [mx, mz] = this.handleObstacles(dt, mx, mz);
    this.mover.move(dt, mx, mz, this.run, this.jump, this.sneak);
  }
}

// ─────────────────────────────────────────────────────────────
//  Cat bot: hunts visible mice (jumping onto furniture after them), waits under mice that are
//  too high, guards parkour routes and patrols.
// ─────────────────────────────────────────────────────────────
export class CatBot extends Bot {
  constructor(...args) { super(...args); this.target = null; this.mode = 'patrol'; this.lurk = {}; this.clock = 0; this.waitT = 0; this.patrolQ = []; this.step = null; this.nextTrapT = rand(25, 60); }

  // Cat jump reach is ~2.45 (apex 1.95 + step 0.5): a mouse on a table needs a chair/stool hop first.
  // Find one intermediate platform between us and a mouse that is too high to reach directly.
  findStep(tp) {
    const p = this.p, R = 2.3; let best = null, bd = Infinity;
    // the platform the mouse is standing on (measure gaps to its edge, not to the mouse)
    const sup = this.colliders.find(k => Math.abs(k.max.y - tp.y) < 0.15 && tp.x > k.min.x - 0.3 && tp.x < k.max.x + 0.3 && tp.z > k.min.z - 0.3 && tp.z < k.max.z + 0.3);
    const tb = sup || { min: { x: tp.x, z: tp.z }, max: { x: tp.x, z: tp.z } };
    for (const k of this.colliders) {
      const t = k.max.y, w = k.max.x - k.min.x, dpt = k.max.z - k.min.z;
      if (t - p.y < 0.6 || t - p.y > R || tp.y - t < 0.3 || tp.y - t > R || Math.min(w, dpt) < 0.9) continue;
      const ex = Math.max(k.min.x - tb.max.x, 0, tb.min.x - k.max.x), ez = Math.max(k.min.z - tb.max.z, 0, tb.min.z - k.max.z);
      if (Math.hypot(ex, ez) > 1.8) continue;
      const cx = (k.min.x + k.max.x) / 2, cz = (k.min.z + k.max.z) / 2, d = Math.hypot(cx - p.x, cz - p.z);
      // ignore boxes that are capped by another collider (e.g. a cabinet body under its worktop)
      if (this.colliders.some(o => o !== k && o.min.y <= t + 0.05 && o.max.y > t + 0.05 && cx > o.min.x && cx < o.max.x && cz > o.min.z && cz < o.max.z)) continue;
      if (d < bd) { bd = d; best = { box: k, x: cx, z: cz, y: t }; }
    }
    return best;
  }

  think() {
    const m = this.m, p = this.p;
    if (m.state !== 'playing') { this.goal = null; return; }
    // a mouse stuck in glue is always known to the cat: go and collect it (it's caught on contact)
    const stuck = m.mice.find(x => x.trapped && !x.jailed);
    if (stuck && this.a.catchCooldown < 4) {
      const sp = m.pos(stuck), n = this.nav.nearest(sp.x, sp.z, 6);
      if (n) { const c = this.nav.center(n[0], n[1]); this.target = stuck; this.mode = 'chase'; this.run = true; this.setGoal(c.x, c.z); return; }
    }
    let best = null, bs = Infinity, lurkMouse = null;
    for (const mouse of m.mice) {
      if (mouse.jailed || mouse.invuln > 0) continue;
      const mp = m.pos(mouse);
      const d = Math.sqrt(d2(p, mp));
      const sight = (this.skill.catSight + (mouse.carrying ? 6 : 0)) * (mouse.mover.sneaking ? 0.55 : 1);
      if (d > sight || mouse.mover.isUnderCover()) continue;
      if ((this.lurk[mouse.id] || 0) > this.clock) continue;
      const high = mp.y - p.y > 2.2;                         // out of direct pounce range
      if (high && !this.findStep(mp)) { if (d < 12) lurkMouse = mouse; continue; } // nothing to climb: wait underneath
      const rm = this.m.map.roomAt(mp.x, mp.z, mp.y);
      if (mp.y < 0.5 && (!rm || rm.tunnel || rm.id === 'base' || !this.nav.nearest(mp.x, mp.z, 2))) continue; // in a hole / tunnel / base
      const s = d - (mouse.carrying ? 5 : 0);
      if (s < bs) { bs = s; best = mouse; }
    }
    this.target = best;
    if (best) {
      const mp = m.pos(best), v = best.mover.body.vel;
      const n = this.nav.nearest(mp.x + v.x * 0.3, mp.z + v.z * 0.3, 8);
      const c = n ? this.nav.center(n[0], n[1]) : mp;
      this.mode = 'chase'; this.run = true; this.waitT = 0;
      this.setGoal(c.x, c.z);
      this.repathT = Math.min(this.repathT, 0.3);
      return;
    }
    if (lurkMouse) {
      // sit below a mouse that climbed out of reach; give up after a few seconds
      if (this.mode !== 'lurk') { this.mode = 'lurk'; this.lurkUntil = this.clock + rand(4, 7); }
      if (this.clock > this.lurkUntil) { this.lurk[lurkMouse.id] = this.clock + 12; this.mode = 'patrol'; this.goal = null; }
      else { const mp = m.pos(lurkMouse); const n = this.nav.nearest(mp.x, mp.z, 8); if (n) { const c = this.nav.center(n[0], n[1]); this.setGoal(c.x, c.z); } this.run = false; return; }
    }
    // patrol / guard a parkour route start / guard the jail
    this.run = false;
    if (this.mode === 'guard' && this.waitT > 0) {
      this.goal = null;
      // guarding a parkour start or a base entrance is a good moment to leave a glue trap behind
      if (this.clock > this.nextTrapT && m.canPlaceTrap(this.a)) { m.placeTrap(this.a); this.nextTrapT = this.clock + rand(60, 110); this.waitT = 0; }
      return;
    }
    if (!['patrol', 'guard-go'].includes(this.mode) || !this.goal || d2(p, this.goal) < 2.5) {
      if (this.mode === 'guard-go' && this.goal && d2(p, this.goal) < 2.5) { this.mode = 'guard'; this.waitT = rand(2.5, 5); this.goal = null; return; }
      const r = Math.random();
      let t;
      if (m.jailed().length && r < 0.15) t = { x: this.m.jailDef.x + rand(-3, 3), z: this.m.jailDef.z + 5.5 };
      else if (r < 0.5) { const ready = m.spots.filter(s => s.ready); let s = null, sd = Infinity;
        for (let k = 0; k < 3 && ready.length; k++) {             // nearest of three random cheese spots: no cross-house sprints
          const c = ready[Math.floor(rand(0, ready.length))], r0 = this.m.map.spots[c.id].route[0], dd = d2(p, r0);
          if (dd < sd) { sd = dd; s = c; }
        } if (s) { const st = this.m.map.spots[s.id].route[0]; t = { x: st.x + rand(-1.5, 1.5), z: st.z + rand(-1.5, 1.5) }; this.mode = 'guard-go'; } }
      else if (this.m.map.bot.holes && r < 0.68) {          // maps with mouse holes: wait in front of one (nearest of two)
        const H = this.m.map.bot.holes, a = H[Math.floor(rand(0, H.length))], b = H[Math.floor(rand(0, H.length))];
        const h = d2(p, a) < d2(p, b) ? a : b; t = { x: h.x + rand(-1.2, 1.2), z: h.z + rand(-1.2, 1.2) }; this.mode = 'guard-go';
      }
      if (!t) {                                              // walk a shuffled tour so every room (bathroom included) gets checked
        if (!this.patrolQ.length) this.patrolQ = [...this.m.map.bot.patrol].sort(() => Math.random() - 0.5);
        t = this.patrolQ.pop(); this.mode = 'patrol';
      }
      const n = this.nav.nearest(t.x, t.z, 6); const c = n ? this.nav.center(n[0], n[1]) : t;
      this.goal = null; this.setGoal(c.x, c.z);
    }
  }

  update(dt) {
    this.clock += dt;
    if (this.waitT > 0) this.waitT -= dt;
    if (this.a.slip > 0) { this.mover.move(dt, 0, 0, false, false, false); return; } // scrambling on oil
    this.thinkT -= dt;
    if (this.thinkT <= 0) { this.thinkT = this.skill.reaction; this.think(); }
    let [mx, mz] = this.steer(dt);
    let jump = false;
    if (this.target && !this.target.jailed) {
      const tp = this.m.pos(this.target), dx = tp.x - this.p.x, dz = tp.z - this.p.z, d = Math.hypot(dx, dz);
      const above = tp.y - this.p.y, g = this.mover.body.grounded;
      if (above > 2.2) {
        // too high for one jump: hop onto a chair/stool/crate next to it first, then pounce from there
        if (!this.step || this.clock > this.stepT) { this.step = this.findStep(tp); this.stepT = this.clock + 1; }
        const s = this.step;
        if (s) {
          const sx = s.x - this.p.x, sz = s.z - this.p.z, sd = Math.hypot(sx, sz) || 1;
          const ex = Math.max(s.box.min.x - this.p.x, 0, this.p.x - s.box.max.x), ez = Math.max(s.box.min.z - this.p.z, 0, this.p.z - s.box.max.z);
          if (sd < 6) { mx = sx / sd; mz = sz / sd; }
          if (g && Math.hypot(ex, ez) < 1.1) jump = true;
        }
      } else {
        this.step = null;
        // close in directly when near and in plain sight (or when the mouse is up on furniture)
        if ((d < 4 && this.nav.los(this.p.x, this.p.z, tp.x, tp.z)) || (above > 0.4 && d < 3.4)) { mx = dx / d; mz = dz / d; }
        // jump up after a mouse on furniture we can reach
        if (above > 0.4 && d < 2.8 && g) jump = true;
        if (above > 0.4 && this.blockedAhead(mx, mz, 2.3)) jump = true;
      }
      if (d < CONFIG.match.catchRadius + 0.2 && this.m.catchCandidate(this.a).target) {
        if (this.m.tryCatch(this.a)) { this.target = null; this.thinkT = 0.6; }
      }
    }
    [mx, mz] = this.handleObstacles(dt, mx, mz);
    this.mover.move(dt, mx, mz, this.run, jump || (this.jump && this.mode === 'chase'), false);
  }
}

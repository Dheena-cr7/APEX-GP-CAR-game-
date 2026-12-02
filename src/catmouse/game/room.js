// ─────────────────────────────────────────────────────────────
//  CAT VS. MOUSE — an online room: lobby, ready-up, random roles and the authoritative match.
//  Runs the SAME match rules as single player (./match.js): pickups, deliveries, catches, rescues,
//  timer and victory are decided here. Movement is client-driven but sanity-checked (speed, and
//  "the cat can't stand in mouse-only places").
//
//  Transport-agnostic: every player has a `conn` with `send(msgObject)`. It runs
//   • in the HOST PLAYER'S BROWSER / APP for internet rooms (PeerJS, ../net/peerNet.js) — no server needed,
//   • in the optional Node game server (server/index.js) for LAN play.
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { Match } from './match.js';
import { MouseBot, CatBot } from './bots.js';
import { Mover } from '../player/controller.js';
import { MOUSE_TEAM } from '../world/routes.js';

export const TICK = 1 / 30;
export const MAX_PLAYERS = 4;
const r2 = v => Math.round(v * 100) / 100;
const dummyCharacter = () => ({ root: new THREE.Object3D(), update() {}, play() {}, setCarrying() {} });

export function cleanName(n) { return String(n || 'Player').replace(/[^\p{L}\p{N} _\-.]/gu, '').trim().slice(0, 16) || 'Player'; }

/** Random 4-letter room code (no easily confused letters). */
export function makeRoomCode(taken = () => false) {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let c; do { c = Array.from({ length: 4 }, () => A[Math.floor(Math.random() * A.length)]).join(''); } while (taken(c));
  return c;
}

export function serializeEvent(type, d) {
  const o = { t: 'ev', type };
  for (const [k, v] of Object.entries(d)) {
    if (k === 't' || k === 'type') continue;            // never clobber the message kind
    if (v && v.mover) o[k] = v.id;
    else if (k === 'spot') o[k] = { id: v.id, x: v.x, z: v.z };
    else o[k] = v;
  }
  if (d.agent?.mover) { const pos = d.agent.mover.body.pos; o.apos = { x: pos.x, y: pos.y, z: pos.z, f: d.agent.mover.facing }; o.tp = d.agent.tp || 0; }
  return o;
}

export class Room {
  /**
   * @param {string} code
   * @param {{ getLevel: (id: string) => { map, world, navMouse, navCat, counters }, mapIds: string[],
   *           matchSeconds?: number, allowTeleport?: boolean, debug?: boolean, onDestroy?: (room) => void }} opts
   */
  constructor(code, opts) {
    this.code = code;
    this.opts = opts;
    this.players = []; // { id, name, conn, ready, host }
    this.phase = 'lobby';
    this.match = null;
    this.timer = null;
    this.bots = [];
    this.mapId = opts.mapIds.includes('house') ? 'house' : opts.mapIds[0];
  }

  get level() { return this.opts.getLevel(this.mapId); }
  get humans() { return this.players.filter(p => p.conn); }

  send(p, msg) { if (p.conn) p.conn.send(msg); }
  broadcast(msg) { for (const p of this.players) if (p.conn) p.conn.send(msg); }

  roomInfo() {
    return {
      t: 'room', code: this.code, phase: this.phase, map: this.mapId, maps: this.opts.mapIds,
      players: this.players.map(p => ({ id: p.id, name: p.name, ready: p.ready, host: p.host })),
    };
  }
  sync() { for (const p of this.players) this.send(p, { ...this.roomInfo(), you: p.id }); }

  /** Adds a connection as a player. Returns an error message, or null. */
  add(conn, name) {
    if (this.phase !== 'lobby') return 'That match has already started.';
    if (this.players.length >= MAX_PLAYERS) return 'Room is full (4 players).';
    const p = { id: 'p' + Math.random().toString(36).slice(2, 8), name: cleanName(name), conn, ready: false, host: this.players.length === 0 };
    this.players.push(p);
    conn.player = p; conn.room = this;
    this.sync();
    return null;
  }

  remove(p) {
    if (!this.players.includes(p)) return;
    this.players = this.players.filter(x => x !== p);
    if (this.match && this.phase !== 'lobby') {
      // keep the match fair: a leaver's character is taken over by a bot (clearly labelled)
      const a = this.match.agents.find(x => x.id === p.id);
      if (a && a.isHuman) {
        a.isHuman = false; a.name = a.name + ' (bot)';
        this.bots.push(this.makeBot(a));
        this.broadcast({ t: 'ev', type: 'left', agent: a.id, name: a.name });
      }
    }
    if (!this.humans.length) return this.destroy();
    if (!this.players.some(x => x.host)) this.players[0].host = true;
    this.sync();
  }

  /** In-room messages from a player (lobby + match). */
  handle(p, msg) {
    switch (msg && msg.t) {
      case 'ready': this.setReady(p, msg.v); break;
      case 'startBots': this.startWithBots(p); break;
      case 'map': if (p.host && this.phase === 'lobby' && this.opts.mapIds.includes(msg.id)) { this.mapId = msg.id; this.sync(); } break;
      case 'state': this.onState(p, msg); break;
      case 'pickup': case 'catch': case 'rescue': case 'escape': case 'trap': case 'oil': case 'bonk': case 'throw': this.onAction(p, msg); break;
      case 'leave': { const conn = p.conn; this.remove(p); if (conn) { conn.room = conn.player = null; conn.send({ t: 'left' }); } break; }
    }
  }

  setReady(p, v) {
    if (this.phase !== 'lobby') return;
    p.ready = !!v;
    this.sync();
    if (this.players.length === MAX_PLAYERS && this.players.every(x => x.ready)) this.start(false);
  }

  /** Host can start early: empty slots become bots (labelled as bots on every client). */
  startWithBots(p) {
    if (this.phase !== 'lobby' || !p.host) return;
    if (!this.players.every(x => x.ready)) return this.send(p, { t: 'err', msg: 'Everyone in the room must be ready first.' });
    this.start(true);
  }

  makeBot(a) {
    const skill = CONFIG.bots.normal;
    a.mover.speedScale = a.role === 'cat' ? skill.cat : skill.mouse;
    return a.role === 'mouse' ? new MouseBot(a, this.match, this.level.navMouse, skill) : new CatBot(a, this.match, this.level.navCat, skill);
  }

  start(fillWithBots) {
    const humans = [...this.players].sort(() => Math.random() - 0.5);
    const slots = humans.map(h => ({ id: h.id, name: h.name, isBot: false }));
    if (fillWithBots) {
      const botNames = ['Bot Biscuit', 'Bot Crumb', 'Bot Pepper', 'Bot Mochi'];
      while (slots.length < MAX_PLAYERS) slots.push({ id: 'b' + slots.length, name: botNames[slots.length], isBot: true });
    }
    // random role assignment: one cat, the rest mice
    const shuffled = slots.sort(() => Math.random() - 0.5);
    const catSlot = shuffled[0];
    const L = this.level;
    const agents = [];
    let mi = 0;
    for (const s of shuffled) {
      const role = s === catSlot ? 'cat' : 'mouse';
      const mover = new Mover(L.world);
      const index = role === 'mouse' ? mi++ : -1;
      mover.setCharacter(dummyCharacter(), role, role === 'cat' ? L.map.spawns.cat : L.map.spawns.mice[index]);
      agents.push({
        id: s.id, role, index, mover, isHuman: !s.isBot, name: s.name,
        color: role === 'cat' ? '#e8873a' : MOUSE_TEAM[index].color,
      });
    }
    const duration = this.opts.matchSeconds || CONFIG.match.durationSeconds;
    this.match = new Match({ agents, spots: L.map.spots, counters: L.counters, duration, colliders: L.world.colliders, map: L.map });
    this.bots = this.match.agents.filter(a => !a.isHuman).map(a => this.makeBot(a));
    for (const a of this.match.agents) a.lastStateAt = Date.now();
    this.match.on((type, d) => {
      // teleports (jail / release) bump a counter; the client echoes it so stale position updates are ignored
      if (type === 'caught' || type === 'rescued' || type === 'escaped' || type === 'trapped') d.agent.tp = (d.agent.tp || 0) + 1;
      if (this.opts.debug && type !== 'pounce') console.log('ev', type, d.agent?.name || '');
      this.broadcast(serializeEvent(type, d));
    });

    this.phase = 'countdown';
    this.countdown = CONFIG.match.countdownSeconds;
    this.sync();
    this.broadcast({
      t: 'start', duration, countdown: this.countdown, map: this.mapId,
      roster: this.match.agents.map(a => ({ id: a.id, name: a.name, role: a.role, index: a.index, color: a.color, isBot: !a.isHuman })),
    });
    this.tickN = 0;
    clearInterval(this.timer);
    this.lastTick = Date.now();
    this.timer = setInterval(() => this.pump(), TICK * 1000);
  }

  /** Runs as many fixed ticks as real time asks for (a throttled timer in a background tab still keeps time). */
  pump() {
    const now = Date.now();
    let steps = Math.min(30, Math.floor((now - this.lastTick) / (TICK * 1000)));
    if (steps <= 0) return;
    this.lastTick += steps * TICK * 1000;
    if (now - this.lastTick > 1000) this.lastTick = now;
    while (steps-- > 0 && this.match) this.tick();
  }

  tick() {
    const m = this.match;
    this.tickN++;
    if (this.phase === 'countdown') {
      this.countdown -= TICK;
      if (this.countdown <= 0) { this.phase = 'playing'; this.sync(); }
    } else if (this.phase === 'playing') {
      for (const b of this.bots) b.update(TICK);
      m.update(TICK);
      if (m.state === 'over') {
        this.phase = 'over';
        this.sync();
        setTimeout(() => this.backToLobby(), 8000);
      }
    }
    if (this.tickN % 2 === 0) this.broadcast(this.snapshot());
  }

  snapshot() {
    const m = this.match;
    return {
      t: 'snap', phase: this.phase, cd: r2(Math.max(0, this.countdown)), time: r2(m.timeLeft),
      spots: m.spots.map(s => (s.ready ? 1 : 0)),
      dropped: [...m.dropped.values()].map(c => { const k = m.kindOf.get(c.id), t = [c.id, r2(c.x), r2(c.y), r2(c.z), r2(c.air || 0)]; if (k) t.push(k); return t; }),
      traps: [...m.traps.values()].map(t => [t.id, r2(t.x), r2(t.z)]),
      oils: [...m.oils.values()].map(o => [o.id, r2(o.x), r2(o.z)]),
      a: m.agents.map(a => {
        const b = a.mover.body;
        return [a.id, r2(b.pos.x), r2(b.pos.y), r2(b.pos.z), r2(a.mover.facing), r2(b.vel.x), r2(b.vel.z), b.grounded ? 1 : 0,
          a.carrying, a.delivered, a.jailed ? 1 : 0, r2(a.invuln), r2(a.rescueProgress), r2(a.catchCooldown), a.caughtCount, a.rescues, a.mover.sneaking ? 1 : 0,
          r2(a.stun), r2(a.slip), a.trapped ? r2(a.trapped.hold) : -1, a.traps, a.oil, r2(a.oilCd), a.aiming ? 1 : 0];
      }),
    };
  }

  backToLobby() {
    if (!this.match) return;
    clearInterval(this.timer);
    this.match = null; this.bots = [];
    this.phase = 'lobby';
    for (const p of this.players) p.ready = false;
    if (this.players.length) this.sync();
  }

  destroy() {
    clearInterval(this.timer);
    this.match = null; this.bots = [];
    this.destroyed = true;
    this.opts.onDestroy?.(this);
  }

  // ── messages from a player during a match ──
  agentOf(p) { return this.match?.agents.find(a => a.id === p.id && a.isHuman); }

  onState(p, msg) {
    const a = this.agentOf(p);
    if (!a || a.jailed || this.phase === 'over') return;
    if ((msg.tp || 0) !== (a.tp || 0)) return; // sent before the client applied our last teleport
    if (a.trapped) {                            // stuck in glue: the room holds the position
      if (Math.hypot(+msg.x - a.trapped.x, +msg.z - a.trapped.z) > 0.4) this.correct(p, a);
      a.lastStateAt = Date.now();
      return;
    }
    const now = Date.now(), b = a.mover.body;
    const dt = Math.min(1, (now - a.lastStateAt) / 1000);
    a.lastStateAt = now;
    const x = +msg.x, y = +msg.y, z = +msg.z;
    if (![x, y, z].every(Number.isFinite) || y < -6 || y > 12) return this.correct(p, a);
    if (this.phase === 'countdown') return; // stay on the spawn until GO
    const moved = Math.hypot(x - b.pos.x, z - b.pos.z);
    const allowed = a.mover.cfg.runSpeed * 1.35 * dt + 1.2;
    if (!this.opts.allowTeleport && moved > allowed) return this.correct(p, a);
    // the cat can never stand in mouse-only floor space (holes, tunnels, base)
    if (a.role === 'cat' && (y < -0.5 || (y < 0.5 && !this.level.navCat.nearest(x, z, 2)) || this.level.map.safeFromCat?.({ x, y, z }))) return this.correct(p, a);
    b.pos.set(x, y, z);
    b.vel.set(+msg.vx || 0, 0, +msg.vz || 0);
    b.grounded = !!msg.g;
    a.mover.facing = +msg.f || 0;
    a.mover.sneaking = !!msg.sn;
    a.aiming = !!msg.aim && a.carrying != null;   // winding up a throw (others see the pose)
  }

  correct(p, a) {
    const b = a.mover.body;
    a.tp = (a.tp || 0) + 1;
    this.send(p, { t: 'correct', x: b.pos.x, y: b.pos.y, z: b.pos.z, tp: a.tp });
  }

  onAction(p, msg) {
    const a = this.agentOf(p), m = this.match;
    if (!a || this.phase !== 'playing') return;
    if (msg.t === 'pickup' && a.role === 'mouse') m.tryPickup(a);
    if (msg.t === 'catch' && a.role === 'cat' && a.catchCooldown <= 0) m.tryCatch(a);
    if (msg.t === 'rescue' && a.role === 'mouse') a.rescueHold = !!msg.hold;
    if (msg.t === 'escape' && a.role === 'mouse') a.escapeHold = !!msg.hold;
    if (msg.t === 'trap' && a.role === 'cat') m.placeTrap(a);
    if (msg.t === 'oil' && a.role === 'mouse') m.pourOil(a);
    if (msg.t === 'bonk' && a.role === 'mouse') m.bonk(a);
    if (msg.t === 'throw' && a.role === 'mouse') m.tossCheese(a, +msg.yaw, Math.max(0, Math.min(1, +msg.power)));
  }
}

// ─────────────────────────────────────────────────────────────
//  Internet rooms with NO game server (the same design as APEX GP):
//   • The player who presses Create Room becomes the HOST: their browser / app runs the room and the
//     authoritative match (../game/room.js), exactly what the Node server does for LAN play.
//   • Friends connect straight to the host over WebRTC data channels. The free public PeerJS
//     broker only introduces them (room code → host), see ./peerTransport.js.
//   • Same message API as the WebSocket client (./netClient.js): send({ t, … }) and handlers[t](msg),
//     so the rest of the game doesn't care which one is in use.
// ─────────────────────────────────────────────────────────────
import { Room, makeRoomCode } from '../game/room.js';
import { PeerTransport, LocalTransport } from './peerTransport.js';

export class PeerNet {
  /** @param {{ getLevel: (id: string) => object, mapIds: string[], local?: boolean }} opts
   *  local = same-browser rooms over BroadcastChannel (tests, two tabs on one computer). */
  constructor(opts) {
    this.opts = opts;
    this.handlers = {};
    this.t = null;          // transport (host or client side)
    this.room = null;       // host only: the room we run
    this.hostConn = null;   // host only: our own player's connection into the room
    this.peers = new Map(); // host only: peerId → connection
    this.busy = false;
  }

  emit(type, msg) { const h = this.handlers[type]; if (h) h(msg); }
  status(msg, err = false) { this.emit('status', { msg, err }); }
  get connected() { return !!(this.room || this.t); }
  get isHost() { return !!this.room; }
  transport() { return this.opts.local ? new LocalTransport() : new PeerTransport(); }

  send(msg) {
    if (!msg) return;
    if (msg.t === 'create') return this.create(msg.name);
    if (msg.t === 'join') return this.join(msg.code, msg.name);
    if (this.room) {                                   // host: straight into our own room
      if (msg.t === 'leave') return this.closeHost(true);
      if (this.hostConn && this.hostConn.player) this.room.handle(this.hostConn.player, msg);
    } else if (this.t) {                               // client: to the host
      if (msg.t === 'leave') { this.t.broadcast(msg); this.closeClient(); this.emit('left', { t: 'left' }); return; }
      this.t.broadcast(msg);
    }
  }

  close() { if (this.room) this.closeHost(false); else this.closeClient(); }

  // ── host ──
  async create(name) {
    if (this.busy || this.connected) return;
    this.busy = true;
    this.status('Creating a room…');
    let t = null;
    try {
      let code = '';
      for (let i = 0; i < 4 && !t; i++) {               // a code another room already uses → pick another
        code = makeRoomCode();
        const tr = this.transport();
        try { await tr.host(code); t = tr; } catch (e) { tr.close(); if (!/in use/i.test(e.message)) throw e; }
      }
      if (!t) throw new Error('Could not create a room. Please try again.');
      this.t = t;
      this.room = new Room(code, { getLevel: this.opts.getLevel, mapIds: this.opts.mapIds, allowTeleport: !!this.opts.allowTeleport });
      this.hostConn = { send: m => this.deliver(m) };
      t.onMessage((peerId, data) => this.fromPeer(peerId, data));
      t.onLeave(peerId => {
        const c = this.peers.get(peerId);
        this.peers.delete(peerId);
        if (c && c.room) c.room.remove(c.player);
      });
      t.onError(e => this.status(e.message, true));
      this.room.add(this.hostConn, name);
    } catch (e) {
      this.status(e.message || String(e), true);
      this.closeHost(false);
    } finally { this.busy = false; }
  }

  /** room → our own client: a copy, delivered asynchronously like a network message */
  deliver(m) {
    const copy = JSON.parse(JSON.stringify(m));
    queueMicrotask(() => this.emit(copy.t, copy));
  }

  fromPeer(peerId, data) {
    if (!this.room || !data || typeof data !== 'object') return;
    let c = this.peers.get(peerId);
    if (!c) { c = { peerId, send: m => { if (this.t) this.t.send(peerId, m); } }; this.peers.set(peerId, c); }
    if (data.t === 'join') {
      if (c.room) return;
      const err = this.room.add(c, data.name);
      if (err) c.send({ t: 'err', msg: err });
      return;
    }
    if (c.room) c.room.handle(c.player, data);
  }

  closeHost(emitLeft) {
    const r = this.room, t = this.t;
    this.room = null; this.t = null; this.hostConn = null;
    this.peers.clear();
    if (r) r.destroy();
    if (t) t.close();                                  // every friend sees "the host closed the room"
    if (emitLeft) this.emit('left', { t: 'left' });
  }

  // ── client ──
  async join(code, name) {
    if (this.busy || this.connected) return;
    this.busy = true;
    code = String(code || '').toUpperCase().trim();
    this.status(`Connecting to room ${code}…`);
    const t = this.transport();
    try {
      t.onMessage((_, data) => { if (data && data.t) this.emit(data.t, data); });
      t.onLeave(() => {
        if (this.t !== t) return;
        this.t = null; t.close();
        this.emit('close', { reason: 'The host left, so the room closed.' });
      });
      await t.join(code);
      this.t = t;
      t.broadcast({ t: 'join', name });
    } catch (e) {
      t.close();
      this.status(e.message || String(e), true);
    } finally { this.busy = false; }
  }

  closeClient() { const t = this.t; this.t = null; if (t) t.close(); }
}

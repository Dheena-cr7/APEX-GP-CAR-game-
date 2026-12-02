import { ROOMS, WALLS, ROUTES, BASE_ENTRANCES, TIER_COLORS } from '../world/layout.js';
import { HOUSE_MAP } from '../maps/house.js';

// HUD: room name banner + minimap. Gameplay HUD (timer, scores) arrives in later stages.

const HOUSE_BOUNDS = { minX: -40, maxX: 37.5, minZ: -34, maxZ: 35.5 };
let BOUNDS = HOUSE_BOUNDS;

export class Hud {
  constructor() {
    this.roomEl = document.getElementById('roomName');
    this.roleEl = document.getElementById('roleBadge');
    this.canvas = document.getElementById('minimap');
    this.ctx = this.canvas.getContext('2d');
    this.currentRoom = null;
    this.size = this.canvas.width;
    this.setMap(HOUSE_MAP);
  }

  /** Each map draws its own minimap background (the house drawing below is unchanged). */
  setMap(map) {
    this.map = map;
    BOUNDS = map.minimapBounds || HOUSE_BOUNDS;
    this.scale = this.size / Math.max(BOUNDS.maxX - BOUNDS.minX, BOUNDS.maxZ - BOUNDS.minZ);
    this.staticLayer = map.drawMinimap ? map.drawMinimap(this) : this.drawStatic();
    this.currentRoom = null;
  }

  px(x) { return (x - BOUNDS.minX) * this.scale; }
  pz(z) { return (z - BOUNDS.minZ) * this.scale; }

  drawStatic() {
    const c = document.createElement('canvas'); c.width = c.height = this.size;
    const g = c.getContext('2d');
    for (const r of ROOMS) {
      g.fillStyle = r.color; g.globalAlpha = r.tunnel ? 0.75 : 0.9;
      g.fillRect(this.px(r.minX), this.pz(r.minZ), (r.maxX - r.minX) * this.scale, (r.maxZ - r.minZ) * this.scale);
    }
    g.globalAlpha = 1;
    // walls (skip the openings)
    g.strokeStyle = '#4a2f1a'; g.lineWidth = 2.2; g.lineCap = 'round';
    for (const w of WALLS) {
      const segs = []; let cur = w.from;
      for (const o of [...w.openings].sort((a, b) => a.at - b.at)) {
        const half = o.type === 'door' ? 2 : 0.65;
        segs.push([cur, o.at - half]); cur = o.at + half;
      }
      segs.push([cur, w.to]);
      for (const [a, b2] of segs) {
        g.beginPath();
        if (w.axis === 'x') { g.moveTo(this.px(a), this.pz(w.at)); g.lineTo(this.px(b2), this.pz(w.at)); }
        else { g.moveTo(this.px(w.at), this.pz(a)); g.lineTo(this.px(w.at), this.pz(b2)); }
        g.stroke();
      }
    }
    // routes
    g.setLineDash([5, 4]); g.lineWidth = 2.5;
    for (const k of Object.keys(ROUTES)) {
      const r = ROUTES[k];
      g.strokeStyle = r.color; g.beginPath();
      r.path.forEach(([x, z], i) => (i ? g.lineTo(this.px(x), this.pz(z)) : g.moveTo(this.px(x), this.pz(z))));
      g.stroke();
    }
    g.setLineDash([]);
    for (const e of BASE_ENTRANCES) {
      g.fillStyle = e.color; g.beginPath(); g.arc(this.px(e.x), this.pz(e.z), 5, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.font = 'bold 8px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(e.label, this.px(e.x), this.pz(e.z) + 0.5);
    }
    return c;
  }

  /** cheese is drawn live: collected pieces disappear from the map (nothing respawns) */
  cheeseMark(g, x, z, color) {
    g.fillStyle = color; g.strokeStyle = '#5a3a1a'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(this.px(x), this.pz(z) - 3.5); g.lineTo(this.px(x) + 3.5, this.pz(z) + 3); g.lineTo(this.px(x) - 3.5, this.pz(z) + 3); g.closePath(); g.fill(); g.stroke();
  }

  setRole(text) { this.roleEl.innerHTML = text; }

  /** extras: { cheese: [{x,z,tier}], dropped: [{x,z}], traps: [{x,z}], oils: [{x,z}] } — omitted = show every spot (explore) */
  update(player, others = [], extras = null) {
    const g = this.ctx;
    g.clearRect(0, 0, this.size, this.size);
    g.drawImage(this.staticLayer, 0, 0);
    if (this.map.drawMinimapLive) this.map.drawMinimapLive(this, g, player);
    const cheese = extras ? extras.cheese : this.map.spots;
    for (const s of cheese) this.cheeseMark(g, s.x, s.z, TIER_COLORS[s.tier] || '#ffd84a');
    for (const d of extras?.dropped || []) this.cheeseMark(g, d.x, d.z, '#fff2a8');
    for (const t of extras?.traps || []) { g.fillStyle = '#d79a1c'; g.strokeStyle = '#5a3a1a'; g.lineWidth = 1.2; g.fillRect(this.px(t.x) - 3, this.pz(t.z) - 3, 6, 6); g.strokeRect(this.px(t.x) - 3, this.pz(t.z) - 3, 6, 6); }
    for (const o of extras?.oils || []) { g.fillStyle = 'rgba(90,55,10,0.85)'; g.beginPath(); g.arc(this.px(o.x), this.pz(o.z), 3.5, 0, 7); g.fill(); }
    for (const o of others) {
      g.fillStyle = o.color; g.strokeStyle = o.alert ? '#ffd84a' : '#fff'; g.lineWidth = o.alert ? 3 : 1.5;
      g.beginPath(); g.arc(this.px(o.x), this.pz(o.z), o.big ? 4.5 : o.alert ? 4.5 : 3, 0, 7); g.fill(); g.stroke();
    }
    // player arrow
    const x = this.px(player.x), z = this.pz(player.z);
    g.save(); g.translate(x, z); g.rotate(-player.facing + Math.PI);
    g.fillStyle = '#ffffff'; g.strokeStyle = '#2b1a0e'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(0, -7); g.lineTo(5, 5); g.lineTo(0, 2.5); g.lineTo(-5, 5); g.closePath(); g.fill(); g.stroke();
    g.restore();

    const room = this.map.roomAt(player.x, player.z, player.y ?? 0);
    const name = room ? room.name : '';
    if (name !== this.currentRoom) {
      this.currentRoom = name;
      this.roomEl.textContent = name;
      this.roomEl.classList.remove('show'); void this.roomEl.offsetWidth; this.roomEl.classList.add('show');
    }
  }
}

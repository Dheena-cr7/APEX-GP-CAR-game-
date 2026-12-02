import * as L from './layout.js';
// Minimap for the College Canteen (browser only): the hall, the four shops, tables, the balcony,
// and — drawn underneath as brown passages — the tunnel network, the basement and the mouse holes.

const R = (hud, g, r, fill, alpha = 1) => {
  g.globalAlpha = alpha; g.fillStyle = fill;
  g.fillRect(hud.px(r.minX), hud.pz(r.minZ), (r.maxX - r.minX) * hud.scale, (r.maxZ - r.minZ) * hud.scale);
  g.globalAlpha = 1;
};

export function drawCanteenMinimap(hud) {
  const c = document.createElement('canvas'); c.width = c.height = hud.size;
  const g = c.getContext('2d');
  // the hall floor
  R(hud, g, L.HALL, '#f1e2c6');
  // tunnels + basement (shown faintly: they are underground)
  for (const t of L.TUNNELS) R(hud, g, t, '#8a5a32', 0.55);
  R(hud, g, L.BASEMENT, '#ffd24a', 0.85);
  // shops
  for (const s of L.SHOPS) {
    const r = L.frameRect(s.side, s.c, s.front, -9, 9, 0, L.SHOP.depth);
    R(hud, g, r, s.color, 0.85);
    const ct = L.frameRect(s.side, s.c, s.front, -7.8, 7.8, 0, 1.6);
    R(hud, g, ct, '#ffffff', 0.55);
  }
  // furniture
  for (const t of L.TABLES) R(hud, g, { minX: t.x - 2.2, maxX: t.x + 2.2, minZ: t.z - 1.5, maxZ: t.z + 1.5 }, '#c9a06a');
  const LT = L.LONG_TABLE;
  R(hud, g, { minX: LT.x - LT.len / 2, maxX: LT.x + LT.len / 2, minZ: LT.z - LT.d / 2, maxZ: LT.z + LT.d / 2 }, '#a8703e');
  for (const p of L.PILLARS) R(hud, g, { minX: p.x - 1.1, maxX: p.x + 1.1, minZ: p.z - 1.1, maxZ: p.z + 1.1 }, '#7a5a3a');
  R(hud, g, L.BALCONY, '#b98552', 0.45);
  R(hud, g, { minX: L.STAIRS.minX, maxX: L.STAIRS.maxX, minZ: L.STAIRS.z0, maxZ: L.STAIRS.z1 }, '#d9c7a6');
  // outer wall
  g.strokeStyle = '#4a2f1a'; g.lineWidth = 2.4;
  g.strokeRect(hud.px(L.HALL.minX), hud.pz(L.HALL.minZ), (L.HALL.maxX - L.HALL.minX) * hud.scale, (L.HALL.maxZ - L.HALL.minZ) * hud.scale);
  // jail
  g.strokeStyle = '#c9a15a'; g.lineWidth = 2; g.beginPath(); g.arc(hud.px(L.JAIL.x), hud.pz(L.JAIL.z), 1.4 * hud.scale, 0, 7); g.stroke();
  // mouse holes
  for (const r of L.RAMPS) {
    g.fillStyle = '#5a3a22'; g.strokeStyle = '#fff'; g.lineWidth = 1.2;
    g.beginPath(); g.arc(hud.px(r.hole.x), hud.pz(r.hole.z), 3.4, 0, 7); g.fill(); g.stroke();
  }
  return c;
}

/** Underground: brighten the tunnels so the way home is easy to read. */
export function drawCanteenMinimapLive(hud, g, player) {
  if (!(player.y < -0.6 || L.inShaft(player.x, player.z))) return;
  g.globalAlpha = 0.55; g.fillStyle = '#2b1a0e'; g.fillRect(0, 0, hud.size, hud.size); g.globalAlpha = 1;
  for (const t of [...L.TUNNELS, ...L.RAMPS.map(r => r.shaft)]) R(hud, g, t, '#d9a066');
  R(hud, g, L.BASEMENT, '#ffd24a');
  g.fillStyle = '#5a3a1a'; g.font = 'bold 9px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('BASE', hud.px((L.BASEMENT.minX + L.BASEMENT.maxX) / 2), hud.pz((L.BASEMENT.minZ + L.BASEMENT.maxZ) / 2));
}

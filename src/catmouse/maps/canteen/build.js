import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { World, box, cyl, sphere } from '../../world/builder.js';
import { mat, texMat, tiles, stripes, woodPlanks } from '../../world/materials.js';
import { table, chair, stool, crate, plant, trailMark, WOOD } from '../../world/props.js';
import { buildJail, MOUSE_TEAM } from '../../world/routes.js';
import { TIER_COLORS } from '../../world/layout.js';
import { foodSpot, foodMesh } from './food.js';
import * as L from './layout.js';

// ─────────────────────────────────────────────────────────────
//  COLLEGE CANTEEN — 3D level. Everything is built from simple shapes (no downloaded assets).
//  Gameplay data (positions, spots, tunnels) lives in ./layout.js; this file only turns it into
//  meshes + colliders. Returns a World like the House: { colliders (+ floorAt), cameraBlockers,
//  deliveryCounters, jailRing, spotMeshes, keepSeparate, ceilAt, animate }.
// ─────────────────────────────────────────────────────────────

const { HALL, UNDER_Y } = L;

function canvasTex(w, h, draw, rx = 1, ry = 1) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4;
  return t;
}
const brickTex = (base, mortar, rx, ry) => canvasTex(256, 256, (g, s) => {
  g.fillStyle = mortar; g.fillRect(0, 0, s, s);
  const bh = s / 8, bw = s / 4;
  for (let r = 0; r < 8; r++) for (let c = -1; c < 5; c++) {
    const x = c * bw + (r % 2) * bw / 2, y = r * bh;
    g.fillStyle = new THREE.Color(base).offsetHSL(0, 0, ((r * 7 + c * 13) % 9 - 4) * 0.012).getStyle();
    g.fillRect(x + 3, y + 3, bw - 6, bh - 6);
  }
}, rx, ry);
const plaster = (c1, c2) => canvasTex(256, 256, (g, s) => {
  g.fillStyle = c1; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 900; i++) { g.fillStyle = Math.random() < 0.5 ? c2 : 'rgba(255,255,255,0.08)'; g.fillRect(Math.random() * s, Math.random() * s, 2, 2); }
}, 8, 2);

/** Sign board with text fitted to the board (any length). Returns a plane mesh facing +z. */
function sign(text, w, h, { bg = '#fff6e0', fg = '#5a3a1a', border = '#5a3a1a', weight = 'bold' } = {}) {
  const cw = Math.min(2048, Math.max(256, Math.round(w * 160))), ch = Math.max(32, Math.round(cw * h / w));
  const c = document.createElement('canvas'); c.width = cw; c.height = ch;
  const g = c.getContext('2d');
  const pad = Math.max(4, ch * 0.08), rr = Math.min(ch * 0.35, 40);
  g.fillStyle = bg; g.beginPath(); g.roundRect(pad / 2, pad / 2, cw - pad, ch - pad, rr); g.fill();
  g.lineWidth = Math.max(3, ch * 0.07); g.strokeStyle = border; g.stroke();
  let fs = Math.round(ch * 0.62);
  const font = () => `${weight} ${fs}px "Trebuchet MS", sans-serif`;
  g.font = font();
  while (fs > 8 && (g.measureText?.(text)?.width ?? 0) > cw - pad * 4) { fs -= 2; g.font = font(); }
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, cw / 2, ch / 2 + fs * 0.05);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.85, transparent: true }));
}

/** World-axis box from a rect {minX,maxX,minZ,maxZ} between heights y0..y1. */
function rbox(g, world, r, y0, y1, material, opts = {}) {
  const w = r.maxX - r.minX, d = r.maxZ - r.minZ, h = y1 - y0;
  if (w <= 0.001 || d <= 0.001 || h <= 0.001) return null;
  const m = box(g, w, h, d, material, (r.minX + r.maxX) / 2, y0, (r.minZ + r.maxZ) / 2, { round: opts.round ?? 0, shadow: opts.shadow ?? true, collide: opts.collide === false ? null : world, tag: opts.tag || '' });
  if (opts.cam) world._blockBoxes.push([r.minX, y0, r.minZ, r.maxX, y1, r.maxZ]);
  return m;
}
const rect = (minX, maxX, minZ, maxZ) => ({ minX, maxX, minZ, maxZ });

/** Flat floor (y = 0) covering `area` minus the `holes` rects; one texture repeat per `tile` units. */
function floorGeo(area, holes, tile) {
  let parts = [area];
  for (const h of holes) {
    const next = [];
    for (const r of parts) {
      if (h.maxX <= r.minX || h.minX >= r.maxX || h.maxZ <= r.minZ || h.minZ >= r.maxZ) { next.push(r); continue; }
      if (h.minZ > r.minZ) next.push(rect(r.minX, r.maxX, r.minZ, h.minZ));
      if (h.maxZ < r.maxZ) next.push(rect(r.minX, r.maxX, h.maxZ, r.maxZ));
      const z0 = Math.max(r.minZ, h.minZ), z1 = Math.min(r.maxZ, h.maxZ);
      if (h.minX > r.minX) next.push(rect(r.minX, h.minX, z0, z1));
      if (h.maxX < r.maxX) next.push(rect(h.maxX, r.maxX, z0, z1));
    }
    parts = next;
  }
  const pos = [], uv = [], nor = [];
  for (const r of parts) {
    const q = [[r.minX, r.maxZ], [r.maxX, r.maxZ], [r.maxX, r.minZ], [r.minX, r.maxZ], [r.maxX, r.minZ], [r.minX, r.minZ]];
    for (const [x, z] of q) { pos.push(x, 0, z); uv.push(x / tile, -z / tile); nor.push(0, 1, 0); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}

export function buildCanteen(scene) {
  const world = new World(scene);
  world._blockBoxes = [];
  const g = new THREE.Group(); g.name = 'canteen'; scene.add(g);
  const keep = [];
  world.colliders.floorAt = L.floorAt;
  world.ceilAt = L.ceilAt;

  buildHall(g, world, keep);
  for (const s of L.SHOPS) buildShop(g, world, s);
  buildDining(g, world);
  buildBalcony(g, world);
  buildUnderground(g, world);
  buildJail(world, g, L.JAIL);
  keep.push(world.jailRing);
  buildSpots(g, world);
  keep.push(...world.spotMeshes, ...world.deliveryCounters.map(c => c.pile));

  // one invisible mesh of simple boxes for camera collision (walls, pillars, counters, tunnels)
  const geos = world._blockBoxes.map(([x0, y0, z0, x1, y1, z1]) => new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));
  const blocker = new THREE.Mesh(mergeGeometries(geos, false), new THREE.MeshBasicMaterial({ visible: false }));
  blocker.name = 'canteen-camera-blockers'; blocker.visible = false;
  geos.forEach(q => q.dispose());
  g.add(blocker); blocker.updateMatrixWorld(true);
  world.cameraBlockers = [blocker];
  keep.push(blocker);
  delete world._blockBoxes;

  world.keepSeparate = keep;
  return world;
}

// ── Hall: floor, walls with windows, pillars, ceiling with fans, notice board, plants, bins
function buildHall(g, world, keep) {
  const { minX, maxX, minZ, maxZ, wallH: H, wallT: T } = HALL;
  const floorT = tiles('#f3e7cf', '#c9a27a', 8, 'rgba(110,80,50,0.35)'); floorT.repeat.set((maxX - minX) / 4, (maxZ - minZ) / 4);
  floorT.repeat.set(1, 1);
  const floor = new THREE.Mesh(floorGeo(rect(minX, maxX, minZ, maxZ), L.RAMPS.map(r => r.shaft), 4), texMat(floorT, { roughness: 0.55 }));
  floor.receiveShadow = true;
  g.add(floor);
  // a darker tile border path around the dining area
  const border = mat('#a8805c', { roughness: 0.6 });
  for (const r of [rect(-24, 24, -16.4, -15.6), rect(-24, 24, 23.6, 24.4), rect(-24.4, -23.6, -16, 24), rect(23.6, 24.4, -16, 24)])
    rbox(g, world, r, 0, 0.012, border, { collide: false, shadow: false });

  const wallM = texMat(plaster('#f6ead2', 'rgba(170,140,100,0.12)'), { roughness: 0.9 });
  const dado = texMat(tiles('#5fae9a', '#4f9886', 6, 'rgba(255,255,255,0.35)'), { roughness: 0.4 });
  dado.map.repeat.set(30, 1);
  // walls (with the two hidden mouse holes) — a rect list per wall, then the dado band in front
  const holeN = L.RAMPS.find(r => r.id === 'notice'), holeS = L.RAMPS.find(r => r.id === 'balcony');
  const hw = L.HOLE.w / 2, hh = L.HOLE.h;
  const walls = [
    { r: rect(minX - T, holeN.hole.x - hw, minZ - T, minZ) }, { r: rect(holeN.hole.x + hw, maxX + T, minZ - T, minZ) },
    { r: rect(holeN.hole.x - hw, holeN.hole.x + hw, minZ - T, minZ), y0: hh },
    { r: rect(minX - T, holeS.hole.x - hw, maxZ, maxZ + T) }, { r: rect(holeS.hole.x + hw, maxX + T, maxZ, maxZ + T) },
    { r: rect(holeS.hole.x - hw, holeS.hole.x + hw, maxZ, maxZ + T), y0: hh },
    { r: rect(minX - T, minX, minZ, maxZ) }, { r: rect(maxX, maxX + T, minZ, maxZ) },
  ];
  for (const w of walls) rbox(g, world, w.r, w.y0 || 0, H, wallM, { cam: true, tag: 'wall' });
  for (const w of walls) {                                   // dado: thin tiles on the hall side, 0..2.2
    const r = { ...w.r }, y0 = w.y0 || 0;
    if (r.maxZ === minZ) { r.minZ = minZ; r.maxZ = minZ + 0.05; } else if (r.minZ === maxZ) { r.maxZ = maxZ; r.minZ = maxZ - 0.05; }
    else if (r.maxX === minX) { r.minX = minX; r.maxX = minX + 0.05; } else { r.maxX = maxX; r.minX = maxX - 0.05; }
    if (y0 < 2.2) rbox(g, world, r, y0, 2.2, dado, { collide: false, shadow: false });
  }
  for (const h of [holeN, holeS]) mouseArch(g, h.hole.x, h.hole.z + (h.side === 'N' ? 0.06 : -0.06), h.side === 'N' ? 0 : Math.PI);

  // windows (bright glass panes with white frames) on the long walls
  const glass = new THREE.MeshBasicMaterial({ color: '#cdeeff', fog: false });
  const frame = mat('#ffffff', { roughness: 0.4 });
  const win = (x, z, w, h, y, rotY) => {
    const grp = new THREE.Group(); grp.position.set(x, y, z); grp.rotation.y = rotY; g.add(grp);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glass); grp.add(p);
    for (const [bw, bh, bx, by] of [[w + 0.3, 0.18, 0, h / 2], [w + 0.3, 0.18, 0, -h / 2], [0.18, h, -w / 2, 0], [0.18, h, w / 2, 0], [0.1, h, 0, 0], [w, 0.1, 0, h * 0.12]]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.12), frame); f.position.set(bx, by, 0.03); grp.add(f);
    }
    const sill = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.12, 0.4), frame); sill.position.set(0, -h / 2 - 0.08, 0.15); grp.add(sill);
  };
  for (const x of [-4, 4, 12, 20, 28]) win(x, maxZ - 0.07, 5.2, 4.2, 5.0, Math.PI);           // south wall
  for (const x of [-30, -22, -14]) win(x, maxZ - 0.07, 4.6, 2.4, 6.9, Math.PI);              // above the balcony
  for (const z of [-11, 20]) win(maxX - 0.07, z, 5.2, 4.2, 5.0, -Math.PI / 2);               // east wall
  for (const z of [-11]) win(minX + 0.07, z, 5.2, 4.2, 5.0, Math.PI / 2);                    // west wall
  for (const x of [-30, 26]) win(x, minZ + 0.07, 3.4, 2.2, 7.4, 0);                          // high on the north wall

  // pillars with a tiled skirt
  const pillarM = mat('#efe0c4', { roughness: 0.8 });
  for (const p of L.PILLARS) {
    const r = rect(p.x - 1.1, p.x + 1.1, p.z - 1.1, p.z + 1.1);
    rbox(g, world, r, 0, H, pillarM, { cam: true, tag: 'pillar' });
    rbox(g, world, rect(r.minX - 0.05, r.maxX + 0.05, r.minZ - 0.05, r.maxZ + 0.05), 0, 1.6, dado, { collide: false, shadow: false });
    // a little notice taped to each pillar
    const n = sign('NO RUNNING!', 1.5, 0.5, { bg: '#fffdf2', fg: '#c0392b', border: '#c0392b' });
    n.position.set(p.x, 3.4, p.z + (p.z < 0 ? 1.16 : -1.16)); if (p.z > 0) n.rotation.y = Math.PI; g.add(n);
  }

  // ceiling, beams, light strips and fans
  const ceilM = [mat('#fbf4e6', { roughness: 0.95, emissive: '#8a7a5c', emissiveIntensity: 0.55 }), mat('#e8d6b4', { emissive: '#5a4a30', emissiveIntensity: 0.4 }), mat('#f3f3f0', { roughness: 0.4, emissive: '#6a6a60', emissiveIntensity: 0.3 }), mat('#8c8c8c', { metalness: 0.4, roughness: 0.4 })];
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(maxX - minX + 2 * T, maxZ - minZ + 2 * T), ceilM[0]);
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, H, 0); ceil.receiveShadow = false; g.add(ceil);
  const beam = ceilM[1];
  for (const z of [-14, 0, 14]) { const b = box(g, maxX - minX, 0.5, 0.8, beam, 0, H - 0.5, z, { round: 0, shadow: false }); b.receiveShadow = false; }
  const tube = new THREE.MeshBasicMaterial({ color: '#fffbea' }); ceilM.push(tube);
  for (const x of [-26, -13, 0, 13, 26]) for (const z of [-7, 7, 21]) { const t = new THREE.Mesh(new THREE.BoxGeometry(3, 0.12, 0.35), tube); t.position.set(x, H - 0.08, z); g.add(t); }
  const fans = [];
  const fanM = ceilM[2], fanDark = ceilM[3];
  for (const [x, z] of [[-13, -7], [13, -7], [0, -1], [-13, 9], [13, 9], [0, 15], [-26, 4], [26, -12]]) {
    cyl(g, 0.06, 0.06, 1.1, fanDark, x, H - 1.1, z, { seg: 6, shadow: false });
    const fan = new THREE.Group(); fan.position.set(x, H - 1.25, z); g.add(fan);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.28, 0.32, 14), fanM); fan.add(hub);
    for (let i = 0; i < 3; i++) {
      const arm = new THREE.Group(); arm.rotation.y = i * Math.PI * 2 / 3; fan.add(arm);
      const bl = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.04, 0.5), fanM); bl.position.set(1.45, -0.05, 0); bl.rotation.x = 0.12; arm.add(bl);
    }
    fans.push(fan); keep.push(fan);
  }
  // the ceiling is only drawn from inside the hall (the menu camera circles high above the roof)
  world.animate = (dt, camera) => {
    const inside = !camera || camera.position.y < H - 0.2;
    if (ceilM[0].visible !== inside) for (const m of ceilM) m.visible = inside;
    if (inside) for (let i = 0; i < fans.length; i++) fans[i].rotation.y -= dt * (5 + (i % 3));
  };

  // notice board + banner on the north wall, between the burger shop and the juice bar
  box(g, 6.4, 3.0, 0.15, mat('#b5763f'), 0, 3.4, minZ + 0.1, { round: 0.03, shadow: false });
  box(g, 6.0, 2.6, 0.06, mat('#c9a06a'), 0, 3.6, minZ + 0.2, { round: 0, shadow: false });
  const papers = ['#fff8d6', '#d6f0ff', '#ffd6e0', '#e0ffd6', '#ffffff', '#ffe9c2'];
  for (let i = 0; i < 9; i++) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1.1 + (i % 2) * 0.3, 0.8 + (i % 3) * 0.2), mat(papers[i % papers.length], { side: THREE.DoubleSide }));
    p.position.set(-2.3 + (i % 5) * 1.15, 4.3 + Math.floor(i / 5) * -1.1 + (i % 2) * 0.12, minZ + 0.25); p.rotation.z = ((i * 37) % 9 - 4) * 0.025; g.add(p);
  }
  const nb = sign('NOTICE BOARD', 3.2, 0.55, { bg: '#2f6f5e', fg: '#ffffff', border: '#ffffff' });
  nb.position.set(0, 6.75, minZ + 0.2); g.add(nb);
  const banner = sign('COLLEGE CANTEEN', 14, 1.6, { bg: '#c9453a', fg: '#fff4d6', border: '#fff4d6' });
  banner.position.set(0, 7.9, maxZ - 0.12); banner.rotation.y = Math.PI; g.add(banner);
  const clockFace = sign('12:30', 1.8, 1.0, { bg: '#ffffff', fg: '#333333', border: '#333333' });
  clockFace.position.set(-7.5, 7.2, minZ + 0.12); g.add(clockFace);

  // planters, water cooler, bins, crates
  const pot = mat('#c96b43');
  for (const [x, z] of [[-3.6, -26.6], [3.6, -26.6], [-34.6, -1], [34.6, -1], [34.6, 25.8], [-7.5, 26.2], [22.6, -16.8], [-22.6, -16.8]]) plant(g, world, x, z, 0.9, pot);
  // water cooler on the east wall
  box(g, 1.4, 2.6, 1.2, mat('#dfe6ea', { roughness: 0.35, metalness: 0.3 }), 34.9, 0, 16, { collide: world, round: 0.08 });
  cyl(g, 0.45, 0.45, 1.1, mat('#9fd6ff', { transparent: true, opacity: 0.7, roughness: 0.1 }), 34.9, 2.6, 16, { seg: 16, shadow: false });
  for (const c of L.CRATES) {
    if (c.bin) {
      cyl(g, c.size / 2, c.size / 2 - 0.08, c.h, mat('#3f8f5a', { roughness: 0.5 }), c.x, 0, c.z, { collide: world, seg: 16, colliderScale: 0.95 });
      cyl(g, c.size / 2 + 0.04, c.size / 2 + 0.04, 0.08, mat('#2f6f45'), c.x, c.h - 0.04, c.z, { seg: 16 });
    } else {
      crate(g, world, c.x, c.z, c.size, c.size, Math.min(c.h, 1.25), '#b58a52');
      if (c.h > 1.3) {                               // a second crate stacked on top
        const sub = new THREE.Group(); sub.position.y = 1.25; g.add(sub);
        const n0 = world.colliders.length;
        crate(sub, world, c.x, c.z, c.size * 0.9, c.size * 0.9, c.h - 1.25, '#c99a62');
        for (const col of world.colliders.slice(n0)) { col.min.y += 1.25; col.max.y += 1.25; }
      }
    }
  }
}

/** Arched trim around a mouse hole (decoration; the opening itself is a real gap in the colliders). */
function mouseArch(g, x, z, rotY) {
  const s = new THREE.Shape();
  s.moveTo(-0.9, 0); s.lineTo(-0.65, 0); s.lineTo(-0.65, 0.45); s.absarc(0, 0.45, 0.65, Math.PI, 0, true); s.lineTo(0.65, 0); s.lineTo(0.9, 0);
  s.lineTo(0.9, 0.45); s.absarc(0, 0.45, 0.9, 0, Math.PI, false); s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: false, curveSegments: 10 });
  const m = new THREE.Mesh(geo, mat('#6b4426', { roughness: 0.8 }));
  m.position.set(x, 0, z); m.rotation.y = rotY; g.add(m);
  // dark fill in the arch's top corners so the hole reads as round
  const f = new THREE.Shape(); f.moveTo(-0.66, 0.45); f.lineTo(-0.66, 1.12); f.lineTo(0.66, 1.12); f.lineTo(0.66, 0.45); f.absarc(0, 0.45, 0.65, 0, Math.PI, false);
  const fm = new THREE.Mesh(new THREE.ShapeGeometry(f, 8), mat('#6b4426', { side: THREE.DoubleSide }));
  fm.position.copy(m.position); fm.rotation.y = rotY; g.add(fm);
}

// ── One food shop (counter with a hidden ramp down to the tunnels, kitchen, shelves, fridge, signs)
function buildShop(g, world, s) {
  const F = (u, v) => L.frameXZ(s.side, s.c, s.front, u, v);
  const R = (u0, u1, v0, v1) => L.frameRect(s.side, s.c, s.front, u0, u1, v0, v1);
  const face = L.OUT_FACING[s.side];
  const W = L.SHOP.width / 2, D = L.SHOP.depth, CH = 2.35, CT = 2.5, ROOF = 6.0;
  const shopM = mat(s.color, { roughness: 0.6 }), trim = mat(s.trim, { roughness: 0.5 }), steel = mat('#cfd6dc', { metalness: 0.55, roughness: 0.35 });
  const dark = mat('#5a3a22', { roughness: 0.9 });

  // kitchen floor (small white tiles)
  const kt = tiles('#f4f4f0', '#dcdcd6', 8, 'rgba(120,120,120,0.35)'); kt.repeat.set(4, 2.5);
  rbox(g, world, R(-W + 0.4, W - 0.4, 1.6, D), 0, 0.015, texMat(kt, { roughness: 0.45 }), { collide: false, shadow: false });

  // side walls with a doorway (v 3..7) and the roof
  for (const su of [-1, 1]) {
    const u0 = su < 0 ? -W : W - 0.4, u1 = su < 0 ? -W + 0.4 : W;
    rbox(g, world, R(u0, u1, 0, 3), 0, ROOF, shopM, { cam: true });
    rbox(g, world, R(u0, u1, 7, D), 0, ROOF, shopM, { cam: true });
    rbox(g, world, R(u0, u1, 3, 7), 3.2, ROOF, shopM, { cam: true });
  }
  rbox(g, world, R(-W, W, 0, D), ROOF, ROOF + 0.3, mat(s.base, { roughness: 0.7 }), { cam: true });
  // sign board + awning
  rbox(g, world, R(-W, W, -0.35, 0), ROOF + 0.3, ROOF + 2.0, shopM, { collide: false });
  const board = sign(`${s.sign}  ${s.name.toUpperCase()}`, 15, 1.4, { bg: s.color, fg: '#ffffff', border: '#fff4e6' });
  const sp = F(0, -0.37); board.position.set(sp.x, ROOF + 1.15, sp.z); board.rotation.y = face; g.add(board);
  const aw = new THREE.Mesh(new THREE.BoxGeometry(L.SHOP.width + 0.4, 0.1, 1.7), texMat(stripes(s.awning[0], s.awning[1], 18), { roughness: 0.7 }));
  const ap = F(0, -0.8); aw.position.set(ap.x, ROOF - 0.35, ap.z); aw.rotation.order = 'YXZ'; aw.rotation.y = face; aw.rotation.x = 0.42; aw.castShadow = true; g.add(aw);
  // scalloped awning edge
  for (let i = 0; i < 18; i++) { const p = F(-W + 0.5 + i, -1.6); sphere(g, 0.32, mat(i % 2 ? s.awning[1] : s.awning[0]), p.x, ROOF - 0.72, p.z, { seg: 8, scale: [1, 0.5, 0.35], shadow: false }); }

  // front counter: hollow inside — a corridor from the mouse hole to the hidden staircase
  const ramp = L.RAMPS.find(r => r.id === s.id);
  const CU = L.SHOP.counterU - 0.2;                    // counter spans u −7.8..7.8 (mice can slip past the ends)
  const hu = L.SHOP.holeU, hw = L.HOLE.w / 2, [c0, c1] = L.RAMP.corridor;
  const cEnd = L.RAMP.landing[1] + L.RAMP.steps * L.RAMP.step + L.RAMP.bottom + hu;    // 2.6
  const cStart = hu + L.RAMP.landing[0];                                               // −3.65
  const body = [
    [R(-CU, hu - hw, 0, c0), 0, CH], [R(hu + hw, CU, 0, c0), 0, CH], [R(hu - hw, hu + hw, 0, c0), L.HOLE.h, CH],   // front skin + lintel
    [R(-CU, CU, c1, 1.6), 0, CH],                                                                                  // back skin
    [R(-CU, cStart, c0, c1), 0, CH], [R(cEnd, CU, c0, c1), 0, CH],                                                 // solid ends
  ];
  for (const [r, y0, y1] of body) rbox(g, world, r, y0, y1, shopM, { cam: true, tag: 'counter' });
  rbox(g, world, R(-CU - 0.1, CU + 0.1, -0.12, 1.7), CH, CT, steel, { tag: 'counter' });
  // white trim stripe + kick plate on the counter front
  rbox(g, world, R(-CU, hu - hw, -0.04, 0), 1.6, 1.85, trim, { collide: false, shadow: false });
  rbox(g, world, R(hu + hw, CU, -0.04, 0), 1.6, 1.85, trim, { collide: false, shadow: false });
  const hp = F(hu, -0.02); mouseArch(g, hp.x, hp.z, face);
  const plaque = sign('🐭', 0.5, 0.5, { bg: '#fff4e6' });
  const pq = F(hu, -0.03); plaque.position.set(pq.x, 1.45, pq.z); plaque.rotation.y = face; g.add(plaque);

  // the hidden staircase inside the counter: landing at floor level, 11 steps down to the tunnel floor
  rbox(g, world, ramp.landing, UNDER_Y, 0, dark, { tag: 'ramp' });
  const stepM = mat('#8a6a4a', { roughness: 0.9 });
  for (const st of ramp.steps) rbox(g, world, st.rect, UNDER_Y, st.top, stepM, { tag: 'ramp' });
  // a dim bulb inside so the way down is visible
  const bp = F(hu + 1.6, (c0 + c1) / 2);
  sphere(g, 0.12, mat('#fff1c9', { emissive: '#ffcf7a', emissiveIntensity: 2 }), bp.x, 1.9, bp.z, { seg: 8, shadow: false });

  // counter top: register, display trays, napkins (kept clear where the food spot and the crate jump are)
  const reg = F(-6.4, 0.8);
  box(g, 1.2, 0.7, 0.9, mat('#4a4f57', { roughness: 0.5 }), reg.x, CT, reg.z, { collide: world, rotY: face, round: 0.06 });
  box(g, 1.0, 0.25, 0.6, mat('#2d3238'), reg.x, CT + 0.7, reg.z, { rotY: face, round: 0.04 });
  for (const k of [-1.2, 0.6]) {
    const t = F(k, 0.85);
    box(g, 1.4, 0.08, 1.0, steel, t.x, CT, t.z, { rotY: face, round: 0.02 });
    const fm = foodMesh(s.kinds[k < 0 ? 0 : 1], 0.55); fm.position.set(t.x, CT + 0.25, t.z); fm.rotation.y = face + k; g.add(fm);
  }
  // serving-window posts + menu board above
  for (const u of [-W + 0.6, W - 0.6]) { const p = F(u, 0.8); box(g, 0.25, ROOF - CT, 0.25, trim, p.x, CT, p.z, { collide: world, round: 0.04 }); }
  const menu = sign(`${s.sign} MENU`, 3.6, 1.0, { bg: '#2b2b2b', fg: '#ffe9a8', border: '#ffe9a8' });
  const mp = F(5, 9.93); menu.position.set(mp.x, 4.6, mp.z); menu.rotation.y = face; g.add(menu);

  // kitchen: back worktop, stove + pot, sink, spice shelf, tall fridge, stool, storage rack, sacks
  rbox(g, world, R(-6.9, W - 0.4, 7.8, D), 0, CH, mat('#e9e4da', { roughness: 0.6 }), { tag: 'worktop' });
  rbox(g, world, R(-6.9, W - 0.4, 7.7, D), CH, CT, steel, { tag: 'worktop' });
  rbox(g, world, R(-6.9, W - 0.4, 7.74, 7.8), 0.3, 2.2, mat('#d4cdbf'), { collide: false, shadow: false });
  const stove = F(4.6, 8.9);
  box(g, 2.6, 0.12, 1.6, mat('#2b2b2b'), stove.x, CT, stove.z, { rotY: face, round: 0.02 });
  cyl(g, 0.55, 0.5, 0.75, mat('#b9c2c9', { metalness: 0.7, roughness: 0.25 }), stove.x, CT + 0.12, stove.z, { collide: world, seg: 16, colliderScale: 0.9 });
  const pan = F(3.4, 8.7); cyl(g, 0.45, 0.4, 0.14, mat('#333333', { metalness: 0.5 }), pan.x, CT + 0.12, pan.z, { seg: 16 });
  const sink = F(7.2, 8.9); box(g, 1.3, 0.05, 1.1, mat('#9aa5ad', { metalness: 0.6, roughness: 0.25 }), sink.x, CT + 0.005, sink.z, { rotY: face, round: 0.02, shadow: false });
  const tap = F(7.2, 9.6); cyl(g, 0.05, 0.05, 0.6, steel, tap.x, CT, tap.z, { seg: 6 });
  // spice shelf on the back wall with jars along the back edge
  rbox(g, world, R(-6.9, -1.6, 9.1, D), 3.6, 3.75, mat('#9a6a3c', { roughness: 0.7 }), { tag: 'shelf' });
  const jarC = ['#d9534f', '#f2b631', '#5cb85c', '#e07b39', '#8e6cc2'];
  for (let i = 0; i < 4; i++) { const j = F(-6.6 + i * 0.42, 9.85); cyl(g, 0.15, 0.15, 0.42, mat(jarC[i], { transparent: true, opacity: 0.9, roughness: 0.2 }), j.x, 3.75, j.z, { seg: 10, shadow: false }); }
  // tall fridge
  const fr = R(-W + 0.4, -6.9, 8.0, D);
  rbox(g, world, fr, 0, 5.0, mat('#f4f6f8', { roughness: 0.3 }), { round: 0.08, tag: 'fridge' });
  const fh = F(-7.1, 7.95); box(g, 0.1, 1.3, 0.1, steel, fh.x, 2.2, fh.z, { round: 0.03, shadow: false });
  rbox(g, world, R(-W + 0.45, -6.95, 7.96, 8.0), 3.2, 3.26, mat('#b9c2c9'), { collide: false, shadow: false });
  stool(g, world, L.kitchenStool(s).x, L.kitchenStool(s).z, 1.25, mat(s.color));
  // storage rack (shelves with boxes and sacks)
  const rk = R(2.5, 5.5, 6.0, 7.2);
  world.addCollider(rk.minX, 0, rk.minZ, rk.maxX, 3.6, rk.maxZ, 'rack');
  for (const y of [0.1, 1.2, 2.3, 3.4]) rbox(g, world, rk, y, y + 0.12, mat('#8a6a48'), { collide: false });
  for (const [u, v] of [[2.6, 6.1], [5.4, 6.1], [2.6, 7.1], [5.4, 7.1]]) { const p = F(u, v); box(g, 0.12, 3.6, 0.12, mat('#5a3a22'), p.x, 0, p.z, { round: 0 }); }
  const boxesC = ['#e8c48a', '#d9a066', '#f0dcb0'];
  for (let i = 0; i < 6; i++) { const p = F(2.95 + (i % 3) * 0.95, 6.6); box(g, 0.8, 0.7, 0.8, mat(boxesC[i % 3]), p.x, 0.22 + Math.floor(i / 3) * 1.1, p.z, { rotY: face, round: 0.04 }); }
  const sack = mat('#d8c39a', { roughness: 1 });
  for (const [u, v, y] of [[-8.0, 6.6, 0], [-7.3, 6.9, 0], [-7.7, 6.8, 0.6]]) { const p = F(u, v); sphere(g, 0.45, sack, p.x, y + 0.4, p.z, { seg: 10, scale: [1, 0.85, 0.8] }); }
  { const p = R(-8.5, -6.9, 6.2, 7.4); world.addCollider(p.minX, 0, p.minZ, p.maxX, 1.1, p.maxZ, 'sacks'); }
  // a crate in front of the counter: the step up to the food on top
  const cr = L.counterCrate(s);
  crate(g, world, cr.x, cr.z, cr.size, cr.size, cr.h, '#c0925a');
  // hanging lamp over the counter
  for (const u of [-4, 4]) { const p = F(u, 1.2); cyl(g, 0.03, 0.03, 0.8, mat('#333'), p.x, ROOF - 0.8, p.z, { seg: 4, shadow: false }); cyl(g, 0.15, 0.45, 0.35, mat(s.color), p.x, ROOF - 1.15, p.z, { seg: 12, shadow: false }); sphere(g, 0.13, mat('#fff4c9', { emissive: '#ffd27a', emissiveIntensity: 2 }), p.x, ROOF - 1.15, p.z, { seg: 8, shadow: false }); }
}

// ── Dining area: square tables with plastic chairs, a long table with benches
function buildDining(g, world) {
  const top = mat('#f2ead8', { roughness: 0.5 }), leg = mat('#9aa5ad', { metalness: 0.6, roughness: 0.3 });
  const chairC = ['#e8573f', '#3f8fd0', '#f2b631', '#4aa860'];
  L.TABLES.forEach((t, i) => {
    table(g, world, t.x, t.z, L.TABLE.w, L.TABLE.d, L.TABLE.h, { top, leg, legR: 0.12 });
    const cm = mat(chairC[i % chairC.length], { roughness: 0.45 });
    for (const sx of [-1, 1]) {
      chair(g, world, t.x + sx * L.TABLE.chairDx, t.z - L.TABLE.chairDz, 0, cm, cm);
      chair(g, world, t.x + sx * L.TABLE.chairDx, t.z + L.TABLE.chairDz, Math.PI, cm, cm);
    }
    // a tray with a cup and a napkin holder (decor, kept off the food spot side)
    const s = i % 2 ? 1 : -1;
    box(g, 1.3, 0.06, 0.9, mat('#c9453a'), t.x - 1.0, L.TABLE.h, t.z - 0.3 * s, { round: 0.02, shadow: false });
    cyl(g, 0.16, 0.12, 0.42, mat('#ffffff'), t.x - 1.3, L.TABLE.h + 0.06, t.z - 0.3 * s, { seg: 10 });
    box(g, 0.4, 0.35, 0.22, mat('#d4dadf', { metalness: 0.5 }), t.x - 0.2, L.TABLE.h, t.z - 0.7 * s, { round: 0.03 });
  });
  const LT = L.LONG_TABLE;
  table(g, world, LT.x, LT.z, LT.len, LT.d, 2.5, { top: mat('#c98f55', { roughness: 0.6 }), leg: WOOD.dark, legR: 0.16 });
  const benchM = mat('#a8703e', { roughness: 0.7 });
  for (const sz of [-1, 1]) {
    const z = LT.z + sz * LT.benchZ;
    box(g, LT.len, 0.25, LT.benchD, benchM, LT.x, 1.0, z, { collide: world, round: 0.05 });
    for (const lx of [-LT.len / 2 + 0.5, 0, LT.len / 2 - 0.5]) box(g, 0.2, 1.0, LT.benchD - 0.2, WOOD.dark, LT.x + lx, 0, z, { collide: world, round: 0.03 });
  }
  // ketchup + mustard on the long table
  cyl(g, 0.13, 0.13, 0.5, mat('#d9372c'), LT.x + 3.2, 2.5, LT.z + 0.5, { seg: 8 });
  cyl(g, 0.13, 0.13, 0.5, mat('#f2c12e'), LT.x + 3.5, 2.5, LT.z + 0.6, { seg: 8 });
}

// ── Balcony + stairs in the south-west corner (both roles can go up)
function buildBalcony(g, world) {
  const B = L.BALCONY, S = L.STAIRS;
  const wood = texMat(woodPlanks('#b98552', 6), { roughness: 0.7 });
  rbox(g, world, B, B.y - 0.25, B.y, wood, { cam: true, tag: 'balcony' });
  const post = mat('#efe0c4');
  for (const x of [-10.5, -22, -33]) box(g, 0.5, B.y - 0.25, 0.5, post, x, 0, B.minZ + 0.3, { collide: world, round: 0.04 });
  // glass railing along the front (gap where the stairs arrive) and the east end
  const glassM = mat('#bfe3f2', { transparent: true, opacity: 0.35, roughness: 0.1 }), rail = mat('#7a4a26');
  for (const r of [rect(S.maxX, B.maxX, B.minZ, B.minZ + 0.12), rect(B.maxX - 0.12, B.maxX, B.minZ, B.maxZ)]) {
    rbox(g, world, r, B.y, B.y + 1.0, glassM, { shadow: false, tag: 'rail' });
    rbox(g, world, { minX: r.minX - 0.04, maxX: r.maxX + 0.04, minZ: r.minZ - 0.04, maxZ: r.maxZ + 0.04 }, B.y + 1.0, B.y + 1.12, rail, { collide: false });
  }
  // stairs: 15 solid steps rising toward the balcony
  const n = S.steps, d = (S.z1 - S.z0) / n, stepM = mat('#d9c7a6', { roughness: 0.8 }), nose = mat('#7a4a26');
  for (let i = 0; i < n; i++) {
    const r = rect(S.minX, S.maxX, S.z0 + i * d, S.z0 + (i + 1) * d);
    rbox(g, world, r, 0, (i + 1) * 0.25, stepM, { tag: 'stairs' });
    rbox(g, world, rect(S.minX, S.maxX, r.minZ, r.minZ + 0.08), (i + 1) * 0.25 - 0.04, (i + 1) * 0.25 + 0.005, nose, { collide: false, shadow: false });
  }
  // stair side wall (east side) so nobody falls off the top
  rbox(g, world, rect(S.maxX, S.maxX + 0.2, S.z0 + 6 * d, S.z1), 1.6, B.y + 1.0, mat('#efe0c4'), { tag: 'stairwall' });
  // planter (a food spot sits on it) and a little bench on the balcony
  rbox(g, world, rect(-21.5, -19.5, 26.4, 27.6), B.y, B.y + 1.25, mat('#c96b43'), { tag: 'planter' });
  for (const dx of [-0.7, 0.75]) sphere(g, 0.45, mat('#4f9a4a'), -20.5 + dx, B.y + 1.6, 27.3, { seg: 10, scale: [0.8, 1.2, 0.6] });
  box(g, 3.0, 0.25, 0.9, mat('#a8703e'), -28, B.y + 1.0, 27.2, { collide: world, round: 0.05 });
  for (const dx of [-1.2, 1.2]) box(g, 0.2, 1.0, 0.7, WOOD.dark, -28 + dx, B.y, 27.2, { collide: world, round: 0.03 });
  const bs = sign('BALCONY SEATING', 3.4, 0.55, { bg: '#2f6f5e', fg: '#ffffff', border: '#ffffff' });
  bs.position.set(-16, B.y + 1.3, B.maxZ - 0.1); bs.rotation.y = Math.PI; g.add(bs);
}

// ── Underground: tunnel floors, walls (openings wherever two pieces touch), ceilings, lamps, pipes, the basement
function buildUnderground(g, world) {
  const rects = L.UNDER_RECTS;
  const floorM = texMat(brickTex('#7a5c40', '#5e4630', 8, 8), { roughness: 0.95 });
  const wallM = texMat(brickTex('#a0624a', '#6e4a36', 6, 1.5), { roughness: 0.9 });
  const ceilM = mat('#5e4a3a', { roughness: 1 });
  const baseFloor = texMat(woodPlanks('#a87a4c', 8), { roughness: 0.8 });
  for (const r of rects) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(r.maxX - r.minX, r.maxZ - r.minZ), r === L.BASEMENT ? baseFloor : floorM);
    f.rotation.x = -Math.PI / 2; f.position.set((r.minX + r.maxX) / 2, UNDER_Y + 0.005, (r.minZ + r.maxZ) / 2); f.receiveShadow = true;
    if (f.material.map) { f.material = f.material.clone(); f.material.map = f.material.map.clone(); f.material.map.repeat.set((r.maxX - r.minX) / 4, (r.maxZ - r.minZ) / 4); f.material.map.needsUpdate = true; }
    g.add(f);
  }
  // walls: for every edge of every piece, the parts with no other piece on the far side
  const T = 0.3, eps = 0.05;
  const inside = (x, z, self) => rects.some(q => q !== self && x > q.minX - 1e-6 && x < q.maxX + 1e-6 && z > q.minZ - 1e-6 && z < q.maxZ + 1e-6);
  for (const r of rects) {
    const top = r.shaft ? 0 : (r === L.BASEMENT ? L.BASEMENT_CEIL : L.TUNNEL_CEIL);
    const edges = [
      { axis: 'x', at: r.minZ, a: r.minX, b: r.maxX, out: -1 }, { axis: 'x', at: r.maxZ, a: r.minX, b: r.maxX, out: 1 },
      { axis: 'z', at: r.minX, a: r.minZ, b: r.maxZ, out: -1 }, { axis: 'z', at: r.maxX, a: r.minZ, b: r.maxZ, out: 1 },
    ];
    for (const e of edges) {
      const cuts = new Set([e.a, e.b]);
      for (const q of rects) for (const v of e.axis === 'x' ? [q.minX, q.maxX] : [q.minZ, q.maxZ]) if (v > e.a && v < e.b) cuts.add(v);
      const pts = [...cuts].sort((p, q) => p - q);
      let run = null;
      const flush = (end) => {
        if (run == null) return;
        const lo = run, hi = end, o0 = e.at + (e.out > 0 ? 0 : -T), o1 = e.at + (e.out > 0 ? T : 0);
        const wr = e.axis === 'x' ? rect(lo - (lo === e.a ? T : 0), hi + (hi === e.b ? T : 0), o0, o1) : rect(o0, o1, lo, hi);
        rbox(g, world, wr, UNDER_Y, top, wallM, { cam: true, tag: 'tunnelwall', shadow: false });
        run = null;
      };
      for (let i = 0; i < pts.length - 1; i++) {
        const m = (pts[i] + pts[i + 1]) / 2;
        const ox = e.axis === 'x' ? m : e.at + e.out * eps, oz = e.axis === 'x' ? e.at + e.out * eps : m;
        const open = inside(ox, oz, r);
        if (!open && run == null) run = pts[i];
        if (open) flush(pts[i]);
      }
      flush(pts.at(-1));
    }
    // ceiling slab (blocks the sun's light; the shafts are covered by the counters / passages above)
    if (!r.shaft) rbox(g, world, r, top, -0.05, ceilM, { collide: false, tag: 'tunnelceil' });
  }
  // the passages behind the two wall holes: back wall, end walls and a low roof above floor level
  for (const id of ['notice', 'balcony']) {
    const rp = L.RAMPS.find(q => q.id === id), sh = rp.shaft, back = rp.side === 'N' ? -1 : 1;
    const bz = back < 0 ? sh.minZ : sh.maxZ;
    rbox(g, world, rect(sh.minX - T, sh.maxX + T, back < 0 ? bz - T : bz, back < 0 ? bz : bz + T), 0, 1.9, wallM, { cam: true });
    rbox(g, world, rect(sh.minX - T, sh.minX, Math.min(sh.minZ, sh.maxZ), Math.max(sh.minZ, sh.maxZ)), 0, 1.9, wallM, { cam: true });
    rbox(g, world, rect(sh.maxX, sh.maxX + T, Math.min(sh.minZ, sh.maxZ), Math.max(sh.minZ, sh.maxZ)), 0, 1.9, wallM, { cam: true });
    rbox(g, world, rect(sh.minX - T, sh.maxX + T, sh.minZ - 0.6 * (back > 0), sh.maxZ + 0.6 * (back < 0)), 1.6, 1.9, ceilM, { cam: true });
    rbox(g, world, rp.landing, UNDER_Y, 0, mat('#5a3a22'), { tag: 'ramp' });
    for (const st of rp.steps) rbox(g, world, st.rect, UNDER_Y, st.top, mat('#8a6a4a', { roughness: 0.9 }), { tag: 'ramp' });
    const fl = rect(rp.hole.x - 0.65, rp.hole.x + 0.65, Math.min(rp.hole.z, bz), Math.max(rp.hole.z, bz));
    rbox(g, world, rect(fl.minX, fl.maxX, back < 0 ? HALL.minZ - HALL.wallT : HALL.maxZ, back < 0 ? HALL.minZ : HALL.maxZ + HALL.wallT), -0.02, 0, mat('#5a3a22'), { collide: false, shadow: false });
  }
  // lamps along the tunnels (emissive bulbs) and copper pipes under the ceilings
  const bulb = mat('#fff1c9', { emissive: '#ffbf60', emissiveIntensity: 2.2 }), pipe = mat('#b87333', { metalness: 0.6, roughness: 0.35 });
  for (const t of L.TUNNELS) {
    const lx = t.maxX - t.minX, lz = t.maxZ - t.minZ, along = lx > lz;
    const n = Math.max(1, Math.floor(Math.max(lx, lz) / 7));
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n, x = along ? t.minX + lx * f : (t.minX + t.maxX) / 2, z = along ? (t.minZ + t.maxZ) / 2 : t.minZ + lz * f;
      sphere(g, 0.08, bulb, x, L.TUNNEL_CEIL - 0.02, z, { seg: 8, shadow: false, scale: [1, 0.5, 1] });
    }
    if (!t.narrow && Math.max(lx, lz) > 8) {         // a copper pipe low along one wall
      const len = Math.max(lx, lz), pp = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, len, 6), pipe);
      if (along) { pp.rotation.z = Math.PI / 2; pp.position.set((t.minX + t.maxX) / 2, UNDER_Y + 0.25, t.minZ + 0.1); }
      else { pp.rotation.x = Math.PI / 2; pp.position.set(t.minX + 0.1, UNDER_Y + 0.25, (t.minZ + t.maxZ) / 2); }
      g.add(pp);
    }
  }
  // direction plaques at the junctions (where each tunnel leads)
  const plaque = (text, x, z, rotY, color = '#ffd24a') => {
    const p = sign(text, 2.1, 0.45, { bg: color });
    p.position.set(x, UNDER_Y + 1.25, z); p.rotation.y = rotY; g.add(p);
  };
  const bc = id => L.RAMPS.find(r => r.id === id).bottomCenter;
  plaque('🍔 BURGER ↑', bc('burger').x, -12.83, Math.PI); plaque('🧃 JUICE ↑', bc('juice').x, -12.83, Math.PI); plaque('🍕 PIZZA ←', -22.83, bc('pizza').z, Math.PI / 2);
  plaque('🍜 NOODLES →', 22.83, bc('noodles').z, -Math.PI / 2); plaque('🏠 BASEMENT ↓', 0.63, 0, -Math.PI / 2, '#7fe08a'); plaque('📌 NOTICE ↑', 11, -12.83, Math.PI);

  // ── the Mouse Basement: delivery shelves, storage, beds, lantern
  const B = L.BASEMENT, BY = UNDER_Y;
  const counters = [];
  L.COUNTERS_POS.forEach((cp, i) => {
    const m = MOUSE_TEAM[i], x = cp.x, z = cp.z;
    const tin = mat(m.color, { roughness: 0.35, metalness: 0.3 });
    cyl(g, 1.15, 1.2, 0.45, tin, x, BY, z, { collide: world, seg: 24, colliderScale: 0.75 });
    cyl(g, 1.05, 1.0, 0.06, mat('#ffffff', { roughness: 0.3 }), x, BY + 0.45, z, { seg: 24 });
    cyl(g, 0.05, 0.05, 2.0, mat('#e8d2a8'), x + 0.8, BY + 0.45, z + 0.3, { seg: 6 });
    const flag = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.6, 0), new THREE.Vector3(0.9, -0.3, 0)]), mat(m.color, { side: THREE.DoubleSide }));
    flag.geometry.computeVertexNormals(); flag.position.set(x + 0.8, BY + 2.4, z + 0.3); g.add(flag);
    const nm = sign(m.name, 1.6, 0.55, { fg: m.color, border: m.color });
    nm.position.set(x, BY + 1.3, z - 1.55); g.add(nm);
    box(g, 0.1, 1.05, 0.1, mat('#e8d2a8'), x, BY, z - 1.6, { round: 0.03 });
    const pile = new THREE.Group(); pile.position.set(x, BY + 0.5, z); g.add(pile);
    counters.push({ x, z, y: BY, pile, mouse: m });
  });
  world.deliveryCounters = counters;
  // storage shelves full of food along the side walls
  const shelfM = mat('#8a5a32');
  const kinds = Object.keys({ burger: 1, pizza: 1, bread: 1, donut: 1, samosa: 1, lettuceSandwich: 1, vegSandwich: 1 });
  for (const sx of [-1, 1]) {
    const x0 = sx < 0 ? B.minX : B.maxX - 1.2;
    world.addCollider(x0, BY, 23.6, x0 + 1.2, BY + 2.2, 26.7, 'shelf');
    for (const y of [0, 1.05, 2.1]) rbox(g, world, rect(x0, x0 + 1.2, 23.6, 26.7), BY + y, BY + y + 0.1, shelfM, { collide: false });
    for (const z of [23.65, 26.65]) for (const xx of [x0 + 0.06, x0 + 1.14]) box(g, 0.1, 2.2, 0.1, shelfM, xx, BY, z, { round: 0 });
    for (let i = 0; i < 8; i++) { const fm = foodMesh(kinds[(i + (sx > 0 ? 3 : 0)) % kinds.length], 0.55); fm.position.set(x0 + 0.6, BY + 0.35 + (i % 2) * 1.05, 24.0 + Math.floor(i / 2) * 0.8); fm.rotation.y = i; g.add(fm); }
  }
  // matchbox beds + spool table + rug + lantern
  for (const [x, c] of [[-5.5, '#ff7a9a'], [5.5, '#3cc4a0']]) {
    box(g, 2.2, 0.55, 1.3, mat('#d9534f'), x, BY, 20.6, { collide: world, round: 0.04 });
    box(g, 1.8, 0.14, 1.1, mat('#fff6e0'), x, BY + 0.55, 20.6, { round: 0.06 });
    box(g, 0.5, 0.22, 0.9, mat(c), x - 0.6, BY + 0.62, 20.6, { round: 0.1 });
  }
  const rug = new THREE.Mesh(new THREE.CircleGeometry(3.2, 28), mat('#c9a06a', { roughness: 1 }));
  rug.rotation.x = -Math.PI / 2; rug.position.set(0, BY + 0.02, 22.6); rug.receiveShadow = true; g.add(rug);
  cyl(g, 0.25, 0.25, 0.6, mat('#fff1c9', { emissive: '#ffb860', emissiveIntensity: 1.5, transparent: true, opacity: 0.9 }), 3.6, BY, 26.3, { seg: 14, shadow: false });
  const title = sign('MOUSE BASEMENT', 5, 0.9, { bg: '#ffd24a', fg: '#7a4a26', border: '#7a4a26' });
  title.position.set(0, BY + 1.75, B.maxZ - 0.33); title.rotation.y = Math.PI; g.add(title);
  const safe = sign('SAFE — no cats!', 3, 0.5, { bg: '#7fe08a', fg: '#2b4a1a', border: '#2b4a1a' });
  safe.position.set(0, BY + 1.05, B.maxZ - 0.33); safe.rotation.y = Math.PI; g.add(safe);
}

// ── Food spots + paw-print trails
function buildSpots(g, world) {
  world.spotMeshes = L.FOOD_SPOTS.map(s => {
    const grp = foodSpot(g, s.x, s.z, s.y, s.kind, TIER_COLORS[s.tier]);
    grp.userData.spotId = s.id;
    for (let i = 1; i < s.route.length - 1; i++) { const p = s.route[i]; trailMark(g, p.x, p.y + 0.02, p.z, TIER_COLORS[s.tier]); }
    return grp;
  });
}

/** Lights: soft daylight from the windows + warm lamps in the hall + dim bulbs underground. */
export function buildCanteenLighting(scene, renderer, shadowsOn = true, mapSize = 2048) {
  scene.background = new THREE.Color('#f5e6c8');
  scene.fog = new THREE.Fog('#f5e6c8', 95, 210);
  const hemi = new THREE.HemisphereLight('#fff6ea', '#8c7a64', 1.5);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff0d4', 2.5);
  sun.position.set(28, 58, 34); sun.target.position.set(0, 0, 0);
  sun.castShadow = shadowsOn;
  sun.shadow.mapSize.set(mapSize, mapSize);
  const s = sun.shadow.camera;
  s.left = -46; s.right = 46; s.top = 46; s.bottom = -46; s.near = 5; s.far = 160;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04; sun.shadow.radius = 4;
  scene.add(sun, sun.target);
  for (const [x, y, z, c, i, d] of [
    [-14, 6.5, -4, '#ffe2b0', 70, 30], [14, 6.5, -4, '#ffe2b0', 70, 30], [0, 6.5, 14, '#ffd9a0', 60, 30],
    [0, -1.0, 22, '#ffb860', 34, 15], [-24, -1.5, 0, '#ffc882', 22, 16], [24, -1.5, 4, '#ffc882', 22, 16], [0, -1.5, -14, '#ffc882', 22, 18],
  ]) {
    const l = new THREE.PointLight(c, i, d, 1.6); l.position.set(x, y, z); scene.add(l);
  }
  return { sun, hemi };
}

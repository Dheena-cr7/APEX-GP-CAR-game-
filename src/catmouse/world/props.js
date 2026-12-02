import * as THREE from 'three';
import { box, cyl, sphere } from './builder.js';
import { mat } from './materials.js';
import { cheeseWedge, cheeseBlob } from './cheese.js';

// Reusable furniture & prop builders. All take bottom-centre (x, z) on the floor (y = 0 unless given).

export const WOOD = {
  light: mat('#deaa6e'), mid: mat('#b5763f'), dark: mat('#7a4a26'), white: mat('#f7f1e6'), cream: mat('#efe3cc'),
};

/** Table with 4 legs — mice can run underneath. */
export function table(g, world, x, z, w, d, h, { top = WOOD.mid, leg = WOOD.dark, y = 0, legR = 0.18, cloth = null } = {}) {
  box(g, w, 0.28, d, top, x, y + h - 0.28, z, { collide: world, round: 0.1 });
  const ix = w / 2 - 0.45, iz = d / 2 - 0.45;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    cyl(g, legR, legR * 0.75, h - 0.28, leg, x + sx * ix, y, z + sz * iz, { collide: world, seg: 12 });
  }
  if (cloth) {
    box(g, w * 0.55, 0.03, d + 0.4, cloth, x, y + h, z, { round: 0.01 });
  }
}

/**
 * Chair facing direction `rot` (0 = facing +z). Seat top at `seatTop` (default 1.25 = one mouse jump from the floor).
 * The backrest is on the side opposite the facing direction.
 */
export function chair(g, world, x, z, rot = 0, color = WOOD.mid, cushion = mat('#d9534f'), seatTop = 1.25) {
  const grp = new THREE.Group();
  grp.position.set(x, 0, z);
  grp.rotation.y = rot;
  g.add(grp);
  const sb = seatTop - 0.2;
  box(grp, 1.5, 0.12, 1.5, color, 0, sb, 0, { round: 0.05 });
  box(grp, 1.3, 0.1, 1.3, cushion, 0, sb + 0.1, 0, { round: 0.05 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(grp, 0.09, 0.08, sb, color, sx * 0.6, 0, sz * 0.6, { seg: 8 });
  box(grp, 1.5, 1.6, 0.16, color, 0, seatTop, -0.68, { round: 0.06 });
  box(grp, 1.1, 0.5, 0.18, cushion, 0, seatTop + 0.7, -0.66, { round: 0.08 });
  // colliders (world space) — seat + legs + back
  world.addCollider(x - 0.75, sb, z - 0.75, x + 0.75, seatTop, z + 0.75, 'chair');
  const c = Math.cos(rot), s = Math.sin(rot);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const lx = x + sx * 0.6 * c + sz * 0.6 * s, lz = z - sx * 0.6 * s + sz * 0.6 * c;
    world.addCollider(lx - 0.09, 0, lz - 0.09, lx + 0.09, sb, lz + 0.09, 'chair');
  }
  const bx = x + (-0.68) * s, bz = z + (-0.68) * c;
  const ex = Math.abs(s) > 0.5 ? 0.1 : 0.75, ez = Math.abs(s) > 0.5 ? 0.75 : 0.1;
  world.addCollider(bx - ex, seatTop, bz - ez, bx + ex, seatTop + 1.6, bz + ez, 'chair');
  return grp;
}

/** Round stool with a square-ish collider so landings are forgiving. */
export function stool(g, world, x, z, top = 1.25, color = mat('#e07b39')) {
  cyl(g, 0.66, 0.66, 0.2, color, x, top - 0.2, z, { seg: 24 });
  cyl(g, 0.1, 0.1, top - 0.2, WOOD.dark, x, 0, z, { seg: 8 });
  cyl(g, 0.45, 0.45, 0.06, WOOD.dark, x, 0.5, z, { seg: 16 });
  cyl(g, 0.5, 0.55, 0.06, WOOD.dark, x, 0, z, { seg: 16 });
  world.addCollider(x - 0.6, top - 0.2, z - 0.6, x + 0.6, top, z + 0.6, 'stool');
  world.addCollider(x - 0.1, 0, z - 0.1, x + 0.1, top - 0.2, z + 0.1, 'stool');
}

/** Solid wooden crate / box — the simplest parkour step. */
export function crate(g, world, x, z, w, d, h, color = '#b58a52') {
  const m = mat(color);
  box(g, w, h, d, m, x, 0, z, { collide: world, round: 0.05 });
  const slat = mat('#8a6236');
  for (const t of [0.25, 0.75]) {
    box(g, w + 0.02, 0.06, 0.04, slat, x, h * t, z + d / 2, { round: 0 });
    box(g, w + 0.02, 0.06, 0.04, slat, x, h * t, z - d / 2, { round: 0 });
  }
}

/** Solid bookcase block (top is a platform). `face` = direction the books show: 'x+', 'x-', 'z+', 'z-'. */
export function bookcase(g, world, x0, x1, z0, z1, top, face = 'x+', frame = mat('#8a5a2c')) {
  const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  box(g, w, top, d, frame, cx, 0, cz, { collide: world, round: 0.04 });
  const rows = Math.max(1, Math.floor(top / 1.2));
  for (let r = 0; r < rows; r++) {
    const y = 0.12 + r * (top / rows);
    if (face === 'x+' || face === 'x-') {
      const fx = face === 'x+' ? x1 + 0.02 : x0 - 0.02;
      box(g, 0.06, 0.08, d - 0.1, frame, fx, y + top / rows - 0.2, cz, { round: 0 });
      books(g, fx + (face === 'x+' ? -0.3 : 0.3), y, cz, d - 0.3, 'z', r * 3 + Math.round(cx));
    } else {
      const fz = face === 'z+' ? z1 + 0.02 : z0 - 0.02;
      box(g, w - 0.1, 0.08, 0.06, frame, cx, y + top / rows - 0.2, fz, { round: 0 });
      books(g, cx, y, fz + (face === 'z+' ? -0.3 : 0.3), w - 0.3, 'x', r * 3 + Math.round(cz));
    }
  }
}

/** Little paw-print markers that hint at a parkour route (coloured by difficulty). */
let _pawGeo;
export function trailMark(g, x, y, z, color) {
  _pawGeo ||= new THREE.CircleGeometry(0.09, 12);
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85 });
  const grp = new THREE.Group();
  const pad = new THREE.Mesh(_pawGeo, m); pad.scale.set(1.5, 1.2, 1); grp.add(pad);
  for (const [dx, dz] of [[-0.13, -0.15], [-0.045, -0.2], [0.045, -0.2], [0.13, -0.15]]) { const t = new THREE.Mesh(_pawGeo, m); t.scale.setScalar(0.55); t.position.set(dx, dz, 0); grp.add(t); }
  grp.rotation.x = -Math.PI / 2;
  grp.position.set(x, y + 0.02, z);
  g.add(grp);
  return grp;
}

/** Pair of curtains + rod on the inside of a window. inside: +1 / -1 = which side of the wall is indoors. */
export function curtains(g, axis, at, along, inside, w = 3, top = 5.4, color = '#e8a0a8') {
  const cloth = mat(color, { roughness: 0.95 });
  const off = at + inside * 0.5;
  const rod = mat('#8a5a2c');
  if (axis === 'x') {
    box(g, w + 1.6, 0.08, 0.08, rod, along, top, off, { round: 0, shadow: false });
    for (const sgn of [-1, 1]) for (let k = 0; k < 4; k++) box(g, 0.28, top - 1.2, 0.18, cloth, along + sgn * (w / 2 + 0.25 + k * 0.17), 1.2, off + (k % 2) * 0.06 * inside, { round: 0.08 });
  } else {
    box(g, 0.08, 0.08, w + 1.6, rod, off, top, along, { round: 0, shadow: false });
    for (const sgn of [-1, 1]) for (let k = 0; k < 4; k++) box(g, 0.18, top - 1.2, 0.28, cloth, off + (k % 2) * 0.06 * inside, 1.2, along + sgn * (w / 2 + 0.25 + k * 0.17), { round: 0.08 });
  }
}

/** Decorative table lamp (no light source — the room lights do the work). */
export function tableLamp(g, x, y, z, shade = '#fff1c9') {
  cyl(g, 0.25, 0.3, 0.12, WOOD.dark, x, y, z, { seg: 16 });
  cyl(g, 0.05, 0.05, 0.7, mat('#c9a15a', { metalness: 0.6, roughness: 0.3 }), x, y + 0.12, z, { seg: 8 });
  cyl(g, 0.3, 0.45, 0.5, mat(shade, { emissive: '#ffcf7a', emissiveIntensity: 0.5 }), x, y + 0.75, z, { seg: 20 });
}

export function cushion(g, x, y, z, color, rotY = 0) {
  const m = box(g, 0.9, 0.85, 0.32, mat(color), x, y, z, { round: 0.25 });
  m.rotation.y = rotY;
  return m;
}

/** Cheese wedge model (see world/cheese.js): detailed cartoon Swiss wedge, optional glow. */
export { cheeseWedge, cheeseBlob };

/** Glowing cheese collection point: platter + spinning cheese + soft ring. */
export function cheeseSpot(g, x, z, y = 0, ringColor = '#ffd84a') {
  const grp = new THREE.Group();
  grp.position.set(x, y, z);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.8, 32), new THREE.MeshBasicMaterial({ color: ringColor, transparent: true, opacity: 0.55 }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03;
  grp.add(ring);
  cyl(grp, 0.55, 0.6, 0.07, mat('#ffffff', { roughness: 0.3 }), 0, 0.01, 0, { seg: 24 });
  const c = cheeseWedge(1.15, { glow: 2.6 });
  c.position.y = 0.62;
  c.rotation.x = 0.12;                                   // tipped slightly toward the viewer so the holes show
  grp.add(c);
  const blob = cheeseBlob(1.15);                         // soft contact shadow on the platter
  blob.position.y = 0.09;
  grp.add(blob);
  grp.userData = { cheese: c, ring, blob, kind: 'cheeseSpot' };
  g.add(grp);
  return grp;
}

export function plant(g, world, x, z, s = 1, pot = mat('#c96b43')) {
  cyl(g, 0.6 * s, 0.45 * s, 1.0 * s, pot, x, 0, z, { collide: world, seg: 16 });
  cyl(g, 0.55 * s, 0.55 * s, 0.05, mat('#4a3020'), x, 0.98 * s, z, { seg: 16, shadow: false });
  const leaf = mat('#4f9a4a'), leaf2 = mat('#6fbf5c');
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const m = sphere(g, 0.5 * s, i % 2 ? leaf : leaf2, x + Math.cos(a) * 0.4 * s, (1.6 + (i % 3) * 0.35) * s, z + Math.sin(a) * 0.4 * s, { scale: [0.6, 1.4, 0.35], seg: 10 });
    m.rotation.y = -a; m.rotation.z = 0.5;
  }
  sphere(g, 0.55 * s, leaf2, x, 2.3 * s, z, { scale: [0.8, 1.2, 0.8], seg: 12 });
}

export function books(g, x, y, z, length, axis = 'x', seed = 1) {
  const colors = ['#d9534f', '#4d8fd6', '#f2b631', '#5cb85c', '#8e6cc2', '#e07b39', '#3b9c9c', '#c94f7c'];
  let pos = -length / 2;
  let i = seed;
  while (pos < length / 2 - 0.25) {
    const w = 0.18 + ((i * 37) % 10) / 50, h = 0.7 + ((i * 53) % 10) / 25;
    const m = mat(colors[i % colors.length]);
    if (axis === 'x') box(g, w, h, 0.7, m, x + pos + w / 2, y, z, { round: 0.02 });
    else box(g, 0.7, h, w, m, x, y, z + pos + w / 2, { round: 0.02 });
    pos += w + 0.03; i++;
  }
}

export function rug(g, x, z, w, d, material, round = false) {
  const geo = round ? new THREE.CircleGeometry(w / 2, 48) : new THREE.PlaneGeometry(w, d);
  const m = new THREE.Mesh(geo, material);
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, 0.03, z);
  if (round) m.scale.set(1, d / w, 1);
  m.receiveShadow = true;
  g.add(m);
  return m;
}

export function picture(g, axis, at, along, y, w, h, colors, side = 1) {
  const frame = mat('#8a5a2c');
  const off = side * 0.36;
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = colors[0]; x.fillRect(0, 0, 128, 128);
  x.fillStyle = colors[1]; x.fillRect(0, 80, 128, 48);
  x.fillStyle = colors[2]; x.beginPath(); x.arc(90, 40, 18, 0, 7); x.fill();
  x.fillStyle = colors[3] || '#3d7a3d'; x.beginPath(); x.moveTo(0, 90); x.lineTo(40, 50); x.lineTo(80, 90); x.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const art = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t }));
  if (axis === 'x') {
    box(g, w + 0.3, h + 0.3, 0.1, frame, along, y - 0.15, at + off, { round: 0.04, shadow: false });
    art.position.set(along, y + h / 2, at + off + side * 0.06);
    if (side < 0) art.rotation.y = Math.PI;
  } else {
    box(g, 0.1, h + 0.3, w + 0.3, frame, at + off, y - 0.15, along, { round: 0.04, shadow: false });
    art.position.set(at + off + side * 0.06, y + h / 2, along);
    art.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
  }
  g.add(art);
}

export function candle(g, x, y, z) {
  cyl(g, 0.08, 0.08, 0.5, mat('#fff8e7'), x, y, z, { seg: 10 });
  sphere(g, 0.07, mat('#ffcc55', { emissive: '#ffaa22', emissiveIntensity: 3 }), x, y + 0.6, z, { scale: [1, 1.6, 1], shadow: false, seg: 8 });
}

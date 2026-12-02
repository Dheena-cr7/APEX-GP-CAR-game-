import * as THREE from 'three';
import { box, cyl, sphere } from './builder.js';
import { mat, rugPattern, texMat, stripes } from './materials.js';
import { WOOD, table, chair, stool, crate, bookcase, plant, rug, picture, candle, cheeseSpot, trailMark, tableLamp, cushion } from './props.js';
import { CHEESE_SPOTS, TIER_COLORS } from './layout.js';

// ─────────────────────────────────────────────────────────────
//  Room furniture for the expanded house.
//  Parkour standard: steps ≈ 1.0–1.25, tables/counters 2.5, high platforms 3.6–3.75.
//  Every cheese platform below matches a route in layout.js (CHEESE_SPOTS).
//  Inner wall faces: walls are 0.6 thick (a wall at x = -36 has its inner face at -35.7).
// ─────────────────────────────────────────────────────────────

export const cheeseSpots = [];
function placeCheese(g, room) {
  for (const s of CHEESE_SPOTS.filter(c => c.room === room)) {
    const grp = cheeseSpot(g, s.x, s.z, s.y, TIER_COLORS[s.tier]);
    grp.userData.spot = s;
    cheeseSpots.push(grp);
    // paw-print trail on every intermediate platform → shows players where to jump next
    s.route.slice(1, -1).forEach(w => trailMark(g, w.x, w.y, w.z, TIER_COLORS[s.tier]));
  }
}

// ─────────────────────────── KITCHEN ───────────────────────────
export function buildKitchen(world, g) {
  const sage = mat('#7fb3a8'), sageLight = mat('#8ec2b6'), marble = mat('#f4f1ea', { roughness: 0.35 });
  const steel = mat('#c9ced4', { roughness: 0.3, metalness: 0.6 }), black = mat('#2d2a28');

  rug(g, -20, -12, 12, 9, texMat(rugPattern('#f3d6a4', '#e07b39', '#7fb3a8')));

  // Refrigerator (NW) — its top is the hard K1 platform (3.75)
  const fridge = mat('#bfe3dc', { roughness: 0.4 });
  box(g, 4.2, 3.75, 3.5, fridge, -33.6, 0, -27.95, { collide: world, round: 0.3 });
  box(g, 4.0, 0.06, 0.1, mat('#8fb8b0'), -33.6, 2.4, -26.2, { round: 0 });
  box(g, 0.18, 1.0, 0.2, steel, -32.0, 2.7, -26.12, { round: 0.08 });
  box(g, 0.18, 1.4, 0.2, steel, -32.0, 0.8, -26.12, { round: 0.08 });
  for (const [x, y, c] of [[-34.6, 3.0, '#e0533d'], [-34.0, 3.2, '#f2b631'], [-33.3, 2.9, '#4d8fd6']]) sphere(g, 0.14, mat(c), x, y, -26.15, { scale: [1, 1, 0.4] });

  // Counter run along the north wall (top 2.5)
  box(g, 19.5, 2.3, 2.6, sage, -21.75, 0, -28.4, { collide: world, round: 0.06 });
  box(g, 19.8, 0.2, 2.75, marble, -21.75, 2.3, -28.35, { collide: world, round: 0.05 });
  for (let x = -31.2; x < -12.3; x += 2.1) {
    box(g, 1.9, 1.85, 0.08, sageLight, x + 0.95, 0.25, -27.08, { round: 0.04 });
    box(g, 0.5, 0.12, 0.12, steel, x + 0.95, 1.95, -26.98, { round: 0.05 });
  }
  box(g, 2.4, 0.06, 1.7, mat('#9aa3ab', { roughness: 0.25, metalness: 0.5 }), -22, 2.5, -28.4, { round: 0.02 });     // sink
  cyl(g, 0.08, 0.08, 1.0, steel, -22, 2.5, -29.35, { seg: 10 });
  box(g, 0.14, 0.14, 0.7, steel, -22, 3.4, -29.05, { round: 0.06 });
  for (const [dx, dz] of [[-0.6, -0.5], [0.6, -0.5], [-0.6, 0.5], [0.6, 0.5]]) cyl(g, 0.4, 0.4, 0.05, black, -15 + dx, 2.5, -28.4 + dz, { seg: 20 });
  cyl(g, 0.55, 0.5, 0.8, mat('#d9534f', { roughness: 0.4 }), -15.6, 2.55, -28.9, { seg: 20 });
  // microwave + bread bin on the counter (more things to hop on)
  box(g, 2.0, 1.1, 1.5, mat('#e9e4dc', { roughness: 0.4 }), -26.5, 2.5, -28.9, { collide: world, round: 0.1 });
  box(g, 1.2, 0.8, 0.05, mat('#2b2b30', { roughness: 0.2 }), -26.7, 2.65, -28.13, { round: 0.03 });
  box(g, 1.4, 0.7, 1.1, mat('#d9534f'), -18.4, 2.5, -29.0, { collide: world, round: 0.25 });
  // upper cabinets (mice fit underneath on the counter: 1.2 clearance)
  box(g, 11, 1.5, 1.3, sage, -23, 3.7, -29.05, { collide: world, round: 0.06 });
  for (let x = -28; x < -17.5; x += 2.2) box(g, 2.0, 1.3, 0.06, sageLight, x + 1, 3.8, -28.38, { round: 0.03 });
  // hanging pans
  for (const [x, r] of [[-14.2, 0.45], [-13.0, 0.35]]) { const p = cyl(g, r, r, 0.12, mat('#3b3b3f', { metalness: 0.5, roughness: 0.4 }), x, 4.2, -29.4, { seg: 18 }); p.rotation.x = Math.PI / 2; }

  // K1 route: crate → counter → fridge top
  crate(g, world, -30.1, -26.1, 1.8, 1.8, 1.2);

  // Kitchen island (top 2.5) with three stools (1.25) — K2: stool → island
  box(g, 7, 2.3, 3.2, sage, -20, 0, -16.5, { collide: world, round: 0.08 });
  box(g, 7.3, 0.2, 3.5, marble, -20, 2.3, -16.5, { collide: world, round: 0.06 });
  cyl(g, 0.7, 0.45, 0.4, mat('#4d8fd6'), -22.6, 2.5, -16.5, { seg: 20 });
  for (let i = 0; i < 4; i++) sphere(g, 0.25, mat(['#e0533d', '#f2b631', '#7fbf4d', '#e07b39'][i]), -22.6 + Math.cos(i * 1.6) * 0.3, 3.0, -16.5 + Math.sin(i * 1.6) * 0.3);
  for (const x of [-22, -20, -18]) stool(g, world, x, -13.6);

  // Breakfast table (2.5) with chairs (1.25) — K3: chair → table
  table(g, world, -11, -8, 4.5, 4.5, 2.5, { top: WOOD.light, leg: WOOD.mid, legR: 0.16 });
  chair(g, world, -14.3, -8, Math.PI / 2, WOOD.mid, mat('#7fb3a8'));
  chair(g, world, -11, -4.7, Math.PI, WOOD.mid, mat('#7fb3a8'));
  chair(g, world, -7.7, -8, -Math.PI / 2, WOOD.mid, mat('#7fb3a8'));
  cyl(g, 0.22, 0.18, 0.5, mat('#ffffff'), -12.2, 2.5, -9.4, { seg: 14 });
  sphere(g, 0.18, mat('#f2b631'), -12.2, 3.1, -9.4);

  // Staircase of wall shelves on the west wall — K4: 1.2 → 2.4 → 3.6
  const shelfWood = mat('#deaa6e');
  const shelves = [[-13.25, 1.2], [-10.75, 2.4], [-8.25, 3.6]];
  for (const [z, top] of shelves) {
    box(g, 1.6, 0.15, 2.5, shelfWood, -34.9, top - 0.15, z, { collide: world, round: 0.03 });
    for (const dz of [-1, 1]) box(g, 0.12, 0.5, 0.12, WOOD.dark, -35.55, top - 0.65, z + dz, { round: 0.02 });
    // a couple of jars at the back corner (decor)
    cyl(g, 0.22, 0.22, 0.5, mat('#d8eef0', { roughness: 0.2, transparent: true, opacity: 0.85 }), -35.4, top, z - 1.0, { seg: 12 });
    cyl(g, 0.24, 0.24, 0.1, mat('#e0533d'), -35.4, top + 0.5, z - 1.0, { seg: 12 });
  }

  // Vegetable crate (1.0) — K5 easy
  crate(g, world, -8.2, -25, 2.4, 1.8, 1.0, '#c99a5b');
  for (const [dx, c] of [[-0.9, '#e07b39'], [0.9, '#7fbf4d'], [-0.7, '#e0533d']]) sphere(g, 0.22, mat(c), -8.2 + dx, 1.2, -25 + (dx > 0 ? 0.5 : -0.5));

  cyl(g, 0.7, 0.6, 1.8, mat('#6aa5d8', { roughness: 0.4 }), -6.4, 0, -28.4, { collide: world });
  rug(g, -22, -24.8, 6, 1.8, texMat(stripes('#e07b39', '#f2d39a', 10)));
  picture(g, 'z', -5, -24, 2.6, 2.4, 1.7, ['#bfe3f2', '#9dd17f', '#ffcc55'], -1);
  picture(g, 'z', -5, -6, 2.6, 2.0, 1.5, ['#ffe0c0', '#e8a06a', '#fff6c0', '#a65a3a'], -1);
  plant(g, world, -6.6, -3.6, 1.1);
  plant(g, world, -34.4, -3.6, 1.0, mat('#4d8fd6'));
  tableLamp(g, -9.4, 2.5, -6.6);
  // pantry cabinet (west wall, between the fridge and the tunnel hole)
  box(g, 1.5, 4.6, 3.3, sage, -34.95, 0, -24.1, { collide: world, round: 0.08 });
  for (const dz of [-0.8, 0.8]) box(g, 0.06, 4.0, 1.5, sageLight, -34.18, 0.3, -24.1 + dz, { round: 0.03 });
  // the cat's corner: bed + food bowls (the cat lives here after all)
  const bed = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.38, 14, 32), mat('#9b6cd6', { roughness: 0.95 }));
  bed.rotation.x = Math.PI / 2; bed.position.set(-31, 0.38, -5.2); bed.castShadow = true; g.add(bed);
  cyl(g, 1.0, 1.0, 0.18, mat('#c9b3e6', { roughness: 0.95 }), -31, 0.02, -5.2, { seg: 28 });
  world.addCollider(-32.4, 0, -6.6, -29.6, 0.6, -3.8, 'catbed');
  for (const [x, c] of [[-26.5, '#e0533d'], [-25.3, '#4d8fd6']]) { cyl(g, 0.45, 0.35, 0.3, mat(c, { roughness: 0.4 }), x, 0, -3.3, { seg: 20 }); cyl(g, 0.36, 0.36, 0.04, mat(c === '#e0533d' ? '#a0703f' : '#bfe6ff'), x, 0.26, -3.3, { seg: 20 }); }
  // rolling kitchen cart + mop bucket + a spare step box
  box(g, 2.2, 0.12, 1.4, steel, -8.4, 1.0, -19.5, { collide: world, round: 0.03 });
  box(g, 2.2, 0.12, 1.4, steel, -8.4, 2.0, -19.5, { collide: world, round: 0.03 });
  for (const dx of [-1, 1]) for (const dz of [-0.6, 0.6]) cyl(g, 0.05, 0.05, 2.0, steel, -8.4 + dx, 0.1, -19.5 + dz, { seg: 6 });
  for (let i = 0; i < 3; i++) cyl(g, 0.28, 0.28, 0.5, mat(['#e0533d', '#f2b631', '#7fbf4d'][i]), -9.1 + i * 0.7, 2.12, -19.5, { seg: 12 });
  cyl(g, 0.55, 0.45, 0.8, mat('#3f8f8a', { roughness: 0.5 }), -23.6, 0, -4.4, { collide: world, seg: 18 });   // kept clear of the wall-shelf climb
  cyl(g, 0.05, 0.05, 3.4, WOOD.light, -23.3, 0.2, -4.2, { seg: 6 });
  crate(g, world, -26.5, -6.0, 1.6, 1.6, 1.0, '#c99a5b');
  placeCheese(g, 'kitchen');
}

// ─────────────────────────── DINING ROOM ───────────────────────────
export function buildDining(world, g) {
  const cloth = mat('#c0392b', { roughness: 0.9 }), cushionC = mat('#f2b631'), plateM = mat('#ffffff', { roughness: 0.3 });
  rug(g, 21, -16, 19, 11, texMat(rugPattern('#8e3b46', '#f2c46d', '#3c2a4d')));
  table(g, world, 21, -16, 14, 6, 2.5, { top: WOOD.mid, leg: WOOD.dark, legR: 0.24, cloth });
  for (const x of [16.5, 21, 25.5]) {
    chair(g, world, x, -20.2, 0, WOOD.dark, cushionC);
    chair(g, world, x, -11.8, Math.PI, WOOD.dark, cushionC);
  }
  chair(g, world, 12.8, -16, Math.PI / 2, WOOD.dark, cushionC);
  chair(g, world, 29.2, -16, -Math.PI / 2, WOOD.dark, cushionC);
  // table setting (kept clear of the cheese spots at x 16.8 and 26.8)
  for (const x of [21]) for (const z of [-18.3, -13.7]) cyl(g, 0.55, 0.45, 0.06, plateM, x, 2.5, z, { seg: 24 });
  cyl(g, 0.9, 0.9, 0.12, plateM, 21, 2.5, -16, { seg: 28 });
  cyl(g, 0.75, 0.75, 0.7, mat('#f7d6e0'), 21, 2.6, -16, { seg: 28 });
  cyl(g, 0.78, 0.78, 0.12, mat('#ffffff'), 21, 3.25, -16, { seg: 28 });
  sphere(g, 0.12, mat('#d9534f'), 21, 3.5, -16);
  candle(g, 19, 2.5, -16); candle(g, 23, 2.5, -16);
  cyl(g, 0.8, 0.7, 0.06, plateM, 23.6, 2.5, -14.2, { seg: 24 });
  sphere(g, 0.55, mat('#c97b3d'), 23.6, 2.9, -14.2, { scale: [1.2, 0.75, 0.9] });

  // D3 route: step stool → sideboard (2.45) → china cabinet (3.65)
  crate(g, world, 32.9, -21.2, 1.4, 1.4, 1.2, '#a0703f');
  box(g, 1.6, 2.45, 7.9, WOOD.dark, 34.9, 0, -23.95, { collide: world, round: 0.06 });
  for (let z = -27.3; z < -20.5; z += 2.2) box(g, 0.06, 1.8, 2.0, WOOD.mid, 34.07, 0.3, z + 1.0, { round: 0.03 });
  cyl(g, 0.3, 0.45, 1.0, mat('#4d8fd6', { roughness: 0.3 }), 35.2, 2.45, -20.8, { seg: 16 });
  box(g, 5.7, 3.65, 1.8, WOOD.dark, 32.85, 0, -28.8, { collide: world, round: 0.06 });
  box(g, 5.0, 2.4, 0.06, mat('#d6eef5', { roughness: 0.1, transparent: true, opacity: 0.5 }), 32.85, 0.9, -27.87, { round: 0 });
  for (const y of [1.2, 2.3]) for (let k = 0; k < 5; k++) cyl(g, 0.35, 0.35, 0.05, plateM, 30.8 + k * 1.0, y, -28.7, { seg: 16 });

  // D4 route: chair → chair (gap hop) → plant stand (2.5)
  chair(g, world, 7.6, -27.5, Math.PI / 2, WOOD.mid, mat('#7fbf4d'));
  chair(g, world, 7.6, -24.7, Math.PI / 2, WOOD.mid, mat('#7fbf4d'));
  box(g, 1.6, 2.5, 1.6, mat('#efe3cc'), 7.5, 0, -22.6, { collide: world, round: 0.1 });
  box(g, 1.8, 0.12, 1.8, WOOD.dark, 7.5, 2.38, -22.6, { round: 0.04 });
  plant(g, world, 6.4, -18.6, 0.8);

  // D5 easy: low bench
  box(g, 5, 1.05, 1.5, WOOD.mid, 10.5, 0, -3.65, { collide: world, round: 0.08 });
  for (const x of [8.8, 12.6]) box(g, 1.2, 0.25, 1.1, mat('#c0504d'), x, 1.05, -3.65, { round: 0.12 });

  plant(g, world, 34.6, -3.6, 1.2);
  plant(g, world, 34.4, -15.2, 1.3, mat('#c0504d'));
  // bar cart with bottles, a low display cabinet with vases, a wall clock
  box(g, 2.2, 0.12, 1.3, mat('#c9a15a', { metalness: 0.6, roughness: 0.3 }), 31, 1.9, -7.2, { collide: world, round: 0.03 });
  box(g, 2.2, 0.12, 1.3, mat('#c9a15a', { metalness: 0.6, roughness: 0.3 }), 31, 0.9, -7.2, { collide: world, round: 0.03 });
  for (const dx of [-1, 1]) for (const dz of [-0.55, 0.55]) cyl(g, 0.05, 0.05, 2.0, mat('#c9a15a', { metalness: 0.6 }), 31 + dx, 0, -7.2 + dz, { seg: 6 });
  for (let i = 0; i < 4; i++) cyl(g, 0.16, 0.2, 0.7, mat(['#3f8f8a', '#c0504d', '#f2b631', '#9b6cd6'][i], { roughness: 0.2, transparent: true, opacity: 0.85 }), 30.2 + i * 0.5, 2.02, -7.2, { seg: 10 });
  box(g, 6, 2.0, 1.5, WOOD.mid, 27, 0, -3.35, { collide: world, round: 0.06 });
  for (const [x, c, h] of [[25, '#4d8fd6', 1.0], [27, '#f2b631', 0.7], [29, '#e07b39', 1.2]]) cyl(g, 0.3, 0.2, h, mat(c, { roughness: 0.3 }), x, 2.0, -3.4, { seg: 14 });
  const clock = cyl(g, 0.7, 0.7, 0.1, mat('#fff8e7'), 20, 4.4, -29.64, { seg: 28 }); clock.rotation.x = Math.PI / 2; clock.position.y = 4.4;
  rug(g, 9.5, -16, 3, 5, texMat(stripes('#c0504d', '#f2c46d', 10)));
  picture(g, 'x', -2, 28, 3.0, 3.4, 2.2, ['#f7d6a0', '#d27a52', '#fff2c0', '#6b3f22'], -1);
  picture(g, 'z', 5, -26, 2.8, 2.4, 1.8, ['#d6eef5', '#7fb3a8', '#fff2c0'], 1);
  placeCheese(g, 'dining');
}

// ─────────────────────────── LIVING ROOM ───────────────────────────
export function buildLiving(world, g) {
  rug(g, 21, 13, 15, 11, texMat(rugPattern('#f0d9a8', '#d4734a', '#4d8f8a')), true);

  // Sofa facing east: seat 1.25, back 2.5 — mice hide underneath (0.7 clearance), the cat can't
  const teal = mat('#3f8f8a'), tealDark = mat('#2f7470');
  const x0 = 12.3, x1 = 15.9, z0 = 10, z1 = 18;
  for (const [x, z] of [[x0 + 0.3, z0 + 0.3], [x1 - 0.3, z0 + 0.3], [x0 + 0.3, z1 - 0.3], [x1 - 0.3, z1 - 0.3]]) cyl(g, 0.14, 0.1, 0.7, WOOD.dark, x, 0, z, { collide: world, seg: 8 });
  box(g, x1 - x0, 0.55, z1 - z0, tealDark, (x0 + x1) / 2, 0.7, (z0 + z1) / 2, { collide: world, round: 0.15 });
  box(g, 1.2, 1.25, z1 - z0, teal, x0 + 0.6, 1.25, (z0 + z1) / 2, { collide: world, round: 0.3 });             // back (top 2.5)
  box(g, x1 - x0, 0.55, 0.7, teal, (x0 + x1) / 2, 1.25, z0 + 0.35, { collide: world, round: 0.25 });           // north arm (1.8)
  for (const dz of [-2, 2]) box(g, 2.2, 0.25, 3.6, teal, 14.8, 1.25, 14 + dz, { round: 0.12 });               // seat cushions (visual)
  cushion(g, 13.3, 1.4, 11.4, '#f2b631', 0.3); cushion(g, 13.3, 1.4, 16.4, '#e07b39', -0.3);

  // L2: stepped bookcases right off the sofa's open (south) end: 2.5 → 3.75
  bookcase(g, world, 12.3, 15.9, 18.1, 19.6, 2.5, 'x+');
  bookcase(g, world, 12.3, 15.9, 19.6, 21.1, 3.75, 'x+');
  sphere(g, 0.25, mat('#9b6cd6'), 15.2, 3.95, 20.8);

  // L3 easy: coffee table (1.25) — mice fit under, the cat can hop on
  table(g, world, 20.5, 13.5, 3, 5, 1.25, { top: WOOD.light, leg: WOOD.mid, legR: 0.14 });
  box(g, 1.2, 0.2, 1.6, mat('#4d8fd6'), 20.6, 1.25, 15.4, { round: 0.03 });
  cyl(g, 0.2, 0.18, 0.4, mat('#ffffff'), 21.4, 1.25, 11.6, { seg: 12 });

  // L4: speaker box (1.0) → TV stand (1.8) → floating shelf (3.0)
  crate(g, world, 33.3, 13.8, 1.2, 1.2, 1.0, '#3b3b40');
  box(g, 1.6, 1.8, 8, WOOD.dark, 34.9, 0, 11, { collide: world, round: 0.06 });
  box(g, 0.3, 3.2, 7, mat('#222226', { roughness: 0.3 }), 35.35, 1.8, 11, { collide: world, round: 0.08 });
  const sc = document.createElement('canvas'); sc.width = 256; sc.height = 144;
  const sg = sc.getContext('2d'); const grd = sg.createLinearGradient(0, 0, 0, 144); grd.addColorStop(0, '#6cc7f0'); grd.addColorStop(1, '#bff0d0');
  sg.fillStyle = grd; sg.fillRect(0, 0, 256, 144); sg.fillStyle = '#7fbf4d'; sg.beginPath(); sg.ellipse(128, 160, 200, 60, 0, 0, 7); sg.fill();
  const st = new THREE.CanvasTexture(sc); st.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 2.8), new THREE.MeshStandardMaterial({ map: st, emissive: '#ffffff', emissiveMap: st, emissiveIntensity: 0.9 }));
  screen.position.set(35.19, 3.4, 11); screen.rotation.y = -Math.PI / 2; g.add(screen);
  box(g, 1.4, 0.15, 3.0, mat('#deaa6e'), 35, 2.85, 16.9, { collide: world, round: 0.03 });
  for (const dz of [-1.1, 1.1]) box(g, 0.5, 0.12, 0.12, WOOD.dark, 35.45, 2.6, 16.9 + dz, { round: 0.02 });
  sphere(g, 0.2, mat('#7fbf4d'), 35.3, 3.2, 18.0);

  // L5: armchair (seat 1.25) → lamp table (2.2)
  const red = mat('#c0504d');
  box(g, 2.6, 1.25, 2.6, red, 27, 0, 22, { collide: world, round: 0.2 });
  box(g, 2.6, 1.25, 0.6, red, 27, 1.25, 23.0, { collide: world, round: 0.25 });
  for (const dx of [-1.1, 1.1]) box(g, 0.4, 0.5, 2.6, red, 27 + dx, 1.25, 22, { collide: world, round: 0.15 });
  box(g, 1.6, 2.2, 1.6, WOOD.mid, 29.4, 0, 21.4, { collide: world, round: 0.3 });
  tableLamp(g, 29.9, 2.2, 21.9);

  // Floor lamp, plants, window seat
  cyl(g, 0.6, 0.7, 0.15, WOOD.dark, 34, 0, 0.6, { collide: world });
  cyl(g, 0.08, 0.08, 3.6, mat('#c9a15a', { metalness: 0.6, roughness: 0.3 }), 34, 0.15, 0.6, { seg: 8 });
  cyl(g, 0.6, 1.1, 1.1, mat('#fff1c9', { emissive: '#ffcf7a', emissiveIntensity: 0.6, side: THREE.DoubleSide }), 34, 3.6, 0.6, { seg: 24, shadow: false });
  plant(g, world, 6.4, 24.4, 1.2);
  plant(g, world, 34.4, 24.4, 1.0, mat('#4d8fd6'));
  plant(g, world, 6.6, 0.4, 0.9);
  // fireplace on the north wall (glowing hearth, mantel with candles)
  box(g, 6, 3.0, 1.3, mat('#c9b8a6', { roughness: 0.9 }), 25, 0, -1.05, { collide: world, round: 0.05 });
  box(g, 6.6, 0.2, 1.6, WOOD.dark, 25, 3.0, -0.95, { collide: world, round: 0.04 });
  box(g, 3, 1.8, 0.1, mat('#2b1a14'), 25, 0.2, -0.38, { round: 0 });
  box(g, 2.6, 0.6, 0.12, mat('#ff9a3c', { emissive: '#ff7a1a', emissiveIntensity: 2 }), 25, 0.3, -0.36, { round: 0.1 });
  for (const x of [23, 25, 27]) candle(g, x, 3.2, -1.0);
  const fireLight = new THREE.PointLight('#ff9a4a', 18, 9, 1.8); fireLight.position.set(25, 1.0, 0.8); g.add(fireLight);
  // tall bookshelf on the west wall + reading armchair
  bookcase(g, world, 5.3, 6.9, 0.5, 7.5, 5.0, 'x+');
  box(g, 2.4, 1.25, 2.4, mat('#4d8fd6'), 9.8, 0, 3.2, { collide: world, round: 0.2 });
  box(g, 0.55, 1.2, 2.4, mat('#4d8fd6'), 8.85, 1.25, 3.2, { collide: world, round: 0.22 });
  cushion(g, 9.4, 1.3, 3.2, '#f2b631', Math.PI / 2);
  // toy blocks (low hops) and a toy box
  for (const [x, z, h, c] of [[24, 6.5, 0.7, '#e0533d'], [25.2, 6.6, 0.7, '#4d8fd6'], [24.6, 6.4, 1.4, '#f2b631']]) box(g, 1.0, 0.7, 1.0, mat(c), x, h - 0.7, z, { collide: world, round: 0.1 });
  // bean bag + toy box to make the room feel lived-in
  sphere(g, 1.0, mat('#f2b631'), 30.5, 0.75, 6, { scale: [1.1, 0.75, 1.1] });
  crate(g, world, 9.5, 23.8, 2.4, 1.6, 1.1, '#e07b39');
  picture(g, 'x', -2, 28, 3.0, 3.0, 2.0, ['#ffd7a8', '#e8a06a', '#fff6d8', '#a65a3a'], 1);
  picture(g, 'z', 5, 20, 3.0, 2.6, 1.8, ['#cfe8f7', '#7fbf4d', '#ffcc55'], 1);
  placeCheese(g, 'living');
}

// ─────────────────────────── BATHROOM & LAUNDRY (hiding room, no cheese) ───────────────────────────
export function buildBathroom(world, g) {
  const porcelain = mat('#fbfbf8', { roughness: 0.25 });
  const chrome = mat('#d4dadf', { metalness: 0.7, roughness: 0.25 });
  const gold = mat('#d9b25a', { metalness: 0.6, roughness: 0.35 });

  // Claw-foot tub — raised, mice hide underneath
  const tx = -29.7, tz = 23.75, L = 10, W = 3.7;
  for (const dx of [-4.3, 4.3]) for (const dz of [-1.35, 1.35]) sphere(g, 0.3, gold, tx + dx, 0.35, tz + dz, { scale: [1, 1.3, 1] });
  box(g, L, 0.35, W, porcelain, tx, 0.9, tz, { collide: world, round: 0.15 });
  box(g, L, 1.8, 0.3, porcelain, tx, 0.9, tz - W / 2 + 0.15, { collide: world, round: 0.14 });
  box(g, L, 1.8, 0.3, porcelain, tx, 0.9, tz + W / 2 - 0.15, { collide: world, round: 0.14 });
  box(g, 0.3, 1.8, W, porcelain, tx - L / 2 + 0.15, 0.9, tz, { collide: world, round: 0.14 });
  box(g, 0.3, 1.8, W, porcelain, tx + L / 2 - 0.15, 0.9, tz, { collide: world, round: 0.14 });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(L - 0.6, W - 0.6), mat('#8fd3f0', { roughness: 0.05, transparent: true, opacity: 0.8 }));
  water.rotation.x = -Math.PI / 2; water.position.set(tx, 2.2, tz); g.add(water);
  for (let i = 0; i < 7; i++) sphere(g, 0.25 + (i % 3) * 0.08, mat('#ffffff', { roughness: 0.9 }), tx + 2.5 + Math.cos(i) * 0.9, 2.3, tz + Math.sin(i * 2) * 0.7, { shadow: false });
  box(g, 0.2, 0.9, 0.2, chrome, tx - L / 2 + 0.4, 2.6, tz, { round: 0.08 });
  box(g, 0.7, 0.18, 0.18, chrome, tx - L / 2 + 0.7, 3.35, tz, { round: 0.08 });
  const duck = mat('#ffd23f');
  sphere(g, 0.32, duck, tx + 4.3, 2.95, tz + 1.5, { scale: [1.2, 0.8, 1] });
  sphere(g, 0.2, duck, tx + 4.6, 3.3, tz + 1.5);
  sphere(g, 0.09, mat('#f08a24'), tx + 4.82, 3.27, tz + 1.5, { scale: [1.4, 0.6, 1] });
  // shower curtain on a rod
  box(g, L, 0.08, 0.08, chrome, tx, 5.2, tz - W / 2 - 0.1, { round: 0, shadow: false });
  for (let k = 0; k < 6; k++) box(g, 0.5, 3.2, 0.12, mat(k % 2 ? '#bfe3f2' : '#ffffff', { roughness: 0.9 }), tx - L / 2 + 0.4 + k * 0.45, 2.0, tz - W / 2 - 0.1 + (k % 2) * 0.05, { round: 0.06 });

  // Toilet (west wall)
  box(g, 0.9, 1.9, 2.2, porcelain, -35.2, 1.7, 4, { collide: world, round: 0.2 });
  box(g, 1.0, 0.2, 2.3, porcelain, -35.2, 3.6, 4, { round: 0.08 });
  cyl(g, 0.5, 0.6, 1.4, porcelain, -33.9, 0, 4, { collide: world, seg: 20, colliderScale: 1 });
  cyl(g, 0.85, 0.75, 0.3, porcelain, -33.7, 1.4, 4, { collide: world, seg: 24 });
  cyl(g, 0.88, 0.88, 0.08, mat('#9fd3e3'), -33.7, 1.72, 4, { seg: 24 });
  // toilet-roll pyramid (a cute hiding spot)
  for (const [dx, dy] of [[-0.4, 0], [0.4, 0], [0, 0.7]]) cyl(g, 0.35, 0.35, 0.7, mat('#ffffff', { roughness: 0.9 }), -34.6 + dx, dy, 7.0, { seg: 16 });

  // Pedestal sink + mirror (north wall)
  cyl(g, 0.35, 0.5, 2.5, porcelain, -18, 0, -1.0, { collide: world, seg: 16, colliderScale: 1 });
  box(g, 2.4, 0.5, 1.4, porcelain, -18, 2.5, -1.0, { collide: world, round: 0.2 });
  box(g, 0.15, 0.6, 0.15, chrome, -18, 3.0, -1.5, { round: 0.06 });
  box(g, 2.2, 2.0, 0.08, mat('#dff3fb', { roughness: 0.05, metalness: 0.8 }), -18, 3.6, -1.62, { round: 0.02 });
  box(g, 2.5, 2.3, 0.05, gold, -18, 3.45, -1.68, { round: 0.04 });

  // Laundry corner: washer + dryer + baskets (things to duck behind)
  for (const [x, c] of [[-11.4, '#f4f4f0'], [-8.9, '#e9eef2']]) {
    box(g, 2.4, 2.6, 2.4, mat(c, { roughness: 0.35 }), x, 0, -0.5, { collide: world, round: 0.15 });
    const door = cyl(g, 0.8, 0.8, 0.1, mat('#9fb8c8', { roughness: 0.1, metalness: 0.3 }), x, 1.3, 0.72, { seg: 28 });
    door.rotation.x = Math.PI / 2; door.position.y = 1.3;
  }
  cyl(g, 1.0, 0.85, 1.7, mat('#c9a46a', { roughness: 1 }), -14.5, 0, 4, { collide: world, seg: 20 });
  sphere(g, 0.7, mat('#9fd3e3'), -14.5, 1.7, 4, { scale: [1.2, 0.5, 1.1] });
  cyl(g, 0.9, 0.8, 1.5, mat('#bfa070', { roughness: 1 }), -10, 0, 18, { collide: world, seg: 20 });
  // Bathroom cabinet + towel shelf
  box(g, 1.3, 3.6, 4, porcelain, -5.95, 0, 5, { collide: world, round: 0.1 });
  box(g, 1.0, 0.3, 1.4, mat('#f2b631'), -5.95, 3.6, 4.4, { round: 0.12 });
  box(g, 1.0, 0.3, 1.4, mat('#e07b39'), -5.95, 3.9, 4.5, { round: 0.12 });
  for (const z of [11, 12.4]) box(g, 0.12, 1.6, 0.9, mat(z > 12 ? '#f2b631' : '#d9534f'), -35.55, 2.1, z, { round: 0.05 });
  // glass shower stall next to the tub
  const glass = mat('#d6eef5', { roughness: 0.05, transparent: true, opacity: 0.35 });
  box(g, 3.6, 0.2, 3.6, porcelain, -21.8, 0, 23.7, { collide: world, round: 0.06 });
  box(g, 0.08, 4.6, 3.6, glass, -23.6, 0.2, 23.7, { collide: world, round: 0, shadow: false });
  box(g, 3.6, 4.6, 0.08, glass, -21.8, 0.2, 21.9, { collide: world, round: 0, shadow: false });
  cyl(g, 0.25, 0.25, 0.08, chrome, -20.4, 4.4, 25.2, { seg: 14 });
  // vanity unit with towels, a drying rack and laundry piles (soft cover to duck behind)
  box(g, 5, 2.4, 1.6, mat('#9fd3e3', { roughness: 0.5 }), -23.2, 0, -0.9, { collide: world, round: 0.08 });   // clear of the x = -28 mouse hole
  box(g, 5.2, 0.15, 1.7, porcelain, -23.2, 2.4, -0.9, { round: 0.05 });
  for (const x of [-24.7, -21.7]) box(g, 1.2, 0.08, 1.0, mat('#cfe8ef', { roughness: 0.2 }), x, 2.55, -0.9, { round: 0.03 });
  for (const dz of [-1.6, 1.6]) box(g, 0.08, 2.4, 0.08, chrome, -17, 0, 10 + dz, { round: 0 });
  for (const y of [0.9, 1.6, 2.3]) box(g, 0.06, 0.06, 3.2, chrome, -17, y, 10, { round: 0 });
  for (const [y, c] of [[1.6, '#f2b631'], [2.3, '#9fd3e3']]) box(g, 0.1, 0.9, 1.4, mat(c), -17, y - 0.9, 9.6, { round: 0.04 });
  for (const [x, z, c] of [[-8.6, 3.2, '#f2b631'], [-9.6, 3.8, '#9fd3e3'], [-12, 14, '#e8a0a8'], [-13, 14.6, '#ffffff']]) sphere(g, 0.8, mat(c, { roughness: 1 }), x, 0.4, z, { scale: [1.2, 0.5, 1.0] });
  world.addCollider(-10.6, 0, 2.2, -7.6, 0.7, 4.8, 'laundry');
  world.addCollider(-14.2, 0, 13.1, -10.9, 0.7, 15.5, 'laundry');
  box(g, 1.3, 4.2, 3.2, porcelain, -5.95, 0, 21, { collide: world, round: 0.1 });            // tall towel cabinet
  box(g, 1.6, 0.6, 1.6, mat('#e9e4dc'), -24, 0, 12, { collide: world, round: 0.12 });         // bath stool
  rug(g, -24, 8, 7, 5, texMat(rugPattern('#d6eef5', '#4d8fd6', '#ffffff')), true);
  rug(g, -29.7, 20.6, 5, 1.8, texMat(stripes('#4d8fd6', '#9fd3e3', 12)));
  rug(g, -18, 1.4, 3, 1.6, mat('#8fd3c0'), true);
  plant(g, world, -6.3, 24.4, 1.0, mat('#ffffff'));
  plant(g, world, -20, 24.6, 0.8, mat('#9fd3e3'));
}

// ─────────────────────────── HALLWAY (Route A) ───────────────────────────
export function buildHallway(world, g) {
  rug(g, 0, -2, 3.6, 50, texMat(stripes('#b8443b', '#d9744f', 26)));
  table(g, world, -3.9, -6, 1.4, 3.6, 2.6, { top: WOOD.dark, leg: WOOD.dark, legR: 0.12 });
  cyl(g, 0.3, 0.2, 0.9, mat('#4d8fd6', { roughness: 0.3 }), -3.9, 2.6, -6.5, { seg: 14 });
  // a stack of old books beside the console table: the step up to cheese H1
  box(g, 1.15, 0.65, 1.0, mat('#8e6cc2'), -3.9, 0, -8.6, { collide: world, round: 0.05 });
  box(g, 1.05, 0.65, 0.92, mat('#d9534f'), -3.88, 0.65, -8.6, { collide: world, round: 0.05 });
  for (const [y, c] of [[0.62, '#fff6e0'], [1.27, '#fff6e0']]) box(g, 0.95, 0.04, 0.86, mat(c), -3.98, y, -8.6);
  placeCheese(g, 'hallway');
  for (let i = 0; i < 5; i++) sphere(g, 0.18, mat(['#e0533d', '#f2b631', '#f7d6e0', '#ffffff', '#e07b39'][i]), -3.9 + Math.cos(i * 1.3) * 0.25, 3.7 + (i % 2) * 0.15, -6.5 + Math.sin(i * 1.3) * 0.25);
  // Grandfather clock (it ticks — see main.js CLOCK_POS)
  box(g, 1.1, 5.2, 1.4, WOOD.dark, 4.05, 0, 2, { collide: world, round: 0.08 });
  cyl(g, 0.5, 0.5, 0.06, mat('#fff8e7'), 3.48, 4.0, 2, { seg: 24 }).rotation.z = Math.PI / 2;
  box(g, 0.05, 1.8, 0.7, mat('#f2d39a', { metalness: 0.5, roughness: 0.3 }), 3.48, 1.2, 2, { round: 0.02 });
  // Coat rack + umbrella stand near the jail
  cyl(g, 0.5, 0.6, 0.15, WOOD.dark, 3.7, 0, -21, { collide: world });
  cyl(g, 0.1, 0.1, 4.8, WOOD.dark, 3.7, 0.15, -21, { seg: 8 });
  sphere(g, 0.7, mat('#4d8fd6'), 3.7, 4.1, -20.7, { scale: [0.9, 1.4, 0.6] });
  cyl(g, 0.45, 0.4, 1.4, mat('#3f8f8a'), -3.8, 0, -21, { collide: world, seg: 16 });
  // hallway bench
  box(g, 1.2, 1.1, 3.2, WOOD.mid, -4.0, 0, 18, { collide: world, round: 0.08 });
  for (const z of [-14, 8, -26]) picture(g, 'z', z === 8 ? 5 : -5, z === 8 ? 6 : z, 2.8, 2.0, 1.4, ['#cfe8f7', '#7fbf4d', '#ffcc55'], z === 8 ? -1 : 1);
  plant(g, world, -3.9, 24.6, 0.9);
  plant(g, world, 3.9, 24.6, 0.9, mat('#4d8fd6'));
}

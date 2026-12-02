import * as THREE from 'three';
import { box, cyl, sphere, textPlane } from './builder.js';
import { mat, texMat, woodPlanks } from './materials.js';
import { cheeseWedge } from './props.js';
import { ROUTES, JAIL, TUNNELS, BASE } from './layout.js';

export const MOUSE_TEAM = [
  { name: 'Pip',    color: '#ff7a9a', accessory: 'scarf' },
  { name: 'Nib',    color: '#9b6cd6', accessory: 'cap' },
  { name: 'Squeak', color: '#3cc4a0', accessory: 'bow' },
];

function routeSign(g, letter, color, x, y, z, rotY, size = 0.9) {
  const p = textPlane(letter, { w: size, h: size * 0.7, bg: color, fg: '#ffffff', border: '#ffffff', font: 'bold 150px "Trebuchet MS", sans-serif' });
  p.position.set(x, y, z);
  p.rotation.y = rotY;
  g.add(p);
  return p;
}

export function buildBaseAndTunnels(world, g) {
  const TW = TUNNELS.west, TN = TUNNELS.north, TS = TUNNELS.south;
  const cx = (TW.x0 + TW.x1) / 2, cz = (TN.z0 + TN.z1) / 2, sz = (TS.z0 + TS.z1) / 2; // tunnel centre lines

  // ───────────── Route C: wall-cavity tunnels ─────────────
  const plank = texMat(woodPlanks('#8a6a4a', 4));
  plank.map.repeat.set(14, 1);
  const H = 1.8;
  const outer = (x, z, w, d) => box(g, w, H, d, plank, x, 0, z, { collide: world, round: 0.05, tag: 'tunnel' });
  outer((TW.x0 - 0.6 + TN.x1 + 0.6) / 2, TN.z0 - 0.3, TN.x1 - TW.x0 + 1.2, 0.6);     // north outer wall
  outer(TN.x1 + 0.3, cz, 0.6, TN.z1 - TN.z0);                                        // north end cap
  outer(TW.x0 - 0.3, (TN.z0 - 0.6 + TS.z1 + 0.6) / 2, 0.6, TS.z1 - TN.z0 + 1.2);     // west outer wall
  outer((TW.x0 - 0.6 + TS.x1) / 2, TS.z1 + 0.3, TS.x1 - TW.x0 + 0.6, 0.6);           // south leg outer wall

  // obstacles → narrow passages (pipes to hop, crates to squeeze past)
  const pipeMat = mat('#c9824a', { metalness: 0.6, roughness: 0.35 });
  const crateM = mat('#b58a52');
  const pipeAcross = (x, z, alongX, len) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, len, 14), pipeMat);
    m.rotation[alongX ? 'z' : 'x'] = Math.PI / 2;
    m.position.set(x, 0.32, z); m.castShadow = true; g.add(m);
    if (alongX) world.addCollider(x - len / 2, 0, z - 0.3, x + len / 2, 0.62, z + 0.3, 'pipe');
    else world.addCollider(x - 0.3, 0, z - len / 2, x + 0.3, 0.62, z + len / 2, 'pipe');
  };
  pipeAcross(cx, -6, true, 2.3);
  pipeAcross(cx, 22, true, 2.3);
  pipeAcross(8, cz, false, 2.3);
  pipeAcross(-26, sz, false, 2.3);
  box(g, 1.1, 1.0, 2.0, crateM, TW.x0 + 0.55, 0, 6, { collide: world, round: 0.06 });
  box(g, 1.1, 1.0, 2.0, crateM, TW.x1 - 0.55, 0, -24, { collide: world, round: 0.06 });
  box(g, 2.0, 0.9, 1.0, mat('#f7f7f2'), -8, 0, TN.z0 + 0.55, { collide: world, round: 0.08 });  // sugar cubes
  box(g, 0.9, 0.9, 0.9, mat('#f7f7f2'), -7.6, 0.9, TN.z0 + 0.5, { round: 0.08 });
  cyl(g, 0.55, 0.55, 0.9, mat('#e0533d'), -20, 0, cz + 0.4, { collide: world, seg: 18 });   // thread spool
  cyl(g, 0.75, 0.75, 0.12, WOOD_DARK(), -20, 0, cz + 0.4, { seg: 18 });
  cyl(g, 0.75, 0.75, 0.12, WOOD_DARK(), -20, 0.85, cz + 0.4, { seg: 18 });

  // copper pipe along the outer walls + fairy lights
  const bulbGeo = new THREE.SphereGeometry(0.09, 8, 6);
  const bulbs = [mat('#bfe0ff', { emissive: '#6fb4ff', emissiveIntensity: 2.5 }), mat('#fff0b0', { emissive: '#ffd36a', emissiveIntensity: 2.5 })];
  const runs = [
    { from: [TW.x0 + 0.1, TN.z0 + 0.1], to: [TN.x1 - 0.1, TN.z0 + 0.1] },
    { from: [TW.x0 + 0.1, TN.z0 + 0.1], to: [TW.x0 + 0.1, TS.z1 - 0.1] },
    { from: [TW.x0 + 0.1, TS.z1 - 0.1], to: [TS.x1 - 0.1, TS.z1 - 0.1] },
  ];
  let k = 0;
  for (const r of runs) {
    const [x0, z0] = r.from, [x1, z1] = r.to;
    const len = Math.hypot(x1 - x0, z1 - z0);
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, len, 10), pipeMat);
    pipe.position.set((x0 + x1) / 2, 1.45, (z0 + z1) / 2);
    if (x1 !== x0) pipe.rotation.z = Math.PI / 2; else pipe.rotation.x = Math.PI / 2;
    g.add(pipe);
    for (let t = 1; t < len; t += 2.4) {
      const b = new THREE.Mesh(bulbGeo, bulbs[k++ % 2]);
      b.position.set(x0 + (x1 - x0) * (t / len), 1.62 + Math.sin(t) * 0.05, z0 + (z1 - z0) * (t / len));
      g.add(b);
    }
  }
  const beam = mat('#6b4c32');
  for (let x = TW.x1 + 3; x < TN.x1 - 1; x += 6) box(g, 0.3, 0.25, TN.z1 - TN.z0 + 0.6, beam, x, 1.8, cz, { round: 0.03 });
  for (let z = TN.z1 + 4; z < TS.z0 - 1; z += 6) box(g, TW.x1 - TW.x0 + 0.6, 0.25, 0.3, beam, cx, 1.8, z, { round: 0.03 });

  // ───────────── Mouse base ─────────────
  const bw = texMat(woodPlanks('#c48d55', 6)); bw.map.repeat.set(8, 1);
  const BH = 2.4, W0 = BASE.minX, W1 = BASE.maxX, Z1 = BASE.maxZ, Z0 = BASE.minZ + 0.3, hz = BASE.holeZ;
  box(g, W1 - W0 + 0.6, BH, 0.6, bw, 0, 0, Z1, { collide: world, round: 0.05, camBlock: true });          // south
  box(g, 0.6, BH, Z1 - Z0 + 0.3, bw, W1, 0, (Z0 + Z1) / 2, { collide: world, round: 0.05, camBlock: true }); // east
  // west wall with the Route C entrance
  box(g, 0.6, BH, hz - 0.65 - Z0, bw, W0, 0, (Z0 + hz - 0.65) / 2, { collide: world, round: 0.02, camBlock: true });
  box(g, 0.6, BH - 1.1, 1.3, bw, W0, 1.1, hz, { collide: world, round: 0.02, camBlock: true });
  box(g, 0.6, BH, Z1 + 0.3 - (hz + 0.65), bw, W0, 0, (hz + 0.65 + Z1 + 0.3) / 2, { collide: world, round: 0.05, camBlock: true });
  const cFrame = mat(ROUTES.C.color);
  box(g, 0.7, 0.14, 1.6, cFrame, W0, 1.1, hz, { round: 0.03 });
  for (const dz of [-0.73, 0.73]) box(g, 0.7, 1.1, 0.14, cFrame, W0, 0, hz + dz, { round: 0.03 });

  // Delivery counters — bottle caps with flags, one per mouse
  const counters = [];
  MOUSE_TEAM.forEach((m, i) => {
    const x = BASE.counterX[i], z = BASE.counterZ;
    const cap = mat(m.color, { roughness: 0.35, metalness: 0.3 });
    cyl(g, 1.15, 1.15, 0.45, cap, x, 0, z, { collide: world, seg: 28, colliderScale: 0.75 });
    for (let a = 0; a < 21; a++) {
      const ang = (a / 21) * Math.PI * 2;
      box(g, 0.14, 0.45, 0.14, cap, x + Math.cos(ang) * 1.17, 0, z + Math.sin(ang) * 1.17, { round: 0.04, shadow: false });
    }
    cyl(g, 0.05, 0.05, 2.0, mat('#e8d2a8'), x + 0.8, 0.45, z + 0.3, { seg: 6 });
    const flag = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.6, 0), new THREE.Vector3(0.9, -0.3, 0),
    ]), mat(m.color, { side: THREE.DoubleSide }));
    flag.geometry.computeVertexNormals();
    flag.position.set(x + 0.8, 2.4, z + 0.3);
    g.add(flag);
    const sign = textPlane(m.name, { w: 1.6, h: 0.55, bg: '#fff6e0', fg: m.color, border: m.color, font: 'bold 110px "Trebuchet MS", sans-serif' });
    sign.position.set(x, 1.3, z + 1.55); sign.rotation.y = Math.PI; g.add(sign);
    box(g, 0.1, 1.05, 0.1, mat('#e8d2a8'), x, 0, z + 1.6, { round: 0.03 });
    const pile = new THREE.Group(); pile.position.set(x, 0.45, z); g.add(pile);
    counters.push({ x, z, pile, mouse: m });
  });

  // Cheese storage crate, matchbox bed, spool table, lantern
  box(g, 2.4, 1.0, 1.8, mat('#b58a52'), 13, 0, 32.4, { collide: world, round: 0.06 });
  for (let i = 0; i < 7; i++) {
    const c = cheeseWedge(0.8, { outline: false });
    c.position.set(12.2 + (i % 4) * 0.55, 1.2 + Math.floor(i / 4) * 0.35, 32.2 + (i % 2) * 0.4);
    c.rotation.y = i * 1.7; g.add(c);
  }
  box(g, 2.6, 0.6, 1.5, mat('#d9534f'), -13, 0, 32.6, { collide: world, round: 0.04 });
  box(g, 2.0, 0.15, 1.3, mat('#fff6e0'), -13.2, 0.6, 32.6, { round: 0.07 });
  box(g, 0.5, 0.25, 1.1, mat('#ffffff'), -13.9, 0.7, 32.6, { round: 0.12 });
  cyl(g, 0.7, 0.7, 0.9, mat('#4d8fd6'), -6.5, 0, 28.6, { collide: world, seg: 20 });
  cyl(g, 0.95, 0.95, 0.12, WOOD_DARK(), -6.5, 0.9, 28.6, { seg: 20 });
  cyl(g, 0.95, 0.95, 0.12, WOOD_DARK(), -6.5, 0, 28.6, { seg: 20 });
  for (const a of [0, 2.1, 4.2]) cyl(g, 0.15, 0.12, 0.25, mat('#d4dadf', { metalness: 0.6, roughness: 0.3 }), -6.5 + Math.cos(a) * 0.5, 1.02, 28.6 + Math.sin(a) * 0.5, { seg: 10 });
  cyl(g, 0.25, 0.25, 0.6, mat('#fff1c9', { emissive: '#ffb860', emissiveIntensity: 1.5, transparent: true, opacity: 0.9 }), 0, 0, 33.2, { seg: 14 });

  const title = textPlane('MOUSE BASE', { w: 4.5, h: 0.9, bg: '#ffd24a', fg: '#7a4a26', border: '#7a4a26', font: 'bold 92px "Trebuchet MS", sans-serif' });
  title.position.set(0, 1.25, Z1 - 0.32); title.rotation.y = Math.PI; g.add(title);

  // Route letter plaques — inside the base and at every entrance in the house
  const S = 26;
  routeSign(g, 'A', ROUTES.A.color, 0, 1.6, S + 0.31, 0);
  routeSign(g, 'B', ROUTES.B.color, 13, 1.6, S + 0.31, 0);
  routeSign(g, 'C', ROUTES.C.color, W0 + 0.31, 1.75, hz, Math.PI / 2, 0.8);
  routeSign(g, 'A', ROUTES.A.color, 0, 1.6, S - 0.31, Math.PI);
  routeSign(g, 'B', ROUTES.B.color, 13, 1.6, S - 0.31, Math.PI);
  routeSign(g, 'C', ROUTES.C.color, -35.69, 1.6, -20, Math.PI / 2);
  routeSign(g, 'C', ROUTES.C.color, -35.69, 1.6, 16, Math.PI / 2);
  routeSign(g, 'C', ROUTES.C.color, 24, 1.6, -29.69, 0);

  world.deliveryCounters = counters;
}

function WOOD_DARK() { return mat('#7a4a26'); }

/** Birdcage jail at the north end of the hallway. Bars block everyone; jailed mice are placed inside. */
export function buildJail(world, g, jail = JAIL) {
  const { x, z, half } = jail;
  const metal = mat('#c9a15a', { metalness: 0.7, roughness: 0.3 });
  cyl(g, 1.55, 1.6, 0.22, mat('#7a4a26'), x, 0, z, { seg: 32 });
  const barGeo = new THREE.CylinderGeometry(0.045, 0.045, 2.6, 6);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const b = new THREE.Mesh(barGeo, metal);
    b.position.set(x + Math.cos(a) * 1.4, 1.52, z + Math.sin(a) * 1.4);
    b.castShadow = true; g.add(b);
  }
  for (const y of [0.25, 1.4, 2.8]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.06, 8, 40), metal);
    ring.rotation.x = Math.PI / 2; ring.position.set(x, y, z); g.add(ring);
  }
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1.4, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat('#c9a15a', { metalness: 0.7, roughness: 0.3, wireframe: true }));
  dome.position.set(x, 2.8, z); g.add(dome);
  sphere(g, 0.18, metal, x, 4.25, z);
  const sign = textPlane('JAIL', { w: 1.6, h: 0.6, bg: '#d9534f', fg: '#ffffff', border: '#ffffff', font: 'bold 120px "Trebuchet MS", sans-serif' });
  sign.position.set(x, 3.4, z + 1.45); g.add(sign);
  const sign2 = sign.clone(); sign2.position.set(x, 3.4, z - 1.45); sign2.rotation.y = Math.PI; g.add(sign2);
  // square ring of colliders around the bars
  const t = 0.15;
  world.addCollider(x - half - t, 0, z - half - t, x + half + t, 3, z - half, 'jail');
  world.addCollider(x - half - t, 0, z + half, x + half + t, 3, z + half + t, 'jail');
  world.addCollider(x - half - t, 0, z - half, x - half, 3, z + half, 'jail');
  world.addCollider(x + half, 0, z - half, x + half + t, 3, z + half, 'jail');
  // glowing rescue ring on the floor (shown when a teammate is jailed)
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.3, 2.6, 48), new THREE.MeshBasicMaterial({ color: '#7fe08a', transparent: true, opacity: 0.0 }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(x, 0.04, z); g.add(ring);
  world.jailRing = ring;
}

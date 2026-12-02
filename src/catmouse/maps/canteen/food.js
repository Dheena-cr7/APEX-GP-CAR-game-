import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mat } from '../../world/materials.js';
import { cheeseBlob } from '../../world/cheese.js';
// Canteen food: small procedural low-poly models (no external assets), centred on the origin and about the
// size of the House cheese wedge so every existing animation (spinning spot, carried overhead, thrown,
// piles on the delivery shelf) works unchanged. Geometry and materials are shared between copies.

export const FOOD_KINDS = {
  burger:          { name: 'burger',            icon: '🍔' },
  bread:           { name: 'bread slice',       icon: '🍞' },
  pizza:           { name: 'pizza slice',       icon: '🍕' },
  lettuceSandwich: { name: 'lettuce sandwich',  icon: '🥪' },
  vegSandwich:     { name: 'veg sandwich',      icon: '🥪' },
  samosa:          { name: 'samosa',            icon: '🥟' },
  donut:           { name: 'donut',             icon: '🍩' },
};

const M = {
  bun: () => mat('#d98b3a', { roughness: 0.55 }), bunTop: () => mat('#e39a45', { roughness: 0.5 }),
  patty: () => mat('#6b3a1f', { roughness: 0.8 }), cheese: () => mat('#ffc928', { roughness: 0.5 }),
  lettuce: () => mat('#6cc24a', { roughness: 0.7 }), tomato: () => mat('#e0412f', { roughness: 0.5 }),
  seed: () => mat('#fff6dc'), crust: () => mat('#c9823d', { roughness: 0.7 }), crumb: () => mat('#f6e2b0', { roughness: 0.85 }),
  pizzaCheese: () => mat('#ffd54a', { roughness: 0.55 }), pepperoni: () => mat('#b8322a', { roughness: 0.6 }),
  herb: () => mat('#3f8f3a'), cucumber: () => mat('#8fd16a'), carrot: () => mat('#f08a24'),
  samosa: () => mat('#e2a64a', { roughness: 0.6 }), icing: () => mat('#ff8ab8', { roughness: 0.45 }), dough: () => mat('#e7a55c', { roughness: 0.6 }),
  outline: () => mat('#5a3412', { side: THREE.BackSide }),
};

const geos = new Map();
const G = (key, make) => { if (!geos.has(key)) geos.set(key, make()); return geos.get(key); };
function add(g, geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z); o.rotation.set(rx, ry, rz);
  o.castShadow = true; o.receiveShadow = true;
  g.add(o); return o;
}
/** flat extruded shape lying in XZ (thickness along +Y), centred */
function slab(key, shapeFn, depth, bevel = 0.03) {
  return G(key, () => {
    const s = new THREE.Shape(); shapeFn(s);
    const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 8 });
    geo.rotateX(-Math.PI / 2); geo.computeBoundingBox();
    const b = geo.boundingBox; geo.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
    geo.computeVertexNormals();
    return geo;
  });
}
const wavy = (key, r, h, n = 10, amp = 0.05) => G(key, () => {
  const s = new THREE.Shape();
  for (let i = 0; i <= 64; i++) { const a = i / 64 * Math.PI * 2, rr = r + Math.sin(a * n) * amp; if (i) s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  const geo = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 4 });
  geo.rotateX(-Math.PI / 2); return geo;
});
const triShape = (w, d) => s => { s.moveTo(-w / 2, -d / 2); s.lineTo(w / 2, -d / 2); s.lineTo(0, d / 2); s.closePath(); };
const breadShape = s => {                     // a toast slice: square base, puffy rounded top
  s.moveTo(-0.38, -0.4); s.lineTo(0.38, -0.4); s.lineTo(0.38, 0.12);
  s.bezierCurveTo(0.52, 0.2, 0.5, 0.46, 0.25, 0.46); s.bezierCurveTo(0.12, 0.56, -0.12, 0.56, -0.25, 0.46);
  s.bezierCurveTo(-0.5, 0.46, -0.52, 0.2, -0.38, 0.12); s.closePath();
};

const BUILD = {
  burger(g) {
    add(g, G('bunB', () => new THREE.CylinderGeometry(0.46, 0.44, 0.14, 18)), M.bun(), 0, -0.2, 0);
    add(g, G('patty', () => new THREE.CylinderGeometry(0.47, 0.47, 0.12, 18)), M.patty(), 0, -0.07, 0);
    add(g, G('chs', () => new THREE.BoxGeometry(0.78, 0.03, 0.78)), M.cheese(), 0, 0.0, 0, 0, Math.PI / 4, 0);
    add(g, wavy('lett', 0.5, 0.04, 9, 0.05), M.lettuce(), 0, 0.02, 0);
    add(g, G('tom', () => new THREE.CylinderGeometry(0.36, 0.36, 0.05, 14)), M.tomato(), 0, 0.08, 0);
    const top = add(g, G('bunT', () => new THREE.SphereGeometry(0.47, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2)), M.bunTop(), 0, 0.1, 0);
    top.scale.y = 0.62;
    const seed = G('seed', () => new THREE.SphereGeometry(0.035, 6, 4));
    for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.12 + (i % 3) * 0.1; add(g, seed, M.seed(), Math.cos(a) * r, 0.1 + Math.sqrt(Math.max(0, 0.47 ** 2 - r * r)) * 0.62, Math.sin(a) * r).scale.set(1.4, 0.6, 1); }
  },
  bread(g) {
    const slice = add(g, slab('bread', breadShape, 0.14, 0.03), M.crust(), 0, -0.06, 0);
    const inner = add(g, slab('breadIn', s => { s.moveTo(-0.33, -0.35); s.lineTo(0.33, -0.35); s.lineTo(0.33, 0.12); s.bezierCurveTo(0.45, 0.2, 0.42, 0.4, 0.22, 0.4); s.bezierCurveTo(0.1, 0.48, -0.1, 0.48, -0.22, 0.4); s.bezierCurveTo(-0.42, 0.4, -0.45, 0.2, -0.33, 0.12); s.closePath(); }, 0.02, 0), M.crumb(), 0, 0.12, 0);
    slice.scale.set(1.15, 1, 1.15); inner.scale.set(1.15, 1, 1.15);
  },
  pizza(g) {
    add(g, slab('pz', triShape(0.86, 1.0), 0.07, 0.02), M.crust(), 0, -0.1, 0);
    add(g, slab('pzc', triShape(0.74, 0.86), 0.03, 0.01), M.pizzaCheese(), 0, -0.01, 0.04);
    add(g, G('crust', () => new THREE.CapsuleGeometry(0.07, 0.78, 3, 8)), M.crust(), 0, -0.02, -0.46, 0, 0, Math.PI / 2);
    const pep = G('pep', () => new THREE.CylinderGeometry(0.08, 0.08, 0.03, 12));
    for (const [x, z] of [[-0.15, -0.22], [0.16, -0.24], [0, 0.02], [0.02, -0.38], [-0.04, 0.24]]) add(g, pep, M.pepperoni(), x, 0.035, z);
    const herb = G('herb', () => new THREE.BoxGeometry(0.06, 0.02, 0.03));
    for (const [x, z, r] of [[-0.05, -0.12, 0.5], [0.12, -0.05, 1.3], [-0.1, -0.32, 2.1], [0.08, 0.15, 0.2]]) add(g, herb, M.herb(), x, 0.03, z, 0, r, 0);
  },
  lettuceSandwich(g) {
    const bread = slab('sw', triShape(0.95, 0.85), 0.11, 0.035), filling = slab('swL', triShape(1.08, 0.97), 0.05, 0);
    add(g, bread, M.crumb(), 0, -0.2, 0);
    const l = add(g, filling, M.lettuce(), 0, -0.06, 0); l.rotation.y = 0.05;
    add(g, slab('swT', triShape(0.82, 0.72), 0.03, 0), M.tomato(), 0, -0.01, 0.02);
    add(g, bread, M.crumb(), 0, 0.03, 0);
    add(g, slab('swC', triShape(1.0, 0.9), 0.02, 0), M.crust(), 0, 0.16, 0).scale.set(0.98, 1, 0.98);
  },
  vegSandwich(g) {
    const bread = G('vsB', () => new THREE.BoxGeometry(0.9, 0.11, 0.62));
    add(g, bread, M.crumb(), 0, -0.17, 0);
    add(g, G('vsL', () => new THREE.BoxGeometry(0.98, 0.04, 0.7)), M.lettuce(), 0, -0.095, 0);
    const disc = G('vsD', () => new THREE.CylinderGeometry(0.11, 0.11, 0.05, 10));
    for (let i = 0; i < 4; i++) add(g, disc, i % 2 ? M.cucumber() : M.tomato(), -0.33 + i * 0.22, -0.05, (i % 2 ? 0.1 : -0.1)).rotation.z = 0;
    add(g, G('vsC', () => new THREE.BoxGeometry(0.86, 0.04, 0.6)), M.carrot(), 0, -0.01, 0);
    add(g, bread, M.crumb(), 0, 0.07, 0);
    add(g, G('vsT', () => new THREE.BoxGeometry(0.92, 0.02, 0.64)), M.crust(), 0, 0.13, 0);
  },
  samosa(g) {
    const s = add(g, G('sam', () => { const c = new THREE.ConeGeometry(0.5, 0.62, 3, 1); c.computeVertexNormals(); return c; }), M.samosa(), 0, 0, 0);
    s.rotation.set(-Math.PI / 2 + 0.35, 0, 0); s.scale.set(1, 1, 0.55);
    const r = G('samR', () => new THREE.TorusGeometry(0.42, 0.035, 5, 3));
    add(g, r, M.crust(), 0, -0.05, 0.02, Math.PI / 2, 0, Math.PI / 6).scale.set(1, 1, 0.6);
  },
  donut(g) {
    add(g, G('dn', () => new THREE.TorusGeometry(0.33, 0.16, 10, 20)), M.dough(), 0, -0.04, 0, Math.PI / 2);
    add(g, G('dnI', () => { const t = new THREE.TorusGeometry(0.33, 0.15, 8, 20, Math.PI * 2); t.scale(1, 1, 0.55); return t; }), M.icing(), 0, 0.03, 0, Math.PI / 2);
    const sp = G('spr', () => new THREE.CapsuleGeometry(0.015, 0.06, 2, 4));
    const cols = ['#ffffff', '#5bc0eb', '#fde74c', '#9bc53d', '#c3423f'];
    for (let i = 0; i < 14; i++) {
      const a = i * 0.45, r = 0.33 + Math.sin(i * 1.7) * 0.07;
      add(g, sp, mat(cols[i % cols.length]), Math.cos(a) * r, 0.11, Math.sin(a) * r, Math.PI / 2, 0, a * 2.1);
    }
  },
};

let glowMat = null;
function glowSprite(size) {
  if (!glowMat) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,236,170,0.8)'); gr.addColorStop(0.38, 'rgba(255,200,90,0.3)'); gr.addColorStop(1, 'rgba(255,180,40,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    glowMat = new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0.7 });
  }
  const s = new THREE.Sprite(glowMat); s.scale.setScalar(size); s.renderOrder = 2; return s;
}

// Each model is built from a few coloured parts, then baked into ONE mesh with vertex colours, so a piece of food
// costs one draw call (34 spots + carried, dropped and stacked pieces stay cheap on phones).
const baked = new Map();
let bakedMat = null;
function bakedGeometry(kind) {
  if (baked.has(kind)) return baked.get(kind);
  const tmp = new THREE.Group();
  (BUILD[kind] || BUILD.burger)(tmp);
  tmp.updateMatrixWorld(true);
  const parts = [];
  tmp.traverse(o => {
    if (!o.isMesh) return;
    let q = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k);
    if (!q.attributes.uv) q.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(q.attributes.position.count * 2), 2));
    q.applyMatrix4(o.matrixWorld);
    const c = o.material.color, n = q.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    q.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    parts.push(q);
  });
  const geo = mergeGeometries(parts, false);
  parts.forEach(q => q.dispose());
  geo.computeBoundingSphere();
  baked.set(kind, geo);
  return geo;
}

/** One food model. scale ≈ cheeseWedge scale. opts.glow = halo size (adds userData.glow like the cheese). */
export function foodMesh(kind, scale = 1, { glow = 0 } = {}) {
  const g = new THREE.Group(); g.name = 'food';
  bakedMat ||= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  const m = new THREE.Mesh(bakedGeometry(kind), bakedMat);
  m.castShadow = true; m.receiveShadow = true;
  g.add(m);
  if (glow) { const s = glowSprite(glow); g.add(s); g.userData.glow = s; }
  g.userData.kind = kind;
  g.scale.setScalar(scale * 0.72);
  return g;
}

/** A food spot: plate + floating food + soft ring, the same structure as the House cheese spot. */
export function foodSpot(parent, x, z, y, kind, ringColor = '#ffd84a') {
  const grp = new THREE.Group(); grp.position.set(x, y, z);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.8, 32), new THREE.MeshBasicMaterial({ color: ringColor, transparent: true, opacity: 0.55 }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; grp.add(ring);
  const plate = new THREE.Mesh(G('plate', () => new THREE.CylinderGeometry(0.58, 0.5, 0.07, 24)), mat('#ffffff', { roughness: 0.3 }));
  plate.position.y = 0.045; plate.receiveShadow = true; grp.add(plate);
  const food = foodMesh(kind, 1.15, { glow: 2.4 }); food.position.y = 0.62; grp.add(food);
  const blob = cheeseBlob(1.15); blob.position.y = 0.09; grp.add(blob);
  grp.userData = { cheese: food, ring, blob, kind: 'cheeseSpot', food: kind };
  parent.add(grp);
  return grp;
}

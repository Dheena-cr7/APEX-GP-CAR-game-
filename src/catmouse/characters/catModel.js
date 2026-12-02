import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// ─────────────────────────────────────────────────────────────
//  "WHISKERS" — the alley-boss tomcat. Model + skeleton, built in code (no files to download).
//
//  Look: a chunky smoky-grey tom with darker tabby stripes, broad shoulders, heavy jowls, white
//  "boxing-glove" front paws, amber eyes with slit pupils under heavy brows, a notched left ear,
//  a scar over the right eye, one fang poking out of a smug grin, a thick tail with a crooked tip
//  and a red polka-dot bandana. Smooth stylised shapes + a thin ink outline.
//
//  Skeleton: real THREE.Bones in one THREE.Skeleton. Body, neck, legs and tail are single lofted
//  surfaces whose vertices are blended between neighbouring bones, so they bend smoothly. Head
//  details ride rigidly on the head / jaw / ear / eyelid / brow bones.
//  Cost: ONE skinned mesh (+ one outline mesh) for the whole cat; stripes and bandana dots are drawn
//  by the shader (no textures), so it is cheap on phones.
// ─────────────────────────────────────────────────────────────

const C = {
  fur: '#6b7486', furDark: '#424957', cream: '#efe6d6', glove: '#fbf6ee', nose: '#8d4f5c', earIn: '#d99ba3',
  mouth: '#4f1c2a', tongue: '#e0707e', fang: '#fffaf0', eye: '#ffb51f', eyeRim: '#d9620c', pupil: '#14110f',
  white: '#ffffff', ink: '#1f1714', bandana: '#d6392b', scar: '#c98f93', whisker: '#f4efe6', claw: '#f3ead8', pad: '#c77d88',
};
const col = hex => new THREE.Color(hex);

// ── bones ───────────────────────────────────────────────────────
function makeSkeleton() {
  const bones = [], byName = {};
  const B = (name, parent, x, y, z, rot) => {
    const b = new THREE.Bone(); b.name = name; b.position.set(x, y, z);
    if (rot) b.rotation.set(...rot);
    if (parent) parent.add(b);
    bones.push(b); byName[name] = b; return b;
  };
  const yaw = B('yaw', null, 0, 0, 0);
  const rig = B('rig', yaw, 0, 0, 0);
  const spine = B('spine', rig, 0, 0.92, 0);
  const chest = B('chest', spine, 0, 0, 0.08);
  const hips = B('hips', spine, 0, 0, -0.08);
  const neck = B('neck', chest, 0, 0.2, 0.47);
  const head = B('head', neck, 0, 0.36, 0.15);
  B('jaw', head, 0, -0.2, 0.26);
  B('knot', neck, 0, 0.0, -0.27);
  for (const s of [-1, 1]) {
    const S = s < 0 ? 'L' : 'R';
    B('ear' + S, head, s * 0.29, 0.29, -0.05);
    const eye = B('eye' + S, head, s * 0.175, 0.045, 0.35, [0, s * 0.32, s * -0.05]);
    B('pupil' + S, eye, 0, 0, 0);
    B('lid' + S, eye, 0, 0, 0);
    B('happy' + S, eye, 0, 0, 0);
    B('brow' + S, head, s * 0.18, 0.2, 0.36);
  }
  // legs: upper → lower → paw (straight down in the bind pose); claws on the front paws
  const leg = (name, parent, x, y, z, a, b, claws) => {
    const up = B(name + 'U', parent, x, y, z);
    const lo = B(name + 'L', up, 0, -a, 0);
    const paw = B(name + 'P', lo, 0, -b, 0);
    if (claws) B(name + 'C', paw, 0, 0, 0);
  };
  leg('fl', chest, -0.205, -0.155, 0.42, 0.36, 0.36, true);     // attach heights leave the legs a little bend at full stride
  leg('fr', chest, 0.205, -0.155, 0.42, 0.36, 0.36, true);
  leg('hl', hips, -0.205, -0.135, -0.42, 0.38, 0.4, false);
  leg('hr', hips, 0.205, -0.135, -0.42, 0.38, 0.4, false);
  // tail: 14 segments straight back in the bind pose (the animation lifts and curls it)
  let p = B('tail0', hips, 0, 0.13, -0.72);
  for (let i = 1; i < TAIL_N; i++) p = B('tail' + i, p, 0, 0, -TAIL_LEN / TAIL_N);
  return { bones, byName, yaw };
}
export const TAIL_N = 14, TAIL_LEN = 1.5;

// ── geometry helpers ───────────────────────────────────────────
// Every part is built in MODEL space (bind pose) and carries: color, pat (stripe/dot pattern), fx (glow, rim),
// skinIndex/skinWeight. `out` = also part of the ink outline.
class Parts {
  constructor(skel) { this.skel = skel; this.list = []; this.idx = new Map(skel.bones.map((b, i) => [b, i])); }
  bone(name) { return this.skel.byName[name]; }
  bi(name) { return this.idx.get(this.bone(name)); }
  /** geo in `bone` local space (optionally offset by a local matrix); rigid on that bone */
  rigid(geo, boneName, { color, pat = null, fx = null, out = true, local = null } = {}) {
    const bone = this.bone(boneName);
    if (local) geo.applyMatrix4(local);
    geo.applyMatrix4(bone.matrixWorld);
    const i = this.idx.get(bone);
    this.push(geo, { color, pat, fx, out, weights: () => [[i, 1]] });
  }
  push(geo, { color, pat, fx, out = true, weights }) {
    if (!geo.index) geo.setIndex([...Array(geo.attributes.position.count).keys()]);
    for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const P = geo.attributes.position, N = geo.attributes.normal, n = P.count;
    const c = new Float32Array(n * 3), pa = new Float32Array(n * 3), f = new Float32Array(n * 2), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    const v = new THREE.Vector3(), nn = new THREE.Vector3(), tmp = new THREE.Color();
    for (let k = 0; k < n; k++) {
      v.fromBufferAttribute(P, k); nn.fromBufferAttribute(N, k);
      const cc = typeof color === 'function' ? color(v, nn, k) : color;
      tmp.copy(cc instanceof THREE.Color ? cc : col(cc));
      c.set([tmp.r, tmp.g, tmp.b], k * 3);
      if (pat) pa.set(typeof pat === 'function' ? pat(v, nn, k) : pat, k * 3);
      if (fx) f.set(typeof fx === 'function' ? fx(v, nn, k) : fx, k * 2);
      const w = weights(v, k);
      let tot = 0; for (const [, x] of w) tot += x;
      w.slice(0, 4).forEach(([bi, x], j) => { si[k * 4 + j] = bi; sw[k * 4 + j] = x / tot; });
    }
    geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
    geo.setAttribute('pat', new THREE.BufferAttribute(pa, 3));
    geo.setAttribute('fx', new THREE.BufferAttribute(f, 2));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    this.list.push({ geo, out });
  }
}

const M4 = (x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
const sphereG = (w = 24, h = 16) => new THREE.SphereGeometry(1, w, h);

/**
 * A smooth tube along a path in the y–z plane (x is always the sideways axis).
 * at(t) → { c: Vector3, rx, ry, cy? } for t ∈ [0,1]; the cross-section is an ellipse (rx sideways, ry "up" in the
 * section plane). Ends are closed with a fan. Returns an indexed geometry plus each vertex's t and angle.
 */
function loft(at, n = 24, m = 20) {
  const pos = [], ts = [], as = [], idx = [];
  const X = new THREE.Vector3(1, 0, 0), T = new THREE.Vector3(), Y = new THREE.Vector3();
  const secs = [];
  for (let i = 0; i <= n; i++) secs.push(at(i / n));
  for (let i = 0; i <= n; i++) {
    const a = secs[Math.max(0, i - 1)].c, b = secs[Math.min(n, i + 1)].c;
    T.subVectors(b, a).normalize(); Y.crossVectors(T, X).normalize();
    const s = secs[i];
    for (let j = 0; j < m; j++) {
      const ang = (j / m) * Math.PI * 2;
      const p = s.c.clone().addScaledVector(X, Math.cos(ang) * s.rx).addScaledVector(Y, Math.sin(ang) * s.ry + (s.cy || 0));
      pos.push(p.x, p.y, p.z); ts.push(i / n); as.push(ang);
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const a = i * m + j, b = i * m + (j + 1) % m, c = (i + 1) * m + j, d = (i + 1) * m + (j + 1) % m;
    idx.push(a, c, b, b, c, d);
  }
  // end caps
  for (const [i, flip] of [[0, true], [n, false]]) {
    const ci = pos.length / 3; const s = secs[i];
    pos.push(s.c.x, s.c.y, s.c.z); ts.push(i / n); as.push(0);
    for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + (j + 1) % m; if (flip) idx.push(ci, a, b); else idx.push(ci, b, a); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // make sure the faces point outwards
  const P = geo.attributes.position, Nn = geo.attributes.normal, k = Math.floor(n / 2) * m;
  const out = new THREE.Vector3().fromBufferAttribute(P, k).sub(secs[Math.floor(n / 2)].c);
  if (out.dot(new THREE.Vector3().fromBufferAttribute(Nn, k)) < 0) {
    const ix = geo.index.array; for (let q = 0; q < ix.length; q += 3) { const t = ix[q + 1]; ix[q + 1] = ix[q + 2]; ix[q + 2] = t; }
    geo.computeVertexNormals();
  }
  return { geo, ts, as };
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mixC = (a, b, t) => col(a).lerp(col(b), t);

// ── the model ───────────────────────────────────────────────────
export function buildCatModel() {
  const skel = makeSkeleton();
  skel.yaw.updateMatrixWorld(true);
  const P = new Parts(skel);
  const W = (name) => P.bi(name);
  const wp = name => P.bone(name).getWorldPosition(new THREE.Vector3());

  // ── torso: one lofted body from rump to chest; blended hips ↔ chest ──
  {
    const z0 = -0.84, z1 = 0.8;
    const { geo } = loft(t => {
      const z = z0 + (z1 - z0) * t;
      const end = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(t * 2 - 1), 3.2)));
      const shoulder = Math.exp(-Math.pow((z - 0.34) / 0.32, 2)), haunch = Math.exp(-Math.pow((z + 0.42) / 0.3, 2));
      const rx = (0.27 + 0.11 * shoulder + 0.08 * haunch) * end;
      const ry = (0.3 + 0.07 * shoulder + 0.05 * haunch) * end;
      return { c: new THREE.Vector3(0, 0.93 + 0.05 * shoulder - 0.02 * haunch, z), rx, ry, cy: -0.03 * shoulder };
    }, 30, 26);
    const ch = W('chest'), hp = W('hips'), sp = W('spine');
    P.push(geo, {
      color: (v, n) => {
        const under = sstep(-0.25, -0.75, n.y) * (1 - sstep(-0.2, -0.6, v.z) * 0.6);           // cream belly + chest
        const bib = sstep(0.45, 0.72, v.z) * sstep(0.2, -0.35, n.y);                               // white bib under the chin
        return mixC(C.fur, C.cream, Math.max(under, bib));
      },
      pat: (v, n) => [v.z * 4.2 + 0.25, Math.atan2(n.y, n.x) / (Math.PI * 2) * 1.5, sstep(-0.1, 0.35, n.y) * sstep(0.72, 0.45, v.z)],
      fx: [0, 1],
      weights: v => { const t = sstep(-0.3, 0.3, v.z); return [[hp, 1 - t], [ch, t], [sp, 0.15]]; },
    });
  }

  // ── neck (chest → head) ──
  {
    const a = new THREE.Vector3(0, 1.0, 0.38), b = wp('head').add(new THREE.Vector3(0, -0.08, -0.05));
    const { geo } = loft(t => ({ c: a.clone().lerp(b, t), rx: 0.25 - 0.03 * t, ry: 0.24 - 0.02 * t }), 10, 22);
    const ch = W('chest'), nk = W('neck'), hd = W('head');
    P.push(geo, {
      color: (v, n) => mixC(C.fur, C.cream, sstep(0.1, -0.6, n.y) * sstep(0.2, 0.7, n.z)),
      pat: (v, n) => [v.y * 3.5, n.x, 0.6 * sstep(-0.2, 0.4, n.y)],
      fx: [0, 1],
      weights: v => { const t = sstep(a.y, b.y, v.y); return t < 0.5 ? [[ch, 1 - t * 2], [nk, t * 2]] : [[nk, 2 - t * 2], [hd, t * 2 - 1]]; },
    });
  }

  // ── legs: one tube each, blended upper ↔ lower, the top merges into the body ──
  const legs = [['fl', 0.155, 0.36, 0.36, true], ['fr', 0.155, 0.36, 0.36, true], ['hl', 0.2, 0.38, 0.4, false], ['hr', 0.2, 0.38, 0.4, false]];
  for (const [name, r0, a, b, front] of legs) {
    const top = wp(name + 'U'), body = front ? W('chest') : W('hips');
    const up = W(name + 'U'), lo = W(name + 'L'), pw = W(name + 'P');
    const len = a + b;
    const { geo } = loft(t => {
      const y = top.y + 0.12 - (len + 0.12) * t;
      const d = (top.y - y) / len;                                 // 0 shoulder → 1 paw
      const r = d < 0 ? r0 * Math.sqrt(Math.max(0.05, 1 - Math.pow(-d / 0.12 * 0.9, 2))) * 1.05
        : front ? THREE.MathUtils.lerp(r0, 0.095, sstep(0, 0.6, d)) + 0.015 * Math.exp(-Math.pow((d - 0.5) / 0.08, 2))
          : THREE.MathUtils.lerp(r0, 0.09, sstep(0.05, 0.62, d));
      return { c: new THREE.Vector3(top.x, y, top.z + (front ? 0 : -0.02 * Math.sin(d * Math.PI))), rx: r, ry: r * (front ? 1.05 : 1.15) };
    }, 16, 16);
    P.push(geo, {
      color: (v) => {
        const d = (top.y - v.y) / len;
        return front ? mixC(C.fur, C.glove, sstep(0.62, 0.74, d)) : mixC(C.fur, C.cream, sstep(0.82, 0.95, d) * 0.6);
      },
      pat: (v) => [(top.y - v.y) * 5.5, 0, front ? 0.85 * (1 - sstep(0.4, 0.6, (top.y - v.y) / len)) : 0.85],
      fx: [0, 1],
      weights: v => {
        const d = (top.y - v.y);
        if (d < 0.04) { const t = sstep(-0.12, 0.04, d); return [[body, 1 - t], [up, t]]; }
        if (d > len - 0.04) return [[pw, 1]];
        const t = sstep(a - 0.07, a + 0.07, d);
        return [[up, 1 - t], [lo, t]];
      },
    });
    // paw: a big round mitt with three toe bumps; pink beans underneath; claws (front, hidden until the pounce)
    const pc = front ? C.glove : C.cream;
    P.rigid(sphereG(20, 12), name + 'P', { color: pc, local: M4(0, -0.03, 0.05, 0.135, 0.085, 0.165) });
    for (const tx of [-0.065, 0, 0.065]) P.rigid(sphereG(12, 8), name + 'P', { color: pc, local: M4(tx, -0.045, 0.17, 0.045, 0.042, 0.05) });
    P.rigid(sphereG(12, 6), name + 'P', { color: C.pad, out: false, local: M4(0, -0.105, 0.04, 0.06, 0.01, 0.065) });
    if (front) for (const tx of [-0.065, 0, 0.065]) {
      const cl = new THREE.ConeGeometry(0.018, 0.08, 6); cl.rotateX(Math.PI / 2 + 0.6);
      P.rigid(cl, name + 'C', { color: C.claw, out: false, local: M4(tx, -0.04, 0.23) });
    }
  }

  // ── tail: one thick tube blended along the 14-bone chain; dark rings and a dark tip ──
  {
    const base = wp('tail0'), seg = TAIL_LEN / TAIL_N;
    const ids = [...Array(TAIL_N).keys()].map(i => W('tail' + i));
    const { geo } = loft(t => {
      const z = base.z + 0.12 - (TAIL_LEN + 0.06) * t;
      const r = 0.115 * (1 - 0.32 * t) * (t > 0.92 ? Math.sqrt(Math.max(0.02, 1 - Math.pow((t - 0.92) / 0.08, 2))) : 1);
      return { c: new THREE.Vector3(0, base.y, z), rx: r, ry: r };
    }, 42, 14);
    P.push(geo, {
      color: v => { const u = (base.z - v.z) / TAIL_LEN; return mixC(C.fur, C.furDark, sstep(0.8, 0.88, u)); },
      pat: v => [(base.z - v.z) / TAIL_LEN * 6 + 0.3, 0, 0.9],
      fx: [0, 1],
      weights: v => {
        const s = (base.z - v.z) / seg;                                   // position along the chain in segments
        if (s <= 0.1) return [[W('hips'), 0.5], [ids[0], 0.5]];
        const i = Math.min(TAIL_N - 1, Math.floor(s - 0.5)), f = s - 0.5 - i;
        if (i < 0) return [[ids[0], 1]];
        return i + 1 < TAIL_N ? [[ids[i], 1 - f], [ids[i + 1], f]] : [[ids[i], 1]];
      },
    });
  }

  // ── head ──
  const H = (geo, local, color, opts = {}) => P.rigid(geo, 'head', { color, local, ...opts });
  H(sphereG(28, 20), M4(0, 0.02, 0, 0.5, 0.41, 0.43), C.fur, { pat: (v, n) => [v.x * 7.5, 0, sstep(0.55, 0.85, n.y) * sstep(0.1, 0.3, v.z - wp('head').z + 0.25)], fx: [0, 1] });  // skull + forehead stripes
  for (const s of [-1, 1]) {
    H(sphereG(20, 14), M4(s * 0.26, -0.13, 0.08, 0.26, 0.21, 0.25), C.fur, { fx: [0, 1] });                                  // heavy tomcat jowls
    H(sphereG(16, 12), M4(s * 0.105, -0.15, 0.355, 0.135, 0.105, 0.115), C.cream);                                          // whisker pads
  }
  H(sphereG(16, 12), M4(0, 0.07, 0.36, 0.11, 0.1, 0.08), C.fur, { fx: [0, 1], out: false });                                            // brow ridge between the eyes
  // nose: a broad dark-rose wedge
  { const g = sphereG(14, 10); H(g, M4(0, -0.055, 0.455, 0.065, 0.042, 0.04, 0.4), C.nose); }
  // grin: a crooked smirk line, plus one fang poking out on the right
  for (const s of [-1, 1]) {
    const arc = new THREE.TorusGeometry(0.05, 0.009, 6, 14, Math.PI * (s > 0 ? 0.95 : 0.8));
    H(arc, M4(s * 0.05, -0.2, 0.452, 1, 1, 1, 0.45, 0, Math.PI + (s > 0 ? -0.2 : 0.25)), C.ink, { out: false });
  }
  H(new THREE.CylinderGeometry(0.007, 0.007, 0.075, 6), M4(0, -0.135, 0.47, 1, 1, 1, 0.25), C.ink, { out: false });
  { const f = new THREE.ConeGeometry(0.024, 0.085, 8); f.rotateX(Math.PI); H(f, M4(0.085, -0.25, 0.43, 1, 1, 1, -0.25), C.fang, { out: false }); }   // the fang that always shows
  // scar over the right eye (pale lines across the brow)
  H(new THREE.CapsuleGeometry(0.009, 0.13, 2, 6), M4(0.205, 0.17, 0.35, 1, 1, 0.3, 0.25, 0.32, 0.5), C.scar, { out: false });
  H(new THREE.CapsuleGeometry(0.008, 0.05, 2, 6), M4(0.24, -0.075, 0.355, 1, 1, 0.3, 0.1, 0.4, 0.45), C.scar, { out: false });
  // whiskers (thin curved tubes)
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
    const y = -0.13 - k * 0.028, z = 0.43;
    const c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(s * 0.15, y, z), new THREE.Vector3(s * 0.42, y + 0.035 - k * 0.015, z - 0.02), new THREE.Vector3(s * 0.68, y - 0.02 - k * 0.05, z - 0.14));
    H(new THREE.TubeGeometry(c, 10, 0.0055, 4), null, C.whisker, { out: false });
  }

  // ── eyes: amber, slit pupil, highlights, ink liner; heavy lids and brows ──
  for (const s of [-1, 1]) {
    const S = s < 0 ? 'L' : 'R';
    const eyeLocal = (g, m) => { g.applyMatrix4(m); return g; };
    // eyeball: amber with a darker orange rim (vertex colours by distance from the eye's front)
    const ball = eyeLocal(sphereG(24, 16), M4(0, 0, 0, 0.125, 0.12, 0.075));
    const eb = P.bone('eye' + S); eb.updateMatrixWorld(true);
    const ctr = new THREE.Vector3().setFromMatrixPosition(eb.matrixWorld), fwd = new THREE.Vector3(0, 0, 1).transformDirection(eb.matrixWorld);
    P.rigid(ball, 'eye' + S, { color: (v) => mixC(C.eyeRim, C.eye, sstep(0.0, 0.065, v.clone().sub(ctr).dot(fwd))), fx: [0.25, 0] });
    P.rigid(sphereG(16, 12), 'pupil' + S, { color: C.pupil, local: M4(0, 0, 0.066, 0.016, 0.082, 0.02), out: false });
    P.rigid(sphereG(10, 8), 'eye' + S, { color: C.white, fx: [1.2, 0], out: false, local: M4(s * -0.038, 0.045, 0.072, 0.024, 0.024, 0.008) });
    P.rigid(sphereG(8, 6), 'eye' + S, { color: C.white, fx: [1.2, 0], out: false, local: M4(s * 0.03, -0.04, 0.07, 0.011, 0.011, 0.005) });
    P.rigid(new THREE.TorusGeometry(0.126, 0.009, 6, 32), 'eye' + S, { color: C.ink, out: false, local: M4(0, 0, 0.022, 1, 0.96, 1) });
    // upper lid: a fur cap that rolls down over the eye (heavy-lidded = smug and menacing)
    P.rigid(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), 'lid' + S, { color: C.fur, local: M4(0, 0, 0, 0.142, 0.14, 0.095), fx: [0, 1] });
    // happy "^" eye (shown by scaling its bone up for celebrations)
    P.rigid(new THREE.TorusGeometry(0.07, 0.017, 6, 14, Math.PI), 'happy' + S, { color: C.ink, out: false, local: M4(0, -0.03, 0.1) });
    // heavy angled brow
    P.rigid(new THREE.CapsuleGeometry(0.036, 0.15, 3, 8), 'brow' + S, { color: C.furDark, local: M4(0, 0, 0, 1, 1, 0.8, 0, 0, Math.PI / 2) });
  }

  // ── ears: broad, tilted out, the left one has a notch bitten out ──
  for (const s of [-1, 1]) {
    const S = s < 0 ? 'L' : 'R';
    // shapes are mirrored by flipping x (never a negative scale, which would turn the faces inside out)
    const outer = new THREE.Shape(), X = x => x * s;
    outer.moveTo(X(-0.19), 0); outer.quadraticCurveTo(X(-0.13), 0.26, X(-0.02), 0.46); outer.quadraticCurveTo(X(0.03), 0.42, X(0.06), 0.34);
    if (s < 0) { outer.lineTo(X(0.08), 0.27); outer.lineTo(X(0.035), 0.23); outer.lineTo(X(0.12), 0.19); }   // the notch (left ear)
    outer.quadraticCurveTo(X(0.17), 0.12, X(0.19), 0); outer.closePath();
    const og = new THREE.ExtrudeGeometry(outer, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 2, curveSegments: 6 });
    og.translate(0, 0, -0.04);
    P.rigid(og, 'ear' + S, { color: C.fur, local: M4(0, -0.02, 0, 1, 0.9, 1, -0.15, s * 0.32, s * -0.3), fx: [0, 1] });
    const inner = new THREE.Shape();
    inner.moveTo(X(-0.12), 0.03); inner.quadraticCurveTo(X(-0.08), 0.22, X(-0.02), 0.36); inner.quadraticCurveTo(X(0.06), 0.2, X(0.12), 0.03); inner.closePath();
    const ig = new THREE.ExtrudeGeometry(inner, { depth: 0.02, bevelEnabled: false, curveSegments: 6 });
    P.rigid(ig, 'ear' + S, { color: C.earIn, out: false, local: M4(0, -0.02, 0.04, 1, 0.9, 1, -0.15, s * 0.32, s * -0.3) });
    const E = M4(0, -0.02, 0, 1, 0.9, 1, -0.15, s * 0.32, s * -0.3);
    for (let k = 0; k < 3; k++) P.rigid(new THREE.ConeGeometry(0.012, 0.12, 4), 'ear' + S, { color: C.cream, out: false, local: E.clone().multiply(M4(s * (-0.03 + k * 0.03), 0.1, 0.07, 1, 1, 1, 0.3, 0, s * (k - 1) * 0.3)) });  // ear tufts
  }

  // ── jaw (opens for the pounce, the yawn and the victory yowl) ──
  P.rigid(sphereG(16, 10), 'head', { color: C.mouth, out: false, local: M4(0, -0.25, 0.36, 0.1, 0.06, 0.08) });          // mouth (seen when the jaw drops)
  P.rigid(sphereG(12, 8), 'jaw', { color: C.tongue, out: false, local: M4(0, -0.005, 0.11, 0.065, 0.025, 0.06) });
  P.rigid(sphereG(16, 10), 'jaw', { color: C.cream, local: M4(0, -0.03, 0.14, 0.12, 0.06, 0.1) });                       // chin
  for (const s of [-1, 1]) { const f = new THREE.ConeGeometry(0.016, 0.05, 6); P.rigid(f, 'jaw', { color: C.fang, out: false, local: M4(s * 0.055, 0.04, 0.2) }); }
  for (const s of [-1, 1]) { const f = new THREE.ConeGeometry(0.02, 0.07, 6); f.rotateX(Math.PI); P.rigid(f, 'head', { color: C.fang, out: false, local: M4(s * 0.06, -0.24, 0.41) }); }  // upper fangs

  // ── bandana: a band around the neck, a triangle flap on the chest, a knot with two tails at the back ──
  const dots = (v) => [v.x * 11 + 0.5, (v.y - v.z * 0.5) * 11, -1];
  {
    const band = new THREE.TorusGeometry(0.26, 0.06, 8, 24); band.scale(1.05, 1, 1.15);
    P.rigid(band, 'neck', { color: C.bandana, pat: dots, local: M4(0, -0.06, 0.02, 1, 1, 1, Math.PI / 2 - 0.7, 0, 0) });
    const tri = new THREE.Shape(); tri.moveTo(-0.24, 0); tri.quadraticCurveTo(0, 0.04, 0.24, 0); tri.quadraticCurveTo(0.05, -0.2, 0, -0.33); tri.quadraticCurveTo(-0.05, -0.2, -0.24, 0);
    const tg = new THREE.ExtrudeGeometry(tri, { depth: 0.025, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1, curveSegments: 8 });
    P.rigid(tg, 'neck', { color: C.bandana, pat: dots, local: M4(0, -0.11, 0.25, 1, 1, 1, 0.22, 0, 0) });
    P.rigid(sphereG(12, 8), 'knot', { color: C.bandana, pat: dots, local: M4(0, 0, 0, 0.07, 0.06, 0.06) });
    for (const s of [-1, 1]) {
      const g = new THREE.CapsuleGeometry(0.032, 0.13, 2, 6); g.translate(0, -0.08, 0);
      P.rigid(g, 'knot', { color: C.bandana, pat: dots, local: M4(s * 0.04, 0, -0.02, 1, 1, 0.6, -0.5, 0, s * 0.55) });
    }
  }

  // ── merge into one skinned mesh + one outline mesh ──
  const all = mergeGeometries(P.list.map(p => p.geo), false);
  const outline = mergeGeometries(P.list.filter(p => p.out).map(p => p.geo.clone()), false);
  P.list.forEach(p => p.geo.dispose());
  all.computeBoundingSphere(); outline.computeBoundingSphere();
  const skeleton = new THREE.Skeleton(skel.bones);
  const mesh = new THREE.SkinnedMesh(all, catMaterial());
  const ink = new THREE.SkinnedMesh(outline, outlineMaterial());
  for (const m of [mesh, ink]) m.frustumCulled = false;   // the bones move it; one character, so no culling needed
  mesh.castShadow = true; mesh.receiveShadow = true;
  ink.castShadow = false;
  return { skeleton, bones: skel.byName, yaw: skel.yaw, mesh, ink };
}

// ── materials ───────────────────────────────────────────────────
let _mat = null, _ink = null;
/** Lit, vertex-coloured fur. The shader adds tabby stripes / bandana dots (from `pat`), a soft cool rim on fur
 *  (stylised fuzz instead of real fur) and glossy eye highlights (from `fx`). */
function catMaterial() {
  if (_mat) return _mat;
  _mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0 });
  _mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 pat;\nattribute vec2 fx;\nvarying vec3 vPat;\nvarying vec2 vFx;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPat = pat; vFx = fx;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPat;\nvarying vec2 vFx;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (vPat.z > 0.001) {                                   // tabby stripes
          float w = vPat.x + 0.16 * sin(vPat.y * 6.2831 + vPat.x * 1.7);
          float f = abs(fract(w) - 0.5);
          float aa = fwidth(w) * 1.3 + 0.015;
          float s = 1.0 - smoothstep(0.17 - aa, 0.17 + aa, f);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.55, 0.56, 0.62), s * vPat.z);
        } else if (vPat.z < -0.001) {                           // bandana polka dots
          vec2 q = fract(vPat.xy) - 0.5;
          float d = length(q), aa = fwidth(d) * 1.3 + 0.01;
          float dotm = 1.0 - smoothstep(0.17 - aa, 0.17 + aa, d);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.95, 0.88), dotm);
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * vFx.x;
        float rim = pow(1.0 - clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0), 2.6);
        totalEmissiveRadiance += vec3(0.42, 0.46, 0.56) * rim * 0.42 * vFx.y;`);
  };
  _mat.customProgramCacheKey = () => 'cat-fur-v1';
  return _mat;
}
function outlineMaterial() {
  if (_ink) return _ink;
  _ink = new THREE.MeshBasicMaterial({ color: C.ink, side: THREE.BackSide });
  _ink.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = vec3(position) + normal * 0.016;');
  };
  _ink.customProgramCacheKey = () => 'cat-ink-v1';
  return _ink;
}

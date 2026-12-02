import * as THREE from 'three';

// Small helpers for procedural (code-built) characters.

const sphereGeo = new THREE.SphereGeometry(1, 18, 12); // shared by every character part; 18×12 is smooth at play distance

export function ball(parent, r, material, x, y, z, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(sphereGeo, material);
  m.scale.set(r * sx, r * sy, r * sz);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}

export function pivot(parent, x, y, z) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

export function toon(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...opts });
}

/**
 * A tail made from a chain of nested segments. Each segment is a child of the previous one,
 * so rotating every segment a little produces a smooth curl / wave.
 * `dir` is the initial local direction (default: backwards, -Z).
 */
export function makeTail(parent, { segments = 10, length = 1, r0 = 0.05, r1 = 0.02, material, x = 0, y = 0, z = 0 }) {
  const segLen = length / segments;
  const root = pivot(parent, x, y, z);
  const segs = [];
  let cur = root;
  for (let i = 0; i < segments; i++) {
    const r = r0 + (r1 - r0) * (i / segments);
    const holder = pivot(cur, 0, 0, i === 0 ? 0 : -segLen);
    const geo = new THREE.CylinderGeometry(r * 0.85, r, segLen * 1.15, 8);
    geo.rotateX(Math.PI / 2);
    geo.translate(0, 0, -segLen / 2);
    const m = new THREE.Mesh(geo, material);
    m.castShadow = true;
    holder.add(m);
    segs.push(holder);
    cur = holder;
  }
  return { root, segs };
}

export function animateTail(tail, t, { swing = 0.25, lift = 0.0, curl = 0.0, speed = 3, phaseStep = 0.6 }) {
  tail.segs.forEach((s, i) => {
    s.rotation.y = Math.sin(t * speed - i * phaseStep) * swing;
    // positive X rotation lifts a backwards-pointing segment upwards
    s.rotation.x = (i === 0 ? lift : 0) + Math.cos(t * speed * 0.7 - i * phaseStep) * swing * 0.25 + curl * (i / tail.segs.length);
  });
}

export function damp(current, target, lambda, dt) {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

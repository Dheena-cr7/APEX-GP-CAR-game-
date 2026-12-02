import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Performance: the house is built from ~1,300 small meshes (one per board, leg, book…).
 * Every mesh is a draw call — twice when it casts shadows. Static meshes that share a material
 * are merged into one mesh, which cuts draw calls by ~5–10× without changing how anything looks.
 *
 * Anything listed in `keep` (and its children) stays a separate object because gameplay animates
 * or references it (cheese spots, counter piles, jail ring, camera-collision walls).
 */
export function mergeStatic(root, keep = []) {
  const keepSet = new Set();
  for (const k of keep) k?.traverse?.(o => keepSet.add(o));
  root.updateMatrixWorld(true);

  const buckets = new Map();
  const victims = [];
  root.traverse(o => {
    if (!o.isMesh || keepSet.has(o) || Array.isArray(o.material)) return;
    const g = o.geometry;
    if (!g.attributes.position || !g.attributes.normal || !g.attributes.uv) return;
    const attrs = Object.keys(g.attributes).sort().join(',');
    const key = `${o.material.uuid}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}|${g.index ? 'i' : 'n'}|${attrs}`;
    if (!buckets.has(key)) buckets.set(key, { material: o.material, cast: o.castShadow, receive: o.receiveShadow, geos: [] });
    const geo = g.clone();
    geo.applyMatrix4(o.matrixWorld);
    for (const name of Object.keys(geo.morphAttributes)) delete geo.morphAttributes[name];
    buckets.get(key).geos.push(geo);
    victims.push(o);
  });

  for (const o of victims) o.parent.remove(o);

  const merged = new THREE.Group();
  merged.name = 'house-merged';
  let count = 0;
  for (const b of buckets.values()) {
    const geo = b.geos.length === 1 ? b.geos[0] : mergeGeometries(b.geos, false);
    if (!geo) continue;
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, b.material);
    m.castShadow = b.cast; m.receiveShadow = b.receive;
    m.matrixAutoUpdate = false;
    merged.add(m);
    count++;
    if (b.geos.length > 1) b.geos.forEach(g => g.dispose());
  }
  root.add(merged);

  // nothing left in the house moves on its own → skip per-frame matrix work
  root.traverse(o => { if (!keepSet.has(o)) { o.updateMatrix(); o.matrixAutoUpdate = false; } });
  return { before: victims.length, after: count };
}

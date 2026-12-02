import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// Tiny helper layer for building the level out of simple shapes.
// Every helper takes a *bottom-centre* position (y = floor level of the object),
// which makes placing furniture on the floor or on top of other furniture easy.

export class World {
  constructor(scene) {
    this.scene = scene;
    this.colliders = [];      // axis-aligned boxes: { min: Vector3, max: Vector3, tag }
    this.cameraBlockers = []; // meshes the camera should not pass through (tall walls)
  }

  addCollider(minX, minY, minZ, maxX, maxY, maxZ, tag = '') {
    this.colliders.push({
      min: new THREE.Vector3(minX, minY, minZ),
      max: new THREE.Vector3(maxX, maxY, maxZ),
      tag,
    });
  }
}

const geoCache = new Map();
function roundedGeo(w, h, d, r) {
  const key = [w, h, d, r].join('|');
  if (!geoCache.has(key)) {
    const rr = Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001);
    geoCache.set(key, new RoundedBoxGeometry(w, h, d, 2, Math.max(rr, 0.001))); // 2 segments: soft edges, ~45% fewer triangles
  }
  return geoCache.get(key);
}

/**
 * Box (optionally rounded) at bottom-centre (x, y, z).
 * opts: { round, rotY (0 or ±π/2 keeps colliders exact), collide (World), tag, shadow, receive, camBlock }
 */
export function box(parent, w, h, d, material, x, y, z, opts = {}) {
  const { round = 0.06, rotY = 0, collide = null, tag = '', shadow = true, receive = true, camBlock = false } = opts;
  const geo = round > 0 ? roundedGeo(w, h, d, round) : new THREE.BoxGeometry(w, h, d);
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y + h / 2, z);
  m.rotation.y = rotY;
  m.castShadow = shadow;
  m.receiveShadow = receive;
  parent.add(m);
  if (collide) {
    const swap = Math.abs(Math.sin(rotY)) > 0.5;
    const hw = (swap ? d : w) / 2, hd = (swap ? w : d) / 2;
    // Colliders are in world space — assumes parent is the scene / un-transformed group
    collide.addCollider(x - hw, y, z - hd, x + hw, y + h, z + hd, tag);
  }
  if (camBlock && collide) collide.cameraBlockers.push(m);
  return m;
}

export function cyl(parent, rTop, rBot, h, material, x, y, z, opts = {}) {
  const { seg = 20, collide = null, tag = '', shadow = true, colliderScale = 0.8 } = opts;
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), material);
  m.position.set(x, y + h / 2, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  parent.add(m);
  if (collide) {
    const r = Math.max(rTop, rBot) * colliderScale;
    collide.addCollider(x - r, y, z - r, x + r, y + h, z + r, tag);
  }
  return m;
}

export function sphere(parent, r, material, x, y, z, opts = {}) {
  const { seg = 20, scale = null, shadow = true } = opts;
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75)), material);
  m.position.set(x, y, z);
  if (scale) m.scale.set(...scale);
  m.castShadow = shadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** Text label on a canvas (signs, room names). Returns a plane mesh. */
export function textPlane(text, { w = 2, h = 0.7, bg = '#fff6e0', fg = '#5a3a1a', font = 'bold 72px "Trebuchet MS", sans-serif', border = '#5a3a1a' } = {}) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = Math.round(512 * (h / w));
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.beginPath(); g.roundRect(6, 6, c.width - 12, c.height - 12, 28); g.fill();
  g.lineWidth = 10; g.strokeStyle = border; g.stroke();
  g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, c.width / 2, c.height / 2 + 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }));
  return m;
}

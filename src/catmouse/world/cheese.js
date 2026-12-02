import * as THREE from 'three';
// Cartoon Swiss-cheese wedge: a bevelled (rounded-edge) pie slice with real holes punched through
// the top, painted holes on the sides, a dark outline shell for readability against wood,
// and an optional soft golden glow. Geometry, materials and textures are built once and shared.

const R = 0.62;            // wedge radius (tip → curved back)
const ANGLE = 1.0;         // wedge opening (~57°)
const DEPTH = 0.34;        // thickness before bevel (≈0.44 total)
const BEVEL = 0.05;
// [angle fraction across the wedge, distance from tip, radius] for the holes through the top
const TOP_HOLES = [[0.52, 0.42, 0.085], [0.3, 0.25, 0.055], [0.7, 0.53, 0.05]];

let shared = null;

function canvas(size, draw, height = size) {
  const c = document.createElement('canvas');
  c.width = size; c.height = height;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

// one shaded "hole" (dark crater with a lit lower rim) – used on the side faces
function paintHole(g, x, y, r) {
  const gr = g.createRadialGradient(x, y - r * 0.35, r * 0.1, x, y, r);
  gr.addColorStop(0, '#b06d06'); gr.addColorStop(0.7, '#d18c12'); gr.addColorStop(1, '#e9a820');
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(255,240,170,0.9)'; g.lineWidth = Math.max(2, r * 0.18);
  g.beginPath(); g.arc(x, y, r * 0.92, Math.PI * 0.15, Math.PI * 0.85); g.stroke();   // lit lower lip
}

function build() {
  // ── geometry: pie slice with rounded (bevelled) edges and holes through it ──
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.absarc(0, 0, R, 0, ANGLE, false);
  shape.lineTo(0, 0);
  for (const [f, d, r] of TOP_HOLES) {
    const a = f * ANGLE, h = new THREE.Path();
    h.absarc(Math.cos(a) * d, Math.sin(a) * d, r, 0, Math.PI * 2, true);
    shape.holes.push(h);
  }
  const ex = new THREE.ExtrudeGeometry(shape, {
    depth: DEPTH, bevelEnabled: true, bevelThickness: BEVEL, bevelSize: BEVEL, bevelSegments: 2, curveSegments: 10,
  });
  // One texture atlas → one material → one draw call per wedge.
  // Left half: side faces with shaded holes. Right half: plain creamy top. Bottom-right corner: dark hole floor.
  const uv = ex.attributes.uv, pos = [], uvs = [];
  for (const grp of ex.groups) {
    for (let i = grp.start; i < grp.start + grp.count; i++) {
      let u = uv.getX(i), v = uv.getY(i);
      if (grp.materialIndex === 0) { u = 0.5 + Math.min(Math.max(u / R, 0), 1) * 0.44; v = 0.12 + Math.min(Math.max(v / R, 0), 1) * 0.82; }
      else { u = Math.min(Math.max((u + 0.06) * 0.64, 0), 0.49); v = Math.min(Math.max((v - 0.5) * 1.4, 0), 1); }
      uvs.push(u, v);
      pos.push(ex.attributes.position.getX(i), ex.attributes.position.getY(i), ex.attributes.position.getZ(i));
    }
  }
  // floors inside the punched holes (shape plane, at mid-thickness) so they read as deep craters, not tubes
  for (const [f, d, r] of TOP_HOLES) {
    const a = f * ANGLE, c = new THREE.CircleGeometry(r + 0.01, 12).toNonIndexed(), cp = c.attributes.position;
    for (let k = 0; k < 2; k++) {                        // both faces (seen from above and below)
      for (let i = 0; i < cp.count; i++) {
        const j = k ? cp.count - 1 - i : i;           // reversed winding for the second face
        pos.push(cp.getX(j) + Math.cos(a) * d, cp.getY(j) + Math.sin(a) * d, DEPTH * (k ? 0.4 : 0.6));
        uvs.push(0.975, 0.03);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  // lie flat (shape plane → XZ, extrusion → +Y) and centre it
  geo.rotateX(-Math.PI / 2);
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  geo.translate(-(bb.min.x + bb.max.x) / 2, -(bb.min.y + bb.max.y) / 2, -(bb.min.z + bb.max.z) / 2);
  geo.computeVertexNormals();
  ex.dispose();

  // ── material (atlas) ──
  const tex = canvas(1024, (g, s) => {
    const h = s / 2;                                    // 1024 × 512 atlas
    // sides (left half)
    g.fillStyle = '#ffc62e'; g.fillRect(0, 0, h, h);
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, 'rgba(255,232,130,0.35)'); gr.addColorStop(1, 'rgba(214,132,8,0.22)');
    g.fillStyle = gr; g.fillRect(0, 0, h, h);
    for (const [x, y, r] of [[60, 110, 34], [190, 300, 46], [330, 120, 28], [420, 330, 38], [110, 430, 26], [275, 205, 18], [460, 60, 20], [40, 280, 16], [360, 455, 22]]) paintHole(g, x, y, r);
    // top (right half): creamy with fine speckle
    g.fillStyle = '#ffd040'; g.fillRect(h, 0, h, h);
    for (let i = 0; i < 520; i++) {
      g.fillStyle = Math.random() < 0.5 ? 'rgba(255,238,160,0.4)' : 'rgba(222,156,18,0.2)';
      g.beginPath(); g.arc(h + Math.random() * h, Math.random() * h, 1 + Math.random() * 3.5, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = '#b8760a'; g.fillRect(s - 52, h - 52, 52, 52);   // hole floor patch
  }, 512);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const body = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, emissive: '#7a4a00', emissiveIntensity: 0.3 });
  const outline = new THREE.MeshBasicMaterial({ color: '#7a4306', side: THREE.BackSide });

  const glowTex = canvas(128, (g, s) => {
    const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gr.addColorStop(0, 'rgba(255,214,90,0.85)'); gr.addColorStop(0.35, 'rgba(255,190,40,0.35)'); gr.addColorStop(1, 'rgba(255,170,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  });
  glowTex.wrapS = glowTex.wrapT = THREE.ClampToEdgeWrapping;
  const glow = new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0.7 });

  const blobTex = canvas(128, (g, s) => {
    const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gr.addColorStop(0, 'rgba(60,35,10,0.55)'); gr.addColorStop(0.6, 'rgba(60,35,10,0.25)'); gr.addColorStop(1, 'rgba(60,35,10,0)');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  });
  blobTex.wrapS = blobTex.wrapT = THREE.ClampToEdgeWrapping;
  const blob = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

  return { geo, body, outline, glow, blob, blobGeo };
}

/**
 * Cheese wedge model (no collider).
 * @param {number} scale
 * @param {{glow?: number}} opts glow = halo size in wedge units (0 = none). Glowing wedges get userData.glow.
 */
export function cheeseWedge(scale = 1, { glow = 0, outline = true } = {}) {
  shared ||= build();
  const grp = new THREE.Group();
  grp.name = 'cheese';
  const body = new THREE.Mesh(shared.geo, shared.body);
  body.castShadow = true; body.receiveShadow = true;
  grp.add(body);
  if (outline) {
    const o = new THREE.Mesh(shared.geo, shared.outline);
    o.scale.setScalar(1.07); o.castShadow = false;
    o.userData.noShadow = true;
    grp.add(o);
  }
  if (glow) {
    const s = new THREE.Sprite(shared.glow);
    s.scale.setScalar(glow);
    s.renderOrder = 2;
    grp.add(s);
    grp.userData.glow = s;
  }
  grp.scale.setScalar(scale);
  return grp;
}

/** Soft round contact shadow (a dark blob) to put under a floating wedge. */
export function cheeseBlob(size = 1) {
  shared ||= build();
  const m = new THREE.Mesh(shared.blobGeo, shared.blob);
  m.scale.set(size, 1, size);
  m.renderOrder = 1;
  return m;
}

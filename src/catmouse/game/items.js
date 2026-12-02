import * as THREE from 'three';
// Visuals for the bag items and cartoon effects. Everything is procedural and shared (no new asset files).

let S = null;
function shared() {
  if (S) return S;
  const canvasTex = (size, draw) => {
    const c = document.createElement('canvas'); c.width = c.height = size;
    draw(c.getContext('2d'), size);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  // glue: glossy honey-coloured goo with bubbles
  const glueTex = canvasTex(128, (g, s) => {
    const gr = g.createRadialGradient(s * 0.4, s * 0.4, 4, s / 2, s / 2, s * 0.7);
    gr.addColorStop(0, '#fff3a6'); gr.addColorStop(0.5, '#f1c84a'); gr.addColorStop(1, '#d79a1c');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 22; i++) {
      const x = Math.random() * s, y = Math.random() * s, r = 2 + Math.random() * 6;
      g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
    }
  });
  // oil: dark amber with a rainbow-ish sheen
  const oilTex = canvasTex(128, (g, s) => {
    const gr = g.createRadialGradient(s * 0.45, s * 0.4, 2, s / 2, s / 2, s / 2);
    gr.addColorStop(0, '#d9b04a'); gr.addColorStop(0.35, '#8a5a12'); gr.addColorStop(0.8, '#4a2c06'); gr.addColorStop(1, 'rgba(74,44,6,0)');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
    g.globalAlpha = 0.35;
    for (const [c, r] of [['#7fd0ff', 0.22], ['#ff9ad5', 0.3], ['#fff2a0', 0.16]]) { g.strokeStyle = c; g.lineWidth = 3; g.beginPath(); g.arc(s * 0.42, s * 0.42, s * r, 0.3, 2.4); g.stroke(); }
  });
  // star for the dizzy ring
  const star = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 0.035 : 0.085;
    if (i) star.lineTo(Math.cos(a) * r, Math.sin(a) * r); else star.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const starGeo = new THREE.ExtrudeGeometry(star, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1 });
  starGeo.center();
  const alertTex = canvasTex(128, (g, s) => {
    g.fillStyle = '#ffd84a'; g.strokeStyle = '#5a3a1a'; g.lineWidth = 8;
    g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 6, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = '#5a3a1a'; g.font = 'bold 76px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('!', s / 2, s / 2 + 4);
  });
  S = {
    tray: new THREE.MeshStandardMaterial({ color: '#b98a52', roughness: 0.8 }),
    trayRim: new THREE.MeshStandardMaterial({ color: '#8c6234', roughness: 0.8 }),
    glue: new THREE.MeshStandardMaterial({ map: glueTex, roughness: 0.12, metalness: 0.05, emissive: '#5a3a00', emissiveIntensity: 0.25 }),
    oil: new THREE.MeshStandardMaterial({ map: oilTex, transparent: true, roughness: 0.05, metalness: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    star: new THREE.MeshStandardMaterial({ color: '#ffe14a', emissive: '#ffb800', emissiveIntensity: 0.7, roughness: 0.3 }),
    starGeo,
    alert: new THREE.SpriteMaterial({ map: alertTex, depthTest: false, transparent: true }),
  };
  return S;
}

/** Cardboard tray filled with sticky glue (about 1.4 wide). */
export function glueTrapMesh() {
  const s = shared(), g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.05, 1.4), s.tray); base.position.y = 0.025; g.add(base);
  for (const [w, d, x, z] of [[1.4, 0.08, 0, 0.66], [1.4, 0.08, 0, -0.66], [0.08, 1.4, 0.66, 0], [0.08, 1.4, -0.66, 0]]) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(w, 0.09, d), s.trayRim); r.position.set(x, 0.045, z); g.add(r);
  }
  const goo = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.6, 0.03, 24), s.glue); goo.position.y = 0.065; goo.scale.z = 0.95; g.add(goo);
  g.traverse(o => { if (o.isMesh) o.receiveShadow = true; });
  g.userData.goo = goo;
  return g;
}

/** Irregular glossy oil puddle of the given radius. */
export function oilPuddleMesh(radius = 1.15) {
  const s = shared(), sh = new THREE.Shape();
  const n = 28;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2, r = radius * (0.82 + 0.18 * Math.sin(a * 3 + 1) * Math.cos(a * 2));
    if (i) sh.lineTo(Math.cos(a) * r, Math.sin(a) * r); else sh.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const geo = new THREE.ShapeGeometry(sh);
  geo.rotateX(-Math.PI / 2);
  // planar UVs so the radial texture sits in the middle
  const p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + p.getX(i) / (radius * 2.1), 0.5 + p.getZ(i) / (radius * 2.1));
  const m = new THREE.Mesh(geo, s.oil);
  m.position.y = 0.02; m.renderOrder = 1;
  return m;
}

/** A ring of little stars to spin around a dazed mouse's head. */
export function dizzyStars() {
  const s = shared(), g = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const st = new THREE.Mesh(s.starGeo, s.star);
    const a = (i / 4) * Math.PI * 2;
    st.position.set(Math.cos(a) * 0.3, Math.sin(a * 2) * 0.04, Math.sin(a) * 0.3);
    g.add(st);
  }
  g.visible = false;
  return g;
}

/** A "!" marker that shows through walls (the cat sees where a glued mouse is). */
export function alertMarker() {
  const sp = new THREE.Sprite(shared().alert);
  sp.scale.setScalar(0.9); sp.renderOrder = 10; sp.visible = false;
  return sp;
}

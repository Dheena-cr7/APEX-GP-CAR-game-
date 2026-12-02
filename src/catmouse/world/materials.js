import * as THREE from 'three';

// Procedural canvas textures so the prototype needs zero external assets.
// Swap these for real textures (or Unreal materials) later.

function canvasTex(size, draw, repeatX = 1, repeatY = 1) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.anisotropy = 8;
  return t;
}

function shade(hex, amt) {
  const c = new THREE.Color(hex);
  c.offsetHSL(0, 0, amt);
  return '#' + c.getHexString();
}

export function woodPlanks(base = '#b9824f', rows = 6) {
  return canvasTex(512, (g, s) => {
    const h = s / rows;
    for (let i = 0; i < rows; i++) {
      g.fillStyle = shade(base, (Math.sin(i * 12.9898) * 0.5) * 0.08);
      g.fillRect(0, i * h, s, h);
      // grain
      g.strokeStyle = 'rgba(60,30,10,0.12)';
      g.lineWidth = 2;
      for (let k = 0; k < 6; k++) {
        g.beginPath();
        const y = i * h + (k + 0.5) * (h / 6);
        g.moveTo(0, y);
        for (let x = 0; x <= s; x += 32) g.lineTo(x, y + Math.sin(x * 0.02 + i + k) * 2);
        g.stroke();
      }
      // plank seams
      g.fillStyle = 'rgba(40,20,5,0.45)';
      g.fillRect(0, i * h, s, 3);
      const off = (i % 2) * s * 0.5 + s * 0.25;
      g.fillRect(off % s, i * h, 3, h);
    }
  }, 4, 4);
}

export function tiles(c1 = '#f6efe2', c2 = '#d9c9ae', n = 8, grout = 'rgba(120,100,80,0.5)') {
  return canvasTex(512, (g, s) => {
    const t = s / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      g.fillStyle = (x + y) % 2 ? c1 : c2;
      g.fillRect(x * t, y * t, t, t);
    }
    g.strokeStyle = grout;
    g.lineWidth = 3;
    for (let i = 0; i <= n; i++) {
      g.beginPath(); g.moveTo(i * t, 0); g.lineTo(i * t, s); g.stroke();
      g.beginPath(); g.moveTo(0, i * t); g.lineTo(s, i * t); g.stroke();
    }
  }, 5, 5);
}

export function stripes(c1, c2, n = 16) {
  return canvasTex(256, (g, s) => {
    const w = s / n;
    for (let i = 0; i < n; i++) {
      g.fillStyle = i % 2 ? c1 : c2;
      g.fillRect(i * w, 0, w, s);
    }
  }, 6, 1);
}

export function dots(bg, dot, n = 6) {
  return canvasTex(256, (g, s) => {
    g.fillStyle = bg; g.fillRect(0, 0, s, s);
    g.fillStyle = dot;
    const step = s / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      g.beginPath();
      g.arc(x * step + step / 2 + (y % 2) * step / 2, y * step + step / 2, step * 0.12, 0, Math.PI * 2);
      g.fill();
    }
  }, 6, 2);
}

export function rugPattern(c1, c2, c3) {
  return canvasTex(512, (g, s) => {
    g.fillStyle = c1; g.fillRect(0, 0, s, s);
    g.strokeStyle = c2; g.lineWidth = 18;
    g.strokeRect(30, 30, s - 60, s - 60);
    g.strokeStyle = c3; g.lineWidth = 8;
    g.strokeRect(64, 64, s - 128, s - 128);
    g.fillStyle = c2;
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      g.arc(s / 2, s / 2, 40 + i * 30, 0, Math.PI * 2);
      g.lineWidth = 6; g.strokeStyle = i % 2 ? c2 : c3; g.stroke();
    }
  });
}

export function cheeseTex() {
  return canvasTex(256, (g, s) => {
    g.fillStyle = '#ffd24a'; g.fillRect(0, 0, s, s);
    g.fillStyle = '#e8ac1c';
    const holes = [[50, 60, 22], [160, 40, 14], [120, 150, 28], [200, 190, 18], [40, 200, 12], [210, 100, 10]];
    for (const [x, y, r] of holes) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
  });
}

export function grassTex() {
  return canvasTex(256, (g, s) => {
    g.fillStyle = '#7fb069'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 1400; i++) {
      g.fillStyle = Math.random() > 0.5 ? 'rgba(90,150,70,0.6)' : 'rgba(150,200,110,0.5)';
      g.fillRect(Math.random() * s, Math.random() * s, 2, 5);
    }
  }, 40, 40);
}

// Material cache: mat('#ff0000') returns a shared soft "toy plastic" material
const cache = new Map();
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!cache.has(key)) {
    cache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.0, ...opts }));
  }
  return cache.get(key);
}

export function texMat(map, opts = {}) {
  return new THREE.MeshStandardMaterial({ map, roughness: 0.8, ...opts });
}

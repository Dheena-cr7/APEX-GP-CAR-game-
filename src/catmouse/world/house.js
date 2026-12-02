import * as THREE from 'three';
import { World, box } from './builder.js';
import { ROOMS, WALLS, WALL_H, WALL_T, DOOR, HOLE, BASE_ENTRANCES, roomAt } from './layout.js';
import { woodPlanks, tiles, grassTex, mat, texMat } from './materials.js';
import { buildKitchen, buildDining, buildLiving, buildBathroom, buildHallway } from './rooms.js';
import { curtains } from './props.js';
import { buildBaseAndTunnels, buildJail } from './routes.js';

// ── Wallpapers: upper pattern + lower wainscot panel painted into one texture ──
const WALL_STYLES = {
  kitchen:  { paper: '#f7dc8f', pattern: 'dots',    accent: '#fff6d8', wainscot: '#ffffff', panelLine: '#d8cfc0' },
  dining:   { paper: '#d9776a', pattern: 'stripes', accent: '#c4605a', wainscot: '#8a5530', panelLine: '#6b3f22' },
  living:   { paper: '#a9cf98', pattern: 'stripes', accent: '#97bf86', wainscot: '#f3ead8', panelLine: '#d5c7ae' },
  bathroom: { paper: '#b8e0ee', pattern: 'dots',    accent: '#ffffff', wainscot: '#ffffff', panelLine: '#9fc7d6', tiles: true },
  hallway:  { paper: '#ead7b5', pattern: 'diamond', accent: '#dcc39a', wainscot: '#9a6436', panelLine: '#7a4b26' },
  base:     { paper: '#c99a5b', pattern: 'planks',  accent: '#b5854a', wainscot: '#a8743e', panelLine: '#8a5a2c' },
  outside:  { paper: '#f4ebdd', pattern: 'siding',  accent: '#e3d6c2', wainscot: '#b99f80', panelLine: '#9b8466' },
};

const wallpaperCache = new Map();
function wallpaperCanvas(style) {
  if (wallpaperCache.has(style)) return wallpaperCache.get(style);
  const s = WALL_STYLES[style];
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const g = c.getContext('2d');
  const split = 512 * 0.68; // top 68% wallpaper, bottom 32% wainscot (v=0 is canvas bottom)
  g.fillStyle = s.paper; g.fillRect(0, 0, 512, split);
  g.fillStyle = s.accent;
  if (s.pattern === 'stripes') for (let x = 0; x < 512; x += 64) g.fillRect(x, 0, 26, split);
  if (s.pattern === 'dots') for (let y = 20; y < split; y += 48) for (let x = 20 + ((y / 48) % 2) * 24; x < 512; x += 48) { g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); }
  if (s.pattern === 'diamond') for (let y = 0; y < split; y += 64) for (let x = 0; x < 512; x += 64) { g.beginPath(); g.moveTo(x + 32, y + 8); g.lineTo(x + 52, y + 32); g.lineTo(x + 32, y + 56); g.lineTo(x + 12, y + 32); g.fill(); }
  if (s.pattern === 'siding' || s.pattern === 'planks') { g.fillStyle = 'rgba(0,0,0,0.12)'; for (let y = 0; y < split; y += 36) g.fillRect(0, y, 512, 3); }
  // wainscot
  g.fillStyle = s.wainscot; g.fillRect(0, split, 512, 512 - split);
  g.strokeStyle = s.panelLine; g.lineWidth = 5;
  if (s.tiles) {
    for (let y = split; y < 512; y += 40) { g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke(); }
    for (let x = 0; x <= 512; x += 40) { g.beginPath(); g.moveTo(x, split); g.lineTo(x, 512); g.stroke(); }
  } else {
    for (let x = 12; x < 512; x += 128) g.strokeRect(x, split + 22, 104, 512 - split - 52);
  }
  // chair rail + baseboard
  g.fillStyle = '#fffaf0'; g.fillRect(0, split - 6, 512, 12);
  g.fillStyle = 'rgba(70,40,20,0.35)'; g.fillRect(0, 490, 512, 22);
  wallpaperCache.set(style, c);
  return c;
}

function wallMaterial(style, lengthU, v0 = 0, v1 = 1) {
  const t = new THREE.CanvasTexture(wallpaperCanvas(style));
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.repeat.set(Math.max(1, Math.round(lengthU / 4)), v1 - v0);
  t.offset.set(0, v0);
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.92 });
}

const trimMat = mat('#6b4426', { roughness: 0.6 });

function styleAt(x, z) {
  const r = roomAt(x, z);
  if (!r) return 'outside';
  if (r.tunnel) return 'outside';
  return r.id;
}

/** Builds one straight wall with door / mouse-hole openings. */
function buildWall(world, group, w) {
  const openings = w.openings
    .map(o => ({ ...o, half: (o.type === 'door' ? DOOR.width : HOLE.width) / 2, h: o.type === 'door' ? DOOR.height : HOLE.height }))
    .sort((a, b) => a.at - b.at);

  const pieces = []; // [from, to, bottom, top]
  let cur = w.from - (w.axis === 'x' ? WALL_T / 2 : 0); // close exterior corners
  const end = w.to + (w.axis === 'x' ? WALL_T / 2 : 0);
  for (const o of openings) {
    pieces.push([cur, o.at - o.half, 0, WALL_H]);
    pieces.push([o.at - o.half, o.at + o.half, o.h, WALL_H]); // lintel
    cur = o.at + o.half;
  }
  pieces.push([cur, end, 0, WALL_H]);

  for (const [a, b, y0, y1] of pieces) {
    const len = b - a; if (len <= 0.01) continue;
    const mid = (a + b) / 2, h = y1 - y0;
    const v0 = y0 / WALL_H, v1 = y1 / WALL_H;
    let geo, pos, mats;
    if (w.axis === 'x') {
      // faces: +x, -x, +y, -y, +z(south side), -z(north side)
      const south = wallMaterial(styleAt(mid, w.at + 1), len, v0, v1);
      const north = wallMaterial(styleAt(mid, w.at - 1), len, v0, v1);
      geo = new THREE.BoxGeometry(len, h, WALL_T);
      mats = [trimMat, trimMat, trimMat, trimMat, south, north];
      pos = [mid, y0 + h / 2, w.at];
      world.addCollider(a, y0, w.at - WALL_T / 2, b, y1, w.at + WALL_T / 2, 'wall');
    } else {
      const east = wallMaterial(styleAt(w.at + 1, mid), len, v0, v1);
      const west = wallMaterial(styleAt(w.at - 1, mid), len, v0, v1);
      geo = new THREE.BoxGeometry(WALL_T, h, len);
      // BoxGeometry face order: +x, -x, +y, -y, +z, -z
      mats = [east, west, trimMat, trimMat, trimMat, trimMat];
      pos = [w.at, y0 + h / 2, mid];
      world.addCollider(w.at - WALL_T / 2, y0, a, w.at + WALL_T / 2, y1, b, 'wall');
    }
    const m = new THREE.Mesh(geo, mats);
    m.position.set(...pos);
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
    world.cameraBlockers.push(m);
  }

  // Decorative frames around openings
  for (const o of openings) {
    const along = (u, y, v, sx, sy, sz, material) => {
      // u = along wall, v = across wall
      if (w.axis === 'x') box(group, sx, sy, sz, material, u, y, w.at + v, { round: 0.03 });
      else box(group, sz, sy, sx, material, w.at + v, y, u, { round: 0.03 });
    };
    if (o.type === 'door') {
      const fm = mat('#f3e7d3');
      for (const side of [-1, 1]) {
        along(o.at - o.half - 0.12, 0, side * 0.34, 0.25, o.h + 0.25, 0.12, fm);
        along(o.at + o.half + 0.12, 0, side * 0.34, 0.25, o.h + 0.25, 0.12, fm);
        along(o.at, o.h, side * 0.34, o.half * 2 + 0.5, 0.25, 0.12, fm);
      }
    } else {
      const ent = BASE_ENTRANCES.find(e => e.route === o.route);
      const fm = mat(ent ? ent.color : '#7a4e2b', { roughness: 0.5 });
      for (const side of [-1, 1]) {
        along(o.at - o.half - 0.08, 0, side * 0.33, 0.16, o.h + 0.12, 0.08, fm);
        along(o.at + o.half + 0.08, 0, side * 0.33, 0.16, o.h + 0.12, 0.08, fm);
        along(o.at, o.h, side * 0.33, o.half * 2 + 0.32, 0.14, 0.08, fm);
      }
    }
  }
}

function buildWindow(group, axis, at, along, y = 2.4, w = 3, h = 2.6) {
  const glass = mat('#cfeeff', { emissive: '#bfe6ff', emissiveIntensity: 0.9, roughness: 0.1 });
  const frame = mat('#fffaf0', { roughness: 0.5 });
  const T = WALL_T + 0.04;
  if (axis === 'x') {
    box(group, w, h, T, glass, along, y, at, { round: 0, shadow: false });
    for (const s of [-1, 1]) {
      box(group, w + 0.3, 0.2, 0.1, frame, along, y - 0.1, at + s * 0.35, { round: 0.03 });
      box(group, w + 0.3, 0.2, 0.1, frame, along, y + h - 0.1, at + s * 0.35, { round: 0.03 });
      box(group, 0.2, h, 0.1, frame, along - w / 2, y, at + s * 0.35, { round: 0.03 });
      box(group, 0.2, h, 0.1, frame, along + w / 2, y, at + s * 0.35, { round: 0.03 });
      box(group, 0.1, h, 0.1, frame, along, y, at + s * 0.35, { round: 0 });
      box(group, w, 0.1, 0.1, frame, along, y + h / 2, at + s * 0.35, { round: 0 });
      box(group, w + 0.6, 0.15, 0.5, frame, along, y - 0.2, at + s * 0.45, { round: 0.04 }); // sill
    }
  } else {
    box(group, T, h, w, glass, at, y, along, { round: 0, shadow: false });
    for (const s of [-1, 1]) {
      box(group, 0.1, 0.2, w + 0.3, frame, at + s * 0.35, y - 0.1, along, { round: 0.03 });
      box(group, 0.1, 0.2, w + 0.3, frame, at + s * 0.35, y + h - 0.1, along, { round: 0.03 });
      box(group, 0.1, h, 0.2, frame, at + s * 0.35, y, along - w / 2, { round: 0.03 });
      box(group, 0.1, h, 0.2, frame, at + s * 0.35, y, along + w / 2, { round: 0.03 });
      box(group, 0.1, h, 0.1, frame, at + s * 0.35, y, along, { round: 0 });
      box(group, 0.1, 0.1, w, frame, at + s * 0.35, y + h / 2, along, { round: 0 });
      box(group, 0.5, 0.15, w + 0.6, frame, at + s * 0.45, y - 0.2, along, { round: 0.04 });
    }
  }
}

function floorPlane(group, r, material) {
  const w = r.maxX - r.minX, d = r.maxZ - r.minZ;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), material);
  m.rotation.x = -Math.PI / 2;
  m.position.set((r.minX + r.maxX) / 2, 0, (r.minZ + r.maxZ) / 2);
  m.receiveShadow = true;
  group.add(m);
  return m;
}

export function buildHouse(scene) {
  const world = new World(scene);
  const group = new THREE.Group();
  group.name = 'house';
  scene.add(group);

  // ── Outside: garden ground ──
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), texMat(grassTex(), { roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.05;
  ground.receiveShadow = true;
  group.add(ground);
  // House foundation slab (covers the house, wall tunnels and the mouse base)
  box(group, 80, 0.6, 71, mat('#cbb8a0'), -1.5, -0.62, 0.5, { round: 0.2 });

  // ── Floors ──
  const floors = {
    kitchen:  texMat(tiles('#fbf4e4', '#e7b779', 8)),
    dining:   texMat(woodPlanks('#a8693a', 8)),
    living:   texMat(woodPlanks('#c48a55', 8)),
    bathroom: texMat(tiles('#ffffff', '#9fd3e3', 10)),
    hallway:  texMat(woodPlanks('#b07745', 6)),
    base:     texMat(woodPlanks('#d4a66a', 10)),
  };
  for (const r of ROOMS) {
    const material = r.tunnel ? texMat(woodPlanks('#6e5640', 3)) : floors[r.id];
    if (material.map) material.map.repeat.set((r.maxX - r.minX) / 5, (r.maxZ - r.minZ) / 5);
    floorPlane(group, r, material).position.y = r.tunnel ? 0.005 : 0.01;
  }

  // ── Walls ──
  for (const w of WALLS) buildWall(world, group, w);

  // ── Windows (exterior walls) with curtains on the inside ──
  const windows = [
    // axis, wall, along, inside(+1/-1), y, w, h, curtain colour
    ['x', -30, -8.5, 1, 2.4, 3, 2.6, '#f2b631'],   // kitchen
    ['x', -30, 14, 1, 2.4, 3.4, 2.6, '#c0504d'],   // dining
    ['z', 36, -12, -1, 2.4, 3.4, 2.6, '#c0504d'],  // dining
    ['z', 36, 3, -1, 2.4, 3, 2.6, '#3f8f8a'],      // living
    ['z', 36, 21, -1, 2.4, 3, 2.6, '#3f8f8a'],     // living
    ['x', 26, 28, -1, 2.4, 3, 2.6, '#3f8f8a'],     // living
    ['z', -36, 9, 1, 2.8, 2.6, 2.2, '#9fd3e3'],    // bathroom
    ['x', 26, -14, -1, 3.0, 3, 2.2, '#9fd3e3'],    // bathroom
    ['z', -36, -5, 1, 2.4, 3, 2.6, '#f2b631'],     // kitchen (west)
  ];
  for (const [axis, at, along, inside, y, w, h, col] of windows) {
    buildWindow(group, axis, at, along, y, w, h);
    curtains(group, axis, at, along, inside, w, y + h + 0.5, col);
  }

  // ── Rooms ──
  buildKitchen(world, group);
  buildDining(world, group);
  buildLiving(world, group);
  buildBathroom(world, group);
  buildHallway(world, group);
  buildBaseAndTunnels(world, group);
  buildJail(world, group);

  return world;
}

export function buildLighting(scene, renderer, shadowsOn = true, mapSize = 2048) {
  scene.background = new THREE.Color('#f3d2a6');
  scene.fog = new THREE.Fog('#f3d2a6', 95, 210);

  const hemi = new THREE.HemisphereLight('#fff3e0', '#8c6a4c', 1.6);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight('#ffe3bd', 2.6);
  sun.position.set(-26, 56, 32);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = shadowsOn;
  sun.shadow.mapSize.set(mapSize, mapSize);
  const s = sun.shadow.camera;
  s.left = -48; s.right = 48; s.top = 48; s.bottom = -48; s.near = 5; s.far = 160;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 4;
  scene.add(sun, sun.target);

  // Warm "lamp" fill lights (no shadows — cheap)
  const lamps = [
    [-20, 4.5, -16, '#ffd59a', 85],  // kitchen
    [21, 4.5, -16, '#ffc988', 85],   // dining
    [34, 4.2, 0.6, '#ffcf8a', 60],   // living floor lamp
    [21, 4.5, 15, '#ffd6a0', 70],    // living centre
    [-20, 4.5, 12, '#e8f6ff', 70],   // bathroom (cool)
    [0, 4.5, -14, '#ffe0b0', 40],    // hallway north
    [0, 4.5, 10, '#ffe0b0', 40],     // hallway south
    [0, 2.2, 30, '#ffb860', 30],     // mouse base lantern
  ];
  for (const [x, y, z, c, i] of lamps) {
    const l = new THREE.PointLight(c, i, 28, 1.6);
    l.position.set(x, y, z);
    scene.add(l);
  }
  return { sun, hemi };
}

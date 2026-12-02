import * as THREE from 'three';
import { pivot, makeTail, animateTail, damp } from './common.js';
import { cheeseWedge } from '../world/props.js';
import { dizzyStars } from '../game/items.js';

// ─────────────────────────────────────────────────────────────
//  MOUSE — cute low-poly cartoon mouse (built in code, no asset files).
//  Grey faceted fur, big round pink ears, huge glossy black eyes with brows, white muzzle + buck teeth,
//  white belly, pink hands / feet / tail, red collar with a golden bell.
//  Faces +Z. Animations: idle (breathing, sniffing, ear twitches, looking around, the odd happy squint),
//  walk, run (leaning sprint, arms pumping, ears back), jump / fall, sneak, plus one-shot actions
//  pickup, deliver, caught, rescue, victory; states: carrying (cheese overhead), dizzy, stuck in glue.
// ─────────────────────────────────────────────────────────────

// Overall model scale. 0.64 → ~0.92 units tall to the tips of the big ears (~0.68 to the top of the head):
// still a medium cartoon house mouse, a bit under half the cat's height.
export const MOUSE_SCALE = 0.64;
const easeOutBack = k => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;

// Shared geometry: a faceted ball for the low-poly fur, a smooth one for the glossy eyes
const LOW = new THREE.IcosahedronGeometry(1, 2);
const SMOOTH = new THREE.SphereGeometry(1, 20, 14);

let M = null;
function mats() {
  if (M) return M;
  const flat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.78, flatShading: true, ...extra });
  M = {
    fur: flat('#8b8a9e'),
    furDark: flat('#7d7a8b'),
    belly: flat('#eeeaf2'),
    muzzle: flat('#f4f1f6'),
    pink: flat('#f7a3b6', { roughness: 0.65 }),
    earInner: flat('#f58cab', { roughness: 0.7, side: THREE.DoubleSide }),
    nose: new THREE.MeshStandardMaterial({ color: '#f47f9d', roughness: 0.35 }),
    eye: new THREE.MeshPhysicalMaterial({ color: '#0d0b10', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 }),
    shine: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
    brow: new THREE.MeshStandardMaterial({ color: '#2a2530', roughness: 0.6 }),
    tooth: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35 }),
    mouth: new THREE.MeshStandardMaterial({ color: '#5a2a35', roughness: 0.6 }),
    whisker: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 }),
    collar: flat('#d93636', { roughness: 0.55 }),
    bell: new THREE.MeshStandardMaterial({ color: '#f3b52c', metalness: 0.75, roughness: 0.28, flatShading: true }),
    bellSlit: new THREE.MeshStandardMaterial({ color: '#5a3a10', roughness: 0.6 }),
  };
  return M;
}

function part(parent, geo, mat, [x, y, z], [sx, sy, sz], shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.scale.set(sx, sy, sz);
  m.castShadow = shadow; m.receiveShadow = true;
  parent.add(m);
  return m;
}

export class MouseCharacter {
  /** `color` = the team colour (small charm on the collar; UI and minimap use the same colour) */
  constructor({ name = 'Pip', color = '#ff7a9a' } = {}) {
    const K = mats();
    this.name = name;
    this.root = new THREE.Group();
    this.root.scale.setScalar(MOUSE_SCALE);
    this.baseScale = MOUSE_SCALE;
    this.aiming = false; this.aimW = 0;
    this.t = Math.random() * 10;
    this.action = null; this.actionT = 0;
    this.carrying = false;
    this.blink = 0;
    this.lookT = 2 + Math.random() * 3; this.lookYaw = 0; this.lookTarget = 0;
    this.smileT = 6 + Math.random() * 6; this.smile = 0;

    // ── body: a soft pear (hips pivot so squash / stretch looks natural) ──
    this.body = pivot(this.root, 0, 0.12, 0);
    this.torso = part(this.body, LOW, K.fur, [0, 0.19, -0.02], [0.27, 0.27, 0.25]);
    part(this.body, LOW, K.fur, [0, 0.36, 0.0], [0.205, 0.2, 0.195]);                    // chest
    part(this.body, LOW, K.belly, [0, 0.23, 0.115], [0.19, 0.25, 0.13]);                  // white belly
    for (const s of [-1, 1]) part(this.body, LOW, K.fur, [s * 0.15, 0.08, -0.03], [0.12, 0.14, 0.15]); // haunches

    // ── head: big and round (chibi), slightly wider than tall ──
    this.head = pivot(this.body, 0, 0.7, 0.05);
    const H = this.head;
    part(H, LOW, K.fur, [0, 0, 0], [0.305, 0.275, 0.275]);
    part(H, LOW, K.muzzle, [0, -0.095, 0.2], [0.17, 0.115, 0.115]);                     // white muzzle
    for (const s of [-1, 1]) part(H, LOW, K.muzzle, [s * 0.075, -0.075, 0.215], [0.085, 0.07, 0.07]); // puffy whisker pads
    part(H, SMOOTH, K.nose, [0, -0.04, 0.315], [0.048, 0.038, 0.034]);                     // pink nose
    part(H, SMOOTH, K.shine, [-0.012, -0.027, 0.343], [0.012, 0.008, 0.005], false);
    // smile + buck teeth
    const smile = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.007, 6, 16, Math.PI), K.mouth);
    smile.position.set(0, -0.115, 0.3); smile.rotation.set(0.25, 0, Math.PI); H.add(smile);
    this.teeth = [];
    for (const s of [-1, 1]) {
      const t = part(H, new THREE.BoxGeometry(1, 1, 1), K.tooth, [s * 0.017, -0.168, 0.292], [0.03, 0.05, 0.016]);
      t.rotation.x = 0.2; this.teeth.push(t);
    }
    // eyes: big glossy black ovals with two highlights; brows above; "^^" happy arcs for celebrations
    this.eyes = []; this.happyEyes = [];
    for (const s of [-1, 1]) {
      const e = pivot(H, s * 0.118, 0.045, 0.218);
      e.rotation.y = s * 0.28;
      part(e, SMOOTH, K.eye, [0, 0, 0], [0.084, 0.104, 0.055], false);
      part(e, SMOOTH, K.shine, [s * -0.025, 0.04, 0.047], [0.028, 0.03, 0.01], false);
      part(e, SMOOTH, K.shine, [s * 0.025, -0.035, 0.047], [0.013, 0.013, 0.006], false);
      this.eyes.push(e);
      const brow = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.009, 5, 12, Math.PI * 0.7), K.brow);
      brow.position.set(s * 0.125, 0.165, 0.235); brow.rotation.set(-0.25, s * 0.3, Math.PI * 0.15 + (s < 0 ? 0.1 : -0.1)); H.add(brow);
      const happy = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 6, 14, Math.PI), K.brow);
      happy.position.set(s * 0.118, 0.035, 0.262); happy.rotation.y = s * 0.28; happy.visible = false; H.add(happy);
      this.happyEyes.push(happy);
    }
    // ears: huge round discs, pink inside, a little faceted rim
    this.ears = [];
    for (const s of [-1, 1]) {
      const ear = pivot(H, s * 0.22, 0.2, -0.04);
      ear.rotation.z = -s * 0.42; ear.rotation.y = s * -0.18;
      part(ear, LOW, K.fur, [0, 0.16, 0], [0.205, 0.205, 0.06]);
      part(ear, LOW, K.earInner, [0, 0.16, 0.035], [0.155, 0.155, 0.03]);
      this.ears.push(ear);
    }
    // whiskers: thin white strands fanning out of the muzzle
    for (const s of [-1, 1]) for (const k of [-1, 0, 1]) {
      const c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(s * 0.11, -0.08, 0.26), new THREE.Vector3(s * 0.26, -0.065 + k * 0.03, 0.25), new THREE.Vector3(s * 0.42, -0.07 + k * 0.07, 0.19));
      H.add(new THREE.Mesh(new THREE.TubeGeometry(c, 8, 0.004, 4), K.whisker));
    }

    // ── collar with a golden bell (+ a tiny charm in the team colour) ──
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.035, 6, 18), K.collar);
    collar.rotation.x = Math.PI / 2 - 0.2; collar.position.set(0, 0.47, 0.02); collar.castShadow = true; this.body.add(collar);
    this.bell = pivot(this.body, 0, 0.42, 0.2);
    part(this.bell, LOW, K.bell, [0, 0, 0], [0.052, 0.052, 0.052]);
    part(this.bell, new THREE.BoxGeometry(1, 1, 1), K.bellSlit, [0, -0.018, 0.045], [0.05, 0.008, 0.012], false);
    part(this.bell, SMOOTH, K.bellSlit, [0, -0.03, 0.04], [0.012, 0.012, 0.012], false);
    part(this.body, LOW, new THREE.MeshStandardMaterial({ color, roughness: 0.4, flatShading: true }), [0.085, 0.44, 0.175], [0.026, 0.03, 0.014]);

    // ── arms: grey upper arm, pink hands held in front of the chest ──
    this.arms = [];
    for (const s of [-1, 1]) {
      const a = pivot(this.body, s * 0.17, 0.38, 0.1);
      part(a, LOW, K.fur, [0, -0.05, 0.02], [0.055, 0.085, 0.055]);
      part(a, LOW, K.pink, [s * -0.01, -0.12, 0.05], [0.05, 0.06, 0.05]);
      this.arms.push(a);
    }
    // ── feet: big pink ovals ──
    this.feet = [];
    for (const s of [-1, 1]) {
      const f = pivot(this.root, s * 0.135, 0.06, 0.05);
      part(f, LOW, K.pink, [0, -0.005, 0.05], [0.085, 0.05, 0.12]);
      this.feet.push(f);
    }

    // ── tail: long, thin and pink, curling up behind ──
    this.tail = makeTail(this.body, { segments: 12, length: 0.95, r0: 0.032, r1: 0.013, material: K.pink, x: 0, y: 0.1, z: -0.25 });
    this.tail.root.rotation.x = 0.35;
    // a little bow in the team colour where the tail starts (lets teammates tell each other apart from behind)
    const bowMat = new THREE.MeshStandardMaterial({ color, roughness: 0.45, flatShading: true });
    for (const sd of [-1, 1]) {
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.09, 5), bowMat);
      c.rotation.z = sd * Math.PI / 2; c.position.set(sd * 0.045, 0.0, 0.0); this.tail.segs[1].add(c);
    }
    part(this.tail.segs[1], LOW, bowMat, [0, 0, 0], [0.024, 0.024, 0.024]);

    // carried cheese (hidden until carrying): held overhead, stood up so the camera behind sees the holey face
    this.cheese = cheeseWedge(0.92, { glow: 1.9 });
    this.cheese.position.set(0, 1.44, 0.02);
    this.cheese.rotation.set(-1.2, 0, 0.18);
    this.cheese.visible = false;
    this.body.add(this.cheese);

    // dizzy stars (shown after a cartoon smash into a wall)
    this.stars = dizzyStars();
    this.stars.position.set(0, 0.4, 0.02);
    this.head.add(this.stars);
    this.dizzy = 0; this.stuck = false; this.struggle = false; this.dizzyT = 0;

    this.root.traverse(o => { if (o.isMesh && !o.userData.noShadow && o.castShadow !== false) o.castShadow = true; });
  }

  setCarrying(v) { this.carrying = v; this.cheese.visible = v; }
  /** winding up a throw: cheese pulled back behind the head */
  setAiming(on) { this.aiming = on; }
  /** dazed after smashing into something: spinning stars + wobble (first moment = pancake squash) */
  setDizzy(on) { if (on && !this.dizzy) this.dizzyT = 0; this.dizzy = on ? 1 : 0; this.stars.visible = on; }
  /** stuck in glue: feet planted, tugging; `struggle` = player is holding E (harder tugging) */
  setStuck(on, struggle = false) { this.stuck = on; this.struggle = on && struggle; }

  /** Play a one-shot procedural action: 'pickup' | 'deliver' | 'caught' | 'rescue' | 'victory' */
  play(name, duration = 0.8) { this.action = name; this.actionT = 0; this.actionDur = duration; }

  /**
   * @param dt     seconds
   * @param state  { speed01: 0..1 (0 idle, ~0.55 walk, 1 run), grounded, vy }
   */
  update(dt, state) {
    this.t += dt;
    const t = this.t;
    const s = state.speed01;
    const stride = 8 + s * 10;
    const run = Math.max(0, (s - 0.62) / 0.38);      // 0 walk … 1 full sprint

    // Base pose targets
    let bodyY = 0.12, squashY = 1, lean = 0, headTilt = 0, armSwing = 0, earFlop = 0, headYaw = 0, bellSwing = 0;
    let happy = false;

    if (!state.grounded) {
      // airborne: stretch on the way up (arms up, ears streaming), tuck on the way down
      squashY = state.vy > 0 ? 1.15 : 0.95;
      lean = state.vy > 0 ? -0.15 : 0.25;
      armSwing = state.vy > 0 ? -1.6 : -0.7;
      earFlop = state.vy > 0 ? -0.5 : 0.35;
      this.feet.forEach((f, i) => { f.rotation.x = damp(f.rotation.x, i ? 0.7 : -0.5, 12, dt); f.position.y = damp(f.position.y, 0.13, 12, dt); f.position.z = damp(f.position.z, i ? -0.05 : 0.12, 12, dt); });
    } else if (state.sneak) {
      // sneak: low crouch, tiny careful tiptoe steps, ears flat, tail low
      const ph = t * 7;
      const m = Math.min(1, s * 4);
      bodyY = 0.04 + Math.abs(Math.sin(ph)) * 0.015 * m;
      squashY = 0.82; lean = 0.32; earFlop = 0.6; armSwing = -0.5 + Math.sin(ph) * 0.3 * m;
      headTilt = Math.sin(ph * 0.5) * 0.04 * m;
      this.feet.forEach((f, i) => {
        const p = ph + i * Math.PI;
        f.position.z = 0.05 + Math.sin(p) * 0.07 * m;
        f.position.y = 0.06 + Math.max(0, Math.cos(p)) * 0.03 * m;
        f.rotation.x = Math.sin(p) * 0.2 * m;
      });
    } else if (s > 0.05) {
      // walk → run: the sprint leans far forward with arms pumping, longer strides and ears pinned back
      const ph = t * stride;
      bodyY = 0.12 + Math.abs(Math.sin(ph)) * (0.05 + 0.05 * run) * (0.5 + s);
      lean = 0.12 + s * 0.2 + run * 0.28;
      armSwing = Math.sin(ph) * (0.8 + 0.5 * run) * s;
      earFlop = s * 0.35 + run * 0.35;
      headTilt = Math.sin(ph * 0.5) * 0.05;
      bellSwing = Math.sin(ph) * 0.4 * s;
      this.feet.forEach((f, i) => {
        const p = ph + i * Math.PI;
        f.position.z = 0.05 + Math.sin(p) * (0.14 + 0.05 * run) * (0.6 + s);
        f.position.y = 0.06 + Math.max(0, Math.cos(p)) * (0.08 + 0.05 * run) * (0.6 + s);
        f.rotation.x = Math.sin(p) * 0.45;
      });
    } else {
      // idle: breathing, sniffing, looking around, now and then a happy little squint
      bodyY = 0.12 + Math.sin(t * 2.2) * 0.008;
      squashY = 1 + Math.sin(t * 2.2) * 0.02;
      headTilt = Math.sin(t * 0.7) * 0.08;
      this.lookT -= dt;
      if (this.lookT <= 0) { this.lookTarget = Math.random() < 0.4 ? 0 : (Math.random() * 2 - 1) * 0.55; this.lookT = 1.5 + Math.random() * 3; }
      headYaw = this.lookTarget;
      this.smileT -= dt;
      if (this.smileT <= 0) { this.smile = 1.1; this.smileT = 8 + Math.random() * 8; }
      this.feet.forEach(f => { f.position.z = damp(f.position.z, 0.05, 10, dt); f.position.y = damp(f.position.y, 0.06, 10, dt); f.rotation.x = damp(f.rotation.x, 0, 10, dt); });
      this.head.position.z = 0.05 + Math.max(0, Math.sin(t * 9)) * (Math.sin(t * 0.9) > 0.6 ? 0.012 : 0); // sniff
    }
    if (this.smile > 0) { this.smile -= dt; happy = s < 0.05; }

    // One-shot actions override parts of the pose
    let spin = 0;
    if (this.action) {
      this.actionT += dt;
      const k = Math.min(this.actionT / this.actionDur, 1);
      const bump = Math.sin(k * Math.PI);
      switch (this.action) {
        case 'pickup': lean = 0.7 * bump; armSwing = -1.2 * bump; break;
        case 'deliver': bodyY += bump * 0.45; spin = k * Math.PI * 2; armSwing = -2.2 * bump; happy = true; break;
        case 'victory': bodyY += Math.abs(Math.sin(k * Math.PI * 3)) * 0.5; spin = k * Math.PI * 4; armSwing = -2.6; earFlop = -0.5; happy = true; break;
        case 'caught': squashY = 1 - 0.4 * bump; headTilt = Math.sin(this.actionT * 18) * 0.3; earFlop = 0.8; break;
        case 'rescue': spin = k * Math.PI * 2; bodyY += bump * 0.3; armSwing = -2.4 * bump; happy = true; break;
        case 'throw': {                                   // fling: arms whip from behind the head to straight ahead
          const sw = Math.min(1, k / 0.35);
          armSwing = -3.3 + 2.6 * easeOutBack(sw); lean = -0.25 + 0.55 * Math.sin(Math.min(1, k * 1.6) * Math.PI); bodyY += bump * 0.04;
          this.throwArm = armSwing; break;
        }
      }
      if (k >= 1) this.action = null;
    }

    // celebration hops lift the whole mouse, feet included
    const hop = this.action === 'victory' || this.action === 'deliver' || this.action === 'rescue' ? Math.max(0, bodyY - 0.12) : 0;
    this.feet.forEach(f => { f.position.y = Math.max(f.position.y, 0.06 + hop); });

    // aiming a throw: lean back, cheese drawn back behind the head
    this.aimW = damp(this.aimW, this.aiming && this.carrying ? 1 : 0, 10, dt);
    if (this.carrying) armSwing = -2.6 - 0.8 * this.aimW; // arms up holding cheese (further back while aiming)
    lean -= 0.25 * this.aimW;
    this.cheese.position.z = 0.02 - 0.32 * this.aimW;
    this.cheese.position.y = 1.44 - 0.12 * this.aimW;
    if (this.action === 'throw') armSwing = this.throwArm;

    // ── cartoon states ──
    let wobble = 0;
    if (this.dizzy) {
      this.dizzyT += dt;
      const smash = Math.max(0, 1 - this.dizzyT / 0.35);           // SPLAT: flattened for a moment…
      squashY = 1 - 0.55 * smash; lean = -0.35 * smash;
      wobble = Math.sin(t * 7) * 0.22 * (1 - smash);                  // …then woozy circles
      headTilt = Math.sin(t * 5) * 0.35; earFlop = 0.7; armSwing = 0.6 + Math.sin(t * 6) * 0.3;
      this.stars.rotation.y = t * 6;
      happy = false;
    } else if (this.stuck) {
      const kk = this.struggle ? 1 : 0.35, ph = t * (this.struggle ? 16 : 6);
      lean = 0.35 + Math.sin(ph) * 0.25 * kk; squashY = 0.92 + Math.sin(ph) * 0.08 * kk;
      armSwing = Math.sin(ph * 1.3) * 1.6 * kk - 0.5; earFlop = 0.5; headTilt = Math.sin(ph * 0.5) * 0.25 * kk;
      this.feet.forEach((f, i) => { f.position.y = 0.03; f.position.z = 0.05 + (i ? 0.04 : -0.04); f.rotation.x = 0; });
      happy = false;
    }

    this.body.position.y = damp(this.body.position.y, bodyY, 18, dt);
    this.body.scale.y = damp(this.body.scale.y, squashY, 14, dt);
    this.body.scale.x = this.body.scale.z = damp(this.body.scale.x, 1 / Math.sqrt(squashY), 14, dt);
    this.body.rotation.x = damp(this.body.rotation.x, lean, 10, dt);
    this.body.rotation.y = spin;
    this.body.rotation.z = wobble;
    this.lookYaw = damp(this.lookYaw, headYaw, 4, dt);
    this.head.rotation.y = this.lookYaw;
    this.head.rotation.z = damp(this.head.rotation.z, headTilt, 8, dt);
    this.head.rotation.x = damp(this.head.rotation.x, -lean * 0.6, 8, dt);
    const twoHanded = this.carrying || this.action === 'throw';
    this.arms.forEach((a, i) => { a.rotation.x = damp(a.rotation.x, i ? armSwing : (twoHanded ? armSwing : -armSwing), this.action === 'throw' ? 30 : 14, dt); });
    this.bell.rotation.x = damp(this.bell.rotation.x, bellSwing + lean * 0.5, 10, dt);

    // ears: flop back when running + random twitch
    const twitch = Math.sin(t * 13) > 0.97 ? 0.3 : 0;
    this.ears.forEach((e, i) => { e.rotation.x = damp(e.rotation.x, -earFlop + (i ? twitch : 0), 12, dt); });

    // eyes: blink every few seconds; "^^" when happy, squint when dazed
    this.blink -= dt;
    if (this.blink < -0.12) this.blink = 2 + Math.random() * 3;
    const open = happy ? 0.05 : this.dizzy ? 0.35 : this.blink < 0 ? 0.1 : 1;
    this.eyes.forEach(e => (e.scale.y = damp(e.scale.y, open, 40, dt)));
    this.happyEyes.forEach(h => (h.visible = happy));

    animateTail(this.tail, t, state.sneak
      ? { swing: 0.06, speed: 2, curl: -0.2 }
      : { swing: 0.12 + s * 0.25, speed: 3 + s * 9, curl: state.grounded ? 0.55 - s * 0.6 - run * 0.2 : 1.2 });
  }
}

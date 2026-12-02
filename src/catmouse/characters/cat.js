import * as THREE from 'three';
import { damp } from './common.js';
import { buildCatModel, TAIL_N } from './catModel.js';

// ─────────────────────────────────────────────────────────────
//  CAT — "Whiskers", the alley-boss tomcat (model: ./catModel.js — one skinned mesh on a bone skeleton).
//  Everything is animated procedurally on the bones, driven by the same inputs as before
//  (speed, grounded, vertical speed, sneak) so the controller, bots and network code are untouched.
//
//  Skeleton: yaw (spin / lunge) → rig (height, pitch, roll) → spine → chest / hips
//            → legs (upper → lower → paw → claws), neck → head → jaw, ears, eyes (pupil, lid, ^-eye), brows;
//            neck → bandana knot; hips → 14-bone tail.
//  Legs:     two-bone IK. Each paw gets a floor target from the gait clock; planted paws move backwards at exactly the
//            body's speed, so they don't slide. Walk (lateral sequence) blends into a rotary gallop as speed rises.
//  Clips:    idle (breathing, looking around, ear flicks, tail swish, the odd big yawn), alert "search" scan, sneak,
//            walk, run, jump (push-off crouch, tucked legs, tail up for balance), fall, landing squash,
//            turn lean + head lead + tail counter-swing, catch (claws out, lunge, jaws open),
//            slip on oil (scramble + dizzy), victory and defeat.
//  API (unchanged): root, update(dt, state), play(name, duration), setSlip(on), alertMode, action, moveW, phase, legs[i].paw.
// ─────────────────────────────────────────────────────────────

const V = new THREE.Vector3(), T = new THREE.Vector3(), A = new THREE.Vector3();
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const bell = (k, a, b) => (k <= a || k >= b ? 0 : Math.sin(((k - a) / (b - a)) * Math.PI));
const TAU = Math.PI * 2;

const WALK_OFF = [0.25, 0.75, 0.0, 0.5];      // [LF, RF, LH, RH] lateral-sequence walk
const GALLOP_OFF = [0.45, 0.55, 0.0, 0.1];    // rotary gallop

export class CatCharacter {
  constructor() {
    const M = buildCatModel();
    this.model = M;
    const b = M.bones;
    this.root = new THREE.Group();
    this.root.name = 'cat';
    this.root.add(M.yaw, M.mesh, M.ink);
    this.root.updateMatrixWorld(true);
    M.mesh.bind(M.skeleton);
    M.ink.bind(M.skeleton);

    this.yaw = b.yaw; this.rig = b.rig; this.spine = b.spine; this.chest = b.chest; this.hips = b.hips;
    this.neck = b.neck; this.head = b.head; this.jaw = b.jaw; this.knot = b.knot;
    this.ears = [-1, 1].map(s => ({ p: b[s < 0 ? 'earL' : 'earR'], s, twitch: 0, twitchV: 0, next: 1 + Math.random() * 4 }));
    this.eyes = [-1, 1].map(s => { const S = s < 0 ? 'L' : 'R'; return { e: b['eye' + S], pupil: b['pupil' + S], lid: b['lid' + S], happy: b['happy' + S] }; });
    this.brows = [-1, 1].map(s => ({ p: b[s < 0 ? 'browL' : 'browR'], s, y0: b[s < 0 ? 'browL' : 'browR'].position.y }));
    for (const E of this.eyes) E.happy.scale.setScalar(0.001);
    const leg = (n, a, bb, front) => ({ upper: b[n + 'U'], lower: b[n + 'L'], paw: b[n + 'P'], claws: b[n + 'C'] || null, a, b: bb, front,
      x: b[n + 'U'].position.x, baseZ: b[n + 'U'].position.z + (front ? 0.13 : -0.13), swing: 0 });
    this.legs = [leg('fl', 0.36, 0.36, true), leg('fr', 0.36, 0.36, true), leg('hl', 0.38, 0.4, false), leg('hr', 0.38, 0.4, false)];
    for (const L of this.legs) if (L.claws) L.claws.scale.setScalar(0.001);
    this.tail = [...Array(TAIL_N).keys()].map(i => b['tail' + i]);
    this.spineY = this.spine.position.y;

    // ── animation state ──
    this.t = 0; this.phase = 0;
    this.moveW = 0; this.gaitW = 0; this.sneakW = 0; this.airW = 0; this.searchW = 0; this.fallW = 0;
    this.still = 0; this.yawRate = 0; this.prevYaw = null; this.roll = 0;
    this.spring = { x: 0, v: 0 }; this.wasGrounded = true; this.lastVy = 0;
    this.look = { yaw: 0, pitch: 0, tYaw: 0, tPitch: 0, next: 2 };
    this.blinkT = 2; this.blinking = 0; this.lidW = 0.35; this.pupilW = 0.2; this.angerW = 0.3; this.clawW = 0;
    this.tailP = { lift: 0.9, curl: 0.3, sway: 0.15, speed: 2, bend: 0 };
    this.knotV = 0; this.knotA = 0;
    this.action = null; this.actionT = 0; this.actionDur = 1;
    this.yawnT = 8 + Math.random() * 8;
    this.alertMode = false;
  }

  /** Two-bone IK in the leg's side plane. Target is in `yaw` space (the floor is y = 0 there). */
  solveLeg(L, target, parentPitch) {
    L.upper.getWorldPosition(V);
    this.yaw.worldToLocal(V);
    const dy = target.y - V.y, dz = target.z - V.z;
    const a = L.a, b = L.b;
    const d = clamp(Math.hypot(dy, dz), Math.abs(a - b) + 0.01, a + b - 0.005);
    const dir = Math.atan2(-dz, -dy);
    const alpha = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
    const knee = Math.acos(clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1));
    const upperWorld = L.front ? dir + alpha : dir - alpha;            // front elbow points back, hind knee forward
    const lowerRel = L.front ? -(Math.PI - knee) : (Math.PI - knee);
    L.upper.rotation.x = upperWorld - parentPitch;
    L.lower.rotation.x = lowerRel;
    L.paw.rotation.x = -(upperWorld + lowerRel) + (L.front ? 0.6 : -0.35) * L.swing;   // paws level; toes curl while swinging
  }

  /** scrambling on spilled oil: legs windmill in place, body spins and wobbles, eyes go wide */
  setSlip(on) { this.slipping = on; }

  play(name, duration) {
    this.action = name; this.actionT = 0;
    this.actionDur = duration ?? { catch: 0.62, victory: 2.4, defeat: 30, yawn: 2.3 }[name] ?? 1;
  }

  /** state: { speed01, speed?, grounded, vy, sneak } */
  update(dt, state) {
    dt = Math.min(dt, 0.05);
    if (dt <= 0) return;
    this.t += dt;
    const t = this.t;
    const v = state.speed ?? (state.speed01 || 0) * 8.2;
    const grounded = state.grounded !== false;
    const vy = state.vy || 0;
    const sneak = !!state.sneak;

    // turn rate (lean, head lead, tail inertia)
    const yawNow = this.root.rotation.y;
    if (this.prevYaw === null) this.prevYaw = yawNow;
    let dYaw = yawNow - this.prevYaw; dYaw = Math.atan2(Math.sin(dYaw), Math.cos(dYaw));
    this.prevYaw = yawNow;
    this.yawRate = damp(this.yawRate, clamp(dYaw / dt, -8, 8), 8, dt);

    // ── blend weights ──
    const moving = v > 0.2;
    this.moveW = damp(this.moveW, moving ? 1 : 0, moving ? 6 : 4, dt);
    this.gaitW = damp(this.gaitW, smooth((v - 4.8) / 2.4), 3, dt);
    this.sneakW = damp(this.sneakW, sneak ? 1 : 0, 6, dt);
    this.still = moving || !grounded ? 0 : this.still + dt;
    this.searchW = damp(this.searchW, this.alertMode && this.still > 0.8 && !this.action ? 1 : 0, 3, dt);

    // jump / landing: a damped spring offsets the body so the legs absorb push-off and impacts
    if (!grounded && this.wasGrounded && vy > 0) { this.spring.v -= 2.0; this.knotV += 3; }                      // push-off crouch
    if (grounded && !this.wasGrounded) {
      const hard = clamp(-this.lastVy / 10, 0.25, 1.4);
      this.spring.v -= 2.6 * hard; this.knotV -= 6 * hard;                                                       // landing squash
      for (const E of this.ears) E.twitchV -= 7 * hard;
    }
    this.wasGrounded = grounded; this.lastVy = vy;
    this.airW = damp(this.airW, grounded ? 0 : 1, grounded ? 12 : 8, dt);
    this.fallW = damp(this.fallW, !grounded && vy < -2.5 ? 1 : 0, 6, dt);
    for (let k = 0; k < 2; k++) {
      const h = dt / 2, acc = -160 * this.spring.x - 22 * this.spring.v;
      this.spring.v += acc * h; this.spring.x += this.spring.v * h;
    }

    // idle personality: now and then a big, slow, fang-showing yawn
    if (!this.action && !this.alertMode && this.still > 4 && !this.slipping) {
      this.yawnT -= dt;
      if (this.yawnT <= 0) { this.play('yawn'); this.yawnT = 10 + Math.random() * 10; }
    }
    if (this.action === 'yawn' && (moving || this.alertMode || !grounded)) this.action = null;

    // ── gait clock: stride length per gait, frequency follows from speed (planted paws never slide) ──
    const beta = lerp(lerp(0.62, 0.36, this.gaitW), 0.72, this.sneakW);
    const Ldes = lerp(lerp(0.55 + v * 0.07, 1.3, this.gaitW), 0.5, this.sneakW);
    const L = moving ? Math.min(Ldes, (v * beta) / 0.8) : 0;
    const f = moving ? (v * beta) / Math.max(L, 1e-3) : 0;
    this.phase = (this.phase + f * dt) % 1;
    const ph = this.phase, mw = this.moveW, gw = this.gaitW, sw = this.sneakW, aw = this.airW, fw = this.fallW;

    // ── action envelopes ──
    let catchA = 0, lunge = 0, vic = 0, def = 0, yawn = 0, k = 0;
    if (this.action) {
      this.actionT += dt;
      k = this.actionT / this.actionDur;
      if (this.action === 'catch') { catchA = bell(k, 0, 0.3); lunge = bell(k, 0.18, 0.75); }
      if (this.action === 'victory') vic = smooth(k * 6) * smooth((1 - k) * 6);
      if (this.action === 'defeat') def = smooth(this.actionT / 0.8);
      if (this.action === 'yawn') yawn = smooth(k * 3.5) * smooth((1 - k) * 3);
      if (k >= 1) { if (this.action === 'victory') this.yaw.rotation.y = 0; this.action = null; vic = 0; yawn = 0; }
    }

    // ── body ──
    const bob = (-0.02 * Math.cos(ph * 2 * TAU) * (1 - gw) + 0.075 * Math.sin(ph * TAU + 0.6) * gw) * mw;
    const breathe = Math.sin(t * (1.9 + gw * 3)) * (0.012 + 0.01 * (1 - mw));
    const hop = vic ? Math.abs(Math.sin(k * Math.PI * 3)) * 0.4 * vic : 0;
    const height = this.spineY + bob + breathe * 0.4 - 0.05 * gw * mw - 0.24 * sw - 0.15 * catchA - 0.45 * def - 0.07 * this.searchW
      + hop + this.spring.x + 0.04 * yawn;
    this.spine.position.y = height;
    const airPitch = lerp(0.14, -0.26, smooth(0.5 + vy / 8)) * aw;
    const pitch = 0.06 * gw * mw + 0.07 * sw + airPitch - 0.36 * lunge * (k < 0.42 ? 1 : -0.5) + 0.14 * catchA - 0.05 * vic - 0.08 * yawn;
    this.rig.rotation.x = damp(this.rig.rotation.x, pitch, 10, dt);
    this.roll = damp(this.roll, clamp(-this.yawRate * v * 0.016, -0.26, 0.26) + Math.sin(ph * TAU) * 0.035 * mw * (1 - gw) + Math.sin(t * 40) * 0.05 * catchA, 8, dt);
    this.rig.rotation.z = this.roll + Math.sin(t * 0.5) * 0.012 * (1 - mw);
    // swagger: shoulders roll with each step of the walk; spine flexes in the gallop
    const flex = Math.sin(ph * TAU) * 0.22 * gw * mw;
    this.chest.rotation.x = damp(this.chest.rotation.x, flex + 0.05 * sw + breathe * 1.5 - 0.1 * yawn, 12, dt);
    this.chest.rotation.z = damp(this.chest.rotation.z, Math.sin(ph * TAU) * 0.025 * mw * (1 - gw) * (1 - sw), 10, dt);
    this.hips.rotation.x = damp(this.hips.rotation.x, -flex, 12, dt);
    this.hips.rotation.z = damp(this.hips.rotation.z, -Math.sin(ph * TAU) * 0.015 * mw * (1 - gw), 10, dt);
    this.yaw.position.z = damp(this.yaw.position.z, 0.55 * lunge, 18, dt);
    this.yaw.rotation.y = vic ? smooth(k / 0.7) * TAU : damp(this.yaw.rotation.y, 0, 6, dt);

    // ── head & neck: stabilised against body pitch, looks around, leads turns ──
    const L0 = this.look;
    L0.next -= dt;
    if (L0.next <= 0) {
      if (this.searchW > 0.5) { L0.tYaw = (Math.random() * 2 - 1) * 0.95; L0.tPitch = -0.05 + Math.random() * 0.25; L0.next = 0.8 + Math.random() * 1.1; }
      else if (mw < 0.3) { L0.tYaw = Math.random() < 0.4 ? 0 : (Math.random() * 2 - 1) * 0.6; L0.tPitch = (Math.random() - 0.4) * 0.18; L0.next = 2 + Math.random() * 4; }
      else if (this.alertMode && gw < 0.4) { L0.tYaw = (Math.random() * 2 - 1) * 0.45; L0.tPitch = 0; L0.next = 1 + Math.random() * 1.5; }
      else { L0.tYaw = 0; L0.tPitch = 0; L0.next = 1; }
    }
    const lead = clamp(this.yawRate * 0.14, -0.5, 0.5);
    const wantYaw = (mw > 0.5 && !this.alertMode ? 0 : L0.tYaw) * (1 - def) * (1 - yawn) + lead + (vic ? Math.sin(t * 6) * 0.2 * vic : 0);
    const wantPitch = L0.tPitch * (1 - mw * 0.7) + 0.14 * sw + 0.38 * def - 0.25 * vic - 0.15 * catchA + 0.12 * lunge - 0.45 * yawn + 0.12 * fw;
    L0.yaw = damp(L0.yaw, wantYaw, 5, dt); L0.pitch = damp(L0.pitch, wantPitch, 5, dt);
    const bodyPitch = this.rig.rotation.x + this.chest.rotation.x;
    this.neck.rotation.x = damp(this.neck.rotation.x, -bodyPitch * 0.4 + 0.28 * sw + 0.35 * def - 0.32 * lunge - 0.2 * yawn, 8, dt);
    this.neck.position.y = 0.2 - 0.06 * def;
    this.head.rotation.x = -bodyPitch * 0.55 - this.neck.rotation.x * 0.5 + L0.pitch - 0.03 * bob * 10;
    this.head.rotation.y = L0.yaw;
    this.head.rotation.z = -this.roll * 0.6 + 0.2 * def + (vic ? Math.sin(t * 5) * 0.12 * vic : 0) + 0.12 * yawn;

    // ── legs ──
    this.root.updateMatrixWorld(true);
    const ascending = smooth(0.5 + vy / 8);
    this.legs.forEach((Lg, i) => {
      const off = lerp(WALK_OFF[i], GALLOP_OFF[i], gw);
      const p = (ph + off) % 1;
      let z, y, swing = 0;
      if (p < beta) { z = L * (0.5 - p / beta); y = 0; }
      else { const s = (p - beta) / (1 - beta); z = L * (-0.5 + smooth(s)); swing = Math.sin(s * Math.PI); y = swing * lerp(0.12, 0.26, gw) * clamp(v / 2, 0, 1) * (1 - 0.5 * sw); }
      Lg.swing = damp(Lg.swing, swing * mw, 20, dt);
      T.set(Lg.x * (1 + 0.18 * sw), 0.09 + y * mw, Lg.baseZ + z * mw);
      Lg.upper.getWorldPosition(V); this.yaw.worldToLocal(V);
      if (aw > 0.001) {                                           // airborne: tuck on the way up, reach for the floor when falling
        A.set(0, 0, 0);
        if (Lg.front) A.set(0, lerp(lerp(-0.66, -0.4, ascending), -0.6, fw), lerp(lerp(0.26, 0.38, ascending), 0.42, fw));
        else A.set(0, lerp(lerp(-0.6, -0.62, ascending), -0.68, fw), lerp(lerp(0.04, -0.42, ascending), -0.12, fw));
        T.lerp(A.add(V).setX(T.x * (1 + 0.25 * fw)), aw);
      }
      if (lunge && Lg.front) {                                    // swipe up & forward, then slam down in front
        const up = k < 0.42 ? 1 : 0;
        A.set(0, up ? -0.1 : -0.66, up ? 0.66 : 0.72).add(V).setX(T.x * 0.7);
        T.lerp(A, clamp(lunge * 1.6, 0, 1));
        T.y = Math.max(T.y, 0.09);
      }
      if (lunge && !Lg.front) T.z -= 0.25 * lunge;
      if (vic && Lg.front) { A.set(0, -0.28 + Math.sin(t * 12 + i * 3) * 0.08, 0.44).add(V).setX(T.x); T.lerp(A, vic * (hop > 0.05 ? 1 : 0.6)); }
      if (yawn && Lg.front) T.z += 0.18 * yawn;                    // a little forward stretch with the yawn
      if (def) { A.set(0, Lg.front ? -0.22 : -0.26, Lg.front ? 0.44 : 0.18).add(V).setX(T.x); T.lerp(A, def); }
      const parentPitch = this.rig.rotation.x + (Lg.front ? this.chest.rotation.x : this.hips.rotation.x);
      this.solveLeg(Lg, T, parentPitch);
    });
    // claws spring out for the pounce (and scrabble on oil)
    this.clawW = damp(this.clawW, Math.max(smooth(catchA * 2), lunge, this.slipping ? 0.7 : 0), 18, dt);
    for (const Lg of this.legs) if (Lg.claws) Lg.claws.scale.setScalar(Math.max(0.001, this.clawW));

    // ── ears: twitch springs; flatten when running, pouncing, falling or yawning; prick up when searching ──
    for (const E of this.ears) {
      E.next -= dt;
      if (E.next <= 0) { E.twitchV += (Math.random() < 0.5 ? -1 : 1) * 9; E.next = (this.searchW > 0.5 ? 0.6 : 1.5) + Math.random() * 4; }
      E.twitchV += (-200 * E.twitch - 14 * E.twitchV) * dt; E.twitch += E.twitchV * dt;
      const back = 0.55 * gw * mw + 0.45 * catchA + 0.25 * aw + 0.35 * fw + 0.5 * yawn + 0.6 * (this.slipW || 0);
      const fwd = 0.18 * this.searchW + 0.22 * sw + 0.25 * lunge + 0.08 * (this.alertMode ? 1 : 0);
      E.p.rotation.x = damp(E.p.rotation.x, -back + fwd - 0.25 * def + E.twitch * 0.5, 10, dt);
      E.p.rotation.z = damp(E.p.rotation.z, E.s * -(0.12 + 0.4 * gw * mw + 0.35 * catchA + 1.0 * def + 0.3 * yawn), 10, dt);
      E.p.rotation.y = damp(E.p.rotation.y, E.s * E.twitch * 0.4 + L0.yaw * 0.35 * this.searchW, 10, dt);
    }

    // ── face: brows, lids (heavy-lidded and smug at rest), slit pupils that blow wide when hunting ──
    const slipW = this.slipW || 0;
    const anger = clamp(0.3 + 0.45 * this.searchW + 0.35 * (this.alertMode ? 1 : 0) * mw + 0.5 * gw * mw + 0.8 * Math.max(catchA, lunge) + 0.3 * sw - 0.6 * vic - 1.2 * slipW - 0.5 * def, -0.6, 1);
    this.angerW = damp(this.angerW, anger, 8, dt);
    for (const B of this.brows) {
      B.p.rotation.z = B.s * -(0.32 * this.angerW) + B.s * 0.1 * yawn;     // inner ends down = scowl; up = surprised
      B.p.position.y = B.y0 - 0.025 * Math.max(0, this.angerW) + 0.05 * slipW + 0.03 * yawn + 0.02 * vic;
    }
    this.blinkT -= dt;
    if (this.blinkT <= 0) { this.blinking = Math.random() < 0.25 ? 0.45 : 0.13; this.blinkT = 2.5 + Math.random() * 4; }
    if (this.blinking > 0) this.blinking -= dt;
    const baseLid = 0.36 - 0.18 * this.searchW - 0.2 * Math.max(catchA, lunge) + 0.28 * sw + 0.45 * def + 0.9 * yawn - 0.4 * slipW - 0.15 * fw + 0.1 * gw * mw;
    this.lidW = damp(this.lidW, this.blinking > 0 ? 1 : clamp(baseLid, 0, 1), this.blinking > 0 ? 40 : 10, dt);
    const pupilW = 0.05 + 0.25 * sw + 0.35 * this.searchW + 0.95 * Math.max(catchA, lunge) + 0.4 * vic + 0.7 * slipW + 0.3 * fw;
    this.pupilW = damp(this.pupilW, clamp(pupilW, 0, 1), 6, dt);
    const happy = vic > 0.25;
    for (const E of this.eyes) {
      E.lid.rotation.x = lerp(-1.3, 1.55, happy ? 1 : this.lidW);
      E.pupil.scale.set(1 + 2.6 * this.pupilW, 1 - 0.12 * this.pupilW, 1);
      E.happy.scale.setScalar(happy ? 1 : 0.001);
    }
    this.jaw.rotation.x = damp(this.jaw.rotation.x, 0.55 * lunge + 0.5 * (vic ? bell(k, 0.25, 0.55) + bell(k, 0.65, 0.9) : 0) + 0.75 * yawn + 0.25 * slipW * (0.5 + 0.5 * Math.sin(t * 9)), 14, dt);

    // ── bandana knot: hangs, bounces on landings, streams back when running ──
    this.knotV += (-90 * this.knotA - 9 * this.knotV) * dt;
    this.knotA += this.knotV * dt;
    this.knot.rotation.x = clamp(-0.5 * gw * mw - 0.25 * mw + this.knotA * 0.12 + Math.sin(ph * TAU * 2) * 0.1 * mw - 0.3 * aw, -1.4, 0.6) - this.rig.rotation.x;
    this.knot.rotation.z = Math.sin(t * 2.3) * 0.08 + this.roll * 0.8;

    // ── tail: thick, expressive, with a crooked kink at the tip ──
    const Pt = this.tailP;
    const tgt = def ? { lift: -0.6, curl: 0.1, sway: 0.02, speed: 1 }
      : vic ? { lift: 1.45, curl: 0.05, sway: 0.08, speed: 16 }
      : yawn > 0.2 ? { lift: 0.5, curl: 0.6, sway: 0.08, speed: 1.2 }
      : sw > 0.5 ? { lift: -0.1, curl: 0.02, sway: 0.03, speed: 2 }
      : { lift: lerp(lerp(0.9, 0.75, mw), 0.15, gw * mw) + 0.55 * fw + 0.25 * aw, curl: lerp(lerp(0.4, 0.15, mw), -0.05, gw * mw), sway: lerp(lerp(0.17, 0.1, mw), 0.06, gw), speed: lerp(lerp(1.5, 3, mw), 7, gw) };
    if (this.searchW > 0.5 && !def && !vic) { tgt.lift = 0.55; tgt.curl = 0.25; tgt.sway = 0.1; tgt.speed = 2.6; }   // a slow, menacing lash
    for (const key of ['lift', 'curl', 'sway', 'speed']) Pt[key] = damp(Pt[key], tgt[key], 3, dt);
    Pt.bend = damp(Pt.bend, clamp(-this.yawRate * 0.13, -0.55, 0.55), 3, dt);
    const flickOn = (this.searchW > 0.5 || sw > 0.5) ? 1 : 0;
    const n = this.tail.length;
    this.tail.forEach((s, i) => {
      const u = i / n;
      const wave = Math.sin(t * Pt.speed - i * 0.42) * Pt.sway * (0.35 + u);
      const flick = flickOn * (u > 0.72 ? Math.sin(t * 12 + i) * 0.28 * (u - 0.72) * 4 : 0);
      const kink = i >= n - 3 ? (i === n - 3 ? 0.55 : 0.18) : 0;             // the crooked tip
      s.rotation.y = wave + flick + Pt.bend / n * 2.4 + kink * 0.5;
      s.rotation.x = (i === 0 ? Pt.lift : 0) + Pt.curl * Math.pow(u, 1.4) * 0.45 + (i > 0 ? Math.sin(t * Pt.speed * 0.7 - i * 0.4) * 0.04 * (1 + gw) : 0)
        + (i === 0 ? -0.15 * flex : 0) + kink * 0.6;
    });

    // ── slipping on oil (layered on a flat-out in-place gallop that the Mover asks for) ──
    this.slipW = damp(this.slipW || 0, this.slipping ? 1 : 0, this.slipping ? 14 : 5, dt);
    if (this.slipW > 0.01) {
      const w = this.slipW;
      this.yaw.rotation.y += Math.sin(t * 7.5) * 0.9 * w;
      this.rig.rotation.z += Math.sin(t * 13) * 0.28 * w;
      this.rig.rotation.x += Math.sin(t * 9 + 1) * 0.12 * w;
      this.head.rotation.z += Math.sin(t * 11) * 0.3 * w;
      this.head.rotation.y += Math.sin(t * 6.5) * 0.35 * w;
      this.tail.forEach((s, i) => { s.rotation.y += Math.sin(t * 20 - i) * 0.3 * w; s.rotation.x += 0.2 * w; });
    }
  }
}

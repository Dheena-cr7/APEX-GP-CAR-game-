import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { moveCharacter } from '../physics/collision.js';
import { damp } from '../characters/common.js';

/**
 * Mover: a character body that walks, runs, jumps and collides.
 * Shared by the human PlayerController and the AI bots, so both obey exactly the same physics.
 */
export class Mover {
  constructor(world) {
    this.world = world;
    this.body = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), grounded: true };
    this.facing = 0;
    this.coyote = 0; this.jumpBuffer = 0;
    this.speedScale = 1;
    this.frozen = false; // true while in jail
    this.held = false;   // stuck in glue / dizzy / slipping: no control, but physics still runs
    this.onBonk = null;  // called when a running mouse smashes into something
    this.bonkFrom = null;
  }

  setCharacter(character, role, spawn) {
    this.character = character;
    this.role = role;
    this.cfg = { ...CONFIG[role], gravity: CONFIG.gravity };
    this.teleport(spawn.x, spawn.z, spawn.facing ?? this.facing, spawn.y ?? 0);
  }

  teleport(x, z, facing = this.facing, y = 0) {
    this.body.pos.set(x, y, z);
    this.body.vel.set(0, 0, 0);
    this.facing = facing;
    this.character.root.position.copy(this.body.pos);
    this.character.root.rotation.y = facing;
  }

  /** mx/mz: desired world-space direction (length ≤ 1). Sneaking = slow, crouched and silent. */
  move(dt, mx, mz, running, jumpPressed, sneaking = false) {
    const cfg = this.cfg, b = this.body;
    const wantRun = running;
    if (this.frozen || this.held) { mx = mz = 0; running = false; jumpPressed = false; sneaking = false; }
    this.sneaking = sneaking && b.grounded;
    if (this.sneaking) running = false;
    const moving = Math.hypot(mx, mz) > 0.05;
    const speed = (running ? cfg.runSpeed : this.sneaking ? cfg.walkSpeed * 0.5 : cfg.walkSpeed) * this.speedScale;
    const control = b.grounded ? 1 : (cfg.airControl ?? 0.45);
    b.vel.x = damp(b.vel.x, mx * speed, cfg.accel * control * 0.25, dt);
    b.vel.z = damp(b.vel.z, mz * speed, cfg.accel * control * 0.25, dt);

    // jump with coyote time + input buffer
    this.coyote = b.grounded ? 0.12 : this.coyote - dt;
    this.jumpBuffer = jumpPressed ? 0.14 : this.jumpBuffer - dt;
    let jumped = false;
    if (this.jumpBuffer > 0 && this.coyote > 0) {
      b.vel.y = cfg.jumpVelocity; b.grounded = false;
      this.coyote = 0; this.jumpBuffer = 0; jumped = true;
    }

    const preSpeed = Math.hypot(b.vel.x, b.vel.z);
    if (!this.frozen) moveCharacter(b, cfg, this.world.colliders, dt);
    else b.vel.set(0, 0, 0);

    // Cartoon smash: a mouse sprinting squarely into a wall / table / chair gets knocked silly.
    // It can't trigger again until the mouse has moved away from where it happened.
    if (this.role === 'mouse' && this.onBonk && !this.frozen) {
      const B = CONFIG.bonk;
      if (this.bonkFrom && Math.hypot(b.pos.x - this.bonkFrom.x, b.pos.z - this.bonkFrom.z) > B.rearmDistance) this.bonkFrom = null;
      if (!this.held && !this.bonkFrom && b.grounded && wantRun && preSpeed >= B.minSpeed && b.hit >= B.headOn) {
        this.bonkFrom = { x: b.pos.x, z: b.pos.z };
        b.vel.x = b.vel.z = 0;
        this.onBonk();
      }
    }

    if (moving) {
      let diff = Math.atan2(mx, mz) - this.facing;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      this.facing += diff * (1 - Math.exp(-cfg.turnSpeed * dt));
    }
    const ch = this.character;
    ch.root.position.copy(b.pos);
    ch.root.rotation.y = this.facing;
    // slipping on oil: the legs gallop flat out while the body goes nowhere (cartoon scramble)
    const horiz = ch.slipping ? cfg.runSpeed : Math.hypot(b.vel.x, b.vel.z);
    ch.update(dt, { speed01: Math.min(horiz / cfg.runSpeed, 1), speed: horiz, grounded: b.grounded, vy: b.vel.y, sneak: this.sneaking });
    return jumped;
  }

  /** Is there something low overhead that the cat can't fit under? (sofa, tub, coffee table…) */
  isUnderCover() {
    const p = this.body.pos, h = this.cfg.height;
    for (const c of this.world.colliders) {
      if (c.min.y > p.y + h * 0.9 && c.min.y < p.y + CONFIG.cat.height &&
          p.x > c.min.x - 0.15 && p.x < c.max.x + 0.15 && p.z > c.min.z - 0.15 && p.z < c.max.z + 0.15) return true;
    }
    return false;
  }
}

/**
 * Human player: WASD relative to the camera, mouse-look (pointer lock), Shift run, Space jump,
 * and a collision-aware third-person camera.
 */
export class PlayerController extends Mover {
  constructor({ camera, dom, world, input }) {
    super(world);
    this.camera = camera;
    this.dom = dom;
    this.input = input;
    this.yaw = Math.PI;
    this.pitch = 0.32;
    this.camDist = 4;
    this.raycaster = new THREE.Raycaster();
    this.camTarget = new THREE.Vector3();
    this.camPos = new THREE.Vector3();
    this.enabled = false;
    this.cover = 0;
  }

  setCharacter(character, role, spawn) {
    super.setCharacter(character, role, spawn);
    this.yaw = this.facing + Math.PI; // camera behind the character
    this.camDist = CONFIG.camera.distance[role];
    this.snapCamera = true;
  }

  update(dt) {
    const inp = this.input;
    const look = inp.consumeLook();
    const sens = CONFIG.camera.sensitivity * (inp.settings.sensitivity ?? 1);
    this.yaw -= look.x * sens;
    this.pitch += look.y * sens * (inp.settings.invertY ? -1 : 1);
    this.yaw += (inp.key('ArrowLeft') - inp.key('ArrowRight')) * 2.4 * dt;
    this.pitch += (inp.key('ArrowDown') - inp.key('ArrowUp')) * 1.5 * dt;
    this.pitch = THREE.MathUtils.clamp(this.pitch, CONFIG.camera.minPitch, CONFIG.camera.maxPitch);

    let mx = 0, mz = 0;
    if (this.enabled) {
      const f = inp.key('KeyW') - inp.key('KeyS') + inp.stick.y;
      const r = inp.key('KeyD') - inp.key('KeyA') + inp.stick.x;
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
      mx = fx * f + rx * r; mz = fz * f + rz * r;
      const len = Math.hypot(mx, mz);
      if (len > 1) { mx /= len; mz /= len; }
    }
    const running = this.enabled && (inp.key('ShiftLeft') || inp.key('ShiftRight') || inp.runToggle);
    const sneaking = this.enabled && (inp.key('ControlLeft') || inp.key('ControlRight') || inp.key('KeyQ') || inp.sneakToggle);
    const jumped = this.move(dt, mx, mz, running, this.enabled && inp.pressed('Space'), sneaking);
    if (jumped) this.onJump?.();
    this.updateCamera(dt);
  }

  updateCamera(dt) {
    const role = this.role;
    const target = this.camTarget.set(this.body.pos.x, this.body.pos.y + CONFIG.camera.height[role] * (this.sneaking ? 0.45 : 0.6), this.body.pos.z);
    // Drop the camera low when hiding under furniture so the hiding spot stays readable
    this.cover = damp(this.cover, this.isUnderCover() ? 1 : 0, 6, dt);
    const pitch = THREE.MathUtils.lerp(this.pitch, 0.04, this.cover);
    const wantDist = THREE.MathUtils.lerp(CONFIG.camera.distance[role], 2.2, this.cover);
    const dir = new THREE.Vector3(Math.sin(this.yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(this.yaw) * Math.cos(pitch));
    const lift = new THREE.Vector3(0, CONFIG.camera.height[role] * 0.4 * (1 - this.cover), 0);

    // camera collision against tall walls
    this.raycaster.set(target, dir);
    this.raycaster.far = wantDist + 0.3;
    const hits = this.raycaster.intersectObjects(this.world.cameraBlockers, false);
    const allowed = hits.length ? Math.max(0.6, hits[0].distance - 0.35) : wantDist;

    if (allowed < this.camDist || this.snapCamera) this.camDist = allowed;   // pull in instantly
    else this.camDist = damp(this.camDist, allowed, 4, dt);                  // ease back out

    const desired = this.camPos.copy(target).addScaledVector(dir, this.camDist).add(lift.multiplyScalar(Math.min(1, this.camDist / wantDist)));
    // stay above the floor we stand on (0 in the house) and, underground, below the tunnel ceiling
    const bp = this.body.pos, cols = this.world.colliders;
    desired.y = Math.max(desired.y, (cols.floorAt ? cols.floorAt(bp.x, bp.z, bp.y) : 0) + 0.35);
    const ceil = this.world.ceilAt ? this.world.ceilAt(bp.x, bp.z, bp.y) : null;
    if (ceil != null) desired.y = Math.min(desired.y, ceil - 0.22);
    // screen shake (catches, pounces)
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt);
      const k = this.shake * 0.5;
      desired.x += (Math.random() - 0.5) * k; desired.y += (Math.random() - 0.5) * k; desired.z += (Math.random() - 0.5) * k;
    }
    if (this.snapCamera) { this.camera.position.copy(desired); this.snapCamera = false; }
    else this.camera.position.lerp(desired, 1 - Math.exp(-CONFIG.camera.smoothing * dt));
    this.camera.lookAt(target.x, target.y + 0.15, target.z);
  }
}

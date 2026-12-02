import * as THREE from 'three';
import { Mover } from '../player/controller.js';
import { damp } from '../characters/common.js';

/** A character driven by network snapshots: smooths toward the latest server position (with a little extrapolation). */
export class RemoteMover extends Mover {
  constructor(world) {
    super(world);
    this.target = new THREE.Vector3();
    this.netVel = { x: 0, z: 0 };
    this.netFacing = 0;
    this.sinceSnap = 0;
    this.lastY = 0;
  }

  setCharacter(character, role, spawn) {
    super.setCharacter(character, role, spawn);
    this.target.copy(this.body.pos);
    this.netFacing = this.facing;
  }

  applyNet(x, y, z, f, vx, vz, g) {
    this.target.set(x, y, z);
    this.netVel.x = vx; this.netVel.z = vz;
    this.netFacing = f;
    this.body.grounded = !!g;
    this.sinceSnap = 0;
  }

  snapTo(x, y, z, f) { this.teleport(x, z, f, y); this.target.set(x, y, z); this.netFacing = f; this.netVel.x = this.netVel.z = 0; }

  tick(dt) {
    this.sinceSnap += dt;
    const ahead = Math.min(this.sinceSnap, 0.2);
    const px = this.target.x + this.netVel.x * ahead, pz = this.target.z + this.netVel.z * ahead;
    const p = this.body.pos;
    if ((px - p.x) ** 2 + (pz - p.z) ** 2 > 36) p.set(px, this.target.y, pz); // too far: snap
    const k = 1 - Math.exp(-14 * dt);
    p.x += (px - p.x) * k; p.z += (pz - p.z) * k; p.y += (this.target.y - p.y) * k;
    let diff = this.netFacing - this.facing; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    this.facing += diff * (1 - Math.exp(-12 * dt));
    const vy = (p.y - this.lastY) / Math.max(dt, 1e-3); this.lastY = p.y;
    this.body.vel.x = damp(this.body.vel.x, this.netVel.x, 10, dt);
    this.body.vel.z = damp(this.body.vel.z, this.netVel.z, 10, dt);
    const ch = this.character;
    ch.root.position.copy(p);
    ch.root.rotation.y = this.facing;
    const sp = ch.slipping ? this.cfg.runSpeed : Math.hypot(this.body.vel.x, this.body.vel.z);
    ch.update(dt, { speed01: Math.min(sp / this.cfg.runSpeed, 1), speed: sp, grounded: this.body.grounded, vy, sneak: this.sneaking });
  }
}

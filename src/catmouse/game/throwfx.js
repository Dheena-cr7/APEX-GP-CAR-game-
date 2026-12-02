import * as THREE from 'three';
import { simulateThrow } from './throw.js';

// ─────────────────────────────────────────────────────────────
//  Client-side visuals for cheese throwing (same in local and online games):
//  • aiming: white trajectory dots + a landing ring (orange when the cheese would be moved to a reachable spot)
//  • thrown cheese follows exactly the same physics path the server computed
// ─────────────────────────────────────────────────────────────
export class ThrowFx {
  constructor({ scene, world }) {
    this.world = world;
    this.dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.92, depthWrite: false }), 40);
    this.dots.count = 0; this.dots.renderOrder = 5; this.dots.frustumCulled = false;
    scene.add(this.dots);
    this.landRing = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.4, 24), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
    this.landRing.rotation.x = -Math.PI / 2; this.landRing.visible = false; this.landRing.renderOrder = 5;
    scene.add(this.landRing);
    this.tmp = new THREE.Object3D();
  }

  /** plan = match.planThrow(...) result, or null to hide. landing = match.safeLanding(...) (may be moved). */
  showAim(plan, landing = null) {
    if (!plan) { this.dots.count = 0; this.landRing.visible = false; return; }
    const pts = plan.sim.points, n = Math.min(40, pts.length);
    for (let i = 0; i < n; i++) {
      const p = pts[Math.round((i / Math.max(1, n - 1)) * (pts.length - 1))];
      this.tmp.position.set(p[0], p[1], p[2]); this.tmp.scale.setScalar(1 - i / (n * 1.6)); this.tmp.updateMatrix();
      this.dots.setMatrixAt(i, this.tmp.matrix);
    }
    this.dots.count = n; this.dots.instanceMatrix.needsUpdate = true;
    const L = landing || plan.sim.land;
    this.landRing.position.set(L.x, L.y + 0.04, L.z); this.landRing.visible = true;
    this.landRing.material.color.set(landing && landing.moved ? '#ffb070' : '#ffffff');
  }

  /** A thrown cheese mesh follows the exact same flight as the server computed. */
  flightFor(from, vel) {
    const sim = simulateThrow(this.world.colliders, from, vel);
    return { pts: sim.points, dur: Math.max(0.15, sim.t), t: 0 };
  }
}

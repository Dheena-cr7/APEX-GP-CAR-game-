// Lightweight character physics: a vertical cylinder vs. axis-aligned boxes.
// Good enough for a prototype (no physics engine needed). Supports stepping up small ledges,
// landing on furniture, bumping your head, and sliding along walls.

const SKIN = 0.001;

function circleBoxPush(px, pz, r, b) {
  const cx = Math.max(b.min.x, Math.min(px, b.max.x));
  const cz = Math.max(b.min.z, Math.min(pz, b.max.z));
  let dx = px - cx, dz = pz - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return null;
  if (d2 > 1e-9) {
    const d = Math.sqrt(d2);
    const push = r - d + SKIN;
    return [(dx / d) * push, (dz / d) * push];
  }
  // centre is inside the box — push out along the shallowest axis
  const left = px - b.min.x, right = b.max.x - px, top = pz - b.min.z, bottom = b.max.z - pz;
  const m = Math.min(left, right, top, bottom);
  if (m === left) return [-(left + r + SKIN), 0];
  if (m === right) return [right + r + SKIN, 0];
  if (m === top) return [0, -(top + r + SKIN)];
  return [0, bottom + r + SKIN];
}

function overlapsXZ(px, pz, r, b) {
  const cx = Math.max(b.min.x, Math.min(px, b.max.x));
  const cz = Math.max(b.min.z, Math.min(pz, b.max.z));
  const dx = px - cx, dz = pz - cz;
  return dx * dx + dz * dz < r * r;
}

/**
 * Moves a body { pos: Vector3 (feet), vel: Vector3, grounded } by its velocity for dt seconds.
 * shape: { radius, height, stepHeight }
 */
export function moveCharacter(body, shape, colliders, dt) {
  const { radius: r, height: h } = shape;
  // airborne bodies get a little ledge forgiveness so a just-reached lip still counts
  const stepHeight = body.grounded ? shape.stepHeight : shape.stepHeight + (shape.airStepBonus || 0);
  const p = body.pos;

  // ── horizontal (sub-stepped so fast movement can't tunnel through thin walls) ──
  const dist = Math.hypot(body.vel.x, body.vel.z) * dt;
  const steps = Math.max(1, Math.ceil(dist / (r * 0.5)));
  // While rising in a jump, the underside of a platform just above our head counts as a wall when we
  // move INTO it — so a slightly-late jump pushes us onto the edge and up, instead of slipping underneath
  // and bonking our head. (Boxes we are already under are unaffected → hiding under furniture still works.)
  const rising = !body.grounded && body.vel.y > 0;
  const lip = rising ? 0.6 : 0;
  // how squarely did we run into something this frame? (1 = head-on) — used for the cartoon smash
  const vmag = Math.hypot(body.vel.x, body.vel.z) || 1;
  body.hit = 0;
  for (let s = 0; s < steps; s++) {
    const sx = p.x, sz = p.z;
    p.x += (body.vel.x * dt) / steps;
    p.z += (body.vel.z * dt) / steps;
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      for (const b of colliders) {
        // only boxes that intersect our vertical span (above the step height) block us
        if (b.max.y <= p.y + stepHeight) continue;
        if (b.min.y >= p.y + h) {
          // (only skip it if our centre was already under the box, i.e. we are genuinely hiding beneath it)
          if (!(lip && b.min.y < p.y + h + lip && b.max.y <= p.y + h + 1.2 && !(sx > b.min.x && sx < b.max.x && sz > b.min.z && sz < b.max.z))) continue;
        }
        const push = circleBoxPush(p.x, p.z, r, b);
        if (push) {
          p.x += push[0]; p.z += push[1]; moved = true;
          const pl = Math.hypot(push[0], push[1]) || 1;
          const opp = -(push[0] * body.vel.x + push[1] * body.vel.z) / (pl * vmag);
          if (opp > body.hit) body.hit = opp;
        }
      }
      if (!moved) break;
    }
  }

  // ── vertical ──
  const prevY = p.y;
  body.vel.y -= shape.gravity * dt;
  p.y += body.vel.y * dt;

  // ground = highest surface under our footprint that we could stand on
  const footR = r * 0.8;
  // the map's floor under us (0 everywhere in the house; the canteen has an underground level)
  let ground = colliders.floorAt ? colliders.floorAt(p.x, p.z, prevY) : 0;
  for (const b of colliders) {
    if (b.max.y > prevY + stepHeight + 0.001) continue; // too high to be our floor
    if (b.max.y > ground && overlapsXZ(p.x, p.z, footR, b)) ground = b.max.y;
  }

  // head bump
  if (body.vel.y > 0) {
    for (const b of colliders) {
      if (b.min.y >= prevY + h - 0.001 && b.min.y < p.y + h && overlapsXZ(p.x, p.z, r * 0.7, b)) {
        p.y = b.min.y - h; body.vel.y = 0;
      }
    }
  }

  const wasGrounded = body.grounded;
  if (p.y <= ground) {
    p.y = ground;
    body.vel.y = 0;
    body.grounded = true;
  } else if (wasGrounded && body.vel.y <= 0 && p.y - ground < stepHeight) {
    // snap down small steps when walking off a ledge
    p.y = ground; body.vel.y = 0; body.grounded = true;
  } else {
    body.grounded = false;
  }
  return body;
}

// ─────────────────────────────────────────────────────────────
//  CAT VS. MOUSE — tunable values
//  Change numbers here to tweak the feel of the game.
//  Units: 1 unit ≈ "one mouse length". A mouse is ~0.7 tall, the cat ~1.9.
// ─────────────────────────────────────────────────────────────

export const CONFIG = {
  match: {
    durationSeconds: 15 * 60,
    teamTarget: 30,           // ONE shared goal: the 3 mice together bring home 30 cheese (30 pieces exist, none respawn)
    rescueSeconds: 3,
    pickupRadius: 1.4,        // how close a mouse must be to grab cheese (E)
    pickupHeightTolerance: 0.5, // …and it must stand on the same surface (no grabbing from below)
    deliverRadius: 2.0,       // walking this close to your own counter delivers automatically
    catchRadius: 1.7,         // centre-to-centre distance (cat radius 0.75 + mouse 0.27 ≈ 1.0 touching)
    catchAngleDeg: 75,        // mouse must be within ±75° of where the cat is facing
    catchCooldown: 10,        // after a SUCCESSFUL catch the cat can't catch again for this long
    missCooldown: 0.35,       // a whiffed pounce
    rescueRadius: 2.6,        // stand this close to the jail and hold E
    invulnAfterRescue: 3,     // seconds of protection after leaving jail
    catWinsIfAllJailed: true,  // all 3 mice in jail at the same moment → the cat wins on the spot
    allJailedEscapeSeconds: 20, // only used if catWinsIfAllJailed is false: one mouse then wriggles free after this long
    countdownSeconds: 3,
  },

  // Cat's bag: glue traps
  traps: {
    perMatch: 2,              // the cat starts each match with exactly 2
    radius: 0.7,              // a mouse whose centre comes this close to the trap centre gets stuck
    escapeHoldSeconds: 20,    // hold E without letting go for this long to wriggle free (letting go resets it)
    autoReleaseSeconds: 0,    // 0 = never comes loose on its own (only by holding E, or the cat catching you)
    catchRadius: 2.2,         // the cat catches a stuck mouse automatically when this close (no pounce needed)
    graceAfterEscape: 1.0,    // seconds of safety after breaking free
    minSpacing: 2.5,          // traps can't be stacked on top of each other
    throwMin: 2.6, throwMax: 4.4, // a carried cheese flies this far away when its mouse gets stuck
  },

  // Each mouse's bag: oil
  oil: {
    perMouse: 1,
    cooldown: 8,              // seconds between pours (matters if a mouse ever has more than one)
    radius: 1.15,             // puddle size
    behind: 1.0,              // poured this far behind the mouse
    slipSeconds: 2,           // the cat scrambles helplessly for exactly this long
    lifetime: 60,             // an untouched puddle dries up after this long
  },

  // Cartoon wall smash (mice only, while running)
  bonk: {
    stunSeconds: 2,
    minSpeed: 5.6,            // must be running at least this fast (walk is 4.2, run 7.5)
    headOn: 0.72,             // how directly into the obstacle (1 = dead on)
    rearmDistance: 1.0,       // must move this far from where it happened before it can trigger again
  },

  bots: {
    // Speed multipliers per difficulty for AI-controlled characters
    easy:   { cat: 0.86, mouse: 0.9,  catSight: 12, reaction: 0.5 },
    normal: { cat: 0.93, mouse: 0.95, catSight: 15, reaction: 0.3 },
    hard:   { cat: 1.0,  mouse: 1.0,  catSight: 20, reaction: 0.15 },
  },

  // Character movement (per role)
  mouse: {
    // Medium-sized house mouse: the model is drawn at MOUSE_SCALE (0.64) and the collision
    // capsule shrinks with it. Speeds and jump are unchanged, so movement feels the same.
    radius: 0.27,
    height: 0.58,
    walkSpeed: 4.2,
    runSpeed: 7.5,
    jumpVelocity: 6.4,   // ≈1.1 units jump height
    stepHeight: 0.3,
    airStepBonus: 0.1,   // tiny ledge forgiveness while airborne (catch a lip you just reached)
    airControl: 0.6,     // mice steer well in the air → precise platform landings
    turnSpeed: 14,       // how quickly the model turns to face movement
    accel: 30,
  },
  cat: {
    radius: 0.75,
    height: 1.9,
    walkSpeed: 4.6,
    runSpeed: 8.2,
    jumpVelocity: 8.5,   // ≈1.9 units — can hop onto chairs, not tables
    stepHeight: 0.4,
    airStepBonus: 0.1,
    airControl: 0.4,     // the heavier cat commits to its jumps
    turnSpeed: 10,
    accel: 24,
  },

  gravity: 18.5,

  throw: {
    minSpeed: 5.5, maxSpeed: 12.5, // power 0..1 maps to this launch speed
    pitch: 0.62,              // launch angle (rad, ~35°)
    gravity: 16,
    handHeight: 0.75,         // released from above the head
    cooldown: 0.8,
    maxFlight: 3,
  },

  camera: {
    distance: { mouse: 2.9, cat: 6.5 },
    height: { mouse: 0.85, cat: 2.2 },
    fov: 62,
    sensitivity: 0.0024,
    minPitch: -0.35,
    maxPitch: 1.15,
    smoothing: 12,
  },

  graphics: {
    shadows: true,
    shadowMapSize: 2048,
    maxPixelRatio: 2,
  },
};

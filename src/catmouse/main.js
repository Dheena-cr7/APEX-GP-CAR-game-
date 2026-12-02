import * as THREE from 'three';
import { CONFIG } from './config.js';
import { MOUSE_TEAM } from './world/routes.js';
import { cheeseWedge } from './world/props.js';
import { foodMesh, FOOD_KINDS } from './maps/canteen/food.js';
import { MAPS, buildMapEntry } from './maps/index.js';
import { MouseCharacter } from './characters/mouse.js';
import { CatCharacter } from './characters/cat.js';
import { PlayerController, Mover } from './player/controller.js';
import { Input } from './player/input.js';
import { Hud } from './ui/hud.js';
import { MatchHud } from './ui/matchHud.js';
import { Match } from './game/match.js';
import { MouseBot, CatBot } from './game/bots.js';
import { Particles, Sfx } from './game/fx.js';
import { NetClient } from './net/netClient.js';
import { PeerNet } from './net/peerNet.js';
import { glueTrapMesh, oilPuddleMesh, alertMarker } from './game/items.js';
import { ThrowFx } from './game/throwfx.js';
import { reachableTops } from './game/throw.js';
import { RemoteMover } from './net/remote.js';
import { mountGamesMenu } from '../shared/GamesMenu.js';

const $ = id => document.getElementById(id);
function show(id, on = true) { $(id).classList.toggle('hidden', !on); }

// ───────────── Renderer / scene ─────────────
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, CONFIG.graphics.maxPixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = CONFIG.graphics.shadows;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, innerWidth / innerHeight, 0.1, 400);

const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
// ───────────── Maps ─────────────
// `world` always describes the map being played (colliders, camera blockers, delivery counters, jail…).
// It is one shared object whose contents are swapped by useMap(), so everything holding it (player, bots,
// throw effects) follows the map change. Each map is built once, the first time it is chosen.
const world = {};
const mapEntries = {};
let MAP = MAPS.house, curMap = null, lights = null, navMouse = null, navCat = null, mergeStats = null;
let uiReady = false;      // the HUD / settings below exist (useMap is also called once before they do)
function useMap(id) {
  if (!MAPS[id]) id = 'house';
  if (curMap && curMap.map.id === id) return;
  const e = mapEntries[id] ||= buildMapEntry(id, { scene, renderer, isTouch });
  for (const o of Object.values(mapEntries)) { o.root.visible = o === e; o.lights.forEach(l => (l.visible = o === e)); }
  scene.background = e.env.background; scene.fog = e.env.fog;
  for (const k of Object.keys(world)) delete world[k];
  Object.assign(world, e.world);
  curMap = e; MAP = e.map; lights = e.lightsObj; navMouse = e.navMouse; navCat = e.navCat; mergeStats = e.mergeStats;
  if (uiReady) { hud.setMap(MAP); applyFoodWords(); applyQuality(quality); for (const m of mice) setCarryVis(m, null); }
}
// start on the map this device played last (only that map is built at start-up)
useMap((() => { try { const m = localStorage.getItem('cvm-map'); return MAPS[m] ? m : 'house'; } catch { return 'house'; } })());

// ───────────── Characters ─────────────
const mice = MOUSE_TEAM.map(m => new MouseCharacter(m));
const cat = new CatCharacter();
mice.forEach(m => scene.add(m.root));
scene.add(cat.root);

const input = new Input(canvas);
const player = new PlayerController({ camera, dom: canvas, world, input });
const hud = new Hud();
hud.setMap(MAP);
const mhud = new MatchHud();
mhud.touch = isTouch;
if (isTouch) document.querySelector('#rescueBar span').textContent = 'Rescuing… keep holding USE';
const particles = new Particles(scene);

// Floating dust motes catching the warm light (pure atmosphere; hidden on Low quality)
const motes = (() => {
  const N = 380, pos = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = -24 + Math.random() * 48; pos[i * 3 + 1] = 0.4 + Math.random() * 5; pos[i * 3 + 2] = -22 + Math.random() * 40;
    seed[i] = Math.random() * 100;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#fff1c8', size: 0.07, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
  pts.userData.seed = seed;
  scene.add(pts);
  return pts;
})();
function updateMotes(t, dt) {
  if (!motes.visible) return;
  const p = motes.geometry.attributes.position, a = p.array, seed = motes.userData.seed;
  for (let i = 0; i < seed.length; i++) {
    a[i * 3] += Math.sin(t * 0.3 + seed[i]) * 0.05 * dt;
    a[i * 3 + 1] += (0.06 + Math.sin(t * 0.5 + seed[i] * 2) * 0.05) * dt;
    a[i * 3 + 2] += Math.cos(t * 0.27 + seed[i]) * 0.05 * dt;
    if (a[i * 3 + 1] > 5.4) a[i * 3 + 1] = 0.4;
  }
  p.needsUpdate = true;
}
const sfx = new Sfx();
const throwFx = new ThrowFx({ scene, world });   // aiming dots + thrown-cheese flight

function placePreviewCharacters() {
  const S = MAP.spawns;
  mice.forEach((m, i) => { const s = S.mice[i]; m.root.position.set(s.x, s.y || 0, s.z); m.root.rotation.y = s.facing; m.setCarrying(false); });
  cat.root.position.set(S.cat.x, S.cat.y || 0, S.cat.z); cat.root.rotation.y = S.cat.facing;
}
placePreviewCharacters();

// ───────────── Explore mode ─────────────
let mode = 'menu';       // 'menu' | 'explore' | 'match'
let paused = false;
let role = 'mouse';

function takeControl(newRole) {
  role = newRole;
  $('btnUse').textContent = role === 'cat' ? 'POUNCE' : 'USE';   // the touch action button
  const ch = role === 'mouse' ? mice[0] : cat;
  const keep = player.character && mode === 'explore' && !(role === 'cat' && inMouseOnlyArea(player.body.pos));
  const pos = keep ? { x: player.body.pos.x, z: player.body.pos.z, facing: player.facing } : (role === 'mouse' ? MAP.spawns.mice[0] : MAP.spawns.cat);
  placePreviewCharacters();
  player.frozen = false; player.speedScale = 1;
  player.setCharacter(ch, role, pos);
  hud.setRole(role === 'mouse'
    ? `🐭 Exploring as <span style="color:${MOUSE_TEAM[0].color}">${MOUSE_TEAM[0].name}</span> the Mouse<small>Press C to try the Cat</small>`
    : `🐱 Exploring as the <span style="color:#e8873a">Cat</span><small>Too big for mouse holes! Press C for Mouse</small>`);
}
function inMouseOnlyArea(p) { return MAP.mouseOnly(p); }

// ───────────── Match mode ─────────────
let match = null, bots = [], me = null, countdown = 0, lastOpts = null, resultAt = 0;
const droppedMeshes = new Map();
const trapMeshes = new Map(), oilMeshes = new Map();
// the glue patch stays visible under a mouse while it is stuck (the trap itself is used up)
const gluePatches = mice.map(() => { const g = glueTrapMesh(); g.visible = false; scene.add(g); return g; });
// a "!" above each mouse that shows through walls while it is stuck in glue
const alerts = mice.map(() => { const a = alertMarker(); scene.add(a); return a; });
let lastEscapeHold = 0, jailFlash = 0;
let aimStart = 0, lastG = false, frameDt = 1 / 60;          // desktop throw: hold G to aim (power swings), release to throw
const spotMesh = i => world.spotMeshes.find(g => Math.abs(g.position.x - MAP.spots[i].x) < 0.01 && Math.abs(g.position.z - MAP.spots[i].z) < 0.01);

function resetWorldState() {
  world.spotMeshes.forEach(g => { g.userData.cheese.visible = true; g.userData.ring.visible = true; });
  for (const m of droppedMeshes.values()) scene.remove(m);
  droppedMeshes.clear();
  world.deliveryCounters.forEach(c => c.pile.clear());
  cheeseKind.clear(); agentKind.clear();
  for (const m of [...trapMeshes.values(), ...oilMeshes.values()]) scene.remove(m);
  trapMeshes.clear(); oilMeshes.clear();
  alerts.forEach(a => (a.visible = false));
  gluePatches.forEach(g => (g.visible = false));
  [...mice, cat].forEach(ch => { ch.action = null; ch.setCarrying?.(false); ch.setDizzy?.(false); ch.setStuck?.(false); ch.setSlip?.(false); });
  [player].forEach(p => { p.held = false; p.bonkFrom = null; });
  throwFx.showAim(null); aimStart = 0; lastG = false; input.throwAim = null;
  mice.forEach(m => m.setAiming(false));
  world.jailRing.material.opacity = 0; jailFlash = 0;
}

function startMatch(opts) {
  lastOpts = opts;
  useMap(mapChoice);
  $('btnAgain').textContent = 'Play Again'; $('btnToLobby').textContent = 'Main Menu';
  resetWorldState();
  const skill = CONFIG.bots[opts.skill];
  // Random role: 1 in 4 chance to be the cat, like a real 4-player lobby
  role = opts.role === 'random' ? (Math.random() < 0.25 ? 'cat' : 'mouse') : opts.role;

  const agents = [];
  mice.forEach((ch, i) => {
    const human = role === 'mouse' && i === 0;
    const mover = human ? player : new Mover(world);
    mover.frozen = false;
    mover.speedScale = human ? 1 : skill.mouse;
    mover.setCharacter(ch, 'mouse', MAP.spawns.mice[i]);
    agents.push({ id: 'm' + i, role: 'mouse', name: MOUSE_TEAM[i].name, color: MOUSE_TEAM[i].color, index: i, mover, isHuman: human });
  });
  const catHuman = role === 'cat';
  const catMover = catHuman ? player : new Mover(world);
  catMover.frozen = false;
  catMover.speedScale = catHuman ? 1 : skill.cat;
  catMover.setCharacter(cat, 'cat', MAP.spawns.cat);
  agents.push({ id: 'cat', role: 'cat', name: 'Whiskers', color: '#e8873a', mover: catMover, isHuman: catHuman });

  match = new Match({ agents, spots: MAP.spots, counters: world.deliveryCounters.map(c => (c.y != null ? { x: c.x, z: c.z, y: c.y } : { x: c.x, z: c.z })), duration: opts.minutes * 60, colliders: world.colliders, map: MAP });
  bots = match.agents.filter(a => !a.isHuman).map(a => a.role === 'mouse' ? new MouseBot(a, match, navMouse, skill) : new CatBot(a, match, navCat, skill));
  me = match.agents.find(a => a.isHuman);
  match.on(onMatchEvent);

  mhud.build(match, me);
  mhud.show(true);
  roleBadge();

  mode = 'match';
  victoryFocus = null;
  countdown = CONFIG.match.countdownSeconds;
  lastBeep = -1;
  enterPlay();
}

let lastBeep = -1;
function stepMatch(dt) {
  if (countdown > 0) {
    countdown -= dt;
    const n = Math.max(0, Math.ceil(countdown));
    if (n !== lastBeep) { lastBeep = n; if (n > 0) { mhud.bigText(String(n), '', 800); sfx.play('beep'); } else { mhud.bigText('GO!', '', 900); sfx.play('go'); } }
    if (countdown > 0) {
      player.enabled = false;
      player.update(dt); // camera only
      bots.forEach(b => b.mover.move(dt, 0, 0, false, false));
      mhud.update(match, me);
      return;
    }
  }
  player.enabled = match.state === 'playing';

  // human interactions (local rules)
  frameDt = dt;
  humanInteractions({
    pickup: () => match.tryPickup(me),
    pounce: () => match.tryCatch(me),
    rescueHold: v => (me.rescueHold = v),
    escapeHold: v => (me.escapeHold = v),
    oil: () => match.pourOil(me),
    trap: () => match.placeTrap(me),
    toss: (yaw, power) => match.tossCheese(me, yaw, power),
  });

  player.update(dt);
  for (const b of bots) b.update(dt);
  match.update(dt);

  ambience(dt, match.agents.map(a => a.mover));
  victoryCamera(dt);
  syncEffects();

  jailRingGlow(dt);
  mhud.update(match, me);
  if (match.state === 'over') {
    // real time (not game time) so a slow frame rate can't delay the results screen
    if (performance.now() >= resultAt && $('result').classList.contains('hidden')) { mhud.showResult(match, me); input.unlock(); mhud.setPrompt(''); }
  }
}
let catchClick = false;

/** Pulsing ring around the jail while anyone is inside; a fast red strobe when the cat wins by jailing everyone. */
function jailRingGlow(dt) {
  const r = world.jailRing.material;
  if (jailFlash > 0) { jailFlash -= dt; r.color.set(Math.sin(performance.now() / 70) > 0 ? '#ff4a3a' : '#ffd84a'); r.opacity = 0.8; return; }
  r.color.set('#7fe08a');
  r.opacity = match.jailed().length ? 0.35 + Math.sin(performance.now() / 200) * 0.2 : 0;
}

/** Traps, oil puddles, stuck-mouse markers and character effect states follow the match state (local or online). */
function syncEffects() {
  if (!match) return;
  for (const [id, t] of match.traps) if (!trapMeshes.has(id)) { const m = glueTrapMesh(); m.position.set(t.x, 0, t.z); m.rotation.y = id * 0.7; scene.add(m); trapMeshes.set(id, m); }
  for (const [id, m] of trapMeshes) if (!match.traps.has(id)) { scene.remove(m); trapMeshes.delete(id); }
  for (const [id, o] of match.oils) if (!oilMeshes.has(id)) { const m = oilPuddleMesh(CONFIG.oil.radius); m.position.set(o.x, 0.02, o.z); m.rotation.y = id; scene.add(m); oilMeshes.set(id, m); }
  for (const [id, m] of oilMeshes) if (!match.oils.has(id)) { scene.remove(m); oilMeshes.delete(id); }
  const t = performance.now() / 1000;
  for (const m of trapMeshes.values()) m.userData.goo.scale.y = 1 + Math.sin(t * 3) * 0.3;
  for (const a of match.agents) {
    const ch = agentChar(a);
    if (a.role === 'mouse') {
      ch.setAiming(!!a.aiming && a.carrying != null);
      ch.setDizzy(a.stun > 0 || performance.now() < (a.fxStunUntil || 0));
      ch.setStuck(!!a.trapped, !!a.trapped && (a === me ? a.escapeHold : a.trapped.hold > 0.05));
      const al = alerts[a.index], p = a.mover.body.pos, gp = gluePatches[a.index];
      gp.visible = !!a.trapped && !a.jailed;
      if (gp.visible) { gp.position.set(a.trapped.x ?? p.x, 0, a.trapped.z ?? p.z); gp.userData.goo.scale.y = 1 + Math.sin(t * 3) * 0.3; }
      al.visible = !!a.trapped && a !== me && match.state === 'playing';
      if (al.visible) { al.position.set(p.x, p.y + 1.25 + Math.sin(t * 5) * 0.08, p.z); al.scale.setScalar(0.85 + Math.sin(t * 8) * 0.08); }
    } else ch.setSlip(a.slip > 0 || performance.now() < (a.fxSlipUntil || 0));
  }
}

/** Prompts + E / click handling for the human, shared by local and online matches. */
const _fwd = new THREE.Vector3();
/** Camera-relative throw direction: ax/ay in −1..1 (ay = forward). */
function aimYaw(ax = 0, ay = 1) {
  camera.getWorldDirection(_fwd); _fwd.y = 0; _fwd.normalize();
  const rx = -_fwd.z, rz = _fwd.x;                // camera right on the ground
  return Math.atan2(_fwd.x * ay + rx * ax, _fwd.z * ay + rz * ax);
}
/** Throwing (mice carrying cheese). Desktop: hold G — the power swings back and forth — release to throw.
 *  Touch: drag the aim pad (dots appear), then tap THROW. T on a keyboard = a quick medium throw. */
function throwInput(act) {
  const touchAim = input.throwAim && performance.now() < input.throwAim.until ? input.throwAim : null;
  const carry = me.carrying != null && !me.jailed;
  if (isTouch) { show('throwPad', carry); show('btnThrow', carry); }
  const G = !paused && input.key('KeyG') === 1;
  const can = match.canThrow(me) || (carry && !me.trapped && match.state === 'playing');
  let plan = null, yaw = 0, power = 0;
  if (can && G) {
    aimStart += frameDt;
    const k = aimStart / 1.1;                                          // 1.1 s from weak to full and back
    power = 0.25 + 0.75 * (1 - Math.abs(((k % 2) + 2) % 2 - 1));
    yaw = aimYaw();
  } else if (can && touchAim) {
    const len = Math.hypot(touchAim.ax, touchAim.ay);
    power = Math.max(0.25, Math.min(1, len));
    yaw = len > 0.08 ? aimYaw(touchAim.ax / len, touchAim.ay / len) : aimYaw();
  }
  const aiming = can && (G || !!touchAim);
  if (aiming) plan = match.planThrow(me, yaw, power);
  me.aiming = aiming;
  if (aiming) { lastAim = { yaw, power }; throwFx.showAim(plan, match.safeLanding(plan.sim, me)); }
  else throwFx.showAim(null);
  if (!can) { aimStart = 0; lastG = false; return; }
  const release = lastG && !G;
  lastG = G;
  if (!G) aimStart = 0;
  const tapT = !paused && input.pressed('KeyT');
  if ((release || tapT) && match.canThrow(me)) {
    const a = release ? lastAim : touchAim ? { yaw, power } : { yaw: aimYaw(), power: 0.6 };
    if (input.throwAim) input.throwAim = null;
    me.aiming = false; throwFx.showAim(null);
    act.toss(a.yaw, a.power);
  }
}
let lastAim = { yaw: 0, power: 0.6 };

function humanInteractions(act) {
  const pressE = !paused && (input.pressed('KeyE') || catchClick);
  const pressF = !paused && input.pressed('KeyF');
  catchClick = false;
  let hold = false, escapeHold = false;
  if (match.state === 'playing') {
    if (me.role === 'mouse') {
      const cand = match.pickupCandidate(me);
      if (pressF) {
        if (match.canPourOil(me)) act.oil();
        else mhud.toast(me.oil <= 0 ? '🛢️ Your oil is used up' : me.oilCd > 0 ? `🛢️ Oil ready in ${Math.ceil(me.oilCd)}s` : '🛢️ Pour oil on the floor (not on furniture)', '#8a5a12');
      }
      // stuck in glue: E must be held without a break
      if (me.trapped) {
        escapeHold = !paused && input.key('KeyE') === 1;
        const hp = me.trapped.hold, T = CONFIG.traps;
        mhud.setEscape(hp / T.escapeHoldSeconds, Math.max(0, T.escapeHoldSeconds - hp), lastEscapeHold > 0.4 && hp < 0.05);
        lastEscapeHold = hp;
        mhud.setPrompt('');
      } else { mhud.setEscape(null); lastEscapeHold = 0; }
      if (me.trapped) { /* escape bar says it all */ }
      else if (me.jailed) mhud.setPrompt('🔒 In jail — wait for a teammate to rescue you', 'danger');
      else if (me.stun > 0) mhud.setPrompt('💫 Seeing stars…', 'info');
      else if (cand) { mhud.setPrompt(`E — Grab the ${foody() ? FOODNAME(cand) : FW().word}!`); if (pressE) act.pickup(); }
      else if (match.canRescue(me)) {
        const who = match.jailed()[0];
        mhud.setPrompt(`Hold E — rescue ${who.name}!`);
        hold = !paused && input.key('KeyE') === 1;
      }
      else if (me.carrying != null && me.aiming) mhud.setPrompt(isTouch ? 'Drag to aim · THROW to let go' : 'Release G to throw!', 'info');
      else if (me.carrying) mhud.setPrompt(isTouch ? `${FW().icon} Take it home — or THROW it!` : foody() ? 'Take the food down a mouse hole to the basement — or hold G to throw it' : 'Take the cheese to your counter — or hold G to throw it', 'info');
      else if (match.nearbyOutOfReach(me)) mhud.setPrompt(`${FW().icon} Up high! Follow the paw prints and jump up the furniture`, 'info');
      else mhud.setPrompt('');
      mhud.setRescue(me.rescueProgress > 0 ? me.rescueProgress / CONFIG.match.rescueSeconds : null);
      throwInput(act);
    } else {
      if (pressF) {
        if (match.canPlaceTrap(me)) act.trap();
        else mhud.toast(me.traps <= 0 ? '🪤 No glue traps left' : '🪤 Traps go on open floor, apart from each other (not by the jail)', '#8a5a12');
      }
      const c = match.catchCandidate(me), stuck = match.mice.find(m => m.trapped && !m.jailed);
      const cool = me.catchCooldown > match.cfg.missCooldown + 0.05;
      if (me.slip > 0) mhud.setPrompt('🛢️ WHOA! Slipping on oil!', 'info');
      else if (c.target) mhud.setPrompt(c.target.trapped ? `${c.target.name} is stuck — grab them!` : `E / Click — Catch ${c.target.name}!`, 'danger');
      else if (cool) mhud.setPrompt(`⏳ Catch cooldown: ${Math.ceil(me.catchCooldown)}s`, 'info');
      else if (c.hiding) mhud.setPrompt(`${c.hiding.name} is hiding — you can't reach!`, 'info');
      else if (stuck) mhud.setPrompt(`🪤 ${stuck.name} is stuck in your glue! (follow the "!")`, 'info');
      else mhud.setPrompt('');
      if (pressE && me.catchCooldown <= 0) act.pounce();
    }
  } else mhud.setEscape(null);
  act.rescueHold(hold);
  act.escapeHold(escapeHold);
}

function roleBadge() {
  hud.setRole(role === 'mouse'
    ? `🐭 You are <span style="color:${me.color}">${me.name}</span><small>Team goal: ${match.teamTarget()} ${FW().word} home · E grab · F oil</small>`
    : `🐱 You are the <span style="color:#e8873a">Cat</span> — ${me.name}<small>Stop ${match.teamTarget()} ${FW().word} getting home · E pounce · F glue trap</small>`);
  $('hint').innerHTML = role === 'mouse'
    ? `<b>WASD</b> move · <b>Shift</b> run · <b>Ctrl/Q</b> sneak · <b>Space</b> jump · <b>E</b> grab ${FW().word} · <b>hold E</b> rescue / escape glue · <b>F</b> pour oil · <b>M</b> map · <b>Esc</b> pause`
    : '<b>WASD</b> move · <b>Shift</b> run · <b>Ctrl/Q</b> sneak · <b>Space</b> jump · <b>E / Click</b> pounce · <b>F</b> drop a glue trap · <b>M</b> map · <b>Esc</b> pause';
}
canvas.addEventListener('mousedown', e => { if (e.button === 0 && input.locked && (mode === 'match' || mode === 'online') && me?.role === 'cat') catchClick = true; });

function agentChar(a) { return a.mover.character; }
// ── what the mice carry: cheese in the House, many kinds of food in the College Canteen
const cheeseKind = new Map(), agentKind = new Map();      // cheese id → kind, agent id → kind it carries / last carried
const foody = () => !!MAP.spots[0]?.kind;
const defaultKind = () => MAP.spots[0]?.kind;
const FW = () => MAP.food;                                 // { word, Word, WORD, icon }
const FOODNAME = cand => FOOD_KINDS[(cand.kind === 'spot' ? cand.ref.kind : cheeseKind.get(cand.ref.id)) || defaultKind()]?.name || FW().word;
function itemMesh(kind, scale, opts) { return foody() ? foodMesh(kind || defaultKind(), scale, opts) : cheeseWedge(scale, opts); }
/** Show `kind` of food in a mouse's arms instead of the cheese wedge (null = the normal wedge). */
function setCarryVis(ch, kind) {
  if ((ch.carryKind || null) === (kind || null)) return;
  ch.carryKind = kind || null;
  if (ch.carryFood) { ch.cheese.remove(ch.carryFood); ch.carryFood = null; }
  for (const c of ch.cheese.children) c.visible = !kind;
  if (kind) { const f = foodMesh(kind, 1.05); f.rotation.x = 1.0; ch.cheese.add(f); ch.carryFood = f; }
}
function showCarry(a, on) {
  const ch = agentChar(a); ch.setCarrying(on);
  if (foody() && on) setCarryVis(ch, agentKind.get(a.id) || defaultKind());
}
function addPileWedge(c, kind) {
  const w = foody() ? foodMesh(kind || defaultKind(), 0.6) : cheeseWedge(0.6, { outline: false });
  const k = c.pile.children.length;
  w.position.set(Math.cos(k * 2.4) * 0.45, 0.2 + Math.floor(k / 4) * 0.28, Math.sin(k * 2.4) * 0.45);
  w.rotation.y = k * 1.3;
  c.pile.add(w);
}
function nearMe(p, r = 16) { const q = player.body.pos; return (p.x - q.x) ** 2 + (p.z - q.z) ** 2 < r * r; }

function onMatchEvent(type, d) {
  if (window.__evlog) window.__evlog.push(type);          // tests only
  const a = d.agent, ch = a && agentChar(a), p = a && a.mover.body.pos;
  switch (type) {
    case 'pickup': {
      const g = spotMesh(d.spot.id);
      g.userData.cheese.visible = false; g.userData.ring.visible = false;
      agentKind.set(a.id, MAP.spots[d.spot.id]?.kind);
      showCarry(a, true); ch.play('pickup', 0.5);
      particles.burst(d.spot.x, foody() ? (MAP.spots[d.spot.id]?.y || 0) + 0.6 : 0.6, d.spot.z, ['#ffd24a', '#fff2a8', '#ffb800'], 18, 2.5, 3);
      if (a === me || nearMe(p, 10)) sfx.play('pickup');
      break;
    }
    case 'pickupDropped': {
      const m = droppedMeshes.get(d.cheese.id); if (m) { scene.remove(m); droppedMeshes.delete(d.cheese.id); }
      agentKind.set(a.id, cheeseKind.get(d.cheese.id) || d.cheese.kind);
      showCarry(a, true); ch.play('pickup', 0.5);
      if (a === me || nearMe(p, 10)) sfx.play('pickup');
      break;
    }
    case 'spotRespawn': {
      const g = spotMesh(d.spot.id);
      g.userData.cheese.visible = true; g.userData.ring.visible = true;
      particles.burst(d.spot.x, 0.5, d.spot.z, ['#fff2a8'], 10, 1.2, 2);
      break;
    }
    case 'deliver': {
      ch.setCarrying(false); ch.play('deliver', 0.9);
      const c = world.deliveryCounters[a.index];
      if (mode !== 'online') addPileWedge(c, agentKind.get(a.id));
      particles.burst(c.x, (c.y || 0) + 1.2, c.z, ['#ffd24a', a.color, '#ffffff'], 30, 3, 5);
      sfx.play('deliver');
      mhud.toast(`${FW().icon} <span style="color:${a.color}">${a.name}</span> brought one home! Team ${d.team}/${match.teamTarget()}`, a.color);
      break;
    }
    case 'trapPlaced': {
      particles.burst(d.trap.x, 0.2, d.trap.z, ['#f1c84a', '#fff3a6'], 10, 1.2, 1.5);
      if (a === me) { sfx.play('trapSet'); mhud.toast(`🪤 Glue trap set! ${d.left} left in your bag`, '#d79a1c'); }
      break;
    }
    case 'trapped': {
      particles.burst(d.at.x, 0.3, d.at.z, ['#f1c84a', '#fff3a6', '#d79a1c'], 22, 2, 2.5);
      if (a === me || nearMe(p, 14)) sfx.play('glue');
      ch.setCarrying(false);
      if (a === me) { mhud.bigText('STUCK!', 'red', 1400); flash('hit'); player.shake = 0.3; }
      else if (me.role === 'cat') { mhud.bigText(`${a.name} is stuck!`, '', 1400); sfx.play('alarm'); }
      mhud.toast(`🪤 <span style="color:${a.color}">${a.name}</span> stepped in glue!`, '#d79a1c');
      break;
    }
    case 'trapEscaped': {
      particles.burst(p.x, 0.5, p.z, ['#7fe08a', '#fff3a6'], 18, 2.5, 3);
      if (a === me) { sfx.play('free'); mhud.bigText('FREE!', 'green', 1000); }
      mhud.toast(`💪 <span style="color:${a.color}">${a.name}</span> pulled free of the glue!`, '#5cb85c');
      break;
    }
    case 'oilPoured': {
      particles.burst(d.oil.x, 0.3, d.oil.z, ['#8a5a12', '#d9b04a'], 14, 1.5, 2);
      if (a === me || nearMe(p, 10)) sfx.play('pour');
      if (a === me) mhud.toast('🛢️ Oil spilled behind you — the cat will slip on it!', '#8a5a12');
      break;
    }
    case 'slip': {
      if (mode === 'online') a.fxSlipUntil = performance.now() + CONFIG.oil.slipSeconds * 1000;   // online: always play the full scramble, even on a slow screen
      particles.burst(p.x, 0.3, p.z, ['#8a5a12', '#d9b04a', '#ffffff'], 26, 3, 3);
      if (a === me || nearMe(p, 16)) sfx.play('slip');
      if (a === me) { mhud.bigText('WHOOAA!', '', 1400); player.shake = 0.5; }
      else mhud.toast('🛢️ The cat slipped on the oil!', '#8a5a12');
      break;
    }
    case 'bonk': {
      if (mode === 'online') a.fxStunUntil = performance.now() + CONFIG.bonk.stunSeconds * 1000;
      ch.play('caught', 0.35);
      particles.burst(p.x, p.y + 0.4, p.z, ['#ffffff', '#ffe14a', '#ffd84a'], 14, 2.2, 2);
      if (a === me || nearMe(p, 12)) sfx.play('bonk');
      if (a === me) { mhud.bigText('BONK!', '', 900); player.shake = 0.35; }
      break;
    }
    case 'pounce':
      ch.play('catch', 0.5);
      if (a === me || nearMe(p, 8)) sfx.play('pounce');
      if (a === me) player.shake = Math.max(player.shake || 0, 0.15);
      break;
    case 'caught': {
      ch.setCarrying(false); ch.play('caught', 1.2);
      particles.burst(d.at.x, 0.6, d.at.z, ['#ff7a6a', '#ffffff', '#e8873a'], 26, 3.5, 3);
      sfx.play('catch');
      mhud.toast(`🔒 <span style="color:${a.color}">${a.name}</span> was caught and sent to jail!`, '#d9534f');
      if (a === me) { mhud.bigText('CAUGHT!', 'red', 1600); flash('hit'); player.shake = 0.6; }
      else if (me.role === 'cat') { mhud.bigText('GOTCHA!', 'red', 1000); player.shake = 0.3; }
      else { sfx.play('alarm'); mhud.bigText(`${a.name} needs rescue!`, 'red', 1500); }
      break;
    }
    case 'tossed': {                 // a mouse threw its cheese: it flies along the real physics path, spinning
      ch.setCarrying(false); ch.setAiming(false);
      if (!(mode === 'online' && a === me)) ch.play('throw', 0.55);
      cheeseKind.set(d.cheese.id, agentKind.get(a.id));
      let m = droppedMeshes.get(d.cheese.id);
      if (!m) { m = itemMesh(cheeseKind.get(d.cheese.id), 0.95, { glow: 2.4 }); scene.add(m); droppedMeshes.set(d.cheese.id, m); }
      m.userData.baseY = d.cheese.y + 0.4;
      m.userData.anim = null;
      const fl = throwFx.flightFor(d.from, d.vel);
      m.userData.flight = { ...fl, delay: 0.12, end: { x: d.cheese.x, y: d.cheese.y + 0.4, z: d.cheese.z }, moved: d.moved };
      m.position.set(d.from.x, d.from.y, d.from.z);
      m.visible = false;                                  // appears as the arm swings forward
      if (a === me || nearMe(p, 16)) sfx.play('throw');
      break;
    }
    case 'drop': {
      if (a) cheeseKind.set(d.cheese.id, agentKind.get(a.id));
      let m = droppedMeshes.get(d.cheese.id);
      if (!m) {
        m = itemMesh(cheeseKind.get(d.cheese.id), 0.95, { glow: 2.4 });
        m.position.set(d.cheese.x, d.cheese.y + 0.4, d.cheese.z);
        scene.add(m);
        droppedMeshes.set(d.cheese.id, m);
      }
      m.userData.baseY = d.cheese.y + 0.4;
      if (d.thrown && d.from) {   // flung out of the glued mouse's arms: a big cartoon arc, then a bounce
        m.userData.anim = { fx: d.from.x, fy: d.from.y, fz: d.from.z, tx: d.cheese.x, ty: d.cheese.y + 0.4, tz: d.cheese.z, t: 0, dur: 0.8 };
        m.position.set(d.from.x, d.from.y, d.from.z);
        if (nearMe(d.cheese, 16)) sfx.play('throw');
      } else if (nearMe(d.cheese, 10)) sfx.play('drop');
      break;
    }
    case 'rescued': {
      ch.play('rescue', 0.9);
      particles.burst(p.x, 0.8, p.z, ['#7fe08a', '#ffffff', '#ffd24a'], 30, 3, 4);
      sfx.play('rescue');
      if (d.by) mhud.toast(`✨ <span style="color:${d.by.color}">${d.by.name}</span> rescued <span style="color:${a.color}">${a.name}</span>!`, '#5cb85c');
      if (a === me) { mhud.bigText('FREE!', 'green', 1200); flash('good'); }
      break;
    }
    case 'escaped':
      mhud.toast(`🐭 <span style="color:${a.color}">${a.name}</span> wriggled out of the jail!`, '#5cb85c');
      break;
    case 'gameOver': {
      const miceWin = d.winner === 'mice';
      (miceWin ? match.mice : [match.cat]).forEach(w => agentChar(w).play('victory', miceWin ? 2.2 : 2.4));
      if (miceWin) agentChar(match.cat).play('defeat');
      const iWon = (me.role === 'mouse') === miceWin;
      const allJailed = d.reason === 'allJailed';
      match.reason = d.reason;
      sfx.play(iWon ? 'victory' : 'defeat');
      if (iWon) particles.burst(player.body.pos.x, 1.5, player.body.pos.z, ['#ffd24a', '#ff7a9a', '#9b6cd6', '#3cc4a0'], 80, 5, 7);
      if (allJailed) {
        // every mouse is behind bars: the mice slump in the cage, the jail flashes, the cat dances in a shower of confetti
        match.mice.forEach(m => agentChar(m).play('caught', 3));
        const cp = match.cat.mover.body.pos;
        particles.burst(cp.x, 2, cp.z, ['#e8873a', '#ffd24a', '#ffffff', '#ff7a6a'], 90, 6, 8);
        particles.burst(MAP.jail.x, 1.5, MAP.jail.z, ['#ff7a6a', '#ffffff'], 40, 3, 4);
        jailFlash = 2.6;
        mhud.bigText('ALL MICE CAUGHT!', 'red', 1300);
        setTimeout(() => { if (match && match.state === 'over') mhud.bigText('CAT WINS!', '', 2200); }, 1300);
        mhud.toast('🔒 All three mice are in jail — the cat wins!', '#d9534f');
      } else mhud.bigText(miceWin ? 'MICE WIN!' : 'CAT WINS!', '', 2400);
      mhud.setPrompt(''); mhud.setRescue(null); mhud.setEscape(null);
      resultAt = performance.now() + 2600;
      victoryFocus = agentChar(miceWin ? (match.mice.find(m => m === me) || match.mice[0]) : match.cat).root;
      victoryAngle = player.yaw;
      break;
    }
  }
}

// ───────────── Feel & atmosphere ─────────────
function flash(kind) {
  const f = $('flash'); f.className = ''; void f.offsetWidth; f.className = kind;
}

/** Footsteps (distance-based volume), running dust puffs, the hallway clock and the tension music layer. */
const stepAcc = new Map();
let clockT = 0;

function ambience(dt, movers) {
  const pp = player.body.pos;
  for (const mv of movers) {
    const b = mv.body, v = Math.hypot(b.vel.x, b.vel.z);
    if (!b.grounded || v < 0.8 || mv.frozen || mv.sneaking) continue;
    const acc = (stepAcc.get(mv) || 0) + v * dt;
    const stride = mv.role === 'mouse' ? 1.1 : 2.2;
    if (acc < stride) { stepAcc.set(mv, acc); continue; }
    stepAcc.set(mv, 0);
    const d = Math.hypot(b.pos.x - pp.x, b.pos.z - pp.z);
    const vol = mv === player ? 1 : Math.max(0, 1 - d / 16) * (mv.role === 'cat' ? 1.3 : 0.8);
    if (vol > 0.04) sfx.play(mv.role === 'mouse' ? 'step' : 'catStep', vol);
    if (v > mv.cfg.walkSpeed * 1.2 && d < 25 && quality !== 'low') {
      particles.burst(b.pos.x, b.pos.y + 0.05, b.pos.z, ['#e9dcc6', '#d8c7ab'], mv.role === 'cat' ? 4 : 2, 0.8, 0.8);
    }
  }
  // grandfather clock ticks in the hallway
  clockT += dt;
  const CLOCK = MAP.clock;
  if (clockT > 1 && CLOCK) { clockT = 0; const d = Math.hypot(pp.x - CLOCK.x, pp.z - CLOCK.z); if (d < 12) sfx.play('clock', 1 - d / 12); }
  // tension: how close is the danger (or the prey)?
  let tension = 0;
  if (match && match.state === 'playing' && me && !me.jailed) {
    if (me.role === 'mouse' && match.cat) {
      const c = match.cat.mover.body.pos;
      tension = THREE.MathUtils.clamp((13 - Math.hypot(c.x - pp.x, c.z - pp.z)) / 8, 0, 1);
    } else if (me.role === 'cat') {
      let best = 99;
      for (const m of match.mice) if (!m.jailed) { const q = m.mover.body.pos; best = Math.min(best, Math.hypot(q.x - pp.x, q.z - pp.z)); }
      tension = THREE.MathUtils.clamp((10 - best) / 7, 0, 1) * 0.7;
    }
  }
  sfx.tension += (tension - sfx.tension) * Math.min(1, dt * 2);
}

/** After the match: slowly orbit the camera around the winner. */
let victoryFocus = null, victoryAngle = 0;
function victoryCamera(dt) {
  if (!match || match.state !== 'over' || !victoryFocus) return;
  victoryAngle += dt * 0.5;
  const p = victoryFocus.position, r = victoryFocus === cat.root ? 6 : 3.6;
  camera.position.lerp(new THREE.Vector3(p.x + Math.sin(victoryAngle) * r, p.y + r * 0.45, p.z + Math.cos(victoryAngle) * r), 1 - Math.exp(-3 * dt));
  camera.lookAt(p.x, p.y + 0.6, p.z);
}

function minimapOthers() {
  const others = [], pp = player.body.pos;
  for (const a of match.agents) {
    if (a === me) continue;
    const q = a.mover.body.pos, near = (q.x - pp.x) ** 2 + (q.z - pp.z) ** 2 < 12 * 12;
    // mice always see teammates; anyone sees opponents only when close; a mouse stuck in glue is shown to everyone
    if ((me.role === 'mouse' && a.role === 'mouse') || near || a.trapped) others.push({ x: q.x, z: q.z, color: a.role === 'cat' ? '#e8873a' : a.color, big: a.role === 'cat', alert: !!a.trapped });
  }
  return others;
}
function minimapExtras() {
  return {
    cheese: match.spots.filter(s => s.ready),
    dropped: [...match.dropped.values()],
    traps: [...match.traps.values()],
    oils: [...match.oils.values()],
  };
}

// ───────────── Online multiplayer ─────────────
// Two ways to play online, same messages either way:
//  • Internet (default, like APEX GP): the host's browser / app runs the room; friends join with the code
//    from anywhere. No server. (src/net/peerNet.js)
//  • Game server: the optional Node server on a computer (LAN play, npm run server). (src/net/netClient.js)
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* ignore */ } } };
const levelCache = {};
/** A map's level data for a room this device hosts (built on first use, hidden until shown). */
function levelFor(id) {
  if (!MAPS[id]) id = 'house';
  if (levelCache[id]) return levelCache[id];
  const e = mapEntries[id] ||= buildMapEntry(id, { scene, renderer, isTouch });
  if (e !== curMap) { e.root.visible = false; e.lights.forEach(l => (l.visible = false)); }
  return (levelCache[id] = { map: e.map, world: e.world, navMouse: e.navMouse, navCat: e.navCat,
    counters: e.world.deliveryCounters.map(c => (c.y != null ? { x: c.x, z: c.z, y: c.y } : { x: c.x, z: c.z })) });
}
const netHandlers = {};
const netQuery = new URLSearchParams(location.search), localRooms = netQuery.get('net') === 'local';
// ?net=local: same-browser rooms (tests / two tabs); &teleport=1 additionally lets tests move players instantly
const wsNet = new NetClient(), peerNet = new PeerNet({ getLevel: levelFor, mapIds: Object.keys(MAPS), local: localRooms, allowTeleport: localRooms && netQuery.get('teleport') === '1' });
wsNet.handlers = netHandlers; peerNet.handlers = netHandlers;
let netMode = store.get('cvm-netmode') === 'server' ? 'server' : 'internet';
const net = {
  on(t, fn) { netHandlers[t] = fn; return this; },
  send(m) { (netMode === 'internet' ? peerNet : wsNet).send(m); },
  get connected() { return (netMode === 'internet' ? peerNet : wsNet).connected; },
  get mode() { return netMode; },
  close() { peerNet.close(); wsNet.close(); },
};
let myId = null, roomInfo = null, myTp = 0, sendAcc = 0, lastHold = false, lastEscape = false, netPhase = null;
// predictions that run on the real clock (a slow frame rate must never stretch them): our own smash, our own whiff
let localStunUntil = 0, localCdUntil = 0;
const untilLeft = t => Math.max(0, (t - performance.now()) / 1000);
const byId = id => match?.agents.find(a => a.id === id);

function setStatus(id, text, err = false) { $(id).textContent = text; $(id).classList.toggle('err', err); }

async function ensureConnected() {
  if (netMode === 'internet') return true;            // the peer connection is made by Create / Join
  if (net.connected) return true;
  const url = NetClient.normalize($('mpServer').value);
  if (!url) { setStatus('mpStatus', 'Type the server address first (shown by the game server on its computer).', true); return false; }
  setStatus('mpStatus', 'Connecting to ' + url + ' …');
  try { await wsNet.connect(url); setStatus('mpStatus', 'Connected!'); store.set('cvm-server', $('mpServer').value.trim()); return true; }
  catch { setStatus('mpStatus', NetClient.inApp() ? `Could not reach ${url}. Is the game server running, and is this phone on the same Wi-Fi? (npm run server)` : `Could not reach ${url}. Is the game server running? (npm run server)`, true); return false; }
}
function playerName() { const n = $('mpName').value.trim() || 'Player'; store.set('cvm-name', n); return n; }

// ───────────── Map choice (House / College Canteen) — remembered on this device ─────────────
let mapChoice = MAPS[store.get('cvm-map')] ? store.get('cvm-map') : 'house';
let wantRoomMap = null;                 // the map to set when the room we are creating is ready
function syncMapButtons() { document.querySelectorAll('.seg[data-key="map"] button').forEach(b => b.classList.toggle('on', b.dataset.v === mapChoice)); }
function chooseMap(id) {
  if (!MAPS[id]) return;
  mapChoice = id; store.set('cvm-map', id); syncMapButtons();
  if (mode === 'menu') { useMap(id); placePreviewCharacters(); }
}
document.querySelectorAll('.seg[data-key="map"]').forEach(seg => seg.addEventListener('click', e => { const b = e.target.closest('button'); if (b) chooseMap(b.dataset.v); }));
document.querySelectorAll('.seg[data-key="lobbyMap"]').forEach(seg => seg.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const meP = roomInfo?.players.find(p => p.id === myId);
  if (meP?.host && roomInfo.phase === 'lobby') net.send({ t: 'map', id: b.dataset.v }); else renderLobby();
}));

function renderLobby() {
  const r = roomInfo; if (!r) return;
  $('lobbyCode').textContent = r.code;
  const meP = r.players.find(p => p.id === myId);
  const maps = r.maps || ['house'];       // an older server only knows the House
  show('lobbyMapRow', maps.length > 1);
  $('lobbyMapRow').classList.toggle('locked', !meP?.host);
  document.querySelectorAll('.seg[data-key="lobbyMap"] button').forEach(b => { b.classList.toggle('on', b.dataset.v === (r.map || 'house')); b.classList.toggle('hidden', !maps.includes(b.dataset.v)); });
  let html = '';
  for (let i = 0; i < 4; i++) {
    const p = r.players[i];
    if (!p) { html += '<div class="slot empty">Waiting for a player…</div>'; continue; }
    const name = p.name.replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
    html += `<div class="slot${p.id === myId ? ' me' : ''}">${p.host ? '👑 ' : ''}${name}${p.id === myId ? ' (you)' : ''}<span class="tag${p.ready ? ' ready' : ''}">${p.ready ? 'Ready' : 'Not ready'}</span></div>`;
  }
  $('slots').innerHTML = html;
  $('lobbyReady').textContent = meP?.ready ? '✔ Ready!' : 'Ready';
  $('lobbyReady').classList.toggle('on', !!meP?.ready);
  const allReady = r.players.every(p => p.ready);
  show('lobbyBots', !!meP?.host && r.players.length < 4);
  $('lobbyBots').disabled = !allReady;
  setStatus('lobbyStatus', r.phase !== 'lobby' ? 'A match is running in this room…'
    : r.players.length < 4 ? `${r.players.length}/4 players. ${meP?.host ? 'You can also start early with bots once everyone here is ready.' : ''}`
    : allReady ? 'Starting!' : 'Waiting for everyone to be ready…');
}

function backToLobby() {
  mode = 'menu'; match = null; me = null; paused = false;
  resetWorldState(); placePreviewCharacters();
  ['pause', 'hud', 'result'].forEach(id => show(id, false));
  mhud.show(false); input.unlock();
  show('lobby', true); renderLobby();
}

$('mpName').value = store.get('cvm-name') || 'Player' + Math.floor(10 + Math.random() * 90);
$('mpServer').value = ((NetClient.inApp() || NetClient.staticHost()) && store.get('cvm-server')) || NetClient.defaultUrl();
if (NetClient.staticHost()) {            // e.g. GitHub Pages: the page is static, the game server runs somewhere else
  $('mpServer').placeholder = 'e.g. 192.168.1.5 or wss://your-server';
  $('mpStatus').innerHTML = 'This page has no game server of its own. Start one (<b>npm run server</b>) on a computer or an online host and type its address above. Play vs Bots and Explore work right here.';
} else if (NetClient.inApp()) {
  $('mpServer').placeholder = 'e.g. 192.168.1.5';
  $('mpStatus').innerHTML = 'Start the game server on a computer (<b>npm run server</b>) and type the address it shows, e.g. <b>192.168.1.5</b>. Phones must be on the same Wi-Fi — or use an online server address.';
}
const NOTE_INTERNET = 'Create a room and share the 4-letter code. Friends join from anywhere (any Wi-Fi or mobile data), no server needed. Keep the game open while you host.';
function applyNetMode() {
  document.querySelectorAll('.seg[data-key="netMode"] button').forEach(b => b.classList.toggle('on', b.dataset.v === netMode));
  show('mpServerRow', netMode === 'server');
  if (netMode === 'internet') setStatus('mpStatus', NOTE_INTERNET);
  else $('mpStatus').innerHTML = serverNote;
}
const serverNote = $('mpStatus').innerHTML;
document.querySelectorAll('.seg[data-key="netMode"]').forEach(seg => seg.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.dataset.v === netMode) return applyNetMode();
  net.close(); netMode = b.dataset.v; store.set('cvm-netmode', netMode); applyNetMode();
}));
applyNetMode();
net.on('status', m => setStatus('mpStatus', m.msg, m.err));
$('mpCreate').onclick = async () => { if (await ensureConnected()) { wantRoomMap = mapChoice; net.send({ t: 'create', name: playerName() }); } };
$('mpJoin').onclick = async () => {
  const code = $('mpCode').value.trim().toUpperCase();
  if (code.length !== 4) return setStatus('mpStatus', 'Enter the 4-letter room code.', true);
  if (await ensureConnected()) net.send({ t: 'join', code, name: playerName() });
};
$('lobbyReady').onclick = () => { const meP = roomInfo?.players.find(p => p.id === myId); net.send({ t: 'ready', v: !meP?.ready }); };
$('lobbyBots').onclick = () => net.send({ t: 'startBots' });
$('lobbyLeave').onclick = () => net.send({ t: 'leave' });

net.on('room', m => {
  roomInfo = m; myId = m.you;
  if (wantRoomMap && m.players.find(p => p.id === myId)?.host && (m.maps || []).includes(wantRoomMap) && m.map !== wantRoomMap) net.send({ t: 'map', id: wantRoomMap });
  wantRoomMap = null;
  if (mode !== 'online') { show('mp', false); show('menu', false); show('lobby', true); }
  renderLobby();
});
net.on('left', () => { roomInfo = null; show('lobby', false); if (mode === 'menu' && $('menu').classList.contains('hidden')) show('mp', true); });
net.on('err', m => { if (mode === 'online') mhud.toast(m.msg, '#d9534f'); else setStatus(roomInfo ? 'lobbyStatus' : 'mpStatus', m.msg, true); });
net.on('start', m => { useMap(MAPS[m.map] ? m.map : 'house'); startOnline(m); });
net.on('snap', m => applySnapshot(m));
net.on('ev', m => onNetEvent(m));
net.on('correct', m => { player.teleport(m.x, m.z, player.facing, m.y); myTp = m.tp; });
net.on('close', m => {
  const wasPlaying = mode === 'online';
  roomInfo = null;
  const why = (m && m.reason) || (wasPlaying ? 'Disconnected from the game server.' : 'Disconnected from the server.');
  if (wasPlaying) { toMenu(); alertToast(why); }
  else { show('lobby', false); show('mp', true); setStatus('mpStatus', why, true); }
});

function startOnline(m) {
  sfx.unlock();
  resetWorldState();
  const agents = m.roster.map(r => {
    const mine = r.id === myId;
    const ch = r.role === 'mouse' ? mice[r.index] : cat;
    const mover = mine ? player : new RemoteMover(world);
    mover.frozen = false; mover.speedScale = 1;
    mover.setCharacter(ch, r.role, r.role === 'cat' ? MAP.spawns.cat : MAP.spawns.mice[r.index]);
    return { id: r.id, role: r.role, index: r.index, name: r.name, color: r.color, mover, isHuman: !r.isBot };
  });
  match = new Match({ agents, spots: MAP.spots, counters: world.deliveryCounters.map(c => (c.y != null ? { x: c.x, z: c.z, y: c.y } : { x: c.x, z: c.z })), duration: m.duration, colliders: world.colliders, map: MAP });
  match.state = 'countdown';
  bots = [];
  me = match.agents.find(a => a.id === myId);
  // a smash is felt instantly on this screen and reported to the server (which tells everyone else)
  for (const a of match.agents) if (a.mover !== player) a.mover.onBonk = null;
  player.onBonk = () => { if (match.bonk(me)) { localStunUntil = performance.now() + CONFIG.bonk.stunSeconds * 1000; onMatchEvent('bonk', { agent: me }); net.send({ t: 'bonk' }); } };
  victoryFocus = null;
  role = me.role; myTp = 0; sendAcc = 0; lastHold = false; lastEscape = false; localStunUntil = localCdUntil = 0; netPhase = 'countdown'; lastBeep = -1; resultAt = 0;
  mhud.build(match, me); mhud.show(true);
  roleBadge();
  ['lobby', 'mp', 'result', 'menu'].forEach(id => show(id, false));
  $('btnAgain').textContent = 'Back to Lobby'; $('btnToLobby').textContent = 'Leave Room';
  mode = 'online';
  enterPlay();
  mhud.toast(role === 'cat' ? '🐱 You are the <b>CAT</b>! Stop the mice.' : `🐭 You are a <b>MOUSE</b> (${me.color === '#ff7a9a' ? 'pink' : me.color === '#9b6cd6' ? 'purple' : 'green'} scarf team)!`, me.color);
}

function applySnapshot(m) {
  if (mode !== 'online' || !match) return;
  match.timeLeft = m.time;
  if (m.phase !== netPhase) {
    if (m.phase === 'playing' && netPhase === 'countdown') { mhud.bigText('GO!', '', 900); sfx.play('go'); }
    netPhase = m.phase;
  }
  match.state = m.phase === 'over' ? 'over' : m.phase === 'playing' ? 'playing' : 'countdown';
  if (m.phase === 'countdown') {
    const n = Math.ceil(m.cd);
    if (n !== lastBeep && n > 0) { lastBeep = n; mhud.bigText(String(n), '', 800); sfx.play('beep'); }
  }
  m.spots.forEach((r, i) => {
    match.spots[i].ready = !!r;
    const g = spotMesh(i); g.userData.cheese.visible = g.userData.ring.visible = !!r;
  });
  const live = new Set();
  match.dropped = new Map();
  for (const [id, x, y, z, air, kind] of m.dropped) {
    live.add(id); match.dropped.set(id, { id, x, y, z, air: air || 0 });
    if (kind) cheeseKind.set(id, kind);
    if (!droppedMeshes.has(id)) { const w = itemMesh(cheeseKind.get(id), 0.95, { glow: 2.4 }); w.position.set(x, y + 0.4, z); w.userData.baseY = y + 0.4; scene.add(w); droppedMeshes.set(id, w); }
  }
  for (const [id, w] of droppedMeshes) if (!live.has(id)) { scene.remove(w); droppedMeshes.delete(id); }
  match.traps = new Map((m.traps || []).map(([id, x, z]) => [id, { id, x, z }]));
  match.oils = new Map((m.oils || []).map(([id, x, z]) => [id, { id, x, z }]));
  for (const [id, x, y, z, f, vx, vz, g, c, d, j, inv, rp, cc, caught, res, sn, st, sl, th, traps, oil, ocd, aim] of m.a) {
    const a = byId(id); if (!a) continue;
    if (a !== me) a.mover.sneaking = !!sn;
    if (a === me) {
      if (j && (x - player.body.pos.x) ** 2 + (z - player.body.pos.z) ** 2 > 1) player.teleport(x, z, f, y);
      player.frozen = !!j;
    } else a.mover.applyNet(x, y, z, f, vx, vz, g);
    a.carrying = c; a.delivered = d; a.jailed = !!j; a.invuln = inv; a.rescueProgress = rp;
    a.catchCooldown = a === me ? Math.max(cc, untilLeft(localCdUntil)) : cc; a.caughtCount = caught; a.rescues = res;
    a.stun = a === me ? Math.max(st || 0, untilLeft(localStunUntil)) : (st || 0);   // keep our own instant smash
    a.slip = sl || 0; a.traps = traps ?? a.traps; a.oil = oil ?? a.oil; a.oilCd = ocd || 0;
    if (a !== me) a.aiming = !!aim;
    if (th >= 0) a.trapped = { ...(a.trapped || { x, z }), hold: th }; else a.trapped = null;
    if (a.role === 'mouse') {
      showCarry(a, c != null);
      const pile = world.deliveryCounters[a.index];
      while (pile.pile.children.length < d) addPileWedge(pile, agentKind.get(a.id));
    }
  }
}

function onNetEvent(m) {
  if (mode !== 'online' || !match) return;
  const d = { ...m };
  for (const k of ['agent', 'by']) if (typeof d[k] === 'string') d[k] = byId(d[k]);
  if (m.type === 'left') {
    if (d.agent) { d.agent.isHuman = false; d.agent.name = m.name; mhud.build(match, me); }
    mhud.toast(`👋 ${m.name.replace(/[<>&]/g, '')} left — a bot took over`, '#5a3a1a');
    return;
  }
  if (!d.agent && m.agent) return;
  if (m.type === 'bonk' && d.agent === me) return;          // we already played our own smash
  if (m.type === 'trapped') d.agent.trapped = { x: m.at.x, z: m.at.z, hold: 0 };
  if (m.type === 'trapEscaped') d.agent.trapped = null;
  if (m.type === 'slip') d.agent.slip = CONFIG.oil.slipSeconds;
  if (m.type === 'bonk') d.agent.stun = CONFIG.bonk.stunSeconds;
  if ((m.type === 'caught' || m.type === 'rescued' || m.type === 'escaped' || m.type === 'trapped') && m.apos) {
    const p = m.apos, jailed = m.type === 'caught';
    d.agent.jailed = jailed;
    if (d.agent === me) { player.teleport(p.x, p.z, p.f, p.y); player.frozen = jailed; myTp = m.tp; }
    else d.agent.mover.snapTo(p.x, p.y, p.z, p.f);
  }
  if (m.type === 'deliver') d.agent.delivered = m.count;
  if (m.type === 'tossed') { d.agent.carrying = null; if (d.agent === me) me.aiming = false; }
  if (m.type === 'gameOver') { match.state = 'over'; match.winner = m.winner; match.reason = m.reason; for (const x of match.mice) { x.rescueHold = false; x.rescueProgress = 0; } }
  onMatchEvent(m.type, d);
}

function stepOnline(dt) {
  player.enabled = match.state === 'playing' && !paused;
  player.update(dt);
  for (const a of match.agents) if (a !== me) a.mover.tick(dt);

  // send our position ~20×/s (the server validates it). Always sent BEFORE any action this frame,
  // so the server judges pickups / pounces / rescues from where we really are.
  sendAcc += dt;
  const pressing = input.pressed('KeyE') || catchClick;
  frameDt = dt;
  if ((sendAcc >= 0.05 || pressing) && !me.jailed) {
    sendAcc = 0;
    const b = player.body;
    net.send({ t: 'state', x: +b.pos.x.toFixed(3), y: +b.pos.y.toFixed(3), z: +b.pos.z.toFixed(3), f: +player.facing.toFixed(3), vx: +b.vel.x.toFixed(2), vz: +b.vel.z.toFixed(2), g: b.grounded ? 1 : 0, sn: player.sneaking ? 1 : 0, aim: me.aiming ? 1 : 0, tp: myTp });
  }
  humanInteractions({
    pickup: () => net.send({ t: 'pickup' }),
    pounce: () => { net.send({ t: 'catch' }); localCdUntil = performance.now() + match.cfg.missCooldown * 1000; me.catchCooldown = match.cfg.missCooldown; },
    rescueHold: v => { if (v !== lastHold) { lastHold = v; net.send({ t: 'rescue', hold: v }); } },
    escapeHold: v => { me.escapeHold = v; if (v !== lastEscape) { lastEscape = v; net.send({ t: 'escape', hold: v }); } },
    oil: () => net.send({ t: 'oil' }),
    trap: () => net.send({ t: 'trap' }),
    toss: (yaw, power) => { net.send({ t: 'throw', yaw: +yaw.toFixed(4), power: +power.toFixed(3) }); agentChar(me).play('throw', 0.55); me.aiming = false; },
  });
  me.catchCooldown = Math.max(0, me.catchCooldown - dt);
  // timed effects count down smoothly between snapshots (the snapshot is the truth); while any is on we can't move
  for (const a of match.agents) { a.stun = Math.max(0, (a.stun || 0) - dt); a.slip = Math.max(0, (a.slip || 0) - dt); }
  if (localStunUntil) me.stun = Math.max(me.stun, untilLeft(localStunUntil));
  player.held = match.held(me) || performance.now() < (me.fxSlipUntil || 0);   // a slip always lasts its full 2 s here too

  ambience(dt, match.agents.map(a => a.mover));
  victoryCamera(dt);
  syncEffects();
  jailRingGlow(dt);
  mhud.update(match, me);
  if (match.state === 'over') {
    // real time (not game time) so a slow frame rate can't delay the results screen
    if (performance.now() >= resultAt && $('result').classList.contains('hidden')) { mhud.showResult(match, me); input.unlock(); mhud.setPrompt(''); }
  }
}

// ───────────── Menus ─────────────

function enterPlay() {
  ['menu', 'pause', 'setup', 'result'].forEach(id => show(id, false));
  show('btnSwap', mode === 'explore');   // swapping Cat/Mouse is an explore-mode test feature only
  show('btnItem', mode === 'match' || mode === 'online');
  show('throwPad', false); show('btnThrow', false);
  show('hud', true);
  $('btnUse').textContent = role === 'cat' ? 'POUNCE' : 'USE';   // the touch action button
  paused = false;
  player.enabled = mode === 'explore';
  if (!isTouch) input.lock();
}
function startExplore() {
  sfx.unlock();
  mode = 'explore';
  match = null; bots = []; me = null;
  useMap(mapChoice);
  resetWorldState();
  mhud.show(false);
  player.character = null;
  $('hint').innerHTML = '<b>WASD</b> move · <b>Mouse</b> look · <b>Shift</b> run · <b>Ctrl/Q</b> sneak · <b>Space</b> jump · <b>C</b> swap Cat/Mouse · <b>M</b> map · <b>Esc</b> pause';
  takeControl('mouse');
  enterPlay();
}
function pauseGame() {
  if (mode === 'menu' || paused || !$('result').classList.contains('hidden')) return;
  paused = true; player.enabled = false;
  show('pause', true);
}
function resume() {
  show('pause', false); paused = false;
  player.enabled = mode === 'explore' || (match?.state === 'playing' && countdown <= 0);
  if (!isTouch) input.lock();
}
function toMenu() {
  if (roomInfo) { net.send({ t: 'leave' }); roomInfo = null; }
  mode = 'menu'; paused = false; player.enabled = false;
  match = null; bots = []; me = null;
  useMap(mapChoice);
  resetWorldState(); placePreviewCharacters();
  ['pause', 'hud', 'result', 'setup', 'lobby', 'mp'].forEach(id => show(id, false));
  mhud.show(false);
  show('menu', true);
  input.unlock();
}

$('btnPlay').onclick = startExplore;
$('btnMatch').onclick = () => { sfx.unlock(); show('setup'); };
$('btnStartMatch').onclick = () => { sfx.unlock(); show('menu', false); startMatch(readSetup()); };
$('btnAgain').onclick = () => (mode === 'online' ? backToLobby() : startMatch(lastOpts));
$('btnToLobby').onclick = toMenu;
$('btnResume').onclick = resume;
$('btnToMenu').onclick = toMenu;
$('btnHow').onclick = () => show('how');
$('btnSettings').onclick = () => show('settings');
$('btnPauseSettings').onclick = () => show('settings');
$('btnMulti').onclick = () => { sfx.unlock(); show('mp'); };
// The offline one-file build (npm run build:offline) is meant for pages that can't reach game servers:
// say so plainly instead of letting Create / Join fail. Play vs Bots and Explore work fully there.
if (window.__CVM_OFFLINE) {
  for (const id of ['mpCreate', 'mpJoin']) $(id).disabled = true;
  document.querySelectorAll('.seg[data-key="netMode"] button').forEach(b => (b.disabled = true));
  $('mpStatus').innerHTML = 'Online rooms can\'t connect from this web page (it isn\'t allowed to reach game servers). <b>Play vs Bots</b> and <b>Explore</b> work fully here. For online play use the Android app or run <b>npm run server</b> (see README).';
}
document.querySelectorAll('.back').forEach(b => (b.onclick = () => { ['settings', 'how', 'setup', 'mp'].forEach(id => show(id, false)); }));
document.querySelectorAll('.seg').forEach(seg => seg.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
}));
function readSetup() {
  const v = k => document.querySelector(`.seg[data-key="${k}"] button.on`).dataset.v;
  return { role: v('role'), minutes: +v('minutes'), skill: v('skill') };
}
$('btnPause').addEventListener('touchstart', e => { e.preventDefault(); pauseGame(); });
// touch version of M (map): tap the minimap to switch it between small and large
$('minimapWrap').classList.add('tap');
$('minimapWrap').addEventListener('touchstart', e => { e.preventDefault(); $('minimapWrap').classList.toggle('big'); });

// Android app (WebView wrapper) hooks. Back button: close the open menu / pause / leave; false = let the app exit.
window.__androidBack = () => {
  const open = id => !$(id).classList.contains('hidden');
  for (const id of ['settings', 'how', 'setup', 'mp']) if (open(id)) { show(id, false); return true; }
  if (open('lobby')) { net.send({ t: 'leave' }); show('lobby', false); show('mp', true); return true; }
  if (open('result')) { toMenu(); return true; }
  if (open('pause')) { resume(); return true; }
  if (mode !== 'menu') { pauseGame(); return true; }
  return false;
};
// app sent to the background (home button, phone call): pause the game and silence it
window.__androidPause = () => { if (mode !== 'menu') pauseGame(); try { sfx.ctx?.suspend(); } catch { /* ignore */ } };
window.__androidResume = () => { try { sfx.ctx?.resume(); } catch { /* ignore */ } };

input.onLockChange = locked => { if (!locked && mode !== 'menu' && !isTouch) pauseGame(); };
canvas.addEventListener('click', () => { if (mode !== 'menu' && !paused && !input.locked && !isTouch && $('result').classList.contains('hidden')) input.lock(); });

$('setSens').oninput = e => (input.settings.sensitivity = +e.target.value);
$('setInvert').onchange = e => (input.settings.invertY = e.target.checked);
// Graphics quality presets (saved per browser). "Auto" steps down if the frame rate stays low.
const QUALITY = {
  low:    { pr: 1,   shadows: false, map: 1024, motes: false },
  medium: { pr: 1.5, shadows: true,  map: 1024, motes: true },
  high:   { pr: 2,   shadows: true,  map: 2048, motes: true },
};
let quality = QUALITY[store.get('cvm-quality')] ? store.get('cvm-quality') : (isTouch ? 'medium' : 'high');
let autoQuality = store.get('cvm-autoq') !== '0';
function applyQuality(name) {
  quality = name;
  const q = QUALITY[name], sun = lights.sun;
  renderer.setPixelRatio(Math.min(devicePixelRatio, q.pr));
  renderer.setSize(innerWidth, innerHeight);
  const shadowChanged = sun.castShadow !== q.shadows;
  sun.castShadow = q.shadows; renderer.shadowMap.enabled = q.shadows;
  if (sun.shadow.mapSize.x !== q.map) { sun.shadow.mapSize.set(q.map, q.map); sun.shadow.map?.dispose(); sun.shadow.map = null; }
  if (shadowChanged) scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => (m.needsUpdate = true)); });
  motes.visible = q.motes;
  document.querySelectorAll('#setQuality button').forEach(b => b.classList.toggle('on', b.dataset.v === name));
}
$('setQuality').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  applyQuality(b.dataset.v); store.set('cvm-quality', b.dataset.v);
});
$('setAutoQ').checked = autoQuality;
$('setAutoQ').onchange = e => { autoQuality = e.target.checked; store.set('cvm-autoq', autoQuality ? '1' : '0'); };
const vols = { sfx: +(store.get('cvm-sfx') ?? 0.6), music: +(store.get('cvm-music') ?? 0.35) };
$('setSfx').value = vols.sfx; $('setMusic').value = vols.music;
sfx.setVolumes(vols.sfx, vols.music);
$('setSfx').oninput = e => { vols.sfx = +e.target.value; sfx.setVolumes(vols.sfx, vols.music); store.set('cvm-sfx', vols.sfx); sfx.play('pickup'); };
$('setMusic').oninput = e => { vols.music = +e.target.value; sfx.setVolumes(vols.sfx, vols.music); store.set('cvm-music', vols.music); };
applyQuality(quality);
uiReady = true;

// auto quality: measure real frame rate while playing; step down once per 6 s window if it stays below 38 fps
let perfT = 0, perfFrames = 0, lastNow = performance.now();
function autoQualityTick(now) {
  const real = (now - lastNow) / 1000; lastNow = now;
  if (!autoQuality || mode === 'menu' || paused || navigator.webdriver || quality === 'low') { perfT = perfFrames = 0; return; }
  perfT += real; perfFrames++;
  if (perfT < 6) return;
  const fps = perfFrames / perfT; perfT = perfFrames = 0;
  if (fps < 38) {
    const next = quality === 'high' ? 'medium' : 'low';
    applyQuality(next);
    alertToast(`Graphics set to ${next} for smoother play (${Math.round(fps)} fps). Change it in Settings.`);
  }
}
$('setFps').onchange = e => show('fps', e.target.checked);

/** Words for the collectibles on this map: "cheese" in the House, "food" in the College Canteen. */
function applyFoodWords() {
  document.body.dataset.map = MAP.id;
  mhud.setFood?.(MAP.food);
  $('btnPlay').textContent = MAP.id === 'house' ? 'Explore the House' : 'Explore the Canteen';
  document.querySelectorAll('.seg[data-key="map"] button').forEach(b => b.classList.toggle('on', b.dataset.v === MAP.id));
}

function alertToast(msg) {
  const t = document.createElement('div');
  t.textContent = msg;
  Object.assign(t.style, { position: 'fixed', left: '50%', bottom: '12%', transform: 'translateX(-50%)', background: '#fff6e0', border: '3px solid #5a3a1a', borderRadius: '14px', padding: '10px 18px', fontWeight: 'bold', zIndex: 40, boxShadow: '0 4px 0 #5a3a1a' });
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}

if (isTouch) input.enableTouch($('hud'));

// ───────────── Loop ─────────────
const timer = new THREE.Timer();
timer.connect?.(document);
let menuT = 0, fpsAcc = 0, fpsFrames = 0;

function tick(dt) {
  // the cat looks around alertly ("search") when it stands still during a live match
  cat.alertMode = (mode === 'match' || mode === 'online') && match?.state === 'playing';
  if (mode === 'online' && match) {
    if (!paused && input.pressed('KeyM')) $('minimapWrap').classList.toggle('hidden');
    stepOnline(dt);
    hud.update({ x: player.body.pos.x, y: player.body.pos.y, z: player.body.pos.z, facing: player.facing }, minimapOthers(), minimapExtras());
  } else if (mode !== 'menu' && !paused) {
    if (input.pressed('KeyM')) $('minimapWrap').classList.toggle('hidden');
    if (mode === 'explore') {
      if (input.pressed('KeyC')) takeControl(role === 'mouse' ? 'cat' : 'mouse');
      if (input.pressed('KeyV')) player.character.play('victory', 1.4);
      if (input.pressed('KeyE')) player.character.play(role === 'mouse' ? 'pickup' : 'catch', 0.6);
      player.update(dt);
      ambience(dt, [player]);
      for (const m of mice) if (m !== player.character) m.update(dt, { speed01: 0, grounded: true, vy: 0 });
      if (cat !== player.character) cat.update(dt, { speed01: 0, grounded: true, vy: 0 });
      hud.update({ x: player.body.pos.x, y: player.body.pos.y, z: player.body.pos.z, facing: player.facing },
        role === 'mouse' ? [{ x: cat.root.position.x, z: cat.root.position.z, color: '#e8873a', big: true }] : []);
    } else if (mode === 'match' && match) {
      stepMatch(dt);
      hud.update({ x: player.body.pos.x, y: player.body.pos.y, z: player.body.pos.z, facing: player.facing }, minimapOthers(), minimapExtras());
    }
  } else if (mode === 'menu') {
    menuT += dt * 0.06;
    camera.position.set(Math.sin(menuT) * 66, 50, Math.cos(menuT) * 66);
    camera.lookAt(0, 0, 0);
    for (const m of mice) m.update(dt, { speed01: 0, grounded: true, vy: 0 });
    cat.update(dt, { speed01: 0, grounded: true, vy: 0 });
  }

  const t = timer.getElapsed();
  // gentle float: slow turn, soft bob, breathing glow; the contact shadow shrinks as the wedge rises
  for (const s of world.spotMeshes) {
    const u = s.userData, ph = t * 2.2 + s.position.x * 0.7, bob = Math.sin(ph);
    u.cheese.rotation.y = t * 0.9 + s.position.z;
    u.cheese.position.y = 0.66 + bob * 0.08;
    if (u.cheese.userData.glow) u.cheese.userData.glow.material.opacity = 0.62 + Math.sin(t * 3) * 0.12;
    if (u.blob) { u.blob.visible = u.cheese.visible; u.blob.scale.setScalar(1.15 - bob * 0.12); }
    u.ring.material.opacity = 0.35 + Math.sin(t * 3) * 0.2;
  }
  for (const m of droppedMeshes.values()) {
    const fl = m.userData.flight;
    if (fl) {                                   // thrown by a mouse: follow the simulated arc, spin, bounce, maybe roll
      if (fl.delay > 0) { fl.delay -= dt; continue; }
      m.visible = true;
      fl.t += dt;
      if (fl.t < fl.dur) {
        const f = (fl.t / fl.dur) * (fl.pts.length - 1), i = Math.floor(f), u = f - i, A = fl.pts[i], B = fl.pts[Math.min(i + 1, fl.pts.length - 1)];
        m.position.set(A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u + 0.25, A[2] + (B[2] - A[2]) * u);
        m.rotation.set(fl.t * 11, fl.t * 7, fl.t * 3);
        continue;
      }
      if (!fl.landed) {
        fl.landed = true; fl.rollT = 0; fl.rollFrom = m.position.clone();
        particles.burst(m.position.x, m.position.y - 0.3, m.position.z, ['#ffd24a', '#fff2a8'], 12, 2, 2.5);
        if (nearMe(m.position, 14)) sfx.play('land');
      }
      fl.rollT += dt;                             // a short roll to its resting spot (the server's landing point)
      const k = Math.min(1, fl.rollT / (fl.moved ? 0.45 : 0.15)), e = 1 - (1 - k) ** 2;
      m.position.set(fl.rollFrom.x + (fl.end.x - fl.rollFrom.x) * e, fl.rollFrom.y + (fl.end.y - fl.rollFrom.y) * e, fl.rollFrom.z + (fl.end.z - fl.rollFrom.z) * e);
      m.rotation.x *= 0.8; m.rotation.z *= 0.8;
      if (k >= 1) { m.userData.flight = null; m.rotation.set(0, 0, 0); m.userData.bounce = 0.5; }
      continue;
    }
    const an = m.userData.anim;
    if (an) {                                   // thrown cheese: arc + tumble, then a little bounce on landing
      an.t += dt;
      const k = Math.min(1, an.t / an.dur);
      m.position.set(an.fx + (an.tx - an.fx) * k, an.fy + (an.ty - an.fy) * k + Math.sin(k * Math.PI) * 2.0, an.fz + (an.tz - an.fz) * k);
      m.rotation.set(k * 9, k * 6, 0);
      if (k >= 1) { m.userData.anim = null; m.rotation.set(0, 0, 0); particles.burst(an.tx, an.ty - 0.3, an.tz, ['#ffd24a', '#fff2a8'], 12, 2, 2.5); m.userData.bounce = 0.5; }
      continue;
    }
    const bounce = m.userData.bounce > 0 ? (m.userData.bounce = Math.max(0, m.userData.bounce - dt)) : 0;
    m.rotation.y = t * 1.6;
    m.position.y = m.userData.baseY + Math.sin(t * 2.6) * 0.06 + Math.abs(Math.sin(bounce * 12)) * bounce * 0.8;
  }
  world.animate?.(dt, camera);
  particles.update(dt);
  updateMotes(t, dt);
  input.endFrame();
}

let lastFrameAt = 0;
function frame(now) {
  requestAnimationFrame(frame);
  // phones with 90/120 Hz screens: draw at most ~60 frames a second — the same smoothness for the game,
  // but much less heat and battery drain
  if (isTouch && now - lastFrameAt < 15.5) return;
  lastFrameAt = now;
  autoQualityTick(now);
  timer.update(now);
  const dt = Math.min(timer.getDelta(), 1 / 30);
  tick(dt);
  renderer.render(scene, camera);
  fpsAcc += dt; fpsFrames++;
  if (fpsAcc > 0.5) { $('fps').textContent = Math.round(fpsFrames / fpsAcc) + ' fps'; fpsAcc = 0; fpsFrames = 0; }
}

function fitCamera() {
  camera.aspect = innerWidth / innerHeight;
  // tall (portrait) screens see far less sideways at the same vertical FOV, so widen it
  camera.fov = camera.aspect < 1 ? 78 : CONFIG.camera.fov;
  camera.updateProjectionMatrix();
}
fitCamera();
addEventListener('resize', () => {
  fitCamera();
  renderer.setSize(innerWidth, innerHeight);
});

// Debug / test handle: lets automated tests fast-forward the simulation without rendering
window.__game = {
  scene, camera, renderer, world, get mergeStats() { return mergeStats; }, get CHEESE_SPOTS() { return MAP.spots; }, player, mice, cat,
  get navMouse() { return navMouse; }, get navCat() { return navCat; }, input, get JAIL() { return MAP.jail; }, MouseBot, CatBot,
  roomAt: (x, z, y) => MAP.roomAt(x, z, y), throwFx, droppedMeshes, reachableTops, useMap, get MAP() { return MAP; }, MAPS,
  startExplore, startMatch, takeControl, toMenu, pauseGame,
  get match() { return match; }, get bots() { return bots; }, get me() { return me; }, get mode() { return mode; },
  net, get roomInfo() { return roomInfo; }, get myId() { return myId; },
  sim(seconds, dt = 1 / 30) { const n = Math.round(seconds / dt); for (let i = 0; i < n; i++) tick(dt); },
};

$('loading').remove();
// the map this device played last (the House on a first start)
useMap(mapChoice); applyFoodWords(); syncMapButtons();
// the site's shared Games menu (switch to APEX GP / GUST CREW): only on the main menu screen
mountGamesMenu({ current: 'catmouse', isAllowed: () => mode === 'menu' && !$('menu').classList.contains('hidden') });
requestAnimationFrame(frame);

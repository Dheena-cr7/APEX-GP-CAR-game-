// Map registry: which levels exist, and how to build one in the browser.
// Each built map ("entry") keeps its own 3D group, lights, level data (colliders…) and bot navigation,
// so switching maps is instant after the first time and nothing is shared between them.
import { CONFIG } from '../config.js';
import { MAPS, MAP_IDS } from './registry.js';
import { buildHouse, buildLighting } from '../world/house.js';
import { cheeseSpots } from '../world/rooms.js';
import { mergeStatic } from '../world/optimize.js';
import { NavGrid } from '../game/nav.js';
import { buildCanteen, buildCanteenLighting } from './canteen/build.js';
import { buildCanteenNav } from './canteen/nav.js';
import { drawCanteenMinimap, drawCanteenMinimapLive } from './canteen/minimap.js';

export { MAPS, MAP_IDS };
const HOUSE_MAP = MAPS.house, CANTEEN_MAP = MAPS.canteen;
// browser-only extras for the canteen (the shared map data stays free of DOM code)
CANTEEN_MAP.drawMinimap = drawCanteenMinimap;
CANTEEN_MAP.drawMinimapLive = drawCanteenMinimapLive;

/** Builds one map into the scene. Returns { map, world, root, lights, lightsObj, env, navMouse, navCat, mergeStats }. */
export function buildMapEntry(id, { scene, renderer, isTouch }) {
  const shadowSize = isTouch ? 1024 : CONFIG.graphics.shadowMapSize;
  const before = new Set(scene.children);
  const bg0 = scene.background, fog0 = scene.fog;
  const lightsObj = id === 'canteen'
    ? buildCanteenLighting(scene, renderer, CONFIG.graphics.shadows, shadowSize)
    : buildLighting(scene, renderer, CONFIG.graphics.shadows, shadowSize);
  const lights = scene.children.filter(o => !before.has(o));
  const env = { background: scene.background, fog: scene.fog };
  scene.background = bg0; scene.fog = fog0;

  if (id === 'canteen') {
    const world = buildCanteen(scene);
    const root = scene.getObjectByName('canteen');
    const mergeStats = mergeStatic(root, world.keepSeparate);
    const { navMouse, navCat } = buildCanteenNav(world);
    return { map: CANTEEN_MAP, world, root, lights, lightsObj, env, navMouse, navCat, mergeStats };
  }
  // the House: built exactly as before
  const world = buildHouse(scene);
  const root = scene.getObjectByName('house');
  const mergeStats = mergeStatic(root, [...cheeseSpots, ...world.deliveryCounters.map(c => c.pile), world.jailRing, ...world.cameraBlockers]);
  world.spotMeshes = cheeseSpots;
  const navMouse = new NavGrid(world.colliders, { radius: CONFIG.mouse.radius + 0.03, height: CONFIG.mouse.height, passableMaxY: 0.7 });
  const navCat = new NavGrid(world.colliders, { radius: 0.8, height: CONFIG.cat.height, passableMaxY: CONFIG.cat.stepHeight + 0.02 });
  return { map: HOUSE_MAP, world, root, lights, lightsObj, env, navMouse, navCat, mergeStats };
}

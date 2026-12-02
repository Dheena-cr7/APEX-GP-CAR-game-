// The list of maps as pure data (no Three.js) — shared by the server, match rules and the browser.
import { HOUSE_MAP } from './house.js';
import { CANTEEN_MAP } from './canteen/layout.js';

export const MAPS = { house: HOUSE_MAP, canteen: CANTEEN_MAP };
export const MAP_IDS = Object.keys(MAPS);

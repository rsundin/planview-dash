// Where the sun is: from Home Assistant's sun entity, or worked out from a time and a
// place when the day is replayed (Home Assistant does not record the sun's height).

import { num } from './util.js';

const RAD = Math.PI / 180;

// { elevation, azimuth } in degrees, azimuth clockwise from north. The short formula,
// good to about half a degree, which is plenty for light on a picture.
export function sunPosition(ms, [lat, lon]) {
  const d = ms / 86400000 + 2440587.5 - 2451545;
  const g = (357.529 + 0.98560028 * d) * RAD;
  const l = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 0.00000036 * d) * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l));
  const dec = Math.asin(Math.sin(e) * Math.sin(l));
  const hour = (280.46062 + 360.98564737 * d + lon) * RAD - ra;
  const p = lat * RAD;
  const elevation = Math.asin(Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(hour));
  const azimuth = Math.atan2(-Math.sin(hour), Math.tan(dec) * Math.cos(p) - Math.sin(p) * Math.cos(hour));
  return { elevation: elevation / RAD, azimuth: ((azimuth / RAD) % 360 + 360) % 360 };
}

// The sun as Home Assistant has it now, or null without a height and a direction.
export function sunNow(store) {
  const a = store.get('sun.sun')?.attributes;
  const elevation = num(a?.elevation), azimuth = num(a?.azimuth);
  return elevation == null || azimuth == null ? null : { elevation, azimuth };
}

// How much direct sun the weather lets through, 0 to 1.
const CLEAR = { sunny: 1, windy: 0.8, partlycloudy: 0.6, 'windy-variant': 0.5, cloudy: 0.12, exceptional: 0.5 };
export const sunshine = (state) => (state == null ? 1 : CLEAR[state] ?? 0);

/**
 * The patch of sunlight a window throws on the floor, as a polygon, or null when the sun
 * is down or on the other side of the wall.
 *   line   the window in the wall, [[x, y], [x, y]] in plan units
 *   north  degrees clockwise from the picture's top to north
 *   reach  how far in a sun at 45° shines, in plan units
 *   isIn   (point) => is it inside the room
 */
export function sunPatch({ line: [a, b], sun, north = 0, reach, isIn }) {
  if (!sun || sun.elevation <= 1) return null;
  const angle = (sun.azimuth + north) * RAD;
  const dir = [-Math.sin(angle), Math.cos(angle)]; // away from the sun, y downwards
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  // Nearly along the wall nothing comes in.
  if (Math.abs(((b[0] - a[0]) * dir[1] - (b[1] - a[1]) * dir[0]) / len) < 0.12) return null;
  const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  if (![0.08, 0.2].some((k) => isIn([mid[0] + dir[0] * reach * k, mid[1] + dir[1] * reach * k]))) return null;
  const far = reach * Math.min(2, 1 / Math.tan(sun.elevation * RAD));
  return [a, b, [b[0] + dir[0] * far, b[1] + dir[1] * far], [a[0] + dir[0] * far, a[1] + dir[1] * far]];
}

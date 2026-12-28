// Warm and cold as colours: a room's temperature against what it should be, on a scale
// from blue over nothing at all to orange and red. Shared by the floor plan, the buildings
// on the overview and the legend.

import { roomTemp, climate, fahrenheit } from './entities.js';

// How far from right a full blue or red is, in degrees.
export const heatSpan = (site) => (fahrenheit(site) ? 4 : 2);

// -1 (cold) to 1 (hot), 0 where it should be, null without a temperature. Against the
// thermostat's target, or for a room without one against the comfortable range, whose
// ends are half way out.
export function heatScore(store, room, site) {
  const v = roomTemp(store, room);
  if (v == null) return null;
  const f = fahrenheit(site);
  const span = heatSpan(site);
  const c = room.climate ? climate(store, room.climate, f) : null;
  let score;
  if (c?.target != null && c.mode !== 'off' && !c.dead) score = (v - c.target) / span;
  else {
    const lo = site.comfort?.low ?? (f ? 66 : 19), hi = site.comfort?.high ?? (f ? 73 : 23);
    score = (v - (lo + hi) / 2) / Math.max(hi - lo, 0.1);
  }
  return Math.max(-1, Math.min(1, score));
}

const COLD = [[150, 205, 255], [70, 140, 255]];
const WARM = [[255, 196, 120], [255, 82, 48]];

// The colour of a score as CSS, see-through where all is well.
export function heatColour(score, strength = 0.34) {
  if (score == null) return 'transparent';
  const k = Math.min(1, Math.abs(score));
  const [a, b] = score < 0 ? COLD : WARM;
  const rgb = a.map((v, i) => Math.round(v + (b[i] - v) * k));
  return `rgba(${rgb.join(', ')}, ${(strength * k ** 0.75).toFixed(3)})`;
}

// Photographic light: the setup guide can take a third overview picture, the evening one
// with every lamp on. It lies over the evening picture and shows through where a lamp or a
// window is lit, so the light on the walls and the ground is the picture's own.
//
// One picture and one mask for all of it: each lamp and window is a soft white shape in
// the mask, as strong as the light is.

import { sv, pts, stripOf } from '../util.js';

export function createPhotoLight({ site, ov, k }) {
  const [W, H] = ov.size;
  // Without the evening picture there is nothing the lit one matches. Light mode keeps the
  // drawn light, which costs less than a mask.
  if (!ov.lit_image || !ov.night_image || document.body.classList.contains('is-lite')) return null;
  const mask = sv('mask', { id: `${k}-photomask`, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: W, height: H });
  const image = sv('image', { width: W, height: H, class: 'ov-img-lit' });
  const g = sv('g', { class: 'ov-photo', mask: `url(#${k}-photomask)` }, image);
  const defs = sv('defs', {}, mask,
    sv('radialGradient', { id: `${k}-photo` },
      sv('stop', { offset: '0', 'stop-color': '#fff' }), sv('stop', { offset: '0.45', 'stop-color': '#fff', 'stop-opacity': '0.85' }), sv('stop', { offset: '1', 'stop-color': '#fff', 'stop-opacity': '0' })),
    sv('filter', { id: `${k}-photosoft`, x: '-60%', y: '-60%', width: '220%', height: '220%' }, sv('feGaussianBlur', { stdDeviation: String(Math.max(W, H) / 200) })));
  // Fetched after the pictures the overview needs first (site.js).
  const ready = site.asset(ov.lit_image);
  if (ready) image.setAttribute('href', ready);
  else site.pictures([ov.lit_image]).then(() => { const src = site.asset(ov.lit_image); if (src) image.setAttribute('href', src); else g.remove(); });

  const shape = (nodes) => {
    const s = sv('g', { class: 'ov-photo-shape', style: { opacity: '0' } }, nodes);
    mask.append(s);
    return (level) => { s.style.opacity = level.toFixed(3); };
  };
  const spill = Math.max(W, H) / 90;
  return {
    g: sv('g', {}, defs, g),
    window: (w) => shape(sv('polygon', { points: pts(w.area), fill: '#fff', stroke: '#fff', 'stroke-width': spill, 'stroke-linejoin': 'round', filter: `url(#${k}-photosoft)` })),
    lamps: (lamps) => shape(lamps.map((l) => {
      const strip = stripOf(l);
      const s = l.size ?? 30;
      if (strip) {
        const line = strip.kind === 'line';
        return sv(line ? 'polyline' : 'polygon', { points: pts(strip.points), fill: line ? 'none' : '#fff', stroke: '#fff', 'stroke-width': spill * 2.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', filter: `url(#${k}-photosoft)` });
      }
      const [x, y] = l.at;
      const [rx, ry, dy] = l.type === 'wall' ? [2.6, 3.4, 0.9] : l.type === 'ground' ? [2.8, 1.7, 0] : [2.6, 2.6, 0];
      return sv('ellipse', { cx: x, cy: y + s * dy, rx: s * rx, ry: s * ry, fill: `url(#${k}-photo)` });
    })),
  };
}

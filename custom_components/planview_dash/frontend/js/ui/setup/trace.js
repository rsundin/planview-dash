// Reading a picture in the browser, for the setup guide: finding a room's walls from one
// tap on a floor plan, the nearest wall to snap to, and the lit windows and lamps in the
// picture with every lamp on. Plain pixels from a canvas; nothing leaves the browser.
//
// The functions below loadPixels() take { data, w, h } (RGBA, as getImageData gives it)
// and return shapes in the same pixels, so they can be tested without a page.

import { clamp } from '../../util.js';

// A picture as pixels, at most `max` wide or high. `scale` turns them back into the
// picture's own pixels (or into `size`, for a picture shown at another size).
export async function loadPixels(src, { max = 640, size = null } = {}) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const c = canvas.getContext('2d', { willReadFrequently: true });
  c.fillStyle = '#fff'; // a drawing with a see-through background is read as on paper
  c.fillRect(0, 0, w, h);
  c.drawImage(img, 0, 0, w, h);
  return { data: c.getImageData(0, 0, w, h).data, w, h, scale: [(size?.[0] ?? img.naturalWidth) / w, (size?.[1] ?? img.naturalHeight) / h] };
}

export function luminance({ data, w, h }) {
  const out = new Uint8ClampedArray(w * h);
  for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = data[j] * 0.299 + data[j + 1] * 0.587 + data[j + 2] * 0.114;
  return out;
}

// Grows the set pixels of a mask by r pixels in every direction (a square, in two passes).
function grow(mask, w, h, r) {
  if (r < 1) return mask;
  const pass = (src, outer, inner, at) => {
    const out = new Uint8Array(w * h);
    for (let o = 0; o < outer; o++) {
      let last = -Infinity;
      for (let i = 0; i < inner; i++) { if (src[at(o, i)]) last = i; if (i - last <= r) out[at(o, i)] = 1; }
      last = Infinity;
      for (let i = inner - 1; i >= 0; i--) { if (src[at(o, i)]) last = i; if (last - i <= r) out[at(o, i)] = 1; }
    }
    return out;
  };
  return pass(pass(mask, h, w, (y, x) => y * w + x), w, h, (x, y) => y * w + x);
}

// Everything reachable from a start pixel without crossing a blocked one.
function flood(blocked, w, h, start) {
  const seen = new Uint8Array(w * h);
  const stack = [start];
  seen[start] = 1;
  const box = { x0: w, y0: h, x1: 0, y1: 0, n: 0 };
  while (stack.length) {
    const i = stack.pop(), x = i % w, y = (i - x) / w;
    box.n++;
    if (x < box.x0) box.x0 = x; if (x > box.x1) box.x1 = x;
    if (y < box.y0) box.y0 = y; if (y > box.y1) box.y1 = y;
    if (x > 0 && !blocked[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; stack.push(i - 1); }
    if (x < w - 1 && !blocked[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; stack.push(i + 1); }
    if (y > 0 && !blocked[i - w] && !seen[i - w]) { seen[i - w] = 1; stack.push(i - w); }
    if (y < h - 1 && !blocked[i + w] && !seen[i + w]) { seen[i + w] = 1; stack.push(i + w); }
  }
  return { seen, ...box };
}

// Takes specks out of a mask: letters, measures and small furniture are not walls.
function dropSmall(mask, w, h, size) {
  const seen = new Uint8Array(w * h);
  const stack = [];
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || seen[s]) continue;
    const part = [s];
    let x0 = w, x1 = 0, y0 = h, y1 = 0;
    seen[s] = 1; stack.push(s);
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i - x) / w;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      const near = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w];
      for (const j of near) if (j >= 0 && j < mask.length && mask[j] && !seen[j]) { seen[j] = 1; stack.push(j); part.push(j); }
    }
    if (Math.max(x1 - x0, y1 - y0) < size) for (const i of part) mask[i] = 0;
  }
  return mask;
}

// The outline of a filled region, along the edges of its pixels, clockwise. The longest
// loop is the outside; holes (furniture, text) are left out.
function contour(mask, w, h) {
  const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x];
  const next = new Map();
  const add = (x1, y1, x2, y2) => { const k = y1 * (w + 1) + x1; if (!next.has(k)) next.set(k, []); next.get(k).push([x2, y2]); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!on(x, y)) continue;
    if (!on(x, y - 1)) add(x, y, x + 1, y);
    if (!on(x + 1, y)) add(x + 1, y, x + 1, y + 1);
    if (!on(x, y + 1)) add(x + 1, y + 1, x, y + 1);
    if (!on(x - 1, y)) add(x, y + 1, x, y);
  }
  let best = [];
  while (next.size) {
    const first = next.keys().next().value;
    const loop = [];
    let k = first;
    while (next.has(k)) {
      const list = next.get(k);
      const [x, y] = list.pop();
      if (!list.length) next.delete(k);
      loop.push([x, y]);
      k = y * (w + 1) + x;
    }
    if (loop.length > best.length) best = loop;
  }
  return best;
}

// Fewer points: Douglas-Peucker on a closed loop.
function simplify(loop, eps) {
  if (loop.length < 4) return loop;
  const far = (from, list) => list.reduce((b, p, i) => { const d = Math.hypot(p[0] - from[0], p[1] - from[1]); return d > b[0] ? [d, i] : b; }, [-1, 0])[1];
  const a = far(loop[0], loop);
  const turned = [...loop.slice(a), ...loop.slice(0, a)];
  const b = far(turned[0], turned);
  const line = (list) => {
    if (list.length < 3) return list;
    const [x1, y1] = list[0], [x2, y2] = list[list.length - 1];
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    let worst = 0, at = 0;
    for (let i = 1; i < list.length - 1; i++) {
      const d = Math.abs((x2 - x1) * (y1 - list[i][1]) - (x1 - list[i][0]) * (y2 - y1)) / len;
      if (d > worst) { worst = d; at = i; }
    }
    return worst <= eps ? [list[0], list[list.length - 1]] : [...line(list.slice(0, at + 1)).slice(0, -1), ...line(list.slice(at))];
  };
  return [...line(turned.slice(0, b + 1)).slice(0, -1), ...line([...turned.slice(b), turned[0]]).slice(0, -1)];
}

// Walls are nearly always straight up or across: edges close to that are made so, and
// short steps between two such edges (a radiator, a door frame) are taken away.
function squareUp(poly, step) {
  let p = poly.map(([x, y]) => [x, y]);
  const axis = (a, b) => { const dx = Math.abs(a[0] - b[0]), dy = Math.abs(a[1] - b[1]); return dy <= dx * 0.2 ? 'h' : dx <= dy * 0.2 ? 'v' : null; };
  for (let round = 0; round < 12; round++) {
    const n = p.length;
    if (n <= 4) break;
    let cut = null;
    for (let i = 0; i < n; i++) {
      const a = p[i], b = p[(i + 1) % n];
      const len = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (len <= step && (!cut || len < cut.len)) cut = { i, len };
    }
    if (!cut) break;
    // The short edge a-b goes: its neighbours meet on the longer one's line.
    const a0 = p[(cut.i + n - 1) % n], a = p[cut.i], b = p[(cut.i + 1) % n], b1 = p[(cut.i + 2) % n];
    const before = axis(a0, a), after = axis(b, b1);
    const la = Math.hypot(a[0] - a0[0], a[1] - a0[1]), lb = Math.hypot(b[0] - b1[0], b[1] - b1[1]);
    let q;
    if (before && after && before !== after) q = before === 'h' ? [b[0], a[1]] : [a[0], b[1]];
    else q = la >= lb ? a : b;
    if (before && before === after) { // a jog in one wall: the longer side decides where it is
      if (before === 'h') { const y = la >= lb ? a[1] : b[1]; a0[1] = y; b1[1] = y; } else { const x = la >= lb ? a[0] : b[0]; a0[0] = x; b1[0] = x; }
      p = p.filter((_, i) => i !== cut.i && i !== (cut.i + 1) % n);
    } else p = p.map((v, i) => (i === cut.i ? q : v)).filter((_, i) => i !== (cut.i + 1) % n);
  }
  const n = p.length;
  for (let i = 0; i < n; i++) {
    const a = p[i], b = p[(i + 1) % n], k = axis(a, b);
    if (k === 'h') a[1] = b[1] = (a[1] + b[1]) / 2;
    if (k === 'v') a[0] = b[0] = (a[0] + b[0]) / 2;
  }
  // Corners left in the middle of a straight wall say nothing.
  return p.filter((b, i) => {
    const a = p[(i + n - 1) % n], c = p[(i + 1) % n];
    return Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) > step;
  });
}

const areaOf = (poly) => Math.abs(poly.reduce((s, [x, y], i) => { const [x2, y2] = poly[(i + 1) % poly.length]; return s + x * y2 - x2 * y; }, 0) / 2);

/**
 * The room around a point on a floor plan, as a polygon in the pixels given, or null when
 * no walls close around it (an open plan, or walls the same colour as the floor).
 *
 * Walls are looked for as dark lines first (drawings), then as light ones (renders with
 * white walls). Doorways are closed by growing the walls until the room no longer runs
 * out through them, and the room is then grown back to the wall.
 */
export function traceRoom(pixels, [px, py]) {
  const { w, h } = pixels;
  const x = clamp(Math.round(px), 0, w - 1), y = clamp(Math.round(py), 0, h - 1);
  const lum = luminance(pixels);
  const at = y * w + x;
  const side = Math.max(w, h);
  let best = null;
  const tries = [['dark', 90], ['dark', 130], ['dark', 60], ['dark', 170], ['light', 232], ['light', 222], ['light', 242]];
  for (const [kind, level] of tries) {
    const wall = new Uint8Array(w * h);
    for (let i = 0; i < wall.length; i++) wall[i] = kind === 'dark' ? lum[i] < level : lum[i] > level;
    if (kind === 'dark') dropSmall(wall, w, h, side * 0.05);
    for (const gap of [0, 0.006, 0.012, 0.02, 0.03, 0.04]) {
      const r = Math.round(gap * side);
      if (gap && !r) continue;
      const shut = grow(wall, w, h, r);
      // A tap on text or furniture starts from the nearest free pixel.
      const start = shut[at] ? nearFree(shut, w, h, x, y, Math.round(side * 0.03)) : at;
      if (start < 0) continue;
      const f = flood(shut, w, h, start);
      if (f.x0 <= r + 1 || f.y0 <= r + 1 || f.x1 >= w - 2 - r || f.y1 >= h - 2 - r) continue; // ran out of the house
      const share = f.n / (w * h);
      if (share < 0.003 || share > 0.5) continue;
      // Back out to the wall it was kept from, and over what stands against it.
      const poly = squareUp(simplify(contour(grow(f.seen, w, h, r), w, h), Math.max(1.5, side * 0.008)), side * 0.03);
      if (poly.length < 3) continue;
      const box = (f.x1 - f.x0 + 1 + 2 * r) * (f.y1 - f.y0 + 1 + 2 * r);
      // A room fills its box and has few corners; one that ran on into the next does not.
      const score = Math.min(1, areaOf(poly) / box) - Math.max(0, poly.length - 4) * 0.035 - gap * 2 + (kind === 'dark' ? 0.05 : 0);
      if (!best || score > best.score) best = { score, poly };
    }
    if (best && best.score > 0.93) break;
  }
  return best && best.score > 0.62 ? best.poly.map(([a, b]) => [Math.round(a), Math.round(b)]) : null;
}

function nearFree(mask, w, h, x, y, r) {
  let best = -1, dist = Infinity;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const x2 = x + dx, y2 = y + dy, d = dx * dx + dy * dy;
    if (x2 < 0 || y2 < 0 || x2 >= w || y2 >= h || d >= dist || mask[y2 * w + x2]) continue;
    dist = d; best = y2 * w + x2;
  }
  return best;
}

/**
 * The strongest straight edge near a point, up-and-down (axis 'x', gives an x) or across
 * (axis 'y', gives a y), within r pixels: where a dragged room corner snaps to a wall.
 * null when nothing there stands out. `lum` is luminance(pixels).
 */
export function wallNear(lum, w, h, axis, [px, py], r) {
  const along = axis === 'x' ? [Math.round(py), h] : [Math.round(px), w];
  const across = axis === 'x' ? [Math.round(px), w] : [Math.round(py), h];
  const read = (c, a) => (axis === 'x' ? lum[a * w + c] : lum[c * w + a]);
  const reach = Math.max(6, Math.round(Math.max(w, h) * 0.04));
  const a0 = clamp(along[0] - reach, 0, along[1] - 1), a1 = clamp(along[0] + reach, 0, along[1] - 1);
  let best = null, top = 0;
  for (let c = Math.max(1, across[0] - r); c <= Math.min(across[1] - 2, across[0] + r); c++) {
    let sum = 0;
    for (let a = a0; a <= a1; a++) sum += Math.min(90, Math.abs(read(c + 1, a) - read(c - 1, a)));
    const mean = sum / (a1 - a0 + 1) - Math.abs(c - across[0]) * 0.4;
    if (mean > top) { top = mean; best = c; }
  }
  return top > 22 ? best : null;
}

/**
 * Lit windows and lamps: what is bright in the picture with every lamp on and was not in
 * the one with them off (same size). Returns [{ kind: 'window', area } | { kind: 'lamp',
 * at, size }], the largest first.
 */
export function findLights(lit, off, { most = 40 } = {}) {
  const { w, h } = lit;
  if (off.w !== w || off.h !== h) return [];
  const a = luminance(lit), b = luminance(off);
  const n = w * h, side = Math.max(w, h);
  // How much brighter counts: well above what an image model changes everywhere.
  const hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) hist[Math.max(0, a[i] - b[i])]++;
  let seen = 0, high = 255;
  for (; high > 0 && seen < n * 0.01; high--) seen += hist[high];
  const limit = Math.max(45, high * 0.8);
  const hot = new Uint8Array(n);
  for (let i = 0; i < n; i++) hot[i] = a[i] - b[i] >= limit && a[i] > 120 ? 1 : 0;
  // A window crossed by its glazing bars is still one window.
  const blocked = grow(hot, w, h, 1).map((v) => (v ? 0 : 1));
  const done = new Uint8Array(n);
  const found = [];
  for (let i = 0; i < n; i++) {
    if (!hot[i] || done[i]) continue;
    const f = flood(blocked, w, h, i);
    const pixels = [];
    for (let y = f.y0; y <= f.y1; y++) for (let x = f.x0; x <= f.x1; x++) if (f.seen[y * w + x]) { done[y * w + x] = 1; if (hot[y * w + x]) pixels.push([x, y]); }
    f.n = pixels.length;
    if (f.n < Math.max(6, n * 0.00002) || f.n > n * 0.05) continue;
    const quad = corners(pixels);
    const fill = f.n / (areaOf(quad) || 1);
    const bw = f.x1 - f.x0 + 1, bh = f.y1 - f.y0 + 1;
    const cx = pixels.reduce((s, p) => s + p[0], 0) / f.n, cy = pixels.reduce((s, p) => s + p[1], 0) / f.n;
    // A window has four corners it fills; a lamp is a small round spot, which spills far
    // outside the four corners drawn in it.
    const small = Math.max(bw, bh) < side * 0.012;
    if (!small && fill > 0.75 && fill < 1.22) found.push({ kind: 'window', n: f.n, area: quad });
    else found.push({ kind: 'lamp', n: f.n, at: [cx, cy], size: clamp(Math.sqrt(f.n) * 1.6, side * 0.012, side * 0.03) });
  }
  return found.sort((p, q) => q.n - p.n).slice(0, most).map(({ n: _, ...x }) => x);
}

// The four corners of a spot: the pixels farthest out along the two diagonals, or for a
// spot standing on its tip, farthest up, right, down and left.
function corners(pixels) {
  const pick = (f) => pixels.reduce((m, p) => (f(p) > f(m) ? p : m));
  const diagonal = [pick(([x, y]) => -x - y), pick(([x, y]) => x - y), pick(([x, y]) => x + y), pick(([x, y]) => y - x)];
  const upright = [pick(([, y]) => -y), pick(([x]) => x), pick(([, y]) => y), pick(([x]) => -x)];
  const best = areaOf(diagonal) >= areaOf(upright) * 0.95 ? diagonal : upright;
  const cx = best.reduce((s, p) => s + p[0], 0) / 4, cy = best.reduce((s, p) => s + p[1], 0) / 4;
  return best.map(([x, y]) => [x + (x >= cx ? 1 : 0), y + (y >= cy ? 1 : 0)]);
}

// Setup guide: the rooms of a floor plan on the drawing board (board.js).
//
// On a picture: tap inside a room and its walls are found (trace.js), or drag a rectangle;
// corners snap to the walls in the picture and to the other rooms. Rooms from the quick
// start lie on the picture as tiles, to be dragged to where they are.
// Without one: draw the rooms in metres on a grid. That plan works as it is, and can be
// saved as a picture for an image model to furnish; the rooms stay when it comes back.

import { el, bbox, centroid, inside, stripOf } from '../../util.js';
import { t } from '../../i18n.js';
import { areaName, fillRoomFromArea } from '../../areas.js';
import { openBoard, choice, textField } from './board.js';
import { loadPixels, luminance, traceRoom, wallNear } from './trace.js';

const WALL = 200; // outer walls of a plan drawn in millimetres

// English on purpose, like the prompts for the overview picture (overview.js). Kept in step
// with docs/setup.md.
export const PROMPT_PLAN = `Turn this floor plan drawing into a photorealistic 3D render of the same floor plan seen straight from above, with the ceiling removed. Keep every wall, room and proportion exactly where it is, and keep the image size and framing: the outer walls touch the edges of the image. Remove the text and the measurements.
Furnish each room for what its name says, with doors and windows where they are likely. Light wood floors, white walls, soft even daylight, no strong shadows.
All lamps are OFF. No text, no people, no perspective.`;

// The rooms' lamps, speakers and name keep their place in the room when its shape changes:
// they are moved the way the box round the room is, and never end up outside it.
export function refitRoom(room, before, poly) {
  const a = bbox([before]), b = bbox([poly]);
  const map = ([x, y]) => [Math.round(b.x + ((x - a.x) / (a.w || 1)) * b.w), Math.round(b.y + ((y - a.y) / (a.h || 1)) * b.h)];
  const spot = (p) => { const q = map(p); return inside(q, poly) || !inside(p, before) ? q : centroid(poly).map(Math.round); };
  for (const l of [...(room.lights ?? []), ...(room.media ?? [])]) {
    if (l.at) l.at = spot(l.at);
    const strip = stripOf(l);
    if (strip) l[strip.kind] = strip.points.map(map);
  }
  if (Array.isArray(room.label)) { const q = map(room.label); if (inside(q, poly)) room.label = q; else delete room.label; }
  room.area = poly;
  delete room.redraw;
}

export function createRoomBoard(ctx) {
  const { cfg, areas, store, status, changed, render, root, picture, uniqueId, slug, freeAreas } = ctx;

  function open(pi, { fresh = false } = {}) {
    const plan = () => cfg.floorplans[pi];
    const image = plan().image ? (typeof plan().image === 'string' ? { src: plan().image } : plan().image) : null;
    const metric = plan().layout === 'drawn' && !image;
    const b = bbox([plan().outline ?? (plan().rooms ?? []).flatMap((r) => r.area)]);
    const [x0, y0, x1, y1] = image?.bounds ?? [b.x, b.y, b.x + b.w, b.y + b.h];
    // A drawn plan has room to grow: at least 14 by 10 metres round what is there.
    const view = metric ? [-1000, -1000, Math.max(14000, b.w + 6000), Math.max(10000, b.h + 5000)] : [x0, y0, x1 - x0, y1 - y0];
    const src = image && picture(image.src);
    let pixels = null, lum = null;
    if (src) loadPixels(src, { size: [x1 - x0, y1 - y0] }).then((p) => { pixels = p; lum = luminance(p); }).catch(() => {});
    const toPixel = ([x, y]) => [(x - x0) / pixels.scale[0], (y - y0) / pixels.scale[1]];
    const fromPixel = ([x, y]) => [Math.round(x * pixels.scale[0] + x0), Math.round(y * pixels.scale[1] + y0)];
    const room = (key) => plan().rooms[Number(key.split(':')[1])];

    function trace(p) {
      if (!pixels) return null;
      const poly = traceRoom(pixels, toPixel(p));
      return poly?.map(fromPixel) ?? null;
    }
    function snapTo(p, r) {
      if (metric || !lum) return p;
      const q = toPixel(p);
      const reach = Math.max(2, Math.round(r / pixels.scale[0]));
      const x = wallNear(lum, pixels.w, pixels.h, 'x', q, reach), y = wallNear(lum, pixels.w, pixels.h, 'y', q, reach);
      const at = fromPixel([x ?? q[0], y ?? q[1]]);
      return [x == null ? p[0] : at[0], y == null ? p[1] : at[1]];
    }

    const windows = () => plan().windows ?? [];
    const items = () => [
      ...(plan().rooms ?? []).filter((r) => r.area?.length > 2).map((r) => ({ key: `room:${plan().rooms.indexOf(r)}`, kind: r.redraw ? 'tile' : 'room', points: r.area, label: r.name })),
      ...windows().map((w, i) => ({ key: `window:${i}`, kind: 'window', points: w.line })),
    ];
    const tools = [
      { id: 'room', kind: 'room', upright: true, label: t('board.kind.room'), help: t(metric ? 'board.roomGridHelp' : 'board.roomHelp'), miss: t(metric ? 'board.dragOne' : 'board.noWalls'),
        tap: metric ? null : trace,
        add(points) {
          const list = plan().rooms ??= [];
          const name = `${t('setup.room')} ${list.length + 1}`;
          list.push({ id: uniqueId(slug(name), cfg.floorplans.flatMap((p) => (p.rooms ?? []).map((r) => r.id))), name, area: points, lights: [] });
          return `room:${list.length - 1}`;
        } },
      { id: 'tile', kind: 'tile', upright: true, label: t('board.tiles'), help: t('board.tilesHelp') },
      { id: 'window', kind: 'window', line: true, label: t('board.kind.window'), help: t('board.planWindowHelp'), add(points) {
        const list = plan().windows ??= [];
        list.push({ line: points });
        return `window:${list.length - 1}`;
      } },
      { id: 'select', label: t('board.select'), help: t('board.selectHelp') },
    ].filter((x) => x.id !== 'tile' || (plan().rooms ?? []).some((r) => r.redraw));
    // Tiles waiting to be placed come first.
    if (tools.some((x) => x.id === 'tile')) tools.unshift(...tools.splice(tools.findIndex((x) => x.id === 'tile'), 1));

    function change(key, points, before) {
      if (key.startsWith('window')) windows()[Number(key.split(':')[1])].line = points;
      else refitRoom(room(key), before, points);
    }
    function remove(key) {
      const i = Number(key.split(':')[1]);
      if (key.startsWith('room')) plan().rooms.splice(i, 1); else windows().splice(i, 1);
    }
    function inspect(key, board) {
      if (key.startsWith('window')) return [];
      const r = room(key);
      const link = areas.list.length ? choice([['', t('setup.noArea')], ...freeAreas(r.ha_area)], r.ha_area, (v) => {
        board.act(() => {
          if (!v) { delete r.ha_area; return; }
          r.ha_area = v;
          r.name = areaName(areas, v);
          board.say(t('setup.fetched', { n: fillRoomFromArea(cfg, r, areas, store), room: r.name }));
        });
        board.refresh();
      }, { 'aria-label': t('setup.area') }) : null;
      return [link,
        r.ha_area && areaName(areas, r.ha_area) ? null : textField(r.name, (v) => { board.act(() => { r.name = v; }); board.redraw(); }, { 'aria-label': t('setup.name') }),
        src ? el('button', { class: 'chip', type: 'button', onclick: () => {
          const found = trace(centroid(r.area));
          if (found) { board.write(key, found); board.say(t('board.traced')); } else board.say(t('board.noWalls'));
        } }, t('board.followWalls')) : null];
    }

    // Which way is north: sunlight falls in through the windows (sun.js).
    const arrow = el('span', { class: 'board-north', 'aria-hidden': 'true' }, '↑');
    const turn = () => { arrow.style.transform = `rotate(${plan().north ?? 0}deg)`; arrow.classList.toggle('is-unset', plan().north == null); };
    const north = el('input', { class: 'setup-input', type: 'number', min: 0, max: 359, step: 5, placeholder: '–', value: plan().north ?? '', 'aria-label': t('board.north') });
    north.addEventListener('change', () => { const v = parseFloat(north.value); board.act(() => { if (Number.isFinite(v)) plan().north = ((v % 360) + 360) % 360; else delete plan().north; }); turn(); });
    turn();
    const extra = [el('label', { class: 'draw-pick', title: t('board.northHelp') }, el('span', { class: 'small' }, t('board.north')), north, arrow)];

    const name = plan().name;
    const board = openBoard({
      title: name, view, image: src ? { src, x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null,
      grid: metric ? 100 : null, step: plan().unit === 'px' ? 1 : 10,
      state: { get: () => cfg.floorplans[pi], set: (v) => { cfg.floorplans[pi] = v; } },
      items, tools, change, remove, inspect, snapTo, extra,
      measure: metric ? (p) => { const q = bbox([p]); const m = (v) => (v / 1000).toLocaleString(ctx.site.locale, { maximumFractionDigits: 1 }); return p.length > 2 ? `${m(q.w)} × ${m(q.h)} m` : `${m(Math.hypot(q.w, q.h))} m`; } : null,
    }, (dirty) => {
      if (metric) { if (!plan().rooms.length && fresh) cfg.floorplans.splice(pi, 1); else settle(plan()); }
      if (dirty) changed();
      render();
    }, () => { if (fresh) cfg.floorplans.splice(pi, 1); render(); });
    root.append(board.el);
    board.refresh();
    return board;
  }

  // A drawn plan starts at its outer walls: rooms, windows and lamps move along.
  function settle(plan) {
    const b = bbox(plan.rooms.map((r) => r.area));
    if (!plan.rooms.length) return;
    const dx = WALL - b.x, dy = WALL - b.y;
    const move = ([x, y]) => [x + dx, y + dy];
    for (const r of plan.rooms) {
      r.area = r.area.map(move);
      if (Array.isArray(r.label)) r.label = move(r.label);
      for (const l of [...(r.lights ?? []), ...(r.media ?? [])]) for (const k of ['line', 'area']) if (l[k]) l[k] = l[k].map(move);
      for (const l of [...(r.lights ?? []), ...(r.media ?? [])]) if (l.at) l.at = move(l.at);
    }
    for (const w of plan.windows ?? []) w.line = w.line.map(move);
    for (const c of plan.cameras ?? []) if (c.at) c.at = move(c.at);
    const w = b.w + 2 * WALL, h = b.h + 2 * WALL;
    plan.outline = [[0, 0], [w, 0], [w, h], [0, h]];
  }

  function drawPlan() {
    const name = t('setup.floorPlan') + (cfg.floorplans.length ? ` ${cfg.floorplans.length + 1}` : '');
    cfg.floorplans.push({ id: uniqueId(slug(name), cfg.floorplans.map((p) => p.id)), name, unit: 'mm', layout: 'drawn', outline: [[0, 0], [8000, 0], [8000, 6000], [0, 6000]], rooms: [] });
    const lone = (cfg.overview?.buildings ?? []).filter((x) => !x.floorplan);
    const pi = cfg.floorplans.length - 1;
    const board = open(pi, { fresh: true });
    if (lone.length === 1) board.el.querySelector('.board-done').addEventListener('click', () => { if (cfg.floorplans[pi]) lone[0].floorplan = cfg.floorplans[pi].id; });
  }

  // The drawn plan as a picture, cropped to the outer walls: black walls, names and sizes.
  function planCanvas(plan) {
    const b = bbox([plan.outline]);
    const k = 1600 / Math.max(b.w, b.h);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(b.w * k); canvas.height = Math.round(b.h * k);
    const c = canvas.getContext('2d');
    c.fillStyle = '#fff';
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.setTransform(k, 0, 0, k, -b.x * k, -b.y * k);
    const path = (p) => { c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); };
    c.strokeStyle = '#1a1a1a';
    c.lineWidth = WALL * 2;
    for (const r of plan.rooms) { path(r.area); c.stroke(); }
    c.fillStyle = '#fff';
    for (const r of plan.rooms) { path(r.area); c.fill(); }
    c.lineWidth = 60;
    for (const r of plan.rooms) { path(r.area); c.stroke(); }
    c.strokeStyle = '#fff';
    c.lineWidth = 120;
    for (const w of plan.windows ?? []) { c.beginPath(); c.moveTo(...w.line[0]); c.lineTo(...w.line[1]); c.stroke(); }
    c.fillStyle = '#1a1a1a';
    c.textAlign = 'center';
    const size = Math.max(b.w, b.h) / 45;
    for (const r of plan.rooms) {
      const [x, y] = centroid(r.area), q = bbox([r.area]);
      c.font = `600 ${size}px sans-serif`;
      c.fillText(r.name, x, y, q.w * 0.95);
      c.font = `${size * 0.75}px sans-serif`;
      c.fillText(`${(q.w / 1000).toFixed(1)} × ${(q.h / 1000).toFixed(1)} m`, x, y + size * 1.1, q.w * 0.95);
    }
    return canvas;
  }
  function savePicture(plan) {
    planCanvas(plan).toBlob((blob) => {
      const url = URL.createObjectURL(blob);
      const a = el('a', { href: url, download: `${slug(plan.name)}.png` });
      root.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      status.textContent = t('board.pictureSaved');
    }, 'image/png');
  }

  return { openRoomBoard: open, drawPlan, savePicture };
}

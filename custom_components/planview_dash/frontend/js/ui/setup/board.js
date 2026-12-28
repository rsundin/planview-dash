// Setup guide: the drawing board. One picture (or a grid) that stays open while many
// things are drawn on it, with the tools in a bar: used for the overview picture
// (overviewboard.js) and for the rooms of a floor plan (roomboard.js).
//
//   with a tool chosen   tap or drag on an empty spot makes a new one
//   drag a shape         moves it
//   drag a corner        reshapes it; an upright rectangle of a kind with `upright` stays one
//   drag an edge's dot   adds a corner; Delete, or a long press, takes a corner away
//   arrow keys           nudge what is selected, Shift ten times as far
//   Ctrl/Cmd+Z, Shift+Z  undo and redo
//
// The board knows shapes and points, not what they mean: `opts` reads and writes them in
// the config. All of it can be undone while the board is open; Cancel puts back what was
// there when it opened, Done leaves it to the guide's own undo as one step.

import { el, sv, pts, svgPoint, centroid, bbox, clamp, snapPoint, snapShift, createHistory, undoKey, arrowStep } from '../../util.js';
import { snapToggle, snapOn } from '../shape.js';
import { t } from '../../i18n.js';

const LONG_PRESS = 600;
const same = (a, b) => Math.abs(a - b) < 0.5;
export const isUpright = (p) => p.length === 4 && ((same(p[0][1], p[1][1]) && same(p[1][0], p[2][0]) && same(p[2][1], p[3][1]) && same(p[3][0], p[0][0]))
  || (same(p[0][0], p[1][0]) && same(p[1][1], p[2][1]) && same(p[2][0], p[3][0]) && same(p[3][1], p[0][1])));
const rect = ([x0, y0], [x1, y1]) => [[Math.min(x0, x1), Math.min(y0, y1)], [Math.max(x0, x1), Math.min(y0, y1)], [Math.max(x0, x1), Math.max(y0, y1)], [Math.min(x0, x1), Math.max(y0, y1)]];

// Fields for the inspector. Unlike the guide's own they do not add steps to its undo: the
// board keeps its own until Done.
export const choice = (options, value, onChange, attrs = {}) => {
  const n = el('select', { class: 'setup-input', ...attrs }, options.map(([v, text]) => el('option', { value: v, selected: v === (value ?? '') }, text)));
  n.addEventListener('change', () => onChange(n.value));
  return n;
};
export const textField = (value, onChange, attrs = {}) => {
  const n = el('input', { class: 'setup-input', value: value ?? '', ...attrs });
  n.addEventListener('change', () => onChange(n.value));
  return n;
};

/**
 * @param {object} o
 * @param {string} o.title
 * @param {number[]} o.view      [x, y, width, height] of the whole drawing
 * @param {object} [o.image]     { src, x, y, w, h }
 * @param {number} [o.grid]      snap to this step, and draw a grid of ten of them
 * @param {number} [o.step]      an arrow key's step
 * @param {object} o.state       { get(): object, set(object) } the part of the config drawn here
 * @param {Function} o.items     () => [{ key, kind, points, label, size? }]; one point is a spot,
 *                               two an open line, three or more a shape
 * @param {object[]} o.tools     [{ id, label, help, kind, add(points) => key, tap?(point) => points | null,
 *                               line?: true, upright?: true }]; the first is the start tool
 * @param {Function} o.change    (key, points, before) writes a shape's new points
 * @param {Function} [o.remove]  (key)
 * @param {Function} [o.inspect] (key, board) => nodes for the selected one
 * @param {Function} [o.snapTo]  (point, radius) => point: something of the board's own to snap to
 * @param {Function} [o.measure] (points) => text shown on the selected shape
 */
export function openBoard(o, onDone, onCancel = () => {}) {
  const [vx, vy, vw, vh] = o.view;
  const start = JSON.stringify(o.state.get());
  const history = createHistory({ limit: 100 });
  let tool = o.tools[0];
  let sel = null; // key
  let corner = null;
  // A room just dragged out keeps its corners to itself until it is tapped, so the next room
  // can start in the same corner.
  let armed = true;
  let draft = null; // { key, points } while something is dragged
  let zoom = 1, mid = [vx + vw / 2, vy + vh / 2];
  let drag = null;

  const back = sv('g', {}, o.grid ? gridLines() : null,
    o.image ? sv('image', { href: o.image.src, x: o.image.x, y: o.image.y, width: o.image.w, height: o.image.h, preserveAspectRatio: 'none' }) : null);
  const shapes = sv('g'), handles = sv('g'), live = sv('polygon', { class: 'draw-live' });
  const svgEl = sv('svg', { class: 'draw-svg board-svg', preserveAspectRatio: 'xMidYMid meet', 'aria-label': o.title }, back, shapes, live, handles);
  const msg = el('p', { class: 'small board-msg', role: 'status' });
  const help = el('p', { class: 'muted small board-help' });
  const toolBar = el('div', { class: 'seg board-tools', role: 'group', 'aria-label': t('board.tools') });
  const inspector = el('div', { class: 'board-inspect' });
  const undoBtn = el('button', { class: 'chip', type: 'button', onclick: () => undo() }, t('history.undo'));
  const redoBtn = el('button', { class: 'chip', type: 'button', onclick: () => redo() }, t('history.redo'));
  const zoomBtn = (label, sign, k) => el('button', { class: 'chip board-zoom', type: 'button', 'aria-label': label, onclick: () => setZoom(zoom * k) }, sign);
  const stage = el('div', { class: 'draw-stage board-stage' }, svgEl);
  const overlay = el('div', { class: 'draw board', role: 'dialog', 'aria-label': o.title },
    el('div', { class: 'draw-bar' }, el('strong', {}, o.title),
      el('div', { class: 'row' }, snapToggle(), zoomBtn(t('board.zoomOut'), '−', 0.5), zoomBtn(t('board.zoomIn'), '+', 2), undoBtn, redoBtn,
        el('button', { class: 'chip', type: 'button', onclick: cancel }, t('setup.cancel')),
        el('button', { class: 'chip chip-primary board-done', type: 'button', onclick: done }, t('setup.drawDone')))),
    el('div', { class: 'board-row' }, toolBar, help, el('div', { class: 'row' }, o.extra ?? null)),
    stage, el('div', { class: 'board-foot' }, inspector, msg));

  const items = () => o.items().map((i) => (draft?.key === i.key ? { ...i, points: draft.points } : i));
  const item = (key) => items().find((i) => i.key === key);
  // Screen pixels in the drawing's units, so handles are as large on a phone as on a desk.
  const px = () => 1 / Math.abs(svgEl.getScreenCTM()?.a || 1);
  const step = o.grid ?? o.step ?? 1;
  const round = (p) => p.map((v) => Math.round(v / step) * step);
  const inView = ([x, y]) => [clamp(x, vx, vx + vw), clamp(y, vy, vy + vh)];
  // With a tool chosen only its own kind can be grabbed, so a window is drawn on a building.
  const reach = (i) => !tool.kind || i.kind === tool.kind || i.key === sel;

  function gridLines() {
    const g = sv('g', { class: 'board-grid' });
    const s = o.grid * 10;
    for (let x = Math.ceil(vx / s) * s; x <= vx + vw; x += s) g.append(sv('line', { x1: x, x2: x, y1: vy, y2: vy + vh, 'vector-effect': 'non-scaling-stroke' }));
    for (let y = Math.ceil(vy / s) * s; y <= vy + vh; y += s) g.append(sv('line', { y1: y, y2: y, x1: vx, x2: vx + vw, 'vector-effect': 'non-scaling-stroke' }));
    return g;
  }

  // ---------- drawing it
  function draw() {
    const u = px();
    const all = items();
    if (sel && !all.some((i) => i.key === sel)) { sel = null; corner = null; }
    shapes.replaceChildren(...all.map((i) => {
      const on = i.key === sel;
      const [cx, cy] = i.points.length > 2 ? centroid(i.points) : i.points[0];
      const body = i.points.length === 1 ? sv('circle', { cx, cy, r: 9 * u })
        : sv(i.points.length === 2 ? 'polyline' : 'polygon', { points: pts(i.points) });
      const text = [i.label, on && o.measure?.(i.points)].filter(Boolean).join(' · ');
      return sv('g', { class: `draw-shape draw-${i.kind} board-item${on ? ' is-selected' : ''}${reach(i) ? '' : ' is-behind'}`, 'data-key': i.key, tabindex: reach(i) ? 0 : null, role: 'button', 'aria-label': i.label || t(`board.kind.${i.kind}`), 'aria-pressed': String(on) },
        i.points.length < 3 ? sv(i.points.length === 1 ? 'circle' : 'polyline', i.points.length === 1 ? { class: 'board-hit', cx, cy, r: 20 * u } : { class: 'board-hit is-line', points: pts(i.points) }) : null,
        body,
        text ? sv('text', { x: cx, y: i.points.length === 1 ? cy - 14 * u : cy, 'font-size': 13 * u, 'text-anchor': 'middle' }, text) : null);
    }));
    const now = sel && item(sel);
    handles.replaceChildren();
    if (now && now.points.length > 1 && armed) {
      const open = now.points.length === 2;
      if (!open) handles.append(...now.points.map(([x, y], i) => {
        const [x2, y2] = now.points[(i + 1) % now.points.length];
        return sv('circle', { class: 'shape-mid board-mid', cx: (x + x2) / 2, cy: (y + y2) / 2, r: 6 * u, 'data-i': i });
      }));
      handles.append(...now.points.flatMap(([x, y], i) => [
        sv('circle', { class: 'board-hit board-grip', cx: x, cy: y, r: 20 * u, 'data-i': i }),
        sv('circle', { class: `shape-corner${corner === i ? ' is-selected' : ''}`, cx: x, cy: y, r: 8 * u, 'stroke-width': 2 * u, 'data-i': i })]));
    }
    undoBtn.disabled = !history.undo.length;
    redoBtn.disabled = !history.redo.length;
  }
  function frame() {
    const w = vw / zoom, h = vh / zoom;
    mid = [clamp(mid[0], vx + w / 2, vx + vw - w / 2), clamp(mid[1], vy + h / 2, vy + vh - h / 2)];
    svgEl.setAttribute('viewBox', `${mid[0] - w / 2} ${mid[1] - h / 2} ${w} ${h}`);
    draw();
  }
  function setZoom(k) {
    zoom = clamp(k, 1, 8);
    const now = sel && item(sel);
    if (now) { const b = bbox([now.points]); mid = [b.x + b.w / 2, b.y + b.h / 2]; }
    frame();
  }
  function showTools() {
    toolBar.replaceChildren(...o.tools.map((x) => el('button', { type: 'button', class: x === tool ? 'is-active' : null, 'aria-pressed': String(x === tool), 'data-tool': x.id, onclick: () => pickTool(x) }, x.label)));
    help.textContent = tool.help ?? '';
    svgEl.style.cursor = tool.add ? 'crosshair' : 'default';
  }
  function pickTool(x) {
    tool = typeof x === 'string' ? o.tools.find((y) => y.id === x) : x;
    if (sel && tool.kind && item(sel)?.kind !== tool.kind) select(null); else draw();
    showTools();
  }
  function select(key, at = null, grips = true) {
    sel = key; corner = at; armed = grips;
    draw();
    inspect();
  }
  function inspect() {
    const nodes = sel ? [o.inspect?.(sel, board) ?? []].flat().filter(Boolean) : o.idle?.(board) ?? [];
    inspector.replaceChildren(...nodes, ...(sel && o.remove ? [el('button', { class: 'chip chip-danger', type: 'button', onclick: () => remove(sel) }, t('setup.remove'))] : []));
  }

  // ---------- changes, each one step back
  function act(fn) {
    const before = JSON.stringify(o.state.get());
    const out = fn();
    if (JSON.stringify(o.state.get()) !== before) history.push(before);
    return out;
  }
  function restore(json) { o.state.set(JSON.parse(json)); draft = null; corner = null; draw(); inspect(); }
  const now = () => JSON.stringify(o.state.get());
  function undo() { const s = history.back(now()); if (s) { restore(s); say(t('history.undone')); } }
  function redo() { const s = history.forward(now()); if (s) { restore(s); say(t('history.redone')); } }
  function say(text) { msg.textContent = text; }
  function add(points, grips = true) {
    const key = act(() => tool.add(points.map(round), board));
    if (key) select(key, null, grips); else draw();
    return key;
  }
  function remove(key) { act(() => o.remove(key)); select(null); }
  function write(key, points) {
    const before = o.items().find((i) => i.key === key)?.points;
    act(() => o.change(key, points.map(round), before));
    draw();
    inspect();
  }
  function removeCorner(i) {
    const p = item(sel)?.points;
    if (!p || p.length <= 3) { say(t('shape.minCorners')); return; }
    corner = null;
    write(sel, p.filter((_, j) => j !== i));
    say(t('shape.removed'));
  }

  // A corner of an upright rectangle takes its two neighbours along.
  function moveCorner(points, i, to) {
    const kind = item(sel)?.kind;
    const keep = o.tools.some((x) => x.kind === kind && x.upright) && isUpright(points);
    const out = points.map((p) => [...p]);
    if (keep) for (const j of [(i + 1) % 4, (i + 3) % 4]) {
      if (same(points[j][0], points[i][0])) out[j][0] = to[0]; else out[j][1] = to[1];
    }
    out[i] = to;
    return out;
  }
  function snap(p, except) {
    if (!snapOn()) return inView(p);
    const r = 12 * px();
    const kind = tool.kind ?? item(except)?.kind;
    const s = snapPoint(inView(p), items().filter((i) => i.key !== except && i.kind === kind && i.points.length > 1).map((i) => i.points), r);
    return s.to ? s.at : o.snapTo?.(s.at, r) ?? s.at;
  }

  // Rooms share walls: with the room tool, a drag that starts on a room's edge draws the
  // room next to it, unless that room is the one being reshaped.
  const besideWall = (i, p) => tool.upright && !!tool.add && i.points.length > 2 && !(armed && i.key === sel) && !!snapPoint(p, [i.points], 9 * px()).to;

  // ---------- pointer
  svgEl.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || drag) return;
    const q = svgPoint(svgEl, e);
    const p = [q.x, q.y];
    drag = { from: [e.clientX, e.clientY], p, moved: false };
    const target = e.target;
    const g = target.closest('.board-item');
    if (target.matches('.board-grip, .shape-corner')) {
      const i = Number(target.dataset.i);
      Object.assign(drag, { kind: 'corner', i, orig: item(sel).points });
      corner = i;
      drag.timer = setTimeout(() => { if (drag?.kind === 'corner' && !drag.moved) { drag = null; removeCorner(i); } }, LONG_PRESS);
    } else if (target.matches('.board-mid')) {
      const i = Number(target.dataset.i) + 1;
      const orig = item(sel).points.map((x) => [...x]);
      orig.splice(i, 0, p);
      corner = i;
      Object.assign(drag, { kind: 'corner', i, orig, moved: true });
    } else if (g && reach(item(g.dataset.key)) && !besideWall(item(g.dataset.key), p)) {
      if (sel !== g.dataset.key) select(g.dataset.key);
      armed = true;
      corner = null;
      Object.assign(drag, { kind: 'body', orig: item(sel).points });
    } else if (tool.add) {
      drag.kind = 'new';
      drag.start = snap(p);
    } else {
      select(null);
      Object.assign(drag, { kind: 'pan', mid: [...mid] });
    }
    e.preventDefault();
    svgEl.setPointerCapture?.(e.pointerId);
    draw();
  });
  svgEl.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.from[0], e.clientY - drag.from[1]) < 6) return;
    drag.moved = true;
    clearTimeout(drag.timer);
    if (drag.kind === 'pan') {
      const u = px();
      mid = [drag.mid[0] - (e.clientX - drag.from[0]) * u, drag.mid[1] - (e.clientY - drag.from[1]) * u];
      frame();
      return;
    }
    const q = svgPoint(svgEl, e);
    const p = [q.x, q.y];
    if (drag.kind === 'corner') draft = { key: sel, points: moveCorner(drag.orig, drag.i, snap(p, sel)) };
    else if (drag.kind === 'body') {
      let d = [p[0] - drag.p[0], p[1] - drag.p[1]];
      const moved = drag.orig.map(([x, y]) => [x + d[0], y + d[1]]);
      const kind = item(sel).kind;
      const extra = snapOn() && moved.length > 1 ? snapShift(moved, items().filter((i) => i.key !== sel && i.kind === kind && i.points.length > 1).map((i) => i.points), 12 * px()) : [0, 0];
      d = round([d[0] + extra[0], d[1] + extra[1]]);
      draft = { key: sel, points: drag.orig.map(([x, y]) => [x + d[0], y + d[1]]) };
    } else if (tool.spot) return;
    else {
      const to = snap(p);
      drag.points = tool.line ? [drag.start, to] : rect(drag.start, to);
      live.setAttribute('points', pts(drag.points));
      say(o.measure?.(drag.points) ?? '');
      return;
    }
    draw();
  });
  const end = () => {
    if (!drag) return;
    const d = drag;
    drag = null;
    clearTimeout(d.timer);
    live.setAttribute('points', '');
    if (d.kind === 'new') {
      const b = d.points && bbox([d.points]);
      const u = px();
      if (d.points && (tool.line ? Math.hypot(b.w, b.h) > 8 * u : b.w > 8 * u && b.h > 8 * u)) add(d.points, !tool.upright);
      else if (tool.spot) add([d.start]);
      else if (!d.moved) {
        const found = tool.tap?.(d.p);
        if (found) { add(found); say(t('board.traced')); } else say(tool.miss ?? t('board.dragOne'));
      }
    } else if (d.moved && draft) {
      const { key, points } = draft;
      draft = null;
      write(key, points);
    }
    draft = null;
    draw();
  };
  svgEl.addEventListener('pointerup', end);
  svgEl.addEventListener('pointercancel', () => { if (drag) clearTimeout(drag.timer); drag = null; draft = null; live.setAttribute('points', ''); draw(); });
  svgEl.addEventListener('focusin', (e) => {
    const g = e.target.closest?.('.board-item');
    if (g && !drag && sel !== g.dataset.key) { const key = g.dataset.key; select(key); shapes.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus(); }
  });

  // ---------- keyboard
  const onKey = (e) => {
    if (!overlay.isConnected) { document.removeEventListener('keydown', onKey, true); return; }
    const last = [...document.querySelectorAll('.draw')].at(-1);
    if (last !== overlay) return; // another window lies over the board
    const typing = e.target.closest?.('input:not([type=checkbox]), select, textarea');
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); if (sel) select(null); else cancel(); return; }
    const u = undoKey(e);
    if (u) { e.preventDefault(); e.stopPropagation(); if (u === 'undo') undo(); else redo(); return; }
    if (typing || !sel) return;
    const d = arrowStep(e, o.step ?? step);
    if (d) {
      e.preventDefault(); e.stopPropagation();
      const p = item(sel).points;
      write(sel, corner == null ? p.map(([x, y]) => [x + d[0], y + d[1]]) : moveCorner(p, corner, [p[corner][0] + d[0], p[corner][1] + d[1]]));
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault(); e.stopPropagation();
      if (corner != null) removeCorner(corner); else if (o.remove) remove(sel);
    }
  };
  document.addEventListener('keydown', onKey, true);
  const sized = 'ResizeObserver' in window ? new ResizeObserver(draw) : null;
  sized?.observe(stage);

  function shut() { overlay.remove(); sized?.disconnect(); document.removeEventListener('keydown', onKey, true); }
  function cancel() { o.state.set(JSON.parse(start)); shut(); onCancel(); }
  function done() { shut(); onDone(now() !== start); }

  const board = {
    el: overlay, stage, svg: svgEl, select, pickTool, say, act, add, inspect,
    write: (key, points) => write(key, points),
    get selected() { return sel; },
    get tool() { return tool; },
    // The middle of what is shown: where a thing added from a button or the keyboard goes.
    middle: () => mid,
    redraw: draw,
    refresh() { draw(); inspect(); },
  };
  showTools();
  frame();
  inspect();
  requestAnimationFrame(draw); // the handles' size needs the board on the page
  return board;
}

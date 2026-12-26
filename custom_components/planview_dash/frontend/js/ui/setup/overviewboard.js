// Setup guide: the overview picture on the drawing board (board.js). Buildings, solar
// panels, windows, outdoor lamps and the points of the energy flow, all in one place, and
// windows and lamps suggested from the picture with every lamp on (trace.js findLights).

import { el, centroid, inside } from '../../util.js';
import { t } from '../../i18n.js';
import { siteFrom } from '../../site.js';
import { createOverview } from '../../views/overview.js';
import { openBoard, choice, textField } from './board.js';
import { loadPixels, findLights } from './trace.js';

const POINTS = [['house', 'setup.pointHouse'], ['grid', 'setup.pointGrid'], ['battery', 'setup.pointBattery'], ['charger', 'setup.pointCharger']];

export function createOverviewBoard(ctx) {
  const { cfg, site, store, picture, changed, render, root, rooms, uniqueId, slug, label } = ctx;

  // Lights and switches for a lamp's list, those not on the picture yet first.
  function lightOptions(current) {
    const used = new Set((cfg.overview.zones ?? []).flatMap((z) => z.lights ?? []));
    const all = store.all().filter((s) => /^(light|switch)\./.test(s.entity_id))
      .map((s) => [s.entity_id, label(s)])
      .sort((a, b) => used.has(a[0]) - used.has(b[0]) || a[1].localeCompare(b[1], site.locale));
    if (current && !all.some(([id]) => id === current)) all.unshift([current, current]);
    return [['', t('board.pickLight')], ...all];
  }

  function open({ tool = null, suggestions = [] } = {}) {
    const ov = () => cfg.overview;
    const [W, H] = ov().size;
    const unit = Math.max(W, H) / 40;
    let left = suggestions.map((s, i) => ({ ...s, key: `suggest:${i}` }));
    let lastRoom = null;
    const at = (key) => { const [kind, ...i] = key.split(':'); return [kind, ...i.map((x) => (/^\d+$/.test(x) ? Number(x) : x))]; };
    const lampPoints = (l) => (l.at ? [l.at] : l.line ?? l.area);

    const items = () => [
      ...(ov().buildings ?? []).map((b, i) => ({ key: `building:${i}`, kind: 'building', points: b.area, label: b.name })),
      ...(ov().solar?.panels ?? []).map((p, i) => ({ key: `solar:${i}`, kind: 'solar', points: p })),
      ...(ov().windows ?? []).map((w, i) => ({ key: `window:${i}`, kind: 'window', points: w.area })),
      ...(ov().zones ?? []).flatMap((z, i) => (z.lamps ?? []).map((l, j) => ({ key: `lamp:${i}:${j}`, kind: 'lamp', points: lampPoints(l) }))),
      ...POINTS.filter(([k]) => ov().energy_points?.[k]).map(([k, name]) => ({ key: `energy:${k}`, kind: 'energy', points: [ov().energy_points[k]], label: t(name) })),
      ...left.map((s) => ({ key: s.key, kind: 'suggest', points: s.area ?? [s.at] })),
    ].filter((i) => i.points?.length);

    const push = (list, x) => { list.push(x); return list.length - 1; };
    const addLamp = (point, extra = {}) => {
      const zones = ov().zones ??= [];
      const name = t('board.lampName', { n: zones.length + 1 });
      return `lamp:${push(zones, { id: uniqueId(slug(name), zones.map((z) => z.id)), name, lights: [], lamps: [{ at: point, type: 'point', size: Math.round(unit), ...extra }] })}:0`;
    };
    const tools = [
      { id: 'select', label: t('board.select'), help: t('board.selectHelp') },
      { id: 'building', kind: 'building', label: t('board.kind.building'), help: t('board.shapeHelp'), add(points) {
        const list = ov().buildings ??= [];
        const name = t('setup.building', { n: list.length + 1 });
        const b = { id: uniqueId(slug(name), list.map((x) => x.id)), name, area: points };
        const [only, ...more] = cfg.floorplans;
        if (only && !more.length && !list.some((x) => x.floorplan === only.id)) b.floorplan = only.id;
        return `building:${push(list, b)}`;
      } },
      { id: 'solar', kind: 'solar', label: t('board.kind.solar'), help: t('board.shapeHelp'), add(points) {
        ov().solar ??= { peak_kw: 5, panels: [] };
        return `solar:${push(ov().solar.panels, points)}`;
      } },
      { id: 'window', kind: 'window', label: t('board.kind.window'), help: t('board.shapeHelp'), add(points) {
        const room = lastRoom ?? rooms()[0]?.[0];
        return `window:${push(ov().windows ??= [], { ...(room ? { room } : { lights: [] }), area: points })}`;
      } },
      { id: 'lamp', kind: 'lamp', spot: true, label: t('board.kind.lamp'), help: t('board.lampHelp'), add: ([p]) => addLamp(p) },
      { id: 'energy', kind: 'energy', spot: true, label: t('board.kind.energy'), help: t('board.energyHelp'), add([p]) {
        const P = ov().energy_points ??= {};
        const free = POINTS.find(([k]) => !P[k])?.[0] ?? 'house';
        P[free] = p;
        return `energy:${free}`;
      } },
    ];

    function change(key, points) {
      const [kind, i, j] = at(key);
      if (kind === 'building') ov().buildings[i].area = points;
      else if (kind === 'solar') ov().solar.panels[i] = points;
      else if (kind === 'window') ov().windows[i].area = points;
      else if (kind === 'energy') ov().energy_points[i] = points[0];
      else if (kind === 'lamp') {
        const l = ov().zones[i].lamps[j];
        l[l.at ? 'at' : l.line ? 'line' : 'area'] = l.at ? points[0] : points;
      } else if (kind === 'suggest') {
        const s = left.find((x) => x.key === key);
        if (s.area) s.area = points; else s.at = points[0];
      }
    }
    function remove(key) {
      const [kind, i, j] = at(key);
      if (kind === 'building') ov().buildings.splice(i, 1);
      else if (kind === 'solar') { ov().solar.panels.splice(i, 1); if (!ov().solar.panels.length) delete ov().solar; }
      else if (kind === 'window') ov().windows.splice(i, 1);
      else if (kind === 'energy') delete ov().energy_points[i];
      else if (kind === 'lamp') { const z = ov().zones[i]; z.lamps.splice(j, 1); if (!z.lamps.length) ov().zones.splice(i, 1); }
      else left = left.filter((s) => s.key !== key);
    }

    const roomSelect = (value, onPick) => choice([['', t('setup.pickRoom')], ...rooms()], value, onPick, { 'aria-label': t('setup.room') });
    const lightSelect = (value, onPick) => choice(lightOptions(value), value, onPick, { 'aria-label': t('board.light') });
    const again = (key, board) => el('button', { class: 'chip', type: 'button', onclick: () => {
      const { kind, points } = items().find((i) => i.key === key);
      const b = points.map((p) => p[0]);
      const dx = Math.max(...b) - Math.min(...b) + unit * 0.4;
      const over = Math.max(...b) + dx > W ? -1 : 1;
      const copy = points.map(([x, y]) => [Math.round(x + dx * over), y]);
      if (kind === 'window') { const w = ov().windows[at(key)[1]]; if (w.room) lastRoom = w.room; }
      board.pickTool(kind);
      board.add(copy);
    } }, t('board.again'));

    function inspect(key, board) {
      const [kind, i, j] = at(key);
      if (kind === 'building') { const b = ov().buildings[i]; return [textField(b.name, (v) => { board.act(() => { b.name = v; }); board.redraw(); }, { 'aria-label': t('setup.name') }),
        cfg.floorplans.length ? choice([['', t('setup.opensNoPlan')], ...cfg.floorplans.map((p) => [p.id, t('setup.opensPlan', { name: p.name })])], b.floorplan, (v) => board.act(() => { if (v) b.floorplan = v; else delete b.floorplan; }), { 'aria-label': t('setup.floorPlan') }) : null]; }
      if (kind === 'solar') return again(key, board);
      if (kind === 'window') { const w = ov().windows[i]; return [rooms().length ? roomSelect(w.room, (v) => board.act(() => { w.room = v; lastRoom = v; if (v) delete w.lights; })) : el('span', { class: 'muted small' }, t('setup.windowsNeedRooms')), again(key, board)]; }
      if (kind === 'energy') return choice(POINTS.map(([k, name]) => [k, t(name)]), i, (v) => { board.act(() => { const P = ov().energy_points; [P[i], P[v]] = [P[v], P[i]]; if (!P[i]) delete P[i]; }); board.select(`energy:${v}`); }, { 'aria-label': t('board.kind.energy') });
      if (kind === 'lamp') {
        const z = ov().zones[i], l = z.lamps[j];
        return [lightSelect(z.lights?.[0], (v) => { board.act(() => { z.lights = v ? [v, ...(z.lights ?? []).slice(1)] : []; if (v) z.name = label(store.get(v) ?? { entity_id: v }); }); board.refresh(); }),
          l.at ? choice([['point', t('board.lamp.point')], ['wall', t('board.lamp.wall')], ['ground', t('board.lamp.ground')]], l.type ?? 'point', (v) => board.act(() => { l.type = v; }), { 'aria-label': t('board.lampType') }) : null];
      }
      return suggested(key, board);
    }

    // One suggestion at a time: name what it is, then Add; or Skip.
    function suggested(key, board) {
      const s = left.find((x) => x.key === key);
      if (!s) return [];
      let picked = s.kind === 'window' ? lastRoom ?? '' : '';
      const add = el('button', { class: 'chip chip-primary', type: 'button', disabled: !picked, onclick: () => {
        board.act(() => {
          if (s.kind === 'window') { (ov().windows ??= []).push({ room: picked, area: s.area }); lastRoom = picked; }
          else {
            const made = addLamp(s.at, { size: s.size, type: s.type });
            const z = ov().zones[at(made)[1]];
            z.lights = [picked];
            z.name = label(store.get(picked) ?? { entity_id: picked });
          }
        });
        next(key, board);
      } }, t('board.addIt'));
      const pick = s.kind === 'window' ? roomSelect(picked, (v) => { picked = v; add.disabled = !v; }) : lightSelect('', (v) => { picked = v; add.disabled = !v; });
      return [el('strong', {}, t(s.kind === 'window' ? 'board.foundWindow' : 'board.foundLamp', { n: left.length })), pick, add,
        el('button', { class: 'chip', type: 'button', onclick: () => next(key, board) }, t('board.skip'))];
    }
    function next(key, board) {
      const i = left.findIndex((s) => s.key === key);
      left = left.filter((s) => s.key !== key);
      board.select(left[Math.min(i, left.length - 1)]?.key ?? null);
      if (!left.length) { board.pickTool('select'); board.say(t('board.allDone')); }
    }

    // What it will look like: the overview itself in the evening, with every lamp on.
    let shown = null;
    const look = el('button', { class: 'chip', type: 'button', 'aria-pressed': 'false', onclick: () => {
      if (shown) { shown.remove(); shown = null; } else { shown = preview(); board.stage.append(shown); }
      look.classList.toggle('is-active', !!shown);
      look.setAttribute('aria-pressed', String(!!shown));
    } }, t('board.preview'));

    const board = openBoard({
      title: t('setup.step.overview'), view: [0, 0, W, H], image: { src: picture(suggestions.length ? ov().lit_image : ov().image), x: 0, y: 0, w: W, h: H },
      state: { get: () => cfg.overview, set: (v) => { cfg.overview = v; } },
      items, tools, change, remove, inspect, extra: look,
    }, (dirty) => { if (dirty) changed(); render(); }, render);
    root.append(board.el);
    if (left.length) board.select(left[0].key); else if (tool) board.pickTool(tool);
    board.refresh();
    return board;
  }

  // The real overview, drawn from the config as it is now, in the evening with every
  // light on. The states are read once; nothing in it can be pressed.
  function preview() {
    const s2 = siteFrom(cfg, site);
    s2.asset = picture;
    const lit = new Set(s2.index.lights);
    // A window whose room has no lights yet, and a lamp without a light, show too.
    for (const z of s2.overview.zones) if (!z.lights.length) z.lights = ['light.preview'];
    for (const w of s2.overview.windows ?? []) if (!s2.index.rooms.get(w.room)?.lights.length) w.lights = ['light.preview'];
    lit.add('light.preview');
    const states = { get: (id) => (lit.has(id) ? { ...(store.get(id) ?? { entity_id: id, attributes: {} }), state: 'on' } : store.get(id)), all: () => store.all(), live: (id) => store.get(id), now: () => Date.now(), past: true, watch: (ids, fn) => { fn(); return () => {}; } };
    const view = createOverview({ site: s2, store: states, adapter: { call: async () => {} }, onOpenBuilding: () => {} });
    view.setDusk(1);
    view.el.classList.add('is-active');
    return el('div', { class: 'board-preview', inert: true }, view.el);
  }

  // Windows and lamps found in the picture with every lamp on, without those already drawn.
  async function find() {
    const ov = cfg.overview;
    const [lit, off] = await Promise.all([ov.lit_image, ov.night_image ?? ov.image].map((p) => loadPixels(picture(p), { max: 900, size: ov.size })));
    const [sx, sy] = lit.scale;
    const windows = (ov.windows ?? []).map((w) => w.area).filter((a) => a?.length > 2);
    const lamps = (ov.zones ?? []).flatMap((z) => z.lamps ?? []).map((l) => l.at).filter(Boolean);
    const near = Math.max(...ov.size) / 45;
    return findLights(lit, off).map((f) => (f.kind === 'window'
      ? { kind: 'window', area: f.area.map(([x, y]) => [Math.round(x * sx), Math.round(y * sy)]) }
      : { kind: 'lamp', at: [Math.round(f.at[0] * sx), Math.round(f.at[1] * sy)], size: Math.round(Math.max(f.size * sx, near * 0.7)), type: 'wall' }))
      .filter((f) => {
        const c = f.at ?? centroid(f.area);
        if (f.kind === 'lamp') return !lamps.some((l) => Math.hypot(l[0] - c[0], l[1] - c[1]) < near) && !windows.some((w) => inside(c, w));
        return !windows.some((w) => inside(c, w) || inside(centroid(w), f.area));
      });
  }

  async function suggest(status) {
    status.textContent = t('board.looking');
    try {
      const found = await find();
      status.textContent = found.length ? '' : t('board.nothing');
      if (found.length) open({ suggestions: found });
    } catch (e) {
      console.warn('PlanView Dash: could not read the picture', e);
      status.textContent = t('board.nothing');
    }
  }

  return { openOverviewBoard: open, suggest };
}

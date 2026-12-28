// Overview: the photo/render of the property with live light on it.
//
// Two stacked SVGs share the image's pixel coordinates:
//   lower: base image, a "hole" per building and a roof clone (darkened at night)
//   upper: light (never darkened): lamps, lit windows, solar glow, hit areas
//
// Light is drawn with additive (screen) blending, so it brightens what is under it
// the way real light does: a wall lamp washes the facade and pools on the ground,
// a lit room shows warm windows, producing solar panels glow green.

import { el, sv, pts, centroid, bbox, press, clamp, fmt, stripOf } from '../util.js';
import { zoneLevel, kw, noReading, roomTemp, heating, isOn } from '../entities.js';
import { t } from '../i18n.js';
import { mixColor, createTints, isColoured } from '../glow.js';
import { heatColour, heatScore } from '../heat.js';
import { createPhotoLight } from './photolight.js';
import { roomStatus, statusIds, isClosedCover } from '../status.js';
import { ICONS } from './floorplan.js';
import { createFlow } from './flow.js';
import { cameraMarkers, openCamera } from '../ui/camera.js';

export function createOverview({ site, store, adapter, onOpenBuilding }) {
  const ov = site.overview;
  const [W, H] = ov.size;
  const img = site.asset(ov.image);
  // Optional dusk render with every light off, same size and framing as the day image.
  // Used after sunset instead of darkening the day photo.
  const nightImg = ov.night_image ? site.asset(ov.night_image) : null;
  const vb = `0 0 ${W} ${H}`;
  const k = site.id.replace(/\W/g, '');

  // Day and night images stacked; CSS crossfades between them.
  const pictures = (clip) => [
    sv('image', { href: img, width: W, height: H, class: 'ov-img-day', 'clip-path': clip }),
    nightImg ? sv('image', { href: nightImg, width: W, height: H, class: 'ov-img-night', 'clip-path': clip }) : null,
  ];

  // ---------- lower layer
  const clips = ov.buildings.map((b) =>
    sv('clipPath', { id: `clip-${k}-${b.id}` }, sv('polygon', { points: pts(b.area) })));
  const lower = sv('svg', { viewBox: vb, class: 'ov-lower', 'aria-hidden': 'true' },
    sv('defs', {}, clips),
    pictures(null),
    ov.buildings.map((b) => sv('polygon', { class: 'ov-hole', 'data-b': b.id, points: pts(b.area) })),
    ov.buildings.map((b) => sv('g', { class: 'ov-roof', 'data-b': b.id }, pictures(`url(#clip-${k}-${b.id})`))),
    sv('rect', { class: 'ov-tint', width: W, height: H }),
  );
  // The picture with every lamp lit, shown through where a lamp or a window is on.
  const photo = createPhotoLight({ site, ov, k });
  if (photo) lower.append(photo.g);

  // ---------- shared paint
  const stop = (offset, color, opacity) => sv('stop', { offset, style: { stopColor: color, stopOpacity: String(opacity) } });
  const defs = sv('defs', {},
    sv('radialGradient', { id: `${k}-glow` }, stop('0', 'var(--glow-core)', 1), stop('0.22', 'var(--glow)', 0.8), stop('1', 'var(--glow)', 0)),
    sv('radialGradient', { id: `${k}-wash`, cy: '0.35', r: '0.6' }, stop('0', 'var(--glow-core)', 0.9), stop('0.35', 'var(--glow)', 0.55), stop('1', 'var(--glow)', 0)),
    sv('radialGradient', { id: `${k}-pool` }, stop('0', 'var(--glow)', 0.55), stop('1', 'var(--glow)', 0)),
    sv('linearGradient', { id: `${k}-window`, x1: '0', y1: '0', x2: '0', y2: '1' }, stop('0', 'var(--glow-core)', 0.95), stop('1', 'var(--glow)', 0.85)),
    sv('linearGradient', { id: `${k}-sweep`, x1: '0', y1: '0', x2: '1', y2: '0.4', gradientUnits: 'objectBoundingBox' },
      stop('0', 'var(--solar-core)', 0), stop('0.45', 'var(--solar-core)', 0), stop('0.5', 'var(--solar-core)', 0.7), stop('0.55', 'var(--solar-core)', 0), stop('1', 'var(--solar-core)', 0),
      sv('animateTransform', { attributeName: 'gradientTransform', type: 'translate', from: '-1 0', to: '1 0', dur: '5s', repeatCount: 'indefinite' })),
    sv('filter', { id: `${k}-soft`, x: '-50%', y: '-50%', width: '200%', height: '200%' }, sv('feGaussianBlur', { stdDeviation: '2.2' })),
    sv('filter', { id: `${k}-wide`, x: '-60%', y: '-60%', width: '220%', height: '220%' }, sv('feGaussianBlur', { stdDeviation: '5' })),
    sv('filter', { id: `${k}-bloom`, x: '-80%', y: '-80%', width: '260%', height: '260%' }, sv('feGaussianBlur', { stdDeviation: '9' })),
  );

  // Gradients in a lamp's own colour, made when a colour is first needed.
  const tint = createTints((sx, glow, coreC) => defs.append(
    sv('radialGradient', { id: `${k}-glow${sx}` }, stop('0', coreC, 1), stop('0.22', glow, 0.8), stop('1', glow, 0)),
    sv('radialGradient', { id: `${k}-wash${sx}`, cy: '0.35', r: '0.6' }, stop('0', coreC, 0.9), stop('0.35', glow, 0.55), stop('1', glow, 0)),
    sv('radialGradient', { id: `${k}-pool${sx}` }, stop('0', glow, 0.55), stop('1', glow, 0)),
    sv('linearGradient', { id: `${k}-window${sx}`, x1: '0', y1: '0', x2: '0', y2: '1' }, stop('0', coreC, 0.95), stop('1', glow, 0.85))));
  // Repaint a group's glows in the colour of its lights.
  const paint = (g, ids) => {
    const c = tint(mixColor(ids.map((id) => store.get(id)).filter(Boolean)));
    for (const n of g.querySelectorAll('[data-paint]')) n.setAttribute('fill', `url(#${k}-${n.dataset.paint}${c.suffix})`);
    for (const n of g.querySelectorAll('.ov-lamp-core')) n.style.fill = c.core ?? '';
    for (const n of g.querySelectorAll('.ov-lamp-strip')) { n.style.setProperty('--lamp', c.glow ?? ''); n.style.setProperty('--lamp-core', c.core ?? ''); }
    for (const n of g.querySelectorAll('.ov-window-bloom')) n.style.fill = c.glow ?? '';
  };

  // How strongly a window or a zone shines. With the all-lights-on picture the light comes
  // from there in the evening, and what is drawn is only a little glow on top. A coloured
  // lamp is drawn: the picture only knows warm white.
  function shineAt(g, lv, inPhoto, ids) {
    const coloured = ids.some((id) => isColoured(store.get(id)));
    const real = !!inPhoto && !coloured;
    inPhoto?.(coloured ? 0 : lv);
    g.style.opacity = real ? `calc(${lv.toFixed(3)} * (1 - 0.7 * var(--dusk, 0)))` : String(lv);
  }

  // ---------- windows: warm when a light in the room behind them is on
  // By day the drawn light is faint against a bright picture: a lit lamp gets a ring and a
  // lit window an outline, which give way to the light itself as it gets dark.
  const dayG = sv('g', { class: 'ov-daymarks' });
  const dayMark = (node, ids) => {
    dayG.append(node);
    return (on) => {
      node.classList.toggle('is-on', on);
      node.style.color = tint(mixColor(ids.map((id) => store.get(id)).filter(Boolean))).glow ?? '';
    };
  };
  const windowsG = sv('g', { class: 'ov-windows' });
  for (const w of ov.windows ?? []) {
    const lights = windowLights(site, w);
    if (!lights.length) continue;
    const g = sv('g', { class: 'ov-window' },
      sv('polygon', { points: pts(w.area), filter: `url(#${k}-bloom)`, class: 'ov-window-bloom' }),
      sv('polygon', { points: pts(w.area), fill: `url(#${k}-window)`, 'data-paint': 'window', filter: `url(#${k}-soft)` }));
    windowsG.append(g);
    const mark = dayMark(sv('polygon', { points: pts(w.area) }), lights);
    const inPhoto = photo?.window(w);
    // Closed blinds or curtains in the room let only a little light out.
    const covers = site.index.rooms.get(w.room)?.status?.cover ?? [];
    store.watch([...lights, ...covers], () => {
      const shut = covers.length && covers.every((id) => isClosedCover(store.get(id)));
      const lv = zoneLevel(store, lights) * (shut ? 0.25 : 1);
      shineAt(g, lv, inPhoto, lights);
      mark(lv > 0);
      paint(g, lights);
    });
  }

  // ---------- lamps per zone
  const lampsG = sv('g', { class: 'ov-glows' });
  const zoneBtns = new Map(); // zone id → its tappable lamps, for their on/off state
  const zoneDraws = []; // run again once the tappable lamps exist
  for (const z of ov.zones) {
    const g = sv('g', { class: 'ov-zone', 'data-zone': z.id }, z.lamps.map((l) => lampShape(l, k)));
    lampsG.append(g);
    const mark = dayMark(sv('g', {}, z.lamps.map((l) => {
      const strip = stripOf(l);
      if (strip) return sv(strip.kind === 'line' ? 'polyline' : 'polygon', { points: pts(strip.points) });
      const r = clamp((l.size ?? 30) * 0.3, 6, 14);
      return [sv('circle', { cx: l.at[0], cy: l.at[1], r }), sv('circle', { class: 'ov-daydot', cx: l.at[0], cy: l.at[1], r: r * 0.45 })];
    })), z.lights);
    const inPhoto = photo?.lamps(z.lamps);
    const draw = () => {
      const lv = zoneLevel(store, z.lights);
      shineAt(g, lv, inPhoto, z.lights);
      mark(lv > 0);
      g.classList.toggle('is-on', lv > 0);
      // Every light in the zone not responding: read out as such, not as off.
      const dead = z.lights.length > 0 && z.lights.every((id) => noReading(store.get(id)));
      g.classList.toggle('is-silent', dead);
      for (const b of zoneBtns.get(z.id) ?? []) {
        b.setAttribute('aria-pressed', String(lv > 0));
        b.classList.toggle('is-silent', dead);
        if (dead) b.setAttribute('aria-description', t('status.unavailable')); else b.removeAttribute('aria-description');
      }
      paint(g, z.lights);
    };
    zoneDraws.push(draw);
    store.watch(z.lights, draw);
  }

  // ---------- solar: green glow scaled by current production
  const solarG = sv('g', { class: 'ov-solar' });
  let chip = null; // kW label, drawn outside the additive layer so it stays readable
  const solar = ov.solar;
  const pvId = solar?.entity ?? site.energy.pv_power;
  if (solar?.panels?.length && pvId) {
    const peak = solar.peak_kw ?? 5;
    const glow = sv('g', { class: 'ov-solar-glow' },
      solar.panels.map((p) => sv('polygon', { points: pts(p), filter: `url(#${k}-bloom)` })));
    const edge = sv('g', { class: 'ov-solar-edge' }, solar.panels.map((p) => sv('polygon', { points: pts(p) })));
    const sweep = sv('g', { class: 'ov-solar-sweep' }, solar.panels.map((p) => sv('polygon', { points: pts(p), fill: `url(#${k}-sweep)` })));
    const biggest = solar.panels.reduce((a, b) => (area(b) > area(a) ? b : a));
    const [lx, ly] = solar.label ?? centroid(biggest);
    const chipText = sv('text', { x: lx, y: ly - 20, 'text-anchor': 'middle' });
    const chipBg = sv('rect', { y: ly - 44, height: 34, rx: 17 });
    chip = sv('g', { class: 'ov-solar-chip' }, chipBg, chipText);
    solarG.append(glow, sweep, edge);
    store.watch([pvId], () => {
      const p = kw(store, pvId) ?? 0;
      const lv = p > 0.02 ? clamp(0.3 + 0.7 * (p / peak), 0.3, 1) : 0;
      solarG.style.opacity = String(lv);
      solarG.classList.toggle('is-on', lv > 0);
      chip.style.opacity = lv > 0 ? '1' : '0';
      chipText.textContent = t('overview.solar', { kw: fmt(p, 1, site.locale) });
      const w = chipText.textContent.length * 11 + 30;
      chipBg.setAttribute('x', lx - w / 2);
      chipBg.setAttribute('width', w);
    });
  }

  // ---------- hit areas
  const hits = sv('g', { class: 'ov-hits' });
  for (const b of ov.buildings) {
    const [cx, cy] = centroid(b.area);
    const tappable = b.floorplan || site.index.rooms.has(`building:${b.id}`);
    const label = b.floorplan ? t('overview.openPlan', { name: b.name }) : b.name;
    const poly = sv('polygon', {
      class: 'ov-bld', 'data-building': b.id, points: pts(b.area), tabindex: tappable ? 0 : null,
      role: tappable ? 'button' : null, 'aria-label': label,
    });
    const tag = sv('g', { class: 'ov-tag', transform: `translate(${cx} ${cy})` },
      sv('rect', { x: -label.length * 4.3 - 14, y: -15, width: label.length * 8.6 + 28, height: 30, rx: 15 }),
      sv('text', { 'text-anchor': 'middle', y: 5 }, label));
    const grp = sv('g', { class: 'ov-bgroup' }, poly, tag);
    if (tappable) {
      grp.addEventListener('click', () => onOpenBuilding(b));
      poly.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenBuilding(b); } });
    }
    hits.append(grp);
  }
  const zoneHits = sv('g', { class: 'ov-zonehits' });
  for (const z of ov.zones) {
    for (const [li, l] of z.lamps.entries()) {
      const strip = stripOf(l);
      const button = { 'data-drag': 'lamp', 'data-zone': z.id, 'data-lamp': li, tabindex: 0, role: 'button', 'aria-label': t('overview.toggle', { name: z.name }), 'aria-pressed': String(zoneLevel(store, z.lights) > 0) };
      // A strip is tapped anywhere along it, or anywhere on its surface.
      const c = strip ? sv(strip.kind === 'line' ? 'polyline' : 'polygon', { class: `ov-zonehit ov-striphit is-${strip.kind}`, points: pts(strip.points), style: `--w:${Math.max(stripWidth(l) * 2, 18)}`, ...button },
        sv('title', {}, t('overview.toggleHint', { name: z.name })))
        : sv('circle', { class: 'ov-zonehit', cx: l.at[0], cy: l.at[1], r: Math.max(l.size * 0.5, 16), ...button },
        sv('title', {}, t('overview.toggleHint', { name: z.name })));
      zoneBtns.set(z.id, [...(zoneBtns.get(z.id) ?? []), c]);
      press(c, () => toggleZone(z));
      zoneHits.append(c);
    }
  }
  zoneDraws.forEach((draw) => draw());

  // ---------- warm or cold: the building's temperature at its top, and the heat view, which
  // colours the buildings like the rooms on a floor plan (heat.js)
  const heatG = sv('g', { class: 'ov-heat' });
  const chipsG = sv('g', { class: 'ov-temps' });
  const badgePlace = new Map(); // building id -> its chip, which the badge below stands beside
  let hasHeat = false;
  for (const b of ov.temperature === false ? [] : ov.buildings) {
    const rooms = [...site.index.rooms.values()].filter((r) => !r.hidden && !r.device && ((b.floorplan && r.plan === b.floorplan) || r.building === b.id));
    const warm = rooms.filter((r) => r.climate || r.temperature);
    if (!warm.length) continue;
    hasHeat = true;
    // Without windows drawn on this building the picture cannot show that lamps are on inside.
    const ids = new Set(rooms.map((r) => r.id));
    const lights = (ov.windows ?? []).some((w) => ids.has(w.room)) ? [] : [...new Set(rooms.flatMap((r) => r.lights.map((l) => l.entity)))];
    const poly = hits.querySelector(`[data-building="${b.id}"]`);
    const tintP = sv('polygon', { points: pts(b.area) });
    heatG.append(tintP);
    const [cx] = centroid(b.area);
    const y = Math.max(20, bbox([b.area]).y);
    const rect = sv('rect', { y: -15, height: 30, rx: 15 });
    const flame = sv('path', { class: 'ov-temp-flame', d: 'M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 1-3-1-5 1-9z' });
    const text = sv('text', { y: 6, 'text-anchor': 'middle' });
    const lampDot = sv('circle', { class: 'ov-temp-lamp', r: 5 });
    const lampN = sv('text', { y: 6, 'text-anchor': 'middle' });
    const chipG = sv('g', { class: 'ov-temp', transform: `translate(${cx} ${y})` }, rect, flame, text, lampDot, lampN);
    chipsG.append(chipG);
    const place = { width: 0, moved: null };
    badgePlace.set(b.id, place);
    store.watch([...warm.flatMap((r) => [r.climate, r.temperature]), ...lights], () => {
      const temps = warm.map((r) => roomTemp(store, r)).filter((v) => v != null);
      const scores = warm.map((r) => heatScore(store, r, site)).filter((v) => v != null);
      const hot = warm.some((r) => heating(store, r));
      const lit = lights.filter((id) => isOn(store.get(id))).length;
      const mean = (list) => list.reduce((a, v) => a + v, 0) / list.length;
      tintP.style.fill = heatColour(scores.length ? mean(scores) : null, 0.6);
      const said = temps.length ? `${fmt(mean(temps), 1, site.locale)}°` : '';
      chipG.style.display = said || lit ? '' : 'none';
      // Laid out from the left: flame, temperature, lamp, number of lamps on.
      const tw = said.length * 10.2, nw = lit ? 22 + String(lit).length * 10.2 : 0, fw = hot ? 18 : 0;
      const width = said || lit ? fw + tw + nw + 22 : 0;
      let x = -width / 2 + 11;
      flame.style.display = hot ? '' : 'none';
      flame.setAttribute('transform', `translate(${x - 4} -11) scale(0.9)`);
      x += fw;
      text.textContent = said;
      text.setAttribute('x', x + tw / 2);
      x += tw;
      lampDot.style.display = lampN.style.display = lit ? '' : 'none';
      lampDot.setAttribute('cx', x + 12);
      lampN.textContent = lit || '';
      lampN.setAttribute('x', x + 20 + (nw - 22) / 2 + 1);
      rect.setAttribute('x', -width / 2);
      rect.setAttribute('width', width);
      if (width !== place.width) { place.width = width; place.moved?.(); }
      const words = [said, hot ? t('overview.heating') : '', lit ? t('overview.lit', { n: lit }) : ''].filter(Boolean).join(', ');
      if (words) poly?.setAttribute('aria-description', words); else poly?.removeAttribute('aria-description');
    });
  }

  // ---------- a badge on each building with an alarm, or doors, windows or locks open
  const badgesG = sv('g', { class: 'ov-badges' });
  for (const b of ov.buildings) {
    const rooms = [...site.index.rooms.values()].filter((r) => (b.floorplan && r.plan === b.floorplan) || r.building === b.id);
    const ids = rooms.flatMap(statusIds);
    if (!ids.length) continue;
    const [cx] = centroid(b.area);
    const box = bbox([b.area]);
    const r = Math.max(14, Math.min(24, box.w / 12));
    const badge = sv('g', { class: 'ov-badge' });
    const beside = badgePlace.get(b.id);
    const place = () => badge.setAttribute('transform', `translate(${cx + (beside?.width ? beside.width / 2 + r + 6 : 0)} ${box.y + r * 0.2})`);
    if (beside) beside.moved = place;
    place();
    badgesG.append(badge);
    store.watch(ids, () => {
      const st = rooms.map((room) => roomStatus(store, room));
      const alarms = st.reduce((n, s) => n + s.alarms.length, 0);
      const open = st.reduce((n, s) => n + s.open.length + s.unlocked.length, 0);
      if (!alarms && !open) { badge.replaceChildren(); return; }
      badge.setAttribute('class', `ov-badge ${alarms ? 'is-alarm' : 'is-open'}`);
      const onlyWindows = st.every((s) => s.open.every((id) => store.get(id)?.attributes?.device_class === 'window') && !s.unlocked.length);
      const glyph = alarms ? ICONS.alarm : onlyWindows ? ICONS.window : ICONS.door;
      const icon = sv('g', { transform: `translate(${-r * 0.62} ${-r * 0.62}) scale(${(r * 1.24) / 24})` }, sv('path', { d: glyph }));
      const n = alarms || open;
      badge.replaceChildren(sv('circle', { r }), icon,
        n > 1 ? sv('g', { transform: `translate(${r * 0.85} ${-r * 0.75})` }, sv('circle', { r: r * 0.55, class: 'ov-badge-count' }), sv('text', { 'text-anchor': 'middle', y: r * 0.22, 'font-size': r * 0.7 }, String(n))) : null);
    });
  }

  // Cameras on the overview picture (ui/camera.js).
  const cams = (ov.cameras ?? []).filter((c) => c?.entity && Array.isArray(c.at));
  const camsG = cameraMarkers({ cams, unit: Math.max(W, H) / 90, store, site,
    onOpen: (i) => openCamera({ site, store, adapter, ids: cams.map((c) => c.entity), index: i }) });

  const upper = sv('svg', { viewBox: vb, class: 'ov-upper' },
    defs, heatG, windowsG, solarG, lampsG, dayG, createFlow({ site, store, ov, size: [W, H] }), chip, chipsG, badgesG, hits, zoneHits, camsG);

  const weather = el('div', { class: 'ov-wx', 'aria-hidden': 'true' });
  const root = el('div', { class: `view ov${nightImg ? ' has-night-image' : ''}`, style: { aspectRatio: `${W} / ${H}` } }, lower, weather, upper);

  function toggleZone(z) {
    const on = zoneLevel(store, z.lights) > 0;
    adapter.call('homeassistant', on ? 'turn_off' : 'turn_on', { entity_id: z.lights });
  }

  // ---------- framing
  // 'meet' shows the whole image. 'slice' fills the stage (wall screens) and crops
  // around everything the config places on the image, so no lamp or building falls
  // outside the frame when the screen's shape differs from the photo's.
  const placed = [
    ...ov.buildings.map((b) => b.area),
    ...ov.zones.flatMap((z) => z.lamps.map((l) => stripOf(l)?.points ?? [l.at])),
    ...cams.map((c) => [c.at]),
    ...(ov.solar?.panels ?? []),
    ...(ov.windows ?? []).map((w) => w.area),
  ];
  const content = placed.length ? bbox(placed) : { x: 0, y: 0, w: W, h: H };
  let fit = 'meet';
  function frame() {
    let box = `0 0 ${W} ${H}`;
    let par = 'xMidYMid meet';
    const r = root.getBoundingClientRect();
    const aspect = r.width / r.height;
    const vw = aspect < W / H ? H * aspect : W;
    const vh = aspect < W / H ? H : W / aspect;
    // Crop only while everything placed on the image still fits; otherwise show it whole.
    const fits = content.w <= vw * 1.02 && content.h <= vh * 1.02;
    if (fit === 'slice' && r.width > 0 && r.height > 0 && fits) {
      const x0 = clamp(content.x + content.w / 2 - vw / 2, 0, W - vw);
      const y0 = clamp(content.y + content.h / 2 - vh / 2, 0, H - vh);
      box = `${x0.toFixed(1)} ${y0.toFixed(1)} ${vw.toFixed(1)} ${vh.toFixed(1)}`;
      par = 'xMidYMid slice';
    }
    for (const s of [lower, upper]) { s.setAttribute('viewBox', box); s.setAttribute('preserveAspectRatio', par); }
  }
  if ('ResizeObserver' in window) new ResizeObserver(frame).observe(root);

  return {
    el: root,
    svg: upper,
    hasHeat,
    setHeat(on) { root.classList.toggle('is-heat', on); },
    setNight(night) { this.setDusk(night ? 1 : 0); },
    // 0 = day, 1 = evening; in between while the sun sets.
    setDusk(level) {
      root.style.setProperty('--dusk', String(clamp(level, 0, 1).toFixed(3)));
      root.classList.toggle('is-night', level >= 0.5);
    },
    // Home Assistant weather state → a light veil of cloud, fog, rain or snow.
    setWeather(state) {
      const wx = { rainy: 'rain', pouring: 'rain', 'lightning-rainy': 'rain', snowy: 'snow', 'snowy-rainy': 'snow', cloudy: 'cloudy', fog: 'fog' }[state];
      if (wx && ov.weather_effects !== false) weather.dataset.wx = wx; else delete weather.dataset.wx;
    },
    setFit(mode) { fit = mode; frame(); },
    lift(buildingId) {
      root.querySelectorAll(`[data-b="${buildingId}"]`).forEach((n) => n.classList.add('is-lifted'));
      root.classList.add('is-lifting');
    },
    drop() {
      root.querySelectorAll('.is-lifted').forEach((n) => n.classList.remove('is-lifted'));
      root.classList.remove('is-lifting');
    },
  };
}

// One lamp, by type. Sizes are in image pixels.
//   wall:   fixture on a facade, washes the wall and pools on the ground below
//   ground: flood or deck light, a flat pool of light
//   point:  round glow (default)
const stripWidth = (l) => (Number(l.width) > 0 ? Number(l.width) : 6);

function lampShape(l, k) {
  const strip = stripOf(l);
  if (strip) {
    // An LED strip: a blurred line with a bright thread, or a softly lit surface.
    const w = stripWidth(l);
    if (strip.kind === 'line') {
      return sv('g', { class: 'ov-lamp ov-lamp-strip is-line' },
        sv('polyline', { class: 'ov-strip-bloom', points: pts(strip.points), 'stroke-width': w * 2.4, filter: `url(#${k}-wide)` }),
        sv('polyline', { class: 'ov-strip-bloom', points: pts(strip.points), 'stroke-width': w, filter: `url(#${k}-soft)` }),
        sv('polyline', { class: 'ov-strip-thread', points: pts(strip.points), 'stroke-width': Math.max(1.2, w * 0.3) }));
    }
    return sv('g', { class: 'ov-lamp ov-lamp-strip is-area' },
      sv('polygon', { class: 'ov-strip-bloom', points: pts(strip.points), 'stroke-width': w, filter: `url(#${k}-wide)` }),
      sv('polygon', { class: 'ov-strip-face', points: pts(strip.points), filter: `url(#${k}-soft)` }));
  }
  const [x, y] = l.at;
  const s = l.size ?? 30;
  const core = sv('circle', { cx: x, cy: y, r: Math.max(1.6, s * 0.07), class: 'ov-lamp-core' });
  if (l.type === 'wall') {
    return sv('g', { class: 'ov-lamp ov-lamp-wall' },
      sv('ellipse', { class: 'ov-wash', cx: x, cy: y + s * 0.5, rx: s * 1.15, ry: s * 1.7, fill: `url(#${k}-wash)`, 'data-paint': 'wash', filter: `url(#${k}-wide)` }),
      sv('ellipse', { cx: x, cy: y + s * 2.1, rx: s * 1.7, ry: s * 0.6, fill: `url(#${k}-pool)`, 'data-paint': 'pool', filter: `url(#${k}-soft)` }),
      sv('circle', { cx: x, cy: y, r: s * 0.5, fill: `url(#${k}-glow)`, 'data-paint': 'glow' }),
      core);
  }
  if (l.type === 'ground') {
    return sv('g', { class: 'ov-lamp ov-lamp-ground' },
      sv('ellipse', { cx: x, cy: y, rx: s * 1.6, ry: s * 0.75, fill: `url(#${k}-pool)`, 'data-paint': 'pool' }),
      sv('circle', { cx: x, cy: y, r: s * 0.45, fill: `url(#${k}-glow)`, 'data-paint': 'glow' }),
      core);
  }
  return sv('g', { class: 'ov-lamp' }, sv('circle', { cx: x, cy: y, r: s * 1.4, fill: `url(#${k}-glow)`, 'data-paint': 'glow' }), core);
}

// A window lights up from its room's lights, or from lights listed on the window itself.
function windowLights(site, w) {
  if (w.lights) return w.lights;
  const room = site.index.rooms.get(w.room);
  return room ? room.lights.map((l) => l.entity) : [];
}

function area(poly) {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i]; const [x1, y1] = poly[(i + 1) % poly.length];
    a += x0 * y1 - x1 * y0;
  }
  return Math.abs(a / 2);
}

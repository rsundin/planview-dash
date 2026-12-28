// Energy flow on the overview picture: one line for each real flow, from where the power
// comes from to where it goes, in the colour of the source (sun, battery, grid). Wider
// and faster with more power, with the kilowatts on the line. Solar charging the
// battery runs straight from the roof to the battery, not through the house.
//
// A line has its own kilowatts only when they say something the labels at its ends do not:
// when the source goes several ways and the receiver is fed from several sources.
//
// Round the house a ring shows what it uses, as large as the use, in the colours of where
// it comes from. The battery's label has a gauge. Lines from the grid take the colour of
// the electricity price now, when there is one.
//
// Labels at the battery, the grid, the car charger and the house say what each one does
// ("Selling 2.4 kW"). The solar panels have their own kW label (overview.js).
//
// Points on the picture come from overview.energy_points { house, grid, battery,
// charger }, each [x, y] in image pixels, placed in the setup guide. Without them the
// house is the middle of the building under the solar panels (or the first building)
// and the grid comes in from the bottom edge below it; battery and charger need a
// point to be drawn. The split itself is in power.js.

import { sv, centroid, inside, clamp, fmt } from '../util.js';
import { t } from '../i18n.js';
import { MIN_KW, powerIds, readPower, splitPower, kwText } from '../power.js';
import { priceNow, priceLevel, priceSlots, slotAt } from '../entities.js';

export function createFlow({ site, store, ov, size: [W, H] }) {
  const E = site.energy ?? {};
  const P = ov.energy_points ?? {};
  const g = sv('g', { class: 'ov-flow', 'aria-hidden': 'true' });
  if (ov.energy_flow === false) return g;

  const panels = ov.solar?.panels ?? [];
  const solarAt = panels.length ? centroid(panels.reduce((a, b) => (a.length >= b.length ? a : b))) : null;
  const home = ov.buildings.find((b) => solarAt && inside(solarAt, b.area)) ?? ov.buildings[0];
  const house = P.house ?? (home ? centroid(home.area) : [W / 2, H / 2]);
  const pvId = ov.solar?.entity ?? E.pv_power;

  // Only the parts this site has, at a point on the picture.
  const at = {
    house,
    solar: pvId && solarAt,
    grid: E.grid_power && (P.grid ?? [house[0], H - H * 0.02]),
    battery: E.battery_power && P.battery,
    car: E.charger_power && P.charger,
  };
  const ids = powerIds({ ...E, pv_power: pvId });
  if (!ids.length) return g;
  // The electricity price now goes in the grid's label, coloured cheap, middling or dear.
  const price = at.grid && E.price?.entity && E.price.flow !== false ? E.price : null;
  if (price) ids.push(price.entity);

  const lines = sv('g'), tags = sv('g');
  // What the house uses: a glow that grows with it, and an arc for each source.
  const use = sv('g', { class: 'ov-use', transform: `translate(${house[0]} ${house[1]})` });
  const useId = `use-${site.id.replace(/\W/g, '')}`;
  const useGlow = sv('circle', { class: 'ov-use-glow', fill: `url(#${useId})` });
  const useArcs = ['solar', 'battery', 'grid'].map((k) => [k, sv('circle', { class: `ov-use-arc is-${k}`, pathLength: 100, transform: 'rotate(-90)' })]);
  use.append(sv('defs', {}, sv('radialGradient', { id: useId }, sv('stop', { offset: '0.3', 'stop-color': '#fff', 'stop-opacity': '0.34' }), sv('stop', { offset: '1', 'stop-color': '#fff', 'stop-opacity': '0' }))), useGlow, ...useArcs.map(([, a]) => a));
  g.append(use, lines, tags);

  // One line per source -> sink pair, made once and switched on and off.
  const PAIRS = [['solar', 'house'], ['solar', 'car'], ['solar', 'battery'], ['solar', 'grid'],
    ['battery', 'house'], ['battery', 'car'], ['battery', 'grid'],
    ['grid', 'house'], ['grid', 'car'], ['grid', 'battery']];
  const pairs = new Map();
  for (const [from, to] of PAIRS) {
    if (!at[from] || !at[to]) continue;
    const { d, mid } = bow(at[from], at[to], from === 'solar' && to === 'grid' ? 0.1 : 0.18);
    const track = sv('path', { class: 'ov-flow-track', d });
    const dots = sv('path', { class: 'ov-flow-dots', d });
    const line = sv('g', { class: `ov-flow-line is-${from}`, 'data-flow': `${from}>${to}` }, track, dots);
    const tag = label(mid, `is-${from}`);
    lines.append(line);
    tags.append(tag.g);
    pairs.set(`${from}>${to}`, { line, track, dots, tag });
  }

  // What each end is doing, next to its point.
  const ends = {};
  for (const k of ['battery', 'grid', 'car', 'house']) {
    if (!at[k]) continue;
    const [x, y] = at[k];
    const dot = sv('circle', { class: `ov-flow-end is-${k}`, 'data-end': k, cx: x, cy: y, r: 8 });
    const below = k === 'house' || y < 60;
    const tag = label([x, below ? y + 38 : y - 36], `is-${k}`);
    tag.g.dataset.end = k;
    tags.append(dot, tag.g);
    ends[k] = { dot, tag };
  }

  const draw = () => {
    const p = readPower(store, E, pvId);
    const split = splitPower(p);
    const flows = new Map(split.map((f) => [`${f.from}>${f.to}`, f.kw]));
    const priced = price ? priceNow(store, price, new Date(store.now())) : null;
    const dear = priced == null ? null : priceLevel(priced, price, site.currency);
    for (const [key, el] of pairs) {
      const v = flows.get(key) ?? 0;
      const on = v >= MIN_KW;
      el.line.classList.toggle('is-on', on);
      const [from, to] = key.split('>');
      const says = on && split.filter((f) => f.from === from).length > 1 && split.filter((f) => f.to === to).length > 1;
      el.tag.g.classList.toggle('is-on', says);
      if (from === 'grid' && dear) el.line.dataset.price = dear; else delete el.line.dataset.price;
      if (!on) continue;
      const w = clamp(3 + v * 1.4, 3, 10);
      // More power: dots closer together as well as faster.
      const gap = clamp(34 - v * 2.5, 18, 34);
      el.track.style.strokeWidth = `${w}px`;
      el.dots.style.strokeWidth = `${w + 3}px`;
      el.dots.style.setProperty('--gap', gap.toFixed(1));
      // 3 s per loop at a trickle, down to 0.5 s at 5 kW and more
      el.dots.style.animationDuration = `${clamp((3 / (1 + v)) * (gap / 26), 0.5, 3).toFixed(2)}s`;
      if (says) el.tag.set('', kwText(v, site.locale));
    }
    const used = p.house ?? 0;
    use.classList.toggle('is-on', used >= MIN_KW);
    if (used >= MIN_KW) {
      const r = clamp(20 + 16 * Math.sqrt(used), 24, 72);
      useGlow.setAttribute('r', (r * 1.7).toFixed(1));
      const into = split.filter((f) => f.to === 'house');
      const all = into.reduce((a, f) => a + f.kw, 0);
      let from = 0;
      for (const [k, arc] of useArcs) {
        const part = all ? ((into.find((f) => f.from === k)?.kw ?? 0) / all) * 100 : 0;
        arc.setAttribute('r', r.toFixed(1));
        arc.style.strokeDasharray = part > 99.5 ? 'none' : `${Math.max(0, part - 2).toFixed(1)} 100`;
        arc.style.strokeDashoffset = (-from).toFixed(1);
        arc.style.display = part > 0.5 ? '' : 'none';
        if (k === 'grid' && dear) arc.dataset.price = dear; else delete arc.dataset.price;
        from += part;
      }
    }
    const soc = E.battery_soc ? store.get(E.battery_soc)?.state : null;
    const socText = soc != null && Number.isFinite(+soc) ? `${Math.round(+soc)} %` : '';
    // A part with no reading says so at its point instead of looking idle.
    const quiet = (k) => [t(`flow.part.${k}`), t('status.unavailable')];
    const text = {
      battery: p.silent.includes('battery') ? quiet('battery') : Math.abs(p.battery ?? 0) >= MIN_KW
        ? [t(p.battery > 0 ? 'flow.batteryOut' : 'flow.batteryIn'), kwText(Math.abs(p.battery), site.locale), socText]
        : [socText ? '' : t('flow.battery'), '', socText],
      grid: p.silent.includes('grid') ? quiet('grid') : Math.abs(p.grid ?? 0) >= MIN_KW ? [t(p.grid > 0 ? 'flow.buying' : 'flow.selling'), kwText(Math.abs(p.grid), site.locale)] : [t('flow.part.grid'), ''],
      car: p.silent.includes('car') ? quiet('car') : (p.car ?? 0) >= MIN_KW ? [t('flow.carCharging'), kwText(p.car, site.locale)] : null,
      house: (p.house ?? 0) >= MIN_KW ? [t('flow.house'), kwText(p.house, site.locale)] : null,
    };
    if (text.grid) text.grid[3] = priced == null ? null : { text: priceText(priced, site), level: dear };
    if (ends.battery) ends.battery.tag.charge(p.silent.includes('battery') || !socText ? null : clamp(+soc, 0, 100));
    for (const [k, end] of Object.entries(ends)) {
      const v = text[k];
      const on = !!v && !!(v[1] || v[2] || v[3]);
      end.dot.classList.toggle('is-on', on);
      end.tag.g.classList.toggle('is-on', on);
      end.tag.g.classList.toggle('is-silent', p.silent.includes(k));
      if (on) end.tag.set(...v);
    }
  };
  store.watch(ids, draw);

  // A new price slot can start without the price entity changing: look again every 30 s.
  if (price) {
    let slot = null, seen = false;
    const timer = setInterval(() => {
      if (g.isConnected) seen = true;
      else if (seen) { clearInterval(timer); return; } // the picture was rebuilt
      if (store.past) return;
      const at = new Date();
      const now = slotAt(priceSlots(store, price, at), at.getTime())?.start ?? null;
      if (now !== slot) { slot = now; draw(); }
    }, 30000);
  }

  return g;

  // A pill with a word, a value and an optional extra, centred on [x, y] and kept on the picture.
  function label([x, y], cls) {
    const rect = sv('rect', { height: 30, rx: 15, y: -15 });
    const word = sv('tspan', { class: 'ov-flow-word' });
    const value = sv('tspan', { class: 'ov-flow-kw' });
    const extra = sv('tspan', { class: 'ov-flow-extra' });
    const sep = sv('tspan', { class: 'ov-flow-extra' });
    const cost = sv('tspan', { class: 'ov-flow-price' });
    const text = sv('text', { 'text-anchor': 'middle', y: 6 }, word, value, extra, sep, cost);
    const cell = sv('rect', { class: 'ov-gauge-cell', y: -7, width: 26, height: 14, rx: 3 });
    const level = sv('rect', { class: 'ov-gauge-level', y: -5, height: 10, rx: 1.5 });
    const gauge = sv('g', { class: 'ov-gauge' }, cell, level, sv('rect', { class: 'ov-gauge-tip', x: 26.5, y: -3, width: 2.5, height: 6, rx: 1 }));
    gauge.style.display = 'none';
    const gg = sv('g', { class: `ov-flow-tag ${cls}` }, rect, gauge, text);
    let shown = null, room = 0, last = 0;
    const fit = (textWidth) => {
      last = textWidth;
      const width = textWidth + 24 + room;
      text.setAttribute('x', room / 2);
      gauge.setAttribute('transform', `translate(${(-width / 2 + 11).toFixed(1)} 0)`);
      rect.setAttribute('x', (-width / 2).toFixed(1));
      rect.setAttribute('width', width.toFixed(1));
      const cx = clamp(x, width / 2 + 4, W - width / 2 - 4), cy = clamp(y, 19, H - 19);
      gg.setAttribute('transform', `translate(${cx.toFixed(1)} ${cy.toFixed(1)})`);
    };
    return {
      g: gg,
      // The battery's gauge: how full, red when nearly empty; null hides it.
      charge(v) {
        const want = v == null ? 0 : 35;
        gauge.style.display = v == null ? 'none' : '';
        level.setAttribute('width', (((v ?? 0) / 100) * 22).toFixed(1));
        level.setAttribute('x', 2);
        gauge.dataset.level = v < 20 ? 'low' : v < 50 ? 'mid' : 'high';
        if (want !== room) { room = want; fit(last); }
      },
      set(w, v, x2 = '', pr = null) {
        // Unchanged text needs no new measurement (which makes the browser lay out the page).
        const key = `${w}|${v}|${x2}|${pr?.text}|${pr?.level}`;
        if (key === shown) return;
        shown = key;
        word.textContent = w ? `${w}${v ? ' ' : ''}` : '';
        value.textContent = v;
        extra.textContent = x2 ? `${w || v ? ' · ' : ''}${x2}` : '';
        sep.textContent = pr ? '\u00a0·\u00a0' : '';
        cost.textContent = pr?.text ?? '';
        if (pr?.level) gg.dataset.price = pr.level; else delete gg.dataset.price;
        // A guess first (Barlow about 8 px a character, IBM Plex Mono 10 px), then the
        // measured width once the label is on the page.
        fit((word.textContent.length + extra.textContent.length + sep.textContent.length) * 8 + (v.length + cost.textContent.length) * 10.2);
        requestAnimationFrame(() => {
          try { const w = text.getBBox().width; if (w > 0) fit(w); } catch { /* not drawn */ }
        });
      },
    };
  }
}

// "42 öre" in kronor, otherwise "0.25 EUR" (value per kWh in the main currency unit).
const MINOR = { SEK: 'öre', NOK: 'øre', DKK: 'øre' };
function priceText(v, site) {
  const minor = MINOR[site.currency];
  return minor ? `${Math.round(v * 100)} ${minor}` : `${fmt(v, 2, site.locale)} ${site.currency}`;
}

// A gentle bow from a to b, so lines between the same points in other pairs do not overlap.
function bow([x1, y1], [x2, y2], k) {
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const b = len * k;
  const cx = (x1 + x2) / 2 - ((y2 - y1) / len) * b, cy = (y1 + y2) / 2 + ((x2 - x1) / len) * b;
  return {
    d: `M${x1} ${y1} Q${cx} ${cy} ${x2} ${y2}`,
    mid: [0.25 * x1 + 0.5 * cx + 0.25 * x2, 0.25 * y1 + 0.5 * cy + 0.25 * y2],
  };
}

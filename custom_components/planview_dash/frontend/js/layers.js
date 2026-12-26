// What the colour of a room on the floor plan means: temperature (the standard),
// humidity, carbon dioxide or power. The sensors come from the room's Home Assistant area
// and from its `sensors` in site.json; nothing is set up by hand.

import { fmt, num, storage } from './util.js';
import { kw, noReading, nameOf, roomTemp } from './entities.js';
import { heatColour, heatScore } from './heat.js';

export const LAYERS = ['temperature', 'humidity', 'co2', 'power'];
const CLASSES = { humidity: 'humidity', carbon_dioxide: 'co2', power: 'power' };

// Fills room.sense = { humidity: [ids], co2: [ids], power: [ids] } for every room.
export function assignLayers(site, store) {
  const E = site.energy ?? {};
  // The house's own meters are the total, not something a room uses.
  const whole = new Set([...Object.values(E).filter((v) => typeof v === 'string'), site.overview?.solar?.entity]);
  const reg = site.areas?.entityReg ?? new Map();
  const dev = site.areas?.deviceReg ?? new Map();
  const byArea = new Map();
  for (const room of site.index.rooms.values()) {
    room.sense = { humidity: [], co2: [], power: [] };
    if (room.ha_area && !room.device && !byArea.has(room.ha_area)) byArea.set(room.ha_area, room);
  }
  const put = (room, s) => {
    const kind = CLASSES[s?.attributes?.device_class];
    if (!room || !kind || !s.entity_id.startsWith('sensor.') || whole.has(s.entity_id) || room.sense[kind].includes(s.entity_id)) return;
    if (reg.get(s.entity_id)?.hidden_by || reg.get(s.entity_id)?.hidden) return;
    room.sense[kind].push(s.entity_id);
  };
  for (const room of site.index.rooms.values()) for (const id of room.sensors ?? []) put(room, store.get(id));
  for (const s of store.all()) put(byArea.get(site.areas?.entityArea?.get(s.entity_id)), s);
  // A socket behind a meter that is measured too would count twice.
  const deviceOf = (id) => reg.get(id)?.device_id ?? null;
  const rooms = [...site.index.rooms.values()];
  const metered = new Set(rooms.flatMap((r) => r.sense.power).map(deviceOf).filter(Boolean));
  for (const room of rooms) room.sense.power = room.sense.power.filter((id) => !metered.has(dev.get(deviceOf(id))?.via_device_id));
  site.index.power = rooms.filter((r) => !r.hidden).flatMap((room) => room.sense.power.map((id) => ({ id, room })));
}

// A room's power now in kW, or null without a reading. A device with a sensor for each
// phase and one for all of them counts once.
export function roomPower(store, site, room) {
  const byDevice = new Map();
  for (const id of room.sense?.power ?? []) {
    const v = kw(store, id);
    if (v == null) continue;
    const d = site.areas?.entityReg?.get(id)?.device_id ?? id;
    byDevice.set(d, [...(byDevice.get(d) ?? []), Math.max(0, v)]);
  }
  if (!byDevice.size) return null;
  let sum = 0;
  for (const list of byDevice.values()) {
    const all = list.reduce((a, b) => a + b, 0), top = Math.max(...list);
    sum += list.length > 2 && Math.abs(all - 2 * top) <= Math.max(0.01, top * 0.1) ? top : all;
  }
  return sum;
}

export const wattText = (v, locale) => (v < 1 ? `${fmt(Math.round(v * 1000), 0, locale)} W` : `${fmt(v, 1, locale)} kW`);

// What draws the most right now: [{ id, name, kw }], at most n, from 20 W up.
export function topUsers(store, site, n = 3) {
  const best = new Map();
  for (const { id } of site.index.power ?? []) {
    const v = kw(store, id);
    const d = site.areas?.entityReg?.get(id)?.device_id ?? id;
    if (v != null && v >= 0.02 && v > (best.get(d)?.kw ?? 0)) best.set(d, { id, kw: v });
  }
  return [...best.values()].sort((a, b) => b.kw - a.kw).slice(0, n).map((x) => ({ ...x, name: nameOf(x.id, { store, site }) }));
}

const mean = (store, ids) => {
  const v = (ids ?? []).map((id) => store.get(id)).filter((s) => s && !noReading(s)).map((s) => num(s.state)).filter((x) => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};
const pair = (v, standard) => (Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) && v[0] < v[1] ? v : standard);
export const humidityRange = (site) => pair(site.comfort?.humidity, [30, 60]);
export const co2Range = (site) => pair(site.comfort?.co2, [800, 1400]);
const clamp01 = (v) => Math.max(0, Math.min(1, v));

// How a room shows a layer: { text, fill }; text '' without a reading. Temperature's text
// is the floor plan's own (it has the target beside it).
export function layerOf(layer, { store, site, room }) {
  if (layer === 'humidity') {
    const v = mean(store, room.sense?.humidity);
    const [lo, hi] = humidityRange(site);
    // Dry is sand, damp is blue, in between is left alone.
    const fill = v == null ? null : v > hi ? `rgba(70, 140, 255, ${(0.16 + 0.3 * clamp01((v - hi) / 20)).toFixed(3)})`
      : v < lo ? `rgba(232, 190, 120, ${(0.16 + 0.3 * clamp01((lo - v) / 15)).toFixed(3)})` : null;
    return { text: v == null ? '' : `${Math.round(v)} %`, fill: fill ?? 'transparent' };
  }
  if (layer === 'co2') {
    const v = mean(store, room.sense?.co2);
    const [lo, hi] = co2Range(site);
    const k = v == null ? 0 : clamp01((v - lo) / (hi - lo));
    return { text: v == null ? '' : `${Math.round(v)} ppm`, fill: k ? heatColour(k, 0.46) : 'transparent' };
  }
  if (layer === 'power') {
    const v = roomPower(store, site, room);
    // Two kilowatts, a kettle or a sauna on its way up, is full colour.
    const k = v == null ? 0 : Math.sqrt(clamp01(v / 2));
    return { text: v == null ? '' : wattText(v, site.locale), fill: v ? `rgba(255, 207, 74, ${(0.5 * k).toFixed(3)})` : 'transparent' };
  }
  return { text: null, fill: heatColour(heatScore(store, room, site)) };
}

export const layerIds = (room) => Object.values(room.sense ?? {}).flat();

// The layers a floor plan's rooms have sensors for.
export function layersIn(rooms, store) {
  const has = { temperature: rooms.some((r) => !r.hidden && roomTemp(store, r) != null) };
  for (const k of ['humidity', 'co2', 'power']) has[k] = rooms.some((r) => !r.hidden && r.sense?.[k]?.length);
  return LAYERS.filter((k) => has[k]);
}

// The layer chosen on this device, for one dashboard. Drawings ask on(fn) to be told.
export function createLayerChoice(site) {
  const KEY = `pvd:${site.id}:layer`;
  const saved = storage.get(KEY);
  let now = LAYERS.includes(saved) ? saved : 'temperature';
  const listeners = new Set();
  return {
    // A plan without sensors for the chosen layer shows temperature.
    for: (available) => (available.includes(now) ? now : 'temperature'),
    set(k) { now = k; storage.set(KEY, k === 'temperature' ? null : k); listeners.forEach((fn) => fn()); },
    on(fn) { listeners.add(fn); },
  };
}

// The last 24 hours again, on the picture and the floor plans: lights, doors, heating and
// the energy flow as they were. The states come from Home Assistant's history; the store
// shows them in place of the ones now (store.js showPast), so every view draws the past
// the way it draws the present.
//
// What must never be replayed stays live: alarms, the doorbell, the motion sensors that
// wake the screen, goodnight and the closed house. An alarm that goes off ends the replay.

import { sunPosition } from './sun.js';
import { statusIds, roomStatus } from './status.js';
import { layerIds } from './layers.js';
import { powerIds } from './power.js';

export const STEP = 5 * 60000;
const HOURS = 24;
const CHUNK = 40;

// The entities whose past the pictures show.
export function replayIds(site) {
  const live = new Set([
    ...[].concat(site.wall_screen?.doorbell ?? []).map((b) => b?.entity),
    ...(site.wall_screen?.idle?.wake ?? []), site.closed_house?.entity]);
  const rooms = [...site.index.rooms.values()];
  const ids = new Set([
    ...site.index.lights, ...site.index.climates, ...site.index.temps,
    ...rooms.flatMap((r) => [...(r.status?.opening ?? []), ...(r.status?.lock ?? []), ...(r.status?.presence ?? []), ...(r.status?.cover ?? []), ...layerIds(r)]),
    ...powerIds(site.energy ?? {}), site.overview?.solar?.entity, site.energy?.price?.entity, site.weather]);
  for (const r of rooms) for (const id of r.status?.alarm ?? []) live.add(id);
  return [...ids].filter((id) => id && !live.has(id));
}

// The last entry at or before a time, by halving.
function entryAt(list, ms) {
  let lo = 0, hi = list.length - 1, found = null;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (list[m].t <= ms) { found = list[m]; lo = m + 1; } else hi = m - 1;
  }
  return found;
}

export function createReplay({ site, store, adapter, signal }) {
  let history = null; // { from, to, states: { id: [...] }, at: Date }
  let place = null;
  let moment = null;
  const listeners = new Set();
  const tell = () => listeners.forEach((fn) => fn());

  async function load() {
    const ids = replayIds(site).filter((id) => store.live(id));
    const states = {};
    for (let i = 0; i < ids.length; i += CHUNK) Object.assign(states, await adapter.states(ids.slice(i, i + CHUNK), HOURS));
    place = await Promise.resolve(adapter.location?.()).catch(() => null) ?? null;
    if (!Object.values(states).some((l) => l.length)) throw new Error('empty');
    const to = Math.floor(Date.now() / STEP) * STEP;
    history = { from: to - HOURS * 3600e3, to, states };
  }

  // The states at a time. An entity without history then is left as it is now.
  function show(ms) {
    if (!history) return;
    moment = Math.max(history.from, Math.min(history.to, ms));
    const past = new Map();
    for (const [id, list] of Object.entries(history.states)) {
      const e = entryAt(list, moment);
      const now = store.live(id);
      if (!e || !now) continue;
      // The same object for the same entry, so nothing is drawn again without a change.
      e.shown ??= { ...now, state: e.state, attributes: { ...now.attributes, ...e.attributes } };
      past.set(id, e.shown);
    }
    const sun = store.live('sun.sun');
    if (sun && place) {
      const p = sunPosition(moment, place);
      past.set('sun.sun', { ...sun, state: p.elevation > -0.83 ? 'above_horizon' : 'below_horizon', attributes: { ...sun.attributes, ...p } });
    }
    store.showPast(past, moment);
    tell();
  }

  function stop() {
    if (moment == null) return;
    moment = null;
    history = null;
    store.showPast(null);
    tell();
  }

  const rooms = [...site.index.rooms.values()];
  const alarms = rooms.flatMap(statusIds).filter((id) => rooms.some((r) => r.status?.alarm?.includes(id)));
  if (alarms.length) store.watch(alarms, () => { if (moment != null && rooms.some((r) => roomStatus(store, r).alarms.length)) stop(); });
  signal?.addEventListener('abort', stop);

  return {
    get on() { return moment != null; },
    get at() { return moment; },
    get range() { return history; },
    async start() {
      if (!history) await load();
      if (signal?.aborted) return;
      show(history.from);
    },
    show,
    stop,
    onChange(fn) { listeners.add(fn); },
  };
}

// Home Assistant's history over the websocket, as the replay reads it (replay.js).

// Home Assistant's compressed history, { id: [{ s, a?, lu, lc? }] }, as { id: [{ t, state,
// attributes }] }. Attributes are only sent when they changed.
export function readHistory(res) {
  const out = {};
  for (const [id, rows] of Object.entries(res ?? {})) {
    let attributes = {};
    out[id] = (Array.isArray(rows) ? rows : []).map((r) => {
      if (r.a) attributes = r.a;
      return { t: (r.lu ?? r.lc) * 1000, state: r.s, attributes };
    }).filter((r) => Number.isFinite(r.t) && r.state != null);
  }
  return out;
}

export const historyRequest = (ids, hours) => ({
  type: 'history/history_during_period',
  start_time: new Date(Date.now() - hours * 3600e3).toISOString(),
  entity_ids: ids,
  minimal_response: false,
  no_attributes: false,
  significant_changes_only: false,
});

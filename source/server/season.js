// The Current Season page's live data (web/tree/season.html): the JavaScript twin of web/tree/engine/season.py.
//   GET /season-castles?league=<league>
// Conquerors of Wraeclast (1.0, 11 Dec 2026) has an endgame war over castles, and GGG publishes it, with no sign-in, at
// web.poecdn.com/api/endgame-castles/<league>: each castle held, its place on the war map, the faction and the player
// holding it, when it was taken, its commanders, GGG's "relative strength" and the castles next to it. (Asked for on
// 19 Dec 2026: "build a tab for current season ... this tab will change overtime as seasons retire and get replaced".)
// A league with no castle war (Standard, a later season with another mechanic) is answered {none: true}.
'use strict';
const { trouble } = require('./trouble');

const CASTLES = 'https://web.poecdn.com/api/endgame-castles/';
const UA = 'poe2-tree-app/1.0 (a personal price checker)';
const KEEP = 150;                    // seconds; GGG's answer says it may be kept for up to 168
let FETCH = (...a) => fetch(...a);
const memo = new Map();              // league -> { t, body }
const iso = (t) => new Date(t * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');

function init(fetchFn) { if (fetchFn) FETCH = fetchFn; }

// the castles that can be shown: with a number and a place on the map (23 Dec 2026: one empty row stopped the whole page)
const whole = (list) => (Array.isArray(list) ? list : []).filter((c) => c && Number.isFinite(c.index) && Number.isFinite(c.block_x) && Number.isFinite(c.block_y))
  .map((c) => ({ ...c, adjacent_castle_indices: (Array.isArray(c.adjacent_castle_indices) ? c.adjacent_castle_indices : []).filter(Number.isFinite) }));

async function castles(league) {
  league = String(league || '').trim();
  if (!league || league.length > 80 || /[/\\?#%]/.test(league)) return { ok: false, error: 'no such league' };
  const t = Date.now() / 1000, hit = memo.get(league);
  if (hit && Math.abs(t - hit.t) < KEEP) return hit.body;
  const r = await FETCH(CASTLES + encodeURIComponent(league), { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(25000) });
  let body;
  if (r.status === 404) body = { ok: true, league, none: true, updated: null, castles: [] };
  else if (!r.ok) throw new Error(`HTTP Error ${r.status}`);
  else {
    const d = (await r.json()) || {};
    body = { ok: true, league, none: false, updated: (d.meta && d.meta.last_update) || null, castles: whole(d.data) };
  }
  body.fetched = iso(t);
  body.every = KEEP;
  memo.set(league, { t, body });
  return body;
}

// url: a URL -> the answer, or null when the address is not one of these
async function handle(url) {
  if (url.pathname !== '/season-castles') return null;
  try {
    return await castles(url.searchParams.get('league'));
  } catch (e) {
    return { ok: false, error: trouble(e) };
  }
}

module.exports = { init, handle };

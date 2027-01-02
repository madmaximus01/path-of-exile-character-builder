// The Price Check page's live prices, from Grinding Gear Games' own servers (no sign-in): the JavaScript twin of
// web/tree/engine/price_check.py (read its notes for how each price is worked out; this follows it step for step).
//   GET /price-leagues, /price-names, /price-catalog, /price-live?name=&league=, /price-more?query=&from=
// and the Loot Filter page's "Refresh prices" (tools/snapshot_prices.py's twin): POST /lootfilter-prices
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { trouble } = require('./trouble');

const CX = 'https://web.poecdn.com/api/currency-exchange/poe2';
const TRADE = 'https://www.pathofexile.com/api/trade2';
const UA = 'poe2-tree-app/1.0 (a personal price checker)';
const DIV = 'Metadata/Items/Currency/CurrencyModValues';
const EX = 'Metadata/Items/Currency/CurrencyAddModToRare';
const CH = 'Metadata/Items/Currency/CurrencyRerollRare';
const LIMITS = [[5, 10], [15, 60], [30, 300]];
const FETCH_LIMITS = [[12, 4], [16, 12], [50, 300]];
const LEAGUES_KEEP = 600;
const PAUSE_MAX = 86400;
const LIMIT_FILE = path.join(os.tmpdir(), 'poe2-tree-trade-limits.json');   // shared with the project's page and the copies

let SITE = '', TABLES = '', FETCH = (...a) => fetch(...a);                       // set by init(): the site folder, the game tables folder
const now = () => Date.now() / 1000;
const _hours = new Map();                         // hour -> markets
const _memo = new Map();                          // key -> [time, value]
const _queries = new Map();

function init(site, tables, fetchFn) { SITE = site; TABLES = tables; if (fetchFn) FETCH = fetchFn; }

class HTTPError extends Error { constructor(status, headers, told = '') { super(`HTTP Error ${status}`); this.code = status; this.headers = headers; this.told = told; } }
async function get(url, body, ua = UA) {
  const r = await FETCH(url, { method: body !== undefined ? 'POST' : 'GET', body: body !== undefined ? JSON.stringify(body) : undefined,
    headers: { 'User-Agent': ua, Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    signal: AbortSignal.timeout(25000) });
  if (!r.ok) throw new HTTPError(r.status, r.headers, r.status === 400 ? await r.text().catch(() => '') : '');      // (what is wrong with a search is only in the answer's text)
  return [await r.json(), r.headers];
}
// (set at t, still good for so many seconds. One from ahead of the clock is not: with the PC's clock put back three days, the leagues and
// prices of before stood for three days, or until the program was closed; 28 Dec 2026)
const young = (t, seconds) => now() - t < seconds && t - now() < 5;
async function keep(key, seconds, make) {
  const hit = _memo.get(key);
  if (hit && young(hit[0], seconds)) return hit[1];
  const v = await make();
  _memo.set(key, [now(), v]);
  return v;
}
const keepSync = (key, seconds, make) => { const hit = _memo.get(key); if (hit && young(hit[0], seconds)) return hit[1]; const v = make(); _memo.set(key, [now(), v]); return v; };
const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/’/g, "'").split(/\s+/).filter(Boolean).join(' ');
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

// ---- the game's names ---------------------------------------------------------------------------------------------
function names() {
  return keepSync('names', 1e9, () => {
    const rows = readJson(path.join(TABLES, 'BaseItemTypes.json'), []);
    const classes = readJson(path.join(TABLES, 'ItemClasses.json'), []);
    const by = new Map();
    for (const r of rows) if (r.Id && r.Name) by.set(r.Id, [r.Name, classes[r.ItemClass] ? classes[r.ItemClass].Name : undefined]);
    return by;
  });
}
const uniques = () => keepSync('uniques', 3600, () => readJson(path.join(SITE, 'data', 'lootfilter', 'uniques.json'), {}));

// ---- the currency exchange ----------------------------------------------------------------------------------------
async function hour(h) {
  if (_hours.has(h)) return _hours.get(h);
  let d;
  // an hour not out yet answers 404 with an empty list: no trades, so latest() takes the hour before it (every price said "would not
  // answer (error 404)" until the new hour was out, 26 Dec 2026)
  try { [d] = await get(`${CX}/${h}`); } catch (e) { if (e.code !== 404) throw e; d = {}; }
  const m = d.markets || [];
  if (m.length) { _hours.set(h, m); forget(); }
  return m;
}
// a week of hours is all that is ever asked for (exchangeWeek); older ones, and the tables made from them, go, or a program
// left open for days keeps every hour it ever read
function forget() {
  const old = (now() - 8 * 86400);
  for (const h of _hours.keys()) if (h < old) _hours.delete(h);
  for (const [k, [at]] of _memo) if (k.startsWith('table|') && now() - at > 6 * 3600) _memo.delete(k);
}
const latest = () => keep('latest', 300, async () => {
  const h = Math.floor(now() / 3600 - 1) * 3600;
  for (let back = 0; back < 6; back++) if ((await hour(h - back * 3600)).length) return h - back * 3600;
  throw new Error("GGG's currency exchange has no recent hours. Is the clock of this PC right?");
});
async function pool(items, n, fn) {                // fn over items, n at a time
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}
// some: an older hour that would not come is done without (one error 500 among them, and nothing had a price, 27 Dec 2026); not for the
// kept price list, which would lose items
async function hoursBack(n, step = 1, some = false) {
  const top = await latest();
  const want = Array.from({ length: n }, (_, i) => top - i * step * 3600);
  if (some) await someOf(want); else await pool(want, 6, hour);
  return want;
}

const someOf = (want) => pool(want, 6, hour).catch((e) => { if (!want.some((h) => _hours.has(h))) throw e; });

// ---- the limits file ------------------------------------------------------------------------------------------------
// what this program asked itself, kept beside the file: one that cannot be written, or was damaged or deleted, forgot every search
// and the next ones went over the site's limits (27 Dec 2026)
const _mine = { search: [], fetch: [], blocked: {}, noted: {} };
function state() {
  const s = readJson(LIMIT_FILE, {}) || {};
  const t = now();
  // times ahead of the clock are left out (a PC clock that was once wrong would block searches until that day comes), and
  // no pause runs longer than a day, whatever the site or the file says (23 Dec 2026)
  const list = (a) => (Array.isArray(a) ? a.filter((x) => t - x < 300 && x - t < 5) : []);
  const both = (k) => [...new Set([...list(s[k]), ...(_mine[k] = list(_mine[k]))])], ends = {}, noted = {};
  // (noted: when a pause was heard of. The PC's clock set back since, 10 minutes were 9 hours and 10 minutes: it is left out then, and
  // the site says how long if it still goes on, 28 Dec 2026)
  for (const o of [s, _mine]) for (const [k, v] of Object.entries((o.blocked && typeof o.blocked === 'object' && o.blocked) || {})) {
    const at = (o.noted || {})[k]; if (at - t > 5 || !(v > (ends[k] || t) && v - t <= PAUSE_MAX)) continue;
    ends[k] = v; if (at) noted[k] = at;
  }
  return { search: both('search'), fetch: both('fetch'),
    blocked: ends, noted, leagues: Array.isArray(s.leagues) ? s.leagues : [] };
}
function save(s) {
  try { const tmp = `${LIMIT_FILE}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(s), 'utf8'); fs.renameSync(tmp, LIMIT_FILE); } catch { /* not worth stopping for */ }
}
function waitFor(kind, limits) {
  const t = now(), s = state();
  if (s.blocked[kind]) return Math.ceil(s.blocked[kind] - t);
  for (const [n, sec] of limits) {
    const recent = s[kind].filter((x) => t - x < sec).sort((a, b) => a - b);
    if (recent.length >= n - 1) return Math.ceil(sec - (t - recent[0]) + 1);
  }
  s[kind].push(t); _mine[kind].push(t); save(s);
  return 0;
}
function paused(kind, seconds) { seconds = Math.min(seconds, PAUSE_MAX); const s = state(); _mine.blocked[kind] = s.blocked[kind] = Math.max(s.blocked[kind] || 0, now() + seconds); _mine.noted[kind] = s.noted[kind] = now(); save(s); }
// the seconds a 429 answer asks for, at least one and never more than a day; it says so in Retry-After or in its counts ("6:10:60")
function waitTold(headers, least) {
  const told = [headers.get('Retry-After'), ...String(headers.get('X-Rate-Limit-Ip-State') || '').split(',').map((x) => x.split(':')[2])].map((x) => parseInt(x, 10)).filter((x) => x > 0);
  return told.length ? Math.min(Math.max(...told), PAUSE_MAX) : least;
}
function noteState(headers, kind = 'search') {
  const st = headers.get('X-Rate-Limit-Ip-State') || '';
  const t = now(), s = state(); let last = 0;
  for (const part of st.split(',')) {
    const v = part.split(':').map((x) => parseInt(x, 10));
    if (v.length !== 3 || v.some((x) => !Number.isFinite(x))) continue;
    const [hits, sec, pause] = v;
    if (pause > 0) { _mine.blocked[kind] = s.blocked[kind] = Math.max(s.blocked[kind] || 0, t + Math.min(pause, PAUSE_MAX)); _mine.noted[kind] = s.noted[kind] = t; }
    if (sec > 300) continue;
    const have = s[kind].filter((x) => t - x < sec).length;
    for (let k = 0; k < Math.min(400, hits - have); k++) s[kind].push(t - last - k * 1e-6);      // (each its own number: state() holds the same one once)
    last = sec;                                      // (one of another program's: as late as it can have been, or it was forgotten too early)
  }
  save(s);
}

async function publicLeagues() {
  const hit = _memo.get('leagues');
  if (hit && young(hit[0], hit[2])) return hit[1];
  let ls = null, keepFor = 60;
  try {
    if (!state().blocked.search) {
      const [d] = await get(`${TRADE}/data/leagues`);
      ls = (d.result || []).filter((x) => x.realm === 'poe2' && x.id).map((x) => x.id);
      if (!ls.length) ls = null;
      if (ls) { keepFor = LEAGUES_KEEP; const s = state(); s.leagues = ls; save(s); }
    }
  } catch (e) { ls = null; if (e.code === 429) keepFor = waitTold(e.headers, 60); }
  if (!ls) ls = state().leagues;
  if (!ls || !ls.length) {
    const seen = new Map();
    for (const x of await hour(await latest())) { const n = x.league || ''; if (!n.includes('(PL')) seen.set(n, (seen.get(n) || 0) + 1); }
    ls = [...seen.keys()].sort((a, b) => seen.get(b) - seen.get(a));
  }
  _memo.set('leagues', [now(), ls, keepFor]);
  return ls;
}
const HC = /^(HC |Hardcore)/;
const defaultLeague = async () => (await publicLeagues()).find((n) => n !== 'Standard' && !/^(HC |Hardcore|SSF)/.test(n)) || 'Standard';

function wmedian(pairs) {
  pairs = pairs.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = pairs.reduce((s, p) => s + p[1], 0) / 2; let run = 0;
  for (const [v, w] of pairs) { run += w; if (run >= half) return v; }
  return pairs[pairs.length - 1][0];
}
function table(league, hours) {
  return keepSync(`table|${league}|${hours.filter((h) => _hours.has(h)).join(',')}`, 1e9, () => {
    const pair = new Map(), traded = new Map();
    for (const h of hours) {
      for (const x of _hours.get(h) || []) {
        if (!x || x.league !== league || !Array.isArray(x.market_pair)) continue;
        const [a, b] = x.market_pair, vol = x.volume_traded || {};
        const va = vol[a] || 0, vb = vol[b] || 0;
        if (va <= 0 || vb <= 0) continue;
        for (const [me, you, vm, vy] of [[a, b, va, vb], [b, a, vb, va]]) {
          const k = me + '\u0000' + you;
          const s = pair.get(k) || [me, you, 0, 0];
          s[2] += vm; s[3] += vy; pair.set(k, s);
          traded.set(me, (traded.get(me) || 0) + vm);
        }
      }
    }
    let price = new Map([[DIV, 1.0]]);
    for (const [me, you, vm, vy] of pair.values()) if (you === DIV && me !== DIV) price.set(me, vy / vm);
    for (let r = 0; r < 3; r++) {
      const votes = new Map();
      for (const [me, you, vm, vy] of pair.values()) {
        if (me === DIV || !price.has(you)) continue;
        if (!votes.has(me)) votes.set(me, []);
        votes.get(me).push([Math.log(vy * price.get(you) / vm), vm]);
      }
      const nw = new Map([[DIV, 1.0]]);
      for (const k of [EX, CH]) if (price.has(k)) nw.set(k, price.get(k));
      for (const [me, v] of votes) if (!nw.has(me)) nw.set(me, Math.exp(wmedian(v)));
      for (const [k, v] of nw) price.set(k, v);
    }
    const out = new Map();
    for (const [k, v] of price) out.set(k, [v, traded.get(k) || 0]);
    return out;
  });
}
const round = (v, n) => { const f = 10 ** n; return Math.round(v * f) / f; };
function rates(t) { const per = (i) => { const p = t.get(i); return p && p[0] ? round(1 / p[0], 2) : null; }; return { exalted: per(EX), chaos: per(CH) }; }
const iso = (h) => new Date(h * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');

async function exchangePrice(iid, league) {
  let hours = await hoursBack(3, 1, true);
  let t = table(league, hours);
  const rt = rates(t);
  if (!t.has(iid) || t.get(iid)[1] < 3) { hours = await hoursBack(12, 1, true); t = table(league, hours); }
  if (!t.has(iid)) return null;
  const [price, traded] = t.get(iid);
  const top = await latest();
  const days = Array.from({ length: 7 }, (_, d) => top - (6 - d) * 86400);
  await someOf(days.flatMap((h) => [0, 1, 2].map((k) => h - k * 3600)));
  const trend = days.map((h) => { const p = table(league, [h, h - 3600, h - 7200]).get(iid); return p ? round(p[0], 6) : null; });
  const known = trend.filter((x) => x);
  const last = trend[trend.length - 1];
  const change = last && known.length && known[0] ? round((last / known[0] - 1) * 100, 1) : null;
  const [name, cls] = names().get(iid) || [iid, ''];
  return { ok: true, league, kind: cls || 'Currency', source: "GGG's currency exchange", at: iso(hours[0] + 3600), hours: hours.length, rates: rt,
    item: { name, divine: round(price, 6), traded, change7d: change, trend } };
}

// ---- the trade site -------------------------------------------------------------------------------------------------
let _staticAt = 0;                               // (not answered: not asked again for a minute, or every price waited for it)
const static_ = () => keep('static', 86400, async () => {
  if (now() < _staticAt && _staticAt - now() <= PAUSE_MAX) return Promise.reject(new Error('asked a moment ago'));
  let d; try { [d] = await get(`${TRADE}/data/static`); } catch (e) { _staticAt = now() + (e.code === 429 ? waitTold(e.headers, 60) : 60); throw e; }
  const out = {};
  for (const grp of d.result || []) for (const e of grp.entries || []) if (e.id && e.text) out[e.id] = e.text;
  return out;
});
async function search(league, q) {
  const wait = waitFor('search', LIMITS);
  if (wait) return [null, { ok: false, league, wait, paused: true, error: 'The trade site only allows so many searches a few minutes from one internet connection (every copy of this app, and the trade website itself, count together), so searches wait until it allows them again.' }];
  try {
    const [r, hdr] = await get(`${TRADE}/search/poe2/${encodeURIComponent(league)}`, q);
    noteState(hdr, 'search');
    if (!r || !Array.isArray(r.result)) throw new TypeError('no list of results');      // (half an answer is not "nothing for sale")
    return [r, null];
  } catch (e) {
    if (e.code === 429) {
      const sec = waitTold(e.headers, 60);
      paused('search', sec);
      return [null, { ok: false, league, wait: sec, paused: true, error: 'The trade site has paused searches from this internet connection for a while (too many in a short time: every copy of this app, and the trade website itself, count together). It ends by itself.' }];
    }
    throw e;
  }
}
const TAG = /\[([^\]|]*)\|([^\]]*)\]|\[([^\]]*)\]/g;
const clean = (s) => String(s ?? '').replace(TAG, (m, a, b, c) => (b !== undefined ? b : c));
function mods(it) {
  const out = [];
  for (const [key, kind] of [['enchantMods', 'enchant'], ['runeMods', 'rune'], ['implicitMods', 'implicit'], ['fracturedMods', 'fractured'],
    ['explicitMods', 'explicit'], ['desecratedMods', 'desecrated'], ['craftedMods', 'crafted']]) {
    for (const m of it[key] || []) {
      if (typeof m === 'string') { out.push({ k: kind, t: clean(m) }); continue; }
      if (!m || !m.description) continue;
      const row = { k: kind, t: clean(m.description) };
      const inner = (m.mods || [{}])[0] || {};
      if (inner.tier) row.tier = inner.tier;
      const mags = inner.magnitudes || [];
      if (mags.length) row.range = mags.map((x) => (x.min !== x.max ? `${x.min}-${x.max}` : String(x.min))).join(' / ');
      out.push(row);
    }
  }
  return out;
}
const props = (it) => (it.properties || []).filter((p) => (p.values || []).length && p.name).map((p) => `${clean(p.name)}: ${p.values.map((v) => String(v[0])).join(', ')}`);

async function fetchListings(qid, ids, league) {
  const wait = waitFor('fetch', FETCH_LIMITS);
  if (wait) return [null, wait];
  let f, hdr;
  try { [f, hdr] = await get(`${TRADE}/fetch/${ids.join(',')}?query=${qid}`); } catch (e) {
    if (e.code === 429) { const sec = waitTold(e.headers, 30); paused('fetch', sec); return [null, sec]; }
    throw e;
  }
  noteState(hdr, 'fetch');
  if (!f || !Array.isArray(f.result)) throw new TypeError('no listings');
  const t = table(league, await hoursBack(3, 1, true));
  const st = await static_().catch(() => ({}));            // (only the currencies' names: a price shows without them)
  const back = new Map(); for (const [i, [n]] of names()) back.set(norm(n), i);
  const out = [];
  for (const x of f.result || []) {
    if (!x) continue;
    const li = x.listing || {}, it = x.item || {}, pr = li.price || {};
    const cur = pr.currency, cname = st[cur] ?? cur;
    const cid = cur === 'divine' ? DIV : cur === 'exalted' ? EX : cur === 'chaos' ? CH : back.get(norm(cname));
    const each = cid && t.has(cid) ? t.get(cid)[0] : null;
    out.push({ amount: pr.amount, currency: cname, divine: each && pr.amount ? round(pr.amount * each, 8) : null,
      listed: li.indexed, corrupted: !!it.corrupted, ilvl: it.ilvl,
      name: it.name || (it.typeLine !== it.baseType ? it.typeLine : '') || '',
      base: it.baseType || it.typeLine || '', rarity: it.rarity || '', props: props(it), mods: mods(it) });
  }
  return [out, null];
}
const median = (a) => { const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
function summary(item) {
  const divs = item.listings.filter((x) => x.divine).map((x) => x.divine).sort((a, b) => a - b);
  const plain = item.listings.filter((x) => x.divine && !x.corrupted).map((x) => x.divine).sort((a, b) => a - b);
  if (divs.length) { item.divine = divs[0]; item.typical = round(median((plain.length ? plain : divs).slice(0, 5)), 8); }
}
async function listings(league, kind, name, base, gem) {
  const q = { query: { status: { option: 'securable' }, type: base }, sort: { price: 'asc' } };
  if (name) q.query.name = name;
  else if (!gem) q.query.filters = { type_filters: { filters: { rarity: { option: 'nonunique' } } } };
  let [r, stop] = await search(league, q);
  if (stop) return stop;
  let instant = true;
  if (!r.total) { q.query.status.option = 'any'; [r, stop] = await search(league, q); if (stop) return stop; instant = false; }
  const ids = r.result || [];
  _queries.set(r.id, { ids, league, at: now() });
  const old = [..._queries.entries()].sort((a, b) => a[1].at - b[1].at).slice(0, -40);
  for (const [k] of old) _queries.delete(k);
  const rt = rates(table(league, await hoursBack(3, 1, true)));
  const out = { ok: true, league, kind, source: "GGG's trade site", at: iso(now()), rates: rt,
    item: { name: name || base, base, rare: !name, total: r.total || 0, capped: (r.total || 0) > ids.length, instant,
      link: `https://www.pathofexile.com/trade2/search/poe2/${encodeURIComponent(league)}/${r.id}`, query: r.id, count: ids.length, next: 0, listings: [] } };
  if (!ids.length) return out;
  const [got, wait] = await fetchListings(r.id, ids.slice(0, 10), league);
  if (got === null) { out.item.wait = wait; return out; }
  out.item.listings = got; out.item.next = Math.min(10, ids.length);
  summary(out.item);
  return out;
}
// the overlay's price check (web/tree/item_price.js makes the query, 26 Dec 2026): one search, its ten cheapest
const MOST = { lines: Infinity };                    // the most lines the site took in one search since the program was opened
const own = (stats) => stats.map((g) => ({ ...g, filters: (g.filters || []).filter((x) => !/^(crafted|desecrated|fractured)\./.test(x.id)) }));
// (a group of several ways to say one line is one line)
const linesOf = (g) => (g.type === 'and' ? (g.filters || []).length : (g.filters || []).length ? 1 : 0), countLines = (stats) => stats.reduce((n, g) => n + linesOf(g), 0);
function fewer(stats, most) {
  const out = []; let room = most;
  for (const g of stats) { if (g.type === 'and') { const f = (g.filters || []).slice(0, room); room -= f.length; out.push({ ...g, filters: f }); } else if (linesOf(g) && room > 0) { room--; out.push(g); } }
  return out;
}
async function item(body) {
  let b; try { b = JSON.parse(body); } catch { b = null; }
  if (!b || !b.query || typeof b.query !== 'object' || !Array.isArray(b.query.stats)) return { ok: false, error: 'no item to look for' };
  const [ls, def] = await leagues(), league = b.league && ls.some((x) => x.name === b.league) ? b.league : def;
  // The site takes only so much in one search from someone who is not signed in, and the limit moves: nine lines on 26 Dec 2026, about three on
  // 30 Dec ("Query is too complex. Please reduce the amount of filters used."), and every price check with more got no answer. So the same
  // search goes again with less: each line as an item's own modifier only, then its first four lines, two, one. What went through is remembered.
  let r, stop, stats = b.query.stats, lines = countLines(stats), e0 = null; const all = lines;
  if (lines > MOST.lines) { stats = fewer(own(stats), MOST.lines); lines = countLines(stats); }
  for (;;) {
    try { [r, stop] = await search(league, { query: { ...b.query, stats }, sort: { price: 'asc' } }); break; } catch (e) {
      if (e.code !== 400) throw e;
      const plain = own(stats), less = [4, 2, 1].find((n) => n < lines); e0 = e0 || e;
      if (JSON.stringify(plain) !== JSON.stringify(stats)) { stats = plain; continue; }
      if (!/too complex/i.test(e.told) || !less) throw e0;      // (the same search again would be refused again)
      stats = fewer(stats, less); lines = countLines(stats); MOST.lines = less;
    }
  }
  if (stop) return stop;
  const ids = (r.result || []).slice(0, 10), out = { ok: true, league, total: r.total || 0, listings: [], ...(lines < all ? { lines, of: all } : {}),
    link: `https://www.pathofexile.com/trade2/search/poe2/${encodeURIComponent(league)}/${r.id}`, rates: rates(table(league, await hoursBack(3, 1, true))) };
  // (the site lets listings be read less often than searches: a short wait, not a second search)
  for (let k = 0; ids.length && k < 3; k++) {
    const [got, wait] = await fetchListings(r.id, ids, league);
    if (got) { out.listings = got; return out; }
    if (wait > 15) return { ok: false, league, wait, paused: true, error: 'The trade site has paused this internet connection for a moment.' };
    await new Promise((q) => setTimeout(q, wait * 1000));
  }
  return ids.length ? { ok: false, league, wait: 15, paused: true, error: 'The trade site is busy.' } : out;
}
async function more(qid, start) {
  const q = _queries.get(qid);
  if (!q) return { ok: false, error: 'that search is too old: press Get live price again' };
  const ids = q.ids.slice(start, start + 10);
  if (!ids.length) return { ok: true, listings: [], next: start, count: q.ids.length };
  const [got, wait] = await fetchListings(qid, ids, q.league);
  if (got === null) return { ok: true, wait, next: start, count: q.ids.length };
  return { ok: true, listings: got, next: start + ids.length, count: q.ids.length };
}

// ---- the menu ---------------------------------------------------------------------------------------------------------
const gearFiles = () => [path.join(SITE, 'data', 'lootfilter', 'items.json'), path.join(SITE, 'data', 'lootfilter', 'legacy_bases.json')];
const EXCHANGE_KINDS = [
  ['Currency and crafting', 'Orbs and currency', (n, c) => c === 'Stackable Currency' && !/Essence|Catalyst|Liquid|Jawbone|Rib$|Collarbone|Cranium|Alloy|Flux|Ore$|Verisium|Splinter|Shard$|Scrap$|Whetstone$|Etcher$|Bauble$|Infuser$/.test(n)],
  ['Currency and crafting', 'Shards and scraps', (n, c) => c === 'Stackable Currency' && /Shard$|Scrap$|Whetstone$|Etcher$|Bauble$/.test(n)],
  ['Currency and crafting', 'Essences', (n) => n.includes('Essence')],
  ['Currency and crafting', 'Runes', (n, c) => c === 'Augment' && n.includes('Rune')],
  ['Currency and crafting', 'Soul cores', (n, c) => c === 'Augment' && n.includes('Soul Core')],
  ['Currency and crafting', 'Idols', (n, c) => c === 'Augment' && n.endsWith('Idol')],
  ['Currency and crafting', 'Other socketables', (n, c) => c === 'Augment'],
  ['Currency and crafting', 'Omens', (n, c) => c === 'Omen'],
  ['Currency and crafting', 'Catalysts', (n) => n.includes('Catalyst')],
  ['Currency and crafting', 'Distilled emotions', (n) => n.includes('Liquid')],
  ['Currency and crafting', 'Abyss bones', (n) => /Jawbone|Rib$|Collarbone|Cranium/.test(n)],
  ['Currency and crafting', 'Alloys, fluxes, splinters and other league items', (n, c) => c === 'Stackable Currency'],
  ['Gems', 'Uncut skill gems', (n, c) => c === 'Uncut Skill Gems'],
  ['Gems', 'Uncut spirit gems', (n, c) => c === 'Uncut Spirit Gems'],
  ['Gems', 'Uncut support gems', (n, c) => c === 'Uncut Support Gems'],
  ['Gems', 'Lineage support gems', (n, c) => c === 'Support Gems'],
  ['Fragments and keys', 'Fragments, keys and splinters', () => true],
];
const UNIQUE_KINDS = [
  ['Body armours', ['Body Armours']], ['Helmets', ['Helmets']], ['Gloves', ['Gloves']], ['Boots', ['Boots']],
  ['Weapons', ['Bows', 'Crossbows', 'One Hand Maces', 'Two Hand Maces', 'Quarterstaves', 'Sceptres', 'Spears', 'Staves', 'Talismans', 'Wands', 'One Hand Swords', 'Two Hand Swords', 'Daggers', 'Traps']],
  ['Off-hands: shields, foci, quivers', ['Tower Shields', 'Targes', 'Crest Shields', 'Bucklers', 'Foci', 'Quivers']],
  ['Rings', ['Rings']], ['Amulets', ['Amulets']], ['Belts', ['Belts']], ['Jewels', ['Jewels']],
  ['Flasks and charms', ['Life Flasks', 'Mana Flasks', 'Charms']], ['Tablets and relics', ['Tablet', 'Relics']],
];
const natural = (a, b) => { // Python's key [int or text pieces] ("Level 2" before "Level 10")
  const pa = String(a).split(/(\d+)/), pb = String(b).split(/(\d+)/);
  for (let i = 0; i < Math.min(pa.length, pb.length); i++) {
    if (pa[i] === pb[i]) continue;
    const na = /^\d+$/.test(pa[i]), nb = /^\d+$/.test(pb[i]);
    if (na && nb) return parseInt(pa[i], 10) - parseInt(pb[i], 10);
    return pa[i] < pb[i] ? -1 : 1;
  }
  return pa.length - pb.length;
};
const catalog = () => keep('catalog', LEAGUES_KEEP, async () => {
  const nm = names();
  const traded = new Set();
  for (const h of await hoursBack(12, 1, true)) for (const x of _hours.get(h) || []) for (const i of (x && x.market_pair) || []) traded.add(i);
  const out = EXCHANGE_KINDS.map(([s, k]) => ({ section: s, kind: k, items: [] }));
  const seen = new Set();
  for (const i of traded) {
    const [n, c] = nm.get(i) || [];
    if (!n || seen.has(n)) continue;
    seen.add(n);
    const k = EXCHANGE_KINDS.findIndex(([, , test]) => test(n, c || ''));
    if (k >= 0) out[k].items.push({ n });
  }
  const cls = {};
  for (const f of gearFiles()) for (const x of readJson(f, [])) cls[x[0]] = x[1];
  const uq = UNIQUE_KINDS.map(([k]) => ({ section: 'Uniques', kind: k, items: [] })).concat([{ section: 'Uniques', kind: 'Other uniques', items: [] }]);
  for (const [n, b] of Object.entries(uniques())) {
    const c = cls[b];
    const k = UNIQUE_KINDS.findIndex(([, cs]) => cs.includes(c));
    uq[k >= 0 ? k : uq.length - 1].items.push({ n, b, ...(c ? { g: c } : {}) });
  }
  const rare = UNIQUE_KINDS.slice(0, 10).map(([k]) => ({ section: 'Other gear: white, magic, rare (by base item)', kind: k, items: [] }));
  for (const x of readJson(gearFiles()[0], [])) {
    const k = UNIQUE_KINDS.slice(0, 10).findIndex(([, cs]) => cs.includes(x[1]));
    if (k >= 0) rare[k].items.push({ n: x[0], g: x[1], r: 1 });
  }
  const all = out.concat(uq, rare);
  for (const k of all) k.items.sort((a, b) => ((a.g || '') < (b.g || '') ? -1 : (a.g || '') > (b.g || '') ? 1 : natural(a.n, b.n)));
  return all.filter((k) => k.items.length);
});

// ---- looking an item up ---------------------------------------------------------------------------------------------
async function namesList() {
  const league = await defaultLeague();
  const t = table(league, await hoursBack(3, 1, true));
  const n = names();
  const have = new Set(); for (const i of t.keys()) if (n.has(i)) have.add(n.get(i)[0]);
  for (const k of Object.keys(uniques())) have.add(k);
  return [...have].sort();
}
async function leagues() { return [(await publicLeagues()).map((n) => ({ name: n, hardcore: HC.test(n) })), await defaultLeague()]; }

// Python's difflib ratio, for "did you mean"
function ratio(a, b) {
  const match = (a0, a1, b0, b1) => {
    let best = [a0, b0, 0];
    for (let i = a0; i < a1; i++) for (let j = b0; j < b1; j++) { let k = 0; while (i + k < a1 && j + k < b1 && a[i + k] === b[j + k]) k++; if (k > best[2]) best = [i, j, k]; }
    if (!best[2]) return 0;
    return best[2] + match(a0, best[0], b0, best[1]) + match(best[0] + best[2], a1, best[1] + best[2], b1);
  };
  return a.length + b.length ? (2 * match(0, a.length, 0, b.length)) / (a.length + b.length) : 1;
}
const GEAR_ID = /^Metadata\/Items\/(Gems?|Weapons|Armours|Amulets|Rings|Belts|Quivers|Jewels|Flasks)\//;
// plain: the page asks for an item that is not unique (Briarpatch is a pair of unique boots and a skill gem, 24 Dec 2026)
// base: which of a unique's bases (Grand Spectrum comes on a Ruby, an Emerald and a Sapphire, each with its own price)
async function live(name, league, plain, base) {
  name = (name || '').trim();
  if (!name) return { ok: false, error: "type an item's name first" };
  const [ls, def] = await leagues();
  const ended = league && league !== def && !ls.some((x) => x.name === league) ? league : null;      // (the default itself is asked, on the list or not: it went round for ever)
  league = !league || ended ? def : league;
  if (ended) { const r = await live(name, league, plain, base); r.ended = ended; return r; }
  const want = norm(name);
  const uq = new Map(Object.entries(uniques()).map(([k, v]) => [norm(k), [k, v]]));
  if (!plain && uq.has(want)) return listings(league, 'Unique', uq.get(want)[0], base || uq.get(want)[1]);
  if (!plain && base) return listings(league, 'Unique', name, base);          // a unique newer than our list (Zalatl's Ire)
  const ids = [...names().entries()].filter(([, [n]]) => norm(n) === want).map(([i]) => i);
  const t = table(league, await hoursBack(3, 1, true));
  for (const i of ids.slice().sort((a, b) => (t.has(a) ? 0 : 1) - (t.has(b) ? 0 : 1))) { const p = await exchangePrice(i, league); if (p) return p; }
  const gear = new Map(readJson(gearFiles()[0], []).map((x) => [norm(x[0]), x]));
  let key = want.replace(/^rare /, '').replace(/^magic /, '');
  // the item's own name, when the list of drops has it not: a cut gem, a flail (24 Dec 2026: "Nobody traded Arc on the currency
  // exchange", though 1,048 were for sale; and a Ring Flail was priced as a ring)
  const own = gear.has(key) ? null : ids.find((i) => GEAR_ID.test(i) && names().get(i)[0]);
  if (own) { const [n, c] = names().get(own), gem = own.startsWith('Metadata/Items/Gem'); return listings(league, gem ? 'Gem, already cut' : `${c || 'Gear'} (not unique)`, null, n, gem); }
  if (!gear.has(key)) key = [...gear.keys()].sort((a, b) => b.length - a.length).find((b) => ` ${key} `.includes(` ${b} `)) || key;
  if (gear.has(key)) { const x = gear.get(key), gem = /Gems$/.test(x[1]); return listings(league, gem ? 'Gem, already cut' : `${x[1]} (not unique)`, null, x[0], gem); }
  const every = (await namesList()).concat([...gear.values()].map((x) => x[0]).sort());
  let near = every.filter((n) => norm(n).includes(want)).slice(0, 12);
  if (!near.length) {
    const low = new Map(every.map((n) => [norm(n), n]));
    near = [...low.keys()].filter((k) => 2 * Math.min(want.length, k.length) >= 0.75 * (want.length + k.length)).map((k) => [ratio(want, k), k]).filter(([r]) => r >= 0.75).sort((a, b) => b[0] - a[0]).slice(0, 8).map(([, k]) => low.get(k));
  }
  if (ids.length) return { ok: false, league, error: `Nobody traded "${name}" on the currency exchange in ${league} in the last 12 hours.`, suggestions: near };
  return { ok: false, league, error: `No price for "${name}"` + (near.length ? ' - did you mean one of these?' : '. Type a currency-like item (orbs, runes, essences, gems, omens ...), a unique, or a base item (like Vaal Gloves) for every rare of it for sale.'), suggestions: near };
}

// ---- the Loot Filter page's price list (tools/snapshot_prices.py's twin) -------------------------------------------
const NINJA = 'https://poe.ninja/poe2/api';
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const UNIQUE_TYPES = ['UniqueWeapons', 'UniqueArmours', 'UniqueAccessories', 'UniqueFlasks', 'UniqueJewels', 'UniqueCharms'];

const EXCHANGE_TYPES = ['Currency', 'Fragments', 'Abyss', 'UncutGems', 'LineageSupportGems', 'Essences', 'SoulCores', 'Idols', 'Runes',
  'Ritual', 'Expedition', 'Delirium', 'Breach', 'Verisium'];
// each exchange item's lowest and highest daily price over the last 7 days (the same 3 finished hours on each day):
// snapshot_prices.py's exchange_week twin
async function exchangeWeek(league) {
  const nm = names(), top = await hoursBack(3);
  const all = []; for (let d = 0; d < 7; d++) for (const h of top) all.push(h - d * 86400);
  await pool(all, 6, hour);
  const out = {};
  for (let d = 0; d < 7; d++) {
    for (const [iid, [p]] of table(league, top.map((h) => h - d * 86400))) {
      if (!nm.has(iid) || !p) continue;
      const n = nm.get(iid)[0], [lo, hi] = out[n] || [p, p];
      out[n] = [Math.min(lo, p), Math.max(hi, p)];
    }
  }
  return out;
}

function week(price, spark) {
  const pts = ((spark && spark.data) || []).filter((x) => x != null);
  if (!pts.length || price == null || pts[pts.length - 1] <= -100) return [null, null];
  const start = price / (1 + pts[pts.length - 1] / 100);
  if (!start) return [null, null];
  const seen = pts.map((x) => start * (1 + x / 100));
  return [round(Math.min(...seen), 6), round(Math.max(...seen), 6)];
}

// (its volume over its price), week low, week high]} (snapshot_prices.py's ninja_exchange twin)
async function ninjaExchange(league) {
  const out = {}; let missed = false;
  for (const t of EXCHANGE_TYPES) {
    let d;
    try { [d] = await get(`${NINJA}/economy/exchange/current/overview?league=${encodeURIComponent(league)}&type=${t}`, undefined, BROWSER_UA); } catch { missed = true; continue; }
    const nm = new Map((d.items || []).map((i) => [i.id, i.name]));
    for (const line of d.lines || []) {
      const n = nm.get(line.id), v = line.primaryValue;
      if (!n || !v) continue;
      const [lo, hi] = week(parseFloat(v), line.sparkline);
      out[n] = [round(parseFloat(v), 8), Math.round((line.volumePrimaryValue || 0) / parseFloat(v)), ...(lo != null ? [lo, hi] : [])];
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return { out, missed };
}
// written beside, then put in place whole: a page reading it, or the program closed half-way, never meets half a file
function writeWhole(file, text) { const tmp = file + '.new'; fs.writeFileSync(tmp, text, 'utf8'); fs.renameSync(tmp, file); }

function fillFrom(neu, old) { for (const [k, v] of Object.entries(old || {})) if (!(k in neu)) neu[k] = v; }
// ...and the date each older one is from, by name
function keptFrom(neu, old, was) {
  const out = {}; for (const k of Object.keys(old || {})) { const d = (was.uniquesKept || {})[k] || was.uniquesMade || was.made; if (!(k in neu) && d) out[k] = d; }
  return out;
}
async function snapshot(league) {
  league = league || await defaultLeague();
  const recent = table(league, await hoursBack(3)), wide = table(league, await hoursBack(12)), nm = names();
  const items = {}, kinds = {}, seen = {}, tradedN = {};
  for (let [iid, [p, traded]] of wide) {
    if (!nm.has(iid)) continue;
    if (recent.has(iid) && recent.get(iid)[1] >= 3) [p, traded] = recent.get(iid);
    const [n, cls] = nm.get(iid);
    if (traded <= (n in seen ? seen[n] : -1)) continue;
    seen[n] = traded; items[n] = round(p, 8); kinds[n] = cls || 'Currency'; tradedN[n] = traded;
  }
  items['Divine Orb'] = 1.0;
  const rt = rates(recent);
  if (Object.keys(items).length < 20) throw new Error(`GGG's currency exchange has almost no trades for ${league}`);
  const dir = path.join(SITE, 'data', 'lootfilter');
  const knownList = readJson(path.join(dir, 'items.json'), null);
  const known = knownList ? new Set(knownList.map((x) => x[0])) : null;
  const tries = [league];
  try { const [d] = await get(`${NINJA}/data/index-state`, undefined, BROWSER_UA); for (const x of d.economyLeagues || []) if (x.indexed && !x.hardcore && x.name !== 'Standard' && x.name !== league) tries.push(x.name); for (const x of d.oldEconomyLeagues || []) if (!x.hardcore && !tries.includes(x.name)) tries.push(x.name); } catch { /* only this league */ }
  const was = readJson(path.join(dir, 'prices.json'), {}), wasItems = readJson(path.join(SITE, 'data', 'item_prices.json'), {});
  let uq = {}, uqLeague = null, full = {}, missed = false;
  for (const lg of tries) {
    const out = {}, all = {}; missed = false;
    for (const t of UNIQUE_TYPES) {
      let d;
      try { [d] = await get(`${NINJA}/economy/stash/current/item/overview?league=${encodeURIComponent(lg)}&type=${t}`, undefined, BROWSER_UA); } catch { missed = true; continue; }
      for (const line of d.lines || []) {
        if (line.primaryValue != null && line.baseType && line.name) {
          const v = parseFloat(line.primaryValue), [lo, hi] = week(v, line.sparkLine);
          (all[line.name] = all[line.name] || []).push([line.baseType, round(v, 4), line.listingCount || 0, line.corrupted ? 1 : 0, lo, hi]);
        }
        if (line.corrupted || line.primaryValue == null || !line.baseType) continue;
        if ((line.listingCount || 0) < 5) continue;
        if (known && !known.has(line.baseType)) continue;
        const u = out[line.baseType] = out[line.baseType] || {};
        u[line.name] = Math.min(u[line.name] ?? 1e12, round(parseFloat(line.primaryValue), 4));
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
    if (Object.keys(out).length) { uq = Object.fromEntries(Object.entries(out).map(([b, v]) => [b, Object.entries(v).sort((x, y) => y[1] - x[1])])); uqLeague = lg; full = all; break; }
    // not one page of this league answered, and the last list has its prices: those are kept, not another league's (26 Dec 2026)
    if (missed && was.uniquesLeague === lg && Object.keys(was.uniques || {}).length) break;
  }

  // and with their own date, not today's (25 Dec 2026)
  const made = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  let uqMade = made, fullMade = made, uqKept = {}, fullKept = {};
  if (!Object.keys(uq).length && Object.keys(was.uniques || {}).length) {
    uq = was.uniques; uqLeague = was.uniquesLeague; full = wasItems.uniques || {};
    uqMade = was.uniquesMade || was.made || null; uqKept = was.uniquesKept || {}; fullMade = wasItems.uniquesMade || wasItems.made || null; fullKept = wasItems.uniquesKept || {};
  } else if (missed && was.uniquesLeague === uqLeague) {
    uqKept = keptFrom(uq, was.uniques, was); fullKept = keptFrom(full, wasItems.uniques, wasItems);
    fillFrom(uq, was.uniques); fillFrom(full, wasItems.uniques);
  }
  const has = Object.keys(uq).length > 0;
  const wk = await exchangeWeek(league);
  const nx = await ninjaExchange(uqLeague || league);
  if (nx.missed && wasItems.uniquesLeague === uqLeague) fillFrom(nx.out, wasItems.ninja);
  const d = { league, at: iso((await latest()) + 3600), exPerDivine: rt.exalted, chaosPerDivine: rt.chaos,
    source: "GGG's currency exchange" + (has ? ` (uniques: poe.ninja, ${uqLeague})` : ''), items, kinds, uniques: uq, uniquesLeague: uqLeague,
    uniquesFrom: has ? 'poe.ninja' : null, made, uniquesMade: has ? uqMade : null, uniquesKept: uqKept };
  fs.mkdirSync(dir, { recursive: true });
  writeWhole(path.join(dir, 'prices.json'), JSON.stringify(d));
  // the Items page's prices (tools/snapshot_prices.py's ITEMS_OUT): by name, with the trades or listings each rests on
  const ip = { league, at: d.at, made: d.made, exPerDivine: d.exPerDivine, chaosPerDivine: d.chaosPerDivine, uniquesLeague: uqLeague,
    exchange: Object.fromEntries(Object.entries(items).map(([n, p]) => [n, [p, tradedN[n] || 0, ...(wk[n] || []).map((x) => round(x, 8))]])), uniques: full,
    uniquesMade: Object.keys(full).length ? fullMade : null, uniquesKept: fullKept, ninja: nx.out };
  writeWhole(path.join(SITE, 'data', 'item_prices.json'), JSON.stringify(ip));
  return { ok: true, message: `${Object.keys(items).length} prices for ${league} up to ${d.at} from GGG's currency exchange; ${Object.keys(uq).length} unique bases from poe.ninja (${uqLeague}; ${Object.keys(full).length} uniques by name for the Items page, ${Object.keys(nx.out).length} other items); 1 divine = ${rt.exalted} exalted, ${rt.chaos} chaos` };
}

// ---- the requests ---------------------------------------------------------------------------------------------------
async function handle(url) {
  const q = url.searchParams;
  try {
    switch (url.pathname) {
      case '/price-leagues': { const [ls, def] = await leagues(); return { ok: true, leagues: ls, default: def, checked: iso(now()), every: LEAGUES_KEEP }; }
      case '/price-names': return { ok: true, names: await namesList() };
      case '/price-catalog': return { ok: true, kinds: await catalog() };
      case '/price-more': return await more(q.get('query') || '', parseInt(q.get('from') || '0', 10) || 0);
      case '/price-live': return await live(q.get('name') || '', q.get('league') || '', q.get('plain') === '1', q.get('base') || '');
      default: return null;
    }
  } catch (e) {
    return { ok: false, error: said(e) };
  }
}
// (a search the site does not take: "Try again later" was not true)
const said = (e) => (e && e.code === 400 ? 'The trade site does not know this item, or does not take this search. Asking again will not change that.' : trouble(e));
let going = null;                                   // one refresh at a time: a second asker (another page) gets the first one's answer
async function refresh(url) {
  try { going = going || snapshot(url.searchParams.get('league') || '').finally(() => { going = null; }); return await going; } catch (e) { return { ok: false, error: trouble(e, 'The price sites').slice(0, 300) }; }
}

async function priceItem(body) { try { return await item(body); } catch (e) { return { ok: false, error: said(e) }; } }

module.exports = { init, handle, refresh, priceItem };

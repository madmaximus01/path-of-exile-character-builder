'use strict';
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { trouble } = require('./trouble');

const CLIENT_ID = 'pob';
const SCOPES = ['account:profile', 'account:leagues', 'account:characters', 'account:trade'];
const BASE = 'https://api.pathofexile.com';
const TOKEN_URL = 'https://www.pathofexile.com/oauth/token';
const AUTH_URL = 'https://www.pathofexile.com/oauth/authorize';
const PORTS = [49082, 49083, 49084];
const REALM = 'poe2';
const NO_AUTH = 'No auth token';
// (the browser's and the calculator's own words stood here, 28 Dec 2026)
const NO_ANSWER = 'the sign-in page sent no answer within 60 seconds. Press Link account to try again.';
const REFUSED = 'it was not allowed on the sign-in page. Press Link account to try again.';

let STORE = '', fetchFn = null, openUrl = null, importChar = null, USER_AGENT = 'Path of Building/0';
let off = false; const OFF = { ok: false, error: 'Signing in is off in a self-test' };
let standIn = null, standInOut = false;   // (standInOut: the stand-in signed out, by the self-test's logout; its login signs back in at once)
const login = { state: 'idle', until: 0, url: '', error: '' };
const wait = {};                                  // rate-limit policy -> when the next request may go, by tick(): a PC clock set back made it hours (27 Dec 2026)
const tick = () => performance.now() / 1000;
const why = (e) => trouble(e && e.status ? { code: e.status } : e, "Path of Exile's servers");

function init({ store, fetch, open, importCharacter, engineDir, testAccount, selfTest = false }) {
  off = !!selfTest && !testAccount;
  STORE = store; fetchFn = fetch; openUrl = open; importChar = importCharacter; standIn = testAccount || null;
  try {
    const first = fs.readFileSync(path.join(engineDir, 'calculator', 'changelog.txt'), 'utf8').split(/\r?\n/).find((l) => l.startsWith('VERSION['));
    if (first) USER_AGENT = 'Path of Building/' + first.slice(8).split(']')[0];
  } catch { /* no changelog: the default */ }
}

// ---- the kept sign-in
// written beside and put in its place whole; when the file may not be written, the sign-in holds while the program is open (27 Dec 2026:
// a renewed one was lost then, and the old one is used up: signed out)
let held = null;
const read = () => { if (off) return {}; if (held) return held; try { return JSON.parse(fs.readFileSync(STORE, 'utf8')) || {}; } catch { return {}; } };
const write = (tok) => {
  const text = JSON.stringify(tok), tmp = `${STORE}.new`; held = null;
  try {
    fs.mkdirSync(path.dirname(STORE), { recursive: true }); fs.writeFileSync(tmp, text);
    try { fs.renameSync(tmp, STORE); } catch { fs.writeFileSync(STORE, text); }
  } catch { held = tok; }
  try { fs.rmSync(tmp, { force: true }); } catch { /* the next write takes it */ }
};
let signIns = 0;                                  // goes up at each sign-in and sign-out, not when a sign-in is renewed (status: since)
const reset = () => { signIns++; held = null; try { fs.unlinkSync(STORE); } catch (e) { if (e.code !== 'ENOENT') held = {}; } kept.clear(); };
const now = () => Date.now() / 1000;

async function postForm(url, fields) {
  if (off) throw new Error(OFF.error);
  const r = await fetchFn(url, { method: 'POST', body: new URLSearchParams(fields).toString(),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) { const e = new Error(`Response code: ${r.status}`); e.status = r.status; throw e; }
  return r.json();
}
function keep(a) {
  if (!a || !a.access_token) throw new Error('no sign-in in the answer');
  if (a.refresh_token !== read().refresh) kept.clear();
  const tok = { access: a.access_token, refresh: a.refresh_token, expiry: Math.floor(now()) + (+a.expires_in || 0) };
  write(tok); return tok;
}
async function valid() {                          // PoEAPI:ValidateAuth
  let tok = read();
  if (!tok.access || !tok.refresh) return null;
  if ((tok.expiry || 0) < now()) {
    try { tok = keep({ refresh_token: tok.refresh, ...await postForm(TOKEN_URL, { client_id: CLIENT_ID, grant_type: 'refresh_token', refresh_token: tok.refresh }) }); }
    catch (e) { if (e.status === 400 || e.status === 401) return null; throw e; }
  }
  return tok;
}

// ---- signing in (PoEAPI:FetchAuthToken + LaunchServer.lua)
const page = (colour, title, text) => `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>Path of Exile Character Builder - Sign-in</title><style>
body{font-family:Arial,sans-serif;background:#121212;color:#fff;display:flex;justify-content:center;align-items:center;height:100vh;margin:0}
.card{background:#1E1E1E;padding:20px;border-radius:10px;box-shadow:0 4px 10px rgba(255,255,255,.1);width:90%;max-width:400px;text-align:center}
h1{font-size:24px;color:${colour};margin-bottom:10px} p{font-size:18px} code{background:#f8d7da;color:#721c24;padding:3px 6px;border-radius:4px}
</style></head><body><div class="card"><h1>${title}</h1><p>${text}</p></div></body></html>`;
const b64url = (b) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

function listen(server, port) {
  return new Promise((resolve) => {
    const fail = () => resolve(false);
    server.once('error', fail);
    server.listen({ port, host: '127.0.0.1', exclusive: true }, () => { server.off('error', fail); resolve(true); });
  });
}

async function startLogin() {
  if (off) return OFF;
  // pressed again while it waits: the same page once more (the first tab may have been closed)
  if (login.state === 'waiting' && login.until > Date.now()) { openUrl(login.url); return { ok: true, url: login.url }; }
  const verifier = b64url(crypto.randomBytes(32));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const state = crypto.randomBytes(8).toString('hex');
  let port = 0, finished = false;
  const server = http.createServer((req, res) => {
    // (an address like // is none: it broke off the whole program; 27 Dec 2026)
    let u; try { u = new URL(req.url, 'http://localhost'); } catch { res.writeHead(404); res.end(); return; }
    const code = u.searchParams.get('code'), err = u.searchParams.get('error');
    if (req.method !== 'GET' || (!code && !err) || finished) { res.writeHead(404); res.end(); return; }   // a favicon or the like: keep waiting
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' });
    // the page of an earlier try, or somebody else's knock: this try goes on waiting for its own (27 Dec 2026: it said "Successful" and ended the sign-in)
    if (u.searchParams.get('state') !== state && (code || u.searchParams.has('state'))) {
      res.end(page('#e2665a', 'Authentication Failed', '&#10060; This page belongs to an earlier try. Use the newest sign-in page, or press Link account again.')); return;
    }
    finished = true;
    if (err) {
      const msg = err === 'access_denied' ? REFUSED : `${err}: ${u.searchParams.get('error_description') || ''}`;
      res.end(page('#e2665a', 'Authentication Failed', `&#10060; Sign-in failed. Please try again.<br><code>${escHtml(msg)}</code>`));
      Object.assign(login, { state: 'error', error: msg });
      close(); return;
    }
    res.end(page('#4CAF50', 'Authentication Successful', '&#9989; Your sign-in is complete. You can go back to Path of Exile Character Builder.'));
    close();
    postForm(TOKEN_URL, { client_id: CLIENT_ID, grant_type: 'authorization_code', code, redirect_uri: `http://localhost:${port}`,
      scope: SCOPES.join(' '), code_verifier: verifier })
      .then((a) => { keep(a); signIns++; for (const k of Object.keys(wait)) delete wait[k]; Object.assign(login, { state: 'done', error: '' }); })
      .catch((e) => { reset(); Object.assign(login, { state: 'error', error: why(e) }); });
  });
  const timer = setTimeout(() => { if (!finished) { finished = true; Object.assign(login, { state: 'error', error: NO_ANSWER }); close(); } }, 60000);
  function close() { clearTimeout(timer); server.close(); server.closeAllConnections && setTimeout(() => server.closeAllConnections(), 1000); }
  for (const p of PORTS) { if (await listen(server, p)) { port = p; break; } }
  if (!port) { clearTimeout(timer); return { ok: false, error: 'Ports 49082 to 49084 are all in use (is another build planner signing in at the same time?)' }; }
  const url = `${AUTH_URL}?client_id=${CLIENT_ID}&response_type=code&scope=${SCOPES.join('%20')}&state=${state}`
    + `&code_challenge=${challenge}&code_challenge_method=S256&redirect_uri=http://localhost:${port}`;
  Object.assign(login, { state: 'waiting', until: Date.now() + 60000, url, error: '' });
  openUrl(url);
  return { ok: true, url };
}

// status?check=1 (21 Dec 2026: the Character panel said "Authenticated" while GGG no longer took the kept sign-in, so the
// overlay said "Not authenticated"): the sign-in is renewed if it has run out (ValidateAuth, as every request does), and
// forgotten when GGG refuses, so the panel shows Link account. A sign-in still in date needs no call to GGG.
async function status(check) {
  if (check && !standIn) {
    const tok = read();
    if (tok.access && tok.refresh) { try { if (!(await valid())) reset(); } catch { /* GGG could not be asked: still signed in */ } }
  }
  return statusNow();
}
function statusNow() {
  if (standIn) return { ok: true, authed: !standInOut, expires: standInOut ? null : 1, standIn: true, login: { state: 'idle', left: 0, url: '', error: '' } };
  if (login.state === 'waiting' && login.until < Date.now() - 5000) Object.assign(login, { state: 'error', error: NO_ANSWER });
  const tok = read();
  return { ok: true, authed: !!(tok.access && tok.refresh), expires: tok.expiry || null, since: signIns,
    login: { state: login.state, left: Math.max(0, Math.floor((login.until - Date.now()) / 1000)), url: login.url, error: login.error } };
}

// ---- asking GGG (DownloadWithRefresh + DownloadWithRateLimit)
function noteLimits(policy, h, status) {
  const t = tick();
  for (const rule of (h.get('X-Rate-Limit-Rules') || '').split(',').map((s) => s.trim()).filter(Boolean)) {
    const limits = (h.get(`X-Rate-Limit-${rule}`) || '').split(','), states = (h.get(`X-Rate-Limit-${rule}-State`) || '').split(',');
    limits.forEach((lim, i) => {
      const [hits, period] = lim.split(':').map(Number), [count, , restricted] = (states[i] || '').split(':').map(Number);
      if (!Number.isFinite(hits) || !Number.isFinite(count)) return;
      if (restricted) wait[policy] = Math.max(wait[policy] || 0, t + restricted);
      else if (count >= hits) wait[policy] = Math.max(wait[policy] || 0, t + period);
    });
  }
  const ra = parseInt(h.get('Retry-After') || '', 10);
  if (Number.isFinite(ra)) wait[policy] = Math.max(wait[policy] || 0, t + ra);
  // the site's own counts of the last answer, beside the sign-in's file (numbers only): "sent too fast" could not be explained afterwards, 29 Dec 2026
  try {
    const f = path.join(path.dirname(STORE), 'site_limits.json'); let all = {}; try { all = JSON.parse(fs.readFileSync(f, 'utf8')) || {}; } catch { /* the first */ }
    const now = { at: new Date().toISOString(), status, limits: {} }; h.forEach((v, k) => { if (/^(x-rate-limit|retry-after)/i.test(k)) now.limits[k.toLowerCase()] = String(v).slice(0, 200); });
    all[policy] = { ...(all[policy] || {}), last: now, ...(status === 429 ? { refused: now } : {}) }; fs.writeFileSync(f, JSON.stringify(all, null, 1));
  } catch { /* only a note */ }
}
async function get(policy, endpoint) {
  if ((wait[policy] || 0) > tick()) return { err: { code: 429, wait: Math.floor(wait[policy] - tick()) + 1 } };
  for (let attempt = 1; attempt <= 2; attempt++) {
    let tok;
    try { tok = await valid(); } catch (e) { return { err: { error: why(e) } }; }
    if (!tok) { reset(); return { err: { error: NO_AUTH } }; }
    let r, body;
    try { r = await fetchFn(BASE + endpoint, { headers: { Authorization: 'Bearer ' + tok.access, 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(30000) }); if (r.ok) body = await r.text(); }
    catch (e) { return { err: { error: why(e) } }; }
    noteLimits(policy, r.headers, r.status);
    if (r.ok) return { body };
    if (r.status === 401 && attempt === 1) { tok.expiry = 0; write(tok); continue; }
    if (r.status === 429) return { err: { code: 429, wait: Math.max(1, Math.floor((wait[policy] || tick() + 60) - tick())) } };
    return { err: { code: r.status } };
  }
  return { err: { code: 401 } };
}
const MESSAGES = { 401: 'Sign-in is required.', 403: 'Account profile is private.', 404: 'No such character on the account.',
  429: 'Requests are being sent too fast, try again in {wait}.' };
const span = (s) => (s > 120 ? `${Math.ceil(s / 60)} minutes` : `${s} second${s === 1 ? '' : 's'}`);      // ("in 3699 seconds", 28 Dec 2026)
function fail(err) {
  if (err.error === NO_AUTH) return { ok: false, authed: false, error: 'Not authenticated' };
  if (MESSAGES[err.code]) return { ok: false, code: err.code, wait: err.wait, error: MESSAGES[err.code].replace('{wait}', span(err.wait)) };
  return { ok: false, error: `Error talking to Path of Exile: ${err.error || why({ status: err.code })}` };
}
const pick = (c, keys) => Object.fromEntries(keys.map((k) => [k, c[k] ?? null]));

// (an answer with an empty row, or with no character in it, gave a programmer's error or a character with no name: 23 Dec 2026)
const real = (c) => !!c && typeof c === 'object' && typeof c.name === 'string' && c.name !== '';
const listOf = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
const theCharacter = (body) => { const c = JSON.parse(body).character; if (!real(c)) throw new Error('no character in the answer'); return c; };

async function characters() {
  if (standIn && standInOut) return fail({ error: NO_AUTH });
  if (standIn) return { ok: true, characters: standIn.characters.map((c) => pick(c, ['name', 'class', 'level', 'league', 'realm', 'current', 'experience'])) };
  const { body, err } = await get('character-list-request-limit-poe2', `/character/${REALM}`);
  if (err) return fail(err.code === 404 ? { error: why({ status: 404 }) } : err);      // (the list, not one character: "No such character", 28 Dec 2026)
  let chars;
  try { const list = JSON.parse(body).characters || []; if (!Array.isArray(list)) throw new Error('not a list'); chars = list.filter(real); } catch { return { ok: false, error: 'Error processing character list, try again later' }; }
  if (!chars.length) return { ok: false, none: true, error: 'The account has no characters to import.' };
  return { ok: true, characters: chars.map((c) => pick(c, ['name', 'class', 'level', 'league', 'realm', 'current', 'experience'])) };
}
async function importCharacter(name, noSwap) {
  if (!name) return { ok: false, error: 'No character chosen' };
  const { body, err } = await get('character-request-limit-poe2', `/character/${REALM}/${encodeURIComponent(name)}`);
  if (err) return fail(err);
  if (body.trim() === 'false') return { ok: false, error: 'Failed to retrieve character data, try again.' };
  let c;
  try { c = theCharacter(body); } catch { return { ok: false, error: 'Error processing character data, try again later.' }; }
  // (handed back to be done outside the line of questions: while the calculator was stuck on it, for four minutes at most, the sign-in's
  // status, the list and the overlay's character waited too; 28 Dec 2026)
  // ("Ignore weapon swap" with the only weapon in set 2 or 3 left the character with no weapon at all, and an eighth of its damage; 28 Dec 2026)
  const worn = listOf(c.equipment).map((e) => String(e.inventoryId || '')), onlySwap = !!noSwap && !worn.some((x) => /^(Weapon|Offhand)$/.test(x)) && worn.some((x) => /^(Weapon|Offhand)[23]$/.test(x));
  return async () => {
    const r = await importChar(body, noSwap && !onlySwap);
    if (!r || !r.ok) return { ok: false, error: 'The calculator could not turn the character into a build: ' + String((r && r.error) || 'no answer').slice(0, 400) };
    return { ok: true, xml: r.xml, left: r.left || [], ...(onlySwap ? { onlySwap } : {}), character: pick(c, ['name', 'class', 'level', 'league']) };
  };
}

const kept = new Map();
async function keptFor(key, fresh, ask) {
  const k = kept.get(key), age = k ? Math.abs(Date.now() - k.at) : Infinity;      // (a clock set back: not younger than new)
  if (k && age < (fresh ? 10000 : 60000)) return k.r;
  const r = await ask();
  if (r && r.ok) kept.set(key, { at: Date.now(), r });
  return r;
}
const gemName = (it) => String(it.typeLine || it.baseType || '').replace(/ Support$/, '').trim();
// the gem's own level, as the guides give it: with + levels on the gear, "Level" is the total and the next property says
// "19 Levels from Gem" (the calculator's ImportTab.lua, ImportItemsAndSkills)
function gemLevel(it) {
  const ps = listOf(it.properties), i = ps.findIndex((x) => x.name === 'Level'), p = ps[i], q = i >= 0 ? ps[i + 1] : null;
  const said = (x) => String((x && x.values && x.values[0] && x.values[0][0]) || ''), own = /(\d+) Levels? from Gem/.exec(said(q));
  // (and what a corruption gave or took: a level 21 gem was shown as 20, 27 Dec 2026)
  if (own) return +own[1] + +((/([+-]?\d+) Levels? from Corruption/.exec(said(ps[i + 2])) || [])[1] || 0);
  const n = parseInt(String((p && p.values && p.values[0] && p.values[0][0]) || ''), 10);
  return Number.isFinite(n) ? n : null;
}
function summarise(c) {
  const pas = c.passives || {}, spec = pas.specialisations || {};
  return {
    name: c.name, class: c.class, level: c.level, league: c.league || null,
    hashes: pas.hashes || [], sets: { set1: spec.set1 || [], set2: spec.set2 || [], set3: spec.set3 || [] },
    skills: listOf(c.skills).map((s) => ({ name: gemName(s), level: gemLevel(s), supports: listOf(s.socketedItems).map(gemName).filter(Boolean) })),
    gear: listOf(c.equipment).map((e) => ({ slot: e.inventoryId || '', name: e.name || '', base: e.baseType || e.typeLine || '',
      unique: e.frameType === 3 || e.rarity === 'Unique' })),
  };
}
async function characterNow(name, fresh) {
  if (!name) return { ok: false, error: 'No character chosen' };
  return keptFor('c:' + name, fresh, async () => {
    if (standIn && standInOut) return fail({ error: NO_AUTH });
    if (standIn) return standIn.character.name === name ? { ok: true, character: summarise(standIn.character), at: new Date().toISOString() } : { ok: false, code: 404, error: 'No such character on the account.' };
    const { body, err } = await get('character-request-limit-poe2', `/character/${REALM}/${encodeURIComponent(name)}`);
    if (err) return fail(err);
    if (body.trim() === 'false') return { ok: false, error: 'Failed to retrieve character data, try again.' };
    try { return { ok: true, character: summarise(theCharacter(body)), at: new Date().toISOString() }; }
    catch { return { ok: false, error: 'Error processing character data, try again later.' }; }
  });
}

// one request at a time, like the Python server's lock
let queue = Promise.resolve();
function handle(url, method) {
  if (!url.pathname.startsWith('/poe-account/')) return null;
  const what = url.pathname.slice('/poe-account/'.length);
  const run = async () => {
    if (what === 'status') return status(url.searchParams.get('check') === '1');
    if (standIn && method === 'POST' && (what === 'login' || what === 'logout')) { standInOut = what === 'logout'; return { ok: true, url: '' }; }
    if (what === 'login' && method === 'POST') return startLogin();
    if (what === 'logout' && method === 'POST') { reset(); Object.assign(login, { state: 'idle', error: '', url: '' }); return { ok: true }; }
    if (what === 'characters') return url.searchParams.has('kept') ? keptFor('list', url.searchParams.get('fresh') === '1', characters) : characters();
    if (what === 'character') return characterNow(url.searchParams.get('name') || '', url.searchParams.get('fresh') === '1');
    if (what === 'import') return importCharacter(url.searchParams.get('name') || '', url.searchParams.get('noSwap') === '1');
    return { ok: false, error: 'no such request' };
  };
  const p = queue.then(run), told = (e) => ({ ok: false, error: String(e.message || e) });
  queue = p.catch(() => {});
  return p.then((r) => (typeof r === 'function' ? r() : r)).catch(told);
}

module.exports = { init, handle, summarise };

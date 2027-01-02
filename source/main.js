'use strict';
const os = require('os');
const { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, globalShortcut, net, powerMonitor, protocol, screen, session, shell, utilityProcess } = require('electron');
// a test never takes the PC's real hotkeys: one that was running while the player's own program started left it without them (26 Dec 2026)
const NO_KEYS = { register: () => true, unregister() {}, unregisterAll() {} };
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

// where the pages and data are: inside a built program (resources/app/site, .../data), or the project when run from it
const PACKED = fs.existsSync(path.join(__dirname, 'site', 'index.html'));
const SITE = PACKED ? path.join(__dirname, 'site') : path.join(__dirname, '..', 'web', 'tree');
const DATA = PACKED ? path.join(__dirname, 'data') : path.join(__dirname, '..', 'data');
const ENGINE_DIR = path.join(SITE, 'engine');

const filterSave = require('./server/filter_save');
const poeAccount = require('./server/poe_account'); // Character panel: signing in to Path of Exile (the calculator's sign-in, ported)
const prices = require('./server/price_check');
const season = require('./server/season');          // the Current Season page's live data
const gameLog = require('./server/game_log');       // the game's own log: the character's level and area (for the overlay)
const exportShare = require('./server/export_share');
const overlay = require('./server/overlay');        // the in-game overlay window
const savesCopy = require('./server/saves_copy');   // what the pages keep, a second time in a plain file
let importer = null;
try { importer = require('./server/import/import_build'); } catch { importer = null; }   // (without it the page hides Import)
const { readReg } = require('./server/import/util');
const keep = require('./server/import/keep');         // the imported builds, kept through an update too
const keepIn = () => ({ site: SITE, data: DATA, folder: app.getPath('userData') });
// (Electron's own networking, Chromium's, as the Exiled Exchange app does: the PC's proxy settings, a browser's manners)
prices.init(SITE, path.join(DATA, 'raw', 'tables', 'English'), (url, opts) => net.fetch(url, opts));
season.init((url, opts) => net.fetch(url, opts));

// ---- what Import a build reads the web with ---------------------------------------------------------------------------------
async function webGet(url) {
  const r = await net.fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (poe2 tree page import)' }, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`HTTP Error ${r.status}`);
  return r.text();
}

// browser, which waits out Cloudflare's check by itself; its HTML once the page has loaded (what FlareSolverr gave the
// Python tools). The window's cookies are kept, so the check is not asked again every time.
// A page of somebody else's: it may start no program of the PC (steam:, ms-settings: ...), save no file, show no box and ask for
// nothing; Electron lets all of it through unasked (27 Dec 2026).
async function cfPage(url) {
  const win = new BrowserWindow({ show: false, width: 1280, height: 900, webPreferences: { partition: 'persist:guides', sandbox: true, contextIsolation: true, images: false, disableDialogs: true } });
  win.webContents.session.setPermissionRequestHandler((w, what, done) => done(/storage-access$/.test(what)));      // (Cloudflare's own cookie)
  win.webContents.session.removeAllListeners('will-download').on('will-download', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));      // the site's pop-ups would be real windows, on screen
  win.webContents.setAudioMuted(true);
  try {
    const until = Date.now() + 90000;
    // (a load that never ends must not hold the import for ever; a page that sends itself on, as Cloudflare's does, ends
    // the first load with ERR_ABORTED: the look below waits for the page it goes to)
    const late = new Promise((_, no) => setTimeout(() => no(new Error('the page did not load within 90 seconds')), 90000).unref());
    late.catch(() => {});
    await Promise.race([late, win.loadURL(url, { userAgent: win.webContents.session.getUserAgent().replace(/\s*Electron\/\S+/, '').replace(/\s*poe2-skill-tree\/\S+/i, '') })
      .catch((e) => { if (e.code !== 'ERR_ABORTED') throw e; })]);
    for (;;) {
      const state = await win.webContents.executeJavaScript(`({ title: document.title, cf: !!document.querySelector('#challenge-form, #cf-challenge-running, .cf-turnstile, #challenge-stage'), html: document.readyState })`);
      if (!state.cf && !/^Just a moment/i.test(state.title) && state.html === 'complete') break;
      if (Date.now() > until) throw new Error('the page did not get past its check within 90 seconds');
      await new Promise((r) => setTimeout(r, 1000));
    }
    await new Promise((r) => setTimeout(r, 1500));            // the page fills in its build data
    return await win.webContents.executeJavaScript('document.documentElement.outerHTML');
  } finally { win.destroy(); }
}

app.setName('Path of Exile Character Builder');
app.setPath('userData', process.env.POE2_APP_SELFTEST ? path.join(app.getPath('temp'), 'poe2_app_selftest' + (process.env.POE2_APP_SELFTEST_LANE || '')) : path.join(app.getPath('appData'), 'Path of Exile 2 Skill Tree'));
// (the tests' windows are never shown, so nothing in them moves: a menu that slides open stayed at its first frame. Drawn open at once there, 29 Dec 2026)
if (process.env.POE2_APP_SELFTEST) app.commandLine.appendSwitch('force-prefers-reduced-motion');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true } }]);

// ---- the calculator's engine ----------------------------------------------------------------------------------------
let engine = null, nextId = 1;
const waiting = new Map();
// a build it never came back from held every question after it until the program was closed: stopped after four minutes, and the next one gets
// a new calculator. (Counted in ticks: a PC that slept counts none. The longest one known, every passive's value, takes about 20 seconds; 27 Dec 2026)
const TICK = +process.env.POE2_APP_SELFTEST_TICK || 10000;
let ticks = 0, starting = false;
setInterval(() => {
  if (!engine || (!waiting.size && !starting)) { ticks = 0; return; }
  if (++ticks < 24) return;
  ticks = 0;
  for (const [id, done] of waiting) { done({ ok: false, error: 'The calculator got stuck on this build and was started again.' }); waiting.delete(id); }
  engine.kill();
}, TICK).unref();
function startEngine() {
  const child = utilityProcess.fork(path.join(__dirname, 'server', 'engine_host.js'), [ENGINE_DIR, path.join(app.getPath('userData'), 'eng_user')],
    { cwd: path.join(ENGINE_DIR, 'calculator'), serviceName: 'Character Builder calculator', stdio: 'pipe' });
  if (child.stderr) child.stderr.on('data', (d) => { if (process.env.POE2_APP_SELFTEST) process.stderr.write('[engine] ' + d); });
  if (child.stdout) child.stdout.on('data', (d) => { if (process.env.POE2_APP_SELFTEST) process.stderr.write('[engine out] ' + d); });
  engine = child; starting = true; ticks = 0;
  child.up = new Promise((resolve) => {
    child.on('message', (m) => {
      starting = false; ticks = 0;
      if (m && m.ready) resolve(true);
      else if (m && m.failed) { resolve(m.failed); }
      else if (m && m.id && waiting.has(m.id)) { waiting.get(m.id)(m.body); waiting.delete(m.id); }
    });
    child.on('exit', () => {
      if (engine === child) engine = null;
      resolve('the engine stopped');
      for (const [id, done] of waiting) if (done.child === child) { done({ ok: false, error: 'The engine stopped' }); waiting.delete(id); }
    });
  });
  return child;
}
// one question at a time: with several in the calculator at once, the one it broke off on took the others with it (27 Dec 2026)
let line = Promise.resolve();
function calc(text) {
  const p = line.then(() => calcOne(text));
  line = p.catch(() => {});
  return p;
}
// the pages' last questions and their answers: Build Stats and the Build check ask the same one, and so does a step gone back to (27 Dec 2026)
const asked = new Map();
function calcPage(text) {
  const answer = asked.get(text) || calc(text).catch((e) => ({ ok: false, error: String(e.message || e) })).then((b) => { if (!b.ok) asked.delete(text); return JSON.stringify(b); });
  asked.delete(text); asked.set(text, answer);      // (the last asked stays longest)
  if (asked.size > 12) asked.delete(asked.keys().next().value);
  return answer;
}
async function calcOne(text) {
  let req;
  try { req = JSON.parse(text); } catch (e) { return { ok: false, error: String(e.message) }; }
  req = 'page' in req || 'xml' in req || 'character' in req ? req : { page: req };
  for (let attempt = 1; attempt <= 2; attempt++) {
    // (each waits for the engine it asked for: several at once, after one had stopped, stopped and started each other's, and the
    // ones over kept their memory until the program closed; 27 Dec 2026)
    const child = engine || startEngine(), ok = await child.up;
    // (stopped, not only forgotten: an engine left behind half started kept its memory until the program closed)
    if (ok !== true) { child.kill(); if (engine === child) engine = null; if (attempt === 2) return { ok: false, error: `The calculator did not start: one of the program's files is missing or blocked, often by a virus scanner. Unpack the program again; your saves stay. (${String(ok).slice(0, 300)})` }; continue; }
    if (engine !== child) continue;                  // (it stopped right after it was ready: start another)
    const id = nextId++;
    const body = await new Promise((resolve) => { resolve.child = child; waiting.set(id, resolve); child.postMessage({ id, req }); });
    if (!(body && body.error === 'The engine stopped')) return body;
  }
  return { ok: false, error: 'The calculator stopped twice while it worked on this build. Try again, or change something in the build.' };
}

const helpers = new Map(), HELPERS = +process.env.POE2_APP_SELFTEST_HELPERS || Math.max(1, os.cpus().length - 1);
let helperN = 0;
async function helperCount() {
  if (helpers.size && helperN) return helperN;      // (those at work would count as the PC being busy)
  const look = () => os.cpus().reduce((a, c) => { a[0] += c.times.idle; a[1] += Object.values(c.times).reduce((x, y) => x + y, 0); return a; }, [0, 0]);
  const a = look(); await new Promise((q) => setTimeout(q, 400)); const b = look();
  const idle = b[1] > a[1] ? (b[0] - a[0]) / (b[1] - a[1]) : 0.5, room = (os.freemem() - Math.max(2e9, os.totalmem() / 6)) / 0.7e9;
  if (helpers.size && helperN) return helperN;
  return (helperN = Math.max(1, Math.min(HELPERS, +process.env.POE2_APP_SELFTEST_HELPERS || Math.floor(idle * os.cpus().length) - 1, Math.floor(room))));
}
function helperStart(n) {
  const child = utilityProcess.fork(path.join(__dirname, 'server', 'engine_host.js'), [ENGINE_DIR, path.join(app.getPath('userData'), 'eng_user')],
    { cwd: path.join(ENGINE_DIR, 'calculator'), serviceName: 'Character Builder helper', stdio: 'ignore' });
  const h = { child, line: Promise.resolve(), left: 0, done: null, rest: null };
  h.up = new Promise((resolve) => {
    child.on('message', (m) => { if (m && m.ready) resolve(true); else if (m && m.failed) resolve(m.failed); else if (m && h.done) { h.done(m.body); h.done = null; } });
    child.on('exit', () => { if (helpers.get(n) === h) helpers.delete(n); resolve('it stopped'); if (h.done) { h.done({ ok: false, error: 'The calculator stopped' }); h.done = null; } });
  });
  child.on('spawn', () => { try { os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* as it is, then */ } });
  helpers.set(n, h);
  return h;
}
function helperCalc(n, text) {
  let page; try { page = JSON.parse(text); } catch (e) { return Promise.resolve({ ok: false, error: String(e.message) }); }
  const h = helpers.get(n) || helperStart(n);
  clearTimeout(h.rest); h.left++;
  const p = h.line.then(async () => {
    const ok = await h.up;
    if (ok !== true) { h.child.kill(); return { ok: false, error: `The calculator did not start: ${ok}` }; }
    const late = setTimeout(() => h.child.kill(), 180000);
    try { return await new Promise((resolve) => { h.done = resolve; h.child.postMessage({ id: 1, req: { page } }); }); } finally { clearTimeout(late); }
  }).catch((e) => ({ ok: false, error: String(e.message || e) }));
  h.line = p;
  return p.finally(() => { if (!--h.left) h.rest = setTimeout(() => h.child.kill(), 60000); });
}

// ---- the pages' requests ------------------------------------------------------------------------------------------------
const JSON_HEAD = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' };
const json = (body) => new Response(JSON.stringify(body), { headers: JSON_HEAD });
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.html': 'text/html',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ogg': 'audio/ogg', '.wav': 'audio/wav',
  '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.filter': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };

async function answer(request) {
  const url = new URL(request.url);
  let p; try { p = decodeURIComponent(url.pathname); } catch { return new Response('not found', { status: 404 }); }      // (a lone % in the address)
  const method = request.method;
  { const r = poeAccount.handle(url, method); if (r) return json(await r); }
  { const r = overlay.handle(url, method); if (r) return json(r); }
  if (p === '/calc-helper' && method !== 'POST') {
    const n = await helperCount(), up = parseInt(url.searchParams.get('n'), 10);
    if (!(url.searchParams.get('up') && up >= 0 && up < n)) return json({ n });
    // (made ready before it is asked; not asked within two minutes, it stops)
    let h = helpers.get(up); if (!h) { h = helperStart(up); h.rest = setTimeout(() => h.child.kill(), 120000); }
    return json({ n, up: (await h.up) === true });
  }
  if (method === 'POST') {
    const body = await request.text();
    if (p === '/calc') return new Response(await calcPage(body), { headers: JSON_HEAD });
    if (p === '/calc-helper') return json(await helperCalc(Math.max(0, Math.min(HELPERS - 1, parseInt(url.searchParams.get('n'), 10) || 0)), body));
    const fsave = filterSave.handle(url, body);
    if (fsave) return json(fsave);
    if (p === '/lootfilter-prices') return json(await prices.refresh(url));
    if (p === '/price-item') return json(await prices.priceItem(body));      // the overlay's price check
    if (p === '/import' || p === '/import-remove') {
      if (!importer) return json({ ok: false, error: 'this copy has no import tools' });
      const done = await importer.run({ site: SITE, data: DATA, text: body, remove: p === '/import-remove' ? url.searchParams.get('slug') || '' : null, get: webGet, page: cfPage, calc: (r) => calc(JSON.stringify(r)) });
      try { if (PACKED && done.removed) keep.forget(keepIn(), done.removed); else if (PACKED && done.ok) keep.remember(keepIn()); } catch { /* the import stands */ }
      return json(done);
    }
    if (p === '/export-share') return json(await exportShare.share(body, (u, o) => net.fetch(u, o)));   // Export this build: Share link
    if (p === '/save') return json({ ok: true });            // (the project's own screenshot helper: nothing to do here)
    return new Response('not found', { status: 404 });
  }
  if (p === '/lootfilter-folder') return json(filterSave.handle(url, null));
  if (p.startsWith('/price-')) { const r = await prices.handle(url); if (r) return json(r); }
  if (p.startsWith('/season-')) { const r = await season.handle(url); if (r) return json(r); }
  if (p === '/imports') {
    if (!importer) return new Response('not found', { status: 404 });
    const reg = path.join(DATA, 'raw', 'guides', '_imported.json');
    return json(readReg(reg));
  }
  // a file of the pages
  let file = path.normalize(path.join(SITE, p));
  if (file !== SITE && !file.startsWith(SITE + path.sep)) return new Response('not found', { status: 404 });
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!fs.existsSync(file)) return new Response('not found', { status: 404 });
  // (a file a virus scanner holds for a moment is asked for again; one that cannot be read at all is an error, not an answer: the page took
  // {"ok":false} for the passive tree and could not start, "Cannot read properties of undefined"; 28 Dec 2026)
  let r = null;
  for (let k = 0; !r; k++) try { r = await net.fetch(pathToFileURL(file).toString(), { method: method === 'HEAD' ? 'HEAD' : 'GET', headers: request.headers }); }
    catch { if (k === 3) return new Response('this file cannot be read', { status: 500 }); await new Promise((q) => setTimeout(q, 200)); }
  const h = new Headers(r.headers);
  const type = TYPES[path.extname(file).toLowerCase()];
  if (type) h.set('Content-Type', type);
  h.set('Cache-Control', 'no-cache');
  return new Response(method === 'HEAD' ? null : r.body, { status: r.status, headers: h });
}

// ---- the window -----------------------------------------------------------------------------------------------------------
let mainWin = null;
// an address outside the program goes to the PC's browser: web pages and mail only. Windows would run anything else (a
// file:, a program's own scheme), and an imported build's link can hold any text.
function outside(to) {
  if (process.env.POE2_APP_SELFTEST) return;         // a self-test shows nothing on the screen (24 Dec 2026)
  let u; try { u = new URL(to); } catch { return; }
  if (['http:', 'https:', 'mailto:'].includes(u.protocol)) shell.openExternal(u.href);
}
// links, keys and guards: the same for the main window and for a page it opens beside itself (Items, Filter)
function wire(win) {
  // (outside() alone opens anything: a frame with a program's own address in it would start that program)
  win.webContents.session.setPermissionRequestHandler((w, what, done) => done(what !== 'openExternal'));
  win.webContents.setWindowOpenHandler(({ url: to }) => {
    if (to.startsWith('app://')) return { action: 'allow', overrideBrowserWindowOptions: { width: 1400, height: 900, backgroundColor: '#07090f', autoHideMenuBar: true, icon: path.join(__dirname, 'icon.png') } };
    outside(to);
    return { action: 'deny' };
  });
  win.webContents.on('did-create-window', (child) => wire(child));
  // a page whose own process stopped (out of memory, say) is opened again; twice within a minute, it is left alone
  let fell = 0;
  win.webContents.on('render-process-gone', (e, d) => { if (d.reason === 'clean-exit' || win.isDestroyed() || Date.now() - fell < 60000) return; fell = Date.now(); win.webContents.reload(); });
  win.webContents.on('will-navigate', (e, to) => { if (!to.startsWith('app://')) { e.preventDefault(); outside(to); } });
  // F5 / Ctrl+R reload, F11 full screen, Ctrl+Shift+I the developer tools (the pages' own messages say "press F5")
  win.webContents.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return;
    if (i.key === 'F5' || (i.control && i.key.toLowerCase() === 'r')) { win.webContents.reload(); e.preventDefault(); }
    else if (i.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    else if (i.control && i.shift && i.key.toLowerCase() === 'i') { win.webContents.toggleDevTools(); e.preventDefault(); }
  });
}
function makeWindow(url) {
  const area = screen.getPrimaryDisplay().workArea;
  const win = new BrowserWindow({ ...area, backgroundColor: '#07090f', autoHideMenuBar: true, show: false,
    icon: path.join(__dirname, 'icon.png'), webPreferences: { contextIsolation: true, sandbox: true, spellcheck: false } });
  win.maximize();
  win.once('ready-to-show', () => win.show());
  wire(win);
  mainWin = win;
  win.loadURL(url);
  return win;
}

// ---- a check of the whole program with no window shown (POE2_APP_SELFTEST=1): every page loads with no errors, Build
// Stats, the Price Check's leagues and the loot filter folder answer; written to stdout and to selftest.json beside the program
async function selfTest() {
  const out = { pages: {}, errors: [] };
  const step = (s) => process.stderr.write(`[selftest] ${s}\n`);
  const win = new BrowserWindow({ show: false, width: 1600, height: 950, webPreferences: { contextIsolation: true, sandbox: true } });
  win.webContents.on('console-message', (e) => { if (e.level === 'error') out.errors.push(`${e.message} (${e.sourceId}:${e.lineNumber})`); });
  win.webContents.on('did-fail-load', (e, code, desc, u) => out.errors.push(`failed to load ${u}: ${desc}`));
  // the project's own page tests (tools/test_pages.mjs), in place of the check below; not in a built program
  if (!PACKED && process.env.POE2_APP_SELFTEST_ONLY) {
    try { out.tests = await require(process.env.POE2_APP_SELFTEST_ONLY)({ BrowserWindow, calc, step, errors: out.errors, overlay, wire, cfPage }); } catch (e) { out.errors.push('the page tests stopped: ' + e.stack); }
    fs.writeFileSync(process.env.POE2_APP_SELFTEST, JSON.stringify(out, null, 1));
    return;
  }
  for (const pg of ['index.html', 'items.html', 'craft.html', 'filter.html', 'maps.html', 'season.html']) {
    step('page ' + pg);
    await win.loadURL('app://poe2/' + pg);
    await new Promise((r) => setTimeout(r, 4000));
    out.pages[pg] = await win.webContents.executeJavaScript(`({ title: document.title, text: document.body.innerText.length,
      brokenImages: [...document.images].filter((i) => i.complete && !i.naturalWidth && i.getAttribute('src')).length })`);
  }
  step('calc');
  out.calc = await win.webContents.executeJavaScript(`(async () => {
    const b = await (await fetch('builds/lich-1v1f6ykmc14.json')).json();
    const st = b.stages[b.stages.length - 1];
    const gems = (await (await fetch('data/gems.json')).json()).gems;
    const by = {}; for (const g of gems) by[g.name.toLowerCase().replace(/[^a-z0-9]/g, '')] = g.id;
    const skills = st.gems.map((g) => by[g.skill.toLowerCase().replace(/[^a-z0-9]/g, '')]).filter(Boolean).map((id) => ({ gem: id, level: 20, supports: [] }));
    const req = { cls: b.class, asc: b.ascId, ascName: b.ascendancy, level: 100, alloc: st.alloc, attr: st.attr, skills, mainSkill: 1, gear: st.gear, config: {}, options: false };
    const o = await (await fetch('calc', { method: 'POST', body: JSON.stringify(req) })).json();
    return o.ok ? { life: Math.round(o.out.Life), es: Math.round(o.out.EnergyShield), skill: o.out._mainSkill, dps: Math.round(o.out.CombinedDPS || 0), seconds: o.out._seconds } : o;
  })()`);
  // the Character panel: its button and sign-in status; with POE2_APP_SELFTEST_CHAR=<a saved GGG character answer>,
  // the engine's own import of it (the calculator's ImportTab), as the panel's import does after signing in
  step('character');
  await win.loadURL('app://poe2/index.html');
  await new Promise((r) => setTimeout(r, 4000));
  out.character = await win.webContents.executeJavaScript(`(async () => {
    const st = await (await fetch('poe-account/status')).json();
    document.querySelector('#charBtn').click();
    await new Promise((r) => setTimeout(r, 800));
    return { button: !!document.querySelector('#charBtn'), status: st.ok, authed: st.authed, panel: document.querySelector('#charPanel').innerText.split('\\n').slice(0, 7) };
  })()`);
  if (process.env.POE2_APP_SELFTEST_CHAR) {
    const r = await calc(JSON.stringify({ character: fs.readFileSync(process.env.POE2_APP_SELFTEST_CHAR, 'utf8'), noSwap: false }));
    const x = (r && r.xml) || '';
    // questRewards: the lines of the import's "Quest rewards" group (app/test/selftest_character.json holds the two
    // +30 Spirit skulls: two lines; 1.0's quest reward passives, engine/headless.lua questRewardsFromPassives)
    const quest = /title="Quest rewards">([\s\S]*?)<\/CustomModifierBlock>/.exec(x);
    out.characterImport = r && r.ok ? { build: (/<Build[^>]*>/.exec(x) || [''])[0].slice(0, 160), items: (x.match(/<Item /g) || []).length, skills: (x.match(/<Skill /g) || []).length,
      questRewards: quest ? quest[1].split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : [] } : r;
  }
  step('leagues');
  out.leagues = await win.webContents.executeJavaScript(`fetch('price-leagues').then((r) => r.json()).then((j) => j.ok ? j.default + ' of ' + j.leagues.length : j.error)`);
  out.filterFolder = await win.webContents.executeJavaScript(`fetch('lootfilter-folder').then((r) => r.json()).then((j) => j.ok ? (j.exists ? 'found' : 'not there yet') : j.error)`);
  out.imports = await win.webContents.executeJavaScript(`fetch('imports').then((r) => r.status)`);
  // the Current Season page: the season's league and GGG's castle war in it
  out.season = await win.webContents.executeJavaScript(`(async () => {
    const l = await (await fetch('price-leagues')).json();
    const c = await (await fetch('season-castles?league=' + encodeURIComponent(l.default))).json();
    return c.ok ? { league: c.league, castles: c.castles.length, none: c.none, updated: c.updated } : c;
  })()`);

  step('import');
  if (PACKED && importer) {
    out.import = await win.webContents.executeJavaScript(`(async () => {
      const o = await (await fetch('import', { method: 'POST', body: 'https://pobb.in/3BsMrjELgZ7C' })).json();
      if (!o.ok) return o;
      const b = o.builds[0], listed = (await (await fetch('builds/index.json')).json()).some((e) => e.slug === b.slug);
      const r = await (await fetch('import-remove?slug=' + encodeURIComponent(b.slug), { method: 'POST', body: '' })).json();
      const gone = !(await (await fetch('builds/index.json')).json()).some((e) => e.slug === b.slug);
      return { ok: true, name: b.name, stages: b.stages.length, warnings: b.warnings, complete: b.complete.verdict, listed, removed: r.ok, gone };
    })()`);
  }
  // the in-game overlay: the game's log as the program reads it, then its window (made, never shown here) following a build
  step('overlay');
  app.once('browser-window-created', (e, w) => w.webContents.on('console-message', (ev) => { if (ev.level === 'error') out.errors.push(`overlay: ${ev.message} (${ev.sourceId}:${ev.lineNumber})`); }));
  out.overlay = await win.webContents.executeJavaScript(`(async () => {
    const s = await (await fetch('game-state')).json();
    const ob = document.querySelector('#ovBtn'), button = ob ? { shown: getComputedStyle(ob).display !== 'none', label: ob.textContent } : 'missing';
    localStorage.setItem('poe2pickedBuild', 'lich-1v1f6ykmc14');
    // the hotkeys must be on before the overlay was ever shown (21 Dec 2026: they came only with the first show).
    // false also when another copy of the program already holds them
    const before = await (await fetch('overlay-status')).json();
    const shown = await (await fetch('overlay?act=show', { method: 'POST', body: '' })).json();
    return { log: !!s.file, char: s.char, cls: s.cls, level: s.level, zone: s.zone, made: shown.made, button, keysBeforeShow: before.keysOn };
  })()`);
  await new Promise((r) => setTimeout(r, 5000));
  const ow = overlay.window();
  // (with the stand-in account, POE2_APP_SELFTEST_ACCOUNT: the build it picked by the tree, what it shows missing, app/test/selftest_account.json "expect" says what that must be)
  out.overlayPage = ow ? await ow.webContents.executeJavaScript(`(async () => {
    const q = (s) => document.querySelector(s), all = (s) => [...document.querySelectorAll(s)];
    const page = { title: q('#title').textContent, stage: (q('.stage') || {}).textContent, skills: all('.sk').length,
      icons: all('.sk .gi:not(.none)').length, who: q('#who').innerText.split('\\n')[0],
      picked: (all('#view .dim').map((e) => e.textContent).find((t) => /^Picked/.test(t)) || ''),
      passives: (all('#view .line').map((e) => e.textContent).find((t) => /Passives:/.test(t)) || ''),
      supportsMissing: all('.sup.lack').map((e) => e.textContent.replace(/\\s*\\u2717$/, '').trim()),
      uniquesMissing: all('#view .line').filter((e) => e.querySelector('.no') && e.querySelector('.uq')).map((e) => e.querySelector('.uq').textContent) };
    return page;
  })()`) : 'no window';
  // POE2_APP_SELFTEST_SHOT=<a .png file>: a picture of the overlay as it shows
  if (ow && process.env.POE2_APP_SELFTEST_SHOT) {
    fs.writeFileSync(process.env.POE2_APP_SELFTEST_SHOT, (await ow.webContents.capturePage()).toPNG());
  }
  if (ow && process.env.POE2_APP_SELFTEST_ACCOUNT) {
    const page = (js) => ow.webContents.executeJavaScript(js);
    const look = () => page(`({ signIn: !!document.querySelector('#signIn'), retry: !!document.querySelector('#retry'),
      who: document.querySelector('#who').innerText.split('\\n')[0], warn: [...document.querySelectorAll('#who .warn')].map((e) => e.textContent).join(' | ') })`);
    // the main page's Account box first, signed in: it must say so
    // (the panel is always open: it must notice by itself, within its 5-second look)
    const box = async () => { await new Promise((r) => setTimeout(r, 3000)); return win.webContents.executeJavaScript(`(document.querySelector('#ggOut') || {}).innerText || ''`); };
    const boxIn = await box();
    await page(`fetch('poe-account/logout', { method: 'POST', body: '' })`);
    await new Promise((r) => setTimeout(r, 5000));
    const out1 = await look();
    const boxOut = await box();
    await page(`(document.querySelector('#signIn') || { click() {} }).click()`);
    await new Promise((r) => setTimeout(r, 6000));
    const back = await look();
    const boxBack = await box();
    out.overlaySignIn = { signedOutShowsButton: out1.signIn, signedOutWarn: out1.warn, signedOutWho: out1.who, afterSignIn: back.who, buttonGone: !back.signIn,
      boxSignedIn: /Authenticated/.test(boxIn) && !/Link account/.test(boxIn), boxSignedOut: /Link account/.test(boxOut) && !/Authenticated/.test(boxOut),
      boxBackAfterOverlaySignIn: /Authenticated/.test(boxBack) && !/Link account/.test(boxBack) };
  }
  // locked: the page hides its buttons (clicks go to the game); unlocked again; then hidden
  const act = (x) => win.webContents.executeJavaScript(`fetch('overlay?act=${x}', { method: 'POST', body: '' }).then((r) => r.json())`);
  const looks = () => (ow ? ow.webContents.executeJavaScript("document.body.classList.contains('locked')") : null);
  const at = () => (ow ? ow.webContents.executeJavaScript("(() => { const b = document.querySelector('#body'); return { at: b.scrollTop, long: b.scrollHeight > b.clientHeight, more: document.querySelector('#foot').classList.contains('more') }; })()") : {});
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const l1 = await act('lock'); await wait(1500); const p1 = await looks();
  const s0 = await at(); await act('down'); await wait(300); const s1 = await at(); await act('up'); await wait(300); const s2 = await at();
  const l2 = await act('unlock'); await new Promise((r) => setTimeout(r, 1500)); const p2 = await looks();
  if (ow) ow.webContents.sendInputEvent({ type: 'mouseWheel', x: 200, y: 300, deltaX: 0, deltaY: -240, canScroll: true });
  let s3 = s2;   // (the hidden window plays the smooth scroll slowly: up to 8 seconds)
  for (let k = 0; k < 16 && s3.at < 100; k++) { await wait(500); s3 = await at(); }
  for (let k = 0; k < 40; k++) await act('down');
  await wait(400); const s4 = await at();
  out.overlayScroll = { long: s0.long, moreAtTop: s0.more, lockedDown: s1.at > s0.at, lockedUp: s2.at === s0.at, wheelUnlocked: s3.at >= 100, noMoreAtEnd: s4.more === false, places: [s0.at, s1.at, s2.at, s3.at, s4.at] };
  await act('hide');
  out.overlayLock = { locked: l1.locked, pageLocked: p1, unlocked: !l2.locked, pageUnlocked: p2 === false };
  const text = JSON.stringify(out, null, 1);
  // POE2_APP_SELFTEST=<a .json file>: the answer goes there (a Windows program has no console to print to)
  if (/\.json$/i.test(process.env.POE2_APP_SELFTEST)) fs.writeFileSync(process.env.POE2_APP_SELFTEST, text);
  else process.stdout.write(text + '\n');
  win.destroy();
}

// The program's own folder may not be written in, or something else stands in its place: there is no lock to be had then, and the program
// closed at once as if another one were open, with no word (28 Dec 2026)
function noFolder() {
  const dir = app.getPath('userData'), f = path.join(dir, `.${process.pid}.try`);
  try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f, 'x'); fs.rmSync(f, { force: true }); return ''; }
  catch (e) { return `The program keeps your saves and settings in this folder, and cannot write in it:\n${dir}\n\n${/^(EEXIST|ENOTDIR)$/.test(e.code) ? 'There is a file of that name where the folder should be.' : require('./server/trouble').fileTrouble(e, 'the folder')}\n\nMake the folder writable, or free some space, then start the program again.`; }
}
if (!app.requestSingleInstanceLock()) {
  const why = noFolder();
  if (why && process.env.POE2_APP_SELFTEST) fs.writeFileSync(process.env.POE2_APP_SELFTEST, JSON.stringify({ errors: [why] }));      // (a test shows nothing on the screen)
  else if (why) dialog.showErrorBox('Path of Exile Character Builder cannot start', why);
  app.quit();
} else {
  app.on('second-instance', () => { const w = mainWin; if (w && !w.isDestroyed()) {   // (not "the first window": that could be the overlay, or a guide's hidden one)
     if (w.isMinimized()) w.restore(); w.focus(); } });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    filterSave.setDocuments(() => app.getPath('documents'));
    poeAccount.init({ store: path.join(app.getPath('userData'), 'poe_account.json'), fetch: (u, o) => net.fetch(u, o),
      open: (u) => outside(u), engineDir: ENGINE_DIR, selfTest: !!process.env.POE2_APP_SELFTEST,
      importCharacter: (text, noSwap) => calc(JSON.stringify({ character: text, noSwap: !!noSwap })),
      // POE2_APP_SELFTEST_ACCOUNT=<app/test/selftest_account.json>: the self-test's stand-in account (self-test mode only)
      testAccount: process.env.POE2_APP_SELFTEST && process.env.POE2_APP_SELFTEST_ACCOUNT ? JSON.parse(fs.readFileSync(process.env.POE2_APP_SELFTEST_ACCOUNT, 'utf8')) : null });
    protocol.handle('app', (req) => answer(req).catch((e) => json({ ok: false, error: String(e.message || e) })));
    // builds imported before this update, back in the list; then all of them kept for the next one
    if (PACKED) try { keep.bringBack(keepIn()); keep.remember(keepIn()); } catch { /* starts without them */ }
    // what the pages keep (the tree, saves, own gear) goes to the disk every ten seconds and as the PC goes to sleep: Chromium leaves it for up to
    // a minute, and with the PC or the program gone from one moment to the next the last half minute of clicks was lost (27 Dec 2026)
    const toDisk = () => session.defaultSession.flushStorageData();
    setInterval(toDisk, 10000); powerMonitor.on('suspend', () => { toDisk(); savesCopy.flush(); });
    try { savesCopy.init({ folder: app.getPath('userData'), ipcMain, session: session.defaultSession, fresh: !!process.env.POE2_APP_SELFTEST && !process.env.POE2_APP_SELFTEST_KEEP }); } catch (e) { console.error(e); }
    startEngine();                                   // it takes a second or two: started now, ready by the first Build Stats
    // (the self-test's own folder has no overlay.json: the overlay stays off there, its requests still answer)
    // (whatever is wrong with it, the main window below is made)
    try { overlay.init({ BrowserWindow, globalShortcut: process.env.POE2_APP_SELFTEST ? NO_KEYS : globalShortcut, clipboard, screen, log: gameLog.reader(), icon: path.join(__dirname, 'icon.png'), folder: app.getPath('userData') }); } catch (e) { console.error(e); }
    if (process.env.POE2_APP_SELFTEST) selfTest().finally(() => app.quit());
    else {
      // the overlay is a window too: the program ends when its main window closes, overlay or not
      const w = makeWindow('app://poe2/index.html'); w.on('closed', () => app.quit());
      w.on('session-end', () => { toDisk(); savesCopy.flush(); });      // (Windows shuts down: no will-quit then)
    }
  });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => { savesCopy.flush(true); overlay.quit(); });
}

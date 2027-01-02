'use strict';
const fs = require('fs');
const path = require('path');

const KEYS = { toggle: 'Control+Shift+F9', lock: 'Control+Shift+F10', price: 'Control+Shift+F11', small: 'Control+Shift+F7', up: 'Control+Shift+Up', down: 'Control+Shift+Down' };
const QUIET = !!process.env.POE2_APP_SELFTEST;           // the self-test makes the window but never shows it
let E = null, win = null, cfg = null, store = null, saveTimer = null, keysOn = false, keysGot = {};

function load() {
  try { const c = JSON.parse(fs.readFileSync(store, 'utf8')); return c && typeof c === 'object' && !Array.isArray(c) ? c : {}; } catch { return {}; }
}
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(write, 400);
}
// (shown, or made whole, for a price only: what is kept is how it was before. Closed with the price open, the program started with it on, 27 Dec 2026)
// (beside it, then put in its place whole: with the disk full the file was left empty, and the overlay was off and back at its first place at the next start, 28 Dec 2026)
function write() {
  clearTimeout(saveTimer); saveTimer = null;
  const text = JSON.stringify({ ...cfg, small: !!cfg.small || smallAfter, shown: !!cfg.shown && !onlyPrice }, null, 1), tmp = `${store}.new`;
  try { fs.writeFileSync(tmp, text); try { fs.renameSync(tmp, store); } catch { fs.writeFileSync(store, text); } } catch { /* next time */ }
  try { fs.rmSync(tmp, { force: true }); } catch { /* the next write takes it */ }
}
// a kept place that is four whole numbers, or none (damaged: a window cannot be put there, and the program stopped at its start)
const sound = (b) => (b && ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(b[k])) ? { x: Math.round(b.x), y: Math.round(b.y), width: Math.max(200, Math.round(b.width)), height: Math.max(120, Math.round(b.height)) } : null);
// a place on a screen that is still there (a monitor unplugged since: the top right of the main screen)
function placed(b) {
  const area = E.screen.getPrimaryDisplay().workArea;
  // (no higher than the screen has room for: on a 1080p screen at 150% its last lines and lower edge were below it)
  const def = { width: 400, height: Math.max(200, Math.min(620, area.height - 100)), x: area.x + area.width - 420, y: area.y + 80 };
  if (!b) return def;
  const on = E.screen.getAllDisplays().map((d) => (cfg.small && d.bounds) || d.workArea).find((a) => b.x + Math.max(40, b.width / 2) > a.x && b.y + 20 > a.y && b.x < a.x + a.width - 40 && b.y < a.y + a.height - (cfg.small ? 15 : 40));
  // (taller or wider than the screen it is on, kept from a bigger one: made to fit, or its last lines could not be reached, 26 Dec 2026)
  // (only its bar on screen: its height is seen to when it is opened)
  const high = on && !cfg.small && b.height > on.height;
  if (on && (high || b.width > on.width)) {
    const width = Math.min(b.width, on.width), height = high ? on.height : b.height;
    b = { width, height, x: Math.max(on.x, Math.min(b.x, on.x + on.width - width)), y: high ? on.y : b.y };
  }
  return on ? b : def;
}
// shown again: its screen can have gone, or got smaller, while it was hidden
function backOnScreen() {
  const now = win.getBounds(), b = cfg.small ? { ...(cfg.bounds || now), x: now.x, y: now.y, width: now.width } : now, p = placed(b);
  if (p !== b) win.setBounds(cfg.small ? { ...p, height: BAR } : p);
}
function setLocked(locked) {
  cfg.locked = !!locked; save();
  if (!win) return;
  win.setIgnoreMouseEvents(cfg.locked);               // locked: every click goes to the game under it
  win.setFocusable(!cfg.locked);
  win.setSkipTaskbar(true);                           // (made focusable again, Windows would give it a taskbar button)
}
// only the title bar on screen, at the same place and width; cfg.bounds stays the whole overlay's
const BAR = 34;
const SLIDE = 330;
let shrink = null, leaving = null;
const sliding = () => !QUIET && !!win && pageUp && win.isVisible();
const slide = (away) => { if (win && pageUp && !QUIET) win.webContents.executeJavaScript(`window.overlayAway && window.overlayAway(${away})`).catch(() => {}); };
function setSmall(on) {
  cfg.small = !!on; save();
  if (!win) return;
  const now = win.getBounds();
  win.setMinimumSize(200, cfg.small ? BAR : 120);
  clearTimeout(shrink);
  if (cfg.small) {
    cfg.bounds = { ...(cfg.bounds || now), x: now.x, y: now.y, width: now.width };
    const bar = () => { if (win && cfg.small) { win.setResizable(false); win.setBounds({ ...win.getBounds(), height: BAR }); } };
    if (sliding()) shrink = setTimeout(bar, SLIDE); else bar();
  } else { win.setResizable(true); win.setBounds(whole({ ...placed(null), ...cfg.bounds, x: now.x, y: now.y })); }
  smallPage();
}
// (a bar moved to the foot of the screen: opened again there, its lower part was off it)
function whole(b) {
  const a = E.screen.getDisplayMatching({ ...b, height: BAR }).workArea, height = Math.min(b.height, a.height), width = Math.min(b.width, a.width);
  return { ...b, width, height, y: Math.max(a.y, Math.min(b.y, a.y + a.height - height)) };
}
let pageUp = false;                                  // (asked of a page still loading, an older answer could come after a newer one)
function smallPage() { if (win && pageUp) win.webContents.executeJavaScript(`document.body.classList.toggle('small', ${!!cfg.small}); window.overlaySmall && window.overlaySmall()`).catch(() => {}); }
const keep = () => { const b = win.getBounds(); cfg.bounds = cfg.small && cfg.bounds ? { ...cfg.bounds, x: b.x, y: b.y, width: b.width } : b; save(); };
function make() {
  win = new E.BrowserWindow({ ...placed(cfg.bounds), transparent: true, frame: false, resizable: true, minimizable: false, maximizable: false,
    minWidth: 200, minHeight: 120, fullscreenable: false, skipTaskbar: true, hasShadow: false, backgroundColor: '#00000000', alwaysOnTop: true, show: false,
    title: 'Overlay', icon: E.icon, webPreferences: { contextIsolation: true, sandbox: true, spellcheck: false, backgroundThrottling: false } });
  win.setAlwaysOnTop(true, 'screen-saver');           // above a borderless fullscreen game too
  win.setVisibleOnAllWorkspaces(true);
  // (move and resize, not moved and resized: Linux has only these; save() waits for the last one)
  win.on('move', keep);
  win.on('resize', keep);
  win.on('closed', () => { win = null; clearTimeout(shrink); clearTimeout(leaving); leaving = null; if (onlyPrice) cfg.shown = false; coming = onlyPrice = false; scrollKeys(false); });
  // its page's process stopped (out of memory, say): opened again, as the main window's is
  let fell = 0;
  win.webContents.on('render-process-gone', (e, d) => { if (d.reason === 'clean-exit' || !win || win.isDestroyed() || Date.now() - fell < 60000) return; fell = Date.now(); pageUp = false; win.webContents.reload(); });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.loadURL('app://poe2/overlay.html');
  setLocked(cfg.locked);
  pageUp = false; win.webContents.on('did-finish-load', () => { pageUp = true; smallPage(); });   // (its page opened again after its process stopped: small then too)
  if (cfg.small) setSmall(true);
  // shown without taking the keyboard from the game (or not at all: hidden again before its page was ready, it came up all the same)
  if (!QUIET) { coming = true; win.once('ready-to-show', () => { coming = false; if (win && cfg.shown) { win.showInactive(); slide(false); } }); }
}
let coming = false;                                  // made, its page not ready to be shown yet
const onScreen = () => !!win && !leaving && (win.isVisible() || (coming && !!cfg.shown));
function keys() {
  if (keysOn) return;
  keysOn = true;
  takeKeys();
}
const DOES = {
  toggle: () => toggle(),
  lock: () => { if (!onScreen()) show(); setLocked(!cfg.locked); },
  small: () => { if (!onScreen()) { setSmall(true); show(); } else { smallAfter = false; setSmall(!cfg.small); } },
  price: () => price(E.clipboard ? E.clipboard.readText() : ''),
};
// false when another program already holds the key: status() says so, and it is asked for again every 3 seconds until it is free
// (it was asked for once, at the start: a key held for that one moment was dead until the program was started again, 26 Dec 2026)
let keyTimer = null;
function takeKeys() {
  const want = scrollOn ? { ...DOES, ...SCROLLS } : DOES;      // (the scroll keys too: held by another program when the overlay came up, they were dead until it was shown again)
  for (const k in want) if (!keysGot[k]) keysGot[k] = E.globalShortcut.register(KEYS[k], want[k]);
  const all = Object.keys(want).every((k) => keysGot[k]);
  if (all) { clearInterval(keyTimer); keyTimer = null; } else if (!keyTimer) { keyTimer = setInterval(takeKeys, 3000); if (keyTimer.unref) keyTimer.unref(); }
}
// the two scroll keys only while the overlay is on screen: a hotkey is taken from every other program on the PC, and these two
// are used in text editors (24 Dec 2026: they were held from the program's start, overlay or not)
let scrollOn = false;
const SCROLLS = { up: () => scroll(-1), down: () => scroll(1) };
function scrollKeys(on) {
  if (on === scrollOn) return;
  scrollOn = on;
  if (on) { takeKeys(); return; }
  for (const k of ['up', 'down']) { if (keysGot[k]) E.globalShortcut.unregister(KEYS[k]); delete keysGot[k]; }      // (one another program holds is not ours to let go)
}
function scroll(dir) { if (win && (win.isVisible() || QUIET)) win.webContents.executeJavaScript(`window.overlayScroll && window.overlayScroll(${dir < 0 ? -1 : 1})`).catch(() => {}); }
function show() { clearTimeout(leaving); const back = leaving; leaving = null; keys(); scrollKeys(true); E.log.start(); cfg.shown = true; save(); if (!win) make(); else { const was = win.isVisible() && !back; backOnScreen(); if (!QUIET) { win.showInactive(); if (!was) slide(false); } } }
function hide() { onlyPrice = false; cfg.shown = false; save(); scrollKeys(false); if (!win || leaving) return; if (!sliding()) { win.hide(); return; } slide(true); leaving = setTimeout(() => { leaving = null; if (win) win.hide(); }, SLIDE); }
// the copied item goes to the overlay's price check. The clipboard is read at this key press only.
let smallAfter = false;                              // ... or was only its title bar: made small again
let onlyPrice = false;                               // the overlay was off and this key showed it: closing the price puts it away again
let asking = 0;
async function price(text) {
  const mine = ++asking, was = onScreen(), seen = (QUIET || (was && win.isVisible())) && !cfg.small;
  if (!was) { onlyPrice = true; show(); }
  if (cfg.small) { smallAfter = true; setSmall(false); }
  const page = win.webContents, ask = () => page.executeJavaScript(`window.overlayPrice ? window.overlayPrice(${JSON.stringify(String(text || '').slice(0, 20000))}) : ''`);
  try {
    let r = '';
    for (let k = 0; k < 300 && !r; k++) { if (page.isDestroyed() || mine !== asking) return ''; if (!page.isLoading()) r = await ask(); if (!r) await new Promise((q) => setTimeout(q, 100)); }      // (a window just made is still loading its page: 30 seconds, a PC busy with the game is slow)
    // (closed by the same item's key only where it was seen: a price left open in a hidden or small overlay came up and went at once)
    if (r === 'closed' && !seen && mine === asking) r = await ask();
    if (r === 'closed' && mine === asking) priceClosed();
    return r;
  } catch { return ''; }
}
function priceClosed() { if (smallAfter) { smallAfter = false; setSmall(true); } if (onlyPrice) hide(); }
function toggle() { if (onScreen()) hide(); else { onlyPrice = false; show(); } }
function status() { return { ok: true, shown: onScreen(), made: !!win, away: !!win && !cfg.shown, locked: !!cfg.locked, small: !!cfg.small, keys: { toggle: 'Ctrl+Shift+F9', lock: 'Ctrl+Shift+F10', price: 'Ctrl+Shift+F11', small: 'Ctrl+Shift+F7', up: 'Ctrl+Shift+Up', down: 'Ctrl+Shift+Down' }, keysOn: { ...keysGot } }; }

// E: { BrowserWindow, globalShortcut, clipboard, screen, log (game_log reader), icon, folder (the program's own folder) }
function init(env) {
  E = env;
  store = path.join(env.folder, 'overlay.json');
  cfg = load(); cfg.bounds = sound(cfg.bounds) || undefined;
  if (cfg.locked === undefined) cfg.locked = false;
  keys();
  cfg.shown = false;
}
// the pages' requests: game-state (the log: character, level, area), overlay-status, overlay?act=show|hide|toggle|lock|unlock|small|big|up|down
function handle(url, method) {
  const p = url.pathname;
  if (p === '/game-state') {
    const who = url.searchParams.get('char'), st = E.log.state(who);
    if (who && st.chars[who]) Object.assign(st, { char: who, cls: st.chars[who].cls, level: st.chars[who].level, levelWhen: st.chars[who].when });
    return { ok: true, ...st, overlay: status() };
  }
  if (p === '/overlay-status') return status();
  if (p === '/overlay' && method === 'POST') {
    const act = url.searchParams.get('act');
    if (act === 'show') { onlyPrice = false; show(); } else if (act === 'hide') hide(); else if (act === 'toggle') toggle();
    else if (act === 'lock') setLocked(true); else if (act === 'unlock') setLocked(false);
    else if (act === 'small' || act === 'big') { smallAfter = false; setSmall(act === 'small'); } else if (act === 'priceclosed') priceClosed();
    else if (act === 'up') scroll(-1); else if (act === 'down') scroll(1);
    else return { ok: false, error: 'unknown overlay action' };
    return status();
  }
  return null;
}
function quit() { clearInterval(keyTimer); keyTimer = null; if (saveTimer) write(); if (keysOn) E.globalShortcut.unregisterAll(); }

module.exports = { init, handle, quit, price, takeKeys, KEYS, window: () => win };

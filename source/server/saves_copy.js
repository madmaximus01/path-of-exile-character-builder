// A second copy of what the pages keep (the tree, saves, own gear, kept characters, choices), in a plain file in the program's own
// folder. With the page storage emptied, zeroed or cut off on the disk the program started, and all of it was gone with no word (28 Dec
// 2026). The pages' side is saves_copy_page.js. The page storage counts; the file is read back only at the start of the program, when the
// storage comes up empty, or older than the file (each has the time of its last change in it; emptied by the player, it still has that).
//   saves_copy.json            the copy          saves_copy.before.json      the one before it
//   saves_copy.unreadable.json one that could not be read, put aside
'use strict';
const fs = require('fs');
const path = require('path');

const NAME = 'saves_copy', KB = 1024;
let dir = '', keys = new Map(), at = 0, stamped = false;      // what the copy holds, the time of its last change, and whether the storage has that time too
let settled = false, good = false, changed = false, over = false, timer = null, busy = false, wrote = 0, size = 0;
const file = (what = '') => path.join(dir, `${NAME}${what}.json`);

function read(f) {
  const text = fs.readFileSync(f, 'utf8'), c = JSON.parse(text);
  if (!c || !Number.isFinite(c.at) || !c.keys || typeof c.keys !== 'object' || Array.isArray(c.keys)) throw new Error('not a copy');
  return { at: c.at, stamped: !!c.stamped, keys: new Map(Object.entries(c.keys).filter(([k, v]) => /^poe2/.test(k) && typeof v === 'string')), size: text.length };
}
// fresh: a self-test, which starts with nothing from the run before
function init({ folder, ipcMain, session, fresh }) {
  dir = folder;
  let c = null;
  if (!fresh) {
    try { c = read(file()); good = true; } catch (e) { if (e.code !== 'ENOENT') try { fs.renameSync(file(), file('.unreadable')); } catch { /* stays where it is */ } }
    if (!c) try { c = read(file('.before')); } catch { /* none */ }
  }
  if (c) ({ keys, at, stamped, size } = c);
  ipcMain.on('saves-start', (e, m) => { e.returnValue = ours(e) ? start(m) : null; });
  ipcMain.on('saves-back', (e) => { if (ours(e)) settled = true; });
  ipcMain.on('saves-now', (e, m) => { if (ours(e)) take(m); e.returnValue = true; });
  ipcMain.on('saves', (e, m) => { if (ours(e)) take(m); });
  session.registerPreloadScript({ type: 'frame', filePath: path.join(__dirname, 'saves_copy_page.js') });
}
const ours = (e) => /^app:\/\/poe2\//.test((e.senderFrame && e.senderFrame.url) || '');
// a page starts: what it is to put back (the first page of the program only; another that asks before that one is done gets the same)
function start({ n, empty }) {
  if (settled) return null;
  if (keys.size && ((empty && !n) || (stamped && n < at))) return { back: Object.fromEntries(keys), at, some: !empty };
  settled = true;
  return { all: true };
}
// changed entries (null: taken out by the player), or all there are
function take(m) {
  if (!m || !m.keys || typeof m.keys !== 'object') return;
  let any = false;
  if (m.all) for (const k of keys.keys()) if (!(k in m.keys)) { keys.delete(k); any = true; }
  for (const [k, v] of Object.entries(m.keys)) {
    if (v === null ? keys.delete(k) : typeof v === 'string' && keys.get(k) !== v) any = true;
    if (typeof v === 'string') keys.set(k, v);
  }
  if (Number.isFinite(m.n) && m.n > at) { at = m.n; stamped = !!m.stamped; any = true; }
  if (any) { changed = true; later(); }
}
// a second after a change; a big copy less often (4 seconds for each MB), and after a full disk once a minute
function later(wait = 1000) {
  if (timer || busy || over) return;
  timer = setTimeout(() => { timer = null; write(); }, Math.max(wait, wrote + size / KB * 4 - Date.now()));
  if (timer.unref) timer.unref();
}
const text = () => JSON.stringify({ about: 'A second copy of your saves and settings, written by the program. It is read back when the first one is lost.', at, stamped, keys: Object.fromEntries(keys) });
function place(tmp) {
  // (only a copy that can be read becomes the one before)
  if (good) try { fs.renameSync(file(), file('.before')); } catch { /* the new one takes its place */ }
  fs.renameSync(tmp, file()); good = true;
}
async function write() {
  if (busy || over || !changed) return;
  busy = true; changed = false;
  const t = text(), tmp = path.join(dir, `${NAME}.new.tmp`);
  let ok = false;
  try {
    const f = await fs.promises.open(tmp, 'w');
    try { await f.writeFile(t); await f.sync(); } finally { await f.close(); }
    if (over) throw new Error('closing');  // (flush() has written what is newer)
    place(tmp); ok = true; size = t.length;
  } catch { fs.rm(tmp, { force: true }, () => {}); }      // disk full, folder blocked: the copy before stays
  finally { busy = false; wrote = Date.now(); if (!ok) changed = true; if (changed) later(ok ? 1000 : 60000); }
}
// at once: the program closes (last), or the PC goes to sleep
function flush(last = false) {
  if (last) over = true;
  clearTimeout(timer); timer = null;
  if (!changed && !busy) return;
  const tmp = path.join(dir, `${NAME}.last.tmp`);
  try { const f = fs.openSync(tmp, 'w'); try { fs.writeFileSync(f, text()); fs.fsyncSync(f); } finally { fs.closeSync(f); } place(tmp); changed = false; wrote = Date.now(); }
  catch { try { fs.rmSync(tmp, { force: true }); } catch { /* fine */ } if (!last) later(60000); }
}
module.exports = { init, flush };

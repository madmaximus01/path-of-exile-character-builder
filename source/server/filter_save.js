// Saving the Loot Filter page's filter where Path of Exile 2 looks for filters: the JavaScript twin of
// web/tree/engine/filter_save.py.   GET /lootfilter-folder,  POST /lootfilter-save?name=<name>
// The game reads filters from Documents\My Games\Path of Exile 2\ (on Windows wherever Windows keeps Documents, often in
// OneDrive: Electron asks Windows); on Linux the game runs through Steam's Proton, inside the game's Proton folder.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const POE2_STEAM_ID = '2694490';
let documentsPath = () => path.join(os.homedir(), 'Documents');

function documents() {
  if (process.platform === 'win32') return documentsPath();
  const home = os.homedir();
  const roots = [path.join(home, '.steam', 'steam'), path.join(home, '.local', 'share', 'Steam'),
    path.join(home, '.var', 'app', 'com.valvesoftware.Steam', '.local', 'share', 'Steam')];
  const libs = [];
  for (const r of roots) {
    libs.push(r);
    const vdf = path.join(r, 'steamapps', 'libraryfolders.vdf');
    if (fs.existsSync(vdf)) for (const m of fs.readFileSync(vdf, 'latin1').matchAll(/"path"\s+"([^"]+)"/g)) libs.push(m[1]);
  }
  for (const lib of libs) {
    const d = path.join(lib, 'steamapps', 'compatdata', POE2_STEAM_ID, 'pfx', 'drive_c', 'users', 'steamuser', 'Documents');
    if (fs.existsSync(d)) return d;
  }
  return path.join(home, 'Documents');
}
const folder = () => path.join(documents(), 'My Games', 'Path of Exile 2');

function info() {
  const f = folder(), exists = fs.existsSync(f);
  return { ok: true, folder: f, exists, files: exists ? fs.readdirSync(f).filter((n) => n.endsWith('.filter')).sort() : [] };
}
// a filter this program made says so (my_filter.js stampLine); any other is somebody else's work
const ours = (p) => /^# MADE WITH: our PoE2 skill tree/m.test(fs.readFileSync(p, 'utf8'));
// written beside, then put in its place whole: with the disk full, half a filter was left where a good one had been, and the game
// refuses a filter that stops in the middle (26 Dec 2026)
function writeWhole(p, text) {
  const to = fs.existsSync(p) ? fs.realpathSync(p) : p, tmp = `${to}.${process.pid}.new`;
  try {
    fs.writeFileSync(tmp, text, 'utf8');
    try { fs.renameSync(tmp, to); } catch { fs.writeFileSync(to, text, 'utf8'); }        // (held open by another program: written into, as before)
  } finally { fs.rmSync(tmp, { force: true }); }
}
function save(name, text, over) {
  name = name.replace(/\.filter\s*$/i, '').replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ').trim().replace(/\.+$/, '').slice(0, 100) || 'My filter';
  const f = folder();
  fs.mkdirSync(f, { recursive: true });              // the game makes it the first time it runs; making it here is harmless
  const p = path.join(f, `${name}.filter`);
  // (23 Dec 2026: it was written over with no word said, a downloaded NeverSink filter too)
  if (!over && fs.existsSync(p) && !ours(p)) return { ok: false, taken: path.basename(p), error: `there is already a filter called ${path.basename(p)} that was not made here` };
  writeWhole(p, text);
  return { ok: true, path: p, name: path.basename(p) };
}

// url: a URL; body: the request's text (POST) -> the answer, or null when the address is not one of these
function handle(url, body) {
  try {
    if (url.pathname === '/lootfilter-folder') return info();
    if (url.pathname === '/lootfilter-save') {
      if (!body || body.length > 20000000) return { ok: false, error: 'no filter sent' };
      if (!/^(Show|Hide|Minimal)\b/m.test(body)) return { ok: false, error: 'that is not a filter' };
      return save(url.searchParams.get('name') || 'My filter', body, url.searchParams.get('over') === '1');
    }
  } catch (e) {
    return { ok: false, error: require('./trouble').fileTrouble(e, 'the filter') };
  }
  return null;
}

module.exports = { handle, setDocuments: (fn) => { documentsPath = fn; } };

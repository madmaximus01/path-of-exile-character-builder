// The builds brought in with Import a build, kept a second time in the program's settings folder (userData/imported). They live inside the
// program's own folder, so an update unpacked somewhere else, or over the old one, had none of them (26 Dec 2026).
//   remember(ctx)         after every import and at every start: what is not kept yet, or has changed, is copied there
//   forget(ctx, slug)     after "Remove"
//   bringBack(ctx)        at the start: a kept build that this copy's list does not have goes back in, as it was
// ctx: { site, data, folder }. A file that cannot be read or written is left alone: the program starts all the same.
'use strict';
const { shared } = require('./data_file');
const fs = require('fs'), path = require('path');
const read = (f) => { try { return shared(f); } catch { return null; } };
const write = (f, x) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(`${f}.new`, x); fs.renameSync(`${f}.new`, f); };
const places = (c) => ({ list: path.join(c.site, 'builds', 'index.json'), builds: path.join(c.site, 'builds'), guides: path.join(c.data, 'raw', 'guides'),
  reg: path.join(c.data, 'raw', 'guides', '_imported.json'), kept: path.join(c.folder, 'imported', '_imported.json'), dir: path.join(c.folder, 'imported') });
const plain = (name) => typeof name === 'string' && name === path.basename(name) && !/^\.|[\\/:]/.test(name);      // (a name out of a file: never a way to another folder)
const copy = (from, to) => { const b = fs.readFileSync(from); if (!fs.existsSync(to) || !fs.readFileSync(to).equals(b)) write(to, b); };
const same = (a, b) => { try { return fs.readFileSync(a).equals(fs.readFileSync(b)); } catch { return false; } };

function remember(ctx) {
  const p = places(ctx), reg = read(p.reg) || {}, list = read(p.list) || [], kept = read(p.kept) || {}; let n = 0;
  for (const [slug, v] of Object.entries(reg)) {
    const entry = list.find((e) => e.slug === slug); if (!entry || !plain(slug)) continue;
    try {
      copy(path.join(p.builds, `${slug}.json`), path.join(p.dir, 'builds', `${slug}.json`));
      for (const f of (v.created || []).filter(plain)) if (fs.existsSync(path.join(p.guides, f))) copy(path.join(p.guides, f), path.join(p.dir, 'guides', f));
      kept[slug] = { reg: v, entry }; n++;
    } catch { /* the next start tries again */ }
  }
  if (n && JSON.stringify(read(p.kept)) !== JSON.stringify(kept)) write(p.kept, JSON.stringify(kept, null, 1));
  return n;
}
function forget(ctx, slug) {
  const p = places(ctx), kept = read(p.kept); if (!kept || !Object.prototype.hasOwnProperty.call(kept, slug)) return false;
  const gone = kept[slug]; delete kept[slug];
  const used = new Set(Object.values(kept).flatMap((k) => (k.reg || {}).created || []));
  if (plain(slug)) fs.rmSync(path.join(p.dir, 'builds', `${slug}.json`), { force: true });
  for (const f of ((gone.reg || {}).created || []).filter(plain)) if (!used.has(f)) fs.rmSync(path.join(p.dir, 'guides', f), { force: true });
  write(p.kept, JSON.stringify(kept, null, 1));
  return true;
}
function bringBack(ctx) {
  const p = places(ctx), kept = read(p.kept), list = read(p.list), tree = read(path.join(ctx.site, 'data', 'tree.json')); const back = [];
  if (!kept || !Array.isArray(list) || !tree) return back;
  const have = new Set(list.map((e) => e.slug)), reg = read(p.reg) || {};
  for (const [slug, k] of Object.entries(kept)) {
    if (have.has(slug) || !plain(slug) || !k || !k.entry || k.entry.slug !== slug) continue;      // (one the program itself has now stays the program's)
    try {
      const from = path.join(p.dir, 'builds', `${slug}.json`), b = read(from); if (!b || !Array.isArray(b.stages)) continue;
      copy(from, path.join(p.builds, `${slug}.json`));
      for (const f of ((k.reg || {}).created || []).filter(plain)) { const g = path.join(p.dir, 'guides', f); if (fs.existsSync(g) && !fs.existsSync(path.join(p.guides, f))) copy(g, path.join(p.guides, f)); }
      list.push(k.entry); reg[slug] = k.reg; back.push(slug);
    } catch { /* it stays kept */ }
  }
  // a build still in the list whose line in the register is gone (a damaged one, 26 Dec 2026: it could not be deleted any more)
  let lines = 0;
  for (const [slug, k] of Object.entries(kept)) {
    if (reg[slug] || !plain(slug) || !k || !k.reg || !have.has(slug)) continue;
    const now = list.find((e) => e.slug === slug);
    if (k.entry && k.entry.name === now.name && same(path.join(p.dir, 'builds', `${slug}.json`), path.join(p.builds, `${slug}.json`))) { reg[slug] = k.reg; lines++; }      // (not one the program has itself)
  }
  if (!back.length) { if (lines) write(p.reg, JSON.stringify(reg)); return back; }
  const order = tree.classes.map((c) => c.name);
  list.sort((a, b) => order.indexOf(a.class) - order.indexOf(b.class) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  write(p.reg, JSON.stringify(reg)); write(p.list, JSON.stringify(list, null, 1));
  return back;
}
module.exports = { remember, forget, bringBack };

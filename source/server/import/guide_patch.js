'use strict';
const { shared } = require('./data_file');
const fs = require('fs');
const path = require('path');

const NOTE = /^made for patch [\d.]+: /;
const RENAMED = /^gems renamed in [\d.]+: /;
const STALE = /^its tree is not fully updated for [\d.]+: /;
const nz = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const ver = (s) => String(s || '').split('.').map((x) => parseInt(x, 10) || 0);
const cmp = (a, b) => { const x = ver(a), y = ver(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
const short = (v) => String(v).replace(/(\.\d+)\.0$/, '$1').replace(/^(\d+)\.0\.0$/, '$1.0');

// the versions a text names: "0.5.5", "[0.5]", "0.55" (written for 0.5.5), "1.0", "1.0.1"; not prices or levels
function versionsIn(text) {
  const out = [];
  for (const m of String(text || '').matchAll(/(?:^|[^\d.])((?:0\.[1-9]\d?|1\.\d)(?:\.\d)?)(?![\d.%]|\s*(?:[km]\b|div|ex|chaos|s\b|sec))/gi)) {
    let v = m[1];
    if (/^0\.\d\d$/.test(v)) v = `0.${v[2]}.${v[3]}`;
    out.push(v);
  }
  return out;
}

function patchOf(b, newIds, latest = null) {

  const texts = [b.patch, b.guideName, b.name, b.league, ...(b.stages || []).map((st) => st.guideTitle || '')];
  let best = null;
  // a version past the game's own (latest: the tree's patch) is not a patch but the guide's name for its own version

  for (const t of texts) for (const v of versionsIn(t)) if ((!latest || cmp(v, latest) <= 0) && (!best || cmp(v, best) > 0)) best = v;

  // wins over versions in its stage names, which can be the author's own build versions ("ICE MONK 1.0")
  const tag = /^\s*\[\s*v?((?:0\.[1-9]\d?|1\.\d)(?:\.\d)?)\s*\]/i.exec(b.guideName || b.name || '');
  if (tag && (!latest || cmp(tag[1], latest) <= 0)) best = versionsIn(`[${tag[1]}]`)[0] || tag[1];
  const usesNew = newIds.size && (b.stages || []).some((st) => (st.alloc || []).some(([id]) => newIds.has(id)));
  // (passives that are not on 0.5's tree: a guide that names a patch before 0.5 may take them from its own, older tree,
  // so only a guide naming 0.5 or no patch at all is raised by them)
  if (usesNew && (!best || (cmp(best, '0.5') >= 0 && cmp(best, '1.0') < 0))) best = '1.0';

  if (!best && b.guideDate && b.guideDate >= '2026-12-10') best = '1.0';
  // a the calculator file that names its own tree (calculator.js: treeVersion): 1_0 is 1.0
  if (b.treeVersion && /^\d+_\d+$/.test(b.treeVersion)) { const v = b.treeVersion.replace('_', '.'); if (!best || cmp(v, best) > 0) best = v; }
  return best || '0.5';
}

// site: the folder with data/ (web/tree, or this program's copy); dir: the builds folder; slugs: only these (a Set);
// write(file, build); returns {counts}
function guidePatch({ site, dir, slugs = null, write }) {
  const tree = shared(path.join(site, 'data', 'tree.json'));
  // the big patch only: a small update (1.0.1) changes numbers, and a guide made for 1.0 is not behind because of it
  const latest = (tree.meta && tree.meta.patch) || '1.0.0', line = ver(latest).slice(0, 2).join('.'), current = `${line}.0`;
  const f = path.join(site, 'data', 'tree_new_ids.json');
  const extra = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
  const newIds = new Set(extra.ids || []);
  const have = new Set(tree.nodes.map((n) => n.id));
  const goneName = extra.gone || {};
  // gems the patch renamed (GGG's own notes, data/patch_1_0.json "renamed"), by a loose match of the old name; only
  // where the old name is no longer a gem (tools/guide_patch.mjs --ids writes both into tree_new_ids.json)
  const gemsNow = new Set((extra.gems || []).map(nz));
  const ren = new Map(Object.entries(extra.renamed || {}).map(([a, b]) => [nz(a), b]).filter(([a]) => !gemsNow.has(a)));
  const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
  const counts = {};
  for (const e of index) {
    if (slugs && !slugs.has(e.slug)) continue;
    const file = path.join(dir, `${e.slug}.json`);
    if (!fs.existsSync(file)) continue;
    const b = JSON.parse(fs.readFileSync(file, 'utf8'));
    let p = patchOf(b, newIds, latest);
    if (ver(p).slice(0, 2).join('.') === line) p = line;
    // the renames, in every stage's skills and supports
    const done = new Map();
    const rename = (n) => { const to = ren.get(nz(n)); if (!to) return n; done.set(n, to); return to; };
    for (const st of b.stages || []) for (const g of st.gems || []) {
      if (g.skill) g.skill = rename(g.skill);
      if (g.name) g.name = rename(g.name);
      g.supports = (g.supports || []).map((s) => (typeof s === 'string' ? rename(s) : (s && s.name ? { ...s, name: rename(s.name) } : s)));
    }
    const old = cmp(p, current) < 0 && cmp(short(p), short(current)) < 0;
    const problems = (b.problems || []).filter((x) => !NOTE.test(x) && !RENAMED.test(x) && !STALE.test(x));
    const named = (b.problems || []).flatMap((x) => { const m = /node ids are not on the [\d.]+ tree[^[]*\[([\d, ]+)\]/.exec(x); return m ? m[1].split(',').map(Number) : []; })
      .concat((b.stages || []).flatMap((st) => st.goneIds || []));   // (note_tidy.js keeps them there once the note names them)
    const gone = [...new Set((b.stages || []).flatMap((st) => (st.alloc || []).map(([id]) => id)).concat(named).filter((id) => id && !have.has(id)))];
    if (!old && gone.length) problems.push(`its tree is not fully updated for ${short(current)}: the guide still takes ${gone.length} passive${gone.length > 1 ? 's' : ''} ${short(current)} took out, left out here (${gone.slice(0, 6).map((id) => goneName[id] || `#${id}`).join(', ')}${gone.length > 6 ? ' ...' : ''}), and some others may have moved`);
    const was = (b.problems || []).find((x) => RENAMED.test(x));
    if (done.size && old) problems.push(`gems renamed in ${short(current)}: ` + [...done].map(([a, c]) => `${a} is now ${c}`).join('; '));
    else if (was && old) problems.push(was);
    counts[short(p)] = (counts[short(p)] || 0) + 1;
    if (!done.size && b.patch === short(p) && JSON.stringify(problems) === JSON.stringify(b.problems || [])) continue;
    b.patch = short(p);
    b.problems = problems;
    write(file, b);
  }
  return { counts };
}

module.exports = { guidePatch, patchOf, versionsIn };

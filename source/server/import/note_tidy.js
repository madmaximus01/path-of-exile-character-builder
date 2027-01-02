'use strict';
const fs = require('fs');
const path = require('path');

const GONE_NOTE = 'gems no longer in the game, and what does their job here: ';
const RENAMED = /^gems renamed in [\d.]+: /;
const IDS = /^stage "(.*)": (\d+) node ids are not on the ([\d.]+) tree[^[]*\[([\d, ]*)\]$/;

function names(ids, gone, n) {
  const c = new Map();
  for (const id of ids) { const nm = String(gone[id] || '').trim(); if (nm) c.set(nm, (c.get(nm) || 0) + 1); }
  const list = [...c].map(([nm, k]) => (k > 1 ? `${nm} (${k})` : nm));
  if (!list.length) return '';
  const known = [...c.values()].reduce((a, b) => a + b, 0);
  return (known === n ? ': ' : ', among them ') + list.join(', ');
}

// a skill has at most five sockets; what a guide lists after the fifth gem is left off everywhere (skills.js, the calculator),
// and nothing said so (24 Dec 2026: a banner and a totem spell of two guides)
const TOO_MANY = 'more gems than a skill has sockets (5), so the last is not counted: ';
function tooMany(b) {
  const by = new Map();
  for (const st of b.stages || []) for (const g of st.gems || []) {
    const over = (g.supports || []).slice(5).map((x) => (typeof x === 'string' ? x : (x && (x.name || x.support)) || '')).filter(Boolean);
    if (over.length) { const k = `${over.join(', ')} in ${g.skill}`; by.set(k, (by.get(k) || []).concat(`"${st.title}"`)); }
  }
  return by.size ? TOO_MANY + [...by].map(([k, t]) => `${k} (${t.join(', ')})`).join('; ') : '';
}

const SUPS = /^(Supports changed: |Supports in sockets the guide leaves free: )/;
function lastLook(b, ps) {
  const stages = b.stages || [], titles = new Set(stages.flatMap((st) => [st.title, st.guideTitle]).filter(Boolean));
  const rows = stages.flatMap((st) => st.gems || []), skills = new Set(rows.map((g) => g.skill));
  const held = new Set(rows.flatMap((g) => [g.skill, g.monsterWas, ...(g.supports || [])]).filter(Boolean));
  const EACH = { 'Tame Beast': 'Each beast', 'Bind Spectre': 'Each spectre' };
  const now = (k) => {
    if (skills.has(k) || Object.values(EACH).includes(k)) return k;
    const by = [...new Set(rows.filter((g) => g.monsterWas === k).map((g) => g.skill))];
    return by.length > 1 ? EACH[k] || k : by[0] || '';
  };
  return ps.flatMap((p) => {
    const step = /^stage "(.*?)": /.exec(p);
    if (step && !titles.has(step[1])) return [];
    if (step) {
      const st = stages.find((x) => x.title === step[1]), on = new Set(((st || {}).alloc || []).map(([id]) => id));
      if (st && st.redrawn && / redrawn on the /.test(p)) {
        const k = (st.redrawn.added || []).filter((x) => on.has(x.id)).length;
        p = p.replace(/; \d+ passives? added/, k ? `; ${k} passive${k > 1 ? 's' : ''} added` : '');
      }
      return [p];
    }
    const m = SUPS.exec(p);
    if (m) {
      const change = m[1].startsWith('Supports changed'), tail = change ? '.' : ' (what helps most there, or what other builds put on the same skill).';
      if (!p.endsWith(tail)) return [p];
      // a part starts with a skill's name; a reason can hold "; " itself
      const parts = [];
      for (const x of p.slice(m[1].length, -tail.length).split('; ')) {
        if (!parts.length || (change ? /^[^(]+? (?:takes [^(]+ in place of|no longer takes) /.test(x) : /^[^,]+?: [A-Z]/.test(x))) parts.push(x); else parts[parts.length - 1] += `; ${x}`;
      }
      const out = parts.flatMap((x) => {
        const c = change ? / (?:takes [^(]+ in place of|no longer takes) /.exec(x) : /: (?=[A-Z][^:]*$)/.exec(x);
        if (!c) return [x];
        const k = now(x.slice(0, c.index));
        return k ? [k + x.slice(c.index)] : [];
      });
      return out.length ? [m[1] + out.join('; ') + tail] : [];
    }
    if (p.startsWith(GONE_NOTE)) {
      return [GONE_NOTE + p.slice(GONE_NOTE.length).split('; ').map((x) => {
        // (one that only fills a slot, or has a job in one step and fills one in another: 28 Dec 2026, "Maim only fills its slot" in a
        // build with no Maim)
        const s = /^(.*?): (?:([^(]*?), )?(?:elsewhere )?([^(]*?) only fills? its slot( \(.*\))$/.exec(x);
        if (s) {
          const [job, fill] = [s[2], s[3]].map((l) => (l || '').split(' or ').map((n) => n.trim()).filter((n) => held.has(n)));
          return `${s[1]}: ${[...(job.length ? [job.join(' or ')] : []), ...(fill.length ? [`${job.length ? 'elsewhere ' : ''}${fill.join(' or ')} only ${fill.length > 1 ? 'fill' : 'fills'} its slot${s[4]}`] : job.length ? [] : [`left out${s[4]}`])].join(', ')}`;
        }
        const c = /^(.*?): ([^,(]+)$/.exec(x);
        if (!c || /^left out/.test(c[2])) return x;
        const ok = c[2].split(' or ').filter((n) => held.has(n.trim()));
        return `${c[1]}: ${ok.length ? ok.join(' or ') : 'left out'}`;
      }).join('; ')];
    }
    return [p];
  });
}

function tidyBuild(b, gone) {
  let ps = (b.problems || []).slice();
  const before = JSON.stringify(ps);
  const many = tooMany(b), at5 = ps.findIndex((p) => p.startsWith(TOO_MANY));
  if (at5 >= 0) { if (many) ps[at5] = many; else ps.splice(at5, 1); } else if (many) ps.push(many);
  // 1. the tree notes
  for (const st of b.stages || []) {
    const titles = [st.title, st.guideTitle].filter(Boolean);
    const at = ps.findIndex((p) => { const m = IDS.exec(p); return m && titles.includes(m[1]); });
    let line = '';
    if (at >= 0) {
      const [, t, n, patch, list] = IDS.exec(ps[at]);
      const ids = list.split(',').map((x) => Number(x.trim())).filter(Boolean);
      st.goneIds = ids;
      const k = Number(n);
      line = `${k} of the guide's passives ${k > 1 ? 'are' : 'is'} no longer on the ${patch} tree` + names(ids, gone, k);
      if (!st.redrawn) ps[at] = `stage "${t}": ${line}, so ${k > 1 ? 'they are' : 'it is'} left out`;
      else ps.splice(at, 1);
    }
    if (!st.redrawn) continue;
    const me = `stage "${st.title}": `;
    ps = ps.filter((p) => !(p.startsWith(me) && /, so it joins up on the /.test(p)));
    const r = ps.findIndex((p) => p.startsWith(me) && /: redrawn on the /.test(p));
    if (r >= 0 && line && !/ no longer on the /.test(ps[r])) ps[r] = `${ps[r]}; ${line}`;
  }
  // 2 and 3. what each gem a gem note names became in this build (a swap's from -> to, followed through)
  const to = new Map();
  for (const st of b.stages || []) for (const g of st.gems || []) for (const s of g.swapped || []) if (s.from && !to.has(s.from)) to.set(s.from, s.to || null);
  const held = new Set((b.stages || []).flatMap((st) => (st.gems || []).flatMap((g) => [g.skill, ...(g.supports || [])])));
  const now = (n) => { let x = n; const seen = new Set(); while (x && !held.has(x) && to.has(x) && !seen.has(x)) { seen.add(x); x = to.get(x); } return x; };
  ps = ps.map((p) => {
    if (p.startsWith(GONE_NOTE)) {
      return GONE_NOTE + p.slice(GONE_NOTE.length).split('; ').map((part) => {
        const m = /^(.*?): (.*)$/.exec(part);
        if (!m) return part;
        const [, old, rest] = m;
        const f = /^(?:(.*?), )?(?:elsewhere )?(.*?) only fills? its slot \((.*)\)$/.exec(rest);
        const swap = (list) => [...new Set(list.split(' or ').map((x) => now(x.trim())).filter(Boolean))];
        if (!f) {
          if (/^left out/.test(rest)) return part;
          const j = swap(rest);
          return `${old}: ${j.length ? j.join(' or ') : 'left out'}`;
        }
        const job = f[1] ? swap(f[1]) : [];
        const fill = swap(f[2]).filter((x) => !job.includes(x));
        const out = [];
        if (job.length) out.push(job.join(' or '));
        if (fill.length) out.push(`${job.length ? 'elsewhere ' : ''}${fill.join(' or ')} only ${fill.length > 1 ? 'fill' : 'fills'} its slot (${f[3]})`);
        else if (!job.length) out.push(`left out (${f[3]})`);
        return `${old}: ${out.join(', ')}`;
      }).join('; ');
    }
    if (RENAMED.test(p)) {
      const bare = (s) => String(s).replace(/ [IVX]+$/, '');
      const [head] = RENAMED.exec(p);
      return head + p.slice(head.length).split('; ').map((x) => {
        const [a, c] = x.split(' is now ');
        if (!c) return x;
        const c0 = c.replace(/ \(this build takes .*\)$/, '');
        const n = now(c0);
        return n && n !== c0 && !held.has(c0) ? `${a} is now ${c0} (this build takes ${n}${bare(n) === bare(c0) ? ', a better rank' : ' in its place'})` : `${a} is now ${c0}`;
      }).join('; ');
    }
    return p;
  });
  ps = lastLook(b, ps);
  // notes whose step takes them out and puts them back go last, in this order: a repeat run and a first make left them in different places
  // (26 Dec 2026: 90 builds differed from a fresh import by nothing else)
  const LAST = ["the endgame stage's skills reserve about ", 'its ascendancy: ', 'a tree too small: ', 'the same weapons in both sets: ', '"pick one" passives with no option', 'Repeated skills: ', 'Trigger gem changed: ', 'its +5 attribute passives: ', 'attribute passives with no attribute picked in the guide for that step: ', 'attribute passives chosen for one step, '], at = (p) => LAST.findIndex((x) => String(p).startsWith(x));
  ps = [...ps.filter((p) => at(p) < 0), ...LAST.flatMap((_, k) => ps.filter((p) => at(p) === k))];
  if (JSON.stringify(ps) === before) return false;
  b.problems = ps;
  return true;
}

const LEFT = 'still from before ', TREES = /^(made for patch [\d.]+: |its trees were made for 0\.5, before 1\.0: |its tree is not fully updated for [\d.]+: )/;
const nz = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
// what the game has now, from the page's own data
function gameNow(site) {
  const j = (f) => { const p = path.join(site, 'data', f); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null; };
  const tree = j('tree.json'), ids = j('tree_new_ids.json'), swaps = j('gem_swaps.json'), db = j('itemdb.json'), lim = j('rune_limits.json');
  if (!tree || !ids || !swaps || !db || !lim) return null;
  const on = new Set(db.items.map((x) => nz(x.n)));
  return { patch: String(tree.meta.patch).split('.').slice(0, 2).join('.'), nodes: new Set(tree.nodes.map((n) => n.id)), gone: ids.gone || {},
    noGem: new Set([...swaps.gone, ...Object.keys(swaps.skills || {})]), noItem: new Set([...(db.retired || []).map((x) => nz(x.n)), ...lim.gone.map(nz)].filter((n) => !on.has(n))) };
}
function leftOver(b, G) {
  const out = new Set();
  for (const st of b.stages || []) {
    for (const [id] of st.alloc || []) if (!G.nodes.has(id)) out.add(G.gone[id] || `passive ${id}`);
    for (const g of st.gems || []) for (const n of [g.skill, ...(g.supports || []).map((x) => (typeof x === 'string' ? x : x && x.name))]) if (n && G.noGem.has(n)) out.add(n);
    for (const g of [...(st.gear || []), ...(st.squireGear || [])]) for (const n of [g.name, g.base, ...(g.runes || [])]) if (n && G.noItem.has(nz(n))) out.add(n);
  }
  return [...out];
}
function upToDate(b, G) {
  const was = JSON.stringify([b.now, b.problems]);
  // a step the redraw could not bring over keeps its note on the passives it is without
  const open = (b.stages || []).some((st) => (st.goneIds || []).length && !st.redrawn), left = leftOver(b, G);
  let ps = (b.problems || []).filter((p) => !p.startsWith(LEFT) && (!TREES.test(p) || open && !p.startsWith('made for patch ')));
  if (left.length) ps = [`${LEFT}${G.patch}, and no longer in the game: ${left.join(', ')}`, ...ps];
  if (b.problems || ps.length) b.problems = ps;
  if (/^0/.test(String(b.patch || '')) && !left.length && !open) b.now = G.patch; else delete b.now;
  return JSON.stringify([b.now, b.problems]) !== was;
}

// dir: the builds folder; site: the folder with data/ (for tree_new_ids.json)
function noteTidy({ dir, site, slugs = null, write, log = () => {} }) {
  site = site || path.join(dir, '..');
  const f = path.join(site, 'data', 'tree_new_ids.json');
  const gone = fs.existsSync(f) ? (JSON.parse(fs.readFileSync(f, 'utf8')).gone || {}) : {};
  const G = gameNow(site), ixFile = path.join(dir, 'index.json');
  const list = slugs ? [...slugs] : (fs.existsSync(ixFile) ? JSON.parse(fs.readFileSync(ixFile, 'utf8')).map((e) => e.slug)
    : fs.readdirSync(dir).filter((x) => x.endsWith('.json')).map((x) => x.slice(0, -5)));
  let n = 0;
  for (const slug of list) {
    const bf = path.join(dir, `${slug}.json`);
    if (!fs.existsSync(bf)) continue;
    const b = JSON.parse(fs.readFileSync(bf, 'utf8'));
    const had = JSON.stringify(b.stages.map((st) => st.goneIds || null));
    const tidy = tidyBuild(b, gone), changed = (G && upToDate(b, G)) || tidy;
    if (changed || had !== JSON.stringify(b.stages.map((st) => st.goneIds || null))) { write(bf, b); n++; }
  }
  log(`notes on the guides brought in line with the builds: ${n} builds`);
  return { builds: n };
}

module.exports = { noteTidy, tidyBuild, gameNow, leftOver, upToDate };

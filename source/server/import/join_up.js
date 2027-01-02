'use strict';
const { shared } = require('./data_file');
const fs = require('fs');
const path = require('path');

const MAX_GAP = 2;
// a gap the game's own update made on the current patch (proof: the tree before the update, tree_prev_links.json) may be
// longer: the guide was right on this patch until the update, and the game now asks for the way round (19 Dec 2026: four
// Cyclone and slam guides' Greatsword cluster is 3 passives off once 37084-58815 went). The points check still applies.
const MAX_GAP_PREV = 4;
const NOT_OLD = 'loose on the older trees too: not an older-tree change, so left as the guide has it';

// a note in the build's problems: in place of its old one, else at the end (so a second run changes nothing)
function putNote(list, mine, note) {
  const out = [...(list || [])], at = out.findIndex(mine);
  if (at < 0) out.push(note); else { out[at] = note; for (let k = out.length - 1; k > at; k--) if (mine(out[k])) out.splice(k, 1); }
  return out;
}

// site: the folder with model.js and data/ (web/tree, or this program's copy); dir: the builds folder (with index.json);
// slugs: only these (a Set), or all in the index; write(file, build); check: report only
function joinUp({ site, dir, slugs = null, write, check = false, log = () => {} }) {
  const { TreeModel } = require(path.join(site, 'model.js'));
  const tree = shared(path.join(site, 'data', 'tree.json'));
  // the older trees' links, together: a gap that joins on either is the older layout. 'prev' is the current patch's tree
  // as it was before the game's last update (19 Dec 2026: an update to 1.0 took away the link between the two Two Handed
  // Damage passives 37084 and 58815, and six stages of guides drawn on 1.0 came loose; tools/join_up.mjs --prev)
  let OLD = null;
  for (const v of ['0_4', '0_5']) {
    const f = path.join(site, 'data', `tree_${v}_links.json`);
    if (!fs.existsSync(f)) continue;
    OLD = OLD || new Map();
    for (const [a, list] of JSON.parse(fs.readFileSync(f, 'utf8')).links) OLD.set(a, [...new Set([...(OLD.get(a) || []), ...list])]);
  }
  // kept apart from the older trees: it is nearly the current tree, so only what joined on it and does NOT join on the
  // current tree's own links counts (a passive loose for another reason, a weapon set or a jewel area, is not the update's)
  const prevFile = path.join(site, 'data', 'tree_prev_links.json');
  const PREV = fs.existsSync(prevFile) ? new Map(JSON.parse(fs.readFileSync(prevFile, 'utf8')).links) : null;
  const CUR = new Map();
  for (const n of Array.isArray(tree.nodes) ? tree.nodes : Object.values(tree.nodes)) for (const [to] of n.out || []) {
    CUR.set(n.id, [...(CUR.get(n.id) || []), to]); CUR.set(to, [...(CUR.get(to) || []), n.id]);
  }
  const PATCH = (tree.meta && tree.meta.patch) || 'current';

  const loadStage = (b, st) => {
    const m = new TreeModel(tree);
    m.load({ cls: b.class, asc: b.ascId, alloc: st.alloc, attr: st.attr, granted: st.granted || [], zones: st.zones || [], starts: st.starts || [], choices: st.choices || {} });
    return m;
  };
  const joinedOnOld = (st, loose, LINKS = OLD) => {
    if (!LINKS) return new Set();
    const taken = new Set(st.alloc.map(([id]) => id)), seen = new Set([...taken].filter((id) => !loose.includes(id))), todo = [...seen];
    while (todo.length) for (const y of LINKS.get(todo.pop()) || []) if (taken.has(y) && !seen.has(y)) { seen.add(y); todo.push(y); }
    return new Set(loose.filter((id) => seen.has(id)));
  };
  function joinStage(b, st) {
    const m = loadStage(b, st);
    let loose = m.unconnected([]);
    if (!loose.length) return null;
    const now = joinedOnOld(st, loose, CUR);
    const byUpdate = new Set([...joinedOnOld(st, loose, PREV)].filter((id) => !now.has(id)));
    const old = new Set([...joinedOnOld(st, loose), ...byUpdate]), notOld = loose.filter((id) => !old.has(id));
    loose = loose.filter((id) => old.has(id));
    const why0 = new Map(notOld.map((id) => [id, NOT_OLD]));
    if (!loose.length) return { m, added: [], before: new Map(), left: notOld, why: why0 };
    const mode = new Map(loose.map((id) => [id, m.alloc.get(id)]));
    for (const id of loose) m.alloc.delete(id);
    const added = [], before = new Map(), why = new Map();     // before: added id -> the guide's passive it leads to
    let todo = [...loose];
    while (todo.length) {
      let best = null;
      for (const id of todo) {
        const p = m.path(id, mode.get(id));
        if (!p) { why.set(id, 'no path on this tree'); continue; }
        const extra = p.nodes.filter((n) => n !== id && !mode.has(n));
        if (p.convert.length) { why.set(id, 'it joins only by moving passives between weapon sets'); continue; }
        if (extra.some((n) => m.nodes.get(n).asc)) { why.set(id, 'it joins only through ascendancy passives the guide does not take'); continue; }
        if (extra.length > (byUpdate.has(id) ? MAX_GAP_PREV : MAX_GAP)) { why.set(id, `it is ${extra.length} passives from the rest of the tree`); continue; }
        if (!best || extra.length < best.extra.length) best = { id, p, extra };
      }
      if (!best) break;
      for (const n of best.p.nodes) m.alloc.set(n, best.p.mode);
      for (const n of best.extra) { added.push(n); before.set(n, best.id); }
      for (const n of best.p.nodes) why.delete(n);          // the path can run through other loose passives of the guide's
      todo = todo.filter((id) => !best.p.nodes.includes(id));
    }
    for (const id of todo) m.alloc.set(id, mode.get(id));     // left as the guide has it
    // the points: no more than the game gives (and no worse than the guide already was)
    const c = m.counts(), c0 = loadStage(b, st).counts();
    // (the points the game counts: the always-active passives and the biggest weapon set together, as model.js counts() does)
    const over = (k) => Math.max(0, -k.left) + Math.max(0, k.s1 - k.setCap) + Math.max(0, k.s2 - k.setCap) + (k.third ? Math.max(0, k.s3 - k.setCap) : 0);
    if (added.length && over(c) > over(c0)) {
      return { m, added: [], before, left: [...loose, ...notOld],
        why: new Map([...loose.map((id) => [id, `adding ${added.length} would go over the game's ${c.total} passive points: the guide does not fit the ${PATCH} tree`]), ...why0]) };
    }
    return { m, added, before, left: [...todo, ...notOld], why: new Map([...why, ...why0]) };
  }

  const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
  const res = { stagesFixed: 0, passivesAdded: 0, buildsChanged: 0, fixed: [], stuck: [] };
  for (const e of index) {
    if (slugs && !slugs.has(e.slug)) continue;
    const file = path.join(dir, `${e.slug}.json`);
    if (!fs.existsSync(file)) continue;
    const b = JSON.parse(fs.readFileSync(file, 'utf8'));
    let changed = false;
    b.stages.forEach((st, i) => {
      if (st.sameAs || !st.alloc) return;
      const r = joinStage(b, st);
      if (!r) return;
      const name = (id) => r.m.view(r.m.nodes.get(id)).name;
      const mine = (p) => p.startsWith(`stage "${st.title}": `) && /so it joins up|do(es)? not join up on the/.test(p);
      // a stage left loose: why, in the build's problems too (Build details shows them), so the page's red note has a reason
      if (r.left.length) {
        const groups = new Map();
        for (const id of r.left) { const w = r.why.get(id) || 'no path on this tree'; if (!groups.has(w)) groups.set(w, []); groups.get(w).push(name(id)); }
        const why = [...groups].map(([w, ns]) => `${ns.join(', ')} (${w})`).join('; ');
        res.stuck.push(`${e.slug} #${i} "${st.title}": ${why}`);
        // (a stage joined up on an earlier run keeps that note)
        if (!check && !r.added.length && !(b.problems || []).some((p) => mine(p) && p.includes('so it joins up'))) {
          const note = `stage "${st.title}": ${r.left.length} passive${r.left.length > 1 ? 's do' : ' does'} not join up on the ${PATCH} tree: ${why}`;
          const was = JSON.stringify(b.problems || []);
          b.problems = putNote(b.problems, mine, note);
          if (JSON.stringify(b.problems) !== was) changed = true;
        }
      }
      if (!r.added.length) return;
      res.stagesFixed++; res.passivesAdded += r.added.length;
      const what = `${r.added.length} passive${r.added.length > 1 ? 's' : ''} added (${[...r.added.reduce((m, x) => m.set(name(x), (m.get(name(x)) || 0) + 1), new Map())].map(([n, k]) => (k > 1 ? `${n} x${k}` : n)).join(', ')})`;
      res.fixed.push(`${e.slug} #${i} "${st.title}": ${what}${r.left.length ? ' (part: the rest is listed as loose)' : ''}`);
      if (check) return;
      // the stage's list: each added passive just before the guide's passive it leads to
      const out = [];
      for (const [id] of st.alloc) {
        for (const a of r.added) if (r.before.get(a) === id && !out.some(([x]) => x === a)) out.push([a, r.m.alloc.get(a)]);
        out.push([id, r.m.alloc.has(id) ? r.m.alloc.get(id) : 0]);
      }
      for (const a of r.added) if (!out.some(([x]) => x === a)) out.push([a, r.m.alloc.get(a)]);
      st.alloc = out;
      // an added attribute passive takes the attribute the stage picks most (the guide does not say)
      const attrAdded = r.added.filter((id) => r.m.nodes.get(id).kind === 'attribute');
      if (attrAdded.length) {
        const c = new Map(); for (const [, a] of st.attr || []) c.set(a, (c.get(a) || 0) + 1);
        const pick = ([...c].sort((x, y) => y[1] - x[1])[0] || ['Strength'])[0];
        st.attr = [...(st.attr || []), ...attrAdded.map((id) => [id, pick])];
      }
      const chosen = new Map(st.attr || []);
      st.joined = [...(st.joined || []), ...r.added.map((id) => ({ id, name: name(id),
        why: `joins up on the ${PATCH} tree${attrAdded.includes(id) ? ` (attribute: ${chosen.get(id)}, the one the stage takes most; the guide does not say)` : ''}` }))];
      const rest = r.left.length ? `; still loose: ${[...new Set(r.left.map((id) => `${name(id)} (${r.why.get(id) || 'no path on this tree'})`))].join(', ')}` : '';
      b.problems = putNote(b.problems, mine, `stage "${st.title}": ${what}, so it joins up on the ${PATCH} tree (the guide's tree was drawn on the older tree: on 0.5 or 0.4 they join up)${rest}`);
      // the stage's own passive counts (main tree, weapon set I and II), as the readers write them
      if (st.counts) for (const a of r.added) { const k = r.m.alloc.get(a) === 1 ? 'set1' : r.m.alloc.get(a) === 2 ? 'set2' : r.m.alloc.get(a) === 3 ? 'set3' : 'main'; st.counts[k] = (st.counts[k] || 0) + 1; }
      changed = true;
    });
    if (changed && !check) { res.buildsChanged++; write(file, b); }
  }
  log(`${check ? 'would fix' : 'fixed'} ${res.stagesFixed} stages in ${res.buildsChanged} builds, ${res.passivesAdded} passives added; ${res.stuck.length} stages left loose`);
  return res;
}

module.exports = { joinUp, MAX_GAP };

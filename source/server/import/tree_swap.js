'use strict';
const { shared } = require('./data_file');
const fs = require('fs');
const path = require('path');
const NOTE = 'passive points moved: ', BETTER_NOTE = 'stronger passives picked: ', OVER_NOTE = 'passive points over the limit: ';

// A stage's title starts with its part of the game, which is worked out from its points: "Early Endgame (65 - 85): Crit Swap"
// became "Late Endgame (90+): Crit Swap" and its plan, kept under the old title, was passed over in silence (24 Dec 2026, 17
// plans of 11 builds). So a plan whose title is gone goes to the one stage with the guide's own name for it.
const own = (t) => { const m = /^(?:Level \d+ to \d+|Early Endgame \(65 - 85\)|Late Endgame \(90\+\)|Min-Maxed Endgame)(?::\s*(.+)|\s*\((.+)\))?$/.exec(t || ''); return m ? m[1] || m[2] || '' : String(t || ''); };
function planOf(all, stages, st) {
  if (!all) return undefined;
  // (two steps of one title: the plan is the first one's, the second's stands under "title #2". It was tried on both, 30 Dec 2026)
  const nth = stages.filter((s) => s.title === st.title).indexOf(st);
  if (nth > 0) return all[`${st.title} #${nth + 1}`];
  if (all[st.title]) return all[st.title];
  const name = own(st.title); if (!name) return undefined;
  const titles = new Set(stages.map((s) => s.title)), keys = Object.keys(all).filter((k) => !titles.has(k) && own(k) === name);
  return keys.length === 1 && stages.filter((s) => own(s.title) === name).length === 1 ? all[keys[0]] : undefined;
}

function treeSwaps({ data, dir, site = null, slugs = null, write, log = () => {} }, mark = 'moved') {
  const second = mark === 'better', file = path.join(data || '', 'build_fixes', second ? 'tree_better.json' : 'tree_swaps.json'), bf2 = path.join(data || '', 'build_fixes', 'tree_better.json');
  const later = !second && data && fs.existsSync(bf2) ? JSON.parse(fs.readFileSync(bf2, 'utf8')).builds || {} : {};
  const S = site || path.join(dir, '..');
  const res = { stages: 0, builds: 0, stale: [] };
  if (!data || !fs.existsSync(file)) return res;
  const doc = JSON.parse(fs.readFileSync(file, 'utf8')), plans = doc.builds || {}, over = doc.over || {};
  const tree = shared(path.join(S, 'data', 'tree.json'));
  const pf = path.join(data, 'build_fixes', 'attr_picks.json'), picked = fs.existsSync(pf) ? JSON.parse(fs.readFileSync(pf, 'utf8')).builds || {} : {};
  const { TreeModel } = require(path.join(S, 'model.js')), LV = require(path.join(S, 'step_levels.js'));
  const campaign = (st) => { const x = LV.step(st.title); return x && x.penalty !== null ? x : null; };
  const N = new Map(tree.nodes.map((n) => [n.id, n]));
  const load = (b, st, alloc) => {
    const m = new TreeModel(tree);
    m.load({ cls: b.class, asc: b.ascId, alloc, attr: st.attr, granted: st.granted || [], zones: st.zones || [], starts: st.starts || [], choices: st.choices || {} });
    if (campaign(st)) m.levelCap = Math.min(123, LV.pointsAt(campaign(st).to));      // a campaign step has its level's points, not 123
    const c = m.counts();
    // (a passive this character can not take is not on its tree at all: another ascendancy's, 23 Dec 2026)
    return { out: alloc.filter(([i]) => N.has(i) && (!m.alloc.has(i) || m.lockedBy(m.nodes.get(i)).length)).length, loose: m.unconnected([]).length, over: Math.max(0, -c.left) + Math.max(0, c.s1 - c.setCap) + Math.max(0, c.s2 - c.setCap) };
  };
  let who = {};      // the build: a passive is named as its class sees it (25 Dec 2026)
  const nameOf = (n) => (((n.forClass || {})[who.class] || (n.forAsc || {})[who.ascId] || {}).name || n.name);
  const list = (ids) => { const c = new Map(); for (const i of ids) { const n = N.get(i); if (n.kind === 'attribute') continue; c.set(nameOf(n), (c.get(nameOf(n)) || 0) + 1); } return [...c].map(([n, k]) => (k > 1 ? `${n} x${k}` : n)).join(', '); };
  for (const [slug, stages] of Object.entries(plans)) {
    const bf = path.join(dir, `${slug}.json`);
    if ((slugs && !slugs.has(slug)) || !fs.existsSync(bf)) continue;
    const b = JSON.parse(fs.readFileSync(bf, 'utf8')), said = [];
    let changed = false, jewelled = false;
    who = b;
    for (const st of b.stages || []) {
      const p = planOf(stages, b.stages, st);
      if (!p || !st.alloc) continue;
      const has = new Map(st.alloc.map(([i, m]) => [i, m]));
      if (!second && st.better) { for (const i of st.better.in) has.delete(i); for (const i of st.better.out) has.set(i, 0); }
      const all = p.in.filter(([i], k) => N.has(i) && p.in.findIndex(([x]) => x === i) === k);      // (one plan had five passives twice: each was on the tree twice, and the step said 84 points for 79, 26 Dec 2026)
      // a campaign step takes as much of the plan as its level has points for, up to a notable (25 Dec 2026: 90 plans were made with
      // the points of level 100); an earlier run's part is known by "moved"
      let ins = all;
      if (campaign(st) && !(all.length && all.every(([i]) => has.has(i)))) {
        const part = st[mark] && st[mark].in.every((i) => has.has(i)) ? all.filter(([i]) => st[mark].in.includes(i)) : [];
        const was = load(b, st, st.alloc), out = new Set(p.out), base = st.alloc.filter(([i]) => !out.has(i));
        const fits = (l) => { const x = load(b, st, [...base, ...l.map(([i, m]) => [i, m || 0])]); return x.loose <= was.loose && x.over <= was.over && x.out <= was.out; };
        if (part.length) ins = part;
        else if (p.out.every((i) => has.has(i)) && !all.some(([i]) => has.has(i)) && !fits(all)) {
          let n = all.length - 1;
          while (n > 0 && !(['notable', 'keystone'].includes(N.get(all[n - 1][0]).kind) && fits(all.slice(0, n)))) n--;
          if (!n) continue;      // (no room for any of it)
          ins = all.slice(0, n);
        }
      }
      const same = (a, w) => a.node === w.node && (a.name || a.jewel) === (w.name || w.jewel), held = (w) => (st.jewels || []).some((a) => same(a, w));
      const done = (ins.length || (p.jewels || []).length) && ins.every(([i]) => has.has(i)) && !p.out.some((i) => has.has(i)) && (ins.length || p.jewels.every(held));
      // the area of a jewel the plan gives up goes with it, before the plan is tried without it (30 Dec 2026: 34 steps kept the ring of a
      // Controlled Metamorphosis they no longer wear)
      const ringGone = (z) => z.kind === 'ring' && p.out.includes(z.node) && !(p.jewels || []).some((w) => w.node === z.node);
      if (done && (st.zones || []).some(ringGone)) { st.zones = st.zones.filter((z) => !ringGone(z)); changed = true; }
      if (!done) {
        // (a plan made longer since the last run: what that run did stays done, the rest is done now, 30 Dec 2026)
        const old = st[mark] || { out: [], in: [] }, before = new Set(old.in);
        if (!p.out.every((i) => has.has(i) || old.out.includes(i)) || ins.some(([i]) => has.has(i) && !before.has(i))) { res.stale.push(`${slug}: ${st.title}`); continue; }
        const stay = new Set(ins.map(([i]) => i));
        const out = new Set([...p.out, ...old.in.filter((i) => !p.out.includes(i)), ...stay]), at = st.alloc.findIndex(([i]) => out.has(i));
        const alloc = st.alloc.filter(([i]) => !out.has(i)).map((x) => [...x]);
        alloc.splice(at < 0 ? alloc.length : Math.min(at, alloc.length), 0, ...ins.map(([i, m]) => [i, m || 0]));
        // ("sets": passives it keeps that go to another weapon set, or to both, so that the plan fits: 30 Dec 2026)
        for (const [i, m] of p.sets || []) { const x = alloc.find(([q]) => q === i); if (x) x[1] = m; }
        const was = load(b, st, st.alloc), now = load(b, st, alloc);
        if (now.loose > was.loose || now.over > was.over || now.out > was.out) { res.stale.push(`${slug}: ${st.title} (would not join up or fit)`); continue; }
        st.alloc = alloc;
        const on = new Set(alloc.map(([i]) => i));
        const cnt = new Map(); for (const [, a] of st.attr || []) cnt.set(a, (cnt.get(a) || 0) + 1);
        const pick = ([...cnt].sort((x, y) => y[1] - x[1])[0] || ['Strength'])[0];
        st.attr = [...(st.attr || []).filter(([i]) => on.has(i)), ...ins.filter(([i]) => N.get(i).kind === 'attribute').map(([i]) => { const w = ((picked[slug] || {}).picks || {})[String(i)]; return [i, w && w[0] === pick ? w[1] : pick]; })];      // (as the build's own picks would on the next run)
        // (one the guide shows with no socket, put here by jewel_homes.js: it waits for another socket)
        const back = (st.jewels || []).filter((j) => j.from === null && (out.has(j.node) || (p.jewels || []).some((w) => w.node === j.node)));
        if (back.length) st.looseJewels = [...(st.looseJewels || []), ...back.map(({ from, ...j }) => ({ ...j, node: null }))];
        const fromNothing = (l) => new Set((l || []).map((j) => (/^From Nothing \((.+?)\)/.exec(j.name || '') || [])[1]).filter(Boolean)), hadFrom = fromNothing(st.jewels);
        if (st.jewels) st.jewels = st.jewels.filter((j) => j.node == null || !out.has(j.node));
        if ((st.zones || []).some(ringGone)) st.zones = st.zones.filter((z) => !ringGone(z));
        for (const w of p.jewels || []) if (on.has(w.node)) st.jewels = [...(st.jewels || []).filter((j) => j.node !== w.node && !(same(j, w) && !on.has(j.node))), JSON.parse(JSON.stringify(w))];
        // (and From Nothing's: its area is round the keystone it names)
        const keptFrom = fromNothing(st.jewels), fromGone = (z) => z.kind === 'fromNothing' && N.has(z.node) && hadFrom.has(N.get(z.node).name) && !keptFrom.has(N.get(z.node).name);
        if ((st.zones || []).some(fromGone)) st.zones = st.zones.filter((z) => !fromGone(z));
        if (st.joined) st.joined = st.joined.filter((j) => on.has(j.id));
        if (st.redrawn && st.redrawn.added) st.redrawn.added = st.redrawn.added.filter((j) => on.has(j.id));
        if (Array.isArray(st.notables)) {
          const gone = new Set([...out].filter((i) => !stay.has(i)).map((i) => N.get(i)).filter((n) => n && n.kind === 'notable').map((n) => n.name));
          st.notables = [...st.notables.filter((n) => !gone.has(n)), ...ins.map(([i]) => N.get(i)).filter((n) => n.kind === 'notable' && !st.notables.includes(n.name)).map((n) => n.name)];
        }
        if (st.counts) {
          const k = { main: 0, set1: 0, set2: 0 };
          for (const [i, md] of alloc) { const n = N.get(i); if (!n || n.asc || (st.granted || []).includes(i)) continue; const w = md === 1 ? 'set1' : md === 2 ? 'set2' : md === 3 ? 'set3' : 'main'; k[w] = (k[w] || 0) + 1; }
          Object.assign(st.counts, k);
        }
        st[mark] = { out: p.out, in: ins.map(([i]) => i) };
        changed = true;
      }
      res.stages++;
      const q = planOf(later[slug], b.stages, st) || { out: [], in: [] }, q2 = new Set(q.out), q1 = new Set(q.in.map(([x]) => x));      // (what the second layer takes out again never came in)
      const o = list(p.out.filter((x) => !q1.has(x))), i = list(ins.map(([x]) => x).filter((x) => !q2.has(x))), gain = p.why || (ins.length < all.length ? '' : [p.dmg >= 0.5 ? `damage up ${Math.round(p.dmg)}%` : '', p.ehp >= 0.5 ? `effective health up ${Math.round(p.ehp)}%` : ''].filter(Boolean).join(', '));
      const jw = (p.jewels || []).filter(held).map((w) => String(w.name || w.jewel).replace(/ \(unique\)$/, '')).join(', ');
      if (jw) jewelled = true;
      said.push(`"${st.title}": ${o ? `${o} out` : ''}${o && i ? ', ' : ''}${i ? `${i} in` : ''}${jw ? `${o || i ? ', ' : ''}with the guide's own jewels back in: ${jw}` : ''}${gain ? ` (${gain})` : ''}`);
    }
    const HEAD = second ? BETTER_NOTE : NOTE, note = !said.length ? null : second ? `${HEAD}weaker passives swapped for stronger ones close by, measured on this build's own gear; nothing the guide's text names was touched. ${said.join('; ')}` : `${HEAD}some of this tree's passives did nothing in this build on 1.0, or only paid on critical hits it rarely lands${jewelled ? ', or gave less than the jewels whose sockets 1.0 moved far away' : ''}, so their points went where the calculator says they help most. ${said.join('; ')}`;
    const old = b.problems || [], k = old.findIndex((x) => String(x).startsWith(HEAD));
    const ps = k >= 0 ? (note ? old.map((x, q) => (q === k ? note : x)) : old.filter((_, q) => q !== k)) : note ? [...old, note] : old;
    if (JSON.stringify(ps) !== JSON.stringify(old)) { b.problems = ps; changed = true; }
    if (changed) { res.builds++; write(bf, b); }
  }
  // "over": { "<slug>": { "<stage title>": [ids] } }: steps our own joining up on the 1.0 tree left over the game's points (25 Dec 2026).
  // These come out, each at the end of a way that leads nowhere, only while the step is over and the rest still joins up.
  for (const [slug, stages] of Object.entries(over)) {
    const bf = path.join(dir, `${slug}.json`);
    if ((slugs && !slugs.has(slug)) || !fs.existsSync(bf)) continue;
    const b = JSON.parse(fs.readFileSync(bf, 'utf8')), was = JSON.stringify(b);
    who = b;
    for (const st of b.stages || []) {
      const ids = planOf(stages, b.stages, st);
      if (!ids || !st.alloc) continue;
      const gone = new Set(ids), alloc = st.alloc.filter(([i]) => !gone.has(i)), a = load(b, st, st.alloc), z = load(b, st, alloc);
      if (alloc.length !== st.alloc.length - ids.length || !a.over || z.loose > a.loose || z.out > a.out) { if (!st.overOut) res.stale.push(`${slug}: ${st.title} (over the limit)`); continue; }
      st.alloc = alloc;
      st.attr = (st.attr || []).filter(([i]) => !gone.has(i));
      if (st.joined) st.joined = st.joined.filter((j) => !gone.has(j.id));
      if (Array.isArray(st.notables)) { const nm = new Set(ids.filter((i) => N.get(i).kind === 'notable').map((i) => N.get(i).name)); st.notables = st.notables.filter((n) => !nm.has(n)); }
      if (st.counts) st.counts.main -= ids.length;
      st.overOut = ids;
    }
    const said = (b.stages || []).filter((st) => st.overOut).map((st) => { const at = st.overOut.filter((i) => N.get(i).kind === 'attribute').length, o = list(st.overOut); return `"${st.title}": ${[at ? `${at} attribute passive${at > 1 ? 's' : ''}` : '', o].filter(Boolean).join(', ')} out`; });
    b.problems = (b.problems || []).filter((x) => !String(x).startsWith(OVER_NOTE));
    if (said.length) b.problems.push(`${OVER_NOTE}joining this tree up on 1.0 took more than the game's 123 points, so passives at the end of a way that leads nowhere are left out. ${said.join('; ')}`);
    if (JSON.stringify(b) !== was) write(bf, b);
  }
  log(`build fixes: ${second ? 'stronger passives picked' : 'passive points moved'} in ${res.stages} stages of ${res.builds} builds${res.stale.length ? `; ${res.stale.length} plans no longer fit their stage: ${res.stale.slice(0, 6).join(' | ')}` : ''}`);
  return res;
}
module.exports = { treeSwaps, planOf, own };

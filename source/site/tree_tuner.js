
import { search } from './tree_search.js';

// damage counts whole, health half; an attribute point short; the most that similar builds can add for one notable (a passive half of them
// take is worth about what 3% more damage is: the calculator gives nothing for more arrows, freeze, movement or getting mana back)
const EHP = 0.5, SHORT = 0.012, SAY = 0.045;

// What the calculator takes to be so all the time, and a fight does not (each read by hand, 31 Dec 2026: every condition it gave a
// worth to on 15 builds). How much of the passive's worth is believed; the others are so against a boss, or the build itself sees to them.
const DOUBT = [
  [/projectile[^/]*\bwithin \d|\bfurther than \d/i, 0.2],
  [/haven't dealt a critical hit recently/i, 0.6], [/no life flask uses/i, 0.2],
  [/while (?:you are )?(?:ignited|chilled|shocked|frozen|poisoned|bleeding|surrounded)\b/i, 0.4],
  [/(?:have|you've|haven't) been (?:hit|stunned|heavy stunned)\b[^/]*recently|blocked [^/]*recently|for each time you've (?:blocked|been hit)/i, 0.5],
  [/against [^/]*\b(?:pinned|stunned|frozen|immobilised|blinded|hindered) enemies/i, 0.4],
  [/dodge rolled recently|while moving|used a (?:life|mana) flask|when you use a|killed recently|consumed a corpse recently|per enemy within|within \d+(?:\.\d+)? seconds? after/i, 0.6],
  [/on full life|on low (?:life|mana)/i, 0.7], [/not on low mana|dealt a critical hit recently/i, 0.85],
];
const WEAR = /\byou can (?:wield|equip)\b/i;
const believed = (text) => DOUBT.reduce((a, [re, f]) => (re.test(text) ? Math.min(a, f) : a), 1);

// the searches of a round run side by side, each in a worker; where none starts, one after another on the page
function searchers(plan) {
  let men = []; const end = () => { men.forEach((x) => x.terminate()); men = []; };
  const here = async (list) => { const out = []; for (const q of list) { out.push(search(plan, q)); await new Promise((r) => setTimeout(r)); } return out; };
  try { for (let i = 0; i < Math.min(5, (navigator.hardwareConcurrency || 2) - 1); i++) { const x = new Worker(new URL('./tree_search.js', import.meta.url), { type: 'module' }); x.postMessage({ g: plan }); men.push(x); } } catch { end(); }
  return { end, run: async (list) => {
    if (!men.length) return here(list);
    const jobs = list.map((q, i) => [q, i]), out = [];
    try {
      await Promise.all(men.map(async (x) => { for (let j; (j = jobs.shift());) out[j[1]] = await new Promise((ok, no) => { const late = setTimeout(() => no(new Error('late')), j[0].ms + 8000); x.onmessage = (e) => { clearTimeout(late); ok(e.data); }; x.onerror = (e) => { clearTimeout(late); no(e); }; x.postMessage({ q: j[0] }); }); }));
      return out;
    } catch { end(); return here(list); }
  } };
}

// the calculators: the app's helpers, or the page's own one where there are none (the browser version)
export async function lanes() {
  let n = 0;
  try { const r = await fetch('calc-helper'); if (r.ok) n = (await r.json()).n || 0; } catch { /* no helpers here */ }
  return n ? Array.from({ length: n }, (_, i) => `calc-helper?n=${i}`) : ['calc'];
}
// the window for it is open: the helpers start and get the build on screen in, so that the plan can begin at once. waits(): nothing is planned yet
export async function warm(page, waits) {
  const L = await lanes(); if (L.length < 2) return;
  await Promise.all(L.map(async (u) => { const r = await fetch(`${u}&up=1`); if (r.ok && waits()) await ask(u, { ...page, options: false, supportWorth: 'held', tries: ['=|'] }); }));
}
async function ask(url, page) {
  const j = await (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(page) })).json();
  if (!j.ok) throw new Error(j.error || 'no answer');
  return j.out._tries || [];
}
const rowOf = (line) => { const v = line.split('\t').map(Number); return v.length >= 10 && v.every(Number.isFinite) ? { dps: v[0], ehp: v[1], need: [v[2], v[3], v[4]], spirit: v[5], res: v[6], life: v[7], es: v[8], mana: v[9] } : null; };

// opts: { m: a TreeModel with the class, page: the calculator's request for that tree, main: the planned passives, points,
//   say: Map(id -> 0..1, what the words and similar builds make of it), keep: [[ids], ...] (of each list at least as many stay as stated),
//   ban: Set, jewels (or a promise of it): { free: [[damage, health] of each that goes in any socket, best first], at: Map(socket -> [damage, health] of the one that
//   stays in it), least: { dps, ehp } (what the tree on screen has, jewels and all: neither may fall under it) }, progress(what, part), stopped(),
//   also: [[ids], ...] (other trees to start from, the one on screen: the best of them is the start), keys: the keystones it may take, ownAttr: what the attribute passives of the tree on screen give,
//   swap: how many passives may be another weapon set's own. Then main is the tree of the set in hand and stays as it is: what comes back is
//   the other set's tree, with at most so many passives different, none of them a socket or a keystone }
// -> { main, before, after, worth: Map(id -> [damage, health]), rounds, tried } or null when the build has nothing to measure
export async function tune(o) { const own = {}; try { return await tuneIt(o, own); } finally { if (own.crew) own.crew.end(); } }
async function tuneIt({ m, page, main, points, say, keep = [], ban = new Set(), jewels = { free: [], at: new Map() }, also = [], keys = new Set(), ownAttr = [], swap = 0, progress = () => {}, stopped = () => false, seconds = 75 }, keepers) {
  const t0 = performance.now(), left = () => seconds - (performance.now() - t0) / 1000;
  const L = await lanes();
  // ---- the tree as plain numbers ----
  const roots = [...m.roots(new Map(page.alloc))].filter((id) => !m.nodes.get(id).asc);
  // (some passives are unlocked by others: those of the ascendancy's own passives count, as these do not change here)
  const has = new Set(page.alloc.map(([id]) => id).filter((id) => m.nodes.get(id).asc)), open = (n) => !(n.unlockedBy || []).some((id) => !has.has(id));
  const ids = [...m.nodes.values()].filter((n) => !n.asc && (roots.includes(n.id) || (m.allocatable(n) && (n.kind !== 'keystone' || keys.has(n.id)) && open(n) && !n.variants && !ban.has(n.id)) || main.includes(n.id))).map((n) => n.id);
  const at = new Map(ids.map((id, i) => [id, i])), N = ids.length, kind = ids.map((id) => m.nodes.get(id).kind);
  const adj = ids.map((id) => (m.adj.get(id) || []).map((x) => at.get(x.id)).filter((i) => i !== undefined));
  const isRoot = new Uint8Array(N); roots.forEach((id) => { isRoot[at.get(id)] = 1; });
  const talk = Float64Array.from(ids, (id) => SAY * (say.get(id) || 0));
  const isAttr = kind.map((k) => k === 'attribute');
  const ATTR = ['Strength', 'Dexterity', 'Intelligence'];
  const text = ids.map((id, i) => kind[i] + '|' + m.view(m.nodes.get(id)).stats.join('/'));
  const trust = text.map(believed), fog = new Float64Array(N);      // fog: the part of a passive's measured worth that is not believed

  // a start without what can not be planned here, what then hangs loose, and the ends worth least where it is over the points
  const joined = (X) => { const q = [], got = new Set(); for (let i = 0; i < N; i++) if (isRoot[i]) q.push(i); for (let h = 0; h < q.length; h++) for (const j of adj[q[h]]) if (X.has(j) && !got.has(j)) { got.add(j); q.push(j); } return got; };
  let starts = also.map((x) => {
    let X = joined(new Set(x.map((id) => at.get(id)).filter((i) => i !== undefined && !isRoot[i])));
    while (X.size > points) { let best = null; for (const i of [...X].sort((a, b) => talk[a] - talk[b])) { const Y = new Set(X); Y.delete(i); const Z = joined(Y); if (Z.size === X.size - 1) { best = Z; break; } } if (!best) break; X = best; }
    return X;
  }).filter((X) => X.size && X.size <= points);
  // Giant's Blood: the build's gear can only be worn with it. The calculator takes the second weapon off as it loads a tree without it, and no
  // tree tried from there has that weapon again (31 Dec 2026: a build's own tree came out at half its damage). So it is loaded with the tree on
  // screen, which has it, and no tree without it is looked at. Every other keystone in use gives the same both ways.
  const must = [...keys].filter((id) => at.has(id) && WEAR.test(text[at.get(id)])), home = must.length && starts.find((X) => must.every((id) => X.has(at.get(id))));
  if (home) {
    keep = keep.concat(must.map((id) => [[id], 1]));
    if (!swap) { const own = page.alloc.filter(([id]) => m.nodes.get(id).asc); main = [...home].map((i) => ids[i]); page = { ...page, alloc: [...main.map((id) => [id, 0]), ...own], attr: ownAttr }; starts = starts.filter((X) => X !== home); }
  }

  // ---- asking ----
  const attr0 = new Map(page.attr), loaded = new Set(main.map((id) => at.get(id)));
  const diff = (T) => `${[...loaded].filter((i) => !T.has(i)).map((i) => ids[i]).join(',')}|${[...T].filter((i) => !loaded.has(i)).map((i) => ids[i]).join(',')}`;
  let groups = 'pick', tried = 0;
  // (the first calculator that has the build in it begins; the others join as they get ready)
  // Which skills count while passives are tried: the fewest that deal nine tenths of the damage, four at most. Each skill's share is a
  // calculation of its own, so the calculators share them out
  const on = [], P = Math.min(6, L.length), parts = Array.from({ length: P }, (_, i) => `part:${i + 1}/${P}`), shares = []; let toPick = P, picked;
  const allPicked = new Promise((ok) => { picked = ok; });
  const up = L.map(async (u) => {
    await ask(u, { ...page, options: false, supportWorth: 'held', tries: [''] }); on.push(u);      // (held: only its numbers for the tries, not the page of them the build's own window shows)
    while (parts.length) {
      const p = parts.shift();
      try { shares.push(...(await ask(u, { ...page, options: false, supportWorth: 'held', tries: [''], tryGroups: p })).filter((x) => x.startsWith('P\t')).map((x) => x.split('\t').slice(1).map(Number))); }
      catch (e) { parts.push(p); throw e; }
      if (!--toPick) picked();
    }
  });
  await Promise.race([allPicked, Promise.allSettled(up).then((x) => { if (toPick) throw (x.find((y) => y.reason) || {}).reason || new Error('no answer'); })]);
  let got = 0; const pick = []; for (const [i, d, all] of shares.sort((a, b) => b[1] - a[1] || a[0] - b[0])) if (pick.length < 4 && got < 0.9 * all && d > 0) { pick.push(i); got += d; }
  groups = pick.join(',');
  const held = { ...page, options: false, supportWorth: 'held', tryGroups: groups };
  const whole = async (trees, all = false) => {            // whole trees worked out for real
    const out = new Array(trees.length).fill(null), men = on.slice();
    await Promise.all(men.map(async (u, k) => {
      const mine = trees.map((_, i) => i).filter((i) => i % men.length === k); if (!mine.length) return;
      const r = await ask(u, { ...held, ...(all ? { tryGroups: '' } : {}), tries: mine.map((i) => diff(trees[i])) });
      r.filter((x) => x.startsWith('T')).forEach((x, j) => { out[mine[j]] = rowOf(x.slice(2)); });
    }));
    tried += trees.length;
    return out;
  };
  const base = (await whole([loaded]))[0];
  const { least = null } = jewels = await jewels;      // (worked out meanwhile)
  if (!base || !(base.dps > 0) || !(base.ehp > 0)) return null;

  // attributes still short with every attribute passive of the tree put where it is needed (each gives 5)
  const own = (T) => { const c = [0, 0, 0]; for (const i of T) if (isAttr[i] && loaded.has(i)) { const k = ATTR.indexOf(attr0.get(ids[i])); if (k >= 0) c[k] += 5; } return c; };
  const needOf = (T, r) => { const c = own(T); return r.need.map((x, k) => x + c[k]); };
  const count = (T) => { let n = 0; for (const i of T) if (isAttr[i]) n++; return n; };
  const shortOf = (T, r) => Math.max(0, needOf(T, r).reduce((a, x) => a + Math.max(0, x), 0) - 5 * count(T));
  // a socket is worth the jewel that goes in it: one that keeps its own, else as many as there are jewels to move
  const isSock = kind.map((k) => k === 'jewel'), stays = new Float64Array(N), OWN = 0.02, jw = ([d, e]) => OWN + d + EHP * e, free = jewels.free.map(jw), own2 = new Map();      // (OWN: what no calculator counts of a jewel you have)
  for (const [id, x] of jewels.at) if (at.has(id)) { stays[at.get(id)] = jw(x); own2.set(at.get(id), x); }
  const jewelsOf = (T) => { let d = 0, e = 0, n = 0, c = 0; for (const i of T) if (isSock[i]) { const x = own2.get(i) || jewels.free[n++]; if (x) { d += x[0]; e += x[1]; c++; } } return [d, e, c]; };
  const talkOf = (T) => { let s = 0; for (const i of T) s += talk[i] - fog[i]; return s; };
  // neither damage nor health may fall under what the tree on screen has (or the plan, where there is none)
  const floor = { H: Math.log(0.95 * base.ehp), D: Math.log(0.95 * base.dps) };
  if (least) { floor.H = Math.log(0.99 * least.ehp); floor.D = Math.log(0.99 * least.dps); }
  const spirit0 = Math.min(0, base.spirit);
  const score = (T, r) => {
    if (!r || !(r.dps > 0)) return -1e9;
    const [jd, je, jn] = jewelsOf(T), D = Math.log(r.dps) + jd, H = Math.log(r.ehp) + je;
    return D - Math.log(base.dps) + EHP * (H - Math.log(base.ehp)) + OWN * jn - SHORT * shortOf(T, r) - 0.01 * Math.max(0, spirit0 - r.spirit) - 0.002 * Math.max(0, r.res - base.res) - 2 * Math.max(0, floor.H - H) - 2 * Math.max(0, floor.D - D) + talkOf(T);
  };

  // ---- what is within reach ----
  const dist = new Int32Array(N).fill(-1); { const q = []; for (let i = 0; i < N; i++) if (isRoot[i]) { dist[i] = 0; q.push(i); } for (let h = 0; h < q.length; h++) for (const j of adj[q[h]]) if (dist[j] < 0) { dist[j] = dist[q[h]] + 1; q.push(j); } }
  const far = Math.max(12, Math.round(points * 0.36));
  const mine = new Set([...loaded, ...starts.flatMap((x) => [...x])]);
  // steps from a tree to each passive
  const from = (T) => { const f = new Int32Array(N).fill(-1), q = [...T]; for (let i = 0; i < N; i++) if (isRoot[i]) q.push(i); for (const i of q) f[i] = 0; for (let h = 0; h < q.length; h++) for (const j of adj[q[h]]) if (f[j] < 0) { f[j] = f[q[h]] + 1; q.push(j); } return f; };
  const reach = ids.map((_, i) => i).filter((i) => !isRoot[i] && dist[i] > 0 && (dist[i] <= far || talk[i] > SAY * 0.15 || mine.has(i)) && (kind[i] === 'small' || kind[i] === 'notable' || kind[i] === 'keystone'));

  // the worth of each of these alone, on tree T
  const worths = async (T, list, known) => {
    progress('worth', 0);
    const same = new Map();
    for (const i of list) { const k = (T.has(i) ? '-' : '+') + text[i]; if (same.has(k)) same.get(k).push(i); else same.set(k, [i]); }
    const likely = [], maybe = [];
    for (const [k, of] of same) (k[0] === '-' || of.some((i) => talk[i] > SAY * 0.1 || (known && known.has(i))) ? likely : maybe).push(of);
    // (those of the same wording side by side: eight that do nothing are one question, and one among them that does something makes it seven more)
    const wording = (of) => text[of[0]].replace(/[\d.+%-]+/g, '');
    maybe.sort((a, b) => { const x = wording(a), y = wording(b); return x < y ? -1 : x > y ? 1 : 0; });
    const jobs = []; const cut = (a, c, n) => { for (let i = 0; i < a.length; i += n) jobs.push([c, a.slice(i, i + n)]); };
    const piece = (n, most) => Math.max(6, Math.min(most, Math.ceil(n / (5 * L.length))));      // (small enough that all are done at about the same time)
    cut(likely, '~', Math.max(10, piece(likely.length, 16))); cut(maybe, '?', piece(maybe.length, 48));
    const out = new Map(), rT = (await whole([T]))[0], total = likely.length + maybe.length; let done = 0;
    let busy = 0, over; const end = new Promise((ok) => { over = ok; }), more = () => jobs.length && left() > 4 && !stopped();
    await Promise.all(L.map(async (u, k) => {
      await Promise.race([up[k].catch(() => {}), end]); if (!on.includes(u)) return;
      busy++;
      while (more()) {
        const [c, part] = jobs.shift(), rep = new Map(part.map((of) => [ids[of[0]], of]));
        const r = await ask(u, { ...held, trySeconds: Math.max(2, Math.ceil(left())), tries: [`=${diff(T)}`, c + [...rep.keys()].join(',')] });
        tried += part.length;
        for (const x of r) if (x[0] === 'V') {
          const a = x.indexOf('\t', 2), of = rep.get(+x.slice(2, a)), row = rowOf(x.slice(a + 1)); if (!of || !row) continue;
          const s = T.has(of[0]) ? -1 : 1;
          const d = row.dps > 0 ? s * Math.log(row.dps / rT.dps) : -9, e = row.ehp > 0 ? s * Math.log(row.ehp / rT.ehp) : -9;
          const need = rT.need.map((q, k) => s * (q - row.need[k])), sp = s * (row.spirit - rT.spirit), rs = s * (rT.res - row.res);
          for (const i of of) { out.set(i, { d: d * trust[i], e: e * trust[i], need, sp, rs }); fog[i] = (1 - trust[i]) * (d + EHP * e); }
        }
        done += part.length; progress('worth', done / total);
      }
      if (!--busy) over();
    }));
    return { w: out, r: rT };
  };

  // ---- the best tree for these worths (tree_search.js), several at once ----
  const plan = { N, adj, isRoot, isAttr, isSock, fixed: kind.map((k) => k === 'jewel' || k === 'keystone'), talk, stays, free, points, swap, loaded: [...loaded], SHORT,
    keeps: keep.map(([list, n]) => [list.map((id) => at.get(id)).filter((i) => i !== undefined), n]) };
  const crew = keepers.crew = searchers(plan);
  const searchAll = async (start, w, r, moves, ms, seed) => {
    // (health counts more while there is less of it than there was)
    const E = EHP + (Math.log(r.ehp) + jewelsOf(start)[1] < floor.H + 0.02 ? 1 : 0), q = { start: [...start], w: [...w], need: needOf(start, r), spirit: r.spirit, resWorse: r.res > base.res, E, ms };
    return (await crew.run(moves.map((move, i) => ({ ...q, move, seed: seed + i })))).map((x) => new Set(x.T));
  };

  // ---- round by round ----
  let T = loaded, r = base, s = score(T, r);
  if (starts.length) (await whole(starts)).forEach((x, i) => {
    const y = score(starts[i], x); if (y > s) { T = starts[i]; r = x; s = y; } });
  // first what lies within 24 steps of the class's start or 8 of a tree there is, and what similar builds take. The far corners only once
  // the tree grows towards them (of 425 builds, 220 have a passive farther out than 24 steps, none farther than 40)
  const near0 = from(mine), asked = new Set();
  let w = new Map(), rounds = 0, list = reach.filter((i) => dist[i] <= 24 || near0[i] <= 8 || talk[i] > SAY * 0.15), wide = true;
  const log = [];
  for (let k = 0; k < 6 && left() > 8 && !stopped(); k++) {
    const known = new Set([...w.keys()]);
    for (const i of list) asked.add(i);
    const got = await worths(T, list, k ? known : null); for (const i of list) w.delete(i); for (const [i, x] of got.w) w.set(i, x); s = score(T, r);      // (what is not believed is known better now)
    progress('search', 0);
    const cands = await searchAll(T, w, got.r, stopped() ? [16, points].map((x) => (swap ? Math.min(x, swap) : x)) : swap ? [4, 8, 14, swap, swap].map((x) => Math.min(x, swap)) : wide ? [8, 16, 30, 50, points] : [4, 8, 14, 22, 35], stopped() ? 250 : 500, 1000 * k);
    const rows = await whole(cands), marks = cands.map((c, i) => score(c, rows[i])), b = marks.indexOf(Math.max(...marks));
    log.push({ s, marks: marks.map((x) => +x.toFixed(4)), left: Math.round(left()), worths: w.size });
    rounds++;
    if (marks[b] <= s + 0.002) { if (!wide) break; wide = false; } else { wide = wide && b >= 2; T = cands[b]; r = rows[b]; s = marks[b]; }
    // next time round only what is taken, what lies within two of the tree, and of the rest the best for the way to them: the others keep
    // the worth they had (31 Dec 2026: tried anew every round, they took most of its time and changed nothing)
    const far2 = from(T);
    const best = new Set([...w].map(([i, x]) => [i, (x.d + EHP * x.e) / Math.max(1, far2[i])]).filter((x) => x[1] > 0.0005 && far2[x[0]] > 2).sort((a, b) => b[1] - a[1]).slice(0, 80).map((x) => x[0]));
    list = reach.filter((i) => (far2[i] >= 0 && far2[i] <= (asked.has(i) ? 2 : 8)) || best.has(i));
  }
  crew.end(); progress('end', 1);
  const [before, after] = await whole([loaded, T], true);
  // the attribute passives: each to where most is missing, the rest to what there is most of already (what the build is made of)
  const need = needOf(T, after || r), sum = [0, 1, 2].map((k) => own(loaded)[k]), top = sum.indexOf(Math.max(...sum)), attr = [];
  for (const i of T) if (isAttr[i]) { let k = need.indexOf(Math.max(...need)); if (need[k] <= 0) k = top; need[k] -= 5; attr.push([ids[i], ATTR[k]]); }
  const worth = new Map(); for (const [i, x] of w) if (T.has(i)) worth.set(ids[i], [Math.exp(x.d) - 1, Math.exp(x.e) - 1]);
  return { main: [...T].map((i) => ids[i]), attr, before, after, short: [shortOf(loaded, before), shortOf(T, after)], worth, rounds, tried, seconds: (performance.now() - t0) / 1000, lanes: L.length, groups, log };
}

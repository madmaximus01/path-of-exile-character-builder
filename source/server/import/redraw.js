const { shared } = require('./data_file');
const fs = require('fs');
const path = require('path');

const rules = require('./tree_rules');
const { own } = require('./tree_swap');

const KEEP = new Set(['notable', 'keystone', 'jewel']);
const ROAD = 'an empty jewel socket the older tree\'s road went through, which this tree has moved far away';

// "left out to stay within the game's 123 passive points: 2 Jewel Sockets, Heavy Buffer"
function group(ids, name, why) {
  const by = new Map();
  for (const id of ids) { const w = why.get(id) || 'no path on this tree'; if (!by.has(w)) by.set(w, new Map()); const c = by.get(w); c.set(name(id), (c.get(name(id)) || 0) + 1); }
  return [...by].map(([w, c]) => `${w}: ${[...c].map(([n, k]) => (k > 1 ? `${k} ${n.replace(/y$/, 'ie')}s` : n)).join(', ')}`).join('; ');
}

function putNote(list, mine, note) {
  const out = [...(list || [])], at = out.findIndex(mine);
  if (at < 0) out.push(note); else { out[at] = note; for (let k = out.length - 1; k > at; k--) if (mine(out[k])) out.splice(k, 1); }
  return out;
}

// is this build drawn for the tree before the current one? (0.5, the patch before 1.0; a guide from 0.1 to 0.4, not
// updated since, is judged as before and not redrawn; a 1.0 guide only where it still takes passives 1.0 took out)
function olderTree(b) {
  const v = String(b.patch || '');
  return /^0\.5/.test(v) || (/^1\./.test(v) && (b.problems || []).some((p) => p.startsWith('its tree is not fully updated for ')));
}

// a jewel in one of the Sinister sockets Voices opens (the other one is Zarokh's Gift's)
const inVoices = (m) => (j) => { const n = m.nodes.get(j.node); return !!n && n.kind === 'jewel' && !!n.anointOnly && n.name !== "Zarokh's Gift"; };

function redraw({ site, dir, data = path.join(site, '..', '..', 'data'), slugs = null, write, check = false, log = () => {} }) {
  // stages where another jewel measured better than the one that gives notables, when there are points for one of them only
  const choice = path.join(data, 'build_fixes', 'jewel_choice.json');
  const plainJewels = fs.existsSync(choice) ? JSON.parse(fs.readFileSync(choice, 'utf8')).builds || {} : {};
  const { TreeModel } = require(path.join(site, 'model.js'));
  const tree = shared(path.join(site, 'data', 'tree.json'));
  const PATCH = (tree.meta && tree.meta.patch) || 'current';
  const byId = new Map(tree.nodes.map((n) => [n.id, n]));
  rules.setOldTrees(site);

  // a stage whose guide shows no ascendancy gets another stage's after this step (build_fixes.js), so what those passives open
  // (the Oracle's The Unseen Path) is open here too: lent, with no point and no path (23 Dec 2026: Hidden Forms was called
  // "no path on this tree", and 29 passives of a Frost Wolf Oracle stood loose)
  const LV = require(path.join(site, 'step_levels.js'));
  const lend = (b, st, m) => {
    if ([...m.alloc.keys()].some((id) => m.nodes.get(id).asc)) return;
    const theirs = new Set((b.stages || []).flatMap((x) => (x.alloc || []).map(([id]) => id)));
    for (const [id] of st.alloc || []) for (const u of (m.nodes.get(id) || {}).unlockedBy || []) {
      const n = m.nodes.get(u);
      if (n && n.asc && theirs.has(u) && m.visible(n) && !m.alloc.has(u)) { m.granted.add(u); m.alloc.set(u, 0); }
    }
  };
  const loadStage = (b, st) => {
    const m = new TreeModel(tree);
    m.load({ cls: b.class, asc: b.ascId, alloc: st.alloc, attr: st.attr, granted: st.granted || [], zones: st.zones || [], starts: st.starts || [], choices: st.choices || {} });
    // a campaign step: the points its last level gives, not the 123 of level 100 (25 Dec 2026: 95 such steps were filled past what a
    // character has by then). Where the guide's own tree holds more, that many stay (before0)
    const step = LV.step(st.title);
    if (step && step.penalty !== null) m.levelCap = Math.min(m.levelCap ?? 123, LV.pointsAt(step.to));
    lend(b, st, m);
    return m;
  };
  // a guide labelled 1.0 whose tree is the older one in all but name: a stage with 10 or more passives that do not join
  // up (13 Dec 2026: deadeye-1blacgrj5r7, 58 in one stage; guides really drawn on 1.0 have at most 3, their own gaps). Its
  // only other sign had been Point Blank, a 0.5 passive that 1.0 made one option of a "pick one" notable.
  const MANY_LOOSE = 10;
  // So is one with a passive that only its jewel's 0.5 area reaches (23 Dec 2026): 1.0 made those areas 30% smaller (its patch
  // notes; the game's own constant went from 1.20 to 0.84) and moved some of the keystones. Entwined Realities' area round a keystone too (24 Dec 2026: two guides drawn on 1.0 use it up to 940
  // units away, of 966; one labelled 1.0 up to 1,372, of 1,380 on 0.5)
  const drawnOlder = (b) => /^1\./.test(String(b.patch || '')) && (b.stages || []).some((st) => {
    if (st.sameAs || !st.alloc) return false;
    const off = loadStage(b, st).unconnected([]);
    return off.length >= MANY_LOOSE || off.some(rules.jewelReach((st.zones || []).concat(rules.keystoneAreas(st.alloc.map(([id]) => id), byId, tree.jewelRadii)), byId));
  });
  const overTree = (c) => Math.max(0, -c.left) + Math.max(0, c.s1 - c.setCap) + Math.max(0, c.s2 - c.setCap) + (c.third ? Math.max(0, c.s3 - c.setCap) : 0);
  const over = (c) => overTree(c) + Math.max(0, -c.ascLeft);
  const within = (m) => `left out to stay within ${m.levelCap === undefined ? "the game's" : 'its levels\''} ${m.counts().total} passive points`;

  // the passives that do nothing in the stage's build
  const PW = require(path.join(site, 'passive_works.js'));
  if (!PW.ready()) {
    const j = (f) => shared(path.join(site, 'data', f));
    PW.init({ gems: j('gems.json'), tree, needs: j('support_needs.json'), renamed: j('tree_new_ids.json').renamed });
  }
  const allIds = tree.nodes.map((n) => n.id);
  // the given notables only this jewel names
  const gives = (st, j) => {
    const names = new Set((j.mods || []).map((x) => (/^Allocates (.+)$/.exec(x) || [])[1]).filter(Boolean));
    if (!names.size) return [];
    const others = JSON.stringify([st.anoint, st.gear, (st.jewels || []).filter((x) => x.node !== j.node)]);
    return (st.granted || []).filter((id) => byId.has(id) && names.has(byId.get(id).name) && !others.includes(`Allocates ${byId.get(id).name}"`) && !(st.anoint || []).includes(byId.get(id).name));
  };
  // the ways to draw it: round what does nothing where that takes up to 2 more passives each, up to 1, or not at all; the
  // one that fits, then keeps most of the guide's notables and sockets that work, then with fewest passives that do nothing, then points
  // the empty sockets the older tree's road only went through (while levelling)
  const roadsOf = (b, st, ids) => {
    if (!/^Level /.test(st.title || '')) return [];
    const theirs = new Set((b.stages || []).flatMap((x) => (x.alloc || []).map(([id]) => id))), holds = new Set((st.jewels || []).map((j) => j.node));
    return ids.filter((id) => { const n = byId.get(id); return n && n.kind === 'jewel' && !n.anointOnly && !holds.has(id) && rules.oldRoad(id, (x) => theirs.has(x)); });
  };
  // the points that only lead to a socket: it, and the small ones before it that nothing else hangs on
  const roadPoints = (m, id, holds) => {
    const live = new Set(m.alloc.keys()), roots = m.roots(m.alloc), gone = [];
    const ends = (y) => [...(m.adj.get(y) || [])].filter((n) => live.has(n.id) || roots.has(n.id)).length < 2;
    for (const todo = [id]; todo.length;) {
      const y = todo.pop(), n = m.nodes.get(y);
      if (!live.has(y) || !ends(y) || (y !== id && (n.kind === 'notable' || n.kind === 'keystone' || holds.has(y)))) continue;
      live.delete(y); gone.push(y);
      for (const k of m.adj.get(y) || []) if (live.has(k.id)) todo.push(k.id);
    }
    return gone.length;
  };
  // drawn as before; only where such a socket costs more than ROAD_MAX points is the stage drawn again without them
  const ROAD_MAX = 2;
  function redrawStage(b, st) {
    const r = redrawFor(b, st, false);
    if (!r) return r;
    const holds = new Set(r.jewels.map((j) => j.node));
    return roadsOf(b, st, r.keep.filter((id) => r.m.alloc.has(id))).some((id) => roadPoints(r.m, id, holds) > ROAD_MAX) ? redrawFor(b, st, true) : r;
  }
  function redrawFor(b, st, off) {
    // Voices' socket is kept before the notables only where that costs no more of them than the jewels it opens room for (24 Dec
    // 2026, measured: worth 14 to 82% more damage in four guides; a Titan lost six notables and 15% of its toughness for 2%)
    const r = drawBest(b, st, true, off);
    if (!r || r.voices === undefined || !r.m.alloc.has(r.voices)) return r;
    const other = drawBest(b, st, false, off), held = r.jewels.filter(inVoices(r.m)).length;
    const out = (x) => x.left.filter((id) => ['notable', 'keystone'].includes(x.m.nodes.get(id).kind)).length;
    return other && !other.m.alloc.has(r.voices) && out(r) - out(other) > held ? other : r;
  }
  function drawBest(b, st, first, off) {
    PW.forBuild(b);
    const nothing = new Set(PW.dead(st, null, allIds).map((x) => x.id));
    let best = null;
    for (const dear of [2, 1, 0.5]) {
      const r = redrawWay(b, st, nothing, dear, first, off);
      if (!r) return null;
      const c = r.m.counts(), idle = [...r.m.alloc.keys()].filter((id) => nothing.has(id)).length;
      const s = [over(c), r.keptLoose.filter((id) => !nothing.has(id) && !r.roads.has(id)).length, idle, r.m.alloc.size];     // it has to fit first (22 Dec 2026: a way stuck 46 points over won for keeping the most)
      const k = best ? s.findIndex((v, i) => v !== best.s[i]) : 0;
      if (!best || (k >= 0 && s[k] < best.s[k])) best = { r, s };
    }
    return best.r;
  }
  function redrawWay(b, st, nothing, dear, first, off) {
    const m = loadStage(b, st);
    // a campaign step that join_up.js (which counts to 123) filled past its level: its passives off again, and joined here instead
    if (m.levelCap !== undefined && (st.joined || []).length && over(m.counts()) > 0) for (const j of st.joined) m.alloc.delete(j.id);
    // what the guide's own tree is over by stays; what join_up.js put in on top of it does not count as the guide's (25 Dec
    // 2026: with the rule below, five endgame steps of four builds were left 1 to 3 points over)
    const before0 = (() => {
      const js = (st.joined || []).filter((j) => m.alloc.has(j.id)).map((j) => [j.id, m.alloc.get(j.id)]);
      if (!js.length || !over(m.counts())) return over(m.counts());
      for (const [id] of js) m.alloc.delete(id);
      const n = over(m.counts());
      for (const [id, k] of js) m.alloc.set(id, k);
      return n;
    })();
    const jewelled = new Set((st.jewels || []).map((j) => j.node));
    const idle = [...m.alloc.keys()].filter((id) => nothing.has(id) && !jewelled.has(id) && !m.granted.has(id));
    const idleMode = new Map(idle.map((id) => [id, m.alloc.get(id)]));
    for (const id of idle) m.alloc.delete(id);
    // The jewels that open the tree somewhere else (From Nothing, Controlled Metamorphosis, Split Personality): the game has
    // them in a socket joined up without their own help first. (23 Dec 2026: over its points, a tree lost the very socket its
    // From Nothing sat in and kept the passives only that jewel lets you take: 93 of 167 stages could not be taken in the game.)
    const zonesAll = m.zones, startsAll = m.starts, opens = new Map(), given = new Set();
    const jewels = (st.jewels || []).map((j) => ({ ...j }));
    const opener = (rx, more) => jewels.find((j) => rx.test(`${j.name || ''} ${j.jewel || ''}`) && m.nodes.has(j.node) && !m.nodes.get(j.node).anointOnly && !m.granted.has(j.node) && more(j));
    const open = (j, k, v) => { if (!j) return; const o = opens.get(j.node) || { zones: [], starts: [] }; o[k].push(v); opens.set(j.node, o); given.add(v); };
    for (const z of zonesAll) {
      if (z.kind === 'ring') open(opener(/controlled.metamorphosis/i, (j) => j.node === z.node), 'zones', z);
      else if (z.kind === 'fromNothing') open(opener(/from.nothing/i, (j) => (j.name || '').includes(`(${m.nodes.get(z.node).name})`)) || opener(/from.nothing/i, () => true), 'zones', z);
    }
    for (const s of startsAll) open(opener(/split.personality/i, () => true), 'starts', s);
    const inForce = (placed) => {
      m.zones = zonesAll.filter((z) => !given.has(z) || [...placed].some((id) => opens.get(id).zones.includes(z)));
      m.starts = startsAll.filter((s) => !given.has(s) || [...placed].some((id) => opens.get(id).starts.includes(s)));
    };
    const placedNow = () => {                                 // the sockets that hold up, one after the other
      const placed = new Set();
      for (let more = opens.size > 0; more;) {
        more = false; inForce(placed);
        const off = new Set(m.unconnected([]));
        for (const id of opens.keys()) if (!placed.has(id) && m.alloc.has(id) && !off.has(id)) { placed.add(id); more = true; }
      }
      return placed;
    };
    // From Nothing works from any socket (its area is round the keystone, not the socket): where the guide's own is far off on
    // this tree, it changes places with a plain jewel nearer by. One that counts by where it sits (a unique, a Time-Lost) stays.
    const nearness = (j) => /\(unique\)|time.lost/i.test(`${j.name || ''} ${j.jewel || ''}`) || j.unique;
    const taken = (id) => jewels.some((j) => j.node === id && nearness(j));
    const sockets = [...m.nodes.values()].filter((n) => n.kind === 'jewel' && !n.anointOnly && !n.asc).map((n) => n.id);
    const moves = (id) => jewels.some((j) => j.node === id && /from.nothing/i.test(`${j.name || ''} ${j.jewel || ''}`));
    const added = new Set(), back = new Set(), leadsTo = new Map(), cost = new Map(), why = new Map();
    const guides = new Set(m.alloc.keys());
    const placed = placedNow();
    while (placed.size < opens.size) {
      inForce(placed);
      const off = new Map(m.unconnected([]).map((id) => [id, m.alloc.get(id)]));      // only what stands without the missing jewel
      for (const id of off.keys()) m.alloc.delete(id);
      let near = null;
      for (const id of opens.keys()) {
        if (placed.has(id)) continue;
        m.alloc.delete(id);
        const way = (x) => (nothing.has(x) ? dear : 0) - (guides.has(x) ? 0.5 : 0);
        const p = m.path(id, 0, undefined, way);
        if (p && (!near || (p.cost || 0) + 1 < near.c)) near = { id, p, to: id, c: (p.cost || 0) + 1 };
        if (moves(id)) for (const s of sockets) {
          if (s === id || opens.has(s) || taken(s)) continue;
          if (m.alloc.has(s) && m.alloc.get(s) === 0) { if (!near || near.c > 0) near = { id, p: { nodes: [], convert: [] }, to: s, c: 0 }; continue; }
          const q = m.path(s, 0, undefined, way), c = q ? (q.cost || 0) + 1 : 0;
          if (q && (!near || c < near.c)) near = { id, p: q, to: s, c };
        }
      }
      if (near && near.to !== near.id) {                      // the two jewels change places
        for (const j of jewels) if (j.node === near.id) j.node = near.to; else if (j.node === near.to) j.node = near.id;
        opens.set(near.to, opens.get(near.id)); opens.delete(near.id);
        near.id = near.to;
      }
      if (near) {
        for (const n of near.p.convert) m.alloc.set(n, 0);
        for (const n of near.p.nodes) { m.alloc.set(n, 0); if (n !== near.id && !guides.has(n)) { added.add(n); leadsTo.set(n, near.id); } }
        placed.add(near.id);
      }
      for (const [id, md] of off) if (!m.alloc.has(id) && (!opens.has(id) || placed.has(id))) m.alloc.set(id, md);
      if (!near) break;                                       // no way to it on this tree: what it opened is joined up below
    }
    inForce(placed);
    const zones = m.zones, starts = m.starts;
    // is the tree cut: a passive that joins up to nothing, or one of those jewels standing only by its own help
    const cut = () => { if (m.unconnected([]).length) return true; if (!opens.size) return false; const now = placedNow(); m.zones = zones; m.starts = starts; return [...placed].some((id) => !now.has(id)); };
    const lost = [...opens.keys()].filter((id) => !placed.has(id) && guides.has(id));
    const loose = [...new Set([...idle, ...lost, ...m.unconnected([])])];           // (ascendancy passives too: 1.0 moved some of those paths, e.g. Deadeye's)
    if (!loose.length && !added.size && [...placed].every((id) => guides.has(id))) return null;
    const mode = new Map(loose.map((id) => [id, idleMode.has(id) ? idleMode.get(id) : m.alloc.get(id) ?? 0]));
    for (const id of loose) m.alloc.delete(id);
    const extra = (id) => (nothing.has(id) ? dear : 0);
    const keep = loose.filter((id) => KEEP.has(m.nodes.get(id).kind) && !nothing.has(id));
    const holds = new Set(jewels.map((j) => j.node));          // sockets the guide puts a jewel in
    // the socket Voices sits in is worth the jewels in the Sinister sockets it opens (24 Dec 2026: over its points a tree gave it up
    // first, as one jewel of eight, and the two to four jewels it held open counted for nothing)
    const voices = first && jewels.some(inVoices(m)) ? (jewels.find((j) => /^voices\b/i.test(j.name || j.jewel || '') && !(m.nodes.get(j.node) || {}).anointOnly) || {}).node : undefined;
    // and so is one whose jewel gives notables (Megalomaniac): with the socket two or three of them go (24 Dec 2026)
    const dearOnes = new Set((plainJewels[b.slug] || []).includes(own(st.title)) ? [] : jewels.filter((j) => gives(st, j).length).map((j) => j.node)); if (voices !== undefined) dearOnes.add(voices);
    const filler = new Set(loose.filter((id) => !KEEP.has(m.nodes.get(id).kind) && !nothing.has(id)));
    // a filler passive comes back where it touches the tree in its own set (or the always-active tree)
    // (what joins up to the start, not a passive standing alone in a jewel's area: nothing goes on from one, 23 Dec 2026)
    const touches = (id, home) => m.inZone(m.nodes.get(id)) || [...(m.adj.get(id) || [])].some((n) => home[mode.get(id) || 0].has(n.id));
    const regrow = () => {
      let more = true;
      while (more) {
        more = false;
        const home = [0, 1, 2, 3].map((k) => m.joined(m.alloc, k));
        for (const id of filler) if (!m.alloc.has(id) && touches(id, home)) { m.alloc.set(id, mode.get(id)); back.add(id); more = true; }
      }
    };
    regrow();
    // the empty sockets the old road went through come last, and only from close by
    const roads = new Set(off ? roadsOf(b, st, keep.filter((id) => !placed.has(id))) : []);
    let todo = keep.filter((id) => !roads.has(id)), last2 = false;
    for (;;) {
      if (!todo.length) { if (last2) break; last2 = true; todo = [...roads].filter((id) => !m.alloc.has(id)); if (!todo.length) break; }
      let best = null;
      for (const id of todo) {
        const p = m.path(id, mode.get(id), undefined, extra);
        if (!p) { why.set(id, 'no path on this tree'); continue; }
        if (!best || (p.cost || 0) < (best.p.cost || 0)) best = { id, p };
      }
      if (last2 && (!best || best.p.nodes.length > ROAD_MAX)) { for (const id of todo) why.set(id, ROAD); break; }
      if (!best) { todo = []; continue; }
      for (const n of best.p.convert) m.alloc.set(n, 0);         // a weapon-set passive on the way becomes always-active, as the page does
      for (const n of best.p.nodes) {
        m.alloc.set(n, m.nodes.get(n).asc ? 0 : best.p.mode);
        if (n === best.id || mode.has(n)) { if (filler.has(n)) back.add(n); continue; }
        added.add(n); leadsTo.set(n, best.id);
      }
      cost.set(best.id, best.p.nodes.length);
      why.delete(best.id);
      todo = todo.filter((id) => id !== best.id && !m.alloc.has(id));
      regrow();
    }
    // the points: no more than the game gives (and no worse than the guide already was)
    const dropped = [], more2 = new Set();
    // a passive at the end of a path: one neighbour taken (the class's start counts as one)
    const isLeaf = (id) => { const roots = m.roots(m.alloc); return [...(m.adj.get(id) || [])].filter((n) => m.alloc.has(n.id) || roots.has(n.id)).length <= 1; };
    const takeOff = (id) => {
      m.alloc.delete(id); back.delete(id); dropped.push(id);
      if (!cut()) return true;
      m.alloc.set(id, mode.get(id) ?? 0); dropped.pop(); if (filler.has(id)) back.add(id);
      return false;
    };
    // only a passive whose own budget is over comes off: the ascendancy's points and the tree's are apart, so taking an
    // ascendancy notable off never frees a tree point (the ascendancy audit, 13 Dec 2026: the Deadeye's Mirage Deadeye
    // went when the tree was over), nor a tree notable an ascendancy point
    const helps = (id) => {
      const c = m.counts();
      if (m.nodes.get(id).asc) return c.ascLeft < 0;
      // nor a passive of the wrong weapon set: a set over its own points is only helped by taking off one of that set, and
      // the tree's points only by an always-active one or one of the biggest set (22 Dec 2026: always-active notables were
      // cut one after the other for a set that was over, 12 in one stage, and 32 points were left unspent)
      const md = m.alloc.get(id) || 0, size = [0, c.s1, c.s2, c.s3][md];
      if (c.left < 0 && (!md || size === Math.max(c.s1, c.s2, c.s3))) return true;
      return md > 0 && size > (md === 3 && !c.third ? 0 : c.setCap);
    };
    let guard = 0;
    while (over(m.counts()) > before0 && guard++ < 400) {
      const leaf = [...back].find((id) => helps(id) && isLeaf(id) && takeOff(id));
      if (leaf !== undefined) continue;
      // then the farthest kept notable, with the passives added for it that nothing else needs
      // (first a jewel socket the guide puts no jewel in, then one with a jewel, then a notable, a keystone last; the
      // farthest of them first)
      const rank = (id) => { const k = m.nodes.get(id).kind; return dearOnes.has(id) ? 2.5 : k === 'jewel' ? (holds.has(id) ? 1 : 0) : k === 'notable' ? 2 : 3; };
      const ranked = keep.filter((id) => m.alloc.has(id) && !placed.has(id) && helps(id) && isLeaf(id))
        .sort((x, y) => rank(x) - rank(y) || (cost.get(y) || 0) - (cost.get(x) || 0));
      // a keystone only when nothing else can go (23 Dec 2026: Chaos Inoculation went, being the one loose end, while the ends
      // of the guide's own paths could still give way)
      let far = ranked.find((id) => rank(id) < 3);
      const last = ranked.find((id) => rank(id) === 3);
      if (far === undefined && !opens.size) far = last;
      if (far === undefined || !takeOff(far)) {
        // (where one of those jewels had to be brought in, and since 25 Dec 2026 wherever nothing else can go: what the guide's tree already held gives way too: first the
        // ends of its paths, then the notable that frees most points)
        const ends = [...m.alloc.keys()].filter((id) => !placed.has(id) && !m.granted.has(id) && helps(id) && m.nodes.get(id).kind !== 'keystone' && isLeaf(id));
        const small = ends.filter((id) => !KEEP.has(m.nodes.get(id).kind)).sort((x, y) => (m.nodes.get(y).kind === 'attribute') - (m.nodes.get(x).kind === 'attribute'));
        const mode0 = (id) => { if (!mode.has(id)) mode.set(id, m.alloc.get(id)); };
        const one = small.find((id) => { mode0(id); return takeOff(id); });
        if (one !== undefined) { more2.add(one); continue; }
        const frees = (id) => {                               // the passives that only lead to it
          const seen = new Set([id]); let at = id;
          for (;;) {
            const next = [...(m.adj.get(at) || [])].filter((n) => m.alloc.has(n.id) && !seen.has(n.id));
            if (next.length !== 1 || KEEP.has(next[0].kind) || [...(m.adj.get(next[0].id) || [])].filter((n) => m.alloc.has(n.id)).length > 2) return seen.size;
            seen.add(next[0].id); at = next[0].id;
          }
        };
        const big = ends.filter((id) => KEEP.has(m.nodes.get(id).kind)).map((id) => [id, dearOnes.has(id) ? 2 : holds.has(id) ? 1 : 0, frees(id)]).sort((x, y) => x[1] - y[1] || y[2] - x[2]);
        const two = big.find(([id]) => { mode0(id); return takeOff(id); });
        if (!two) {
          if (last === undefined || !takeOff(last)) break;
          why.set(last, within(m));
          continue;
        }
        more2.add(two[0]); why.set(two[0], within(m));
        continue;
      }
      why.set(far, within(m));
      let more = true;
      while (more) {
        more = false;
        for (const a of [...added]) {
          if (!m.alloc.has(a) || !isLeaf(a)) continue;
          const md = m.alloc.get(a); m.alloc.delete(a);
          if (cut()) { m.alloc.set(a, md); continue; }      // never cut the tree
          added.delete(a); more = true;
        }
      }
    }
    // what came off and fits after all: a later one freed more than was over (22 Dec 2026: 8 to 10 points were left unspent
    // beside a notable 4 passives away). A keystone first, then a notable, a socket with a jewel, an empty socket; the nearest first
    if (dropped.length) {
      const rankOf = (id) => { const k = m.nodes.get(id).kind; return dearOnes.has(id) ? 0.5 : k === 'keystone' ? 0 : k === 'notable' ? 1 : holds.has(id) ? 2 : 3; };
      const tried = new Set();
      for (;;) {
        const next = keep.filter((id) => !m.alloc.has(id) && !tried.has(id) && dropped.includes(id))
          .map((id) => ({ id, p: m.path(id, mode.get(id), undefined, extra) })).filter((x) => x.p && !x.p.convert.length)
          .sort((x, y) => rankOf(x.id) - rankOf(y.id) || x.p.nodes.length - y.p.nodes.length)[0];
        if (!next) break;
        tried.add(next.id);
        const had = new Map(m.alloc);
        for (const n of next.p.nodes) m.alloc.set(n, m.nodes.get(n).asc ? 0 : next.p.mode);
        if (over(m.counts()) > (m.levelCap === undefined ? 0 : before0)) { m.alloc.clear(); for (const [k, v] of had) m.alloc.set(k, v); continue; }
        for (const n of next.p.nodes) {
          if (n !== next.id && !mode.has(n)) { added.add(n); leadsTo.set(n, next.id); }
          if (filler.has(n)) back.add(n);
        }
        why.delete(next.id); tried.clear();
      }
    }
    for (const id of [...added]) if (!m.alloc.has(id)) added.delete(id);
    const left = [...new Set([...loose, ...more2])].filter((id) => !m.alloc.has(id));
    const brought = [...placed].filter((id) => !guides.has(id));
    return { m, zones, starts, jewels, voices, added: [...brought, ...added].filter((id) => !mode.has(id)), leadsTo, left, roads, keep, keptLoose: [...keep, ...[...more2].filter((id) => KEEP.has(m.nodes.get(id).kind))].filter((id) => !m.alloc.has(id)), idle: idle.filter((id) => !m.alloc.has(id)), why, back: [...back] };
  }

  const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
  const res = { stages: 0, builds: 0, added: 0, leftOut: 0, notablesOut: 0, stillLoose: [] };
  for (const e of index) {
    if (slugs && !slugs.has(e.slug)) continue;
    const file = path.join(dir, `${e.slug}.json`);
    if (!fs.existsSync(file)) continue;
    const b = JSON.parse(fs.readFileSync(file, 'utf8'));
    let changed = false;
    if (!olderTree(b) && !drawnOlder(b)) {
      // a guide drawn on this tree, but a stage still lists such a socket, standing alone (24 Dec 2026: 14 stages of 8 guides)
      b.stages.forEach((st, i) => {
        if (st.sameAs || !st.alloc) return;
        const m = loadStage(b, st), holds = new Set((st.jewels || []).map((j) => j.node)), has = new Set(st.alloc.map(([id]) => id));
        const alone = m.unconnected([]).filter((id) => m.nodes.get(id).kind === 'jewel' && !m.nodes.get(id).anointOnly && !holds.has(id)
          && ![...(m.adj.get(id) || [])].some((n) => has.has(n.id)) && rules.oldRoad(id, (x) => has.has(x)));
        if (!alone.length || check) return;
        const modes = new Map(st.alloc);
        st.alloc = st.alloc.filter(([id]) => !alone.includes(id));
        for (const id of alone) { const k = ['main', 'set1', 'set2', 'set3'][modes.get(id) || 0]; if (st.counts && st.counts[k]) st.counts[k]--; }
        const mine = (p) => p.startsWith(`stage "${st.title}": left out: `);
        b.problems = putNote(b.problems, mine, `stage "${st.title}": left out: ${alone.length > 1 ? `${alone.length} empty jewel sockets the older tree's road went through, which this tree has moved far away` : ROAD}`);
        changed = true;
      });
      if (changed) { res.builds++; write(file, b); }
      continue;
    }
    b.stages.forEach((st, i) => {
      if (st.sameAs || !st.alloc) return;
      const r = redrawStage(b, st);
      if (!r) return;
      const name = (id) => r.m.view(r.m.nodes.get(id)).name;
      res.stages++; res.added += r.added.length; res.leftOut += r.left.length; res.notablesOut += r.keptLoose.length;
      if (r.keptLoose.length) res.stillLoose.push(`${e.slug} #${i} "${st.title}": ${group(r.keptLoose, name, r.why)}`);
      if (check) return;
      // the stage's list: each added passive just before the guide's passive it leads to; left-out ones taken off
      const out = [];
      for (const [id] of st.alloc) {
        for (const a of r.added) if (r.leadsTo.get(a) === id && !out.some(([x]) => x === a)) out.push([a, r.m.alloc.get(a)]);
        if (r.m.alloc.has(id) && !out.some(([x]) => x === id)) out.push([id, r.m.alloc.get(id)]);
      }
      for (const a of r.added) if (!out.some(([x]) => x === a)) out.push([a, r.m.alloc.get(a)]);
      st.alloc = out;
      if (st.zones) st.zones = r.zones;
      if (st.starts) st.starts = r.starts;
      const has = new Set(out.map(([id]) => id));
      st.attr = (st.attr || []).filter(([id]) => has.has(id));
      const attrAdded = r.added.filter((id) => r.m.nodes.get(id).kind === 'attribute');
      if (attrAdded.length) {
        const c = new Map(); for (const [, a] of st.attr) c.set(a, (c.get(a) || 0) + 1);
        const pick = ([...c].sort((x, y) => y[1] - x[1])[0] || ['Strength'])[0];
        st.attr = [...st.attr, ...attrAdded.map((id) => [id, pick])];
      }
      if (st.joined) st.joined = st.joined.filter((j) => has.has(j.id));
      if (st.jewels) {
        st.jewels = r.jewels.filter((j) => j.node == null || has.has(j.node) || !r.left.includes(j.node));
        // Voices came off: the sockets it opened are shut
        const off = (l) => !l.some((j) => /^voices\b/i.test(j.name || j.jewel || ''));
        if (off(st.jewels) && !off(r.jewels)) st.jewels = st.jewels.filter((j) => !inVoices(r.m)(j));
        // nor does a jewel that came off give its notables any more (24 Dec 2026: a Megalomaniac's three stayed for nothing)
        const went = r.jewels.filter((j) => !st.jewels.includes(j)).flatMap((j) => gives(st, j));
        if (went.length) {
          st.granted = st.granted.filter((id) => !went.includes(id)); st.alloc = out.filter(([id]) => !went.includes(id));
          out.splice(0, out.length, ...st.alloc);
        }
      }
      st.redrawn = { patch: PATCH, added: r.added.map((id) => ({ id, name: name(id) })), leftOut: r.left.map((id) => ({ id, name: name(id) })) };
      if (st.counts) {
        const k = { main: 0, set1: 0, set2: 0 };
        for (const [id, md] of out) { const n = r.m.nodes.get(id); if (!n || n.asc || (st.granted || []).includes(id)) continue; k[md === 1 ? 'set1' : md === 2 ? 'set2' : md === 3 ? 'set3' : 'main'] = (k[md === 1 ? 'set1' : md === 2 ? 'set2' : md === 3 ? 'set3' : 'main'] || 0) + 1; }
        Object.assign(st.counts, k);
      }
      const mine = (p) => p.startsWith(`stage "${st.title}": `) && /do(es)? not join up on the|redrawn on the/.test(p);
      const idleOut = new Set(r.idle);
      const outNames = r.left.filter((id) => !KEEP.has(r.m.nodes.get(id).kind) && !idleOut.has(id));
      const note = `stage "${st.title}": redrawn on the ${PATCH} tree (its guide's tree is from an older patch, and ${PATCH} moved many passives): ` +
        `every notable, keystone and jewel socket it takes is kept${r.keptLoose.length ? ', except those named here,' : ''} and joined by the shortest path` +
        (r.added.length ? `; ${r.added.length} passive${r.added.length > 1 ? 's' : ''} added` : '') +
        (outNames.length ? `; ${outNames.length} of its old path passives left out` : '') +
        (r.idle.length ? `; left out because they do nothing in this build on ${PATCH}: ${[...new Set(r.idle.map(name))].join(', ')}` : '') +
        (r.keptLoose.length ? '; ' + group(r.keptLoose, name, r.why) : '');
      b.problems = putNote(b.problems, mine, note);
      changed = true;
    });
    if (changed) { b.redrawn = PATCH; res.builds++; write(file, b); }
  }
  log(`${check ? 'would redraw' : 'redrew'} ${res.stages} stages in ${res.builds} builds: ${res.added} passives added, ${res.leftOut} old path passives left out, ${res.notablesOut} notables left out`);
  return res;
}

module.exports = { redraw, olderTree };

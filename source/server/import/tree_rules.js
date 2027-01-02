// Small rules of the passive tree every guide reader needs: the JavaScript twin of tools/tree_rules.py (its notes explain
// each). nodes: Map id -> node; neighbours: Map id -> Set of ids; picks: [[id, weapon set]].
'use strict';
const fs = require('fs');
const path = require('path');
const { maxBy } = require('./util');

function choiceParents(picks, nodes, neighbours) {
  const have = new Set(picks.map(([i]) => i));
  const out = picks.slice();
  for (const [i] of picks) {
    if ((nodes.get(i) || {}).choiceOption) {
      for (const p of neighbours.get(i) || []) {
        if (nodes.get(p).choice && !have.has(p)) { have.add(p); out.push([p, 0]); }
      }
    }
  }
  return out;
}

// 1.0's "pick one effect" passives: the option a guide names -> { choices: {parent id: option id}, options: Set of option
// ids } (twin: tools/tree_rules.py's variant_picks, which explains it)
function variantPicks(ids, nodes) {
  const parentOf = new Map();
  for (const n of nodes.values()) for (const v of n.variants || []) parentOf.set(v.id, n.id);
  const choices = {};
  for (const i of ids) if (parentOf.has(i) && !nodes.has(i)) choices[parentOf.get(i)] = i;
  // only options whose parent the guide also takes: an option alone is a 0.5 passive (see the Python twin)
  const have = new Set(ids);
  const options = new Set(Object.entries(choices).filter(([p]) => have.has(Number(p))).map(([, o]) => o));
  // a guide that names no option but takes a passive only one option opens has picked that one: Mountain's Favour is
  // Lessons in War's Mutewind (23 Dec 2026)
  for (const i of ids) for (const u of (nodes.get(i) || {}).unlockedBy || []) { const p = parentOf.get(u); if (p !== undefined && !nodes.has(u) && have.has(p) && !(p in choices)) choices[p] = u; }
  return { choices, options };
}


// choice_ids, which explains it)
function choiceIds(choiceNodes, nodes) {
  const plain = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');      // a slug writes "Notable2_2" as "notable2-2" (25 Dec 2026: 18 picks lost)
  const by = new Map();
  for (const n of nodes.values()) for (const v of n.variants || []) by.set(plain(v.sid), v.id);
  // an option that is a passive of its own (Karui Artefacts under Traditions of Combat): its id is on the tree, for chosenNodes()
  for (const [i, n] of nodes) if (n.choiceOption) by.set(plain(n.sid), i);
  const out = [];
  for (const c of choiceNodes || []) {
    const o = String((c || {}).optionSlug || '');
    const k = plain(o.slice(8));
    if (o.startsWith('passive-') && by.has(k)) out.push(by.get(k));
  }
  return out;
}

// The options among choiceIds()' that are passives of their own, for the ascendancy list: only under a taken "choose one" notable of
// this ascendancy, and not twice (twin: tools/tree_rules.py chosen_nodes)
function chosenNodes(cids, have, nodes, ascId) {
  const ok = new Set();
  const outs = (n) => (n.out || []).map((x) => x[0]);
  for (const i of have) if ((nodes.get(i) || {}).choice) {
    for (const [o, n] of nodes) if (n.choiceOption && n.asc === ascId && (outs(n).includes(i) || outs(nodes.get(i)).includes(o))) ok.add(o);
  }
  return [...new Set(cids)].filter((i) => ok.has(i) && !have.includes(i));
}

const START = /from the (\w+)'s starting point/i;
const titleWord = (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
// Two classes share each start (the game's tree: classesStart), and a Split Personality comes in six wordings, one a start:
// Mercenary, Ranger, Shadow, Sorceress, Templar, Warrior. So a Witch's start is "the Sorceress's" on the jewel, and "the
// Templar's" is our Druid's (23 Dec 2026: builds named jewels the game does not have, and a Templar's opened nothing)
const START_WORD = { Witch: 'Sorceress', Huntress: 'Ranger', Duelist: 'Mercenary', Monk: 'Shadow', Druid: 'Templar' };
const START_CLASS = { Templar: 'Druid', Marauder: 'Warrior' };
const startWord = (cls) => START_WORD[cls] || cls;
function startsNamed(lines, classRoot) {
  const out = [];
  for (const line of lines) {
    const m = START.exec(line || ''), w = m && titleWord(m[1]), c = w in classRoot ? w : START_CLASS[w];
    if (c && c in classRoot && !out.includes(c)) out.push(c);
  }
  return out;
}

// The class starts a tree's own passives open: a Pathfinder's Path of the Sorceress and Path of the Warrior (23 Dec 2026: only
// two of the four places that ask knew; a Pathfinder was told 139 of its passives join up to nothing)
const startsTaken = (ids, nodes, classRoot) => startsNamed([...ids].flatMap((i) => (nodes.has(i) && nodes.get(i).asc && nodes.get(i).stats) || []), classRoot);

function connected(ids, roots, neighbours) {
  ids = new Set(ids);
  roots = new Set([].concat(roots instanceof Set ? [...roots] : roots).filter((r) => r !== null && r !== undefined));
  const seen = new Set(roots), todo = [...roots];
  while (todo.length) {
    const x = todo.pop();
    for (const y of neighbours.get(x) || []) if (ids.has(y) && !seen.has(y)) { seen.add(y); todo.push(y); }
  }
  for (const r of roots) seen.delete(r);
  return seen;
}

// the weapon set a passive belongs to: an ascendancy passive is in none, but for the free Weapon Masteries (Manifold Master:
// "Select 1 free Weapon Mastery for each Weapon Set"), which cost no point of the set either (24 Dec 2026: read as always on, so
// all three counted at once)
const setOf = (n, m) => (n.asc && !/^Weapon Mastery: /.test(n.name) ? 0 : m);
// the third weapon set's passives, counted only where a build has them (1.0: the Master at Arms' Manifold Master)
function thirdSet(picks, nodes) { const n = picks.filter(([i, m]) => m === 3 && !nodes.get(i).asc).length; return n ? { set3: n } : {}; }
function mainIds(picks, nodes, granted = new Set()) {
  return picks.map(([i]) => i).filter((i) => { const n = nodes.get(i); return !n.asc && !['start', 'ascstart', 'mastery'].includes(n.kind) && !granted.has(i); });
}

// [the loose main-tree ids, every paid main-tree id]
function loose(picks, nodes, neighbours, roots, granted = new Set()) {
  const all = new Set(picks.map(([i]) => i));
  const main = mainIds(picks, nodes, granted);
  const ok = connected(all, roots, neighbours);
  return [main.filter((i) => !ok.has(i)), main];
}

// A jewel's stats that name a skill or an affinity only by a number no table of the game's explains: said in words, not as
// "+2 to Level of all 155 Skills" or "Grants 59" (23 Dec 2026). [[stat, value]] -> { own: lines, rest: the other stats }
const AFFINITY = { lesser: 'Lesser', medium: 'Moderate', greater: 'Greater' };
function pickedByNumber(stats) {
  const own = [], rest = [];
  for (const [k, v] of stats) {
    const a = /^unique_jewel_conquerors_demand_(lesser|medium|greater)_affinity_selection$/.exec(k);
    if (a) own.push(`Grants a ${AFFINITY[a[1]]} Affinity (the guide does not show which)`);
    else if (k === 'unique_jewel_specific_skill_level_+_level') own.push(`+${v} to the Level of one skill (the guide does not show which)`);
    else if (k !== 'unique_jewel_specific_skill_level_+_skill') rest.push([k, v]);
  }
  return { own, rest };
}

// The keystone a From Nothing jewel is for: the one the guide names; where it names none, the one whose circle holds most of
// the passives that join up to nothing.
function fromNothingKeystone(named, keystones, loose) {
  if (named || !loose.length) return named || null;
  return maxBy(keystones, (k) => loose.filter((n) => (n.x - k.x) ** 2 + (n.y - k.y) ** 2 <= 1000 ** 2).length);
}

// From Nothing reaches the game's Small radius
const smallRadius = (tree) => (tree.jewelRadii || []).find((r) => r.id === 'Small').radius;
function jewelZones(jewels, looseIds, nodes, tree) {
  const keystones = tree.nodes.filter((n) => n.kind === 'keystone' && !n.asc);
  const zones = [];
  for (const j of jewels) {
    const name = (j.jewel || '').toLowerCase();
    // a planner names From Nothing's keystone by its number on the tree
    if (name.startsWith('from nothing') && j.mods) j.mods = j.mods.map((m) => m.replace(/Radius of (\d+) can/, (all, n) => (nodes.has(+n) ? `Radius of ${nodes.get(+n).name} can` : all)));
    const text = (j.mods || []).join(' ').toLowerCase();
    const flat = text.replace(/[^a-z]/g, '');
    if (name.startsWith('from nothing')) {
      const byLen = keystones.map((k, i) => [k, i]).sort((a, b) => b[0].name.length - a[0].name.length || a[1] - b[1]).map((p) => p[0]);
      const said = byLen.find((k) => text.includes(k.name.toLowerCase())) || null;
      const ks = fromNothingKeystone(said, keystones, looseIds.map((i) => nodes.get(i)));
      if (ks) { zones.push({ kind: 'fromNothing', node: ks.id, r0: 0, r1: smallRadius(tree) }); j.name = `From Nothing (${ks.name}) (unique)`; }
    } else if (name.startsWith('controlled metamorphosis') && nodes.has(j.node)) {
      const sizes = (tree.jewelRadii || []).map((r, i) => [i, r]).sort((a, b) => String(b[1].id).length - String(a[1].id).length || a[0] - b[0]);
      const hit = sizes.find(([, r]) => flat.includes(String(r.id).toLowerCase() + 'ring'));
      if (hit) {
        const [i, r] = hit;
        zones.push({ kind: 'ring', node: j.node, r0: r.ringInner, r1: r.ringOuter, size: i });
        j.name = `Controlled Metamorphosis (${r.id} ring) (unique)`;
      }
    }
  }
  return zones;
}

function ascPathOrder(alloc, nodes, neighbours, start) {
  const taken = new Set(alloc.map(([i]) => i).filter((i) => nodes.has(i) && nodes.get(i).asc));
  const dist = new Map([[start, 0]]), todo = [start];
  while (todo.length) {
    const x = todo.shift();
    for (const y of neighbours.get(x) || []) if (taken.has(y) && !dist.has(y)) { dist.set(y, dist.get(x) + 1); todo.push(y); }
  }
  const notables = [...taken].filter((i) => nodes.get(i).kind === 'notable');
  notables.sort((a, b) => { const da = dist.has(a) ? dist.get(a) : 99, db = dist.has(b) ? dist.get(b) : 99; if (da !== db) return da - db; const na = nodes.get(a).name, nb = nodes.get(b).name; return na < nb ? -1 : na > nb ? 1 : 0; });
  return notables.map((i) => nodes.get(i).name);
}

// the Oracle's Entwined Realities (found by its text, as the page does: model.js zoneGivers; added 2026-12-05)
const ENTWINED = /Non-Keystone Passive Skills in (\w+(?:[- ]\w+)?) Radius of allocated Keystone Passive Skills can be allocated without being connected/i;
// the page's rule (model.js zonesFor): with a passive like Entwined Realities taken, every main-tree keystone taken opens an
// area of that radius (the game's own sizes, tree.jewelRadii) where non-keystones need no path
function keystoneAreas(taken, nodes, radii) {
  const sizes = new Map((radii || []).map((r) => [String(r.id).toLowerCase(), r.radius]));
  const out = [];
  for (const i of taken) {
    const m = ENTWINED.exec(((nodes.get(i) || {}).stats || []).join(' '));
    const r = m ? sizes.get(m[1].replace(/[- ]/g, '').toLowerCase()) : undefined;
    if (r) for (const k of taken) { const n = nodes.get(k); if (n && n.kind === 'keystone' && !n.asc) out.push({ kind: 'keystoneArea', node: k, r0: 0, r1: r }); }
  }
  return out;
}
function inZone(n, zones, nodes) {
  if (n.asc || n.kind === 'jewel') return false;
  for (const z of zones) {
    if (z.kind === 'keystoneArea' && n.kind === 'keystone') continue;
    const c = nodes.get(z.node);
    if (c && n.id !== z.node) {
      const d = Math.sqrt((n.x - c.x) ** 2 + (n.y - c.y) ** 2);
      if (d >= z.r0 && d <= z.r1) return true;
    }
  }
  return false;
}
function looseWithZones(ids, nodes, neighbours, roots, zones) {
  ids = new Set(ids);
  const start = new Set([...roots].filter((r) => r !== null && r !== undefined));
  const seen = new Set(start), todo = [...start];
  while (todo.length) for (const y of neighbours.get(todo.pop()) || []) if (ids.has(y) && !seen.has(y)) { seen.add(y); todo.push(y); }
  return new Set([...ids].filter((i) => !seen.has(i) && !inZone(nodes.get(i), zones, nodes)));     // (one in an area stands alone: nothing goes on from it, 23 Dec 2026)
}

// The older trees' links (0.4 and 0.5, data/tree_0_4_links.json and tree_0_5_links.json): a notable that touched the guide's
// other passives there was reached by a path of the older tree, so no item gives it (22 Dec 2026: 97 stages of 42 builds
// had one free, "Sundering" among them; join_up.js and redraw.js now join it up, for its points, as the rest)
let OLD = new Map(), OLD_AT = null;
function setOldTrees(site) {
  OLD = new Map();
  const at = path.join(site, 'data', 'tree_0_5_places.json');
  OLD_AT = fs.existsSync(at) ? JSON.parse(fs.readFileSync(at, 'utf8')) : null;
  if (OLD_AT) OLD_AT.at = new Map(OLD_AT.places.map(([id, x, y]) => [id, { x, y }]));
  for (const v of ['0_4', '0_5']) {
    const f = path.join(site, 'data', `tree_${v}_links.json`);
    if (!fs.existsSync(f)) continue;
    for (const [a, list] of JSON.parse(fs.readFileSync(f, 'utf8')).links) OLD.set(a, (OLD.get(a) || []).concat(list));
  }
}
// a jewel socket the older tree's road went through (24 Dec 2026): two or more of what it was linked to there are in the guide's
// tree. 1.0 kept those sockets' numbers and moved them 2,500 to 16,000 units off, to the end of a side road
function oldRoad(id, has) {
  const next = new Set(OLD.get(id) || []);
  for (const [a, l] of OLD) if (l.includes(id)) next.add(a);
  return [...next].filter(has).length > 1;
}
// is this notable in reach of the build's own jewels (zones: From Nothing's and Controlled Metamorphosis's areas)? It then
// costs its point like any other passive and no item gives it. On this tree or, for a guide that may be drawn on 0.5, as it
// was there (23 Dec 2026: 51 builds had 390 of these for nothing, up to 13 in one tree)
function jewelReach(zones, nodes, older = true) {
  return (id) => {
    if (inZone(nodes.get(id), zones, nodes)) return true;
    const n = older && OLD_AT && OLD_AT.at.get(id);
    return !!n && zones.some((z) => {
      const c = OLD_AT.at.get(z.node), [r0, r1] = z.kind === 'ring' ? OLD_AT.rings[z.size] : z.kind === 'keystoneArea' ? [0, z.r1 * 1.2 / 0.84] : [0, OLD_AT.small];
      const d = c ? Math.hypot(n.x - c.x, n.y - c.y) : -1;
      return d >= r0 && d <= r1 && id !== z.node;
    });
  };
}
// a jewel whose guide does not say its ring or keystone: the one that explains most of the notables standing alone, the first
// of those; none where it explains none
function unsaid(zones, alone, nodes) {
  let best = null;
  for (const z of zones) { const n = alone.filter(jewelReach([z], nodes)).length; if (n && (!best || n > best.n)) best = { z, n }; }
  return best && best.z;
}
const unsaidRing = (node, alone, nodes, tree) => unsaid((tree.jewelRadii || []).map((r, size) => ({ kind: 'ring', node, r0: r.ringInner, r1: r.ringOuter, size })), alone, nodes);
const unsaidKeystone = (alone, nodes, tree) => unsaid(tree.nodes.filter((n) => n.kind === 'keystone' && !n.asc).map((n) => ({ kind: 'fromNothing', node: n.id, r0: 0, r1: smallRadius(tree) })), alone, nodes);
// reached: which ones the build's own jewels reach. With it given, a tree with Entwined Realities has none: its passives near a
// keystone stand alone by that rule and cost their points (24 Dec 2026: 11 Oracle guides had up to 53 notables for nothing)
// gone: what the guide takes that is no longer on the tree
// (24 Dec 2026: the ones 1.0 took off the tree count too; without them "One with the Storm" stood alone and was free in 14 guides)
function isolatedNotables(picks, nodes, neighbours, root, known = [], reached = null, gone = []) {
  if (reached && picks.some(([i]) => ENTWINED.test(((nodes.get(i) || {}).stats || []).join(' ')))) return [];
  const taken = new Set(picks.map(([i]) => i)); taken.add(root);
  const was = new Set([...taken, ...gone]);
  const kn = new Set(known);
  return picks.map(([i]) => i).filter((i) => !kn.has(i) && nodes.get(i).kind === 'notable' && !nodes.get(i).asc && !(reached && reached(i))
    && ![...(neighbours.get(i) || [])].some((x) => taken.has(x)) && !(OLD.get(i) || []).some((x) => was.has(x)));
}

// a rolled range of the calculator's ("{range:0.5}(74-89)% increased") as the number it rolled; its rule and the twins: web/tree/engine/rolls.py
const FINE = /\bLeech|% to Critical Hit Chance/;         // (these two are kept to two decimals)
const SPAN = /([+-]?)\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)/g, ROLL = /\{range:([\d.,]+)\}/, OPPOSITE = { increased: 'reduced', reduced: 'increased', more: 'less', less: 'more' };
function rolled(line, middle = false) {
  const t = ROLL.exec(line);
  if (!t && (!middle || line.startsWith('Grants Skill:') || line.search(SPAN) < 0)) return line;
  const rolls = t ? t[1].split(',').filter(Boolean).map(Number) : [0.5], places = (x) => (x.split('.')[1] || '').length;
  let n = 0;
  return line.replace(ROLL, '').replace(SPAN, (m, sign, lo, hi) => {
    const i = n++, r = rolls.length === 1 ? rolls[0] : i < rolls.length ? rolls[i] : 0.5, p = FINE.test(line) ? 100 : 10 ** Math.max(places(lo), places(hi)), x = (+lo + r * (+hi - +lo)) * p;
    const v = Math.sign(x) * Math.floor(Math.abs(x) + 0.5) / p * (sign === '-' ? -1 : 1);
    return v === 0 ? '0' : (sign === '+' && v > 0 ? '+' : '') + v;
  }).replace(/(?<!\d)-(\d+(?:\.\d+)?%) (increased|reduced|more|less)\b/g, (m, a, w) => `${a} ${OPPOSITE[w]}`);
}

module.exports = { rolled, setOf, smallRadius, startWord, jewelReach, unsaidRing, unsaidKeystone, fromNothingKeystone, pickedByNumber, choiceParents, variantPicks, choiceIds, chosenNodes, startsNamed, startsTaken, connected, loose, jewelZones, ascPathOrder, keystoneAreas, inZone, looseWithZones, isolatedNotables, oldRoad, setOldTrees, mainIds, thirdSet };

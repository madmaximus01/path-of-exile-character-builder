
// file: passives as the order they are taken in, skills by step, gear by set, all in the game's own ids).
'use strict';
const fs = require('fs');
const path = require('path');
const J = require('./json_ordered');
const rules = require('./tree_rules');
const questPicks = require('./quest_picks');
const { StatDescriptions, cleanMarkup } = require('./statdesc');
const { readJson, readText, sortBy, sortedText } = require('./util');

const ATTR = ['Strength', 'Dexterity', 'Intelligence'];
const SLOT = { Weapon: 'mainHand (Weapon Set I)', Offhand: 'offHand (Weapon Set I)', Weapon2: 'mainHand (Weapon Set II)', Offhand2: 'offHand (Weapon Set II)', Weapon3: 'mainHand (Weapon Set III)', Offhand3: 'offHand (Weapon Set III)',
  Helm: 'helmet', BodyArmour: 'body', Gloves: 'gloves', Boots: 'boots', Amulet: 'amulet', Ring: 'leftRing', Ring2: 'rightRing', Ring3: 'extraRing', Belt: 'belt',
  Flask1: 'flask 1', Flask2: 'flask 2', Charm1: 'charm 1', Charm2: 'charm 2', Charm3: 'charm 3' };
// the calculator's names of the slots whose name here is another, for a jewel in the item's own socket
const OWN_SOCKET = { BodyArmour: 'body armour', Ring: 'ring 1', Ring2: 'ring 2', Ring3: 'ring 3', Weapon: 'weapon 1', Offhand: 'weapon 2', Weapon2: 'weapon 1 swap', Offhand2: 'weapon 2 swap' };
// an item's modifiers in the planner's file, and the words the game puts before a Time-Lost jewel's two kinds of line (26 Dec 2026: the
// small passives' were not read, and the notables' stood as if they were the character's own)
const PARTS = [['implicit', ''], ['explicit', ''], ['crafted', ''], ['fractured', ''], ['smallPassives', 'Small Passive Skills in Radius also grant '],
  ['notablePassives', 'Notable Passive Skills in Radius also grant ']];
// the level each gem level needs (levelRequirement of the calculator's skills, the same for all the skills an amulet gives)
const GEM_NEEDS = [0, 3, 6, 10, 14, 18, 22, 26, 31, 36, 41, 46, 52, 58, 64, 66, 72, 78, 84, 90];
const LEVEL_CAP = [21, 36, 65, 85, 100, 100];
const GRANT = /granted_passive_hash|grants_notable_hash/;
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
// Python's truth of a value: an empty dict or list is false
const truthy = (x) => !!x && (typeof x !== 'object' || (Array.isArray(x) ? x.length > 0 : J.keys(x).length > 0));
const isInt = (v) => Number.isInteger(v) || typeof v === 'boolean';
// an item's enchant lines that are only in the planner's item text, its stats giving none (2026-12-06: an instilled
// "Allocates [p:11184|Zarokh's Gift]" on a helmet, Kite Runner on a body armour, Pocket Sand on a helmet)
const importEnchant = (it) => (truthy((it.stats || {}).enchant) ? [] : (((it.importText || {}).enchant) || []).filter((x) => typeof x === 'string'));
const IMPORT_GRANT = /^Allocates \[p:(\d+)\|/;
const itemGrants = (it) => J.entries(((it.stats || {}).enchant) || {}).filter(([k, v]) => GRANT.test(k) && isInt(v)).map(([, v]) => +v)
  .concat(importEnchant(it).map((x) => IMPORT_GRANT.exec(x)).filter(Boolean).map((m) => parseInt(m[1], 10)));

class Game {
  constructor(ctx) {
    const T = path.join(ctx.data, 'raw', 'tables', 'English');
    const load = (n) => readJson(path.join(T, `${n}.json`));
    this.base = new Map(load('BaseItemTypes').map((b) => [b.Id, b.Name]));
    // names that stand for several bases with other numbers (tools/base_lines.py)
    this.doubled = new Set(readJson(path.join(ctx.site, 'engine', 'base_lines.json')).twice || []);
    const words = load('Words'), ivi = load('ItemVisualIdentity');
    this.unique = new Map();
    for (const u of load('UniqueStashLayout')) {
      if (u.WordsKey !== null && u.WordsKey !== undefined && u.ItemVisualIdentityKey !== null && u.ItemVisualIdentityKey !== undefined) this.unique.set(ivi[u.ItemVisualIdentityKey].Id, words[u.WordsKey].Text);
    }
    this.nodeNames = new Map(); this.learned = new Map(); this.onBase = new Map();
    try { for (const u of readJson(path.join(ctx.data, 'uniques.json'))) { const k = u.base ?? null; if (!this.onBase.has(k)) this.onBase.set(k, []); this.onBase.get(k).push(u.name); } } catch { /* none */ }
    this.gems = new Map(readJson(path.join(ctx.site, 'data', 'gems.json')).gems.map((g) => [g.id, g.name]));
    try { this.sd = new StatDescriptions(path.join(ctx.data, 'raw', 'files', 'data', 'statdescriptions'), ['stat_descriptions.csd']); } catch { this.sd = null; }
  }
  lines(stats) {
    if (!this.sd || !stats || !J.keys(stats).length) return [];
    const { own, rest } = rules.pickedByNumber(J.entries(stats).filter(([, v]) => typeof v === 'number' || typeof v === 'boolean').map(([k, v]) => [k, +v]));
    return this.sd.describe(rest)[0].map(cleanMarkup).concat(own);
  }
  // "Grants Skill: Level 18 Eternal Rage" for the planner's granted_skill, or null
  grantedSkill(it) {
    const last = (x) => String(x || '').split('/').pop(), k = last(it.granted_skill), hit = k ? [...this.gems].find(([i]) => last(i) === k) : null;
    return hit ? `Grants Skill: Level ${GEM_NEEDS.filter((need) => need <= Math.max(1, it.ilvl || 100)).length} ${hit[1]}` : null;
  }
  item(it, slot) {
    const st = it.stats || {};
    let name = null;
    if (it.rarity === 'unique') {
      const baseName = this.base.get(it.base);
      const only = this.onBase.get(baseName ?? null) || this.onBase.get(String(baseName || '').replace(/^Runemastered /, '')) || [];
      name = this.unique.get(it.unique || '') || it.name || this.learned.get(it.unique || '') || (only.length === 1 ? only[0] : null)
        || `${baseName || String(it.base || '').split('/').pop()} (a unique the guide does not name)`;
      if (name === 'Brynabas') name = 'Byrnabas';      // misspelt in the game's own files until 0.3.0 (31 Dec 2026)
    }
    const mods = [];
    const ench = st.enchant || {};
    for (const [k, v] of J.entries(ench)) if (GRANT.test(k)) mods.push(`Allocates ${this.nodeNames.has(v) ? this.nodeNames.get(v) : v}`);
    mods.push(...this.lines(Object.fromEntries(J.entries(ench).filter(([k]) => !GRANT.test(k)))));
    // "[p:11184|Zarokh's Gift]" -> "Zarokh's Gift" (the planner's links to a passive)
    mods.push(...importEnchant(it).map((x) => x.replace(/\[(?:[^\]|]*\|)?([^\]]*)\]/g, '$1')));
    // the skill an amulet gives (Lament, Portent and Absent Amulet), which the planner keeps beside its modifiers, at the highest level its
    // item level allows (26 Dec 2026: 15 steps had none and paid the Spirit it saves)
    const gs = this.grantedSkill(it);
    if (gs) mods.push(gs);
    // A line can stand twice, by two modifiers (a ring's own +10% and a rolled +10%; 26 Dec 2026: the second was lost). Not one the
    // planner's import wrote ("__missing_explicit__919__", an item's own line a second time)
    const copied = new Set(J.values(it.mods || {}).flatMap((ms) => J.entries(ms || {}).filter(([k, s]) => k.startsWith('__missing') && isObj(s)).flatMap(([, s]) => this.lines(s))));
    for (const [part, pre] of PARTS) mods.push(...this.lines(st[part]).map((x) => pre + x).filter((m) => !mods.includes(m) || !copied.has(m)));
    const runes = (it.sockets || []).filter(Boolean).map((s) => (this.base.has(s) ? this.base.get(s) : s.split('/').pop()));
    const out = { slot, name: name || (this.base.has(it.base) ? this.base.get(it.base) : String(it.base || '').split('/').pop()),
      unique: it.rarity === 'unique', rarity: it.rarity ?? null, mods };
    if (name) out.base = this.base.has(it.base) ? this.base.get(it.base) : null;
    // which of the bases of that name: the game's own id, which the calculator reads (28 Dec 2026: an Ornate Buckler of 148 Evasion counted
    // as the one of 124). Not one 1.0 retired ("Cruel"): nobody finds it any more
    if (this.doubled.has(this.base.get(it.base)) && !it.base.includes('Cruel')) out.stats = { 'Base Type Id': it.base };
    if (runes.length) out.runes = runes;
    if (it.ilvl) out.ilvl = it.ilvl;
    if (it.quality) out.quality = it.quality;
    const mx = [];
    for (const [part, ms] of J.entries(it.mods || {})) for (const [mid, stats] of J.entries(ms || {})) if (isObj(stats)) mx.push({ id: mid, part, t: this.lines(stats) });
    if (mx.length) out.mx = mx;
    return out;
  }
}

const NAME_LEVEL = [[/\b(?:level|lvl)\s*(\d+)/i, null], [/\bact\s*1\b/i, 15], [/\bact\s*2\b/i, 30], [/\bact\s*3\b/i, 40], [/\bact\s*4\b/i, 50],
  [/\bact\s*5\b/i, 58], [/\bearly campaign\b/i, 1], [/\b(?:late|end of) campaign\b/i, 60], [/\bcampaign\b/i, 1],
  [/\b(?:late|red) map/i, 80], [/\bmap/i, 66], [/\baspirational|min.?max/i, 95], [/\bendgame\b/i, 90]];
function nameLevel(name) {
  for (const [re, level] of NAME_LEVEL) { const m = re.exec(name || ''); if (m) return level !== null ? level : Math.max(1, parseInt(m[1], 10)); }
  return null;
}
function treeMarks(name) { const m = /\{([\d,\s]+)\}\s*$/.exec(name || ''); return new Set(m ? m[1].split(',').filter((x) => x.trim()).map((x) => parseInt(x, 10)) : []); }
const plain = (name) => (name || '').replace(/\s*\{[\d,\s]+\}\s*$/, '').trim() || 'unnamed';

// the level a skill or gear set starts at, by its own word (its minimum level, or a level or an act in its name), or null
function setStart(LV, x) {
  const n = plain(x.name), r = LV.rangeIn(n), a = LV.actsIn(n), one = /\b(?:level|lvl)\s*(\d+)/i.exec(n);
  return (x.buildMetadata || {}).minLevel || (r && r.from) || (a && LV.ACTS[a[0] - 1].from) || (one && parseInt(one[1], 10)) || null;
}
// each set's levels, in the planner's order: from its start to the next one's
function setSpans(LV, sets) {
  let last = 1;
  const from = sets.map((x) => (last = Math.max(last, setStart(LV, x) || nameLevel(x.name) || last)));
  return sets.map((x, k) => { const next = from.slice(k + 1).find((n) => n > from[k]); return [from[k], next ? next - 1 : 100]; });
}


// say which one it is; a word after a "no" is its opposite: "Endgame (non Demon)" -> endgame, !demon
const SAYS_NOTHING = new Set(['an', 'and', 'the', 'of', 'on', 'to', 'in', 'with', 'for', 'or', 'set', 'setup', 'tree', 'step', 'variant', 'default', 'gear', 'skills',
  'build', 'version', 'respec', 'swap', 'level', 'lvl', 'lv']);
const SAME_WORD = [[/end\s*game/g, 'endgame'], [/min[^a-z0-9_]*max(?:ed)?/g, 'minmax'], [/chaos inn?oc[a-z0-9_]*/g, 'ci'], [/energy shield/g, 'es']];
function nameWords(name) {
  let t = String(name || '').toLowerCase(), no = false;
  const out = new Set();
  for (const [a, b] of SAME_WORD) t = t.replace(a, b);
  for (const w of t.match(/[a-z]+/g) || []) {
    if (['no', 'non', 'not', 'without', 'pre'].includes(w)) no = true;
    else if (w.length > 1 && !SAYS_NOTHING.has(w)) { out.add((no ? '!' : '') + w); no = false; }
  }
  return out;
}
// how many words two names have in common; -1 when one says no to a word of the other
const shared = (a, b) => ([...a].some((x) => b.has('!' + x)) || [...b].some((x) => a.has('!' + x)) ? -1 : [...a].filter((x) => b.has(x)).length);
function byWords(sets, name, at = null) {
  const me = nameWords(name), words = sets.map((x) => nameWords(x.name)), n = words.map((w) => shared(me, w)), top = Math.max(0, ...n);
  if (top < 1) return null;
  let best = sets.map((x, k) => k).filter((k) => n[k] === top);
  const more = best.map((k) => [...words[k]].filter((x) => !me.has(x)).length), least = Math.min(...more);
  best = best.filter((k, i) => more[i] === least);
  const alike = new Set(best.map((k) => [...words[k]].filter((x) => me.has(x)).sort().join(' '))).size === 1;
  return sets[alike && best.includes(at) ? at : best[best.length - 1]];
}

function replay(history) {
  const order = new Map();
  const node = (x) => (Number.isInteger(x) ? [x, 0] : isObj(x) ? [x.id ?? null, x.set || 0] : [null, 0]);
  for (const h of history) {
    if (isObj(h) && ('remove' in h || 'add' in h)) {
      for (const x of h.remove || []) order.delete(node(x)[0]);
      for (const x of h.add || []) { const [i, mode] = node(x); if (i !== null) order.set(i, mode); }
    } else { const [i, mode] = node(h); if (i !== null) order.set(i, mode); }
  }
  return [...order];
}

function builds(ctx, T, ladder, tiers, points, only) {
  const { tree, nodes, neighbours, classRoot, ascStart } = T;
  const LV = require(path.join(ctx.site, 'step_levels.js'));
  const files = sortedText(fs.readdirSync(ctx.guides).filter((f) => /^_maxroll_profile_.*\.json$/.test(f))).map((f) => f.slice(0, -5));
  if (!files.length) return [];
  const game = new Game(ctx);
  game.nodeNames = new Map([...nodes].map(([i, n]) => [i, n.name]));
  const clsById = new Map(tree.classes.map((c) => [c.id, c]));
  const docs = new Map();
  for (const f of files) {
    const d = J.loads(readText(path.join(ctx.guides, `${f}.json`)));
    docs.set(f, d);
    for (const it of J.values(((d.data || {}).items) || {})) if (it.rarity === 'unique' && it.unique && it.name && !game.learned.has(it.unique)) game.learned.set(it.unique, it.name);
  }
  const out = [];
  for (const f of files) {
    if (only && !only.has(f)) continue;
    const doc = docs.get(f);
    if (!('data' in doc) || !('slug' in doc)) continue;
    const data = doc.data, problems = [];
    if (!(data.profiles && data.profiles.length) && data.planner) data.profiles = [data.planner];
    if (!(data.profiles && data.profiles.length)) continue;
    const profiles = data.profiles;
    const kinds = new Map();
    for (const p of profiles) if (p.ascendancy && !p.hidden) { const k = JSON.stringify([p.class ?? null, p.ascendancy ?? null]); kinds.set(k, (kinds.get(k) || 0) + 1); }
    let main;
    if (kinds.size) { let bestK = null, bestN = -1; for (const [k, n] of kinds) if (n > bestN) { bestK = k; bestN = n; } main = JSON.parse(bestK); }
    else main = [profiles[0].class ?? null, profiles[0].ascendancy ?? null];

    // levels as a Spirit Walker, Dec 2026)
    {
      const ascName = new Map(tree.classes.flatMap((c) => c.ascendancies.flatMap((a) => [[a.id, a.name], ...(a.base ? [[a.base, a.name]] : [])])));
      const own = `${doc.name || ''} ${doc.title || ''}`.toLowerCase();
      const said = [...kinds.keys()].map((k) => JSON.parse(k)).filter((k) => own.includes((ascName.get(k[1]) || '\0').toLowerCase()));
      if (said.length === 1) main = said[0];
    }
    const pr = profiles.find((p) => (p.class ?? null) === main[0] && (p.ascendancy ?? null) === main[1]);
    const kept = [];
    profiles.forEach((p, pi) => {
      if (p.hidden && profiles.some((q) => !q.hidden)) return;
      if ((p.class ?? null) === main[0] && (!p.ascendancy || p.ascendancy === main[1])) kept.push(pi);
      else problems.push(`the guide's character "${p.name ?? 'None'}" is left out: it is another class or ascendancy (${((tree.classes.flatMap((c) => c.ascendancies).find((a) => p.ascendancy && a.id === p.ascendancy)) || {}).name || (clsById.get(p.class) || {}).name || 'not told'})`);
    });
    const cls = clsById.get(pr.class);
    const asc = ((cls || {}).ascendancies || []).find((a) => a.id === pr.ascendancy) || null;
    if (!cls) continue;
    const ascId = (asc || {}).base || (asc || {}).id || null;
    const items = data.items || {};
    const itemAt = (idx) => (Object.prototype.hasOwnProperty.call(items, String(idx)) ? items[String(idx)] : undefined);

    // (the tab with the tree's own name comes first: 42 steps of 24 guides showed a later step's gems or gear; 25 Dec 2026)
    const tabName = (x) => String(x || '').replace(/\{[^}]*\}/g, '').toLowerCase().replace(/[^\p{L}\p{N}+]+/gu, '');
    const choose = (sets, cap, vi, nVar, active, treeName = '', span = null, trees = []) => {
      if (!sets || !sets.length) return null;
      const same = tabName(treeName) ? sets.filter((x) => tabName(x.name) === tabName(treeName)) : [];
      if (same.length) return same[same.length - 1];
      const marked = sets.filter((x) => vi !== null && vi !== undefined && treeMarks(x.name).has(vi));
      let sets_ = marked.length ? marked : sets;
      const minOf = (x) => (x.buildMetadata || {}).minLevel || 0;
      if (!marked.length && vi !== null && vi !== undefined && vi < trees.length - 1) {
        // an endgame tree with others after it: the set with its words, never one that is another tree's by its words
        const got = byWords(sets, treeName, vi);
        if (got) return got;
        const me = nameWords(treeName), others = trees.filter((v, k) => k !== vi).map((v) => nameWords(v.name));
        const left = sets.filter((x) => { const w = nameWords(x.name); return Math.max(...others.map((o) => shared(o, w))) <= Math.max(0, shared(me, w)); });
        if (left.length) sets_ = left;
        if (sets_.length === 1) return sets_[0];
        // its sets start before the next tree does; with no level of its own, by what its name says
        const low = minOf(trees[vi]), then = minOf(trees[vi + 1]), most = Math.min(cap, then > low ? then - 1 : nameLevel(treeName) || cap);
        if (sets_.some((x) => (minOf(x) || nameLevel(x.name) || 101) <= most)) cap = most;
      }
      const levels = []; let last = 1, known = false;
      for (const x of sets_) { const lv = (x.buildMetadata || {}).minLevel || nameLevel(x.name); known = known || !!lv; last = lv || last; levels.push(last); }
      if (known && span && span.how !== 'band') {
        // a step whose own name gives its levels: the set most of them fall in ("Lvl 29 - 43" had the Act 2 set, 25 Dec 2026)
        // (a tree for more than one of them, "1 - 54 Campaign": it is shown finished, so with the last; 26 Dec 2026)
        const spans = setSpans(LV, sets_), whole = sets_.filter((x, k) => spans[k][0] >= span.from && spans[k][1] <= span.to);
        if (whole.length > 1) return whole[whole.length - 1];
        const cover = spans.map(([a, b]) => Math.min(b, span.to) - Math.max(a, span.from) + 1), most = Math.max(...cover);
        if (most > 0) return sets_[cover.lastIndexOf(most)];
      }
      if (known) {
        const ok = sortBy(sets_.map((x, k) => [x, levels[k]]), (p) => p[1]).filter(([, lv]) => lv <= cap).map(([x]) => x);
        return ok.length ? ok[ok.length - 1] : sets_[0];
      }
      if (marked.length) return marked[marked.length - 1];
      const got = vi !== null && vi !== undefined ? byWords(sets, treeName) : null;
      if (got) return got;
      if (vi !== null && vi !== undefined && sets.length === nVar) return sets[vi];
      return Number.isInteger(active) && active >= 0 && active < sets.length ? sets[active] : sets[sets.length - 1];
    };
    const root = classRoot[cls.name];
    const SINISTER = new Set([...nodes.values()].filter((n) => n.kind === 'jewel'
      && (n.name.includes('Sinister') || (n.stats || []).some((s) => s.includes('Sinister Jewel Socket')))).map((n) => n.id));
    const profileGrants = (p) => {
      const o = new Set();
      const groups = p.equipment.variants.map((g) => g.items || {}).concat(p.passives.variants.map((v) => v.jewels || {}));
      for (const g of groups) for (const idx of J.values(g)) { const it = itemAt(idx); if (it !== undefined) for (const x of itemGrants(it)) o.add(x); }
      return o;
    };
    const notableId = new Map([...nodes].filter(([, n]) => n.kind === 'notable' && !n.asc).map(([i, n]) => [n.name.toLowerCase(), i]));
    const stage = (title, picks, variant, note = '', cand = new Set()) => {
      // a 1.0 "pick one effect" option the planner lists: kept as the pick, its parent passive taken if left out
      // and the planner's own way to say it: attributes {"42416": 1}, the passive -> its option, counted from 0 in the game's
      // order (25 Dec 2026: 36 steps lost theirs, Point Blank alone 20% of a Deadeye's damage)
      const vp = rules.variantPicks(picks.map(([i]) => i), nodes);
      for (const [k, v] of J.entries((variant || {}).attributes || {})) {
        const opts = (nodes.get(parseInt(k, 10)) || {}).variants || [];
        if (picks.some(([i]) => i === parseInt(k, 10)) && Number.isInteger(v) && v >= 0 && v < opts.length && !(k in vp.choices)) vp.choices[k] = opts[v].id;
      }
      const vch = Object.fromEntries(Object.entries(vp.choices).filter(([p]) => [undefined, null, ascId].includes(nodes.get(+p).asc)));
      { const had = new Set(picks.map(([i]) => i)); picks = picks.concat(Object.keys(vch).map(Number).filter((p) => !had.has(p)).map((p) => [p, 0])); }
      const unknown = picks.filter(([i]) => !nodes.has(i) && !vp.options.has(i)).map(([i]) => i);
      if (unknown.length) problems.push(`stage "${title}": ${unknown.length} node ids are not on the ${(tree.meta || {}).patch || 'current'} tree: [${unknown.slice(0, 8).join(', ')}]`);
      picks = picks.filter(([i]) => nodes.has(i) && !['ascstart', 'start'].includes(nodes.get(i).kind));
      // Lessons in War's four empty places, which only stand there until a Warband is picked (27 Dec 2026)
      const blank = picks.filter(([i]) => /BlankNotable/.test(nodes.get(i).sid || '')).map(([i]) => i);
      if (blank.length) {
        problems.push(`stage "${title}": ${blank.map((i) => nodes.get(i).name).join(', ')} left out: an empty place on the tree that shows only until a Warband is picked, and the guide does not say which passive it means`);
        picks = picks.filter(([i]) => !blank.includes(i));
      }
      picks = rules.choiceParents(picks, nodes, neighbours);
      const granted = picks.filter(([i]) => cand.has(i) && !nodes.get(i).asc).map(([i]) => i);
      const keep = new Set(picks.map(([i]) => i));
      const jewels = [];
      for (const [k, idx] of J.entries(variant.jewels || {})) {
        const it = itemAt(idx);
        // a socket the tree takes, or a Sinister one (Voices' and Zarokh's Gift's: not passives on the tree)
        if (it && (keep.has(parseInt(k, 10)) || SINISTER.has(parseInt(k, 10)))) {
          const j = game.item(it, 'jewel');
          jewels.push({ node: parseInt(k, 10), jewel: j.name, unique: j.unique, name: j.name + (j.unique ? ' (unique)' : ''), mods: j.mods });
        }
      }
      // and one a jewel of this very tree names that the planner does not list (a Megalomaniac's three): the engine counted it and
      // the tree did not show it (24 Dec 2026)
      for (const j of jewels) for (const m of keep.has(j.node) ? j.mods : []) {
        const i = m.startsWith('Allocates ') ? notableId.get(m.slice(10).trim().toLowerCase()) : undefined;
        if (i !== undefined && !keep.has(i)) { picks.push([i, 0]); keep.add(i); granted.push(i); }
      }
      granted.push(...rules.isolatedNotables(picks, nodes, neighbours, root, granted, rules.jewelReach(rules.jewelZones(jewels, [], nodes, tree), nodes), unknown));
      const gset = new Set(granted);
      const attrs = J.entries(variant.attributes || {}).filter(([k, v]) => keep.has(parseInt(k, 10)) && Number.isInteger(v) && v >= 0 && v < 3).map(([k, v]) => [parseInt(k, 10), ATTR[v]]);
      const starts = rules.startsNamed(jewels.flatMap((j) => j.mods), classRoot);
      const text = picks.filter(([i]) => nodes.get(i).asc).flatMap(([i]) => nodes.get(i).stats || []);
      const roots = new Set([root, ascStart.get(ascId), ...starts.concat(rules.startsNamed(text, classRoot)).map((c) => classRoot[c])]);
      const zones = rules.jewelZones(jewels, rules.loose(picks, nodes, neighbours, roots, gset)[0], nodes, tree);
      return {
        zones, id: title.toLowerCase().replace(/[^\p{L}\p{N}_]+/gu, '-'), title, note,
        counts: { main: picks.filter(([i, m]) => m === 0 && !nodes.get(i).asc && !gset.has(i)).length, set1: picks.filter(([i, m]) => m === 1 && !nodes.get(i).asc).length,
          set2: picks.filter(([i, m]) => m === 2 && !nodes.get(i).asc).length, ...rules.thirdSet(picks, nodes), ascendancy: picks.filter(([i]) => nodes.get(i).asc).length, granted: gset.size },
        alloc: picks.map(([i, m]) => [i, m]), attr: attrs, ...((() => { const inn = new Set(picks.map(([i]) => i)); const c = Object.fromEntries(Object.entries(vch).filter(([k]) => inn.has(+k))); return Object.keys(vch).length ? { choices: c } : {}; })()), granted, grantedNames: granted.map((i) => nodes.get(i).name), anoint: [],
        notables: picks.filter(([i]) => ['notable', 'keystone'].includes(nodes.get(i).kind) && !nodes.get(i).asc && !gset.has(i)).map(([i]) => nodes.get(i).name),
        ascendancyOrder: picks.filter(([i]) => nodes.get(i).asc && nodes.get(i).kind === 'notable').map(([i]) => nodes.get(i).name),
        jewels, gems: [], gear: [], starts,
      };
    };
    const looseOf = (st) => {
      const picks_ = st.alloc.map(([i, m]) => [i, m]);
      const text = picks_.filter(([i]) => nodes.get(i).asc).flatMap(([i]) => nodes.get(i).stats || []);
      const opened = (st.starts || []).concat(rules.startsNamed(text, classRoot));
      const roots = new Set([root, ascStart.get(ascId), ...opened.map((c) => classRoot[c])]);
      return rules.loose(picks_, nodes, neighbours, roots, new Set(st.granted));
    };
    let stages = []; const orders = [];
    const grants = new Map(kept.map((pi) => [pi, profileGrants(profiles[pi])]));
    for (const pi of kept) {
      const p = profiles[pi];
      const variants = p.passives.variants.map((v, vi) => [vi, v, replay(v.history || [])]).filter((x) => x[2].length);
      for (const [vi, v, picks] of variants) {
        const vname = (v.name || '').trim(), pname = (p.name || '').trim();
        let title;
        if (kept.length > 1) { title = pname || `Character ${pi + 1}`; if (variants.length > 1 && vname && vname.toLowerCase() !== pname.toLowerCase()) title += ': ' + vname; }
        else title = vname || `Tree ${stages.length + 1}`;
        const st = stage(title, picks, v, '', grants.get(pi));
        const [off, mainIds] = looseOf(st);
        // (a planner saved before 1.0, 10 Dec 2026, is kept: 1.0 moved passives, so most of a tree can be loose; so is a
        // later one whose tree still takes passives 1.0 took out, a link on its path among them)
        const currentTree = String(doc.date || '').slice(0, 10) >= '2026-12-10' && picks.every(([i]) => nodes.has(i));
        if (currentTree && mainIds.length && off.length > mainIds.length / 2) { problems.push(`the tree "${title}" is left out: its passives do not lead back to the ${cls.name} start (it was made for another class)`); continue; }
        st._pr = pi; st._vi = vi; st._nv = p.passives.variants.length;
        orders.push([v, picks, pi, vi]);
        stages.push(st);
      }
    }
    if (!stages.length) continue;
    const have = new Set(stages.map((s) => tiers.findIndex((t) => points(s) <= t[1])));
    const [v0, picks0, pi0] = orders[0];
    tiers.slice(0, 4).forEach(([, , want, wantAsc], i) => {
      if (have.has(i) || want >= points(stages[0])) return;
      const cut = [], used = [0, 0, 0]; let nAsc = 0;
      for (const [nodeId, mode] of picks0) {
        const n = nodes.get(nodeId);
        if (!n || ['ascstart', 'start'].includes(n.kind) || grants.get(pi0).has(nodeId)) continue;
        if (n.asc) { if (nAsc < wantAsc) { cut.push([nodeId, mode]); nAsc += 1; } }
        else if (used[0] + Math.max(used[1], used[2]) < want) { cut.push([nodeId, mode]); used[mode] += 1; }
      }
      const nPts = used[0] + Math.max(used[1], used[2]);
      if (nPts < want - 4) return;
      const s = stage(`first ${nPts} points, in the guide's own order`, cut, v0,
        `The guide has one tree ("${v0.name ?? 'None'}") covering this range. These are its first ${nPts} passive points in the order the guide takes them.`);
      s.derived = true; s._pr = pi0;
      if (!looseOf(s)[0].length && !s.granted.length) stages.push(s);
    });
    const quests = questPicks.fromPlanner(profiles, kept);
    stages = ladder(stages, nodes, neighbours, classRoot[cls.name], ascStart.get(ascId), { data: ctx.data, slug: `maxroll-${doc.slug}` });
    // a tree the guide starts at level 86 or later is a late one, its passives being few or not (26 Dec 2026)
    for (const s of stages) {
      const v = s._vi !== null && s._vi !== undefined ? profiles[s._pr].passives.variants[s._vi] : {};
      if (s.tier === tiers[3][0] && ((v.buildMetadata || {}).minLevel || 0) > 85) { s.tier = tiers[4][0]; s.title = s.title.replace(tiers[3][0], () => tiers[4][0]); }
    }
    stages = sortBy(stages, (s) => tiers.findIndex((t) => t[0] === s.tier));
    const tierOf = (s) => tiers.findIndex((t) => t[0] === s.tier);
    const spanOf = (s) => { const x = /^Level /.test(s.tier) ? LV.step(s.title) : null; return x && x.penalty !== null ? x : null; };      // a campaign step's levels
    const treeName = (s) => (s._vi !== null && s._vi !== undefined ? (profiles[s._pr].passives.variants[s._vi] || {}).name : '') || '';
    const treesOf = (s) => (s._vi !== null && s._vi !== undefined && tierOf(s) > 2 ? profiles[s._pr].passives.variants : []);      // an endgame step's (choose)
    const hasGems = (x) => (x.skills || []).some((grp) => (grp.gems || []).some((g) => g.id));
    const skillSet = (s) => {
      const p = profiles['_pr' in s ? s._pr : kept[0]];
      let step = choose(p.skills.steps, LEVEL_CAP[tierOf(s)], s._vi, s._nv || 0, p.skills.step, treeName(s), spanOf(s), treesOf(s));

      if (step && !hasGems(step)) {
        const steps = p.skills.steps, at = steps.indexOf(step);
        step = steps.slice(0, at + 1).reverse().find(hasGems) || steps.slice(at).find(hasGems) || step;
      }
      return step;
    };
    // The skill sets a guide has for the acts before the one its campaign step shows (25 Dec 2026: 37 guides with one "Campaign" tree
    // and four to nine sets for it; the page showed the last): a step for each, with the tree's first passives in the planner's own
    // order, as many as the set's last level gives. Only sets that say their level or act.
    const paid = (list) => { const u = [0, 0, 0, 0]; for (const [i, m] of list) if (nodes.has(i) && !nodes.get(i).asc) u[m] += 1; return u[0] + Math.max(u[1], u[2], u[3]); };
    const firstOf = (pi, v, picks, want, wantAsc, title) => {
      const free = grants.get(pi), all = picks.filter(([i]) => nodes.has(i) && !['ascstart', 'start'].includes(nodes.get(i).kind) && !free.has(i));
      const take = (joined) => {
        const cut = [], seen = new Set([root, ascStart.get(ascId)]), used = [0, 0, 0, 0]; let nAsc = 0;
        for (let k = 0, rest = all; k < rest.length;) {
          const [i, mode] = rest[k], n = nodes.get(i);
          // (one only an ascendancy passive opens, before that is taken: the Oracle's Hidden Forms)
          if ((n.unlockedBy || []).length && !n.unlockedBy.some((x) => seen.has(x))) { k += 1; continue; }
          if (joined && ![...(neighbours.get(i) || [])].some((x) => seen.has(x))) { k += 1; continue; }
          rest = rest.filter((x, at) => at !== k); k = joined ? 0 : k;
          if (n.asc) { if (nAsc >= wantAsc) continue; nAsc += 1; } else {
            const u = used.slice(); u[mode] += 1;
            if (u[0] + Math.max(u[1], u[2], u[3]) > want) continue;
            used[mode] += 1;
          }
          cut.push([i, mode]); seen.add(i);
        }
        return cut;
      };
      const st = stage(title, take(false), v, '', free);
      if (!looseOf(st)[0].length) return st;
      // an order that is not the one the passives were taken in (a tree gone over again): the first that join up
      const again = take(true);
      return paid(again) >= Math.min(want, paid(all)) - 2 ? stage(title, again, v, '', free) : st;
    };
    for (const pi of kept) {
      // (a character with no campaign step: its one finished tree is under the endgame, its sets start at level 1; 26 Dec 2026)
      const p = profiles[pi], every = stages.filter((s) => s._pr === pi && s._vi !== undefined).sort((x, y) => x._vi - y._vi);
      const mine = every.some(spanOf) ? every.filter(spanOf) : every;
      const sets = (p.skills.steps || []).filter(hasGems);
      if (!mine.length || sets.length < 2) continue;
      const spans = setSpans(LV, sets), first = Math.min(...mine.map((s) => sets.indexOf(skillSet(s))));
      const more = [];
      for (let k = 0; k < first; k++) {
        const name = plain(sets[k].name), r = LV.rangeIn(name), a = LV.actsIn(name);
        if (!setStart(LV, sets[k]) || spans[k][0] >= 65 || LV.AFTER.test(name)) continue;
        let from = spans[k][0], to = r && r.to !== Infinity ? Math.max(r.to, from) : Math.min(a && !a[2] ? Math.max(LV.ACTS[a[1] - 1].to, from) : 64, spans[k][1]);
        const one = /\b(?:level|lvl)\s*(\d+)/i.exec(name); if (!r && one) to = Math.max(to, parseInt(one[1], 10));      // ("Level 3", that starts at 1)
        if (to < 2) continue;      // (no passive to take yet)
        const full = kept.length > 1 && (p.name || '').trim() ? `${p.name.trim()}: ${name}` : name;
        const t = to <= 21 ? 0 : to <= 36 ? 1 : 2, tier = tiers[t][0];
        let title = `${tier} (${full})`; const says = LV.step(title);
        if (says.how === 'band' || Math.abs(says.from - from) > 2 || Math.abs(says.to - to) > 2) title = `${tier} (${full} (Level ${from < to ? from : from - 1}-${to}))`;
        else { from = says.from; to = says.to; }
        const want = LV.pointsAt(to), src = mine.map((s) => orders.find((o) => o[2] === pi && o[3] === s._vi));
        const [v, picks] = src.find((o) => paid(o[1]) >= want) || src.reduce((x, y) => (paid(y[1]) > paid(x[1]) ? y : x));
        const s = firstOf(pi, v, picks, want, LV.trialPoints(to), title), n = points(s);
        s.tier = tier; s.guideTitle = full; s._pr = pi; s._set = sets[k]; s._to = to;
        s.note = `The guide has one tree ("${plain(v.name)}") for several of its skill sets. ` + `${n === 1 ? 'This is its first passive' : `These are its first ${n} passives`}, in the order the guide takes them: what a level ${to} character has points for.`;
        more.push(s);
      }
      for (const s of more) {
        const t = tierOf(s);
        let at = stages.findIndex((x) => tierOf(x) > t || (tierOf(x) === t && (x._to || (spanOf(x) || {}).to || 65) > s._to));
        if (at < 0) at = stages.length;
        const before = stages.reduce((n, x, k) => (x._pr < pi && tierOf(x) <= t ? k + 1 : n), 0);      // (not among an earlier character's steps)
        stages.splice(Math.max(at, before), 0, s);
      }
    }
    for (const s of stages) {
      const cap = s._to || LEVEL_CAP[tierOf(s)], span = spanOf(s);
      const sPr = '_pr' in s ? s._pr : kept[0], p = profiles[sPr];
      const vi = '_vi' in s ? s._vi : null, nVar = '_nv' in s ? s._nv : 0;
      const own = s._set ? s._set.name : treeName(s);
      let step = s._set || skillSet(s);
      const trees = treesOf(s);
      let gs = choose(p.equipment.variants, cap, vi, nVar, p.equipment.active, own, span, trees);
      for (const k of ['_pr', '_vi', '_nv', '_set', '_to']) delete s[k];
      // a leveling tree beside nothing but endgame skills and gear: neither is shown for it (25 Dec 2026: a Titan's "Level 1-22" had
      // the finished build's sixteen items)
      const late = (sets) => sets.length > 0 && sets.every((x) => ((x.buildMetadata || {}).minLevel || setStart(LV, x) || nameLevel(x.name) || nameLevel(p.name) || 0) >= 65);
      const alone = (sets, got) => span && !!got && tabName(own) !== tabName(got.name) && late(sets);
      const noSkills = alone(p.skills.steps, step), noGear = alone(p.equipment.variants, gs);
      if (noSkills) step = null;
      if (noGear) gs = null;
      if (noSkills || noGear) s.note = `${s.note ? s.note + ' ' : ''}The guide shows only its endgame ${noSkills && noGear ? 'skills and gear' : noSkills ? 'skills' : 'gear'}, so this step has ${noSkills && noGear ? 'neither' : 'none'}.`;
      // where the last set is shown and another has more of the tree's words, the guide does not say which it means (26 Dec 2026)
      for (const [kind, list, got] of trees.length ? [['skill', p.skills.steps, step], ['gear', p.equipment.variants, gs]] : []) {
        const near = byWords(list || [], own, vi), me = nameWords(own);
        if (!got || !near || shared(me, nameWords(near.name)) <= Math.max(0, shared(me, nameWords(got.name)))) continue;
        s.note = `${s.note ? s.note + ' ' : ''}The guide does not say which of its ${kind} sets goes with this tree. Shown is its last, "${plain(got.name)}"; by its name it could be "${plain(near.name)}".`;
      }
      // a list of pieces to swap in ("Chase/Optional"), with neither weapon nor body armour, over the set before it (25 Dec 2026: a
      // Tactician's last step had no crossbow and did no damage)
      const sets = p.equipment.variants, whole = (g) => (g.items || {}).Weapon !== undefined && g.items.BodyArmour !== undefined;
      // or with one of the two and under half that set's pieces ("Min-Max alt 2": a body armour, flasks and charms, 26 Dec 2026)
      if (truthy(gs) && truthy(gs.items) && !whole(gs)) {
        const under = sets.slice(0, Math.max(0, sets.indexOf(gs))).reverse().find(whole);
        if (under && ((gs.items.Weapon === undefined && gs.items.BodyArmour === undefined) || 2 * J.keys(gs.items).length < J.keys(under.items).length)) gs = { ...gs, items: { ...under.items, ...gs.items } };
      }
      if (truthy(step)) {
        s.gems = [];
        const name = (x) => game.gems.get(x.id) || game.base.get(x.id) || x.id.split('/').pop();
        for (const grp of step.skills || []) {
          const g = (grp.gems || []).filter((x) => x.id);
          if (!g.length) continue;
          // quality: the gem's own; weaponSet: the one set it is used in (26 Dec 2026: neither was read)
          s.gems.push({ skill: name(g[0]), supports: g.slice(1).map(name), level: g[0].level || 1, ...(g[0].quality ? { quality: Math.min(23, g[0].quality) } : {}),
            ...([1, 2, 3].includes(grp.weaponSet) ? { weaponSet: `set${grp.weaponSet}` } : {}), ...(g[0].minion ? { minion: g[0].minion } : {}) });      // (the beast or spectre: monster_names.js)
        }
      }
      if (truthy(gs)) {
        const worn = J.entries(gs.items || {}).filter(([, idx]) => itemAt(idx) !== undefined).map(([slot, idx]) => [slot, itemAt(idx)]);
        s.gear = worn.map(([slot, it]) => game.item(it, SLOT[slot] || slot));
        // a jewel in an item's own socket (gloves with Cadigan's Epiphany), under the slot name calculator.js gives it; its quality is left
        // out, as for the tree's jewels (26 Dec 2026)
        for (const [slot, it] of worn) (it.jewels || []).forEach((j, n) => {
          if (!isObj(j) || !j.base) return;
          const e = game.item(j, `${OWN_SOCKET[slot] || SLOT[slot] || slot} jewel socket ${n + 1}`);
          delete e.quality; s.gear.push(e);
        });
        // the runes tattooed on a Martial Artist's body, in the order helmet, body armour twice, gloves, boots (26 Dec 2026: none was read)
        if (s.alloc.some(([i]) => i === 39552)) (gs.runicMeridians || []).slice(0, 5).forEach((r, k) => { if (r && game.base.get(r)) s.gear.push(require('./guide_to_builds').runeNamed(ctx.site, game.base.get(r), k)); });
        s.alloc = s.alloc.slice(); s.granted = s.granted.slice(); s.counts = { ...s.counts };
        const hv = new Set(s.alloc.map(([i]) => i));
        for (const [, it] of worn) for (const i of itemGrants(it)) {
          if (nodes.has(i) && !nodes.get(i).asc) { if (!hv.has(i)) { s.alloc.push([i, 0]); hv.add(i); } if (!s.granted.includes(i)) s.granted.push(i); }
        }
        // one that only another gear set's amulet gives, and that joins the tree here, is taken with a point: the planner's own order of
        // picks has it, and an anointed one is never in that (27 Dec 2026: 2 steps of 2 guides showed it for nothing). A tree with no point left for it
        // (123 in all) counts on that amulet: it stays free there, and free_note.js says so
        const own = new Set([...worn.flatMap(([, it]) => itemGrants(it)), ...s.jewels.flatMap((j) => j.mods).filter((m) => m.startsWith('Allocates ')).map((m) => notableId.get(m.slice(10).trim().toLowerCase()))]), free = new Set(s.granted);
        let left = 123 - s.alloc.filter(([i, m]) => m === 0 && !nodes.get(i).asc && !free.has(i)).length - Math.max(...[1, 2, 3].map((k) => s.alloc.filter(([i, m]) => m === k && !nodes.get(i).asc && !free.has(i)).length));
        s.granted = s.granted.filter((i) => own.has(i) || ![...(neighbours.get(i) || [])].some((x) => x === root || (hv.has(x) && !free.has(x))) || left-- < 1);
        for (const i of free) if (!s.granted.includes(i) && !s.notables.includes(nodes.get(i).name)) s.notables = s.notables.concat(nodes.get(i).name);
        s.anoint = worn.filter(([slot]) => slot.includes('mulet')).flatMap(([, it]) => itemGrants(it).filter((i) => nodes.has(i)).map((i) => nodes.get(i).name));
        const gset = new Set(s.granted);
        s.grantedNames = s.granted.map((i) => nodes.get(i).name);
        s.counts.main = s.alloc.filter(([i, m]) => m === 0 && !nodes.get(i).asc && !gset.has(i)).length;
        s.counts.granted = gset.size;
      }
      const sq = profiles[sPr].squire, sv = sq && (sq.variants || [])[sq.active || 0];
      if (sv && Object.keys(sv.items || {}).length && (s.gems || []).some((g) => g.skill === 'Summon Squire')) s.squireGear = Object.entries(sv.items || {}).filter(([, i]) => items[String(i)])
        .map(([slot, i]) => ({ ...game.item(items[String(i)], slot), slot: (SLOT[slot] || slot).replace(' (Weapon Set I)', '') }));
      questPicks.give(ctx.site, s, quests.get(sPr));
      s.note = s.note || '';
    }
    // what the Squire wears, kept as a character of its own, "Squire Gear", with no tree (28 Dec 2026: a Knight's was told nowhere):
    // a list beside the gear, as guide_to_builds.js squireGear
    const squire = profiles.filter((p) => /\bsquire\b/i.test(p.name || '') && !p.passives.variants.some((t) => (t.history || []).length))
      .flatMap((p) => p.equipment.variants).find((v) => Object.keys(v.items || {}).length);
    if (squire) for (const s of stages.filter((x) => !(x.squireGear || []).length)) s.squireGear = Object.entries(squire.items).filter(([, i]) => items[String(i)])
      .map(([slot, i]) => ({ ...game.item(items[String(i)], slot), slot: (SLOT[slot] || slot).replace(' (Weapon Set I)', '') }));
    const slug = 'maxroll-' + doc.slug;

    const site = doc.site || 'Maxroll';
    const name = String(doc.title || doc.name || doc.slug).replace(/\s*-\s*Path of Exile 2\s*$/, '') + ` (${site})`;
    out.push({ slug, name, class: cls.name, ascendancy: (asc || {}).name || 'No ascendancy', ascId,
      source: doc.source || `https://maxroll.gg/poe2/${doc.slug.startsWith('planner-') ? `planner/${doc.slug.slice(8)}` : `build-guides/${doc.slug}`}`, site, levelling: null,
      planner: `https://maxroll.gg/poe2/planner/${doc.planner}`, pob: [], video: doc.video || [], patch: '', guideDate: String(doc.date || '').slice(0, 10), problems, stages });
  }
  return out;
}

module.exports = { builds, Game, GEM_NEEDS };

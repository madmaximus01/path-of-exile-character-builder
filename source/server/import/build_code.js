
// tools/eng_to_builds.py's builds(), parse_item() and pick(). Each tree in the code is a stage, with its skill set and gear set.
'use strict';
const fs = require('fs');
const path = require('path');
const J = require('./json_ordered');
const rules = require('./tree_rules');
const { handWraps } = require('./mod_tiers');
const { readText, sortedText, uniq, isDigit, parseXml, pySplitlines } = require('./util');

const ATTR = { strNodes: 'Strength', dexNodes: 'Dexterity', intNodes: 'Intelligence' };
const EARLIER_SAVE_OF = { CdM3LgGr: 'TC893i4V', HdHhdTLV: 'TC893i4V', wbPQhRE8: 'TC893i4V', E8hLiLT9: 'VJBAwf9T', wbCbkXV6: 'VJBAwf9T', rnmtQr9m: 'VJBAwf9T',
  L6H9LgFw: '88rGbdfy', F8YMBrwp: 'cazxnKpb', GUnhnPJR: '8REQzRrB' };

function cleanTags(ctx, doc) {
  let tags = uniq((doc.tags || []).map((t) => t.replace(/\\+$/, '').trim()).filter(Boolean));
  const lst = path.join(ctx.guides, '_poblist.json');
  if (fs.existsSync(lst)) {
    const saved = J.loads(readText(lst));
    if ((saved.query || '').includes('tag=SSF') && (saved.cards || []).some((c) => c.id === doc.id)) tags = ['SSF'].concat(tags.filter((t) => t !== 'SSF'));
  }
  return tags;
}
function slugOf(doc, ascendancy) {
  const words = `${ascendancy} ${doc.author || ''}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `pob-${words}-${doc.id}`;
}

// Python's str.strip() and splitlines() for an item's text
// minions an item can grant: their Spirit would be reserved twice. (An aura or buff an item grants, a sceptre's Purity, is joined with
// the item's own by the engine and costs only what its supports do, so it is kept with them, 24 Dec 2026)
const GEAR_BUFF = /^(Companion: |Spectre: )/;
const RUNE_SLOTS = ['Helmet Rune #1', 'Body Armour Rune #1', 'Body Armour Rune #2', 'Gloves Rune #1', 'Boots Rune #1'];
const SPIRIT_COPY = /^(Archmage|Eternal Rage)$/;
function parseItem(text) {
  const lines = pySplitlines(String(text || '').trim()).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return null;
  const rm = /^Rarity:\s*(\w+)/.exec(lines[0]);
  const rarity = (rm ? rm[1] : '').toUpperCase();
  const rest = rarity ? lines.slice(1) : lines;
  let name = rest.length ? rest[0] : '';
  // the author's price note on a unique ("The Taming 8D", "Heart of the Well 1D") is not its name
  if (rarity === 'UNIQUE') name = name.replace(/\s+\d+(?:\.\d+)?\s*(?:d|divs?|divines?|c|chaos|ex|exalts?)$/i, '');
  const base = rest.length > 1 && !rest[1].includes(':') ? rest[1] : '';
  const mods = [];
  let on = false;
  // (one that holds several versions at once, Morior Invictus, names the others in "Selected Alt Variant: 6": 24 Dec 2026)
  // (its newest form numbers the choices: "Selected Variant Group: 2=5", its lines "{variant:5}{group:2}")
  const group = new Map(rest.map((l) => /^Selected Variant Group:\s*(\d+)=(\d+)/.exec(l)).filter(Boolean).map((m) => [m[1], m[2]]));
  const chosen = rest.map((l) => /^Selected (?:Alt )?Variant(?: \w+)?:\s*(\d+)/.exec(l)).filter(Boolean).map((m) => m[1]);
  for (let l of rest) {
    if (l.startsWith('Implicits:')) { on = true; continue; }
    const v = /\{variant:([\d,]+)\}/.exec(l);
    const gr = /\{group:(\d+)\}/.exec(l), sel = gr && group.has(gr[1]) ? [group.get(gr[1])] : chosen;
    if (v && sel.length && !v[1].split(',').some((x) => sel.includes(x))) continue;
    if (on && !/^(Variant|Selected Variant|League|Source|Requires|LevelReq|Sockets|Quality|Item Level|Rune|Unique ID|Crafted|Prefix|Suffix|Catalyst|Radius|Limited to)\b/.test(l)) {
      l = rules.rolled(l, true).replace(/\{[^}]*\}/g, '').trim();
      if (l) mods.push(l);
    }
  }
  const unique = rarity === 'UNIQUE';
  // calculator: the calculator's own text for the item, for the engine: our lines above lose its quality, sockets and runes
  return { name: unique ? name : (base || name), unique, rarity: rarity.toLowerCase(), mods, ...(unique && base ? { base } : {}), pob: handWraps(lines.join('\n')) };
}

// the options picked in the code's quest boxes (its config set in use), as lines
// (a tree with settings of its own, by name or by its mark: those; each act's quest picks came from the last one, 28 Dec 2026)
function questBoxes(root, title) {
  const c = root.find('Config'), sets = c ? c.findall('ConfigSet') : [];
  const use = linked(sets, title) || sets.find((s) => s.get('id') === c.get('activeConfigSet')) || sets[0];
  return (use ? use.findall('Input') : []).filter((n) => /^quest/.test(n.get('name') || '') && n.get('string') && n.get('string') !== 'None')
    .flatMap((n) => n.get('string').split(/\s{2,}|[\r\n\t]+/)).map((l) => l.trim()).filter(Boolean);
}

// the level range a title gives ("23-44", "Lvl 1 - 14 act 1") -> [23, 44]
function levels(title) {
  const m = /(?<!\d)(\d{1,3})\s*(?:-|–|to)\s*(\d{1,3})(?!\d)/i.exec(title || '');
  return m && +m[1] >= 1 && +m[1] < +m[2] && +m[2] <= 100 ? [+m[1], +m[2]] : null;
}
// a corrupted gem's level is in two parts, level="20" corruptLevel="1": the second, on top of the first (27 Dec 2026)
const corruption = (x) => (x.get('corrupted') === 'true' ? parseInt(x.get('corruptLevel'), 10) || 0 : 0);
// the skill gems inside another gem (Spark in Spell Totem): their own level, quality and how many are kept up, by name
function innerGems(g) {
  const num = (v, least, most, no) => (/^\d+$/.test(v || '') ? Math.max(least, Math.min(most, parseInt(v, 10))) : no), out = {};
  for (const x of g.slice(1)) {
    if (!(x.get('gemId') || '').includes('/SkillGem')) continue;
    const q = num(x.get('quality'), 0, 23, 0), c = num(x.get('count'), 1, 50, 1);
    out[x.get('nameSpec') || x.get('skillId')] = { level: Math.max(1, Math.min(21, num(x.get('level'), 1, 40, 20) + corruption(x))), ...(q ? { quality: q } : {}), ...(c > 1 ? { count: c } : {}) };
  }
  return Object.keys(out).length ? { inner: out } : {};
}

// which monster a companion or spectre is, where the code's is not the one its name alone stands for (17 names belong to several, and the
// calculator took the first: 27 Dec 2026)
let MONSTERS = null;
function theMonster(ctx, g) {
  const m = /^(?:Companion|Spectre): (.+)$/.exec(g.get('nameSpec') || ''), id = g.get('skillMinion') || '';
  if (!m || !/^Metadata\/Monsters\/[\w/]+$/.test(id)) return {};
  if (!MONSTERS) try { MONSTERS = new Map(Object.entries(JSON.parse(readText(path.join(ctx.site, 'engine', 'minion_ids.json'))))); } catch { MONSTERS = new Map(); }
  return (MONSTERS.get(m[1]) || '').split('|')[0] === id ? {} : { monster: id };
}

// the resistance penalty a campaign character's code is set to: its title seldom says which act it stands in (26 Dec 2026: an Act 3
// step at level 45, saved as a code and brought in again, had Act 6's -50). Endgame codes keep the full -60, whatever the author left on
function penaltyOf(root, trees) {
  const c = root.find('Config'), sets = c ? c.findall('ConfigSet') : [], use = sets.find((s) => s.get('id') === c.get('activeConfigSet')) || sets[0];
  const n = use && use.findall('Input').find((x) => x.get('name') === 'resistancePenalty'), v = n ? n.get('number') || '' : '', level = parseInt(root.find('Build').get('level') || '', 10);
  return trees === 1 && level < 65 && /^(0|-[1-6]0)$/.test(v) ? { penalty: +v } : {};
}

// the calculator's own mark for what belongs together: the tree "Maps {3}" goes with the gear "Rich {3,4}" (Modules/Build.lua
// SyncLoadouts: letters, digits and commas; of two sets with one mark the last). Not read until 28 Dec 2026: every tree got the set in use
const MARK = /\{([A-Za-z0-9,]+)\}/, marks = (s) => (MARK.exec(s || '') || ['', ''])[1].split(',').filter(Boolean);
function linked(sets, title) {
  for (const s of sets) if (title && (s.get('title') || '').trim().toLowerCase() === title.trim().toLowerCase()) return s;
  for (const m of marks(title)) { const own = sets.filter((s) => marks(s.get('title')).includes(m)); if (own.length) return own[own.length - 1]; }
  return null;
}
// at, all: the tree's place among all of the file's trees, the older and empty ones too: with one of three left out, the other two got
// the set in use (28 Dec 2026)
function pick(sets, i, n, title, active, at, all) {
  if (!sets.length) return null;
  const own = linked(sets, title);
  if (own) return own;
  // (named by level ranges that are not the trees': the set whose levels hold most of the tree's; eng_to_builds.py twin)
  const lv = levels(title);
  if (lv && sets.filter((s) => levels(s.get('title'))).length > 1) {
    const over = sets.map((s) => { const r = levels(s.get('title')); return r ? Math.min(lv[1], r[1]) - Math.max(lv[0], r[0]) : -1; }), top = Math.max(...over);
    if (top > 0) return sets[over.indexOf(top)];
  }
  if (sets.length === n) return sets[i];
  if (sets.length === all) return sets[at];
  return sets.find((s) => s.get('id') === active) || sets[sets.length - 1];
}

// what a code holds that no step here takes, for the one who imports it (28 Dec 2026: gear sets beside the one in use, and modifiers the
// author typed in by hand, went without a word)
function leftBehind(root, sets, used) {
  const out = [], some = (l) => l.slice(0, 4).map((x) => `"${x.slice(0, 60)}"`).join(', ') + (l.length > 4 ? ' ...' : '');
  for (const [what, list, part, full] of [['gear', sets[0], 'Slot', (x) => /^[1-9]/.test(x.get('itemId') || '')], ['skill', sets[1], 'Skill', (x) => x.findall('Gem').length > 0]]) {
    const spare = list.map((s, k) => [s, (s.get('title') || '').trim() || `number ${k + 1}`]).filter(([s]) => !used.has(s) && s.findall(part).some(full)).map(([, n]) => n);
    if (spare.length) out.push(`${spare.length} of its ${list.length} ${what} sets ${spare.length > 1 ? 'go' : 'goes'} with none of its trees and ${spare.length > 1 ? 'are' : 'is'} left out: ${some(spare)}`);
  }
  const c = root.find('Config'), all = c ? c.findall('ConfigSet') : [], use = all.find((s) => s.get('id') === c.get('activeConfigSet')) || all[0] || c;
  const typed = (use ? use.findall('CustomModifierBlock') : []).filter((x) => x.get('enabled') !== 'false' && !/^(Quest rewards( to pick)?|Target: Cadigan's Forge)$/.test(x.get('title') || '')).flatMap((x) => (x.text || '').split('\n')).map((l) => l.trim()).filter((l) => !/^(#|\/\/)/.test(l))
    .concat((use ? use.findall('Input') : []).filter((x) => x.get('name') === 'customMods').map((x) => (x.get('string') || '').trim())).filter(Boolean);      // (an older save: all in one line)
  if (typed.length) out.push(`its author typed in modifiers by hand, which no item or passive gives. They are not counted (Extra lines in Build Stats takes them): ${some(typed)}`);
  return out;
}

function builds(ctx, T, ladder, tiers, points, only) {
  const { tree, nodes, neighbours, classRoot, ascStart } = T;
  const out = [];
  const byClass = new Map(tree.classes.map((c) => [c.name, c]));
  const notableId = new Map();
  // (Zarokh's Gift is a jewel socket only an anoint opens: it was counted as a point spent, joined to nothing, 26 Dec 2026)
  for (const n of tree.nodes) if ((n.kind === 'notable' || n.anointOnly) && !n.asc && !notableId.has(n.name.toLowerCase())) notableId.set(n.name.toLowerCase(), n.id);
  const files = sortedText(fs.readdirSync(ctx.guides).filter((f) => /^_eng_.*\.json$/.test(f))).map((f) => f.slice(0, -5));
  for (const f of files) {
    if (only && !only.has(f)) continue;
    const doc = J.loads(readText(path.join(ctx.guides, `${f}.json`)));
    if (doc.id in EARLIER_SAVE_OF) continue;
    let root;
    try { root = parseXml(doc.xml); } catch { continue; }
    const b = root.find('Build'), t = root.find('Tree');
    if (!b) continue;
    // the league its character was in when the save was made ("HC SSF Runes of Aldur"): SSF / Hardcore tags
    const imp = root.find('Import');
    const league = ((imp ? imp.get('lastLeague') : '') || '').trim();
    const cls = byClass.get(b.get('className') || '');
    const specs = (t ? t.findall('Spec') : []).filter((s) => (s.get('nodes') || '').trim());
    // trees made for 1.0 ('1_0'); a guide not yet moved on keeps its 0.5 trees, with a note: tools/eng_to_builds.py's twin
    let current = specs.filter((s) => (s.get('treeVersion') || '1_0') === '1_0');
    const older = !current.length;
    if (older) current = specs.filter((s) => (s.get('treeVersion') || '') === '0_5');
    if (!cls || !current.length) continue;
    const problems = [];
    if (older) problems.push('its trees were made for 0.5, before 1.0: passives that moved or went in 1.0 are left out');
    if (current.length < specs.length) problems.push(`${specs.length - current.length} of its ${specs.length} trees were made for an older patch and are left out`);
    const asc = cls.ascendancies.find((a) => a.name === b.get('ascendClassName')) || null;
    const ascId = (asc || {}).base || (asc || {}).id || null;
    const itemsEl = root.find('Items'), skillsEl = root.find('Skills');
    const itemText = new Map((itemsEl ? itemsEl.findall('Item') : []).map((i) => [i.get('id'), i.text]));
    const itemSets = itemsEl ? itemsEl.findall('ItemSet') : [];
    const skillSets = skillsEl ? skillsEl.findall('SkillSet') : [];
    const stages = [];
    const rootId = classRoot[cls.name];
    const every = t.findall('Spec'), used = new Set();
    // (the sets of a tree that is left out: that one is told already)
    every.forEach((s, k) => { if (!current.includes(s)) for (const l of [itemSets, skillSets]) used.add(linked(l, s.get('title')) || (l.length === every.length ? l[k] : null)); });
    current.forEach((spec, i) => {
      const title = (spec.get('title') || '').trim() || `Tree ${i + 1}`;
      const mode = new Map();
      for (const el of spec) {
        const w = /^WeaponSet(\d)$/.exec(el.tag);
        if (w && el.get('nodes')) for (const x of el.get('nodes').split(',')) if (isDigit(x.trim())) mode.set(parseInt(x, 10), parseInt(w[1], 10));
      }
      let ids = spec.get('nodes').split(',').filter((x) => isDigit(x.trim())).map((x) => parseInt(x, 10));
      ids = uniq(ids.concat([...mode.keys()].filter((k) => !ids.includes(k))));
      // a 1.0 "pick one effect" passive: its option by id in the list or, as the calculator saves it, a VariantOverride
      const vp = rules.variantPicks(ids, nodes);
      let vch = { ...vp.choices };
      ids = ids.concat(Object.keys(vch).map(Number).filter((p) => !ids.includes(p)));
      const unknown = ids.filter((k) => !nodes.has(k) && !vp.options.has(k));
      if (unknown.length) problems.push(`stage "${title}": ${unknown.length} node ids are not on the ${(tree.meta || {}).patch || 'current'} tree: [${unknown.slice(0, 8).join(', ')}]`);
      // (a game planner file names its passives, not by number: import_build.js counts the ones this tree has not)
      if (isDigit(spec.get('noSuch') || '')) problems.push(`stage "${title}": the file has ${spec.get('noSuch')} passive${spec.get('noSuch') === '1' ? '' : 's'} the ${(tree.meta || {}).patch || 'current'} tree does not: left out`);
      const theirs = ids.filter((k) => nodes.has(k) && nodes.get(k).asc).map((k) => nodes.get(k).asc);
      if (theirs.filter((a) => a !== ascId).length > theirs.filter((a) => a === ascId).length) { problems.push(`stage "${title}" left out: it is a different ascendancy`); return; }
      // (free: the campaign's quest rewards, hidden passives since 1.0. They are no part of the tree: read below as quest picks)
      let picks = ids.filter((k) => nodes.has(k) && !(nodes.get(k).free && !nodes.get(k).asc) && !['start', 'ascstart', 'mastery'].includes(nodes.get(k).kind) && (!nodes.get(k).asc || nodes.get(k).asc === ascId))
        .map((k) => [k, rules.setOf(nodes.get(k), mode.has(k) ? mode.get(k) : 0)]);
      picks = rules.choiceParents(picks, nodes, neighbours);
      const keep = new Set(picks.map(([k]) => k));
      const attrs = [];
      const ov = spec.find('Overrides');
      for (const a of ov ? ov.findall('AttributeOverride') : []) {
        for (const [key, nm] of Object.entries(ATTR)) for (const x of (a.get(key) || '').split(',')) if (x.trim() && keep.has(parseInt(x, 10))) attrs.push([parseInt(x, 10), nm]);
      }
      for (const v of ov ? ov.findall('VariantOverride') : []) {
        if (/^\d+$/.test(v.get('nodeId') || '') && /^\d+$/.test(v.get('effectId') || '')) vch[parseInt(v.get('nodeId'), 10)] = parseInt(v.get('effectId'), 10);
      }
      // the option picked at each quest that gives a choice (a tattoo, "+1 Charm Slot"): the calculator counts the others itself
      const mine = (root.find('Config') ? root.find('Config').findall('ConfigSet') : []).flatMap((c) => c.findall('CustomModifierBlock')).find((c) => c.get('title') === 'Quest rewards' && c.get('enabled') !== 'false');
      // (a character's own, which Export writes as a block of lines; 24 Dec 2026)
      let quest = mine && (mine.text || '').trim() ? mine.text.trim().split('\n').map((l) => l.trim())
        : ids.filter((k) => nodes.has(k) && nodes.get(k).free && !nodes.get(k).asc).flatMap((k) => ((nodes.get(k).variants || []).find((v) => v.id === vch[k]) || {}).stats || []);
      // or picked in the calculator's own quest boxes, as most codes have it (25 Dec 2026: 10 of 17 builds lost resistances, energy
      // shield or attributes). Only what is picked: an unticked box says nothing (a character read from an account has all unticked)
      if (!mine && !quest.length && !older) quest = questBoxes(root, title);
      vch = Object.fromEntries(Object.entries(vch).filter(([k]) => keep.has(+k)));
      const jewels = [];
      // (a Sinister socket is no passive of the tree: Voices or Zarokh's Gift opens it. 24 Dec 2026: the jewels in them were left
      // out, up to four in each of 11 guides)
      const sinister = (k) => nodes.has(k) && nodes.get(k).kind === 'jewel' && !!nodes.get(k).anointOnly;
      const so = spec.find('Sockets');
      for (const sock of so ? so.findall('Socket') : []) {
        const it = parseItem(itemText.get(sock.get('itemId')));
        if (it && sock.get('nodeId') && (keep.has(parseInt(sock.get('nodeId'), 10)) || sinister(parseInt(sock.get('nodeId'), 10)))) {
          jewels.push({ node: parseInt(sock.get('nodeId'), 10), jewel: it.name, unique: it.unique, name: it.name + (it.unique ? ' (unique)' : ''), mods: it.mods, pob: it.pob });
        }
      }
      const sset = pick(skillSets, i, current.length, title, skillsEl ? skillsEl.get('activeSkillSet') : null, every.indexOf(spec), every.length);
      used.add(sset);
      const gems = [];
      const nameOf = (x) => x.get('nameSpec') || x.get('skillId');
      const fromGear = new Set((sset ? sset.findall('Skill') : []).filter((sk) => sk.get('source')).map((sk) => sk.findall('Gem')[0]).filter(Boolean).map(nameOf));
      const lists = (sset ? sset.findall('Skill') : []).filter((sk) => !sk.get('source') && sk.findall('Gem').length > 1), kit = (g) => g.map(nameOf).sort().join('|');
      const own = new Set(lists.map((sk) => nameOf(sk.findall('Gem')[0])));
      const ownKits = new Set(lists.map((sk) => kit(sk.findall('Gem').filter((x) => x.get('enabled') !== 'false' && nameOf(x)))));
      const plain = new Set();
      for (const sk of sset ? sset.findall('Skill') : []) {
        if (sk.get('enabled') === 'false') continue;
        // a skill an item or a passive grants ("Item:8:Sylvan's Effigy", "Tree:62743"): the engine makes it from the item
        // or passive itself, so a copy here was counted twice (a buff's Spirit reserved twice; audit 2026-12-07)
        const g = sk.findall('Gem').filter((x) => x.get('enabled') !== 'false' && (x.get('nameSpec') || x.get('skillId')));
        // but one with supports in it is kept, or they are lost (Radiant Grief's Radiance with its five; a passive's too, Bannerlord's
        // Kalguuran Standard with its three; 22 Dec 2026): the
        // engine counts it once. Not a buff that reserves Spirit by itself, nor one the author also lists apart (with the same supports: with
        // others it is a gem of the player's own beside the item's, both in use, 27 Dec 2026)
        // the same for the weapon's plain attack ("Default Attack", as newer saves mark it: a Parry with its four, 24 Dec 2026);
        // one listed for both weapon sets once (with other supports in each it is two: 25 Dec 2026, 71,306 damage became 41,914)
        if (sk.get('source') === 'Default Attack' && (g.length > 1 || (g.length && sk.get('includeInFullDPS') === 'true'))) { const k = g.map(nameOf).join('|'); if (plain.has(k)) continue; plain.add(k); }
        // (and one with none that the author counts in the build's damage: The Stars Answer, a passive's, was 182,000 of 282,000)
        if (sk.get('source') && !(/^(Item:|Tree:|Default Attack$)/.test(sk.get('source')) && (g.length > 1 || (g.length && sk.get('includeInFullDPS') === 'true')) && !(g.length > 1 ? ownKits.has(kit(g)) : own.has(nameOf(g[0]))) && !GEAR_BUFF.test(nameOf(g[0])))) continue;
        // and an empty copy of such a buff the gear gives is that same buff: its 100 Spirit was reserved twice
        if (!sk.get('source') && g.length === 1 && SPIRIT_COPY.test(nameOf(g[0])) && fromGear.has(nameOf(g[0]))) continue;
        if (g.length && /^(\[DNT|Thorns$|ThornsPlayer$|EnemyExplode$)/.test(g[0].get('nameSpec') || g[0].get('skillId'))) continue;
        // (nor a skill of the calculator's own, a Shrine a sceptre gives: "the game has no gem for: Guided Meteoric Shrine", 28 Dec 2026)
        if (g.length && /^Our[A-Z]/.test(g[0].get('skillId') || '')) continue;
        // ten gems or more in one group is the author's shelf of spare gems (no skill holds that many), not a skill
        if (g.length >= 10) continue;
        if (g.length) {
          const lvl = g[0].get('level'), q = g[0].get('quality') || '', n = g[0].get('count') || '';
          // quality: the gem's own quality, which lowers a buff's Spirit cost (Ghost Dance at 20%); count: how many of it the
          // author keeps up (4 Spell Totems), which the calculator multiplies the Spirit and damage by. Both left out
          // before the 2026-12-07 audit, so those builds reserved Spirit unlike the author's file
          // the only weapon set the author ticks for it ("set2", as the planners' guides have it; an old save has no third tick)
          const on = [1, 2, 3].map((k) => sk.get(`set${k}`)); if ((on[2] == null || !keep.has(50042)) && (on[0] === 'false' || on[1] === 'false')) on[2] = 'false';      // (the third is ticked for everybody, and only shown with Manifold Master)
          const only = [1, 2, 3].filter((k) => on[k - 1] !== 'false');
          gems.push({ skill: g[0].get('nameSpec') || g[0].get('skillId'), supports: g.slice(1).map((x) => x.get('nameSpec') || x.get('skillId')),
            level: Math.max(1, Math.min(21, (isDigit(lvl || '') ? parseInt(lvl, 10) : 20) + corruption(g[0]))),   // (21: a corrupted gem, the calculator's own highest; it came in as 20 until 26 Dec 2026)
            ...(isDigit(q) && parseInt(q, 10) > 0 ? { quality: Math.min(23, parseInt(q, 10)) } : {}),
            ...(isDigit(n) && parseInt(n, 10) > 1 ? { count: Math.min(50, parseInt(n, 10)) } : {}),
            // (not one the weapon itself gives: it is in that weapon's set anyway. One a passive or an amulet gives keeps its tick, 27 Dec
            // 2026: a Hollow Form came back 28% weaker)
            ...(only.length === 1 && !(sk.get('source') && (sk.get('source') === 'Default Attack' || /^Weapon /.test(sk.get('slot') || ''))) ? { weaponSet: `set${only[0]}` } : {}), ...theMonster(ctx, g[0]), ...innerGems(g) });
        }
      }
      const iset = pick(itemSets, i, current.length, title, itemsEl ? itemsEl.get('activeItemSet') : null, every.indexOf(spec), every.length);
      used.add(iset);
      const gear = [];
      let lost = 0;      // (a damaged code: an item it names and does not hold, or one in no slot; 27 Dec 2026)
      for (const slot of iset ? iset.findall('Slot') : []) {
        const it = ![null, '0'].includes(slot.get('itemId')) ? parseItem(itemText.get(slot.get('itemId'))) : null;
        const name = slot.get('name') || '';
        if (!name || (![null, '0'].includes(slot.get('itemId')) && !it)) { if (it || name) lost++; continue; }
        const sw = /^Weapon ([12]) (Swap|Set 3)$/.exec(name);

        // audit, which lost e.g. a swap sceptre's 138 Spirit from a build that uses that set.
        if (it && sw) gear.push({ slot: (sw[1] === '1' ? 'mainHand' : 'offHand') + (sw[2] === 'Swap' ? ' (Weapon Set II)' : ' (Weapon Set III)'), ...it });
        else if (it && (!name.includes('Swap') || / Jewel Socket \d$/.test(name)) && !name.includes('Abyssal')) gear.push({ slot: name.toLowerCase().replace("prospero's ", ''), ...it });
      }
      if (lost) problems.push(`stage "${title}": ${lost} item${lost > 1 ? 's' : ''} left out: the code is damaged there`);
      // the runes tattooed on the body, with Runic Meridians taken (39552): the calculator keeps them by name (26 Dec 2026)
      for (const r of iset && keep.has(39552) ? iset.findall('RuneSlot') : []) {
        const k = RUNE_SLOTS.indexOf(r.get('slotName')), n = r.get('runeName') || 'None';
        if (k >= 0 && n !== 'None') gear.push(require('./guide_to_builds').runeNamed(ctx.site, n, k));
      }
      const zarokh = [...gear, ...jewels.filter((j) => !sinister(j.node))].some((it) => it.mods.includes("Allocates Zarokh's Gift")), voices = jewels.some((j) => j.jewel === 'Voices' && !sinister(j.node));
      for (const j of jewels.splice(0)) if (!sinister(j.node) || (nodes.get(j.node).name === "Zarokh's Gift" ? zarokh : voices)) jewels.push(j);
      // (a planner file marks what an anoint or a jewel gives)
      const granted = (spec.get('given') || '').split(',').map(Number).filter((k) => k && keep.has(k)), anoint = [];
      for (const it of gear.concat(jewels)) {
        for (const line of it.mods) {
          const m = /^Allocates (.+)$/.exec(line);
          const k = m ? notableId.get(m[1].trim().toLowerCase()) : undefined;
          if (k !== undefined) {
            if (!keep.has(k)) { picks.push([k, 0]); keep.add(k); }
            if (!granted.includes(k)) granted.push(k);
            if ((it.slot || '').includes('amulet')) anoint.push(nodes.get(k).name);
          }
        }
      }
      granted.push(...rules.isolatedNotables(picks, nodes, neighbours, rootId, granted, rules.jewelReach(rules.jewelZones(jewels, [], nodes, tree), nodes, older), unknown));
      const gset = new Set(granted);
      const starts = rules.startsNamed(jewels.flatMap((j) => j.mods), classRoot);
      // a game planner file names no jewels: where most of its tree hangs loose, it grows from the class start that joins up the most
      // of it (Split Personality; 25 Dec 2026: such a file was refused as "no tree of the current patch")
      if (spec.get('anyStart') && !starts.length) {
        const left = (cs) => rules.loose(picks, nodes, neighbours, new Set([rootId, ascStart.get(ascId), ...cs.map((c) => classRoot[c])]), gset)[0].length;
        const mine = left([]);
        if (mine > picks.length / 4) {
          const best = Object.keys(classRoot).filter((c) => c !== cls.name).map((c) => [left([c]), c]).sort((a, b) => a[0] - b[0])[0];
          if (best && best[0] < mine / 2) { starts.push(best[1]); problems.push(`stage "${title}": its tree grows from the ${rules.startWord(best[1])}'s start, which needs a Split Personality jewel; the file does not name one`); }
        }
      }
      const text = picks.filter(([k]) => nodes.get(k).asc).flatMap(([k]) => nodes.get(k).stats || []);
      const roots = new Set([rootId, ascStart.get(ascId), ...starts.concat(rules.startsNamed(text, classRoot)).map((c) => classRoot[c])]);
      const [off, main] = rules.loose(picks, nodes, neighbours, roots, gset);
      const zones = rules.jewelZones(jewels, off, nodes, tree);
      if (!main.length) return;
      // (a 0.5 tree is kept: 1.0 moved passives, so most of one can be loose without being another class's)
      // (nor a planner file that lacks a passive this tree has not: one near the start gone, and the whole build was refused; 27 Dec 2026)
      if (!older && !spec.get('noSuch') && main.length && off.length > main.length / 2) { problems.push(`stage "${title}" left out: its passives do not lead back to the ${cls.name} start (it was made for another class)`); return; }
      stages.push({
        zones, id: `spec-${i + 1}`, title: title.replace(/\s*\{[\d,\s]+\}\s*$/, '').replace(MARK, '').trim() || title, note: '',
        counts: { main: picks.filter(([k, m]) => m === 0 && !nodes.get(k).asc && !gset.has(k)).length, set1: picks.filter(([k, m]) => m === 1 && !nodes.get(k).asc).length,
          set2: picks.filter(([k, m]) => m === 2 && !nodes.get(k).asc).length, ...rules.thirdSet(picks, nodes), ascendancy: picks.filter(([k]) => nodes.get(k).asc).length, granted: gset.size },
        alloc: picks.map(([k, m]) => [k, m]), attr: attrs, ...(Object.keys(vch).length ? { choices: vch } : {}), granted, grantedNames: granted.map((k) => nodes.get(k).name), anoint,
        notables: picks.filter(([k]) => ['notable', 'keystone'].includes(nodes.get(k).kind) && !nodes.get(k).asc && !gset.has(k)).map(([k]) => nodes.get(k).name),
        ascendancyOrder: [], jewels, gems, gear, starts, ...(quest.length ? { quest: { lines: quest.join('\n') } } : {}), ...penaltyOf(root, current.length),
        // the author's the calculator is set to weapon set II: the engine uses that set's weapons and passives
        // (newer saves say weaponSet="2" or "3", older ones useSecondWeaponSet="true")
        ...(iset && (iset.get('useSecondWeaponSet') === 'true' || iset.get('weaponSet') === '2') ? { weaponSet: 2 } : iset && iset.get('weaponSet') === '3' ? { weaponSet: 3 } : {}),
      });
    });
    if (!stages.length) { ctx.refused = problems.find((p) => / left out: /.test(p)); continue; }
    ctx.said = leftBehind(root, [itemSets, skillSets], used);
    const slug = doc.slug || slugOf(doc, (asc || {}).name || cls.name);
    const laddered = ladder(stages, nodes, neighbours, classRoot[cls.name], ascStart.get(ascId), { data: ctx.data, slug });
    const level = isDigit(b.get('level') || '') ? b.get('level') : '';
    const site = doc.site || 'Build Archives';
    out.push({ slug, name: `${doc.title} (${site})`, class: cls.name,
      ascendancy: (asc || {}).name || 'No ascendancy', ascId, source: doc.url, site, author: doc.author || '', date: doc.date || '',
      tags: cleanTags(ctx, doc), level, ...(league ? { league } : {}), levelling: null, pob: doc.pobb || [], video: doc.video || [], patch: doc.patch || '0.5', problems, stages: laddered });
  }
  return out;
}

module.exports = { builds, parseItem };

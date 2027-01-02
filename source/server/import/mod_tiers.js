// What a gear line is (prefix / suffix / implicit / desecrated / essence / rune, its tier, its range): the JavaScript
// twin of tools/mod_tiers.py, plus Mage's Legacy names (tools/mages_legacy.py) and the gear tiers pass
// (tools/gear_tiers.py). All from the game's own tables and stat descriptions, as the Python does.
'use strict';
const fs = require('fs');
const path = require('path');
const { StatDescriptions, cleanMarkup } = require('./statdesc');
const { readJson, writeJson, sortBy, sortedText } = require('./util');
const { rolled } = require('./tree_rules');

const ITEM_CLASS_TAGS = {
  'Body Armour': ['body_armour', 'armour'], Helmet: ['helmet', 'armour'], Gloves: ['gloves', 'armour'], Boots: ['boots', 'armour'],
  Shield: ['shield', 'armour'], TowerShield: ['shield', 'armour'], CrestShield: ['shield', 'armour'], Targe: ['shield', 'armour'], Buckler: ['buckler', 'shield', 'armour'], Focus: ['focus', 'armour'],
  Ring: ['ring'], Amulet: ['amulet'], Belt: ['belt'], Quiver: ['quiver'],
  Bow: ['bow', 'ranged', 'two_hand_weapon', 'weapon'], Crossbow: ['crossbow', 'ranged', 'two_hand_weapon', 'weapon'],
  // wands, staves and sceptres are not "weapon"s for modifiers, and a quarterstaff is not a "staff" (as tools/mod_tiers.py,
  // 2026-12-05: poe2db's lists of what rolls on each item type have none of the weapon-only modifiers on them)
  Wand: ['wand'], Staff: ['staff'],
  Warstaff: ['warstaff', 'two_hand_weapon', 'weapon'], Sceptre: ['sceptre'],
  Spear: ['spear', 'one_hand_weapon', 'weapon'], Flail: ['flail', 'one_hand_weapon', 'weapon'],
  Dagger: ['dagger', 'one_hand_weapon', 'weapon'], Claw: ['claw', 'one_hand_weapon', 'weapon'],
  'One Hand Mace': ['mace', 'one_hand_weapon', 'weapon'], 'Two Hand Mace': ['mace', 'two_hand_weapon', 'weapon'],
  'One Hand Sword': ['sword', 'one_hand_weapon', 'weapon'], 'Two Hand Sword': ['sword', 'two_hand_weapon', 'weapon'],
  'One Hand Axe': ['axe', 'one_hand_weapon', 'weapon'], 'Two Hand Axe': ['axe', 'two_hand_weapon', 'weapon'],
  Talisman: ['talisman', 'two_hand_weapon', 'weapon'], TrapTool: ['trap', 'ranged', 'two_hand_weapon', 'weapon'],
  LifeFlask: ['flask', 'life_flask'], ManaFlask: ['flask', 'mana_flask'], UtilityFlask: ['utility_flask', 'charm'],
  Jewel: ['jewel'],
};
const NUM = /[-+]?\d+(?:\.\d+)?/g;
const nums = (s) => String(s).match(NUM) || [];
// upper and lower case are the same line (tools/mod_tiers.py shape, 21 Dec 2026)
const shape = (line) => line.replace(/−/g, '-').replace(NUM, '#').split('+#').join('#').trim().toLowerCase();
// guide wordings that are an older or misspelt form of a 1.0 line, each settled by a source (tools/mod_tiers.py REWORD)
const REWORD = [
  [/^(\d+% )increased Charges$/, '$1increased maximum Charges'],
  [/Chance to gain a Charges when/i, 'Chance to gain a charge when'],
  [/reduced Attributes Requirements/, 'reduced Attribute Requirements'],
];
const reword = (line) => REWORD.reduce((l, [rx, to]) => l.replace(rx, to), line);
// a roll between a and b; on a Sanctified item each modifier was multiplied by 0.78 to 1.22 (tools/mod_tiers.py fits)
function fits(v, a, b, sanctified = false) {
  const lo = Math.min(a, b), hi = Math.max(a, b);
  if (sanctified) return v / 1.22 - 1 <= hi && v / 0.78 + 1e-6 >= lo;
  return lo - 1e-6 <= v && v <= hi + 1e-6;
}

let SD = null;
const statDescriptions = (data) => SD || (SD = new StatDescriptions(path.join(data, 'raw', 'files', 'data', 'statdescriptions'), ['stat_descriptions.csd']));

class ModFinder {
  constructor(data) {
    this.sd = statDescriptions(data);
    const T = path.join(data, 'raw', 'tables', 'English');
    const load = (n) => readJson(path.join(T, `${n}.json`));
    this.mods = load('Mods'); const tags = load('Tags'); this.bases = load('BaseItemTypes'); const classes = load('ItemClasses'); const stats = load('Stats');
    this.tag = tags.map((t) => t.Id); this.stat = stats.map((s) => s.Id);
    this.byid = new Map(); for (const m of this.mods) if (!this.byid.has(m.Id)) this.byid.set(m.Id, m);
    // (Python's dict keeps the last of a repeated id)
    for (const m of this.mods) this.byid.set(m.Id, m);
    this.cls = classes.map((c) => c.Id);
    this.baseByName = new Map();
    for (const b of this.bases) if (b.Name && !this.baseByName.has(b.Name)) this.baseByName.set(b.Name, b);
    this._tags = new Map(); this._lines = new Map(); this._index = null;
  }
  itemTags(baseName) {
    if (this._tags.has(baseName)) return this._tags.get(baseName);
    const b = this.baseByName.get(baseName);
    const tags = new Set(['default']);
    if (b) {
      for (const t of b.Tags) if (t !== null && t < this.tag.length) tags.add(this.tag[t]);
      const c = Number.isInteger(b.ItemClass) ? this.cls[b.ItemClass] : b.ItemClass;
      for (const x of ITEM_CLASS_TAGS[c] || []) tags.add(x);
      tags.add(String(c).toLowerCase().split(' ').join('_'));
      // a base's own line can give tags: "Can roll Ring Modifiers" (Grasping Mail) gives ring (28 Dec 2026)
      for (const i of b.Implicit_Mods || []) for (const t of this.mods[i].Tags || []) if (t < this.tag.length) tags.add(this.tag[t]);
    }
    this._tags.set(baseName, tags);
    return tags;
  }
  canRoll(m, tags) {
    const T = m.SpawnWeight_Tags, V = m.SpawnWeight_Values;
    for (let k = 0; k < Math.min(T.length, V.length); k++) {
      const tk = T[k];
      if (tk !== null && tk < this.tag.length && tags.has(this.tag[tk])) return V[k] > 0;
    }
    return false;
  }
  modLines(m, at) {
    const key = m.Id + '\u0000' + at;
    if (!this._lines.has(key)) {
      const vals = new Map();
      for (let i = 1; i <= 8; i++) {
        const s = m[`Stat${i}`], v = m[`Stat${i}Value`];
        if (s !== null && s !== undefined && v && v.length) vals.set(this.stat[s], v[at]);
      }
      let out = [];
      try { out = vals.size ? this.sd.describe(vals)[0].map(cleanMarkup) : []; } catch { out = []; }
      this._lines.set(key, out);
    }
    return this._lines.get(key);
  }
  kind(m) {
    const mid = m.Id;
    if (mid.startsWith('AbyssMod') || mid.includes('Desecrated') || m.Domain === 28) return 'desecrated';
    if (m.IsEssenceOnlyModifier || mid.includes('Essence') || m.Name === 'of the Essence') return 'essence';
    return { 1: 'prefix', 2: 'suffix', 3: 'unique', 5: 'corrupted', 10: 'implicit' }[m.GenerationType] || 'other';
  }
  info(m, baseName, line = null) {
    const tags = baseName ? this.itemTags(baseName) : new Set(['default']);
    const k = this.kind(m);
    const fam = new Set(m.Families);
    const same = sortBy(this.mods.filter((x) => x.Domain === m.Domain && x.GenerationType === m.GenerationType
      && x.Families.some((f) => fam.has(f)) && this.kind(x) === k && this.canRoll(x, tags)), (x) => -x.Level);
    const ids = same.map((x) => x.Id);
    const out = { id: m.Id, k, lvl: m.Level, name: m.Name || '' };
    if (ids.includes(m.Id) && ['prefix', 'suffix', 'desecrated', 'essence'].includes(k)) { out.tier = ids.indexOf(m.Id) + 1; out.of = ids.length; }
    const lo = this.modLines(m, 0), hi = this.modLines(m, 1);
    if (line !== null) {
      const sh = shape(line);

      // "8% increased Spirit Reservation Efficiency", the game "... of Skills"), if it has as many numbers. The Python
      // twin had this since 2ec191dba (2026-12-06) and this copy did not: 58 builds' gear tiers differed on the Desktop
      const one = lo.length === 1 && nums(lo[0]).length === nums(line).length;
      for (let q = 0; q < Math.min(lo.length, hi.length); q++) {
        if (shape(lo[q]) === sh || one) {
          const na = nums(lo[q]).map((x) => x.replace(/^\++/, '')), nb = nums(hi[q]).map((x) => x.replace(/^\++/, ''));
          if (na.length !== nb.length || na.some((x, z) => x !== nb[z])) {
            out.range = na.slice(0, Math.min(na.length, nb.length)).map((x, z) => (x !== nb[z] ? `${x} to ${nb[z]}` : x)).join(' and ');
          }
          break;
        }
      }
    }
    return out;
  }
  exact(modId, baseName, line = null) { const m = this.byid.get(modId); return m ? this.info(m, baseName, line) : null; }
  index() {
    if (!this._index) {
      this._index = new Map();
      for (const m of this.mods) {
        if (![1, 2, 11, 28].includes(m.Domain) || ![1, 2, 5, 10].includes(m.GenerationType)) continue;
        for (const a of this.modLines(m, 0)) { const s = shape(a); if (!this._index.has(s)) this._index.set(s, []); this._index.get(s).push(m); }
      }
    }
    return this._index;
  }
  match(line, baseName, sanctified = false) {
    line = reword(line.replace(/\{[^}]*\}/g, '').trim());
    const cands = this.index().get(shape(line)) || [];
    if (!cands.length) return null;
    const tags = baseName ? this.itemTags(baseName) : new Set(['default']);
    const vals = nums(line).map(parseFloat);
    const best = [];
    for (const m of cands) {
      const lo = this.modLines(m, 0), hi = this.modLines(m, 1);
      for (let q = 0; q < Math.min(lo.length, hi.length); q++) {
        if (shape(lo[q]) !== shape(line)) continue;
        const na = nums(lo[q]).map(parseFloat), nb = nums(hi[q]).map(parseFloat);
        if (na.length === vals.length && vals.every((v, z) => z >= nb.length || fits(v, na[z], nb[z], sanctified))) best.push(m);
        break;
      }
    }
    if (!best.length) return this.matchTwo(line, cands, tags, vals, sanctified);
    const sorted = sortBy(best, (m) => [!this.canRoll(m, tags), !['prefix', 'suffix', 'implicit'].includes(this.kind(m)), -m.Level]);
    return this.info(sorted[0], baseName, line);
  }
  // a number no single roll reaches: two modifiers of the same line added into one (tools/mod_tiers.py match_two)
  matchTwo(line, cands, tags, vals, sanctified = false) {
    const rng = [];
    for (const m of cands) {
      if (!['prefix', 'suffix'].includes(this.kind(m)) || !this.canRoll(m, tags)) continue;
      const lo = this.modLines(m, 0), hi = this.modLines(m, 1);
      for (let q = 0; q < Math.min(lo.length, hi.length); q++) {
        if (shape(lo[q]) !== shape(line)) continue;
        const na = nums(lo[q]).map(parseFloat), nb = nums(hi[q]).map(parseFloat);
        if (na.length === vals.length) rng.push([m, na.map((x, z) => Math.min(x, nb[z])), na.map((x, z) => Math.max(x, nb[z]))]);
        break;
      }
    }
    let best = null;
    for (let i = 0; i < rng.length; i++) {
      for (let j = i + 1; j < rng.length; j++) {
        const [m1, lo1, hi1] = rng[i], [m2, lo2, hi2] = rng[j];
        if (m1.Families.some((f) => m2.Families.includes(f))) continue;
        if (vals.every((v, z) => fits(v, lo1[z] + lo2[z], hi1[z] + hi2[z], sanctified))) {
          const key = m1.Level + m2.Level;
          if (!best || key > best[0]) best = [key, m1, m2, lo1, lo2, hi1, hi2];
        }
      }
    }
    if (!best) return null;
    const [, m1, m2, lo1, lo2, hi1, hi2] = best;
    const fmt = (x) => (x === Math.trunc(x) ? String(Math.trunc(x)) : String(x));
    return { k: 'combined', name: `${m1.Name || m1.Id} + ${m2.Name || m2.Id}`,
      range: lo1.map((a, z) => `${fmt(a + lo2[z])} to ${fmt(hi1[z] + hi2[z])}`).join(' and ') };
  }
}

// ---- Mage's Legacy (tools/mages_legacy.py) -------------------------------------------------------------------------------
let LEGACY = null;
function legacy(data) {
  if (LEGACY) return LEGACY;
  const T = path.join(data, 'raw', 'tables', 'English');
  let rows, stats;
  try { rows = readJson(path.join(T, 'UniqueMagesLegacy.json')); stats = readJson(path.join(T, 'Stats.json')); } catch { return (LEGACY = []); }
  let sd = null;
  try { sd = statDescriptions(data); } catch { sd = null; }
  LEGACY = rows.map((r) => {
    let eff = [];
    if (sd) {
      const vals = new Map(r.Stats.map((s, k) => [stats[s].Id, r.StatValues[k]]).slice(0, Math.min(r.Stats.length, r.StatValues.length)));
      try { eff = sd.describe(vals)[0]; } catch { eff = []; }
    }
    eff = eff.map((e) => e.replace(/\[([^\]|]*\|)?([^\]]*)\]/g, '$2'));
    return { name: r.Name, effect: eff.join('; ') };
  });
  return LEGACY;
}
function legacyLine(data, name) {
  for (const x of legacy(data)) if (x.name.toLowerCase() === name.toLowerCase()) return `Legacy of ${x.name}` + (x.effect ? ` (${x.effect})` : '');
  return `Legacy of ${name}`;
}
// A guide site's own misspellings of two of the game's lines, which the calculator then could not read (23 Dec 2026: the
// game's words are "20% reduced Attribute Requirements", "23% Chance to gain a charge when you kill an enemy")
// (and "...Critical Hit Chance for Spell", 26 Dec 2026)
// The Martial Artist's hand wraps as they were before 1.0: today's modifiers give the same numbers "per 2 player levels" (the game's
// HandWrapsLocal... modifiers), so the old line counted double (26 Dec 2026)
const handWraps = (t) => t.replace(/(Has \+\d+ to (?:Evasion Rating|maximum Energy Shield|maximum Runic Ward)) per player level\b/g, '$1 per 2 player levels');
const respell = (l) => handWraps(l).replace(/\bCritical Hit Chance for Spell$/, 'Critical Hit Chance for Spells').replace(/\bAttributes Requirements\b/, 'Attribute Requirements').replace(/\bgain a Charges when\b/, 'gain a charge when')
  .replace(/\d+\.\d{5,}/g, (x) => String(+(+x).toFixed(2)));      // "8.200000000000001%"
// a flask's or charm's own state, copied with its lines: none of its modifiers
const STATE = /^(Lasts [\d.]+ Seconds?|Consumes \d+ of \d+ Charges on use|Currently has \d+ Charges|Used automatically when condition is met\b.*)$/;
const tidyMods = (data, mods) => (mods || []).filter((m) => !STATE.test(m)).map((m) => fixMod(data, rolled(m)));
function fixMod(data, line) {
  line = respell(line);
  const L = legacy(data);
  let m = /^\s*Legacy of (\d+)\s*$/.exec(line);
  if (m && L.length) { const i = parseInt(m[1], 10) - 1; return i >= 0 && i < L.length ? legacyLine(data, L[i].name) : line; }
  m = /^\s*Legacy of ([A-Za-z]+)\s*$/.exec(line);
  if (m && L.some((x) => x.name.toLowerCase() === m[1].toLowerCase())) return legacyLine(data, m[1]);
  return line;
}

// ---- the gear tiers pass (tools/gear_tiers.py main(slugs)) -----------------------------------------------------------------
const PART_KIND = { implicit: 'implicit', rune: 'rune', enchant: 'enchant', crafted: 'crafted', fractured: 'fractured', desecrated: 'desecrated' };
const PARTS = ['enchant', 'implicit', 'explicit', 'crafted', 'fractured'];
let MF = null;
function gearTiers(data, buildsDir, slugs) {
  const mf = MF || (MF = new ModFinder(data));
  const equip = sortBy([...mf.baseByName.entries()].filter(([, b]) => (Number.isInteger(b.ItemClass) ? mf.cls[b.ItemClass] : b.ItemClass) in ITEM_CLASS_TAGS).map(([n]) => n), (n) => -n.length);
  const baseOf = (g) => {
    for (const n of [g.base, g.name]) {
      if (!n) continue;
      const n2 = n.replace(/^(Runemastered|Runeforged|Superior)\s+/, '');
      if (mf.baseByName.has(n2)) return n2;
      const hit = equip.find((e) => n2.includes(e));
      if (hit) return hit;
    }
    return null;
  };
  const files = sortedText(fs.readdirSync(buildsDir).filter((f) => f.endsWith('.json') && f !== 'index.json'));
  for (const f of files) {
    if (slugs && !slugs.has(f.slice(0, -5))) continue;
    const p = path.join(buildsDir, f);
    const b = readJson(p);
    for (const st of b.stages || []) {
      for (const g of [...(st.gear || []), ...(st.squireGear || [])]) {
        delete g.tiers;
        if (g.unique || !(g.mods && g.mods.length)) continue;
        if (g.class === 'rune') { g.tiers = g.mods.map(() => ({ k: 'rune' })); continue; }      // a rune on the body (26 Dec 2026)
        const base = baseOf(g);
        const bimp = new Set();
        const bb = base ? mf.baseByName.get(base) : null;
        for (const mi of (bb || {}).Implicit_Mods || []) {
          if (Number.isInteger(mi) && mi < mf.mods.length) for (const x of mf.modLines(mf.mods[mi], 0).concat(mf.modLines(mf.mods[mi], 1))) bimp.add(shape(x));
        }
        const byLine = new Map();                      // a line's modifiers, in the order the lines stand in (two can write the same one)
        for (const e of sortBy(g.mx || [], (x) => (PARTS.includes(x.part) ? PARTS.indexOf(x.part) : PARTS.length))) {
          for (const t of e.t || []) {
            const info = mf.exact(e.id, base, t);
            if (info) { if (e.part in PART_KIND && info.k !== 'desecrated') info.k = PART_KIND[e.part]; byLine.set(t, (byLine.get(t) || []).concat(info)); }
          }
        }
        const tiers = [];
        const sanct = g.mods.includes('Sanctified');   // every roll multiplied by 0.78 to 1.22 (fits)
        const cleanOf = g.mods.map((m) => m.replace(/\{[^}]*\}/g, '').trim());
        for (const [at, m] of g.mods.entries()) {
          const clean = cleanOf[at], same = byLine.get(clean), nth = (l) => l.filter((x) => x === clean).length;
          // the second of two equal lines (a ring's own +10% and a rolled +10%) is the second one's (26 Dec 2026)
          let info = same ? same[nth(cleanOf) > 1 ? Math.min(nth(cleanOf.slice(0, at)), same.length - 1) : same.length - 1] : null;
          if (!info) info = mf.match(clean, base, sanct);
          if (!info) {
            if (bimp.has(shape(clean))) info = { k: 'implicit' };
            else if (clean.startsWith('Allocates ')) info = { k: 'anoint' };
            else if (clean.startsWith('Bonded:')) info = { k: 'rune' };
            else if (['Corrupted', 'Twice Corrupted', 'Sanctified'].includes(clean)) info = { k: 'corrupted' };   // the item's state
          }
          if (info) {
            if (m.includes('{crafted}')) info = { ...info, k: 'crafted' };
            const o = {}; for (const k of ['k', 'tier', 'of', 'range', 'name']) if (k in info) o[k] = info[k];
            // (Python keeps the info's own key order: k, then the rest as made)
            const ordered = {}; for (const k of Object.keys(info)) if (k in o) ordered[k] = o[k];
            tiers.push(ordered);
          } else tiers.push(null);
        }
        g.tiers = tiers;
      }
    }
    writeJson(p, b);
  }
}

module.exports = { ModFinder, shape, ITEM_CLASS_TAGS, fixMod, tidyMods, handWraps, legacy, gearTiers, statDescriptions };

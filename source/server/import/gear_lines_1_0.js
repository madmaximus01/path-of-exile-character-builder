'use strict';
const fs = require('fs');
const path = require('path');
const { ModFinder, shape } = require('./mod_tiers');
const NOTE = 'its gear on 1.0: ';
const OWN = new Set(['prefix', 'suffix', 'essence', 'desecrated', 'crafted', 'fractured']);
const nums = (l) => (String(l).match(/\d+(?:\.\d+)?/g) || []).map(Number);
const clean = (l) => String(l).replace(/\{[^}]*\}/g, '').trim();
const top = (l) => clean(l).replace(/\((-?\d+(?:\.\d+)?)\s*[-–]\s*(-?\d+(?:\.\d+)?)\)/g, '$2');
const stem = (id) => id.replace(/\d+_*$/, '');
const ELEM = { fire: 'Fire', cold: 'Cold', lightning: 'Lightning' };
const CAST = ['IncreasedCastSpeed', 'IncreasedCastSpeedTwoHand', 'SpellCriticalStrikeChance', 'SpellCriticalStrikeChanceTwoHand', 'SpellCriticalStrikeMultiplier', 'SpellCriticalStrikeMultiplierTwoHand', 'ManaRegeneration', 'ManaRegenerationTwoHand'];
const both = (...a) => a.flatMap((x) => [x, `${x}TwoHand`]);

let F = null;
function finder(data) { return F || (F = new ModFinder(data)); }

// the item's rules: [what the old line looks like, on which items, the most the old one gave (0: read from the line), the 1.0 modifiers to try]
function counterpart(line, tags) {
  const caster = ['wand', 'staff', 'focus', 'trap'].some((t) => tags.has(t)), weapon = tags.has('weapon') || ['bow', 'crossbow', 'talisman'].some((t) => tags.has(t));
  let m;
  if (caster && (m = /^(\d+(?:\.\d+)?)% increased (Spell|Fire|Cold|Lightning|Chaos|Spell Physical) Damage$/i.exec(line))) {
    const el = m[2].toLowerCase(), more = ['MoreSpellDamageOnWeapon', 'MoreSpellDamageOnTwoHandWeapon', 'MoreSpellDamageOnFocus'];
    const own = ELEM[el] ? both(`SpellDamageGainedAs${ELEM[el]}`) : [];
    const lv = ELEM[el] || el === 'chaos' || el === 'spell physical' ? [`Global${ELEM[el] || (el === 'chaos' ? 'Chaos' : 'Physical')}SpellGemsLevelWeaponPrefix`, `Global${ELEM[el] || (el === 'chaos' ? 'Chaos' : 'Physical')}SpellGemsLevelTwoHandWeaponPrefix`] : [];
    return { r: Number(m[1]) / (tags.has('staff') ? 238 : 119), to: [...more, ...own, ...lv, 'GlobalSpellGemsLevelWeaponPrefix', 'GlobalSpellGemsLevelTwoHandWeaponPrefix', 'GlobalSpellGemsLevelFociPrefix', 'LocalIncreasedEnergyShieldPercent', 'IncreasedMana', 'IncreasedManaTwoHandWeapon'], suffix: CAST, kind: 'P' };
  }
  if (weapon && !caster && (m = /^\+(\d+(?:\.\d+)?)% to Critical Hit Chance$/i.exec(line))) return { r: Number(m[1]) / 5, to: ['LocalIncreasedCriticalStrikeChance'], suffix: ['LocalCriticalMultiplier', 'LocalIncreasedAttackSpeed'], kind: 'S' };
  if (weapon && !caster && /^\d+% increased (Fire|Cold|Lightning) Damage$/i.test(line)) return { r: 0.8, to: both('WeaponElementalDamage').concat('WeaponElementalDamageOnTwohandWeapon'), suffix: [], kind: 'P' };
  if (weapon && (m = /^(\d+)% increased Stun Duration$/i.exec(line))) return { r: Number(m[1]) / 30, to: ['StunDamageIncrease'], suffix: ['LocalCriticalMultiplier', 'LocalIncreasedAttackSpeed', 'LifeGainedFromEnemyDeath'], kind: 'S' };
  if (tags.has('armour') && (m = /^(\d+)% increased (Armour|Evasion Rating|Energy Shield|Armour and Evasion|Armour and Energy Shield|Evasion and Energy Shield)$/i.exec(line))) {
    return { r: Number(m[1]) / 110, to: ['LocalIncreasedEnergyShieldPercent', 'LocalIncreasedPhysicalDamageReductionRatingPercent', 'LocalIncreasedEvasionRatingPercent', 'LocalIncreasedArmourAndEvasion', 'LocalIncreasedArmourAndEnergyShield', 'LocalIncreasedEvasionAndEnergyShield', 'IncreasedLife', 'IncreasedMana'], suffix: [], kind: 'P' };
  }
  if ((m = /^\+(\d+) to Level of all Attack Skills$/i.exec(line)) && Number(m[1]) > 3) return { r: 1, to: ['GlobalMeleeSkillGemLevelTwoHandWeapon', 'GlobalMeleeSkillGemLevelWeapon', 'GlobalProjectileSkillGemLevelWeapon', 'GlobalProjectileSkillGemLevelTwoHandWeapon'], suffix: [], kind: 'S', most: Number(m[1]) };
  if (tags.has('amulet') && (m = /^(\d+)% increased Critical Hit Chance for Attacks$/i.exec(line))) return { r: Number(m[1]) / 38, to: ['CriticalStrikeChance'], suffix: [], kind: 'S' };
  if (tags.has('amulet') && (m = /^(\d+)% increased Critical Damage Bonus for Attack Damage$/i.exec(line))) return { r: Number(m[1]) / 39, to: ['CriticalMultiplier'], suffix: [], kind: 'S' };
  if (tags.has('amulet') && (m = /^\+(\d+) to (Armour|Evasion Rating)$/i.exec(line))) return { r: 0.8, to: [/armour/i.test(m[2]) ? 'IncreasedPhysicalDamageReductionRatingPercent' : 'IncreasedEvasionRatingPercent', 'IncreasedLife'], suffix: [], kind: 'P' };
  if (tags.has('amulet') && (m = /^(\d+)% increased Energy Shield$/i.exec(line))) return { r: 1, to: ['IncreasedEnergyShieldPercent'], suffix: [], kind: 'P' };
  if (tags.has('bow') && (m = /^Bow Attacks fire (an|\d) additional Arrows?$/i.exec(line))) return { r: (Number(m[1]) || 1) / 2, to: ['AdditionalArrowChance'], suffix: ['LocalIncreasedAttackSpeed'], kind: 'S' };
  if (/^\+\d+ to Level of all Skills$/i.test(line) && !tags.has('amulet')) return { r: 0.4, to: caster ? ['GlobalSpellGemsLevelWeaponPrefix', 'GlobalSpellGemsLevelTwoHandWeaponPrefix', 'GlobalSpellGemsLevelFociPrefix'] : ['GlobalMeleeSkillGemLevelWeapon', 'GlobalMeleeSkillGemLevelTwoHandWeapon', 'GlobalProjectileSkillGemLevelWeapon'], suffix: [], kind: caster ? 'P' : 'S' };
  if (tags.has('amulet') && (m = /^\+(\d+) to Level of all (Fire|Cold|Lightning|Chaos|Physical) Spell Skills$/i.exec(line))) return { r: Number(m[1]) / 3, to: ['GlobalSpellGemsLevel'], suffix: [], kind: 'S' };
  if (tags.has('armour') && (m = /^\+(\d+) to Stun Threshold$/i.exec(line))) return { r: 0.6, to: ['IncreasedLife', 'IncreasedMana', 'LocalIncreasedEnergyShield'], suffix: [], kind: 'P' };
  if (tags.has('gloves') && (m = /^(\d+)% increased Critical Damage Bonus$/i.exec(line))) return { r: Number(m[1]) / 34, to: ['CriticalStrikeChance'], suffix: ['IncreasedAttackSpeed'], kind: 'S' };
  // a staff or wand of one element with the levels of another: the levels of all spells
  if (caster && (m = /^\+(\d+) to Level of all (Fire|Cold|Lightning|Chaos|Physical) Spell Skills$/i.exec(line))) return { r: Number(m[1]) / (tags.has('staff') ? 7 : 5), to: ['GlobalSpellGemsLevelWeaponPrefix', 'GlobalSpellGemsLevelTwoHandWeaponPrefix', 'GlobalSpellGemsLevelFociPrefix'], suffix: [], kind: 'P', wrong: true };
  return null;
}
// the same modifier in the words it has on this kind of item
function rightWords(line, tags) {
  const weapon = tags.has('weapon') || ['bow', 'crossbow', 'talisman'].some((t) => tags.has(t));
  let m;
  if (!weapon && ['ring', 'amulet', 'quiver', 'gloves'].some((t) => tags.has(t)) && (m = /^Adds (\d+) to (\d+) (Physical|Fire|Cold|Lightning) Damage$/i.exec(line))) return `Adds ${m[1]} to ${m[2]} ${m[3]} ${m[3] === 'Physical' ? 'Damage' : 'damage'} to Attacks`;
  if (weapon && (m = /^Adds (\d+) to (\d+) (Physical|Fire|Cold|Lightning) damage to Attacks$/i.exec(line))) return `Adds ${m[1]} to ${m[2]} ${m[3]} Damage`;
  if (!weapon && (m = /^Leeches (\d+(?:\.\d+)?)% of Physical Damage as (Life|Mana)$/i.exec(line))) return `Leech ${m[1]}% of Physical Attack Damage as ${m[2]}`;
  if (weapon && (m = /^Leech (\d+(?:\.\d+)?)% of Physical Attack Damage as (Life|Mana)$/i.exec(line))) return `Leeches ${m[1]}% of Physical Damage as ${m[2]}`;
  return null;
}

// a base's own modifiers: stem -> its tiers it can roll, and every wording with the most one of them gives
const memo = new Map();
function poolOf(f, base) {
  if (memo.has(base)) return memo.get(base);
  const tags = f.itemTags(base), roll = new Map(), fams = new Map(), most = new Map(), jewellery = ['ring', 'amulet', 'belt'].some((t) => tags.has(t));
  for (const m of f.mods) {
    if (![1, 28].includes(m.Domain) || ![1, 2].includes(m.GenerationType)) continue;
    const rolls = m.Domain === 1 && f.canRoll(m, tags);
    const other = !rolls && (f.canRoll(m, tags) || m.IsEssenceOnlyModifier || /^(Essence|Alloy|Genesis)|Genesis|Influence|Essence/.test(m.Id) || (jewellery && m.SpawnWeight_Tags.some((t, k) => m.SpawnWeight_Values[k] > 0 && /^(genesis_tree|breach_desecration)/.test(f.tag[t]))));
    if (!rolls && !other) continue;
    if (rolls) { const s = stem(m.Id); if (!roll.has(s)) roll.set(s, []); roll.get(s).push(m); }
    for (const l of f.modLines(m, 1).flatMap((x) => x.split('\n'))) { const k = shape(l), fm = m.Families.join(), v = nums(l); if (!fams.has(k)) fams.set(k, new Map()); const had = fams.get(k).get(fm) || []; fams.get(k).set(fm, v.map((x, q) => Math.max(x, had[q] || 0))); }
  }
  // a wording's most: two modifiers of different families can add up in one line (110% energy shield and the 42% of the one with life)
  for (const [k, x] of fams) { const l = [...x.values()].sort((a, b) => (b[0] || 0) - (a[0] || 0)); most.set(k, l[0].map((v, q) => v + ((l[1] || [])[q] || 0))); }
  for (const l of roll.values()) l.sort((a, b) => a.Level - b.Level);
  // spell levels of an element the base cannot roll (a corruption can give +1 of any)
  const wrongLevels = new Set(), can = new Set([...roll.values()].flat().flatMap((m) => f.modLines(m, 1)).map(shape));
  for (const e of ['Fire', 'Cold', 'Lightning', 'Chaos', 'Physical']) { const k = shape(`+1 to Level of all ${e} Spell Skills`); if (!can.has(k)) wrongLevels.add(k); }
  // a wording's own place under 1.0: prefix or suffix, and its families
  const place = new Map();
  for (const m of [...roll.values()].flat()) for (const l of f.modLines(m, 1)) if (!place.has(shape(l))) place.set(shape(l), m);
  const implicit = new Set((f.baseByName.get(base).Implicit_Mods || []).filter((i) => f.mods[i]).flatMap((i) => f.modLines(f.mods[i], 1)).map(shape));
  const o = { tags, roll, most, jewellery, wrongLevels, place, implicit };
  memo.set(base, o);
  return o;
}
// the tier of a modifier as good in its range as r of the best, that the level can have; the line with a number of that tier
function take(f, pool, name, r, cap, most) {
  const all = pool.roll.get(name);
  if (!all) return null;
  const lead = (m, at) => nums(f.modLines(m, at)[0])[0], best = lead(all[all.length - 1], 1), want = Math.min(1, Math.max(0, r)) * best;
  let pick = null;
  for (const m of all) if (m.Level <= cap && Math.min(lead(m, 0), lead(m, 1)) <= want + 1e-6 && (!most || lead(m, 1) <= most)) pick = m;
  if (!pick) pick = all[0].Level <= Math.max(cap, 1) ? all[0] : null;
  if (!pick) return null;
  const lo = lead(pick, 0), hi = lead(pick, 1), v = Math.round(Math.min(hi, Math.max(lo, want)));
  return { m: pick, lines: f.modLines(pick, 1).map((l, i) => (i ? l : l.replace(/\d+(?:\.\d+)?/, String(v)))) };
}

const baseOf = (f, g) => [g.base, g.name].filter(Boolean).map((n) => [n, n.replace(/^(Runemastered|Runeforged|Superior|Exceptional)\s+/, '')]).flat().find((n) => f.baseByName.has(n));
// what an item holds under 1.0: how many prefixes and suffixes, their families, the wordings
function holds(f, pool, base, lines) {
  const fam = new Set(), n = { P: 0, S: 0 }, seen = new Set(), said = new Set();
  for (const l of lines) {
    const i = f.match(top(l), base), k = shape(top(l)), own = pool.place.get(k), m = own || (i && f.byid.get(i.id)) || null;
    said.add(k);
    if (m && (own || ['prefix', 'suffix', 'essence', 'desecrated'].includes(i.k))) { m.Families.forEach((x) => fam.add(x)); if (!seen.has(m.Id)) { seen.add(m.Id); n[m.GenerationType === 1 ? 'P' : 'S']++; } }
  }
  return { fam, n, said };
}

function gearLines1_0({ data, dir, slugs = null, write, log = () => {}, stageLevel, report = null }) {
  const res = { builds: 0, swapped: 0, off: 0, lowered: 0, words: 0 };
  if (!data || !fs.existsSync(path.join(data, 'raw', 'tables', 'English', 'Mods.json'))) return res;
  const f = finder(data);
  const ixFile = path.join(dir, 'index.json');
  const list = slugs ? [...slugs] : (fs.existsSync(ixFile) ? JSON.parse(fs.readFileSync(ixFile, 'utf8')).map((e) => e.slug) : []);
  for (const slug of list) {
    const bf = path.join(dir, `${slug}.json`);
    if (!fs.existsSync(bf)) continue;
    const b = JSON.parse(fs.readFileSync(bf, 'utf8'));
    if (/^(pob|yt)-/.test(slug) && /^[1-9]/.test(String(b.patch || ''))) continue;       // a real character of 1.0
    const real = /^(pob|yt)-/.test(slug);                  // (a real character of an older patch: its lines can hold its runes' numbers too)
    let ch = false;
    for (const st of b.stages || []) {
      const cap = stageLevel ? stageLevel(st) : 100;
      for (const g of st.gear || []) {
        if (g.unique || g.class === 'rune' || !Array.isArray(g.mods)) continue;
        const sanct = g.mods.includes('Sanctified');       // (its rolls are up to 22% higher: numbers stay)
        const base = baseOf(f, g);
        if (!base) continue;
        const pool = poolOf(f, base), tags = pool.tags;
        if (['flask', 'life_flask', 'mana_flask', 'charm', 'utility_flask', 'jewel'].some((t) => tags.has(t)) || /^(Runeforged )?Fists of Stone$/i.test(g.name) || (tags.has('gloves') && g.mods.some((l) => /player levels|^Attacks Gain \d+% of Damage as Extra|more Global Evasion Rating/i.test(clean(l))))) continue;      // (hand wraps have modifiers of their own)
        const kindOf = (l) => { const i = f.match(top(l), base); return i && f.byid.get(i.id) ? { k: i.k, m: f.byid.get(i.id) } : { k: i && i.k, m: null }; };
        const jobs = [], keep = [], ofRune = new Set(String(g.pob || '').split('\n').filter((x) => x.startsWith('{enchant}{rune}')).map((x) => x.slice(15)));      // (the lines its text gives to its runes)
        g.mods.forEach((l0, i) => {
          if (typeof l0 !== 'string' || l0.includes('\n')) { keep.push(l0); return; }
          const l = top(l0), t = (g.tiers || [])[i] || f.match(l, base), part = ((g.mx || []).find((e) => (e.t || []).some((x) => clean(x) === clean(l0))) || {}).part;
          const rune = ofRune.has(l0) || /\{(rune|enchant|implicit)\}/.test(l0) || /^(implicit|rune|enchant|corrupt)/i.test(part || '') || (part !== 'explicit' && t && ['rune', 'implicit', 'corrupted', 'anoint'].includes(t.k)) || pool.implicit.has(shape(l)), have = pool.most.get(shape(l));
          if (rune) { keep.push(l0); return; }
          const w = have && !/^Leeches/i.test(l) ? null : rightWords(l, tags);
          if (w) { jobs.push({ i, l0, w }); keep.push(w); return; }
          const q = pool.jewellery ? 1 + (Number(g.quality) || (/breach/i.test(base) ? 50 : 20)) / 100 : 1.0;
          const over = have && nums(l).some((v, z) => v > Math.floor((have[z] || 0) * q) + 0.5 && v > (have[z] || 0) * q * 1.1) && !real && !sanct;
          const cp = !have || over ? counterpart(l, tags) : null;
          if (cp && cp.wrong && have && !pool.wrongLevels.has(shape(l))) { /* it can have these levels: only the number is high */ jobs.push({ i, l0, low: have.map((x) => Math.floor(x)) }); keep.push(l0); return; }
          if (cp) { jobs.push({ i, l0, cp }); return; }
          const kind = kindOf(l0).k;
          if (over && kind !== 'combined' && !/increased maximum Energy Shield$/i.test(l)) {      // (that one is a rune's on armour)
             jobs.push({ i, l0, low: have.map((x) => Math.floor(x * q + 1e-6)) }); keep.push(l0); return; }
          if (!have && t && OWN.has(t.k) && report) report.push({ slug, patch: b.patch, slot: g.slot, base, line: l0, t });
          keep.push(l0);
        });
        if (!jobs.length) continue;
        // what the item holds under 1.0 already: its prefixes, its suffixes and the families they take
        const { fam, n, said } = holds(f, pool, base, keep);
        const max = String(g.rarity || '').toLowerCase() === 'magic' ? 1 : 3, change = new Map();
        // (skill levels first: they have one line to become, and a damage line that can become several took it, 29 Dec 2026)
        const first = (j) => (j.cp && /to Level of all/i.test(j.l0) ? 0 : 1), order = [...jobs].sort((x, y) => first(x) - first(y) || x.i - y.i);
        for (const j of order) {
          if (j.w) { change.set(j.i, [j.w]); res.words++; continue; }
          if (j.low) { let z = 0; const l = top(j.l0).replace(/\d+(?:\.\d+)?/g, (x) => { const m = j.low[z++]; return m !== undefined && Number(x) > m ? String(m) : x; }); change.set(j.i, [l]); res.lowered++; continue; }
          let got = null, side = null;
          const free = j.cp.kind === 'S' || (/increased .*Damage$/i.test(top(j.l0)) && !order.slice(0, order.indexOf(j)).some((x) => x.id));
          for (const [kind, names] of [[j.cp.kind, j.cp.to], ['S', j.cp.suffix]]) {
            if (got || (n[kind] >= max && !(free && kind === j.cp.kind))) continue;
            for (const name of names) {
              const x = take(f, pool, name, j.cp.r, cap, j.cp.most);
              if (!x || x.m.Families.some((y) => fam.has(y)) || x.lines.some((y) => said.has(shape(y)))) continue;
              got = x; side = kind; break;
            }
          }
          if (!got && /Attack Skills$/i.test(j.l0)) { change.set(j.i, [top(j.l0).replace(/\d+/, ['bow', 'crossbow', 'talisman', 'staff', 'warstaff', 'two_hand_weapon'].some((t) => tags.has(t)) ? '3' : '2')]); res.lowered++; continue; }
          if (!got) { change.set(j.i, []); res.off++; continue; }
          got.m.Families.forEach((x) => fam.add(x)); got.lines.forEach((x) => said.add(shape(x))); n[side]++;
          change.set(j.i, got.lines); j.id = got.m.Id; res.swapped++;
        }
        const pob = typeof g.pob === 'string' ? g.pob.split('\n') : null;
        for (const j of jobs) {
          const to = change.get(j.i), was = clean(j.l0);
          if (pob) { const at = pob.findIndex((x) => clean(x) === was || top(x) === top(j.l0)); if (at >= 0) pob.splice(at, 1, ...to); }
          if (Array.isArray(g.mx)) g.mx = g.mx.flatMap((e) => ((e.t || []).some((x) => clean(x) === was) ? [] : [e]));
          (g.was1_0 = g.was1_0 || []).push([was, to.join(' / ')]);
        }
        const mods = g.mods.flatMap((l, i) => (change.has(i) ? change.get(i) : [l]));
        g.mods = mods; if (pob) g.pob = pob.join('\n');
        delete g.tiers;                                  // gear_tiers makes them again
        ch = true;
      }
    }
    // the note, from what the items keep (so a repeat run says the same)
    const pairs = new Map();
    for (const st of b.stages || []) for (const g of st.gear || []) for (const [a, z] of g.was1_0 || []) {
      const s = (x) => x.replace(/^\+?\d+(?:\.\d+)?%? (?:to )?/, '').replace(/\d+(?:\.\d+)?% /g, '% ').replace(/^Causes % /, '');
      if (s(a) === s(z) || /^Adds|^Leech/.test(a)) continue;
      if (!pairs.has(s(a))) pairs.set(s(a), new Set());
      pairs.get(s(a)).add(z ? s(z.split(' / ')[0]) : '');
    }
    if (pairs.size) {
      const say = NOTE + `1.0 took some modifiers off gear, so look for these instead: ${[...pairs].map(([a, z]) => { const t = [...z].filter(Boolean); return `"${a}" is now ${t.length ? t.map((x) => `"${x}"`).join(' or ') : 'gone'}`; }).join('; ')}`;
      const k = (b.problems || []).findIndex((p) => String(p).startsWith(NOTE));
      if (k < 0) { b.problems = [...(b.problems || []), say]; ch = true; } else if (b.problems[k] !== say) { b.problems[k] = say; ch = true; }
    }
    if (ch) { res.builds++; write(bf, b); }
  }
  log(`build fixes: gear brought to 1.0's modifiers in ${res.builds} builds: ${res.swapped} lines swapped, ${res.off} taken off, ${res.lowered} lowered, ${res.words} reworded`);
  return res;
}
module.exports = { gearLines1_0, NOTE, finder, poolOf, take, holds, baseOf, top };

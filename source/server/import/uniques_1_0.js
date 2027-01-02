'use strict';
const fs = require('fs');
const path = require('path');
const { GEM_NEEDS } = require('./maxroll');      // (the item level each level of a gem asks for)

// bases 1.0 renamed, as GGG's own list gives them (data/patch_1_0.json "renamed": pathofexile2.com/news/1420, 11 Dec
// 2026). Only these: a base 1.0 dropped without a named successor keeps the guide's name (no guessing by stats).
const BASES = {
  'Ancient Greatblade': 'Chieftain Sword',
  'Sword Spear': 'Bladed Spear',
  'Armoured Cap': 'Plumed Cap',
  'Armoured Vest': 'Adorned Coat',
  'Wyrm Quarterstaff': 'Aeonic Quarterstaff',
  'Plated Raiment': "Scholar's Raiment",
};

// a line that stands for the copy's own pick, not a fixed line: "3 random socket modifiers", "A random Custom Desecrated
// modifier", "+(1-3) to Level of all Random skill Skills", "as though it was a random socketable equipment type"; fixed
// lines that only say "random" (The Flesh Poppet's "Copy a random Modifier ...", Hateforge's "Gain a random Charge") are not
const META = /\(Hidden\)|^(a|an|\d+|two|three|four) random\b|^random stat penalty|random notable|level of (all )?random|random socketable equipment type|one of:|socket modifiers|custom desecrated|desecrated (prefix|suffix)|^list of mods$|azmeri spirit/i;
// the picks that make a whole copy its own ("3 random socket modifiers", "A random Custom Desecrated modifier"): its lines
// past the fixed ones are never taken off
const PICKS = /^(a|an|\d+|two|three|four) random\b|random notable|^random stat penalty|one of:|socket modifiers|custom desecrated|desecrated (prefix|suffix)|^list of mods$|azmeri spirit/i;
const KEEP = /^(corrupted$|twice corrupted$|mirrored|bonded:|allocates |socketed |grants skill|legacy of |unidentified)|per socket filled|\bmage's legac|^[A-Z][\w ]+: \d|^\+\d+ to level of all [\w ]+ skills$/i;   // a skill level line not on the item: an older patch's corruption, kept
const KEEP_START = /^(corrupted$|twice corrupted$|mirrored|bonded:|allocates |socketed |grants skill|legacy of |unidentified)/i;
const CORRUPT = /^(twice )?corrupted$/i;
const NUMS = /\((-?\d+(?:\.\d+)?)[-–](-?\d+(?:\.\d+)?)\)|(-?\d+(?:\.\d+)?)/g;

const plain = (s) => (s || '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/<[^>]+>/g, '');
const trimChars = (s, chars) => { let a = 0, b = s.length; while (a < b && chars.includes(s[a])) a++; while (b > a && chars.includes(s[b - 1])) b--; return s.slice(a, b); };

// a modifier line with its numbers taken out ("+13 to all Attributes" and "+(7-13) to all Attributes" are one line);
// "reduced"/"less" read as "increased"/"more" (the same as tools/audit_builds.py's shape)
function shape(line) {
  let s = plain(line).toLowerCase();
  s = s.replace(/\(-?\d+(?:\.\d+)?[-–]-?\d+(?:\.\d+)?\)/g, '#').replace(/-?\d+(?:\.\d+)?/g, '#');
  s = s.split('reduced').join('increased').split(' less ').join(' more ').split('+#').join('#').split('-#').join('#');
  s = s.replace(/spirit of the [a-z' ]+? for/g, 'spirit of the # for');
  return trimChars(s.replace(/\s+/g, ' '), ' .');
}
// the same line worded a little differently by a planner or an older patch: "Conversion"/"Converted", "inflict"/"cause"
// ("chance to inflict Bleeding" is 1.0's "chance to cause Bleeding"), "Lowest Resistances"/"Lowest Resistance"
const SYN = [[/\bcharm slots\b/g, 'charm slot'], [/\bconversion\b/g, 'converted'], [/\binflict\b/g, 'cause'], [/\bresistances\b/g, 'resistance']];
const shapeSyn = (line) => SYN.reduce((s, [a, b]) => s.replace(a, b), shape(line));

// every line a rune, soul core or idol gives, on any kind of item (web/tree/engine/rune_effects.json, the game's tables):
// on a copy that has runes and no item text, such a line may be the rune's, so it stays
let RUNE_SHAPES = null;
const runeLines = new Map(), slugOf = (x) => String((x && x.name) || x).toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-');      // (each rune's own lines, by its name)
function runeShapes(site) {
  if (RUNE_SHAPES) return RUNE_SHAPES;
  RUNE_SHAPES = new Set();
  try {
    const r = JSON.parse(fs.readFileSync(path.join(site, 'engine', 'rune_effects.json'), 'utf8')).runes || {};
    for (const [n, rows] of Object.entries(r)) for (const [, lines] of rows) for (const l of lines) { const k = slugOf(n); RUNE_SHAPES.add(shapeSyn(l)); if (!runeLines.has(k)) runeLines.set(k, new Set()); runeLines.get(k).add(shapeSyn(l)); }
  } catch { /* none */ }
  return RUNE_SHAPES;
}
// the plain "Guiding Palm" of older planners is one of three uniques by its element (the game split them in 0.2.1)
const PALMS = [[/cold|freezing/i, 'Guiding Palm of the Eye'], [/lightning|tempest/i, 'Guiding Palm of the Mind'], [/fire|meteoric/i, 'Guiding Palm of the Heart']];
function palmName(g) {
  const text = (g.mods || []).join('\n');
  const hit = PALMS.find(([re]) => /Guided \w+ Shrine/.test(text) ? re.test((text.match(/Guided (\w+) Shrine/) || [])[1]) : re.test(text));
  return hit ? hit[1] : null;
}

// the numbers in a build's line, signed: "13% reduced" is -13
function numbers(line) {
  const v = (plain(line).match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  if (/\b(reduced|less)\b/i.test(line) && v.length) v[0] = -Math.abs(v[0]);
  return v;
}

// the number ranges in a 1.0 line: "(7-13)" -> [7, 13], "27" -> [27, 27]
function ranges(text) {
  const out = [];
  for (const m of plain(text).matchAll(NUMS)) {
    if (m[3] !== undefined) out.push([Number(m[3]), Number(m[3])]);
    else { const a = Number(m[1]), b = Number(m[2]); out.push([Math.min(a, b), Math.max(a, b)]); }
  }
  if (/\b(reduced|less)\b/i.test(text) && out.length && out[0][0] >= 0) out[0] = [Math.min(-out[0][0], -out[0][1]), Math.max(-out[0][0], -out[0][1])];
  return out;
}

const sameRanges = (a, b) => a.length === b.length && a.every((x, i) => x[0] === b[i][0] && x[1] === b[i][1]);

function fmt(v, like) {
  if (like.includes('.') && v !== Math.trunc(v)) return v.toFixed(like.split('.')[1].length);
  return String(Math.round(v));
}

// the 1.0 line with its ranges filled in: vals are signed, one per number in the line
function fromRef(ref, vals) {
  let out = '', pos = 0, k = 0;
  for (const m of ref.matchAll(NUMS)) {
    out += ref.slice(pos, m.index);
    const v = k < vals.length ? vals[k] : null;
    if (m[3] !== undefined) out += m[3];
    else out += v !== null ? fmt(Math.abs(v), m[1]) : m[0];
    k++;
    pos = m.index + m[0].length;
  }
  let line = out + ref.slice(pos);
  // a value on the other side of zero turns the word ("(-10-10)% increased" with -10 reads "10% reduced")
  if (vals.length && vals[0] !== null && vals[0] < 0 && /\b(increased|more)\b/.test(line)) {
    line = /\bincreased\b/.test(line) ? line.replace(/\bincreased\b/, 'reduced') : line.replace(/\bmore\b/, 'less');
  } else if (vals.length && vals[0] !== null && vals[0] > 0 && /\b(reduced|less)\b/.test(line)) {
    line = /\breduced\b/.test(line) ? line.replace(/\breduced\b/, 'increased') : line.replace(/\bless\b/, 'more');
  }
  return line;
}

const midValues = (ref) => ranges(ref).map(([a, b]) => {
  const m = (a + b) / 2;
  return a !== Math.trunc(a) || b !== Math.trunc(b) ? m : Math.sign(m) * Math.round(Math.abs(m));
});

// runeOk: the line may be a rune's of the same wording (a copy with runes and no item text or modifier list to tell)
function clampValues(line, ref, runeOk = true) {
  const v = numbers(line), rg = ranges(ref);
  if (v.length !== rg.length) return null;
  const out = [];
  let changed = false;
  for (let i = 0; i < v.length; i++) {
    const x = v[i], [a, b] = rg[i];
    const tol = Number.isInteger(a) && Number.isInteger(b) ? 0.51 : 0.005;   // rounding; "(0.3-0.5)" has none to spare
    if (a - tol <= x && x <= b + tol) out.push(x);
    else if (a - tol <= -x && -x <= b + tol) { out.push(-x); changed = true; }   // "+40" where 1.0 reads "-(5-10)": the other way
    else if (runeOk && a > 0 && x > 0 && x < a * 0.5) return null;   // far under the 1.0 range: a rune's line of the same wording
    else { out.push(Math.min(Math.max(x, a), b)); changed = true; }
  }
  return changed ? out : null;
}

const CONN_REF = /\b(and|or|when|an|a|the|to|of|with|by|per|also|among|equal to)$/i;
const CONN_COPY = /\b(and|or|when|an|a|the|count|to|of|while|for|with|by|in|per|also|among|equal to|gain|gains)$/i;

// the 1.0 item's lines. One entry of the Items data can hold several lines (Blood of the Warrior's three) or one line
// stored wrapped (Olrovasara's "... equal to" + "the enemy's Power ..."): a piece is joined to the one before when it
// starts in lower case or the one before ends mid-sentence. An entry with a pick in it (META) is left out whole. The Flesh
// Poppet's "Copy a random Modifier ..." is a fixed line, not a pick. "(4.1)" reads 4.1. A few entries lost their start in the
// Items data (Nebuloch's "Endurance Charge to gain ..."): never added.
function refLines(lines) {
  const out = [];
  for (const l of lines || []) {
    if (typeof l !== 'string' || !l.trim()) continue;
    const pieces = [];
    for (let x of l.split('\n').map((s) => s.trim()).filter(Boolean)) {
      x = x.replace(/\((-?\d+(?:\.\d+)?)\)/g, '$1');
      if (pieces.length && (/^[a-z]/.test(x) || CONN_REF.test(pieces[pieces.length - 1]))) pieces[pieces.length - 1] += ' ' + x;
      else pieces.push(x);
    }
    if (pieces.length > 1 && pieces.some((x) => META.test(x))) continue;
    out.push(...pieces.filter((x) => !/^(Endurance|Frenzy|Power) Charges? to /.test(x)));
  }
  return out;
}

// one unique item: { mods, calculator, notes } or null when nothing changes
// opt.runes: rune line shapes (see runeShapes); opt.older: lines older versions of the item had and 1.0 does not (the Items
// data's "older", from the wiki's legacy variant tables)
function updateItem(g, refImp, refMod, opt = {}) {
  let mods = (g.mods || []).filter((m) => typeof m === 'string');
  if (!mods.length) return null;
  const pob = g.pob || '';
  // corrupted: the guide says so, or the copy holds a line one of this unique's Vaal cultivations gives and its own lines
  // do not (the Items data's "vaal": Saitha's Spear's "Culling Strike against Bleeding Enemies"): it stays as it is
  // (a line that is also the item's own pick does not count: Atziri's Splendour's "... as though it was also Gloves")
  const ownShapes = new Set([...refImp, ...refMod].map(shapeSyn));
  const ownPicks = [...refImp, ...refMod].filter((r) => /\brandom\b/i.test(r)).map((r) => shapeSyn(r).split(/\brandom\b/)[0].trim())
    .filter((x) => x.length >= 12);
  const corrupted = mods.some((m) => CORRUPT.test(m.trim())) || /^(Twice )?Corrupted\s*$/m.test(pob)
    || mods.some((m) => (opt.vaal || new Set()).has(shapeSyn(m)) && !ownShapes.has(shapeSyn(m))
      && !ownPicks.some((x) => shapeSyn(m).startsWith(x.replace(/\s+(a|an)$/, ''))));
  // the charm's or flask's own effect while active (Stone Charm's "Cannot be Stunned") is the item's too
  const buffShapes = new Set((opt.buff || []).map(shapeSyn));
  // [line, implicit]: a unique's implicits are its 1.0 base's (the Items data takes them from the game tables)
  const refs = [...refImp.filter((r) => !META.test(r)).map((r) => [r, true]), ...refMod.filter((r) => !META.test(r)).map((r) => [r, false])];
  if (!refs.length) return null;
  const rs = new Map();
  for (const [r] of refs) if (!rs.has(shapeSyn(r))) rs.set(shapeSyn(r), r);
  // the item text's line of each mod line, with its {tags}
  const plines = pob ? pob.split('\n') : [];
  const tagged = new Map(), every = new Map();
  plines.forEach((pl, i) => {
    const t = /^((?:\{[^}]*\})*)(.*)$/s.exec(pl);
    const key = t[2].trim();
    if (!tagged.has(key)) tagged.set(key, [i, t[1]]);
    if (!every.has(key)) every.set(key, []);
    every.get(key).push([i, t[1]]);
  });
  // a line the guide's site wrapped in two ("... Contributes to Flammability and" + "Magnitude of Ignites")
  const joined = [], second = new Map();
  let wrapped = false;                 // two pieces that are one 1.0 line (The Flame of Hope's "... Spread to other" + "Enemies that stay ..."): shown as one
  for (let k = 0; k < mods.length;) {
    if (k + 1 < mods.length && !rs.has(shapeSyn(mods[k])) && (CONN_COPY.test(mods[k].trim()) || rs.has(shapeSyn(mods[k] + ' ' + mods[k + 1])))) {
      const j = mods[k].trim() + ' ' + mods[k + 1].trim();
      wrapped = wrapped || rs.has(shapeSyn(j));
      joined.push(j);
      const h0 = tagged.get(mods[k].trim()), h1 = tagged.get(mods[k + 1].trim());
      if (h0) {
        if (!tagged.has(j)) tagged.set(j, h0);
        if (h1) second.set(j, h1[0]);
      }
      k += 2;
    } else { joined.push(mods[k]); k++; }
  }
  mods = joined;
  // each copy line -> the 1.0 line it is; a shape the item has twice (Snakepit's implicit and its explicit Cast Speed) is
  // shared out between the copy's lines
  const byShape = new Map();
  for (const [r] of refs) { const k = shapeSyn(r); if (!byShape.has(k)) byShape.set(k, []); if (!byShape.get(k).includes(r)) byShape.get(k).push(r); }
  const matched = new Map(), used = new Set();
  for (const m of mods) {
    const s = shapeSyn(m);
    const list = byShape.get(s) || byShape.get(s.replace(/charges\b/g, 'charge')) || byShape.get(s.replace(/charge\b/g, 'charges'));
    if (!list) continue;
    // the one its numbers are nearest (Icefang Orbit's "Adds 7 to 12" is its modifier, not the ring's "Adds 1 to 4";
    // Andvarius' old "84% increased Rarity" its 50-70% modifier, not the ring's 6-15%)
    const v = numbers(m);
    const far = (x) => { const rg = ranges(x); return v.length !== rg.length ? 1e9 : v.reduce((t, n, i) => t + Math.max(0, rg[i][0] - n, n - rg[i][1]), 0); };
    const free = list.filter((x) => !used.has(x));
    const r = free.length ? free.reduce((a, b) => (far(b) < far(a) ? b : a)) : list[list.length - 1];
    used.add(r);
    matched.set(m, r);
  }
  const missing = refs.filter(([r]) => !used.has(r));
  // a 1.0 item with random lines ("custom Desecrated Modifiers", "one of ...", random socket picks): the copy's lines
  // past its fixed ones are its own picks, never taken off
  const picks = [...refImp, ...refMod].some((r) => META.test(r) && PICKS.test(r));
  // a pick named in a fixed line ("as though it was also a random socketable equipment type": the copy's "... also Gloves"):
  // the copy's line that starts the same stays, the rest of the copy is brought up as usual
  const pickStarts = [...refImp, ...refMod].filter((r) => META.test(r) && !PICKS.test(r) && /\brandom\b/i.test(r))
    .map((r) => shapeSyn(r).split(/\brandom\b/)[0].replace(/\s+(a|an)\s*$/, '').trim()).filter((x) => x.length >= 12);
  const pickLine = (m) => pickStarts.some((x) => shapeSyn(m).startsWith(x));
  // a missing implicit alone does not make a copy old: many planners leave the base's implicit out. A line an older
  // version had and 1.0 dropped does (Icefang Orbit's "chance to Poison on Hit"), even when every 1.0 line is there
  const wasShapes = new Set((Array.isArray(opt.older) ? opt.older : []).map(shapeSyn));
  const knownOld = (m) => !matched.has(m) && wasShapes.has(shapeSyn(m));
  // a line whose roll can be 0 is not shown when it rolled 0 (Ingenuity's "(-10-10)% increased Charm Charges used"): its
  // absence says nothing
  const zeroable = (r) => ranges(r).some(([a, b]) => a <= 0 && b >= 0);
  const oldCopy = (missing.some(([r, imp]) => !imp && !zeroable(r)) || mods.some(knownOld)) && !picks;

  // one its 1.0 base does not have is the old base's (Armoured Vest's ailment threshold on Hyrri's Ire)
  const mxImp = new Set((g.mx || []).filter((x) => x.part === 'implicit').flatMap((x) => x.t || []).map((x) => x.trim()));
  const ix = plines.findIndex((l) => /^Implicits: \d+\s*$/.test(l.trim()));
  if (ix >= 0) for (const l of plines.slice(ix + 1, ix + 1 + +plines[ix].trim().split(' ')[1])) mxImp.add(l.replace(/^(\{[^}]*\})*/, '').trim());
  const baseOld = mods.some((m) => mxImp.has(m.trim()) && !matched.has(m) && !KEEP.test(m));

  // an idol's or rune's line the item text tags, and again untagged (Darkness Enthroned's "Bonded: +9% to Quality of all
  // Skills" and "+9% to quality of all skills"): the socketed item's, not the unique's
  const socketed = new Set([...tagged].filter(([, [, t]]) => /rune|enchant/i.test(t)).map(([k]) => shapeSyn(k.replace(/^Bonded:\s*/i, ''))));
  const runeLine = (m) => socketed.has(shapeSyn(m))
    || (!(g.mx && g.mx.length) && g.runes && g.runes.length && !pob && (opt.runes || new Set()).has(shapeSyn(m)));
  const changes = new Map();   // mod line -> new text, or null to take it off
  const notes = [];
  // one 1.0 line held twice in two wordings ("... Conversion to Cold" and "... Converted to Cold"): the 1.0 wording stays
  if (!corrupted) {
    const groups = new Map();
    for (const m of mods) if (matched.has(m) && !(tagged.get(m.trim()) || [null, ''])[1]) {
      if (!groups.has(matched.get(m))) groups.set(matched.get(m), []);
      groups.get(matched.get(m)).push(m);
    }
    for (const [rsh, ms] of groups) {
      if (ms.length < 2 || new Set(ms.map(shape)).size < 2) continue;
      const r = rsh;
      const keep = ms.find((m) => shape(m) === shape(r)) || ms[0];
      for (const m of ms) if (m !== keep) { changes.set(m, null); notes.push(`taken off: ${m} (twice, worded differently)`); }
    }
  }
  for (const m of mods) {
    const tag = (tagged.get(m.trim()) || [null, ''])[1];
    if (changes.has(m)) continue;
    if (matched.has(m)) {
      // a rune's, enchant's or crafted line the item text tags as such (Tyranny's Grip's Iron Rune "18% increased Physical
      // Damage") is not the unique's own line of that wording: never moved to the unique's range
      if (/rune|enchant|crafted|fractured|desecrated/i.test(tag)) continue;
      const r = matched.get(m);
      // a corrupted copy keeps its numbers, but the game shows every item in its current wording ("inflict Bleeding" is
      // "cause Bleeding" on an old corrupted spear too)
      if (corrupted) {
        if (shape(m) !== shape(r) && !/\(-?\d/.test(m) && numbers(m).length === ranges(r).length
            && /\b(reduced|less)\b/i.test(r) === /\b(reduced|less)\b/i.test(m)) {
          const nw = fromRef(r, numbers(m));
          if (nw !== m) { changes.set(m, nw); notes.push(`${m} -> ${nw}`); }
        }
        continue;
      }
      if (/\(-?\d+(?:\.\d+)?[-–]/.test(m)) {
        if (!sameRanges(ranges(m), ranges(r))) { changes.set(m, r); notes.push(`${m} -> ${r}`); }
        continue;
      }
      // (a rune's only when one it wears gives such a line: Fairgraves' Curse kept its old 20% Ignite Magnitude, 1.0 has 75-100%; 28 Dec 2026)
      let vals = clampValues(m, r, !!(g.runes && g.runes.length && !pob && !(g.mx && g.mx.length)) && g.runes.some((x) => { const l = runeLines.get(slugOf(x)); return !l || l.has(shapeSyn(m)); }));
      const flip = /\b(reduced|less)\b/i.test(r) !== /\b(reduced|less)\b/i.test(m);
      // the same line in an older wording ("Conversion", "Lowest Resistances"): the 1.0 wording, the copy's numbers
      const reworded = shape(m) !== shape(r) && numbers(m).length === ranges(r).length;
      if (vals !== null || (flip && ranges(r).length) || reworded) {
        vals = vals !== null ? vals : numbers(m);
        const nw = fromRef(r, vals);
        if (nw !== m) { changes.set(m, nw); notes.push(`${m} -> ${nw}`); }
      }
    } else if ((oldCopy || (baseOld && mxImp.has(m.trim()))) && !corrupted && !tag && !KEEP.test(m) && !runeLine(m) && !pickLine(m) && !buffShapes.has(shapeSyn(m))) {
      changes.set(m, null);
      notes.push(`taken off: ${m}`);
    }
  }
  const addsImp = [], addsMod = [], itemLevel = +g.ilvl || +(/^Item Level: (\d+)/m.exec(pob || '') || [])[1] || 0;
  if (!corrupted) {
    for (const [r, imp] of missing) {

      // card shows the base's implicit from the Items data, and one added here would read as a second roll
      if (imp && (!mxImp.size || (!oldCopy && !baseOld))) continue;
      if (ranges(r).some(([a, b]) => a < 0 && b > 0)) continue;   // "(-10-10)% increased ...": no sensible middle
      // (the level of a skill an item gives is no roll: the level the build has it at, else what the item's own level gives. Siren's Scales came
      // back at 11 of 20 with its gloves, and an export and import cost 4% of the hits a build can take; 28 Dec 2026)
      const skill = /^Grants Skill: Level \(\d+-(\d+)\) (.+)$/.exec(r), at = skill && ((opt.levels || {})[skill[2]] || (itemLevel ? GEM_NEEDS.filter((n) => n <= itemLevel).length : 0));
      const line = fromRef(r, at ? [Math.min(+skill[1], at)] : midValues(r));
      (imp ? addsImp : addsMod).push(line);
      notes.push(`added: ${line}`);
    }
  }
  if (!changes.size && !addsImp.length && !addsMod.length && !wrapped) return null;
  // the mods list: implicit lines go after the item's own implicits, explicit ones before "Corrupted"
  const outMods = [];
  for (const m of mods) {
    if (changes.has(m)) { if (changes.get(m) !== null) outMods.push(changes.get(m)); } else outMods.push(m);
  }
  if (addsImp.length) {
    const impShapes = new Set(refImp.map(shape));
    let k = 0;
    while (k < outMods.length && (impShapes.has(shape(outMods[k])) || (KEEP_START.test(outMods[k]) && !CORRUPT.test(outMods[k])))) k++;
    outMods.splice(k, 0, ...addsImp);
  }
  if (addsMod.length) {
    let k = outMods.findIndex((x) => /^(twice )?corrupted$|^mirrored$/i.test(x));
    if (k < 0) k = outMods.length;
    outMods.splice(k, 0, ...addsMod);
  }
  // the item text (the calculator reads this)
  let newEng = pob;
  if (plines.length) {
    const pl = plines.slice();
    const impAt = pl.findIndex((x) => x.startsWith('Implicits:'));
    let nImp = impAt >= 0 ? parseInt(pl[impAt].split(':')[1], 10) : 0;
    const nImp0 = nImp;
    const drop = new Set();
    for (const [m, nw] of changes) {
      const hits = every.get(m.trim()) || (tagged.has(m.trim()) ? [tagged.get(m.trim())] : []);
      if (!hits.length) continue;
      const gone = nw === null ? hits.map(([i]) => i) : [];
      if (second.has(m)) gone.push(second.get(m));   // the second half of a wrapped line
      for (const j of gone) {
        if (drop.has(j)) continue;
        drop.add(j);
        if (impAt >= 0 && impAt < j && j <= impAt + nImp0) nImp--;
      }
      if (nw !== null) for (const [i, tag] of hits) pl[i] = tag + nw;
    }
    let lines = pl.filter((_, i) => !drop.has(i));
    if (impAt >= 0) {
      const endImp = impAt + 1 + nImp;
      lines.splice(endImp, 0, ...addsImp);
      nImp += addsImp.length;
      lines[impAt] = `Implicits: ${nImp}`;
      let k = lines.findIndex((x, i) => i >= endImp + addsImp.length && /^(Twice )?Corrupted\s*$|^Mirrored\s*$/.test(x));
      if (k < 0) k = lines.length;
      lines.splice(k, 0, ...addsMod);
    } else lines = lines.concat(addsImp, addsMod);
    newEng = lines.join('\n');
  }
  return { mods: outMods, pob: newEng, notes };
}

// a planner's unique name without its note ("Darkness Enthroned (gloves)") and without accents (Mjolner, Mjölner)
const baseName = (n) => (n || '').replace(/\s*\([^)]*\)\s*$/, '').trim().normalize('NFD').replace(/[̀-ͯ]/g, '');

let UNIQ = null;
// a unique with several 1.0 versions (Atziri's Splendour, one per defence; Byrnabas, Grand Spectrum): the one the copy's
// lines fit best, its base breaking a tie
function bestVersion(list, g) {
  if (!list || list.length < 2) return list && list[0];
  const lines = (g.mods || []).flatMap((m) => String(m).split('\n')).map((x) => x.trim()).filter(Boolean);
  let best = list[0], top = -1;
  for (const v of list) {
    const refs = refLines([...(v.imp || []), ...(v.mods || [])]);
    let score = (g.base && v.b === g.base) ? 0.5 : 0;
    for (const m of lines) {
      const r = refs.find((x) => shapeSyn(x) === shapeSyn(m));
      if (!r) continue;
      score += 1;
      const rg = ranges(r), v2 = numbers(m);
      const inRange = (x, [a, b]) => (a - 0.51 <= x && x <= b + 0.51) || (a - 0.51 <= -x && -x <= b + 0.51);
      if (rg.length === v2.length && rg.every((r2, i) => inRange(v2[i], r2))) score += 1;
    }
    if (score > top) { best = v; top = score; }
  }
  return best;
}

// the Items data's renames: bases 1.0 renamed (the same item in the game's tables under a new name: Steeltoe Boots is
// Studded Boots) and uniques GGG names differently now (Horns of Bynden is Horns of Brynden)
let RENAMED = { bases: {}, uniques: {} };
function uniquesOf(site) {
  if (UNIQ && UNIQ.site === site) return UNIQ.map;
  const file = path.join(site, 'data', 'itemdb.json');
  const map = new Map();
  if (fs.existsSync(file)) {
    const db = JSON.parse(fs.readFileSync(file, 'utf8'));
    RENAMED = { bases: db.renamedBases || {}, uniques: db.renamedUniques || {} };
    for (const it of db.items || []) {
      if (it.r === 'unique') map.set(baseName(it.n), [...(map.get(baseName(it.n)) || []), it]);
    }
  }
  UNIQ = { site, map };
  return map;
}

// one build: how many items changed
function update1_0(b, site) {
  const uniq = uniquesOf(site);
  const bases = { ...RENAMED.bases, ...BASES };          // GGG's own list first
  const rename = (g, k, nw) => {
    if (g.pob) g.pob = g.pob.split('\n').map((x) => (x.trim() === g[k] ? nw : x)).join('\n');
    g[k] = nw;
  };
  let n = 0;
  for (const st of b.stages || []) {
    // Way of the Stonefist (Martial Artist) rewrites the gloves' lines (the game's Fists of Stone): a stage that takes it
    // shows its gloves rewritten, and they stay as the guide has them
    const stonefist = (st.ascendancyOrder || []).includes('Way of the Stonefist');
    for (const g of st.gear || []) {
      if (stonefist && g.unique && (g.slot === 'gloves' || g.class === 'gloves')) continue;
      if (!g.unique) {
        for (const k of ['name', 'base']) {
          // the name it had is kept (renamedFrom): retiredBases (build_fixes.js) must not take the new name for a retired
          // base of the same name on the next run (Steeltoe Boots is Studded Boots in 1.0; Studded Boots was a retired base)
          if (bases[g[k]]) { g.renamedFrom = g.renamedFrom || g[k]; rename(g, k, bases[g[k]]); n++; }
        }
        continue;
      }
      if (!g.name) continue;
      if (RENAMED.uniques[g.name]) { rename(g, 'name', RENAMED.uniques[g.name]); n++; }
      if (g.base && bases[g.base]) { rename(g, 'base', bases[g.base]); n++; }
      if (baseName(g.name) === 'Guiding Palm' && palmName(g)) {
        const nw = palmName(g);
        if (g.pob) g.pob = g.pob.split('\n').map((x) => (x.trim() === g.name ? nw : x)).join('\n');
        g.name = nw;
        n++;
      }
      const ref = bestVersion(uniq.get(baseName(g.name)), g);
      if (!ref) continue;
      const res = updateItem(g, refLines(ref.imp), refLines(ref.mods), { runes: runeShapes(site), older: ref.older || [], buff: ref.buff || [], levels: Object.fromEntries((st.gems || []).filter((x) => x.level > 0).map((x) => [x.skill, x.level])), vaal: new Set((ref.vaal || []).map(shapeSyn)) });
      if (!res) continue;
      g.mods = res.mods;
      let pob = res.pob;
      // an older copy on a base the 1.0 item no longer uses: the 1.0 base (not a Runemastered one: Forgotten Warden came back without its
      // Runic Ward, 28 Dec 2026)
      const old = g.base;
      if (ref.b && old && old.replace(/^(Runeforged|Runemastered) /, '') !== ref.b && res.notes.some((x) => /^(added|taken off)/.test(x)) && !/^(Twice )?Corrupted\s*$/m.test(pob || '')) {
        g.base = ref.b;
        if (pob) {
          const pl = pob.split('\n');
          const k = pl.slice(0, 4).findIndex((x) => x.trim() === old);
          if (k >= 0) { pl[k] = ref.b; pob = pl.join('\n'); }
        }
      }
      if (g.pob) g.pob = pob;
      n++;
    }
  }
  return n;
}

function uniques1_0({ dir, site, slugs, write, log }) {
  site = site || path.join(dir, '..');
  const ixFile = path.join(dir, 'index.json');
  const list = slugs ? [...slugs] : (fs.existsSync(ixFile) ? JSON.parse(fs.readFileSync(ixFile, 'utf8')).map((e) => e.slug) : []);
  let builds = 0, items = 0;
  for (const slug of list) {
    const bf = path.join(dir, `${slug}.json`);
    if (!fs.existsSync(bf)) continue;
    const b = JSON.parse(fs.readFileSync(bf, 'utf8'));
    const n = update1_0(b, site);
    if (!n) continue;
    builds++; items += n;
    write(bf, b);
  }
  log(`build fixes: ${items} items brought to 1.0 (old copies of uniques, bases 1.0 renamed) in ${builds} builds`);
}

module.exports = { uniques1_0, update1_0, updateItem, refLines, shape, shapeSyn, ranges, numbers, BASES, runeShapes, META };

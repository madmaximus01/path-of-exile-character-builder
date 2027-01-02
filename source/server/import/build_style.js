'use strict';

// the gem's own tags and skill types together
const has = (g, t) => !!g && ((g.tags || []).includes(t) || (g.types || []).includes(t));

// the style one skill gives, or '' (then the build's next skill is asked)
function styleOfGem(m) {
  const w = m.weapon || '';
  if (m.name === 'Shield Wall' || (w === 'Shield' && has(m, 'Wall'))) return 'Shield Wall';
  if (/Crossbow/.test(w)) return 'Crossbow';
  if (has(m, 'Totem') || has(m, 'SummonsTotem')) return 'Totems';
  if (has(m, 'Trap') || has(m, 'Trapped')) return 'Traps';
  if (m.name === 'Tame Beast' || has(m, 'Companion')) return 'Companions';
  if (has(m, 'Minion')) return 'Minions';
  if (has(m, 'Shapeshift') && !has(m, 'Wyvern')) return 'Shapeshift';
  if (has(m, 'Grenade')) return 'Grenades';
  if (/Bow/.test(w)) return 'Bow';
  if (/Spear/.test(w)) return 'Spear';
  if (has(m, 'Spell') && has(m, 'DamageOverTime')) return 'Damage over time';
  if (has(m, 'Spell') && !has(m, 'Meta') && !has(m, 'Channelling')) return 'Spells';
  if (has(m, 'Attack') && has(m, 'Projectile') && w === 'Unarmed') return 'Concoctions';      // Explosive Concoction and its kin: thrown flasks, no spells
  if (has(m, 'Attack') || has(m, 'Melee')) return 'Melee';
  return '';
}

// b: the build file; main: its main skill (build_names.js); by: skill gems by lower-case name
function styleOf(b, main, by) {
  const last = (b.stages || [])[(b.stages || []).length - 1] || {};
  const rows = (last.gems || []).map((r) => ({ r, g: by.get(String(r.skill || '').toLowerCase()) })).filter((x) => x.g);
  // a spell carried by a totem (Spell Totem with the spell socketed in it)
  if (rows.some(({ r, g }) => has(g, 'Totem') && has(g, 'Spell') && has(g, 'Meta') && (r.supports || []).some((s) => by.has(String(s).toLowerCase())))) return 'Totems';
  // two grenade skills or more: a grenade build whatever its main skill
  if (rows.filter(({ g }) => has(g, 'Grenade')).length >= 2) return 'Grenades';
  const m = by.get(String(main || '').toLowerCase());
  const order = (m ? [m] : []).concat(rows.slice().sort((x, y) => (y.r.supports || []).length - (x.r.supports || []).length).map((x) => x.g));
  for (const g of order) { const s = styleOfGem(g); if (s) return s; }
  return '';
}

module.exports = { styleOf, styleOfGem, has };

const WEAPON = { 'One Hand Mace': 'Mace', 'Two Hand Mace': 'Mace', 'One Hand Sword': 'Sword', 'Two Hand Sword': 'Sword',
  'One Hand Axe': 'Axe', 'Two Hand Axe': 'Axe', Bow: 'Bow', Crossbow: 'Crossbow', Dagger: 'Dagger', Quarterstaff: 'Quarterstaff',
  Sceptre: 'Sceptre', Spear: 'Spear', Staff: 'Staff', Talisman: 'Talisman', Wand: 'Wand', Flail: 'Flail',
  Shield: 'Shield', Buckler: 'Buckler', Focus: 'Focus',
  'Tower Shield': 'Shield', Targe: 'Shield', 'Crest Shield': 'Shield', Trap: 'Trap', Claw: 'Claw' };
const DEFENCE = [['Armour: ', 'Armour'], ['Evasion Rating: ', 'Evasion'], ['Energy Shield: ', 'Energy Shield']];
// the order the tags are listed in
const TAG_ORDER = Object.values(WEAPON).filter((v, i, a) => a.indexOf(v) === i).concat(DEFENCE.map(([, t]) => t), ['SSF', 'Hardcore']);
const HAND2 = /^(mainHand|offHand) \(Weapon Set II\)$|^weapon [12] swap$/i;
const HAND = /^(mainHand|offHand) \(Weapon Set I\)$|^weapon [12]$/;

// the item data's bases by name, and each unique's base
function itemIndex(db) {
  const base = new Map(), uniq = new Map();
  for (const x of (db && db.items) || []) {
    if (!['Weapons', 'Off-hand', 'Armour'].includes(x.cat)) continue;
    if (x.r === 'normal' && !base.has(x.n)) base.set(x.n, x);
    else if (x.r === 'unique' && !uniq.has(x.n)) uniq.set(x.n, x);
  }
  // bases a patch removed that older guides still hold (Twin Bow, Gold Gloves: 1.0's cruel bases), after the current ones
  for (const x of (db && db.retired) || []) if (!base.has(x.n)) base.set(x.n, x);
  return { base, uniq };
}
// an item's base record: its base, its name as a base, the unique's base or the unique itself (its class and
// defences), or the longest base its name holds. "Morior Invictus (spirit)": a unique's version, read as Morior Invictus
function baseOf(g, ix) {
  const name = String(g.name || '').replace(/\s*\([^)]*\)$/, '');
  const u = ix.uniq.get(name);
  for (const n of [g.base, name, u && u.b]) if (n && ix.base.has(n) && (ix.base.get(n).props || []).length) return ix.base.get(n);
  if (u && u.c) return u;
  let best = null;
  // a base with its stats first ("Runefather's Grasping Mail" is a blank entry: Grasping Mail is the base), then any
  // (audit, 2026-12-07)
  for (const withProps of [true, false]) {
    for (const [n, x] of ix.base) if (name.includes(n) && (!withProps || (x.props || []).length) && (!best || n.length > best[0].length)) best = [n, x];
    if (best) break;
  }
  return best ? best[1] : null;
}
function tagsOf(b, ix, handName) {
  const stages = (b.stages || []).filter((s) => (s.gear || []).length);
  const gear = stages.length ? stages[stages.length - 1].gear : [];
  const out = new Set();
  // (weapon set I; a build that leaves it empty holds its weapon in set II: a bow build had no Bow tag, 26 Dec 2026)
  for (const hand of [HAND, HAND2]) {
    for (const g of gear) {
      const x = hand.test(g.slot || '') ? baseOf(g, ix) : null;
      if (x && WEAPON[x.c] && !(hand === HAND2 && x.c === 'Talisman')) out.add(WEAPON[x.c]);
    }
    if (out.size) break;
  }
  const body = gear.find((g) => /^body/.test(g.slot || ''));
  const bx = body ? baseOf(body, ix) : null;
  if (bx && bx.c === 'Body Armour') for (const [p, t] of DEFENCE) if ((bx.props || []).some((s) => s.startsWith(p))) out.add(t);

  for (const t of b.siteTags || []) out.add(t);

  for (const t of b.tags || []) if (t === 'SSF') out.add(t);
  // the guide's title, the clear name written from the guide's own words (build_names.json), and for a Path of
  // Building save the league its character was in ("HC SSF Runes of Aldur", calculator.js league) (audit, 2026-12-07)
  const title = `${b.guideName || ''} ${b.name || ''} ${handName || ''} ${b.league || ''}`;
  // "SSF", "HCSSF", "SSFHC", "[HC SSF]"
  if (/ssf|solo self.?found/i.test(title)) out.add('SSF');
  if (/hardcore|\bhc|hc\b/i.test(title)) out.add('Hardcore');
  // the patch its guide was made for (guide_patch.js, 1.0 on 11 Dec 2026): "Patch 1.0"; an older guide's build with everything in it brought
  // to 1.0 is on that patch too (b.now, note_tidy.js, 29 Dec 2026), any other keeps its guide's, "Patch 0.5"
  if (b.patch) out.add(`Patch ${b.now || b.patch}`);
  return TAG_ORDER.filter((t) => out.has(t)).concat([...out].filter((t) => t.startsWith('Patch ')).sort().reverse());
}

module.exports.tagsOf = tagsOf;
module.exports.itemIndex = itemIndex;
module.exports.TAG_ORDER = TAG_ORDER;

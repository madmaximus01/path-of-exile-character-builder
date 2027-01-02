// Which weapon set a character fights with: set I, unless nothing is in it and another set holds a weapon (23 Dec 2026:
// a Stormweaver with her staff in set II was worked out bare-handed, 62% less damage). gear: [{ slot }], in the
// engine's slot names ("Weapon 1", "Weapon 1 Swap", "Weapon 1 Set 3").
const SETS = [[1, /^Weapon [12]$/], [2, /^Weapon [12] Swap$/], [3, /^Weapon [12] Set 3$/]];
export const wornSet = (gear) => (SETS.find(([, r]) => (gear || []).some((g) => r.test(g.slot || ''))) || [1])[0];
// a weapon slot's name in that set: ("Weapon 1", 2) -> "Weapon 1 Swap"; other slots stay
export const inSet = (slot, ws) => (/^Weapon [12]$/.test(slot) && ws > 1 ? slot + (ws === 2 ? ' Swap' : ' Set 3') : slot);

// itemdb.json by name, for things that are worn: where a skill gem has an item's name (Briarpatch, boots and a gem) the item wins
export const itemsByName = (items) => new Map([...items.filter((x) => /gems$/i.test(x.cat || '')), ...items.filter((x) => !/gems$/i.test(x.cat || ''))].map((x) => [x.n, x]));
// Skills the weapons in the gear cannot use (the Build check). gems: [{ name, weapon }]; held: the item class of everything in a
// weapon or off-hand slot, any set ('' where the item is not known: then nothing is said); needs: gems.json "weapons", the
// game's own list of the classes each need takes ("SpearBow": Spear, Bow). palm: the tree has Hollow Palm Technique ("Can
// Attack as though using a Quarterstaff while both of your hand slots are empty"); gear: its lines, for a skill an item
// grants. { have, needs, wrong: [[gem, classes]] }
export function wrongWeapon(gems, held, table, { palm = false, gear = '' } = {}) {
  const have = (held || []).filter(Boolean);
  // (Fellflight's "Feral": Shapeshift skills with any Martial Melee Weapon; twin: app/server/import/level_check.js)
  const feral = /Fellflight|\bFeral\b/.test(gear) && have.some((c) => /Mace|Sword|Axe|Flail|Spear|Quarterstaff|Warstaff|Dagger|Claw/.test(c));
  const can = [...have, ...(palm ? ['Quarterstaff'] : []), ...(feral ? ['Talisman'] : [])];
  // (no tier: not a gem you cut, so an item or the ascendancy grants it with what it needs)
  const needs = (gems || []).filter((g) => g.tier && g.weapon && table && table[g.weapon]);
  const sure = have.length > 0 && have.length === held.length;
  // (a skill that also works bare-handed is left alone: a swap set may be empty)
  const wrong = sure ? needs.map((g) => [g, table[g.weapon]]).filter(([g, l]) => !l.includes('Unarmed') && !l.some((c) => can.includes(c)) && !new RegExp(`Grants Skill:[^"\\n\\\\]*\\b${g.name}\\b`).test(gear)) : [];
  return { have, needs, wrong };
}
export const anOr = (l) => (l.length > 6 ? 'a martial weapon' : l.filter((c) => !/^(Thrown|Nothing|Any$)/.test(c)).join(' or '));

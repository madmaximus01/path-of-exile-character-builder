// "Wear it or not" on the Build Stats panel (calc.js), apart from the page so tools/test_wear_it.mjs can put every build's
// numbers through it.
import { ailmentsMoved, chaosImmune, resCap, ELE } from './gear_gaps.js';

// a number of an engine answer: 'dps' the main skill's (its minions' when it has them), 'full' every skill's
// how much more (or less) a build can take, as a share: the engine's effective health, which holds life, energy shield, mana
// under Mind Over Matter, Runic Ward, resistances, armour, evasion, block and the rest (25 Dec 2026: life + energy shield were
// added by hand here, so mana on a Mind Over Matter build and Runic Ward were worth nothing). Without it: life + energy shield
// (no hit brings you down with one of the two: its effective health is no number, 27 Dec 2026)
export const endless = (o) => o.OurEndless === true || o.OurEndless === 'true';
export function toughness(base, o) {
  if (endless(base) !== endless(o)) return endless(o) ? 1 : -1;
  const t = (x) => (base.TotalEHP > 0 && o.TotalEHP > 0 && !endless(o) ? x.TotalEHP : (x.Life || 0) + (x.EnergyShield || 0));
  return t(base) ? (t(o) - t(base)) / t(base) : 0;
}
// points of fire, cold and lightning resistance a change takes away (under 0: gives). The engine's numbers stop at each one's own maximum
export const resLost = (base, o) => ELE.reduce((t, e) => t + (base[e + 'Resist'] || 0) - (o[e + 'Resist'] || 0), 0);
// the main skill's damage a second: its hits and what it leaves behind (damage over time, bleed, poison, ignite); its minions', all that can be
// out at once. Only the hits of one minion were read: 60% more poison on a poison build was "nothing this build uses moves" (26 Dec 2026)
const whole = (o, p) => ['TotalDPS', 'TotalDot'].reduce((n, k) => n + (+o[p + k] || 0), 0) + ['Bleed', 'Poison', 'Ignite'].reduce((n, k) => n + (+o[`${p}Total${k}DPS`] || +o[`${p}${k}DPS`] || 0), 0);
// how many of the main skill's minion the damage of all skills counts (8 wolves, 6 swarms): its number in that list, against one's
export function minionsOut(o) {
  if (o._command) return 1;      // (one of them carries out a Command; the total is of what they do by themselves)
  const one = +o['Minion.TotalDPS'] || 0, all = Object.keys(o).filter((k) => /^_skilldps\d+$/.test(k)).map((k) => String(o[k]).split('|')).find(([n]) => n === o._mainSkill);
  const n = one > 0 && all ? Math.round(all[1] / one) : 1;
  return n > 1 && Math.abs(all[1] / one - n) < 0.01 * n ? n : 1;
}
const damage = (o) => (o['Minion.TotalDPS'] != null ? whole(o, 'Minion.') * minionsOut(o) : o.TotalDPS == null ? undefined : whole(o, ''));
export const pick = (o, k) => (k === 'dps' ? damage(o) : k === 'full' ? o.FullDPS : o[k]);

const AT = [['Str', 'Strength'], ['Dex', 'Dexterity'], ['Int', 'Intelligence']];
export function verdict(base, o, empty) {
  const no = [], ifs = [], good = [], bad = [];
  let fixes = false;                                  // something that did not work would work again
  const share = (k) => { const x = pick(base, k) || 0, y = pick(o, k) || 0; return x ? (y - x) / Math.abs(x) : (y > 0 ? 1 : 0); };
  // (all skills when the main one is not touched but the rest are: a weapon that let three more skills work, five times the damage
  // together, was "about the same: a side step", 27 Dec 2026)
  const rest = pick(base, 'full') && Math.abs(share('dps')) < 0.005 && Math.abs(share('full')) >= 0.02;
  const dmgKey = pick(base, 'dps') && !rest ? 'dps' : pick(base, 'full') ? 'full' : null;
  const dD = dmgKey ? share(dmgKey) : 0;
  const pool = (x) => (x.Life || 0) + (x.EnergyShield || 0);
  const dP = pool(base) ? (pool(o) - pool(base)) / pool(base) : 0, dT = toughness(base, o);
  const dGap = resLost(base, o);
  // 1. musts
  for (const [k, name] of AT) {
    const need = o['Req' + k] || 0, have = o[k] || 0, was = Math.max(0, (base['Req' + k] || 0) - (base[k] || 0));     // (was: short already)
    if (need > have && !was) no.push(`you would be ${need - have} ${name} short (it needs ${need}, you would have ${have}), so something stops working`);
    else if (need - have > was) no.push(`you are ${was} ${name} short already, and would be ${need - have} short (${need} needed, you would have ${have})`);
    else if (need > have && need - have < was) good.push(`you would be ${need - have} ${name} short instead of ${was} (${need} needed, you would have ${have})`);
    else if (was && need <= have) { good.push(`you would no longer be ${was} ${name} short`); fixes = true; }
  }
  // Spirit on the weapon set with the least left: the main skill's own number hid a set that went 32 short (25 Dec 2026)
  const sp = (x) => Math.min(x.SpiritUnreserved || 0, x.SpiritUnreservedOther ?? Infinity), so = sp(o), sb = sp(base);
  if (so < 0 && sb >= 0) no.push(`your Spirit would be ${-so} short of what your buffs and auras reserve, so one of them turns off`);
  else if (so < sb && so < 0) no.push(`your Spirit is ${-sb} short already, and would be ${-so} short`);
  else if (sb < 0 && so >= 0) { good.push(`your Spirit would no longer be ${-sb} short`); fixes = true; }
  if (o._drop) ifs.push('what you hold in your off hand comes off: it cannot be held beside this weapon');
  // 2. safety
  // each resistance that moves, as "fire 47% → 41%" (what was worn may hold runes the new item lacks), and a maximum that drops
  const moved = ELE.filter((e) => (o[e + 'Resist'] || 0) !== (base[e + 'Resist'] || 0))
    .map((e) => `${e.toLowerCase()} ${base[e + 'Resist'] || 0}% → ${o[e + 'Resist'] || 0}%`).join(', ');
  const lower = ELE.filter((e) => resCap(o, e) < resCap(base, e)).map((e) => `${e.toLowerCase()} ${resCap(base, e)}% → ${resCap(o, e)}%`).join(', ');
  if (dGap > 0) ifs.push(`${dGap} point${dGap > 1 ? 's' : ''} of resistance lost (${moved}): ${lower ? `it lowers how high they can go (${lower})` : 'make that up on another item or with a rune'}`);
  else if (dGap < 0) good.push(`${-dGap} point${dGap < -1 ? 's' : ''} of resistance gained (${moved})`);
  const ms = (x) => x.EffectiveMovementSpeedMod;
  if (ms(base) != null && ms(o) != null && ms(o) < ms(base) - 0.005) ifs.push(`you would move ${Math.round((1 - ms(o) / ms(base)) * 100)}% slower`);
  // an ailment the main skill would no longer inflict, or would now
  const ail = ailmentsMoved(base, o);
  for (const a of ail.lost) ifs.push(`your main skill could ${a} enemies and no longer would: what that adds, and any passive that needs it, is not in the damage here`);
  for (const a of ail.gained) good.push(`your main skill would now ${a} enemies`);
  // 3. damage and toughness, this build's own numbers
  const pc = (v) => `${v > 0 ? '+' : ''}${(v * 100).toFixed(1)}%`;
  if (dmgKey && Math.abs(dD) >= 0.005) (dD > 0 ? good : bad).push(`${pc(dD)} damage${dmgKey === 'full' ? rest && pick(base, 'dps') ? ' (all your skills together; your main skill\'s stays the same)' : ' (all skills)' : ''}`);
  if (Math.abs(dP) >= 0.005) (dP > 0 ? good : bad).push(`${pc(dP)} life and energy shield`);
  if (endless(base) !== endless(o)) (dT > 0 ? good : bad).push(dT > 0 ? 'an average hit would not bring you down any more, with the enemy and the settings chosen' : 'average hits could bring you down, and with what you wear now they do not');
  else if (base.TotalEHP > 0 && !endless(o) && Math.abs(dT) >= 0.005) (dT > 0 ? good : bad).push(`${pc(dT)} effective health`);
  const chaos = chaosImmune(base) && chaosImmune(o) ? 0 : (o.ChaosResist || 0) - (base.ChaosResist || 0);
  if (Math.abs(chaos) >= 3) (chaos > 0 ? good : bad).push(`${chaos > 0 ? '+' : ''}${chaos}% chaos resistance`);
  const score = dD + dT;
  let call, cls;
  if (no.length) { call = "Don't wear it"; cls = 'no'; }
  else if (fixes && (dGap > 0 ? dD + Math.min(dT, -dGap / 100) : score) > -0.5) { call = 'Wear it: what you are short of would work again'; cls = 'yes'; }
  else if (empty && !ifs.length && score >= -0.02) { call = 'Wear it: the slot is empty'; cls = 'yes'; }      // (one that costs something is weighed as any other)
  // better overall but a real trade (5% or more of damage, or of effective health): say which way it goes
  else if (score > 0.02 && !ifs.length && dD <= -0.05) { call = 'Wear it: safer, for less damage'; cls = 'yes'; }
  else if (score > 0.02 && !ifs.length && dT <= -0.05) { call = 'Wear it: more damage, but you can take less'; cls = 'maybe'; }
  else if (score > 0.02 && !ifs.length) { call = 'Wear it: better for this build'; cls = 'yes'; }
  else if (score > 0.02) { call = 'Better, if you make up the loss'; cls = 'maybe'; }
  else if (score >= -0.02) { call = 'About the same: a side step'; cls = 'same'; }
  else { call = empty ? 'Leave it off: the empty slot is better' : 'Keep what you have'; cls = 'no'; }
  return { call, cls, score, no, ifs, good, bad };
}

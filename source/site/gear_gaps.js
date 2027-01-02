// Why Spirit, resistances or attributes can come out short for a guide's build, in plain words (13 Dec 2026, the 1.0
// audit: 139 builds' last stages showed more Spirit reserved than they had). Most guides list some gear as a bare base
// with no rolled modifiers, so what those rolls give is not counted. Used by Build Stats (calc.js) and the build check
// (advisor.js).
//
// The top Spirit rolls are the game's own (1.0 Mods table, checked against the engine's copy: 0 differences): body
// armour "Queen's" +57 to 61 (item level 78), amulet "Countess'" +47 to 50 (item level 54). Sceptres carry Spirit on
// the base, which counts only while their weapon set is the one in your hands.
import { itemLines } from './item_text.js';
export const TOP_SPIRIT = { body: 61, amulet: 50 };

// How high a resistance can go in this build: the engine's own answer (what it is, and what is still missing under its maximum).
// 75% unless passives or gear move it: 53 of our builds end with another one, 66 to 84% (25 Dec 2026: at 67 of 67 the pages
// asked for 8% more, which cannot be had, and at 75 of 80 they said all was well)
export const ELE = ['Fire', 'Cold', 'Lightning'];
export const resMissing = (o, e) => o['Missing' + e + 'Resist'] ?? Math.max(0, 75 - (o[e + 'Resist'] ?? 75));
export const resCap = (o, e) => (o[e + 'Resist'] ?? 75) + resMissing(o, e);
const capName = (o) => { const c = [...new Set(ELE.map((e) => resCap(o, e)))]; return c.length === 1 ? `the ${c[0]}% cap` : ''; };
// "Fire 27% short, Cold 6% short of the 75% cap"; with different maximums each names its own
export function resShortText(o) {
  const cap = capName(o), l = ELE.filter((e) => resMissing(o, e) > 0).map((e) => `${e} ${Math.round(resMissing(o, e))}% short${cap ? '' : ` of its ${Math.round(resCap(o, e))}% maximum`}`);
  return l.length ? l.join(', ') + (cap ? ` of ${cap}` : '') : '';
}

// ---- what runs out, and what these numbers do not count (25 Dec 2026)
const yes = (v) => v === true || v === 'true';
export const chaosImmune = (o) => yes(o.ChaosInoculation);           // ("Immune to Chaos Damage and Bleeding": no resistance is missed)
const nr = (v) => Math.round(v).toLocaleString('en');
// (a quarter of a second was "about one second", 28 Dec 2026)
const lasting = (secs) => { const n = secs < 9.5 ? +secs.toFixed(1) : 10; return secs < 0.95 ? 'less than a second' : `about ${n} second${n === 1 ? '' : 's'}`; };
// the main skill's cost a second against what comes back a second, from the engine: a pool that is empty in under 10 seconds
// is said, with what the sum leaves out. One use that costs more than the whole pool is said on its own
export function runsDry(o) {
  const out = [], skill = o._mainSkill || 'The main skill';
  // (skills paid with Divinity: "Mana runs out" was said of them, 27 Dec 2026)
  if (o.OurDivinityCost > 0) {
    const one = o.OurDivinityCost, pool = o.OurDivinity || 0, cost = (o.ManaPerSecondCost || 0) + (o.LifePerSecondCost || 0), left = cost - (o.OurDivinityRegen || 0), secs = pool / left;
    if (one > pool) out.push(`One use of ${skill} costs ${nr(one)} Divinity and there is ${nr(pool)} to spend, so with these numbers it cannot be used.`);
    else if (left > 0 && secs < 10) out.push(`Divinity runs out: ${skill} costs ${nr(cost)} a second, and ${nr(o.OurDivinityRegen || 0)} a second comes back, so ${nr(pool)} Divinity lasts ${lasting(secs)} of using it without a stop.`);
    return out;
  }
  for (const [k, word, other] of [['Mana', 'mana', 'mana flasks, and mana from kills or Remnants'], ['Life', 'life', 'life flasks, and life from kills or Remnants']]) {
    const pool = (k === 'Mana' ? o.ManaCostPayablePool ?? o.ManaUnreserved : o.LifeUnreserved) || 0, one = o[k + 'Cost'] || 0;
    if (!yes(o[k + 'HasCost']) && !yes(o[k + 'PerSecondHasCost']) && !yes(o[k + 'PercentPerSecondHasCost'])) continue;
    if (one > pool) { out.push(`One use of ${skill} costs ${nr(one)} ${word} and there is ${nr(pool)} to spend, so with these numbers it cannot be used.`); continue; }
    const cost = (o[k + 'PerSecondCost'] || 0) + (o[k + 'PercentPerSecondCost'] || 0) / 100 * (o[k] || 0);
    const from = [['regeneration', o[k + 'RegenRecovery']], ['leech and hits', o[k + 'LeechGainRate']], ['recoup, while you are being hit', o[k + 'RecoupRecoveryAvg']]].filter(([, v]) => v >= 0.5 || v <= -0.5);
    const back = from.reduce((s, [, v]) => s + v, 0), left = cost - back, secs = pool / left;
    if (!(left > 0) || secs >= 10) continue;
    out.push(`${k} runs out: ${skill} costs ${nr(cost)} ${word} a second, and ${from.length ? `${nr(back)} a second comes back (${from.length === 1 ? from[0][0] : from.map(([n, v]) => `${n} ${nr(v)}`).join('; ')})` : 'none comes back'}, `
      + `so ${nr(pool)} ${word} lasts ${lasting(secs)} of using it without a stop. Not counted: ${other}.`);
  }
  return out;
}
// things the build has that stand at nothing in these numbers. options: the engine's settings for this build, config: those set
// by hand; names: the passives taken; skills: the rows of the skill list ({ gem, off })
// skills with a setting of their own that is not set: they count as if its condition were never met, or Trinity's 100 Spirit look wasted
// (25 Dec 2026: 31 of 42 steps with it showed no gain; with 100 affinity it gives 18%, with 300 60%). Build Stats said so and the Build
// check, with the same numbers, did not: 28 Dec 2026
export function offSkills(options, config = {}) {
  const isOff = (o) => o.skill && !o.filled && o.type !== 'list' && !(o.var in config ? config[o.var] : o.value != null ? o.value : o.default);
  const own = new Map(); for (const o of options || []) if (o.skill && o.type !== 'list') own.set(o.skill, (own.has(o.skill) ? own.get(o.skill) : true) && isOff(o));
  return [...own].filter(([, x]) => x).map(([k]) => k);
}
// the settings not answered that lines wait for: only conditions with a question of just that name ("while on Full Life": "Are you always on
// Full Life?"). By the words alone "if you've Stunned an Enemy" was "Have you been Stunned Recently?"
const WAITS = [[/\b(?:while|when) (?:you are )?on ((?:Full|Low) (?:Life|Mana|Energy Shield))\b/i, 'Are you always on $1?'], [/\bagainst Enemies that are on (Full|Low) Life\b/i, 'Is the enemy on $1 Life?'],
  [/\bagainst (\w+) Enemies\b/i, 'Is the enemy $1?'], [/\bwhile moving\b/i, 'Are you always moving?'], [/\bif you(?:'ve| have) Killed Recently\b/i, 'Have you Killed Recently?'],
  [/\bif you(?:'ve| have) been Hit Recently\b/i, 'Have you been Hit Recently?'], [/\bwhile you have (Arcane Surge)\b/i, 'Do you have $1?']];
// any: only whether a line could wait for one at all
export function waitsFor(lines, options, config = {}, any = false) {
  if (any) return lines.some((l) => !/^(Minions|Companions|Allies|Totems)\b/i.test(l) && WAITS.some(([rx]) => rx.test(l)));
  const out = new Set(), open = new Map((options || []).filter((o) => o.type === 'check' && !(o.var in config ? config[o.var] : o.value != null ? o.value : o.default)).map((o) => [String(o.label).toLowerCase(), o.label]));
  for (const l of lines) {
    if (/^(Minions|Companions|Allies|Totems)\b/i.test(l)) continue;
    for (const [rx, q] of WAITS) { const m = rx.exec(l), label = m && open.get(q.replace('$1', m[1] || '').toLowerCase()); if (label) out.add(label); }
  }
  return [...out];
}
// one of notCounted's: a sentence, or { head, lines } as a list that opens
export const saidAs = (s, esc) => (typeof s === 'string' ? esc(s) : `<details class="ncList"><summary>${esc(s.head)}</summary><ul>${s.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></details>`);
export function notCounted(o, options = [], config = {}, names = new Set(), skills = []) {
  const out = [], t = (options || []).find((x) => x.var === 'multiplierTailwind');
  if (t && !(t.var in config ? config[t.var] : t.value != null ? t.value : t.default)) {
    out.push('Tailwind is counted at 0 stacks. Each of up to 10 gives 1% movement speed, 2% skill speed and 10% evasion, and takes 1% off deflected hits; all are lost when you are hit. To count them, set "# of Tailwind Stacks" under Settings in Build Stats.');
  }
  const main = /(?:Trap|Ice-Tipped Arrows|Intimidate)$/.exec(o._mainSkill || '');
  const skips = (options || []).find((x) => x.var === 'multiplierOurCooldownSkips'), asked = skips && !/Trap$/.test(main || '');
  if (main && asked && !(skips.var in config ? config[skips.var] : skips.value)) out.push(`${o._mainSkill} is counted once for each cooldown. To count the uses that skip it (a Charge or Rage spent), set "${skips.label}" under Settings in Build Stats.`);
  else if (main && !asked) out.push(`${o._mainSkill} is counted once for each cooldown. Uses that skip the cooldown (charges, Rage or Stealth spent for it) are not counted, so it can do better than shown.`);
  // (headless.lua _info: a spell in a Meta gem that nothing sets off, or one there is no rule for; nobody was told, 27 Dec 2026)
  const info = String(o._info || '');
  // (what sets these off is the player's to say: 0 until its setting is given; Cast on Block works itself out where there is a chance to block)
  const ASK = [['CastOnBlock', 'Cast on Block', 'nothing you wear gives you a chance to block', 'Hits you block each second', 'multiplierOurBlocks'],
    ['BarrierInvocation', 'Barrier Invocation', 'how much Energy Shield you lose is not known', 'Energy Shield you lose to enemy hits each second', 'multiplierOurShieldLost'],
    ['CastOnMinionDeath', 'Cast on Minion Death', 'how often your Minions die is not known', 'Persistent Minions of yours that die each second', 'multiplierOurMinionDeaths'],
    ['ReapersInvocation', "Reaper's Invocation", 'how often you kill is not known', 'Enemies you kill with melee attacks each second', 'multiplierOurMeleeKills']];
  for (const [id, name, why, label, key] of ASK) {
    if (config[key] > 0 || (id === 'CastOnBlock' && o.EffectiveBlockChance > 0) || !skills.some((s) => s && !s.off && String(s.gem || '').endsWith(`SkillGem${id}`))) continue;
    out.push(`The damage of what ${name} casts is not counted: ${why}. To count it, set "${label}" under Settings in Build Stats.`);
  }
  if (/ is not supported yet$| gains no Energy from |cannot store enough Energy|has no socketed skills that use Energy|^No .+ Triggering Skill Found$/.test(info)) {
    out.push(`${o._mainSkill} is counted as if you cast it by hand without a pause, not as something sets it off: ${/not supported yet$/.test(info) ? `the calculator has no rule for ${info.replace(/ is not supported yet$/, '')}` : info.replace(/^No (.+) Triggering Skill Found$/, 'none of your other skills sets $1 off')}.`);
  }
  // (it has a setting now, and with that on this was not true: 28 Dec 2026)
  if (names.has('Phased Form') && !config.conditionOurPhasedLater) out.push('Effective health counts Phased Form\'s 30% less damage taken, but not the same 30% coming back 4 seconds after each hit, so it looks tougher than it is. To count it, tick "Count the damage that Phased Form gives you 4 seconds later?" under Settings in Build Stats.');
  // (headless.lua _unread: lines of the gear, jewels and passives no number here has; nobody was told, 26 Dec 2026)
  const small = [], lines = new Map();      // (the lists of single lines stand last: a whole skill that is not counted stood below them, 28 Dec 2026)
  for (const x of String(o._unread || '').split(';;').filter(Boolean)) {
    const at = x.indexOf('|'), name = x.slice(0, at);
    lines.set(name, [...(lines.get(name) || []), x.slice(at + 1)]);
  }
  // (up to four in a sentence, more as a list that opens: with the passives and the gems it is ten a build, 27 Dec 2026)
  const all = [...lines].map(([name, l]) => `${name}: ${l.map((s) => `"${s}"`).join(', ')}`), n = [...lines.values()].reduce((s, l) => s + l.length, 0);
  if (n && n <= 4) small.push(`These lines work in the game but are not in these numbers, as the calculator cannot count them. ${all.join('. ')}.`);
  else if (n) small.push({ head: `${n} lines of this build work in the game but are not in these numbers`, lines: all });
  // (headless.lua _noNumber: lines that can change no number, each with its reason. They are neither unread nor missing, 27 Dec 2026)
  let none = []; try { none = JSON.parse(o._noNumber || '[]'); } catch { /* none */ }
  if (none.length) {
    const by = new Map();
    for (const { of, line, why } of none) { const l = by.get(of) || by.set(of, []).get(of), same = l.find((x) => x.why === why); if (same) same.lines.push(line); else l.push({ why, lines: [line] }); }
    small.push({ head: `${none.length === 1 ? '1 line' : `${none.length} lines`} of this build change${none.length === 1 ? 's' : ''} none of these numbers: see why`, lines: [...by].map(([name, l]) => `${name}: ${l.map((x) => `${x.lines.map((s) => `"${s}"`).join(', ')} (${x.why})`).join('; ')}`) });
  }
  // (headless.lua _monsterTwins: 33 pairs share a name and a Spirit cost, with other attacks; 26 Dec 2026)
  for (const x of String(o._monsterTwins || '').split(';;').filter(Boolean)) {
    const [name, does] = x.split('|');
    out.push(`More than one monster is called ${name}, and they cost the same Spirit, so the calculator cannot tell which one you have. These numbers are for the one ${does ? `that uses ${does}` : 'with only a plain attack'}.`);
  }
  // (_baseTwins: bases and uniques whose name stands for several, and nothing in the build says which; 28 Dec 2026)
  for (const x of String(o._baseTwins || '').split(';;').filter(Boolean)) out.push(x);
  // (headless.lua _silent and _asYou: 27 Dec 2026, every skill gem gone through)
  const quiet = String(o._silent || '').split(';;').filter(Boolean).map((x) => { const [name, parts] = x.split('|'); return parts && parts !== name ? `${name} (${parts})` : name; });
  // (a Herald's kills, the Hits Arctic Armour takes ... have a setting: "cannot be known" kept 14% of a build's damage from being counted, 28 Dec 2026.
  // Combust's own only makes it stronger)
  const isSet = (x) => (x.var in config ? config[x.var] : x.value != null ? x.value : x.default);
  const sayable = String(o._silent || '').split(';;').filter(Boolean).map((x) => x.split('|')[0]).filter((name) => { const l = (options || []).filter((x) => !/CombustPower$/.test(x.var) && [x.skill, x.label, x.tip].some((t) => String(t || '').includes(name))); return l.length && !l.some(isSet); });
  // (said of Boneshatter that it "only comes when something else happens first": its support lets it hurt only the enemies on Low Life, 28 Dec 2026)
  const plain = (s) => String(s || '').toLowerCase().replace(/[^a-z]/g, ''), lowOnly = quiet.filter((q) => !config.conditionEnemyLowLife && skills.some((s) => s && !s.off && plain(s.gem).endsWith(`gem${plain(q.split(' (')[0])}`) && (s.supports || []).some((x) => /EinharsBeastrite/.test((x && x.gem) || x))));
  for (const q of lowOnly) { quiet.splice(quiet.indexOf(q), 1); out.push(`${q.split(' (')[0]} is counted as 0 here: with Einhar's Beastrite in it, it can only damage enemies on Low Life. To count it, tick "Is the enemy on Low Life?" under Settings in Build Stats.`); }
  if (quiet.length) out.push(`Counted as 0 here: the damage of ${quiet.join(', ')}. It only comes when something else happens first, such as a kill, a corpse used or a charge spent, and the calculator cannot know how often that is.${sayable.length ? ` You can say it yourself for ${sayable.length > 1 ? `${sayable.slice(0, -1).join(', ')} and ${sayable[sayable.length - 1]}` : sayable[0]}, under Settings in Build Stats.` : ''}`);
  for (const [name, counted] of String(o._asYou || '').split(';;').filter(Boolean).map((x) => x.split('|'))) {
    out.push(counted === '1' ? `${name}: the skills in its sockets are worked out as if you used them yourself. What you have for Minions is not counted for them, and what you have for your own damage is, so the real damage can be higher or lower.`
      : `${name}: the damage of the skills in its sockets is not in these numbers. The calculator can only work them out as your own, and with the weapon you hold you cannot use them.`);
  }
  if (o._squire) {
    const [state, hits, cannot, setOff] = String(o._squire).split('|'), and = (l) => l.replace(/, ([^,]*)$/, ' and $1');
    if (state === 'none') out.push('The damage of your Squire is not in these numbers. It fights with a weapon and armour of its own, and what it holds is not known here. If the Squire does the killing in this build, the build does more damage than shown.');
    else {
      if (hits) out.push(`Your Squire: ${and(hits)} ${hits.includes(', ') ? 'are' : 'is'} worked out with its own weapon, armour and Attributes, not with yours. Not counted: its Rage and Charges, what its Warcries add to its Attacks, and what its gear gives you.`);
      if (cannot) out.push(`Your Squire cannot use ${and(cannot)}, or not with the weapon it holds, so ${cannot.includes(', ') ? 'they count' : 'it counts'} as 0 here.`);
      if (setOff) out.push(`Counted as 0 here: ${and(setOff)}, which your Squire's Skills set off. How often that happens is not known.`);
    }
  } else if (skills.some((s) => s && !s.off && /SquireCompanion$/.test(s.gem || ''))) out.push('Your Squire has no Skills in its sockets here, so none of its damage is in these numbers.');
  return out.concat(small);
}

const slotOf = (g) => (g.slot || '').toLowerCase();
const isBody = (g) => /body/.test(slotOf(g));
const isAmulet = (g) => /amulet/.test(slotOf(g));
const isSetTwo = (g) => /set iii?\b|swap/.test(slotOf(g));
const isHand = (g) => /^(mainhand|offhand|weapon)/.test(slotOf(g));
const setNo = (g) => (/set (iii\b|3)/.test(slotOf(g)) ? 3 : /set ii\b|swap/.test(slotOf(g)) ? 2 : 1);
// what is held can roll a resistance of yours only when it is a shield or a focus: no weapon can (the game's Mods table; a sceptre's are
// your allies'; 26 Dec 2026: 155 steps whose only item without rolls is a weapon were told its rolls are the missing resistances)
const rollsRes = (g) => !isHand(g) || /shield|buckler|targe|focus/i.test(`${g.class || ''} ${g.base || ''} ${g.name || ''}`);
// attacks with nothing in the hands: Hollow Palm Technique "Can Attack as though using a Quarterstaff while both of your hand slots
// are empty", and Facebreaker's gloves a mace: such a build misses no weapon (26 Dec 2026)
const bareHanded = (gear, names) => !!(names && names.has('Hollow Palm Technique')) || gear.some((g) => g.name === 'Facebreaker' || (g.mods || []).some((m) => /Can Attack as though using/.test(m)));
const bare = (g) => !g.unique && g.rarity !== 'unique' && !(g.mods && g.mods.length);
const flaskOrCharm = (g) => /flask|charm/.test(slotOf(g));

// one of the player's own items (its copied text, { slot, raw }) with the fields a guide's has. 24 Dec 2026: they have none
// of their own, so a character in full gear was told that all of it was "listed without its rolled modifiers"
function ownItem(g) {
  const l = String(g.raw).split(/\r?\n/).map((x) => x.trim()).filter(Boolean), r = l.findIndex((x) => /^Rarity:/i.test(x)), rarity = ((l[r] || '').split(':')[1] || '').trim().toLowerCase();
  return { ...g, name: g.name || (l[r + 1] === 'Planned item' && l[r + 2]) || l[r + 1] || '', base: /rare|unique/.test(rarity) ? l[r + 2] || '' : '', rarity, mods: itemLines(g.raw) };
}

// o: the engine's numbers; gear: the gear sent to the engine; patch: no longer looked at; set: the weapon set
// the numbers are for (26 Dec 2026: a step worked out with set II was told its sceptre does not count, as the numbers were for set I)
// names: the passives taken
export function gearGaps(o, gear = [], patch = '', set = 1, names = null) {
  const out = [];
  if (!o) return out;
  const own = gear.some((g) => g.raw && !g.mods);            // the player's own gear, not a guide's
  if (own) gear = gear.map((g) => (g.raw && !g.mods ? ownItem(g) : g));
  // Spirit is counted for the weapon set the main skill uses; the gems on the other set are worked out beside it
  // (headless.lua SpiritUnreservedOther, 25 Dec 2026: 33 endgame steps were short there and nothing said so)
  const other = o.SpiritUnreservedOther ?? 0, onOther = other < 0 && other < (o.SpiritUnreserved || 0);
  const short = Math.max(0, -(onOther ? other : o.SpiritUnreserved || 0));
  if (short) {
    // (a slot the guide gives only as a base: what it rolls is unknown, so the game's top Spirit roll is room it may have)
    const body = gear.find(isBody), amulet = gear.find(isAmulet);
    const open = (g) => g && (own ? !/unique/.test(g.rarity) && !g.mods.some((m) => /to Spirit\b(?!.*\((implicit|rune|enchant)\)$)/.test(m)) : bare(g));
    const room = (open(body) || !body ? TOP_SPIRIT.body : 0) + (open(amulet) || !amulet ? TOP_SPIRIT.amulet : 0);
    const gone = [!body && ['body armour', TOP_SPIRIT.body], !amulet && ['amulet', TOP_SPIRIT.amulet]].filter(Boolean);
    const where = [open(body) ? `body armour (up to +${TOP_SPIRIT.body})` : '', open(amulet) ? `amulet (up to +${TOP_SPIRIT.amulet})` : ''].filter(Boolean);
    const sceptre = !(set > 1) && gear.find((g) => isSetTwo(g) && /sceptre/i.test(`${g.base || ''} ${g.name || ''}`));
    // (what takes all of it: "the body armour has no room for another roll" was said of Kaom's Heart, 28 Dec 2026)
    const taker = gear.find((g) => g.name === "Kaom's Heart" || (g.mods || []).some((m) => /^You have no Spirit$/m.test(m))), none = taker ? taker.name : names && names.has('Embrace the Night') ? 'Embrace the Night' : '';
    let s = onOther ? `Spirit: ${short} short on weapon set ${+o._spiritSet === 2 ? 'II' : 'I'}, where ${own ? 'your' : 'its'} Spirit skills are (${o.SpiritOther} there, ${o.SpiritOther - other} needed).` : `Spirit: ${short} short.`;
    if (none) s += ` ${none} says "You have no Spirit", so nothing that needs Spirit runs with it. ${taker ? 'Wear something else there' : 'Take that passive off'}, or take out every skill and support that needs Spirit.`;
    else {
    if (where.length) s += own ? ` Your ${where.join(' and your ')} ${where.length > 1 ? 'have' : 'has'} no Spirit roll.` : ` The guide gives the ${where.join(' and the ')} without ${where.length > 1 ? 'their' : 'its'} rolls.`;
    for (const [n, top] of gone) s += ` ${own ? 'You wear' : 'The guide lists'} no ${n} (up to +${top}).`;
    if (room) s += ` The game's best Spirit roll${room > TOP_SPIRIT.body ? 's' : ''} there add${room > TOP_SPIRIT.body ? '' : 's'} ${room}.`;
    if (sceptre && !onOther) s += ` ${own ? 'Your' : 'Its'} second weapon set holds a sceptre (${sceptre.name}): Spirit from it counts only while that set is out, and these numbers are for the first set, so the Spirit skills may be meant to run on the second.`;
    else if (short <= room) s += own ? ' So a roll of Spirit there can cover it.' : ' So it fits once that gear rolls enough Spirit.';
    else {
      // the other Spirit in 1.0's tables adds little: Soul Core of Azcapa "+15 to Spirit" in a martial weapon, Rune of the
      // Blossom "+50 to Spirit; -1 to Spirit per 2 Levels" in body armour, idols a few each
      s += `${room ? ' That is not enough,' : ` ${own ? 'Your' : "The guide's"} body armour and amulet have no room for another Spirit roll,`} and the game's other Spirit adds little (a Soul Core of Azcapa gives +15 in a martial weapon), so ${short - room > 100 ? `more than one Spirit skill has to go: ${short - room} Spirit in all` : 'one of the Spirit skills, or a support on one, has to go'}.`;      // (with 228 too many too it said one, 28 Dec 2026; the dearest skill takes 100)
    }
    }
    out.push(s);
  }
  // charms past the slots the belt and the quests open: the calculator leaves them out, and nothing said so (26 Dec 2026: 56 of 115 guides
  // looked at, most of them because the guide names the belt without its own "Has 2 Charm Slots")
  const charms = gear.filter((g) => /^charm ?\d/.test(slotOf(g))).sort((a, b) => slotOf(a).replace(/\D/g, '') - slotOf(b).replace(/\D/g, ''));
  if (o.CharmLimit != null && charms.length > o.CharmLimit) {
    const belt = gear.find((g) => /belt/.test(slotOf(g))), n = +o.CharmLimit, says = own || (belt && (belt.mods || []).concat(belt.implicits || []).some((m) => /Charm Slot/i.test(m)));
    const left = charms.slice(n).map((g) => g.name || g.base || g.slot), slots = n ? `${n} charm slot${n > 1 ? 's' : ''}` : 'no charm slot';
    out.push(`Charms: ${says ? `${own ? 'your' : 'its'} belt and quest rewards open ${slots}` : `the guide does not say how many charm slots its belt has, so ${slots} ${n > 1 ? 'are' : 'is'} counted`}, and ${charms.length} ${charms.length > 1 ? 'charms are' : 'charm is'} worn. Not counted here: ${left.join(', ')}.`);
  }

  if (gear.length && !gear.some(isHand) && !bareHanded(gear, names)) {
    out.push(own ? 'This gear has no weapon, so damage that comes from a weapon is not counted here.' : `The guide lists no weapon for this stage (${gear.length} items), so damage that comes from a weapon is not counted here; an earlier stage, or your own gear, shows it.`);
  }
  if (!gear.length) return out;                          // (no guide and no gear: "the guide lists no resistance rolls" was said of none, 25 Dec 2026)
  const resShort = ELE.some((e) => resMissing(o, e) > 0);
  const attrShort = ['Str', 'Dex', 'Int'].some((k) => (o['Req' + k] || 0) > (o[k] || 0));
  // the items without rolls that could hold what is short: worn in the weapon set these numbers are for, and of a kind that rolls it
  const worn = own ? [] : gear.filter((g) => bare(g) && !flaskOrCharm(g) && (!isHand(g) || setNo(g) === (set || 1)));
  const resBare = resShort ? worn.filter(rollsRes) : [], attrBare = attrShort ? worn : [], bareOnes = worn.filter((g) => resBare.includes(g) || attrBare.includes(g));
  if (bareOnes.length) {
    out.push(`${bareOnes.length === 1 ? 'One' : bareOnes.length} of the gear's items ${bareOnes.length === 1 ? 'is' : 'are'} listed without ${bareOnes.length === 1 ? 'its' : 'their'} rolled modifiers (${bareOnes.slice(0, 4).map((g) => g.name || g.base).join(', ')}${bareOnes.length > 4 ? ' ...' : ''}), so the ${[resBare.length ? 'resistances' : '', attrBare.length ? 'attributes' : ''].filter(Boolean).join(' and ')} those rolls give are not counted here.`);
  }
  if (resShort && !resBare.length) {
    const lines = gear.flatMap((g) => (g.mods || []).flatMap((m) => String(m).split('\n')));
    const none = !lines.some((l) => /% to (all Elemental|Fire|Cold|Lightning)\b[\w ]*Resistance/i.test(l) && !/\b(Allies|Minions|Enemies)\b/.test(l));
    out.push(`Resistances: ${resShortText(o)} with this gear. `
      + (own ? 'Rolls on rings, amulet, belt, boots and gloves make it up best, or the passive tree\'s resistance notables.' : none ? 'The guide lists no resistance rolls on its gear: it leaves them to you, so they come from your own gear\'s rolls (rings, amulet, belt, boots and gloves roll them best).'
        : 'The rest comes from your own gear\'s rolls, or from the passive tree\'s resistance notables.'));
  }
  if (attrShort && !attrBare.length) {
    // (how much, and which gems and items it stops: attributeShort below)
    out.push('Attribute rolls on rings, amulet and belt, or the tree\'s "+5 to any attribute" passives, make up the attributes that are short.');
  }
  return out;
}

// what stops working for want of an attribute: one sentence for each attribute the build is short of, naming the gems
// and items (the engine's _shortStr / _shortDex / _shortInt: "name|what it needs;;..."). Used by Build Stats and Build check
export function attributeShort(o) {
  const said = [];
  for (const [k, lab] of [['Str', 'Strength'], ['Dex', 'Dexterity'], ['Int', 'Intelligence']]) {
    if (!(o['Req' + k] > o[k])) continue;
    const list = String(o['_short' + k] || '').split(';;').filter(Boolean).map((x) => { const [n, base] = x.split('|')[0].split(', '); return n === 'Planned item' && base ? base : n; });      // ("Viper Wrap, Runeforged Vile Robe": its name)
    const names = list.length > 8 ? [...list.slice(0, 7), `${list.length - 7} more`] : list;
    const who = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} do` : names.length ? `${names[0]} ${/^\d+ .*s$/.test(names[0]) ? 'do' : 'does'}` : 'a gem or item that needs it does';      // ("7 Dexterity Support Gems do")
    said.push([lab, `${lab} is ${o['Req' + k] - o[k]} short (${o[k]}, and ${o['Req' + k]} is needed), so ${who} not work.`]);
  }
  return said;
}

// what a swap does to the ailments the main skill inflicts (23 Dec 2026: Call of the Brotherhood, all lightning damage to
// cold, was called 12% better and worth getting, and the player's Spark could shock nothing with it on). The damage
// number does not hold what a shock or a freeze adds, so losing one has to be said. a: before, b: after (engine answers)
const AILMENTS = [['shock', ['ShockChanceOnHit', 'ShockChanceOnCrit'], 0.05], ['freeze', ['FreezeBuildupAvg'], 0.001], ['ignite', ['IgniteChanceOnHit', 'IgniteChanceOnCrit'], 0.05]];
export function ailmentsMoved(a, b) {
  const most = (o, ks) => Math.max(0, ...ks.map((k) => +o[k] || 0));
  const lost = [], gained = [];
  for (const [name, ks, least] of AILMENTS) {
    const x = most(a || {}, ks), y = most(b || {}, ks);
    if (x >= least && y === 0) lost.push(name); else if (y >= least && x === 0) gained.push(name);
  }
  return { lost, gained };
}

// ---- a weapon too weak for the level, and items whose own line stops something the build needs (28 Dec 2026: with a Crude Bow in its
// hands, or a spear with "Cannot use Projectile Attacks" under a projectile attack, a build was told of neither)
// db: itemdb.json by name; itemOf: generator.js; main: the main skill's gem; level: what the character has, or the step starts at
const linesOf = (g, x) => [...(g.mods || []), ...(x && x.r === 'unique' ? x.mods || [] : [])].flatMap((m) => String(m).split('\n')).map((m) => m.trim());
const asGuide = (gear) => gear.map((g) => (g.raw && !g.mods ? ownItem(g) : g));
const isMainHand = (g) => /^(mainhand|weapon ?1)/.test(slotOf(g));
export function weakWeapon(gear, { set = 1, level = 100, main = null, rows = [], table = {}, db, itemOf }) {
  const own = gear.some((g) => g.raw && !g.mods), hands = asGuide(gear).filter(isMainHand), g = hands.find((x) => setNo(x) === (set || 1)) || (main && main.weapon === 'Unarmed' && hands[0]) || null, x = g && itemOf(db, g);
  const base = x && x.r !== 'unique' ? x : null, tags = (main && main.tags) || [];
  if (!base || g.unique || g.rarity === 'unique') return null;
  // (with a level 1 bow a flask thrown by hand can be the strongest skill, in the empty weapon set: the attacks with the bow count too)
  const uses = (r) => (r.tags || []).includes('Attack') && (table[r.weapon] || []).includes(base.c) && !(r.ws && r.ws !== setNo(g));
  const lines = linesOf(g, null), hits = tags.includes('Attack') && (table[main.weapon] || []).includes(base.c) || !tags.some((t) => ['Spell', 'Minion'].includes(t)) && rows.some(uses);
  if (!hits && !tags.some((t) => ['Attack', 'Spell', 'Minion'].includes(t))) return null;
  const adds = lines.some((l) => (hits ? /\bDamage\b|Level of all/i : /\bDamage\b|Level of all|Cast Speed|Critical/i).test(l));
  if (adds) return null;
  const phys = (y) => ((y.props || []).join('|').match(/Physical Damage: ([\d-]+)/) || [])[1], what = base.c.toLowerCase();
  if (hits && phys(base) && level - (+base.lv || 1) >= 30) {
    // the best plain one that level can hold
    const best = [...db.values()].filter((y) => y.r === 'normal' && y.c === base.c && phys(y) && +y.lv <= level).sort((a, b) => b.lv - a.lv)[0];
    return { level: 'bad', sum: 'the weapon is far too weak', say: `${base.n} is far too weak for level ${level}: it is a level ${base.lv} ${what} (${phys(base)} physical damage), and no line on it adds damage. ${best ? `At level ${level} you can hold a ${best.n} (${phys(best)}); get` : 'Get'} one near your level, with lines that add damage.` };
  }
  if (lines.length) return null;
  return own ? { level: 'warn', sum: 'the weapon has no lines', say: `Your ${g.name || base.n} has no lines, so it adds ${hits ? 'only its base damage' : 'little or no damage'}. Get a ${what} with lines that add damage.` }
    : { level: '', say: `The guide lists the ${g.name || base.n} without its lines, so the damage here leaves out what they add. One with lines that add damage does more than shown.` };
}
// [{ level, sum, say }]. rows: the skills in use ({ name, tags, weapon, ws }); table: gems.json weapons; stats: every line of the passives taken
export function brokenBy(o, gear, { set = 1, rows = [], table = {}, main = null, stats = [], db, itemOf }) {
  const all = asGuide(gear), out = [], hands = all.filter(isMainHand), kind = (g) => (itemOf(db, g) || {}).c || g.class || '';
  const list = (l) => { const n = [...new Set(l)]; return n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}` : n[0]; };
  const about = (rx) => stats.filter((s) => rx.test(s)).length;
  for (const g of all) {
    const has = linesOf(g, itemOf(db, g)), says = (l) => has.includes(l), me = g.name || g.base, inHand = isHand(g), n = setNo(g);
    // a skill has to use this weapon: it is kept to its set, or no other set holds one it could use
    const stuck = (r) => (r.ws ? r.ws === n : !hands.some((h) => setNo(h) !== n && (!r.weapon || (table[r.weapon] || []).includes(kind(h)))) && (!r.weapon || (table[r.weapon] || []).includes(kind(g))));
    const stops = (line, tag, sum) => { const l = says(line) ? rows.filter((r) => tag(r.tags || []) && (!inHand || stuck(r))).map((r) => r.name) : []; if (l.length) out.push({ level: 'bad', sum, say: `${me} says "${line}", so you cannot use ${list(l)} with it. Use another ${inHand ? 'weapon' : 'item'} there.` }); };
    stops('Cannot use Projectile Attacks', (t) => t.includes('Attack') && t.includes('Projectile'), 'a weapon that stops your skills');
    stops('Cannot use Warcries', (t) => t.includes('Warcry'), 'a weapon that stops your skills');
    stops('Cannot load or fire Ammunition', (t) => t.includes('Ammunition'), 'a weapon that stops your skills');
    if (says("Can't use Body Armour") && all.some(isBody)) out.push({ level: 'bad', sum: 'body armour that cannot be worn', say: `${me} says "Can't use Body Armour", so ${all.find(isBody).name || 'your body armour'} cannot be worn with it. Take one of the two off.` });
    if (says("Can't use other Rings") && all.filter((x) => /ring/.test(slotOf(x))).length > 1) out.push({ level: 'bad', sum: 'a ring that cannot be worn', say: `${me} says "Can't use other Rings", so your other ring cannot be worn with it. Take one of the two off.` });
    if (inHand && n !== (set || 1)) continue;
    if (says('Cannot have Energy Shield') && !(o.EnergyShield > 0) && !(o.Life <= 1 && (o.TotalEHP || 0) < 1000) && about(/maximum Energy Shield/i) >= 3) out.push({ level: 'warn', sum: 'an item takes all energy shield away', say: `${me} says "Cannot have Energy Shield", and ${about(/maximum Energy Shield/i)} lines of your passives give energy shield. None of it protects you while you wear ${me}${says('Convert 100% of maximum Energy Shield to maximum Divinity') ? ': it turns your Energy Shield into Divinity, which pays for your skills' : ''}.` });
    // (by the main skill alone: a poison or physical build wears these on purpose, whatever its passives say)
    // (Twister has no such tag: ground and Whirlwinds give it "extra damage of that element", 28 Dec 2026)
    if (says('Deal no Elemental Damage') && main && !['Fire', 'Cold', 'Lightning'].some((t) => (main.tags || []).includes(t)) && /extra damage of that element/i.test(main.desc || '')) out.push({ level: 'warn', sum: 'an item takes all elemental damage away', say: `${me} says "Deal no Elemental Damage", so the extra fire, cold or lightning damage ${main.name} picks up counts for nothing with it.` });
    if (says('Deal no Elemental Damage') && main && ['Fire', 'Cold', 'Lightning'].some((t) => (main.tags || []).includes(t))) out.push({ level: 'warn', sum: 'an item takes all elemental damage away', say: `${me} says "Deal no Elemental Damage", so the fire, cold and lightning damage of ${main.name} counts for nothing with it.` });
    const ail = rows.filter((r) => r.name === 'Cast on Elemental Ailment');
    if (says('Cannot inflict Elemental Ailments') && (ail.length || about(/\b(Ignite|Shock|Freeze|Elemental Ailment)/i) >= 3)) out.push({ level: ail.length ? 'bad' : 'warn', sum: 'an item stops ignite, shock and freeze', say: `${me} says "Cannot inflict Elemental Ailments", so you cannot ignite, shock, chill or freeze with it${ail.length ? ', and Cast on Elemental Ailment never goes off' : ', and the passives for that do nothing'}.` });
  }
  return out;
}
// the level an item asks for: its own text says it, else its base or unique does
export const needsLevel = (raw) => +(/^(?:Requires:.*?\bLevel|LevelReq:|Level Requirement:|Level:) *(?:\(unmet\) *)?(\d+)/m.exec(String(raw || '')) || [])[1] || 0;
// [[name, level]] of what is worn and cannot be yet, the highest first (28 Dec 2026: gems above the level were named, items were not)
export function aboveLevel(gear, level, { db, itemOf }) {
  const out = new Map();
  for (const g of gear || []) { const need = Math.max(needsLevel(g.raw), +(itemOf(db, g) || {}).lv || 0), name = asGuide([g])[0].name || g.name || g.base; if (need > level && name) out.set(name, Math.max(need, out.get(name) || 0)); }
  return [...out].sort((a, b) => b[1] - a[1]);
}
// the item that sets a resistance to nothing, or takes the energy shield away: [name, its line]
export function takerOf(gear, what, { db, itemOf }) {
  const want = { Fire: ['You have no Elemental Resistances', 'You have no Fire Resistance'], Cold: ['You have no Elemental Resistances', 'You have no Cold Resistance'], Lightning: ['You have no Elemental Resistances', 'You have no Lightning Resistance'], shield: ['Cannot have Energy Shield'] }[what] || [];
  for (const g of asGuide(gear || [])) { const l = linesOf(g, itemOf(db, g)).find((x) => want.includes(x)); if (l) return [g.name || g.base, l]; }
  return null;
}

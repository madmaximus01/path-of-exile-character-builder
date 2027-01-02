'use strict';
const { shared } = require('./data_file');
const fs = require('fs');
const path = require('path');
//   - two things in one weapon set that can not be held together, by the engine's own rule for the off hand (the calculator,
//     ItemsTab IsItemValidForSlot) and the passives that widen it (24 Dec 2026)
//   - Find Weakness on more than one skill (25 Dec 2026): it needs an enemy at full life, so only the first of them to hit uses it.
//   - stats on the guide's own rare and magic items that another item or a keystone of the step switches off (25 Dec 2026), from
//     the item's or keystone's own words. Each kind proved by taking the line off and working the build out again: nothing moved.
//     A line that does two things (fire and chaos resistance) is left out, and so are uniques: their lines come with them.
//   - a flask or charm with nothing to refill or guard against (25 Dec 2026): a Life Flask beside Chaos Inoculation, a Staunching
//     Charm on someone immune to Bleeding. Unique ones do more than that, and a line anywhere about using a flask is reason enough.
const NOFLASK = 'flasks and charms with nothing to do: ';
const FLASK_USED = /(?:\blife flasks?\b|flasks? also appl|used? (?:a|an|any) flask|flask effect|recovery from flasks|using a flask)/i, FLASK_MANA = /(?:\bmana flasks?\b|flasks? also appl|used? (?:a|an|any) flask|flask effect|recovery from flasks|using a flask|concoction|ambrosia)/i;
// (26 Dec 2026) a jewel's own lines that need something the step has not got: nothing said so, only gear and passives were looked at
const REACH = 1260;      // Very Large, the game's own size (tree.json jewelRadii)
const JNOUSE = 'lines on its jewels that do nothing here: ';
const NOUSE = 'stats on this gear that do nothing here: ';
const LIFE_REGEN = /^[\d.]+ Life Regeneration per second$|^\d+% increased Life Regeneration rate$/i, CRIT_DMG = /^\d+% increased Critical (Damage|Spell Damage) Bonus( for Attack Damage)?$/i;
const SWITCHED_OFF = [
  ['Chaos Inoculation', 'your maximum life is always 1 and chaos damage does nothing to you', [['"recover life when used"', /^Recover \d+ Life when Used$/i], ['life', /^\+?\d+ to maximum Life$|^\d+% increased maximum Life$/], ['chaos resistance', /^\+?\d+% to Chaos Resistance$/], ['life regeneration', LIFE_REGEN, "Zealot's Oath"]]],
  ['Blood Magic', 'you have no mana', [['"recover mana when used"', /^Recover \d+ Mana when Used$/i], ['mana', /^\+?\d+ to maximum Mana$|^\d+% increased maximum Mana$/], ['mana regeneration', /^\d+% increased Mana Regeneration Rate$/i]]],
  ["Maligaro's Virtuosity", 'your critical damage bonus is always 250%', [['critical damage', CRIT_DMG]]],
  ["Ungil's Harmony", 'you have no critical damage bonus', [['critical damage', CRIT_DMG]]],
  ['Resolute Technique', 'you never deal critical hits', [['critical hits', /^\+?[\d.]+% (increased|to) Critical (Hit Chance|Damage Bonus)( for (Attacks|Spells|Attack Damage))?$/i]]],
  ["Kaom's Heart", 'you have no Spirit', [['Spirit', /^\+?\d+ to Spirit$|^\d+% increased Spirit$/]]],
  ['Embrace the Night', 'you have no Spirit', [['Spirit', /^\+?\d+ to Spirit$|^\d+% increased Spirit$/]]],
  ['Veil of the Night', 'you have no elemental resistances', [['elemental resistances', /^\+?\d+% to (all Elemental Resistances|(Fire|Cold|Lightning) Resistance|(Fire|Cold|Lightning) and (Fire|Cold|Lightning) Resistances)$/]]],
  ["Zealot's Oath", 'energy shield does not recharge', [['energy shield recharge', /^\d+% (increased Energy Shield Recharge Rate|faster start of Energy Shield Recharge)$/i]]],
  ['Scarred Faith', 'energy shield does not recharge', [['energy shield recharge', /^\d+% (increased Energy Shield Recharge Rate|faster start of Energy Shield Recharge)$/i]]],
  ['Titanrot Cataphract', 'you have no life regeneration', [['life regeneration', LIFE_REGEN]]],
  ['Vaal Pact', 'only leech recovers your life', [['"recover life when used"', /^Recover \d+ Life when Used$/i], ['life regeneration', LIFE_REGEN]]],
];
const slotName = (s) => (/ring/i.test(s) ? 'ring' : /charm/i.test(s) ? 'charms' : /flask/i.test(s) ? 'flask' : /^rune \d$/.test(s) ? 'runes on the body' : /^coin \d$/.test(s) ? 'coins' : /^weapon 1/.test(s) ? 'weapon' : /^weapon 2/.test(s) ? 'off hand' : { mainHand: 'weapon', offHand: 'off hand', body: 'body armour' }[s] || s);
//   - more curses than one enemy can hold (25 Dec 2026): one by default (wiki, Curse); a passive, an item's words or a support
//     that ignores the limit makes room. Curses minions cast are left out: nothing says whose limit they count against.
const HEXES = 'more curses than one enemy can have at a time: ';
const CURSES = new Set(['Temporal Chains', 'Elemental Weakness', 'Enfeeble', 'Despair', 'Vulnerability', 'Flammability', 'Hypothermia', 'Conductivity']);
const ONE_MORE = ['Whispers of Doom', 'Incessant Cacophony'], ONE_MORE_WORN = ["Doedre's Damning", 'Collapsing Horizon'], NO_LIMIT = ["Atziri's Allure"];   // (read from every support's own text)
//   - a step over its Spirit, and the trigger gem there that holds a lot and adds next to nothing (25 Dec 2026): measured, by
//     stage, in data/build_fixes/spirit_first_out.json. Said only while the gem is still there with the same spells.
const FIRST = 'over its Spirit, and what to leave off first: ';
//   - Spirit the gear gives and the guide leaves unused, and a persistent gem that fits there (25 Dec 2026): measured, by stage,
//     in data/build_fixes/spirit_spare.json. Said, never put in; not said once the step holds the gem.
const UNUSED = 'Spirit to spare: ';
//   - resistances under 75 and attributes under what the gear and gems ask, on the gear as shown (30 Dec 2026: 225 of 361 builds ended
//     short of one or the other and most pages were silent): measured, by stage, in data/build_fixes/still_short.json (tools/attr_steps.py --notes)
const SHORT = 'the gear shown is still short, so make these up first on rings, amulet, belt and boots: ';
//   - The Stars Answer asks for 10,000 Mana before a star falls, and Mana can Overflow to 150% of its maximum at the most: with less than 6,667
//     it never does (30 Dec 2026: 22 steps of 16 builds; the same file, "stars": the step's Mana)
const STARS = 'a skill that never goes off with this gear: ';
//   - a rune, soul core or idol of which a character may wear one, worn twice: the game switches the items off (25 Dec 2026; the
//     lists: tools/build_rune_limits.py). Weapon sets I and II are looked at apart: no text says whether both count at once.
//   - runes that can not be found since 1.0
const ONERUNE = 'runes that switch the gear off: ', GONERUNE = 'runes 1.0 took out: ';
//   - a weapon where another rune gives 5% damage or more: measured, data/build_fixes/rune_picks.json (25 Dec 2026)
const RUNEPICK = 'a better rune for the weapon: ';
//   - armour sockets the guide leaves empty while resistances are short, where resistance runes make the character 8% tougher or more
const FREE = 'empty rune sockets: ';
//   - a jewel in one of the four Sinister Jewel Sockets while nothing in the step opens it (Voices opens them; the anointment
//     Zarokh's Gift opens 11184 alone): it counts for nothing
const SHUT = 'jewels in a socket that is not open: ', SINISTER = new Set([11184, 23960, 26178, 62152]);
//   - an ascendancy notable that does nothing in a boss fight where another does: measured, data/build_fixes/asc_picks.json
const ASCPICK = 'ascendancy points that could do more on a boss: ';
const ASC_GIVES = { 'Rupture the Soul': 'only makes cursed enemies explode when they die', 'Azmeri Brew': 'only makes life flasks give mana and mana flasks life', 'Sacred Flow': 'only gives Spirit for empty charm slots', 'Faith is a Choice': 'only gives the skill Meditate', 'Crushing Impacts': 'only helps against heavily stunned enemies', 'Crystalline Phylactery': 'needs a jewel in it, and this step has none', 'Penetrate': 'needs Accuracy on the weapon, and this one has none', 'Molten Symbol': 'only turns some physical damage taken into fire', 'Tribute to Utula': 'only gives Spirit' };
//   - a Spirit buff that does more against a boss than one the step has: measured, data/build_fixes/buff_picks.json
const BUFFPICK = 'a buff that does more on a boss: ';
//   - a support that does more against a boss than one the skill has, for a price the note names: measured,
//     data/build_fixes/support_picks.json
const SUPPICK = 'a support to change for a boss: ';
const SUPPRICE = {
  'Concentrated Area': ', for half the area; change back to clear packs',
  Deliberation: ', but you walk slower while you use it',
  'Fresh Clip': ', once you have been firing for about 8 seconds',
  'Close Combat II': ', only when you stand next to it',
};
const GIVES_UP = { 'Time of Need': 'its healing and cleansing', 'Ghost Dance': 'its energy shield recovery', 'Arctic Armour': 'its freezing of attackers', 'Charge Regulation': 'its bonuses while you hold charges' };
//   - points that give next to nothing where they are and more elsewhere: measured, data/build_fixes/tree_spare.json
const TREEPICK = 'points that could do more: ';
//   - a rare jewel where one with other lines gives 5% damage or more: measured, data/build_fixes/jewel_picks.json
const JEWELPICK = 'a better jewel to look for: ';
const jewelLine = (l) => String(l).replace(/^\d+% increased /, '').replace(/^\d+% (faster|chance)/, '$1').replace(/^Minions deal \d+% increased Damage$/, 'Minion Damage');
//   - an amulet where another anointment gives 5% damage or more and nothing is lost: measured, data/build_fixes/anoint_picks.json
//   - a helmet that a Raven-Touched Shard lets take an anointment too, where the guide does not say which: measured, "second" in
//     data/build_fixes/anoint_picks.json (not beside Charge Regulation with no source of charges: there it is Thaumaturgic Generator)
const SECONDPICK = "a second anointment, for the helmet: ";
const ANOINTPICK = 'a better anointment for the amulet: ';
const BAREAMULET = 'amulets with no anointment in the guide: ';
const slugOf = (s) => String(s).toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const GROUP = { ancient: 'Ancient augments', legacy: "Aldur's Legacies" };
const runeSlot = (s) => (/^(mainHand|weapon 1)/.test(s) ? 'main hand' : /^(offHand|weapon 2)/.test(s) ? 'off hand' : /^body/.test(s) ? 'body armour' : /^rune \d$/.test(s) ? 'on the body' : String(s).replace(/ \(.*/, ''));
const runesOf = (g) => (g.class === 'rune' ? [g.name] : g.runes && g.runes.length ? g.runes : [...String(g.pob || g.raw || '').matchAll(/^Rune: (.+)$/gm)].map((m) => m[1].trim())).filter((r) => r && r !== 'None');
const FITS = {
  'Magma Barrier': (x) => `about ${x.tough}% tougher from its block chance, and a burst of fire when you block with the shield raised`,
  'Elemental Conflux': (x) => `about ${x.damage}% more damage on average, as it boosts one random element at a time`,
  'War Banner': (x) => `about ${x.damage}% more damage while the banner stands, and you plant it each time its Glory is full`,
};
const TWICE = 'Find Weakness is on more than one skill: ';
const HELD = 'can not be held together: ', WIDER = { mace: "Giant's Blood", talisman: 'Lord of the Wilds', staff: 'Instruments of Power', bow: 'Arcane Archery' };
function sort(kind) {        // a site's or the game's word for a weapon -> what the rule asks: its sort and how many hands
  const k = String(kind || '').replace(/-/g, ' ').toLowerCase();
  const s = [['quiver', /quiver/], ['shield', /shield|targe|buckler/], ['focus', /foc(us|i)/], ['bow', /^bow/], ['crossbow', /crossbow/], ['quarterstaff', /quarterst|warstaff/], ['staff', /sta(ff|ve)/], ['talisman', /talisman/],
    ['sceptre', /sceptre/], ['wand', /wand/], ['spear', /spear/], ['dagger', /dagger/], ['claw', /claw/], ['flail', /flail/], ['mace', /mace|sword|axe/]].find(([, re]) => re.test(k));
  return s && { sort: s[0], two: /^two|^2/.test(k) || ['bow', 'crossbow', 'quarterstaff', 'staff', 'talisman'].includes(s[0]) };
}
function together(m, o, has) {   // null: fine (or not known); else the passive that would allow it, or ''
  if (!m || !o) return null;
  const giant = has("Giant's Blood") || has('The Bringer of Rain') || has('Treefingers');     // (both uniques give it: their own lines)
  if (m.sort === 'bow') return o.sort === 'quiver' || (o.sort === 'wand' && has('Arcane Archery')) ? null : o.sort === 'wand' ? WIDER.bow : '';
  if (m.sort === 'talisman') return o.sort !== 'sceptre' || o.unique ? '' : has('Lord of the Wilds') ? null : WIDER.talisman;
  if (/staff$/.test(m.sort)) return o.sort !== 'focus' ? '' : has('Instruments of Power') ? null : WIDER.staff;
  if (m.two && m.sort !== 'mace') return '';
  if ((m.two || (o.two && o.sort === 'mace')) && !giant) return (['shield', 'focus', 'sceptre'].includes(o.sort) || o.sort === 'mace' || (!o.two && o.sort !== 'spear' && o.sort !== 'quiver')) ? WIDER.mace : '';
  if (['shield', 'focus', 'sceptre'].includes(o.sort) || (o.sort === 'mace' && o.two)) return null;
  return o.two || o.sort === 'quiver' || o.sort === 'spear' || ['wand', 'sceptre'].includes(m.sort) ? '' : null;
}
const OUT = 'skills taken out: ', LEFT = 'does nothing in this build: ', SPARE = 'jewels nothing on the tree needs: ', MANY = 'more of a jewel than the game lets you socket: ';
// (how many of a jewel: rune_limits.json, from the game's own table. Six names stood here by hand, and four builds with two Heart of
// the Well or two Heroic Tragedy got no note, 25 Dec 2026)

function idleCheck({ data, dir, site = null, slugs = null, write, log = () => {} }) {
  const S = site || path.join(dir, '..'), j = (f) => shared(f), at = (f) => path.join(S, 'data', f);
  const { called } = require(path.join(S, 'step_levels.js'));
  const res = { out: 0, builds: 0, named: 0 };
  if (![at('gems.json'), at('tree.json'), at('support_needs.json')].every((f) => fs.existsSync(f))) return res;
  const tree = j(at('tree.json')), PW = require(path.join(S, 'passive_works.js')), { TreeModel } = require(path.join(S, 'model.js'));
  if (!PW.ready()) PW.init({ gems: j(at('gems.json')), tree, needs: j(at('support_needs.json')), renamed: fs.existsSync(at('tree_new_ids.json')) ? j(at('tree_new_ids.json')).renamed : {} });
  const f0 = path.join(data || '', 'build_fixes', 'idle_skills.json'), plan = data && fs.existsSync(f0) ? j(f0).builds || {} : {};
  const f1 = path.join(data || '', 'build_fixes', 'spirit_first_out.json'), firstOut = data && fs.existsSync(f1) ? j(f1).builds || {} : {};
  const f4 = path.join(data || '', 'build_fixes', 'rune_picks.json'), pickFile = data && fs.existsSync(f4) ? j(f4) : {}, pickIn = pickFile.builds || {};
  const f5 = path.join(data || '', 'build_fixes', 'anoint_picks.json'), anointIn = data && fs.existsSync(f5) ? j(f5) : {};
  const f6 = path.join(data || '', 'build_fixes', 'jewel_picks.json'), jewelIn = data && fs.existsSync(f6) ? j(f6).builds || {} : {};
  const f9 = path.join(data || '', 'build_fixes', 'asc_picks.json'), ascIn = data && fs.existsSync(f9) ? j(f9).builds || {} : {};
  const fSup = path.join(data || '', 'build_fixes', 'support_picks.json'), supIn = data && fs.existsSync(fSup) ? j(fSup).builds || {} : {};
  const f8 = path.join(data || '', 'build_fixes', 'buff_picks.json'), buffIn = data && fs.existsSync(f8) ? j(f8).builds || {} : {};
  const f7 = path.join(data || '', 'build_fixes', 'tree_spare.json'), treeIn = data && fs.existsSync(f7) ? j(f7).builds || {} : {};
  const f3 = at('rune_limits.json'), lim = fs.existsSync(f3) ? j(f3) : {}, limits = Object.fromEntries(['one', 'ancient', 'legacy', 'gone'].map((k) => [k, new Set(lim[k] || [])]));
  // some guides give a rune by its web name ("soul-core-of-quipolatl")
  const jewelMax = new Map(Object.entries(lim.jewels || {}).map(([k, v]) => [slugOf(k), [k, v]])), historic = new Map((lim.historic || []).map((k) => [slugOf(k), k]));
  const runeSlug = (s) => String(s).toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), runeBy = new Map(Object.values(limits).flatMap((s) => [...s]).map((x) => [runeSlug(x), x]));
  const f2 = path.join(data || '', 'build_fixes', 'spirit_spare.json'), spareIn = data && fs.existsSync(f2) ? j(f2).builds || {} : {};
  const f10 = path.join(data || '', 'build_fixes', 'still_short.json'), short10 = data && fs.existsSync(f10) ? j(f10) : {}, shortIn = short10.builds || {}, starsIn = short10.stars || {};
  const kinds = new Map((fs.existsSync(at('lootfilter/items.json')) ? j(at('lootfilter/items.json')) : []).map((x) => [x[0], x[1]]));
  // the kind of a weapon: the guide's own word for it, else its base's
  const kind = (g) => { const s = sort(g.class || kinds.get(String(g.base || g.name || '').replace(/^(Superior|Exceptional|Runeforged|Runemastered) /, ''))); return s && { ...s, unique: g.unique }; };
  const N = PW.nodes(), LIVE = new Set(['notable', 'keystone', 'jewel']);
  const where = (ts, n) => (ts.length === n ? '' : ts.length > 2 ? ` (${ts.length} stages)` : ` (${ts.map((t) => `"${t}"`).join(', ')})`);
  for (const f of fs.readdirSync(dir)) {
    const slug = f.slice(0, -5);
    if (!f.endsWith('.json') || f === 'index.json' || (slugs && !slugs.has(slug))) continue;
    const b = j(path.join(dir, f)), out = new Map(), left = new Map(), idle = new Map();
    if (!Array.isArray(b.stages)) continue;
    PW.forBuild(b);
    let ch = false;
    for (const st of b.stages) {
      const mine = (plan[slug] || {})[st.title] || [];
      let bad = PW.idleSkills(st);
      const go = bad.filter((x) => mine.includes(x.skill));
      if (go.length) {
        const kept = st.gems.map((g, i) => (go.some((x) => x.skill === g.skill) ? -1 : i)).filter((i) => i >= 0);
        st.gems = kept.map((i) => st.gems[i]);
        // the support copies taken out are remembered by their row: a row that moved up, or is gone (26 Dec 2026: a repeat run and a
        // fresh import differed in two builds)
        if (st.supportsOut) {
          const lost = st.supportsOut.filter((o) => go.some((x) => x.skill === o.skill));
          st.supportsOut = st.supportsOut.filter((o) => !lost.includes(o)).map((o) => (o.row == null ? o : { ...o, row: kept.indexOf(o.row) }));
          if (!st.supportsOut.length) delete st.supportsOut;
          for (const o of lost) if (!b.stages.some((y) => (y.supportsOut || []).some((z) => z.support === o.support))) {
            const head = 'Supports taken out: ';
            b.problems = (b.problems || []).map((p) => {
              if (!p.startsWith(head)) return p;
              const left = p.slice(head.length).replace(/\.$/, '').split('; ').filter((x) => !x.startsWith(`an extra ${o.support} (`));
              return left.length ? `${head}${left.join('; ')}.` : null;
            }).filter(Boolean);
          }
        }
        st.tookOut = [...(st.tookOut || []), ...go.map((x) => ({ skill: x.skill, needs: x.needs }))];
        PW.forget(st);
        res.out += go.length; ch = true; bad = bad.filter((x) => !go.includes(x));
      }
      for (const x of st.tookOut || []) { const k = `${x.skill} (it needs ${x.needs})`; if (!out.has(k)) out.set(k, []); out.get(k).push(st.title); }
      for (const x of bad) { const k = `${x.skill} (it needs ${x.needs})`; if (!left.has(k)) left.set(k, []); left.get(k).push(st.title); }
    }
    const spare = new Map(), many = new Map();
    for (const st of b.stages) {
      const has = {};
      for (const x of st.jewels || []) if (x.unique) { const k = slugOf(String(x.name || '').replace(/(\s*\([^)]*\))+$/, '').replace(/ \d+$/, '')); has[k] = (has[k] || 0) + 1; }
      const over = Object.keys(has).filter((k) => jewelMax.has(k) && has[k] > jewelMax.get(k)[1]).map((k) => `${jewelMax.get(k)[0]} x${has[k]}`);
      const old = Object.keys(has).filter((k) => historic.has(k));
      if (old.reduce((s, k) => s + has[k], 0) > 1) over.push(old.map((k) => `${historic.get(k)}${has[k] > 1 ? ` x${has[k]}` : ''}`).join(' and '));
      for (const s of over) { if (!many.has(s)) many.set(s, []); if (!many.get(s).includes(st.title)) many.get(s).push(st.title); }
      const js = (st.jewels || []).filter((x) => /^(from nothing|controlled metamorphosis) \(/i.test(x.name || ''));
      if (!js.length || !st.alloc || st.sameAs || !(st.zones || []).length) continue;
      const m = new TreeModel(tree);
      m.load({ cls: b.class, asc: b.ascId, alloc: st.alloc, attr: st.attr, granted: st.granted || [], zones: st.zones, starts: st.starts || [], choices: st.choices || {} });
      const home = [0, 1, 2, 3].map((k) => m.joined(m.alloc, k));
      for (const x of js) {
        const z = m.zones.find((q) => (q.kind === 'ring' ? q.node === x.node && /^controlled/i.test(x.name) : q.kind === 'fromNothing' && x.name.includes(`(${m.nodes.get(q.node).name})`)));
        if (!z || [...m.alloc].some(([id, k]) => !m.granted.has(id) && !home[k].has(id) && m.inZone(m.nodes.get(id), [z]))) continue;
        const k = x.name.replace(/ \(unique\)$/, '');
        if (!spare.has(k)) spare.set(k, []);
        if (!spare.get(k).includes(st.title)) spare.get(k).push(st.title);
      }
    }
    const held = new Map();
    for (const st of b.stages) {
      const has = (name) => (st.alloc || []).some(([i]) => (N.get(i) || {}).name === name) || (st.gear || []).some((g) => g.name === name || JSON.stringify(g).includes(`Allocates ${name}`));
      for (const s of ['I', 'II', 'III']) {
        const [m, o] = ['mainHand', 'offHand'].map((h) => (st.gear || []).find((g) => g.slot === `${h} (Weapon Set ${s})`));
        const no = m && o ? together(kind(m), kind(o), has) : null;
        if (no === null) continue;
        const turned = together({ ...kind(o), unique: o.unique }, { ...kind(m), unique: m.unique }, has) === null;
        const k = `${m.name} and ${o.name} (${turned ? `only with ${o.name} in the main hand` : no ? `only with ${no}, which the step does not take` : `${kind(m).two ? m.name : o.name} needs both hands`})`;
        if (!held.has(k)) held.set(k, []);
        if (!held.get(k).includes(st.title)) held.get(k).push(st.title);
      }
    }
    const twice = new Map();
    for (const st of b.stages) {
      const on = [...new Set((st.gems || []).filter((g) => (g.supports || []).includes('Find Weakness')).map((g) => g.skill))];
      if (on.length < 2) continue;
      const k = `${on.slice(0, -1).join(', ')} and ${on.at(-1)}`;
      if (!twice.has(k)) twice.set(k, []);
      if (!twice.get(k).includes(st.title)) twice.get(k).push(st.title);
    }
    const hexes = new Map(); let noWhispers = false;      // (a step that lacks Whispers of Doom: only then is it worth naming)
    for (const st of b.stages) {
      const items = JSON.stringify([st.gear || [], st.jewels || []]), names = new Set((st.alloc || []).map(([i]) => (N.get(i) || {}).name));
      if (items.includes('Liminal Coil') || /Curses you inflict ignore Curse limit/i.test(items)) continue;
      // each item that gives room counts once, whether the step lists its line or only its name; Windscream's line is Whispers of Doom
      const whispers = names.has('Whispers of Doom') || /Whispers of Doom|Windscream/.test(items) || (st.anoint || []).includes('Whispers of Doom');
      const worn = [...(st.gear || []), ...(st.jewels || [])].map((x) => JSON.stringify(x)).filter((x) => /can apply an additional Curse/i.test(x) || ONE_MORE_WORN.some((n) => x.includes(n)));
      const room = 1 + ONE_MORE.filter((x) => (x === 'Whispers of Doom' ? whispers : names.has(x) || items.includes(x))).length + new Set(worn).size;
      const on = new Map();
      for (const g of st.gems || []) {
        const sup = g.supports || [];
        if (sup.some((s) => NO_LIMIT.includes(s))) continue;
        if (CURSES.has(g.skill)) on.set(g.skill, 'cast');
        else if (g.skill === 'Blasphemy') for (const s of sup) if (CURSES.has(s) && !on.has(s)) on.set(s, 'in Blasphemy');
      }
      if (on.size <= room) continue;
      if (!whispers) noWhispers = true;
      const two = [...on.values()].filter((x) => x !== 'cast').length > room;
      const k = `${[...on].sort().map(([c, h]) => `${c} (${h})`).join(', ')}: it can hold ${room}${two ? ', so one of those in Blasphemy holds Spirit for nothing' : ''}`;
      if (!hexes.has(k)) hexes.set(k, []);
      if (!hexes.get(k).includes(st.title)) hexes.get(k).push(st.title);
    }
    const first = new Map();
    for (const x of firstOut[slug] || []) {
      const st = b.stages.find((t) => t.title === x.stage);
      // (its companions and spectres counted, monster_names.js: the biggest holders that add little damage, each with and without supports)
      // (27 Dec 2026: the cheapest skills to leave off that free enough, tools/spirit_leave_out.py; each while the step has it;
      // a fifth entry says it when only some of a minion's are too many: "3 of the 10 Powered Zealots")
      if (x.leave) {
        if (!st || !x.leave.every(([s, , , , , sup]) => (st.gems || []).some((g) => g.skill === s && (!sup || (g.supports || []).includes(sup))))) continue;
        // (what the figures leave out is said, tools/spirit_leave_out.py UNSEEN: "no loss" stood by Eternal Rage in Rage builds, 29 Dec 2026)
        const UNCOUNTED = { 'Savage Fury': 'its damage bonus and Onslaught', 'Eternal Rage': 'the Rage it gives', Blasphemy: 'what its curses do', 'Charge Regulation': 'its charge bonuses', 'Scavenged Plating': 'its armour', 'Clarity I': 'its mana regeneration', 'Clarity II': 'its mana regeneration', 'Vitality I': 'its life regeneration', 'Vitality II': 'its life regeneration' };
        const worth = (d, t, s) => { const w = [d <= -1 ? `${Math.round(-d)}% damage` : '', t <= -1 ? `${Math.round(-t)}% toughness` : ''].filter(Boolean); const un = d > -5 && UNCOUNTED[s] ? `the figures leave out ${UNCOUNTED[s]}` : ''; return w.length ? `costs ${w.join(' and ')}${un ? `; ${un}` : ''}` : un || 'no loss in the figures'; };
        const k = `${x.short} Spirit short: leave off ${x.leave.map(([s, h, d, t, part, sup]) => `${part || s} (frees ${h}, ${worth(d, t, sup || (part ? '' : s))})`).join(' and ')}${x.more ? `, and find ${x.more} more Spirit on gear` : ''}`;
        if (!first.has(k)) first.set(k, []);
        first.get(k).push(st.title);
        continue;
      }
      if (x.holders) {
        if (!st || !x.holders.every(([s]) => (st.gems || []).some((g) => g.skill === s))) continue;
        const k = `with its companions and spectres it is ${x.short} short, and these add little damage: ${x.holders.map(([s, h, bare]) => (s === 'Blasphemy' || bare > h - 5 ? `${s} holds ${h}` : bare < 5 ? `the supports in ${s} hold ${h}` : `${s} holds ${h} (${bare} without its supports)`)).join(', ')}`;
        if (!first.has(k)) first.set(k, []);
        first.get(k).push(st.title);
        continue;
      }
      if (!st || !(st.gems || []).some((g) => g.skill === x.skill && x.spells.every((s) => (g.supports || []).includes(s)))) continue;
      const adds = x.adds < 0.5 ? 'adds next to no damage' : `adds about ${Math.round(x.adds) || 1}% damage`;
      const k = `${x.skill} with ${x.spells.join(' and ')} holds ${x.holds} Spirit and ${adds} (the step is ${x.short} short)`;
      if (!first.has(k)) first.set(k, []);
      first.get(k).push(st.title);
    }
    const oneRune = new Map(), goneRune = new Map();
    for (const st of b.stages) {
      const say = new Set();
      for (const set of [1, 2]) {
        const worn = {};
        for (const g of st.gear || []) {
          const own = /Set II\)/.test(g.slot) ? 2 : /Set I\)|^weapon/.test(g.slot) ? 1 : 0;
          if ((own && own !== set) || /Set III\)/.test(g.slot)) continue;
          // (a rune on the body is no item the game could switch off, and no source says what a second one does there; 26 Dec 2026)
          for (const r0 of g.class === 'rune' ? [] : runesOf(g)) {
            const r = runeBy.get(runeSlug(r0)) || r0;
            const k = limits.one.has(r) ? r : limits.ancient.has(r) ? GROUP.ancient : limits.legacy.has(r) ? GROUP.legacy : null;
            if (k) (worn[k] = worn[k] || []).push([r, runeSlot(g.slot)]);
          }
        }
        for (const [k, l] of Object.entries(worn)) if (l.length > 1) {
          const at = [...new Set(l.map((x) => x[1]))].join(', ');
          say.add(k === l[0][0] ? `${k} x${l.length} (${at})` : `${[...new Set(l.map((x) => x[0]))].join(' and ')} (${at}; one of all ${k})`);
        }
      }
      for (const k of say) { if (!oneRune.has(k)) oneRune.set(k, []); if (!oneRune.get(k).includes(st.title)) oneRune.get(k).push(st.title); }
      for (const g of st.gear || []) for (const r of runesOf(g).map((x) => runeBy.get(runeSlug(x)) || x)) if (limits.gone.has(r)) {
        const k = `${r} (${runeSlot(g.slot)})`;
        if (!goneRune.has(k)) goneRune.set(k, []);
        if (!goneRune.get(k).includes(st.title)) goneRune.get(k).push(st.title);
      }
    }
    const runePick = new Map();
    for (const x of pickIn[slug] || []) {
      const st = b.stages.find((s) => s.title === x.stage && (s.gear || []).length), g = st && st.gear.find((y) => y.slot === x.slot);
      if (!g) continue;
      const inIt = runesOf(g).map(runeSlug), all = st.gear.flatMap(runesOf).map(runeSlug);
      if (x.instead ? !inIt.includes(runeSlug(x.instead)) : inIt.length) continue;
      if (inIt.includes(runeSlug(x.rune)) || (limits.one.has(x.rune) && all.includes(runeSlug(x.rune)))) continue;
      const k = `${x.rune} in the ${runeSlot(x.slot)}${x.instead ? ` instead of ${x.instead}` : ', which lists none'}: ${x.damage}% more damage`;
      if (!runePick.has(k)) runePick.set(k, []);
      runePick.get(k).push(st.title);
    }
    const jewelPick = new Map();
    for (const x of jewelIn[slug] || []) {
      const st = b.stages.find((s) => s.title === x.stage), w = st && (st.jewels || []).find((y) => y && Number(y.node) === x.node);
      if (!w || x.have.some((l) => !((w.lines || []).length ? w.lines : w.mods || []).some((m) => jewelLine(m) === l))) continue;
      const k = `${/^[AEIOU]/.test(x.to[0]) ? 'an' : 'a'} ${x.to[0]} with ${x.to.slice(1).join(', ')}, in place of the one with ${x.have.join(' and ')}: ${x.damage}% more damage`;
      if (!jewelPick.has(k)) jewelPick.set(k, []);
      jewelPick.get(k).push(st.title);
    }
    const ascPick = new Map();
    for (const x of ascIn[slug] || []) {
      const st = b.stages.find((s) => s.title === x.stage), have = new Set(((st || {}).alloc || []).map(([i]) => i));
      if (!st || !x.out.every((i) => have.has(i)) || x.in.some((i) => have.has(i))) continue;
      const big = (l) => l.map((i) => N.get(i)).find((n) => n && n.kind !== 'small').name, was = big(x.out);
      const k = `${big(x.in)} in place of ${was}${ASC_GIVES[was] ? ` (which ${ASC_GIVES[was]})` : ''}: ${x.damage ? `${x.damage}% more damage` : `${x.tough}% tougher`}`;
      if (!ascPick.has(k)) ascPick.set(k, []);
      ascPick.get(k).push(st.title);
    }
    const supPick = new Map();
    for (const x of supIn[slug] || []) {
      const st = b.stages.find((s) => s.title === x.stage), g = ((st || {}).gems || []).find((g) => g.skill === x.skill && (g.supports || []).includes(x.out));
      if (!g || g.supports.includes(x.in)) continue;
      const k = `${x.in} instead of ${x.out} on ${x.skill}: about ${x.damage}% more damage${SUPPRICE[x.in] || ''}`;
      if (!supPick.has(k)) supPick.set(k, []);
      supPick.get(k).push(st.title);
    }
    const buffPick = new Map();
    for (const x of buffIn[slug] || []) {
      const st = b.stages.find((s) => s.title === x.stage), has = (n) => ((st || {}).gems || []).some((g) => g.skill === n);
      if (!st || !has(x.out) || has(x.in)) continue;
      const k = `${x.in} in place of ${x.out}: ${x.damage ? `${x.damage}% more damage` : `${x.tough}% tougher`}${/Banner/.test(x.in) ? ' while the banner stands' : ''}, without ${/^Herald/.test(x.out) ? 'the explosions that clear packs' : GIVES_UP[x.out]}`;
      if (!buffPick.has(k)) buffPick.set(k, []);
      buffPick.get(k).push(st.title);
    }
    const treePick = new Map();
    for (const x of treeIn[slug] || []) {
      const st = b.stages.find((s) => s.title === x.stage), have = new Set(((st || {}).alloc || []).map(([i]) => i));
      if (!st || !x.out.every((i) => have.has(i)) || x.in.some(([i]) => have.has(i))) continue;
      const nm = (i) => (N.get(i) || {}).name, big = x.in.filter(([i]) => (N.get(i) || {}).kind === 'notable').map(([i]) => nm(i));
      const from = new Map();
      for (const i of x.out) from.set(nm(i), (from.get(nm(i)) || 0) + 1);
      const said = [...from].map(([k, c]) => (k === 'Attribute' ? `${c} attribute point${c > 1 ? 's' : ''}` : c > 1 ? `${k} (${c})` : k));
      const list = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a[0]);
      const k = `${list(said)} moved to ${list(big)}${x.in.length > big.length ? ' and the way there' : ''}${x.in[0][1] ? ` (weapon set ${['', 'I', 'II', 'III'][x.in[0][1]]})` : ''}: ${x.damage ? `${x.damage}% more damage` : `${x.tough}% tougher`}`;
      if (!treePick.has(k)) treePick.set(k, []);
      treePick.get(k).push(st.title);
    }
    const shut = new Map();
    for (const st of b.stages) {
      const J = (st.jewels || []).filter(Boolean), W = J.filter((w) => SINISTER.has(Number(w.node)));
      if (!W.length || J.some((w) => /Voices/.test(`${w.name || ''} ${w.jewel || ''}`))) continue;
      const gift = [...(st.anoint || []), ...(st.gear || []).flatMap((g) => [g.anoint, ...(g.mods || []), g.pob, g.raw])].some((x) => /Zarokh.s Gift/.test(String(x || '')));
      const out = W.filter((w) => !(gift && Number(w.node) === 11184));
      if (!out.length) continue;
      const k = out.length === 1 && Number(out[0].node) === 11184 ? "1 jewel needs the anointment Zarokh's Gift or the jewel Voices" : `${out.length} jewel${out.length > 1 ? 's need' : ' needs'} the jewel Voices`;
      if (!shut.has(k)) shut.set(k, []);
      shut.get(k).push(st.title);
    }
    const free = [];
    for (const x of (pickFile.free || {})[slug] || []) {
      const st = b.stages.find((s) => s.title === x.stage), by = new Map();
      if (!st || x.put.some(([slot, rune]) => { const g = (st.gear || []).find((y) => y.slot === slot); return !g || runesOf(g).map(runeSlug).includes(runeSlug(rune)); })) continue;
      for (const [slot, rune] of x.put) by.set(rune, [...(by.get(rune) || []), runeSlot(slot)]);
      free.push(`${[...by].map(([r, s]) => `${r} in the ${[...new Set(s)].map((y) => y + (s.filter((z) => z === y).length > 1 ? ` (${s.filter((z) => z === y).length})` : '')).join(' and the ')}`).join(', ')}: about ${x.tough}% tougher${where([x.stage], b.stages.length)}`);
    }
    const anointPick = new Map(), anointWhy = new Set();
    for (const x of (anointIn.builds || {})[slug] || []) {
      const st = b.stages.find((s) => s.title === x.stage && (s.gear || []).some((g) => g.slot === 'amulet'));
      if (!st || (st.anoint || []).includes(x.to) || (x.instead ? !(st.anoint || []).includes(x.instead) : (st.anoint || []).length)) continue;
      const k = `${x.to}${x.instead ? ` instead of ${x.instead}` : (x.names ? ` (the guide names ${x.names})` : ' (the guide gives none)')}: ${x.damage}% more damage`;
      if (!anointPick.has(k)) anointPick.set(k, []);
      anointPick.get(k).push(st.title);
      for (const y of [x.why || x.instead, x.to]) if ((anointIn.why || {})[y]) anointWhy.add(anointIn.why[y]);
    }
    const second = new Map();
    // an endgame amulet with no anointment named: one free notable is left unused, and nothing said so (27 Dec 2026: 212 steps). What the
    // guide puts there in another step is told; the nearest one, a later one first
    const bareAmulet = new Map(), late = b.stages.filter((s) => !/^Level /.test(s.title || ''));
    for (const [i, st] of late.entries()) {
      const am = (st.gear || []).find((g) => g.slot === 'amulet');
      if (!am || (st.anoint || []).length || /Allocates |\bCorrupted\b/.test(JSON.stringify(am))) continue;
      if ((anointIn.builds || {})[slug] && anointIn.builds[slug].some((x) => x.stage === st.title && !x.instead)) continue;
      const near = late.map((_, k) => k).filter((k) => (late[k].anoint || []).length).sort((x, y) => Math.abs(x - i) - Math.abs(y - i) || y - x)[0];
      const k = near === undefined ? '' : `the guide has ${late[near].anoint.join(' and ')} in "${called(b.stages, late[near])}"`;
      if (!bareAmulet.has(k)) bareAmulet.set(k, []);
      bareAmulet.get(k).push(`"${called(b.stages, st)}"`);
    }
    for (const x of (anointIn.second || {})[slug] || []) {
      const st = b.stages.find((s) => s.title === x.stage), h = ((st || {}).gear || []).find((g) => g.slot === 'helmet');
      if (!h || !/raven-?\s?touched/i.test(JSON.stringify([h.runes, h.mods, h.pob])) || /Allocates /.test(JSON.stringify([h.mods, h.pob])) || (st.anoint || []).includes(x.to)) continue;
      const charges = (st.gems || []).some((g) => g.skill === 'Charge Regulation') && !(st.anoint || []).includes('Thaumaturgic Generator');
      const k = charges ? 'Thaumaturgic Generator, which gives Charge Regulation its charges' : `${x.to}, ${x.damage}% more damage`;
      if (!second.has(k)) second.set(k, []);
      second.get(k).push(st.title);
    }
    const lacks = new Map();
    for (const [t, x] of Object.entries(shortIn[slug] || {})) {
      if (!b.stages.some((s) => s.title === t)) continue;
      const names = (o) => Object.entries(o || {}).map(([k, v]) => (Array.isArray(v) ? `${k} ${v[0]} of ${v[1]}` : `${k} ${v}`)).join(', ');
      const k = [x.res ? `${names(x.res)} resistance (the cap is 75)` : '', names(x.attr)].filter(Boolean).join('; ');
      if (!lacks.has(k)) lacks.set(k, []);
      lacks.get(k).push(t);
    }
    const stars = Object.entries(starsIn[slug] || {}).filter(([t]) => b.stages.some((s) => s.title === t && (s.gems || []).some((g) => g.skill === 'The Stars Answer')));
    const room = new Map();
    for (const x of spareIn[slug] || []) {
      const st = b.stages.find((t) => t.title === x.stage);
      if (!st || !FITS[x.gem] || (st.gems || []).some((g) => g.skill === x.gem)) continue;
      const k = `${x.gem} (level ${x.level}) fits in the ${x.spare} Spirit left over: ${FITS[x.gem](x)}`;
      if (!room.has(k)) room.set(k, []);
      room.get(k).push(st.title);
    }
    const noflask = new Map();
    for (const st of b.stages) {
      const has = (name) => (st.alloc || []).some(([i]) => (N.get(i) || {}).name === name) || (st.gear || []).some((g) => String(g.name || '').replace(' (unique)', '') === name);
      const G = st.gear || [], small = G.filter((g) => /flask|charm/i.test(g.slot || '')), bare = small.filter((g) => !g.unique && /Flask|Charm/.test(g.name || '')), CI = has('Chaos Inoculation');
      if (!bare.length || !(st.gems || []).length) continue;
      const rest = PW.pool({ ...st, gear: G.filter((g) => !bare.includes(g)) }), text = [rest.sk, rest.gear, rest.tree, rest.own, rest.lines].join('\n').replace(/\d+% (?:increased|more|less|reduced)[^\n"]*Recovery from Flasks|grant \d+ (?:Life|Mana) Flask Charges|increased Life recovery from Flasks/gi, '');
      const say = (k) => { if (!noflask.has(k)) noflask.set(k, []); if (!noflask.get(k).includes(st.title)) noflask.get(k).push(st.title); };
      for (const g of bare) {
        const n = `${g.name || ''} ${g.base || ''}`, own = (g.mods || []).join(' ');
        if (/Life Flask/.test(n) && (CI || has('Vaal Pact')) && !/Minion/.test(own) && !FLASK_USED.test(text)) say(CI ? 'the life flask (with Chaos Inoculation your life is always 1)' : 'the life flask (with Vaal Pact only leech gives life back)');
        if (/Mana Flask/.test(n) && (has('Blood Magic') || /^\s*(Blood Magic|You have no Mana)\s*$/im.test(rest.gear.replace(/",\s*"|\["|"\]/g, '\n'))) && !FLASK_MANA.test(text)) say('the mana flask (with Blood Magic you have no mana)');
        if (CI && !has('Pragmatism') && !/another Charm/i.test(text)) for (const [c, w] of [['Staunching Charm', 'Bleeding'], ['Antidote Charm', 'chaos damage, so poison does nothing']]) if (n.includes(c)) say(`the ${c} (Chaos Inoculation makes you immune to ${w})`);
      }
    }
    const jnouse = new Map();
    for (const st of b.stages) {
      const p = PW.pool(st), worn = new Set((st.jewels || []).map((w) => (/ruby|emerald|sapphire|diamond/i.exec(`${w.name || ''} ${w.base || ''}`) || [''])[0].toLowerCase()));
      // (the reach is the largest a Time-Lost jewel can have, so what is named here gives nothing at any size)
      const near = (w, kinds) => { const s = N.get(Number(w.node)); return !s || !taken.has(Number(w.node)) || [...taken].some((i) => { const q = N.get(i); return q && i !== s.id && !q.asc && kinds.includes(q.kind) && Math.hypot(q.x - s.x, q.y - s.y) <= REACH; }); };
      const taken = new Set((st.alloc || []).map(([i]) => i));
      for (const w of st.jewels || []) for (const l of (w.lines || []).length ? w.lines : w.mods || []) {
        if (typeof l !== 'string' || !/ /.test(l)) continue;
        const two = /(?:while|if) you have an? (\w+) and an? (\w+) socketed in your tree/i.exec(l);
        const need = two ? [two[1], two[2]].filter((x) => !worn.has(x.toLowerCase())).map((x) => `${/^[aeiou]/i.test(x) ? 'an' : 'a'} ${x} too`).join(' and ') : PW.lineNeeds(l, p)
          || (/^Notable Passive Skills in Radius also grant/i.test(l) && !near(w, ['notable']) ? 'a notable you have taken within its reach' : /^Small Passive Skills in Radius also grant/i.test(l) && !near(w, ['small', 'attribute']) ? 'a small passive you have taken within its reach' : '');
        if (!need) continue;
        if (!jnouse.has(need)) jnouse.set(need, { lines: new Set(), at: [] });
        const x = jnouse.get(need);
        x.lines.add(l.replace(/^(Notable|Small) Passive Skills in Radius also grant /i, '')); if (!x.at.includes(st.title)) x.at.push(st.title);
      }
    }
    const nouse = new Map();
    for (const st of b.stages) {
      const has = (name) => (st.alloc || []).some(([i]) => (N.get(i) || {}).name === name) || (st.gear || []).some((g) => g.name === name);
      for (const [who, why, kinds] of SWITCHED_OFF) {
        if (!has(who)) continue;
        for (const g of st.gear || []) {
          if (g.unique) continue;
          for (const m of g.mods || []) for (const [what, re, but] of kinds) {
            if (!re.test(typeof m === 'string' ? m : m.text || '') || (but && has(but))) continue;
            const k = `${who} (${why})`, slot = String(g.slot || '').replace(/ \(.*/, '');
            if (!nouse.has(k)) nouse.set(k, { on: new Map(), at: [] });
            const x = nouse.get(k);
            if (!x.on.has(what)) x.on.set(what, new Set());
            x.on.get(what).add(slotName(slot));
            if (!x.at.includes(st.title)) x.at.push(st.title);
          }
        }
      }
    }
    // the passives: the last stage says it, the tree everyone ends on
    const st = [...b.stages].reverse().find((x) => x.alloc);
    if (st) {
      const d = PW.dead(st);
      if (d.length) {
        const m = new TreeModel(tree);
        m.load({ cls: b.class, asc: b.ascId, alloc: st.alloc, attr: st.attr, granted: st.granted || [], zones: st.zones || [], starts: st.starts || [], choices: st.choices || {} });
        const loose0 = new Set(m.unconnected([])), dead = new Set(d.map((x) => x.id));
        for (const x of d) {
          const md = m.alloc.get(x.id); m.alloc.delete(x.id);
          // (what the road is for: a socket with a jewel in it before a notable on the way. 30 Dec 2026: 20 notes said "only the way to
          // Reusable Ammunition" where the road ends at the socket that holds the build's jewel)
          const off = m.unconnected([]).filter((i) => !loose0.has(i) && !dead.has(i)).map((i) => N.get(i)).filter((n) => n && LIVE.has(n.kind));
          const jewel = off.find((n) => n.kind === 'jewel' && (st.jewels || []).some((j) => +j.node === n.id)), to = jewel ? { name: 'a Jewel Socket the build uses' } : off[0];
          m.alloc.set(x.id, md);
          const k = `${x.needs}|${to ? to.name : ''}|${x.fed || ''}`;
          if (!idle.has(k)) idle.set(k, { needs: x.needs, to: to && to.name, fed: x.fed, names: new Map() });
          const c = idle.get(k).names; c.set(x.name, (c.get(x.name) || 0) + 1);
        }
      }
    }
    const n = b.stages.length, names = (m) => [...m].map(([a, c]) => (c > 1 ? `${a} x${c}` : a)).join(', ');
    const says = [
      [OUT, out.size ? OUT + [...out].map(([k, t]) => k + where(t, n)).join('; ') + '. In those steps nothing does that, so the Spirit is better kept for something else' : null],
      [LEFT, left.size || idle.size ? LEFT + [...[...left].map(([k, t]) => k + where(t, n)), ...[...idle.values()].map((x) => `${names(x.names)} (needs ${x.needs}${x.to ? `; only the way to ${x.to}` : ''}${x.fed ? `; counts only for the ${x.fed} beside it` : ''})`)].join('; ') : null],
      [SPARE, spare.size ? SPARE + [...spare].map(([k, t]) => k.replace(/([a-z])([A-Z][a-z]+ ring\))/, '$1-$2') + where(t, n)).join('; ') + '. Every passive in its area is joined up by a path (or none is taken), so another jewel in that socket gives more' : null],
      [HELD, held.size ? HELD + [...held].map(([k, t]) => k + where(t, n)).join('; ') + '. Where nothing allows it, leave one of the two out; Build Stats counts both, so it says too much there' : null],
      [TWICE, twice.size ? TWICE + [...twice].map(([k, t]) => k + where(t, n)).join('; ') + '. It only works on an enemy at full life, so only the first of them to hit gets anything from it; the others can take another support' : null],
      [HEXES, hexes.size ? HEXES + [...hexes].map(([k, t]) => k + where(t, n)).join('; ') + (noWhispers ? '. Whispers of Doom on the tree makes room for one more; without it, pick' : '. Pick') + ' the curse you want on that enemy' : null],
      [FIRST, first.size ? FIRST + [...first].map(([k, t]) => k + where(t, n)).join('; ') + '. Figures against one tough boss' : null],
      [SHORT, lacks.size ? SHORT + [...lacks].map(([k, t]) => k + where(t, n)).join(' | ') : null],
      [STARS, stars.length ? `${STARS}The Stars Answer, which asks for 10,000 Mana before a star falls; the gear shown gives ${stars.map(([t, m]) => m.toLocaleString('en-US') + where([t], n)).join(', ')}, and Mana can Overflow to half as much again at the most. Build Stats counts no damage for it` : null],
      [UNUSED, room.size ? UNUSED + [...room].map(([k, t]) => k + where(t, n)).join('; ') + '. Figures against one tough boss' : null],
      [ONERUNE, oneRune.size ? ONERUNE + [...oneRune].map(([k, t]) => k + where(t, n)).join('; ') + '. A character can wear only one of each, and the game switches off every item that holds a second. Keep one and put another rune in the other sockets' : null],
      [GONERUNE, goneRune.size ? GONERUNE + [...goneRune].map(([k, t]) => k + where(t, n)).join('; ') + '. They can not be found any more, so put another rune there' : null],
      [RUNEPICK, runePick.size ? RUNEPICK + [...runePick].map(([k, t]) => k + where(t, n)).join('; ') + '. Figures against one tough boss' : null],
      [ASCPICK, ascPick.size ? ASCPICK + [...ascPick].map(([k, t]) => k + where(t, n)).join('; ') : null],
      [SUPPICK, supPick.size ? SUPPICK + [...supPick].map(([k, t]) => k + where(t, n)).join('; ') : null],
      [BUFFPICK, buffPick.size ? BUFFPICK + [...buffPick].map(([k, t]) => k + where(t, n)).join('; ') + `${buffPick.size > 1 ? '. One or the other' : ''}` : null],
      [TREEPICK, treePick.size ? TREEPICK + [...treePick].map(([k, t]) => k + where(t, n)).join('; ') + `. Figures against one tough boss${treePick.size > 1 ? '; pick one, they use the same points' : ''}` : null],
      [JEWELPICK, jewelPick.size ? JEWELPICK + [...jewelPick].map(([k, t]) => k + where(t, n)).join('; ') + '. Figures against one tough boss, with the middle of each roll' : null],
      [SHUT, shut.size ? SHUT + [...shut].map(([k, t]) => k + where(t, n)).join('; ') + '. The step does not name one, so until you have it they do nothing' : null],
      [FREE, free.length ? FREE + 'resistances are short and the guide leaves sockets free. ' + free.join('; ') : null],
      [ANOINTPICK, anointPick.size ? ANOINTPICK + [...anointPick].map(([k, t]) => k + where(t, n)).join('; ') + '. Figures against one tough boss' + [...anointWhy].map((w) => '. ' + w).join('') : null],
      [BAREAMULET, bareAmulet.size ? BAREAMULET + [...bareAmulet].map(([k, t]) => t.join(', ') + (k ? ` (${k})` : '')).join('; ') + '. An amulet that is not corrupted can be anointed with one notable of your choice, which costs no passive point' : null],
      [SECONDPICK, second.size ? SECONDPICK + 'its Raven-Touched Shard allows one, and the guide does not say which. ' + [...second].map(([k, t]) => k + where(t, n)).join('; ') : null],
      [NOFLASK, noflask.size ? NOFLASK + [...noflask].map(([k, t]) => k + where(t, n)).join('; ') + ([...noflask.keys()].some((k) => /charm/i.test(k)) ? '. Another charm would do something there' : ". Any will do there, so don't pay for a good one") : null],
      [NOUSE, nouse.size ? NOUSE + [...nouse].map(([k, x], i) => `${i ? 'With' : 'with'} ${k}, ${[...x.on].map(([what, s]) => `${what} on the ${[...s].join(', ')}`).join('; ')}${where(x.at, b.stages.length)}`).join('. ') + ". Don't pay for those lines when you get your own" : null],
      [JNOUSE, jnouse.size ? JNOUSE + [...jnouse].map(([k, x]) => `${[...x.lines].map((l) => `"${l}"`).join(', ')} (needs ${k}${x.at.length === n ? '' : `; ${x.at.length > 2 ? `${x.at.length} stages` : x.at.map((t) => `"${t}"`).join(', ')}`})`).join('; ') + ". Don't pay for those lines when you get your own" : null],
      [MANY, many.size ? MANY + [...many].map(([k, t]) => k + where(t, n)).join('; ') + '. Put another jewel in the socket left over' : null],
    ];
    // together, in the order above, where the first of them stood: a new kind of note went last on a build that was there and
    // in its place on one made afresh, so the two makes differed (25 Dec 2026: 8 builds)
    const had = b.problems || [], own = (p) => says.some(([head]) => String(p).startsWith(head)), first1 = had.findIndex(own), rest = had.filter((p) => !own(p));
    const at1 = first1 < 0 ? rest.length : first1, ps = [...rest.slice(0, at1), ...says.map(([, line]) => line).filter(Boolean), ...rest.slice(at1)];
    res.named += left.size + idle.size + spare.size + many.size + held.size + twice.size + nouse.size + noflask.size + hexes.size + first.size + room.size + oneRune.size + goneRune.size + runePick.size + anointPick.size + free.length + shut.size + jewelPick.size + treePick.size + buffPick.size + supPick.size + ascPick.size + second.size;
    if (JSON.stringify(ps) !== JSON.stringify(b.problems || [])) { b.problems = ps; ch = true; }
    if (ch) { res.builds++; write(path.join(dir, f), b); }
  }
  log(`build fixes: ${res.out} skills that do nothing taken out; skills and passives that do nothing named in ${res.builds} builds`);
  return res;
}
module.exports = { idleCheck };

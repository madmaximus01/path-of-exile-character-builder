
export const STAGES = [
  { key: 'levelling', name: 'Levelling (campaign)', tiers: ['Level 1 to 21', 'Level 22 to 36', 'Level 36 to 65'], strict: 1, maxDrop: 64 },
  { key: 'early', name: 'Early maps', tiers: ['Early Endgame (65 - 85)'], strict: 2, maxDrop: 70 },
  { key: 'late', name: 'Late maps', tiers: ['Late Endgame (90+)', 'Min-Maxed Endgame'], strict: 3, maxDrop: 86 },
];
export const stageOfTier = (tier) => (STAGES.find((s) => s.tiers.includes(tier)) || STAGES[1]).key;
// a build's name for its filter (without the site and "Build Guide")
// a filter's name: the ascendancy and the build's name without its site and author ("Infernalist Minion Army"), since
// the clear names (data/build_names.json) repeat across ascendancies; an unnamed build keeps its own title
export const shortName = (build) => {
  const n = build.name.replace(/\s*\((Mobalytics|Maxroll|Build Archives)( · [^)]*)?\)$/, '').replace(/ Build Guide$/, '');
  return build.style && !n.includes(build.ascendancy) ? `${build.ascendancy} ${n}` : n;
};
// the seven strictness levels the tree page's "Loot filter for this build" menu offers: each uses the build's gear of
// one stage. Up to Strict the build filter makes sure everything useful shows (every rare of a type it uses, every
// orb and waystone); from Very Strict on, NeverSink's own hiding is kept and the build only adds its hiding and
// highlights, so a stricter level really is stricter.
export const LEVELS = [
  { strict: 0, stage: 'levelling', when: 'Campaign, first acts', blurb: 'Hides almost nothing; it only highlights. Good while nearly every drop is an upgrade.' },
  { strict: 1, stage: 'levelling', when: 'Campaign', blurb: 'Shows every rare and crafting base it can use, but hides weapon and armour types this build never uses, now or at its next step.' },
  { strict: 2, stage: 'early', when: 'First maps', blurb: 'White and blue gear hidden except this build\'s white bases. Every rare it can use, every orb, waystone and unique shows.' },
  { strict: 3, stage: 'late', when: 'Early to middle waystones', blurb: 'As First maps, but for the gear the build wears late: other weapon and armour types, and the best late bases stand out.' },
  { strict: 4, stage: 'late', when: 'Farming waystones', blurb: 'Hides most rares and crafting bases, white and blue flasks and charms, small gold piles, low runes, and Transmutation and Augmentation orbs. This build\'s uniques, bases, runes and gems still stand out.' },
  { strict: 5, stage: 'late', when: 'Tier 14+ waystones', blurb: 'Mainly currency: hides waystones below tier 14, the lowest currency tier and low-value uniques. This build\'s own uniques, runes and white bases, and uniques worth a Divine Orb or more, still show.' },
  { strict: 6, stage: 'late', when: 'Tier 15+ waystones only', blurb: 'The strictest: hides waystones below tier 15, alchemy-grade currency and many boss uniques. This build\'s own uniques, runes and white bases, and uniques worth a Divine Orb or more, still show.' },
];

const CLASS_OF = { 'body-armour': 'Body Armours', boots: 'Boots', gloves: 'Gloves', helmet: 'Helmets', belt: 'Belts', ring: 'Rings', amulet: 'Amulets',
  staff: 'Staves', warstaff: 'Quarterstaves', sceptre: 'Sceptres', talisman: 'Talismans', wand: 'Wands', spear: 'Spears', crossbow: 'Crossbows',
  focus: 'Foci', 'one-hand-mace': 'One Hand Maces', 'two-hand-mace': 'Two Hand Maces', bow: 'Bows', quiver: 'Quivers',
  'one-hand-sword': 'One Hand Swords', 'two-hand-sword': 'Two Hand Swords', dagger: 'Daggers', trap: 'Traps', 'trap-tool': 'Traps',
  buckler: 'Bucklers', lifeflask: 'Life Flasks', manaflask: 'Mana Flasks', utilityflask: 'Charms' };
const SUFFIX = [[/Tower Shield$/, 'Tower Shields'], [/Crest Shield$/, 'Crest Shields'], [/Targe$/, 'Targes'], [/Buckler$/, 'Bucklers'], [/Focus$/, 'Foci'], [/Quiver$/, 'Quivers'], [/Wand$/, 'Wands'], [/Sceptre$/, 'Sceptres'],
  [/Quarterstaff$/, 'Quarterstaves'], [/Staff$/, 'Staves'], [/Crossbow$/, 'Crossbows'], [/Bow$/, 'Bows'], [/Spear$/, 'Spears'], [/Talisman$/, 'Talismans'],
  [/Ring$/, 'Rings'], [/Amulet$/, 'Amulets'], [/Belt$/, 'Belts']];
const WEAPONS = ['Bows', 'Crossbows', 'One Hand Maces', 'Two Hand Maces', 'Quarterstaves', 'Sceptres', 'Spears', 'Staves', 'Talismans', 'Wands', 'Quivers',
  'One Hand Swords', 'Two Hand Swords', 'Daggers', 'Traps',
  'Tower Shields', 'Targes', 'Crest Shields', 'Bucklers', 'Foci'];
const ARMOUR = ['Body Armours', 'Boots', 'Gloves', 'Helmets'];
const JEWELLERY = ['Amulets', 'Rings', 'Belts'];
const GEAR = [...WEAPONS, ...ARMOUR, ...JEWELLERY];
const KINDS = ['AR', 'EV', 'ES', 'AR/EV', 'AR/ES', 'EV/ES'];
const kindOf = (row) => {
  if (!row) return null;
  const [a, e, s] = [row[5] > 0, row[6] > 0, row[7] > 0];
  return a && e ? 'AR/EV' : a && s ? 'AR/ES' : e && s ? 'EV/ES' : a ? 'AR' : e ? 'EV' : s ? 'ES' : null;
};
const L = (kw, op, ...v) => ({ kw, op, vals: v.map(String) });
const kindLines = (k) => {
  const has = (x) => k.split('/').includes(x);
  return [L('BaseArmour', has('AR') ? '>' : '', 0), L('BaseEvasion', has('EV') ? '>' : '', 0), L('BaseEnergyShield', has('ES') ? '>' : '', 0)];
};

// themes: the colours of the build's own highlights, and the NeverSink look nearest to them
const THEMES = {
  Fire: { name: 'fire', style: 'vaal', main: [210, 45, 15], light: [255, 190, 90], dark: [70, 12, 0], beam: 'Red', icon: 'Red' },
  Cold: { name: 'cold', style: 'cobalt', main: [25, 105, 225], light: [170, 225, 255], dark: [5, 25, 70], beam: 'Cyan', icon: 'Cyan' },
  Lightning: { name: 'lightning', style: 'aura', main: [245, 210, 35], light: [255, 250, 190], dark: [70, 60, 0], beam: 'Yellow', icon: 'Yellow', darkText: true },
  Chaos: { name: 'chaos', style: 'mythic', main: [130, 40, 180], light: [215, 160, 255], dark: [35, 5, 55], beam: 'Purple', icon: 'Purple' },
  Physical: { name: 'physical', style: 'normal', main: [190, 190, 195], light: [255, 255, 255], dark: [40, 40, 45], beam: 'White', icon: 'White', darkText: true },
  Minion: { name: 'minions (bone and green)', style: 'darkmode', main: [55, 150, 70], light: [225, 215, 175], dark: [12, 40, 15], beam: 'Green', icon: 'Green' },
};
const C = (v, a = 255) => [...v, a].map(String);
function looks(t) {
  const ink = t.darkText ? [0, 0, 0] : [255, 255, 255];
  return {
    unique: { SetFontSize: ['45'], SetTextColor: C(ink), SetBorderColor: C(t.light), SetBackgroundColor: C(t.main), PlayEffect: [t.beam], MinimapIcon: ['0', t.icon, 'Star'], PlayAlertSound: ['3', '300'] },
    base: { SetFontSize: ['40'], SetTextColor: C(t.light), SetBorderColor: C(t.main), SetBackgroundColor: C(t.dark, 230), PlayEffect: [t.beam, 'Temp'], MinimapIcon: ['1', t.icon, 'Diamond'], PlayAlertSound: ['1', '250'] },
    // a white base: the build's colours without the rare one's beam and sound, so the two are told apart
    white: { SetFontSize: ['40'], SetTextColor: C([255, 255, 255]), SetBorderColor: C(t.main), SetBackgroundColor: C(t.dark, 230), MinimapIcon: ['2', t.icon, 'Diamond'] },
    gem: { SetFontSize: ['45'], SetTextColor: C(t.light), SetBorderColor: C(t.light), SetBackgroundColor: C(t.dark, 240), PlayEffect: [t.beam], MinimapIcon: ['1', t.icon, 'Circle'], PlayAlertSound: ['5', '300'] },
    essence: { SetFontSize: ['45'], SetTextColor: C(t.main), SetBorderColor: C(t.main), SetBackgroundColor: C([10, 10, 10], 240), PlayEffect: [t.beam, 'Temp'], MinimapIcon: ['2', t.icon, 'Triangle'], PlayAlertSound: ['2', '250'] },
  };
}
// the build's element: each skill counts by how much the guide invests in it (1 + its supports; spirit buffs and auras
// a half), a totem or trigger gem (a Meta gem) counts the skills socketed in it, and a plain attack with no element
// counts as physical (it hits with its weapon). Minions win when a good share of the weight is minion skills.
// the build's element: each skill counts by how much the guide invests in it (1 + its supports), and a totem or
// trigger gem (a Meta gem) counts the skills socketed in it instead of itself. Minions win when a good share of the
// weight is minion skills; with no element at all, physical.
export function themeOf(stages, gems) {
  const info = new Map(gems.filter((g) => g.kind !== 'support').map((g) => [g.name, g]));
  const n = { Fire: 0, Cold: 0, Lightning: 0, Chaos: 0, Physical: 0, Minion: 0 };
  let total = 0;
  const count = (name, w) => {
    const g = info.get(name);
    if (!g) return;
    for (const k of Object.keys(n)) if ((g.tags || []).includes(k)) n[k] += w;
    total += w;
  };
  for (const st of stages) for (const g of st.gems || []) {
    const gi = info.get(g.skill);
    if (!gi) continue;
    const w = 1 + (g.supports || []).length;
    const inside = (gi.tags || []).includes('Meta') ? (g.supports || []).filter((s) => info.has(s)) : [];
    if (inside.length) inside.forEach((s) => count(s, w)); else count(g.skill, w);
  }
  if (total && n.Minion / total >= 0.35) return THEMES.Minion;
  const best = ['Fire', 'Cold', 'Lightning', 'Chaos'].sort((a, b) => n[b] - n[a])[0];
  return n[best] ? THEMES[best] : THEMES.Physical;
}

// opts.strict: a strictness of its own (the menu's levels); from 4 (Very Strict) NeverSink's hiding is kept
export function makeFilter(build, key, data, opts = {}) {
  const stage = STAGES.find((s) => s.key === key) || STAGES[1];
  const strict = opts.strict ?? stage.strict;
  const tight = stage.key !== 'levelling' && strict >= 4;
  const rows = new Map(data.items.map((x) => [x[0], x]));
  // bases the game no longer drops (older guides wear them): their item type and defences, so the kind of armour a
  // build wears is still known; the filter never names them
  const old = new Map((data.legacy || []).map((x) => [x[0], x]));
  // a magic item is named with its base inside ("Beryl Linen Belt of the Salamander"): the longest base in the name
  const names = [...rows.keys(), ...old.keys()].sort((a, b) => b.length - a.length);
  const inName = (n) => names.find((b) => ` ${n} `.includes(` ${b} `)) || null;
  // the build's stages for this filter stage (or the nearest that has gear)
  const group = (k) => build.stages.filter((st) => STAGES.find((s) => s.key === k).tiers.includes(st.tier) && (st.gear || []).length);
  const order = { levelling: ['levelling', 'early', 'late'], early: ['early', 'late', 'levelling'], late: ['late', 'early', 'levelling'] }[stage.key];
  const sts = order.map(group).find((g) => g.length) || [];
  const wears = (st) => (st.gear || []).filter((g) => g.class !== 'rune');      // (a rune on the body is no kind of gear; 26 Dec 2026)
  const gear = sts.flatMap(wears);
  const resolve = (g) => {
    let base = g.unique ? data.uniques[g.name] || data.uniques[String(g.name).replace(/\s*\(.*\)$/, '')] || g.base : g.name;
    const find = (n) => n && (rows.get(n) || old.get(n));
    let row = base && (find(base) || find(String(base).replace(/^(Runeforged|Runemastered|Superior)\s+/, '')) || (!g.unique && find(inName(String(base)))));
    if (row) base = row[0];
    // the item type: from the base list, else the guide's own word for it, its slot, or how its name ends (a planner
    // can use a base name the game data does not have, like "Painted Crest Shield")
    const slot = String(g.slot || '').toLowerCase().replace(/[^a-z]/g, '');
    const bySlot = /^body/.test(slot) ? 'Body Armours' : /^helmet/.test(slot) ? 'Helmets' : /^gloves/.test(slot) ? 'Gloves' : /^boots/.test(slot) ? 'Boots'
      : /^amulet/.test(slot) ? 'Amulets' : /ring/.test(slot) ? 'Rings' : /^belt/.test(slot) ? 'Belts' : null;
    const byName = (SUFFIX.find(([rx]) => rx.test(String(g.name || ''))) || [])[1] || null;
    const cls = row ? row[1] : CLASS_OF[g.class] || bySlot || (g.unique ? null : byName);
    // (a unique can still drop on a base that no longer drops plain, like The Master's Reach on Tethering Bands)
    return { g, base: row && (rows.has(row[0]) || g.unique) ? base : null, row, cls, unique: !!g.unique, slot: String(g.slot || '').toLowerCase() };
  };
  const items = gear.map(resolve).filter((x) => x.cls);
  // what it wears at its next step counts as used too: a rare found now can be kept for it (25 Dec 2026: 129 builds hid
  // the weapon or armour they change to next)
  const later = { levelling: 'early', early: 'late' }[stage.key];
  // (a guide with no early-maps gear goes on to its late step: 19 builds hid a weapon type they need next)
  const next = later ? (later === 'early' && !group('early').length ? group('late') : group(later)).flatMap(wears).map(resolve).filter((x) => x.cls) : [];
  const used = [...items, ...next];
  const theme = themeOf(sts.length ? sts : build.stages, data.gems || []);
  const look = looks(theme);
  const why = [];

  // weapon types: rares (in the campaign: all rarities) of types the build never holds are hidden
  // (a unique's type counts too: until it drops, a rare of that type stands in for it)
  const held = new Set(used.filter((x) => WEAPONS.includes(x.cls)).map((x) => x.cls));
  const custom = [];
  const own = stage.key === 'levelling' || tight;          // the weapon rule is its own (no Gear box)
  const rar = own ? ['Normal', 'Magic', 'Rare'] : ['Rare'];
  if (strict === 0) why.push('Nothing is hidden for this build at this strictness: it only highlights.');
  else if (held.size && own) {
    // the campaign leaves the Gear box to NeverSink, so a rule of its own hides the other weapon types
    const off = WEAPONS.filter((c) => !held.has(c));
    custom.push({ uid: 'bf1', adder: '?CRareHideClasses', where: 'c0.start', act: 'Hide', off: false, title: 'Hide weapon types this build never uses',
      lines: [L('Rarity', '', ...rar), L('Class', '==', ...off), L('SetFontSize', '', 18)] });
    why.push(`Weapons it holds: ${[...held].join(', ')}. Normal, magic and rare weapons of other types are hidden (uniques still show).`);
  } else if (held.size) why.push(`Weapons it holds: ${[...held].join(', ')}. The other weapon types are unticked in the Gear box below, so their rares are hidden (uniques of every type still show).`);
  // defence types: armour of kinds the build never wears is hidden
  const armour = used.filter((x) => ARMOUR.includes(x.cls) && kindOf(x.row)), worn = new Set(armour.map((x) => kindOf(x.row)));
  // (a guide that names one or two pieces says too little about the rest)
  if (strict > 0 && new Set(armour.map((x) => x.cls)).size >= 3) {
    const words = { AR: 'armour', EV: 'evasion', ES: 'energy shield', 'AR/EV': 'armour + evasion', 'AR/ES': 'armour + energy shield', 'EV/ES': 'evasion + energy shield' };
    KINDS.filter((k) => !worn.has(k)).forEach((k, i) => custom.push({ uid: `bf${2 + i}`, adder: '?CRareHideItemTypes', where: 'c0.start', act: 'Hide', off: false,
      title: `Hide gear with ${words[k]} only`.replace(' only', k.includes('/') ? '' : ' only'), lines: [L('Rarity', '', ...rar), L('Class', '==', ...ARMOUR), ...kindLines(k), L('SetFontSize', '', 18)] }));
    why.push(`Armour it wears: ${[...worn].map((k) => words[k]).join(', ')}. ${rar.length > 1 ? 'Normal, magic and rare' : 'Rare'} armour of other kinds is hidden.`);
  }

  const wanted = [];
  const want = (name, kind, rarity = '') => { if ((rows.has(name) || (rarity === 'Unique' && old.has(name))) && !wanted.some((w) => w.name === name && w.rarity === rarity)) wanted.push({ name, rarity, colour: theme.name, look: look[kind], kind }); };
  // the build's uniques (by their base: a filter only sees bases)
  const uniq = [...new Set(items.filter((x) => x.unique && x.base).map((x) => `${x.g.name}|${x.base}`))];
  for (const u of uniq) want(u.split('|')[1], 'unique', 'Unique');
  if (uniq.length) why.push(`Its uniques stand out: ${uniq.map((u) => u.split('|')[0]).join(', ')}.`);

  const maps = stage.key !== 'levelling';
  // the bases it wears itself (its uniques' bases are above); for one that no longer drops, the best like it that does
  // (r[8]: 1 = never found plain, 2 = from one source only, tools/lootfilter_fill.py)
  const drops = data.items.filter((r) => !r[8]);
  const likeIt = (row) => drops.filter((r) => r[1] === row[1] && kindOf(r) === kindOf(row) && r[2] <= stage.maxDrop).sort((a, b) => b[2] - a[2])[0];
  const whites = [...new Set(items.filter((x) => !x.unique && x.row && GEAR.includes(x.cls)).map((x) => (rows.has(x.row[0]) && x.row[8] !== 1 ? x.row : likeIt(x.row))).filter(Boolean).map((r) => r[0]))];
  if (maps) {
    // crafting bases: for each slot the build fills with a rare, the best bases of the same kind that drop at this stage
    const bases = [];
    for (const x of items) {
      if (x.unique || !x.row) continue;
      let pool;
      if (ARMOUR.includes(x.cls) || /Shields$|^Targes$/.test(x.cls) || x.cls === 'Foci' || x.cls === 'Bucklers') {
        const k = kindOf(x.row);
        pool = drops.filter((r) => r[1] === x.cls && kindOf(r) === k && r[2] <= stage.maxDrop);
      } else if (WEAPONS.includes(x.cls)) pool = drops.filter((r) => r[1] === x.cls && r[2] <= stage.maxDrop);
      else if (JEWELLERY.includes(x.cls)) pool = rows.has(x.row[0]) && x.row[2] >= 30 && x.row[2] <= stage.maxDrop ? [x.row] : [];
      else pool = [];
      for (const r of pool.sort((a, b) => b[2] - a[2] || (b[7] + b[5] + b[6]) - (a[7] + a[5] + a[6])).slice(0, 2)) if (!bases.includes(r[0])) bases.push(r[0]);
    }
    for (const b of bases.slice(0, 18)) if (!whites.includes(b)) whites.push(b);
    for (const b of bases.slice(0, 18)) want(b, 'base', 'Rare');
    if (bases.length) why.push(`The best bases for its slots that drop here stand out when rare: ${bases.slice(0, 18).join(', ')}.`);
    // gems at a level that is an upgrade here
    const lv = stage.key === 'late' ? 19 : 17;
    for (let n = lv; n <= 20; n++) { want(`Uncut Skill Gem (Level ${n})`, 'gem'); want(`Uncut Spirit Gem (Level ${n})`, 'gem'); }
    for (let n = stage.key === 'late' ? 5 : 4; n <= 5; n++) want(`Uncut Support Gem (Level ${n})`, 'gem');
    why.push(`Uncut skill and spirit gems of level ${lv}+ and support gems of level ${stage.key === 'late' ? 5 : 4}+ stand out.`);
    // essences that add what the build's gear carries
    const text = items.filter((x) => !x.unique).flatMap((x) => x.g.mods || []).join('\n');
    const ess = [];
    if (/Fire Resistance|all Elemental Resistances/.test(text)) ess.push('Insulation');
    if (/Cold Resistance|all Elemental Resistances/.test(text)) ess.push('Thawing');
    if (/Lightning Resistance|all Elemental Resistances/.test(text)) ess.push('Grounding');
    if (/to maximum Life/.test(text)) ess.push('the Body');
    if (/increased (Armour|Evasion|Energy Shield)|to maximum Energy Shield/.test(text)) ess.push('Enhancement');
    if (/Allies in your Presence|Minions/.test(text) && held.has('Sceptres')) ess.push('Command');
    if (/Cast Speed/.test(text) && (held.has('Foci') || held.has('Wands') || held.has('Staves'))) ess.push('Alacrity');
    if (/to maximum Mana/.test(text) && (text.match(/to maximum Mana/g) || []).length >= 3) ess.push('the Mind');
    const grades = stage.key === 'late' ? ['Greater', 'Perfect'] : ['', 'Greater'];
    for (const e of ess) for (const g of grades) want(`${g ? g + ' ' : ''}Essence of ${e}`, 'essence');
    if (ess.length) why.push(`Essences that add what its gear carries stand out: ${ess.map((e) => 'Essence of ' + e).join(', ')}.`);
  }

  if (tight) {
    // its runes: the game's filter hides the low ones from here on
    // (guides write "lesser-iron-rune" or "Lesser Iron Rune": only the first was known, 25 Dec 2026)
    const plain = (s) => String(s).toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-');
    const runeOf = new Map(data.items.filter((x) => x[1] === 'Augment').map((x) => [plain(x[0]), x[0]]));
    // (and those worn on the body, a place of their own: 12 builds had theirs hidden, 28 Dec 2026)
    const runes = [...new Set([...gear.flatMap((g) => g.runes || []), ...sts.flatMap((st) => (st.gear || []).filter((g) => g.class === 'rune').map((g) => g.name))].map((r) => runeOf.get(plain(r))).filter(Boolean))];
    for (const r of runes) want(r, 'essence');
    if (runes.length) why.push(`Its runes stand out: ${runes.join(', ')}.`);
    // what is worth a Divine Orb or more shows, whatever its tier (the strictest level hid the base of a 2,500 Divine unique)
    const pr = data.prices || {}, dear = Object.entries(pr.uniques || {}).filter(([, l]) => l.some((x) => x[1] >= 1)).map(([n]) => n).filter((n) => rows.has(n));
    for (const n of dear) want(n, 'unique', 'Unique');
    const gemsDear = data.items.filter((x) => /^Uncut /.test(x[0]) && (pr.items || {})[x[0]] >= 1).map((x) => x[0]);
    for (const n of gemsDear) want(n, 'gem');
    if (dear.length) why.push(`The ${dear.length} bases of uniques worth a Divine Orb or more show too, for any build.`);
  }
  // any other item worth a Divine Orb or more (runes, orbs, omens ...): my_filter.js shows the ones the strictness would hide
  const dearItems = maps ? data.items.filter((x) => !GEAR.includes(x[1]) && ((data.prices || {}).items || {})[x[0]] >= 1).map((x) => x[0]) : [];
  if (dearItems.length) why.push('Runes, orbs, omens and anything else worth a Divine Orb or more show at every strictness.');
  for (const b of whites) want(b, 'white', 'Normal');
  if (whites.length) why.push(`White ones show too, to craft on: ${whites.join(', ')}.`);

  const orbs = data.items.filter((x) => x[1] === 'Stackable Currency').map((x) => x[0]);
  const LEAGUE_RX = /Catalyst|Liquid|Splinter|Key$|Artifact|Coinage|Crest|Verisium|Triskelion|Jawbone|Rib$|Collarbone|Cranium|Alloy|Ore$|Flux|Feather/;
  const orbList = orbs.filter((n) => n !== 'Gold' && !/^Uncut /.test(n) && !/Essence/.test(n) && !LEAGUE_RX.test(n));
  if (tight) {
    custom.push({ uid: 'bf9', adder: '?CRareHideItemTypes', where: 'c0.start', act: 'Hide', off: false, title: 'Hide white and blue gear (this build\'s white bases and the ones worth currency still show)',
      lines: [L('Rarity', '', 'Normal', 'Magic'), L('Class', '==', ...GEAR), L('SetFontSize', '', 18)] });
  }
  const simple = maps && !tight ? {
    kinds: { gear: 'pick', orbs: 'pick', flasks: 'pick', waystones: 'show', tablets: 'show', fragments: 'show', jewels: 'show', charms: 'show', omens: 'show', relics: 'show' },
    pick: {
      gear: { rar: ['Rare', 'Unique'], cls: held.size ? GEAR.filter((c) => !WEAPONS.includes(c) || held.has(c)) : [...GEAR], ilvl: 0 },
      orbs: { items: orbList.filter((n) => n !== 'Scroll of Wisdom') },
      flasks: { items: ['Ultimate Life Flask', 'Ultimate Mana Flask', 'Transcendent Life Flask', 'Transcendent Mana Flask'], rar: ['Normal', 'Magic', 'Unique'] },
    },
    wanted,
  } : { kinds: {}, pick: {}, wanted };
  if (tight) why.push('Other white and blue gear is hidden, apart from the ones worth currency as they drop (extra quality or sockets, item level 79-82 bases that sell); orbs, waystones, essences and the rest are NeverSink\'s own at this strictness.');
  else if (maps) why.push("Other white and blue gear is hidden, apart from the ones worth currency as they drop (extra quality or sockets, item level 79-82 bases that sell); every orb shows but Scroll of Wisdom; only Ultimate and Transcendent flasks; essences left to NeverSink's value tiers.");
  else why.push('Everything else is left to NeverSink at this strictness, which shows most levelling gear.');
  why.push(`Theme: ${theme.name}, from its skills (its highlights in those colours, beams and minimap icons; NeverSink's ${theme.style === 'darkmode' ? 'Dark Mode' : theme.style[0].toUpperCase() + theme.style.slice(1)} look for the rest).`);
  return {
    strict, style: theme.style, name: `${shortName(build)} - ${stage.name}`.slice(0, 80),
    changes: { rules: {}, groups: {}, quick: {}, custom, simple: dearItems.length ? { ...simple, dear: { names: dearItems, look: look.essence } } : simple },
    why, stage: stage.key, build: build.slug, theme: theme.name,
  };
}

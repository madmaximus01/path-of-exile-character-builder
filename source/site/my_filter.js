// My filter's rules (the Loot Filter page's first tab) and the finished filter, in a file of their own so the Loot
// Filter page, the tree page's "Loot filter for this build" menu and the full check (tools/audit_build_filters.mjs)
// all make exactly the same filter. No page code here.
//
// myFilter(S, LF): S is { items: the base list (data/lootfilter/items.json), changes: the filter's changes }, read each
// time a function runs (so a page can swap S.changes); LF is lootfilter.js. Call makeKinds() once S.items is there.
export function myFilter(S, LF) {
  const GEAR_GROUPS = [
    ['Weapons', ['Bows', 'Crossbows', 'One Hand Maces', 'Two Hand Maces', 'Quarterstaves', 'Sceptres', 'Spears', 'Staves', 'Talismans', 'Wands', 'Quivers', 'One Hand Swords', 'Two Hand Swords', 'Daggers', 'Traps']],
    ['Armour', ['Body Armours', 'Boots', 'Gloves', 'Helmets', 'Tower Shields', 'Targes', 'Crest Shields', 'Bucklers', 'Foci']],
    ['Jewellery', ['Amulets', 'Rings', 'Belts']],
  ];
  const GEAR_CLASSES = GEAR_GROUPS.flatMap(([, c]) => c);
  const RARITIES = ['Normal', 'Magic', 'Rare', 'Unique'];
  const RAR_WORD = { Normal: 'normal (white)', Magic: 'magic (blue)', Rare: 'rare (yellow)', Unique: 'unique (orange)' };
  const LEAGUE_RX = /Catalyst|Liquid|Splinter|Key$|Artifact|Coinage|Crest|Verisium|Triskelion|Jawbone|Rib$|Collarbone|Cranium|Alloy|Ore$|Flux|Feather/;
  let KINDS = [];
  // a kind: { id, name, eg, cls: [classes], names: [every item of it], tick: what Choose offers }
  //   tick.rar: rarity ticks; tick.groups: [[label, names]] ticked a group at a time; tick.items: one tick per item;
  //   tick.cls: item-type ticks (gear); tick.ilvl: a minimum item level; tick.tier: waystone tiers from-to;
  //   tick.stack: a minimum stack (gold); tick.gemlvl: a minimum gem level
  function makeKinds() {
    const of = (c) => S.items.filter((x) => (Array.isArray(c) ? c : [c]).includes(x[1])).map((x) => x[0]);
    const cur = of('Stackable Currency');
    const rx = (r) => cur.filter((n) => r.test(n));
    const UNCUT = ['Uncut Skill Gems', 'Uncut Spirit Gems', 'Uncut Support Gems'], uncut = of(UNCUT), ess = rx(/Essence/), league = rx(LEAGUE_RX);
    const taken = new Set(['Gold', ...uncut, ...ess, ...league]);
    const orbs = cur.filter((n) => !taken.has(n));
    const aug = of('Augment');
    const grade = (n) => (/^Lesser /.test(n) ? 'Lesser' : /^Greater /.test(n) ? 'Greater' : /^Perfect /.test(n) ? 'Perfect' : /'s |^The /.test(n) ? 'Named' : 'Plain');
    const runes = aug.filter((n) => /Rune/.test(n)), cores = aug.filter((n) => /Soul Core/.test(n)), idols = aug.filter((n) => /Idol/.test(n));
    const augOther = aug.filter((n) => !runes.includes(n) && !cores.includes(n) && !idols.includes(n));
    const g = (label, names) => [label, names];
    KINDS = [
      { id: 'gear', name: 'Gear: weapons, armour and jewellery', eg: 'tick the rarities and item types you want to see', cls: GEAR_CLASSES, names: null,
        tick: { rar: RARITIES, cls: GEAR_GROUPS, ilvl: true } },
      { id: 'orbs', name: 'Orbs, shards and scrolls', eg: 'Chaos, Exalted, Divine, Transmutation, shards, Scroll of Wisdom', cls: ['Stackable Currency'], names: orbs, tick: { items: true } },
      { id: 'gold', name: 'Gold', eg: 'gold piles', cls: ['Stackable Currency'], names: ['Gold'], tick: { stack: true } },
      { id: 'gems', name: 'Gems', eg: 'uncut skill, spirit and support gems', cls: UNCUT, names: uncut,
        tick: { groups: [g('Uncut skill gems', uncut.filter((n) => /Skill/.test(n))), g('Uncut spirit gems', uncut.filter((n) => /Spirit/.test(n))), g('Uncut support gems', uncut.filter((n) => /Support/.test(n)))], gemlvl: true } },
      { id: 'essences', name: 'Essences', eg: 'Lesser, Greater, Perfect ...', cls: ['Stackable Currency'], names: ess,
        tick: { groups: [g('Lesser essences', ess.filter((n) => /^Lesser /.test(n))), g('Essences (middle grade)', ess.filter((n) => /^Essence /.test(n) && !/Hysteria|Horror|Insanity|Delirium|Abyss|Breach/.test(n))),
          g('Greater essences', ess.filter((n) => /^Greater /.test(n))), g('Perfect essences', ess.filter((n) => /^Perfect /.test(n))),
          // (whatever is in no other group is here: Bloodbound Essence was in none, so Choose hid it with everything ticked, 26 Dec 2026)
          g('Special essences (Hysteria, Horror, Insanity, Delirium, Abyss, Breach)', ess.filter((n) => !/^(Lesser|Greater|Perfect) /.test(n) && (!/^Essence /.test(n) || /Hysteria|Horror|Insanity|Delirium|Abyss|Breach/.test(n))))] } },
      { id: 'runes', name: 'Runes, soul cores and idols', eg: 'Body Rune, Soul Core of Atmohua, Owl Idol ...', cls: ['Augment'], names: aug,
        tick: { groups: [g('Lesser runes', runes.filter((n) => grade(n) === 'Lesser')), g('Runes (middle grade)', runes.filter((n) => grade(n) === 'Plain')),
          g('Greater runes', runes.filter((n) => grade(n) === 'Greater')), g('Perfect runes', runes.filter((n) => grade(n) === 'Perfect')),
          g('Named runes (Farrul\'s, Saqawal\'s ...)', runes.filter((n) => grade(n) === 'Named')), g('Soul cores', cores), g('Idols', idols), g('Other', augOther)].filter(([, n]) => n.length) } },
      { id: 'omens', name: 'Omens', eg: 'Omen of Amelioration, Omen of Corruption ...', cls: ['Omen'], names: of('Omen'), tick: { items: true } },
      { id: 'league', name: 'Catalysts, emotions, splinters and other league items', eg: 'Albino Rhoa Feather, Petition Splinter ...', cls: ['Stackable Currency'], names: league,
        tick: { groups: [g('Catalysts', league.filter((n) => /Catalyst/.test(n))), g('Liquid Emotions', league.filter((n) => /Liquid/.test(n) && !/Verisium/.test(n))),       // (Liquid Verisium is with the Verisium: in both, it went on showing with that unticked)
          g('Splinters, keys and artifacts', league.filter((n) => /Splinter|Key$|Artifact|Coinage/.test(n))), g('Abyss bones', league.filter((n) => /Jawbone|Rib$|Collarbone|Cranium/.test(n))),
          g('Alloys, ores, fluxes, Verisium and crests', league.filter((n) => /Alloy|Ore$|Flux|Verisium|Crest/.test(n))),
          g('Other', league.filter((n) => !/Catalyst|Liquid|Splinter|Key$|Artifact|Coinage|Jawbone|Rib$|Collarbone|Cranium|Alloy|Ore$|Flux|Verisium|Crest/.test(n)))].filter(([, n]) => n.length) } },
      { id: 'waystones', name: 'Waystones', eg: 'Waystone (Tier 1) to (Tier 16)', cls: ['Waystones'], names: null, tick: { tier: true, rar: ['Normal', 'Magic', 'Rare'] } },
      { id: 'tablets', name: 'Tablets', eg: 'Breach, Delirium, Ritual, Abyss ...', cls: ['Tablet'], names: of('Tablet'), tick: { items: true } },
      { id: 'fragments', name: 'Fragments, boss keys and trial items', eg: 'Simulacrum, Breachstone, Barya ...', cls: ['Map Fragments', 'Breachstones', 'Pinnacle Keys', 'Vault Keys', 'Trial Coins', 'Inscribed Ultimatum', 'Expedition Logbook', 'Wombgifts'],
        names: of(['Map Fragments', 'Breachstones', 'Pinnacle Keys', 'Vault Keys', 'Trial Coins', 'Inscribed Ultimatum', 'Expedition Logbook', 'Wombgifts']), tick: { items: true } },
      { id: 'jewels', name: 'Jewels', eg: 'Ruby, Emerald, Sapphire, Diamond, Time-Lost ...', cls: ['Jewels'], names: of('Jewels'), tick: { items: true, rar: RARITIES } },
      { id: 'flasks', name: 'Flasks', eg: 'Lesser to Ultimate life and mana flasks', cls: ['Life Flasks', 'Mana Flasks'], names: of(['Life Flasks', 'Mana Flasks']), tick: { items: true, rar: ['Normal', 'Magic', 'Unique'] } },
      { id: 'charms', name: 'Charms', eg: 'Ruby, Sapphire, Topaz, Stone Charm ...', cls: ['Charms'], names: of('Charms'), tick: { items: true, rar: ['Normal', 'Magic', 'Unique'] } },
      { id: 'relics', name: 'Relics', eg: 'for the Trial of the Sekhemas', cls: ['Relics'], names: of('Relics'), tick: { items: true, rar: ['Magic', 'Unique'] } },
    ];
  }
  const simple = () => (S.changes.simple ||= { kinds: {}, wanted: [], pick: {} });
  // what Choose has ticked for a kind (starts with everything ticked, so choosing changes nothing until you untick)
  function pickOf(k) {
    const sp = simple();
    sp.pick ||= {};
    const p = (sp.pick[k.id] ||= {});
    const t = k.tick;
    if (t.rar && !p.rar) p.rar = [...t.rar];
    if (t.cls && !p.cls) p.cls = t.cls.flatMap(([, c]) => c);
    if (t.items && !p.items) p.items = [...k.names];
    // an item a patch added since the ticks were saved: ticked, or a saved filter would hide the new thing without a word
    if (t.items && p.items) {
      const seen = new Set(p.seen || k.names), add = k.names.filter((n) => !seen.has(n) && !p.items.includes(n));
      if (add.length) p.items.push(...add);
      if (add.length || !p.seen) p.seen = [...k.names];
    }
    if (t.groups && !p.groups) p.groups = t.groups.map(([l]) => l);
    // (ticks are saved by the group's name: a filter saved before 25 Dec 2026 has this one's old name)
    if (p.groups) p.groups = p.groups.map((l) => (l === 'Distilled emotions (Liquid ...)' ? 'Liquid Emotions' : l));
    if (t.ilvl && p.ilvl == null) p.ilvl = 0;
    if (t.tier && !p.tier) p.tier = [1, 16];
    if (t.stack && p.stack == null) p.stack = 0;
    if (t.gemlvl && p.gemlvl == null) p.gemlvl = 1;
    return p;
  }
  // the item names Choose leaves shown (null = the kind is not a list of names)
  function pickedNames(k, p) {
    if (k.tick.items) return k.names.filter((n) => p.items.includes(n));
    if (k.tick.groups) {
      let names = k.tick.groups.filter(([l]) => p.groups.includes(l)).flatMap(([, n]) => n);
      // (support gems stop at level 5, so the level only sorts skill and spirit gems: "at least 6" hid every support gem)
      if (k.tick.gemlvl) names = names.filter((n) => /Support Gem/.test(n) || +(n.match(/Level (\d+)/) || [0, 99])[1] >= p.gemlvl);
      return names;
    }
    return null;
  }
  // for Choose: the sets to hide at the top, and the set to always show (each set: { Class, BaseType?, Rarity?, extra? })
  function pickSets(k) {
    const p = pickOf(k), hide = [], t = k.tick;
    const cls = t.cls ? p.cls.filter((c) => GEAR_CLASSES.includes(c)) : k.cls;
    const names = pickedNames(k, p);
    // an unticked item type hides its normal, magic and rare ones; its uniques follow the Unique tick (and NeverSink's
    // unique tiers), so a valuable unique of a type you don't use still shows
    if (t.cls) { const off = GEAR_CLASSES.filter((c) => !p.cls.includes(c)); if (off.length) hide.push({ Class: off, Rarity: ['Normal', 'Magic', 'Rare'] }); }
    // (where a kind has a unique tick, unticked items hide their non-unique ones: a unique flask, charm or jewel sits on
    // one of these bases and follows the unique tick)
    const nonUnique = t.rar && t.rar.includes('Unique') ? t.rar.filter((r) => r !== 'Unique') : undefined;
    if (names) { const off = k.names.filter((n) => !names.includes(n)); if (off.length) hide.push({ Class: k.cls, BaseType: off, Rarity: nonUnique }); }
    if (t.rar) {
      const off = t.rar.filter((r) => !p.rar.includes(r)), plain = off.filter((r) => r !== 'Unique');
      if (plain.length) hide.push({ Class: cls, Rarity: plain, BaseType: names || undefined });
      // no uniques: of the unticked types and items too, which leave theirs to this tick (23 Dec 2026: they went on showing)
      if (off.includes('Unique')) hide.push({ Class: k.cls, Rarity: ['Unique'], BaseType: k.names || undefined });
    }
    if (t.ilvl && p.ilvl > 1) hide.push({ Class: cls, Rarity: (p.rar || RARITIES).filter((r) => r !== 'Unique'), extra: [{ kw: 'ItemLevel', op: '<', vals: [String(p.ilvl)] }] });
    if (t.tier) {
      if (p.tier[0] > 1) hide.push({ Class: k.cls, extra: [{ kw: 'WaystoneTier', op: '<', vals: [String(p.tier[0])] }] });
      if (p.tier[1] < 16) hide.push({ Class: k.cls, extra: [{ kw: 'WaystoneTier', op: '>', vals: [String(p.tier[1])] }] });
    }
    if (t.stack && p.stack > 1) hide.push({ Class: k.cls, BaseType: ['Gold'], extra: [{ kw: 'StackSize', op: '<', vals: [String(p.stack)] }] });
    const show = (names && !names.length) || !cls.length || (t.rar && !p.rar.length) ? null
      : { Class: cls, BaseType: names || (k.names ? k.names : undefined), Rarity: t.rar ? p.rar : undefined };
    return { hide: hide.filter((s) => s.Class.length && (!s.BaseType || s.BaseType.length) && (!s.Rarity || s.Rarity.length)), show };
  }
  const kindSets = (k) => [{ Class: k.cls, BaseType: k.names || undefined }];
  const setLines = (s) => [{ kw: 'Class', op: '==', vals: s.Class }, ...(s.BaseType ? [{ kw: 'BaseType', op: '==', vals: s.BaseType }] : []),
    ...(s.Rarity ? [{ kw: 'Rarity', op: '', vals: s.Rarity }] : []), ...(s.extra || [])];
  // could this Hide rule catch items of this set? (Class, BaseType and Rarity are compared; anything else: maybe)
  function couldCatch(r, s) {
    const c = LF.line(r, 'Class');
    if (c && !c.vals.some((v) => s.Class.some((x) => (c.op === '==' ? x === v : x.includes(v))))) return false;
    const b = LF.line(r, 'BaseType');
    if (b) {
      const hit = (x) => b.vals.some((v) => (b.op === '==' ? x === v : x.includes(v)));
      if (s.BaseType && !s.BaseType.some(hit)) return false;
      if (!s.BaseType && !S.items.some((x) => s.Class.includes(x[1]) && hit(x[0]))) return false;
    }
    const rr = LF.line(r, 'Rarity');
    if (rr && s.Rarity && !s.Rarity.some((x) => LF.matches({ lines: [rr] }, { Rarity: x }))) return false;
    return true;
  }
  const WANT_LOOKS = {
    Red: { SetTextColor: [255, 255, 255, 255], SetBorderColor: [255, 255, 255, 255], SetBackgroundColor: [200, 0, 0, 255], PlayEffect: ['Red'], MinimapIcon: ['0', 'Red', 'Star'] },
    Gold: { SetTextColor: [0, 0, 0, 255], SetBorderColor: [0, 0, 0, 255], SetBackgroundColor: [255, 200, 60, 255], PlayEffect: ['Yellow'], MinimapIcon: ['0', 'Yellow', 'Star'] },
    Blue: { SetTextColor: [255, 255, 255, 255], SetBorderColor: [255, 255, 255, 255], SetBackgroundColor: [30, 90, 230, 255], PlayEffect: ['Blue'], MinimapIcon: ['0', 'Blue', 'Star'] },
    Green: { SetTextColor: [0, 0, 0, 255], SetBorderColor: [0, 0, 0, 255], SetBackgroundColor: [60, 210, 80, 255], PlayEffect: ['Green'], MinimapIcon: ['0', 'Green', 'Star'] },
    Purple: { SetTextColor: [255, 255, 255, 255], SetBorderColor: [255, 255, 255, 255], SetBackgroundColor: [150, 60, 220, 255], PlayEffect: ['Purple'], MinimapIcon: ['0', 'Purple', 'Star'] },
    White: { SetTextColor: [0, 0, 0, 255], SetBorderColor: [0, 0, 0, 255], SetBackgroundColor: [255, 255, 255, 255], PlayEffect: ['White'], MinimapIcon: ['0', 'White', 'Star'] },
  };
  function wantedRule(w, i) {
    const head = [{ kw: 'BaseType', op: '==', vals: [w.name] }, ...(w.rarity ? [{ kw: 'Rarity', op: '', vals: [w.rarity] }] : [])];
    // a build filter's highlight carries its own themed look (build_filter.js); otherwise one of the six colours
    if (w.look) return { uid: `want${i}`, where: 'c0.start', act: 'Show', simple: true, lines: [...head, ...Object.entries(w.look).map(([kw, v]) => ({ kw, op: '', vals: v.map(String) }))] };
    const L = WANT_LOOKS[w.colour] || WANT_LOOKS.Red;
    return { uid: `want${i}`, where: 'c0.start', act: 'Show', simple: true, lines: [...head,
      { kw: 'SetFontSize', op: '', vals: ['45'] }, ...Object.entries(L).map(([kw, v]) => ({ kw, op: '', vals: v.map(String) })), { kw: 'PlayAlertSound', op: '', vals: ['6', '300'] }] };
  }
  // the rules My filter adds, worked out against the filter as it is with the other changes (first pass)
  let SIMPLE_DESC = {};        // rule key -> what it is, for Try drops
  function simpleRules(firstPass) {
    const sp = simple(), wanted = sp.wanted.map(wantedRule), hide = [], show = [], dear = sp.dear || {};
    SIMPLE_DESC = {};
    sp.wanted.forEach((w, i) => { SIMPLE_DESC[`custom;mine_want${i}`] = `items I'm looking for (${w.name})`; });
    let n = 0;
    const tag = (m, what) => { m.uid = `my${++n}`; SIMPLE_DESC[`custom;mine_${m.uid}`] = what; return m; };
    const hideRule = (s, what) => hide.push(tag({ where: 'c0.start', act: 'Hide', simple: true,
      lines: [...setLines(s), { kw: 'SetFontSize', op: '', vals: ['18'] }, { kw: 'DisableDropSound', op: '', vals: ['True'] }] }, what));
    const showRules = (s, what, look = {}) => {
      for (const r of firstPass.rules) {
        if (r.off || r.act !== 'Hide' || !r.key || r.key.startsWith('custom;') || !couldCatch(r, s)) continue;
        // only what that rule would hide: its own conditions, with Class / BaseType / Rarity narrowed to this set
        const own = r.lines.filter((l) => !LF.ACTIONS.includes(l.kw) && !['Class', 'BaseType', 'Rarity'].includes(l.kw));
        const inter = (kw, mine) => {
          const l = LF.line(r, kw);
          if (!l) return mine ? [{ kw, op: '==', vals: mine }] : [];
          if (!mine) return [{ kw, op: l.op, vals: [...l.vals] }];
          return [{ kw, op: '==', vals: mine.filter((x) => l.vals.some((y) => (l.op === '==' ? x === y : x.includes(y)))) }];
        };
        const rl = LF.line(r, 'Rarity');
        const rar = s.Rarity ? (rl ? s.Rarity.filter((x) => LF.matches({ lines: [rl] }, { Rarity: x })) : s.Rarity) : null;
        const lines = [...inter('Class', s.Class), ...inter('BaseType', s.BaseType),
          ...(rar ? [{ kw: 'Rarity', op: '', vals: rar }] : rl ? [{ kw: 'Rarity', op: rl.op, vals: [...rl.vals] }] : []), ...own];
        if (lines.some((l) => !l.vals.length)) continue;
        lines.push(...Object.entries(look).map(([kw, v]) => ({ kw, op: '', vals: v.map(String) })));
        show.push(tag({ before: r.key, act: 'Show', simple: true, lines }, what));
      }
    };
    for (const k of KINDS) {
      const st = sp.kinds[k.id];
      if (!st) continue;
      if (st === 'hide') kindSets(k).forEach((s) => hideRule(s, `hide all ${k.name}`));
      else if (st === 'show') kindSets(k).forEach((s) => showRules(s, `show all ${k.name}`));
      else if (st === 'pick') {
        const { hide: h, show: s } = pickSets(k);
        h.forEach((x) => hideRule(x, `${k.name}: one you untick`));
        if (s) showRules(s, `${k.name}: one you tick`);
      }
    }
    // a build filter's items worth a Divine Orb or more: shown just above the rule that would hide them, so one that shows keeps its
    // own look, and a kind hidden on the page stays hidden (Charging Rune at 1 Divine was in a tier Very Strict hides, 27 Dec 2026)
    const cls = new Map();
    for (const x of S.items) if ((dear.names || []).includes(x[0])) cls.set(x[1], [...(cls.get(x[1]) || []), x[0]]);
    for (const [c, names] of cls) showRules({ Class: [c], BaseType: names }, 'worth a Divine Orb or more', dear.look);
    return { wanted, hide, show };
  }

  const KEEP_RX = /^(exotic->exceptional|endgame->normalcraft->economy);/;
  function hidesPlainGear(r) {
    if (r.act !== 'Hide' || r.off) return false;
    const rr = LF.line(r, 'Rarity');
    if (rr && !['Normal', 'Magic'].some((x) => LF.matches({ lines: [rr] }, { Rarity: x }))) return false;
    const c = LF.line(r, 'Class');
    return !c || c.vals.some((v) => GEAR_CLASSES.some((x) => (c.op === '==' ? x === v : x.includes(v))));
  }
  function keepRules(firstPass) {
    const out = [];
    for (const r of firstPass.rules) {
      if (r.off || r.act !== 'Show' || !KEEP_RX.test(r.key || '')) continue;
      const lines = r.lines.filter((l) => l.kw !== 'Continue').map((l) => ({ kw: l.kw, op: l.op, vals: [...l.vals] }));
      const rl = lines.find((l) => l.kw === 'Rarity');
      const rar = ['Normal', 'Magic'].filter((x) => !rl || LF.matches({ lines: [rl] }, { Rarity: x }));
      if (!rar.length) continue;                    // (a rare follows the filter's own rare rules)
      if (rl) { rl.op = ''; rl.vals = rar; } else lines.unshift({ kw: 'Rarity', op: '', vals: rar });
      const uid = `keep${out.length + 1}`;
      SIMPLE_DESC[`custom;mine_${uid}`] = 'white and blue gear worth currency as it drops (NeverSink\'s exceptional and item level 79-82 economy bases)';
      out.push({ uid, where: 'c0.start', act: 'Show', simple: true, lines });
    }
    return out;
  }

  // the finished filter for S.changes (what Save into the game writes): My filter's rules are worked out against the
  // filter with every other change made (a first pass), then added. tierStat: rule key -> its tier list's stat.
  // the names in the changes the game no longer has are left out (report.gone says which): a change kept from before a patch that
  // took an item out made the game refuse the whole filter (27 Dec 2026). One the player added all the same (changes.odd) stays, and so
  // does whatever the filter under it names.
  function known(base) {
    const have = new Set([...S.items.map((x) => x[0]), ...(S.changes.odd || [])]), gone = new Set();
    for (const r of base.rules) if (!r.off) for (const l of r.lines) if (l.kw === 'BaseType' && l.op === '==') for (const v of l.vals) have.add(v);
    const ok = (n) => have.has(n) || (gone.add(n), false), ch = S.changes, sp = simple();
    // (a build's unique can sit on a base that no longer drops plain, which our list leaves out: build_filter.js knows those)
    const wanted = sp.wanted.filter((w) => (w.kind && w.rarity === 'Unique') || ok(w.name));
    const rules = Object.fromEntries(Object.entries(ch.rules).map(([k, c]) => [k, { ...c, ...(c.add ? { add: c.add.filter(ok) } : {}), ...(c.hide ? { hide: c.hide.filter(ok) } : {}) }]));
    const custom = ch.custom.map((m) => ({ ...m, lines: (m.lines || []).map((l) => (l.kw === 'BaseType' && l.op === '==' ? { ...l, vals: l.vals.filter(ok) } : l)) }));
    return { rules, custom, wanted, gone };
  }
  function finish(base, { stamp = '', tierStat = {} } = {}) {
    const all = S.changes, now = known(base);
    S.changes = { ...all, rules: now.rules, custom: now.custom, simple: { ...simple(), wanted: now.wanted } };      // (simpleRules reads them)
    try {
      const out = finishKnown(base, stamp, tierStat);
      out.report.gone = [...now.gone];
      return out;
    } finally { S.changes = all; }
  }
  function finishKnown(base, stamp, tierStat) {
    const ch = S.changes;
    const custom = ch.custom.filter((m) => ruleReady(m, LF));
    const sp = simple();
    const anySimple = sp.wanted.length || ((sp.dear || {}).names || []).length || Object.values(sp.kinds).some(Boolean);
    // (one's own rule that hides items by name means those: only a rule for whole kinds leaves the ones worth currency showing)
    const broad = (m) => { const x = LF.customRule(m); return !LF.line(x, 'BaseType') && hidesPlainGear(x); };
    const ownHide = custom.some(broad);
    if (!anySimple && !ownHide) return LF.build(base, { ...ch, custom, tierStat }, { stamp });
    const first = LF.parse(LF.build(base, { ...ch, custom, tierStat }).text);
    const { wanted, hide, show } = anySimple ? simpleRules(first) : { wanted: [], hide: [], show: [] };
    const keep = ownHide || sp.wanted.some((w) => w.kind === 'white') || hide.some((m) => hidesPlainGear(LF.customRule(m))) ? keepRules(first) : [];
    // a build's white bases come after the ones worth currency, so one of those keeps its own bigger label and sound
    const white = (_, i) => sp.wanted[i] && sp.wanted[i].kind === 'white';
    // (they go in just above the first rule they are there for: one's own rules before it decide first, as the page says of them)
    const at = custom.findIndex(broad), n = at < 0 ? custom.length : at;
    const out = LF.build(base, { ...ch, custom: [...wanted.filter((w, i) => !white(w, i)), ...custom.slice(0, n), ...keep, ...wanted.filter(white), ...custom.slice(n), ...hide, ...show], tierStat }, { stamp });
    out.report.unplaced = out.report.unplaced.filter((u) => !/^(want|my|keep)\d+$/.test(u));
    return out;
  }
  return { GEAR_GROUPS, GEAR_CLASSES, RARITIES, RAR_WORD, LEAGUE_RX, get KINDS() { return KINDS; }, get SIMPLE_DESC() { return SIMPLE_DESC; },
    makeKinds, simple, pickOf, pickedNames, pickSets, kindSets, setLines, couldCatch, WANT_LOOKS, wantedRule, simpleRules, finish };
}

// a rule of one's own that says which items it is for: a new tier once it has an item; one for item types once a type is ticked, or
// an item or a modifier named. Until then it is left out: "Hide items by slot" with no slot ticked yet hid every normal, magic and
// rare drop of its levels, and a rule by item type never went in at all without an item too (26 Dec 2026)
export function ruleReady(m, LF) {
  if (!m.needsList && !m.needsClass) return true;
  const r = LF.customRule(m), has = (kw) => { const l = LF.line(r, kw); return !!l && l.vals.length > 0; };
  return has(m.needsList || 'BaseType') || (!!m.needsClass && (has('Class') || has('HasExplicitMod')));
}
// how many changes a filter has (the stamp at its top says)
export const countChanges = (ch) => Object.keys(ch.rules || {}).length + Object.keys(ch.groups || {}).length + (ch.custom || []).length
  + Object.values(ch.quick || {}).filter(Boolean).length + Object.values((ch.simple || {}).kinds || {}).filter(Boolean).length
  + ((ch.simple || {}).wanted || []).length;
// the line at the top of a saved filter saying what made it (info: data/lootfilter/info.json)
export function stampLine(info, strict, style, n) {
  const day = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const look = (info.styles.find((s) => s.key === style) || { name: style }).name;
  return `# MADE WITH: our PoE2 skill tree & builder page, from NeverSink's filter ${info.version} (${info.strictness[strict].name}, `
    + `${look} look), ${n} change${n === 1 ? '' : 's'}, ${day}`;
}

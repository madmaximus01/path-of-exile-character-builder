(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.ItemPrice = make();
})(typeof self !== 'undefined' ? self : globalThis, function () {
  // one form for a modifier's text (tools/make_trade_stats.py plain() writes the list in the same)
  const plain = (t) => String(t).replace(/ \(Local\)$/, '').replace(/[+-]?(?:#|\d+(?:\.\d+)?)/g, '#').replace(/\s+/g, ' ').trim().toLowerCase();
  const nums = (t) => (String(t).match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  // the trade site's code for each item class (the calculator's TradeHelpers.lua getTradeCategory)
  const CATEGORY = {
    bows: 'weapon.bow', crossbows: 'weapon.crossbow', traps: 'weapon.trap', talismans: 'weapon.talisman', quarterstaves: 'weapon.warstaff', staves: 'weapon.staff',
    'two hand swords': 'weapon.twosword', 'two hand axes': 'weapon.twoaxe', 'two hand maces': 'weapon.twomace', 'one hand swords': 'weapon.onesword', spears: 'weapon.spear',
    flails: 'weapon.flail', 'one hand axes': 'weapon.oneaxe', 'one hand maces': 'weapon.onemace', sceptres: 'weapon.sceptre', wands: 'weapon.wand', daggers: 'weapon.dagger', claws: 'weapon.claw',
    shields: 'armour.shield', 'tower shields': 'armour.towershield', 'crest shields': 'armour.crestshield', bucklers: 'armour.buckler', foci: 'armour.focus', targes: 'armour.focus', quivers: 'armour.quiver',
    'body armours': 'armour.chest', helmets: 'armour.helmet', gloves: 'armour.gloves', boots: 'armour.boots',
    amulets: 'accessory.amulet', rings: 'accessory.ring', belts: 'accessory.belt', jewels: 'jewel',
    'life flasks': 'flask.life', 'mana flasks': 'flask.mana', charms: 'flask',
  };
  const CASTER = /^(staves|wands|sceptres|foci|targes)$/;           // (their own hits do not matter: no damage per second asked for)
  // what players pay for, best first (what_players_want.md); on: only in these classes. exact: the number itself is asked for
  const WANT = [
    { re: /^# to level of all .*skills?$/, name: 'skill levels', exact: true },
    { re: /^#% increased movement speed$/, name: 'movement speed', exact: true, on: /^boots$/ },
    { re: /^# to spirit$/, name: 'Spirit' }, { re: /^#% increased spirit$/, name: 'Spirit' },
    { re: /^gain #% of (elemental |physical )?damage as extra \w+ damage$/, name: 'extra damage' },
    { re: /^#% more spell damage$/, name: 'spell damage' },
    { re: /^allies in your presence deal #% increased damage$/, name: 'damage for allies' },
    { re: /^#% increased cast speed$/, name: 'cast speed' },
    { re: /^#% increased attack speed$/, name: 'attack speed', on: /^(gloves|quivers|rings|amulets)$/ },
    { re: /^#% increased (\w+ )?(spell |bow |elemental |physical |cold |fire |lightning |chaos )?damage( with bow skills)?$/, name: 'increased damage', on: /^(staves|wands|foci|targes|sceptres|quivers|amulets|rings)$/ },
    { re: /^#% increased critical (hit chance for spells|spell damage bonus)$/, name: 'spell critical hits' },
    { re: /^#% increased critical (hit chance|damage bonus)( for attack damage| for attacks)?$/, name: 'critical hits', on: /^(gloves|quivers|amulets|rings|helmets)$/ },
    { re: /^adds # to # \w+ damage to attacks$/, name: 'added attack damage', on: /^(rings|gloves|quivers|amulets)$/ },
    { re: /^#% increased rarity of items found$/, name: 'rarity' },
    { re: /^# charm slots?$/, name: 'charm slots', exact: true, on: /^belts$/ },
    // 26 Dec 2026: lines this called worth nothing that items asking 5 divines and more have two to ten times as often as those asking
    // next to nothing (data of item_market.json, class by class)
    { re: /^minions have #% increased maximum life$/, name: 'minion life', on: /^sceptres$/ },
    { re: /^#% increased presence area of effect$/, name: 'Presence', on: /^sceptres$/ },
    { re: /^#% to (maximum (fire|cold|lightning|chaos) resistance|all maximum (elemental )?resistances)$/, name: 'maximum resistance', exact: true, on: /^(shields|tower shields|crest shields|bucklers|targes|body armours)$/ },
    { re: /^gain deflection rating equal to #% of evasion rating$/, name: 'Deflection', on: /^bucklers$/ },
    { re: /^hits against you have #% reduced critical damage bonus$/, name: 'less from critical hits', on: /^targes$/ },
    { re: /^#% increased elemental damage with attacks$/, name: 'elemental damage with attacks', on: /^(crossbows|quarterstaves)$/ },
    { re: /^(bow attacks have )?#% surpassing chance to fire an additional (arrow|projectile)$/, name: 'extra projectiles', on: /^quivers$/ },
    { re: /^# to maximum number of elemental infusions$/, name: 'Infusions', exact: true, on: /^(wands|staves)$/ },
    { re: /^#% of armour also applies to elemental damage$/, name: 'armour against elements', on: /^(body armours|boots|helmets|gloves)$/ },
    { re: /^#% increased critical hit chance$/, name: 'critical hits', on: /^talismans$/ },
    { re: /^#% increased energy shield recharge rate$/, name: 'Energy Shield recharge', on: /^foci$/ },
    { re: /^#% increased (curse magnitudes|exposure effect)$/, name: 'curses and Exposure', on: /^(wands|staves)$/ },
    { re: /^#% chance for spell skills to fire # additional projectiles$/, name: 'extra projectiles', on: /^staves$/ },
    { re: /^(#% increased cooldown recovery rate for throwing traps|# to trap limit)$/, name: 'more traps', on: /^traps$/ },
    { re: /^# to maximum mana$/, name: 'mana', on: /^(rings|amulets|foci)$/, minor: true },
    { re: /^# to maximum energy shield$/, name: 'energy shield', on: /^(rings|amulets|belts)$/, minor: true },
  ];
  // reduced is the good way for these; any other "reduced" is a drawback the item has to put up with
  const GOOD_LESS = /charges per use|charges used|attribute requirements|movement speed penalty| on you$|slowing potency/;
  // lines already in the item's own damage or defence, which is asked for as one number: not worth nothing
  const LOCAL = { weapon: /^(#% increased (physical damage|attack speed)|adds # to # \w+ damage)$/, armour: /^(#% increased (armour|evasion rating|energy shield|runic ward|armour and energy shield|armour and evasion|evasion and energy shield|armour, evasion and energy shield)|# to (armour|evasion rating|maximum energy shield|maximum runic ward))$/ };
  const ELE = { fire: 1, cold: 1, lightning: 1 };

  // the item's state and the game's own explanations: no modifiers (27 Dec 2026: "Right click to drink" and "Corrupted" were told as lines
  // that cannot be searched for)
  const STATE = /^((Twice )?Corrupted|Mirrored|Sanctified|Split|Fractured Item|Unidentified|Unmodifiable|Synthesised Item|Desecrated (Prefix|Suffix)|Foil Unique.*|Account-bound|Contraband|Cannot be traded or modified)$/i;
  const HELP = /^(Right.click to |Place into |Used automatically when |Can only hold |Can be used in |Refill at |Shift click to )/i;

  // ---- the item's text -> { cls, rarity, name, base, ilvl, lines: [{ text, kind }], props } ----
  function read(raw) {
    let text = String(raw || '').replace(/\r\n?/g, '\n').trim();
    if (!/^Item Class: |^Rarity: /m.test(text)) return null;
    text = text.slice(text.search(/^(Item Class|Rarity): /m)).split(/(?!^)(?=Item Class: )/)[0];      // (pasted twice, or two items: the first one, or its lines were added up)
    const lines = text.split('\n').map((l) => l.trim());
    const get = (re) => { const l = lines.find((x) => re.test(x)); return l ? re.exec(l)[1].trim() : ''; };
    const it = { cls: get(/^Item Class:\s*(.+)$/), rarity: get(/^Rarity:\s*(.+)$/), ilvl: +get(/^Item Level:\s*(\d+)/) || 0, quality: +get(/^Quality[^:]*:\s*\+?(\d+)%/) || 0,
      corrupted: lines.some((l) => /^(Twice )?Corrupted$/i.test(l)), unidentified: lines.includes('Unidentified'), mirrored: lines.includes('Mirrored'), sanctified: lines.includes('Sanctified'), hidden: lines.some((l) => /^Desecrated (Prefix|Suffix)$/.test(l)), bound: lines.some((l) => /^(Account-bound|Cannot be traded or modified)$/i.test(l)),
      lines: [], name: '', base: '', dps: 0, pdps: 0, def: {} };
    const r = lines.findIndex((l) => /^Rarity:/.test(l));
    let k = r + 1;
    while (k < lines.length && (/^-{4,}$/.test(lines[k]) || /^You cannot use this item/.test(lines[k]))) k++;      // (the game's warning stands before the name)
    const head = []; for (; k < lines.length && !/^-{4,}$/.test(lines[k]); k++) if (lines[k]) head.push(lines[k]);
    it.name = head[0] || ''; it.base = head[1] || '';
    const level = lines.findIndex((l) => /^Item Level:/.test(l));      // (what stands above it is what the item is, never a modifier: "Recovers 920 Life over 3 Seconds")
    let hits = 0, phys = 0, aps = 0, kind = '', open = false, sec = 0;
    for (; k < lines.length; k++) {
      const l = lines[k];
      if (open || /^\([A-Za-z]/.test(l)) { open = !/\)$/.test(l); continue; }      // (the advanced copy explains a modifier in brackets, on one line or more)
      const clean = l.replace(/(\d)\(-?\d+(?:\.\d+)?-{1,2}\d+(?:\.\d+)?\)/g, '$1').replace(/\s+—\s+Unscalable Value(?=$| \()/, '').replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
      let m;
      if (/^-{4,}$/.test(l)) { kind = ''; sec++; continue; }
      if ((m = /^\{\s*(.*?)\s*\}?$/.exec(l)) && l.startsWith('{')) { const h = m[1].split('"')[0]; kind = /Implicit/i.test(h) ? 'implicit' : /Rune|Augment|Enchant|Bonded/i.test(h) ? 'rune' : 'mod'; continue; }      // (not in its name: the prefix "Enchanter's" was taken for an enchantment)
      if ((m = /^(Physical|Elemental|Fire|Cold|Lightning|Chaos) Damage: (.+)$/.exec(clean))) {
        const avg = [...m[2].matchAll(/(\d+)-(\d+)/g)].reduce((s, x) => s + (+x[1] + +x[2]) / 2, 0);
        hits += avg; if (m[1] === 'Physical') phys += avg;
        continue;
      }
      if ((m = /^Attacks per Second: ([\d.]+)/.exec(clean))) { aps = +m[1]; continue; }
      if ((m = /^(Armour|Evasion Rating|Evasion|Energy Shield|Runic Ward|Ward|Spirit): (\d+)/.exec(clean))) { it.def[{ Armour: 'ar', 'Evasion Rating': 'ev', Evasion: 'ev', 'Energy Shield': 'es', 'Runic Ward': 'ward', Ward: 'ward', Spirit: 'spirit' }[m[1]]] = +m[2]; continue; }
      if (!clean || k < level || /^[A-Z][A-Za-z ]+: /.test(clean) || /^\(/.test(clean) || STATE.test(clean) || HELP.test(clean)) continue;
      m = /\s+\((implicit|rune|enchant|augment|crafted|desecrated|fractured)\)$/i.exec(clean);
      const tag = m ? m[1].toLowerCase() : '';
      it.lines.push({ sec, text: m ? clean.slice(0, m.index) : clean, kind: /rune|enchant|augment/.test(tag) ? 'rune' : tag === 'implicit' ? 'implicit' : tag ? 'mod' : kind || 'mod' });
    }
    // the trade site figures a weapon's damage and an armour's defences at 20% quality (26 Dec 2026: a spear of 121 damage a second
    // with no quality came up under "at least 128", and is 132 with it)
    const q = it.quality >= 20 ? 1 : 1.2 / (1 + it.quality / 100);
    it.pdps = phys * q * aps; it.dps = (hits - phys + phys * q) * aps;
    for (const d of ['ar', 'ev', 'es', 'ward']) if (it.def[d]) it.def[d] *= q;
    return it;
  }

  // (the site's list has a few modifiers twice, one of them for a flask, a charm or a jewel: "Recover #% of maximum Mana on Kill (Jewel)")
  const own = (o, k) => (o && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
  const codesOf = (stats, p, cls) => own(stats, `${p} (${/flasks$/.test(cls) ? 'flask' : cls.replace(/s$/, '')})`) || own(stats, p) || own(stats, p.replace(/ slots$/, ' slot') + ' (global)');

  // ---- the item -> what to do: { kind: 'name' | 'mods' | 'no', ... } ----
  // stats, uniques: trade_stats.json's lists
  function plan(raw, stats, uniques) {
    const it = read(raw);
    if (!it) return { kind: 'no', why: /^-{8}\r?$/m.test(String(raw)) ? 'That item is not in English, or its first lines are missing. Only items copied from the game in English can be priced.' : 'That is not an item copied from the game. Hover over one in the game and press Ctrl+C.' };
    const cls = it.cls.toLowerCase(), rarity = it.rarity.toLowerCase(), title = it.name + (it.base && it.base !== it.name ? `, ${it.base}` : '');
    const out = { item: it, title, cls };
    if (/quest/.test(cls) || /quest/.test(rarity)) return { ...out, kind: 'no', why: 'A quest item cannot be sold.' };
    if (it.bound) return { ...out, kind: 'no', why: 'It cannot be traded.' };
    const cat = own(CATEGORY, cls), half = 'Part of the text is missing. Copy the whole item again (Ctrl+C).';
    if (!rarity || (!cls && rarity !== 'unique')) return { ...out, kind: 'no', why: half };
    if (it.unidentified) {
      if (rarity !== 'unique') return { ...out, kind: 'no', why: 'Identify it first: its price is in its modifiers.' };
      return { ...out, kind: 'no', why: `Identify it first: more than one unique can be ${/^[aeiou]/i.test(it.name) ? 'an' : 'a'} ${it.name}.` };
    }
    if (rarity === 'unique') return unique(it, out, stats, own(uniques, it.name.replace(/^Foil /, '')));
    if (rarity === 'normal' && cat) return { ...out, kind: 'name', name: it.name.replace(/^(Superior|Exceptional) /, ''), plain: true, note: 'The cheapest of this base that are not unique. A high item level or extra sockets can bring more.' };
    if (/waystone|tablet|logbook|relic/.test(cls) || (!cat && rarity === 'rare')) return { ...out, kind: 'name', name: rarity === 'rare' ? it.base : it.name, plain: true, note: 'The price of one of these with any modifiers: good ones bring more.' };
    // (an uncut gem's level is on a line of its own, and part of its name on the exchange)
    const lvl = /^Uncut \w+ Gem$/.test(it.name) && /^(?:Gem )?Level:\s*(\d+)/m.exec(String(raw).replace(/\r/g, ''));
    if (!cat) return { ...out, kind: 'name', name: it.name + (lvl ? ` (Level ${lvl[1]})` : ''), plain: true,
      note: /gems$/.test(cls) && !/^uncut/.test(cls) ? 'The price of one of any level and quality.' : '' };      // (plain: Briarpatch is a skill gem and a pair of unique boots)

    // a rare or magic item: its good lines
    if (!it.lines.some((l) => l.kind === 'mod')) return { ...out, kind: 'no', why: half };      // (a rare or magic one always has some: "Sell it to a vendor" was said of a copy cut short)
    const want = [], spare = [], left = [], missed = [], pseudo = { ele: 0, chaos: 0, life: 0 }, all = /^(jewels|charms|life flasks|mana flasks)$/.test(cls);
    for (const l of it.lines) {
      if (l.kind === 'rune') continue;
      const p = plain(l.text), v = nums(l.text);
      let m;
      if (!all && (m = /^#% to (.+?) resistances?$/.exec(p)) && /^(all elemental|(fire|cold|lightning|chaos)( and (fire|cold|lightning|chaos))?)$/.test(m[1])) {
        if (m[1] === 'all elemental') pseudo.ele += 3 * v[0]; else for (const e of m[1].split(' and ')) if (ELE[e]) pseudo.ele += v[0]; else pseudo.chaos += v[0];
        continue;
      }
      if (!all && p === '# to maximum life') { pseudo.life += v[0]; continue; }
      if (l.kind === 'implicit') continue;
      const codes = codesOf(stats, p, cls);
      if (!codes) { if (all) missed.push(l.text); else if (/\d/.test(l.text)) left.push(l.text); continue; }
      const i = all ? 0 : WANT.findIndex((w) => w.re.test(p) && (!w.on || w.on.test(cls)));
      const n = v.length > 1 && /# to #/.test(p) ? (v[0] + v[1]) / 2 : v[0];
      // (worth nothing by itself: not asked for, unless the player ticks it)
      if (i < 0) { if (!(LOCAL[cat.split('.')[0]] || /^$/).test(p)) { left.push(l.text); if (n > 0 && !spare.some((x) => x.p === p)) spare.push(bound({ p, n, text: l.text, codes, min: floor(n * 0.9) })); } continue; }
      if (!(n > 0) && !all) { left.push(l.text); continue; }
      const w = all ? {} : WANT[i], same = want.find((x) => x.p === p);
      if (same) { if (n > same.n) Object.assign(same, { n, text: l.text }); continue; }          // (one modifier twice, a crafted one beside its own: the site asks for one of them)
      const x = { p, n, i, text: l.text, name: w.name || '', minor: !!w.minor, codes, min: n > 0 ? (w.exact ? n : floor(n * 0.9)) : null };
      want.push(bound(x));
    }
    const sum = [];
    const add = (id, n, text, i) => { if (n > 0) sum.push({ id, n, i, text, min: floor(n * 0.9) }); };
    add('pseudo.pseudo_total_elemental_resistance', pseudo.ele, `+${pseudo.ele}% elemental resistances in all`, 7.3);
    add('pseudo.pseudo_total_life', pseudo.life, `+${pseudo.life} to maximum Life`, 7.2);
    add('pseudo.pseudo_total_chaos_resistance', pseudo.chaos, `+${pseudo.chaos}% to Chaos Resistance`, 7.1);
    const list = want.concat(sum).sort((a, b) => (a.minor ? 1 : 0) - (b.minor ? 1 : 0) || a.i - b.i);
    const eq = {}, eqText = [];
    ownNumber(it, cat, cls, eq, eqText);
    const good = eqText.concat(list.map((x) => x.text));
    const rows = eqText.map((text, k) => { const key = Object.keys(eq)[k]; return { text, on: true, way: 'least', v: eq[key].min, n: eq[key].min / 0.95, key }; })
      .concat(list.map((x) => row(x, true)), spare.filter((x) => !want.some((w) => w.p === x.p)).map((x) => row(x, false)));
    const ask = (set) => { const e = {}, l = []; rows.forEach((r, k) => { if (!set[k].on) return; if (r.key) e[r.key] = { min: set[k].v }; else l.push(r.make(set[k].v)); }); return query(it, cat, l, e); };
    if (!good.length) return { ...out, kind: 'no', good, left, rows, ask, vendor: true, why: 'Nothing on it that players pay for.' };
    // the boots with no speed, and so on: what its kind has to have to sell (what_players_want.md)
    const lack = cls === 'boots' && !want.some((x) => x.name === 'movement speed') ? 'No movement speed: hardly anyone buys boots without it.'
      : missed.length ? `Not part of this price, as it cannot be searched for: ${missed.join('; ')}.`
      : cls === 'sceptres' && !want.some((x) => /minion/.test(x.p)) ? 'No minion levels: what buyers of sceptres look for most.' : '';
    const weapon = /^weapon\./.test(cat) && !CASTER.test(cls);
    const core = list.filter((x) => !x.minor).slice(0, weapon ? 1 : 3);
    const searches = [query(it, cat, list, eq)];
    if (weapon ? list.length > 1 : core.length < list.length || (core.length && Object.keys(eq).length)) searches.push(query(it, cat, core, weapon ? eq : {}));
    return { ...out, kind: 'mods', note: marked(it), good, left, lack, rows, ask, searches, core: (weapon ? eqText : []).concat(core.map((x) => x.text)) };
  }
  // "30% reduced" is -30 in the site's own words (trade_stats.json's third value): at least as good is that or lower
  // one line to tick: way 'least' or 'most' (what its number asks for), '' when it has none; n what the item itself has
  const row = (x, on) => { const up = x.max == null && x.min != null && x.min >= 0, down = x.max != null || (x.min != null && x.min < 0), avg = /# to #/.test(x.p || '');
    return { text: x.text, on, avg, n: x.n, way: up || x.max != null ? 'least' : down ? 'most' : '', v: up ? x.min : x.max != null ? -x.max : down ? -x.min : null, make: (v) => (up ? { ...x, min: v } : x.max != null ? { ...x, max: -v } : down ? { ...x, min: -v } : x) }; };
  function bound(x) { if (x.n > 0 && x.codes.some((c) => c[2] === -1)) { x.min = null; if (GOOD_LESS.test(x.p)) x.max = -floor(x.n * 0.9); else x.min = -x.n; } return x; }
  // a weapon's damage a second or an armour's best defence, as the site filters on it -> eq, and in words -> eqText
  function ownNumber(it, cat, cls, eq, eqText) {
    if (/^weapon\./.test(cat) && !CASTER.test(cls) && it.dps > 0) {
      const ph = it.pdps >= it.dps * 0.7, v = ph ? it.pdps : it.dps;
      eq[ph ? 'pdps' : 'dps'] = { min: floor(v * 0.95) }; eqText.push(`${Math.round(v)} ${ph ? 'physical ' : ''}damage a second${it.quality < 20 ? ' (at 20% quality)' : ''}`);
    }
    const guard = Object.entries(it.def).filter(([d]) => d !== 'spirit').sort((a, b) => b[1] - a[1])[0];
    if (/^armour\./.test(cat) && guard) { eq[guard[0]] = { min: floor(guard[1] * 0.95) }; eqText.push(`${Math.round(guard[1])} ${{ ar: 'armour', ev: 'evasion', es: 'energy shield', ward: 'Ward' }[guard[0]]}${it.quality < 20 ? ' (at 20% quality)' : ''}`); }
  }
  // what sets it apart from the ones it is held against: told, not searched for
  const marked = (it) => (it.hidden ? 'It has a modifier that is not revealed yet: that is not in this price.' : it.corrupted ? 'It is corrupted: what the corruption did to it is not looked at.' : it.mirrored ? 'It is mirrored: the others may not be.' : it.sanctified ? 'It is sanctified: the others may not be.' : '');
  // lines where a higher number is not plainly better: not asked for, and said so
  const UNSURE = /\b(reduced|less|slower|fewer|costs?|sacrifice|bypasses)\b|\btaken (as|from)\b|\bis taken\b|against you\b|songworthy deeds|souls in tribute|charges per use|^enemies in your presence gain|seconds to cooldown|^you take\b/;      // (songworthy deeds, souls: a Timeless Jewel's number says which one it is, not how good)
  // ... and lines where the lower number is the good one (28 Dec 2026: the best roll of The Unborn Lich, Drillneck, Hateforge was held against
  // every other one, "as good as yours", and the worst was the hardest to match)
  const LOWER = /^enemies .*# ?%? to .*resistances?$|if they pierced at least # times$|no more than once every # seconds$/;
  // uniques whose modifiers are drawn from a list: which ones it has decides its price, so what cannot be searched for is told
  const DRAWN = /^(Megalomaniac|From Nothing|Prism of Belief|Flesh Crucible|Against the Darkness|Heart of the Well|Grip of Kulemak|Loreweave|Mageblood)$/;
  function unique(it, out, stats, known) {
    const name = it.name.replace(/^Foil /, ''), base = it.base.replace(/^Superior /, '');
    const byName = { ...out, kind: 'name', name, base, note: 'The price of one of these. A corruption can change it.' };
    const rolled = [], skip = [], seen = new Set(), drawn = DRAWN.test(name), mine = it.lines.filter((l) => (l.kind !== 'rune' && l.kind !== 'implicit') || (drawn && /^Allocates /.test(l.text)));
    // (Doryani's Prototype: enemies have the Lightning Resistance of its wearer)
    const less = (p) => LOWER.test(p) || (p === '#% to lightning resistance' && mine.some((l) => /^Enemies in your Presence have Lightning Resistance equal to yours$/i.test(l.text)));
    for (const [k, l] of mine.entries()) {
      let p = plain(l.text), v = nums(l.text), r = own(known, p);
      if (drawn && l.sec === mine[0].sec && !seen.has(p) && (!v.length || r === undefined) && !codesOf(stats, p, out.cls)) { seen.add(p); skip.push(l.text); continue; }
      if (r === 0 || !v.length || seen.has(p)) continue;                 // (the same on every one of them)
      seen.add(p);
      // "(-25-25)% reduced Rarity" is "20% increased Rarity" on the item when it rolled below none: both in the words the site has, so that
      // 2% is not taken for a perfect roll (Ventor's Gamble, 28 Dec 2026)
      const turn = p.replace(/\breduced\b/, 'increased'), both = turn.includes('increased') && own(known, turn.replace(/\bincreased\b/, 'reduced'));
      if (Array.isArray(both) && both[0] < 0) { if (p !== turn) v = [-v[0], ...v.slice(1)]; p = turn; r = [-both[1], -both[0]]; }
      if (r === 1) { skip.push(l.text); continue; }                      // (it rolls in a later number than the one the site searches by)
      // (a modifier the item shows on two or three lines is one text in the site's list)
      const whole = [0, 1, 2].map((more) => mine.slice(k, k + 1 + more).map((x) => plain(x.text)).join(' ')).find((t) => codesOf(stats, t, out.cls)) || p;
      const codes = (codesOf(stats, whole, out.cls) || []).filter(([, k, way]) => k.includes('e') && way !== -1), n = v.length > 1 && /# to #/.test(p) ? (v[0] + v[1]) / 2 : v[0];
      if (!codes.length || UNSURE.test(whole.replace(/cost efficiency/g, ''))) { if (r) skip.push(l.text); continue; }
      const down = less(whole), q = r ? Math.max(0, Math.min(1, (down ? r[1] - n : n - r[0]) / (r[1] - r[0]))) : null, fine = r && r[1] - r[0] < 1 ? 1000 : 10, low = (x) => (Math.abs(x) >= 10 ? Math.floor(x) : Math.floor(x * fine + 1e-6) / fine);      // (0.15 to 0.2 Charges a second: in tenths every roll was the same)
      rolled.push({ n, q, avg: v.length > 1 && /# to #/.test(p), codes, value: down ? { max: -low(-(r ? Math.max(n, r[0]) + (r[1] - r[0]) / 10 : n > 0 ? n * 1.1 : n * 0.9)) } : { min: low(r ? Math.min(n, r[1]) - (r[1] - r[0]) / 10 : n > 0 ? n * 0.9 : n * 1.1) }, text: l.text + (r ? ` (rolls ${r[0]} to ${r[1]})` : '') });
    }
    // a Runeforged or Runemastered base comes in several versions of one name (three "Runemastered Warding Quarterstaff": 47 to 78 damage or
    // 78 to 129): its damage or defence is asked for too, and its own lines, which can differ as well, are told (28 Dec 2026)
    const forged = /^Rune(forged|mastered) /.test(base), eq = {}, eqText = [];
    if (forged) {
      const cat = own(CATEGORY, out.cls) || ''; ownNumber(it, cat, out.cls, eq, eqText);
      for (const l of it.lines) if (l.kind === 'implicit' && !/^Grants Skill/.test(l.text)) skip.push(l.text);
    }
    if (!rolled.length && !eqText.length) return { ...byName, skip };
    const all = rolled.sort((a, b) => (b.q == null ? 1 : b.q) - (a.q == null ? 1 : a.q)), best = all.filter((x) => x.q == null || x.q >= 0.75);
    const ask = (list, any, own = eq) => {
      const and = [], groups = []; let room = 9;                           // (the site's limit: see query())
      for (const x of list) {
        const ids = x.codes.map(([s]) => ({ id: `explicit.${s}`, value: x.value }));
        if ((room -= ids.length) < 0) break;
        if (ids.length === 1) and.push(ids[0]); else groups.push({ type: 'count', value: { min: 1 }, filters: ids });
      }
      return { status: { option: 'securable' }, name, type: base, stats: [{ type: 'and', filters: and }, ...groups], filters: { ...(!any && Object.keys(own).length ? { equipment_filters: { filters: own } } : {}), ...(it.corrupted ? {} : { misc_filters: { filters: { corrupted: { option: 'false' } } } }) } };
    };
    const rows = eqText.map((text, k) => { const key = Object.keys(eq)[k]; return { text, on: true, way: 'least', v: eq[key].min, n: eq[key].min / 0.95, key }; })
      .concat(all.map((x) => ({ text: x.text, on: true, avg: x.avg, n: x.n, way: x.value.max != null ? 'most' : 'least', v: x.value.max ?? x.value.min, make: (v) => ({ ...x, value: x.value.max != null ? { max: v } : { min: v } }) })));
    const pick = (set) => { const e = {}, l = []; rows.forEach((r, k) => { if (!set[k].on) return; if (r.key) e[r.key] = { min: set[k].v }; else l.push(r.make(set[k].v)); }); return ask(l, false, e); };
    return { ...out, kind: 'mods', unique: true, rows, ask: pick, good: eqText.concat(all.map((x) => x.text)), skip, left: [], core: best.map((x) => x.text), searches: [ask(all), ask([], true), ...(best.length && best.length < all.length ? [ask(best)] : [])],
      note: marked(it) };
  }
  const floor = (v) => (v >= 10 ? Math.floor(v) : Math.floor(v * 10) / 10);

  function query(it, cat, list, eq) {
    const and = [], groups = [], ways = new Map();
    // each line as an item's own modifier, then every other way an item can carry it (desecrated, fractured, crafted) while there is
    // room: the site refuses a search of too many filters ("Query is too complex": 9 went through, 15 did not, 26 Dec 2026)
    let room = 9 - list.filter((x) => x.id).length;
    for (const x of list) if (!x.id) { ways.set(x, x.codes.filter(([, k]) => k.includes('e')).map(([s]) => `explicit.${s}`)); room -= ways.get(x).length; }
    for (const [c, kind] of [['d', 'desecrated'], ['f', 'fractured'], ['c', 'crafted']]) {
      const more = [...ways.keys()].map((x) => [x, x.codes.filter(([, k]) => k.includes(c)).map(([s]) => `${kind}.${s}`)]), n = more.reduce((s, m) => s + m[1].length, 0);
      if (n > room) break;                               // (all lines the same way or none, so that no line is asked for more strictly than another)
      room -= n; for (const [x, ids] of more) ways.get(x).push(...ids);
    }
    for (const x of list) {
      const value = x.max != null ? { max: x.max } : x.min == null ? undefined : { min: x.min };
      if (x.id) { and.push({ id: x.id, value }); continue; }
      const ids = ways.get(x);
      if (ids.length === 1) and.push({ id: ids[0], value }); else groups.push({ type: 'count', value: { min: 1 }, filters: ids.map((id) => ({ id, value })) });
    }
    const filters = { type_filters: { filters: { category: { option: cat }, rarity: { option: it.rarity.toLowerCase() === 'rare' ? 'rare' : 'nonunique' } } } };
    if (Object.keys(eq).length) filters.equipment_filters = { filters: eq };
    if (!it.corrupted) filters.misc_filters = { filters: { corrupted: { option: 'false' } } };
    return { status: { option: 'securable' }, stats: [{ type: 'and', filters: and }, ...groups], filters };
  }

  // ---- the answers -> a price ----
  // one search's price in divines: the cheapest ten, one or two (three of ten) far under the others left out, the middle of the rest
  function group(listings) {
    const d = (listings || []).map((x) => x.divine).filter((v) => v > 0).sort((a, b) => a - b);
    if (!d.length) return null;
    const mid = (a) => (a.length % 2 ? a[a.length >> 1] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2), m = mid(d);
    let k = 0; while (k < Math.max(2, Math.floor(d.length / 3)) && d.length - k > 2 && d[k] < m / 3) k++;
    const rest = d.slice(k);
    return { low: rest[0], mid: mid(rest), top: rest[rest.length - 1], n: d.length };
  }
  // rates: { exalted, chaos } for one divine
  function money(div, rates) {
    const ex = div * ((rates && rates.exalted) || 0), r = (v) => (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10);
    if (!ex) return `${r(div) || 'under 0.1'} Divine Orb${r(div) === 1 ? '' : 's'}`;
    if (div >= 0.95) return `${r(div)} Divine Orb${r(div) === 1 ? '' : 's'}`;
    if (ex < 0.95) return 'under 1 Exalted Orb';
    return `${r(ex)} Exalted Orb${r(ex) === 1 ? '' : 's'}`;
  }
  const cheap = (div, rates) => !!(rates && rates.exalted) && div * rates.exalted <= 1.2;      // (no rate known: 50 Divine Orbs were "Sell it to a vendor")
  // is a second search wanted? Only when what is as good in everything is not dirt cheap
  const again = (p, first) => { const g = group(first.listings); return p.searches.length > 1 && !(g && first.total >= 5 && cheap(g.mid, first.rates)); };
  // the second search: a rare's best lines; a unique's best rolls when hardly any is as good in all of them, or else any one of it
  // (second: its answer. Nobody sells a unique with even its best rolls: what any one of them costs, a third)
  const next = (p, first, second) => (second ? (p.unique && p.searches[2] && !group(first.listings) && !group(second.listings) && !first.total ? { query: p.searches[1], best: false } : null) : !again(p, first) ? null : p.unique && p.searches[2] && first.total < 5 ? { query: p.searches[2], best: true } : { query: p.searches[1], best: !p.unique });
  function rolls(first, second, best) {
    const rates = first.rates, a = group(first.listings), b = second && group(second.listings), any = b && (best ? ` With just its best rolls: from ${money(b.low, rates)}, about ${money(b.mid, rates)} in the middle.` : ` Any one of them, whatever its rolls: from ${money(b.low, rates)}.`);
    if (!a && first.total) return odd(first);
    if (!a && !b) return { level: 'look', head: 'No price found', text: 'Nobody is selling one like it. Ask high and lower it each day.' };
    if (!a) return { level: 'look', head: `At least ${money(best ? b.low : b.mid, rates)}`, text: `Nobody sells one with every roll as good.${any} Start above that and lower it each day.` };
    if (first.total < 5) return { level: 'look', head: about(a, rates), text: `Only ${first.total} for sale with every roll as good, so this is a guess.${any || ''}` };
    if (cheap(a.mid, rates)) return { level: 'vendor', head: 'Sell it to a vendor', text: `${count(first)} with every roll as good, and the cheapest ask ${money(a.mid, rates)}${/^under/.test(money(a.mid, rates)) ? '' : ' or less'}.` };
    return { level: 'list', head: `List it for ${money(a.low, rates)}`, text: `${count(first)} with every roll as good ask from ${money(a.low, rates)}, about ${money(a.mid, rates)} in the middle of the cheapest ten.${any || ''}` };
  }
  // { level: 'vendor' | 'list' | 'look', head, text }
  function verdict(first, second) {
    const rates = first.rates, a = group(first.listings), b = second && group(second.listings);
    const few = (r) => r.total < 5;
    if (a && !few(first) && cheap(a.mid, rates)) return { level: 'vendor', head: 'Sell it to a vendor', text: `${count(first)} at least as good in everything, and the cheapest ask ${money(a.mid, rates)}${/^under/.test(money(a.mid, rates)) ? "" : " or less"}.` };
    if (b && cheap(b.mid, rates) && a && few(first)) return { level: 'look', head: `Try ${money(a.low, rates)}`, text: `Only ${first.total} as good in everything, from ${money(a.low, rates)}. Items with just its best lines go for ${money(b.mid, rates)}, so do not count on more.` };
    if (!a && first.total) return odd(first);
    if (!a && !b) return { level: 'look', head: 'No price found', text: 'Nothing like it is for sale. It may be worth a lot or nothing: ask high and lower it each day.' };
    if (!a) return cheap(b.mid, rates) ? { level: 'look', head: 'Hard to say', text: `Nothing for sale is as good in everything. Items with just its best lines go for ${money(b.mid, rates)}: ask a few Exalted Orbs and lower it if nobody buys.` }
      : { level: 'look', head: `At least ${money(b.low, rates)}`, text: `Nothing for sale is as good in everything. Items with just its best lines ask about ${money(b.mid, rates)}: start above that and lower it each day.` };
    if (few(first)) return { level: 'look', head: about(a, rates), text: `Only ${first.total} for sale as good in everything, so this is a guess.${b ? ` Items with just its best lines ask about ${money(b.mid, rates)}.` : ''}` };
    return { level: 'list', head: `List it for ${money(a.low, rates)}`, text: `${count(first)} at least as good in everything ask from ${money(a.low, rates)}, about ${money(a.mid, rates)} in the middle of the cheapest ten.${b && b.mid < a.low ? ` With just its best lines: about ${money(b.mid, rates)}.` : ''}` };
  }
  // the lines as the player ticked them (set: [{ on, v }], beside p.rows) against the app's own pick: looser (an own line off, or asked for
  // less), over (asked for more than the item has), extra (one more line), or none of these
  function compare(rows, set) {
    const o = { ticked: 0, loose: false, over: false, extra: false };
    rows.forEach((r, k) => {
      const s = set[k]; if (!s.on) { if (r.on) o.loose = true; return; }
      o.ticked++; if (!r.on) o.extra = true; if (!r.way) return;
      const sign = r.way === 'least' ? 1 : -1, base = r.on ? r.v : null;
      if (base != null && (s.v - base) * sign < 0) o.loose = true;
      if ((s.v - r.n) * sign > 1e-6) o.over = true; else if (base != null && (s.v - base) * sign > 0) o.extra = true;
    });
    return o;
  }
  // ... and what that search found -> { level, head, text }; said: the app's own price before it
  function picked(r, c, said) {
    const g = group(r.listings), rates = r.rates, lines = c.ticked === 1 ? 'the line you ticked' : `the ${c.ticked} lines you ticked`, like = c.ticked ? `with ${lines}` : 'of any kind';
    if (!g && r.total) return { level: 'look', head: 'No price found', text: `${count(r)} ${like}, but what they ask cannot be counted in Exalted Orbs right now.` };
    if (!g) return { level: 'look', head: 'None for sale', text: c.ticked ? `Nothing for sale has ${lines}. Untick one, or lower a number.` : 'Nobody is selling one now.' };
    const few = r.total < 5, text = few ? `Only ${r.total} for sale ${like}, so this is a guess.` : `${count(r)} ${like}, from ${money(g.low, rates)}, about ${money(g.mid, rates)} in the middle of the cheapest ten.`, own = said ? ` With the app's own pick: ${said}.` : '';
    if (c.over) return { level: 'look', head: `One like that: ${money(g.low, rates)}`, text: `You ask for more than yours has. ${text}${own}` };
    if (c.loose) return { level: 'look', head: c.ticked ? `With only these lines: ${money(g.low, rates)}` : `Any one of them: ${money(g.low, rates)}`, text: `Yours has more than this. ${text}${own}` };
    return { level: few ? 'look' : 'list', head: few ? about(g, rates) : `List it for ${money(g.low, rates)}`, text: text + own };
  }
  // two or three for sale and far apart: which of them is the odd one cannot be told
  const about = (a, rates) => (a.top > 3 * a.low ? `Between ${money(a.low, rates)} and ${money(a.top, rates)}` : `About ${money(a.low, rates)}`);
  const odd = (r) => ({ level: 'look', head: 'No price found', text: `${count(r)} as good in everything, but what they ask cannot be counted in Exalted Orbs right now.` });
  const count = (r) => `${r.total >= 10000 ? 'Over 10,000' : r.total.toLocaleString('en')} for sale`;

  return { plain, read, plan, group, money, again, next, rolls, verdict, compare, picked };
});

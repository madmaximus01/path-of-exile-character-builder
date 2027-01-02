(function (root) {
  'use strict';
  let BY = null, BYALL = null, TWO = new Map(), NODES = null, BYNAME = null, N = null, STAGE_SK = '', LOWER = new Map();
  const cache = new WeakMap();

  // a named beast or spectre is its gem: "Companion: Quadrilla" reads as Tame Beast, "Spectre: Vaal Guard" as Bind Spectre
  // (tools/support_works.py _Gems is the twin)
  const plain = (n) => (/^Companion:/.test(n) ? 'Tame Beast' : /^Spectre:/.test(n) ? 'Bind Spectre' : n);
  class Gems extends Map {
    get(n) { const g = super.get(n); return g !== undefined ? g : super.get(plain(n)); }
    has(n) { return super.has(n) || super.has(plain(n)); }
  }

  function init({ gems, tree, needs }) {
    BY = new Gems(); for (const g of gems.gems) if (!BY.has(g.name)) BY.set(g.name, g); LOWER = new Map(gems.gems.filter((g) => g.kind !== 'support').map((g) => [g.name.toLowerCase(), g.name]));
    TWO = new Map(); BYALL = new Map(); for (const g of gems.gems) { if (!BYALL.has(g.name)) BYALL.set(g.name, []); BYALL.get(g.name).push(g); }
    NODES = new Map(); BYNAME = new Map();
    for (const n of tree.nodes) { NODES.set(String(n.id), n); if (!BYNAME.has(n.name)) BYNAME.set(n.name, n); }
    N = needs;
    N.blockList = Object.entries(needs.blocks);
    N.notBreakers = new Set(needs.not_breakers);
    N.gameBreakers = new Set(needs.game_breakers);
    N.gameBlinders = new Set(needs.game_blinders || []);
    N.playerNeeds = new Set(needs.player_needs);
  }
  const ready = () => BY !== null;
  // whose build a stage is: a passive can read otherwise for one class or ascendancy (Essence of the Mountain is Paralysed in
  // Fear for a Shadow, with no cold damage), and a choice passive gives the option picked (26 Dec 2026). forBuild(b) before
  // its stages are asked about; a stage nobody said this for is read by the common text. Twin: support_works.py for_build
  const OWNER = new WeakMap();
  const forBuild = (b) => { for (const st of (b || {}).stages || []) if (!OWNER.has(st)) { OWNER.set(st, [b.class || null, b.ascId || null]); cache.delete(st); } return b; };
  const nodeLines = (n, st) => {
    const [cls, asc] = OWNER.get(st) || [], o = (n.forClass || {})[cls] || (n.forAsc || {})[asc];
    const v = (n.variants || []).find((x) => x.id === (st.choices || {})[n.id]);
    return [...((o && o.stats) || n.stats || []), ...((v && v.stats) || [])];
  };

  const gem = (n) => BY.get(n) || {};
  function txt(n) {
    const g = gem(n);
    return ['text', 'desc'].map((k) => (g[k] ? String(g[k]) : '')).join(' ') + ' ' + (g.stats || []).join(' ') + ' ' + ((N && N.skill_lines && N.skill_lines[n]) || []).join(' ');
  }
  // (always a skill's: "Unleash" and "Accelerated Growth" are a support and a skill, and the support came first, with no types)
  function types(n) { let g = gem(n); if (g.kind === 'support') g = pick(n, false) || g; return new Set([...(g.types || []), ...(g.tags || [])]); }
  const has = (rx, ...texts) => { const r = rx instanceof RegExp ? rx : new RegExp(rx, 'i'); return texts.some((t) => t && r.test(t)); };
  const gameHas = (n, rx) => { const g = N.game[n]; const r = new RegExp(rx); return !!g && g.stats.some((k) => r.test(k)); };
  const gameChance = (n) => new Set((N.game[n] || {}).chance || []);

  // a rune's lines by the slot of its item (support_works.py rune_lines)
  const runeSlug = (n) => String(n).toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const slotKey = (s) => { const m = /^(?:(helm)|(body)|(glove)|(boot)|(mainHand|weapon 1)|(offHand|weapon 2))/i.exec(String(s || '')); return m ? 'hbgfmo'[m.slice(1).findIndex(Boolean)] : ''; };
  const itemRunes = (g) => (g.runes && g.runes.length ? g.runes : [...String(g.pob || '').matchAll(/^Rune: (.+)$/gm)].map((m) => m[1].trim()));

  function stageText(st) {
    if (cache.has(st)) return cache.get(st);
    const out = [];
    for (const a of st.alloc || []) {
      const id = Array.isArray(a) ? a[0] : a;
      const n = NODES.get(String(id));
      if (n) out.push(...nodeLines(n, st));
    }
    const names = [...(st.ascendancyOrder || []), ...(st.grantedNames || []), ...(typeof st.anoint === 'string' ? [st.anoint] : [])];
    for (const nm of names) out.push(...((BYNAME.get(nm) || {}).stats || []));
    for (const j of st.jewels || []) {
      const jm = j.mods || [];
      for (const m of [...jm, ...(j.lines || []).filter((x) => !jm.includes(x))]) {
        if (!m || /^Passives in Radius of .+ can be Allocated/i.test(m)) continue;       // (a From Nothing names a keystone, it does not give it)
        out.push(m);
        if (Object.prototype.hasOwnProperty.call(N.chance_mods, m)) out.push(N.chance_mods[m]);
      }
      const u = N.uniques[(j.name || '').replace(' (unique)', '')];
      if (u) out.push(u);
    }
    for (const g of st.gear || []) {
      out.push(...(g.mods || []));
      const bl = N.base_lines || {};      // what a weapon's kind gives by itself (support_works.py item_base_lines)
      if (!N.uniques[g.name]) out.push(...(bl[g.base] || bl[g.name] || []));
      for (const r of itemRunes(g)) { const e = N.rune_lines && Object.prototype.hasOwnProperty.call(N.rune_lines, runeSlug(r)) ? N.rune_lines[runeSlug(r)] : {}; out.push(...(e[slotKey(g.slot)] || [])); }
      const u = N.uniques[g.name];
      if (u) out.push(u);
    }
    const t = out.join(' \n ');
    cache.set(st, t);
    return t;
  }
  const skillsText = (st, leaveOut = []) => (st.gems || []).map((x) => txt(x.skill) + ' ' + (x.supports || []).filter((s) => !leaveOut.includes(s)).map(txt).join(' ')).join(' ');

  function element(el, skill, sups, ST) {
    if (types(skill).has(el)) return true;
    const sup = sups.map(txt).join(' ');
    if (new RegExp(`as (Extra )?${el}|${el} damage`, 'i').test(sup) && !new RegExp(`less ${el}`, 'i').test(sup)) return true;
    const attack = types(skill).has('Attack');
    if (has(/(?<!Presence )Gain \d+% of Damage as Extra Damage of (all Elements|a random Element|each Element)/i, ST)) return true;
    if (attack && has(`Adds \\d+ to \\d+ ${el} Damage|${el} Damage to Attacks|Physical Damage (is )?Converted to ${el}|as (Extra )?${el}`, ST)) return true;
    if (has(`Gain \\d+% of (\\w+ )?Damage as (Extra )?${el}(?! [^.\\n"]*Attack)`, ST)) return true;
    if (attack && has(`Gain \\d+% of (\\w+ )?Damage as (Extra )?${el}`, ST)) return true;
    if (has(`${el} (Infusion|Archon)`, ST)) return true;
    if (new RegExp(`Consumes? an? ${el} Infusion`, 'i').test(txt(skill))) return true;
    if (attack && new RegExp(`(adding|adds?|grants?|gain)[^.]*${el} damage[^.]*Attacks|${el} damage to (your )?(\\w+ )?Attacks`, 'i').test(STAGE_SK)) return true;
    const e = el.toLowerCase();
    return gameHas(skill, `convert_to_${e}|base_${e}_damage|_${e}_damage_|gain_%_elemental_damage`);
  }

  // only a line that breaks armour, not one that makes a break bigger or longer (support_works.py BREAKS)
  const BREAKS = "(?<!cannot )(?<!cannot themselves )(?<!from )(?<!Fully )\\bBreak(s|ing)? (\\(?\\d[\\d.–-]*\\)? |\\d+% of (the \\w+ target's )?|their |target |enemy |its |the )?Armour\\b(?! to below| Duration)|Fully Break Armour when inflicting";
  const bleed = (skill, sups, ST) => gameChance(skill).has('bleed') || has(
    '(chance to|always) (inflict |cause )?Bleed|Bleeding on Hit|inflicts? Bleeding|causes? (targets to )?Bleed|causing (them|enemies|targets) to Bleed',
    ST, txt(skill), sups.map(txt).join(' '));
  const poison = (skill, sups, ST) => gameChance(skill).has('poison') || has(
    'chance to Poison|Poison on Hit|always Poison|inflicts? (Necrotic )?Poison|Poisons? (enemies|targets)|poisoning (them|enemies|targets)',
    ST, txt(skill), sups.map(txt).join(' '));
  function stageSkills(st) {
    const out = [];
    for (const x of st.gems || []) for (const n of [x.skill, ...(x.supports || [])]) { const k = gem(n).kind; if (k !== undefined && k !== null && k !== 'support') out.push(n); }
    return out;
  }
  const breaks = (st, ST) => has(BREAKS, ST, skillsText(st, [...N.notBreakers])) || stageSkills(st).some((n) => N.gameBreakers.has(n));
  // the skill's own hits Break Armour (support_works.py own_breaks, where the why is)
  const SPREAD_BREAKERS = ['Brittle Armour', "Styrn's Ferocity", 'Breaking Pin'];
  const lines = (ST) => ST.split(/ \n |", "|\n/);
  function ownBreaks(s, k, all, st, ST) {
    const sups = all.filter((x) => x !== s), t = types(k);
    if (t.has('Meta') && !sups.some((x) => gem(x).kind !== undefined && gem(x).kind !== null && gem(x).kind !== 'support')) return breaks(st, ST);
    if (N.gameBreakers.has(k) || has(BREAKS, txt(k), ...sups.filter((x) => !N.notBreakers.has(x)).map(txt))) return true;
    if ((st.gems || []).some((g) => (g.supports || []).some((x) => SPREAD_BREAKERS.includes(x)))) return true;
    if (t.has('Attack') && stageSkills(st).includes('Ferocious Roar')) return true;
    return lines(ST).some((x) => {
      if (!has(BREAKS, x) || /Minions? |Thorns/.test(x)) return false;
      if (!/Attack|with this Weapon|^\W*Breaks/.test(x) && !/Spells/.test(x)) return true;
      return t.has(/Spells/.test(x) ? 'Spell' : 'Attack');
    });
  }
  const spendRx = (c) => `expending an? ${c} Charge|(?<!already )\\bconsumes? (an? |all |\\d+ |up to \\S+ )?(your )?${c} Charges?|consumed an? ${c} Charge|${c} Charges? (C|c)onsumed|(?<!already )\\bconsumes? (one of each|any combination of [^.]*\\b${c}) Charges?|\\bspends? an? ${c} Charge`;
  const spends = (ST, SK) => has(spendRx(/Gain Frenzy Charges instead of Endurance Charges/.test(ST) ? 'Frenzy' : 'Endurance'), ST, SK);

  function* others(st, s, k) {
    for (const x of st.gems || []) yield [x.skill, (x.supports || []).filter((y) => !(x.skill === k && y === s))];
  }
  const anywhere = (st, fn, s, k, other = false) => { for (const [n, sp] of others(st, s, k)) if (!(other && n === k) && fn(n, sp)) return true; return false; };
  const hasAll = (n, list) => { const t = types(n); return list.every((x) => t.has(x)); };
  const hasAny = (n, list) => { const t = types(n); return list.some((x) => t.has(x)); };
  const minionType = (n) => hasAny(n, ['Minion', 'CreatesMinion', 'Companion']) && !types(n).has('Shapeshift');      // (not Pounce: the wolves only leap along)
  const leave = (st, s) => skillsText(st, [s]);
  const impale = (st, ST, s) => stageSkills(st).some((n) => gameHas(n, 'inflict_impale|impale_on_hit|chance_to_impale')) ||
    has('(?<!Cannot )\\bImpale(s|d)? (on Hit|targets|enemies)|chance to Impale|\\bHits (with Empowered Attacks )?Impale|Impales enemies|Impaling them', ST, leave(st, s));
  const pin = (st, ST, s, k, other) => { for (const [n, sp] of others(st, s, k)) if (!(other && n === k) && /\bPin(s|ning|ned)?\b(?! Buildup .*cannot)/i.test(txt(n) + ' ' + sp.map(txt).join(' '))) return true; return has('chance to Pin|Pin Buildup', ST); };
  const pins = (k, sups, ST) => sups.includes('Pin') || /\bPin(s|ning|ned)?\b/.test(txt(k)) || has('chance to Pin|(is|are) Pinning|builds? Pin\\b', ST);
  const exposes = (k, sups, ST) => gameHas(k, 'exposure') || has('(inflict|appl)(s|y|ies|ing)? (\\w+ )?Exposure', txt(k), ...sups.map(txt)) || has('Inflicts? (\\w+ )?Exposure on Hit|chance to inflict (\\w+ )?Exposure', ST);
  const slows = (k, sups, ST) => gameHas(k, 'slow|hinder|(?<!cannot_)chill') || has('\\bSlow(s|ed|ing)?\\b|\\bChill|\\bHinder|\\bMaim|\\bOil\\b', txt(k), ...sups.map(txt)) || (types(k).has('Hit') && element('Cold', k, sups, ST))
    || (types(k).has('Hit') && has('\\b(Hinder|Maim|Slow|Chill)s? (Enemies |targets )?on Hit|chance (for Attacks )?to (Hinder|Maim|Slow|Chill)', ST)) || (types(k).has('Curse') && has('you Curse are (Hindered|Slowed|Chilled)', ST));
  // the supported skill itself must Blind (support_works.py GAME_BLINDERS)
  const blind = (k, ST, sups) => N.gameBlinders.has(k) || has('\\bBlind(s|ing)? (on Hit|targets|enemies|full)|chance to Blind|\\bBlind (full )?\\w* ?Enemies', ST, ...sups.map(txt));
  // the supported skill itself must Cull (support_works.py CULL_USERS)
  const CULL_USERS = ['Life Drain', 'Soul Drain', "Amanamu's Tithe", 'Thrill of the Kill I', 'Thrill of the Kill II'];
  const culls = (k, sups, st, ST) => gameHas(k, '(?<!freeze_)cull') || has('\\bCull', txt(k), ...sups.filter((x) => !CULL_USERS.includes(x)).map(txt))
    || (st.gems || []).some((g) => [g.skill, ...(g.supports || [])].some((x) => x === 'Attrition' || x === 'Murderous Intent'))
    || lines(ST).some((x) => /\bCull/i.test(x) && !/Culling Strike Threshold|when you Cull/i.test(x));
  const elemental = (k, sups, ST) => ['Fire', 'Cold', 'Lightning'].some((e) => element(e, k, sups, ST));
  const physical = (k, sups, ST) => types(k).has('Physical') || types(k).has('Attack') || has('Physical Damage to Spells|Gain \\d+% of \\w+ Damage as (Extra )?Physical', ST) || has('as (Extra )?Physical|Physical damage', sups.map(txt).join(' '));
  const dot = (k, sups, ST) => hasAny(k, ['DamageOverTime', 'Degen']) || has('dealing damage over time', txt(k)) || has('Corrupted Blood|damage over time', sups.map(txt).join(' ')) || element('Fire', k, sups, ST) || bleed(k, sups, ST) || poison(k, sups, ST);
  const hitsWith = (el, ST) => (n, sp) => element(el, n, sp, ST) && types(n).has('Hit');
  const without = (sups, s) => sups.filter((x) => x !== s);

  // each need, by the label the Python gives it (support_needs.json "labels"); a label with no function here throws
  const NEED_FN = {
    'fire damage on the skill (Ignite comes from Fire hits)': (s, k, sups, st, ST) => element('Fire', k, sups, ST),
    'cold damage on the skill (Freeze comes from Cold hits)': (s, k, sups, st, ST) => element('Cold', k, sups, ST),
    'lightning damage on the skill (Shock comes from Lightning hits)': (s, k, sups, st, ST) => element('Lightning', k, sups, ST),
    'this skill itself to Cull (Culling Strike and the like), and lightning damage to Shock': (s, k, sups, st, ST) => culls(k, sups, st, ST) && anywhere(st, (n, sp) => element('Lightning', n, sp, ST), '', ''),
    'a source of Bleeding chance for this skill': (s, k, sups, st, ST) => bleed(k, without(sups, s), ST),
    'a source of Poison chance for this skill': (s, k, sups, st, ST) => poison(k, without(sups, s), ST),
    'a source of Bleeding or Poison chance for this skill': (s, k, sups, st, ST) => bleed(k, without(sups, s), ST) || poison(k, without(sups, s), ST),
    'this skill itself to Break Armour and something that spends Endurance Charges (a Warcry, or a skill, support or passive that consumes them)': (s, k, sups, st, ST) => ownBreaks(s, k, sups, st, ST) && spends(ST, leave(st, s)),
    'this skill itself to Break Armour': (s, k, sups, st, ST) => ownBreaks(s, k, sups, st, ST),
    'something that Breaks Armour': (s, k, sups, st, ST) => breaks(st, ST),
    'Frenzy Charges gained with the skill': (s, k, sups, st, ST) => has('Frenzy', txt(k), without(sups, s).map(txt).join(' ')) || has('Frenzy Charge', ST),
    'mana (the build has Blood Magic: no mana)': (s, k, sups, st, ST) => !has('You have no Mana', ST),
    'a skill that makes Ice Crystals': (s, k, sups, st) => stageSkills(st).some((n) => types(n).has('IceCrystal') || /(creat|leav|form|summon|rais)\w* [^.]*Ice[- ]Crystals?|Ice Crystals? (rise|form|appear)/i.test(txt(n))),
    'lightning damage on the skill (Shock and Electrocute come from Lightning hits)': (s, k, sups, st, ST) => element('Lightning', k, sups, ST),
    'lightning damage on the skill and Drenched targets (Thunderstorm and the like)': (s, k, sups, st, ST) => element('Lightning', k, sups, ST) && has('Drench', ST, leave(st, s)),
    'this skill itself to Electrocute': (s, k, sups, st, ST) => has('Electrocut', ST, txt(k), ...without(sups, s).map(txt)),
    'fire and lightning damage on the skill (it works on Ignite against Shocked targets)': (s, k, sups, st, ST) => element('Fire', k, sups, ST) && element('Lightning', k, sups, ST),
    'something in the build that Freezes': (s, k, sups, st, ST) => anywhere(st, hitsWith('Cold', ST), s, k) || has('Freeze Buildup|Frozen', ST),
    'another skill that Freezes (it consumes Freeze and cannot build it itself)': (s, k, sups, st, ST) => anywhere(st, hitsWith('Cold', ST), s, k, true) || has('Freeze Buildup|Frozen', ST),
    'something that Ignites': (s, k, sups, st, ST) => anywhere(st, hitsWith('Fire', ST), s, k, s === 'Immolate')
      || anywhere(st, (n) => has('\\bIgnit(es|ing)\\b', txt(n)), s, k, s === 'Immolate') || has('Ignite', ST),
    'something that Poisons': (s, k, sups, st, ST) => anywhere(st, (n, sp) => poison(n, sp, ST), s, k),
    'something that inflicts Bleeding': (s, k, sups, st, ST) => anywhere(st, (n, sp) => bleed(n, sp, ST), s, k, ['Haemocrystals', 'Bloodlust', 'Blood Reave'].includes(s)),
    'another skill that Fully Breaks Armour (it cannot break armour itself, or consumes it)': (s, k, sups, st, ST) => has(BREAKS, ST, skillsText(st, [...N.notBreakers, s])) || stageSkills(st).some((n) => N.gameBreakers.has(n)),
    'something that Impales': (s, k, sups, st, ST) => impale(st, ST, s),
    'the skill itself to Pin (it makes that Pin last longer)': (s, k, sups, st, ST) => pins(k, sups, ST),
    'this skill itself to Pin': (s, k, sups, st, ST) => pins(k, sups, ST),
    'another skill that Pins (it stops its own Pin buildup)': (s, k, sups, st, ST) => pin(st, ST, s, k, true),
    'this skill itself to inflict Exposure': (s, k, sups, st, ST) => exposes(k, without(sups, s), ST),
    'this skill itself to Slow': (s, k, sups, st, ST) => slows(k, without(sups, s), ST),
    'this skill itself to Blind': (s, k, sups, st, ST) => blind(k, ST, without(sups, s)),
    'this skill itself to Cull (Culling Strike and the like)': (s, k, sups, st, ST) => culls(k, sups, st, ST),
    'a melee attack in the build (it pays off after a melee Hit)': (s, k, sups, st) => anywhere(st, (n) => hasAll(n, ['Melee', 'Attack']), s, k, true),
    'a projectile attack in the build (it pays off after a projectile Hit)': (s, k, sups, st) => anywhere(st, (n) => hasAll(n, ['Projectile', 'Attack']), s, k, true),
    'a skill that covers the distance itself (teleporting does not count)': (s, k) => !['Eviscerate', 'Infernal Step', 'Flicker Strike'].includes(k),
    'Combo (another melee Strike on the same weapon set builds it)': (s, k, sups, st, ST) => combo(s, k, st, ST),
    'a minion in the build': (s, k, sups, st) => anywhere(st, (n) => minionType(n), s, k, true),
    'Life (the build has Chaos Inoculation: life is 1)': (s, k, sups, st, ST) => !has('Chaos Inoculation|Maximum Life (?:becomes|is) 1(?![\\d%])', ST)
      || (/^Direstrike /.test(s) && has("count as (being )?on Low Life|Coward's Legacy", ST)) || (/^Herbalism /.test(s) && has('Life Recovery from Flasks also applies to Energy Shield', ST)) || (/^Vitality /.test(s) && has('Life Recovery from Regeneration is applied to Energy Shield', ST)),
    'life to leech (Chaos Inoculation leaves 1 life; with Avatar of Fire no hit deals the physical damage it leeches)': (s, k, sups, st, ST) => (!has('Chaos Inoculation|Maximum Life (?:becomes|is) 1(?![\\d%])', ST) || has('Life Leech is Converted to Energy Shield Leech|Life Recovery from Leech is applied to Energy Shield', ST))
      && (!fireOnly(st, k) || has("Leech recovers based on (your |this Skill's )?(Fire|Elemental) damage", ST)),
    'mana to leech (Blood Magic leaves no mana; with Avatar of Fire no hit deals the physical damage it leeches)': (s, k, sups, st, ST) => !has('You have no Mana', ST)
      && (!fireOnly(st, k) || has("Leech recovers based on (your |this Skill's )?(Fire|Elemental) damage", ST) || sups.some((x) => /Mana Leech from Supported Skills recovers based on Elemental/.test(txt(x)))),
    'elemental damage on the skill': (s, k, sups, st, ST) => elemental(k, without(sups, s), ST),
    'physical damage on the skill': (s, k, sups, st, ST) => !fireOnly(st, k) && physical(k, without(sups, s), ST),
    'damage over time on the skill (an ailment or a damaging debuff)': (s, k, sups, st, ST) => dot(k, without(sups, s), ST),
    'non-ailment damage over time on the skill': (s, k) => hasAny(k, ['DamageOverTime', 'Degen']),
  };

  // the Combo a support asks for (support_works.py _combo(), where the why is)
  const BASIC = ['Spear Stab', 'Mace Strike', 'Quarterstaff Strike', 'Sword Slash', 'Axe Slash', 'Unarmed Attack', 'Dagger Slash', 'Flail Swing'];
  function combo(s, k, st, ST) {
    const rows = st.gems || [], mine = rows.filter((g) => g.skill === k && (g.supports || []).includes(s)).map((g) => g.weaponSet || null), home = mine.length ? mine : [null];
    if (has('Combo', ST)) return true;
    return rows.some((g) => {
      if (g.skill === k || !types(g.skill).has('Strike')) return false;
      if (BASIC.includes(g.skill) && !g.weaponSet && !home.every((h) => h === null) && rows.some((x) => x.skill !== k && x.weaponSet)) return false;
      return !g.weaponSet || home.includes(null) || home.includes(g.weaponSet);
    });
  }

  // skill k is used with Avatar of Fire: on the tree, on something worn, or on the weapon of the set k is used with (support_works.py fire_only)
  function fireOnly(st, k) {
    const mine = (st.gems || []).filter((g) => g.skill === k && g.weaponSet).map((g) => g.weaponSet), own = mine.length ? mine : [`set${st.weaponSet || 1}`];
    if ((st.alloc || []).some((a) => { const [i, mode] = Array.isArray(a) ? a : [a, 0]; return (NODES.get(String(i)) || {}).name === 'Avatar of Fire' && (!mode || own.includes(`set${mode}`)); })) return true;
    return (st.gear || []).some((g) => {
      const u = N.uniques[g.name], lines = [...(g.mods || []), ...(u ? JSON.parse(u).mods || [] : [])].map((m) => String(m).trim());
      if (!lines.includes('Avatar of Fire')) return false;
      const slot = String(g.slot || '');
      return !/^((main|off)hand|weapon)/i.test(slot) || own.includes(/Set (III|3)\b/.test(slot) ? 'set3' : /Set II\b|Swap/.test(slot) ? 'set2' : 'set1');
    });
  }

  function blocked(s, sups) {
    for (const [b, [what, victims]] of N.blockList) if (b !== s && sups.includes(b) && victims.includes(s)) return [b, what];
    return null;
  }
  // (not See Red, whose speed is the enemy's, nor Rigwald's Ferocity, which gives damage in Weapon Set II)
  const speed = (s) => { const t = gem(s).stats || []; return t.some((x) => /\d+% increased (Cast|Attack) Speed/.test(x) && !x.startsWith('Enemies')) && !t.some((x) => x.includes('more Damage if')); };

  // [true, ''] if support s does something on skill (holding sups) in stage st, else [false, what it needs]
  // can the game put the support on the skill at all: the game's own fitting rule, as skills.js fits() has it (the twin of
  // support_works.py can_go(), where the why is)
  const CANNOT = 'a skill of another kind: the game does not let it support this one';
  function pick(n, support) {
    const k = n + (support ? '|s' : '|k');
    if (!TWO.has(k)) {
      const n2 = n.startsWith('Companion:') ? 'Tame Beast' : n.startsWith('Spectre:') ? 'Bind Spectre' : n;
      let best = null, top = -1;
      for (const g of BYALL.get(n2) || []) {
        if ((g.kind === 'support') !== support) continue;
        const v = (g.tier ? 2 : 0) + (g.soon ? 0 : 1);
        if (v > top) { best = g; top = v; }
      }
      TWO.set(k, best);
    }
    return TWO.get(k);
  }
  function canGo(s, skill, sups, side = true) {
    const sup = pick(s, true), parent = pick(skill, false);
    if (!sup || !parent) return true;                          // a name we do not know: nothing to say
    if (parent.noSupport) return false;
    const others = (sups || []).filter((x) => x && x !== s);
    const names = [skill, ...(parent.meta ? others.filter((x) => !pick(x, true)) : [])];
    const sets = [];
    for (const n of names) {
      const n2 = n.startsWith('Companion:') ? 'Tame Beast' : n.startsWith('Spectre:') ? 'Bind Spectre' : n;
      for (const g of BYALL.get(n2) || []) {
        if (g.kind === 'support') continue;
        const own = g.bound || g;
        sets.push([own.types || [], own.minionTypes || []]);
        for (const p of g.parts || []) sets.push([p.types || [], p.minionTypes || []]);
      }
    }
    const after = others.flatMap((x) => (pick(x, true) || {}).added || []);
    // (not with what it adds itself: "no skill that consumes Freeze, but for one I am on" let Biting Frost on Snipe, where the game and
    // the calculator's createActiveSkill refuse it; 27 Dec 2026)
    return [[], after].some((extra) => sets.some(([ty, m]) => {
      const t = new Set([...ty, ...extra]);
      return ev(sup.allowed, m.length && !sup.noMinion ? new Set([...t, ...m]) : t) !== false && ev(sup.excluded, t) !== true;
    })) || (side && others.some((x) => ((N.granted || {})[x] || []).some((ty) => {      // (a skill another support in the row adds: granted() there)
      const t = new Set(ty);
      return ev(sup.allowed, t) !== false && ev(sup.excluded, t) !== true;
    })));
  }

  // Uhtred's three count the other supports on the skill (support_works.py COUNTED, where the why is)
  const COUNTED = { "Uhtred's Exodus": [0, 'no other support on the skill'], "Uhtred's Omen": [1, 'exactly one other support on the skill'], "Uhtred's Augury": [2, 'exactly two other supports on the skill'] };
  function countRight(s, skill, sups) {
    const rest = [...sups], k = rest.indexOf(s);
    if (k >= 0) rest.splice(k, 1);
    return rest.filter((x) => x && pick(x, true) && canGo(x, skill, [], false)).length === COUNTED[s][0];
  }
  // the one of them that would stop counting if s went in as well, or null
  const WIDER = ['Magnified Area I', 'Magnified Area II'], NARROW = 'Concentrated Area';
  const undoes = (s, sups) => (WIDER.includes(s) ? sups.find((x) => x === NARROW) : s === NARROW ? sups.find((x) => WIDER.includes(x)) : null);
  const MOVERS = /^(?:Leap Slam|Shield Charge|Pounce|Thunderous Leap|Whirling Blades|Rending Dash)/;      // (Cadence: "unusable for 10 seconds after being used 6 or more times within four seconds", so not on the skill you move with)
  const spoils = (s, skill, sups) => (s === 'Cadence' && MOVERS.test(skill) ? skill : undoes(s, sups)) || sups.find((x) => COUNTED[x] && x !== s && countRight(x, skill, sups) && !countRight(x, skill, [...sups, s])) || null;

  const alone = (s, skill, sups, st) => (canGo(s, skill, sups) ? worksHere(s, skill, sups, st) : [false, CANNOT]);
  // a support that does nothing for its skill can still be there for its colour (support_works.py counted(), where the why is)
  const COLOURS = { str: 'Red', dex: 'Green', int: 'Blue' };
  const colourOf = (x) => COLOURS[(pick(x, true) || {}).colour];
  // would one more support of s's colour cost a colour bonus (support_works.py upsets(), where the why is)
  function upsets(s, st, picked) {
    const lines = stageText(st).split(' \n ').filter((x) => /support gem/i.test(x)), c = colourOf(s);
    if (!lines.length || !c) return false;
    const n = { Red: 0, Green: 0, Blue: 0 };
    for (const g of st.gems || []) for (const x of g.supports || []) if (x && colourOf(x)) n[colourOf(x)]++;
    for (const x of picked || []) if (colourOf(x)) n[colourOf(x)]++;      // (what is picked for the stage so far)
    const most = Math.max(...Object.values(n)), top = Object.keys(n).filter((k) => n[k] === most);
    return lines.some((x) => (x.includes('most numerous') && top.length > 1 && top.includes(c)) || (x.includes('than any other') && top.length === 1 && c !== top[0] && n[c] + 1 >= most));
  }
  function counted(s, st) {
    const lines = stageText(st).split(' \n ').filter((x) => /support gem/i.test(x)), c = colourOf(s);
    if (!lines.length || !c) return false;
    const n = { Red: 0, Green: 0, Blue: 0 };
    let idle = 0;
    for (const g of st.gems || []) for (const x of g.supports || []) {
      const q = x ? colourOf(x) : null;
      if (!q) continue;
      n[q]++;
      if (q === c && !alone(x, g.skill, g.supports.filter(Boolean), st)[0]) idle++;
    }
    const left = n[c] - idle;
    for (const line of lines) {
      const x = line.replace(/\s+/g, ' ');
      if (x.includes('per Connected')) return true;
      let m = /at least (\d+) ([^.]*?)Support Gems/.exec(x);
      if (m && m[2].includes(c) && n[c] >= +m[1] && +m[1] > left) return true;
      m = /per (\d+) (Red|Green|Blue) Support Gems/.exec(x);
      if (m && m[2] === c && Math.floor(n[c] / +m[1]) > Math.floor(left / +m[1])) return true;
      if (x.includes('most numerous') && n[c] === Math.max(...Object.values(n)) && left < Math.max(...Object.keys(n).filter((k) => k !== c).map((k) => n[k]))) return true;
      const rest = Math.max(...Object.keys(n).filter((k) => k !== c).map((k) => n[k]));
      if (x.includes('than any other') && n[c] > rest && rest >= left) return true;
    }
    return false;
  }
  function works(s, skill, sups, st) {
    const r = alone(s, skill, sups, st);
    return !r[0] && counted(s, st) ? [true, ''] : r;
  }
  // it does nothing for its own skill (or cannot support it at all) and is socketed for its colour: the Build check says so, not that it is wrong
  const forColour = (s, skill, sups, st) => !alone(s, skill, sups, st)[0] && counted(s, st);
  function worksHere(s, skill, sups, st) {
    const ST = stageText(st);
    STAGE_SK = skillsText(st);
    if (types(skill).has('Meta') || gem(skill).kind === 'meta') {
      const inner = sups.filter((x) => { const k = gem(x).kind; return k !== undefined && k !== null && k !== 'support'; });
      const rest = sups.filter((x) => !inner.includes(x));
      if (inner.length) {
        if (COUNTED[s] && countRight(s, skill, rest)) return [true, ''];      // (the Meta gem's own level)
        const res = inner.map((x) => worksHere(s, x, rest, st));
        // (Pounce and Hand of Chayula Hit as well; Hollow Form is an Attack with a speed of its own)
        if ((types(skill).has('Hit') || (speed(s) && types(skill).has('Attack'))) && !res.some((r) => r[0])) return worksHere(s, skill, rest, st);
        return res.find((r) => r[0]) || res[0];
      }
    }
    const minion = minionType(skill) || skill.startsWith('Companion:');
    const uns = (N.unscaled || {})[skill];      // Herald of Ash: no hit of its own (support_works.py UNSCALED, where the why is)
    if (uns && uns[1].includes(s)) return [false, uns[0]];
    const label = N.labels[s];
    if (label && skill === 'Spectre: Powered Zealot') {      // (all its own Skills are Lightning: support_works.py LIGHTNING_ONLY)
      const el = /^(fire|cold|physical) damage on the skill/.exec(label);
      if (el && !sups.includes(`${el[1][0].toUpperCase()}${el[1].slice(1)} Attunement`)) return [false, label];
    }
    if (label && !(minion && !N.playerNeeds.has(s))) {
      const fn = NEED_FN[label];
      if (!fn) throw new Error(`support_works.js has no rule for "${label}" (${s}): add it beside the Python's`);
      if (!fn(s, skill, [...sups], st, ST)) return [false, label];
    }
    if (COUNTED[s] && !countRight(s, skill, sups)) return [false, COUNTED[s][1]];
    const b = blocked(s, sups);
    if (b) return [false, `${b[0]} on the same skill stops ${b[1]}, which it works on`];
    if (speed(s) && (hasAny(skill, ['Triggered', 'InbuiltTrigger']) || sups.some((x) => (gem(x).added || []).includes('Cooldown'))))
      return [false, 'the skill is used by its trigger or once per cooldown, so speed does next to nothing'];
    if (speed(s) && gameHas(skill, 'attack_speed_cannot_be_modified|spell_cast_time_cannot_be_modified')) return [false, "a skill whose attack or cast time can change (this one's cannot)"];
    if (speed(s) && canGo(s, skill, sups) && !canGo(s, skill, sups, false)) return [false, 'the skill is used by its trigger or once per cooldown, so speed does next to nothing'];
    return [true, ''];
  }

  // every support in a stage that does nothing there: [{skill, support, needs, look}] (look: a need no game text settles,
  // or one of our builds' picks settled by hand as doing its job: support_needs.json "settled_fine", by the build's slug)
  function failing(st, slug) {
    const fine = new Set(N.settled_fine || []);
    const out = [];
    for (const g of st.gems || []) for (const s of g.supports || []) {
      if (!s) continue;
      const [ok, needs] = works(s, g.skill, g.supports.filter(Boolean), st);
      if (!ok) { const settled = fine.has(`${slug}|${g.skill}|${s}`); out.push({ skill: g.skill, support: s, needs, look: settled || N.look_only.includes(s), settled }); }
    }
    return out;
  }

  const tset = (n) => { const g = gem(n), t = new Set(g.types || []); if (g.weapon) t.add(g.weapon); if (/Quarterstaff/.test(g.weapon || '')) t.add('Quarterstaff'); return t; };
  const tested = (alts, t) => alts.some((need) => need.every((x) => t.has(x)));
  function nodeNames(st) {
    // (the step's own list of notables leaves out those of a weapon set and those an item gives: 7,162 in 336 builds, 27 Dec 2026)
    const out = new Set([...(Array.isArray(st.notables) ? st.notables : []), ...(st.ascendancyOrder || [])]);
    for (const a of st.alloc || []) { const n = NODES.get(String(Array.isArray(a) ? a[0] : a)); if (n && (n.kind === 'notable' || n.kind === 'keystone' || n.asc || n.ascendancyName)) out.add(n.name); }
    return out;
  }
  // true: something in the stage empowers the skill; false: nothing does; null: an empowering skill the sources do not place
  function empowered(skill, row, st) {
    if (!BY.has(skill)) return null;
    const E = N.empower, t = tset(skill);
    if (t.has('SpecialAncestralBoost')) return true;
    if ((row.supports || []).some((s) => E.on_skill[s] && tested(E.on_skill[s], t))) return true;
    const names = new Set();
    for (const x of st.gems || []) { names.add(x.skill); for (const s of x.supports || []) names.add(s); }
    if (names.has('Overchannel')) return true;
    if ([...names].some((n) => E.skills[n] && tested(E.skills[n], t))) return true;
    const nodes = nodeNames(st);
    if ([...nodes].some((n) => E.passives[n] && tested(E.passives[n], t))) return true;
    if (nodes.has("Kaom's Blessing") && t.has('Spell') && t.has('Fire') && [...names].some((n) => (gem(n).types || []).includes('Warcry'))) return true;
    if ((st.gear || []).some((x) => E.uniques[x.name] && tested(E.uniques[x.name], t))) return true;
    if ([...names].some((n) => (gem(n).types || []).includes('EmpowersOtherSkill') && !E.skills[n])) return null;
    return false;
  }
  // a "does nothing" answer of works() as words after the support's name: three are whole sentences ("it needs the skill is used by its
  // trigger", 27 Dec 2026). Twin: support_works.py needs()
  const lacks = (s, need) => (s === 'Blinding Potency' ? "it only makes this skill's own Blind stronger, and this skill does not Blind"
    : / on the same skill stops |^the skill /.test(need) ? need : `it needs ${need}`);
  // how many copies of a skill a stage may hold, and what gives them: tools/dup_skills.py limit() (the wiki's Gem, Default
  // attack and Granted skill pages; the game's ItemInherentSkills table), data from support_needs.json "dup"
  const GRANT = /Grants Skill: (?:Level \d+ )?(.+)$/;
  function itemClass(g) {
    const D = N.dup;
    for (const n of [g.base, g.name]) {
      if (!n) continue;
      if (D.base_cls[n]) return [D.base_cls[n], n];
      const ub = D.u_base[n];
      if (ub && D.base_cls[ub]) return [D.base_cls[ub], ub];
    }
    return [null, null];
  }
  function grantsOf(g) {
    const D = N.dup, out = new Set(), [, base] = itemClass(g);
    for (const m of g.mods || []) {
      const x = GRANT.exec(m); if (x) out.add(x[1].trim());
      // "Trigger Engulf In Darkness on Hit with Chaos Skills" on both daggers: each dagger brings its own (31 Dec 2026)
      const t = /^Trigger (?:Level \d+ )?(.+?) (?:on|when|after|every)\b/i.exec(m), k = t && LOWER.get(t[1].trim().toLowerCase()); if (k) out.add(k);
    }
    const inh = (base && D.inherent[base]) || [];
    if (inh.length === 1) out.add(inh[0]);
    else if (base && !out.size) for (const k of inh) out.add(k);
    // a unique's own lines too, when its text here leaves them out (Earthbound's Spark, Dusk Vigil's Ember Fusillade: its base
    // has only the other one; a second Spark was called one too many, 27 Dec 2026). A weapon's own attack is counted by its set
    const u = N.uniques && N.uniques[g.name] ? JSON.parse(N.uniques[g.name]) : null, own = Object.values(D.default || {}).flat();
    for (const l of u ? [...(u.implicits || []), ...(u.mods || [])] : []) { const x = /^Grants Skill: (?:Level \S+ )?(.+)$/.exec(l); if (x && !own.includes(x[1].trim())) out.add(x[1].trim()); }
    return out;
  }
  // (a character's own gear says "Weapon 1", "Weapon 1 Swap", "Weapon 1 Set 3": 24 Dec 2026)
  const wset = (slot) => { const s = slot || ''; return /Weapon Set III|^weapon [12] set 3$/i.test(s) ? 3 : /Weapon Set II|^weapon [12] swap$/i.test(s) ? 2 : /Weapon Set I|^weapon [12]$/i.test(s) ? 1 : 0; };
  function copiesAllowed(n, st, asc) {
    const D = N.dup;
    if (!D) return [1, []];
    const why = [];
    if ((D.gem ? D.gem.includes(n) : (gem(n).tier || 0) > 0)) why.push('gem');
    const w = D.wiki[n] || { items: [], asc: [] };
    for (const g of st.gear || []) {
      if (grantsOf(g).has(n) || w.items.includes(g.name) || w.items.includes(g.base) || w.items.includes(D.u_base[g.name])) why.push(g.name);
    }
    const sets = new Map();
    for (const g of st.gear || []) { const k = wset(g.slot); if (k) { if (!sets.has(k)) sets.set(k, new Set()); sets.get(k).add(itemClass(g)[0]); } }
    for (const k of [...sets.keys()].sort()) if ([...sets.get(k)].some((c) => c && (D.default[c] || []).includes(n))) why.push(`weapon set ${k}`);
    if (asc && w.asc.includes(asc)) why.push('ascendancy');
    return [Math.max(1, why.length), why];
  }
  const family = (s) => new Set(gem(s).family || [s]);
  const isSkillGem = (n) => { const g = gem(n); return g.kind && g.kind !== 'support'; };
  // can the support go on the skill: its allowed and excluded skill types (gems.json, the game's tables), read as
  // audit_open_sockets.py fits() reads them (a list in reverse Polish order: AND, OR, NOT)
  function ev(lst, t) {
    if (!lst || !lst.length) return null;
    const st = [];
    for (const x of lst) {
      if (x === 'AND') { const b = st.pop(), a = st.pop(); st.push(!!(a && b)); }
      else if (x === 'OR') { const b = st.pop(), a = st.pop(); st.push(!!(a || b)); }
      else if (x === 'NOT') st.push(!st.pop());
      else st.push(t.has(x));
    }
    return st.some(Boolean);
  }
  function fits(sup, skill) {
    if (gem(sup).kind !== 'support' || !BY.get(skill)) return false;
    return canGo(sup, skill, []);
  }

  // the stage's room for more supports, from the calculator's Strength, Dexterity and Intelligence: each support takes 5
  // points of its colour's stat (audit_open_sockets.py, the wiki's Gem page); null where a stat is not known
  function roomFrom(st, attrs) {
    if (!attrs) return null;
    const used = { str: 0, dex: 0, int: 0 };
    for (const r of st.gems || []) for (const s of r.supports || []) { const g = BY.get(s); if (g && g.kind === 'support' && used[g.colour] != null) used[g.colour]++; }
    const k = { str: 'Str', dex: 'Dex', int: 'Int' }, out = {};
    // Adaptive Capability: every colour is held against the highest attribute (26 Dec 2026). Twin: support_works.py attributes()
    if (/Requirements of Gems can be satis\w+ by your highest Attribute/.test(stageText(st))) { const top = Math.max(attrs.Str || 0, attrs.Dex || 0, attrs.Int || 0); attrs = { Str: top, Dex: top, Int: top }; }
    for (const c in k) out[c] = attrs[k[c]] == null ? null : Math.floor(attrs[k[c]] / 5) - used[c];
    return out;
  }
  // what the free sockets of one row could take: [support], at most 'free' of them. room: { str, dex, int } supports of each
  // colour the stage's attributes still allow (5 points of the stat each), or null where not known
  function offersFor(row, st, free, room) {
    const sups = (row.supports || []).filter(Boolean);
    const fams = new Set(); for (const s of sups) for (const f of family(s)) fams.add(f);
    const left = room;   // the stage's budget, shared by its rows (taken from as picks are made)
    const out = [];
    for (const s of N.offers[plain(row.skill)] || []) {
      if (out.length >= free) break;
      if (sups.includes(s) || out.includes(s) || !fits(s, row.skill)) continue;
      if ([...family(s)].some((f) => fams.has(f))) continue;
      const c = gem(s).colour;
      if (left && left[c] != null && left[c] <= 0) continue;
      if (!works(s, row.skill, [...sups, ...out, s], st)[0] || !canGo(s, row.skill, [...sups, ...out], false) || fights(s, st) || crashes(s, row.skill) || spoils(s, row.skill, [...sups, ...out])) continue;
      if (!sups.includes(s) && upsets(s, st, left ? left.picked : out)) continue;
      out.push(s);
      if (left) (left.picked = left.picked || []).push(s);
      for (const f of family(s)) fams.add(f);
      if (left && left[c] != null) left[c]--;
    }
    return out;
  }

  // Rage and Valour fight (support_works.py fights): "While you have Valour, you may not gain Rage ... Any Valour gained while
  // you have Rage instead removes an equal amount of Rage". Never offered to an Honourbound build, and named where one has it.
  // Rage and Darkness share their room the same way: gaining one costs you the other.
  const fights = (s, st) => (!(N.rage_supports || []).includes(s) ? '' : has(N.valour, stageText(st)) ? 'Valour' : N.darkness && s !== 'Inner Rage' && has(N.darkness, stageText(st), skillsText(st)) ? 'Darkness' : '');

  // Ancestral Boost on a Squire: players report that it crashes the game (support_works.py SQUIRE_CRASH)
  const crashes = (s, skill) => skill === 'Summon Squire' && (N.squire_crash || []).includes(s);

  // every finding for one stage: [{ kind, skill, support?, say, to? }], kinds: idle, look, fight, rakiata, level, rank, limit, free.
  // opts: { slug (a build of ours: hand-settled picks and its filled sockets are known), room (see offersFor), endgame (the
  // stage the rank, level, Rakiata and free-socket rules look at: the make applies them to endgame stages only) }
  function advice(st, opts = {}) {
    const slug = opts.slug || '', ours = slug && (N.ours || []).includes(slug), endgame = opts.endgame !== false;
    const settled = new Set([...(N.settled_keys || []), ...(N.settled_fine || [])]);   // (fine: also a gem kept for its colour, colour_kept.json)
    const room = opts.room ? { ...opts.room } : null;
    const out = [];
    for (const x of failing(st, slug)) {
      if (x.settled) continue;
      out.push({ kind: x.look ? 'look' : 'idle', skill: x.skill, support: x.support, say: lacks(x.support, x.needs) });
    }
    const rows = (st.gems || []).filter((r) => r && r.skill);
    // (our own builds: a guide that runs on Rage says so in its notes)
    if (!ours) for (const r of rows) for (const s of (r.supports || []).filter(Boolean)) {
      // (with Darkness it is only never offered: known guides leave room for some Rage on purpose)
      if (crashes(s, r.skill)) out.push({ kind: 'fight', skill: r.skill, support: s, say: `players report that ${s} on the Squire crashes the game, still in patch 1.0.1: leave it out until a patch fixes it` });
      if (fights(s, st) === 'Valour') out.push({ kind: 'fight', skill: r.skill, support: s, say: 'Rage and Honourbound fight each other: you cannot gain Rage while you have Valour, and Valour you gain removes your Rage instead. Build around one of them' });
    }
    // the game's limits, over the whole stage
    const count = new Map();
    for (const r of rows) for (const s of (r.supports || []).filter(Boolean)) count.set(s, (count.get(s) || 0) + 1);
    const solus = (st.gear || []).some((x) => /Solus Ipse/.test(x.name || ''));
    for (const [s, n] of count) {
      if ((N.spirit || []).includes(s) && n > 1) out.push({ kind: 'limit', support: s, say: `${s} is in ${n} skills: it reserves Spirit, and the game allows one copy across all skills` });
      else if (gem(s).lineage && n > (solus ? 3 : 1)) out.push({ kind: 'limit', support: s, say: `${s} is in ${n} skills: it is a lineage support, and the game allows ${solus ? 'three copies with Solus Ipse' : 'one copy across all skills'}` });
    }
    const skills = new Map();
    for (const r of rows) if (!(N.dup && N.dup.repeatable || ['Tame Beast', 'Bind Spectre']).includes(r.skill) && !/^(Companion|Spectre):/.test(r.skill)) skills.set(r.skill, (skills.get(r.skill) || 0) + 1);
    for (const [k, n] of skills) {
      if (n < 2) continue;
      const [lim, why] = copiesAllowed(k, st, opts.ascendancy);
      if (n > lim) out.push({ kind: 'limit', skill: k, say: `${k} is listed ${n} times, and this build can have it ${lim === 1 ? 'once' : lim + ' times'} (${why.join(', ') || 'one gem'}): a skill gem counts once, and each item, weapon set or ascendancy that grants it gives one more` });
    }
    if (!endgame) return out;
    const twice = new Set([...rows.reduce((m, r) => m.set(r.skill, (m.get(r.skill) || 0) + 1), new Map())].filter(([, n]) => n > 1).map(([k]) => k));
    for (const r of rows) {
      const sups = (r.supports || []).filter(Boolean);
      const g0 = gem(r.skill), meta = !!(g0.meta || g0.kind === 'meta');
      // a meta gem (Hollow Form, Spell Totem): its supports work on the skills socketed in it, so Rakiata's Flow there needs
      // one of those empowered; the other rules leave meta gems and skills listed twice alone, as the make does
      if (meta && sups.includes("Rakiata's Flow")) {
        const inner = sups.filter((x) => isSkillGem(x));
        if (inner.length && inner.every((x) => empowered(x, r, st) === false))
          out.push({ kind: 'rakiata', skill: r.skill, support: "Rakiata's Flow", to: [], say: `since 1.0 it only works on Empowered skills, and nothing in this build empowers ${inner.join(' or ')}, the skill${inner.length > 1 ? 's' : ''} ${r.skill} uses` });
      }
      if (meta || twice.has(r.skill)) continue;
      for (const s of sups) {
        if (s === "Rakiata's Flow" && !settled.has(`${slug}|${r.skill}|${s}`) && empowered(r.skill, r, st) === false) {
          const to = offersFor({ ...r, supports: sups.filter((x) => x !== s) }, st, 1, room);
          out.push({ kind: 'rakiata', skill: r.skill, support: s, to, say: `since 1.0 it only works on Empowered skills, and nothing in this build empowers ${r.skill}` });
        }
        for (const rule of N.level_rules || []) {
          // as build_fixes.js applies these rules: the gem level the rule starts at, and a pick of no family the row holds
          if (!rule.skills.includes(r.skill) || !rule.from.includes(s) || (rule.unless || []).some((x) => sups.includes(x)) || (rule.minLevel && r.level && r.level < rule.minLevel)) continue;
          const others = new Set(sups.filter((y) => y !== s).flatMap((y) => [...family(y)]));
          const to = rule.to.filter((x) => !sups.includes(x) && ![...family(x)].some((f) => others.has(f)) && works(x, r.skill, [...sups.filter((y) => y !== s), x], st)[0] && canGo(x, r.skill, sups.filter((y) => y !== s), false));
          if (to.length) out.push({ kind: 'level', skill: r.skill, support: s, to, say: rule.why });
        }
        let up = N.up[s];
        if (up === 'Second Wind III' && /You have Chaos Inoculation|Maximum Life is 1\b/.test(stageText(st))) up = s === 'Second Wind I' ? 'Second Wind II' : null;      // (its life recovery is nothing at 1 life)
        if (up && !sups.includes(up) && !(r.added || []).includes(s) && !gem(up).soon && fits(up, r.skill) && !settled.has(`${slug}|${r.skill}|${s}`)) out.push({ kind: 'rank', skill: r.skill, support: s, to: [up], say: `${up} is better on every line` });
      }
      const g = gem(r.skill);
      if (ours || !isSkillGem(r.skill) || !(g.cats || []).length || g.meta || g.kind === 'meta' || sups.length >= 5) continue;
      const to = offersFor(r, st, 5 - sups.length, room);
      // offer: what to say, the best rank of each ("Magnified Area I" was offered, and once in, II was better; 26 Dec 2026). to: the plan's own names
      const best = (t) => { let x = t; for (let k = 0; k < 3 && N.up[x] && !gem(N.up[x]).soon && fits(N.up[x], r.skill) && !sups.includes(N.up[x]); k++) x = N.up[x]; return x; };
      if (to.length) out.push({ kind: 'free', skill: r.skill, to, offer: to.map(best), free: 5 - sups.length, say: `${5 - sups.length} free support socket${5 - sups.length > 1 ? 's' : ''} (a skill gem takes up to 5)` });
    }
    return out;
  }

  const api = { init, ready, forBuild, works, forColour, failing, advice, empowered, copiesAllowed, fits, roomFrom, lacks, spoils };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SupportWorks = api;
})(typeof window !== 'undefined' ? window : globalThis);

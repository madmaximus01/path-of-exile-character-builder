(function (root) {
  'use strict';
  let BASEL = {}, SKILLL = {}, RUNEL = {};
  let BY = null, SKILL = null, NODES = null, BYNAME = null, U = null, NEW = {}, GRANTED = {}, GAME = {}, BREAKERS = new Set(), ARMS = {};
  // renamed: old gem names and their new ones (tree_new_ids.json), for a build read before its names are brought up to date
  function init({ gems, tree, needs, renamed }) {
    NEW = renamed || {};
    BY = new Map(); SKILL = new Map(); for (const g of gems.gems) { if (!BY.has(g.name)) BY.set(g.name, g); if (g.kind !== 'support' && !SKILL.has(g.name)) SKILL.set(g.name, g); }
    NODES = new Map(); BYNAME = new Map();
    for (const n of tree.nodes) { NODES.set(n.id, n); if (!BYNAME.has(n.name)) BYNAME.set(n.name, n); }
    U = (needs && needs.uniques) || {};
    // what a skill does by its game stats alone, its text silent (support_needs.json: tools/support_works.py)
    BASEL = (needs && needs.base_lines) || {}; SKILLL = (needs && needs.skill_lines) || {}; RUNEL = (needs && needs.rune_lines) || {};
    ARMS = (needs && needs.weapons) || {};      // what a weapon is where its name does not say (Nebuloch: One Hand Mace)
    GRANTED = (needs && needs.granted) || {}; GAME = (needs && needs.game) || {}; BREAKERS = new Set((needs && needs.game_breakers) || []);
  }
  const ready = () => BY !== null;
  // a passive as this build's class sees it: 156 of them read differently per class or ascendancy ("Infused Spell Damage" is a Witch's
  // "10% increased Chaos Damage"), and were judged by the common text (25 Dec 2026: 22 wrongly called useless). forBuild(b) before the
  // first look at a build's stages
  let CLS = null, ASC = null;
  const forBuild = (b) => { CLS = (b || {}).class || null; ASC = (b || {}).ascId || null; };
  const seen = (n) => { const o = n && ((n.forClass || {})[CLS] || (n.forAsc || {})[ASC]); return o ? { ...n, name: o.name || n.name, stats: o.stats || n.stats } : n; };
  // a passive that gives a thing, as against one that only makes it better: "Gain 1 Rage on Melee Hit", "Every 3 seconds,
  // Consume a Corpse", "10% chance to Blind", "Grants Skill: ..."
  const GIVES = /^(Gain|Every|Grants|Trigger|Hits?|Attacks?|Projectile|Projectiles|Physical Spell|Critical Hits|Enemies (near|in|you)|Blind enemies|Allies|You |Your |Can |When|While|Warcries Explode|Collect|Break Armour|Thorns|Tempests|Recover|Chaos)|chance to (gain|daze|blind|poison|inflict|maim|knock|pin|impale|bleed|cause|ignite|shock|freeze|build|create)|instead of|also (inflict|cause|apply)/i;

  // a passive's own line that asks for a thing is not where the build gets it: "Recover 8% of maximum Life when you place a Banner" proved
  // its own Banner, and that of every Banner passive beside it (30 Dec 2026, three builds)
  const ASKS = /\bwhen (you place )?a Banner\b/i;
  const MORE = /^[+(]?\d[\d.()\u2013-]*% (increased|more|faster|reduced|less)\b|^(Herald|Minions?|Totem|Banner|Mark|Curse|Companion|Offering|Warcry|Aura)\b[^\n]*\d% (increased|more|faster)\b/i;

  const runeSlug = (n) => String(n).toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const slotKey = (s) => { const m = /^(?:(helm)|(body)|(glove)|(boot)|(mainHand|weapon 1)|(offHand|weapon 2))/i.exec(String(s || '')); return m ? 'hbgfmo'[m.slice(1).findIndex(Boolean)] : ''; };
  const pools = new WeakMap();
  function pool(st) {
    if (pools.has(st)) return pools.get(st);
    const types = new Set(), sk = [], gear = [], lines = [], tree = [], names = [], wcls = new Set();
    let unknown = false, swords = 0;
    const add = (n, sup) => {
      const g = (!sup && SKILL.get(n)) || BY.get(n) || BY.get(NEW[n]) || (/^companion:/i.test(n) ? BY.get('Tame Beast') : /^spectre:/i.test(n) ? BY.get('Bind Spectre') : null);
      names.push(n);
      if (!g) { unknown = true; return; }
      if (g.name === 'Blinding Potency') return;   // only makes a Blind stronger, gives none since 1.0
      const by = (GAME[g.name] || {}).chance || [];
      if (by.includes('bleed')) sk.push('inflicts Bleeding'); if (by.includes('poison')) sk.push('inflicts Poison'); if (BREAKERS.has(g.name)) sk.push('Breaks Armour');
      sk.push(n, g.desc || '', g.text || '', (g.stats || []).join(' '), JSON.stringify(g.hover || ''), (g.cats || []).join(' '), typeof g.tags === 'string' ? g.tags : (g.tags || []).join(' '), ...(SKILLL[g.name] || []));
      if (!sup || g.kind !== 'support') { for (const t of [...(g.types || []), ...(g.minionTypes || []), ...(Array.isArray(g.tags) ? g.tags : [])]) types.add(t); if (g.weapon) wcls.add(String(g.weapon)); }
    };
    for (const x of st.gems || []) { add(x.skill); for (const s of x.supports || []) if (s) add(s, true); }
    for (const g of [...(st.gear || []), ...(st.jewels || [])]) {
      const mods = ((g.lines || []).length ? g.lines : g.mods || []).filter((m) => typeof m === 'string');      // (a guide's jewel has its text in lines, ids in mods)
      lines.push(...mods);
      // "9% increased Poison Duration", "12% increased Damage with Maces": makes a thing better, gives none (as on the tree)
      gear.push(g.name || '', g.base || '', ...mods.filter((m) => !MORE.test(m) || GIVES.test(m)));
      // what the weapon's kind and the runes in it give, which a guide's item does not list (25 Dec 2026)
      if (!U[(g.name || '').replace(' (unique)', '')]) gear.push(...(BASEL[g.base] || BASEL[g.name] || []));
      for (const r of (g.runes || []).length ? g.runes : [...String(g.pob || '').matchAll(/^Rune: (.+)$/gm)].map((m) => m[1])) gear.push(...((RUNEL[runeSlug(r)] || {})[slotKey(g.slot)] || []).filter((m) => !MORE.test(m) || GIVES.test(m)));
      for (const w of [ARMS[(g.name || '').replace(' (unique)', '')], ARMS[g.base], /hand|weapon/i.test(g.slot || '') && g.class && g.class.replace(/-/g, ' ').replace(/^warstaff$/, 'quarterstaff')]) if (w) wcls.add(w);
      if (/hand|weapon/i.test(g.slot || '') && [ARMS[g.name], ARMS[g.base], g.class, g.base, g.name].some((x) => /one.?hand.?sword|1h.?sword/i.test(x || ''))) swords++;
      const u = U[(g.name || '').replace(' (unique)', '')]; if (u) gear.push(typeof u === 'string' ? u : JSON.stringify(u));
      for (const m of g.mods || []) { const h = /Grants Skill: (?:Level \S+ )?(.+)$/.exec(m); if (h) add(h[1].trim()); }
    }
    const own = [];
    const put = (n) => { for (const s of n.stats || []) { own.push(s); if ((n.asc || n.kind === 'keystone' || GIVES.test(s)) && !ASKS.test(s)) tree.push(s); const h = /^Grants Skill: (.+)$/.exec(s); if (h) add(h[1].trim()); } };
    for (const a of st.alloc || []) {
      const n = seen(NODES.get(+(Array.isArray(a) ? a[0] : a))), c = n && n.variants && n.variants.find((v) => v.id === (st.choices || {})[n.id]);
      if (n) put(c ? { ...n, stats: [...(n.stats || []), ...(c.stats || [])] } : n);
    }
    for (const nm of [...(st.grantedNames || []), ...[st.anoint || []].flat()]) { const n = BYNAME.get(nm); if (n) put(n); }
    const p = { types, wcls, unknown, swords, names, sk: sk.join(' \n '), gear: gear.join(' \n '), lines: lines.join(' \n '), tree: tree.join(' \n '), own: own.join(' \n ') };
    p.all = p.sk + ' \n ' + p.gear + ' \n ' + p.tree;
    pools.set(st, p);
    return p;
  }
  const T = (...t) => (p) => t.some((x) => p.types.has(x));
  const M = (rx) => (p) => rx.test(p.all);
  const any = (...f) => (p) => f.some((x) => x(p));
  const attack = T('Attack');
  const worn = (rx) => (p) => rx.test(p.gear);
  const W = (rx) => (p) => !p.gear.trim() || rx.test(p.gear) || [...p.wcls].some((w) => rx.test(w));
  // ("Energy Shield" on any item passed for a Shield: Fortified Aegis with a staff and a crossbow, 28 Dec 2026)
  const SHIELD = W(/(?<!energy |equipped |a )shield|targe|buckler|tower/i);
  // [what the line is about, what the build needs for it, in words, has the build got it, only with the calculator's zero]
  // (support_works.py BREAKS: only a line that breaks armour)
  const BREAKS = new RegExp("(?<!cannot )(?<!cannot themselves )(?<!from )(?<!Fully )\\bBreak(s|ing)? (\\(?\\d[\\d.–-]*\\)? |\\d+% of (the \\w+ target's )?|their |target |enemy |its |the )?Armour\\b(?! to below| Duration)|Fully Break Armour when inflicting", 'i');
  const RULES = [
    [/ambush|stealth|(?<!allocates )high alert/i, 'Stealth', M(/stealth/i)],
    [/\bdaz(e|ed|ing)\b/i, 'something that Dazes', M(/\bdaz(e|ed|es|ing)\b/i)],
    [/defiler/i, 'Bone Spells or other physical spells', (p) => /defiler|bone/i.test(p.sk + p.gear) || /consumed a corpse recently/i.test(p.own) || (p.types.has('Spell') && p.types.has('Physical'))],
    [/consumed a corpse|destroy corpses/i, 'something that consumes corpses', M(/consum\w*[^.\n]*corpse|corpse[^.\n]*consum/i)],
    [/shapeshift/i, 'a Shapeshift skill', any(T('Shapeshift'), M(/shapeshift/i))],
    [/\bshades?\b/i, 'Shades', M(/\bshades?\b/i)],
    [/\btotems?\b/i, 'a Totem', any(T('SummonsTotem', 'Totem', 'UsedByTotem'), M(/totem/i))],
    [/\bballista/i, 'a Ballista', M(/ballista/i)],
    [/\btraps?\b/i, 'a Trap', any(T('Trap', 'Trapped'), M(/\btraps?\b/i))],
    [/\bhazards?\b/i, 'a Hazard', any(T('Hazard'), M(/hazard/i))],
    [/\bgrenades?\b/i, 'a Grenade', any(T('Grenade'), M(/grenade/i))],
    [/\bminions?\b/i, 'Minions', any(T('Minion', 'CreatesMinion', 'Companion', 'Persistent Minion'), M(/\bminions?\b|companion|spectre|summon/i))],
    [/\bcompanions?\b/i, 'a Companion', any(T('Companion', 'CreatesCompanion'), M(/companion/i))],
    [/\bofferings?\b/i, 'an Offering', any(T('Offering'), M(/offering/i))],
    [/warcr(y|ies)/i, 'a Warcry', any(T('Warcry'), M(/warcr(y|ies)/i))],
    [/empowered attack/i, 'something that Empowers attacks', M(/empower|(?<!cannot be )(ancestrally|vampirically|runically|holyflame|lunaris) boosted/i)],
    [/\bheralds?\b/i, 'a Herald', any(T('Herald'), M(/herald/i))],
    [/\bbanners?\b/i, 'a Banner', any(T('Banner'), M(/banner/i))],
    [/\binvocation/i, 'an Invocation', any(T('Invocation'), M(/invocation/i))],
    [/\bcurses?\b|\bcursed\b|\bhex(es)?\b/i, 'a Curse', any(T('AppliesCurse', 'Curse', 'Hex', 'Mark'), M(/curse|\bhex|\bmark\b/i)), /on you|affecting you|immune|cannot be cursed/i],
    [/\bmark(s|ed)?\b/i, 'a Mark', any(T('Mark'), M(/\bmark(s|ed)?\b/i))],
    [/\bremnants?\b/i, 'something that makes Remnants', M(/remnant|infusion/i)],
    [/\binfusions?\b/i, 'something that uses Elemental Infusions', M(/infusion/i)],
    [/\barchon\b/i, 'an Archon buff', M(/archon/i)],
    [/\borb skills?\b/i, 'an Orb skill', any(T('Orb', 'SkillOrb'), (p) => p.names.some((n) => /\borb\b|ball lightning/i.test(n)))],
    [/\bfissures?\b/i, 'a skill that makes Fissures', M(/fissure/i)],
    [/\bplants?\b/i, 'a Plant skill', any(T('Plant'), M(/\bplants?\b|vine/i))],
    [/\bbone spells?\b/i, 'a Bone Spell', M(/\bbone/i)],
    [/ice crystals?/i, 'something that makes Ice Crystals', M(/ice[- ]crystal/i)],
    [/\bfragments?\b/i, 'a Fragment skill', M(/fragment/i)],
    [/\baftershocks?\b|\bslam(s)?\b/i, 'a Slam', any(T('Slam', 'Slammable'), M(/\bslams?\b/i))],
    [/\bstrikes?\b(?! range)/i, 'a Strike skill', any(T('MeleeSingleTarget', 'Strike'), M(/\bstrikes?\b/i)), /culling strike/i],
    [/\brage\b/i, 'something that gives Rage', any(T('GeneratesRage'), (p) => /\brage\b/i.test(p.sk + p.gear) || /gain[^\n]*\brage\b/i.test(p.tree))],
    [/power charges?/i, 'something that gives Power Charges', (p) => /power charge|gains? [^.\n]*\bcharges?\b/i.test(p.sk + p.gear) || /gain[^\n]*power charge/i.test(p.tree)],
    [/frenzy charges?/i, 'something that gives Frenzy Charges', (p) => /frenzy charge|gains? [^.\n]*\bcharges?\b/i.test(p.sk + p.gear) || /gain[^\n]*frenzy charge/i.test(p.tree)],
    [/endurance charges?/i, 'something that gives Endurance Charges', (p) => /endurance charge|gains? [^.\n]*\bcharges?\b/i.test(p.sk + p.gear) || /gain[^\n]*endurance charge/i.test(p.tree)],
    [/\bimpales?\b|\bimpaled\b/i, 'something that Impales', any(M(/impal/i))],
    [/\bpin(ned|s)?\b/i, 'something that Pins', M(/\bpin(s|ned|ning)?\b/i)],
    [/\bblind(ed)?\b/i, 'something that Blinds', M(/\bblind/i), /cannot be blinded/i],
    [/\bexposure\b/i, 'something that inflicts Exposure', M(/exposure/i), /immune to/i],
    [/broken armour|armour break|break [^\n]*armour|break \d+% increased armour/i, 'something that Breaks Armour', M(BREAKS), /taken|you can break|(break|breaks) armour equal|Bonded/i],
    [/\bbleed(ing)?\b/i, 'something that inflicts Bleeding', M(/bleed|corrupted blood/i), /immune|on you|affected by|you are bleeding|reduced (duration of )?bleeding/i],
    [/\bpoison(ed|s|ing)?\b/i, 'something that Poisons', M(/poison/i), /immune|on you|reduced (duration of )?poison/i],
    [/electrocut/i, 'something that Electrocutes', M(/electrocut/i)],
    // Parry comes with a Buckler, a Targe, a Parrying Dagger, two of the longswords, or a one-handed sword in each hand (the wiki's Parry page)
    [/\bparr(y|ied)\b/i, 'Parry', any(M(/\bparr(y|ied)\b|buckler|targe\b|parrying dagger|(flourished|balanced) longsword/i), (p) => ['buckler', 'targe'].some((x) => [...p.wcls].some((w) => w.toLowerCase() === x)) || p.swords > 1)],
    [/from equipped focus/i, 'a Focus', W(/focus/i)],
    [/from equipped shield/i, 'a Shield', SHIELD],
    [/channell?ing/i, 'a Channelling skill', any(T('Channel', 'Channelling'), M(/channel/i))],
    [/triggered spells?|triggered a skill|trigger skills/i, 'a triggered skill', any(T('Triggered', 'Meta', 'Triggers', 'InbuiltTrigger', 'GeneratesEnergy'), M(/trigger/i))],
    [/\bmeta (skills?|gems?)|\benergy\b(?! shield)/i, 'a Meta gem', any(T('Meta', 'GeneratesEnergy'), M(/\bmeta\b|\benergy\b(?! shield)/i))],
    [/\bthorns\b/i, 'Thorns', (p) => /thorns/i.test(p.sk + p.gear) || /gain[^\n]*thorns/i.test(p.tree)],
    // weapons and what is worn
    [/with quarterstaves|quarterstaff skills/i, 'a Quarterstaff', W(/quarterstaff|staff|hollow palm/i)],
    [/with (swords|one handed swords|two handed swords)/i, 'a Sword', W(/sword/i)],
    [/with spears|spear skills/i, 'a Spear', W(/spear/i)],
    [/with bows|bow (skills|attacks)|\barrows?\b/i, 'a Bow', any(T('Bow'), W(/\bbow\b|quiver/i))],
    // ("Bolts fired by Crossbow Attacks have 30% chance to not" / "expend Ammunition if you've Reloaded Recently": one sentence in two lines)
    [/with crossbows|crossbow (skills|attacks|reload)|expend ammunition|ammunition fired|reloaded recently/i, 'a Crossbow', W(/crossbow/i)],
    [/with maces|mace (skills|attacks)/i, 'a Mace', W(/mace|hammer|maul/i)],
    [/with axes|axe (skills|hit)/i, 'an Axe', W(/\baxe|cleaver/i)],
    [/with flails/i, 'a Flail', W(/flail/i)],
    [/with daggers|dagger skills/i, 'a Dagger', W(/dagger/i)],
    // "+1 to Level of all Cold Skills": the skill itself has to be one, not a hit that only gains some of it (28 Dec 2026: Endless Blizzard in
    // three builds with no Cold Skill). A skill a support of the row triggers is one too
    ...['Fire', 'Cold', 'Lightning', 'Chaos', 'Physical'].map((el) => [new RegExp(`to Level of all ${el} (\\w+ )?Skills`, 'i'), `a ${el} Skill`, (p) => p.unknown || p.types.has(el) || p.names.some((n) => (GRANTED[n] || []).some((t) => t.includes(el)))]),
    // damage of one type: only with the calculator's zero as well (a skill's own type is not always in its text)
    ...['Physical', 'Fire', 'Cold', 'Lightning', 'Chaos'].map((el) => [new RegExp(`increased ${el} Damage$|Penetrates \\d+% ${el} Resistance|increased ${el} Exposure`, 'i'), `${el.toLowerCase()} damage`,
      (p) => p.types.has(el) || (el === 'Physical' && p.types.has('Attack')) || new RegExp(`${el} damage|as extra ${el}|to ${el}|${el} infusion|extra damage of a random element|extra damage of all elements`, 'i').test(p.all), null, true]),
    [/increased elemental damage$/i, 'elemental damage', (p) => ['Fire', 'Cold', 'Lightning'].some((x) => p.types.has(x)) || /(fire|cold|lightning|elemental) damage|as extra (fire|cold|lightning)|infusion|random element/i.test(p.all), null, true],
    [/increased spell damage\b|critical spell damage|hit chance for spells|cast speed|spell skills have/i, 'a spell', any(T('Spell'), M(/\bspells?\b/i)), /^(minions|companions|allies|totems)\b/i, true],
    [/increased (melee|attack) (damage|speed)|attack area damage|with attack|for attacks/i, 'an attack', any(attack, M(/\battacks?\b/i)), /^(minions|companions|allies|totems)\b/i, true],
    [/projectile (damage|speed)|additional projectile/i, 'a projectile skill', any(T('Projectile', 'ProjectileSpeed', 'ProjectilesFromUser'), M(/projectile/i)), null, true],
    [/critical damage bonus/i, 'a critical damage bonus that can change', (p) => !/your critical damage bonus is \d+%|(?<!against )you have no critical damage bonus|never deal critical hits/i.test(p.all), null, true],
  ];

  // what one line needs that the build has not got ('' = it works, or no rule says)
  function lineNeeds(line, p, zero) {
    for (const [rx, words, has, not, calc] of RULES) {
      if (!rx.test(line) || (not && not.test(line)) || (calc && !zero)) continue;
      if (!has(p)) return words;
    }
    return '';
  }
  const KINDS = new Set(['small', 'notable']);
  // worse than nothing: with 1 life (Chaos Inoculation), any damage that gets past the energy shield kills (26 Dec 2026: a redrawn tree
  // took Heavy Buffer in such a build, 15,380 effective hit points became 76). Mind Over Matter takes that damage from mana
  const PAST = /damage taken bypasses energy shield/i, has = (st, id) => (st.granted || []).includes(id) || (st.alloc || []).some((a) => +(Array.isArray(a) ? a[0] : a) === id);
  const oneLife = (st) => has(st, 56349) && !has(st, 45918);
  // a passive with no use of its own still counts for a Time-Lost jewel that reaches it: "Notable Passive Skills in Radius also grant 9% increased
  // Critical Damage Bonus" (29 Dec 2026: two such notables were called useless). Sizes: tree.json jewelRadii
  const REACH = { Small: 840, Medium: 966, Large: 1092, 'Very Large': 1260 };
  function feeds(st, id) {
    const n = NODES.get(+id); if (!n) return null;
    for (const j of st.jewels || []) {
      const s = NODES.get(+j.node), t = [...(j.lines || []), ...(j.mods || [])].filter((x) => typeof x === 'string').join('\n');
      if (!s || !(n.kind === 'notable' ? /^Notable Passive Skills in Radius also grant/im : /^Small Passive Skills in Radius also grant/im).test(t)) continue;
      if (Math.hypot(n.x - s.x, n.y - s.y) <= REACH[(/Upgrades Radius to (Very Large|Large|Medium)/i.exec(t) || [0, 'Small'])[1]]) return j.name || j.base || 'Time-Lost jewel';
    }
    return null;
  }
  // the stage's passives that do nothing: [{id, name, kind, needs, fed}] ; zero: a Set of the ids the calculator gives nothing
  function dead(st, zero = null, ids = null) {
    const p = pool(st), out = [];
    if (!(st.gems || []).length) return out;
    for (const a of ids || st.alloc || []) {
      const id = +(Array.isArray(a) ? a[0] : a), n = seen(NODES.get(id));
      if (!n || n.asc || n.free || !KINDS.has(n.kind) || !(n.stats || []).length || (st.granted || []).includes(id)) continue;
      const why = n.stats.map((s) => lineNeeds(s, p, zero ? zero.has(id) : false));
      if (why.every(Boolean)) out.push({ id, name: n.name, kind: n.kind, needs: [...new Set(why)].join(' and '), fed: feeds(st, id) });
      else if (n.stats.some((s) => PAST.test(s)) && oneLife(st)) out.push({ id, name: n.name, kind: n.kind, needs: 'more than 1 life: with Chaos Inoculation the damage that gets past your energy shield kills you' });
    }
    return out;
  }
  // ---- skill gems: what a buff, mark, curse or warcry works on, from its own text in the game. A skill that only acts on
  // something the build never does is named: a Herald of Thunder ("killing Shocked enemies with a non-Herald Attack Hit")
  // on a build with no attack. One the rest of the build pays for (a passive or item naming Heralds) is not.
  const skillsOf = (st) => (st.gems || []).map((g) => g.skill);
  // a Remnant does something by being picked up, whatever it gives: Khatal's Rejuvenation on the skill that makes it, Explosive
  // Transmutation, or a line about collecting them (25 Dec 2026: Remnants of Kalguur was called useless in a guide that has it for that)
  const remnantsUsed = (st, p) => (st.gems || []).some((g) => g.skill === 'Explosive Transmutation' || (g.skill === 'Remnants of Kalguur' && (g.supports || []).includes("Khatal's Rejuvenation")))
    || /collect(ing|ed)?\b[^.\n]{0,30}Remnant/i.test(`${p.tree} ${p.gear}`);
  const ty = (n) => new Set(((BY.get(n) || BY.get(NEW[n]) || {}).types || []));
  const isAttack = (st) => (p) => [...skillsOf(st), ...(st.gems || []).flatMap((g) => g.supports || [])].some((n) => { const t = ty(n); return n === 'Shadow Illusion' || t.has('Attack') && !t.has('Herald') && !t.has('Buff'); }) || p.unknown;      // (Shadow Illusion's explosion is an Attack; 31 Dec 2026)
  const hits = (...els) => (p) => els.some((e) => p.types.has(e) || new RegExp(`${e} damage|as extra ${e}|to ${e}\\b|${e} infusion`, 'i').test(p.sk + p.gear + p.tree)) || /random element|all elements|elemental damage/i.test(p.sk + p.gear) || (els.includes('Physical') && p.types.has('Attack'));
  // Pale Sovereign's Demand: which Affinities it holds is in no list a guide gives, only in its words; the Berserking one gives Rage (31 Dec 2026)
  const berserkJewel = (st) => (st.jewels || []).some((x) => /pale-sovereign/.test(x.jewel || '')) && /Berserking Affinity/i.test(st.note || st.notes || '');
  const pays = (rx) => (p) => rx.test(p.gear + p.lines + p.own);
  const SKILLS = [
    [/^Herald of (Ice|Ash|Thunder|Chayula)$/, 'an attack of your own (it only goes off on non-Herald Attack hits)', (st) => any(isAttack(st), pays(/herald/i))],
    [/^Herald of Blood$/, 'something that inflicts Bleeding', () => any(M2(/bleed|blood loss/i, 'Herald of Blood'), pays(/herald/i))],
    [/^Herald of Plague$/, 'something that Poisons', () => any(M2(/poison/i, 'Herald of Plague'), pays(/herald/i))],
    [/^Plague Bearer$/, 'something that Poisons', () => M2(/poison/i, 'Plague Bearer')],
    [/^(War|Dread|Defiance) Banner$/, 'an attack (Attacking builds its Glory)', (st) => any(isAttack(st), pays(/banner|glory/i))],
    [/^Charge Regulation$/, 'something that gives Charges', () => givesCharge],
    [/^(Berserk|Blood Rage)$/, 'something that gives Rage', (st, me) => any(M2(/\brage\b/i, me), () => berserkJewel(st))],
    [/^Eternal Rage$/, 'an attack (Rage raises Attack damage)', (st) => any(isAttack(st), M2(/\brage\b/i, 'Eternal Rage'))],
    [/^Scavenged Plating$/, 'something that Breaks Armour', () => M2(BREAKS, 'Scavenged Plating')],
    [/^Jagged Edge$/, 'something that Impales', () => M2(/impal/i, 'Jagged Edge')],
    [/^Archmage$/, 'a spell', () => T('Spell')],
    [/^(Elemental Weakness)$/, 'elemental damage', () => any(hits('Fire', 'Cold', 'Lightning'), T('CreatesMinion'), pays(/curse/i))],
    [/^Despair$/, 'chaos damage', () => any(hits('Chaos'), T('CreatesMinion'), pays(/curse|poison/i), M2(/poison/i, 'Despair'))],
    // 1.0: Withered raises damage over time only (the calculator's CalcPerform.lua, ConfigOptions.lua), hits only with a line for it
    [/^Withering Presence$/, 'damage over time (all Withered raises in 1.0)', () => any(T('DamageOverTime'), pays(/wither/i), M2(/poison|bleed|ignit|burn|damage over time|damage per second|withered/i, 'Withering Presence'))],
    [/^(Elemental Conflux|Trinity)$/, 'elemental damage', () => hits('Fire', 'Cold', 'Lightning')],
    [/^Freezing Mark$/, 'cold damage', () => any(hits('Cold'), pays(/\bmark/i))],
    [/^Voltaic Mark$/, 'lightning damage', () => any(hits('Lightning'), pays(/\bmark/i))],
    [/^Siphon Elements$/, 'something that Freezes, Shocks or Ignites', () => hits('Fire', 'Cold', 'Lightning')],
    [/^(Mana Remnants)$/, 'something that inflicts Elemental Ailments', () => hits('Fire', 'Cold', 'Lightning')],
    [/^(Barrage|Ice-Tipped Arrows|Primal Bounty)$/, 'a projectile attack', (st) => (p) => skillsOf(st).some((n) => { const t = ty(n); return t.has('Projectile') || t.has('RangedAttack') || t.has('Barrageable'); }) || p.unknown],
    [/^(Charged Staff|Mantra of Destruction)$/, 'an attack', isAttack],
    [/^(Pinnacle of Power)$/, 'something that gives Power Charges', () => M2(/power charge|gains? [^.\n]*\bcharges?\b/i, 'Pinnacle of Power')],
    [/^(Echoing Strikes)$/, 'something that gives Frenzy Charges', () => M2(/frenzy charge|gains? [^.\n]*\bcharges?\b/i, 'Echoing Strikes')],
    [/^Explosive Transmutation$/, 'something that makes Remnants', () => M2(/remnant|infusion/i, 'Explosive Transmutation')],
    [/^Magma Barrier$/, 'a Shield', () => SHIELD],
    // both only work on Runic Ward you have; "increased" alone raises nothing, and Overflow stops at 1.5 times a maximum of 0
    [/^(Hollow Shell|Remnants of Kalguur)$/, 'Runic Ward', (st, me) => (p) => p.unknown || (me !== 'Hollow Shell' && remnantsUsed(st, p)) || (st.gear || []).some((g) => +(g.stats || {}).Ward > 0) || /(\+\(?\d[^"\n]*to maximum|as Extra maximum|Gain [^"\n]*maximum) Runic Ward|Rune(forged|mastered)|Veridical Chain|Warding Quarterstaff|Runefather|Hollow Mask/i.test([p.gear, p.tree, p.lines].join('\n'))],
    [/^Shard Scavenger$/, 'a Crossbow', () => W(/crossbow/i)],
  ];
  // the build's text without the skill's own
  const M2 = (rx, me) => (p) => { const g = BY.get(me) || {}; let t = p.sk; for (const x of [g.desc, g.text, JSON.stringify(g.hover || ''), (g.stats || []).join(' ')]) if (x && x.length > 3) t = t.split(x).join(' '); return rx.test(t.split(me).join(' ')) || rx.test(p.gear) || rx.test(p.tree); };
  // Charges: any word of them counts but a skill's own way to spend them, and "gain a Charge when you kill" (a flask's or charm's
  // own). 25 Dec 2026: a stricter rule, only lines that give one, named 46 steps and was wrong in half: Bear form gives one for
  // every 15 Rage you spend (terms.json "Bear Form"), and guides get them by gloves that give them to allies, or the anointment
  // Thaumaturgic Generator (its Thaumaturgical Dynamism gives a random one)
  // A Raven-Touched Shard lets a helmet take an anointment too, which guides' gear lists leave out: it is mostly Thaumaturgic
  // Generator, so with the shard nothing is said (25 Dec 2026: Charge Regulation was taken out of five builds that had it)
  const givesCharge = (p) => /raven-touched/i.test(p.gear) || /shapeshift into a bear/i.test(p.sk) || /Thaumaturgical Dynamism/.test(p.own) || [p.sk, p.gear, p.tree].some((t) => String(t || '').split(/[.\n"|]+|\\n/).some((l) =>
    /\b(power|frenzy|endurance|random) charge/i.test(l) && !/^\s*(consumes?|consuming|this skill's cooldown can be bypassed|supports skills that consume|if you would gain)\b|no charge requirement/i.test(l)));
  // the stage's skills that do nothing there: [{skill, needs}]
  function idleSkills(st) {
    const p = pool(st), out = [];
    for (const n of new Set(skillsOf(st))) for (const [rx, needs, has] of SKILLS) if (rx.test(n) && !has(st, n)(p)) { out.push({ skill: n, needs }); break; }
    return out;
  }
  const api = { init, forBuild, seen, idleSkills, forget: (st) => pools.delete(st), ready, dead, nodes: () => NODES, pool, lineNeeds, RULES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PassiveWorks = api;
})(typeof window !== 'undefined' ? window : globalThis);

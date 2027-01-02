// Item pop-ups: point at a piece of gear in a build's Details and see the item the way the game shows it: its name
// in its rarity's colour, its base, the base's armour / evasion / energy shield or weapon damage, what it needs, its
// implicit and its modifiers. Bases and uniques come from data/items.json (tools/build_item_data.py: the engine's own
// game data and our unique list). Modifiers are the guide's own; a unique the guide lists without them shows the
// unique's modifiers with their ranges.

import { fromEng, isEng } from './item_text.js';
import { loadArt, pic } from './item_art.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function initItems(ctx) {
  const { S } = ctx;
  let D = null, loading = null;
  const load = () => loading || (loading = fetch('data/items.json').then((r) => (r.ok ? r.json() : null)).then((j) => (D = j)).catch(() => null));
  const tip = document.createElement('div');
  tip.id = 'itemTip';
  document.body.appendChild(tip);

  const SLOT = { mainhand: 'Main hand', offhand: 'Off hand', body: 'Body armour', leftring: 'Ring', rightring: 'Ring', extraring: 'Ring', arm1: 'Arm 1', arm2: 'Arm 2', leg1: 'Leg 1', leg2: 'Leg 2', charm4: 'Charm 4', charm5: 'Charm 5', charm6: 'Charm 6',
    'coin 1': 'First coin', 'coin 2': 'Second coin', 'rune 1': 'Rune on the body: helmet socket', 'rune 2': 'Rune on the body: body armour socket', 'rune 3': 'Rune on the body: body armour socket',
    'rune 4': 'Rune on the body: gloves socket', 'rune 5': 'Rune on the body: boots socket' };
  const fmt = (n) => (Math.round(n * 100) / 100).toLocaleString('en');

  // the base inside an item's name: a magic item is "Prefix Base of the Suffix" ("Bubbling Ultimate Life Flask of the
  // Wide"), and "Runemastered", "Runeforged" or "Superior" can come in front; the longest base name found in it wins
  let baseKeys = null;
  function findBase(name) {
    if (!D || !name) return '';
    if (D.bases[name]) return name;
    const n = name.replace(/^(Runemastered|Runeforged|Superior)\s+/i, '');
    if (D.bases[n]) return n;
    baseKeys = baseKeys || Object.keys(D.bases).sort((a, b) => b.length - a.length);
    // a guide that names a sceptre by the aura it grants ("Purity of Fire" = "Shrine Sceptre (Purity of Fire)")
    const byGrant = baseKeys.find((k) => k.endsWith(`(${n})`));
    if (byGrant) return byGrant;
    const inside = baseKeys.find((k) => n.includes(k));
    if (inside) return inside;
    // a misspelt base ("Gladiatoral Helm" for "Gladiatorial Helm"): the closest name with the same last word, 2 letters off at most
    const last = n.split(' ').pop();
    let best = '', bestD = 3;
    for (const k of baseKeys) {
      if (k.split(' ').pop() !== last) continue;
      const d = editDistance(k.toLowerCase(), n.toLowerCase());
      if (d < bestD) { best = k; bestD = d; }
    }
    return best;
  }
  function editDistance(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 99;
    const row = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      let prev = row[0]; row[0] = i;
      for (let j = 1; j <= b.length; j++) { const t = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; }
    }
    return row[b.length];
  }
  // what a guide's gear piece is: its unique's name and data, its base, its rarity (also used by the Details gear list)
  function look(g) {
    const uname = g.unique ? String(g.name || '').replace(/\s*\((?!.*unique the planner).*\)\s*$/, '') : '';
    const u = g.unique && D ? D.uniques[uname] || D.uniques[g.name] : null;
    const baseName = g.unique ? (g.base || (u && u.base) || '') : (findBase(g.base) || findBase(g.name) || g.base || g.name || '');
    const base = D && D.bases[baseName];
    // magic: the base sits inside a longer name ("Bubbling Ultimate Life Flask of the Wide"); a misspelt base is not magic
    const magic = !g.unique && base && g.name && g.name !== baseName && g.name.includes(baseName) && !/^(Runemastered|Runeforged|Superior)\s/i.test(g.name);
    const rarity = g.unique ? 'unique' : String(g.rarity || (magic ? 'magic' : g.mods && g.mods.length ? 'rare' : 'normal')).toLowerCase().replace(/[^a-z]/g, '');
    return { uname, u, baseName, base, rarity };
  }
  function html(g) {
    const { uname, u, baseName, base, rarity } = look(g);
    let h = `<div class="ih ${rarity}"><div class="n">${esc(g.unique ? uname : rarity === 'rare' ? 'Rare ' + (base ? base.type || 'item' : 'item') : g.name)}</div>`;
    if (baseName && (g.unique || rarity === 'rare')) h += `<div class="b">${esc(baseName)}</div>`;
    if (base && base.now) h += `<div class="b">called ${esc(base.now)} since 1.0</div>`;
    h += '</div><div class="ib">' + pic(g.unique ? uname : '', baseName, g.name);
    const props = [];
    if (base) {
      props.push(`<div class="k">${esc(base.type || '')}${base.sub && base.sub !== base.type ? ' · ' + esc(base.sub) : ''}</div>`);
      const a = base.armour || {};
      if (a.Armour) props.push(`<div>Armour: <b>${fmt(a.Armour)}</b></div>`);
      if (a.Evasion) props.push(`<div>Evasion Rating: <b>${fmt(a.Evasion)}</b></div>`);
      if (a.EnergyShield) props.push(`<div>Energy Shield: <b>${fmt(a.EnergyShield)}</b></div>`);
      if (a.Ward) props.push(`<div>Ward: <b>${fmt(a.Ward)}</b></div>`);
      if (a.BlockChance) props.push(`<div>Block chance: <b>${fmt(a.BlockChance)}%</b></div>`);
      if (a.MovementPenalty) props.push(`<div>Movement speed: <b>-${fmt(a.MovementPenalty * 100)}%</b></div>`);
      const w = base.weapon;
      if (w) {
        if (w.PhysicalMax) props.push(`<div>Physical Damage: <b>${fmt(w.PhysicalMin)}-${fmt(w.PhysicalMax)}</b></div>`);
        for (const [k, label] of [['Fire', 'Fire'], ['Cold', 'Cold'], ['Lightning', 'Lightning'], ['Chaos', 'Chaos']]) if (w[k + 'Max']) props.push(`<div>${label} Damage: <b>${fmt(w[k + 'Min'])}-${fmt(w[k + 'Max'])}</b></div>`);
        if (w.CritChanceBase) props.push(`<div>Critical Hit Chance: <b>${fmt(w.CritChanceBase)}%</b></div>`);
        if (w.AttackRateBase) props.push(`<div>Attacks per Second: <b>${fmt(w.AttackRateBase)}</b></div>`);
        if (w.ReloadTimeBase) props.push(`<div>Reload Time: <b>${fmt(w.ReloadTimeBase)}</b></div>`);
        if (w.Range) props.push(`<div>Weapon Range: <b>${fmt(w.Range / 10)} metres</b></div>`);
      }
      const f = base.flask || base.charm;
      if (f) {
        if (f.life) props.push(`<div>Recovers <b>${fmt(f.life)}</b> Life over <b>${fmt(f.duration)}</b> seconds</div>`);
        if (f.mana) props.push(`<div>Recovers <b>${fmt(f.mana)}</b> Mana over <b>${fmt(f.duration)}</b> seconds</div>`);
        if (f.chargesUsed) props.push(`<div>Consumes <b>${f.chargesUsed}</b> of <b>${f.chargesMax}</b> Charges on use</div>`);
        if (f.duration && !f.life && !f.mana) props.push(`<div>Lasts <b>${fmt(f.duration)}</b> seconds</div>`);
      }
      if (base.socketLimit) props.push(`<div>Augment sockets: up to <b>${base.socketLimit}</b></div>`);
      // a base from the wiki item data (one the engine's data lacks) carries its properties as ready lines
      for (const p of base.props || []) { const [a, b] = String(p).split(/:\s(.+)/); props.push(b ? `<div>${esc(a)}: <b>${esc(b)}</b></div>` : `<div>${esc(a)}</div>`); }
    }
    if (props.length) h += `<div class="ip">${props.join('')}</div>`;
    const req = (u && u.req) || (base && base.req);
    if (req) {
      const parts = [req.level ? `Level <b>${req.level}</b>` : '', req.str ? `<b>${req.str}</b> Str` : '', req.dex ? `<b>${req.dex}</b> Dex` : '', req.int ? `<b>${req.int}</b> Int` : ''].filter(Boolean);
      if (parts.length) h += `<div class="ir">Requires ${parts.join(', ')}</div>`;
    }
    let implicits = u ? u.implicits : base && base.implicit ? base.implicit.split('\n') : [];
    let mods = g.mods && g.mods.length ? g.mods : u ? u.mods : [];
    // a guide that lists the item's own rolls repeats its implicits among them: show those rolls as the implicits instead
    // of the ranges ("Has 3 Charm Slots", not "Has (1-3) Charm Slots" and then the roll again)
    const shape = (s) => s.replace(/\{[^}]*\}/g, '').replace(/\(?[-+]?\d+(\.\d+)?(-\d+(\.\d+)?)?\)?/g, '#').replace(/Slots?/g, 'Slot').trim();
    if (g.mods && g.mods.length && implicits.length) {
      const imp = new Set(implicits.map(shape));
      const rolled = mods.filter((m) => imp.has(shape(m)));
      if (rolled.length) { implicits = rolled; mods = mods.filter((m) => !imp.has(shape(m))); }
    }
    const clean = (x) => esc(x.replace(/\{[^}]*\}| \(hidden\)/gi, ''));
    if (g.tiers && g.tiers.length === (g.mods || []).length) {
      // what each line is (tools/gear_tiers.py): prefix / suffix / desecrated ..., its tier on this item and its range
      const rows = g.mods.map((m, i) => [m, g.tiers[i] || null]);
      const of = (k) => rows.filter(([, t]) => t && t.k === k);
      const top = rows.filter(([, t]) => t && ['implicit', 'enchant', 'anoint'].includes(t.k));
      const runeRows = of('rune');
      const rest = rows.filter((r) => !top.includes(r) && !runeRows.includes(r) && !(r[1] && r[1].k === 'corrupted'));
      const order = { prefix: 0, suffix: 1, essence: 2, desecrated: 3, crafted: 4, fractured: 5 };
      rest.sort((a, b) => (order[a[1] ? a[1].k : ''] ?? 9) - (order[b[1] ? b[1].k : ''] ?? 9));
      // where a line comes from, for the kinds that only one thing can add (an ordinary prefix or suffix looks the same
      // whether it dropped on the item or an orb added it, so it gets no such note)
      const SOURCE = {
        desecrated: 'Added with Abyss bone currency and revealed at the Well of Souls',
        essence: 'Added by an Essence', crafted: 'Added by crafting', fractured: 'Locked in place with a Fracturing Orb',
        rune: 'From a socketed rune, soul core or idol', anoint: 'An anointment, instilled with Liquid Emotions',
        implicit: `Built in: every ${esc(baseName || 'item of this base')} has this line`,
        enchant: 'An enchantment, added by corrupting the item or by special currency',
      };
      const label = (t, m) => {
        if (!t) return '';
        const kind = { prefix: 'Prefix', suffix: 'Suffix', desecrated: 'Desecrated', essence: 'Essence', crafted: 'Crafted', fractured: 'Fractured',
          implicit: 'Implicit', enchant: 'Enchant', anoint: 'Anointment', rune: 'Rune', combined: 'Two modifiers added together' }[t.k] || t.k;
        // tier 1 is the best version of a modifier; say so in the note itself
        const tier = t.tier ? `Tier ${t.tier} of ${t.of} (${t.tier === 1 ? 'the best' : '1 is the best'})` : '';
        // the roll: the range this tier can roll, and where this item's number sits in it
        let roll = '';
        if (t.range) {
          const r = String(t.range).match(/^(-?[\d.]+) to (-?[\d.]+)$/);
          const v = (String(m).replace(/\{[^}]*\}/g, '').match(/-?\d+(\.\d+)?/) || [])[0];
          if (r && v != null) {
            const [lo, hi, x] = [+r[1], +r[2], +v];
            const top = Math.max(lo, hi), bottom = Math.min(lo, hi);
            // a guide's item from before a patch, or one a corruption or a catalyst moved, can sit outside what a new one rolls
            // ("can roll 35 to 40, this one 30" said two things at once; 23 Dec 2026)
            roll = `can roll ${esc(t.range)}, this one ${x}` + (x === top ? ' (the top roll)' : x === bottom ? ' (the lowest roll)'
              : x < bottom ? ', lower than a new one rolls' : x > top ? ', higher than a new one rolls by itself' : '');
          } else roll = `can roll ${esc(t.range)}`;
        }
        const bits = [kind, tier, roll].filter(Boolean);
        const src = SOURCE[t.k] ? `<span class="src">${SOURCE[t.k]}</span>` : '';
        return `<span class="tt k-${t.k}">${bits.join(' · ')}${t.name && ['prefix', 'suffix', 'combined'].includes(t.k) ? ` · named "${esc(t.name)}"` : ''}</span>${src}`;
      };
      const line = ([m, t]) => `<div>${clean(m)}${label(t, m)}</div>`;
      // the base's built-in lines come from the guide's own roll; when the guide does not list them, the base's ranges
      const topLines = top.length ? top.map(line).join('') : implicits.map((x) => `<div>${clean(x)}</div>`).join('');
      if (topLines) h += `<div class="im">${topLines}</div>`;
      const np = of('prefix').length + of('essence').filter(([, t]) => t.tier).length, ns = of('suffix').length;
      const facts = [g.ilvl ? `Item level <b>${g.ilvl}</b>` : '', g.quality ? `Quality <b>${g.quality}%</b> (added with currency)` : '',
        rarity === 'rare' || rarity === 'magic' ? `<b>${of('prefix').length}</b> prefix${of('prefix').length === 1 ? '' : 'es'}, <b>${ns}</b> suffix${ns === 1 ? '' : 'es'}${of('desecrated').length ? `, <b>${of('desecrated').length}</b> desecrated` : ''}` : ''].filter(Boolean);
      if (facts.length) h += `<div class="ifacts">${facts.join(' · ')}</div>`;
      if (rest.length) h += `<div class="mods">${rest.map(line).join('')}</div>`;
      if (runeRows.length) h += `<div class="runes">${runeRows.map(line).join('')}</div>`;
      if (of('corrupted').length) h += '<div class="corr">Corrupted<span class="tt">It dropped this way or a Vaal Orb was used on it: most crafting no longer works on it</span></div>';
      if (rest.some(([, t]) => t && (t.k === 'prefix' || t.k === 'suffix'))) {
        h += '<div class="legend">A rare item can have up to 3 prefixes and 3 suffixes. Each modifier comes in tiers: tier 1 is the best version. '
          + 'Its roll is the number it got, somewhere in its tier\'s range. A prefix or suffix looks the same whether it dropped on the item or an orb added it.</div>';
      }
      void np;
    } else {
      if (implicits.length) h += `<div class="im">${implicits.map((x) => `<div>${clean(x)}</div>`).join('')}</div>`;
      if (mods.length) h += `<div class="mods">${mods.map((x) => `<div>${clean(x)}</div>`).join('')}</div>`;
    }
    // rune names, also when a guide writes them as "greater-iron-rune"
    const runeName = (r) => (/-/.test(r) && !/\s/.test(r) ? r.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : r);
    if (g.runes && g.runes.length) h += `<div class="runes">Runes: ${g.runes.map((r) => esc(runeName(r))).join(', ')}<span class="tt">Socketed by the player</span></div>`;
    if (!(g.mods && g.mods.length) && u) h += '<div class="note">The guide names this unique without its rolls: these are its possible values.</div>';
    if (u && u.source) h += `<div class="note">${esc(u.source)}</div>`;
    if (!base && !u) h += '<div class="note">This item is not in the game data the page has.</div>';
    h += `<div class="slot">${esc(SLOT[(g.slot || '').toLowerCase().replace(/\s*\(.*\)/, '')] || g.slot || '')}${/Weapon Set III?/.test(g.slot || '') ? ' · ' + /Weapon Set III?/.exec(g.slot)[0] : ''}</div>`;
    return h + '</div>';
  }

  // an item pasted from the game: its own copied text, laid out like the game's tooltip
  function rawHtml(raw) {
    const pob = isEng(raw);
    if (pob) raw = fromEng(raw);
    const blocks = raw.replace(/\r\n/g, '\n').split(/\n-{4,}\n/);
    const head = blocks.shift().split('\n').filter((l) => !/^Item Class:/.test(l));
    // (a class name in the page: letters only, whatever the pasted text holds)
    const rarity = ((head.find((l) => /^Rarity:/.test(l)) || '').split(':')[1] || 'normal').toLowerCase().replace(/[^a-z]/g, '') || 'normal';
    const names = head.filter((l) => !/^Rarity:/.test(l));
    let h = `<div class="ih ${rarity}"><div class="n">${esc(names[0] || '')}</div>${names[1] ? `<div class="b">${esc(names[1])}</div>` : ''}</div><div class="ib">${pic(names[0], names[1])}`;
    for (const b of blocks) {
      const lines = b.split('\n').filter(Boolean);
      const cls = lines.some((l) => /\((implicit|rune|enchant)\)/.test(l)) ? 'im' : lines.some((l) => /:\s/.test(l) && !/^\+|^\d/.test(l)) ? 'ip' : 'mods';
      h += `<div class="${cls}">${lines.map((l) => `<div>${esc(l.replace(/\s*\((implicit|rune|enchant|crafted|fractured|desecrated)\)$/, ''))}</div>`).join('')}</div>`;
    }
    return h + `<div class="slot">your own item, ${pob ? 'brought in with the character' : 'pasted from the game'}</div></div>`;
  }

  function place(e) {
    const pad = 16, w = tip.offsetWidth, h = tip.offsetHeight;
    let x = e.clientX + pad, y = e.clientY + pad;
    if (x + w > innerWidth - 4) x = e.clientX - w - pad;
    if (y + h > innerHeight - 4) y = Math.max(4, innerHeight - h - 4);
    tip.style.left = Math.max(4, x) + 'px'; tip.style.top = y + 'px';
  }
  async function show(el, e) {
    const st = S.plan && S.plan.b ? S.plan.b.stages[S.plan.i] : null;
    const g = st && (el.dataset.squire ? (st.squireGear || [])[+el.dataset.squire] : st.gear[+el.dataset.gear]);
    if (!g) return;
    if (!D) await load();
    await loadArt();
    tip.innerHTML = html(g); tip.classList.add('show'); place(e);
  }
  document.addEventListener('mouseover', (e) => {
    const el = e.target.closest('[data-gear], [data-squire]'), mine = e.target.closest('[data-mine]');
    // pointing at a hover word inside an item's box (a rune): only that word's pop-up shows, the item's goes away
    if (e.target.closest('.term')) { tip.classList.remove('show'); return; }
    if (el) show(el, e);
    else if (mine && S.calc && S.calc.C.mine[+mine.dataset.mine]) { tip.innerHTML = rawHtml(S.calc.C.mine[+mine.dataset.mine].raw); tip.classList.add('show'); place(e); }
    else tip.classList.remove('show');
  });
  document.addEventListener('mousemove', (e) => { if (tip.classList.contains('show')) place(e); });
  load(); loadArt();
  return { html, load, look, SLOT, get data() { return D; } };
}

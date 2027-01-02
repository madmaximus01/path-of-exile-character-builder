'use strict';
// What a campaign step shows that its character cannot have yet (25 Dec 2026: 254 items, 27 skills, 135 support ranks and the
// ascendancy points of 61 steps, a guide's planner showing the finished build's), and how much of the step before is taken back.
//   - a support of a rank that does not drop yet becomes the highest rank of its family that does, where there is one (kept in the
//     row's "ranked", and undone first on every run so the steps between see the guide's own)
//   - what is left is said in one line of the step's note: items by the level they need (the base's, from the game's item table in
//     data/items.json; a unique's and a lineage support's in data/itemdb.json), skill gems by the level their lowest gem needs, supports
//     by the level their uncut gem drops from, ascendancy points by the trials (step_levels.js)
//   - and 10 or more passives of the step before taken back, by their number, and every Ascendancy passive taken back, by name
// A step's levels come from its name (web/tree/step_levels.js). SLACK levels over are not worth a word.
const { shared } = require('./data_file');
const fs = require('fs');
const path = require('path');

const SLACK = 3, BACK = 10, NAMED = 3;
// the area level an uncut support gem of each tier drops from (the game's BaseItemTypes, SupportGemUncut1 to 5)
const DROPS = [0, 1, 16, 33, 45, 55];
const RANK_NOTE = 'support ranks that do not drop yet at a step\'s level: ';
const MINE = /^(?:Shown with (?:endgame|later) (?:gear|gems)|Shown with later (?:ascendancy|passive) points|Respec|Weapon missing): /;

const builds = ({ dir, slugs }) => fs.readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'index.json' && (!slugs || slugs.has(f.slice(0, -5)))).map((f) => path.join(dir, f));
const read = (f) => shared(f);

function rankUndo({ dir, slugs, write }) {
  for (const file of builds({ dir, slugs })) {
    const b = read(file); let ch = false;
    for (const st of b.stages || []) {
      for (const g of st.gems || []) if (g.ranked) {
        for (const r of g.ranked) { const k = (g.supports || []).indexOf(r.to); if (k >= 0) g.supports[k] = r.from; }
        g.ranked = []; ch = true;      // (emptied, not taken out: its place in the file stays, so a second run writes the same file)
      }
      if (typeof st.note === 'string') {
        const t = st.note.split('\n').filter((l) => !MINE.test(l)).join('\n').trim();
        if (t !== st.note.trim()) { st.note = t; ch = true; }
      }
    }
    if (ch) write(file, b);
  }
}

// A step cut from the guide's one tree ("These are its first 26 passives") whose gear set has no weapon: the guide fights with empty
// hands there, and Hollow Palm Technique, which that needs, can be the last passive of its order (25 Dec 2026: a Falling Thunder monk's
// steps at level 14 to 29 could not attack). It goes in for the last passive that nothing else needs, where the step already stands next to it.
const PALM = 64601, HANDS = /hand|^weapon [12]$/i, FIRST = /(These are its first \d+ passives, in the order the guide takes them)(?!, with)/;
function emptyHands({ dir, site, slugs, write }) {
  site = site || path.join(dir, '..');
  const { TreeModel } = require(path.join(site, 'model.js')), tree = read(path.join(site, 'data', 'tree.json'));
  const next = new Set(tree.nodes.flatMap((n) => (n.out || []).filter(([t]) => t === PALM || n.id === PALM).map(([t]) => (t === PALM ? n.id : t))));
  for (const file of builds({ dir, slugs })) {
    const b = read(file), all = b.stages || []; let ch = false;
    if (!all.some((s) => (s.alloc || []).some(([i]) => i === PALM))) continue;
    for (const st of all) {
      const on = new Set((st.alloc || []).map(([i]) => i));
      if (!FIRST.test(st.note || '') || !(st.gear || []).length || st.gear.some((g) => HANDS.test(g.slot)) || on.has(PALM) || ![...next].some((i) => on.has(i))) continue;
      const loose = (alloc) => { const m = new TreeModel(tree); m.load({ cls: b.class, asc: b.ascId, alloc, attr: st.attr, granted: st.granted || [], zones: st.zones || [], starts: st.starts || [], choices: st.choices || {} }); return m.unconnected([]).length; };
      const kind = new Map(tree.nodes.map((n) => [n.id, n])), was = loose(st.alloc);
      for (let k = st.alloc.length - 1; k >= 0; k--) {
        const [i, w] = st.alloc[k], n = kind.get(i);
        if (w || !n || n.asc || next.has(i)) continue;
        const now = [...st.alloc.slice(0, k), ...st.alloc.slice(k + 1), [PALM, 0]];
        if (loose(now) > was) continue;
        st.alloc = now; st.attr = (st.attr || []).filter(([x]) => x !== i);
        st.note = st.note.replace(FIRST, '$1, with Hollow Palm Technique in place of the last (this step\'s gear has no weapon)'); ch = true;
        break;
      }
    }
    if (ch) write(file, b);
  }
}

function gemsOf(site) {
  const all = read(path.join(site, 'data', 'gems.json')).gems.filter((g) => !/DNT/.test(g.name));
  const byName = new Map(); for (const g of all) if (!byName.has(g.name) || !byName.get(g.name).tier) byName.set(g.name, g);
  // the character level a skill gem's lowest level needs: one per tier, from the gems that give theirs
  const need = new Map(); for (const g of all) if (g.kind !== 'support' && g.tier) { const l = (g.levels || []).find((x) => x.l === g.tier); if (l && l.req != null) need.set(g.tier, l.req); }
  return { all, byName, need };
}

function rankDown({ dir, site, slugs, write }) {
  site = site || path.join(dir, '..');
  const LV = require(path.join(site, 'step_levels.js')), { all, byName } = gemsOf(site);
  for (const file of builds({ dir, slugs })) {
    const b = read(file), was = JSON.stringify(b), said = new Map(), done = () => { for (const st of b.stages || []) for (const g of st.gems || []) if (g.ranked && !g.ranked.length) delete g.ranked; };
    for (const st of b.stages || []) {
      const step = LV.step(st.title);
      if (!step || step.penalty === null) continue;
      for (const g of st.gems || []) for (const [k, s] of (g.supports || []).entries()) {
        const x = byName.get(s);
        if (!x || x.kind !== 'support' || x.lineage || !x.tier || DROPS[x.tier] <= step.to + SLACK) continue;
        const kin = all.filter((y) => y.kind === 'support' && !y.lineage && y.tier && y.tier < x.tier && !g.supports.includes(y.name) && DROPS[y.tier] <= step.to + SLACK
          && y.name.replace(/ [IV]+$/, '') === x.name.replace(/ [IV]+$/, '') && (y.family || []).some((f) => (x.family || []).includes(f)));
        if (!kin.length) continue;
        const to = kin.reduce((p, y) => (y.tier > p.tier ? y : p)).name;
        g.supports[k] = to; (g.ranked = g.ranked || []).push({ from: s, to });
        if (!said.has(st.title)) said.set(st.title, new Set());
        said.get(st.title).add(`${to} for ${s}`);
      }
    }
    const note = said.size ? RANK_NOTE + [...said].map(([t, l]) => `"${t}" shows ${[...l].join(', ')}`).join('; ') + '.' : null;
    const old = b.problems || [], at = old.findIndex((p) => p.startsWith(RANK_NOTE)), rest = old.filter((p) => !p.startsWith(RANK_NOTE));
    done();
    if (note || at >= 0) b.problems = at < 0 ? [...old, note] : note ? [...rest.slice(0, at), note, ...rest.slice(at)] : rest;
    if (JSON.stringify(b) !== was) write(file, b);
  }
}

// "Viper Cap needs level 38, Grand Visage level 65 and 4 more"
const list = (l) => l.slice(0, NAMED).map(([n, v], i) => `${n} ${i ? '' : 'needs '}level ${v}`).join(', ') + (l.length > NAMED ? ` and ${l.length - NAMED} more` : '');

function levelNotes({ dir, site, slugs, write }) {
  site = site || path.join(dir, '..');
  const LV = require(path.join(site, 'step_levels.js')), { byName, need } = gemsOf(site);
  const bases = read(path.join(site, 'data', 'items.json')).bases, db = read(path.join(site, 'data', 'itemdb.json'));
  const tree = read(path.join(site, 'data', 'tree.json')), nodes = new Map(tree.nodes.map((n) => [n.id, n])), { TreeModel } = require(path.join(site, 'model.js')), model = new TreeModel(tree), plain = tree.points.passive;
  const uniq = new Map(), lineage = new Map();
  for (const x of db.items) if (x.lv) { if (x.r === 'unique') uniq.set(x.n, Math.min(+x.lv, uniq.get(x.n) || 999)); else if (x.cat === 'Support gems') lineage.set(x.n, +x.lv); }
  const itemNeeds = (g) => {
    const n = String(g.name || '').replace(/ \(unique\)$/, ''), base = bases[g.base] || bases[n];
    const u = uniq.get(n) || uniq.get((db.renamedUniques || {})[n]);
    return u ? [n, u] : base && base.req && base.req.level ? [g.unique ? n : bases[g.base] ? g.base : n, base.req.level] : null;
  };
  // a skill none of the step's weapons can use, as the Build check says it (worn_set.js wrongWeapon; 26 Dec 2026: Pounce with no Talisman in
  // most of them, and only the Build check told)
  const kinds = read(path.join(site, 'data', 'gems.json')).weapons || {}, cls = new Map();
  for (const x of db.items) if (x.c && !cls.has(x.n)) cls.set(x.n, x.c);
  // Fellflight's "Feral": "Shapeshifting Skills may be used with any Martial Melee Weapon" (30 Dec 2026). Twin: worn_set.js wrongWeapon
  const feral = (held, text) => /Fellflight|\bFeral\b/.test(text) && held.some((c) => /Mace|Sword|Axe|Flail|Spear|Quarterstaff|Warstaff|Dagger|Claw/.test(c));
  const weaponLine = (st) => {
    const held = (st.gear || []).filter((g) => /^(main ?hand|off ?hand|weapon [12]( \(|$))/i.test(String(g.slot || ''))).map((g) => { const n = String(g.name || '').replace(/ \(unique\)$/, ''); return cls.get(n) || cls.get((db.renamedUniques || {})[n]) || cls.get(g.base) || ''; });
    if (!held.length || held.some((c) => !c)) return '';
    const text = JSON.stringify(st.gear), miss = new Map(), can = [...held, ...((st.alloc || []).some(([i]) => i === PALM) ? ['Quarterstaff'] : []), ...(feral(held, text) ? ['Talisman'] : [])];
    for (const r of st.gems || []) {
      const g = byName.get(r.skill), l = g && g.tier && g.weapon ? kinds[g.weapon] : null;
      if (!l || l.includes('Unarmed') || l.some((c) => can.includes(c)) || text.includes(`Grants Skill: ${g.name}`) || new RegExp(`Grants Skill:[^"\\n\\\\]*\\b${g.name}\\b`).test(text)) continue;
      const kind = l.filter((c) => !/^(Thrown|Nothing|Any$)/.test(c)), both = /^One Hand (\w+)$/.exec(kind[0] || '');
      const k = l.length > 6 ? 'a martial weapon' : kind.length > 1 && kind.every((c) => /Shield|Targe|Buckler/.test(c)) ? 'a shield'
        : both && kind.length === 2 && kind[1] === `Two Hand ${both[1]}` ? `${both[1] === 'Axe' ? 'an' : 'a'} ${both[1]}` : `a ${kind.join(' or ')}`;
      miss.set(k, [...(miss.get(k) || []), g.name]);
    }
    if (!miss.size) return '';
    // what to do about it (30 Dec 2026): a skill of travel or a buff works from the second set, when nothing is in it ("keep a Dagger in your Second
    // Weapon Set to be able to use Shroud", a guide's own words); and beside Virtuous Barrier the gem may be there only to be counted ("Maximum of
    // each Attribute of Mote is 3 plus the number of Skills you have which require that Attribute")
    const free = !(st.gear || []).some((g) => /set ii\)|swap/i.test(String(g.slot || ''))), motes = (st.gems || []).some((g) => g.skill === 'Virtuous Barrier');
    return `Weapon missing: ${[...miss].map(([k, v]) => `${v.length > 1 ? `${v.slice(0, -1).join(', ')} and ${v[v.length - 1]} need` : `${v[0]} needs`} ${k}`).join('; ')}, and this step lists none.${motes ? " Virtuous Barrier still counts such a gem for its Motes, so it can stay for that alone." : free ? ` To use ${[...miss.values()].flat().length > 1 ? 'them' : 'it'}, keep one in your second weapon set.` : ''}`;
  };
  // what the step takes back of the one before it: passives where there are 10 or more, and Ascendancy passives, which cost far more to take
  // back, always (28 Dec 2026: 156 steps of 105 builds said nothing of those). A step that lists none has no word of them from its guide
  const respec = (back, had, asc) => {
    const gone = asc.length ? had.filter((i) => !asc.includes(i)).map((i) => nodes.get(i)) : [], big = gone.filter((n) => n.kind === 'notable'), n = gone.length;
    const names = [...new Set((big.length ? big : gone).map((x) => x.name))].join(', '), many = back >= BACK, own = `${n} Ascendancy passive${n > 1 ? 's' : ''}`;
    if (!many && !n) return [];
    return [`Respec: ${many ? `${back} passives` : own} of the step before ${many || n > 1 ? 'are' : 'is'} taken back${many && n ? `, and ${own}` : ''}${n ? ` (${names})` : ''}.`];
  };
  for (const file of builds({ dir, slugs })) {
    const b = read(file), was = JSON.stringify(b); let prev = null, prevAsc = [];
    for (const st of b.stages || []) {
      const step = LV.step(st.title), arms = weaponLine(st);
      if (arms) put(st, [arms]);
      const mine = [...new Set((st.alloc || []).map(([i]) => i))].filter((i) => { const n = nodes.get(i); return n && n.asc && n.kind !== 'ascstart' && !n.free && !n.choiceOption; });
      const had = LV.twink(st.title) ? [] : prevAsc;
      prevAsc = mine;
      // (the first step after the campaign: 117 of them take back 10 or more with no word, 26 Dec 2026)
      if (!step || step.penalty === null) {
        const has = new Set((st.alloc || []).map(([i]) => i)), back = prev && !LV.twink(st.title) ? [...prev].filter((i) => !has.has(i)).length : 0;
        if (has.size) put(st, respec(back, had, mine));
        prev = null; continue;
      }
      const top = step.to, over = (l) => [...new Map(l.filter((x) => x && x[1] > top + SLACK)).entries()].sort((x, y) => y[1] - x[1]), lines = [];
      const gear = over((st.gear || []).map(itemNeeds));
      const gems = over((st.gems || []).flatMap((g) => [g.skill, ...(g.supports || [])]).map((n) => {
        const x = byName.get(n);
        if (!x) return null;
        return [n, x.lineage ? lineage.get(n) || 0 : x.kind === 'support' ? DROPS[x.tier] || 0 : need.get(x.tier) || 0];
      }));
      const asc = mine.length, may = LV.trialPoints(top);
      const said = [];
      if (gear.length) said.push(`Shown with ${gear.some((x) => x[1] >= 65) ? 'endgame' : 'later'} gear: ${list(gear)}.`);
      if (gems.length) said.push(`${said.length ? 'Gems for later' : 'Shown with later gems'}: ${list(gems)}.`);
      if (asc > may) said.push(`${said.length ? 'Ascendancy points for later' : 'Shown with later ascendancy points'}: ${asc} here, at most ${may} at level ${top}${may ? '' : ' (the first trial is in Act 2)'}.`);
      // passive points (182 steps show more than a character of that level has)
      model.load({ cls: b.class, asc: b.ascId, alloc: st.alloc || [], attr: st.attr || [], granted: st.granted || [], zones: st.zones || [], starts: st.starts || [], choices: st.choices || {} });
      const c = model.counts(), used = c.g + c.set, room = LV.pointsAt(top + SLACK) + c.total - plain;
      if (used > room) said.push(`${said.length ? 'Passive points for later' : 'Shown with later passive points'}: ${used} here, at most ${LV.pointsAt(top) + c.total - plain} at level ${top}.`);
      if (said.length) lines.push(said.join(' '));
      const has = new Set((st.alloc || []).map(([i]) => i)), free = new Set(st.granted || []);
      // (another character: nothing is taken back there, but the step after it goes on from it: it was counted from the one before, 28 Dec 2026)
      if (!LV.twink(st.title)) lines.push(...respec(prev ? [...prev].filter((i) => !has.has(i)).length : 0, had, mine));
      prev = new Set([...has].filter((i) => !free.has(i) && nodes.has(i) && !nodes.get(i).asc));
      if (lines.length) put(st, lines);
    }
    if (JSON.stringify(b) !== was) write(file, b);
  }
}
const put = (st, lines) => { if (lines.length) st.note = [...(st.note ? [st.note] : []), ...lines].join('\n'); };

module.exports = { MINE, rankUndo, rankDown, levelNotes, emptyHands };

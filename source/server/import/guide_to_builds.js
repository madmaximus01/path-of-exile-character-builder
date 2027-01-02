// Guide pages -> the page's build files: the JavaScript twin of tools/guide_to_builds.py's main(only=...) (the import


'use strict';
const fs = require('fs');
const path = require('path');
const J = require('./json_ordered');
const rules = require('./tree_rules');
const questPicks = require('./quest_picks');
const { tidyMods, gearTiers } = require('./mod_tiers');
const buildNames = require('./build_names');
const { joinUp } = require('./join_up');
const GRAND = { 'grand-spectrum': ['Ruby', '2% increased Maximum Life per socketed Grand Spectrum'], 'grand-spectrum-2': ['Emerald', '2% increased Spirit per socketed Grand Spectrum'],
  'grand-spectrum-3': ['Sapphire', '+6% to all Elemental Resistances per socketed Grand Spectrum'] };
const { redraw } = require('./redraw');
const { guidePatch } = require('./guide_patch');
const { buildFixes } = require('./build_fixes');
const { readJson, writeJson, readText, pyTitle, maxBy, minBy, sortBy, sortedNums, sortedText, uniq } = require('./util');

const ATTR = { str: 'Strength', dex: 'Dexterity', int: 'Intelligence' };
const SLOTS = ['mainHand', 'offHand', 'helmet', 'body', 'gloves', 'boots', 'amulet', 'leftRing', 'rightRing', 'extraRing', 'belt', 'flask1', 'flask2', 'charm1', 'charm2', 'charm3', 'charm4', 'charm5', 'charm6'];      // (4 to 6: 26 Dec 2026, five guides lost theirs)

// ---- the tree, once ------------------------------------------------------------------------------------------------------
let TREE = null;
function loadTree(site) {
  if (TREE && TREE.site === site) return TREE;
  const tree = readJson(path.join(site, 'data', 'tree.json'));
  const nodes = new Map(tree.nodes.map((n) => [n.id, n]));
  const ascOwner = new Map();
  for (const c of tree.classes) for (const a of c.ascendancies) ascOwner.set(a.id, [c.name, a.name]);
  for (const c of tree.classes) for (const a of c.ascendancies) if (a.base && !ascOwner.has(a.base)) ascOwner.set(a.base, [c.name, a.name]);
  const bySid = new Map(tree.nodes.map((n) => [n.sid, n.id]));
  const bySlug = new Map(tree.nodes.filter((n) => n.sid).map((n) => [n.sid.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-+$/, ''), n.id]));
  const classRoot = {}; for (const c of tree.classes) classRoot[c.name] = c.root;
  const keystones = tree.nodes.filter((n) => n.kind === 'keystone' && !n.asc);
  const ascStart = new Map(); for (const c of tree.classes) for (const a of c.ascendancies) ascStart.set(a.base || a.id, a.start);
  const neighbours = new Map();
  const add = (a, b) => { if (!neighbours.has(a)) neighbours.set(a, new Set()); neighbours.get(a).add(b); };
  for (const n of tree.nodes) for (const [to] of n.out) { add(n.id, to); add(to, n.id); }
  rules.setOldTrees(site);
  TREE = { site, tree, nodes, ascOwner, bySid, bySlug, classRoot, keystones, ascStart, neighbours };
  return TREE;
}


function pageState(html) {
  const m = /window\.__PRELOADED_STATE__\s*=\s*/.exec(html);
  if (!m) return null;
  return J.rawDecode(html, m.index + m[0].length)[0];
}
function find(o, pred) {
  if (o && typeof o === 'object' && !Array.isArray(o)) {
    if (pred(o)) return o;
    for (const v of J.values(o)) { const r = find(v, pred); if (r !== null) return r; }
  } else if (Array.isArray(o)) {
    for (const v of o) { const r = find(v, pred); if (r !== null) return r; }
  }
  return null;
}
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
function lexicalText(o) {
  const out = [];
  const walk = (x) => {
    if (isObj(x)) {
      if (x.type === 'text' && typeof x.text === 'string') out.push(x.text);
      // an item, gem or passive the guide links in its text (13 Dec 2026: these names were missing from the notes)
      else if (x.type === 'static-data-widget' && typeof x.label === 'string') out.push(x.label);
      else if (x.type === 'linebreak') out.push('\n');      // (26 Dec 2026: 10 guides' notes ran two lines together)
      for (const [k, v] of J.entries(x)) if (k !== 'text') walk(v);
      if (['paragraph', 'heading', 'listitem'].includes(x.type)) out.push('\n');
    } else if (Array.isArray(x)) for (const v of x) walk(v);
  };
  walk(o);
  return out.join('').replace(/\n{2,}/g, '\n').trim();
}
const ids = (part) => ((part || {}).selectedSlugs || []).filter((s) => /^node-\d+$/.test(s || '')).map((s) => parseInt(s.slice(5), 10));

// The game's id for a base whose name stands for several with other numbers, told by the picture the guide shows (why: own_base in
// tools/guide_to_builds.py, 28 Dec 2026)
let PICTURED = null;
const picture = (p) => String(p || '').split('/').pop().replace(/\.\w+$/, '').toLowerCase();
function ownBase(ctx, common) {
  if (!PICTURED) {
    const t = path.join(ctx.data, 'raw', 'tables', 'English');
    const twice = new Set((readJson(path.join(ctx.site, 'engine', 'base_lines.json')).twice || []).filter((n) => n !== 'Shrine Sceptre'));
    const look = twice.size ? readJson(path.join(t, 'ItemVisualIdentity.json')) : [];
    PICTURED = new Map();
    for (const b of readJson(path.join(t, 'BaseItemTypes.json'))) if (twice.has(b.Name) && Number.isInteger(b.ItemVisualIdentity)) {
      const k = b.Name + '\t' + picture(look[b.ItemVisualIdentity].DDSFile);
      PICTURED.set(k, [...(PICTURED.get(k) || []), b.Id]);
    }
  }
  const hit = PICTURED.get(common.name + '\t' + picture(common.iconURL)) || [];
  return hit.length === 1 && !hit[0].includes('Cruel') && !common.isUnique ? { 'Base Type Id': hit[0] } : {};
}
// A unique the guide shows without its version, where the game has several: the one the guide itself names, in its text or at another step,
// "Darkness Enthroned (gloves)", or in its own note on the piece, where it names one only (why: told_versions in tools/guide_to_builds.py, 28 Dec 2026)
let VERSIONS = null;
function toldVersions(ctx, stages, state) {
  if (!VERSIONS) VERSIONS = new Map(Object.entries(readJson(path.join(ctx.site, 'engine', 'unique_texts.json'))).filter(([, t]) => !t.includes('\nHas Alt Variant'))      // (not one that has several at once: Mageblood)
    .map(([n, t]) => [n, new Set(t.split('\n').filter((x) => x.startsWith('Variant: ') && !/^Variant: (Pre |Current)/.test(x)).map((x) => x.slice(9).trim().toLowerCase()))]));
  let said = null;
  const found = new Map();
  for (const s of stages) for (const g of s.gear) {
    const n = g.name, all = VERSIONS.get(n);
    if (!g.unique || g.mods.length || !all || !all.size) continue;
    if (!found.has(n)) {
      said = said || guideWords(state);
      const rx = new RegExp(n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\(([^()]*)\\)', 'gi');
      const told = [...new Set(said.flatMap((t) => [...t.matchAll(rx)].map((m) => m[1].toLowerCase())))].filter((v) => all.has(v)), notes = pieceNotes(state, n).join('\n');
      found.set(n, told.length ? told : [...all].filter((v) => new RegExp(`(?<!\\w)${v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\w)`, 'i').test(notes)));
    }
    if (found.get(n).length === 1) g.name = `${n} (${found.get(n)[0]})`;
  }
}
// what the guide writes beside a piece of that name in its list of gear
function pieceNotes(o, name, out = []) {
  if (Array.isArray(o)) for (const v of o) pieceNotes(v, name, out);
  else if (isObj(o)) { if (o.name === name && isObj(o.notes) && o.notes.value) out.push(lexicalText(o.notes.value)); for (const [, v] of J.entries(o)) pieceNotes(v, name, out); }
  return out;
}
// every text of a guide's page and every name in it, but its readers' comments
function guideWords(o, out = []) {
  if (typeof o === 'string') out.push(o);
  else if (Array.isArray(o)) for (const v of o) guideWords(v, out);
  else if (isObj(o)) { if ('root' in o) out.push(lexicalText(o)); else for (const [k, v] of J.entries(o)) if (k !== 'comments') guideWords(v, out); }
  return out;
}

// the runes a copied item has only among its facts, by the game's own ids (why: rune_ids in tools/guide_to_builds.py, 28 Dec 2026)
let BASES = null;
function runeIds(ctx, common) {
  const got = (common.stats || []).filter((s) => s.name === 'Rune ID' && String(s.value).startsWith('Metadata/')).map((s) => s.value);
  if (got.length && !BASES) BASES = new Map(readJson(path.join(ctx.data, 'raw', 'tables', 'English', 'BaseItemTypes.json')).map((b) => [b.Id, b.Name]));
  return got.map((x) => BASES.get(x)).filter(Boolean);
}

function item(ctx, common, extra) {
  if (!common) return null;
  // (two guides hold a two-line modifier with the letters "\\n" for its line break)
  const line = (d) => d.description.replaceAll('\\n', '\n');
  const mods = (common.explicitDescriptions || []).filter((d) => d.description).map(line);
  const must = (common.explicitDescriptions || []).filter((d) => d.mustHave && d.description).map(line);
  const out = { name: common.name ?? null, class: common.itemClassSlug ?? null, unique: !!common.isUnique, mods };
  if (must.length) out.mustHave = must;
  const stats = ownBase(ctx, common); let any = Object.keys(stats).length > 0;
  for (const s of common.stats || []) if (s.name && s.name !== 'Rune ID') { stats[s.name] = s.value; any = true; }
  if (any) out.stats = stats;
  let runes = (extra.runes || []).filter((r) => isObj(r)).map((r) => r.name || r.slug);
  if (!runes.length) runes = runeIds(ctx, common);
  if (runes.length) out.runes = runes;
  if (isObj(extra.anointment) && extra.anointment.slug) out.anoint = extra.anointment.slug;
  return out;
}
// The runes a Martial Artist tattoos on the body (Runic Meridians: 1 helmet, 2 body armour, 1 gloves and 1 boots socket), as the
// guide lists them, in that order: each one's name and what it gives there, by the game's tables (26 Dec 2026: 20 steps had none).
// (twin: tools/guide_to_builds.py; calculator.js uses it too)
const BODY_KINDS = ['Helmets', 'Body Armours', 'Body Armours', 'Gloves', 'Boots'];
let RUNES = null;
function bodyRune(site, slug, k) {
  if (!RUNES) RUNES = readJson(path.join(site, 'engine', 'rune_effects.json'));
  const own = (o) => (Object.prototype.hasOwnProperty.call(o, slug) ? o[slug] : null);
  return { name: own(RUNES.names) || pyTitle(slug.split('-').join(' ')), class: 'rune', unique: false, rarity: 'normal',
    mods: (own(RUNES.runes) || []).filter(([kinds]) => kinds.includes(BODY_KINDS[k])).flatMap(([, lines]) => lines), slot: `rune ${k + 1}` };
}

const runeNamed = (site, name, k) => bodyRune(site, name.toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''), k);
const bodyRunes = (site, chakras) => (chakras || []).slice(0, 5).map((r, k) => (isObj(r) && r.slug ? bodyRune(site, r.slug, k) : null)).filter(Boolean);
// The Assassin's Prospero's Coins, which the guide keeps with the passives: their modifiers are codes, as a jewel's are
const coins = (ctx, pt) => (pt.coins || []).filter((c) => isObj(c) && c.coinSlug).map((c) => ({ name: "Prospero's Coin", class: 'coin', unique: false, rarity: 'magic',
  mods: jewelLines(ctx, (c.prefixSlugs || []).concat(c.suffixSlugs || [])).filter(Boolean), slot: `coin ${(c.slotIndex || 0) + 1}` }));
// What the guide puts on the Squire (Esteemed Mentor): a list of its own, never counted as yours
const squireGear = (ctx, eq) => gear(ctx, eq).map((it) => ({ ...it, slot: it.slot.replace(' (Weapon Set I)', '') }));
function gear(ctx, eq) {
  const out = [];
  for (const slot of SLOTS) {
    const e = (eq || {})[slot];
    if (!e) continue;
    if (slot === 'mainHand' || slot === 'offHand') {
      for (const k of ['set1', 'set2', 'set3']) {          // set3: the Master at Arms' third weapon set (1.0)
        if (e[k] && e[k].commonItem) { const it = item(ctx, e[k].commonItem, e[k]); it.slot = `${slot} (${{ set1: 'Weapon Set I', set2: 'Weapon Set II', set3: 'Weapon Set III' }[k]})`; out.push(it); }
      }
    } else if (e.commonItem) { const it = item(ctx, e.commonItem, e); it.slot = slot; out.push(it); }
  }
  return out.concat(bodyRunes(ctx.site, (eq || {}).chakras));
}
// A few guides list a support only by an old internal slug ("supportincreasedareaofeffectplayer") with no name (13 Dec
// 2026). The game's tables tie it to today's gem by the gem's item id or by its picture, which the guide gives
// (tools/build_gem_art_names.py). Failing both, the name the page gives where its text links the gem ("Magnified

// (twin: tools/guide_to_builds.py)
const ART_NAMES = readJson(path.join(__dirname, 'gem_art_names.json'));
let PAGE_NAMES = new Map();
function internalName(s) {
  const slug = s.gemSlug || '';
  if (!/^[a-z]+player$/.test(slug)) return '';
  const core = slug.slice(0, -'player'.length).replace(/^support|support$/, '');
  const stem = (s.iconURL || '').split('/').pop().replace(/\.\w+$/, '').toLowerCase();
  return ART_NAMES.ids[core] || ART_NAMES.art[stem] || PAGE_NAMES.get(slug) || '';
}
function pageNames(state) {
  const out = new Map();
  const walk = (o) => {
    if (Array.isArray(o)) { for (const v of o) walk(v); return; }
    if (!o || typeof o !== 'object') return;
    if (o.gemSlug && o.name && !out.has(o.gemSlug)) out.set(o.gemSlug, o.name);
    if (o.type === 'static-data-widget' && String(o.groupId || '').includes('Gems') && o.id && o.label && !out.has(o.id)) out.set(o.id, o.label);
    for (const v of Object.values(o)) walk(v);
  };
  walk(state);
  return out;
}
function gems(sg) {
  const out = [];
  for (const g of (sg || {}).gems || []) {
    const a = g.activeSkill || {};
    if (!a.name || a.name.startsWith('[DNT')) continue;
    const supports = (g.subSkills || []).map((s) => s.name || internalName(s) || pyTitle((s.gemSlug || '').split('-').join(' ')));
    const e = { skill: a.name, supports };
    if (a.level) e.level = a.level;
    if (g.weaponSet) e.weaponSet = g.weaponSet;
    out.push(e);
  }
  return out;
}

// ---- the six level ranges (TIERS) and fitting a guide's stages into them ------------------------------------------------------
const TIERS = [['Level 1 to 21', 26, 20, 0], ['Level 22 to 36', 44, 40, 2], ['Level 36 to 65', 88, 80, 4],
  ['Early Endgame (65 - 85)', 108, 104, 6], ['Late Endgame (90+)', 999, 118, 8], ['Min-Maxed Endgame', 999, 123, 8]];
const LEVELLING = {};
const EARLY_WORDS = /\bearly(?:game)?\b.*(map|endgame|end game)|mapping start|\bT1\b/i;
const CAMPAIGN_WORDS = /\bcampaign\b|\blevell?ing\b|\ba[ck]ts?\s*\d|\binterludes?\b/i;
const TOP_WORDS = /uber|min.?max|expens|final|bis\b|mirror|best|giga|hyper|luxury/i;

// The levels a guide's own stage name gives, where the tree's size says another part of the game (24 Dec 2026: "Leveling 36-60+"
// stood under Late Endgame (90+), and a "Level 92+" step came before the "Lvl 85" one): [first, last, the one that decides].
// A lone level under 60 is where a step starts, not where it ends ("Lv 22 Shieldwall"), so it says nothing.
const TIER_LEVELS = [[1, 21], [22, 36], [36, 65], [65, 85], [89, 100]];
function namedLevels(t) {
  if (/\b(before|until)\b/i.test(t)) return null;
  const m = /\b(?:lvl|lv|levels?|levell?ing)\.?\s*([0-9]{1,3})(?:\s*(?:-|–|to)\s*([0-9]{1,3}))?(\+)?/i.exec(t) || /\(([0-9]{1,2})\s*[-–]\s*([0-9]{1,3})(\+)?\)/.exec(t);
  if (!m) return null;
  const lo = +m[1];
  if (m[2] === undefined) return lo < 60 || lo > 100 ? null : [lo, m[3] ? 100 : lo, lo];
  const hi = +m[2];
  return lo < 1 || hi <= lo || hi < 15 || hi > 100 ? null : [lo, hi, hi];
}
function tierByName(t, i) {
  const l = namedLevels(t);
  if (l) {
    const [a, b] = TIER_LEVELS[i];
    if (l[1] >= a - 3 && l[0] <= b + 3) return i;             // near enough: the tree's size decides
    return l[2] <= 24 ? 0 : l[2] <= 38 ? 1 : l[2] <= 64 ? 2 : l[2] <= 87 ? 3 : 4;
  }
  if (i > 2 && /^\W*levell?ing\W*$/i.test(t)) return 2;       // "LEVELING", with a tree planned to the end
  // maps come after the campaign ("Early Maps", "White Maps"); a step that runs from an act into maps stays
  return i === 2 && /\bmaps?\b|\bmapping\b|\bend\s?game\b/i.test(t) && !/\bcampaign\b|\blevell?ing\b|\bacts?\b|\bday\b|\binterludes?\b|[0-9]\s*[-–]|\bto\b/i.test(t) ? 3 : i;
}

// the act a step's name gives (the first one; the interludes come after the last act), or 0
const actOf = (t) => { const m = /\ba[ck]ts?\s*([1-6])/i.exec(t); return m ? +m[1] : /\binterludes?\b/i.test(t) ? 7 : 0; };
// steps go by their trees' size; one that names an earlier act still comes before one that names a later act
function byActs(list) {
  const out = [];
  for (const s of list) {
    const a = actOf(s.guideTitle), at = a ? out.findIndex((x) => actOf(x.guideTitle) > a) : -1;
    if (at < 0) out.push(s); else out.splice(at, 0, s);
  }
  return out;
}

// The step that swaps to the endgame setup comes after the guide's early maps, its tree being smaller or not (25 Dec 2026:
// "Autobomber Swap" stood before "Earlygame Maps").
function swapsLast(steps) {
  const early = (s) => EARLY_WORDS.test(s.guideTitle);
  const late = steps.filter((s) => /\bswap\W*$/i.test(s.guideTitle) && !early(s));
  if (!late.length || !steps.some(early)) return steps;
  const last = steps.map(early).lastIndexOf(true) + 1;
  const head = steps.slice(0, last);
  return [...head.filter((s) => !late.includes(s)), ...head.filter((s) => late.includes(s)), ...steps.slice(last)];
}

// The endgame steps go by the words of their own names where the trees' size says otherwise (guide_to_builds.py in_order, where
// the why is). Two steps are only compared on a scale both use.
const OLD_WORDS = /outdated|\(legacy\)|legacy\s*\/\s*ignore|nerfed|do not use|\bold version/i;
const SCALES = { phase: [[/\bearly\W*mid|early\/mid/i, 1.5], [/\bmid\W*late|\bmid\/top/i, 2.5], [/\bearly\b(?! atlas)|^starter$/i, 1], [/\bmid\b|\bmidgame\b|\bmid tier\b/i, 2],
  [/\blate\b(?! atlas)/i, 3], [/\buber\b|min\W*max|aspirational|god tier|\bhyper\b/i, 4]],
money: [[/super low/i, 0.5], [/\bcheap|\blow\W*budget|\blow invest|few div/i, 1], [/\bmid(ium)?\W*(budget|invest)|medium\W*budget/i, 2],
  [/high\W*(budget|invest)|expen|\${2,}|\brich\b/i, 3], [/ultra invest/i, 4]] };
function scales(t) {
  const k = {};
  for (const [name, words] of Object.entries(SCALES)) { const w = words.find(([rx]) => rx.test(t)); if (w) k[name] = w[1]; }
  let m = /([0-9.]+)(?:\s*-\s*[0-9.]+)?\+?\s*(k?)\s*(?:div[a-z]*|d)\b(?!ps)/i.exec(t);
  if (m && /[0-9]/.test(m[1])) k.div = parseFloat(m[1].replace(/^\.+|\.+$/g, '')) * (m[2] ? 1000 : 1);
  m = /^\W*(?:spear )?(stage|day)\s*([0-9]+(?:\.[0-9]+)?)/i.exec(t);
  if (m) k[m[1].toLowerCase()] = parseFloat(m[2]);
  return k;
}
function byWords(steps) {
  const left = steps.map((s) => [s, scales(s.guideTitle)]), out = [];
  while (left.length) {
    const i = left.findIndex(([, k]) => !left.some(([, o]) => o !== k && Object.keys(o).some((a) => a in k && o[a] < k[a])));
    out.push(left.splice(Math.max(i, 0), 1)[0][0]);
  }
  return out;
}
// what data/build_names.json says of a build's steps by hand: "order" and "tiers"
const stepWish = (data, slug) => { const d = (readJson(path.join(data, 'build_names.json'), {}) || {})[slug] || {}; return { order: d.order, tiers: d.tiers }; };
function inOrder(byTier, wish) {
  const slot = new Map(byTier.flatMap((l, i) => l.map((s) => [s, i]))), now = byTier.flat();
  const low = (l) => l.filter((s) => slot.get(s) < 3), high = (l) => l.filter((s) => slot.get(s) >= 3);
  let steps, end;
  if (wish.order && wish.order.length) {
    const rest = [...now], list = [];
    for (const x of wish.order) { const i = rest.findIndex((s) => s.guideTitle.trim() === x.trim()); if (i >= 0) list.push(...rest.splice(i, 1)); }
    if (rest.some((s) => !s.derived)) return byTier;          // the guide changed its steps: the old order says nothing
    list.unshift(...rest);                                    // (trees cut from the guide's own: left out of the list at the end)
    let most = -1;                                            // a step placed after an endgame one is an endgame step
    for (const s of list) { if (most > 2 && slot.get(s) < 3) slot.set(s, Math.min(most, 4)); most = Math.max(most, slot.get(s)); }
    steps = low(list); end = high(list);
  } else {
    const was = high(now);
    steps = low(now); end = byWords(was);
    const old = end.filter((s) => OLD_WORDS.test(s.guideTitle)), good = end.filter((s) => !old.includes(s));
    if (old.length && good.length) {
      const at = good.findIndex((s) => slot.get(s) >= Math.min(slot.get(good[good.length - 1]), 4));
      end = [...good.slice(0, at), ...old, ...good.slice(at)];
    }
    if (end.every((s, i) => s === was[i])) return byTier;
  }
  const out = byTier.map(() => []);
  for (const part of [steps, end]) { const tiers = part.map((s) => slot.get(s)).sort((a, b) => a - b); part.forEach((s, i) => out[tiers[i]].push(s)); }
  return out;
}

function label(tier, text) {
  const core = tier.replace(/\s*\(.*\)$/, '').toLowerCase();
  const t = text.trim();
  if (t.toLowerCase() === core || t.toLowerCase() === tier.toLowerCase()) return tier;
  if (t.toLowerCase().startsWith(core)) return t;
  return tier.endsWith(')') ? `${tier}: ${t}` : `${tier} (${t})`;
}
const points = (st) => st.counts.main + Math.max(st.counts.set1, st.counts.set2, st.counts.set3 || 0);

function cutDown(src, wantPoints, wantAsc, nodes, neighbours, root, ascRoot) {
  const nearest = (start, allowed, limit) => {
    const seen = new Set([start]), queue = [start], out = [];
    while (queue.length && out.length < limit) {
      const cur = queue.shift();
      for (const nb of sortedNums(neighbours.get(cur) || [])) {
        if (allowed.has(nb) && !seen.has(nb)) {
          seen.add(nb); queue.push(nb); out.push(nb);
          if (out.length >= limit) break;
        }
      }
    }
    return out;
  };
  const granted = new Set(src.granted || []);
  const main = new Set(src.alloc.filter(([i, m]) => m === 0 && !nodes.get(i).asc && !granted.has(i)).map(([i]) => i));
  const asc = new Set(src.alloc.filter(([i]) => nodes.get(i).asc).map(([i]) => i));
  const take = nearest(root, main, wantPoints).concat(ascRoot && wantAsc ? nearest(ascRoot, asc, wantAsc) : []);
  const keep = new Set(take);
  const ch = Object.fromEntries(Object.entries(src.choices || {}).filter(([k]) => keep.has(+k)));
  return {
    zones: [], id: `cut-${wantPoints}`, note: '', derived: true,
    counts: { main: take.filter((i) => !nodes.get(i).asc).length, set1: 0, set2: 0, ascendancy: take.filter((i) => nodes.get(i).asc).length, granted: 0 },
    alloc: take.map((i) => [i, 0]), attr: src.attr.filter((a) => keep.has(a[0])), ...(Object.keys(ch).length ? { choices: ch } : {}), granted: [], grantedNames: [], anoint: [],
    notables: take.filter((i) => ['notable', 'keystone'].includes(nodes.get(i).kind) && !nodes.get(i).asc).map((i) => nodes.get(i).name),
    ascendancyOrder: [], jewels: [], gems: [], gear: [],
  };
}

function ladder(stages, nodes, neighbours, root, ascRoot, from = {}) {
  const wish = from.slug ? stepWish(from.data, from.slug) : {};
  // ("Act 1 {1}": the calculator's own number for a set, copied with its name)
  for (const s of stages) { s.title = s.title.replace(/\s*\{[\d,\s]+\}\s*$/, '') || s.title; s.guideTitle = s.title; }
  let byTier = TIERS.map(() => []);
  for (const s of sortBy(stages, points)) {
    const p = points(s);
    let i = TIERS.findIndex((t) => p <= t[1]);
    if (EARLY_WORDS.test(s.guideTitle) && i >= 3) i = 3;
    if (i === 3 && CAMPAIGN_WORDS.test(s.guideTitle) && !/map|end\s?game/i.test(s.guideTitle)) i = 2;
    if (i === 1 && /\b1\s*-\s*2[0-5]\b|\bact 1\b/i.test(s.guideTitle)) i = 0;
    if (i === 2 && /\ba[ck]t\s*1\b(?!\s*(?:[-–+&]|to|and))/i.test(s.guideTitle)) i = 0;   // Act 1 alone, with a tree planned far ahead
    byTier[(wish.tiers || {})[s.guideTitle.trim()] ?? tierByName(s.guideTitle, i)].push(s);
  }
  const top = byTier[4];
  if (top.length > 1) {
    const best = [...top].reverse().find((s) => TOP_WORDS.test(s.guideTitle)) || top.find((s) => /^\W*late\s*(end)?\s*game\W*$/i.test(s.guideTitle)) || [...top].reverse().find((s) => !CAMPAIGN_WORDS.test(s.guideTitle)) || top[top.length - 1];
    top.splice(top.indexOf(best), 1);
    byTier[5] = [best];
  }
  // a step of a later act goes no earlier than one of an earlier act, its tree being smaller or not (25 Dec 2026: Act 4 with 43
  // points stood in "Level 22 to 36", before Act 3 with 52)
  for (const i of [0, 1]) for (const s of [...byTier[i]]) {
    const a = actOf(s.guideTitle);
    const to = Math.max(i, ...[1, 2].filter((k) => k > i && byTier[k].some((x) => actOf(x.guideTitle) > 0 && actOf(x.guideTitle) < a)));
    if (to > i) { byTier[i].splice(byTier[i].indexOf(s), 1); byTier[to].push(s); }
  }
  for (let i = 0; i < 4; i++) byTier[i] = byActs(byTier[i]);
  byTier[3] = swapsLast(byTier[3]);
  // a second character's leveling ("Twink ..."), with gear from the first: after the first one's steps
  for (const s of [0, 1, 2].flatMap((i) => byTier[i]).filter((x) => require(path.join(TREE.site, 'step_levels.js')).twink(x.guideTitle))) {
    for (let i = 0; i < 3; i++) byTier[i] = byTier[i].filter((x) => x !== s);
    byTier[2].push(s);
    s.note = `${s.note || ''} For a second character, with gear from your first one.`.trim();
  }
  byTier = inOrder(byTier, wish);
  const out = [];
  const smallest = minBy(stages, points), highest = maxBy(stages, points);
  TIERS.forEach(([name, , want, wantAsc], i) => {
    if (byTier[i].length) {
      for (const s of byTier[i]) { s.tier = name; s.title = label(name, s.guideTitle); out.push(s); }
    } else if (want < points(smallest) && points(cutDown(smallest, want, wantAsc, nodes, neighbours, root, ascRoot)) >= want - 4) {
      const s = cutDown(smallest, want, wantAsc, nodes, neighbours, root, ascRoot);
      s.tier = name; s.guideTitle = smallest.guideTitle;
      s.title = label(name, `first ${points(s)} points of the guide's tree`);
      s.note = `The guide has no tree for this level range. These are the ${points(s)} passives of its "${smallest.guideTitle}" tree nearest the start, in order of distance. The guide gives no skills or gear for this range.`;
      out.push(s);
    } else {
      const fit = stages.filter((x) => points(x) <= TIERS[i][1]);
      const s = { ...(i >= 4 ? highest : (fit.length ? maxBy(fit, points) : smallest)) };
      s.tier = name; s.sameAs = s.guideTitle;
      s.title = label(name, `the guide's "${s.guideTitle}"`);
      s.note = (`The guide has no separate tree for this range; this is its "${s.guideTitle}" stage (${points(s)} points). ` + (s.note || '')).trim();
      out.push(s);
    }
  });
  // only the guide's own stages (2026-12-05): no cut-down trees, no second copy of a stage (guide_to_builds.py's ladder)
  const own = out.filter((s) => !s.derived && !s.sameAs);
  return own.length ? own : out;
}

let ATLAS = null;
function atlasTrees(site, variants, tinfo) {
  if (!ATLAS) ATLAS = new Set(readJson(path.join(site, 'data', 'atlas.json')).nodes.map((n) => n.id));
  const out = [], seen = new Set(); let old = 0;
  for (const v of variants) {
    let got = [];
    for (const t of J.values(v.atlasTree || {})) {
      if (isObj(t) && t.selectedSlugs && t.selectedSlugs.length) got = got.concat(t.selectedSlugs.filter((s) => /\d/.test(s)).map((s) => parseInt(s.replace(/\D/g, ''), 10)));
    }
    got = uniq(got);
    if (!got.length) continue;
    const on = got.filter((i) => ATLAS.has(i));
    if (on.length < 0.9 * got.length) { old += 1; continue; }
    const key = sortedNums(on).join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    const title = ((tinfo.get(v.id) || {}) || {}).title || `Atlas tree ${out.length + 1}`;
    out.push({ title, alloc: on });
  }
  const note = old ? [`${old} of its Atlas trees ${old > 1 ? 'were' : 'was'} made for an older Atlas tree (passives that are no longer on it) and ${old > 1 ? 'are' : 'is'} left out`] : [];
  return [out, note];
}

function fillAscOrder(build, nodes, neighbours, start) {
  for (const st of build.stages) {
    if ((st.ascendancyOrder && st.ascendancyOrder.length) || start === undefined || start === null) continue;
    const order = rules.ascPathOrder(st.alloc, nodes, neighbours, start);
    if (order.length) { st.ascendancyOrder = order; st.ascendancyOrderNote = 'nearest the start first: the guide does not give the order'; }
  }
}



// for each, one entry per code (tools/guide_to_builds.py jewel_lines, step for step; read its notes)
let JEWEL_LINES = null;
// "prefix-heart-of-the-well-27", "passive-duration8", "SentinelCastSpeed1": a guide site's code, not the game's words
let GONE = null;
function goneName(ctx, sid) {
  if (!GONE) { try { GONE = new Map(readJson(path.join(ctx.data, 'raw', 'tables', 'English', 'PassiveSkills.json')).map((p) => [p.Id, p.Name])); } catch { GONE = new Map(); } }
  return GONE.get(sid) || '';
}
const isCode = (m) => /^[a-z]+(-+[a-z0-9]*)+$|^[A-Z][a-z]+[A-Z]\w*$/.test(m);

function jewelLines(ctx, mods) {
  if (!JEWEL_LINES) {
    const { ModFinder } = require('./mod_tiers');
    const table = readJson(path.join(ctx.site, 'data', 'jewels.json'));
    JEWEL_LINES = [new Map(table.mods.map((m) => [m.id, m])), new ModFinder(ctx.data)];
  }
  const [known, mf] = JEWEL_LINES;
  return mods.map((m) => {
    if (!m) return '';
    if (known.has(m)) {
      const x = known.get(m), pre = x.rt === 1 ? 'Small Passive Skills in Radius also grant ' : x.rt === 2 ? 'Notable Passive Skills in Radius also grant ' : '';
      return x.hi.map((l) => pre + l).join('\n');
    }
    if (/^[A-Za-z0-9_]+$/.test(m) && mf.byid.has(m)) return mf.modLines(mf.byid.get(m), 1).join('\n');
    return isCode(m) ? '' : m;      // (a code no table of the game's knows says nothing to a reader)
  });
}

function mobalytics(ctx, T, slug, problemsOut) {
  const { nodes, ascOwner, bySid, bySlug, classRoot, keystones, ascStart, neighbours, tree } = T;
  const state = pageState(readText(path.join(ctx.guides, `${slug}.html`)));
  PAGE_NAMES = state ? pageNames(state) : new Map();
  const doc = state ? find(state, (o) => 'buildVariants' in o) : null;
  if (!doc || !((doc.buildVariants || {}).values || []).length) return null;
  const titles = find(state, (o) => 'childrenVariants' in o);
  const tinfo = new Map(((titles || {}).childrenVariants || []).map((t) => [t.id, t]));
  const lf = path.join(ctx.guides, `${slug}.links.json`);
  const links = fs.existsSync(lf) ? readJson(lf) : {};
  let variants = doc.buildVariants.values.slice();
  let levelling = null, lstate = null;
  const quests = [questPicks.fromPage(doc)];             // the picks among the campaign's quest rewards: the guide's, and its levelling guide's
  quests.push(quests[0]);
  const levPage = path.join(ctx.guides, `${LEVELLING[slug] || ''}.html`);
  if (slug in LEVELLING && fs.existsSync(levPage)) {
    lstate = pageState(readText(levPage));
    const ldoc = lstate ? find(lstate, (o) => 'buildVariants' in o) : null;
    const ltitles = lstate ? find(lstate, (o) => 'childrenVariants' in o) : null;
    if (ldoc) {
      levelling = { name: ldoc.name ?? null, url: `https://mobalytics.gg/poe-2/builds/${LEVELLING[slug]}` };
      quests[1] = new Map([...quests[0], ...questPicks.fromPage(ldoc)]);
      const lev = [];
      for (let v of ldoc.buildVariants.values) {
        v = { ...v };
        const old = v.id;
        v.id = 'levelling:' + old;
        lev.push(v);
        const t = ((ltitles || {}).childrenVariants || []).find((x) => x.id === old);
        if (t) tinfo.set(v.id, t);
      }

      const treeIds = (v) => { const pt = v.passiveTree || {}, p = ['mainTree', 'set1Tree', 'set2Tree', 'ascendancyTree'].map((k) => ids(pt[k]).sort((a, b) => a - b)); return p[0].length ? JSON.stringify(p) : ''; };
      const own = variants.map(treeIds);
      variants = lev.filter((v) => !treeIds(v) || !own.includes(treeIds(v))).concat(variants);
    }
  }
  const stages = [], problems = [];
  const votes = new Map();
  for (const v of variants) {
    for (const i of ids((v.passiveTree || {}).ascendancyTree)) {
      const n = nodes.get(i);
      if (n && ascOwner.has(n.asc) && n.kind !== 'ascstart') votes.set(n.asc, (votes.get(n.asc) || 0) + 1);
    }
  }
  let ascId = votes.size ? maxBy([...votes.keys()], (k) => votes.get(k)) : null;
  let [cls, ascName] = ascId ? ascOwner.get(ascId) : [null, null];
  // the guide's own class tag over its points when the two disagree (2026-12-07: a Mercenary campaign guide, no
  // ascendancy chosen, with Deadeye points left in one stage was read as a Ranger): its ascendancy tag if that is one
  // of the class's, else the class with no ascendancy; the other class's points are left out, not the stages
  const ug = find(state, (o) => 'userGeneratedDocumentBySlug' in o);
  const tags = (((((ug || {}).userGeneratedDocumentBySlug || {}).data || {}).tags || {}).data) || [];
  const tagCls = (tags.find((t) => t.groupSlug === 'class') || {}).name;
  let stray = false;
  // the guide's own "Starter" build-type tag: the build list's League starter tag (2026-12-07)
  const starter = tags.some((t) => t.groupSlug === 'build-type' && t.name === 'Starter');
  // its own SSF and Hardcore marks: the build list's tags (build_style.js tagsOf)
  const siteTags = [['SSF', 'SSF'], ['HC', 'Hardcore']].filter(([n]) => tags.some((t) => t.groupSlug === 'hcssf' && t.name === n)).map(([, v]) => v);
  if (tagCls && tagCls in classRoot && cls && cls !== tagCls) {
    const tagAsc = tags.filter((t) => t.groupSlug === 'ascendancy').map((t) => String(t.name || '').toLowerCase());
    const hit = [...ascOwner].find(([, [c, a]]) => c === tagCls && tagAsc.includes(a.toLowerCase()));
    problems.push(`the guide is a ${tagCls} build but its ascendancy points are the ${ascName}'s (a ${cls} ascendancy): `
      + `those are left out${hit ? '' : ', and it has no ascendancy (the guide names none)'}`);
    [ascId, cls, ascName] = hit ? [hit[0], ...hit[1]] : [null, tagCls, 'No ascendancy'];
    stray = true;
  }
  for (const v of variants) {
    const pt = v.passiveTree || {};
    const mainIds = ids(pt.mainTree), s1 = ids(pt.set1Tree), s2 = ids(pt.set2Tree), s3 = ids(pt.set3Tree);      // set3: the Master at Arms' third weapon set (1.0)
    let ascIds = ids(pt.ascendancyTree);
    const title = ((tinfo.get(v.id) || {}).title || v.id).replace(/(?<=.)\s*\{[\d,\s]+\}\s*$/, '');
    if (!(mainIds.length || ascIds.length)) {      // (28 Dec 2026: 4 such steps of 3 guides were told nowhere)
      if (gear(ctx, v.equipment).length || gems(v.skillGems).length) problems.push(`stage "${title}" left out: the guide gives it no passive tree`);
      continue;
    }
    // no passive tree and no skills: a note in the guide, not a stage (tools/guide_to_builds.py, 20 Dec 2026)
    if (!mainIds.length && !gems(v.skillGems).length) continue;
    const mine = ascIds.filter((i) => nodes.has(i) && nodes.get(i).asc === ascId && nodes.get(i).kind !== 'ascstart').length;
    const theirs = ascIds.filter((i) => nodes.has(i) && ![undefined, null, ascId].includes(nodes.get(i).asc) && nodes.get(i).kind !== 'ascstart').map((i) => nodes.get(i).asc);
    const other = !stray && theirs.length > mine ? theirs[0] : null;
    ascIds = ascIds.filter((i) => !nodes.has(i) || nodes.get(i).asc === ascId);
    if (other) { problems.push(`stage "${title}" left out: it is a different ascendancy (${(ascOwner.get(other) || [null, other])[1]})`); continue; }
    // a 1.0 "pick one effect" option the guide lists: kept as the pick, its parent passive taken if the guide left it out
    const cids = rules.choiceIds(pt.choiceNodes, nodes);
    ascIds = ascIds.concat(rules.chosenNodes(cids, ascIds, nodes, ascId));
    const vp = rules.variantPicks(mainIds.concat(s1, s2, s3, ascIds, cids), nodes);
    const vch = Object.fromEntries(Object.entries(vp.choices).filter(([p]) => [undefined, null, ascId].includes(nodes.get(+p).asc)));
    for (const p of Object.keys(vch).map(Number)) { const lst = nodes.get(p).asc ? ascIds : mainIds; if (!lst.includes(p)) lst.push(p); }
    const unknown = mainIds.concat(s1, s2, s3, ascIds).filter((i) => !nodes.has(i) && !vp.options.has(i));
    if (unknown.length) problems.push(`stage "${title}": ${unknown.length} node ids are not on the ${(tree.meta || {}).patch || 'current'} tree (the guide is older there): ${pyList(unknown.slice(0, 8))}`);
    const mainSet = new Set(mainIds);
    const attrs = new Map();
    for (const a of pt.attributeNodes || []) if (a.attribute in ATTR && /\d/.test(a.nodeSlug || '')) attrs.set(parseInt(a.nodeSlug.replace(/\D/g, ''), 10), ATTR[a.attribute]);
    // (a passive in two or more of the weapon sets is simply always active)
    const inSets = [s1, s2, s3].map((l) => new Set(l));
    const both = new Set(s1.concat(s2, s3).filter((i) => !mainSet.has(i) && inSets.filter((x) => x.has(i)).length > 1));
    const always = uniq(mainIds.concat(sortedNums(both)));
    // Manifold Master (50042) gives a free Weapon Mastery for each weapon set, and the guide says which is whose
    // (26 Dec 2026: all three counted at once in 7 guides)
    const mastery = new Map((ascIds.includes(50042) ? (pt.ascendancyTree || {}).masteries || [] : [])
      .filter((m) => /^node-\d+$/.test(m.nodeSlug || '') && /^set[123]$/.test(m.setId || '')).map((m) => [parseInt(m.nodeSlug.slice(5), 10), +m.setId.slice(3)]));
    let alloc = always.filter((i) => nodes.has(i)).map((i) => [i, 0])
      .concat(uniq(s1).filter((i) => nodes.has(i) && !mainSet.has(i) && !both.has(i)).map((i) => [i, 1]))
      .concat(uniq(s2).filter((i) => nodes.has(i) && !mainSet.has(i) && !both.has(i)).map((i) => [i, 2]))
      .concat(uniq(s3).filter((i) => nodes.has(i) && !mainSet.has(i) && !both.has(i)).map((i) => [i, 3]))
      .concat(uniq(ascIds).filter((i) => nodes.has(i) && nodes.get(i).kind !== 'ascstart').map((i) => [i, mastery.get(i) || 0]));
    const seenIds = new Set(), clean = [];
    for (const [i, m] of alloc) {
      const n = nodes.get(i);
      if (['start', 'ascstart'].includes(n.kind) || (n.asc && n.asc !== ascId) || seenIds.has(i)) continue;
      seenIds.add(i);
      clean.push([i, rules.setOf(n, m)]);
    }
    alloc = clean;
    const gearList = gear(ctx, v.equipment).concat(coins(ctx, pt)), squire = squireGear(ctx, v.squireEquipment);
    const granted = [], anointed = [];
    for (const g of gearList) {
      const sid = (g.anoint || '').replace('anointment-', '');
      if (sid && bySid.has(sid)) { granted.push(bySid.get(sid)); anointed.push(nodes.get(bySid.get(sid)).name); g.anoint = nodes.get(bySid.get(sid)).name; }
      else if (sid && g.anoint.startsWith('anointment-')) {     // a notable 1.0 took off the tree (23 Dec 2026: said nowhere before)
        const gone = goneName(ctx, sid), note = `the guide anoints ${gone || 'a notable'}, which is no longer on the passive tree since 1.0: the anoint is free for another notable`;
        delete g.anoint;
        if (!problems.includes(note)) problems.push(note);
      }
    }
    // Megalomaniac: the notables it names, by the game's own ids (23 Dec 2026: only one that touched nothing was found before)
    const byCode = (m) => { const c = /^passive-(.+)$/.exec(m || ''); return c ? nodes.get(bySlug.get(c[1]) ?? bySlug.get(c[1].replace(/-+$/, ''))) : null; };
    for (const j of pt.jewels || []) if (j.jewelSlug === 'megalomaniac' && /\d/.test(j.nodeSlug || '')) for (const m of (j.prefixSlugs || []).concat(j.suffixSlugs || [])) {
      const n = byCode(m);
      if (n && n.kind === 'notable' && !alloc.some(([a]) => a === n.id) && !granted.includes(n.id)) granted.push(n.id);
    }
    const reach0 = (pt.jewels || []).filter((j) => /\d/.test(j.nodeSlug || '')).flatMap((j) => {
      const codes = (j.prefixSlugs || []).concat(j.suffixSlugs || []), node = parseInt(j.nodeSlug.replace(/\D/g, ''), 10);
      const k = j.jewelSlug === 'from-nothing' ? codes.map(byCode).find((n) => n && n.kind === 'keystone') : null, m = j.jewelSlug === 'controlled-metamorphosis' ? codes.map((x) => /metamorphosis-(\d+)/.exec(x)).find(Boolean) : null;
      const r = m && tree.jewelRadii[parseInt(m[1], 10) - 1];
      if (j.jewelSlug === 'controlled-metamorphosis' && !m && nodes.has(node)) return [rules.unsaidRing(node, rules.isolatedNotables(alloc, nodes, neighbours, classRoot[cls], granted, undefined, unknown), nodes, tree)].filter(Boolean);
      if (j.jewelSlug === 'from-nothing' && !k) return [rules.unsaidKeystone(rules.isolatedNotables(alloc, nodes, neighbours, classRoot[cls], granted, undefined, unknown), nodes, tree)].filter(Boolean);
      return k ? [{ kind: 'fromNothing', node: k.id, r0: 0, r1: rules.smallRadius(tree) }] : r ? [{ kind: 'ring', node, r0: r.ringInner, r1: r.ringOuter, size: parseInt(m[1], 10) - 1 }] : [];
    });
    granted.push(...rules.isolatedNotables(alloc, nodes, neighbours, classRoot[cls], granted, rules.jewelReach(reach0, nodes), unknown));
    // (one the guide also lists in a weapon set is always active: once, not in both)
    const gset = new Set(granted);
    alloc = alloc.map(([i, m]) => [i, gset.has(i) ? 0 : m]);
    for (const i of gset) if (!alloc.some(([a]) => a === i)) alloc.push([i, 0]);
    const info = tinfo.get(v.id) || {};
    const jewels = (pt.jewels || []).filter((j) => /\d/.test(j.nodeSlug || '')).map((j) => ({ node: parseInt(j.nodeSlug.replace(/\D/g, ''), 10), jewel: j.jewelSlug ?? null,
      unique: !!j.isUnique, mods: (j.prefixSlugs || []).concat(j.suffixSlugs || []) }));
    // (jewels shown with no socket, "node-": jewel_homes.js gives them one, 28 Dec 2026)
    const noSocket = (pt.jewels || []).filter((j) => j.jewelSlug && !/\d/.test(j.nodeSlug || '')).map((j) => ({ node: null, jewel: j.jewelSlug, unique: !!j.isUnique, mods: (j.prefixSlugs || []).concat(j.suffixSlugs || []) }));
    for (const j of jewels.concat(noSocket)) {
      j.name = pyTitle((j.jewel || 'jewel').split('-').join(' ')) + (j.unique ? ' (unique)' : '');
      if (!j.unique && j.mods.length) j.lines = jewelLines(ctx, j.mods);
    }
    const zones = [];
    const mainAlloc = new Set(alloc.filter(([i]) => !nodes.get(i).asc && !gset.has(i)).map(([i]) => i));
    const reach = (starts) => {
      const seen = new Set(starts), queue = [...starts];
      while (queue.length) for (const nb of neighbours.get(queue.pop()) || []) if (mainAlloc.has(nb) && !seen.has(nb)) { seen.add(nb); queue.push(nb); }
      return seen;
    };
    const own = [classRoot[cls], ...rules.startsTaken(alloc.map(([i]) => i), nodes, classRoot).map((c) => classRoot[c])];
    const seen = reach(own);
    let loose = [...mainAlloc].filter((i) => !seen.has(i)).map((i) => nodes.get(i));
    let starts = [];
    const hasSp = jewels.some((j) => j.jewel === 'split-personality');
    const otherWay = jewels.some((j) => ['from-nothing', 'controlled-metamorphosis'].includes(j.jewel));
    // (not for a tree that still takes passives the tree no longer has: an older patch's tree, loose because a link on
    // its path went, not because it grows from another start)
    if (loose.length && (hasSp || (loose.length * 2 > mainAlloc.size && !otherWay && !unknown.length))) {
      const leftOver = (o) => { const s = reach([...own, classRoot[o]]); return [...mainAlloc].filter((i) => !s.has(i)); };
      const best = minBy(Object.keys(classRoot).filter((c) => c !== cls), (c) => leftOver(c).length);
      if (leftOver(best).length < loose.length) {
        starts = [best];
        loose = leftOver(best).map((i) => nodes.get(i));
        if (hasSp) { const sp = jewels.find((j) => j.jewel === 'split-personality'); sp.name = `Split Personality (${rules.startWord(best)}'s start) (unique)`; }
        else {
          const note = `its tree grows from the ${rules.startWord(best)}'s start, which needs a Split Personality jewel; the guide does not name one`;
          if (!problems.includes(note)) problems.push(note);
        }
      }
    }
    for (const j of jewels) {
      if (j.jewel === 'from-nothing') {
        // its code is the keystone's own id in the game: "two-companions" is Trusted Kinship. By its name it was not found, and
        // the jewel then named the keystone nearest the loose passives (23 Dec 2026: 20 stages named the wrong jewel)
        const ks = rules.fromNothingKeystone(j.mods.map(byCode).find((n) => n && n.kind === 'keystone') || null, keystones, loose);
        if (ks) { zones.push({ kind: 'fromNothing', node: ks.id, r0: 0, r1: rules.smallRadius(tree) }); j.name = `From Nothing (${ks.name}) (unique)`; }
      } else if (j.jewel === 'controlled-metamorphosis') {
        const mm = j.mods.map((x) => /metamorphosis-(\d+)/.exec(x)).find(Boolean);
        let size;
        if (mm) size = parseInt(mm[1], 10) - 1;
        else if (reach0.some((z) => z.kind === 'ring' && z.node === j.node)) size = reach0.find((z) => z.kind === 'ring' && z.node === j.node).size;
        else if (nodes.has(j.node) && loose.length) {
          const roots = own.concat(starts.map((c) => classRoot[c]));
          const left = (k) => { const r = tree.jewelRadii[k]; return rules.looseWithZones(mainAlloc, nodes, neighbours, roots, [{ node: j.node, r0: r.ringInner, r1: r.ringOuter }]).size; };
          size = minBy([...Array(tree.jewelRadii.length).keys()], (k) => [left(k), k]);
        } else {
          j.name = 'Controlled Metamorphosis (the guide does not give its ring) (unique)';
          size = -1;
        }
        if (size >= 0 && size < tree.jewelRadii.length && nodes.has(j.node)) {
          const r = tree.jewelRadii[size];
          zones.push({ kind: 'ring', node: j.node, r0: r.ringInner, r1: r.ringOuter, size });
          j.name = `Controlled Metamorphosis (${r.id} ring) (unique)`;
        }
      }
    }
    // Grand Spectrum: the guide site numbers the three (none, 2, 3); the calculator tells them apart by base and line, and by the
    // number they counted for nothing (25 Dec 2026: 13% fire resistance, really 67%)
    for (const j of jewels.concat(noSocket)) if (GRAND[j.jewel]) {
      const [base, line] = GRAND[j.jewel];
      Object.assign(j, { name: 'Grand Spectrum (unique)', base, mods: [line], pob: `Rarity: UNIQUE\nGrand Spectrum\n${base}\nLimited to: 3\nImplicits: 0\n${line}` });
    }
    // what a unique jewel says, in the game's words; a code no table of the game's knows is left out
    for (const j of jewels.concat(noSocket)) if (j.unique) {
      const ks = j.jewel === 'from-nothing' && /\((.+?)\) \(unique\)/.exec(j.name);
      j.mods = ks ? [`Passives in Radius of ${ks[1]} can be Allocated without being connected to your tree`]
        : j.mods.map((m) => { const n = byCode(m); return n && n.kind === 'notable' ? `Allocates ${n.name}` : m; }).filter((m) => m && !isCode(m));
    }
    stages.push({
      zones, id: v.id, title: info.title || `Stage ${stages.length + 1}`,
      note: info.description ? lexicalText(info.description) : '',
      counts: { main: alloc.filter(([i, m]) => m === 0 && !nodes.get(i).asc && !gset.has(i)).length,
        set1: alloc.filter(([i, m]) => m === 1 && !nodes.get(i).asc).length, set2: alloc.filter(([i, m]) => m === 2 && !nodes.get(i).asc).length, ...rules.thirdSet(alloc, nodes),
        ascendancy: alloc.filter(([i]) => nodes.get(i).asc).length, granted: gset.size },
      alloc, attr: [...attrs].map(([k, a]) => [k, a]), ...(Object.keys(vch).length ? { choices: vch } : {}), granted, grantedNames: granted.map((i) => nodes.get(i).name), anoint: anointed,
      // (the weapon sets' too, as the other readers have it: until 27 Dec 2026 a guide's "take Echoing Thunder" was in none of its steps)
      notables: uniq(mainIds.concat(s1, s2, s3)).filter((i) => nodes.has(i) && ['notable', 'keystone'].includes(nodes.get(i).kind) && !gset.has(i)).map((i) => nodes.get(i).name),
      ascendancyOrder: ((pt.ascendancyTree || {}).priorityList || []).filter((p) => p.name).map((p) => p.name),
      jewels, ...(noSocket.length ? { looseJewels: noSocket } : {}), gems: gems(v.skillGems), gear: gearList, ...(squire.length ? { squireGear: squire } : {}), starts,
    });
  }
  if (!stages.length || !cls) { problemsOut.push(`${slug}: skipped (no tree or no ascendancy)`); return null; }
  const lev = (s) => String(s.id).startsWith('levelling:');
  toldVersions(ctx, stages.filter((s) => !lev(s)), state);
  if (levelling) toldVersions(ctx, stages.filter(lev), lstate);
  // a stage whose name no longer says what it holds (build_names.json "stages": the guide's name -> ours)
  const renamed = ((readJson(path.join(ctx.data, 'build_names.json'), {}) || {})[slug] || {}).stages || {};
  for (const s of stages) s.title = renamed[s.title] || s.title;
  const laddered = ladder(stages, nodes, neighbours, classRoot[cls], ascStart.get(ascId), { data: ctx.data, slug });
  for (const s of laddered) questPicks.give(ctx.site, s, quests[String(s.id || '').startsWith('levelling:') ? 1 : 0]);
  const [atlas, atlasNote] = atlasTrees(ctx.site, variants, tinfo);
  problems.push(...atlasNote);
  const build = { slug, name: doc.name || slug, class: cls, ascendancy: ascName, ascId,
    source: links.url || `https://mobalytics.gg/poe-2/builds/${slug}`, levelling, pob: links.pobb || [], video: links.youtube || [], patch: '',
    ...(starter ? { starter: true } : {}), ...(siteTags.length ? { siteTags } : {}),
    problems, stages: laddered, ...(atlas.length ? { atlas } : {}) };
  for (const st of build.stages) for (const g of [...(st.gear || []), ...(st.squireGear || [])]) g.mods = tidyMods(ctx.data, g.mods);
  fillAscOrder(build, nodes, neighbours, ascStart.get(ascId));
  return build;
}

// Python's repr of a list of ints: [1, 2, 3]
const pyList = (a) => '[' + a.join(', ') + ']';

// ---- main(only): read the named raw files, write their builds, merge them into the list -------------------------------------
function main(ctx, only) {
  const T = loadTree(ctx.site);
  const { tree, nodes, neighbours, classRoot, ascStart } = T;
  fs.mkdirSync(ctx.out, { recursive: true });
  const index = [], log = [];
  const pages = sortedText(fs.readdirSync(ctx.guides).filter((f) => f.endsWith('.html')).map((f) => f.slice(0, -5)));
  for (const slug of pages) {
    if (only && !only.has(slug)) continue;
    if (Object.values(LEVELLING).includes(slug) || slug.startsWith('_')) continue;
    const build = mobalytics(ctx, T, slug, log);
    if (!build) continue;
    writeJson(path.join(ctx.out, `${slug}.json`), build);
    index.push({ slug, name: build.name, class: build.class, ascendancy: build.ascendancy, stages: build.stages.map((s) => s.title),
      ...(build.atlas ? { atlas: build.atlas.map((t) => t.title) } : {}) });
  }
  const maxroll = require('./maxroll'), pob = require('./build_code');
  const extra = maxroll.builds(ctx, T, ladder, TIERS, points, only).concat(pob.builds(ctx, T, ladder, TIERS, points, only));
  for (const build of extra) {
    for (const st of build.stages) for (const g of st.gear || []) g.mods = tidyMods(ctx.data, g.mods);
    fillAscOrder(build, nodes, neighbours, ascStart.get(build.ascId));
    writeJson(path.join(ctx.out, `${build.slug}.json`), build);
    index.push({ slug: build.slug, name: build.name, class: build.class, ascendancy: build.ascendancy, stages: build.stages.map((s) => s.title) });
  }
  const order = tree.classes.map((c) => c.name);
  const made = index.map((e) => e.slug);
  const madeSet = new Set(made);
  const ixFile = path.join(ctx.out, 'index.json');
  const old = (fs.existsSync(ixFile) ? readJson(ixFile) : []).filter((e) => !madeSet.has(e.slug));
  const merged = sortBy(old.concat(index), (b) => [order.indexOf(b.class), b.name]);
  writeJson(ixFile, merged);
  // stages drawn on the older (0.4) tree join up on the current one (join_up.js; the same step as guide_to_builds.py's)
  // the patch each build was made for (guide_patch.js; the same step as guide_to_builds.py's), before the join-up, which
  // fills gaps with the current tree's passives
  guidePatch({ site: ctx.site, dir: ctx.out, slugs: madeSet, write: (f, x) => writeJson(f, x) });
  joinUp({ site: ctx.site, dir: ctx.out, slugs: madeSet, write: (f, x) => writeJson(f, x), log: (s) => log.push(s) });
  // a build whose guide is still on an older patch: its paths drawn again on the current tree (redraw.js; the same step)
  redraw({ site: ctx.site, dir: ctx.out, data: ctx.data, slugs: madeSet, write: (f, x) => writeJson(f, x), log: (s) => log.push(s) });
  // our own fixes to known builds, kept as data (build_fixes.js; the same step as guide_to_builds.py's)
  buildFixes({ data: ctx.data, dir: ctx.out, site: ctx.site, slugs: madeSet, write: (f, x) => writeJson(f, x), log: (s) => log.push(s) });
  // each gear line's tier, after the fixes: a fill-in (build_fixes.js) adds gear whose lines need theirs too
  gearTiers(ctx.data, ctx.out, madeSet);
  buildNames.main(ctx);
  return made;
}

module.exports = { bodyRune, runeNamed, inOrder, tierByName, byActs, main, loadTree, ladder, TIERS, points, pageState };

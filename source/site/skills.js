// The Skills panel and the Gemcutting window: working copies of the two in-game screens, built from
// the game's files (tools/build_gem_data.py, export_gem_art.py, export_gem_sounds.py).
//
// How the game does it (its own text in ClientStrings, the tables, and the 0.5 patch notes):
//   - every gem starts as an Uncut Skill, Spirit or Support Gem. Right-clicking it opens Gemcutting, where you
//     pick the gem to engrave; the gem comes out at the uncut gem's level
//   - a gem's tier is the lowest uncut level that can cut it (skills I, III ... XIII; Spirit gems IV, VIII, XIV;
//     supports I to V): "Level N Uncut Gem required to Engrave"
//   - cutting a skill you already have at a lower level upgrades it and keeps its supports ("Level 5 > Level 8", "Upgrade")
//   - the tabs down the left are the twelve gem groups plus Equipped Gems and All Gems; the box at the bottom
//     ("Filter Skills") highlights the gems that match the keywords
//   - a skill has 2 support sockets, up to 5 (Jeweller's Orbs add the 3rd, 4th and 5th)
//   - a support only goes into a skill it supports (the allowed and excluded skill types in GrantedEffects);
//     one support of a family per skill, and a Lineage support once per character
//   - Meta gems (Cast on Critical, Spellslinger, ...) hold other skill gems in their sockets
import { plain } from './plain_text.js';
import './step_levels.js';                                // StepLevels: what a step's name says about its levels
import './weapon_gems.js';                               // WeaponGems: likewise, shared with trigger_compare.js
import './overlay_stage.js';                              // OverlayStage: a plain script, shared with the overlay
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// accents off first: the guides write "Morrigans Insight" and "Oisins Oath" for Mórrigan's Insight and Oisín's Oath
const norm = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ROMAN = ['0', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX'];
const DIGIT = { 1: 'i', 2: 'ii', 3: 'iii', 4: 'iv', 5: 'v' };
// the three kinds of uncut gem; "sub" is the line under the Gemcutting title (the game's own wording)
const MODES = {
  skill: { sub: 'Skill Gems', uncut: 'Uncut Skill Gem', art: 'uncutskill', hint: 'Right Click to engrave a Skill Gem.', min: 1, max: 20, tiers: [1, 3, 5, 7, 9, 11, 13] },
  spirit: { sub: 'Persistent Buff Skill Gems', uncut: 'Uncut Spirit Gem', art: 'uncutspirit', hint: 'Right Click to engrave a Persistent Buff Skill Gem.', min: 4, max: 20, tiers: [4, 8, 14] },
  support: { sub: 'Support Gems', uncut: 'Uncut Support Gem', art: 'uncutsupport', hint: 'Right Click to engrave a Support Gem.', min: 1, max: 5, tiers: [1, 2, 3, 4, 5] },
};
const ORB = ['', '', 'Lesser Jeweller\'s Orb', 'Greater Jeweller\'s Orb', 'Perfect Jeweller\'s Orb'];
const WIDE = ['all', 'equipped', 'rec', 'valid', 'lineage', 'granted', 'skills'];
// where things sit on a row of the Skills panel, in the art's own pixels (closed row 1134 x 108, open row 1134 x 257)
const GEO = {
  shut: { big: [255, 54, 92, 58], sup: [355, 54, 92, 76, 48] },
  open: { big: [145, 181, 133, 86], sup: [327, 181, 159.5, 97, 62] },
};

const G = {
  data: null, art: null, snd: {}, byId: new Map(), byNorm: new Map(), ctx: null, cls: null, ownCat: null,
  build: null, guide: null, key: null, setup: { skills: [] }, modified: false, noPersist: false,
  expanded: new Set([0]), held: null, tipEl: null, hover: new Set(),
  cut: { mode: 'skill', tab: null, level: 20, target: null, sel: null, search: '', words: [] },
  uncut: { skill: 20, spirit: 20, support: 5 },
};

// ------------------------------------------------------------------------------------ data
export async function initSkills(ctx) {
  G.ctx = ctx;
  const get = (f) => fetch('data/' + f).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [data, art, snd, now, old, uni] = await Promise.all([get('gems.json'), get('gem_art.json'), get('gem_sounds.json'), get('lootfilter/items.json'), get('lootfilter/legacy_bases.json'), get('lootfilter/uniques.json')]);
  globalThis.WeaponGems.init(old, now, uni);
  if (!data || !art) return null;
  G.data = data; G.art = art; G.snd = snd || {};
  G.sheetW = art.cols * art.icon;
  G.hover = new Set(art.hover || []);
  for (const g of data.gems) {
    G.byId.set(g.id, g);
    const k = norm(g.name);
    if (!G.byNorm.has(k)) G.byNorm.set(k, []);
    G.byNorm.get(k).push(g);
  }
  // (a damaged one gave gems of "Level NaN")
  try { const u = JSON.parse(localStorage.getItem('poe2uncut') || '{}') || {}; for (const [k, m] of Object.entries(MODES)) if (Number.isFinite(+u[k]) && u[k] !== null) G.uncut[k] = clamp(Math.round(+u[k]), m.min, m.max); } catch { /* defaults */ }
  buildDom();
  window.addEventListener('resize', fitWindows);
  fitWindows();
  // setSetup: a named save (extras.js) puts its skills back
  // leaveGuide: skills brought in over a guide (a save, a character, a code) are kept as the page's own, not as changes to that
  // guide: they stood in its place for good (25 Dec 2026)
  return { setBuild, setClass, openPanel, openCutter, closeAll, audit, problems, state: () => G.setup, test(on) { G.noPersist = on; }, G,
    freeAgain() { G.build = null; G.guide = null; load(); },      // (the page opened again with a save over the guide)
    leaveGuide() { if (G.build) { G.build = null; G.guide = null; G.key = `poe2skills:free:${G.cls}`; } },
    setSetup(list) { otherSetup(); G.setup = { skills: safeRows(structuredClone(list)) }; G.expanded = new Set([0]); changed(); },
    // gems by name, as a guide or a build code gives them: [{ skill, supports: [...], level }]
    setFromNames(list, gear) { otherSetup(); G.setup = { skills: fromGuide({ gems: list, gear }) }; G.expanded = new Set([0]); changed(); },
    // for a build that is not on the page (a synced character's Build check, advisor.js): its skills as rows, and the
    // supports among them that do not fit; the page's own Skills list is not touched
    rowsFrom: (list, gear) => fromGuide({ gems: list, gear }),
    problemsOf(rows) { const keep = G.setup; G.setup = { skills: rows }; try { return problems(); } finally { G.setup = keep; } } };
}
// another setup takes the place of this one: the gem on the pointer and the open Gemcutting window belonged to the old one (a
// support let go of landed in the new setup's skill, and Engrave threw; 26 Dec 2026)
function otherSetup() { G.held = null; $('#heldGem').classList.remove('show'); closeCutter(); }
// kept skills made safe: a damaged row left the Skills list empty (23 Dec 2026)
// a gem's highest level: 20, and one more on a corrupted gem (the wiki's Corruption page: "Max level gems can exceed their normal
// maximum this way"). 24 Dec 2026: a character's level 21 gem was counted as 20, 11% less damage on a Spark
const TOP = 21;
const safeRows = (list) => (Array.isArray(list) ? list : []).filter((r) => r && typeof r === 'object' && (r.gem == null || typeof r.gem === 'string')).map((r) => {
  const sup = (Array.isArray(r.supports) ? r.supports : []).slice(0, 5).map((x) => (typeof x === 'string' && x && (x[0] === '?' || G.byId.has(x)) ? x : null)); while (sup.length < 5) sup.push(null);
  const o = { ...r, level: clamp(Math.round(+r.level) || 20, 1, TOP), sockets: clamp(Math.round(+r.sockets) || 2, 2, 5), supports: sup };
  // (in place: the order of the parts is what tells changed skills from the guide's)
  for (const [k, a, b] of [['quality', 1, 100], ['count', 2, 50]]) if (k in o) { if (+o[k] >= a) o[k] = Math.min(b, Math.round(+o[k])); else delete o[k]; }
  for (const k of ['minion', 'weaponSet', 'monster']) if (k in o && typeof o[k] !== 'string') delete o[k];
  if ('inner' in o && (!o.inner || typeof o.inner !== 'object' || Object.values(o.inner).some((x) => !x || typeof x !== 'object'))) delete o.inner;
  return o;
});
const gemOf = (id) => (!id ? null : G.byId.get(id) || (id[0] === '?' ? { unknown: true, name: id.slice(1), tags: [], cats: [], kind: 'support' } : null));
// the level a gem in this row's socket has: a skill in a Meta gem its own where it is known, else the Meta gem's (the calculator's rule);
// 27 Dec 2026: pointing at one showed its level 1 numbers
const levelIn = (r, id) => (r.inner && r.inner[id] && +r.inner[id].level) || r.level;
const play = (key, vol) => { if (G.snd[key]) G.ctx.play(G.snd[key], vol); };
const isOpen = (id) => $(id).classList.contains('show');
function lvEntry(g, level) {
  if (level > 20 && g.l21) return g.l21;
  let best = g.levels && g.levels[0];
  for (const e of g.levels || []) if (e.l <= level) best = e;
  return best || { l: level, s: [] };
}
// a guide's gem name -> the game's gem ("Rakiatas Flow", "Cooldown Recovery Ii", "Unleash 2")
function resolve(name, slot, parent, gear, set) {
  // a captured beast or spectre is named after the monster ("Companion: Quadrilla", "Spectre: Powered Zealot"):
  // the gem is Tame Beast or Bind Spectre
  if (/^companion:/i.test(name)) name = 'Tame Beast';
  else if (/^(spectre:|summon spectre$)/i.test(name)) name = 'Bind Spectre';
  const k = norm(name);
  let list = G.byNorm.get(k);
  if (!list) { const m = k.match(/^(.*?)(\d)$/); if (m) list = G.byNorm.get(m[1] + (DIGIT[m[2]] || '')) || G.byNorm.get(m[1]); }
  if (!list) return null;
  const score = (g) => (slot === 'support' ? (g.kind === 'support' ? 8 : (parent && parent.meta ? 4 : 0)) : (g.kind !== 'support' ? 8 : -99))
    + (g.cats.length ? 2 : 0) + (g.soon ? 0 : 1);
  const best = (gear && slot === 'skill' && list.length > 1 && globalThis.WeaponGems.byWeapon(list, gear, set)) || [...list].sort((a, b) => score(b) - score(a))[0];
  return score(best) < 0 ? null : best;
}
function fromGuide(stage) {
  return (stage.gems || []).map((s) => {
    const gem = resolve(s.skill, 'skill', null, stage.gear, s.weaponSet);
    const sup = (s.supports || []).slice(0, 5).map((n) => { const x = resolve(n, 'support', gem); return x ? x.id : '?' + n; });
    const sockets = clamp(sup.length, 2, 5);
    while (sup.length < 5) sup.push(null);
    // the beast or spectre a guide names ("Companion: Diretusk Boar"): the row shows the gem that captures it, and the

    const minion = /^(companion|spectre):\s*(.+)$/i.exec(s.skill || '');
    // quality and count: the gem's quality and how many of it are kept up, as a the calculator file gives them (they
    // change Spirit cost and damage); sent to the engine as they are
    // the level: the guide's, never above what a character of the stage's levels can use (nor under the gem's own tier);
    // a skill with no level need (Pinnacle of Power, from a passive) as the guide has it
    const level = gem && gem.levels && !gem.levels.some((e) => e.req) ? s.level || 20 : Math.max(globalThis.OverlayStage.gemLevel(stage.title, s.level), Math.min(s.level || 20, (gem && gem.tier) || 1));
    return { gem: gem ? gem.id : '?' + s.skill, level: clamp(!stage.title && s.level > 20 ? s.level : level, 1, stage.title && s.level > TOP ? 20 : TOP), sockets, supports: sup,
      ...(s.quality ? { quality: s.quality } : {}), ...(s.count > 1 ? { count: s.count } : {}),
      // the only weapon set the guide uses the skill with ("set1" ...): the engine works it out with that set
      ...(/^set[123]$/.test(s.weaponSet || '') ? { weaponSet: s.weaponSet } : {}),
      // a skill inside this gem has a level and quality of its own (Spark in Spell Totem), held to the step's level like the gem's
      ...(s.inner ? { inner: Object.fromEntries((s.supports || []).slice(0, 5).map((n, i) => [sup[i], s.inner[n]]).filter(([id, x]) => id && x)
        .map(([id, x]) => [id, { ...x, level: stage.title ? Math.min(x.level || 20, Math.max(1, globalThis.OverlayStage.gemLevel(stage.title, x.level || 20))) : x.level || 20 }])) } : {}),
      // (monster: which of the monsters of that name it is, from a character or a build code; 26 Dec 2026)
      ...(minion && !/\{\d\}/.test(minion[2]) ? { minion: s.skill, ...(s.monster ? { monster: s.monster } : {}) } : {}) };
  });
}

// ------------------------------------------------------------------------------------ rules
function evalTypes(list, types) {
  if (!list || !list.length) return null;
  const st = [];
  for (const t of list) {
    if (t === 'AND') { const b = st.pop(), a = st.pop(); st.push(!!(a && b)); }
    else if (t === 'OR') { const b = st.pop(), a = st.pop(); st.push(!!(a || b)); }
    else if (t === 'NOT') st.push(!st.pop());
    else st.push(types.has(t));
  }
  return st.some(Boolean);
}
// what a support needs may come from the skill or from what its minions use (MinionActiveSkillTypes), unless the support
// has the game's IgnoreMinionTypes; what it rules out is looked for in the skill alone (the calculator's rule, CalcTools.lua)
const supports = (sup, types, minion) => evalTypes(sup.allowed, minion && minion.size && !sup.noMinion ? new Set([...types, ...minion]) : types) !== false
  && evalTypes(sup.excluded, types) !== true;
// can this Meta gem hold this skill gem? (the lists of its support half: Cast on Critical takes spells that can be triggered, Blasphemy
// curses, Pounce a Mark; 27 Dec 2026: any skill went into any of them, and the "Skill Gems" tab offered all of them)
const canHold = (parent, g) => !!parent.meta && (!parent.holds || [g.bound || g, ...(g.parts || [])].some((x) => supports(parent.holds, new Set(x.types || []), new Set(x.minionTypes || []))));
// does this support work in this row? (the row's other supports can add skill types)
function fits(sup, row, skip) {
  const parent = gemOf(row.gem);
  if (!parent || parent.unknown || sup.unknown) return true;
  const extra = [];
  row.supports.forEach((id, j) => { const o = j !== skip && gemOf(id); if (o && o.added) extra.push(...o.added); });
  // a gem can hold more than one skill (Wind Dancer and its Gale Force): fitting any one of them is enough
  // Tame Beast and Bind Spectre are checked as the skill they become once a monster is bound
  const own = parent.bound || parent;
  const sets = [[own.types || [], own.minionTypes], ...(parent.parts || []).map((x) => [x.types, x.minionTypes])].map(([t, m]) => [new Set([...t, ...extra]), new Set(m || [])]);
  // a Meta gem's supports also count when they fit a skill socketed in it (0.5 patch notes, the "All Valid" tab)
  // (with that skill's other parts: Repulsion's blast in Blasphemy, Explosive Shot's own shot in Projected Mirage)
  // what the Meta gem makes of it counts too: "triggered" in Cast on Critical, but "used by a totem" in Spell Totem (27 Dec 2026)
  const made = (parent.holds && parent.holds.added) || ['Triggered'];
  if (parent.meta) row.supports.forEach((id) => { const o = gemOf(id); if (o && o.kind !== 'support' && o.types) for (const x of [o, ...(o.parts || [])]) sets.push([new Set([...x.types, ...extra, ...made]), new Set(x.minionTypes || [])]); });
  return sets.some(([t, m]) => supports(sup, t, m));
}
// null when the gem may go into row i socket j, else the reason it may not (the game's own messages where it has one)
function cannotSocket(id, i, j) {
  const g = gemOf(id), row = G.setup.skills[i], parent = row && gemOf(row.gem);
  if (!g || !row || g.unknown || !parent || parent.unknown) return null;
  if (g.kind !== 'support') return !parent.meta ? 'Only a Meta gem holds other skill gems' : canHold(parent, g) ? null : `${parent.name} cannot hold this skill`;
  if (parent.noSupport) return `${parent.name} cannot be supported`;
  for (let k = 0; k < 5; k++) {
    const o = k !== j && gemOf(row.supports[k]);
    if (!o || o.unknown) continue;
    if (o.id === g.id) return 'This Support Gem is already socketed in this skill';
    if (o.family && g.family && o.family.some((f) => g.family.includes(f))) return `Another support of the same kind (${o.name}) is socketed in this skill`;
  }
  // (the Build check's own two limits, support_works.js audit: a support that reserves Spirit once over all skills, a lineage support
  // three times with Solus Ipse; the panel had the first nowhere and painted Solus Ipse's copies red, 26 Dec 2026)
  const copies = G.setup.skills.reduce((n, r, ri) => n + r.supports.filter((s, sj) => s === g.id && !(ri === i && sj === j)).length, 0);
  if (copies && g.spirit) return 'It reserves Spirit, and the game allows one copy across all skills';
  if (g.lineage && copies < (G.ctx.worn && G.ctx.worn('Solus Ipse') ? 3 : 1)) { if (!fits(g, row, j)) return 'Not Supported'; return null; }
  if (g.lineage && G.setup.skills.some((r, ri) => r.supports.some((s, sj) => s === g.id && !(ri === i && sj === j)))) return 'Your character is already using this Support Gem';
  if (!fits(g, row, j)) return 'Not Supported';
  return null;
}

// ------------------------------------------------------------------------------------ which skills
function setClass(name) {
  G.cls = name;
  const cat = G.data.categories.find((c) => c.class === name);
  G.ownCat = cat ? cat.id : G.data.categories[0].id;
  if (!G.build) load();
}
function setBuild(b, i) {
  dropHeld(true);
  G.build = b ? { slug: b.slug, i, title: b.stages[i].title, id: b.stages[i].id, ours: !!b.stages[i].insteadOf } : null;
  G.guide = b ? fromGuide(b.stages[i]) : null;
  load();
}
function load() {
  G.key = G.build ? `poe2skills:${G.build.slug}:${G.build.i}` : `poe2skills:free:${G.cls}`;
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(G.key) || 'null'); } catch { /* use the guide */ }
  // edits are kept by the step's place in the list: ones made on another step that stood there (a step since replaced) are not this one's
  if (saved && G.build && (saved.of ? saved.of !== G.build.id : G.build.ours)) saved = null;
  G.held = null; $('#heldGem').classList.remove('show');
  G.setup = { skills: saved && Array.isArray(saved.skills) ? safeRows(saved.skills) : structuredClone(G.guide || []) };
  G.modified = !!(saved && Array.isArray(saved.skills));
  G.expanded = new Set([0]);
  closeCutter();
  renderAll();
}
function keep() {
  const same = JSON.stringify(G.setup.skills) === JSON.stringify(G.guide || []);
  G.modified = !same;
  if (!G.noPersist) { if (same) localStorage.removeItem(G.key); else { try { localStorage.setItem(G.key, JSON.stringify(G.build && G.build.id ? { ...G.setup, of: G.build.id } : G.setup)); } catch { G.ctx.toast('These skills could not be kept: the storage is full (delete some saves or grabbed builds)'); } } }
}
function changed() { keep(); renderAll(); }
// how many of a row's minions hold Spirit: a pack or Raging Spirits hold it once however many there are ("MultipleReservation": each),
// and the first two Skeletal Warriors a sceptre gives none ("First 2 minions summoned have no base spirit reservation")
const holds = (g, r) => ((g.types || []).includes('MultipleReservation') ? Math.max(0, (r.count || 1) - (/SkeletalWarriorWeaponSkill$/.test(g.id) ? 2 : 0)) : 1);
const spiritUsed = () => G.setup.skills.reduce((n, r) => { const g = gemOf(r.gem); return n + (g && g.levels && !r.off ? (lvEntry(g, r.level).spirit || 0) * holds(g, r) : 0); }, 0);
// the game: "You can socket one Support Gem per 5 points in the corresponding Attribute" (red Strength, green Dexterity, blue Intelligence)
function supportNeeds() {
  const n = { str: 0, dex: 0, int: 0 };
  for (const r of G.setup.skills) for (const id of r.supports) { const s = gemOf(id); if (s && s.kind === 'support' && n[s.colour] != null) n[s.colour] += 5; }
  return n;
}

// ------------------------------------------------------------------------------------ drawing
function icon(g, size, cls = '') {
  const at = g && g.icon && G.art.at[g.icon];
  if (!at) return `<i class="gi none ${cls}" style="width:${size}px;height:${size}px"></i>`;
  const k = size / G.art.icon;
  return `<i class="gi ${cls}" style="width:${size}px;height:${size}px;background-size:${G.sheetW * k}px auto;background-position:${-at[0] * k}px ${-at[1] * k}px"></i>`;
}
function buildDom() {
  const add = (id, html) => { const d = document.createElement('div'); d.id = id; d.innerHTML = html; document.body.appendChild(d); return d; };
  add('skWin', `<div class="z"><div class="fill"></div><div class="title">Skills</div><button class="winClose" data-act="close">&#10005;</button>
    <div class="list"></div><div class="info"></div><div class="foot"><span class="tray"></span><span class="btnsR"></span></div></div>`);
  add('gcWin', `<div class="z"><div class="tabs"></div><div class="main"><div class="gcTitle">Gemcutting</div><div class="gcSub"></div>
    <button class="winClose" data-act="close">&#10005;</button><div class="body"></div><div class="selBar"></div>
    <div class="search" title="Filter Skills: highlights the gems that match the keywords. Several words: put a space between them. &quot;Arctic Armour&quot; in quotes is one keyword. Ctrl + F jumps here."><b>&#9906;</b><input placeholder="Type keywords here..." autocomplete="off" spellcheck="false"><b data-act="clear">&#10006;</b></div></div></div>`);
  add('gemTip', '');
  add('heldGem', '');
  const sk = $('#skWin'), gc = $('#gcWin'), list = $('#skillList');
  sk.addEventListener('click', panelClick);
  sk.addEventListener('contextmenu', panelRight);
  sk.addEventListener('wheel', (e) => {
    const lv = e.target.closest('.lv'), un = e.target.closest('.uncutGem');
    if (lv) { e.preventDefault(); setLevel(+lv.closest('.skRow').dataset.i, e.deltaY < 0 ? 1 : -1); }
    else if (un) { e.preventDefault(); setUncut(un.dataset.mode, e.deltaY < 0 ? 1 : -1); }
  }, { passive: false });
  gc.addEventListener('click', cutterClick);
  gc.addEventListener('dblclick', (e) => { const gem = e.target.closest('[data-gem]'); if (gem && G.cut.sel === gem.dataset.gem) engrave(); });
  gc.addEventListener('contextmenu', (e) => e.preventDefault());
  $('#gcWin input').addEventListener('input', (e) => { setSearch(e.target.value); renderCutBody(); });
  if (list) list.addEventListener('click', (e) => {
    const row = e.target.closest('.sk'), act = e.target.closest('[data-act]');
    if (row) { G.expanded.add(+row.dataset.i); openPanel(); const el = $(`#skWin .skRow[data-i="${row.dataset.i}"]`); if (el) el.scrollIntoView({ block: 'nearest' }); }
    else if (act && act.dataset.act === 'open') { if (isOpen('#skWin')) closeAll(); else openPanel(); }
    else if (act && act.dataset.act === 'cut') { if (isOpen('#gcWin')) closeCutter(); else openCutter('skill', { i: -1, j: null }); }
  });
  for (const el of [sk, gc, list]) if (el) { el.addEventListener('mouseover', tipOver); el.addEventListener('mousemove', tipMove); el.addEventListener('mouseout', tipOut); }
  drag(sk, '.title'); drag(gc, '.gcTitle');
  // a gem picked up goes back when anything else on the page is used (27 Dec 2026: a save made while it was carried was made without it)
  window.addEventListener('pointerdown', (e) => { if (G.held && G.held.i >= 0 && !(e.target.closest && e.target.closest('#skWin, #gcWin'))) dropHeld(); }, true);
  window.addEventListener('pagehide', () => dropHeld(true));
  window.addEventListener('pointermove', (e) => { if (G.held) { const h = $('#heldGem'); h.style.left = e.clientX + 'px'; h.style.top = e.clientY + 'px'; } });
  // (Enter on another button presses that one: on the cross it engraved the gem first, 28 Dec 2026)
  const elsewhere = (t) => { const b = t && t.closest && t.closest('button, a, [role="button"], summary, select'); return !!b && b.dataset.gem !== G.cut.sel && b.dataset.act !== 'engrave'; };
  window.addEventListener('keydown', (e) => {
    if (isOpen('#gcWin') && e.ctrlKey && e.key.toLowerCase() === 'f') { e.preventDefault(); $('#gcWin input').focus(); return; }
    if (isOpen('#gcWin') && e.key === 'Enter' && G.cut.sel && !elsewhere(e.target)) { e.preventDefault(); e.stopImmediatePropagation(); engrave(); return; }
    if (e.key !== 'Escape') return;
    if (G.held) dropHeld();
    else if (isOpen('#gcWin')) closeCutter();
    else if (isOpen('#skWin')) closeAll();
    else return;
    e.stopImmediatePropagation(); e.preventDefault();
  }, true);
}
function drag(win, handle) {
  $(handle, win).addEventListener('pointerdown', (e) => {
    const r = win.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    const move = (ev) => { win.style.left = clamp(ev.clientX - dx, -r.width + 80, innerWidth - 80) + 'px'; win.style.top = clamp(ev.clientY - dy, 0, innerHeight - 40) + 'px'; win.style.right = 'auto'; };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  });
}
function fitWindows() {
  document.documentElement.style.setProperty('--skz', clamp((innerHeight - 20) / 1582, 0.3, 0.48).toFixed(3));
  document.documentElement.style.setProperty('--gcz', clamp(Math.min((innerHeight - 12) / 1971, (innerWidth - 30) / 2062), 0.22, 0.56).toFixed(3));
}
function renderAll() {
  renderList();
  if (isOpen('#skWin')) renderPanel();
  if (isOpen('#gcWin')) { renderCutTabs(); renderCutBody(); }
}
// the gem pointed at was drawn anew: its pop-up goes on with the one now under the pointer, or goes away (27 Dec 2026: after Undo or
// another step it stayed on the screen with a gem that was no longer there)
function retip() {
  if (!G.tipEl || G.tipEl.isConnected) return;
  const { clientX, clientY } = G.at || {}, el = G.at && document.elementFromPoint(clientX, clientY), on = el && el.closest('[data-tip], [data-uncut]');
  hideTip();
  if (on && on.closest('#skWin, #gcWin, #skillList')) tipOver({ target: on, clientX, clientY });
}

// the short list in the left column
function renderList() {
  const el = $('#skillList'); if (!el) return;
  const rows = G.setup.skills, sp = spiritUsed();
  el.innerHTML = `<div class="head"><span title="${G.modified ? 'You have changed these skills' : ''}">Skills${G.modified ? ' *' : ''}</span><span><button data-act="open" title="The Skills panel: every skill, its support sockets and levels">Skills</button> <button data-act="cut" title="The Gemcutting window: engrave a new skill gem">Gemcutting</button><button class="bpClose" title="Close the skills">&#10005;</button></span></div>`
    + (rows.length ? rows.map((r, i) => {
      const g = gemOf(r.gem);
      const sups = r.supports.map((id, j) => (id ? `<span data-tip="${esc(id)}" data-lv="${levelIn(r, id)}" data-row="${i}" data-j="${j}">${icon(gemOf(id), 20, 'round')}</span>` : '')).join('');
      return `<div class="sk" data-i="${i}"><span data-tip="${esc(r.gem)}" data-lv="${r.level}">${icon(g, 34)}</span><div style="min-width:0"><div class="nm">${esc(g ? g.name : '?')} <small>${r.level}</small></div><div class="sups">${sups}</div></div></div>`;
    }).join('') : `<div class="empty">No skills yet. Open Gemcutting to engrave some${G.build ? '' : ', or pick a build above'}.</div>`)
    + (sp ? `<div class="spirit" title="What the skill gems reserve by themselves. Some supports reserve more: Build Stats has the whole number.">Spirit reserved by the skill gems: ${sp}</div>` : '');
  retip();
}

// the Skills panel
function sock(geo, n, cls, inner, attrs) {
  const [x, y, pitchOrSize, size] = geo, cx = n == null ? x : x + pitchOrSize * n, s = n == null ? pitchOrSize : size;
  return `<div class="sock ${cls}" style="left:${cx - s / 2}px;top:${y - s / 2}px;width:${s}px;height:${s}px" ${attrs}>${inner}</div>`;
}
function rowHtml(r, i) {
  const g = gemOf(r.gem), open = G.expanded.has(i), geo = open ? GEO.open : GEO.shut, e = g && g.levels ? lvEntry(g, r.level) : {};
  const reserves = !!e.spirit;
  let h = `<div class="skRow ${open ? 'open' : ''} ${g && g.kind === 'spirit' ? 'spiritGem' : ''} ${r.off ? 'off' : ''}" data-i="${i}"><div class="bar" data-act="toggle"></div>`;
  h += `<div class="sq" data-act="toggle" data-tip="${esc(r.gem)}" data-lv="${r.level}"${reserves ? ` data-how="Right Click to ${r.off ? 'activate' : 'deactivate'} (it reserves ${e.spirit} Spirit while active)"` : ''}>${icon(g, 86)}</div>`;
  h += `<div class="nm" data-act="toggle"><span>${esc(g ? g.name : '?')}</span><small>${esc((g && g.tags || []).slice(0, 4).join(', '))}${e.spirit ? ` &middot; ${r.off ? 'not active' : e.spirit + ' Spirit'}` : ''}</small></div>`;
  h += `<div class="lv" title="The gem's level (wheel, or the arrows)"><b data-act="lv-">&#9666;</b><span>Level ${r.level}</span><b data-act="lv+">&#9656;</b></div><div class="x" data-act="del" title="Remove this skill">&#10005;</div>`;
  h += sock(geo.big, null, 'big full', icon(g, geo.big[3], 'round'), `data-act="big" data-tip="${esc(r.gem)}" data-lv="${r.level}" data-how="Click to engrave a different gem here. Right-click removes the skill."`);
  for (let j = 0; j < 5; j++) {
    const id = r.supports[j], s = gemOf(id), tgt = G.cut.target && isOpen('#gcWin') && G.cut.target.i === i && G.cut.target.j === j ? ' target' : '';
    if (j >= r.sockets) h += sock(geo.sup, j, 'sup locked', '', `data-act="sup" data-j="${j}" title="Add this socket (${ORB[j]})"`);
    else if (!s) h += sock(geo.sup, j, 'sup' + tgt, '', `data-act="sup" data-j="${j}" title="Empty support socket: click to engrave a support${j === r.sockets - 1 && j > 1 ? ', right-click to take the socket away' : ''}"`);
    else {
      const bad = cannotSocket(id, i, j);
      h += sock(geo.sup, j, `sup full ${s.colour || ''}${bad ? ' bad' : ''}${tgt}`, icon(s, geo.sup[4], 'round') + '<span class="ring"></span>',
        `data-act="sup" data-j="${j}" data-tip="${esc(id)}" data-lv="${levelIn(r, id)}" data-row="${i}" data-how="Click to pick it up and move it. Shift-click to engrave another. Right-click removes it."`);
    }
  }
  return h + '</div>';
}
function renderPanel() {
  const list = $('#skWin .list'), top = list.scrollTop;
  list.innerHTML = G.setup.skills.map(rowHtml).join('') + '<div class="skAdd" data-act="add">+ Engrave a skill gem</div>';
  list.scrollTop = top;
  const need = supportNeeds();
  $('#skWin .info').innerHTML = `<span title="The game lets you socket one support per 5 points of its attribute, counted over every skill. This is what these supports need.">Supports need <b class="str">${need.str} Str</b> <b class="dex">${need.dex} Dex</b> <b class="int">${need.int} Int</b></span> &middot; ${G.setup.skills.length} skill${G.setup.skills.length === 1 ? '' : 's'} &middot; Spirit reserved by the skill gems: <b>${spiritUsed()}</b>`;
  // the uncut gems: what you would right-click in the game's inventory to open Gemcutting
  $('#skWin .tray').innerHTML = Object.entries(MODES).map(([k, m]) => `<span class="uncutGem" data-act="uncut" data-mode="${k}" data-uncut="${k}">
      <i style="background-image:url(art/gemui/${m.art}.webp)"></i><span><b data-act="un-">&#9666;</b><em>${G.uncut[k]}</em><b data-act="un+">&#9656;</b></span></span>`).join('');
  $('#skWin .btnsR').innerHTML = (G.setup.skills.length ? `<button data-act="fold">${G.expanded.size ? 'Close all' : 'Open all'}</button> ` : '')
    + (G.modified && G.guide ? '<button data-act="reset" title="Back to the skills in the guide">Guide\'s skills</button>' : (G.modified ? '<button data-act="reset">Clear</button>' : ''));
  retip();
}
function openPanel() { $('#skWin').classList.add('show'); renderPanel(); }
function closeAll() { dropHeld(true); closeCutter(); $('#skWin').classList.remove('show'); hideTip(); }
function setLevel(i, d) {
  // (never under the lowest level the gem can have, its tier; one a guide has lower stays until it is raised)
  const r = G.setup.skills[i], g = gemOf(r.gem), v = clamp(r.level + d, Math.min(r.level, (g && g.tier) || 1), TOP);
  if (v === r.level) return;
  r.level = v; play('select', 0.35); changed();
}
function setUncut(mode, d) {
  const m = MODES[mode], v = clamp(G.uncut[mode] + d, m.min, m.max);
  if (v === G.uncut[mode]) return;
  G.uncut[mode] = v;
  if (!G.noPersist) try { localStorage.setItem('poe2uncut', JSON.stringify(G.uncut)); } catch { /* storage full */ }
  play('uncut', 0.4);
  if (isOpen('#gcWin') && G.cut.mode === mode) { G.cut.level = v; G.cut.sel = null; }
  renderAll();
}
// a skill's row slides open and shut as every drop-down does (slide.css; the panel is drawn anew, so the row grows from its old height)
function slideRows(was) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const el of document.querySelectorAll('#skWin .skRow')) {
    const i = +el.dataset.i, open = G.expanded.has(i); if (was.has(i) === open) continue;
    el.animate([{ height: open ? '108px' : '257px', clipPath: 'inset(0)' }, { height: open ? '257px' : '108px', clipPath: 'inset(0)' }], { duration: 300, easing: 'ease' });
  }
}
function panelClick(e) {
  const a = e.target.closest('[data-act]'); if (!a) return;
  const act = a.dataset.act, rowEl = a.closest('.skRow'), i = rowEl ? +rowEl.dataset.i : -1, r = G.setup.skills[i];
  if (act === 'close') return closeAll();
  if (G.held && act !== 'sup') return dropHeld();
  const was = new Set(G.expanded);
  if (act === 'toggle') { if (G.expanded.has(i)) G.expanded.delete(i); else G.expanded.add(i); play('tab', 0.5); renderPanel(); slideRows(was); }
  else if (act === 'fold') { if (G.expanded.size) G.expanded.clear(); else G.setup.skills.forEach((_, k) => G.expanded.add(k)); play('tab', 0.5); renderPanel(); slideRows(was); }
  else if (act === 'lv-' || act === 'lv+') setLevel(i, act === 'lv+' ? 1 : -1);
  else if (act === 'un-' || act === 'un+') setUncut(a.closest('.uncutGem').dataset.mode, act === 'un+' ? 1 : -1);
  else if (act === 'uncut') openCutter(a.dataset.mode, { i: -1, j: null });
  else if (act === 'del') removeRow(i);
  else if (act === 'add') openCutter('skill', { i: -1, j: null });
  else if (act === 'reset') { if (confirm(G.guide ? 'Put back the skills from the guide?' : 'Clear every skill?')) { G.setup.skills = structuredClone(G.guide || []); play('skillMove'); changed(); } }
  else if (act === 'big') { const g = gemOf(r.gem); openCutter(g && g.kind === 'spirit' ? 'spirit' : 'skill', { i, j: null }); }
  else if (act === 'sup') {
    const j = +a.dataset.j;
    if (G.held) return placeHeld(i, j);
    if (j >= r.sockets) { r.sockets = j + 1; play('uncut'); G.ctx.toast(`Socket added (${ORB[j]})`); changed(); }
    else if (!r.supports[j] || e.shiftKey) openCutter('support', { i, j });
    else { G.held = { id: r.supports[j], i, j, own: (r.inner || {})[r.supports[j]] }; r.supports[j] = null; showHeld(e); play(gemOf(G.held.id).kind === 'support' ? 'supportMove' : 'skillMove'); hideTip(); renderAll(); }
  }
}
function panelRight(e) {
  e.preventDefault();
  if (G.held) return dropHeld();
  const a = e.target.closest('[data-act]'); if (!a) return;
  const rowEl = a.closest('.skRow'), i = rowEl ? +rowEl.dataset.i : -1, r = G.setup.skills[i];
  const un = a.closest('.uncutGem');
  if (un) openCutter(un.dataset.mode, { i: -1, j: null });      // as in the game: right-click the uncut gem
  else if (e.target.closest('.sq') && r && gemOf(r.gem) && gemOf(r.gem).levels && lvEntry(gemOf(r.gem), r.level).spirit) {
    if (r.off) delete r.off; else r.off = true;                  // as in the game: "Right Click to activate"
    play('skillEquip', 0.5); hideTip(); changed();
  }
  else if (a.dataset.act === 'big') removeRow(i);
  else if (a.dataset.act === 'sup') {
    const j = +a.dataset.j;
    if (r.supports[j]) { r.supports[j] = null; play('supportMove'); hideTip(); changed(); }
    else if (j === r.sockets - 1 && j > 1) { const t = G.cut.target; if (t && t.i === i && t.j === j) closeCutter(); r.sockets = j; changed(); }      // (Gemcutting open for it put a gem in no socket)
  }
}
function removeRow(i) {
  const g = gemOf(G.setup.skills[i].gem);
  G.setup.skills.splice(i, 1);
  G.expanded = new Set([...G.expanded].filter((k) => k !== i).map((k) => (k > i ? k - 1 : k)));
  closeCutter(); play('skillMove'); hideTip();
  G.ctx.toast(`${g ? g.name : 'Skill'} removed`);
  changed();
}
// a gem picked up from a socket (or just engraved) rides on the pointer until it is put down
function showHeld(e) {
  const h = $('#heldGem'); h.innerHTML = icon(gemOf(G.held.id), 46, 'round'); h.classList.add('show');
  if (e) { h.style.left = e.clientX + 'px'; h.style.top = e.clientY + 'px'; }
}
function dropHeld(quiet) {
  if (!G.held) return;
  const { id, i, j } = G.held, r = G.setup.skills[i];
  if (r && !r.supports[j]) { r.supports[j] = id; keep(); }      // (a change made while it was carried was kept without it, 24 Dec 2026)
  else if (!quiet && i < 0) G.ctx.toast(`${gemOf(id).name} put away`);
  G.held = null; $('#heldGem').classList.remove('show');
  if (!quiet) { play('supportMove'); renderAll(); }
}
function placeHeld(i, j) {
  const r = G.setup.skills[i], h = G.held;
  if (j >= r.sockets) return G.ctx.toast('That socket is not there yet: put the gem down, then click the socket to add it');
  const there = r.supports[j];
  r.supports[j] = null;
  const why = cannotSocket(h.id, i, j);
  if (why) { r.supports[j] = there; return G.ctx.toast(why); }
  r.supports[j] = h.id;
  if (h.own && h.i !== i) r.inner = { ...r.inner, [h.id]: h.own };        // (a skill moved to another Meta gem keeps its level and quality)
  const g = gemOf(h.id);
  G.held = null; $('#heldGem').classList.remove('show');
  if (there) {
    const from = G.setup.skills[h.i];
    const own = (r.inner || {})[there];
    if (from && !from.supports[h.j] && !cannotSocket(there, h.i, h.j)) { from.supports[h.j] = there; if (own && from !== r) from.inner = { ...from.inner, [there]: own }; }
    else { G.held = { id: there, i: -1, j: 0, own }; showHeld(); }       // (no way back for it: let go of, it is put away; 24 Dec 2026, it went into the first skill's socket all the same)
  }
  play(g.lineage ? 'lineageEquip' : g.kind === 'support' ? 'supportEquip' : 'skillEquip');
  changed();
}

// ------------------------------------------------------------------------------------ Gemcutting
// Order inside a tier, worked out from the game's Elemental tab: no element first, then fire, cold, lightning;
// a gem of several elements sits at their middle (Snap after Frostbolt, before Arc); ties keep the data's order.
function element(g) {
  const r = ['Fire', 'Cold', 'Lightning', 'Chaos'].map((t, k) => (g.tags.includes(t) ? k + 1 : 0)).filter(Boolean);
  return r.length ? r.reduce((a, b) => a + b, 0) / r.length : 0;
}
const targetRow = () => { const t = G.cut.target; return t && t.j != null ? G.setup.skills[t.i] : null; };
function openCutter(mode, target) {
  const row = G.setup.skills[target.i], parent = row && gemOf(row.gem), m = MODES[mode];
  G.cut = { mode, target, sel: null, search: '', words: [], tab: G.ownCat, level: clamp(G.uncut[mode], m.min, m.max) };
  if (target.j != null) G.cut.tab = parent && parent.recommended && parent.recommended.length ? 'rec' : 'valid';
  else if (parent && parent.cats && parent.cats.length && !parent.cats.includes(G.ownCat)) G.cut.tab = parent.cats[0];
  $('#gcWin input').value = '';
  $('#gcWin').classList.add('show');
  play('open');
  renderCutTabs(); renderCutBody();
  $('#gcWin .body').scrollTop = 0;
  if (isOpen('#skWin')) renderPanel();
}
function closeCutter() {
  if (!isOpen('#gcWin')) return;
  $('#gcWin').classList.remove('show'); G.cut.target = null; hideTip();
  if (isOpen('#skWin')) renderPanel();
}
function equippedIds() { const s = new Set(); for (const r of G.setup.skills) { s.add(r.gem); for (const id of r.supports) if (id) s.add(id); } return s; }
// the "Filter Skills" box: keywords split on spaces, "quoted text" is one keyword, each may be a regular expression
function setSearch(text) {
  G.cut.search = text.trim();
  G.cut.words = (G.cut.search.replace(/[\u2018\u2019]/g, "'").match(/"[^"]*"|\S+/g) || []).map((w) => w.replace(/^"|"$/g, '')).filter(Boolean)
    .map((w) => { try { return new RegExp(w, 'i'); } catch { return new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); } });
}
const matches = (g) => { const hay = `${g.name} ${g.tags.join(' ')} ${g.desc || g.text || ''}`; return G.cut.words.every((w) => w.test(plain(hay))); };
function cutList() {
  const c = G.cut, row = targetRow(), parent = row && gemOf(row.gem);
  // what no uncut gem makes: lineage supports drop, and items and ascendancies grant skills (26 Dec 2026: one taken out of a guide's
  // skill could only come back with all of the guide's skills). In a Meta gem's socket: the skill gems it can hold
  if (c.tab === 'lineage') return G.data.gems.filter((g) => g.lineage && g.get && !cannotFit(g)).sort((a, b) => a.name.localeCompare(b.name));
  if (c.tab === 'granted') return G.data.gems.filter((g) => g.kind === c.mode && !g.cats.length && g.get).sort((a, b) => a.name.localeCompare(b.name));
  if (c.tab === 'skills') return G.data.gems.filter((g) => g.kind !== 'support' && (g.cats.length || g.rune) && !g.soon && !g.meta && !cannotFit(g));
  let list = G.data.gems.filter((g) => g.kind === c.mode && g.cats.length);
  if (c.tab === 'equipped') { const eq = equippedIds(); list = list.filter((g) => eq.has(g.id)); }
  else if (c.tab === 'all') list = list.filter((g) => !g.soon);
  else if (c.tab === 'rec') { const rec = new Set((parent && parent.recommended) || []); list = list.filter((g) => rec.has(g.id)); }
  else if (c.tab === 'valid') list = list.filter((g) => !g.soon && !cannotFit(g));
  else list = list.filter((g) => g.cats.includes(c.tab));
  return list;
}
// a support that can never go in the chosen skill (leaving out "already socketed" and the like)
function cannotFit(g) {
  const t = G.cut.target, row = targetRow();
  if (!row) return false;
  const parent = gemOf(row.gem) || {};
  return g.kind === 'support' ? !!parent.noSupport || !fits(g, row, t.j) : !canHold(parent, g);
}
// what the game would say about engraving this gem right now
function cellState(g) {
  const c = G.cut, t = c.target;
  if (g.soon) return { can: false, warn: 'Coming soon: this gem is not in the game yet' };
  if (g.kind === c.mode && g.tier > c.level) return { can: false, warn: `Level ${g.tier} Uncut Gem required to Engrave` };
  if (t.j != null) { const why = cannotSocket(g.id, t.i, t.j); return why ? { can: false, warn: why, unfit: true } : { can: true }; }
  if (g.kind === 'support') {
    if (g.lineage && equippedIds().has(g.id)) return { can: false, warn: 'Your character is already using this Support Gem' };
    return { can: true };
  }
  const k = G.setup.skills.findIndex((r) => r.gem === g.id);
  if (k >= 0) {
    const r = G.setup.skills[k];
    if (r.level < c.level) return { can: true, upgrade: k, from: r.level };
    return { can: false, have: true, warn: `You already have ${g.name} socketed at level ${r.level}` };
  }
  return { can: true };
}
function renderCutTabs() {
  const c = G.cut, m = MODES[c.mode], row = targetRow(), parent = row && gemOf(row.gem), cats = G.data.categories, start = Math.max(0, cats.findIndex((x) => x.id === G.ownCat));
  const order = [...cats.slice(start), ...cats.slice(0, start)];      // the character's own group first
  const wide = (id, art, label) => `<div class="tab wide ${c.tab === id ? 'on' : ''}" data-tab="${id}"><i style="background-image:url(art/gemui/${art}.webp)"></i>${label}</div>`;
  $('#gcWin .tabs').innerHTML = order.map((x) => `<div class="tab ${c.tab === x.id ? 'on' : ''}" data-tab="${x.id}"${x.name.length > 12 ? ' style="font-size:34px"' : ''}>
      <i style="background-image:url(art/gemui/gemcuttingicon${x.name.toLowerCase()}.webp)"></i>${esc(x.name)}</div>`).join('')
    + '<div class="div"></div>'
    + (c.target.j != null ? wide('rec', 'iconupgradeskill', 'Recommended') + wide('valid', 'supportedgem', 'All Valid') : wide('equipped', 'supportedgem', 'Equipped Gems'))
    + wide('all', 'gemplus', 'All Gems') + (c.mode === 'support' ? wide('lineage', 'supportedgem', 'Lineage') : wide('granted', 'supportedgem', 'From Items'))
    + (parent && parent.meta ? wide('skills', 'supportedgem', 'Skill Gems') : '');
  $('#gcWin .gcSub').innerHTML = `<span>${m.sub}</span>`;
  $('#gcWin .gcSub').title = `${m.uncut}, level ${c.level}${parent ? `, for ${parent.name}` : ''}`;
}
function renderCutBody() {
  const c = G.cut, m = MODES[c.mode], row = targetRow(), parent = row && gemOf(row.gem);
  const list = cutList(), rec = new Set(parent && parent.recommended ? parent.recommended : []);
  let html = '';
  for (const tier of c.tab === 'lineage' || c.tab === 'granted' ? [0] : c.tab === 'skills' ? [...MODES.skill.tiers, ...MODES.spirit.tiers].sort((a, b) => a - b).concat(0) : m.tiers) {
    // the game lists a tier's gems fire, then cold, then lightning (seen on its Elemental tab); the rest keep the data's order
    const gems = !tier && c.tab !== 'skills' ? list : list.filter((g) => g.tier === tier).sort((a, b) => (rec.has(b.id) - rec.has(a.id)) || (element(a) - element(b)));
    if (!gems.length) continue;
    html += `<div class="tier"><div class="bm" style="background-image:url(art/gemui/bookmark${tier ? 'tier' + tier : 'empty'}.webp)"></div>`
      + gems.map((g) => {
        const s = cellState(g), hit = c.words.length ? (matches(g) ? 'hit' : 'miss') : '';
        const cls = `gem ${s.can ? 'ok' : 'no'} ${g.kind === 'support' ? 'sup ' + g.colour : ''} ${s.unfit ? 'unfit' : ''} ${c.sel === g.id ? 'sel' : ''} ${hit}`;
        const lvl = s.upgrade != null ? `<div class="lvl">Level ${s.from} &gt; <b>Level ${c.level}</b></div>` : s.can && g.kind !== 'support' && c.target.j == null ? `<div class="lvl">Level ${c.level}</div>` : '';
        return `<div class="${cls}" data-gem="${esc(g.id)}" data-tip="${esc(g.id)}" data-lv="${c.level}" data-cut="1"><span class="pic">${icon(g, g.kind === 'support' ? 74 : 88, g.kind === 'support' ? 'round' : '')}</span>${s.warn ? '<i class="mark">!</i>' : ''}
          <div class="nm"${g.name.length > 17 ? ` style="font-size:${Math.min(30, Math.floor(535 / g.name.length))}px"` : ''}>${esc(g.name)}</div>${lvl}</div>`;      // (a long name smaller: its end was cut off, 28 Dec 2026)
      }).join('') + '</div>';
  }
  if (!html) html = `<div class="tier empty"><div class="bm" style="background-image:url(art/gemui/bookmarkempty.webp)"></div>${c.tab === 'equipped' ? 'No gems of this kind are socketed yet' : c.tab === 'rec' ? 'The game recommends nothing for this skill' : 'No gems here'}</div>`;
  const body = $('#gcWin .body'), top = body.scrollTop;
  body.innerHTML = html; body.scrollTop = top;
  // the chosen gem and the Engrave button
  const g = gemOf(c.sel), bar = $('#gcWin .selBar');
  bar.classList.toggle('show', !!g);
  if (g) {
    const s = cellState(g), up = s.upgrade != null, old = c.target.i >= 0 && c.target.j == null ? gemOf(G.setup.skills[c.target.i].gem) : null;
    const what = up ? `Crafting this will upgrade your ${esc(g.name)} Skill Gem`
      : parent ? `For ${esc(parent.name)}, support socket ${c.target.j + 1}`
      : old ? `Replaces ${esc(old.name)}`
      : g.kind === 'support' ? 'The gem goes on your pointer: click a support socket to place it' : esc((g.tags || []).join(', '));
    bar.innerHTML = `<span data-tip="${esc(g.id)}" data-lv="${c.level}">${icon(g, 100, g.kind === 'support' ? 'round' : '')}</span>
      <div class="what"><div class="nm">${esc(g.name)}${g.kind !== 'support' && c.target.j == null ? ` <small>${up ? `Level ${s.from} &gt; <b>Level ${c.level}</b>` : `Level ${c.level}`}</small>` : ''}</div><div class="ds">${what}</div></div>
      <button class="act" data-act="engrave">${up ? 'Upgrade' : 'Engrave'}</button>`;
  }
  retip();
}
function cutterClick(e) {
  const c = G.cut;
  if (!G.cut.target) return;                                 // a click that lands as the window closes (25 Dec 2026)
  const tab = e.target.closest('[data-tab]'), gem = e.target.closest('[data-gem]'), act = e.target.closest('[data-act]');
  if (tab) {
    c.tab = tab.dataset.tab; c.sel = null;
    play(WIDE.includes(c.tab) ? 'tabAll' : 'tab'); $('#gcWin .body').scrollTop = 0;
    renderCutTabs(); renderCutBody();
  } else if (act) {
    const a = act.dataset.act;
    if (a === 'close') closeCutter();
    else if (a === 'clear') { $('#gcWin input').value = ''; setSearch(''); renderCutBody(); }
    else if (a === 'engrave') engrave();
  } else if (gem) {
    const g = gemOf(gem.dataset.gem), s = cellState(g);
    if (!s.can) return G.ctx.toast(s.warn);
    if (c.sel === g.id) return;
    c.sel = g.id; play('select'); renderCutBody();
  }
}
function engrave() {
  const c = G.cut, g = gemOf(c.sel), t = c.target; if (!g || !t) return;
  const s = cellState(g); if (!s.can) return G.ctx.toast(s.warn);
  let after = null;
  if (t.j != null) {                                   // into the socket it was opened for
    const r = G.setup.skills[t.i];
    r.supports[t.j] = g.id;
    if (r.inner) delete r.inner[g.id];                 // (a new gem, not the one of that name that was here)
    after = g.lineage ? 'lineageEquip' : g.kind === 'support' ? 'supportEquip' : 'skillEquip';
  } else if (g.kind === 'support') {                   // a loose support: it goes on the pointer, as a new gem does in the game
    dropHeld(true);
    G.held = { id: g.id, i: -1, j: -1 };
  } else if (s.upgrade != null) G.setup.skills[s.upgrade].level = c.level;       // keeps its supports and sockets
  else if (t.i >= 0) { const r = G.setup.skills[t.i]; r.gem = g.id; r.level = c.level; delete r.off; delete r.quality; delete r.count; delete r.minion; delete r.monster; delete r.weaponSet; }
  else { G.setup.skills.push({ gem: g.id, level: c.level, sockets: 2, supports: [null, null, null, null, null] }); G.expanded.add(G.setup.skills.length - 1); }
  play('engrave', 0.8);
  if (after) setTimeout(() => play(after), 380);
  closeCutter();
  changed();
  // the game's two windows work as a pair: what Gemcutting makes lands in the Skills panel, which opens to show it
  openPanel();
  if (G.held) { showHeld(); G.ctx.toast(`${g.name} engraved: click a support socket to place it`); }
  else if (t.i < 0 && t.j == null) { const list = $('#skWin .list'); list.scrollTop = list.scrollHeight; }
}

// ------------------------------------------------------------------------------------ tooltips
function uncutTip(mode) {
  const m = MODES[mode], lv = G.uncut[mode];
  const makes = mode === 'support' ? `Creates a Support Gem of tier ${ROMAN[lv]} or lower` : `Creates a ${mode === 'spirit' ? 'Persistent Buff Skill Gem' : 'Skill Gem'}, or levels up one you have, to level ${lv}`;
  return `<div class="gh">${m.uncut}</div><div class="gb"><div class="prop">Level: <b>${lv}</b></div><div class="sep"></div>
    <div class="desc">${makes}</div><div class="sep"></div><div class="how">${m.hint}<br>The arrows (or the wheel) change the uncut gem's level.</div></div>`;
}
// what quality adds (at 20%, the most a gem normally has) and the Gemling Legionnaire's extra from Advanced Thaumaturgy
// (every gem has one since 0.5.0): the game's GrantedEffectQualityStats, tools/build_gem_data.py
function qualityHtml(x) {
  let h = '';
  if (x.q && x.q.length) h += '<div class="prop">Additional Effects From Quality (at 20%):</div>' + x.q.map((s) => `<div class="st qy">${esc(s)}</div>`).join('');
  if (x.qAlt && x.qAlt.length) h += '<div class="prop">With the Gemling Legionnaire\'s Advanced Thaumaturgy, also:</div>' + x.qAlt.map((s) => `<div class="st qy">${esc(s)}</div>`).join('');
  return h;
}
// a skill's number lines, in the game's own parts where it has more than one (Fireball: Projectile, Explosion, Firebolts)
const linesHtml = (e) => (e.p ? e.p.map(([h, ls, pct]) => (h >= 0 ? `<div class="part">${esc(G.data.lines[h])}</div>` : '')
  + (pct ? `<div class="st">Attack Damage: ${pct}% of base</div>` : '') + ls.map((k) => `<div class="st">${esc(G.data.lines[k])}</div>`).join('')).join('')
  : (e.s || []).map((k) => `<div class="st">${esc(G.data.lines[k])}</div>`).join(''));
// an attack takes the weapon's speed, some with a time of their own (26 Dec 2026: every attack said "Attack Time: 1.00 sec")
const paceHtml = (x) => (x.atkTime ? `<div class="prop">Attack Time: <b>${x.atkTime.toFixed(2)} sec</b></div>`
  : x.atkSpeed != null ? (x.atkSpeed !== 100 ? `<div class="prop">Attack Speed: <b>${x.atkSpeed}% of base</b></div>` : '')
  : x.cast ? `<div class="prop">Cast Time: <b>${x.cast.toFixed(2)} sec</b></div>` : '');
// how much of an attribute a skill gem needs at that character level (the calculator's getGemStatRequirement, checked against the game)
const attrNeed = (lv, pct) => { const n = Math.round((5 + (lv - 3) * 1.7) * (pct / 100) ** 0.9) + 4; return n < 8 ? 0 : n; };
function tipHtml(el) {
  if (el.dataset.uncut) return uncutTip(el.dataset.uncut);
  const g = gemOf(el.dataset.tip); if (!g) return '';
  const level = +el.dataset.lv || 1, sep = '<div class="sep"></div>';
  let b = '';
  if (g.unknown) b = `<div class="warn">The guide names this gem, but the ${String(window.poe2Patch || '').replace(/\.0$/, '') || 'current'} game files have no gem by this name.</div>`;
  else if (g.soon) b = '<div class="warn">Coming soon: this gem is not in the game yet.</div>';
  else {
    if (el.dataset.cut && g.hover && G.hover.has(g.hover)) b += `<img class="hov" src="art/gemhover/${g.hover}.webp" alt="">`;
    if (g.tags.length) b += `<div class="tags">${esc(g.tags.join(', '))}</div>`;
    if (g.kind === 'support') {
      b += `<div class="prop">Tier: <b>${ROMAN[g.tier] || '-'}</b>${g.lineage ? ' &middot; <b>Lineage</b>' : ''}</div>`;
      if (g.costPct) b += `<div class="prop">Cost Multiplier: <b>${g.costPct}%</b></div>`;
      if (g.spirit) b += `<div class="prop">Additional Reservation: <b>${g.spirit} Spirit</b></div>`;
      if (g.reservePct) b += `<div class="prop">Reservation Multiplier: <b>${g.reservePct}%</b></div>`;
      if (g.cd) b += `<div class="prop">Cooldown Time: <b>${g.cd.toFixed(2)} sec</b></div>`;
      if (g.text) b += sep + `<div class="desc">${esc(g.text)}</div>`;
      if (g.stats && g.stats.length) b += sep + (g.statsUp || g.stats).map((s) => `<div class="st">${esc(s.replace('@', ': '))}</div>`).join('') + (g.statsUp ? '<div class="tags">(from level 1 to level 20 of the skill it is in)</div>' : '');
      for (const o of g.own || []) b += sep + `<div class="part">${esc(o.name || 'The skill it adds')}</div>` + o.s.map((s) => (Array.isArray(s) ? `<div class="tags">${esc(s[0])}</div>` : `<div class="st">${esc(s.replace('@', ': '))}</div>`)).join('');
      if (g.q || g.qAlt) b += sep + qualityHtml(g);
    } else {
      const e = lvEntry(g, level);
      b += `<div class="prop">Level: <b>${level}</b>${g.tier ? ` &middot; Tier <b>${ROMAN[g.tier]}</b>` : ''}</div>`;
      if (e.cost && !/^0 /.test(e.cost)) b += `<div class="prop">Cost: <b>${esc([e.cost, ...(e.cost2 || [])].join(', '))}</b></div>`;
      if (e.spirit) b += `<div class="prop">Reservation: <b>${e.spirit} Spirit</b></div>`;
      if (e.cd) b += `<div class="prop">Cooldown Time: <b>${e.cd.toFixed(2)} sec</b>${e.uses ? ` (${e.uses} Uses)` : ''}</div>`;
      b += paceHtml(g);
      if (g.weapon && G.data.weapons[g.weapon]) b += `<div class="prop">Needs: <b>${esc(G.data.weapons[g.weapon].join(', '))}</b></div>`;
      if (g.crit) b += `<div class="prop">Critical Hit Chance: <b>${g.crit.toFixed(2)}%</b></div>`;
      const attrs = ['Str', 'Dex', 'Int'].filter((_, k) => g.attr && g.attr[k] && (!e.req || attrNeed(e.req, g.attr[k]))).map((n) => (e.req ? `${attrNeed(e.req, g.attr[['Str', 'Dex', 'Int'].indexOf(n)])} ${n}` : n));
      if (e.req || attrs.length) b += `<div class="prop">Requires: ${e.req ? `Level <b>${e.req}</b>` : ''}${e.req && attrs.length ? ', ' : ''}<b>${attrs.join(', ')}</b></div>`;
      if (g.desc) b += sep + `<div class="desc">${esc(g.desc)}</div>`;
      if ((e.s && e.s.length) || e.p) b += sep + linesHtml(e);
      if (g.q || g.qAlt) b += sep + qualityHtml(g);
      for (const part of g.parts || []) {
        const pe = lvEntry(part, level), cost = pe.cost && !/^0 /.test(pe.cost);
        if (!pe.s.length && !pe.p && !pe.cd && !cost && !part.q && !part.qAlt && !part.crit) continue;
        b += sep + `<div class="part">${esc(part.name || g.name)}</div>`;
        if (cost) b += `<div class="prop">Cost: <b>${esc(pe.cost)}</b></div>`;
        if (pe.cd) b += `<div class="prop">Cooldown Time: <b>${pe.cd.toFixed(2)} sec</b></div>`;
        b += paceHtml(part);
        if (part.crit) b += `<div class="prop">Critical Hit Chance: <b>${part.crit.toFixed(2)}%</b></div>`;
        b += linesHtml(pe);
        b += qualityHtml(part);
      }
      const held = g.holds && lvEntry(g.holds, level).s;
      if (held && held.length) b += sep + '<div class="part">Skills in its sockets</div>' + held.map((k) => `<div class="st">${esc(G.data.lines[k])}</div>`).join('');
      // a minion gem: the minion's own skills, worked out at the minion's level, as the game's tooltip shows them
      for (const m of g.minion || []) {
        const me = lvEntry(m, level);
        b += sep + `<div class="part">${esc(m.name)}</div>`;
        if (m.cd) b += `<div class="prop">Cooldown Time: <b>${m.cd.toFixed(2)} sec</b></div>`;
        if (m.cast) b += `<div class="prop">Cast Time: <b>${m.cast.toFixed(2)} sec</b></div>`;
        if (m.crit) b += `<div class="prop">Critical Hit Chance: <b>${m.crit.toFixed(2)}%</b></div>`;
        if (m.desc) b += `<div class="desc">${esc(m.desc)}</div>`;
        b += (me.s || []).map((k) => `<div class="st">${esc(G.data.lines[k])}</div>`).join('');
      }
    }
    if (el.dataset.cut && g.kind !== 'support' && g.recommended && g.recommended.length) {
      b += sep + '<div class="tags">- Recommended -<br>Support Gem Examples</div><div class="recs">'
        + g.recommended.slice(0, 12).map((id) => { const s = gemOf(id); return s ? `<span>${icon(s, 26, 'round')}${esc(s.name)}</span>` : ''; }).join('') + '</div>';
    }
    if (el.dataset.row != null && el.dataset.j != null) { const why = cannotSocket(g.id, +el.dataset.row, +el.dataset.j); if (why) b += `<div class="warn"><b>Warning:</b><br>${esc(why)} (by the game's rules for ${String(window.poe2Patch || '').replace(/\.0$/, '') || 'this patch'})</div>`; }
    if (el.dataset.cut && G.cut.target) {
      const s = cellState(g);
      if (targetRow() && g.kind === 'support' && !s.warn) b += '<div class="how">Supported</div>';
      if (s.warn) b += `<div class="warn"><b>Warning:</b><br>${esc(s.warn)}</div>`;
      else if (el.closest('.gem')) b += `<div class="how">${G.cut.sel === g.id ? 'Press Engrave (or double-click)' : 'Click to choose it'}</div>`;
    }
  }
  if (el.dataset.how) b += `<div class="how">${esc(el.dataset.how)}</div>`;
  return `<div class="gh">${esc(g.name)}</div><div class="gb">${b}</div>`;
}
function tipOver(e) {
  const el = e.target.closest('[data-tip], [data-uncut]');
  if (!el || G.held) return;
  if (el === G.tipEl) return;
  G.tipEl = el;
  const t = $('#gemTip'); t.innerHTML = tipHtml(el); t.classList.toggle('show', !!t.innerHTML); fitTip(t); tipMove(e);
}
// a pop-up taller than the window: wider, then smaller, until all of it shows (27 Dec 2026: Blade Plunge's last third was under the screen)
function fitTip(t) {
  const b = t.querySelector('.gb'), pic = t.querySelector('img.hov'); t.style.width = '';
  if (pic && !pic.complete) pic.onload = () => { if (G.at && t.contains(pic)) { fitTip(t); tipMove(G.at); } };      // (it has its height once it is here)
  if (!b) return;
  for (const [w, z] of [[0, 1], [560, 1], [700, 1], [700, 0.9], [760, 0.8], [760, 0.7], [760, 0.6], [760, 0.5]]) {
    if (w) t.style.width = Math.min(w, innerWidth - 12) + 'px';
    b.style.zoom = z;
    if (t.offsetHeight <= innerHeight - 12) return;
  }
}
function tipMove(e) {
  if (!G.tipEl) return;
  G.at = e;
  const t = $('#gemTip'), w = t.offsetWidth, h = t.offsetHeight;
  let x = e.clientX + 22, y = e.clientY + 18;
  if (x + w > innerWidth - 6) x = e.clientX - w - 18;
  if (y + h > innerHeight - 6) y = Math.max(6, innerHeight - h - 6);
  t.style.left = Math.max(6, x) + 'px'; t.style.top = y + 'px';
}
function tipOut(e) { const el = e.target.closest('[data-tip], [data-uncut]'); if (el && !el.contains(e.relatedTarget)) hideTip(); }
function hideTip() { G.tipEl = null; $('#gemTip').classList.remove('show'); }

// ------------------------------------------------------------------------------------ checking
// every skill and support of every build stage against the game data and the support rules
// the supports in the Skills list that cannot go where they are, and why (for the Build check, advisor.js)
function problems() {
  const out = [];
  (G.setup && G.setup.skills || []).forEach((r, i) => {
    const g = gemOf(r.gem);
    (r.supports || []).forEach((id, j) => {
      if (!id || id[0] === '?') return;
      const why = cannotSocket(id, i, j);
      if (why) out.push({ skill: g ? g.name : '?', support: (gemOf(id) || {}).name || id, why });
    });
  });
  return out;
}
async function audit() {
  const builds = await fetch('builds/index.json', { cache: 'no-store' }).then((r) => r.json());
  const out = { stages: 0, skills: 0, supports: 0, unknown: {}, unfit: {} };
  const keep = G.setup;
  for (const b of builds) {
    const full = await fetch(`builds/${b.slug}.json`, { cache: 'no-store' }).then((r) => r.json());
    for (const st of full.stages) {
      out.stages++;
      G.setup = { skills: fromGuide(st) };
      G.setup.skills.forEach((r, i) => {
        out.skills++;
        if (r.gem[0] === '?') out.unknown[r.gem.slice(1)] = (out.unknown[r.gem.slice(1)] || 0) + 1;
        r.supports.forEach((id, j) => {
          if (!id) return;
          out.supports++;
          if (id[0] === '?') { out.unknown[id.slice(1)] = (out.unknown[id.slice(1)] || 0) + 1; return; }
          const why = cannotSocket(id, i, j);
          if (why) { const k = `${gemOf(r.gem).name} + ${gemOf(id).name}: ${why}`; out.unfit[k] = (out.unfit[k] || 0) + 1; }
        });
      });
    }
  }
  G.setup = keep;
  return out;
}

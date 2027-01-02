// The Calculate panel: the calculator's own calculation of what is on the page (the tree, the Skills panel's skills,
// and the chosen build stage's gear). The page sends them to its server's /calc, which runs the calculator's engine
// (engine/ in this folder: a copy of the calculator (PoE2), MIT licensed). The numbers are Path of
// Building's; this file only gathers the build and shows the answer.

import { offSkills, needsLevel, waitsFor, gearGaps, attributeShort, resCap, resMissing, runsDry, notCounted, saidAs, chaosImmune } from './gear_gaps.js';
import { verdict, pick, toughness, minionsOut } from './wear_it.js';
import { pasted, itemLines, modUnits, lineNums, lineGood, biggerIsBetter } from './item_text.js';
import { wornSet, inSet } from './worn_set.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function initCalc(ctx) {
  const { S } = ctx;
  const C = { open: false, busy: false, last: '', out: null, error: '', main: 1, useGear: true, sent: null, timer: 0,
    refills: 0,
    config: {}, options: [], openSections: new Set(['Enemy Stats']) };
  // the engine's settings (the enemy, your conditions, charges ...) are kept for the next visit
  try { const v = JSON.parse(localStorage.getItem('poe2calcConfig') || '{}'); C.config = v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { C.config = {}; }
  C.penaltyOf = localStorage.getItem('poe2calcPenaltyOf');
  // "Is your Thawing Charm up?" and "What has Crypt Keeper become?" are asked of one item or passive. Answered for one guide, the next
  // guide's Amethyst Charm stood as up too: the question each answer was given to is kept with it (28 Dec 2026)
  const OF_ONE = /^our(Up|Turned)/;
  C.asked = {}; try { const v = JSON.parse(localStorage.getItem('poe2calcAsked') || '{}'); if (v && typeof v === 'object') C.asked = v; } catch { /* fine */ }
  const askedElse = (options) => {
    const old = options.filter((o) => OF_ONE.test(o.var) && !o.elsewhere && o.var in C.config && C.asked[o.var] && C.asked[o.var] !== o.label);
    for (const o of old) { delete C.config[o.var]; delete C.asked[o.var]; }
    if (old.length) keepConfig();
    return old.length > 0;
  };
  C.extra = localStorage.getItem('poe2calcExtra') || '';      // lines typed or pasted under Extra lines (a Waystone's)
  const keepExtra = (text) => { C.extra = text.slice(0, 20000); try { if (C.extra.trim()) localStorage.setItem('poe2calcExtra', C.extra); else localStorage.removeItem('poe2calcExtra'); } catch { /* fine */ } run(true); render(); };
  const keepConfig = () => { try { localStorage.setItem('poe2calcConfig', JSON.stringify(C.config)); } catch { /* fine */ } };
  // your own gear: items copied in the game (Ctrl+C over an item) and pasted here, kept for the next visit
  C.gearFrom = localStorage.getItem('poe2gearFrom') || 'build';  // 'build' | 'mine' | 'none', remembered (2026-12-05)
  // (a damaged one left the whole Character panel blank: 23 Dec 2026)
  try { C.mine = [].concat(JSON.parse(localStorage.getItem('poe2myGear') || '[]')).filter((g) => g && g.slot); } catch { C.mine = []; }
  // 'poe2gear' tells the Character window's Gear list (extras.js) to show the change (after gearFrom is set too)
  const gearChanged = () => setTimeout(() => { try { localStorage.setItem('poe2gearFrom', C.gearFrom); } catch { /* fine */ } dispatchEvent(new Event('poe2gear')); }, 0);
  const keepMine = () => { try { localStorage.setItem('poe2myGear', JSON.stringify(C.mine)); } catch { dispatchEvent(new Event('poe2gearLost')); } gearChanged(); };
  try { C.mineQuest = JSON.parse(localStorage.getItem('poe2myQuests') || 'null'); } catch { C.mineQuest = null; }
  // the weapon set your own gear fights with, when it was copied from a guide that uses set II with weapons in both (25 Dec 2026)
  C.mineSet = +localStorage.getItem('poe2mySet') || 0;
  const keepSet = (n) => { C.mineSet = n; try { if (n) localStorage.setItem('poe2mySet', n); else localStorage.removeItem('poe2mySet'); } catch { /* fine */ } };
  const mineSet = () => (C.mineSet && C.mine.some((g) => g.slot === inSet('Weapon 1', C.mineSet)) ? C.mineSet : wornSet(C.mine));
  const keepQuest = () => { try { localStorage.setItem('poe2myQuests', JSON.stringify(C.mineQuest)); } catch { /* fine */ } };
  // (slots only some builds open: more charm slots, the Assassin's coins, the runes on a Martial Artist's body; 26 Dec 2026)
  const RARE_SLOT = /^Charm [4-6]$|Coin \d$|Rune #\d$/, COIN = /^(prospero's )?coins?$/;
  const SLOTS = ['Weapon 1', 'Weapon 2', 'Weapon 1 Swap', 'Weapon 2 Swap', 'Weapon 1 Set 3', 'Weapon 2 Set 3', 'Helmet', 'Body Armour', 'Gloves', 'Boots', 'Amulet', 'Ring 1', 'Ring 2', 'Ring 3', 'Belt', 'Flask 1', 'Flask 2', 'Charm 1', 'Charm 2', 'Charm 3',
    'Charm 4', 'Charm 5', 'Charm 6', "Prospero's Coin 1", "Prospero's Coin 2", 'Helmet Rune #1', 'Body Armour Rune #1', 'Body Armour Rune #2', 'Gloves Rune #1', 'Boots Rune #1'];
  // the hands a weapon can go in, by the engine's own rule (ItemsTab IsItemValidForSlot): the off hand takes a sceptre, and
  // a second one-handed weapon that is not a wand or spear, beside a main hand that is one-handed and no wand or sceptre
  // An item's class, lower case: its own "Item Class" line, which the game's copy has; one from a character brought in, or
  // copied from the calculator, has none, so then its base says (the game's list of bases). 23 Dec 2026: a ring without
  // the line was tried in the weapon's place, and an imported main hand was never known to be one-handed.
  let baseClass = new Map(), baseNames = [], uniqueBase = {};
  const basesReady = Promise.all(['items', 'legacy_bases', 'uniques'].map((n) => fetch(`data/lootfilter/${n}.json`).then((r) => (r.ok ? r.json() : [])).catch(() => [])))
    .then(([now, old, uni]) => { uniqueBase = uni || {}; baseClass = new Map([...old, ...now].map((x) => [x[0], String(x[1]).toLowerCase()])); baseNames = [...baseClass.keys()].sort((a, b) => b.length - a.length); });
  function classOf(raw) {
    const own = /^Item Class:\s*(.+)$/m.exec(String(raw || ''));
    if (own) return own[1].trim().toLowerCase();
    const l = String(raw || '').split(/\r?\n/).map((x) => x.trim()), r = l.findIndex((x) => /^Rarity:/.test(x));
    if (r < 0) return '';
    const plain = (x) => String(x || '').replace(/^(Superior|Exceptional|Runeforged|Runemastered) /, '');
    // a rare or unique item: its name, then its base; a normal or magic one: its base, within its name
    const hit = [l[r + 2], l[r + 1]].map(plain).find((x) => baseClass.has(x)) || (/normal|magic/i.test(l[r]) && baseNames.find((b) => ` ${l[r + 1]} `.includes(` ${b} `)));
    return hit ? baseClass.get(hit) : '';
  }
  // (in the weapon set the character fights with: one whose only weapon is in set II had a new one tried in the empty set I,
  // where it changed nothing, 23 Dec 2026)
  const hand = (slot) => inSet(slot, mineSet());
  // what is worn, as [slot, item class]: your own gear, or the guide step's
  const wornNow = (own) => (own || C.gearFrom === 'mine' ? C.mine.map((g) => [g.slot, classOf(g.raw)]) : (request().gear || []).map((g) => [slotKey(g.slot), String(classOf(g.raw) || baseClass.get(g.base || uniqueBase[g.name] || g.name) || g.class || '').toLowerCase().replace(/-/g, ' ').replace('warstaff', 'quarterstaff').replace('traptool', 'trap')]));      // (a guide's unique has its name only)
  const OFFHAND = /shield|targe|buckler|focus|foci|quiver/, kindOf = (c) => c.replace(/s$/, '').replace(/stave$/, 'staff').trim();
  // the weapon set an item is for: the one in use, unless only the other one holds that kind of weapon (26 Dec 2026: a guide's own staff
  // was tried in place of set I's wand: "Keep what you have, -76.7% damage")
  function setFor(cls) {
    const on = activeSet(), W = wornNow(), holds = (n) => W.some(([s, c]) => [inSet('Weapon 1', n), inSet('Weapon 2', n)].includes(s) && kindOf(c) === kindOf(cls));
    return holds(on) ? on : [1, 2, 3].find((n) => n !== on && holds(n)) || on;
  }
  const setOf = (slot) => (/Set 3$/.test(slot) ? 3 : /Swap$/.test(slot) ? 2 : /^Weapon/.test(slot) ? 1 : 0);
  // the page's question, worked out with the set that slot is in
  const inUse = (page, slot) => (setOf(slot) && setOf(slot) !== page.weaponSet ? { ...page, weaponSet: setOf(slot) } : page);
  function hands(cls, set = mineSet(), own = false) {
    const hand = (slot) => inSet(slot, set), W = new Map(wornNow(own));
    const main = W.get(hand('Weapon 1')) || '';
    const one = /one hand|dagger|claw|flail/.test(main) || /^spears/.test(main);
    const takes = (name) => [...S.model.eff().keys()].some((id) => (S.model.nodes.get(id) || {}).name === name), big = (c) => /two hand (axe|mace|sword)/.test(c);
    // (Giant's Blood: a two-handed axe, mace or sword in one hand, so the other hand takes one too; 26 Dec 2026. Two uniques give it while worn)
    const giver = () => (own || C.gearFrom === 'mine' ? C.mine : request().gear || []).some((g) => /\b(?:Treefingers|The Bringer of Rain)\b/.test(`${g.name || ''} ${g.raw || ''}`));
    if ((big(cls) || big(main)) && (big(main) || one) && (big(cls) || /one hand (axe|mace|sword)|dagger|claw|flail/.test(cls)) && (takes("Giant's Blood") || giver())) return ['Weapon 1', 'Weapon 2'].map(hand);
    if (/sceptre/.test(cls) && (one || /wand|sceptre/.test(main))) return ['Weapon 1', 'Weapon 2'].map(hand);
    if (/one hand|dagger|claw|flail/.test(cls) && one) return ['Weapon 1', 'Weapon 2'].map(hand);
    return [hand('Weapon 1')];
  }
  function slotFor(raw) {
    const cls = classOf(raw);
    const taken = new Set(C.mine.map((g) => g.slot));
    const free = (...list) => list.find((s) => !taken.has(s)) || list[0];
    if (/helmet/.test(cls)) return 'Helmet';
    if (/body armour/.test(cls)) return 'Body Armour';
    if (/glove/.test(cls)) return 'Gloves';
    if (/boot/.test(cls)) return 'Boots';
    if (/amulet/.test(cls)) return 'Amulet';
    if (/ring/.test(cls)) return free('Ring 1', 'Ring 2');
    if (/belt/.test(cls)) return 'Belt';
    if (/life flask/.test(cls)) return 'Flask 1';
    if (/mana flask/.test(cls)) return 'Flask 2';
    if (/charm/.test(cls)) return free('Charm 1', 'Charm 2', 'Charm 3');
    if (COIN.test(cls)) return free("Prospero's Coin 1", "Prospero's Coin 2");
    if (/shield|targe|buckler|focus|foci|quiver/.test(cls)) return hand('Weapon 2');
    return free(...hands(cls, mineSet(), true));      // a two-handed weapon takes the place of the one held (it went to the off hand before)
  }
  // every slot an item can go in, for the list beside it (24 Dec 2026: any item could be put in any slot)
  function slotsOk(g) {
    const cls = classOf(g.raw), like = (rx) => SLOTS.filter((s) => rx.test(s));
    const l = /Rune #\d$/.test(g.slot) ? [] : COIN.test(cls) ? like(/Coin/) : !cls ? SLOTS.filter((s) => !RARE_SLOT.test(s)) : /helmet/.test(cls) ? ['Helmet'] : /body armour/.test(cls) ? ['Body Armour'] : /glove/.test(cls) ? ['Gloves'] : /boot/.test(cls) ? ['Boots'] : /amulet/.test(cls) ? ['Amulet']
      : /ring/.test(cls) ? like(/^Ring/) : /belt/.test(cls) ? ['Belt'] : /flask/.test(cls) ? like(/^Flask/) : /charm/.test(cls) ? like(/^Charm/).filter((s) => !RARE_SLOT.test(s) || C.mine.some((x) => /^Charm/.test(x.slot) && RARE_SLOT.test(x.slot)))
      : /shield|targe|buckler|focus|foci|quiver/.test(cls) ? like(/^Weapon 2/) : like(/^Weapon/);
    return SLOTS.filter((s) => l.includes(s) || s === g.slot);
  }
  // an item moved to another slot: what was there takes the slot it left (24 Dec 2026: both stood in one slot, and one of
  // them was not counted), or comes off when it cannot go there
  function moveMine(g, to) {
    if (!g || g.slot === to) return;
    const was = g.slot, other = C.mine.find((x) => x !== g && x.slot === to);
    C.mineMsg = '';
    g.slot = to;
    if (other && slotsOk({ raw: other.raw }).includes(was)) other.slot = was;
    else if (other) { C.mine = C.mine.filter((x) => x !== other); C.mineMsg = `${other.name} came off: only one item fits in ${to}.`; }
    keepMine();
  }
  // why a pasted text can not be worn, or '' (23 Dec 2026: a jewel, an orb or a waystone took the weapon's place)
  function notWorn(raw) {
    if (!/^Rarity:/m.test(raw)) return /^-{6,}$/m.test(raw) ? 'The item is not in English. Set the game\'s language to English, copy it again, then paste here.'
      : 'That is not an item copied from the game: hover an item in the game, press Ctrl+C, then paste here.';
    if (/^Rarity:\s*(Gem|Currency)\s*$/im.test(raw)) return 'That is not something to wear (a gem or currency).';      // (it took the weapon's place, 26 Dec 2026)
    // (a copy cut off within a "{ Prefix Modifier ... }" line: the calculator broke off on it, and every number was gone, 26 Dec 2026)
    if (raw.split('\n').some((l) => /^\{ /.test(l.trim()) && !/ \}$/.test(l.trim()))) return 'The text of this item is cut short. Copy the whole item again (Ctrl+C), then paste here.';
    const cls = classOf(raw);
    // (half a text, with no class line and a base the game has not: it took the weapon's place, and the weapon was gone, 26 Dec 2026)
    if (!cls && baseClass.size) return 'It does not say what kind of item it is: the first line ("Item Class: ...") is missing, and no item in the game has that base. Copy the whole item again (Ctrl+C), then paste here.';
    if (!cls || /helmet|body armour|glove|boot|amulet|^rings?$|belt|life flask|mana flask|charm|shield|targe|buckler|focus|foci|quiver|bow|mace|sword|axe|sta(ff|ves)|sceptre|spear|talisman|wand|dagger|claw|flail|^traps?$|fishing/.test(cls) || COIN.test(cls)) return '';
    return /jewel/.test(cls) ? 'A jewel goes in a socket of the tree: click a Jewel Socket on the tree.' : `That is not something to wear (${((raw.match(/^Item Class:\s*(.+)$/m) || [])[1] || cls).trim()}).`;
  }
  function addMine(raw, at) {
    raw = pasted(raw);
    const no = notWorn(raw);
    if (no) return no;
    const lines = raw.split('\n'), r = lines.findIndex((l) => /^Rarity:/.test(l));
    const rarity = (lines[r].split(':')[1] || '').trim().toLowerCase();
    const name = [lines[r + 1], lines[r + 2]].filter((l) => l && !/^-+$/.test(l)).join(', ');
    const slot = at || slotFor(raw);
    C.mine = C.mine.filter((g) => g.slot !== slot);              // one item a slot: a new one replaces the old
    C.mine.push({ slot, raw, name, rarity });
    keepMine(); C.gearFrom = 'mine';
    return '';
  }

  // A weapon pasted into your own gear: what is held in the other hand comes off when it cannot be held beside it, by the
  // engine's own rule, as "Wear it" does (23 Dec 2026: a staff pasted here kept the old focus and its numbers)
  async function pasteMine(raw) {
    const had = C.mine.slice(), no = C.mineMsg = addMine(raw);          // (why it was refused shows at once)
    if (no) return no;
    const g = C.mine[C.mine.length - 1], off = g.slot.replace(/^Weapon 1/, 'Weapon 2');
    if (g.slot === off || !had.some((x) => x.slot === off)) return '';
    try {
      const j = await swapRun([{ slot: g.slot, raw: g.raw }], { ...request(), gear: had.map((x) => ({ slot: x.slot, raw: x.raw })) });
      const drop = j.swaps[0] && j.swaps[0]._drop;
      if (!drop || !C.mine.includes(g)) return '';
      const gone = C.mine.find((x) => x.slot === drop);
      if (!gone) return '';
      C.mine = C.mine.filter((x) => x !== gone); keepMine();
      return `${gone.name} came off: it cannot be held beside this weapon.`;
    } catch { return ''; }                              // (the weapon is in; only the check of the other hand did not run)
  }

  // the guide step's gear, copied into your own: true when it is there (or there is none to copy), false when it was called off
  async function copyStage() {
    const stage = S.plan && S.plan.b ? S.plan.b.stages[S.plan.i] : null, gear = C.gearFrom === 'build' && stage ? (stage.gear || []).filter((g) => slotKey(g.slot)) : [];
    if (!gear.length) return true;
    if (C.mine.length && !confirm(`Your own gear (${C.mine.length} item${C.mine.length === 1 ? '' : 's'}) is replaced by this step's gear with the new item in it. Go on?`)) return false;
    let j = null; try { j = await (await fetch('calc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ page: {}, texts: gear }) })).json(); } catch { /* said below */ }
    if (!j || !j.ok || !j.texts) { C.mineMsg = 'The guide\'s gear could not be copied, so nothing was changed: try again.'; render(); return false; }
    setMine(gear.map((g, i) => ({ slot: slotKey(g.slot), raw: j.texts[i] })), stage.quest);
    keepSet(stage.weaponSet > 1 ? stage.weaponSet : 0);
    return true;
  }
  // other gear: the main skill is found again, unless it was picked by hand (27 Dec 2026: a guide opened with your own gear on, then its own
  // gear chosen: it stood at Shockwave's 88 damage, not Shield Wall's 94,420)
  function otherGear() { if (!C.byMe) C.auto = true; }
  // the quest rewards of the character whose gear is worn, picked again
  function setQuest(quest) { C.mineQuest = quest || null; keepQuest(); run(true); }

  // a whole set of gear at once (Link account: a character's equipment), [{slot, raw}] with the calculator's slot names
  // ws: the weapon set it was saved with (a build code; 26 Dec 2026: set II was read as set I, 548,420 -> 13,404)
  function setMine(list, quest, ws) {
    C.mineQuest = quest || null; keepQuest(); keepSet(ws > 1 ? ws : 0);
    C.mine = list.map((g) => {
      const lines = g.raw.split(/\r?\n/), r =lines.findIndex((l) => /^Rarity:/.test(l));
      return { slot: g.slot, raw: g.raw, name: [lines[r + 1], lines[r + 2]].filter((l) => l && !/^-+$/.test(l) && !/^[A-Za-z ]+: /.test(l)).join(', '), rarity: ((lines[r] || '').split(':')[1] || '').trim().toLowerCase() };
    });
    keepMine(); C.gearFrom = list.length ? 'mine' : C.gearFrom; otherGear();
  }


  // so the build has no Strength/Dexterity/Intelligence for them, and the engine would count them as giving nothing. In
  // the game every one must be picked, so the maths counts them first toward what the gems and gear need (the engine's
  // own requirements, from the answer before), then the rest toward the attribute the build needs most. Only the maths
  // uses these picks: the tree still shows the points as the guide left them. (2026-12-07 audit: 59 builds had them.)
  C.act = null;                                          // which skill of the main gem is shown, when the gem itself does nothing: { main, name, n }
  C.byHand = new Set();                                 // skills whose version was picked by hand (it is never picked for them)
  C.command = null;                                      // the Command Skill of the main skill's minion that is shown: { of: the main skill's name, id }
  C.parts = {};                                         // a skill's version picked by hand: engine name -> its number
  C.fill = new Map();                                   // free attribute node id -> the attribute counted for it
  const ATTRS = [['Strength', 'Str'], ['Dexterity', 'Dex'], ['Intelligence', 'Int']];
  // the free ones that count in the weapon set the maths uses first (a passive taken for weapon set II gives nothing while
  // set I is in use: 20 Dec 2026, a Martial Artist's Strength went to one and never arrived), then the rest
  function freeAttrs(t, ws = 1) {
    const set = new Set((t.attr || []).map(([id]) => id));
    const off = (m) => (m && m !== ws ? 1 : 0);
    return (t.alloc || []).filter(([id]) => { const n = S.model.nodes.get(id); return n && n.kind === 'attribute' && !set.has(id); })
      .sort((a, b) => off(a[1]) - off(b[1]) || a[0] - b[0]).map(([id]) => id);
  }
  // the free ones that give nothing in that weapon set
  function offSet(t, ws = 1) {
    return new Set((t.alloc || []).filter(([, m]) => m && m !== ws).map(([id]) => id));
  }
  // the weapon set the maths uses (as request() sends it)
  function activeSet() {
    const stage = S.plan && S.plan.b ? S.plan.b.stages[S.plan.i] : null;
    if (C.gearFrom === 'mine') return mineSet();
    return C.gearFrom === 'build' && stage && stage.weaponSet > 1 ? stage.weaponSet : 1;
  }
  // the picks for the free nodes, from an engine answer worked out with the picks in `used` (node id -> attribute)
  function fillFrom(out, free, used, off = new Set()) {
    const own = {}, need = {};
    for (const [a, k] of ATTRS) {
      let mine = 0; for (const id of free) if (used.get(id) === a && !off.has(id)) mine += 5;
      own[a] = (+out[k] || 0) - mine; need[a] = Math.max(0, (+out['Req' + k] || 0) - own[a]);
    }
    const main = ATTRS.map(([a, k]) => [a, +out['Req' + k] || 0]).sort((x, y) => y[1] - x[1])[0][0];
    const picks = new Map();
    for (const id of free) {
      const [a, n] = Object.entries(need).sort((x, y) => y[1] - x[1])[0];
      const to = n > 0 && !off.has(id) ? a : main;
      picks.set(id, to); if (n > 0 && !off.has(id)) need[a] -= 5;
    }
    return picks;
  }
  // the jewels that count with these passives taken (ids): the guide's own, and any picked by hand (which take their socket)
  function jewelsOn(on) {
    const m = S.model, stage = S.plan && S.plan.b ? S.plan.b.stages[S.plan.i] : null;
    const own = S.jewels && S.jewels.forEngine ? S.jewels.forEngine() : [], taken = new Set(own.map((j) => j.node));
    // (a Sinister socket is no passive of the tree: Voices or Zarokh's Gift opens it, so the engine says whether it is there)
    const sinister = (id) => { const n = m.nodes.get(id); return !!n && n.kind === 'jewel' && !!n.anointOnly; };
    return [...(S.extras ? S.extras.guideJewels() : (stage && stage.jewels) || []).filter((j) => !taken.has(j.node)), ...own].filter((j) => on.has(j.node) || sinister(j.node));
  }
  // a campaign step has its act's resistance penalty, not the endgame's -60 (step_levels.js, 25 Dec 2026); your own pick in the
  // settings beats it
  function stepConfig(stage) {
    if (stage && stage.penalty != null) return { resistancePenalty: stage.penalty };      // (the code it came from says it, import/pob.js)
    const s = stage && globalThis.StepLevels ? globalThis.StepLevels.step(stage.title) : null;
    return s && s.penalty !== null ? { resistancePenalty: s.penalty } : {};
  }
  // (with your own gear too, while that step's tree is the one on the page: "Wear it" on an Act 2 step took 50% off every resistance)
  const stepNow = () => (S.plan && S.plan.b ? `${S.plan.b.slug}|${S.plan.i}` : '');
  const autoConfig = () => {
    // a penalty picked by hand is for the step it was picked on: it went along to every other build, 26 Dec 2026
    if (C.config.resistancePenalty != null && C.penaltyOf !== stepNow()) { delete C.config.resistancePenalty; keepConfig(); }
    if (S.plan && S.plan.b && (C.gearFrom !== 'mine' || S.treeOf === stepNow())) return stepConfig(S.plan.b.stages[S.plan.i]);
    // your own character, still in the campaign: the penalty of the act its level belongs to, as the Build check has it. A level 5 was
    // counted with the endgame's -60% (27 Dec 2026)
    // (a tree of your own with no guide too, before any gear is on it: level 5 stood at -60%)
    const act = (C.gearFrom === 'mine' || !S.plan) && S.extras && globalThis.StepLevels ? globalThis.StepLevels.ACTS.find((a) => S.extras.X.level <= a.to) : null;
    return act ? { resistancePenalty: act.penalty } : {};
  };
  function request() {
    const m = S.model, t = m.save();
    const skills = S.skills ? structuredClone(S.skills.state().skills || []) : [];
    const stage = S.plan && S.plan.b ? S.plan.b.stages[S.plan.i] : null;
    const free = freeAttrs(t, activeSet());
    const attr = [...(t.attr || []), ...free.filter((id) => C.fill.has(id)).map((id) => [id, C.fill.get(id)])];
    // the jewels in the tree's sockets: the build stage's own, and any picked by hand (which take their socket). Before
    // the 2026-12-07 audit the engine got none, so a jewel's energy shield, resistances or damage were left out.
    const jewels = jewelsOn(new Set((t.alloc || []).map(([id]) => id)));
    const rows = skills.map((r) => ({ gem: r.gem, level: r.level, supports: (r.supports || []).filter(Boolean), off: !!r.off, ...(r.quality ? { quality: r.quality } : {}), ...(r.count > 1 ? { count: r.count } : {}), ...(r.weaponSet ? { weaponSet: r.weaponSet } : {}), ...(r.inner ? { inner: r.inner } : {}), ...(r.minion ? { minion: r.minion, ...(r.monster ? { monster: r.monster } : {}) } : {}) }));
    // a Spell Totem or a Cast on Dodge does nothing itself: the numbers are those of the skill inside it (26 Dec 2026)
    const shown = C.act && C.act.main === C.main;
    return {
      cls: m.cls.name, asc: m.asc ? m.asc.id : '', ascName: m.asc ? m.asc.name : 'None',
      level: S.extras ? S.extras.X.level : 100, alloc: t.alloc, attr, jewels, variants: t.choices || [],
      skills: rows,
      // (mainGroup: its place in the engine's answer, which is where the list under Main skill has it from; headless.lua engLoadXML)
      mainSkill: C.main, mainGroup: C.main, ...(shown ? { mainActive: C.act.n } : {}),
      // the version of a skill's damage picked under Main skill (Spark: Cold-Infused), by the engine's name for the skill
      ...(Object.keys(C.parts).length ? { parts: { ...C.parts } } : {}),
      // the minion's Command Skill picked under Main skill (Explosive Demise), by the engine's name (headless.lua pickCommand)
      ...(C.command && C.command.of === C.mainName ? { command: C.command.id } : {}),
      gear: C.gearFrom === 'mine' ? C.mine.map((g) => ({ slot: g.slot, raw: g.raw })) : C.gearFrom === 'build' && stage ? stage.gear : [],
      ...(C.gearFrom === 'build' && stage && stage.squireGear ? { squireGear: stage.squireGear } : {}),
      ...(C.extra.trim() ? { extra: C.extra } : {}),
      // a build whose author uses weapon set II (its weapons and passives): the engine does too
      weaponSet: activeSet(),
      config: { ...autoConfig(), ...C.config }, options: true,
      // (or the stage's own picks at the quests that give a choice: a build can need its "+1 Charm Slot")
      ...(C.gearFrom === 'mine' && C.mineQuest ? { quest: C.mineQuest } : C.gearFrom === 'build' && stage && stage.quest ? { quest: stage.quest } : {}),
    };
  }
  // after an answer: work the picks out again; true when they changed (so the panel asks once more with them)
  function refill(out) {
    // (the set the answer is for: a main skill used with the other set only is worked out with that one, and the free points went to
    // passives that give nothing there; 27 Dec 2026)
    const t = S.model.save(), ws = +out._weaponSet || activeSet();
    const free = freeAttrs(t, ws);
    const used = new Map(free.filter((id) => C.fill.has(id)).map((id) => [id, C.fill.get(id)]));
    const picks = fillFrom(out, free, used, offSet(t, ws));
    const count = (mp) => ATTRS.map(([a]) => free.filter((id) => mp.get(id) === a).length).join(',');
    const changed = count(picks) !== count(used);
    if (changed || picks.size !== C.fill.size) C.fill = picks;
    return changed;
  }
  // the same for any request (the Advisor's checks of a picked build): a copy with the free points picked from an answer
  // to it, or null when it has none
  function fillReq(req, out) {
    const ws = +(out || {})._weaponSet || (req.weaponSet > 1 ? req.weaponSet : 1);
    const free = freeAttrs(req, ws);
    if (!free.length || !out) return null;
    const picks = fillFrom(out, free, new Map(), offSet(req, ws));
    return { ...req, attr: [...(req.attr || []), ...free.map((id) => [id, picks.get(id)])] };
  }
  // for the panel: how the free points were counted in the last answer ('' when there are none)
  function fillNote() {
    const free = freeAttrs(S.model.save(), activeSet()); if (!free.length) return '';
    const n = ATTRS.map(([a, k]) => [k, free.filter((id) => C.fill.get(id) === a).length]).filter(([, c]) => c);
    return `${free.length} attribute passive${free.length > 1 ? 's' : ''} the guide leaves free ("any") ${free.length > 1 ? 'are' : 'is'} counted here as ${n.length ? n.map(([k, c]) => `${c} ${k}`).join(', ') : 'nothing yet'}: first what the gems and gear need, the rest to the attribute the build needs most. Pick them on the tree to change this.`;
  }

  // The main skill to show: a newly picked build or stage opens on its strongest skill (the engine's own list of each
  // skill's damage), not on whatever skill the guide happens to list first (a Pounce, a buff, a minion). A main skill
  // chosen by hand stays until another build or stage is picked.
  // A gem can bring skills of other names (Comet's Starfall), which no list entry is called, and a name can sit in another (Arc in
  // Archmage): 57 guides' last steps opened on whatever was listed first, half of them on something that does no damage
  // (24 Dec 2026). So the strongest skill that is a gem in the list; only without one, the gem that brings the strongest.
  function strongestGroup(o) {
    const num = (rx) => Object.keys(o).filter((k) => rx.test(k)).sort((a, b) => a.replace(/\D/g, '') - b.replace(/\D/g, ''));
    const groups = num(/^_group\d+$/).map((k) => [+k.slice(6), String(o[k]).toLowerCase()]);
    // ("Best Bleed DPS", "Full DoT DPS", "Necrotic Poison DPS" and the like are not a skill; a minion's goes by its name and "Minion")
    // (_skillgroup: which of the list did it. A guide can list one skill twice, and the first of that name was a copy with a sixth of the
    // damage; 27 Dec 2026)
    const did = num(/^_skilldps\d+$/).map((k) => [...String(o[k]).toLowerCase().split('|').slice(0, 2), +o['_skillgroup' + k.slice(9)] || 0]).filter(([n, v]) => n && +v > 0 && !/^(best|full) | dps$/.test(n))
      .sort((a, b) => b[1] - a[1]).map(([n, , at]) => [n.replace(/ minion$/, ''), at]), all = did.map(([n]) => n);
    for (const [n, at] of did) {
      const own = (fits) => { const l = groups.filter(([, label]) => fits(label)); return l.find(([i]) => i === at) || l[0]; };
      const g = (/^squire: /.test(n) && groups.find(([i]) => i === at)) || own((label) => label === n || label.startsWith(n + ', ')) || own((label) => `, ${label}, `.includes(`, ${n}, `));
      if (g) return g[0];
    }
    const g = all.length && groups.find(([n]) => String(o['_groupskills' + n] || '').toLowerCase().split('|').includes(all[0]));
    return g ? g[0] : null;
  }
  // the main gem's own skill does no damage (Spell Totem, Cast on Dodge, a curse that sets off Dark Consequences): the strongest
  // of the skills it holds or brings, by its place among them; 0 = as it is
  function insideOf(o) {
    if (+o.TotalDPS > 0 || +o.TotalDot > 0 || +o['Minion.TotalDPS'] > 0 || o._parts) return 0;
    const names = String(o['_groupskills' + C.main] || '').toLowerCase().split('|');
    if (names.length < 2) return 0;
    const best = Object.keys(o).filter((k) => /^_skilldps\d+$/.test(k) && [undefined, C.main].includes(o['_skillgroup' + k.slice(9)] && +o['_skillgroup' + k.slice(9)])).map((k) => String(o[k]).toLowerCase().split('|'))
      .filter(([n, v]) => +v > 0 && names.includes(n)).sort((a, b) => b[1] - a[1])[0];
    return best ? names.indexOf(best[0]) + 1 : 0;
  }
  // The main skill is known to the engine by its place in the list, so a skill taken out above it (or added) put another one
  // there, and the numbers were that one's (23 Dec 2026). Its name is kept: where is it in this answer? 0 = as it was
  function movedTo(o) {
    const at = (n) => String(o['_group' + n] || ''), all = Object.keys(o).filter((k) => /^_group\d+$/.test(k)).map((k) => +k.slice(6));
    if (!C.mainName || !all.length || at(C.main) === C.mainName) return 0;
    const near = all.filter((n) => at(n) === C.mainName).sort((a, b) => Math.abs(a - C.main) - Math.abs(b - C.main))[0];
    // (gone itself: whatever now has its place, or the strongest. The plain attack of what is worn stands behind the listed skills: with the
    // last skill taken out it had that place, and the page went on with Punch, 28 Dec 2026)
    return near || (all.includes(C.main) && !o['_groupplain' + C.main] ? 0 : strongestGroup(o) || 1);
  }
  // Every version of the main skill's damage, worked out one after the other once the panel is still: an arrow's hit and its
  // poison burst are separate sums, and the page opened on the first without a word that another is eight times as big (25 Dec 2026).
  const partKey = (req) => JSON.stringify({ ...req, parts: 0, options: 0 });
  async function versions(req, sig) {
    const o = C.out, names = String((o && o._parts) || '').split(';;').filter(Boolean);
    if (names.length < 2 || C.error) return;
    const key = partKey(req);
    // (for a skill the game shows "average damage" for, the engine's combined figure is the size of one hit: 26 Dec 2026)
    const dps = (x) => Math.round(+(x.OurOneHit ? ['TotalDPS', 'TotalDot'].reduce((n, k) => n + (+x[k] || 0), 0) + ['Bleed', 'Poison', 'Ignite'].reduce((n, k) => n + (+x[`Total${k}DPS`] || +x[k + 'DPS'] || 0), 0) : x.CombinedDPS) || 0);
    if (!C.vers || C.vers.key !== key) C.vers = { key, dps: [] };
    C.vers.dps[(+o._part || 1) - 1] = dps(o);
    for (let i = 0; i < names.length; i++) {
      if (C.vers.key !== key || C.vers.dps[i] != null) continue;
      if (C.last !== sig || C.busy) return;                          // something changed meanwhile: that run asks again
      const parts = { ...(req.parts || {}) }; parts[o._partOf] = i + 1;
      try {
        const j = await (await fetch('calc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...req, options: false, parts }) })).json();
        if (!j.ok) return;
        C.vers.dps[i] = dps(j.out);
      } catch { return; }
    }
    // (opened on a version that does nothing, Rolling Slam's roll: the biggest one instead)
    const now = (+o._part || 1) - 1, all = C.vers.dps, top = all.indexOf(Math.max(...all));
    if (C.last === sig && !C.busy && !all[now] && all[top] > 0 && !C.byHand.has(o._partOf)) { C.parts[o._partOf] = top + 1; run(true); return; }
    if (C.last === sig && !C.busy) render();
  }
  // a version belongs to the build it was picked for: Cold-Infused picked for one guide's Spark stood on the next guide's too, which
  // then did 1,053 a second and not 630. Picked by hand it stays for that guide's other steps, picked by itself not (28 Dec 2026)
  const forgetParts = (key) => {
    if (key.replace(/:\d+$/, '') !== String(C.planKey || '').replace(/:\d+$/, '')) C.byHand.clear();
    for (const k of Object.keys(C.parts)) if (!C.byHand.has(k)) delete C.parts[k];
  };
  // the changes on the tree that wait for Apply
  const waitsOn = () => S.model.pendingAdd.size + [...S.model.pendingRemove].filter((id) => !S.model.pendingAdd.has(id)).length;
  async function run(force) {
    if (!C.open || C.busy) return;
    const key = S.plan && S.plan.b ? `${S.plan.b.slug}:${S.plan.i}` : '';
    // (another build: its numbers and the compared item's verdict start afresh. The last build's stood under the new one's name, 25 Dec 2026; asked again even when the question is the same, as when a build is closed with your own gear on: "Working it out" stood for good, 26 Dec 2026)
    if (key !== C.planKey) { C.out = null; CMP.ref = null; if (CMP.raw) Object.assign(CMP, { busy: true, base: null, outs: [], ref: null, sig: '', turn: (CMP.turn || 0) + 1 }); forgetParts(key); C.planKey = key; C.last = ''; C.auto = true; C.byMe = false; C.mainName = ''; C.command = null; C.main = 1; }      // (also with no build: a character brought in was shown by whichever skill stood where the guide's main one had, 27 Dec 2026)
    const req = request(), sig = JSON.stringify(req);
    // (one failed answer stood until something was changed: asked again by itself, less and less often; 27 Dec 2026)
    if (!force && sig === C.last && !(C.failed && performance.now() > C.failed)) { if (waitsOn() !== C.waits) render(); return; }
    C.busy = true; C.last = sig; C.sent = req; render();
    let again = false;
    try {
      const r = await fetch('calc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: sig });
      const j = await r.json();
      if (j.ok) {
        C.out = j.out; C.error = ''; C.failed = C.fails = 0; if (Array.isArray(j.out._options)) { C.options = j.out._options.filter((o) => !o.elsewhere || o.var in C.config).map((o) => (o.elsewhere ? { ...o, section: ELSE } : o)); C.optionsFor = req.config; if (askedElse(j.out._options)) again = true; }
        const chosen = C.main === (req.mainSkill || 1);              // (or picked by hand while this was worked out)
        if (C.auto) { C.auto = false; const g = strongestGroup(j.out); if (g && g !== C.main) { C.main = g; again = true; } }
        else if (chosen) { const g = movedTo(j.out); if (g && g !== C.main) { C.main = g; again = true; } }
        if (chosen || again) C.mainName = String(j.out['_group' + C.main] || '');
        const inside = C.mainName + ':' + String(j.out['_groupskills' + C.main] || '');
        if (C.act && (C.act.main !== C.main || C.act.name !== inside)) { C.act = null; again = true; }      // (another main skill, or others in it)
        if (!again && !C.act) { const n = insideOf(j.out); if (n > 1) { C.act = { main: C.main, name: inside, n }; again = true; } }
        if (C.refills < 2 && refill(j.out)) { C.refills++; again = true; } else if (!again) C.refills = 0;
      } else { C.error = j.error || 'no answer'; }
    } catch (e) { C.error = 'The calculator gave no answer. It is asked again by itself in a moment.'; }
    if (C.error) { C.fails = Math.min((C.fails || 0) + 1, 6); C.failed = performance.now() + 5000 * 2 ** (C.fails - 1); }
    C.busy = false; render();
    // (opened on a version that does nothing, its others not measured yet: "working..." stands till they are, not a plain 0; 27 Dec 2026)
    if (!again) { const at = (C.measuring || 0) + 1; C.measuring = at; const o = C.out || {}; C.zero = !(+o.CombinedDPS > 0 || +o.TotalDPS > 0) && String(o._parts || '').includes(';;'); if (C.zero) render(); versions(req, sig).finally(() => { if (C.measuring === at) { C.measuring = 0; if (C.zero) { C.zero = false; if (!C.busy) render(); } } }); }
    if (!again && CMP.raw && CMP.sig !== JSON.stringify(request())) compare(CMP.raw);      // the item being compared, against the build as it is now
    if (again) run(true);
  }

  // What each worn flask and charm does (headless.lua flaskLines says what the keys mean): how much, how long, how often (27 Dec 2026)
  const bottleRows = (o) => {
    const rows = [], secs = (v) => `${num(v, 1)} second${+v === 1 ? '' : 's'}`;
    for (const k of ['_flask1', '_flask2', '_charm1', '_charm2', '_charm3', '_charm4', '_charm5', '_charm6']) {
      let e; try { e = o[k] && JSON.parse(o[k]); } catch { e = null; }
      if (!e) continue;
      const said = [], gets = [['life', 'life'], ['mana', 'mana'], ['es', 'energy shield'], ['ward', 'Runic Ward']].filter(([x]) => e[x]);
      if (e.off && !/charm/.test(k)) { rows.push(`<tr><td>${esc(e.name)}</td><td class="bottle">cannot be used</td></tr>`); continue; }      // (Reverie, Blackflame: "Cannot use Life Flasks")
      if (e.off) said.push('does nothing: no charm slot for it');
      for (const [x, name] of gets) said.push(`${num(e[x])} ${name}${e.constant ? '' : e[`${x}Now`] === e[x] ? ' at once' : e.seconds ? ` over ${secs(e.seconds)}${e[`${x}Now`] ? `, ${num(e[`${x}Now`])} of it at once` : ''}` : ''}`);
      for (const [x, name] of [['lifeOver', 'life'], ['manaOver', 'mana']]) if (e[x]) said.push(`can fill you above your maximum, up to ${num(e[x])} ${name}`);
      if (e.lifeLater) said.push(`${num(e.lifeLater)} more life after that, unless you are full`);
      if (/charm/.test(k) && !e.off && !e.constant && e.seconds) said.push(`lasts ${secs(e.seconds)}`);
      if (e.constant) said.push('always on');
      if (e.uses != null) said.push(`${e.uses} use${e.uses === 1 ? '' : 's'} when full`); else if (e.used === 0) said.push('uses no charges');
      if (e.back) said.push(`a use comes back by itself every ${secs(e.back)}`);
      if (e.free) said.push(`${num(e.free)}% chance a use is free`);
      if (e.when && !e.off) said.unshift(`used when ${e.when}`); else if (e.noHand && !e.off) said.unshift('cannot be used by hand');
      if (!e.off) said.push(...(e.also || []));
      rows.push(`<tr><td>${esc(e.name)}</td><td class="bottle">${esc(said.join('; '))}</td></tr>`);
    }
    return rows.length ? `<tr><th colspan="2">Flasks and charms</th></tr>${rows.join('')}` : '';
  };
  // What passives and gear give that is no part of a hit or a pool (headless.lua passiveRows): each time something happens, sums, and how
  // long things last (27 Dec 2026)
  const otherRows = (o) => {
    const read = (k) => { try { return JSON.parse(o[k] || '[]'); } catch { return []; } };
    const part = (title, rows) => (rows.length ? `<tr><th colspan="2">${title}</th></tr>${rows.map(([a, b]) => `<tr><td>${esc(a)}</td><td class="said">${esc(b)}</td></tr>`).join('')}` : '');
    return part('Each time', read('_each').map((x) => [x.when[0].toUpperCase() + x.when.slice(1), x.gets.join('; ')]))
      + part('More of your passives and gear', read('_totals').map((x) => [x.label, x.text]))
      + part('How long things last', read('_lasts').map((x) => [x.label, `${num(x.seconds, 2)} second${+x.seconds === 1 ? '' : 's'}`]));
  };
  const num = (v, d = 0) => (v == null || isNaN(v) ? '-' : Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(2) + 'm' : Math.abs(v) >= 1e4 ? (v / 1e3).toFixed(1) + 'k' : (+v).toLocaleString('en', { maximumFractionDigits: d }));
  function row(label, v, opts = {}) {
    if (v == null || (opts.hideZero && !v)) return '';
    const cls = opts.bad ? ' class="bad"' : opts.good ? ' class="good"' : '';
    return `<tr${opts.tip ? ` title="${esc(opts.tip)}"` : ''}><td>${esc(label)}</td><td${cls}>${typeof v === 'string' ? esc(v) : num(v, opts.d || 0)}${opts.unit || ''}</td></tr>`;
  }

  // What gear, runes and passives give that no plain figure holds (tools/eng_hooks_gear.py), one row each and only when it is there (27 Dec 2026):
  // [group, key in the answer, name on the page, help, how it is shown]. The table, the item compare and a passive's tooltip all go by this list.
  //   d: decimals, unit: after the number, less: the lower the better, signed: + or - before it, both: compared only when it is there before and
  //   after, alone: not compared, cmp: its name in a compare, get: where it is no plain key
  const yes = (v) => v === true || v === 'true';
  const inList = (o, name) => { const s = Object.keys(o).filter((k) => /^_skilldps\d+$/.test(k)).map((k) => String(o[k]).split('|')).find(([n]) => n === name); return s ? +s[1] : 0; };
  const OURS = [
    ['skill', 'OurOnTopOfHit', 'Added on top of each hit', 'Damage that comes along with the hit: Broken Stance or Wind Blades, whichever your build has. It is already in the average hit and the damage per second above.'],
    ['skill', 'OurImpale', (o) => `Each Impale it leaves stores${yes(o.OurImpaleElectrified) ? ' (Lightning damage)' : yes(o.OurImpaleSpectral) ? ' (Chaos damage)' : ''}`, 'A hit can leave an Impale on the enemy. It does nothing by itself: another attack takes it out again and deals this much more.', { cmp: 'stored in each Impale the main skill leaves' }],
    ['skill', 'OurImpaleRate', 'Impales it leaves per second', 'How many Impales this skill leaves on the enemy each second.', { d: 1, cmp: 'Impales the main skill leaves per second' }],
    ['skill', 'OurExtracted', 'Damage a hit gains from Impales', 'What this skill gains by taking Impales out of the enemy that another skill of yours left there. It is already in the average hit.'],
    ['skill', 'EffectiveCooldown', 'Cooldown', 'How long this skill needs before it can be used, or set off, again. If you have a chance to not use up the cooldown, this is the average with that chance.', { d: 2, unit: ' seconds', less: true, both: true, cmp: 'cooldown of the main skill' }],
    ['skill', 'OurGloryTime', 'Enough Glory for it again after', 'This skill can only be used with enough Glory. This is how long the Glory from your gear and passives takes to fill it. Glory you get from hitting enemies comes on top, so it can be sooner.', { d: 1, unit: ' seconds', less: true, both: true, cmp: 'until the main skill has its Glory again' }],
    ['skill', 'ParryRangeNonProj', 'Parry range', 'How far off an enemy can be for you to Parry its melee hits.', { d: 1, unit: ' metres', both: true }],
    ['skill', 'ParryRangeProj', 'Parry range against projectiles', 'How far off a projectile can be for you to Parry it.', { d: 1, unit: ' metres', both: true }],
    ['skill', 'OurDivinityCost', 'Divinity each use costs', 'Your skills are paid with Divinity in place of mana or life.', { less: true }],
    ['skill', 'OurLifePerUse', 'Life lost each time you use it', 'What your own gear or passives take from you whenever you use this skill. It is not part of the cost.', { less: true }],
    ['skill', 'OurLifeGainPerUse', 'Life back each time you use it', 'Life your gear or passives give back whenever you use this skill.'],
    ['skill', 'OurManaGainPerUse', 'Mana back each time you use it', 'Mana your gear or passives give back whenever you use this skill. If that is only a chance, this is the average.'],
    ['skill', 'OurShieldPerUse', 'Energy shield each time you use it', 'Energy shield you gain (+) or give up (-) whenever you use this skill.', { signed: true }],
    ['skill', 'OurWardPerUse', 'Runic Ward each time you use it', 'Runic Ward you gain whenever you use this skill.', { signed: true }],
    ['beside', 'OurThorns', 'Thorns damage, each time', 'What an enemy takes each time your Thorns go off, which is mostly when it hits you in melee. How often that is depends on the fight: say it under Settings, and it is counted.'],
    ['beside', 'thorns', 'Thorns damage per second', 'Your Thorns damage times how often it goes off: from your own hits, where your gear says so, and from the number you gave under Settings. It is in "All your skills together, per second".', { get: (o) => inList(o, 'Thorns') }],
    ['beside', 'OurReflected', 'Thrown back at whoever hits you in melee', 'Part of the physical damage of a melee hit you take is dealt to the attacker too. This is for one such hit of the enemy chosen under Settings. It is not in the damage per second.'],
    ['beside', 'OurParryDamage', 'Damage when you make an enemy Parried', 'Physical damage from the Corrupted Blood that is on the enemy at that moment. It is not in the damage per second.'],
    ['beside', 'OurTotemIgniteDPS', 'Ignite from your gear, per second', 'Fire damage over time that an item of yours puts on enemies near you or near your totems, without a hit. Only the strongest Ignite on an enemy burns, so it does not add up with the Ignite of a skill.'],
    ['beside', 'OurTotemThorns', 'Thorns damage of a totem, each time', 'Fire damage an enemy takes each time it hits one of your totems in melee. It is not in the damage per second.'],
    ['beside', 'OurSideGround', 'Blood Ground you leave behind, per second', 'Physical damage an enemy takes while it stands on it. It is in "All your skills together, per second".'],
    ['beside', 'OurSidePoison', 'Poison from your blocks, per second', 'Each hit you block poisons the enemy. It goes by the number of hits you block each second. It is in "All your skills together, per second".'],
    ['skill', 'OurBloodASecond', 'Corrupted Blood you put on, per second', 'The enemy loses this much more life while something damages it. The hits that put it on cannot use it up, so it adds nothing until something else hits too: another skill, a minion or damage over time.'],
    ['beside', 'OurBloodOfBlocks', 'Corrupted Blood from your blocks, per second', 'Each hit you block puts Corrupted Blood on the enemy, and it loses that much more life while you damage it. It is in "All your skills together, per second".'],
    ['beside', 'Minion.OurExplodes', 'Explosion when one of your minions dies', 'Physical damage to the enemies near it. It is not in the damage per second, as it only happens when a minion dies.', { cmp: 'damage of the explosion when a minion dies' }],
    ['defence', 'sharedGuardAbsorb', 'Guard', 'Guard takes the damage of hits before your energy shield and your life, until it is used up or runs out. It counts in Effective health.'],
    ['defence', 'OurLifeOverflow', 'Life above your maximum', 'Your recovery can fill you past full life, by half of it at most. This is how far, by the number under Settings. It counts in Effective health.', { alone: true }],
    ['defence', 'OurWardOverflow', 'Runic Ward above your maximum', 'Your recovery can fill your Runic Ward past its maximum, by half of it at most. This is how far, by the number under Settings. It counts in Effective health.', { alone: true }],
    ['defence', 'OurDivinity', 'Divinity', 'Made from your energy shield, and spent on skills as mana is. It is not counted in Effective health.'],
    ['defence', 'OurDivinityRegen', 'Divinity back per second', 'Divinity comes back by itself, 8% of its maximum each second.', { d: 1 }],
    ['defence', 'Minion.OurLeechToYou', 'Life from the leech of one minion, per second', 'When this minion leeches life with its hits, you leech a share of it too.', { d: 1 }],
  ];
  const ENDLESS = 'Effective health has no limit here: with the enemy and the settings chosen, an average hit never brings you down, because it is blocked or avoided, does no damage, or as much comes back before the next one. Damage over time is not in it, and a hit bigger than the biggest ones listed under Defence still kills you, as can several in a row that you do not block or avoid.';
  const oursOf = (o, [, k, , , x = {}]) => (x.get ? x.get(o) : +o[k]) || 0;
  const ourRows = (o, group) => OURS.filter((r) => r[0] === group).map((r) => {
    const v = oursOf(o, r), [, , label, tip, x = {}] = r;
    if (!v) return '';
    return row(typeof label === 'function' ? label(o) : label, x.signed ? `${v > 0 ? '+' : '-'}${num(Math.abs(v), x.d || 0)}` : v, { ...x, tip });
  }).join('');

  function render() {
    const el = $('#calcPanel'); if (!el) return;
    const o = C.out || {}, req = C.sent || request();
    const groups = Object.keys(o).filter((k) => /^_group\d+$/.test(k)).sort((a, b) => +a.slice(6) - +b.slice(6));
    const stage = S.plan && S.plan.b ? S.plan.b.stages[S.plan.i] : null;
    const minion = o['Minion.TotalDPS'] != null || o['Minion.Life'] != null;
    // green at this build's own maximum, red while under it and under 75% too (gear_gaps.js resCap)
    const res = (e) => { const v = o[e + 'Resist'], cap = resCap(o, e), miss = resMissing(o, e); return row(`${e} resistance${cap !== 75 ? ` (maximum ${cap}%)` : ''}`, v, { unit: '%', bad: miss > 0 && v < 75, good: !miss }); };
    let h = `<button class="bpClose" id="calcX" title="Close">&#10005;</button><h4>Build stats ${C.busy || C.zero ? '<span class="busy">working...</span>' : ''}</h4>`;
    if (C.error) h += `<p class="bad">${esc(C.error)}</p>`;
    h += `<label class="row">Main skill <select id="calcMain">${groups.length ? groups.map((g) => `<option value="${g.slice(6)}"${+g.slice(6) === C.main ? ' selected' : ''}>${esc(o[g])}</option>`).join('') : '<option>(calculate first)</option>'}</select></label>`;
    const parts = String(o._parts || '').split(';;').filter(Boolean);
    const known = parts.length > 1 && C.vers && C.vers.key === partKey(req) ? C.vers.dps : [], vers = (i) => (known[i] == null ? '' : `: ${num(known[i])} a second`);
    if (parts.length > 1) h += `<label class="row">Version <select id="calcPart" title="This skill has more than one kind of damage. The numbers below count one at a time.">${parts.map((p, i) => `<option value="${i + 1}"${i + 1 === (+o._part || 1) ? ' selected' : ''}>${esc(p)}${vers(i)}</option>`).join('')}</select></label>`;
    // (an Elemental Storm is the Element its Hit dealt most of: the others show 0, which looked like a fault)
    if (parts.length > 1 && o._partOf === 'ElementalStormPlayer' && !(o.TotalDPS > 0)) h += '<p class="note" id="calcStormNote">The storm takes the Element that the hit setting it off dealt most of. In this build that is another Element, so this version never happens.</p>';
    // (27 Dec 2026: only what a minion does by itself could be seen)
    const commands = String(o._commands || '').split(';;').filter(Boolean).map((x) => x.split('|')), [own, ownIs] = String(o._commandOwn || '').split('|'), picked = commands.find(([id]) => id === o._command) || [];
    if (commands.length) {
      h += `<label class="row">Minion's skill <select id="calcCommand" title="What the minion does by itself, another of its attacks, or one of its Command Skills. The game has no names for most of these attacks, so they are named here after what they do.">${[['', ownIs === '1' ? own : `${own} (by itself)`], ...commands].map(([id, n, kind]) => `<option value="${esc(id)}"${id === (o._command || '') ? ' selected' : ''}>${!kind && (id || ownIs === '1') ? 'Command: ' : ''}${esc(n)}</option>`).join('')}</select></label>`;
      if (o._command && picked[2]) h += '<p class="note" id="calcCommandNote">A minion chooses its attacks by itself, and how often it uses this one is not known. These numbers are for one minion, and for one hit at a time. "All your skills together, per second" leaves this attack out.</p>';
      else if (o._command) h += '<p class="note" id="calcCommandNote">Each time you use a Command, one of your minions carries it out. These numbers are for that one minion, and for one hit at a time. "All your skills together, per second" leaves this Command out, because how often you use it is up to you.</p>';
    }
    h += `<label class="row">Gear <select id="calcGear"><option value="build"${C.gearFrom === 'build' ? ' selected' : ''}>the build stage's (left)</option><option value="mine"${C.gearFrom === 'mine' ? ' selected' : ''}>my own (${C.mine.length} pasted)</option><option value="none"${C.gearFrom === 'none' ? ' selected' : ''}>none</option></select></label>`;
    const from = C.gearFrom === 'mine' ? `${req.gear.length} of your own items` : C.gearFrom === 'build' ? (stage ? `${req.gear.length} item${req.gear.length === 1 ? '' : 's'} from "${esc(StepLevels.shown(stage))}"` : 'none: pick a build on the left, or paste your own below') : 'none';
    h += `<p class="note">Gear: ${from}. ${req.skills.length} skill${req.skills.length === 1 ? '' : 's'}, ${req.alloc.length} passive${req.alloc.length === 1 ? '' : 's'}, level ${req.level}.</p>`;
    // passives picked or taken back that wait for Apply: the numbers are of the tree before them, and nothing said so (27 Dec 2026)
    { const n = C.waits = waitsOn();
      if (n) h += `<p class="note" id="calcWait">${n} change${n > 1 ? 's' : ''} on the tree wait${n > 1 ? '' : 's'} for Apply and ${n > 1 ? 'are' : 'is'} not in these numbers yet.</p>`; }
    // which weapon set is counted, when there is more than one to count (nothing said so, 27 Dec 2026)
    { const n = +o._weaponSet, held = new Set((req.gear || []).map((g) => setOf(slotKey(g.slot))).filter(Boolean));
      if (n && (held.size > 1 || req.alloc.some(([, m]) => m))) h += `<p class="note" id="calcSet">Counted with weapon set ${'I'.repeat(n)} in your hands, and the passives of that set${n !== (req.weaponSet || 1) ? ', as this skill is used with it' : ''}.</p>`; }
    { const now = (+o._part || 1) - 1, top = known.length === parts.length ? known.indexOf(Math.max(...known)) : -1;
      if (top >= 0 && top !== now && known[top] > known[now] * 1.2) h += `<p class="note" id="calcVers">This skill does more than one kind of damage, and these numbers count one at a time. ${esc(parts[top])} is the biggest: ${num(known[top])} a second. Pick it under Version.</p>`; }
    if (C.out) {
      h += '<table class="calc">';
      h += `<tr><th colspan="2">${esc(o._mainSkill || 'Main skill')}${parts.length > 1 ? ` <small>(${esc(parts[(+o._part || 1) - 1] || '')})</small>` : ''}${o._command ? ` <small>(${picked[2] ? '' : 'Command: '}${esc(picked[1] || '')})</small>` : ''}</th></tr>`;
      if (minion && o._command) {
        const dps = o['Minion.TotalDPS'], stored = +o['Minion.StoredUses'] || 1;
        h += row('Damage of one hit', o['Minion.AverageDamage'], { hideZero: true }) + row('Can be used again after', o['Minion.Cooldown'], { d: 2, unit: ' seconds', hideZero: true }) + (stored > 1 ? row('Uses it can store', stored) : '') + row(picked[2] && !o['Minion.Cooldown'] ? 'Damage per second, if it did nothing else' : 'Damage per second, one hit each time it is ready', dps, { hideZero: true })
          + ['Ignite', 'Bleed', 'Poison'].map((k) => row(`${k} per second`, o[`Minion.${k}DPS`], { hideZero: true })).join('') + row('Damage over time per second', o['Minion.TotalDot'], { hideZero: true }) + row('Minion critical hit chance', o['Minion.CritChance'], { d: 1, unit: '%' }) + row('Minion life', o['Minion.Life']);
      } else if (minion) {
        // (one wolf of eight stood there as the skill's damage: 47,079 of 376,634, 26 Dec 2026)
        const n = minionsOut(o);
        h += row(n > 1 ? 'Damage per second, each minion' : 'Minion damage per second', o['Minion.TotalDPS']) + (n > 1 ? row(`Damage per second, all ${n} of them`, o['Minion.TotalDPS'] * n) : '') + row('Minion hit', o['Minion.AverageHit']) + row('Minion attacks / casts per second', o['Minion.Speed'], { d: 2 }) + (/^Squire: /.test(o._mainSkill || '') ? '' : row('Minion life', o['Minion.Life']));      // (the Squire's goes by a Toughness of its own)
      } else {
        h += row('Damage per second', o.TotalDPS) + row('Average hit', o.AverageHit) + row('Uses per second', o.Speed, { d: 2 }) + row('Critical hit chance', o.CritChance, { d: 1, unit: '%' });
        h += row('Damage over time per second', o.TotalDot, { hideZero: true }) + row('Ignite per second', o.IgniteDPS, { hideZero: true }) + row('Bleed per second', o.BleedDPS, { hideZero: true }) + row('Poison per second', o.PoisonDPS, { hideZero: true });
      }
      h += ourRows(o, 'skill') + row('All your skills together, per second', o.FullDPS, { hideZero: true });
      { const b = ourRows(o, 'beside'); if (b) h += `<tr><th colspan="2">Damage beside your skills</th></tr>${b}`; }
      h += '<tr><th colspan="2">Defence</th></tr>';
      h += row('Life', o.Life) + row('Energy shield', o.EnergyShield, { hideZero: true }) + row('Runic Ward', o.Ward, { hideZero: true }) + row('Mana', o.Mana) + row('Spirit', o.Spirit) + row('Spirit left unreserved', o.SpiritUnreserved, { hideZero: false, bad: o.SpiritUnreserved < 0 }) + (o.SpiritUnreservedOther != null ? row(`Spirit left on weapon set ${+o._spiritSet === 2 ? 'II' : 'I'}`, o.SpiritUnreservedOther, { bad: o.SpiritUnreservedOther < 0 }) : '');
      h += row('Armour', o.Armour, { hideZero: true }) + row('Evasion', o.Evasion, { hideZero: true }) + row('Chance to block', o.EffectiveBlockChance, { hideZero: true, unit: '%' });
      h += res('Fire') + res('Cold') + res('Lightning') + row(`Chaos resistance${chaosImmune(o) ? ' (immune to chaos damage)' : ''}`, o.ChaosResist, { unit: '%', bad: o.ChaosResist < 0 && !chaosImmune(o) });
      h += ourRows(o, 'defence');
      h += (yes(o.OurEndless) ? row('Effective health', 'no limit', { good: true, tip: ENDLESS }) : row('Effective health', o.TotalEHP, { hideZero: true })) + row('Biggest physical hit you survive', o.PhysicalMaximumHitTaken) + row('Biggest fire hit', o.FireMaximumHitTaken) + row('Biggest cold hit', o.ColdMaximumHitTaken) + row('Biggest lightning hit', o.LightningMaximumHitTaken) + row('Biggest chaos hit', o.ChaosMaximumHitTaken);
      h += '<tr><th colspan="2">Attributes</th></tr>';
      h += row('Strength', o.Str, { bad: o.ReqStr > o.Str }) + row('Dexterity', o.Dex, { bad: o.ReqDex > o.Dex }) + row('Intelligence', o.Int, { bad: o.ReqInt > o.Int });
      h += extraRows(o);
      h += '</table>';
      { const b = bottleRows(o); if (b) h += `<table class="calc bottles">${b}</table>`; }      // (a table of its own: its long texts pushed the numbers' names into two lines)
      { const b = otherRows(o); if (b) h += `<table class="calc bottles others">${b}</table>`; }
      // an item the calculator has no numbers for (a base it does not know, or one that cannot be held beside the rest): said, where
      // its slot was counted as empty without a word (23 Dec 2026)
      if (o._worn != null) {
        const isFlask = (x) => /^Flask/.test(x), on = new Set(String(o._worn).split(';;'));
        // (a guide's flasks the other way round are worn in their own places, so flasks are only counted)
        const flasks = [...on].filter(isFlask).length >= (req.gear || []).filter((g) => isFlask(slotKey(g.slot))).length;
        const out = (req.gear || []).map((g) => [slotKey(g.slot), g]).filter(([k]) => k && !on.has(k) && !(flasks && isFlask(k)) && !(/^Charm/.test(k) && +k.slice(6) > (o.CharmLimit ?? 9))).map(([k, g]) => wasName(g) || k);      // (charms past the open slots: said below, with why)
        if (out.length) h += `<p class="bad">${esc(`Not counted in these numbers: ${out.join('; ')}. The calculator does not know ${out.length > 1 ? 'these items' : 'this item'}, or ${out.length > 1 ? 'they' : 'it'} cannot be worn with the rest.`)}</p>`;
      }
      if (yes(o.OurEndless)) h += `<p class="note" id="calcEndless">${esc(ENDLESS)}</p>`;
      for (const [, s] of attributeShort(o)) h += `<p class="bad">${esc(s)}</p>`;
      for (const s of runsDry(o)) h += `<p class="bad">${esc(s)}</p>`;
      // why Spirit, resistances or attributes come out short: gear the guide lists without its rolls (gear_gaps.js)
      for (const s of gearGaps(o, req.gear, C.gearFrom === 'build' && S.plan && S.plan.b ? S.plan.b.patch : '', +o._weaponSet || req.weaponSet, new Set(req.alloc.map(([id]) => (S.model.nodes.get(id) || {}).name)))) h += `<p class="note">${esc(s)}</p>`;
      for (const s of notCounted(o, C.options, C.config, new Set(req.alloc.map(([id]) => (S.model.nodes.get(id) || {}).name)), req.skills)) h += `<div class="note">${saidAs(s, esc)}</div>`;
      if (C.gearFrom === 'mine' && C.mineQuest && S.extras && S.extras.questAskHtml) h += S.extras.questAskHtml(C.mineQuest.of);
      const fn = fillNote(); if (fn) h += `<p class="note">${esc(fn)}</p>`;
      // (Infusions held: no damage hangs on how many, so they are only said; 27 Dec 2026)
      if (o.OurInfusionTime) h += `<p class="note">Infusions: up to ${['Cold', 'Fire', 'Lightning'].map((e) => `${o[`OurInfusions${e}`]} ${e}`).join(', ')}. Each lasts ${num(o.OurInfusionTime, 1)} seconds.</p>`;
      const boss = C.options.find((x) => x.var === 'enemyIsBoss');
      const bossNow = boss && (C.config.enemyIsBoss || boss.default);
      const bossLabel = boss && boss.list ? (boss.list.find((x) => x.val === bossNow) || {}).label : '';
      h += `<p class="note">The engine worked this out in ${o._seconds}s${bossLabel ? `, against: ${esc(bossLabel)}` : ''}. Change the enemy and your conditions under Settings below. It works it out again by itself while this panel is open.</p>`;
    } else if (!C.busy && !C.error) h += '<p class="note">Working it out...</p>';
    h += mineHtml();
    h += extraHtml();
    h += compareHtml();
    h += supportHtml();
    h += powerHtml();
    h += settingsHtml();
    const typing = document.activeElement && document.activeElement.id === 'extraBox' ? document.activeElement : null, at = typing && [typing.value, typing.selectionStart, typing.selectionEnd];
    el.innerHTML = h;
    if (at) { const b = $('#extraBox'); b.value = at[0]; b.focus({ preventScroll: true }); b.setSelectionRange(at[1], at[2]); }      // (an answer that came while you were typing there)
  }

  // ------------------------------------------------------------ your own gear, pasted from the game
  function mineHtml() {
    let h = `<details class="mine"${C.mineOpen ? ' open' : ''}><summary>Your own gear <small>(${C.mine.length} item${C.mine.length === 1 ? '' : 's'})</small></summary><div class="opts">`;
    h += '<p class="note">In the game, hover an item and press Ctrl+C. Then click in the box and press Ctrl+V. It goes into its slot (a new one replaces the old), and Gear above switches to your own.</p>';
    h += `<textarea id="mineBox" placeholder="Paste an item here" spellcheck="false"></textarea>`;
    if (C.mineMsg) h += `<p class="bad">${esc(C.mineMsg)}</p>`;
    if (C.mine.length) {
      h += '<ul class="mineList">' + C.mine.slice().sort((a, b) => SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot)).map((g) => {
        const i = C.mine.indexOf(g);
        return `<li data-mine="${i}"><select data-mineslot="${i}">${slotsOk(g).map((s) => `<option${s === g.slot ? ' selected' : ''}>${s}</option>`).join('')}</select> <b class="r-${esc(g.rarity)}">${esc(g.name)}</b>${g.rarity === 'rare' ? ` <button data-mineref="${i}" title="Which of its lines costs least to lose: the one to reforge">Reforge?</button>` : ''} <button data-minedel="${i}" title="Take it out">&#10005;</button></li>`;
      }).join('') + '</ul>';
      h += '<button id="mineClear">Clear all</button>';
    }
    return h + '</div></details>';
  }

  // ------------------------------------------------------------ extra lines: a Waystone's, a Tablet's, a Relic's (27 Dec 2026)
  // The engine answers for each line: counts, waits for a setting, has no number in it and why, or could not be read (headless.lua extraSaid)
  const extraSaid = () => String((C.out && C.sent && C.sent.extra === C.extra && C.out._extra) || '').split(';;').filter(Boolean).map((x) => x.split('|'));
  const isSet = (v) => { const o = C.options.find((x) => x.var === v), now = v in C.config ? C.config[v] : o && (o.value != null ? o.value : o.default); return !(!o ? !now : now == null || now === false || now === 0 || now === '' || now === 'NONE' || now === 'None'); };
  function extraHtml() {
    const all = extraSaid(), asks = ([, s, v]) => (s === 'ask' ? v.split(',').filter((x) => !isSet(x)) : []), name = (v) => { const o = C.options.find((x) => x.var === v); return o ? o.label.replace(/:$/, '') : v; };
    const waits = all.filter((x) => asks(x).length), counts = all.filter((x) => x[1] === 'counts' || (x[1] === 'ask' && !asks(x).length)), none = all.filter((x) => x[1] === 'none'), unread = all.filter((x) => x[1] === 'unread');
    const list = (id, title, rows, more) => (rows.length ? `<div class="note" id="${id}">${title}<ul>${rows.map((x) => `<li>${esc(x[0])}${more ? `<br><small>${esc(more(x))}</small>` : ''}</li>`).join('')}</ul></div>` : '');
    let h = `<details class="mine" data-sec="extra"${C.openSections.has('extra') ? ' open' : ''}><summary>Extra lines, such as a Waystone's${C.extra.trim() ? ` <small>(${all.length ? `${counts.length} of ${all.length} count${counts.length === 1 ? 's' : ''}` : 'working...'})</small>` : ''}</summary><div class="opts">`;
    h += '<p class="note">In the game, hover a Waystone, Tablet or Relic and press Ctrl+C, then click in the box and press Ctrl+V. Or type lines yourself, one under the other. They count until you clear them.</p>';
    h += `<textarea id="extraBox" placeholder="Monsters deal 20% increased Damage" spellcheck="false">${esc(C.extra)}</textarea>`;
    if (C.extra.trim()) {
      h += '<button id="extraClear">Clear</button>';
      h += list('extraCounts', 'Counted in the numbers above:', counts) + list('extraWaits', 'Counted once you answer this under Settings below:', waits, (x) => asks(x).map(name).join('; '))
        + list('extraNone', 'No number changes by these:', none, (x) => (x[2] || 'nothing the calculator works out uses it') + '.') + list('extraUnread', 'Not understood, so not counted:', unread);
      if (!all.length && C.out && C.sent && C.sent.extra === C.extra && !C.busy) h += '<p class="note">There is no line in it that could count.</p>';
    }
    return h + '</div></details>';
  }
  // what a fight with those lines comes to: numbers the page leaves out without them
  function extraRows(o) {
    if (!(C.sent && C.sent.extra) || !o._extra) return '';
    const pc = { unit: '%', d: 1, hideZero: true };
    return '<tr><th colspan="2">The enemy, with your extra lines</th></tr>'
      + (o.OurMonsterLife != null ? row('Its Life, against one without them', `${num(o.OurMonsterLife * 100)}%`) : '') + row('Seconds between its Hits', o.enemySkillTime, { d: 2 }) + row('Seconds you survive its Hits', o.EHPSurvivalTime, { d: 1 }) + row('Its critical hit chance', o.EnemyCritChance, { unit: '%', d: 1 }) + row('Your chance to evade', o.EvadeChance, pc)
      + row('A Hit Shocks you', o.OurShockOnYou, pc) + row('A Hit Ignites you', o.OurIgniteOnYou, pc) + row('A Hit makes you Bleed', o.OurBleedOnYou, pc) + row('A Hit Poisons you', o.OurPoisonOnYou, pc) + row('A Hit fills this much of a Freeze', o.OurFreezeOnYou, pc) + row('A Hit Chills you by', o.OurChillOnYou, pc)
      + row('Armour left after its Hits', o.OurArmourLeft) + row('Damage over time you take each second', (+o.TotalBuildDegen || 0) + (+o.TotalDegen || 0), { hideZero: true }) + row('Your Hit thrown back at you', o.OurThrownBack, { hideZero: true })
      + row('Life Flask Charges by themselves, each second', o.OurLifeFlaskCharges, { d: 2 }) + row('Mana Flask Charges by themselves, each second', o.OurManaFlaskCharges, { d: 2 })
      + row('Honour', o.OurHonour) + row('Honour Resistance', o.OurHonourResist, { unit: '%' }) + row('Honour lost of every 100', o.OurHonourLost);
  }

  const CMP = { raw: '', name: '', rarity: '', slots: [], busy: false, base: null, outs: [], error: '', ref: null };
  const without = (raw, u) => raw.replace(/\r\n/g, '\n').split('\n').filter((_, i) => !u.idx.includes(i)).join('\n');
  // the slots an item can be tried in: every ring or charm slot, the rest its one slot
  function slotsFor(raw) {
    const cls = classOf(raw);
    // (a third ring slot, which some ascendancies open, when a ring is worn there)
    if (/ring/.test(cls)) return ['Ring 1', 'Ring 2', ...((request().gear || []).some((g) => slotKey(g.slot) === 'Ring 3') ? ['Ring 3'] : [])];
    if (/charm/.test(cls)) return ['Charm 1', 'Charm 2', 'Charm 3', ...(request().gear || []).map((g) => slotKey(g.slot)).filter((s) => /^Charm/.test(s) && RARE_SLOT.test(s))];
    if (COIN.test(cls)) return ["Prospero's Coin 1", "Prospero's Coin 2"];
    if (OFFHAND.test(cls)) return [inSet('Weapon 2', setFor(cls))];
    if (/helmet|body armour|glove|boot|amulet|belt|flask/.test(cls)) return [slotFor(raw)];
    return hands(cls, setFor(cls));      // (both hands, over a guide's gear too: a sceptre was only tried in place of the wand, 26 Dec 2026; a guide that fights with set II: an item tried in set I changed nothing, 25 Dec 2026)
  }
  async function swapRun(list, page = request()) {
    const r = await fetch('calc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ page: { ...page, mainName: C.mainName }, swaps: list }) });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || 'no answer');
    if (!j.swaps) throw new Error('the engine is older than this page: restart the program (or the page server)');
    return j;
  }
  async function compare(raw) {
    raw = pasted(raw);
    await basesReady;
    const no = notWorn(raw);
    if (no) { Object.assign(CMP, { turn: (CMP.turn || 0) + 1, busy: false, raw: '', outs: [], ref: null, error: no }); render(); return; }
    const lines = raw.split('\n'), r = lines.findIndex((l) => /^Rarity:/.test(l));
    Object.assign(CMP, { raw, rarity: (lines[r].split(':')[1] || '').trim().toLowerCase(), name: [lines[r + 1], lines[r + 2]].filter((l) => l && !/^-+$/.test(l)).join(', '),
      slots: slotsFor(raw), busy: true, base: null, outs: [], error: '', ref: null, shut: false, asks: [] });
    render();
    // (what was worn is read from this question, not from the last one Build Stats sent: while that was still busy, a slot
    // with an item in it was called empty, 23 Dec 2026)
    const page = CMP.page = inUse(request(), CMP.slots[0]);
    CMP.sig = JSON.stringify(request());
    const mine = CMP.turn = (CMP.turn || 0) + 1;        // (another item pasted, or Clear, meanwhile: this answer is not wanted)
    try {
      const j = await swapRun(CMP.slots.map((slot) => ({ slot, raw })), page);
      if (mine !== CMP.turn) return;
      CMP.base = j.out; CMP.outs = j.swaps;
      // (an empty charm slot the belt does not open is no place for it: "Wear it: the slot is empty" was said of it, 26 Dec 2026)
      const open = (s) => !/^Charm/.test(s) || !(j.out.CharmLimit != null) || +s.slice(6) <= j.out.CharmLimit || (page.gear || []).some((g) => slotKey(g.slot) === s);
      CMP.shut = CMP.slots.some((s) => /^Charm/.test(s)) && !CMP.slots.some(open);
      if (!CMP.shut) { CMP.outs = CMP.outs.filter((_, n) => open(CMP.slots[n])); CMP.slots = CMP.slots.filter(open); } else { CMP.outs = CMP.outs.slice(0, 1); CMP.slots = CMP.slots.slice(0, 1); }
    } catch (e) { if (mine !== CMP.turn) return; CMP.error = String(e.message || e); }
    CMP.busy = false; render();
    // a line of it that waits for a setting: the settings this build has with the item on (28 Dec 2026: such a line was only listed, and the numbers stood still)
    if (CMP.error || CMP.shut || !waitsFor(itemLines(raw), null, {}, true)) return;
    try {
      const at = CMP.slots[0], gear = [...(page.gear || []).filter((g) => slotKey(g.slot) !== at), { slot: at, raw }];
      const k = await (await fetch('calc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...page, gear, mainName: C.mainName, options: true }) })).json();
      if (mine !== CMP.turn) return;
      CMP.asks = waitsFor(itemLines(raw), (k.out && k.out._options) || [], C.config); if (CMP.asks.length) render();
    } catch { /* no answer: nothing more to say */ }
  }
  // which modifier to reforge: each one taken off the item in turn, against the item as it is, in one slot
  async function reforge(raw, slot, label) {
    const units = modUnits(raw);
    const ref = CMP.ref = { label, slot, units, busy: true, rows: [], error: '', sig: JSON.stringify(request()) };     // (its own: cleared meanwhile, CMP.ref is another or none)
    if (!units.length) { ref.busy = false; ref.error = 'No modifiers of its own found to take off (a unique, or an item with only implicit lines).'; render(); return; }
    render();
    try {
      const j = await swapRun([{ slot, raw }, ...units.map((u) => ({ slot, raw: without(raw, u) }))], inUse(request(), slot));
      const [full, ...rest] = j.swaps;
      if (!full || full._error) throw new Error((full && full._error) || 'the engine could not read the item');
      const dps = (o) => pick(o, 'dps') || 0;
      ref.rows = units.map((u, n) => {
        const o = rest[n];
        if (!o || o._error) return { u, cost: Infinity, html: '<div class="down">the engine could not work this one out</div>' };
        const dD = dps(full) ? (dps(full) - dps(o)) / dps(full) : 0;
        // what losing it costs: damage lost and effective health lost as shares (its resistances, mana and ward are in
        // that): the same weighing as "Wear it or not" (wear_it.js)
        // lines that cost none of that are ordered by how many other numbers they move (a line that changes nothing first)
        const html = diffHtml(full, o), moved = (html.match(/class="(up|down)"/g) || []).length;
        const cost = dD - toughness(full, o) + moved * 1e-6;
        return { u, cost, html };
      }).sort((a, b) => a.cost - b.cost);
    } catch (e) { ref.error = String(e.message || e); }
    ref.busy = false; render();
  }
  function compareHtml() {
    let h = '<h4 class="setH">Compare an item <small>(try it without wearing it)</small></h4>';
    h += '<p class="note">Hover an item in the game (yours, a drop, or one on the trade site), press Ctrl+C, then click in this box and press Ctrl+V. It is tried in its slot against the gear chosen above; nothing is kept. Ctrl+Alt+C (the game\'s advanced copy) works too.</p>';
    h += `<textarea id="cmpBox" placeholder="Paste an item to compare" spellcheck="false"></textarea>`;
    if (CMP.error) h += `<p class="bad">${esc(CMP.error)}</p>`;
    if (CMP.raw && !CMP.error) {
      h += `<p class="note"><b class="r-${esc(CMP.rarity)}">${esc(CMP.name)}</b>${CMP.busy ? ': working it out...' : ''}</p>`;
      if (/^Unidentified$/m.test(CMP.raw)) h += '<p class="note">This item is not identified: only what its base gives is counted. Identify it, copy it again and paste it here to see what it is worth.</p>';
      if (!CMP.busy && CMP.base) {
        h += CMP.slots.map((slot, n) => {
          const o = CMP.outs[n];
          const was = wornIn(slot);
          const head = `In ${esc(slot)}${was ? `, instead of ${esc(wasName(was) || 'what is there')}` : ', an empty slot'}${setOf(slot) && setOf(slot) !== activeSet() ? ` (worked out with weapon set ${'I'.repeat(setOf(slot))} in use)` : ''}`;
          const noDmg = !pick(CMP.base, 'dps') ? `<div class="same">The main skill chosen at the top deals no damage, so damage and speed lines show only in "all skills": choose your damage skill there to see them.</div>` : '';
          return `<div class="calcDiff"><div class="h">${head}:</div>${CMP.shut ? '<div class="down">No charm slot is open with this gear (the belt opens them), so a charm does nothing yet.</div>' : o && !o._error ? verdictHtml(judged(o, !was), /class="(up|down)"/.test(diffHtml(CMP.base, o, OUR_KEYS))) : ''}${linesHtml(CMP.raw, was)}<div class="sub">What that does to your numbers:</div>${!o || o._error ? `<div class="down">${esc((o && o._error) || 'no answer')}</div>` : diffHtml(CMP.base, o, cmpKeys()) + lostSkills(CMP.base, o) + noDmg}</div>`;
        }).join('');
        if (CMP.slots.length > 1) h += bestSlotHtml();
        if ((CMP.asks || []).length) h += `<p class="note" id="cmpAsks">A line of it is not counted yet: it waits for your answer under Settings: ${esc(CMP.asks.slice(0, 3).join('; '))}</p>`;
        h += `<div class="row"><button id="cmpWear">Wear it</button>${CMP.rarity === 'rare' ? ' <button id="cmpRef">Which line to reforge?</button>' : ''} <button id="cmpClear">Clear</button></div>`;
      }
    }
    if (CMP.ref) {
      const R = CMP.ref;
      h += `<div class="refList"><div class="h">Which line of ${esc(R.label)} to reforge${R.busy ? ': taking each line off in turn...' : ''}</div>`;
      // (another level, passive, setting or main skill since: the figures stood on as if they were this build's, 26 Dec 2026)
      if (!R.busy && !R.error && C.last && R.sig !== C.last) h += '<p class="note">The build has changed since: these figures are from before. Ask again for new ones.</p>';
      if (R.error) h += `<p class="bad">${esc(R.error)}</p>`;
      else if (!R.busy) h += '<p class="note">Cheapest to lose first: the top line is the one to reforge. Each shows what the build loses without it.</p><ol>'
        + R.rows.map((x, k) => `<li${k === 0 ? ' class="first"' : ''}><b>${esc(x.u.text.join(' / '))}</b>${x.html}</li>`).join('') + '</ol>';
      h += '</div>';
    }
    return h;
  }
  // (Wear it or not: the rules are in wear_it.js)
  function verdictHtml(v, moves) {
    const li = (xs, c) => xs.map((x) => `<div class="${c}">${esc(x)}</div>`).join('');
    return `<div class="verdict v-${v.cls}"><b>${esc(v.call)}</b>${li(v.no, 'down')}${li(v.ifs, 'down')}${li(v.good, 'up')}${li(v.bad, 'down')}`
      + `${!v.no.length && !v.good.length && !v.bad.length && !v.ifs.length ? `<div class="same">${moves ? 'your damage and effective health stay the same: what else moves is below' : 'nothing this build uses moves: its lines do not help this build'}</div>` : ''}</div>`;
  }
  // The verdict on the compared item in one slot. The level it asks for is in its text: a level 40 character was told "Wear it" of one for
  // level 77, and nothing said that it cannot (27 Dec 2026; the Build check says it the same way)
  function judged(o, empty) {
    const v = verdict(CMP.base, o, empty), need = needsLevel(CMP.raw), at = CMP.page.level || 100;
    if (need > at) {
      v.ifs.unshift(`you can wear it from level ${need}, and you are level ${at}`);
      if (/^Wear it/.test(v.call)) { v.call = `Better, from level ${need}`; v.cls = 'maybe'; }
    }
    return v;
  }
  // an item that fits two slots (a ring, a one-handed weapon): the slot where it helps most
  function bestSlot() {
    const vs = CMP.slots.map((slot, n) => ({ slot, o: CMP.outs[n] })).filter((x) => x.o && !x.o._error)
      .map((x) => ({ ...x, empty: !wornIn(x.slot) })).map((x) => ({ ...x, v: judged(x.o, x.empty) }));
    const ok = vs.filter((x) => !x.v.no.length).sort((a, b) => (Math.abs(b.v.score - a.v.score) > 1e-9 ? b.v.score - a.v.score : b.empty - a.empty));      // (as good in both: the empty one)
    return ok[0] || null;
  }
  function bestSlotHtml() {
    const b = bestSlot();
    return !b ? '' : `<p class="note">Best place for it: <b>${esc(b.slot)}</b> (${esc(b.v.call.toLowerCase())}).</p>`;
  }
  // skills an item gives (a sceptre's, a buckler's Parry ...): one the swap takes away or brings is named
  function lostSkills(a, b) {
    const names = (o) => new Set(Object.keys(o).filter((k) => /^_group\d+$/.test(k)).map((k) => o[k]));
    const x = names(a), y = names(b);
    if (!y.size) return '';
    const gone = [...x].filter((s) => !y.has(s)), come = [...y].filter((s) => !x.has(s));
    return (gone.length ? `<div class="down">loses the skill: ${esc(gone.join(', '))}</div>` : '') + (come.length ? `<div class="up">gives the skill: ${esc(come.join(', '))}</div>` : '');
  }
  const cmpKeys = () => [...KEYS.slice(0, 6), ['ManaRegen', 'mana regeneration per second'], ['Speed', 'main skill uses per second'],
    ['ShockChanceOnHit', 'chance to shock (main skill)'], ...KEYS.slice(6), ...OUR_KEYS];
  // the item now in a slot: its copied text, or the build's lines for it
  const wasLines = (g) => (g ? (g.raw ? itemLines(g.raw) : [...(g.implicits || []), ...(g.mods || [])].flatMap((l) => l.split('\n')).concat(g.anoint && !(g.mods || []).some((l) => /Allocates /.test(l)) ? [`Allocates ${g.anoint}`] : []).map((l) => l.replace(/\{[^}]*\}/g, '').trim()).filter(Boolean)) : []);      // (a line of two, and what it is anointed with, were lost and gained; 26 Dec 2026)
  const wasName = (g) => g && (g.name || (g.raw ? (g.raw.match(/^Rarity:.*\n(.+)/m) || [])[1] : '')) || '';
  // what is worn in a slot of the compared page. A guide can list its flasks the other way round, and the calculator puts each in its own
  // place: a life flask was set against the mana flask (7 steps, 26 Dec 2026)
  function wornIn(slot) {
    const gear = CMP.page.gear || [], kind = slot === 'Flask 1' ? /\bLife Flask\b/ : slot === 'Flask 2' ? /\bMana Flask\b/ : null, text = (g) => `${g.name || ''} ${g.base || ''} ${g.raw || ''} ${g.pob || ''}`;
    const fl = kind ? gear.filter((g) => /^Flask/.test(slotKey(g.slot))) : [], own = fl.filter((g) => kind.test(text(g)));
    return own.length === 1 && fl.every((g) => /\b(Life|Mana) Flask\b/.test(text(g))) ? own[0] : gear.find((g) => slotKey(g.slot) === slot);
  }
  function linesHtml(newRaw, g) {
    const now = wasLines(g), next = itemLines(newRaw);
    // (a guide's unique can have its ranges in place of rolls, "(30-40)% increased": counted at the middle, as the calculator does, 26 Dec 2026)
    const middle = (l) => l.replace(/([+-]?)\((-?\d+(?:\.\d+)?)\s*[-\u2013\u2014]\s*(-?\d+(?:\.\d+)?)\)/g, (m, s, a, b) => s + (+a + +b) / 2);
    // (a guide does not mark its implicit, rune or crafted lines, the game does: the same line was lost and gained, 24 Dec 2026)
    const bare = (l) => l.replace(/ \((implicit|rune|enchant|crafted|fractured|desecrated)\)$/, ''), shape = (l) => middle(l).replace(/[+-]?\d+(\.\d+)?/g, '#');
    const nums = lineNums, colour = (l, on) => ((lineGood(l) > 0) === on ? 'up' : 'down');      // (a bad line gained is no gain, one lost no loss)
    const left = [...now], gain = [], change = [];
    for (const l of next) {
      let i = left.findIndex((x) => x === l); if (i < 0) i = left.findIndex((x) => bare(x) === bare(l));
      if (i >= 0) { left.splice(i, 1); continue; }
      let j = left.findIndex((x) => shape(x) === shape(l)); if (j < 0) j = left.findIndex((x) => shape(bare(x)) === shape(bare(l)));
      if (j >= 0) {
        const [a, b] = [nums(middle(left[j])), nums(l)];
        const by = b.reduce((s, v, k) => s + v - (a[k] || 0), 0), up = by > 0 === biggerIsBetter(l);
        change.push(`<div class="${Math.abs(by) < 1e-9 ? 'same' : up ? 'up' : 'down'}">${esc(left[j])} → ${esc(l)}</div>`);
        left.splice(j, 1); continue;
      }
      gain.push(`<div class="${colour(l, true)}">+ ${esc(l)}</div>`);
    }
    const lose = left.map((l) => `<div class="${colour(l, false)}">− ${esc(l)}</div>`);
    let h = '';
    if (gain.length) h += `<div class="sub">The new item brings:</div>${gain.join('')}`;
    if (change.length) h += `<div class="sub">Changes (yours → the new one):</div>${change.join('')}`;
    if (lose.length) h += `<div class="sub">It takes away:</div>${lose.join('')}`;
    if (g && !g.raw && (g.runes || []).length && next.some((l) => / \(rune\)$/.test(l))) h += `<div class="same">(the guide's has runes too, not listed here but counted below: ${esc(g.runes.join(', '))})</div>`;
    if (g && !now.length) h += '<div class="same">(the lines of the item there now are not known)</div>';
    return h;
  }
  const slotKey = (s) => {
    const k = String(s || '').toLowerCase();
    const fl = /^(flask|charm) ?([1-6])$/.exec(k);      // "flask1", "charm 1", as the guides' items name them: Build Stats said in red they were not counted (25 Dec 2026)
    if (fl) return (fl[1] === 'flask' ? 'Flask ' : 'Charm ') + fl[2];
    const m = { helmet: 'Helmet', body: 'Body Armour', 'body armour': 'Body Armour', gloves: 'Gloves', boots: 'Boots', amulet: 'Amulet', belt: 'Belt',
      leftring: 'Ring 1', rightring: 'Ring 2', 'ring 1': 'Ring 1', 'ring 2': 'Ring 2', extraring: 'Ring 3', ring3: 'Ring 3', 'ring 3': 'Ring 3' };
    if (m[k]) return m[k];
    if (/^coin ?[12]$/.test(k)) return `Prospero's Coin ${k.slice(-1)}`;
    if (/^rune [1-5]$/.test(k)) return ['Helmet Rune #1', 'Body Armour Rune #1', 'Body Armour Rune #2', 'Gloves Rune #1', 'Boots Rune #1'][k.slice(-1) - 1];
    if (/^(arm|leg) ?[12]$/.test(k)) return `${k[0].toUpperCase()}${k.slice(1, 3)} ${k.slice(-1)}`;      // (a grafted arm that counts was said in red not to count, 28 Dec 2026)
    if (/ jewel socket \d$/.test(k)) return k.replace(/\b[a-z]/g, (c) => c.toUpperCase());      // (a jewel in the gloves: said in red not to count, 26 Dec 2026)
    if (/^mainhand/.test(k) || k === 'weapon 1') return /set iii/.test(k) ? 'Weapon 1 Set 3' : /set ii/.test(k) ? 'Weapon 1 Swap' : 'Weapon 1';
    if (/^offhand/.test(k) || k === 'weapon 2') return /set iii/.test(k) ? 'Weapon 2 Set 3' : /set ii/.test(k) ? 'Weapon 2 Swap' : 'Weapon 2';
    return s;
  };

  // ------------------------------------------------------------ what each support gives (support_worth.js, 29 Dec 2026)
  const W = { busy: false, sig: '', list: null, error: '' };
  function supportHtml() {
    const fresh = W.list && W.sig === C.last;
    let h = '<h4 class="setH">What each support gives</h4>';
    h += '<p class="note">Your whole build worked out again without each Support Gem: the damage it adds, and how far, how long, how fast and at what cost it makes its skill work. Size and seconds are exact. What they are worth depends on the fight, so they are never turned into damage.</p>';
    h += `<div class="row"><button id="calcSupports"${W.busy ? ' disabled' : ''}>${W.busy ? 'Working it out...' : fresh ? 'Work it out again' : 'Show what each support gives'}</button></div>`;
    if (W.error) h += `<p class="bad">${esc(W.error)}</p>`;
    else if (W.list && !fresh) h += '<p class="note">The build has changed since: work it out again.</p>';
    else if (fresh) h += window.SupportWorth.table(W.list, whyOf()) || '<p class="note">No supports in this build yet.</p>';
    return h;
  }
  // what a support gives besides damage, in words (support_why.js, 2 Jan 2027)
  function whyOf() {
    const Y = window.SupportWhy, G = S.skills && S.skills.G, m = S.model; if (!Y || !G || !G.byId) return null;
    const ctx = Y.context(G, S.skills.state().skills, [...m.eff().keys()].map((id) => m.nodes.get(id)).filter(Boolean).map((n) => ({ name: n.name, notable: n.kind === 'notable', stats: m.view(n).stats || [] })));
    return (r) => Y.line(Y.why(r.support, r.skill, ctx));
  }
  async function runSupports() {
    if (W.busy) return;
    W.busy = true; W.error = ''; render();
    const sig = C.last;
    try { for (const [n, f] of [['SupportWorth', 'support_worth.js'], ['SupportWhy', 'support_why.js']]) if (!window[n]) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = f; s.onload = ok; s.onerror = no; document.head.append(s); }); W.list = (await window.SupportWorth.ask(request(), 'all'))._supports; W.sig = sig; } catch (e) { W.error = 'The calculator gave no answer. Try again.'; }
    W.busy = false; render();
  }

  // ------------------------------------------------------------ every passive's value (the engine's "node power")
  // The engine works out, for every passive within 6 points of the tree, how much damage and defence it adds. The page
  // then lights each passive in red for damage and blue for defence, brighter for more. It takes about 20 seconds, so it
  // runs only when asked, and the colours go when the build changes.
  const P = { busy: false, sig: '', map: null, max: [0, 0], seconds: 0, error: '' };
  function powerHtml() {
    const fresh = P.map && P.sig === C.last;
    let h = '<h4 class="setH">Passive values</h4>';
    h += `<p class="note">Light every passive near your tree by what it adds: <b class="offC">red</b> for damage, <b class="defC">blue</b> for defence, brighter for more. The engine needs about 20 seconds.</p>`;
    h += `<div class="row"><button id="calcPower"${P.busy ? ' disabled' : ''}>${P.busy ? 'Working it out...' : fresh ? 'Work it out again' : 'Colour passives by value'}</button>${P.map ? ` <button id="calcPowerOff">Clear colours</button>` : ''}</div>`;
    if (P.error) h += `<p class="bad">${esc(P.error)}</p>`;
    else if (P.map && !fresh) h += '<p class="note">The build has changed since: the colours are out of date.</p>';
    else if (fresh) h += `<p class="note">${P.map.size} passives valued in ${P.seconds}s. Hover one for exactly what it changes.</p>`;
    return h;
  }
  async function runPower() {
    if (P.busy) return;
    P.busy = true; P.error = ''; render();
    const req = request(); req.options = false; req.power = 6;
    const sig = C.last;
    try {
      const r = await fetch('calc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(req) });
      const j = await r.json();
      if (!j.ok || !j.out._power) P.error = (j.out && j.out._powerError) || j.error || 'no answer';
      else {
        const pw = j.out._power, mx = pw._max || [0, 0];
        P.map = new Map(Object.entries(pw).filter(([k, v]) => k !== '_max' && !v[2]).map(([k, v]) => [+k, [v[0], v[1]]]));
        P.max = [Math.max(mx[0], 1e-9), Math.max(mx[1], 1e-9)]; P.sig = sig; P.seconds = j.out._powerSeconds;
      }
    } catch (e) { P.error = 'The calculator gave no answer. Try again.'; }
    P.busy = false; S.dirty = true; render();
  }
  // what the tree draws: [0..1 damage, 0..1 defence] for a passive, while the colours are up to date
  function powerOf(id) {
    if (!P.map || P.sig !== C.last) return null;
    const v = P.map.get(id); if (!v) return null;
    return [Math.min(1, Math.max(0, v[0] / P.max[0])), Math.min(1, Math.max(0, v[1] / P.max[1]))];
  }

  // ------------------------------------------------------------ the engine's settings, for this build
  const ELSE = 'Still on, set for another build';
  function settingsHtml() {
    // (one the calculator no longer has, kept by an older version, does nothing and stands nowhere below: "Reset 1" with nothing to see, 28 Dec 2026)
    const changed = Object.keys(C.config).filter((k) => !C.options.length || C.options.some((o) => o.var === k)).length;
    // (a kept setting the calculator stumbles over: no list then, but a way out of it)
    if (!C.options.length) return C.error && changed ? `<p class="note">You have ${changed} setting${changed > 1 ? 's' : ''} of your own on. <button id="calcReset" title="Put every setting back to the engine's own">Reset ${changed}</button></p>` : '';
    let h = `<h4 class="setH">Settings <small>(the enemy, your conditions; only what matters for this build)</small>${changed ? ` <button id="calcReset" title="Put every setting back to the engine's own">Reset ${changed}</button>` : ''}</h4>`;
    const off = offSkills(C.options, C.config);      // (gear_gaps.js, with the Build check)
    if (off.length) h += `<p class="note" id="calcOff">Counted without their conditions until you set them below: ${esc(off.join(', '))}.</p>`;
    const bySection = new Map(), auto = autoConfig();
    for (const o of C.options) { if (!bySection.has(o.section)) bySection.set(o.section, []); bySection.get(o.section).push(o); }
    // the rewards the guide's step, or your character, has: sent as lines, so the boxes below stood at "Nothing" with the reward in the numbers,
    // and picking it counted it twice (1,230 guide steps, 26 Dec 2026)
    // (each stands in its own quest's box now and another pick takes its place, headless.lua; only those no quest here has are told, 27 Dec 2026)
    const questLines = String((C.out && C.out._questLeft) || '');
    const order = [ELSE, 'Enemy Stats', 'When In Combat', 'For Effective DPS', 'Skill Options', 'General'];
    for (const sec of [...bySection.keys()].sort((a, b) => (order.indexOf(a) + 99) % 99 - (order.indexOf(b) + 99) % 99)) {
      const list = bySection.get(sec), mine = list.filter((o) => o.var in C.config).length;
      h += `<details data-sec="${esc(sec)}"${C.openSections.has(sec) || sec === ELSE ? ' open' : ''}><summary>${esc(sec)} <small>(${list.length}${mine ? `, ${mine} changed` : ''})</small></summary><div class="opts">`;
      if (questLines && /^Quest/.test(sec)) h += `<p class="note" id="calcQuest">Counted as well, whatever is picked here: ${esc(questLines)}.</p>`;
      for (const o of list) {
        const v = o.var in C.config ? C.config[o.var] : o.var in auto ? auto[o.var] : (o.value != null ? o.value : o.default);
        if (o.var in auto) o.tip = "This step's own act, from its name. Pick another and yours is used.";
        // (1.0 calls Trinity's Resonance Affinity)
        if (o.var === 'configResonanceCount') { o.label = 'Trinity: your total Affinity (0 to 300)'; o.tip = 'Fire, Cold and Lightning Affinity added up, 300 at most. Each hit adds to the element it does most of and takes a little off the other two.'; }
        // ("Stages:", "Stance:": of which skill?)
        // (one that ends with "(Uhtred)" has said so: "Uhtred's Constellation: # of ... used (Uhtred):", 28 Dec 2026)
        const end = (/\(([^()]+)\)[?:]*$/.exec(o.label) || [])[1];
        const what = o.skill && !o.label.toLowerCase().includes(o.skill.toLowerCase()) && !(end && o.skill.startsWith(end)) ? `${o.skill}: ${o.label}` : o.label;
        const tip = o.tip ? ` title="${esc(o.tip)}"` : '';
        const mark = o.var in C.config ? ' set' : '';
        if (o.type === 'check') h += `<label class="opt${mark}"${tip}><input type="checkbox" data-var="${o.var}"${v ? ' checked' : ''}> ${esc(what)}</label>`;
        else if (o.type === 'list') h += `<label class="opt${mark}"${tip}>${esc(what)} <select data-var="${o.var}">${(o.list || []).map((x) => `<option value="${esc(x.val)}"${String(x.val) === String(v) ? ' selected' : ''}>${esc(x.label)}</option>`).join('')}</select></label>`;
        else h += `<label class="opt${mark}"${tip}>${esc(what)} <input type="number"${o.type === 'count' ? ' min="0"' : ''} data-var="${o.var}" value="${v == null ? '' : esc(v)}" placeholder="engine's own"></label>`;
      }
      h += '</div></details>';
    }
    return h;
  }
  function setOption(el) {
    const o = C.options.find((x) => x.var === el.dataset.var); if (!o) return;
    let v;
    if (el.type === 'checkbox') v = el.checked;
    else if (el.tagName === 'SELECT') { v = el.value; const n = Number(v); if (o.list && o.list.some((x) => typeof x.val === 'number')) v = isNaN(n) ? v : n; }
    else v = el.value === '' ? null : Number(el.value);
    // as the calculator's own boxes have it: seven figures at most, and nothing under zero where things are counted. "-7 seconds"
    // of channelling took half the damage off (28 Dec 2026)
    if (typeof v === 'number' && el.tagName === 'INPUT' && el.type === 'number') v = isNaN(v) || (o.type === 'count' && v < 0) ? null : Math.max(-9999999, Math.min(9999999, v));
    // what it is without a setting of yours: the character's quest reward, else the engine's own. (o.value is that only when
    // the question answered last did not carry your setting: unticked and ticked again before the next answer, it was taken
    // for the engine's own and dropped, 23 Dec 2026)
    const quest = (C.gearFrom === 'mine' && C.mineQuest && C.mineQuest.inputs) || {};
    const auto = autoConfig();
    const held = String((C.out && C.out._questBoxes) || '').split(';;').map((x) => x.split('|')).find(([k]) => k === o.var);      // the guide's or the character's own reward
    const engineOwn = o.var in auto ? auto[o.var] : held ? (+held[1] ? ((o.list || [])[+held[1]] || {}).val : true) : o.var in quest ? quest[o.var] : o.value != null && !(o.var in (C.optionsFor || {})) ? o.value : o.default;
    if (v == null || v === engineOwn || (v === false && !engineOwn)) delete C.config[o.var]; else C.config[o.var] = v;
    if (OF_ONE.test(o.var)) { C.asked[o.var] = o.label; try { localStorage.setItem('poe2calcAsked', JSON.stringify(C.asked)); } catch { /* fine */ } }
    if (o.var === 'resistancePenalty') { C.penaltyOf = stepNow(); try { localStorage.setItem('poe2calcPenaltyOf', C.penaltyOf); } catch { /* fine */ } }
    keepConfig(); run(true);
  }

  // ------------------------------------------------------------ what a passive would change (the calculator's Ctrl+D)
  // While the panel is open, a passive's tooltip shows how the main numbers move if it (and the path to it) is allocated,
  // or, for an allocated one, if it (and whatever would lose its connection) is refunded. One calculation per passive,
  // kept until the build changes.
  const D = { cache: new Map(), base: '', busy: false, want: null };
  const KEYS = [['dps', 'damage'], ['full', 'all skills'], ['Life', 'life'], ['EnergyShield', 'energy shield'], ['Ward', 'Runic Ward'], ['Mana', 'mana'],
    ['SpiritUnreserved', 'Spirit left'], ['TotalEHP', 'effective health'], ['Armour', 'armour'], ['Evasion', 'evasion'], ['EffectiveBlockChance', 'chance to block'],
    ['FireResist', 'fire res.'], ['ColdResist', 'cold res.'], ['LightningResist', 'lightning res.'], ['ChaosResist', 'chaos res.'],
    ['Str', 'Str'], ['Dex', 'Dex'], ['Int', 'Int']];
  const lower = (s) => (/^(Thorns|Corrupted Blood|Blood Ground|Guard|Runic|Divinity|Ignite|Poison)/.test(s) ? s : s[0].toLowerCase() + s.slice(1));
  // (one that is not there before, or after, is nought: an item that brings Thorns said "No change to these numbers"; 27 Dec 2026)
  const OUR_KEYS = OURS.filter((r) => !(r[4] || {}).alone).map((r) => [r[1], (r[4] || {}).cmp || lower(r[2]).replace(/\bit\b/, 'the main skill'), r]);
  function diffHtml(a, b, keys = [...KEYS, ...OUR_KEYS]) {
    const parts = [];
    for (const [k, label, our] of keys) {
      if (k === 'TotalEHP' && (yes(a.OurEndless) || yes(b.OurEndless))) {
        if (yes(a.OurEndless) !== yes(b.OurEndless)) parts.push(`<div class="${yes(b.OurEndless) ? 'up' : 'down'}">effective health ${yes(b.OurEndless) ? 'without a limit: an average hit would not bring you down' : `is no longer without a limit: ${num(b.TotalEHP)}`}</div>`);
        continue;
      }
      const x = our ? oursOf(a, our) : pick(a, k), y = our ? oursOf(b, our) : pick(b, k), how = (our && our[4]) || {};
      if (x == null || y == null || Math.abs(y - x) < 0.05 || (how.both && !(x && y))) continue;
      const d = y - x, pct = x ? ` (${d > 0 ? '+' : ''}${((d / Math.abs(x)) * 100).toFixed(1)}%)` : '';
      const whole = /Resist$|^ShockChance|BlockChance$/.test(k) ? `${d > 0 ? '+' : ''}${d.toFixed(0)}%` : `${d > 0 ? '+' : ''}${num(d, Math.abs(d) < 10 ? 1 : 0)}`;
      parts.push(`<div class="${d > 0 === !how.less ? 'up' : 'down'}">${whole}${how.unit || ''} ${esc(label)}${k === 'dps' || k === 'full' || k === 'TotalEHP' ? pct : ''}</div>`);
    }
    return parts.length ? parts.join('') : '<div class="same">No change to these numbers</div>';
  }
  async function pump() {
    if (D.busy || !D.want) return;
    const job = D.want; D.want = null; D.busy = true;
    try {
      const r = await fetch('calc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(job.req) });
      const j = await r.json();
      const got = j.ok ? { out: j.out } : { error: j.error || 'no answer' };
      // nothing moves: does it wait for a setting? ("No change" was said of 40% more damage on Full Life with nothing about the setting, 28 Dec 2026)
      if (j.ok && job.lines && /^<div class="same">/.test(diffHtml(C.out, j.out))) {
        const k = await (await fetch('calc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...job.req, options: true }) })).json().catch(() => ({}));
        got.asks = waitsFor(job.lines, (k.out && k.out._options) || [], C.config);
      }
      D.cache.set(job.key, got);
    } catch (e) { D.cache.set(job.key, { error: 'no answer' }); }
    D.busy = false; job.done(); pump();
  }
  function tipDiff(n, hoverPath, done) {
    if (!C.open || !C.out || C.busy) return '';
    const m = S.model, eff = m.eff(), base = request(), sig = JSON.stringify(base);
    if (sig !== C.last) return '';                         // the panel is about to re-calculate; wait for it
    if (D.base !== sig) { D.base = sig; D.cache.clear(); }
    // (one taken in another weapon set: a click moves it, or makes it always on; it said "Refunding it", 24 Dec 2026)
    let add = hoverPath && hoverPath.nodes ? hoverPath.nodes : [], turn = hoverPath && hoverPath.convert || [];
    // (one that waits for Apply is not in the numbers shown: "Refunding it: no change" was said of one just picked, and "Allocating it: no
    // change" of one just taken back. What Apply will do is said of it; 27 Dec 2026)
    const waits = m.pendingAdd.has(n.id) ? 1 : m.pendingRemove.has(n.id) ? -1 : 0;
    if (waits) { add = waits > 0 ? [n.id] : []; turn = []; }
    const moves = !waits && eff.has(n.id) && (add.includes(n.id) || turn.includes(n.id)), refund = waits ? waits < 0 : eff.has(n.id) && !moves;
    const modeOf = (id) => (waits ? m.pendingAdd.get(id) : m.modeIn(hoverPath, id));
    const hang = refund && !waits && n.id !== m.root ? m.unconnected([n.id]).length : 0;
    // (the attribute a new one gets: an old answer stood after another was picked, 24 Dec 2026; and the path: the answer for three points
    // stood under "Allocating it" once two of them were picked, 27 Dec 2026)
    const key = [n.id, S.mode, m.lastAttr, waits, add.join('.'), turn.join('.'), hang].join(':');
    const got = D.cache.get(key);
    const head = waits ? (waits > 0 ? 'When you Apply it' : 'When you Apply taking it back') : moves ? (add.includes(n.id) ? `Moving it to Weapon Set ${['', 'I', 'II', 'III'][m.modeIn(hoverPath, n.id)]}` : 'Making it always on') : refund ? (hang ? `Refunding it and the ${hang} passive${hang > 1 ? 's' : ''} that would lose their path` : 'Refunding it')
      : `Allocating it${hoverPath && hoverPath.nodes && hoverPath.nodes.length > 1 ? ` (${hoverPath.nodes.length} points with the path)` : ''}`;
    if (got) return `<div class="calcDiff"><div class="h">${head}:</div>${got.error ? `<div class="down">${esc(got.error)}</div>` : diffHtml(C.out, got.out)}${(got.asks || []).length ? `<div class="same">Once you have it, it waits for your answer under Settings: ${esc(got.asks.slice(0, 3).join('; '))}</div>` : ''}</div>`;
    const req = structuredClone(base);
    req.options = false;                                   // the settings list is not needed for a passive's difference
    if (refund) {
      if (n.id === m.root || n.kind === 'ascstart') return '';
      const gone = new Set([n.id, ...(waits ? [] : m.unconnected([n.id]))]);
      req.alloc = req.alloc.filter(([id]) => !gone.has(id));
      req.attr = req.attr.filter(([id]) => !gone.has(id));
    } else {
      if (!add.length && !turn.length) return '';
      for (const id of add) {
        const k = m.nodes.get(id);
        if (!k || k.kind === 'mastery') continue;
        const has = req.alloc.find(([x]) => x === id);
        if (has) { has[1] = modeOf(id); continue; }
        req.alloc.push([id, modeOf(id)]);
        if (k.kind === 'attribute') req.attr.push([id, m.attr.get(id) || m.lastAttr]);
      }
      for (const id of turn) { const a = req.alloc.find(([x]) => x === id); if (a) a[1] = 0; }
    }
    req.jewels = jewelsOn(new Set(req.alloc.map(([id]) => id)));      // (a socket taken back has its jewel again)
    D.want = { key, req, done, lines: refund || moves ? null : (m.view(n).stats || []).flatMap((x) => String(x).split('\n')) }; pump();
    return `<div class="calcDiff"><div class="h">${head}: working it out...</div></div>`;
  }

  $('#calcPanel').addEventListener('change', (e) => {
    if (e.target.id === 'extraBox') { if (e.target.value !== C.extra) keepExtra(e.target.value); return; }
    if (e.target.id === 'calcPart' && C.out && C.out._partOf) { const n = +e.target.value || 1; C.byHand.add(C.out._partOf); C.parts[C.out._partOf] = n; run(true); }
    if (e.target.id === 'calcCommand') { C.command = e.target.value ? { of: C.mainName, id: e.target.value } : null; run(true); }
    if (e.target.id === 'calcMain') { C.byMe = true; C.main = +e.target.value || 1; C.mainName = String((C.out || {})['_group' + C.main] || ''); run(true); }
    else if (e.target.id === 'calcGear') { C.gearFrom = e.target.value; gearChanged(); otherGear(); run(true); }
    else if (e.target.dataset && e.target.dataset.mineslot != null) { moveMine(C.mine[+e.target.dataset.mineslot], e.target.value); run(true); render(); }
    else if (e.target.dataset && e.target.dataset.var) setOption(e.target);
  });
  $('#calcPanel').addEventListener('click', async (e) => {
    if (e.target.id === 'calcX') { $('#calcBtn').click(); return; }
    if (e.target.id === 'extraClear') { $('#extraBox').value = ''; keepExtra(''); }
    if (e.target.id === 'calcReset') { C.config = {}; keepConfig(); run(true); }
    if (e.target.id === 'calcSupports') runSupports();
    if (e.target.id === 'calcPower') runPower();
    if (e.target.id === 'calcPowerOff') { P.map = null; S.dirty = true; render(); }
    if (e.target.dataset && e.target.dataset.minedel != null) { C.mine.splice(+e.target.dataset.minedel, 1); C.mineMsg = ''; keepMine(); run(true); }
    if (e.target.id === 'mineClear' && confirm('Take out all of your pasted gear?')) { C.mine = []; C.mineMsg = ''; C.mineQuest = null; keepQuest(); keepMine(); run(true); }
    if (e.target.dataset && e.target.dataset.mineref != null) { const g = C.mine[+e.target.dataset.mineref]; if (g) reforge(g.raw, g.slot, g.name); }
    if (e.target.id === 'cmpWear' && CMP.raw) {
      // (an off hand that cannot be held beside the new weapon comes off with it: a staff kept the old focus's numbers, 23 Dec 2026)
      // (into the slot named as the best one: a ring said to be best in Ring 2 took Ring 1's place, 24 Dec 2026)
      const best = CMP.slots.length > 1 ? bestSlot() : null;
      const drop = ((best ? [best.o] : CMP.outs || []).find((o) => o && o._drop) || {})._drop;
      // over the guide's gear: the rest of it is copied into your own gear with the item, or everything else came off (25 Dec 2026)
      const raw = CMP.raw, at = best ? best.slot : CMP.slots[0];
      if (!(await copyStage())) return;
      C.mineMsg = addMine(raw, at);
      if (drop && !C.mineMsg) { C.mine = C.mine.filter((g) => g.slot !== drop); keepMine(); }
      C.mineOpen = true; CMP.raw = ''; CMP.ref = null; CMP.turn = (CMP.turn || 0) + 1; CMP.busy = false; run(true); render(); }
    if (e.target.id === 'cmpRef' && CMP.raw) reforge(CMP.raw, ((CMP.slots.length > 1 && bestSlot()) || { slot: CMP.slots[0] }).slot, CMP.name);
    if (e.target.id === 'cmpClear') { Object.assign(CMP, { raw: '', error: '', ref: null, outs: [], base: null, busy: false, turn: (CMP.turn || 0) + 1 }); render(); }
  });
  $('#calcPanel').addEventListener('paste', (e) => {
    if (e.target.id === 'cmpBox') { e.preventDefault(); compare((e.clipboardData || window.clipboardData).getData('text')); return; }
    // (a whole item counts at once; a line pasted among typed ones once you leave the box)
    if (e.target.id === 'extraBox') { setTimeout(() => { const b = $('#extraBox'); if (b && b.value !== C.extra) { C.openSections.add('extra'); keepExtra(b.value); } }, 0); return; }
    if (e.target.id !== 'mineBox') return;
    e.preventDefault();
    C.mineOpen = true;
    pasteMine((e.clipboardData || window.clipboardData).getData('text')).then((msg) => { C.mineMsg = msg; run(true); render(); });
  });
  $('#calcPanel').addEventListener('toggle', (e) => {
    const d = e.target.closest && e.target.closest('details[data-sec]');
    if (d) { if (d.open) C.openSections.add(d.dataset.sec); else C.openSections.delete(d.dataset.sec); }
    if (e.target.classList && e.target.classList.contains('mine') && !d) C.mineOpen = e.target.open;
  }, true);
  $('#calcBtn').onclick = () => {
    C.open = $('#calcPanel').classList.toggle('show');
    for (const id of ['#totalsPanel', '#savesPanel']) $(id) && $(id).classList.remove('show');
    clearInterval(C.timer);
    if (C.open) { render(); run(true); C.timer = setInterval(() => { if (!document.hidden) run(false); }, 900); }      // re-calculate when the build changes
  };
  // the settings for a build whose gear is not the one on the page: without the answers that were about that gear
  const configFor = (mine) => (mine === (C.gearFrom === 'mine') ? C.config : Object.fromEntries(Object.entries(C.config).filter(([k]) => !OF_ONE.test(k))));
  return { run, request, stepConfig, configFor, fillReq, strongestGroup, tipDiff, powerOf, addMine, pasteMine, setMine, mineSet, setQuest, gearChanged, otherGear, compare, reforge, modUnits, SLOTS, C, P, CMP };
}

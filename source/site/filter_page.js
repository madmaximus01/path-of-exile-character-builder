// The Loot Filter page (filter.html): NeverSink's PoE2 filter in every strictness and look, the Customize menu
// (FilterBlade's public menu files, read by tools/loot_filter_menu.py into data/lootfilter/menu.json), an editor for
// each tier, your own rules, and saving the finished filter into the game. The filter work itself is lootfilter.js.
import * as LF from './lootfilter.js';
import * as BF from './build_filter.js';
import { myFilter, countChanges, stampLine, ruleReady } from './my_filter.js';
import { loadArt, thumb } from './item_art.js';
import { plain } from './plain_text.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KEY = 'poe2-lootfilter-v1';
const fresh = () => ({ rules: {}, groups: {}, quick: {}, custom: [], simple: { kinds: {}, wanted: [], pick: {} } });
const S = { info: null, menu: [], items: [], base: null, ways: [], strict: 2, style: 'normal', name: '', tab: 'mine', sec: 0, sel: null, q: '',
  changes: fresh() };

// ---- the menu -------------------------------------------------------------------------------------------------------
let SECTIONS = [];          // top-level sections, in order: { node, chapter }
let TIERS = new Map();      // tier id -> { tier, path, top, parent }
let ADDERS = new Map();     // builder id -> { node, path, top, parent }
let KEYTIER = new Map();    // rule key -> tier (the first tier that edits it)
function indexMenu() {
  SECTIONS = []; TIERS = new Map(); ADDERS = new Map(); KEYTIER = new Map();
  let chapter = '';
  for (const ch of S.menu) for (const it of ch.items || []) {
    if (it.k === 'heading') chapter = it.text;
    if (it.k === 'section') SECTIONS.push({ node: it, chapter });
  }
  SECTIONS.forEach((s, i) => {
    const walk = (node, path) => {
      for (const it of node.items || []) {
        if (it.k === 'tier') {
          TIERS.set(it.id, { tier: it, path, top: i, parent: node });
          for (const [a, b] of it.rules) if (!KEYTIER.has(`${a};${b}`)) KEYTIER.set(`${a};${b}`, it);
        } else if (it.k === 'adder') ADDERS.set(it.id, { node: it, path, top: i, parent: node });
        else if (it.k === 'section') walk(it, [...path, it.title]);
      }
    };
    walk(s.node, [s.node.title]);
  });
}
const keys = (t) => t.rules.map(([a, b]) => `${a};${b}`);
const ruleOf = (t) => keys(t).map((k) => S.base && S.base.byKey.get(k)).find(Boolean) || null;

// ---- what can be edited: a tier of NeverSink's, one of your own rules, or a look group -------------------------------
const chg = (k) => S.changes.rules[k] || null;
const edit = (k) => (S.changes.rules[k] ||= {});
function tidy(k) {
  const c = S.changes.rules[k];
  if (!c) return;
  for (const f of ['set', 'cond']) if (c[f] && !Object.keys(c[f]).length) delete c[f];
  for (const f of ['add', 'drop', 'hide']) if (c[f] && !c[f].length) delete c[f];
  if (!Object.keys(c).length) delete S.changes.rules[k];
}
const same = (a, b) => JSON.stringify((a || []).map(String)) === JSON.stringify((b || []).map(String));
const state = (r) => (r.off ? 'D' : r.act === 'Hide' ? 'H' : 'S');
const statOf = (x) => (x && x.tierlist && x.tierlist.stat) || 'BaseType';

function tierTarget(t) {
  const info = TIERS.get(t.id), base = ruleOf(t);
  const k0 = keys(t).find((x) => S.base.byKey.get(x)) || keys(t)[0];
  const r = base ? LF.preview(base, chg(k0), S.changes.groups[base.group]) : null;
  const stat = statOf(t);
  const listed = () => keys(t).filter((k) => S.base.byKey.has(k));
  const T = {
    kind: 'tier', id: `t${t.id}`, t, r, base, title: t.title || t.name, path: info.path, desc: t.desc, buttons: (t.buttons || '').toUpperCase(),
    idents: t.idents || [], tierlist: t.tierlist, parent: info.parent, changed: keys(t).some((x) => S.changes.rules[x]),
    look(kw, vals) {
      for (const k of keys(t)) {
        const b = S.base.byKey.get(k); if (!b) continue;
        // (against the rule with its look group's change: a tier could not be set back to its own colour, or have no beam, once its
        // group had another, 26 Dec 2026)
        const l = LF.line(LF.preview(b, null, S.changes.groups[b.group]), kw), c = edit(k); c.set ||= {};
        if ((vals === null && !l) || (l && vals && same(l.vals, vals))) delete c.set[kw]; else c.set[kw] = vals;
        tidy(k);
      }
    },
    cond(kw, v) {
      for (const k of keys(t)) {
        const b = S.base.byKey.get(k); if (!b) continue;
        const l = LF.line(b, kw), c = edit(k); c.cond ||= {};
        if ((v === null && !l) || (l && v && (l.op || '') === (v[0] || '') && same(l.vals, v.slice(1)))) delete c.cond[kw]; else c.cond[kw] = v;
        tidy(k);
      }
    },
    act(a) {
      for (const k of keys(t)) {
        const b = S.base.byKey.get(k); if (!b) continue;
        const c = edit(k);
        if (a === state(b)) delete c.act; else c.act = a === 'D' ? 'Off' : a === 'H' ? 'Hide' : 'Show';
        tidy(k);
      }
    },
    list() {
      if (!base) return [];
      const c = chg(k0) || {}, l = LF.line(base, stat);
      const out = (l ? l.vals : []).filter((v) => !(c.drop || []).includes(v) && !(c.hide || []).includes(v));
      for (const a of c.add || []) if (!out.includes(a)) out.push(a);
      return out;
    },
    added() { return new Set((chg(k0) || {}).add || []); },
    hidden() { return (chg(k0) || {}).hide || []; },
    // (every rule of the tier: two tiers are two rules each, by sockets, and an item taken out left only the first, 24 Dec 2026)
    takeOut(name, hide) {
      for (const k of listed()) {
        const l = LF.line(S.base.byKey.get(k), stat), c = edit(k);
        const here = (l && l.vals.includes(name)) || (hide && (c.add || []).includes(name));   // (one moved here from another tier was only taken out, not hidden)
        c.add = (c.add || []).filter((x) => x !== name);
        if (here) { if (hide) c.hide = [...new Set([...(c.hide || []), name])]; else c.drop = [...new Set([...(c.drop || []), name])]; }
        tidy(k);
      }
    },
    put(name) {
      for (const k of listed()) {
        const l = LF.line(S.base.byKey.get(k), stat), c = edit(k);
        c.drop = (c.drop || []).filter((x) => x !== name);
        c.hide = (c.hide || []).filter((x) => x !== name);
        if (!l || !l.vals.includes(name)) c.add = [...new Set([...(c.add || []), name])];
        tidy(k);
      }
    },
    unhide(name) {
      for (const k of listed()) {
        const l = LF.line(S.base.byKey.get(k), stat), c = edit(k), was = (c.hide || []).includes(name);
        c.hide = (c.hide || []).filter((x) => x !== name);
        if (was && !(l && l.vals.includes(name))) c.add = [...new Set([...(c.add || []), name])];      // (it was put here: back it goes)
        tidy(k);
      }
    },
    undo() { for (const k of keys(t)) delete S.changes.rules[k]; },
  };
  return T;
}
function customTarget(m) {
  const a = ADDERS.get(m.adder);
  const node = a ? a.node : { idents: [], tierlist: null, waypoints: [] };
  const r = LF.customRule(m), stat = statOf(node);
  return {
    kind: 'custom', id: `c${m.uid}`, m, r, base: r, title: m.title || 'My rule', path: a ? a.path : [], desc: null, buttons: 'SH',
    idents: node.idents, tierlist: node.tierlist, parent: a ? a.parent : null, adder: node, changed: true,
    look(kw, vals) { LF.customSet(m, kw, '', vals); },
    cond(kw, v) { LF.customSet(m, kw, v ? v[0] : '', v ? v.slice(1) : null); },
    act(x) { m.act = x === 'H' ? 'Hide' : 'Show'; m.off = false; },
    list() { const l = LF.line(r, stat); return l ? [...l.vals] : []; },
    added() { return new Set(); },
    hidden() { return []; },
    takeOut(name) { const v = this.list().filter((x) => x !== name); LF.customSet(m, stat, '==', v.length ? v : null); },
    put(name) { const v = this.list(); if (!v.includes(name)) v.push(name); LF.customSet(m, stat, '==', v); },
    unhide() {},
    undo() { S.changes.custom = S.changes.custom.filter((x) => x !== m); S.sel = null; },
  };
}
function groupTarget(g) {
  const rules = S.base.rules.filter((x) => x.group === g);
  const r = rules.length ? LF.preview(rules[0], null, S.changes.groups[g]) : null;
  return {
    kind: 'group', id: `g${g}`, g, r, base: rules[0], count: rules.length, title: groupName(g), path: [], buttons: '', idents: [], tierlist: null, changed: !!S.changes.groups[g],
    look(kw, vals) {
      const gg = (S.changes.groups[g] ||= { set: {} });
      // (nothing to change only when every rule of the group has it so)
      const has = (x) => { const l = LF.line(x, kw); return vals === null ? !l : !!l && same(l.vals, vals); };
      if (rules.every(has)) delete gg.set[kw]; else gg.set[kw] = vals;
      if (!Object.keys(gg.set).length) delete S.changes.groups[g];
    },
    undo() { delete S.changes.groups[g]; },
  };
}
function current() {
  if (!S.sel || !S.base) return null;
  if (S.sel.group) return groupTarget(S.sel.group);
  if (S.sel.custom) { const m = S.changes.custom.find((x) => x.uid === S.sel.custom); return m ? customTarget(m) : null; }
  if (S.sel.tier) return tierTarget(S.sel.tier);
  return null;
}
// an item name typed by hand, as the game writes it ("divine orb" -> "Divine Orb"); one the game does not have is asked about,
// as the game refuses a filter over a name it does not know (23 Dec 2026: "Add an item" took any text). null = leave it
function typedItem(text) {
  const low = plain(text), it = S.items.find(([n]) => plain(n) === low);
  if (it) return it[0];
  if (!confirm(`"${text}" is not in the game's item list. Add it anyway?`)) return null;
  S.changes.odd = [...new Set([...(S.changes.odd || []), text])];           // (else it is left out of the filter as an item that is gone)
  return text;
}
// a number typed into a condition: whole and not below 0, or the game refuses the filter
const whole = (v, least = 0, most = 999999) => Math.max(least, Math.min(most, Math.round(+v) || 0));
function moveItem(name, from, to) {      // to: another target, 'hide', or null (take it out)
  from.takeOut(name, to === 'hide');
  if (to && to !== 'hide') to.put(name);
  changed();
}
// the tiers an item can move to: the same list in the same part of the menu, and your new tiers there
function siblings(T) {
  const out = [];
  if (!T.parent) return out;
  for (const x of TIERS.values()) {
    if (x.parent !== T.parent || !x.tier.tierlist || `t${x.tier.id}` === T.id || !ruleOf(x.tier)) continue;
    if (T.tierlist && x.tier.tierlist.list !== T.tierlist.list) continue;
    out.push(tierTarget(x.tier));
  }
  for (const m of S.changes.custom) {
    const a = ADDERS.get(m.adder);
    if (a && a.parent === T.parent && a.node.tierlist && `c${m.uid}` !== T.id) out.push(customTarget(m));
  }
  return out;
}

// ---- your own rules --------------------------------------------------------------------------------------------------
// where a new tier goes: just above the first tier of its list. Gold and Charms have tiers with no list of items: above the first of
// those in the filter (a new gold or charm tier had no place at any strictness, so it was never in the filter, 26 Dec 2026)
function firstBeside(a) {
  const beside = [...TIERS.values()].filter((x) => x.parent === a.parent && ruleOf(x.tier)), listed = beside.find((x) => x.tier.tierlist);
  if (listed) return keys(listed.tier)[0];
  const all = beside.flatMap((x) => keys(x.tier)).filter((k) => S.base.byKey.has(k));
  return (S.base.rules.find((r) => all.includes(r.key)) || {}).key;
}
// one that begins with no item type and has tick boxes for them (it is left out of the filter until it says what it is for)
const picksClass = (n) => n.idents.some((x) => CLASSES[x.replace(/\?$/, '')]) && !n.lines.some((l) => /^Class\b/.test(l));
function newRule(adderId) {
  const a = ADDERS.get(adderId), n = a.node;
  const m = { uid: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), adder: adderId, act: n.act, off: false,
    lines: n.lines.map((s) => { const l = LF.parseLine(s); return { kw: l.kw, op: l.op, vals: l.vals }; }) };
  if (n.waypoints.length) m.where = n.waypoints[0];
  else m.before = firstBeside(a);
  const count = S.changes.custom.filter((x) => x.adder === adderId).length;
  m.title = /NewTier/.test(adderId) ? `My new tier ${count + 1}` : `My rule ${count + 1}`;
  if (n.tierlist) {                 // a new tier starts with no items: it is left out of the filter until it has some
    m.lines = m.lines.filter((l) => l.kw !== statOf(n));
    m.needsList = statOf(n);
  }
  if (picksClass(n)) m.needsClass = true;
  S.changes.custom.push(m);
  S.sel = { custom: m.uid };
  changed();
}

// ---- saving changes -----------------------------------------------------------------------------------------------
let saveTimer = null;
function changed(redraw = true) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(store, 300);
  if (redraw) { drawBody(); drawEdit(); drawNav(); counts(); }
}
let kept = true;
function store() {
  try { localStorage.setItem(KEY, JSON.stringify({ strict: S.strict, style: S.style, name: S.name, changes: S.changes, fromBuild: S.fromBuild || null })); kept = true; } catch { kept = false; }
  if (!kept) counts();
}
// a saved state taken over, with a strictness and a look the page has (one renamed since stopped the page at every start)
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const texts = (v) => (Array.isArray(v) ? v : []).filter((x) => typeof x === 'string' && x.trim());
const QUICK = ['noSounds', 'noIcons', 'noBeams', 'bigIcons', 'positional'];
// (26 and 27 Dec 2026: a value of the wrong kind anywhere in it stopped the page at every start, or went into the filter, which the
// game then refuses whole. Every part is looked at, and what cannot be used is left out.)
function takeSaved(j) {
  const n = +j.strict, c = isObj(j.changes) ? j.changes : {}, sp = isObj(c.simple) ? c.simple : {};
  S.strict = Number.isInteger(n) && typeof j.strict !== 'object' && S.info.strictness[n] ? n : 2;
  S.style = S.info.styles.some((s) => s.key === j.style) ? j.style : 'normal';
  S.name = typeof j.name === 'string' ? j.name.slice(0, 100) : '';
  const part = (o, ok) => Object.fromEntries(Object.entries(isObj(o) ? o : {}).filter(([k, v]) => ok(v, k)));
  const looks = (o) => part(o, (v, k) => LF.ACTIONS.includes(k) && (v === null || LF.takes(k, '', v)));
  const C = S.changes = fresh();
  for (const [k, v] of Object.entries(part(c.rules, isObj))) {
    const x = C.rules[k] = {};
    if (['Off', 'Hide', 'Show'].includes(v.act)) x.act = v.act;
    x.set = looks(v.set);
    x.cond = part(v.cond, (q, kw) => !LF.ACTIONS.includes(kw) && (q === null || (Array.isArray(q) && LF.takes(kw, q[0], q.slice(1)))));
    for (const f of ['add', 'drop', 'hide']) x[f] = texts(v[f]);
    tidy(k);
  }
  for (const [g, v] of Object.entries(part(c.groups, isObj))) { const set = looks(v.set); if (Object.keys(set).length) C.groups[g] = { set }; }
  for (const q of QUICK) if (isObj(c.quick) && c.quick[q] === true) C.quick[q] = true;
  const OLD = { Fractured: 'FracturedItem', Synthesised: 'SynthesisedItem' };            // (not the game's words: offered until 27 Dec 2026)
  C.custom = (Array.isArray(c.custom) ? c.custom : []).filter((m) => isObj(m) && /^[\w-]+$/.test(m.uid) && Array.isArray(m.lines) && m.lines.every((l) => isObj(l) && Array.isArray(l.vals)))
    .map((m) => ({ ...m, uid: String(m.uid), act: m.act === 'Hide' ? 'Hide' : 'Show', off: m.off === true, lines: m.lines.map((l) => ({ kw: OLD[l.kw] || l.kw, op: l.op || '', vals: l.vals })) }))
    // (a look that cannot be used is left out; without one of its conditions a rule would catch more than it said, so it goes)
    .map((m) => ({ ...m, lines: m.lines.filter((l) => !LF.ACTIONS.includes(l.kw) || LF.takes(l.kw, l.op, l.vals)) }))
    .filter((m) => m.lines.every((l) => LF.takes(l.kw, l.op, l.vals)));
  for (const m of C.custom) for (const k of ['adder', 'where', 'before', 'title', 'needsList']) if (k in m && typeof m[k] !== 'string') delete m[k];
  if (texts(c.odd).length) C.odd = texts(c.odd);
  C.simple.kinds = part(sp.kinds, (v) => ['', 'show', 'hide', 'pick'].includes(v));
  C.simple.wanted = (Array.isArray(sp.wanted) ? sp.wanted : []).filter((w) => isObj(w) && texts([w.name]).length && (!w.rarity || RARITIES.includes(w.rarity)))
    .map((w) => { const x = { ...w, rarity: w.rarity || '', colour: typeof w.colour === 'string' ? w.colour : 'Red' }; delete x.look; const l = part(looks(w.look), (v) => v !== null); if (Object.keys(l).length) x.look = l; return x; });
  if (isObj(sp.dear) && texts(sp.dear.names).length) C.simple.dear = { names: texts(sp.dear.names), look: part(looks(sp.dear.look), (v) => v !== null) };
  for (const [k, v] of Object.entries(part(sp.pick, isObj))) {
    const p = C.simple.pick[k] = {}, num = (x, a, b) => (typeof x === 'number' || typeof x === 'string') && x !== '' && Number.isFinite(+x) ? whole(x, a, b) : null;
    for (const f of ['rar', 'cls', 'items', 'groups', 'seen']) if (Array.isArray(v[f])) p[f] = texts(v[f]).filter((x) => f !== 'rar' || RARITIES.includes(x));
    if (Array.isArray(v.tier) && v.tier.length === 2 && v.tier.every((x) => num(x) !== null)) p.tier = v.tier.map((x) => num(x, 1, 16)).sort((a, b) => a - b);
    for (const [f, a, b] of [['ilvl', 0, 86], ['stack', 0, 999999], ['gemlvl', 1, 20]]) if (num(v[f]) !== null) p[f] = num(v[f], a, b);
  }
}
// the "Made for <build>" box kept with it
function savedBuild(f) {
  return isObj(f) && typeof f.slug === 'string' && typeof f.name === 'string' && BF.STAGES.some((s) => s.key === f.stage) ? { slug: f.slug, stage: f.stage, name: f.name, why: texts(f.why), file: typeof f.file === 'string' ? f.file : '' } : null;
}
// (a tier of several rules is one change: pressing one button on "If waystone is a tier upgrade..." counted 16)
const nChanges = () => countChanges({ ...S.changes, rules: Object.fromEntries(Object.keys(S.changes.rules).map((k) => { const t = KEYTIER.get(k); return [t ? `t${t.id}` : k, 1]; })) });
function counts() {
  const n = nChanges();
  $('chgCount').textContent = n ? `${n} change${n > 1 ? 's' : ''} to NeverSink's filter ${kept ? '(kept on this PC)' : '(NOT kept: the storage is full. Delete some saves on the tree page, or save the filter now)'}.` : "No changes yet: this is NeverSink's filter as it comes.";
}

// ---- drawing a label as it looks in the game -----------------------------------------------------------------------
const NAMED = { Red: '#ff4040', Green: '#40d040', Blue: '#4f8dff', Brown: '#b0703a', White: '#ffffff', Yellow: '#ffe040', Cyan: '#40e0e0',
  Grey: '#a8a8a8', Orange: '#ff9a2a', Pink: '#ff78c8', Purple: '#b56bff' };
const SHAPES = {
  Circle: '<circle cx="8" cy="8" r="6"/>', Diamond: '<path d="M8 1l7 7-7 7-7-7z"/>', Hexagon: '<path d="M4.5 2h7L15 8l-3.5 6h-7L1 8z"/>',
  Square: '<rect x="2" y="2" width="12" height="12"/>', Star: '<path d="M8 1l2 5h5l-4 3.2 1.6 5.3L8 11.4 3.4 14.5 5 9.2 1 6h5z"/>',
  Triangle: '<path d="M8 1.5l7 12.5H1z"/>', Cross: '<path d="M6 1h4v5h5v4h-5v5H6v-5H1V6h5z"/>', Moon: '<path d="M10 1a7 7 0 1 0 5 11A6 6 0 0 1 10 1z"/>',
  Raindrop: '<path d="M8 1c3 4.5 5 7 5 9.2A5 5 0 0 1 3 10.2C3 8 5 5.5 8 1z"/>', Kite: '<path d="M8 1l5 5-5 9-5-9z"/>',
  Pentagon: '<path d="M8 1l7 5.2-2.7 8.3H3.7L1 6.2z"/>', UpsideDownHouse: '<path d="M1 2h14v7l-7 6-7-6z"/>',
};
const iconSvg = (ic) => {
  const px = [18, 14, 11][ic.size] || 12;
  return `<svg width="${px}" height="${px}" viewBox="0 0 16 16" style="fill:${NAMED[ic.color] || '#fff'};stroke:#000;stroke-width:1"><title>Minimap icon</title>${SHAPES[ic.shape] || SHAPES.Circle}</svg>`;
};
function baseColour(r) {
  const cls = (LF.line(r, 'Class') || { vals: [] }).vals.join(' ');
  const rar = (LF.line(r, 'Rarity') || { vals: [] }).vals;
  if (/Gem/.test(cls)) return '#1ba29b';
  if (rar.length === 1 && rar[0] === 'Unique') return '#af6025';
  if (/Currency|Socketable|Omen|Essence|Splinter|Catalyst|Distilled|Delirium|Ritual|Expedition|Breach|Key|Tablet|Waystone|Relic|Fragment|Incubator|Augment/.test(cls)) return '#aa9e82';
  if (rar.length === 1 && rar[0] === 'Rare') return '#ffff77';
  if (rar.length === 1 && rar[0] === 'Magic') return '#8888ff';
  return '#c8c8c8';
}
function label(r, text, big) {
  if (!r) return `<span class="lbl" style="color:#666">${esc(text)}</span>`;
  const L = LF.look(r);
  const px = Math.round(big ? 8 + L.size * 0.42 : 6 + L.size * 0.24);      // the game's sizes run 1 to 45 (32 is usual)
  const hidden = r.off || r.act === 'Hide';
  const style = `font-size:${px}px;color:${L.text || baseColour(r)};background:${L.bg || 'rgba(0,0,0,.72)'};border-color:${L.border || 'transparent'}`;
  let marks = '';
  if (L.beam) marks += `<span class="beam${L.beam[1] === 'Temp' ? ' temp' : ''}" style="color:${NAMED[L.beam[0]] || '#fff'}" title="Light beam: ${esc(L.beam.join(' '))}"></span>`;
  if (L.icon) marks += iconSvg(L.icon);
  if (L.sound) marks += `<span class="snd" data-snd="${esc(L.sound[0])}" data-vol="${esc(L.sound[1] || 100)}" title="Drop sound ${esc(L.sound[0])}, volume ${esc(L.sound[1] || 100)}: click to hear it">&#9835;${esc(L.sound[0].replace(/^Sh/, ''))}</span>`;
  else if (L.custom) marks += `<span class="snd" title="Own sound file ${esc(L.custom[0])}">&#9835;</span>`;
  return `<span class="lbl${hidden ? ' hidden' : ''}" style="${style}">${esc(text)}</span><span class="marks">${marks}</span>`;
}
const sample = (T) => (T.tierlist ? T.list()[0] : null) || T.title;

// ---- left side ----------------------------------------------------------------------------------------------------
function changedIn(i) {
  let n = 0;
  for (const { tier, top } of TIERS.values()) if (top === i && keys(tier).some((k) => S.changes.rules[k])) n++;
  for (const m of S.changes.custom) { const a = ADDERS.get(m.adder); if (a && a.top === i) n++; }
  return n;
}
function drawNav() {
  let html = '', last = null;
  SECTIONS.forEach((s, i) => {
    if (s.chapter !== last) { html += `<div class="ch">${esc(s.chapter)}</div>`; last = s.chapter; }
    const n = changedIn(i);
    html += `<div class="sec${i === S.sec && S.tab === 'custom' && !S.q ? ' on' : ''}" data-i="${i}"><span>${esc(s.node.title)}</span>${n ? `<i>${n} changed</i>` : ''}</div>`;
  });
  $('nav').innerHTML = html;
}

// the menus' own words are FilterBlade's: where they name a button of its page that is not on this one, ours stands instead (28 Dec 2026)
const OURS = [[/^Change visibility by clicking the checkmark\. .*/, 'S shows the items of a tier, H hides them. Click a tier to open it on the right: from there an item can be dragged onto another tier here.'], [/\s*<br>\s*/g, ' '], [/ that one one tier higher/, ' that are one tier higher'], [/ in the customizer$/, ' in this list']];
const say = (t) => esc(OURS.reduce((s, [a, b]) => s.replace(a, b), String(t)));
// ---- the middle -----------------------------------------------------------------------------------------------------
function row(T) {
  if (!T.r) return `<div class="tier gone" data-id="${T.id}"><span class="lbl" style="color:#777">${esc(T.title)}</span><span class="nm">${esc(T.title)}<small>not in this strictness</small></span></div>`;
  const st = state(T.r);
  const shd = T.buttons ? `<span class="shd">${['S', 'H', 'D'].filter((x) => T.buttons.includes(x)).map((x) => `<b class="${x}${st === x ? ' on' : ''}" data-act="${x}" title="${{ S: 'Show', H: 'Hide', D: 'Switch the rule off (items fall to the rules below)' }[x]}">${x}</b>`).join('')}</span>` : '';
  let small = T.kind === 'tier' ? T.t.name : 'your own rule';
  if (T.tierlist) { let l = T.list(); const q = S.q.toLowerCase(), hit = (n) => n.toLowerCase().includes(q); if (q) l = [...l.filter(hit), ...l.filter((n) => !hit(n))];      // (searched for: the item itself first, not hidden behind "...")
    small = l.length ? `${l.length} item${l.length === 1 ? '' : 's'}: ${l.slice(0, 6).join(', ')}${l.length > 6 ? '...' : ''}` : 'no items yet: add some (it stays out of the filter until then)'; }
  if (T.kind === 'custom' && T.m.needsClass && !(T.tierlist && T.list().length)) small = ruleReady(T.m, LF) ? 'your own rule' : 'nothing ticked yet: it stays out of the filter until then';
  if (T.kind === 'group') small = `${T.count} rule${T.count > 1 ? 's' : ''}`;
  return `<div class="tier${S.curId === T.id ? ' on' : ''}" data-id="${esc(T.id)}">${shd}${label(T.r, sample(T))}`
    + `<span class="nm">${esc(T.title)}${T.changed ? ` <span class="chg">${T.kind === 'custom' ? 'yours' : 'changed'}</span>` : ''}<small>${esc(small)}</small></span></div>`;
}
function adderBlock(n) {
  const mine = S.changes.custom.filter((m) => m.adder === n.id);
  const tier = /NewTier/.test(n.id);
  return mine.map((m) => row(customTarget(m))).join('')
    + `<div style="margin:4px 0 8px"><button class="btn small" data-add="${esc(n.id)}">${tier ? '+ Add a tier' : `+ Add a ${n.act === 'Hide' ? 'Hide' : 'Show'} rule`}</button></div>`;
}
function drawSection(node, depth) {
  let html = '';
  for (const it of node.items || []) {
    if (it.k === 'tier') html += row(tierTarget(it));
    else if (it.k === 'adder') html += adderBlock(it);
    else if (it.k === 'title') html += `<div class="ttl">${esc(it.text)}</div>`;
    else if (it.k === 'description') html += `<div class="desc">${say(it.text)}</div>`;
    else if (it.k === 'warning') html += `<div class="warn">${esc(it.text)}</div>`;
    else if (it.k === 'section') html += `<div class="sub" style="margin-left:${depth * 8}px">${esc(it.title)}</div>` + drawSection(it, depth + 1);
  }
  return html;
}
function drawCustom() {
  if (S.q) {
    const q = S.q.toLowerCase(), hits = [];
    for (const { tier, path } of TIERS.values()) {
      const T = tierTarget(tier);
      const inList = tier.tierlist && T.list().some((x) => x.toLowerCase().includes(q));
      if (inList || T.title.toLowerCase().includes(q) || tier.name.toLowerCase().includes(q)) hits.push([T, path]);
    }
    return `<div class="secHead">Found: ${hits.length}</div>` + (hits.length ? '' : '<div class="desc">No tier or item has that name.</div>')
      + hits.slice(0, 200).map(([T, p]) => `<div class="desc" style="margin:8px 0 0">${esc(p.join(' / '))}</div>${row(T)}`).join('');
  }
  const s = SECTIONS[S.sec];
  return s ? `<div class="secHead">${esc(s.node.title)}</div>` + drawSection(s.node, 0) : '';
}
const groupName = (g) => g.replace(/^!/, '').replace(/_/g, ' ');
function drawThemes() {
  const seen = new Set();
  let html = `<div class="secHead">Colours and sounds</div><div class="desc">NeverSink gives rules that should look alike the same look group. Changing a group here changes every rule in it at once (a tier's own change still wins).</div>`;
  for (const r of S.base.rules) if (r.group && !seen.has(r.group)) { seen.add(r.group); html += row(groupTarget(r.group)); }
  return html;
}
function summary(c) {
  const out = [];
  if (c.act) out.push({ Off: 'switched off', Hide: 'hidden', Show: 'shown' }[c.act]);
  if (c.set) out.push(...Object.keys(c.set).map((k) => k.replace(/^Set/, '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()));
  if (c.cond) out.push(...Object.keys(c.cond).map((k) => k.replace(/#\d$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()));
  if (c.add) out.push(`added ${c.add.join(', ')}`);
  if (c.drop) out.push(`took out ${c.drop.join(', ')}`);
  if (c.hide) out.push(`hid ${c.hide.join(', ')}`);
  return out.join('; ');
}
function drawChanges() {
  const rows = [];
  const told = new Set();
  for (const [k, c] of Object.entries(S.changes.rules)) {
    const t = KEYTIER.get(k);
    // (one row for a tier, whatever the number of its rules: each had a row of its own, and Undo put back only that one)
    if (t) { if (told.has(t)) continue; told.add(t); }
    const of = t ? keys(t).filter((x) => S.changes.rules[x]) : [k];
    rows.push(`<div><span><b>${esc(t ? t.title || t.name : k)}</b><br><small class="desc">${esc([...new Set(of.map((x) => summary(S.changes.rules[x])))].join('; '))}${of.some((x) => S.base.byKey.get(x)) ? '' : ' (not in this strictness)'}</small></span><span>${t ? `<button class="btn small" data-go="t${t.id}">Show</button> ` : ''}<button class="btn small" data-undo="${esc(k)}">Undo</button></span></div>`);
  }
  for (const m of S.changes.custom) {
    const a = ADDERS.get(m.adder);
    rows.push(`<div><span><b>${esc(m.title || 'My rule')}</b><br><small class="desc">your own rule${a ? `, in ${esc(a.path.join(' / '))}` : ''}</small></span><span>${a ? `<button class="btn small" data-go="c${m.uid}">Show</button> ` : ''}<button class="btn small" data-delc="${esc(m.uid)}">Delete</button></span></div>`);
  }
  for (const [g, c] of Object.entries(S.changes.groups))
    rows.push(`<div><span><b>Look group: ${esc(groupName(g))}</b><br><small class="desc">${esc(summary(c))}</small></span><span><button class="btn small" data-undog="${esc(g)}">Undo</button></span></div>`);
  const sp = simple();
  for (const [id, st] of Object.entries(sp.kinds)) if (st) {
    const k = MF.KINDS.find((x) => x.id === id);
    rows.push(`<div><span><b>My filter: ${esc(k ? k.name : id)}</b><br><small class="desc">${st === 'show' ? 'all shown' : st === 'hide' ? 'all hidden' : 'chosen with tick boxes'}</small></span><span><button class="btn small" data-undokind="${esc(id)}">Undo</button></span></div>`);
  }
  sp.wanted.forEach((w, i) => rows.push(`<div><span><b>Looking for: ${esc(w.name)}</b><br><small class="desc">${esc(w.rarity || 'any rarity')}, ${esc(w.colour)} highlight</small></span><span><button class="btn small" data-undowant="${i}">Remove</button></span></div>`));
  for (const [q, on] of Object.entries(S.changes.quick)) if (on) rows.push(`<div><span><b>Quick change</b><br><small class="desc">${esc(((document.querySelector(`[data-q="${CSS.escape(q)}"]`) || {}).parentElement || { textContent: q }).textContent.trim())}</small></span></div>`);
  return `<div class="secHead">My changes</div><div class="desc">Kept by name, so they stay when you switch strictness or look, and when NeverSink updates the filter.</div><div class="chgList">${rows.join('') || '<div class="desc">None yet.</div>'}</div>`;
}
function drawBody() {
  if (!S.base) return;
  const cur = current();
  S.curId = cur ? cur.id : null;
  document.querySelectorAll('#tabs span').forEach((x) => x.classList.toggle('on', x.dataset.t === S.tab));
  document.body.classList.toggle('wide', S.tab === 'mine' || S.tab === 'sim' || S.tab === 'popular');      // no tier editor on these: use the room
  $('body').innerHTML = S.tab === 'mine' ? drawMine() : S.tab === 'themes' ? drawThemes() : S.tab === 'changes' ? drawChanges() : S.tab === 'sim' ? drawSim() : S.tab === 'popular' ? drawPopular() : drawCustom();
}

function drawPopular() {
  const L = S.ladder;
  if (!L || !(L.filters || []).length) return '<div class="secHead">Popular filters</div><div class="desc">The list of popular filters is not here: it comes with the program, so installing the program again brings it back.</div>';
  const fmt = (n) => Number(n || 0).toLocaleString('en');
  const ns = L.filters.filter((f) => f.base && f.base.filter === 'NeverSink' && f.author !== 'NeverSink');
  const rows = L.filters.map((f) => {
    const b = f.base || {};
    const on = b.filter === 'NeverSink'
      ? `NeverSink's filter, ${esc(b.strictness)}` + (f.author === 'NeverSink' ? ' (the one this page uses)' : `, with ${b.changed} of its ${b.rules} rules changed by ${esc(f.author)}`)
        + ` <button class="btn small" data-uselevel="${b.level}" title="Start from NeverSink's ${esc(b.strictness)} here, then make your own changes">Use ${esc(b.strictness)} here</button>`
      : b.filter === 'own' ? `${esc(f.author)}'s own filter (${fmt(b.rules)} rules)` : '';
    return `<tr><td><a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.name)}</a></td><td>${esc(f.author)}</td><td>${on}</td>`
      + `<td class="n">${fmt(f.followers)}</td><td class="n">${esc(f.gameVersion || '')}</td><td class="n">${esc(f.updated || '')}</td></tr>`;
  }).join('');
  return `<div class="secHead">Popular filters</div>`
    + `<div class="desc">The most-followed filters on the official site (${esc(L.when)}). <b>Following</b> one there (sign in, open it, Follow) puts it in the game's Item Filter list, and it updates by itself whenever its author changes it. `
    + `This page uses NeverSink's filter, version ${esc(S.info.version)}; most of the list is NeverSink's too, at one strictness or another.`
    + (ns.length ? ` The other authors' filters near the top are NeverSink's with their own changes on top (counted here without the item lists, which NeverSink retiers by price every day).` : '') + `</div>`
    + `<table class="ladder"><tr><th>Filter</th><th>Author</th><th>What it is</th><th>Followers</th><th>Game</th><th>Updated</th></tr>${rows}</table>`;
}

// ---- My filter: plain choices on top of NeverSink's ----------------------------------------------------------------
// Each kind of loot has one box: Filter decides (NeverSink at the chosen strictness), Show all, Hide all, or Choose
// (tick boxes: ticked = shown, unticked = hidden). How the rules go in: hiding = Hide rules at the very top of the
// filter (NeverSink's c0.start Waypoint); showing = a plain Show rule just above each rule that would hide those items,
// narrowed to what that rule would hide, so NeverSink's highlights stay; items you are looking for = a highlighted
// Show rule at the very top, above everything.
// (the rules themselves: my_filter.js, shared with the tree page's "Loot filter for this build" menu)
const MF = myFilter(S, LF);
const { GEAR_GROUPS, GEAR_CLASSES, RARITIES, RAR_WORD, simple, pickOf, WANT_LOOKS, wantedRule, makeKinds } = MF;
// your old choices (one row per gear rarity, before 28 Nov 2026 evening) as the new Gear box
function migrateSimple() {
  const sp = simple();
  sp.pick ||= {};
  const old = RARITIES.map((r) => sp.kinds[`gear-${r}`]);
  if (old.every((x) => x === undefined)) return;
  RARITIES.forEach((r) => delete sp.kinds[`gear-${r}`]);
  const set = new Set(old.map((x) => x || ''));
  if (set.size === 1) { const v = [...set][0]; if (v) sp.kinds.gear = v; return; }
  sp.kinds.gear = 'pick';
  sp.pick.gear = { rar: RARITIES.filter((r, i) => old[i] !== 'hide'), cls: [...GEAR_CLASSES], ilvl: 0 };
}

const CHOICES = [['', 'Filter decides'], ['show', 'Show all'], ['hide', 'Hide all'], ['pick', 'Choose']];
const tickBox = (attr, val, on, text, extra = '') => `<label class="tk"><input type="checkbox" ${attr}="${esc(val)}" ${on ? 'checked' : ''}>${extra}${esc(text)}</label>`;
function pickHtml(k) {
  const p = pickOf(k), t = k.tick;
  let h = '';
  if (t.rar) h += `<div class="pk"><span>Rarity</span><span>${t.rar.map((r) => tickBox('data-prar', r, p.rar.includes(r), RAR_WORD[r] || r)).join('')}</span></div>`;
  if (t.cls) h += `<div class="pk"><span>Item types</span><span>${t.cls.map(([label, cs]) => `<span class="grp"><b>${esc(label)}</b> ${cs.map((c) => tickBox('data-pcls', c, p.cls.includes(c), c)).join('')}</span>`).join('')}<small class="desc">(unticked types hide their normal, magic and rare ones; uniques of every type follow the unique tick, so a valuable one still shows)</small></span></div>`;
  if (t.ilvl) h += `<div class="pk"><span>Item level</span><span><label class="tk">at least <input type="number" class="inp" data-pilvl min="0" max="86" value="${p.ilvl || ''}" placeholder="any" style="width:64px"></label> <small class="desc">(not uniques; crafting bases want 75+, the best 82+)</small></span></div>`;
  if (t.tier) h += `<div class="pk"><span>Tiers</span><span><label class="tk">from <input type="number" class="inp" data-ptier="0" min="1" max="16" value="${p.tier[0]}" style="width:52px"></label><label class="tk">to <input type="number" class="inp" data-ptier="1" min="1" max="16" value="${p.tier[1]}" style="width:52px"></label></span></div>`;
  if (t.stack) h += `<div class="pk"><span>Pile size</span><span><label class="tk">at least <input type="number" class="inp" data-pstack min="0" value="${p.stack || ''}" placeholder="any" style="width:80px"> gold</label></span></div>`;
  if (t.gemlvl) h += `<div class="pk"><span>Gem level</span><span><label class="tk">at least <input type="number" class="inp" data-pgem min="1" max="20" value="${p.gemlvl}" style="width:52px"></label> <small class="desc">(skill and spirit gems; support gems only go up to 5)</small></span></div>`;
  if (t.groups) h += `<div class="pk"><span>Which</span><span>${t.groups.map(([l, n]) => tickBox('data-pgrp', l, p.groups.includes(l), `${l} (${n.length})`)).join('')}</span></div>`;
  if (t.items) {
    h += `<div class="pk"><span>Which <button class="btn small" data-pall="${k.id}">all</button><button class="btn small" data-pnone="${k.id}">none</button></span><span class="items">`
      + k.names.map((n) => tickBox('data-pitem', n, p.items.includes(n), n, thumb(18, n))).join('') + '</span></div>';
  }
  return `<div class="pkBody">${h}<div class="desc">Ticked: always shown (NeverSink's highlight kept where he has one). Unticked: hidden${t.rar && t.rar.includes('Unique') ? ' (uniques follow the unique tick)' : ''}.</div></div>`;
}
// ---- a build's filter (build_filter.js): made from its guide's gear and skills when picked --------------------------
const BUILDS = { list: null, data: null };
async function buildData() {
  if (!BUILDS.data) {
    const [uniques, gems, legacy, prices] = await Promise.all([fetch('data/lootfilter/uniques.json', { cache: 'no-store' }).then((r) => r.json()),
      fetch('data/gems.json', { cache: 'no-store' }).then((r) => r.json()).then((j) => j.gems || j).catch(() => []),
      fetch('data/lootfilter/legacy_bases.json', { cache: 'no-store' }).then((r) => r.json()).catch(() => []),
      fetch('data/lootfilter/prices.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)]);
    BUILDS.data = { items: S.items, uniques, gems, legacy, prices };
  }
  return BUILDS.data;
}
// strict: a strictness of its own (the tree page menu's levels), else the stage's
let buildAsk = 0;
async function loadBuildFilter(slug, stage, ask = true, strict = null) {
  const run = ++buildAsk;
  const b = await fetch(`builds/${slug}.json`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null));
  if (!b) { alert('That build could not be found.'); return; }
  const data = await buildData();
  if (run !== buildAsk) return;             // another build was asked for meanwhile
  const cfg = BF.makeFilter(b, stage, data, strict == null ? {} : { strict });
  if (strict != null) cfg.name = `${BF.shortName(b)} - ${S.info.strictness[cfg.strict].name}`.slice(0, 90);
  if (ask && nChanges() && !confirm(`Make the filter for ${b.name} (${BF.STAGES.find((s) => s.key === cfg.stage).name})?\n\n`
    + 'It replaces your current choices on this page. To keep them, press Cancel and use "Save my changes" first.')) return;
  S.strict = cfg.strict; S.style = cfg.style; S.name = cfg.name;
  S.changes = { ...fresh(), ...cfg.changes };
  S.fromBuild = { slug, stage: cfg.stage, name: b.name, why: cfg.why, file: cfg.name };
  S.tab = 'mine'; S.sel = null;
  $('strict').value = S.strict; $('style').value = S.style; $('fname').value = S.name;
  document.querySelectorAll('[data-q]').forEach((x) => { x.checked = false; });
  store();
  await loadBase();
  counts();
  $('strict').dispatchEvent(new Event('abouts'));
}
function buildBox() {
  const f = S.fromBuild;
  const stages = BF.STAGES.map((s) => `<option value="${s.key}" ${f && f.stage === s.key ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
  let opts = '<option value="">Pick a build...</option>';
  if (BUILDS.list) {
    const groups = new Map();
    for (const b of BUILDS.list) { const k = `${b.class} / ${b.ascendancy}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(b); }
    opts += [...groups.keys()].sort().map((k) => `<optgroup label="${esc(k)}">${groups.get(k).map((b) => `<option value="${b.slug}" ${f && f.slug === b.slug ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</optgroup>`).join('');
  }
  let html = `<div class="kbox set-pick" style="margin-bottom:10px"><div class="kh"><span class="nm">Start from a build<small>a filter made for any build in the app, from its guide's gear and skills, in the build's colours</small></span></div>`
    + `<div class="ctl" style="margin-top:6px"><select id="bfBuild" style="flex:1;min-width:220px">${opts}</select><select id="bfStage">${stages}</select><button class="btn" id="bfGo">Make its filter</button></div>`;
  if (f) html += `<div class="pkBody"><b>Made for ${esc(f.name)}: ${esc(BF.STAGES.find((s) => s.key === f.stage).name)}</b> (you can change anything below, then save)<ul style="margin:4px 0 0 18px;padding:0">${f.why.map((w) => `<li class="desc" style="margin:2px 0">${esc(w)}</li>`).join('')}</ul></div>`;
  return html + '</div>';
}
function drawMine() {
  const sp = simple();
  let html = `<div class="secHead">My filter</div><div class="desc">A filter never changes what drops: it decides which drops you <b>see</b> on the ground and how much they stand out. `
    + `Start from the strictness on the left (how much NeverSink hides), then change anything here. Then save it into the game.</div>`;
  html += buildBox();
  html += '<h4>1. Which loot to show</h4><div class="desc"><b>Filter decides</b>: NeverSink\'s choice at your strictness. <b>Show all</b> / <b>Hide all</b>: every one of that kind. '
    + '<b>Choose</b>: tick exactly which rarities, types or items you want to see.</div><div class="kboxes">';
  for (const k of MF.KINDS) {
    const st = sp.kinds[k.id] || '';
    html += `<div class="kbox${st ? ' set-' + st : ''}" data-k="${k.id}"><div class="kh"><span class="nm">${esc(k.name)}<small>${esc(k.eg)}</small></span><span class="seg">`
      + CHOICES.map(([v, n]) => `<b data-kind="${k.id}" data-v="${v}" class="${st === v ? 'on ' + (v || 'auto') : ''}">${n}</b>`).join('') + '</span></div>'
      + (st === 'pick' ? pickHtml(k) : '') + '</div>';
  }
  html += '</div><h4 style="margin-top:16px">2. Items I\'m looking for</h4><div class="desc">Always shown, big, with a beam, a star on the minimap and a sound, whatever else is hidden. '
    + 'Pick a rarity to only catch that rarity (a rare Sapphire Ring, say).</div>';
  html += `<div class="ctl"><input class="inp" id="wName" list="wList" placeholder="Type an item: Sapphire Ring, Divine Orb, Gemini Bow..." style="flex:1;min-width:200px">`
    + `<datalist id="wList">${S.items.map((x) => `<option value="${esc(x[0])}">`).join('')}</datalist>`
    + `<select id="wRar"><option value="">any rarity</option><option>Normal</option><option>Magic</option><option>Rare</option><option>Unique</option></select>`
    + `<select id="wCol">${Object.keys(WANT_LOOKS).map((c) => `<option>${c}</option>`).join('')}</select><button class="btn" id="wAdd">Add</button></div>`;
  if (sp.wanted.length) {
    html += '<div style="margin-top:8px">';
    sp.wanted.forEach((w, i) => {
      const r = LF.customRule(wantedRule(w, i));
      html += `<div class="tier">${thumb(22, w.name)}${label(r, w.name)}<span class="nm">${esc(w.name)}<small>${esc(w.rarity || 'any rarity')}, ${esc(w.colour)}</small></span><button class="btn small" data-wdel="${i}">Remove</button></div>`;
    });
    html += '</div>';
  } else html += '<div class="desc" style="margin-top:6px">None yet.</div>';
  html += `<h4 style="margin-top:16px">3. Put it in the game</h4><div class="ctl"><button class="btn" data-save="game">Save into the game</button><button class="btn" data-save="file">Download the .filter file</button></div>`
    + '<div class="desc">Then in the game: Escape &gt; Options &gt; Game &gt; Item Filter, and pick it (or press the reload button beside it). "Try drops" (the tab above) shows how drops will look first.</div>';
  return html;
}
function mineRedraw() { const y = $('main').scrollTop; changed(); $('main').scrollTop = y; }
function mineClick(e) {
  if (e.target.id === 'bfGo') { const s = $('bfBuild').value; if (s) loadBuildFilter(s, $('bfStage').value); return true; }
  const k = e.target.closest('[data-kind]');
  if (k) { const sp = simple(); if (k.dataset.v) sp.kinds[k.dataset.kind] = k.dataset.v; else delete sp.kinds[k.dataset.kind]; mineRedraw(); return true; }
  const all = e.target.closest('[data-pall],[data-pnone]');
  if (all) { const id = all.dataset.pall || all.dataset.pnone, kk = MF.KINDS.find((x) => x.id === id); pickOf(kk).items = all.dataset.pall ? [...kk.names] : []; mineRedraw(); return true; }
  if (e.target.id === 'wAdd') {
    const text = $('wName').value.trim(), name = text && typedItem(text);
    if (!name) return true;
    simple().wanted.push({ name, rarity: $('wRar').value, colour: $('wCol').value });
    changed();
    return true;
  }
  const d = e.target.closest('[data-wdel]');
  if (d) { simple().wanted.splice(+d.dataset.wdel, 1); changed(); return true; }
  const s = e.target.closest('[data-save]');
  if (s) { if (s.dataset.save === 'game') saveGame(); else download(); return true; }
  return false;
}
// the tick boxes and numbers inside a Choose box
function mineChange(e) {
  const el = e.target, box = el.closest('[data-k]');
  if (!box) return;
  const k = MF.KINDS.find((x) => x.id === box.dataset.k), p = pickOf(k), d = el.dataset;
  const flip = (arr, v) => (el.checked ? [...new Set([...arr, v])] : arr.filter((x) => x !== v));
  if (d.prar) p.rar = flip(p.rar, d.prar);
  else if (d.pcls) p.cls = flip(p.cls, d.pcls);
  else if (d.pitem) p.items = flip(p.items, d.pitem);
  else if (d.pgrp) p.groups = flip(p.groups, d.pgrp);
  else if ('pilvl' in d) p.ilvl = whole(el.value, 0, 86);
  else if (d.ptier) {
    // ("from 10 to 5" hid every waystone: the other end goes along)
    const k = +d.ptier, v = whole(el.value, 1, 16);
    p.tier[k] = v; if (p.tier[0] > p.tier[1]) p.tier[1 - k] = v;
  }
  else if ('pstack' in d) p.stack = whole(el.value);
  else if ('pgem' in d) p.gemlvl = whole(el.value, 1, 20);
  else return;
  mineRedraw();
}

// ---- Try drops: random drops (or one item you describe) through the finished filter ---------------------------------
const SIM = { area: 75, drops: [], pick: null, filter: null, filterFor: '' };
function simFilter() {
  const key = JSON.stringify([S.strict, S.style, S.changes]);
  if (SIM.filterFor !== key) { SIM.filter = LF.parse(finished().text); SIM.filterFor = key; }
  return SIM.filter;
}
const GEARCLS = new Set([...ARMOUR_C(), 'Jewels', 'Life Flasks', 'Mana Flasks', 'Charms']);
function ARMOUR_C() { return ['Body Armours', 'Boots', 'Gloves', 'Helmets', 'Tower Shields', 'Targes', 'Crest Shields', 'Bucklers', 'Foci', 'Bows', 'Crossbows', 'One Hand Maces', 'Two Hand Maces', 'Quarterstaves', 'Sceptres', 'Spears', 'Staves', 'Talismans', 'Wands', 'Quivers', 'One Hand Swords', 'Two Hand Swords', 'Daggers', 'Traps', 'Amulets', 'Rings', 'Belts']; }
const pickW = (arr, w) => { let t = 0; const ws = arr.map((x) => (t += w(x))); const r = Math.random() * t; return arr[ws.findIndex((x) => x >= r)] || arr[0]; };
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const ofItem = (n) => S.items.find((x) => x[0] === n);
// a waystone's tier and an uncut gem's level are in its name ("Try drops" left them at 0: every waystone came out hidden, 27 Dec 2026)
const nameNum = (n) => +(/\((?:Tier|Level) (\d+)\)/.exec(n) || [0, 0])[1];
// our own rough drop mix (not the game's real odds): currency often, gear most, gold, waystones in the endgame, runes
function randomDrop(area) {
  const r = Math.random(), byCls = (c) => S.items.filter((x) => x[1] === c && x[2] <= area);
  if (r < 0.12) return { BaseType: 'Gold', Class: 'Stackable Currency', StackSize: Math.round(area * rnd(2, 30) / 3), AreaLevel: area };
  if (r < 0.40) {
    const cur = byCls('Stackable Currency').concat(byCls('Uncut Skill Gems'), byCls('Uncut Spirit Gems'), byCls('Uncut Support Gems')).filter((x) => x[0] !== 'Gold');
    const c = pickW(cur, (x) => { const p = priceOf(x[0]); return p == null ? 0.15 : 1 / Math.sqrt(p * 2000 + 1); });
    const cheap = (priceOf(c[0]) ?? 1) < 0.01;
    return { BaseType: c[0], Class: c[1], StackSize: cheap ? rnd(1, 4) : 1, AreaLevel: area, Width: c[3], Height: c[4], GemLevel: nameNum(c[0]) };
  }
  if (r < 0.48 && area >= 65) {
    const tier = Math.max(1, Math.min(16, area - 64 + rnd(-1, 1)));
    return { BaseType: `Waystone (Tier ${tier})`, Class: 'Waystones', WaystoneTier: tier, AreaLevel: area, ItemLevel: area, Rarity: pickW(['Normal', 'Magic', 'Rare'], (x) => ({ Normal: 5, Magic: 3, Rare: 2 }[x])) };
  }
  if (r < 0.54) { const a = byCls('Augment'); if (a.length) { const c = a[rnd(0, a.length - 1)]; return { BaseType: c[0], Class: c[1], StackSize: 1, AreaLevel: area }; } }
  const gear = S.items.filter((x) => GEARCLS.has(x[1]) && x[2] <= area);
  const g = gear[rnd(0, gear.length - 1)];
  const rar = pickW(['Normal', 'Magic', 'Rare', 'Unique'], (x) => ({ Normal: 55, Magic: 33, Rare: 11, Unique: 1 }[x]));
  return { BaseType: g[0], Class: g[1], Rarity: rar, ItemLevel: area, AreaLevel: area, DropLevel: g[2], Width: g[3], Height: g[4],
    BaseArmour: g[5] || 0, BaseEvasion: g[6] || 0, BaseEnergyShield: g[7] || 0,
    Quality: Math.random() < 0.15 ? rnd(1, 20) : 0, Corrupted: Math.random() < 0.02, Identified: false,
    UnidentifiedItemTier: rar === 'Rare' || rar === 'Magic' ? pickW([1, 2, 3, 4, 5], (x) => 6 - x) : 0 };
}
function dropHtml(d, i) {
  const res = d.res, txt = `${d.it.StackSize > 1 ? d.it.StackSize + 'x ' : ''}${d.it.BaseType}`;
  // the label: the item's own kind and rarity (for the game's default text colour) and the look the filter gave it
  const r = { act: res.show ? 'Show' : 'Hide', off: false, lines: [{ kw: 'Class', op: '', vals: [d.it.Class || ''] },
    ...(d.it.Rarity ? [{ kw: 'Rarity', op: '', vals: [d.it.Rarity] }] : []), ...res.look.lines] };
  return `<span class="drop${res.show ? '' : ' hid'}${SIM.pick === i ? ' on' : ''}" data-drop="${i}" title="${esc(d.it.Rarity || '')} ${esc(d.it.BaseType)}${res.show ? '' : ' (hidden)'}">${label(r, txt)}</span>`;
}
function why(d) {
  const it = d.it, res = d.res;
  const props = Object.entries(it).filter(([k, v]) => v !== 0 && v !== false && v !== '' && k !== 'mods').map(([k, v]) => `${WORDS[k] || k}: ${v === true ? 'yes' : v}`).join(', ');
  const t = res.rule && KEYTIER.get(res.rule.key);
  const mine = res.rule && res.rule.key.startsWith('custom;') ? S.changes.custom.find((m) => `custom;mine_${m.uid}` === res.rule.key) : null;
  const sm = res.rule && MF.SIMPLE_DESC[res.rule.key];
  if (sm) return `<div class="why"><b>${esc(it.BaseType)}</b><br>${res.show ? 'Shown' : '<b>Hidden</b>'} by My filter: <b>${esc(sm)}</b>. <button class="btn small" data-tab="mine">Open My filter</button></div>`;
  let html = `<div class="why"><b>${esc(it.BaseType)}</b><br><small>${esc(props)}</small><br>`;
  html += res.rule ? `${res.show ? 'Shown' : '<b>Hidden</b>'} by ${mine ? `your rule <b>${esc(mine.title)}</b>` : t ? `<b>${esc(t.title || t.name)}</b> (${esc(TIERS.get(t.id).path.join(' / '))})` : `NeverSink's rule <code>${esc(res.rule.key || res.rule.head)}</code> (no menu tier edits it)`}`
    : 'No rule catches it, so the game shows it plainly.';
  if (res.passed.length) html += `<br><small>Its look also comes from ${res.passed.length} decorating rule${res.passed.length > 1 ? 's' : ''} above it (they change the look and let later rules decide).</small>`;
  if (t) html += ` <button class="btn small" data-go="t${t.id}">Open that tier</button>`;
  if (mine) html += ` <button class="btn small" data-go="c${mine.uid}">Open your rule</button>`;
  return html + '</div>';
}
function drawSim() {
  // (the filter changed since: the drops here are asked again, they kept the answer of the strictness or choices before)
  if (SIM.drops.length || SIM.one) {
    const f = simFilter();
    for (const d of [...SIM.drops, ...(SIM.one ? [SIM.one] : [])]) if (d.by !== f) { d.res = LF.decide(f, d.it); d.by = f; }
  }
  const opts = (a, v) => a.map((x) => `<option ${x === v ? 'selected' : ''}>${x}</option>`).join('');
  const t = SIM.test || {};
  let html = `<div class="secHead">Try drops</div><div class="desc">Drops go through your filter as it will be saved (${esc(S.info.strictness[S.strict].name)}, ${esc(styleName())} look, with your changes). The random mix is our own rough guess, not the game's real drop odds. Click a drop to see which rule decided it.</div>`;
  html += `<div class="ctl" style="margin:8px 0"><label class="chk">Area level <input type="number" class="inp" id="simArea" min="1" max="85" value="${SIM.area}" style="width:64px"></label>`
    + '<button class="btn" id="simGo">Make 40 drops</button><button class="btn small" id="simClear">Clear</button></div>';
  if (SIM.drops.length) {
    const shown = SIM.drops.filter((d) => d.res.show).length;
    html += `<div class="desc">${SIM.drops.length} drops: ${shown} shown, ${SIM.drops.length - shown} hidden (faded).</div>`;
    html += `<div class="ground">${SIM.drops.map((d, i) => (d.res.show ? dropHtml(d, i) : '')).join('')}</div>`;
    const hid = SIM.drops.map((d, i) => (d.res.show ? '' : dropHtml(d, i))).join('');
    if (hid) html += `<div class="desc">Hidden:</div><div class="ground" style="min-height:0">${hid}</div>`;
    if (SIM.pick != null && SIM.drops[SIM.pick]) html += why(SIM.drops[SIM.pick]);
  }
  html += `<h4 style="margin-top:16px">Test one item</h4><div class="simForm">`
    + `<label>Item<input class="inp" id="tBase" list="tList" value="${esc(t.BaseType || 'Divine Orb')}"></label><datalist id="tList">${S.items.map((x) => `<option value="${esc(x[0])}">`).join('')}</datalist>`
    + `<label>Rarity<select id="tRar">${opts(['Normal', 'Magic', 'Rare', 'Unique'], t.Rarity || 'Normal')}</select></label>`
    + `<label>Item level<input class="inp" type="number" id="tIlvl" value="${t.ItemLevel ?? SIM.area}"></label>`
    + `<label>Area level<input class="inp" type="number" id="tArea" value="${t.AreaLevel ?? SIM.area}"></label>`
    + `<label>Stack size<input class="inp" type="number" id="tStack" value="${t.StackSize ?? 1}"></label>`
    + `<label>Quality<input class="inp" type="number" id="tQual" value="${t.Quality ?? 0}"></label>`
    + `<label>Waystone tier<input class="inp" type="number" id="tWay" value="${t.WaystoneTier ?? 0}"></label>`
    + `<label>Unidentified tier<input class="inp" type="number" id="tUnid" value="${t.UnidentifiedItemTier ?? 0}"></label>`
    + `<label>Corrupted<select id="tCor">${opts(['no', 'yes'], t.Corrupted ? 'yes' : 'no')}</select></label>`
    + `<label>Identified<select id="tIden">${opts(['no', 'yes'], t.Identified ? 'yes' : 'no')}</select></label>`
    + `</div><p><button class="btn" id="simTest">Check it</button></p>`;
  if (SIM.one) html += `<div class="ground">${dropHtml(SIM.one, -1).replace('data-drop="-1"', '')}</div>` + why(SIM.one);
  return html;
}
function simClick(e) {
  const el = e.target;
  if (el.id === 'simGo') {
    SIM.area = Math.max(1, Math.min(85, +$('simArea').value || 75));
    const f = simFilter();
    SIM.drops = Array.from({ length: 40 }, () => { const it = randomDrop(SIM.area); return { it, res: LF.decide(f, it), by: f }; });
    SIM.pick = null;
    return drawBody(), true;
  }
  if (el.dataset.tab) { S.tab = el.dataset.tab; drawBody(); drawNav(); return true; }
  if (el.id === 'simClear') { SIM.drops = []; SIM.pick = null; return drawBody(), true; }
  if (el.id === 'simTest') {
    const v = (id) => $(id).value, n = (id) => +$(id).value || 0;
    // (as the game writes it, whatever the capitals: "divine orb" was no item at all, so "the game shows it plainly")
    const text = v('tBase').trim(), row = ofItem(text) || S.items.find((x) => plain(x[0]) === plain(text)), base = row ? row[0] : text;
    const it = { BaseType: base, Class: row ? row[1] : '', Rarity: v('tRar'), ItemLevel: n('tIlvl'), AreaLevel: n('tArea'), StackSize: n('tStack') || 1,
      Quality: n('tQual'), WaystoneTier: n('tWay') || (row && row[1] === 'Waystones' ? nameNum(base) : 0), GemLevel: row && /^Uncut/.test(row[1]) ? nameNum(base) : 0, UnidentifiedItemTier: n('tUnid'), Corrupted: v('tCor') === 'yes', Identified: v('tIden') === 'yes',
      DropLevel: row ? row[2] : 0, Width: row ? row[3] : 1, Height: row ? row[4] : 1,
      BaseArmour: row ? row[5] || 0 : 0, BaseEvasion: row ? row[6] || 0 : 0, BaseEnergyShield: row ? row[7] || 0 : 0 };
    SIM.test = it;
    SIM.one = { it };
    return drawBody(), true;
  }
  const d = el.closest('[data-drop]');
  if (d) { SIM.pick = +d.dataset.drop; drawBody(); return true; }
  return false;
}

// ---- the editor (right) ---------------------------------------------------------------------------------------------
const hex = (v) => '#' + v.slice(0, 3).map((x) => (+x | 0).toString(16).padStart(2, '0')).join('');
const unhex = (h, a) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), a];
function colourRow(r, kw, name) {
  const l = LF.line(r, kw), on = !!l, v = l ? l.vals : [255, 255, 255, 255];
  return `<div class="row"><span>${name}</span><span class="ctl"><label class="chk"><input type="checkbox" data-c="${kw}" ${on ? 'checked' : ''}> set</label>`
    + `<input type="color" data-col="${kw}" value="${hex(v)}" ${on ? '' : 'disabled'}><input type="range" min="0" max="255" data-alpha="${kw}" value="${v[3] ?? 255}" ${on ? '' : 'disabled'} title="See-through (left) to solid (right)"></span></div>`;
}
const NUM = new Set(['ItemLevel', 'AreaLevel', 'Quality', 'StackSize', 'WaystoneTier', 'UnidentifiedItemTier', 'Sockets', 'Width', 'Height', 'GemLevel', 'DropLevel',
  'BaseArmour', 'BaseEvasion', 'BaseEnergyShield', 'MapTier', 'BaseDefencePercentile', 'LinkedSockets']);
const BOOL = new Set(['Corrupted', 'Identified', 'Mirrored', 'TwiceCorrupted', 'AnyEnchantment', 'AlwaysShow', 'IsVaalUnique', 'HasVaalUniqueMod', 'FracturedItem', 'SynthesisedItem']);
const WORDS = { ItemLevel: 'Item level', AreaLevel: 'Area level', StackSize: 'Stack size', WaystoneTier: 'Waystone tier', UnidentifiedItemTier: 'Unidentified tier',
  GemLevel: 'Gem level', TwiceCorrupted: 'Twice corrupted', AnyEnchantment: 'Enchanted', HasExplicitMod: 'Modifiers', BaseArmour: 'Base armour',
  BaseEvasion: 'Base evasion', BaseEnergyShield: 'Base energy shield', DropLevel: 'Drop level', IsVaalUnique: 'Vaal unique', HasVaalUniqueMod: 'Has a Vaal unique mod', FracturedItem: 'Fractured', SynthesisedItem: 'Synthesised' };
const ARMOUR = ['Body Armours', 'Boots', 'Gloves', 'Helmets', 'Tower Shields', 'Targes', 'Crest Shields', 'Bucklers', 'Foci'];
const WEAPONS = ['Bows', 'Crossbows', 'One Hand Maces', 'Two Hand Maces', 'Quarterstaves', 'Sceptres', 'Spears', 'Staves', 'Talismans', 'Wands', 'Quivers', 'One Hand Swords', 'Two Hand Swords', 'Daggers', 'Traps'];
const JEWELLERY = ['Amulets', 'Rings', 'Belts'];
const CLASSES = {
  AllGearClasses: [...ARMOUR, ...WEAPONS, ...JEWELLERY], AllGearClassesPlusJewel: [...ARMOUR, ...WEAPONS, ...JEWELLERY, 'Jewels'],
  AllGearClassesPlusFlaskJewel: [...ARMOUR, ...WEAPONS, ...JEWELLERY, 'Jewels', 'Life Flasks', 'Mana Flasks', 'Charms'],
  WeaponAndOffhandClasses: [...WEAPONS, 'Tower Shields', 'Targes', 'Crest Shields', 'Bucklers', 'Foci'],       // (had no boxes: "Hide Weapon/Offhand Classes" could only hide them all)
  ArmourClasses: ARMOUR, JewelleryClasses: JEWELLERY, CasterWeaponClasses: ['Wands', 'Staves', 'Sceptres', 'Foci'],
  ClassesWithRarity: [...ARMOUR, ...WEAPONS, ...JEWELLERY, 'Jewels', 'Life Flasks', 'Mana Flasks', 'Charms', 'Waystones', 'Tablet', 'Relics'],
};
const BASESETS = { charms: 'Charms', JewelsPoe2: 'Jewels', Jewels: 'Jewels' };
const ITEMTYPES = [['', 'any'], ['A', 'Armour'], ['E', 'Evasion'], ['S', 'Energy shield'], ['AE', 'Armour + evasion'], ['AS', 'Armour + energy shield'], ['ES', 'Evasion + energy shield']];
function itemTypeNow(r) {
  const has = (kw) => { const l = LF.line(r, kw); return l ? (l.op === '>' ? 1 : 0) : null; };
  const a = has('BaseArmour'), e = has('BaseEvasion'), s = has('BaseEnergyShield');
  if (a === null && e === null && s === null) return '';
  return (a ? 'A' : '') + (e ? 'E' : '') + (s ? 'S' : '');
}
function identRows(T) {
  const r = T.r;
  let html = '';
  const done = new Set(), shownKw = new Set(['BaseType', 'Class']);
  const ids = [...T.idents];
  if (T.kind === 'custom') {                  // your own rule: every condition it has can be changed
    for (const l of r.lines) if (!LF.ACTIONS.includes(l.kw) && !ids.some((x) => x.replace(/\?$/, '') === l.kw)) ids.push(l.kw);
  }
  for (const raw of ids) {
    const opt = raw.endsWith('?');
    let id = raw.replace(/\?$/, '');
    if (/^StackSize/.test(id)) id = 'StackSize';
    if (/^Rarity/.test(id)) id = 'Rarity';
    if (id === 'Mods') id = 'HasExplicitMod';
    if (done.has(id) || /^Stats_/.test(id) || id === 'BTM' || id === 'Progression') continue;
    done.add(id);
    if (id === 'CondTargetSelection') {
      const w = T.adder ? T.adder.waypoints : [];
      if (w.length > 1) html += `<div class="row"><span>Goes in the filter</span><span class="ctl"><select data-where>${w.map((x) => { const t = S.ways.find((y) => y.id === x); return `<option value="${esc(x)}" ${T.m.where === x ? 'selected' : ''}>${esc(t ? t.title : x)}</option>`; }).join('')}</select></span></div>`;
      continue;
    }
    if (CLASSES[id]) {
      const l = LF.line(r, 'Class'), have = l ? l.vals : [];
      const all = [...new Set([...CLASSES[id], ...have])];
      shownKw.add('Class');
      html += `<div class="row"><span>Item types</span><span class="ctl">${all.map((c) => `<label class="chk"><input type="checkbox" data-cls="${esc(c)}" ${have.includes(c) ? 'checked' : ''}> ${esc(c)}</label>`).join('')}</span></div>`;
      continue;
    }
    if (id === 'ItemType') {
      const now = itemTypeNow(r);
      html += `<div class="row"><span>Defence type</span><span class="ctl"><select data-itype>${ITEMTYPES.map(([v, n]) => `<option value="${v}" ${v === now ? 'selected' : ''}>${n}</option>`).join('')}</select></span></div>`;
      ['BaseArmour', 'BaseEvasion', 'BaseEnergyShield'].forEach((x) => done.add(x));
      continue;
    }
    if (BASESETS[id]) {
      const l = LF.line(r, 'BaseType'), have = l ? l.vals : [];
      const bases = S.items.filter(([, c]) => c === BASESETS[id]).map(([n]) => n);
      html += `<div class="row"><span>Which ones</span><span class="ctl">${bases.map((b) => `<label class="chk"><input type="checkbox" data-base="${esc(b)}" ${have.includes(b) ? 'checked' : ''}> ${esc(b)}</label>`).join('')}</span></div>`;
      continue;
    }
    const lines = r.lines.filter((l) => l.kw === id), l = lines[0];
    if (opt && !l && T.kind !== 'custom') continue;
    const name = WORDS[id] || id;
    if (NUM.has(id)) {
      // (a rule with two limits, from and to, has a row for each: they could not be changed at all, 27 Dec 2026)
      for (const [i, l] of (lines.length ? lines : [null]).entries()) {
        const op = l ? l.op || '=' : '', kw = i ? `${id}#${i + 1}` : id;
        html += `<div class="row"><span>${esc(name)}${i ? ' (and)' : ''}</span><span class="ctl"><select data-nop="${kw}">${['', '>=', '<=', '=', '>', '<'].map((o) => `<option value="${o}" ${o === op ? 'selected' : ''}>${o ? esc(o) : 'any'}</option>`).join('')}</select>`
          + `<input type="number" class="inp" data-nval="${kw}" value="${l ? esc(l.vals[0]) : ''}" ${l ? '' : 'disabled'}></span></div>`;
      }
    } else if (BOOL.has(id)) {
      const v = l ? l.vals[0] : '';
      html += `<div class="row"><span>${esc(name)}</span><span class="ctl"><select data-bool="${id}">${[['', 'either'], ['True', 'yes'], ['False', 'no']].map(([a, b]) => `<option value="${a}" ${a === v ? 'selected' : ''}>${b}</option>`).join('')}</select></span></div>`;
    } else if (id === 'Rarity') {
      const have = l ? l.vals : [];
      const all = ['Normal', 'Magic', 'Rare', ...(raw.includes('U') || have.includes('Unique') ? ['Unique'] : [])];
      if (l && l.op && l.op !== '==') { html += `<div class="row"><span>Rarity</span><span class="desc">${esc([l.op, ...l.vals].join(' '))}</span></div>`; continue; }
      html += `<div class="row"><span>Rarity</span><span class="ctl">${all.map((x) => `<label class="chk"><input type="checkbox" data-rar="${x}" ${!l || have.includes(x) ? 'checked' : ''}> ${x}</label>`).join('')}</span></div>`;
    } else if (l || T.kind === 'custom') {
      const txt = l ? [l.op, ...l.vals.map((x, i) => (id === 'HasExplicitMod' && i === 0 && /^\d/.test(x) ? x : `"${x}"`))].filter(Boolean).join(' ') : '';
      html += `<div class="row"><span>${esc(name)}</span><span class="ctl"><input class="inp" style="width:100%" data-raw="${id}" value="${esc(txt)}" placeholder="${id === 'HasExplicitMod' ? '>=1 "Hellion\'s" "of the Sniper"' : 'as written in a filter'}" title="As written in the filter"></span></div>`;
    }
  }
  if (T.kind === 'custom') {
    const can = [...NUM, ...BOOL, 'HasExplicitMod'].filter((k) => !r.lines.some((l) => l.kw === k));
    html += `<div class="row"><span>Add a condition</span><span class="ctl"><select id="newCond"><option value="">choose...</option>${can.map((k) => `<option value="${k}">${esc(WORDS[k] || k)}</option>`).join('')}</select></span></div>`;
  }
  if (LF.catchesNothing(r)) html += '<div class="note">Nothing is chosen, so this rule catches no items: it is left out of the filter.</div>';
  return html ? `<h4>Which items</h4>${html}` : '';
}
const SOUNDS = [...Array.from({ length: 16 }, (_, i) => String(i + 1)), 'ShAlchemy', 'ShBlessed', 'ShChaos', 'ShDivine', 'ShExalted', 'ShFusing', 'ShGeneral', 'ShMirror', 'ShRegal', 'ShVaal'];
// the game's own drop sounds (tools/export_filter_sounds.py), played at the filter's volume (0-300; 300 is full)
let SND = {};
function play(id, vol) {
  const f = SND[id];
  if (!f) return;
  const a = new Audio(`sounds/${f}`);
  a.volume = Math.max(0, Math.min(1, (+vol || 100) / 300));
  a.play().catch(() => {});
}

let PRICES = null;
function priceOf(name) {
  if (!PRICES || !name) return null;
  if (PRICES.items[name] != null) return PRICES.items[name];
  const u = PRICES.uniques && PRICES.uniques[name];
  return u && u.length ? u[0][1] : null;               // a unique's base: its dearest unique
}
function money(div) {
  if (div == null) return '';
  if (div >= 1) return `${div >= 100 ? Math.round(div) : +div.toFixed(1)} div`;
  const ex = div * (PRICES.exPerDivine || 500);
  return ex >= 1 ? `${ex >= 10 ? Math.round(ex) : +ex.toFixed(1)} ex` : `<1 ex`;
}
const day = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '?');
function priceTip(name) {
  const u = PRICES && PRICES.uniques && PRICES.uniques[name];
  const from = PRICES && ((PRICES.uniquesKept || {})[name] || PRICES.uniquesMade), old = from && new Date(PRICES.made) - new Date(from) > 36e5;
  if (u && u.length && PRICES.items[name] == null) return `Uniques on this base${old ? ` (prices of ${day(from)})` : ''}: ${u.slice(0, 6).map(([n, p]) => `${n} ${money(p)}`).join(', ')}`;
  return '';
}
// "Sort by price": each tier's middle price marks its place; every priced item goes to the tier nearest its price
function sortPlan(T) {
  const group = [T, ...siblings(T)].filter((x) => x.r && x.tierlist && state(x.r) === 'S');
  const tiers = group.map((x) => {
    const ps = x.list().map(priceOf).filter((p) => p != null && p > 0).sort((a, b) => a - b);
    return { x, mid: ps.length ? ps[Math.floor(ps.length / 2)] : null };
  }).filter((t) => t.mid != null).sort((a, b) => b.mid - a.mid);
  const moves = [];
  if (tiers.length < 2) return moves;
  for (const t of tiers) for (const name of t.x.list()) {
    const p = priceOf(name);
    if (p == null || p <= 0) continue;
    let best = tiers[0], dist = Infinity;
    for (const u of tiers) { const d = Math.abs(Math.log(p) - Math.log(u.mid)); if (d < dist) { dist = d; best = u; } }
    if (best.x.id !== t.x.id) moves.push({ name, from: t.x, to: best.x, price: p });
  }
  return moves;
}
function lookRows(r) {
  const L = LF.look(r), sz = LF.line(r, 'SetFontSize');
  let html = '<h4>How it looks</h4>';
  html += colourRow(r, 'SetTextColor', 'Text') + colourRow(r, 'SetBorderColor', 'Border') + colourRow(r, 'SetBackgroundColor', 'Background');
  html += `<div class="row"><span>Text size</span><span class="ctl"><label class="chk"><input type="checkbox" data-c="SetFontSize" ${sz ? 'checked' : ''}> set</label>`
    + `<input type="range" min="1" max="45" data-size value="${sz ? sz.vals[0] : 32}" ${sz ? '' : 'disabled'}><b id="sizeNum">${sz ? sz.vals[0] : 'normal'}</b></span></div>`;
  html += '<h4>Sound, beam and map icon</h4>';
  const snd = L.sound;
  html += `<div class="row"><span>Drop sound</span><span class="ctl"><select data-sound><option value="">none</option>${SOUNDS.map((s) => `<option ${snd && snd[0] === s ? 'selected' : ''}>${s}</option>`).join('')}</select>`
    + `<input type="range" min="0" max="300" data-vol value="${snd ? snd[1] || 100 : 300}" ${snd ? '' : 'disabled'} title="Volume">`
    + `${snd ? '<button class="btn small" data-play title="Hear it">&#9654;</button>' : ''}</span></div>`;
  if (L.custom) html += `<div class="row"><span>Own sound</span><span class="ctl">${esc(L.custom[0])} <button class="btn small" data-nocustom>remove</button></span></div>`;
  html += `<div class="row"><span>Usual drop sound</span><span class="ctl"><label class="chk"><input type="checkbox" data-quiet ${L.quiet ? 'checked' : ''}> silent (only the drop sound above plays)</label></span></div>`;
  const beam = L.beam;
  html += `<div class="row"><span>Light beam</span><span class="ctl"><select data-beam><option value="">none</option>${Object.keys(NAMED).map((c) => `<option ${beam && beam[0] === c ? 'selected' : ''}>${c}</option>`).join('')}</select>`
    + `<label class="chk"><input type="checkbox" data-temp ${beam && beam[1] === 'Temp' ? 'checked' : ''} ${beam ? '' : 'disabled'}> only while it falls</label></span></div>`;
  const ic = L.icon;
  html += `<div class="row"><span>Minimap icon</span><span class="ctl"><select data-isize><option value="">none</option>${[['0', 'big'], ['1', 'medium'], ['2', 'small']].map(([v, n]) => `<option value="${v}" ${ic && String(ic.size) === v ? 'selected' : ''}>${n}</option>`).join('')}</select>`
    + `<select data-icol ${ic ? '' : 'disabled'}>${Object.keys(NAMED).map((c) => `<option ${ic && ic.color === c ? 'selected' : ''}>${c}</option>`).join('')}</select>`
    + `<select data-ishape ${ic ? '' : 'disabled'}>${Object.keys(SHAPES).map((c) => `<option ${ic && ic.shape === c ? 'selected' : ''}>${c}</option>`).join('')}</select></span></div>`;
  return html;
}
function suggestions(T) {
  const cls = LF.line(T.r, 'Class');
  const want = cls ? new Set(cls.vals) : null;
  const have = new Set(T.list());
  return S.items.filter(([n, c]) => (!want || want.has(c) || [...want].some((w) => c.includes(w))) && !have.has(n)).map(([n]) => n);
}
function listRows(T) {
  const list = T.list(), added = T.added();
  let html = `<h4>Items in this tier (${list.length})</h4><div class="desc">Drag an item onto another tier in the middle to move it, or click it for choices.</div><div class="chips">`;
  html += list.map((n) => { const p = priceOf(n); return `<span class="chip${added.has(n) ? ' added' : ''}" draggable="true" data-item="${esc(n)}" title="${esc(priceTip(n))}">${thumb(20, n)}${esc(n)}${p != null ? `<small class="pr">${money(p)}</small>` : ''}<button data-x="${esc(n)}" title="${T.kind === 'custom' ? 'Take it out' : 'Hide this item'}">&times;</button></span>`; }).join('');
  html += '</div>';
  if (PRICES && list.some((n) => priceOf(n) != null)) html += `<div class="note">Prices for reference: ${esc(PRICES.source || 'poe.ninja')}, ${esc(PRICES.league)}, ${esc(day(PRICES.at))}.</div>`;
  html += `<div class="ctl"><input class="inp" id="addItem" list="addList" placeholder="Add an item..." style="flex:1"><datalist id="addList">${suggestions(T).slice(0, 3000).map((n) => `<option value="${esc(n)}">`).join('')}</datalist><button class="btn small" id="addBtn">Add</button></div>`;
  const hid = T.hidden();
  if (hid.length) html += `<div class="note">Hidden from this tier: ${hid.map((n) => `${esc(n)} <button class="btn small" data-unhide="${esc(n)}">show again</button>`).join(' ')}</div>`;
  return html;
}
function drawEdit() {
  const box = $('edit'), T = current();
  if (!T) { S.sel = null; box.innerHTML = '<div class="empty">Pick a tier in the middle to change how its items look, or whether they show at all.</div>'; return; }
  if (T.kind === 'group') {
    box.innerHTML = `<div class="secHead">${esc(T.title)}</div><div class="desc">A look group: ${T.count} rule${T.count > 1 ? 's' : ''} share it.</div>`
      + `<div class="prev">${label(T.r, T.title, true)}</div>${lookRows(T.r)}` + (T.changed ? '<p><button class="btn" id="undoThis">Undo the changes to this group</button></p>' : '');
    return;
  }
  if (!T.r) { box.innerHTML = `<div class="secHead">${esc(T.title)}</div><div class="desc">${esc(T.path.join(' / '))}</div><p class="desc">This tier's rule is not in the ${esc(S.info.strictness[S.strict].name)} filter: NeverSink leaves it out at this strictness.</p>`; return; }
  const st = state(T.r);
  let html = T.kind === 'custom'
    ? `<input class="inp secHead" id="ctitle" value="${esc(T.title)}" style="width:100%;font-size:18px" title="Its name here (the game does not show it)"><div class="desc">${esc(T.path.join(' / '))} &middot; your own rule</div>`
    : `<div class="secHead">${esc(T.title)}</div><div class="desc">${esc(T.path.join(' / '))}${T.t.title && T.t.title !== T.t.name ? ` &middot; NeverSink's rule: ${esc(T.t.name)}` : ''}</div>`;
  if (T.desc) html += `<div class="desc">${say(T.desc)}</div>`;
  if (T.buttons) html += `<div class="row"><span>These items</span><span class="ctl">${['S', 'H', 'D'].filter((x) => T.buttons.includes(x)).map((x) => `<button class="btn small" data-eact="${x}" style="${st === x ? 'border-color:var(--gold);color:#fff' : ''}">${{ S: 'Show', H: 'Hide', D: 'Rule off' }[x]}</button>`).join(' ')}</span></div>`;
  html += `<div class="prev">${label(T.r, sample(T), true)}</div>`;
  html += lookRows(T.r) + identRows(T);
  if (T.tierlist) html += listRows(T);
  if (T.kind === 'tier' && keys(T.t).length > 1) html += `<div class="note">This tier edits ${keys(T.t).length} of NeverSink's rules together.</div>`;
  if (T.kind === 'custom') {
    const placed = T.m.where ? `at "${(S.ways.find((w) => w.id === T.m.where) || { title: T.m.where }).title}"` : 'just above this list\'s first tier';
    html += `<div class="note">It goes into the filter ${esc(placed)}, so it decides before NeverSink's rules there.${ruleReady(T.m, LF) ? '' : T.m.needsClass ? ' It does not say what it is for yet, so it is left out until you tick an item type or add an item.' : ' It has no items yet, so it is left out until you add some.'}</div>`
      + '<p><button class="btn" id="undoThis">Delete this rule</button></p>';
  } else if (T.changed) html += '<p><button class="btn" id="undoThis">Undo the changes to this tier</button></p>';
  box.innerHTML = html;
}

// the editor's controls
function onEdit(e) {
  const el = e.target, T = current();
  if (!T) return;
  const look = (kw, vals) => { T.look(kw, vals); changed(); };
  const cond = (kw, v) => { T.cond(kw, v); changed(); };
  const q = (s) => $('edit').querySelector(s);
  const d = el.dataset;
  if (el.id === 'ctitle') { T.m.title = el.value.trim() || 'My rule'; return changed(); }
  if (el.id === 'newCond') {
    if (!el.value) return;
    return cond(el.value, NUM.has(el.value) ? ['>=', 1] : BOOL.has(el.value) ? ['', 'False'] : ['>=1', 'Name']);
  }
  if (d.c) {                    // a "set" box: on again keeps the colour or size shown beside it
    if (!el.checked) return look(d.c, null);
    if (d.c === 'SetFontSize') return look(d.c, [+q('[data-size]').value]);
    return look(d.c, unhex(q(`[data-col="${d.c}"]`).value, +q(`[data-alpha="${d.c}"]`).value));
  }
  if (d.col) return look(d.col, unhex(el.value, +q(`[data-alpha="${d.col}"]`).value));
  if (d.alpha) return look(d.alpha, unhex(q(`[data-col="${d.alpha}"]`).value, +el.value));
  if ('size' in d) { $('sizeNum').textContent = el.value; if (e.type === 'change') look('SetFontSize', [+el.value]); return; }
  if ('sound' in d) return look('PlayAlertSound', el.value ? [el.value, q('input[data-vol]').value] : null);
  if ('vol' in d) { const s = LF.look(T.r).sound; return s ? look('PlayAlertSound', [s[0], el.value]) : undefined; }
  if ('quiet' in d) return look('DisableDropSound', el.checked ? ['True'] : null);
  if ('beam' in d) { const b = LF.look(T.r).beam; return look('PlayEffect', el.value ? (b && b[1] === 'Temp' ? [el.value, 'Temp'] : [el.value]) : null); }
  if ('temp' in d) { const b = LF.look(T.r).beam; return b ? look('PlayEffect', el.checked ? [b[0], 'Temp'] : [b[0]]) : undefined; }
  if ('isize' in d || 'icol' in d || 'ishape' in d) {
    const size = q('[data-isize]').value;
    return look('MinimapIcon', size === '' ? null : [size, q('[data-icol]').value, q('[data-ishape]').value]);
  }
  if (!T.cond) return;
  if ('where' in d) { T.m.where = el.value; return changed(); }
  if (d.nop) {
    if (!el.value) return cond(d.nop, null);
    const cur = LF.line(T.r, d.nop);
    return cond(d.nop, [el.value === '=' ? '' : el.value, whole(q(`[data-nval="${d.nop}"]`).value || (cur ? cur.vals[0] : 1))]);
  }
  if (d.nval) { const op = q(`[data-nop="${d.nval}"]`).value; if (op && el.value !== '') cond(d.nval, [op === '=' ? '' : op, whole(el.value)]); return; }
  if (d.bool) return cond(d.bool, el.value ? ['', el.value] : null);
  if (d.rar) {
    const box = [...$('edit').querySelectorAll('[data-rar]')], on = box.filter((x) => x.checked).map((x) => x.dataset.rar);
    if (!on.length) return changed();            // (no rarity at all would be every rarity: the last tick stays)
    // every box ticked is "any rarity" only where Unique is one of them, or the rule had no rarity to begin with: a rule that hides
    // normal, magic and rare rings hid the unique ones too (26 Dec 2026)
    const had = T.kind === 'custom' ? (T.adder.lines || []).some((x) => /^\s*Rarity\b/.test(x)) : !!LF.line(T.base, 'Rarity');
    const any = on.length === box.length && (on.includes('Unique') || !had);
    return cond('Rarity', any ? null : ['', ...on]);
  }
  if (d.cls) {
    const on = [...$('edit').querySelectorAll('[data-cls]')].filter((x) => x.checked).map((x) => x.dataset.cls);
    return cond('Class', ['==', ...on]);
  }
  if (d.base) {
    const on = [...$('edit').querySelectorAll('[data-base]')].filter((x) => x.checked).map((x) => x.dataset.base);
    return cond('BaseType', ['==', ...on]);
  }
  if ('itype' in d) {
    const v = el.value, set = (kw, has) => T.cond(kw, v === '' ? null : has ? ['>', 0] : ['', 0]);
    set('BaseArmour', v.includes('A')); set('BaseEvasion', v.includes('E')); set('BaseEnergyShield', v.includes('S'));
    return changed();
  }
  if (d.raw) {
    const p = LF.parseLine(`${d.raw} ${el.value}`);
    // (typed by hand: one the game would not take, "=>1" or a number alone, made it refuse the whole filter)
    if (el.value.trim() && !LF.takes(d.raw, p.op, p.vals)) { alert('That is not how the game writes it, so it was not taken. Like this: >=1 "Hellion\'s" "of the Sniper"'); return changed(); }
    return cond(d.raw, el.value.trim() ? [p.op, ...p.vals] : null);
  }
}
function onEditClick(e) {
  const b = e.target.closest('button'), T = current();
  if (!b || !T) return;
  if (b.id === 'undoThis') { T.undo(); return changed(); }
  if (b.dataset.eact) { T.act(b.dataset.eact); return changed(); }
  if ('nocustom' in b.dataset) { T.look('CustomAlertSound', null); return changed(); }
  if (b.dataset.x) return moveItem(b.dataset.x, T, T.kind === 'custom' ? null : 'hide');
  if (b.dataset.unhide) { T.unhide(b.dataset.unhide); return changed(); }
  if ('play' in b.dataset) { const s = LF.look(T.r).sound; if (s) play(s[0], s[1]); return; }
  if (b.id === 'sortPrice') {
    const plan = sortPlan(T);
    if (!plan.length || !confirm(`Move ${plan.length} item${plan.length > 1 ? 's' : ''} to the tier nearest their price?\n\n` + plan.slice(0, 15).map((m) => `${m.name} (${money(m.price)}): ${m.from.title} -> ${m.to.title}`).join('\n') + (plan.length > 15 ? '\n...' : ''))) return;
    for (const m of plan) { m.from.takeOut(m.name, false); m.to.put(m.name); }
    return changed();
  }
  if (b.id === 'addBtn') { const v = $('addItem').value.trim(); const name = v && typedItem(v); if (name) { addItem(T, name); changed(); } }
}
// an item typed into a tier: a tier of the same list above it that takes every one of them would keep it (it stood in both lists, and
// went on looking as before), so it leaves that one. (Tiers by stack size or level each hold it, and keep it.)
function addItem(T, name) {
  const at = (x) => S.base.rules.findIndex((r) => keys(x.t).includes(r.key));
  if (T.kind === 'tier') for (const x of siblings(T)) {
    if (x.kind !== 'tier' || !x.list().includes(name) || x.r.off || at(x) > at(T)) continue;
    if (x.r.lines.every((l) => LF.ACTIONS.includes(l.kw) || l.kw === 'Class' || l.kw === statOf(x.t))) x.takeOut(name, false);
  }
  T.put(name);
}
function itemMenu(e, name) {
  const T = current(), pop = $('menuPop');
  const sib = siblings(T);
  pop.innerHTML = `<div class="h">${esc(name)}</div>` + sib.map((x, i) => `<div data-to="${i}">Move to: ${esc(x.title)}</div>`).join('')
    + (T.kind === 'custom' ? '' : '<div data-to="hide">Hide it</div>') + '<div data-to="out">Take it out of this tier (other rules below decide)</div>';
  pop.style.display = 'block';
  pop.style.left = Math.min(e.clientX, innerWidth - 260) + 'px';
  pop.style.top = Math.max(8, Math.min(e.clientY, innerHeight - pop.offsetHeight - 10)) + 'px';
  pop.onclick = (ev) => {
    const d = ev.target.dataset.to;
    if (d === undefined) return;
    pop.style.display = 'none';
    moveItem(name, T, d === 'hide' ? 'hide' : d === 'out' ? null : sib[+d]);
  };
}
document.addEventListener('click', (e) => { if (!e.target.closest('#menuPop') && !e.target.closest('.chip')) $('menuPop').style.display = 'none'; });
// a target from a row's data-id
function targetOf(id) {
  if (id[0] === 't') { const x = TIERS.get(+id.slice(1)); return x ? tierTarget(x.tier) : null; }
  if (id[0] === 'c') { const m = S.changes.custom.find((y) => y.uid === id.slice(1)); return m ? customTarget(m) : null; }
  if (id[0] === 'g') return groupTarget(id.slice(1));
  return null;
}
const selFor = (T) => (T.kind === 'tier' ? { tier: T.t } : T.kind === 'custom' ? { custom: T.m.uid } : { group: T.g });

// ---- loading and saving ---------------------------------------------------------------------------------------------
// (Save and Download wait for it: pressed right after another strictness was picked, they wrote the one before under the new name)
let baseAsk = 0, baseReady = Promise.resolve();
const loadBase = () => (baseReady = readBase());
async function readBase() {
  const ask = ++baseAsk;                    // strictness or look changed again meanwhile: only the last one asked for is shown
  $('body').innerHTML = '<div class="desc">Loading the filter...</div>';
  const r = await fetch(`data/lootfilter/filters/${S.style}/${S.strict}.filter`, { cache: 'no-store' });
  const text = await r.text();
  if (ask !== baseAsk) return baseReady;
  S.base = LF.parse(text); SIM.filterFor = '';
  S.ways = LF.waypoints(S.base);
  for (const m of S.changes.custom) {                      // (rules made before 26 Dec 2026)
    const a = ADDERS.get(m.adder);
    if (a && !m.where && !m.before) m.before = firstBeside(a);
    if (a && picksClass(a.node)) m.needsClass = true;
  }
  drawBody(); drawEdit(); drawNav();
}
const styleName = () => S.info.styles.find((s) => s.key === S.style).name;
function defaultName() { return `NeverSink ${S.info.strictness[S.strict].name}${S.style !== 'normal' ? ' ' + styleName() : ''} (mine)`; }
function finished() {
  const tierStat = {};
  for (const { tier } of TIERS.values()) if (tier.tierlist && tier.tierlist.stat !== 'BaseType') for (const k of keys(tier)) tierStat[k] = tier.tierlist.stat;
  return MF.finish(S.base, { stamp: stampLine(S.info, S.strict, S.style, nChanges()), tierStat });
}
function fileName() { return (S.name || defaultName()).replace(/\.filter\s*$/i, '').replace(/[<>:"/\\|?*]+/g, ' ').trim() || 'My filter'; }
function unplacedNote(rep) {
  const gone = rep.gone || [];
  return (rep.unplaced.length ? ` <span class="bad">${rep.unplaced.length} of your rules had nowhere to go in this strictness and were left out.</span>` : '')
    + (gone.length ? ` <span class="bad">Left out, as the game's item list no longer has ${gone.length > 1 ? 'them' : 'it'}: ${esc(gone.join(', '))}.</span>` : '');
}
async function saveGame() {
  const msg = $('saveMsg');
  msg.textContent = 'Saving...';
  try {
    await baseReady;
    const { text, report } = finished();
    const send = (over) => fetch(`lootfilter-save?name=${encodeURIComponent(fileName())}${over}`, { method: 'POST', body: text }).then((r) => r.json());
    let j = await send('');
    // a filter of the same name that was not made here is not written over unasked
    if (!j.ok && j.taken) {
      if (!confirm(`You already have a filter called "${j.taken}" that was not made on this page. Write over it?`)) { msg.textContent = 'Not saved. Give your filter another name, then save again.'; return; }
      j = await send('&over=1');
    }
    if (!j.ok) throw new Error(j.error);
    msg.innerHTML = `<span class="ok">Saved as ${esc(j.name)}.</span> In the game: Escape &gt; Options &gt; Game &gt; Item Filter, pick it from the list `
      + `(if the game is running and it is already picked, press the reload button beside the list).${unplacedNote(report)}<br><small>${esc(j.path)}</small>`;
  } catch (err) {
    msg.innerHTML = `<span class="bad">Could not save it: ${esc(err.message)}</span>. Use Download instead and put the file in Documents\\My Games\\Path of Exile 2.`;
  }
}
async function download() {
  try { await baseReady; } catch (err) { $('saveMsg').innerHTML = `<span class="bad">Could not make it: ${esc(err.message)}</span>`; return; }
  const { text, report } = finished();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = fileName() + '.filter';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  $('saveMsg').innerHTML = 'Put the downloaded file in <b>Documents\\My Games\\Path of Exile 2</b>, then pick it in the game: Escape &gt; Options &gt; Game &gt; Item Filter.' + unplacedNote(report);
}

async function main() {
  const [info, menu, items] = await Promise.all(['info', 'menu', 'items'].map((n) => fetch(`data/lootfilter/${n}.json`, { cache: 'no-store' }).then((r) => r.json())));
  Object.assign(S, { info, menu, items });
  fetch('data/lootfilter/ladder.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j) => { S.ladder = j; if (S.tab === 'popular') drawBody(); }).catch(() => {});
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (isObj(saved)) { takeSaved(saved); S.fromBuild = savedBuild(saved.fromBuild); }
  } catch { /* nothing saved */ }
  indexMenu();
  makeKinds();
  migrateSimple();
  $('strict').innerHTML = info.strictness.map((s, i) => `<option value="${i}">${esc(s.name)}</option>`).join('');
  $('style').innerHTML = info.styles.map((s) => `<option value="${s.key}">${esc(s.name)}</option>`).join('');
  $('strict').value = S.strict; $('style').value = S.style;
  const abouts = () => {
    $('strictAbout').textContent = info.strictness[S.strict].about;
    $('styleAbout').textContent = info.styles.find((s) => s.key === S.style).about;
    $('fname').placeholder = defaultName();
  };
  abouts();
  $('strict').addEventListener('abouts', abouts);          // a build's filter set strictness and look: their words too
  $('fname').value = S.name;
  $('credit').innerHTML = `NeverSink's filter ${esc(info.version)} for PoE2 and FilterBlade's public menus (both free to use, MIT licence: `
    + '<a href="https://github.com/NeverSinkDev/NeverSink-Filter-for-PoE2" target="_blank">filter</a>, <a href="https://github.com/NeverSinkDev/FilterBlade-Public-Assets" target="_blank">menus</a>). The page and its editor are our own.';
  const quickBoxes = () => document.querySelectorAll('[data-q]').forEach((x) => { x.checked = !!S.changes.quick[x.dataset.q]; });
  quickBoxes();
  counts();
  // changed in another window of the program: shown here too. Each window writes all of it, so one left on the old state put it back
  // over the new one with its next change (26 Dec 2026)
  addEventListener('storage', async (e) => {
    if (e.key !== KEY || !e.newValue) return;
    let j; try { j = JSON.parse(e.newValue); } catch { return; }
    if (!isObj(j)) return;
    clearTimeout(saveTimer);
    takeSaved(j); S.fromBuild = savedBuild(j.fromBuild); S.sel = null;
    $('strict').value = S.strict; $('style').value = S.style; $('fname').value = S.name; abouts(); quickBoxes();
    await loadBase(); drawBody(); drawEdit(); drawNav(); counts();
  });
  $('strict').onchange = () => { S.strict = +$('strict').value; abouts(); store(); loadBase(); };
  $('style').onchange = () => { S.style = $('style').value; abouts(); store(); loadBase(); };
  $('fname').oninput = () => { S.name = $('fname').value.trim(); store(); };
  $('nav').onclick = (e) => { const s = e.target.closest('.sec'); if (!s) return; S.sec = +s.dataset.i; S.tab = 'custom'; S.q = ''; $('find').value = ''; drawBody(); drawNav(); $('main').scrollTop = 0; };
  $('find').oninput = () => { S.q = $('find').value.trim(); S.tab = 'custom'; drawBody(); drawNav(); };
  $('tabs').onclick = (e) => { const t = e.target.dataset.t; if (t) { S.tab = t; S.sel = null; drawBody(); drawEdit(); drawNav(); } };
  // Popular filters: "Use <strictness> here" picks that strictness, as the Strictness list on the left does
  $('body').addEventListener('click', (e) => {
    const lv = e.target.closest('[data-uselevel]');
    if (!lv) return;
    $('strict').value = lv.dataset.uselevel; $('strict').onchange();
    S.tab = 'mine'; drawBody(); drawEdit(); drawNav();
  });
  document.querySelectorAll('[data-q]').forEach((x) => { x.onchange = () => { if (x.checked) S.changes.quick[x.dataset.q] = true; else delete S.changes.quick[x.dataset.q]; changed(); }; });
  $('body').onclick = (e) => {
    if (S.tab === 'sim' && simClick(e)) return;
    if (S.tab === 'mine' && mineClick(e)) return;
    const b = e.target.closest('[data-undo],[data-undog],[data-go],[data-delc],[data-add],[data-undokind],[data-undowant]');
    if (b) {
      if (b.dataset.undokind) delete simple().kinds[b.dataset.undokind];
      else if (b.dataset.undowant) simple().wanted.splice(+b.dataset.undowant, 1);
      else if (b.dataset.undo) { const t = KEYTIER.get(b.dataset.undo); for (const k of t ? keys(t) : [b.dataset.undo]) delete S.changes.rules[k]; }
      else if (b.dataset.undog) delete S.changes.groups[b.dataset.undog];
      else if (b.dataset.delc) S.changes.custom = S.changes.custom.filter((m) => m.uid !== b.dataset.delc);
      else if (b.dataset.add) return newRule(b.dataset.add);
      else if (b.dataset.go) {
        const T = targetOf(b.dataset.go);
        if (T) { const top = T.kind === 'tier' ? TIERS.get(T.t.id).top : ADDERS.get(T.m.adder).top; S.tab = 'custom'; S.sec = top; S.sel = selFor(T); S.q = ''; $('find').value = ''; }
      }
      return changed();
    }
    const rowEl = e.target.closest('.tier[data-id]');
    if (!rowEl) return;
    const T = targetOf(rowEl.dataset.id);
    if (!T) return;
    const act = e.target.closest('[data-act]');
    if (act && T.act) { T.act(act.dataset.act); return changed(); }
    S.sel = selFor(T);
    drawBody(); drawEdit();
  };
  // dragging an item from the editor onto a tier in the middle moves it there
  let dragged = null;
  $('edit').addEventListener('dragstart', (e) => { const c = e.target.closest('.chip'); if (c) { dragged = c.dataset.item; c.classList.add('dragging'); e.dataTransfer.setData('text/plain', dragged); } });
  $('edit').addEventListener('dragend', () => { dragged = null; document.querySelectorAll('.dropok').forEach((x) => x.classList.remove('dropok')); });
  $('body').addEventListener('dragover', (e) => {
    const rowEl = e.target.closest('.tier[data-id]'), T = current();
    if (!dragged || !rowEl || !T) return;
    const to = targetOf(rowEl.dataset.id);
    if (!to || to.id === T.id || !to.tierlist || to.kind === 'group') return;
    e.preventDefault();
    document.querySelectorAll('.dropok').forEach((x) => x.classList.remove('dropok'));
    rowEl.classList.add('dropok');
  });
  $('body').addEventListener('drop', (e) => {
    const rowEl = e.target.closest('.tier[data-id]'), T = current();
    if (!dragged || !rowEl || !T) return;
    e.preventDefault();
    const to = targetOf(rowEl.dataset.id);
    if (to && to.id !== T.id && to.tierlist) moveItem(dragged, T, to);
    dragged = null;
  });
  $('edit').addEventListener('input', (e) => { if ('size' in e.target.dataset) onEdit(e); });
  $('edit').addEventListener('change', onEdit);
  $('body').addEventListener('change', (e) => { if (S.tab === 'mine') mineChange(e); });
  $('edit').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (chip && !e.target.closest('button')) { itemMenu(e, chip.dataset.item); return; }
    onEditClick(e);
  });
  $('edit').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'addItem') $('addBtn').click(); });
  $('download').onclick = download;
  $('saveGame').onclick = saveGame;
  $('resetAll').onclick = () => {
    if (!confirm('Undo every change you made to the filter, your own rules included?')) return;
    // (the build's name goes with its filter: NeverSink's plain one was saved over it under that name)
    if (S.fromBuild && S.name === S.fromBuild.file) { S.name = ''; $('fname').value = ''; $('strict').dispatchEvent(new Event('abouts')); }
    S.changes = fresh(); S.sel = null; S.fromBuild = null;
    quickBoxes();
    changed();
  };
  $('saveSettings').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ kind: 'poe2-lootfilter', strict: S.strict, style: S.style, name: S.name, changes: S.changes }, null, 1)], { type: 'application/json' }));
    a.download = `${fileName()} - my changes.json`;
    a.click();
  };
  $('loadSettings').onclick = () => $('settingsFile').click();
  $('settingsFile').onchange = async () => {
    const f = $('settingsFile').files[0];
    if (!f) return;
    try {
      let j = null; try { j = JSON.parse(await f.text()); } catch { /* said below */ }
      if (!j || j.kind !== 'poe2-lootfilter') throw new Error('it is not a file of loot filter changes. Pick one made with "Save my changes".');
      takeSaved(j); S.sel = null; S.fromBuild = null; migrateSimple();
      $('strict').value = S.strict; $('style').value = S.style; $('fname').value = S.name; abouts();
      quickBoxes();
      store(); await loadBase(); counts();
    } catch (err) { alert(`Could not open it: ${err.message}`); }
    $('settingsFile').value = '';
  };
  // drop sounds and prices
  fetch('data/filter_sounds.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).then((j) => { SND = j; }).catch(() => {});
  const showPrices = () => {
    $('priceInfo').innerHTML = PRICES ? `${(Object.keys(PRICES.items).length + Object.keys(PRICES.uniques || {}).length).toLocaleString('en')} prices from ${esc(String(PRICES.source || 'poe.ninja').replace(`, ${PRICES.league})`, ')'))}, ${esc(PRICES.league)}, ${esc(day(PRICES.at))}${PRICES.uniquesMade && new Date(PRICES.made) - new Date(PRICES.uniquesMade) > 36e5 ? `, uniques ${esc(day(PRICES.uniquesMade))}` : ''} `
      + `(1 div = ${esc(Math.round(PRICES.exPerDivine))} ex), shown on items in tier lists for reference.` : 'No prices loaded.';
    // prices from a league GGG has since ended: say so (Refresh prices takes today's busiest league)
    if (PRICES) fetch('price-leagues', { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      if (j.ok && !j.leagues.some((l) => l.name === PRICES.league)) $('priceInfo').innerHTML += ` <span class="bad">${esc(PRICES.league)} has ended: press Refresh prices for ${esc(j.default)}.</span>`;
    }).catch(() => {});
  };
  const loadPrices = () => fetch('data/lootfilter/prices.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j) => { PRICES = j; showPrices(); drawEdit(); }).catch(() => {});
  loadPrices();
  $('refreshPrices').onclick = async (e) => {
    const b = e.currentTarget; b.disabled = true;            // (pressed again meanwhile it asked the price sites all over)
    $('priceInfo').textContent = 'Asking GGG\'s currency exchange and poe.ninja for uniques (about half a minute)...';
    try {
      const j = await (await fetch('lootfilter-prices', { method: 'POST' })).json();
      if (!j.ok) throw new Error(j.error);
      await loadPrices();
    } catch (err) { showPrices(); $('priceInfo').innerHTML += ` <span class="bad">Could not refresh: ${esc(err.message)}</span>`; }
    b.disabled = false;
  };
  document.addEventListener('click', (e) => {
    const s = e.target.closest('[data-snd]');
    if (s) { e.stopPropagation(); play(s.dataset.snd, s.dataset.vol); }
  }, true);
  // Save into the game needs one of our page servers; on a plain web host only Download is offered
  fetch('lootfilter-folder', { cache: 'no-store' }).then((r) => r.json()).then((j) => {
    $('saveMsg').innerHTML = `Saves into <small>${esc(j.folder)}</small>${j.exists ? '' : ' (the game makes this folder the first time it runs)'}`;
  }).catch(() => { $('saveGame').hidden = true; });
  loadArt().then(() => { drawBody(); drawEdit(); });
  // the app's builds, for "Start from a build" (and any the player imports: they are in the same list)
  fetch('builds/index.json', { cache: 'no-store' }).then((r) => r.json()).then((j) => { BUILDS.list = j; if (S.tab === 'mine') drawBody(); }).catch(() => {});
  await loadBase();
  // opened from a build on the tree page: filter.html?build=<slug>&stage=<levelling|early|late>[&strict=<0-6>]
  const q = new URLSearchParams(location.search);
  if (q.get('build')) {
    history.replaceState(null, '', 'filter.html');          // so reloading the page does not make it again
    const st = q.get('strict');
    await loadBuildFilter(q.get('build'), q.get('stage') || 'early', true, /^[0-6]$/.test(st || '') ? +st : null);
  }
}
main();

// The loot filter engine for the Loot Filter page (filter.html): reads one of NeverSink's .filter files into rules,
// applies the player's changes, and writes the finished .filter back out. Our own code; the filters are NeverSink's
// (MIT). No page code here: filter_page.js draws it.
//
// A rule (one Show/Hide block) is { act: 'Show'|'Hide'|'Minimal', off: bool (the file has it commented out), key:
// 'type;tier' (NeverSink's $type/$tier tags), group: '!style group' or '', head: the text after '#' on its first line,
// lines: [{ kw, op, vals: [...], q: [bool per val: was it quoted], raw }], raw: its original text }.
// Changes (saved by the page) are { rules: { key: change }, groups: { '!group': { set } }, quick: {...}, hide: {...} }
// where a change is { act: 'Show'|'Hide'|'Off', set: { Action: [values] | null }, cond: { Keyword: [op, ...values] | null },
// add: [names], drop: [names] } (add/drop edit the rule's tier list, BaseType unless the menu says otherwise).

export const ACTIONS = ['SetFontSize', 'SetTextColor', 'SetBorderColor', 'SetBackgroundColor', 'PlayAlertSound', 'PlayAlertSoundPositional',
  'CustomAlertSound', 'CustomAlertSoundOptional', 'DisableDropSound', 'EnableDropSound', 'DisableDropSoundIfAlertSound',
  'EnableDropSoundIfAlertSound', 'PlayEffect', 'MinimapIcon', 'Continue'];
const OPS = ['==', '!=', '<=', '>=', '<', '>', '=', '!'];

function tokens(s) {
  const out = [], q = [];
  const re = /"([^"]*)"|(\S+)/g;
  let m;
  while ((m = re.exec(s))) {
    if (m[1] !== undefined) { out.push(m[1]); q.push(true); } else { out.push(m[2]); q.push(false); }
  }
  return [out, q];
}

export function parseLine(raw) {
  let body = raw.replace(/^\s*/, '');
  let note = '';
  const hash = body.search(/\s#/);                         // a trailing note (item names never hold " #")
  if (hash >= 0) { note = body.slice(hash).trim(); body = body.slice(0, hash); }
  const [t, q] = tokens(body.trim());
  const kw = t.shift(); q.shift();
  let op = '';
  if (t.length && OPS.includes(t[0])) { op = t.shift(); q.shift(); } else if (t.length && /^(==|!=|<=|>=|<|>|=)\d/.test(t[0])) {
    const m = t[0].match(/^(==|!=|<=|>=|<|>|=)(.*)$/); op = m[1]; t[0] = m[2];      // ">=1" written together
  }
  return { kw, op, vals: t, q, note, raw };
}

export function parse(text) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const parts = [];                     // { text } between rules, or { rule }
  let buf = [];
  const flush = () => { if (buf.length) { parts.push({ text: buf.join('\n') }); buf = []; } };
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(#)?(Show|Hide|Minimal)\b(.*)$/);
    if (!m) { buf.push(lines[i]); continue; }
    flush();
    const off = !!m[1], head = m[3].replace(/^\s*#?\s*/, '');
    const r = { act: m[2], off, head, lines: [], key: '', group: '', rawLines: [lines[i]] };
    const ty = head.match(/\$type->(\S+)/), ti = head.match(/\$tier->(\S+)/), g = head.match(/(?:^|\s)(![\w]+)/);
    if (ty && ti) r.key = `${ty[1]};${ti[1]}`;
    if (g) r.group = g[1];
    while (i + 1 < lines.length && (off ? /^#\s+\S/.test(lines[i + 1]) : /^\s+\S/.test(lines[i + 1]))) {
      i++;
      r.rawLines.push(lines[i]);
      const content = off ? lines[i].slice(1) : lines[i];
      if (content.trim().startsWith('#')) continue;        // a note inside the rule
      r.lines.push(parseLine(content));
    }
    parts.push({ rule: r });
  }
  flush();
  const rules = parts.filter((p) => p.rule).map((p) => p.rule);
  const byKey = new Map(rules.filter((r) => r.key).map((r) => [r.key, r]));
  return { parts, rules, byKey };
}

// a rule's value for a keyword (the first line with it), or null. "AreaLevel#2" is its second line of AreaLevel (from .. to)
const place = (r, kw) => {
  const [k, nth] = kw.split('#');
  let n = +nth || 1;
  return r.lines.findIndex((l) => l.kw === k && --n === 0);
};
export const line = (r, kw) => r.lines[place(r, kw)] || null;

function quoteVals(kw, vals) {
  vals = vals.map((v) => String(v).replace(/["\r\n]/g, ''));             // a quote typed inside a name would break the line in two
  if (['BaseType', 'Class', 'HasExplicitMod', 'CustomAlertSound', 'CustomAlertSoundOptional', 'ArchnemesisMod', 'HasEnchantment'].includes(kw))
    return vals.map((v, i) => (kw === 'HasExplicitMod' && i === 0 && /^\d/.test(v)) || (kw.startsWith('CustomAlertSound') && i > 0) ? v : `"${v}"`);
  return vals;
}
export function writeLine(l) {
  const vals = quoteVals(l.kw, l.vals);
  // NeverSink writes the count of HasExplicitMod against its operator (">=1"): kept the same
  if (l.kw === 'HasExplicitMod' && l.op && vals.length && /^\d/.test(vals[0])) return '\t' + [l.kw, l.op + vals[0], ...vals.slice(1)].join(' ');
  return '\t' + [l.kw, l.op, ...vals].filter((x) => x !== '' && x !== undefined).join(' ');
}

function setLine(r, kw, op, vals) {
  const i = place(r, kw);
  if (kw.includes('#')) { if (i < 0) return; kw = r.lines[i].kw; }        // (a second limit this strictness does not have: nothing to change)
  // (a line taken out is a change too: "No drop sounds" and a look group's sound, icon or beam switched off wrote the rule as it
  // came, 26 Dec 2026)
  if (vals === null) { if (i >= 0) { r.lines.splice(i, 1); r.edited = true; } return; }
  const l = { kw, op: op || '', vals: vals.filter((v) => v != null && v !== 'undefined').map(String), q: [] };   // (a sound saved with no volume, before 24 Dec 2026)
  if (i >= 0) r.lines[i] = l;
  else {
    // conditions before the actions, actions in the usual order
    const isAct = ACTIONS.includes(kw);
    let at = isAct ? r.lines.findIndex((x) => x.kw === 'Continue') : r.lines.findIndex((x) => ACTIONS.includes(x.kw));
    if (at < 0) at = r.lines.length;
    r.lines.splice(at, 0, l);
  }
  r.edited = true;
}

// a change's conditions (the second of two limits first: with the first taken out it would be the first)
const setConds = (r, cond) => { for (const [k, v] of Object.entries(cond || {}).sort(([a], [b]) => b.includes('#') - a.includes('#'))) setLine(r, k, v ? v[0] : '', v ? v.slice(1) : null); };

// a line the game takes: its word known, and each value of the kind and in the range the word has. A filter with one line it does
// not take is refused whole, so a kept change like that (a damaged or an older file) is left out (27 Dec 2026)
const COLOUR = /^(Red|Green|Blue|Brown|White|Yellow|Cyan|Grey|Orange|Pink|Purple)$/;
const NUMBERS = ['ItemLevel', 'AreaLevel', 'DropLevel', 'Quality', 'StackSize', 'Sockets', 'LinkedSockets', 'Width', 'Height', 'GemLevel', 'WaystoneTier', 'MapTier', 'UnidentifiedItemTier',
  'BaseArmour', 'BaseEvasion', 'BaseEnergyShield', 'BaseDefencePercentile'];
const YESNO = ['Corrupted', 'TwiceCorrupted', 'Identified', 'Mirrored', 'AnyEnchantment', 'AlwaysShow', 'IsVaalUnique', 'HasVaalUniqueMod', 'FracturedItem', 'SynthesisedItem'];
export function takes(kw, op, vals) {
  if (!Array.isArray(vals) || !vals.every((v) => typeof v === 'string' || typeof v === 'number') || typeof kw !== 'string') return false;
  const v = vals.map(String), n = v.length, within = (x, a, b) => /^\d+$/.test(x) && +x >= a && +x <= b;
  kw = kw.split('#')[0];
  if (ACTIONS.includes(kw)) {
    if (op) return false;
    if (kw === 'SetFontSize') return n === 1 && within(v[0], 1, 45);
    if (/Color$/.test(kw)) return (n === 3 || n === 4) && v.every((x) => within(x, 0, 255));
    if (kw.startsWith('PlayAlertSound')) return (n === 1 || (n === 2 && (within(v[1], 0, 300) || v[1] === 'undefined'))) && /^([1-9]|1[0-6]|Sh[A-Z][a-z]+)$/.test(v[0]);      // ("undefined": setLine leaves it out)
    if (kw.startsWith('CustomAlertSound')) return n >= 1 && !!v[0];
    if (kw === 'MinimapIcon') return n === 3 && within(v[0], 0, 2) && COLOUR.test(v[1]) && /^(Circle|Diamond|Hexagon|Square|Star|Triangle|Cross|Moon|Raindrop|Kite|Pentagon|UpsideDownHouse)$/.test(v[2]);
    if (kw === 'PlayEffect') return COLOUR.test(v[0]) && (n === 1 || (n === 2 && v[1] === 'Temp'));
    return n === 0 || (n === 1 && /^(True|False)$/.test(v[0]));
  }
  if (op && !OPS.includes(op) && !(kw === 'HasExplicitMod' && /^(==|!=|<=|>=|<|>|=)\d+$/.test(op))) return false;
  if (kw === 'BaseType' || kw === 'Class') return v.every((x) => x.trim() !== '');                    // (none at all: the rule is left out)
  if (kw === 'Rarity') return n > 0 && v.every((x) => x in RARITY);
  if (NUMBERS.includes(kw)) return n === 1 && within(v[0], 0, 1e9);
  if (YESNO.includes(kw)) return n === 1 && /^(true|false)$/i.test(v[0]);
  return kw === 'HasExplicitMod' && !v.some((x) => /^\s*[=<>!]/.test(x)) && v.some((x, i) => x.trim() !== '' && !(i === 0 && /^\d+$/.test(x)));
}

// a rule whose last item type or name was unticked, or with no condition left: in the filter it would catch every drop
// there is (24 Dec 2026: a Hide rule like that hid them all), so it is left out
export const catchesNothing = (r) => r.lines.some((l) => (l.kw === 'Class' || l.kw === 'BaseType') && !l.vals.length) || !r.lines.some((l) => !ACTIONS.includes(l.kw));

function clone(r) {
  return { ...r, lines: r.lines.map((l) => ({ ...l, vals: [...l.vals] })) };
}

// the filter with the changes made: returns the finished .filter text and a short report
export function build(base, changes, opts = {}) {
  const ch = changes || {}, rules = ch.rules || {}, groups = ch.groups || {}, quick = ch.quick || {}, tl = ch.tierStat || {};
  const out = [];
  const report = { edited: 0, hidden: 0, off: 0, mine: 0, unplaced: [] };
  const stamp = opts.stamp || '';
  // the player's own rules: at a Waypoint (NeverSink's "# !! Waypoint <id>" lines) or just above a rule
  const atWay = new Map(), before = new Map();
  for (const m of ch.custom || []) {
    const map = m.before ? before : atWay, k = m.before || m.where;
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(m);
  }
  const placed = new Set();
  // the quick changes, on every rule: the player's own and a build's highlights too (they kept their sounds, icons and beams)
  const quickly = (r) => {
    if (quick.noSounds) for (const k of ['PlayAlertSound', 'PlayAlertSoundPositional', 'CustomAlertSound', 'CustomAlertSoundOptional']) setLine(r, k, '', null);
    if (quick.noIcons) setLine(r, 'MinimapIcon', '', null);
    if (quick.noBeams) setLine(r, 'PlayEffect', '', null);
    if (quick.bigIcons) { const l = line(r, 'MinimapIcon'); if (l) { l.vals[0] = '0'; r.edited = true; } }
    if (quick.positional) {
      const l = line(r, 'PlayAlertSound');
      if (l) { l.kw = 'PlayAlertSoundPositional'; r.edited = true; }
    }
  };
  const mine = (m) => { placed.add(m.uid); report.mine++; const r = customRule(m); if (catchesNothing(r)) r.off = true; quickly(r); return writeRule(r); };
  for (const p of base.parts) {
    if (!p.rule) {
      if (!atWay.size) { out.push(p.text); continue; }
      const lines = p.text.split('\n'), keep = [];
      for (const l of lines) {
        keep.push(l);
        const w = l.match(/^# !! Waypoint (\S+?)\s*:/); // (one of them has no space before its colon)
        if (w && atWay.has(w[1])) for (const m of atWay.get(w[1])) if (!placed.has(m.uid)) keep.push(mine(m), '');
      }
      out.push(keep.join('\n'));
      continue;
    }
    if (p.rule.key && before.has(p.rule.key)) for (const m of before.get(p.rule.key)) if (!placed.has(m.uid)) out.push(mine(m), '');
    const r = clone(p.rule);
    const g = groups[r.group];
    if (g && g.set) for (const [k, v] of Object.entries(g.set)) setLine(r, k, '', v);
    const c = r.key && rules[r.key];
    const extra = [];
    if (c) {
      if (c.act === 'Off') r.off = true;
      else if (c.act) { r.off = false; r.act = c.act; r.edited = true; }
      for (const [k, v] of Object.entries(c.set || {})) setLine(r, k, '', v);
      setConds(r, c.cond);
      const stat = tl[r.key] || 'BaseType';
      if ((c.add && c.add.length) || (c.drop && c.drop.length) || (c.hide && c.hide.length)) {
        const l = line(r, stat);
        let vals = l ? [...l.vals] : [];
        const drop = new Set([...(c.drop || []), ...(c.hide || [])]);     // a hidden item leaves the tier too
        vals = vals.filter((v) => !drop.has(v));
        for (const a of c.add || []) if (!vals.includes(a)) vals.push(a);
        if (vals.length) setLine(r, stat, l ? l.op || '==' : '==', vals);
        else { r.off = true; r.emptied = true; }
      }
      if (catchesNothing(r) && (p.rule.off || !catchesNothing(p.rule))) r.off = true;   // (NeverSink's empty "New items" tiers come switched off)
      if (c.hide && c.hide.length) {
        // items the player hid from this tier: their own Hide rule just above it, for what the tier catches and nothing more (it took
        // the item type, rarity and area level only: hiding a splinter from the tier of big stacks hid every stack, 27 Dec 2026)
        const h = { act: 'Hide', off: false, head: `$type->custom $tier->hidden_${r.key.replace(/[^\w]/g, '_')}`, lines: [] };
        for (const l of r.lines) if (!ACTIONS.includes(l.kw) && l.kw !== stat && l.vals.length) h.lines.push({ ...l, vals: [...l.vals] });
        h.lines.push({ kw: stat, op: '==', vals: [...c.hide] });
        h.lines.push({ kw: 'SetFontSize', op: '', vals: ['18'] });
        extra.push(h);
        report.hidden += c.hide.length;
      }
      report.edited++;
    }
    quickly(r);
    for (const h of extra) out.push(writeRule(h, true));
    if (r.off) report.off++;
    out.push(r.edited || r.off !== p.rule.off || c ? writeRule(r, true) : p.rule.rawLines.join('\n'));
  }
  for (const m of ch.custom || []) if (!placed.has(m.uid)) report.unplaced.push(m.uid);
  let text = out.join('\n');
  if (stamp) text = text.replace(/^(#={10,}\n)/, `$1${stamp}\n`);
  return { text, report };
}

// ---- which rule an item falls to (the drop simulator) -----------------------------------------------------------------
// An item: { BaseType, Class, Rarity, ItemLevel, AreaLevel, DropLevel, Quality, StackSize, Sockets, Width, Height,
// WaystoneTier, UnidentifiedItemTier, GemLevel, Corrupted, TwiceCorrupted, Identified, Mirrored, AnyEnchantment,
// IsVaalUnique, HasVaalUniqueMod, mods: [names], ... }. Missing numbers count as 0 and missing yes/no as no.
const RARITY = { Normal: 0, Magic: 1, Rare: 2, Unique: 3 };
function cmp(op, a, b) {
  switch (op) {
    case '>=': return a >= b; case '<=': return a <= b; case '>': return a > b; case '<': return a < b;
    case '!=': case '!': return a !== b;
    default: return a === b;               // '', '=', '=='
  }
}
function testLine(l, it) {
  const op = l.op || '';
  switch (l.kw) {
    case 'BaseType': case 'Class': {
      const v = String(it[l.kw] || '');
      const hit = l.vals.some((x) => (op === '==' ? v === x : v.includes(x)));
      return op === '!=' || op === '!' ? !hit : hit;
    }
    case 'Rarity': {
      const v = RARITY[it.Rarity || 'Normal'];
      if (!op || op === '==' || op === '=') return l.vals.some((x) => RARITY[x] === v);
      return cmp(op, v, RARITY[l.vals[0]]);
    }
    case 'HasExplicitMod': {
      let need = 1, names = l.vals;
      if (/^\d+$/.test(names[0] || '')) { need = +names[0]; names = names.slice(1); }
      const n = (it.mods || []).filter((m) => names.some((x) => m.includes(x))).length;
      return cmp(op || '>=', n, need);
    }
    case 'Corrupted': case 'TwiceCorrupted': case 'Identified': case 'Mirrored': case 'AnyEnchantment': case 'IsVaalUnique':
    case 'HasVaalUniqueMod': case 'FracturedItem': case 'SynthesisedItem': case 'AlwaysShow':
      return !!it[l.kw] === (String(l.vals[0]).toLowerCase() === 'true');
    default: {
      const n = Number(l.vals[0]);
      if (Number.isNaN(n)) return false;                     // a condition this simulator does not know: no match
      return cmp(op, Number(it[l.kw] || 0), n);
    }
  }
}
export const matches = (r, it) => r.lines.every((l) => ACTIONS.includes(l.kw) || testLine(l, it));
// the result for one item in a finished filter (parse(build(...).text)): the deciding rule, the look rules it passed
// through (Continue), and the look it ends with
export function decide(filter, it) {
  const passed = [];
  let look = {};
  for (const r of filter.rules) {
    if (r.off || !matches(r, it)) continue;
    for (const l of r.lines) if (ACTIONS.includes(l.kw) && l.kw !== 'Continue') look[l.kw] = l;
    if (line(r, 'Continue')) { passed.push(r); continue; }
    const final = { ...r, lines: Object.values(look) };
    return { rule: r, passed, show: r.act !== 'Hide', look: final };
  }
  return { rule: null, passed, show: true, look: { act: 'Show', lines: Object.values(look) } };   // no rule: the game shows it plainly
}

// a player's own rule (stored as { uid, adder, where | before, act, off, lines: [{ kw, op, vals }] }) as a rule
export function customRule(m) {
  return { act: m.act || 'Show', off: !!m.off, head: `$type->custom $tier->mine_${m.uid}`, key: `custom;mine_${m.uid}`, group: '',
    lines: (m.lines || []).map((l) => ({ kw: l.kw, op: l.op || '', vals: (l.vals || []).map(String), q: [] })) };
}
// change one line of a player's own rule (vals null = take it out)
export function customSet(m, kw, op, vals) {
  const r = customRule(m);
  setLine(r, kw, op, vals);
  m.lines = r.lines.map((l) => ({ kw: l.kw, op: l.op, vals: l.vals }));
}
// the Waypoints in a filter: [{ id, title }]
export function waypoints(base) {
  const out = [];
  for (const p of base.parts) if (p.text) for (const m of p.text.matchAll(/^# !! Waypoint (\S+)\s*:\s*"([^"]*)"/gm)) out.push({ id: m[1], title: m[2] });
  return out;
}

export function writeRule(r) {
  const head = `${r.act} # ${r.head}`.replace(/\s+$/, '');
  const body = r.lines.map(writeLine);
  const all = [head, ...body];
  return r.off ? all.map((x) => '#' + x).join('\n') : all.join('\n');
}

// the look of a rule after changes, for the page's preview (null values are "the game's default")
export function look(r) {
  const v = (kw) => { const l = line(r, kw); return l ? l.vals : null; };
  const rgba = (a) => (a ? `rgba(${a[0] | 0},${a[1] | 0},${a[2] | 0},${a.length > 3 ? (a[3] | 0) / 255 : 1})` : null);
  const icon = v('MinimapIcon');
  return {
    size: +(v('SetFontSize') || [32])[0], text: rgba(v('SetTextColor')), border: rgba(v('SetBorderColor')), bg: rgba(v('SetBackgroundColor')),
    sound: v('PlayAlertSound') || v('PlayAlertSoundPositional'), custom: v('CustomAlertSound'), beam: v('PlayEffect'),
    icon: icon ? { size: +icon[0], color: icon[1], shape: icon[2] } : null,
    quiet: !!v('DisableDropSound'),
  };
}

// apply only a rule's own change to a copy of it (for the editor's preview)
export function preview(base, change, group) {
  const r = clone(base);
  if (group && group.set) for (const [k, v] of Object.entries(group.set)) setLine(r, k, '', v);
  if (change) {
    if (change.act === 'Off') r.off = true; else if (change.act) { r.off = false; r.act = change.act; }
    for (const [k, v] of Object.entries(change.set || {})) setLine(r, k, '', v);
    setConds(r, change.cond);
  }
  return r;
}

// What an item's copied text says, whichever program wrote it: the game's Ctrl+C, its advanced Ctrl+Alt+C, or Path of
// Building's layout, which gear brought in from an account has (its lines "Implicits: N", {tags}, no dashed lines). Used by
// the item boxes (items.js) and Build Stats' compare and reforge (calc.js); tools/test_reforge_lines.mjs tests it.
export const isEng = (raw) => /^Implicits:\s*\d+/m.test(raw || '') && !/\n-{4,}\r?\n/.test(raw);

// a rolled range of the calculator's ("{range:0.5}(74-89)% increased") as the number it rolled; its rule and the twins: web/tree/engine/rolls.py
const FINE = /\bLeech|% to Critical Hit Chance/;         // (these two are kept to two decimals)
const SPAN = /([+-]?)\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)/g, ROLL = /\{range:([\d.,]+)\}/, OPPOSITE = { increased: 'reduced', reduced: 'increased', more: 'less', less: 'more' };
export function rolled(line, middle = false) {
  const t = ROLL.exec(line);
  if (!t && (!middle || line.startsWith('Grants Skill:') || line.search(SPAN) < 0)) return line;
  const rolls = t ? t[1].split(',').filter(Boolean).map(Number) : [0.5], places = (x) => (x.split('.')[1] || '').length;
  let n = 0;
  return line.replace(ROLL, '').replace(SPAN, (m, sign, lo, hi) => {
    const i = n++, r = rolls.length === 1 ? rolls[0] : i < rolls.length ? rolls[i] : 0.5, p = FINE.test(line) ? 100 : 10 ** Math.max(places(lo), places(hi)), x = (+lo + r * (+hi - +lo)) * p;
    const v = Math.sign(x) * Math.floor(Math.abs(x) + 0.5) / p * (sign === '-' ? -1 : 1);
    return v === 0 ? '0' : (sign === '+' && v > 0 ? '+' : '') + v;
  }).replace(/(?<!\d)-(\d+(?:\.\d+)?%) (increased|reduced|more|less)\b/g, (m, a, w) => `${a} ${OPPOSITE[w]}`);
}

// A copied item as pasted: the game's warning on one your character cannot use ("You cannot use this item. Its stats will be ignored",
// its own words) is no name and no modifier: taken out, wherever it stands, with a dashed line left alone after "Rarity:" (26 Dec 2026)
export const pasted = (raw) => String(raw || '').replace(/\r\n/g, '\n').trim().replace(/^You cannot use this item\. Its stats will be ignored *\n?/m, '').replace(/^(Rarity: .*\n)-{4,}\n/m, '$1').trim();

// the author's price note on a unique ("The Taming 8D", "Heart of the Well 1D") is not its name (as the guide reader, import/pob.js)
export const bareName = (name, rarity) => (/^unique$/i.test(rarity) ? name.replace(/\s+\d+(?:\.\d+)?\s*(?:d|divs?|divines?|c|chaos|ex|exalts?)$/i, '') : name);

// an item as the calculator writes it (the account import's gear: "Implicits: N", {tags} before mods, no dashed
// lines) -> the game's Ctrl+C layout, which rawHtml shows; only for showing, the engine still gets the original
const ENG_META = /^(Unique ID|Item Level|LevelReq|Level Requirement|Implicits|Quality|Sockets|Rune|Radius|Limited to|Selected Variant|Has Alt Variant\w*|Catalyst\w*|Prefix|Suffix|Talisman Tier|\w*BasePercentile|Armour|Evasion|Energy Shield|Ward|Spirit|Requires.*|League|Source|Variant|Crafted|Note):\s*/;
export function fromEng(raw) {
  const lines = raw.replace(/\r\n/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean);
  const r = lines.findIndex((l) => /^Rarity:/.test(l)); if (r < 0) return raw;
  const rarity = lines[r].split(':')[1].trim(), rare = /rare|unique/i.test(rarity);
  const head = [`Rarity: ${rarity.charAt(0) + rarity.slice(1).toLowerCase()}`, bareName(lines[r + 1] || '', rarity), ...lines.slice(r + 2, r + (rare ? 3 : 2))];
  // (its newest form numbers the choices: "Selected Variant Group: 2=5", its lines "{variant:5}{group:2}")
  const group = new Map(lines.map((l) => /^Selected Variant Group:\s*(\d+)=(\d+)/.exec(l)).filter(Boolean).map((m) => [+m[1], +m[2]]));
  const sel = lines.map((l) => /^Selected (?:Alt )?Variant(?: \w+)?:\s*(\d+)/.exec(l)).filter(Boolean).map((m) => +m[1]);      // (Morior Invictus holds several versions at once)
  const listed = lines.some((l) => /^Implicits:\s*\d+/.test(l));      // (what stands above that line is never a modifier: "League:", "Prefix: {range:1}IncreasedLife7")
  const meta = [], imp = [], mods = []; let left = -1, corrupt = false;
  for (const l of lines.slice(r + (rare ? 3 : 2))) {
    if (/^Corrupted$/.test(l)) { corrupt = true; continue; }
    if (/^Implicits:\s*\d+/.test(l)) { left = +l.split(':')[1]; continue; }
    if (left < 0 && (listed || ENG_META.test(l))) {
      const k = l.split(':')[0], v = l.slice(k.length + 1).trim();
      if (/^(Item Level|Quality|LevelReq)$/.test(k) && v && v !== '0') meta.push(k === 'LevelReq' ? `Requires: Level ${v}` : k === 'Quality' ? `Quality: +${v.replace(/^\+/, '')}%` : l);
      continue;
    }
    let m = l, tag = '', vars = null, gr = 0;
    for (let t; (t = m.match(/^\{([^}]*)\}/)); m = m.slice(t[0].length)) {
      if (/^variant:/.test(t[1])) vars = t[1].slice(8).split(',').map(Number);
      else if (/^group:/.test(t[1])) gr = +t[1].slice(6);
      else if (/^(rune|enchant|crafted|fractured|desecrated|implicit)$/.test(t[1])) tag = t[1];
    }
    const on = group.has(gr) ? [group.get(gr)] : sel, roll = /^(?:\{[^}]*\})*/.exec(l)[0].match(/\{range:[^}]*\}/);
    m = rolled((roll ? roll[0] : '') + m, true);
    if (vars && on.length && !vars.some((v) => on.includes(v))) continue;
    if (left > 0) { left--; imp.push(/^Grants Skill:/.test(m) ? m : `${m} (${tag === 'rune' || tag === 'enchant' ? tag : 'implicit'})`); }
    else if (left === 0 || left < 0) (tag === 'rune' || tag === 'enchant' ? imp : mods).push(tag && tag !== 'implicit' ? `${m} (${tag})` : m);
  }
  if (corrupt) mods.push('Corrupted');
  return [head, meta, imp, mods].filter((b) => b.length).map((b) => b.join('\n')).join('\n--------\n');
}

// The advanced copy (Ctrl+Alt+C) explains a line in brackets under it, on one line or more ("(Leeched Life is recovered over time)"): no
// modifier (the calculator skips the same lines, Item.lua "Reminder text"; 26 Dec 2026: they were listed as lines won and lost)
const noReminders = (lines) => { let open = false; return lines.map((l) => { if (!open && !/^\([A-Za-z]/.test(l)) return l; open = !/\)$/.test(l); return ''; }); };
// the item's state, not a modifier: where a desecrated one is not revealed yet, and a foil copy of a unique
const STATE = /^(Desecrated (Prefix|Suffix)|Foil Unique.*)$/i;

// an item's modifier lines from its copied text (the game's Ctrl+C or Ctrl+Alt+C, or the program's import): no name,
// base numbers, requirements, sockets, notes or a unique's story text; "56(51-62)%" read as "56%"
export function itemLines(raw) {
  if (!raw) return [];
  const pob = isEng(raw);
  if (pob) raw = fromEng(raw);              // (24 Dec 2026: an imported item's rune and crafted lines were left out, and its codes listed)
  const secs = raw.replace(/\r\n/g, '\n').split(/\n-{4,}\n/).map((s) => noReminders(s.split('\n').map((l) => l.trim())).filter((l) => l && !STATE.test(l))).filter((s) => s.length);
  const unique = /^Rarity:\s*unique/im.test(raw);
  // a unique's last section with no modifier header is its story text
  // (notes stand after it: a corrupted unique's story was listed as modifiers, 26 Dec 2026)
  let end = secs.length;
  while (end > 2 && secs[end - 1].every((l) => /^(Corrupted|Twice Corrupted|Note:|Mirrored|Fractured Item|Split|Sanctified|Unmodifiable|Used automatically when|Right click to|Can only hold|Refills? )/i.test(l))) end--;
  if (unique && !pob && end > 2 && !secs[end - 1].some((l) => /^\{/.test(l))) secs.splice(end - 1, 1);
  // (its numbers have a colon after them: "Armour also applies to Elemental Damage" is a modifier, 24 Dec 2026)
  const skip = /^((Item Class|Rarity|Item Level|Quality|Sockets|Rune|LevelReq|Level|Requires|Requirements|Implicits|Unique ID|Energy Shield|Armour|Evasion Rating|Evasion|Runic Ward|Ward|Physical Damage|Elemental Damage|Fire Damage|Cold Damage|Lightning Damage|Chaos Damage|Critical Hit Chance|Attacks per Second|Weapon Range|Reload Time|Block chance|Charm Slots|Spirit|Str|Dex|Int|Limit|Limited to|Radius|Note|Stack Size)( \([^)]*\))?:|(Requires|Lasts|Consumes|Currently has|Quality) [^a-z]*\d|(Corrupted|Mirrored|Unidentified|Sanctified|Unmodifiable|Fractured Item|Twice Corrupted|Split)$|Unidentified \(|Used automatically when|Right click to|Can only hold charges|Refill at )/i;
  const out = [];
  secs.forEach((sec, n) => {
    if (n === 0) {
      // the name and base: after "Rarity:", up to two lines with no number (the program's import has no separators,
      // so its modifiers follow in the same section)
      const r = sec.findIndex((l) => /^Rarity:/.test(l));
      let k = r + 1;
      while (k < sec.length && k <= r + 2 && !/\d|:/.test(sec[k])) k++;
      sec = sec.slice(r >= 0 ? k : 0);
    }
    for (let l of sec) {
      // ("{ Prefix Modifier ... }" is the game's header; "{crafted}" is a guide's mark on the line itself: gear copied from a guide lost its
      // crafted lines, 26 Dec 2026)
      l = l.replace(/^(\{[^}\s][^}]*\})+/, '');
      if (!l || /^\{/.test(l) || skip.test(l)) continue;
      out.push(l.replace(/\s+—\s+Unscalable Value$/, '').replace(/(\d+(?:\.\d+)?)\(-?\d+(?:\.\d+)?-{1,2}\d+(?:\.\d+)?\)/g, '$1'));
    }
  });
  return out;
}

// A rare item's own modifiers, as units that can be taken off ("Which line to reforge?", Build Stats): { idx: its lines in the
// text, text }. Three layouts: the game's plain copy (Ctrl+C), one line each; its advanced copy (Ctrl+Alt+C), a
// "{ Prefix Modifier ... }" header and the lines under it; and the calculator's, which gear brought in from an account
// has: no dashed lines, "LevelReq: 25" and the like, "Implicits: N" and those N lines, then the modifiers with tags such
// as "{crafted}" (24 Dec 2026: there "LevelReq: 25" was named as the line to reforge, and a staff with a rune had no lines).
// Implicit, rune and enchant lines, a skill the item grants, a fractured modifier (locked in place) and the item's notes
// (Corrupted ...) are not modifiers to reforge.
export function modUnits(raw) {
  const lines = noReminders(String(raw || '').replace(/\r\n/g, '\n').split('\n').map((l) => l.trim()));
  const imp = lines.findIndex((l) => /^Implicits:\s*\d+$/.test(l)), pob = imp >= 0 && !lines.some((l) => /^-{4,}$/.test(l));
  const note = (l) => STATE.test(l) || /^(Corrupted|Twice Corrupted|Mirrored|Fractured Item$|Split$|Unidentified|Sanctified|Unmodifiable|Note:|Grants Skill:|<ModRange|Used automatically when|Right click to)/i.test(l);
  const plain = (l) => l.replace(/\(-?\d+(\.\d+)?-{1,2}\d+(\.\d+)?\)/g, '');
  const units = [];
  if (pob) {
    for (let i = imp + 1 + parseInt(lines[imp].split(':')[1], 10); i < lines.length; i++) {
      const [, tags, text] = /^((?:\{[^}]*\})*)\s*(.*)$/.exec(lines[i]);
      if (text && !note(text) && !/\{(enchant|rune|implicit|fractured)\}/.test(tags)) units.push({ idx: [i], text: [rolled((/\{range:[^}]*\}/.exec(tags) || [''])[0] + text, true)] });
    }
    return units;
  }
  // (gear copied from a guide's step has no "Item Level:" line: its own lines start after its name and base, 26 Dec 2026)
  const rare = lines.findIndex((l) => /^Rarity:/.test(l)), level = lines.findIndex((l) => /^Item Level:/.test(l));
  const start = level >= 0 ? level : rare >= 0 && !/unique/i.test(lines[rare]) ? rare + 2 : -1;
  if (start < 0) return [];
  let cur = null;
  for (let i = start + 1; i < lines.length; i++) {
    const l = lines[i];
    if (!l) continue;                                   // (a bracketed explanation, or an empty line)
    if (/^-+$/.test(l)) { cur = null; continue; }
    if (level < 0 && /^[A-Za-z ]+: /.test(l)) continue;
    if (/^\{/.test(l)) { cur = { idx: [i], text: [], explicit: /prefix|suffix/i.test(l) && !/implicit|fractured/i.test(l) }; units.push(cur); continue; }
    if (/\((implicit|rune|enchant|augment|fractured)\)$/i.test(l) || note(l)) { cur = null; continue; }
    if (cur) { cur.idx.push(i); cur.text.push(plain(l)); continue; }
    units.push({ idx: [i], text: [l], explicit: true });
  }
  return units.filter((u) => u.explicit && u.text.length).map(({ idx, text }) => ({ idx, text }));
}

// ---- is a line good for its wearer? Compare's colours (24 Dec 2026: any line with "reduced", "less", "taken" or "cost" in it was
// taken for a bad one, so 15% -> 25% reduced Attribute Requirements, or more Damage taken Recouped as Life, showed in red) ----
// the amounts of a line: "+12", "-4", and both ends of "(10-15)"
export const lineNums = (l) => (String(l).match(/(?<![\d)])[+-]?\d+(\.\d+)?|(?<=\d-)\d+(\.\d+)?/g) || []).map(Number);
// a thing nobody wants more of: what is done to you, what is asked of you
const UNWANTED = /attribute requirements|charges (per use|used)|(ignite|chill|shock|freeze|bleeding|poison|curses?|debuffs?|ailments?|slow\w*|stun|corrupted blood)\b.* on you\b|\btaken\b|against you|movement speed penalty|\bcosts?\b(?! efficiency)|\breserve\b|reservation(?! efficiency)|life loss|revival timer|minimum of -|^enemies .*resistance|(strength|dexterity|intelligence) requirement|seconds to cooldown|^(you )?lose \d|^take \d|^(you )?cannot (use|block|evade|sprint|have|load|inflict|increase)\b|^charms cannot be used|^enemies in your presence gain \d+% of/i;
// words with "taken" or "cost" in them that are a gain all the same
const WANTED = /expire \d+% faster|cannot be inflicted on you|you inflict\b|^enemies .* (take|damage taken)\b|recouped|taken from (mana|your|damageable)|before (you|life)|taken as |reflected to|converted to|(that|which) cost|cost efficiency|(of (their|its|your)|in that skill's|per \d+) .*cost\b/i;
// true when a bigger amount is better
export function biggerIsBetter(l) {
  const t = String(l).replace(/^(\{[^}]*\})+/, ''), down = /\b(reduced|less|slower)\b/i.test(t);
  if (/^ignore .*requirements|\bno (attribute requirements|movement speed penalty|elemental resistances)|can satisfy other/i.test(t)) return true;      // (none of a bad thing)
  const bad = (UNWANTED.test(t) && !(WANTED.test(t) && !/requirements/i.test(t))) || /bypass(es)? energy shield/i.test(t);
  return down ? bad : !bad;
}
// 1: a line that helps, -1: one that hurts
export const lineGood = (l) => (biggerIsBetter(l) === (lineNums(l).reduce((s, v) => s + v, 0) >= 0) ? 1 : -1);

// The game's stat ids + values -> the text the game shows: the JavaScript twin of tools/statdesc.py (its notes say how
// the .csd stat description files are laid out). Same parsing, same conditions, same handlers, same number format.
'use strict';
const fs = require('fs');
const path = require('path');
const { pyRound, pyInt, pySplit, pySplitlines } = require('./util');

const COND = /^(#|!?-?\d+)(?:\|(#|-?\d+))?$/;

function num(v) {
  if (Number.isInteger(v)) return String(v);
  const r = pyRound(v, 2);
  if (Math.abs(r - pyRound(r)) < 1e-9) return String(pyRound(r));
  return r.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

const HANDLERS = {
  negate: (v) => -v, negate_and_double: (v) => -v * 2, double: (v) => v * 2,
  divide_by_two_0dp: (v) => pyInt(v / 2), divide_by_three: (v) => v / 3, divide_by_four: (v) => v / 4, divide_by_five: (v) => v / 5,
  divide_by_six: (v) => v / 6, divide_by_ten_0dp: (v) => pyInt(v / 10), divide_by_ten_1dp: (v) => pyRound(v / 10, 1),
  divide_by_ten_1dp_if_required: (v) => pyRound(v / 10, 1), divide_by_twelve: (v) => v / 12, divide_by_fifteen_0dp: (v) => pyInt(v / 15),
  divide_by_twenty: (v) => v / 20, divide_by_twenty_then_double_0dp: (v) => pyInt(v / 20) * 2, divide_by_fifty: (v) => v / 50,
  divide_by_one_hundred: (v) => v / 100, divide_by_one_hundred_0dp: (v) => pyInt(v / 100), divide_by_one_hundred_1dp: (v) => pyRound(v / 100, 1),
  divide_by_one_hundred_2dp: (v) => pyRound(v / 100, 2), divide_by_one_hundred_2dp_if_required: (v) => pyRound(v / 100, 2),
  divide_by_one_hundred_and_negate: (v) => -v / 100, divide_by_one_thousand: (v) => v / 1000, divide_by_ten_thousand: (v) => v / 10000,
  divide_by_ten_thousand_1dp: (v) => pyRound(v / 10000, 1), times_one_point_five: (v) => v * 1.5, times_twenty: (v) => v * 20,
  multiply_by_four: (v) => v * 4, multiply_by_four_and_: (v) => v * 4, per_minute_to_per_second: (v) => pyRound(v / 60, 1),
  per_minute_to_per_second_0dp: (v) => pyRound(v / 60), per_minute_to_per_second_1dp: (v) => pyRound(v / 60, 1),
  per_minute_to_per_second_2dp: (v) => pyRound(v / 60, 2), per_minute_to_per_second_2dp_if_required: (v) => pyRound(v / 60, 2),
  milliseconds_to_seconds: (v) => v / 1000, milliseconds_to_seconds_0dp: (v) => pyRound(v / 1000), milliseconds_to_seconds_1dp: (v) => pyRound(v / 1000, 1),
  milliseconds_to_seconds_2dp: (v) => pyRound(v / 1000, 2), milliseconds_to_seconds_2dp_if_required: (v) => pyRound(v / 1000, 2),
  deciseconds_to_seconds: (v) => v / 10, locations_to_metres: (v) => v / 10, '30%_of_value': (v) => v * 0.3, '60%_of_value': (v) => v * 0.6,
  plus_two_hundred: (v) => v + 200, old_leech_percent: (v) => v / 5, old_leech_permyriad: (v) => v / 500,
  multiplicative_damage_modifier: (v) => v + 100, multiplicative_permyriad_damage_modifier: (v) => v / 100 + 100,
  invert_chance: (v) => 100 - v, add_one: (v) => v + 1,
};
const FLAGS = new Set(['canonical_line', 'markup', 'reminderstring', 'ReminderString']);
const ARG_ONLY = new Set(['reminderstring', 'canonical_stat', 'display_indexable_support', 'display_indexable_skill', 'mod_value_to_item_class',
  'tempest_mod_text', 'tree_expansion_jewel_passive', 'passive_hash', 'affliction_reward_type', 'weapon_tree_unique_base_type_name', 'metamorph_reward_description']);

function matches(conds, values) {
  for (let k = 0; k < Math.min(conds.length, values.length); k++) {
    const [lo, hi, neg] = conds[k], v = values[k];
    if (neg !== null) { if (v === neg) return false; continue; }
    if (lo !== null && v < lo) return false;
    if (hi !== null && v > hi) return false;
  }
  return true;
}

class StatDescriptions {
  constructor(csdDir, files) {
    this.dir = csdDir; this.byStat = new Map(); this.order = 0; this.noDesc = new Set(); this.seen = new Set();
    for (const f of files) this.load(f);
  }
  load(name) {
    name = name.replace(/\\/g, '/').toLowerCase();
    name = name.includes('statdescriptions/') ? name.split('statdescriptions/').slice(1).join('statdescriptions/') : name.split('/').pop();
    if (this.seen.has(name)) return;
    this.seen.add(name);
    const p = path.join(this.dir, name);
    if (!fs.existsSync(p)) throw new Error(`${p} is missing`);
    const lines = pySplitlines(fs.readFileSync(p).toString('utf16le').replace(/^﻿/, ''));
    let i = 0;
    const n = lines.length;
    while (i < n) {
      const s = lines[i].trim();
      i += 1;
      if (!s) continue;
      if (s.startsWith('include')) { const m = /"([^"]+)"/.exec(s); if (m) this.load(m[1]); continue; }
      if (s.startsWith('no_description')) { for (const x of pySplit(s).slice(1)) this.noDesc.add(x); continue; }
      if (!s.startsWith('description')) continue;
      while (i < n && !lines[i].trim()) i += 1;
      const parts = pySplit(lines[i]);
      i += 1;
      const cnt = parseInt(parts[0], 10);
      const ids = parts.slice(1, 1 + cnt);
      while (i < n && !lines[i].trim()) i += 1;
      const nvar = parseInt(lines[i].trim(), 10);
      i += 1;
      const variants = [];
      for (let k = 0; k < nvar; k++) {
        const q = lines[i].indexOf('"');
        if (q < 0) throw new Error('substring not found');
        // "table_only": the character sheet's wording; "gem_quality": what a gem's quality adds, used only when no plain
        // line fits (as tools/statdesc.py since 50f066ca2; this copy lacked it, so gear read "... Spirit Reservation
        // Efficiency" where the game says "... of Skills" and 13 builds' gear tiers differed on the Desktop)
        const flags = pySplit(lines[i].slice(0, q));
        if (!flags.includes('table_only')) { const v = this.variant(lines[i], cnt); v.quality = flags.includes('gem_quality'); variants.push(v); }
        i += 1;
      }
      while (i < n) {
        const t = lines[i].trim();
        if (t.startsWith('lang ')) {
          i += 1;
          while (i < n && !lines[i].trim()) i += 1;
          const k = parseInt(lines[i].trim(), 10);
          i += 1 + k;
          continue;
        }
        break;
      }
      this.order += 1;
      const entry = [ids, variants, this.order];
      for (const sid of ids) this.byStat.set(sid, entry);
    }
  }
  variant(line, cnt) {
    const q1 = line.indexOf('"'), q2 = line.lastIndexOf('"');
    const head = pySplit(line.slice(0, q1)), text = line.slice(q1 + 1, q2), tail = pySplit(line.slice(q2 + 1));
    const conds = [];
    for (const c of head.slice(0, cnt)) {
      const m = COND.exec(c);
      if (!m) { conds.push([null, null, null]); continue; }
      const a = m[1], b = m[2];
      if (a.startsWith('!')) conds.push([null, null, parseInt(a.slice(1), 10)]);
      else if (b === undefined) conds.push(a === '#' ? [null, null, null] : [parseInt(a, 10), parseInt(a, 10), null]);
      else conds.push([a === '#' ? null : parseInt(a, 10), b === '#' ? null : parseInt(b, 10), null]);
    }
    while (conds.length < cnt) conds.push([null, null, null]);
    const handlers = [];
    let j = 0;
    while (j < tail.length) {
      const h = tail[j];
      if ((h === 'reminderstring' || h === 'ReminderString') && j + 1 < tail.length) j += 2;
      else if (FLAGS.has(h)) j += 1;
      else if (ARG_ONLY.has(h) && j + 1 < tail.length) j += 2;
      else if (j + 1 < tail.length && /^\d+$/.test(tail[j + 1])) { handlers.push([h, parseInt(tail[j + 1], 10) - 1]); j += 2; }
      else j += 1;
    }
    return { conds, text, handlers };
  }
  // stats: [[stat id, value], ...] in order (a Map or a plain object also works) -> [lines, ids with no description]
  describe(stats) {
    const entries = stats instanceof Map ? [...stats] : Array.isArray(stats) ? stats : Object.entries(stats);
    const get = new Map(entries);
    const found = [], done = new Set(), missing = [];
    for (const [sid] of entries) {
      if (done.has(sid)) continue;
      const entry = this.byStat.get(sid);
      if (!entry) { if (!this.noDesc.has(sid)) missing.push(sid); continue; }
      const [ids, variants, order] = entry;
      for (const x of ids) done.add(x);
      const values = ids.map((x) => (get.has(x) ? get.get(x) : 0));
      if (values.every((v) => v === 0)) continue;
      const v = variants.find((x) => !x.quality && matches(x.conds, values)) || variants.find((x) => matches(x.conds, values));
      if (!v) continue;
      const shown = values.slice();
      for (const [h, idx] of v.handlers) {
        const fn = HANDLERS[h];
        if (!fn) continue;
        if (idx < shown.length) shown[idx] = fn(shown[idx]);
      }
      let text = v.text.replace(/\{(\d*)(:[^}]*)?\}/g, (m, a, b) => {
        const idx = a ? parseInt(a, 10) : 0;
        const val = idx < shown.length ? shown[idx] : 0;
        let s = num(val);
        if (b && b.includes('+') && !s.startsWith('-')) s = '+' + s;
        return s;
      });
      text = text.split('%%').join('%');
      found.push([order, text.split('\\n').map((p) => p.trim()).filter(Boolean)]);
    }
    found.sort((a, b) => a[0] - b[0]);
    return [found.flatMap((f) => f[1]), missing];
  }
}

const cleanMarkup = (s) => s.replace(/\[([^\]|]+)\|([^\]]+)\]/g, '$2').replace(/\[([^\]]+)\]/g, '$1');

module.exports = { StatDescriptions, cleanMarkup };

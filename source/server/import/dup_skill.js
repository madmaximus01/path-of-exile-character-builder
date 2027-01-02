'use strict';
const fs = require('fs');
const path = require('path');

const NOTE = 'Repeated skills: ';

function load(data) {
  const file = path.join(data || '', 'build_fixes', 'dup_skills.json');
  return data && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).builds || {} : {};
}

function each(dir, slugs, fn, write) {
  const ixFile = path.join(dir, 'index.json');
  const list = slugs ? [...slugs] : (fs.existsSync(ixFile) ? JSON.parse(fs.readFileSync(ixFile, 'utf8')).map((e) => e.slug) : []);
  let changed = 0;
  for (const slug of list) {
    const bf = path.join(dir, `${slug}.json`);
    if (!fs.existsSync(bf)) continue;
    const raw = fs.readFileSync(bf, 'utf8');
    const b = JSON.parse(raw);
    const was = JSON.stringify(b);
    fn(slug, b);
    if (JSON.stringify(b) !== was) {
      changed++;
      if (write) write(bf, b, raw);
    }
  }
  return changed;
}

// the left-out copies back where the guide had them, and the note out
function dupUndo({ dir, slugs, write }) {
  return each(dir, slugs, (slug, b) => {
    for (const st of b.stages || []) {
      if (!st.dupDropped) continue;
      for (const d of st.dupDropped.slice().sort((x, y) => x.at - y.at)) (st.gems = st.gems || []).splice(d.at, 0, d.gem);
      delete st.dupDropped;
    }
    if (b.problems) b.problems = b.problems.filter((p) => !p.startsWith(NOTE));
  }, write);
}

const NUM = ['no', 'one', 'two', 'three', 'four', 'five'];
function limitText(r) {
  const k = NUM[r.keep] || String(r.keep);
  const from = (r.from || []).filter((f) => f !== 'gem');
  if (!from.length) return 'a skill gem can be socketed once';
  if (from.every((f) => f === 'ascendancy')) return 'the ascendancy grants it once';
  if (from.every((f) => f.startsWith('weapon set'))) return r.keep === 1 ? 'only one weapon set holds a weapon that grants it' : `${k} weapon sets hold a weapon that grants it`;
  return r.gem ? `the gem and the gear give ${k}` : `the gear grants it ${r.keep === 1 ? 'once' : `${k} times`}`;
}

function dupSkills({ data, dir, slugs, write, log = () => {} }) {
  const all = load(data);
  let n = 0;
  const changed = each(dir, slugs, (slug, b) => {
    const rules = all[slug];
    if (!rules) return;
    // all of a stage's copies to leave out are picked on the guide's own list first, then taken out together, so each
    // 'at' is the copy's place in that list and dupUndo puts them back in order (lowest first)
    const outBy = new Map();
    for (const r of rules) {
      const st = (b.stages || []).find((s) => s.title === r.stage);
      if (!st || st.dupDropped) continue;
      const gems = st.gems || [];
      const copies = gems.map((g, i) => [g, i]).filter(([g]) => g.skill === r.skill);
      if (copies.length <= r.keep) continue;
      // each copy to leave out by its place among the skill's copies in the guide's list (this step runs before the support
      // steps, so the supports are not yet the ones the rules file was made from; the places are the same)
      const out = (r.dropAt || []).filter((k) => k < copies.length).map((k) => copies[k][1]);
      if (copies.length - out.length !== r.keep) continue; // the guide's list changed: leave it as it is
      if (!outBy.has(st)) outBy.set(st, []);
      outBy.get(st).push(...out);
      n += out.length;
    }
    for (const [st, out] of outBy) {
      const gems = st.gems;
      st.dupDropped = out.sort((a, b2) => a - b2).map((i) => ({ at: i, gem: gems[i] }));
      st.gems = gems.filter((_, i) => !out.includes(i));
    }
  }, write);
  if (n) log(`repeated skills: ${n} copies left out in ${changed} builds`);
}

// the build's note, from what dupSkills left out: a step of its own near the end, so the note comes after the other
// steps' notes on a first make and on a repeat run alike
function dupNote({ data, dir, slugs, write }) {
  const all = load(data);
  return each(dir, slugs, (slug, b) => {
    const rules = all[slug];
    if (!rules) return;
    const said = new Map();
    for (const r of rules) {
      const st = (b.stages || []).find((x) => x.title === r.stage);
      const gone = st && (st.dupDropped || []).filter((d) => d.gem.skill === r.skill).length;
      if (!gone) continue;
      const times = gone + (st.gems || []).filter((g) => g.skill === r.skill).length;
      const key = `${r.skill}|${limitText(r)}`;
      const s = said.get(key) || { skill: r.skill, why: limitText(r), stages: 0, lost: new Set(), times };
      s.stages++;
      s.times = Math.max(s.times, times);
      for (const l of r.lost || []) s.lost.add(l);
      said.set(key, s);
    }
    if (!said.size) return;
    const parts = [...said.values()].map((s) => `${s.skill} was listed ${NUM[s.times] && s.times > 2 ? `${NUM[s.times]} times` : 'twice'} in ${s.stages === 1 ? 'a stage' : `${s.stages} stages`}, and ${s.why}, so the extra ${s.stages === 1 && s.times === 2 ? 'copy is' : 'copies are'} left out${s.lost.size ? ` (with ${[...s.lost].join(', ')}, which the kept copy does not hold)` : ''}`);
    (b.problems = b.problems || []).push(NOTE + parts.join('; ') + '.');
  }, write);
}

module.exports = { dupSkills, dupUndo, dupNote, NOTE };

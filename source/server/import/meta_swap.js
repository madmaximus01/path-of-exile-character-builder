'use strict';
const fs = require('fs');
const path = require('path');

const NOTE = 'Trigger gem changed: ';

function load(data) {
  const file = path.join(data || '', 'build_fixes', 'meta_swaps.json');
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

// back to the guide's own gem and supports, and its note out
function metaUndo({ dir, slugs, write }) {
  return each(dir, slugs, (slug, b) => {
    for (const st of b.stages || []) {
      for (const g of st.gems || []) {
        if (!g.metaWas) continue;
        g.skill = g.metaWas.skill;
        g.supports = g.metaWas.supports;
        delete g.metaWas;
      }
    }
    if (b.problems) b.problems = b.problems.filter((p) => !p.startsWith(NOTE));
  }, write);
}

function metaSwaps({ data, dir, slugs, write, log = () => {} }) {
  const all = load(data);
  let n = 0;
  const changed = each(dir, slugs, (slug, b) => {
    const rules = all[slug];
    if (!rules) return;
    const said = [];
    for (const r of rules) {
      const st = (b.stages || []).find((s) => s.title === r.stage);
      const g = st && (st.gems || []).find((x) => x.skill === r.from && !x.metaWas && (!r.with || (x.supports || []).includes(r.with)));
      // never a second copy of the gem it becomes
      if (!g || (st.gems || []).some((x) => x.skill === r.to)) continue;
      const before = { skill: g.skill, supports: (g.supports || []).slice() };
      const sup = before.supports.slice();
      for (const a of r.add || []) {
        if (sup.includes(a)) continue;
        if (sup.length < 5) { sup.push(a); continue; }
        const k = (r.out || []).map((o) => sup.indexOf(o)).find((i) => i >= 0);
        if (k != null) sup[k] = a;
      }
      g.metaWas = before;
      g.skill = r.to;
      g.supports = sup;
      n++;
      if (r.why && !said.includes(r.why)) said.push(r.why);
    }
    if (said.length) (b.problems = b.problems || []).push(NOTE + said.join(' '));
  }, write);
  if (n) log(`meta swaps: ${n} in ${changed} builds`);
}

module.exports = { metaSwaps, metaUndo, NOTE };

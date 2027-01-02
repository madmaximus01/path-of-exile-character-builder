// The beasts and spectres a guide uses, by name (25 Dec 2026). A guide's list of gems holds "Tame Beast" or "Bind Spectre", the
// gems that catch a monster; which monster it is stands in the guide's text, its video or its planner. Without the name the
// calculator counts nothing for them: no damage (a build whose damage is its two companions showed 698, with them 116,757) and
// no Spirit. The names, each with where it is said, are in data/build_fixes/monster_names.json; a row of a planner that names

// "Spectre: Vaal Guard", the way the game and the pages write them; put back to the plain gem at the start of a repeat run
// (monsterWas), so that the other steps' lists find the gem by its own name.
'use strict';
const fs = require('fs');
const path = require('path');
const KIND = { 'Tame Beast': 'Companion', 'Bind Spectre': 'Spectre' };
const ROW = /^(Tame Beast|Bind Spectre|Companion:|Spectre:)/;
const read = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null);

function each(dir, slugs, fn, write) {
  for (const s of slugs || fs.readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'index.json').map((f) => f.slice(0, -5))) {
    const f = path.join(dir, `${s}.json`);
    const b = read(f);
    if (b && fn(s, b)) write(f, b);
  }
}

function monsterUndo({ dir, slugs, write }) {
  each(dir, slugs, (slug, b) => {
    let n = 0;
    for (const st of b.stages || []) for (const g of st.gems || []) if (g.monsterWas) { g.skill = g.monsterWas; delete g.monsterWas; n++; }
    return n;
  }, write);
}

function monsterNames({ data, dir, site, slugs, write, log = () => {} }) {
  const list = (read(path.join(data || '', 'build_fixes', 'monster_names.json')) || {}).builds || {};
  const known = read(path.join(site || path.join(dir, '..'), 'engine', 'minion_ids.json')) || {};
  const has = (m) => Object.prototype.hasOwnProperty.call(known, m);
  let rows = 0, builds = 0;
  each(dir, slugs, (slug, b) => {
    let n = 0;
    for (const st of b.stages || []) {
      const said = (list[slug] || []).filter((x) => x.stage === st.title);
      let at = -1;
      for (const g of st.gems || []) {
        if (!ROW.test(g.skill || '')) continue;
        at++;
        if (!KIND[g.skill]) continue;
        const own = String(g.minion || '').trim();         // ("Vaal Guards" in one planner)
        const m = (said.find((x) => x.nth === at) || {}).monster || [own, own.replace(/s$/, '')].find((x) => x && has(x));
        if (!m) continue;
        g.monsterWas = g.skill;
        g.skill = `${KIND[g.skill]}: ${m}`;
        n++;
      }
    }
    if (n) { rows += n; builds++; }
    return n;
  }, write);
  if (rows) log(`${rows} beasts and spectres named in ${builds} builds`);
}

module.exports = { monsterNames, monsterUndo };

'use strict';
const fs = require('fs'), path = require('path');
const { finder, poolOf, holds, baseOf } = require('./gear_lines_1_0');
const { shape } = require('./mod_tiers');
const NOTE = 'its gear had room left: ';

// can this item take lines at all: one that names some of its own (an item with none is given stand-in rolls by the calculator, and one line
// of ours took them all away: 35% less toughness, 29 Dec 2026), rare, not corrupted, not a hand wrap's or a unique's
const openItem = (g) => !g.unique && g.class !== 'rune' && (g.mods || []).length > (g.opened || []).length && String(g.rarity || 'rare').toLowerCase() === 'rare'
  && !g.mods.some((l) => /^(Corrupted|Sanctified|Mirrored|Twice Corrupted)$/i.test(l)) && !/\n(Corrupted|Sanctified|Mirrored)/.test(g.pob || '') && !g.corrupted;
function gearOpen({ data, dir, slugs = null, write, log = () => {} }) {
  const file = path.join(data || '', 'build_fixes', 'gear_open.json'), res = { builds: 0, lines: 0 };
  if (!data || !fs.existsSync(file) || !fs.existsSync(path.join(data, 'raw', 'tables', 'English', 'Mods.json'))) return res;
  const plan = JSON.parse(fs.readFileSync(file, 'utf8')).builds || {}, f = finder(data);
  for (const [slug, steps] of Object.entries(plan)) {
    if (slugs && !slugs.has(slug)) continue;
    const bf = path.join(dir, `${slug}.json`);
    if (!fs.existsSync(bf)) continue;
    const b = JSON.parse(fs.readFileSync(bf, 'utf8')), was = JSON.stringify(b);
    let any = false;
    for (const st of b.stages || []) for (const p of steps[st.title] || []) {
      const main = (st.gear || []).find((x) => x.slot === p.slot && x.name === p.name && openItem(x)), base = main && baseOf(f, main);
      if (!base) continue;
      // the same item worn in the other weapon set too gets the same lines (30 Dec 2026: 2 builds of a fresh import had it in one only)
      const own = (x) => JSON.stringify((x.mods || []).filter((l) => !(x.opened || []).includes(l))), bare = (s) => String(s).replace(/ \(Weapon Set I+\)$/, '');
      const twins = (st.gear || []).filter((x) => x === main || (x.slot !== p.slot && bare(x.slot) === bare(p.slot) && x.name === p.name && openItem(x) && own(x) === own(main)));
      for (const g of twins) {
      const pool = poolOf(f, base);
      for (const l of p.lines) {
        if ((g.opened || []).includes(l)) { any = true; continue; }
        const h = holds(f, pool, base, g.mods), m = pool.place.get(shape(l));
        if (!m || h.n.S >= 3 || h.n.S + h.n.P >= 6 || h.said.has(shape(l)) || m.Families.some((x) => h.fam.has(x))) continue;
        g.mods = [...g.mods, l];
        if (typeof g.pob === 'string') g.pob = `${g.pob.replace(/\s+$/, '')}\n${l}`;
        (g.opened = g.opened || []).push(l);
        delete g.tiers;
        any = true; res.lines++;
      }
      }
    }
    b.problems = (b.problems || []).filter((p) => !String(p).startsWith(NOTE));
    if (any) b.problems.push(`${NOTE}some rare items name only a few modifiers. The places left are used for the resistances and attributes the character was short of. Any other item can carry them just as well.`);
    if (JSON.stringify(b) === was) continue;
    res.builds++; write(bf, b);
  }
  log(`build fixes: open places on gear used in ${res.builds} builds: ${res.lines} lines`);
  return res;
}
module.exports = { gearOpen, openItem, shape, NOTE };

// The builds' clear names, styles, blurbs and main skills in the list: the JavaScript twin of tools/build_names.py
// (data/build_names.json and data/build_blurbs.json; a build not listed keeps its own title).
'use strict';
const fs = require('fs');
const path = require('path');
const { readJson, writeJson, maxBy } = require('./util');
const { styleOf, tagsOf, itemIndex } = require('./build_style');

// a guide whose own title calls it a league starter (the build list also reads its clear name and blurb)
const STARTER = /league ?start|starter/i;
// a build whose biggest tree is under this many passives stops in the campaign (import_build.js warnings: the same line)
const CAMPAIGN = 95;

function main(ctx) {
  const gf = path.join(ctx.site, 'data', 'gems.json');
  const idf = path.join(ctx.site, 'data', 'itemdb.json');
  const items = itemIndex(fs.existsSync(idf) ? readJson(idf) : null);
  const by = new Map((fs.existsSync(gf) ? readJson(gf).gems : []).filter((g) => g.kind === 'skill').map((g) => [g.name.toLowerCase(), g]));
  const drop = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith('_')));
  const names = drop(readJson(path.join(ctx.data, 'build_names.json')));
  const bf = path.join(ctx.data, 'build_blurbs.json');
  const blurbs = fs.existsSync(bf) ? drop(readJson(bf)) : {};
  const ixFile = path.join(ctx.out, 'index.json');
  const index = readJson(ixFile);
  for (const e of index) {
    const b = readJson(path.join(ctx.out, `${e.slug}.json`));
    const last = b.stages && b.stages.length ? b.stages[b.stages.length - 1] : null;
    const gems = ((last && last.gems) || []).filter((g) => g.skill && !g.skill.includes('{'));
    const title = (names[e.slug] && 'name' in names[e.slug] ? names[e.slug].name : b.name).toLowerCase();
    // a build's name says companion or spectre for the gem that holds one
    const plain = (g) => g.monsterWas || g.skill;          // ("Spectre: Vaal Guard" is Bind Spectre here: monster_names.js)
    const at = (g) => Math.max(...[plain(g).toLowerCase(), ...({ 'Tame Beast': ['companion'], 'Bind Spectre': ['spectre'] }[plain(g)] || [])].map((w) => title.indexOf(w)));
    // the guide's own supports only: the ones put in its free sockets ('added', build_fixes.js supportSwaps) do not make a skill the main one; the guide's ones taken out as doing nothing in the build ('swapped' to none) still count (Python twin: build_names.py)
    const main = gems.length ? maxBy(gems, (g) => [at(g) >= 0, at(g) >= 0 ? -at(g) : 0, (g.supports || []).length - (g.added || []).length + (g.swapped || []).filter((w) => !w.to).length]) : null;
    e.main = main ? plain(main) : '';
    // picked by hand where the name and the gems do not say it (the Python twin says why)
    if ((names[e.slug] || {}).main) e.main = names[e.slug].main;
    // what the build list's search finds it by, besides its name: its last step's skills and the uniques it wears there
    const worn = (b.stages || []).filter((s) => (s.gear || []).length).slice(-1).flatMap((s) => s.gear).filter((g) => g.unique).map((g) => String(g.name || '').replace(/\s*\([^)]*\)$/, ''));
    e.uses = [...new Set([...gems.map(plain), ...gems.flatMap((g) => (g.supports || []).filter((s) => by.has(String(s).toLowerCase()))), ...worn].filter(Boolean))].join('|');
    e.ascId = 'ascId' in b ? b.ascId : '';
    // the build list's tags (2026-12-07): League starter from the guide's own tag or title, Campaign only from its trees
    if (b.starter || STARTER.test(b.guideName || b.name)) e.starter = true; else delete e.starter;
    if (Math.max(0, ...(b.stages || []).map((s) => (s.alloc || []).length)) < CAMPAIGN) e.campaign = true; else delete e.campaign;
    // its weapons, body armour defence, SSF and Hardcore (build_style.js tagsOf)
    const tags = tagsOf(b, items, [(names[e.slug] || {}).name || '', ...((names[e.slug] || {}).tags || [])].join(' '));
    if (tags.length) e.tags = tags; else delete e.tags;
    if (e.slug in blurbs) e.blurb = blurbs[e.slug];
  }
  for (const e of index) {
    const n = names[e.slug];
    if (!n) {
      // no hand-picked name or style (an import): the style from its skills (build_style.js), its own title stays
      const f = path.join(ctx.out, `${e.slug}.json`);
      const b = readJson(f);
      const s = styleOf(b, e.main, by);
      if (s) { if (b.style !== s) { b.style = s; writeJson(f, b); } e.style = s; } else delete e.style;
      continue;
    }
    const f = path.join(ctx.out, `${e.slug}.json`);
    const b = readJson(f);
    if (!('guideName' in b)) b.guideName = b.name;
    // "plain": shown with no guide named, as build_names.py has it
    if (b.name !== n.name || b.style !== n.style || !!b.plain !== !!n.plain) { b.name = n.name; b.style = n.style; delete b.plain; if (n.plain) b.plain = true; writeJson(f, b); }
    e.name = n.name; e.style = n.style;
  }
  writeJson(ixFile, index);
}

module.exports = { main };

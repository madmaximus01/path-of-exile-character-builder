// The skill a guide's Absent, Portent or Lament Amulet grants, put on the amulet as its own line ("Grants Skill: Level 19 Eternal Rage").
// "These skills normally reserve 100 Spirit, but have no reservation when granted by this amulet": without the line the skill held its
// Spirit all the same, and 56 steps of 34 builds were told to leave off a skill that costs them nothing (30 Dec 2026).
//
// Which skill: 1. data/build_fixes/amulet_skills.json (the guide's own words, or a pick told in a note); 2. the only one of the
// amulet's skills the step uses; 3. of several, the only one the guide gives no gem level (it is no gem). Otherwise it is left as it is.
const fs = require('fs'), path = require('path');

const KINDS = {
  Absent: ['Archmage', 'Cast on Critical', 'Cast on Dodge', 'Cast on Elemental Ailment', 'Eternal Rage', 'Rhoa Mount', 'Trinity'],
  Portent: ['Blink', 'Cloak of Darkness', 'Elemental Conflux', 'Elemental Invocation', 'Feral Invocation', 'Grim Bargain', 'Projected Mirage', 'Sacrifice', 'Wolf Pack'],
};
const LEAST = { Absent: 12, Portent: 11, Lament: 11 };
const NOTE = 'The guide does not say which skill its amulet grants, so the one that saves the most Spirit is counted: ';

function amuletSkills({ data, dir, slugs, slugsIn, write }) {
  const file = path.join(data, 'build_fixes', 'amulet_skills.json');
  const D = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}, named = D.builds || {}, picked = D.picked || {};
  const lists = { ...KINDS, Lament: D.lament || [] };
  for (const e of slugsIn(dir)) {
    if (slugs && !slugs.has(e.slug)) continue;
    const f = path.join(dir, `${e.slug}.json`);
    if (!fs.existsSync(f)) continue;
    const b = JSON.parse(fs.readFileSync(f, 'utf8')), said = [];
    let n = 0;
    for (const st of b.stages || []) for (const g of st.gear || []) {
      if (g.unique || !/^amulet/i.test(g.slot || '')) continue;
      const text = `${g.base || ''} ${g.name || ''} ${g.pob || ''}`, kind = (/\b(Absent|Portent|Lament) Amulet\b/.exec(text) || [])[1];
      if (!kind) continue;
      const own = (named[e.slug] || {})[st.title], pick = (picked[e.slug] || {})[st.title];
      if (pick && (st.gems || []).some((x) => x.skill === pick)) said.push(`${pick} ("${st.title}")`);
      if (/Grants Skill:/.test(JSON.stringify([g.mods || [], g.pob || '']))) continue;
      const rows = (st.gems || []).filter((x) => lists[kind].includes(x.skill)), all = [...new Set(rows.map((x) => x.skill))];
      const bare = [...new Set(rows.filter((x) => x.level == null).map((x) => x.skill))];
      const skill = [own, pick].find((x) => x && all.includes(x)) || (all.length === 1 ? all[0] : bare.length === 1 ? bare[0] : null);
      if (!skill) continue;
      const lv = rows.find((x) => x.skill === skill && x.level != null);
      const line = `Grants Skill: Level ${Math.max(LEAST[kind], Math.min(20, lv && bare[0] !== skill ? lv.level : 19))} ${skill}`;
      g.mods = [line, ...(g.mods || [])];
      n++;
    }
    const ps = (b.problems || []).filter((p) => !String(p).startsWith(NOTE)), at = (b.problems || []).findIndex((p) => String(p).startsWith(NOTE));
    if (said.length) ps.splice(at < 0 ? ps.length : at, 0, NOTE + said.join('; '));
    if (JSON.stringify(ps) !== JSON.stringify(b.problems || [])) { b.problems = ps; n++; }
    if (n) write(f, b);
  }
}

module.exports = { amuletSkills };

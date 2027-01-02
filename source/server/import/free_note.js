// A passive a guide's tree takes without a point, and that nothing the step lists gives: said in the build's notes (27 Dec 2026:
// 16 of them in 9 guides; the gear set shown is another one than the tree was drawn for, or 1.0 took out what gave it). A notable that
// stands beside no passive the step pays for is told by build_fixes.js loneNotables, and only there.
'use strict';
const fs = require('fs'), path = require('path');
const HEAD = 'passives the guide gives no source for: ';
const flat = (s) => String(s).toLowerCase();

// does a passive stand beside one the step pays a point for? (nodes: a Map of the tree's)
function beside(nodes) {
  const next = new Map(), add = (a, b) => { if (!next.has(a)) next.set(a, []); next.get(a).push(b); };
  for (const n of nodes.values()) for (const [to] of n.out || []) { add(n.id, to); add(to, n.id); }
  return (st, id) => { const free = new Set(st.granted || []), paid = new Set((st.alloc || []).map(([i]) => i).filter((i) => !free.has(i))); return (next.get(id) || []).some((i) => paid.has(i)); };
}
// the step's passives taken for free that no anointment, item or jewel of it names
function unpaid(st, nodes, near) {
  if (!(st.granted || []).length) return [];
  const said = flat(JSON.stringify([st.gear, st.jewels, st.anoint]));
  return st.granted.map((i) => nodes.get(i)).filter((n) => n && !said.includes(flat(n.name)) && (n.kind !== 'notable' || near(st, n.id))).map((n) => n.name);
}
function freeNote({ dir, site, slugs, write, log }) {
  const f = path.join(site || path.join(dir, '..'), 'data', 'tree.json');
  if (!fs.existsSync(f)) return;
  const nodes = new Map(JSON.parse(fs.readFileSync(f, 'utf8')).nodes.map((n) => [n.id, n])), near = beside(nodes);
  let builds = 0;
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith('.json') || file === 'index.json' || (slugs && !slugs.has(file.slice(0, -5)))) continue;
    const bf = path.join(dir, file), b = JSON.parse(fs.readFileSync(bf, 'utf8')), was = JSON.stringify(b);
    if (!Array.isArray(b.stages)) continue;
    const by = new Map();
    for (const st of b.stages) { const u = unpaid(st, nodes, near); if (u.length) by.set(u.join(', '), [...(by.get(u.join(', ')) || []), st.title]); }
    const line = by.size ? `${HEAD}${[...by].map(([n, t]) => `${n} (${b.stages.length === 1 ? '' : t.map((x) => `"${x}"`).join(' and ')})`.replace(' ()', '')).join('; ')}. The tree shown takes them without a point, `
      + 'but no anointment, item or jewel of the step gives them. Take them as an anointment, or pay the points to reach them; without them the build does a little less than shown' : null;
    const rest = (b.problems || []).filter((p) => !p.startsWith(HEAD));
    if (line) { rest.push(line); builds++; }
    if (b.problems || line) b.problems = rest;
    if (JSON.stringify(b) !== was) write(bf, b);
  }
  if (builds && log) log(`${builds} builds with a passive nothing they list gives, said in their notes`);
}
module.exports = { freeNote, unpaid, beside };

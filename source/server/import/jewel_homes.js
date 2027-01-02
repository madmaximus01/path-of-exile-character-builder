'use strict';
// A guide's jewels that sit in sockets its own tree does not take (24 Dec 2026: 243 of them in 47 builds; the author moved the
// tree to 1.0 and left the jewels on the older tree's sockets). They count for nothing there, beside sockets the tree takes and
// leaves empty. Each goes into an empty one, in the guide's order, a unique first. A jewel that works on what lies round its
// own socket (a Time-Lost one, any with a radius) stays where the guide has it: another socket would make it another jewel.
// From Nothing is not one of those: its area is round a keystone. The build says it in its notes, also for the ones left over.
const { shared } = require('./data_file');
const fs = require('fs');
const path = require('path');
const NOTE = 'jewels in sockets the tree does not take: ';
const LOOSE = 'jewels the guide shows with no socket: ';
const text = (j) => `${j.name || ''} ${j.jewel || ''}`.replace(/-/g, ' ');
const round = (j) => !/from nothing/i.test(text(j)) && (/time lost|controlled metamorphosis|heroic tragedy|undying hate|against the darkness/i.test(text(j)) || /\bradius\b/i.test((j.mods || []).join(' ')));
const list = (names) => [...new Set(names)].map((n) => { const k = names.filter((x) => x === n).length; return k > 1 ? `${n} x${k}` : n; }).join(', ');

// Jewels the guide shows without naming a socket (28 Dec 2026: 61 in 40 steps of 19 builds, dropped and told nowhere): each into a socket
// the tree takes and leaves empty, before the 1.0 fixes read the jewels. One left over, and a second copy of a unique, waits in
// st.looseJewels and is named in the notes (looseNote). Says whether it put any.
function looseJewels({ dir, site = null, slugs = null, write }) {
  let any = false;
  const nodes = new Map(shared(path.join(site || path.join(dir, '..'), 'data', 'tree.json')).nodes.map((n) => [n.id, n]));
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json') || f === 'index.json' || (slugs && !slugs.has(f.slice(0, -5)))) continue;
    const file = path.join(dir, f), b = JSON.parse(fs.readFileSync(file, 'utf8'));
    let changed = false;
    for (const st of b.stages || []) {
      if (!st.looseJewels || !st.alloc) continue;
      const has = new Set(st.alloc.map(([id]) => id)), plain = (id) => nodes.has(id) && nodes.get(id).kind === 'jewel' && !nodes.get(id).anointOnly;
      const js = st.jewels || [], free = [...has].filter((id) => plain(id) && !js.some((j) => j.node === id));
      free.splice(0, js.filter((j) => plain(j.node) && !has.has(j.node) && !round(j)).length);        // (jewelHomes puts these)
      const wait = st.looseJewels.filter((j) => {
        if (!free.length || round(j) || (j.unique && js.some((x) => x.jewel === j.jewel))) return true;
        js.push({ ...j, node: free.shift(), from: null });
        changed = true;
        return false;
      });
      st.jewels = js;
      if (wait.length) st.looseJewels = wait; else delete st.looseJewels;
    }
    if (changed) { any = true; write(file, b); }
  }
  return any;
}

// the note on them, after tree_swap.js, which may take a socket back
function looseNote({ dir, site = null, slugs = null, write }) {
  const { called } = require(path.join(site || path.join(dir, '..'), 'step_levels.js'));
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json') || f === 'index.json' || (slugs && !slugs.has(f.slice(0, -5)))) continue;
    const file = path.join(dir, f), b = JSON.parse(fs.readFileSync(file, 'utf8')), was = JSON.stringify(b), loose = new Map();
    for (const st of b.stages || []) {
      const put = (st.jewels || []).filter((j) => j.from === null), wait = st.looseJewels || [], call = (j) => {
        const l = (j.lines || []).filter(Boolean).join(', ').replace(/\n/g, ', ');
        return (j.name || j.jewel).replace(/ \(unique\)$/, '') + (l && wait.includes(j) ? ` (${l})` : '');
      };
      const told = [put.length ? `${list(put.map(call))} put in ${put.length > 1 ? 'sockets' : 'a socket'} the tree takes and leaves empty` : '',
        wait.length ? `${list(wait.map(call))} left out: ${wait.length > 1 ? 'they need sockets' : 'it needs a socket'} of ${wait.length > 1 ? 'their' : 'its'} own` : ''].filter(Boolean).join('; ');
      if (told) loose.set(told, (loose.get(told) || []).concat(`"${called(b.stages, st)}"`));
    }
    const at = (b.problems || []).findIndex((p) => p.startsWith(LOOSE)), line = loose.size ? [LOOSE + [...loose].map(([say, w]) => `${w.join(', ')}: ${say}`).join(' | ')] : [];
    b.problems = at < 0 ? [...(b.problems || []), ...line] : [...b.problems.slice(0, at), ...line, ...b.problems.slice(at + 1)];
    if (JSON.stringify(b) !== was) write(file, b);
  }
}

function jewelHomes({ dir, site = null, slugs = null, write, log = () => {} }) {
  const nodes = new Map(shared(path.join(site || path.join(dir, '..'), 'data', 'tree.json')).nodes.map((n) => [n.id, n]));
  const res = { builds: 0, moved: 0, left: 0 };
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json') || f === 'index.json') continue;
    if (slugs && !slugs.has(f.slice(0, -5))) continue;
    const file = path.join(dir, f), b = JSON.parse(fs.readFileSync(file, 'utf8')), was = JSON.stringify(b), bits = new Map();
    for (const st of b.stages || []) {
      if (!st.alloc || !st.jewels || !st.jewels.length) continue;
      const has = new Set(st.alloc.map(([id]) => id)), plain = (id) => nodes.has(id) && nodes.get(id).kind === 'jewel' && !nodes.get(id).anointOnly;
      const homeless = (j) => plain(j.node) && !has.has(j.node), name = (j) => (j.name || j.jewel).replace(/ \(unique\)$/, '');
      const free = [...has].filter((id) => plain(id) && !st.jewels.some((j) => j.node === id));
      for (const j of st.jewels.filter((x) => homeless(x) && !round(x)).sort((x, y) => Number(!!y.unique) - Number(!!x.unique))) {
        if (!free.length) break;
        j.from = j.node; j.node = free.shift(); res.moved++;
      }
      const moved = st.jewels.filter((j) => j.from != null && has.has(j.node)).map(name), left = st.jewels.filter(homeless).map(name);
      res.left += left.length;
      const say = [moved.length ? `${list(moved)} put in ${moved.length > 1 ? 'sockets' : 'a socket'} it takes and leaves empty` : '', left.length ? `${list(left)} ${left.length > 1 ? 'count' : 'counts'} for nothing until you take a socket for ${left.length > 1 ? 'them' : 'it'}` : ''].filter(Boolean).join('; ');
      if (say) bits.set(say, (bits.get(say) || []).concat(`"${st.title}"`));
    }
    // the note keeps its place in the list (it went to the end each time the fixes ran again, 24 Dec 2026)
    const old = b.problems || [], k = old.findIndex((p) => p.startsWith(NOTE)), note = bits.size ? [NOTE + [...bits].map(([say, at]) => `${at.join(', ')}: ${say}`).join(' | ')] : [];
    b.problems = k < 0 ? [...old, ...note] : [...old.slice(0, k), ...note, ...old.slice(k + 1).filter((p) => !p.startsWith(NOTE))];
    if (JSON.stringify(b) === was) continue;
    res.builds++; write(file, b);
  }
  if (res.builds) log(`build fixes: ${res.moved} jewels put in sockets their tree takes, ${res.left} left without one, in ${res.builds} builds`);
  return res;
}

module.exports = { jewelHomes, looseJewels, looseNote, round };

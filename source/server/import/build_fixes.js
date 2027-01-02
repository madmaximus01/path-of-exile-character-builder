'use strict';
// Our own fixes to known builds, kept as data the make applies (so a weekly remake keeps them, and never a hand edit to
// a build file). One kind so far: data/build_fixes/attr_picks.json, builds whose guide set its "+5 to any attribute"
// passives so its own gear and gems can't be worn (the audit, tools/audit_builds.py, found 38 on 13 Dec 2026; the
// picks worked out by tools/attr_fix_plan.py). Each node moves from the guide's attribute to ours in every stage, only
// while it still has the guide's attribute: a guide that updates and chooses again wins. The build says it in its notes.
// The second kind: a guide that leaves a late stage's ascendancy blank (7 found on 13 Dec 2026, all its last stage or
// two): such an endgame stage (level 65 on), after one that has ascendancy passives, takes those of the build's fullest
// endgame stage (the nearest one, the earlier on a tie; the fullest levelling one if no endgame stage has any), with a
// note. A blank levelling stage is left as the guide has it: it can be before the character's first trial, and an
// endgame stage's points would be more than that level has; data/build_fixes/ascendancy.json holds our choices on top (a stage the guide makes
// another ascendancy left out, another stage to take it from, notables the guide's text names). See ascFixes below.
// Run by both makes after the redraw: guide_to_builds.js here and tools/build_fixes.mjs for guide_to_builds.py.
const { shared } = require('./data_file');
const fs = require('fs');
const path = require('path');
const { uniques1_0 } = require('./uniques_1_0');
const { gemNames } = require('./gem_fix');
const { noteTidy } = require('./note_tidy');
const { runeSwap } = require('./rune_swap');
const { treeSwaps, own } = require('./tree_swap');
const { jewels1_0 } = require('./jewels_1_0');
const { gearLines1_0, NOTE: GEAR_NOTE } = require('./gear_lines_1_0');
const { gearOpen, NOTE: ROOM_NOTE } = require('./gear_open');
const { jewelHomes, looseJewels, looseNote } = require('./jewel_homes');
const { idleCheck } = require('./idle_check');
const { metaSwaps, metaUndo } = require('./meta_swap');
const { monsterNames, monsterUndo } = require('./monster_names');
const { amuletSkills } = require('./amulet_skill');
const { dupSkills, dupUndo, dupNote } = require('./dup_skill');
const { stepNames } = require('./step_names');
const { freeNote, beside } = require('./free_note');
const { rankUndo, rankDown, levelNotes, emptyHands, MINE } = require('./level_check');

const NOTE = 'its +5 attribute passives: ';
const FULL = { Str: 'Strength', Dex: 'Dexterity', Int: 'Intelligence' };
// "short of Dex 8, Int 15 at the end; 4 of ... moved (...); still short of Strength 1 (picks come in fives)" in plain words
function words(why) {
  const m = /^short of (.+?) at the end;.*?(?:; still short of (.+?) \(picks come in fives\))?$/.exec(why) || [];
  const list = (s) => s.split(', ').map((x) => x.replace(/^(\w+) (\d+)$/, (_, a, n) => `${n} ${FULL[a] || a}`)).join(' and ');
  return `${list(m[1] || '')} short at the end` + (m[2] ? `; it is still ${list(m[2])} short, as the passives give 5 at a time` : '');
}

const ASC_NOTE = 'its ascendancy: ';
const SMALL_NOTE = 'a tree too small: ';
const BOTH_NOTE = 'the same weapons in both sets: ';
const ASC_POINTS = 8;

// A tree the guide names an endgame one but that holds under half the passives of its biggest tree (the ascendancy

// ladder put each under "Level 22 to 36", with all 8 ascendancy points): left out, with a note, as nobody can follow it
// as an endgame tree.
const ENDGAME_WORDS = /end\s?game|\bmaps?\b|mapping|aspirational|min.?max/i;
const LEVEL_WORDS = /campaign|level|\blvl\b|\bact\b|leveling|levelling/i;
function smallFix(b) {
  const size = (st) => { const c = st.counts || {}; return (c.main || 0) + Math.max(c.set1 || 0, c.set2 || 0, c.set3 || 0); };
  const top = Math.max(0, ...(b.stages || []).map(size));
  let n = 0;
  for (let k = (b.stages || []).length - 1; k >= 0; k--) {
    const st = b.stages[k], t = st.guideTitle || '';
    if (st.derived || st.sameAs || !ENDGAME_WORDS.test(t) || LEVEL_WORDS.test(t) || size(st) * 2 >= top) continue;
    b.stages.splice(k, 1);
    b.ascLeftOut = (b.ascLeftOut || []).filter((x) => x.title !== st.title).concat([{ title: st.title,
      why: `the guide's planner holds only ${size(st)} passives for this endgame tree (its biggest has ${top})`, small: true }]);
    n++;
  }
  return n;
}

// The ascendancy fix for one build (b changed in place). Returns how many stages it filled and left out.
function ascFix(b, fx, nodes) {
  const isAsc = (id) => nodes[id] && nodes[id].asc && nodes[id].kind !== 'ascstart';
  const ascOf = (st) => (st.alloc || []).filter(([i]) => isAsc(i)).map(([i]) => i);
  // points spent: a passive the game makes free (Sanguimancy, the option under a "choose one" notable) costs none,
  // as on the page (web/tree/model.js cost)
  const cost = (ids) => ids.filter((i) => !(nodes[i].free || nodes[i].choiceOption)).length;
  const name = (st) => st.guideTitle || st.title;
  const endgame = (st) => /Endgame/.test(st.tier || st.title || '');
  const res = { filled: 0, leftOut: smallFix(b) };
  // stages the guide makes another ascendancy (only while the guide still leaves them blank)
  for (const lo of fx.leaveOut || []) {
    const k = (b.stages || []).findIndex((st) => st.title === lo.title && !ascOf(st).length);
    if (k < 0) continue;
    b.stages.splice(k, 1);
    b.ascLeftOut = (b.ascLeftOut || []).filter((x) => x.title !== lo.title).concat([{ title: lo.title, why: lo.why }]);
    res.leftOut++;
  }
  const stages = b.stages || [];
  const first = stages.findIndex((st) => ascOf(st).length);
  let addTo = () => [];
  if (first >= 0) {
    const nb = {};                                   // the ascendancy's own links, both ways
    for (const n of Object.values(nodes)) {
      if (n.asc !== b.ascId) continue;
      for (const [to] of n.out || []) {
        if (!nodes[to] || nodes[to].asc !== b.ascId) continue;
        (nb[n.id] = nb[n.id] || []).push(to); (nb[to] = nb[to] || []).push(n.id);
      }
    }
    const start = Object.values(nodes).find((n) => n.asc === b.ascId && n.kind === 'ascstart');
    addTo = (st, names) => {
      const added = [];
      for (const nm of names) {
        const goal = Object.values(nodes).find((n) => n.asc === b.ascId && n.name === nm && (n.kind === 'notable' || n.choiceOption));   // (an option under a "choose one" notable is a small one)
        const held = new Set(ascOf(st));
        if (!goal || held.has(goal.id)) continue;
        // the shortest way from what the stage holds (or the ascendancy's start) to the notable
        const from = new Map(), seen = new Set([...held, start && start.id].filter(Boolean));
        let q = [...seen], hit = null;
        while (q.length && !hit) {
          const next = [];
          for (const a of q) for (const c of nb[a] || []) {
            if (seen.has(c)) continue;
            seen.add(c); from.set(c, a); next.push(c);
            if (c === goal.id) hit = c;
          }
          q = next;
        }
        if (!hit) continue;
        const pathIds = [];
        for (let c = hit; c != null && !held.has(c) && !(start && c === start.id); c = from.get(c)) pathIds.unshift(c);
        if (cost([...held]) + cost(pathIds) > ASC_POINTS) continue;
        for (const id of pathIds) st.alloc.push([id, 0]);
        st.ascendancyOrder.push(nm);
        added.push(nm);
      }
      return added;
    };
    // a stage the guide leaves points short in, whose own words name the notable for them (25 Dec 2026)
    for (const [title, names] of Object.entries(fx.fill || {})) {
      const st = stages.find((s) => s.title === title) || stages.find((s) => own(title) && own(s.title) === own(title));
      if (!st || st.ascFrom || !ascOf(st).length) continue;
      st.ascendancyOrder = st.ascendancyOrder || [];
      const added = addTo(st, names);
      if (!added.length) continue;
      st.ascFill = added;
      if (st.counts) st.counts.ascendancy = ascOf(st).length;
      res.filled++;
    }
    for (let i = first + 1; i < stages.length; i++) {
      const st = stages[i];
      if (ascOf(st).length || st.ascFrom || !endgame(st)) continue;
      const want = fx.from && fx.from[st.title];
      let src = want ? stages.find((s) => s.title === want && ascOf(s).length) : null;
      if (!src) {
        let best = -1;
        const late = stages.some((s) => endgame(s) && !s.ascFrom && ascOf(s).length);
        stages.forEach((s, j) => {
          if (j === i || s.ascFrom || (late && !endgame(s))) return;
          const n = ascOf(s).length;
          if (!n) return;
          const bn = best < 0 ? -1 : ascOf(stages[best]).length;
          if (n > bn || (n === bn && Math.abs(j - i) < Math.abs(best - i))) best = j;
        });
        src = stages[best];
      }
      const ids = ascOf(src);
      const mode = new Map((src.alloc || []).map(([id, m]) => [id, m]));
      for (const id of ids) st.alloc.push([id, mode.get(id) || 0]);
      st.ascendancyOrder = (src.ascendancyOrder || []).slice();
      if (src.ascendancyOrderNote) st.ascendancyOrderNote = src.ascendancyOrderNote;
      const added = addTo(st, fx.add || []);
      if (st.counts) st.counts.ascendancy = ascOf(st).length;
      st.ascFrom = { stage: name(src), added, points: cost(ascOf(st)) };
      res.filled++;
    }
  }
  // a stage whose guide spends more than the game's 8 points (the ascendancy audit, 13 Dec 2026: one Chronomancer
  // stage, 9): small passives at a branch's end, leading to no notable taken, come off until it fits; nothing else is
  // touched (if that is not enough, it stays as the guide has it)
  if (first >= 0) {
    const s0 = (Object.values(nodes).find((n) => n.asc === b.ascId && n.kind === 'ascstart') || {}).id;
    const links = (id) => [...(nodes[id].out || []).map(([to]) => to), ...Object.values(nodes).filter((n) => (n.out || []).some(([to]) => to === id)).map((n) => n.id)];
    for (const st of stages) {
      let held = new Set(ascOf(st));
      if (cost([...held]) <= ASC_POINTS) continue;
      const off = [];
      let more = true, branch = false;
      while (more && cost([...held]) > ASC_POINTS) {
        more = false;
        for (const id of held) {
          if (nodes[id].kind !== 'small' || links(id).filter((c) => held.has(c) || c === s0).length > 1) continue;
          held.delete(id); off.push(id); more = true;
          break;
        }
      }
      // a notable no later stage takes, at the end of its branch, with the small passives that only lead to it (the redraw had to add
      // those to join it): when leaving out just one such notable is enough, it goes (26 Dec 2026: a levelling step with 10 of 8)
      if (cost([...held]) > ASC_POINTS) {
        const later = new Set(stages.slice(stages.indexOf(st) + 1).flatMap(ascOf)), ways = [];
        for (const id of held) {
          if (nodes[id].kind === 'small' || later.has(id) || !later.size) continue;
          const left = new Set(held), gone = [];
          const end = (x) => links(x).filter((c) => left.has(c) || c === s0).length <= 1;
          if (!end(id)) continue;
          left.delete(id); gone.push(id);
          for (let x; (x = [...left].find((y) => nodes[y].kind === 'small' && end(y) && links(y).some((c) => gone.includes(c))));) { left.delete(x); gone.push(x); }
          if (cost([...left]) <= ASC_POINTS) ways.push(gone);
        }
        if (ways.length === 1) { for (const x of ways[0]) { held.delete(x); off.push(x); } branch = true; }
      }
      if (!off.length || cost([...held]) > ASC_POINTS) continue;
      st.alloc = st.alloc.filter(([i]) => !off.includes(i));
      if (st.counts) st.counts.ascendancy = ascOf(st).length;
      st.ascTrimmed = { from: cost([...held]) + cost(off), off: off.map((i) => nodes[i].name), ...(branch ? { branch: true } : {}) };
    }
  }
  // a level 90+ stage with points left over, where another stage of the guide holds all it takes and spends the full 8: the rest comes
  // from the nearest such stage (27 Dec 2026: 25 stages, one with 0 of 8 and one with 3 of 8, unusable as they stood). Early Maps stages
  // stay as they are: there the last trial may still lie ahead. After the stages that spend too much are cut back: one cut back to 8 is a stage
  // to take from, and was one only when this ran a second time. fx.open: stages where no such stage fits
  if (first >= 0) stages.forEach((st, i) => {
    const has = ascOf(st), left = ASC_POINTS - cost(has);
    if (left <= 0 || st.ascFrom || !/^(Late Endgame|Min-Maxed)/.test(st.title || '') || (fx.open || []).includes(st.title)) return;
    const full = stages.map((s, j) => ({ s, j, ids: ascOf(s) })).filter((x) => x.j !== i && !x.s.ascTop && cost(x.ids) === ASC_POINTS && has.every((id) => x.ids.includes(id)))
      .sort((x, y) => Math.abs(x.j - i) - Math.abs(y.j - i) || x.j - y.j)[0];
    if (!full) return;
    const more = full.ids.filter((id) => !has.includes(id));
    for (const id of more) st.alloc.push([id, 0]);
    for (const id of more) { const o = (full.s.choices || {})[id]; if (o !== undefined) st.choices = { ...(st.choices || {}), [id]: o }; }
    const names = more.map((id) => nodes[id]).filter((n) => n.kind !== 'small' || n.choiceOption).map((n) => n.name);
    st.ascendancyOrder = (st.ascendancyOrder || []).concat(names.filter((nm) => !(st.ascendancyOrder || []).includes(nm)));
    if (st.counts) st.counts.ascendancy = ascOf(st).length;
    st.ascTop = { stage: name(full.s), had: ASC_POINTS - left, names: names.length ? names : more.map((id) => nodes[id].name) };
    res.filled++;
  });
  // the note, from what is filled and left out now (so a second run writes the same)
  for (const st of stages) if (st.ascFrom) st.ascFrom.points = cost(ascOf(st));
  b.problems = (b.problems || []).filter((p) => !p.startsWith(ASC_NOTE));
  const groups = new Map();
  for (const st of stages) {
    if (!st.ascFrom) continue;
    const key = JSON.stringify([st.ascFrom.stage, st.ascFrom.added, st.ascFrom.points]);
    groups.set(key, (groups.get(key) || []).concat([name(st)]));
  }
  for (const [key, list] of groups) {
    const [src, added, points] = JSON.parse(key);
    const q = list.map((s) => (s.includes('"') ? s : `"${s}"`)).join(' and ');
    b.problems.push(ASC_NOTE + `the guide gives none in ${q}, so ${list.length > 1 ? 'they take' : 'it takes'} the passives of "${src}"` +
      (added.length ? `, plus ${added.join(' and ')} (${fx.why || 'the guide names it'})` : '') +
      (points < ASC_POINTS ? ` (${points} of the ${ASC_POINTS} points: the most the guide shows)` : ''));
  }
  for (const st of stages) if (st.ascTop) b.problems.push(ASC_NOTE + `the guide spends only ${st.ascTop.had} of the ${ASC_POINTS} points in "${name(st)}"; the rest (${st.ascTop.names.join(' and ')}) is taken from "${st.ascTop.stage}"`);
  const filled = stages.filter((st) => st.ascFill);
  const opt = filled.length && filled.every((st) => st.ascFill.every((nm) => Object.values(nodes).some((n) => n.asc === b.ascId && n.name === nm && n.choiceOption)));
  if (opt) b.problems.push(ASC_NOTE + `the guide's tree takes a "choose one" passive in ${filled.map((st) => `"${name(st)}"`).join(' and ')} without saying which: ${[...new Set(filled.flatMap((st) => st.ascFill))].join(' and ')}, by its own words ("${fx.says}")`);
  else if (filled.length) b.problems.push(ASC_NOTE + `the guide's tree leaves the last two points of ${filled.map((st) => `"${name(st)}"`).join(' and ')} open, and its words say where they go ("${fx.says}"): ${[...new Set(filled.flatMap((st) => st.ascFill))].join(' and ')} added${fx.needs ? ` (${fx.needs})` : ''}`);
  b.problems = b.problems.filter((p) => !p.startsWith(SMALL_NOTE));
  for (const st of stages) {
    if (st.ascTrimmed && st.ascTrimmed.branch) b.problems.push(ASC_NOTE + `joined up on this patch's tree, "${name(st)}" takes ${st.ascTrimmed.from} points, the game gives ${ASC_POINTS}: ${[...st.ascTrimmed.off].join(' and ')} ${st.ascTrimmed.off.length > 1 ? 'are' : 'is'} left out, as no later step takes the notable`);
    else if (st.ascTrimmed) b.problems.push(ASC_NOTE + `the guide spends ${st.ascTrimmed.from} points in "${name(st)}", the game gives ${ASC_POINTS}: ` +
      `${st.ascTrimmed.off.join(' and ')}, at the end of a branch and leading to nothing taken, ${st.ascTrimmed.off.length > 1 ? 'are' : 'is'} left out`);
  }
  for (const lo of b.ascLeftOut || []) b.problems.push((lo.small ? SMALL_NOTE : ASC_NOTE) + `its stage "${lo.title}" is left out: ${lo.why}`);
  return res;
}

function ascFixes({ data, dir, site, slugs, write, log }) {
  const file = path.join(data, 'build_fixes', 'ascendancy.json');
  const treeFile = path.join(site || path.join(dir, '..'), 'data', 'tree.json');
  if (!fs.existsSync(treeFile)) return;
  const fixes = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).builds || {} : {};
  const nodes = {};
  for (const n of shared(treeFile).nodes) nodes[n.id] = n;
  const ixFile = path.join(dir, 'index.json');
  let index = null;
  const res = { builds: 0, filled: 0, leftOut: 0 };
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json') || f === 'index.json') continue;
    const slug = f.slice(0, -5);
    if (slugs && !slugs.has(slug)) continue;
    const bf = path.join(dir, f);
    const before = fs.readFileSync(bf, 'utf8');
    const b = JSON.parse(before);
    if (!b.ascId || !Array.isArray(b.stages)) continue;
    const was = JSON.stringify(b);
    const r = ascFix(b, fixes[slug] || {}, nodes);
    if (JSON.stringify(b) === was) continue;
    res.builds++; res.filled += r.filled; res.leftOut += r.leftOut;
    write(bf, b);
    if (r.leftOut && fs.existsSync(ixFile)) {
      index = index || JSON.parse(fs.readFileSync(ixFile, 'utf8'));
      const e = index.find((x) => x.slug === slug);
      if (e && e.stages) e.stages = b.stages.map((s) => s.title);
    }
  }
  if (index) write(ixFile, index);
  log(`build fixes: ascendancy filled in ${res.filled} stages, ${res.leftOut} left out, in ${res.builds} builds`);
}

// A stage of our own for a build whose guide leaves a step out, and the quest picks its author writes down:
// data/build_fixes/more_stages.json, { builds: { slug: { stages: [{ before: "<the guide's own stage name>", stage }],
// quest: { "<stage name>": "lines" }, titles: { "<stage name>": "the title to show" } (levels the guide's text gives, where
// our bands, which go by the tree's size, say another) } } }. First of all steps, so the stage gets every fix the guide's own ones do.
const TIER_NAMES = ['Level 1 to 21', 'Level 22 to 36', 'Level 36 to 65', 'Early Endgame (65 - 85)', 'Late Endgame (90+)', 'Min-Maxed Endgame'];
function moreStages({ data, dir, slugs, write, log }) {
  const file = path.join(data, 'build_fixes', 'more_stages.json');
  if (!fs.existsSync(file)) return;
  let put = 0;
  for (const [slug, fx] of Object.entries(JSON.parse(fs.readFileSync(file, 'utf8')).builds || {})) {
    if (slugs && !slugs.has(slug)) continue;
    const bf = path.join(dir, `${slug}.json`);
    if (!fs.existsSync(bf)) continue;
    const b = JSON.parse(fs.readFileSync(bf, 'utf8')), was = JSON.stringify(b);
    const named = (t) => b.stages.findIndex((st) => st.title === t || st.guideTitle === t || (st.title || '').endsWith(`: ${t}`) || (st.title || '').endsWith(`(${t})`));
    for (const m of fx.stages || []) {
      if (b.stages.some((st) => st.id === m.stage.id)) continue;
      const at = named(m.before);
      b.stages.splice(at < 0 ? b.stages.length : at, 0, { ...structuredClone(m.stage), ...((fx.drop || []).includes(m.before) ? { insteadOf: m.before } : {}) }); put++;
    }
    // the guide's stages ours take the place of go, with every note about them
    for (const t of fx.drop || []) {
      const i = b.stages.findIndex((st) => st.guideTitle === t && !(fx.stages || []).some((m) => m.stage.id === st.id));
      if (i < 0) continue;
      const [gone] = b.stages.splice(i, 1);
      b.problems = (b.problems || []).filter((p) => !String(p).includes(`"${gone.title}"`) && !String(p).includes(`"${t}"`));
    }
    if (fx.note) b.problems = (b.problems || []).filter((p) => p === fx.note || String(p).slice(0, 60) !== fx.note.slice(0, 60));
    if (fx.note && !(b.problems || []).includes(fx.note)) b.problems = [...(b.problems || []), fx.note];
    for (const [t, lines] of Object.entries(fx.quest || {})) { const i = named(t); if (i >= 0) b.stages[i].quest = { lines }; }
    for (const [t, title] of Object.entries(fx.titles || {})) { const i = named(t); if (i >= 0) b.stages[i].title = title; }
    // its level range, as every guide stage has it: the loot filter and the class guides go by it (23 Dec 2026)
    for (const st of b.stages) if (!st.tier) st.tier = TIER_NAMES.find((n) => String(st.title).startsWith(n));
    if (JSON.stringify(b) === was) continue;
    write(bf, b);
    const ixFile = path.join(dir, 'index.json');
    if (fs.existsSync(ixFile)) {
      const ix = JSON.parse(fs.readFileSync(ixFile, 'utf8')), e = ix.find((x) => x.slug === slug);
      if (e) { e.stages = b.stages.map((st) => st.title); write(ixFile, ix); }
    }
  }
  if (put) log(`build fixes: ${put} stages of our own put in`);
}

// the weapon set a guide's stage fights with, where it is the second (tools/weapon_set_pick.py, where the why is). Before the steps
// that look at the points: a passive taken for the other set gives nothing
function weaponSets({ data, dir, slugs, write, log }) {
  const file = path.join(data, 'build_fixes', 'weapon_sets.json');
  if (!fs.existsSync(file)) return;
  let n = 0;
  const doc = JSON.parse(fs.readFileSync(file, 'utf8')), sets = { ...(doc.builds || {}) };
  // (and the steps a person read out of the guide's words, where no skill carries a set: 30 Dec 2026, 13 builds were worked out with the wrong weapon)
  for (const [slug, h] of Object.entries(doc.hand || {})) sets[slug] = [...(sets[slug] || []), ...h.steps];
  for (const [slug, names] of Object.entries(sets)) {
    const bf = path.join(dir, `${slug}.json`);
    if ((slugs && !slugs.has(slug)) || !fs.existsSync(bf)) continue;
    const b = JSON.parse(fs.readFileSync(bf, 'utf8'));
    let put = 0;
    for (const st of b.stages || []) if (!st.weaponSet && (names.includes(st.title) || (own(st.title) && names.includes(own(st.title))))) { st.weaponSet = 2; put++; }
    if (put) { n += put; write(bf, b); }
  }
  if (n) log(`build fixes: ${n} stages worked out with weapon set II`);
  // the same weapon in both sets, where the guide's words say so and its gear list shows set I only (25 Dec 2026): the points of
  // set II had no weapon to work with. Every stage with such points and nothing in set II gets its set I weapons there too.
  for (const [slug, fx] of Object.entries(JSON.parse(fs.readFileSync(file, 'utf8')).both || {})) {
    const bf = path.join(dir, `${slug}.json`);
    if ((slugs && !slugs.has(slug)) || !fs.existsSync(bf)) continue;
    const b = JSON.parse(fs.readFileSync(bf, 'utf8')), was = JSON.stringify(b), on = [];
    for (const st of b.stages || []) {
      const g = st.gear || [];
      if (st.bothSets) st.gear = g.filter((x) => !/\(Weapon Set II\)$/.test(x.slot || ''));
      else if (g.some((x) => /\(Weapon Set II\)$/.test(x.slot || ''))) continue;
      delete st.bothSets;
      const one = (st.gear || []).filter((x) => /\(Weapon Set I\)$/.test(x.slot || ''));
      if (!one.length || !(st.alloc || []).some(([, m]) => m === 2)) continue;
      st.gear.splice(st.gear.indexOf(one[one.length - 1]) + 1, 0, ...one.map((x) => ({ ...structuredClone(x), slot: x.slot.replace('Set I)', 'Set II)') })));
      st.bothSets = true; on.push(`"${st.guideTitle || st.title}"`);
    }
    b.problems = (b.problems || []).filter((p) => !String(p).startsWith(BOTH_NOTE));
    if (on.length) b.problems.push(`${BOTH_NOTE}${fx.why || 'the guide locks them to both weapon sets'}, so they are shown in both (${on.join(', ')}). ${fx.how}`);
    if (JSON.stringify(b) !== was) write(bf, b);
  }
}

// the builds in a folder: its index.json, or (a test's folder, one build being imported) the files themselves
const slugsIn = (dir) => {
  const ix = path.join(dir, 'index.json');
  return fs.existsSync(ix) ? JSON.parse(fs.readFileSync(ix, 'utf8')) : fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => ({ slug: f.slice(0, -5) }));
};

// the guide's step notes: words changed by hand (data/build_fixes/step_notes.json), and lines that say nothing here (a rule, a bare
// link, a chat command of the author's stream)
const EMPTY_LINE = /^(?:[-_=~*\u2014\u2015\u2500\u2501\u2550.\s]{3,}|(?:https?:\/\/|www\.)\S+|![A-Za-z]\w*)$/;
// little pictures and the signs guides put before a line (a digit in a box is "1.", a wedge between words "->", arrows stay), with one of the spaces round them
const PICTURE = /( ?)(?:(?![\u2190-\u21FF\u00A9\u00AE\u2122])\p{Extended_Pictographic}|[\u25B2\u25B8\u200B\uFE0F\u20E3])+( ?)/gu;
const noPicture = (m, a, b, at, all) => (a && b ? ' ' : at === 0 || all[at - 1] === '\n' ? '' : a + b);
function stepNotes({ data, dir, slugs, write }) {
  const file = path.join(data, 'build_fixes', 'step_notes.json');
  const fx = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).builds : {};
  for (const e of slugsIn(dir)) {
    if (slugs && !slugs.has(e.slug)) continue;
    const f = path.join(dir, `${e.slug}.json`);
    if (!fs.existsSync(f)) continue;
    const b = JSON.parse(fs.readFileSync(f, 'utf8'));
    let n = 0;
    for (const st of b.stages || []) {
      if (typeof st.note !== 'string' || !st.note) continue;
      let t = st.note;
      const rules = () => { for (const [was, now, only] of fx[e.slug] || []) if (!only || only === st.title) t = t.split(was).join(now); };
      rules();
      t = t.replace(/(\d)\uFE0F?\u20E3(?= )/g, '$1.').replace(/(\S) ?\u25B6\uFE0F? ?(?=\S)/g, '$1 -> ').replace(PICTURE, noPicture);
      t = t.split('\n').filter((l) => !l.trim() || !EMPTY_LINE.test(l.trim())).join('\n').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
      rules();      // (once more: a blank at a line's end kept one from fitting on a first make)
      if (t !== st.note) { st.note = t; n++; }
    }
    if (n) write(f, b);
  }
}

// The guides' step notes in our own words, written by hand (data/build_fixes/own_notes.json; 31 Dec 2026: 270 notes stood here word for
// word). A note is known by a fingerprint of the guide's text, so a guide that changes its note shows the new one until it is written
// again (tools/test_own_notes.mjs tells). The lines level_check.js adds stay under it.
const noteBody = (n) => String(n || '').split('\n').filter((l) => !MINE.test(l)).join('\n').trim();
const noteKey = (n) => require('crypto').createHash('sha1').update(noteBody(n).toLowerCase().replace(/[^a-z0-9%+]+/g, ' ').trim()).digest('hex').slice(0, 12);
function ownNotes({ data, dir, slugs, write }) {
  const file = path.join(data, 'build_fixes', 'own_notes.json');
  const all = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).builds : {};
  for (const [slug, steps] of Object.entries(all)) {
    const f = path.join(dir, `${slug}.json`);
    if ((slugs && !slugs.has(slug)) || !fs.existsSync(f)) continue;
    const b = JSON.parse(fs.readFileSync(f, 'utf8')), known = new Map(Object.values(steps).map((x) => [x.was, x.note]));
    let n = 0;
    for (const st of b.stages || []) {
      // a step whose guide has no note of its own: ours, told by the step's name ("add"; 31 Dec 2026: a build whose guide is one long text)
      const own = noteBody(st.note) ? known.get(noteKey(st.note)) : ((steps[st.title] || {}).add && steps[st.title].note);
      if (!own) continue;
      st.note = [own, ...String(st.note || '').split('\n').filter((l) => MINE.test(l))].join('\n'); n++;
    }
    if (n) write(f, b);
  }
}

// "Pick one" passives a step takes with no option named (25 Dec 2026: 50 builds; a Deadeye without Point Blank read a fifth low).
// In this order: the option the guide's words name (data/build_fixes/choice_picks.json); the only one whose skill the step uses;
// the one all other steps of the build with that passive take, which is said in a note.
const CHOICE_NOTE = '"pick one" passives with no option in the guide for that step, taken from its other steps: ';
function choicePicks({ data, dir, site, slugs, write }) {
  const file = path.join(data, 'build_fixes', 'choice_picks.json');
  const named = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).builds : {};
  const tree = shared(path.join(site || path.join(dir, '..'), 'data', 'tree.json'));
  const many = new Map(tree.nodes.filter((n) => (n.variants || []).length).map((n) => [n.id, n]));
  for (const e of slugsIn(dir)) {
    if (slugs && !slugs.has(e.slug)) continue;
    const f = path.join(dir, `${e.slug}.json`);
    if (!fs.existsSync(f)) continue;
    const b = JSON.parse(fs.readFileSync(f, 'utf8')), open = [], said = [];
    let n = 0;
    const put = (st, p, o) => { st.choices = { ...(st.choices || {}), [p]: o }; n++; };
    for (const st of b.stages || []) for (const [id] of st.alloc || []) {
      const node = many.get(id);
      if (!node || (st.choices || {})[id] !== undefined) continue;
      const own = ((named[e.slug] || {})[st.title] || {})[id];
      const uses = new Set((st.gems || []).map((g) => g.skill));
      const by = node.variants.filter((v) => (v.stats || []).some((s) => { const m = /^Grants Skill: (?:Level \d+ )?(.+)$/.exec(s); return m && uses.has(m[1].trim()); }));
      if (own) {
        put(st, id, own);
        // the options not taken give no skill (26 Dec 2026: a guide lists the banners of two, the passive grants one)
        const gives = (v) => (v.stats || []).map((s) => (/^Grants Skill: (?:Level \d+ )?(.+)$/.exec(s) || [])[1]).filter(Boolean).map((s) => s.trim());
        const mine = new Set(node.variants.filter((v) => v.id === own).flatMap(gives)), not = new Set(node.variants.filter((v) => v.id !== own).flatMap(gives).filter((s) => !mine.has(s)));
        if (mine.size) st.gems = (st.gems || []).filter((g) => !not.has(g.skill));
      } else if (by.length === 1) put(st, id, by[0].id); else open.push([st, node]);
    }
    const found = open.map(([st, node]) => [st, node, [...new Set(b.stages.filter((x) => (x.alloc || []).some((a) => a[0] === node.id)).map((x) => (x.choices || {})[node.id]).filter((x) => x !== undefined))]]);
    for (const [st, node, all] of found) {
      const v = all.length === 1 && node.variants.find((x) => x.id === all[0]);
      if (v) { put(st, node.id, v.id); said.push(`${node.name}: ${v.name} ("${st.title}")`); }
    }
    // (what an earlier run said stays: its picks are in the build, so this run does not find them again)
    if (said.length) {
      const old = (b.problems || []).find((p) => String(p).startsWith(CHOICE_NOTE)), line = CHOICE_NOTE + [...new Set([...(old ? old.slice(CHOICE_NOTE.length).split('; ') : []), ...said])].join('; ');
      b.problems = old ? b.problems.map((p) => (p === old ? line : p)) : [...(b.problems || []), line];
    }
    if (n) write(f, b);
  }
}

// How many of a minion a guide runs, from its own words, and how many of its main spectre its Spirit is enough for when the guide
// puts all the rest there (25 Dec 2026: a build with ten Chaos Zealots showed the damage of one). data/build_fixes/minion_counts.json
const MINION_NOTE = 'How many of each minion the damage counts, from the guide\'s own numbers and the Spirit of its gear: ';
const ONE_EACH = 'The guide does not say how many of each minion to summon, so the damage counts one of each. The last step still has about ';
function minionCounts({ data, dir, slugs, write }) {
  const file = path.join(data, 'build_fixes', 'minion_counts.json');
  const D = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}, all = D.builds || {};
  for (const [slug, steps] of Object.entries(all)) {
    const f = path.join(dir, `${slug}.json`);
    if ((slugs && !slugs.has(slug)) || !fs.existsSync(f)) continue;
    const b = JSON.parse(fs.readFileSync(f, 'utf8'));
    let n = 0;
    for (const st of b.stages || []) for (const g of st.gems || []) {
      const c = (steps[st.title] || {})[g.skill];
      if (c > 1 && g.count !== c) { g.count = c; n++; }
    }
    const last = Object.entries(steps[((b.stages || []).at(-1) || {}).title] || {}).map(([k, c]) => `${c} ${k.replace(/^Spectre: /, '')}`).join(', ');
    const said = last ? `${MINION_NOTE}${last} in the last step.` : '', ps = [...(b.problems || [])], at = ps.findIndex((p) => p.startsWith(MINION_NOTE));
    ps.splice(at < 0 ? ps.length : at, at < 0 ? 0 : 1, ...(said ? [said] : []));      // (in its own place, so a repeat run gives the same order)
    if (JSON.stringify(ps) !== JSON.stringify(b.problems || [])) { b.problems = ps; n++; }
    if (n) write(f, b);
  }
  // a guide that never says how many: one of each is counted, and a build with 418 Spirit left over looked as if it were a mistake
  for (const [slug, free] of Object.entries(D.one_each || {})) {
    const f = path.join(dir, `${slug}.json`);
    if ((slugs && !slugs.has(slug)) || !fs.existsSync(f)) continue;
    const b = JSON.parse(fs.readFileSync(f, 'utf8')), said = `${ONE_EACH}${free} Spirit free: summon more of the ones you use for damage, and its real damage is higher than shown.`;
    const ps = [...(b.problems || [])], at = ps.findIndex((p) => p.startsWith(ONE_EACH));
    ps.splice(at < 0 ? ps.length : at, at < 0 ? 0 : 1, said);
    if (JSON.stringify(ps) !== JSON.stringify(b.problems || [])) { b.problems = ps; write(f, b); }
  }
}

function buildFixes({ data, dir, site = null, slugs = null, write, log = () => {} }) {
  const file = path.join(data || '', 'build_fixes', 'attr_picks.json');
  const res = { builds: 0, picks: 0, skipped: 0 };
  if (!data) return res;
  // trigger gems back to the guide's own first, so every step below sees them (meta_swap.js puts ours in again at the end)
  rankUndo({ dir, slugs, write });
  stepNotes({ data, dir, slugs, write });
  moreStages({ data, dir, slugs, write, log });
  monsterUndo({ dir, slugs, write });
  dupUndo({ dir, slugs, write });
  metaUndo({ dir, slugs, write });
  weaponSets({ data, dir, slugs, write, log });
  attrStepsUndo({ data, dir, slugs, write });
  attrOpenUndo({ dir, slugs, write });
  if (fs.existsSync(file)) attrFixes(file, { dir, slugs, write, log }, res);
  // after the attribute picks, so the notes come in the same order on a first make and on a repeat run
  ascFixes({ data, dir, site, slugs, write, log });
  // after it: a step that borrows its ascendancy passives has none to pick for before (25 Dec 2026: 7 steps stayed open)
  choicePicks({ data, dir, site, slugs, write });
  fillIns({ data, dir, slugs, write, log });
  gemNames({ dir, site, slugs, write, log, stageLevel });
  // a skill listed more times than a character can have it, cut back (dup_skill.js): once the names are the game's,
  // before the support steps, so they see the skills the character can have
  dupSkills({ data, dir, slugs, write, log });
  // after the names are the game's, so 'from' matches
  supportSwaps({ data, dir, site, slugs, write, log });
  // the skill an Absent, Portent or Lament Amulet grants, as a line of the amulet (amulet_skill.js)
  amuletSkills({ data, dir, slugs, slugsIn, write });
  gearNames({ data, dir, slugs, write, log });
  gearWords({ data, dir, slugs, write, log });
  runeTidy({ dir, site, slugs, write, log });
  // a rune 1.0 took out makes room for one that can be had (rune_swap.js)
  runeSwap({ data, dir, site, slugs, write, log });
  // jewels the guide shows with no socket into empty ones, before the jewels are looked at (jewel_homes.js)
  looseJewels({ dir, site, slugs, write });
  // before the 1.0 renames: a guide's "Steeltoe Boots" becomes "Studded Boots" there, the name of a retired base before 1.0
  retiredBases({ data, dir, site, slugs, write, log });
  // last: old copies of uniques brought to their 1.0 lines, bases 1.0 renamed (uniques_1_0.js)
  uniques1_0({ dir, site, slugs, write, log });
  // after it, so its note comes after the others on a first make as on a repeat run
  ascGone({ dir, site, slugs, write, log });
  // lines 1.0 jewels cannot have (jewels_1_0.js)
  jewels1_0({ dir, site, slugs, write, log });
  // the guide's jewels into sockets its tree takes, before the points are looked at: a socket with a jewel is worth its point
  jewelHomes({ dir, site, slugs, write, log });
  // a levelling step the guide fights with empty hands takes Hollow Palm Technique (level_check.js)
  emptyHands({ dir, site, slugs, write });
  // points on passives that do nothing here moved to ones that measure better (tree_swap.js)
  treeSwaps({ data, dir, site, slugs, write, log });
  // then weak passives swapped for stronger ones in reach (the same file, data/build_fixes/tree_better.json)
  treeSwaps({ data, dir, site, slugs, write, log }, 'better');
  if (looseJewels({ dir, site, slugs, write })) jewels1_0({ dir, site, slugs, write, log });      // (one whose socket went, into another)
  // the notes of the two before are told from the tree as it is now (30 Dec 2026: 9 builds named jewels a later step had taken out again)
  treeSwaps({ data, dir, site, slugs, write, log: () => {} });
  jewelHomes({ dir, site, slugs, write, log: () => {} });
  looseNote({ dir, site, slugs, write });
  // once more: uniques and jewels the steps since then brought in have older words too (27 Dec 2026: a fresh import kept them until a second run)
  gearWords({ data, dir, slugs, write, log });
  // rare gear with modifiers 1.0 took off, or more than it gives (gear_lines_1_0.js), once every base and wording is 1.0's
  gearLines1_0({ data, dir, slugs, write, log, stageLevel });
  // twice: a line it gives the game's words can only then be seen to be higher than 1.0 gives (30 Dec 2026: 6 builds of a fresh import)
  gearLines1_0({ data, dir, slugs, write, log, stageLevel });
  gearOpen({ data, dir, slugs, write, log });
  // an attribute pick of ours on a passive those points left: its note goes, on a first make as on a repeat run (26 Dec 2026: 3 builds)
  if (fs.existsSync(file)) attrGone(file, { dir, slugs, write });
  // trigger gems measured better on the build (meta_swap.js), after every other step so its note comes last both times
  metaSwaps({ data, dir, slugs, write, log });
  // the beasts and spectres the guide uses, by name (monster_names.js): after every step that looks a gem up by its own name
  monsterNames({ data, dir, site, slugs, write, log });
  // how many of a minion the guide runs: after the names, which it is found by
  minionCounts({ data, dir, slugs, write });
  // the repeated skills' note (dup_skill.js), after the other steps' notes both times
  dupNote({ data, dir, slugs, write });
  // a campaign step's supports in the rank that drops by then (level_check.js), before the steps that look at the finished build
  rankDown({ dir, site, slugs, write });
  // supports that do nothing in the finished build, told in its notes (after every step that changes the supports), then skill gems and
  // passives that do nothing: ours taken out, the rest named (idle_check.js). A skill taken out changes how many supports of a colour
  // the rest may have, so the first is told again (25 Dec 2026: a level 90 step kept a note that was no longer true)
  idleNote({ data, dir, site, slugs, write, log });
  idleCheck({ data, dir, site, slugs, write, log });
  idleNote({ data, dir, site, slugs, write, log });
  // the other rules our own builds are made with, told the same way (support_works.js advice())
  adviceNote({ data, dir, site, slugs, write, log });
  // the points each stage says it takes, counted once more: not every step above that moves a passive does (24 Dec 2026: 10 stages
  // of 6 builds said one more or less)
  recount({ dir, site, slugs, write });
  // the +5 picks the guide leaves open in a step and settles in its others, once the picks of all steps are final
  attrOpen({ data, dir, site, slugs, write, log });
  // a step's own +5 picks, and the jewel sockets it leaves empty, once its passives are settled
  attrSteps({ data, dir, slugs, write, log });
  emptySockets({ dir, site, slugs, write, log });
  loneNotables({ dir, site, slugs, write, log });
  // what a campaign step shows that its level cannot have yet, and a respec, in the step's note
  levelNotes({ dir, site, slugs, write });
  // passives taken for free that nothing the step lists gives (free_note.js)
  freeNote({ dir, site, slugs, write, log });
  // the very last: the notes brought in line with what the steps above made (note_tidy.js)
  noteTidy({ dir, site, slugs, write, log });
  // the guides' own sentences in our words (own_notes.json), once nothing changes a note any more
  ownNotes({ data, dir, slugs, write });
  // the name the page shows for a step whose own name says nothing (step_names.js)
  stepNames({ data, dir, slugs, write, log });
  runeTextKept({ dir, slugs, write });
  // the two notes on the gear come last, on a first make as on a repeat run (29 Dec 2026: 87 builds had them in another place)
  gearNotesLast({ dir, slugs, write });
  return res;
}
// The text of an item kept from before our rune (rune_swap.js pobWas) gets what the later steps changed in it: only its runes are the
// guide's own (30 Dec 2026: a repeat run took the old text back, and two items had a line again that 1.0 does not give).
function runeTextKept({ dir, slugs, write }) {
  const isRune = (l) => /^(Rune: |\{enchant\}\{rune\}|Implicits: )/.test(l), stat = (L) => L.filter((l) => l.startsWith('{enchant}{rune}')).length;
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json') || f === 'index.json' || (slugs && !slugs.has(f.slice(0, -5)))) continue;
    const file = path.join(dir, f), b = JSON.parse(fs.readFileSync(file, 'utf8'));
    let n = 0;
    for (const st of b.stages || []) for (const g of st.gear || []) {
      if (typeof g.pobWas !== 'string' || typeof g.pob !== 'string') continue;
      const was = g.pobWas.split('\n'), now = g.pob.split('\n'), im = now.find((l) => l.startsWith('Implicits: '));
      const names = was.filter((l) => l.startsWith('Rune: ')), lines = was.filter((l) => l.startsWith('{enchant}{rune}'));
      const at = now.findIndex((l) => l.startsWith('Rune: '));
      if (at < 0 || !im || names.length !== now.filter((l) => l.startsWith('Rune: ')).length) continue;
      const out = [];
      now.forEach((l, i) => {
        if (i === at) out.push(...names);
        if (l === im) out.push(`Implicits: ${+im.slice(11) - stat(now) + lines.length}`, ...lines);
        if (!isRune(l)) out.push(l);
      });
      if (out.join('\n') !== g.pobWas) { g.pobWas = out.join('\n'); n++; }
    }
    if (n) write(file, b);
  }
}
function gearNotesLast({ dir, slugs, write }) {
  const last = [GEAR_NOTE, ROOM_NOTE], at = (p) => last.findIndex((n) => String(p).startsWith(n));
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json') || f === 'index.json' || (slugs && !slugs.has(f.slice(0, -5)))) continue;
    const file = path.join(dir, f), b = JSON.parse(fs.readFileSync(file, 'utf8')), p = b.problems || [];
    const now = [...p.filter((x) => at(x) < 0), ...p.filter((x) => at(x) === 0), ...p.filter((x) => at(x) === 1)];
    if (now.join('\n') !== p.join('\n')) { b.problems = now; write(file, b); }
  }
}

// A rune's own line typed among the item's modifiers as well, so the calculator counted it twice (25 Dec 2026: "+1 to Level of
// all Spell Skills" of Hedgewitch Assandra's Rune of Wisdom, 12 staves and wands; without it the damage shown is 12 to 14% lower). The line can also be
// rolled, as a prefix (Data/ModItem.lua GlobalSpellGemsLevelWeaponPrefix1), so it goes only where it can not be a roll: three
// other prefixes are there already, or the same modifier a second time.
const ASSANDRA = '+1 to Level of all Spell Skills';
// And what a guide's list of an item's sockets holds beside runes (25 Dec 2026): the skill the item grants ("Heart of Ice" of The
// Whispering Ice) is no rune; Rune of Acrobatics is called Rune of Liberation since 1.0 (wiki, version history).
function runeTidy({ dir, site, slugs, write, log }) {
  let n = 0, tidied = 0;
  const gf = path.join(site || path.join(dir, '..'), 'data', 'gems.json'), skills = new Set(fs.existsSync(gf) ? shared(gf).gems.map((g) => g.name) : []);
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json') || f === 'index.json' || (slugs && !slugs.has(f.slice(0, -5)))) continue;
    const file = path.join(dir, f), b = JSON.parse(fs.readFileSync(file, 'utf8')); let ch = false;
    for (const st of b.stages || []) for (const g of st.gear || []) {
      if (Array.isArray(g.runes)) {
        const r = g.runes.filter((x) => !skills.has(x)).map((x) => (/^rune[ -]of[ -]acrobatics$/i.test(x) ? 'Rune of Liberation' : x));
        if (r.join('|') !== g.runes.join('|')) { if (r.length) g.runes = r; else delete g.runes; ch = true; tidied++; }
      }
      const m = g.mods || [], k = m.lastIndexOf(ASSANDRA);
      if (k < 0 || g.pob || g.raw || !/^(mainHand|weapon)/.test(String(g.slot)) || !(g.runes || []).some((r) => /assandra/i.test(r))) continue;
      const others = m.filter((x, i) => i !== k), full = others.filter((x) => /^\+\d+ to maximum Mana$|^\+\d+ to Level of all \w* ?Spell Skills$|^Gain \d+% of Damage as Extra/.test(x)).length >= 3;
      if (!full && !others.some((x) => /^\+\d+ to Level of all Spell Skills$/.test(x))) continue;
      if (Array.isArray(g.tiers) && g.tiers.length === m.length) g.tiers = g.tiers.filter((_, i) => i !== k);
      g.mods = others; ch = true; n++;
    }
    if (ch) write(file, b);
  }
  if (tidied) log(`build fixes: the socket list of ${tidied} items put right (skills that are no rune, a rune renamed in 1.0)`);
  if (n) log(`build fixes: a rune's own line taken off ${n} weapons that list it twice`);
}

// The +5 attribute picks of one step, where the plan for the whole build leaves that step short (tools/attr_steps.py; 26 Dec 2026).
// Over a pick the guide or an earlier fix has since changed, nothing is done.
// (a note of its kind in its own place, or gone when there is nothing to say)
const setNote = (list, head, text) => {
  const out = [...(list || [])], at = out.findIndex((p) => p.startsWith(head));
  if (at < 0) return text ? out.concat(text) : out;
  if (text) out[at] = text; else out.splice(at, 1);
  return out;
};
const STEP_NOTE = 'attribute passives chosen for one step, for the gear and gems it has: ';
// ... taken back before the build's own picks go in: on a repeat run a step's pick could be the very attribute those change (Strength ->
// Dexterity here, Dexterity -> Intelligence there), and 13 builds were left with the wrong one (26 Dec 2026)
function attrStepsUndo({ data, dir, slugs, write }) {
  const file = path.join(data || '', 'build_fixes', 'attr_steps.json');
  if (!data || !fs.existsSync(file) || !fs.existsSync(path.join(data, 'build_fixes', 'attr_picks.json'))) return;
  const all = JSON.parse(fs.readFileSync(file, 'utf8')).builds || {};
  for (const slug of Object.keys(all)) {
    const bf = path.join(dir, `${slug}.json`);
    if ((slugs && !slugs.has(slug)) || !fs.existsSync(bf)) continue;
    const b = JSON.parse(fs.readFileSync(bf, 'utf8')); let n = 0;
    for (const st of b.stages || []) for (const pair of st.attr || []) {
      const x = (all[slug][st.title] || {})[String(pair[0])];
      if (x && pair[1] === x[1]) { pair[1] = x[0]; n++; }
    }
    if (n) write(bf, b);
  }
}
function attrSteps({ data, dir, slugs, write, log }) {
  const file = path.join(data || '', 'build_fixes', 'attr_steps.json');
  if (!data || !fs.existsSync(file) || !fs.existsSync(path.join(data, 'build_fixes', 'attr_picks.json'))) return;     // (tools/refresh_attr_guide.py puts our picks aside to read the guide's)
  const all = JSON.parse(fs.readFileSync(file, 'utf8')).builds || {};
  let steps = 0;
  for (const f of fs.readdirSync(dir)) {
    const slug = f.slice(0, -5);
    if (!f.endsWith('.json') || f === 'index.json' || (slugs && !slugs.has(slug))) continue;
    const bf = path.join(dir, f), b = JSON.parse(fs.readFileSync(bf, 'utf8')), was = JSON.stringify(b), said = [];
    for (const st of b.stages || []) {
      const mine = (all[slug] || {})[st.title];
      if (!mine) continue;
      const n = {};
      for (const pair of st.attr || []) {
        const x = mine[String(pair[0])];
        if (!x || (pair[1] !== x[0] && pair[1] !== x[1])) continue;
        pair[1] = x[1]; n[x[1]] = (n[x[1]] || 0) + 1;
      }
      if (Object.keys(n).length) { steps++; said.push(`"${st.title}": ${Object.entries(n).map(([a, k]) => `${k} to ${a}`).join(', ')}`); }
    }
    b.problems = setNote(b.problems, STEP_NOTE, said.length ? STEP_NOTE + said.join('; ') : '');
    if (JSON.stringify(b) !== was) write(bf, b);
  }
  log(`build fixes: ${steps} steps with attribute picks of their own`);
}

// "+5 to any attribute" passives a step takes with no attribute picked (27 Dec 2026: 826 steps of 196 builds). First what the step's
// own gear and gems still need (data/build_fixes/attr_open.json, worked out by tools/attr_open.py), then what every other step of the
// guide that picks one there picks. The rest stays open: the tree says "your choice" and Build Stats counts it toward what is needed.
// Taken out again at the start of every run (st.attrOpen holds the passives), so a pick of ours is never read as the guide's.
const OPEN_NOTE = 'attribute passives with no attribute picked in the guide for that step: ';
function attrOpenUndo({ dir, slugs, write }) {
  for (const e of slugsIn(dir)) {
    if (slugs && !slugs.has(e.slug)) continue;
    const bf = path.join(dir, `${e.slug}.json`);
    if (!fs.existsSync(bf)) continue;
    const b = JSON.parse(fs.readFileSync(bf, 'utf8')); let n = 0;
    for (const st of b.stages || []) {
      if (!st.attrOpen) continue;
      const ours = new Set(st.attrOpen);
      st.attr = (st.attr || []).filter(([id]) => !ours.has(id)); delete st.attrOpen; n++;
    }
    if (n) write(bf, b);
  }
}
function attrOpen({ data, dir, site, slugs, write, log }) {
  if (!data || !fs.existsSync(path.join(data, 'build_fixes', 'attr_picks.json'))) return;     // (tools/refresh_attr_guide.py puts our picks aside to read the guide's)
  const file = path.join(data, 'build_fixes', 'attr_open.json'), had = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}, needs = had.builds || {}, stay = had.open || {};
  const plus = new Set(shared(path.join(site || path.join(dir, '..'), 'data', 'tree.json')).nodes.filter((n) => n.kind === 'attribute').map((n) => n.id));
  let steps = 0, picks = 0;
  for (const e of slugsIn(dir)) {
    if (slugs && !slugs.has(e.slug)) continue;
    const bf = path.join(dir, `${e.slug}.json`);
    if (!fs.existsSync(bf)) continue;
    const b = JSON.parse(fs.readFileSync(bf, 'utf8')), was = JSON.stringify(b), by = new Map(), same = [], need = [];
    for (const st of b.stages || []) for (const [id, a] of st.attr || []) by.set(id, (by.get(id) || new Set()).add(a));
    for (const st of b.stages || []) {
      if ((stay[e.slug] || []).includes(st.title)) continue;                                 // (left open: the page's own count of them measures better)
      const has = new Set((st.attr || []).map(([id]) => id)), mine = (needs[e.slug] || {})[st.title] || {}, put = [], to = {};
      let k = 0;
      for (const [id] of st.alloc || []) {
        if (!plus.has(id) || has.has(id)) continue;
        const all = by.get(id), own = mine[String(id)], a = own || (all && all.size === 1 ? [...all][0] : null);
        if (!a) continue;
        put.push([id, a]);
        if (own) to[own] = (to[own] || 0) + 1; else k++;
      }
      if (!put.length) continue;
      st.attr = [...(st.attr || []), ...put]; st.attrOpen = put.map(([id]) => id);
      steps++; picks += put.length;
      if (k) same.push(`${k} in "${st.title}"`);
      if (Object.keys(to).length) need.push(`${Object.entries(to).map(([a, c]) => `${c} to ${a}`).join(', ')} in "${st.title}"`);
    }
    b.problems = setNote(b.problems, OPEN_NOTE, same.length || need.length ? OPEN_NOTE + [same.length ? `picked as its other steps pick them: ${same.join(', ')}` : '', need.length ? `picked for the gear and gems of the step: ${need.join(', ')}` : ''].filter(Boolean).join('; ') : '');
    if (JSON.stringify(b) !== was) write(bf, b);
  }
  log(`build fixes: ${picks} open attribute passives picked in ${steps} steps`);
}

// Jewel sockets a step takes and shows no jewel for (26 Dec 2026: 417 in 244 endgame steps, and nothing said so). Where another
// step of the guide has a jewel in that very socket it is named; nothing is put in, as the guide may leave it out on purpose.
const EMPTY_NOTE = 'jewel sockets with no jewel: ';
function emptySockets({ dir, site, slugs, write, log }) {
  const kind = new Map(shared(path.join(site || path.join(dir, '..'), 'data', 'tree.json')).nodes.map((n) => [n.id, n]));
  const { called } = require(path.join(site || path.join(dir, '..'), 'step_levels.js'));
  let n = 0;
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json') || f === 'index.json' || (slugs && !slugs.has(f.slice(0, -5)))) continue;
    const bf = path.join(dir, f), b = JSON.parse(fs.readFileSync(bf, 'utf8')), was = JSON.stringify(b), by = new Map();
    const stages = b.stages || [], name = (j) => String(j.name || j.base || 'jewel').replace(' (unique)', '');
    for (const [i, st] of stages.entries()) {
      if (/^Level /.test(st.title || '') || !st.alloc) continue;
      const full = new Set((st.jewels || []).map((j) => j.node));
      const bare = st.alloc.map(([id]) => id).filter((id) => (kind.get(id) || {}).kind === 'jewel' && !full.has(id));
      if (!bare.length) continue;
      // the nearest step with a jewel there, a later one first
      const near = stages.map((_, k) => k).filter((k) => k !== i && !/^Level /.test(stages[k].title || '')).sort((x, y) => Math.abs(x - i) - Math.abs(y - i) || y - x);
      const shown = new Map();
      for (const id of bare) for (const k of near) {
        const j = (stages[k].jewels || []).find((x) => x.node === id);
        if (j) { const at = called(stages, stages[k]); shown.set(at, (shown.get(at) || []).concat(name(j))); break; }
      }
      const text = `${bare.length}${shown.size ? ` (the guide has ${[...shown].map(([at, js]) => `${[...new Set(js)].map((x) => (js.filter((y) => y === x).length > 1 ? `${x} x${js.filter((y) => y === x).length}` : x)).join(', ')} there in "${at}"`).join('; ')})` : ''}`;
      by.set(text, (by.get(text) || []).concat(`"${called(stages, st)}"`));
      n++;
    }
    b.problems = setNote(b.problems, EMPTY_NOTE, by.size ? EMPTY_NOTE + [...by].map(([k, at]) => `${at.join(', ')}: ${k}`).join(' | ') : '');
    if (JSON.stringify(b) !== was) write(bf, b);
  }
  log(`build fixes: ${n} steps with an empty jewel socket named`);
}

// Notables a step has for nothing with nothing in it that gives them (27 Dec 2026: 18 steps; a Cold Spark step had Secrets of the Orb
// free while its amulet gives Acceleration). The reader takes a notable that joins up to nothing for an item's gift; where no item
// or jewel of the step names it, that is said. They stay on the tree, as the guide has them there. One that stands beside a passive the
// step pays for is free_note.js's to tell, with the other way to get it (28 Dec 2026: 8 builds had both notes on one passive, "nothing
// joins it up" and "pay the points to reach it").
const LONE_NOTE = 'notables the guide takes with no way to them: ';
function loneNotables({ dir, site, slugs, write, log }) {
  const byId = new Map(shared(path.join(site || path.join(dir, '..'), 'data', 'tree.json')).nodes.map((n) => [n.id, n])), near = beside(byId);
  let n = 0;
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json') || f === 'index.json' || (slugs && !slugs.has(f.slice(0, -5)))) continue;
    const bf = path.join(dir, f), b = JSON.parse(fs.readFileSync(bf, 'utf8')), was = JSON.stringify(b), by = new Map();
    for (const st of b.stages || []) {
      const says = JSON.stringify([st.gear || [], st.jewels || [], st.anoint || []]);
      for (const id of st.granted || []) {
        const x = byId.get(id);
        if (!x || x.kind !== 'notable' || says.includes(`"${x.name}"`) || says.includes(`Allocates ${x.name}`) || near(st, id)) continue;
        by.set(x.name, (by.get(x.name) || []).concat(`"${st.title}"`)); n++;
      }
    }
    const text = [...by].map(([name, at]) => `${name} (${at.join(', ')})`).join('; ');
    b.problems = setNote(b.problems, LONE_NOTE, text && `${LONE_NOTE}${text}. Nothing on the tree joins them up and no item or jewel of the step gives them. The amulet can give one notable as its anointment; more than that you can not have`);
    if (JSON.stringify(b) !== was) write(bf, b);
  }
  log(`build fixes: ${n} notables named that nothing in their step gives`);
}

function recount({ dir, site, slugs, write }) {
  const byId = new Map(shared(path.join(site || path.join(dir, '..'), 'data', 'tree.json')).nodes.map((n) => [n.id, n]));
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json') || f === 'index.json' || (slugs && !slugs.has(f.slice(0, -5)))) continue;
    const file = path.join(dir, f);
    const b = JSON.parse(fs.readFileSync(file, 'utf8')); let changed = false;
    for (const st of b.stages || []) {
      // one pick for each +5 attribute passive the step takes, the last one, as the page reads them (26 Dec 2026: 63 builds held picks
      // for passives not taken, 17 of them picks on passives that give no choice, and 7 steps two different picks for one passive)
      if (st.attr && st.alloc) {
        const on = new Set([...st.alloc.map(([id]) => id), ...(st.granted || [])]), last = new Map(st.attr);
        const picks = [...last].filter(([id]) => on.has(id) && (byId.get(id) || {}).kind === 'attribute');
        if (JSON.stringify(picks) !== JSON.stringify(st.attr)) { st.attr = picks; changed = true; }
      }
      if (!st.counts || !st.alloc) continue;
      const given = new Set(st.granted || []), k = { main: 0, set1: 0, set2: 0, ...('set3' in st.counts ? { set3: 0 } : {}), ascendancy: 0, granted: given.size };
      for (const [id, md] of st.alloc) {
        const n = byId.get(id);
        if (!n || given.has(id)) continue;
        const at = n.asc ? 'ascendancy' : ['main', 'set1', 'set2', 'set3'][md || 0];
        k[at] = (k[at] || 0) + 1;
      }
      for (const at of Object.keys(k)) if ((st.counts[at] || 0) !== k[at]) { st.counts[at] = k[at]; changed = true; }
    }
    if (changed) write(file, b);
  }
}

const IDLE_NOTE = 'supports that do nothing in this build, from what the game\'s own text says: ';
function idleNote({ data, dir, site, slugs, write, log }) {
  const at = (f) => path.join(site || path.join(dir, '..'), 'data', f);
  if (![at('gems.json'), at('tree.json'), at('support_needs.json')].every((f) => fs.existsSync(f))) return;
  const SW = require(path.join(site || path.join(dir, '..'), 'support_works.js'));
  const j = (f) => shared(f);
  if (!SW.ready()) SW.init({ gems: j(at('gems.json')), tree: j(at('tree.json')), needs: j(at('support_needs.json')) });
  let builds = 0, named = 0;
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json') || f === 'index.json') continue;
    const slug = f.slice(0, -5);
    if (slugs && !slugs.has(slug)) continue;
    const bf = path.join(dir, f);
    const b = JSON.parse(fs.readFileSync(bf, 'utf8'));
    if (!Array.isArray(b.stages)) continue; SW.forBuild(b);
    const found = new Map();     // support|skill -> { needs, stages }
    for (const st of b.stages) {
      for (const x of SW.failing(st, slug)) {
        if (x.look) continue;
        const k = `${x.support}|${x.skill}`;
        if (!found.has(k)) found.set(k, { ...x, stages: [] });
        found.get(k).stages.push(st.title || '?');
      }
    }
    const n = b.stages.length;
    const line = found.size ? IDLE_NOTE + [...found.values()].map((x) => `${x.support} on ${x.skill} (it needs ${x.needs}; ${x.stages.length === n ? 'every stage' : x.stages.length > 2 ? `${x.stages.length} stages` : x.stages.map((t) => `"${t}"`).join(' and ')})`).join('; ') + '.' : null;
    named += found.size;
    // the note stays where it was (moving it to the end would swap places with later notes each run)
    const old = b.problems || [];
    const i = old.findIndex((p) => String(p).startsWith(IDLE_NOTE));
    const ps = i >= 0 ? (line ? old.map((p, k) => (k === i ? line : p)) : old.filter((_, k) => k !== i)) : line ? old.concat([line]) : old;
    if (JSON.stringify(ps) === JSON.stringify(old)) continue;
    b.problems = ps;
    builds++;
    write(bf, b);
  }
  log(`build fixes: supports that do nothing named in ${builds} builds (${named} in all)`);
}

const ADVICE_NOTE = 'what the rules our own builds are made with would change: ';
function adviceNote({ data, dir, site, slugs, write, log }) {
  const at = (f) => path.join(site || path.join(dir, '..'), 'data', f);
  if (![at('gems.json'), at('tree.json'), at('support_needs.json')].every((f) => fs.existsSync(f))) return;
  const SW = require(path.join(site || path.join(dir, '..'), 'support_works.js'));
  const j = (f) => shared(f);
  if (!SW.ready()) SW.init({ gems: j(at('gems.json')), tree: j(at('tree.json')), needs: j(at('support_needs.json')) });
  let builds = 0, named = 0;
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json') || f === 'index.json') continue;
    const slug = f.slice(0, -5);
    if (slugs && !slugs.has(slug)) continue;
    const bf = path.join(dir, f);
    const b = JSON.parse(fs.readFileSync(bf, 'utf8'));
    if (!Array.isArray(b.stages)) continue; SW.forBuild(b);
    const titled = b.stages.some((st) => /endgame/i.test(st.title || ''));
    const found = new Map();
    b.stages.forEach((st, si) => {
      const endgame = titled ? /endgame/i.test(st.title || '') : si === b.stages.length - 1;
      for (const x of SW.advice(st, { slug, endgame, ascendancy: b.ascendancy })) {
        if (x.kind === 'idle' || x.kind === 'look' || x.kind === 'free') continue;
        const k = `${x.kind}|${x.support || ''}|${x.skill || ''}`;
        if (!found.has(k)) found.set(k, { ...x, stages: [] });
        found.get(k).stages.push(st.title || '?');
      }
    });
    const n = b.stages.length;
    const where = (x) => (x.stages.length === n ? 'every stage' : x.stages.length > 2 ? `${x.stages.length} stages` : x.stages.map((t) => `"${t}"`).join(' and '));
    const one = (x) => (x.kind === 'limit' ? x.say : `${x.support} on ${x.skill}: ${x.say}${x.kind !== 'rank' && (x.to || []).length ? ` (instead: ${x.to.join(' or ')})` : x.kind === 'rakiata' ? ' (an empty socket costs nothing)' : ''}`) + ` (${where(x)})`;
    const line = found.size ? ADVICE_NOTE + [...found.values()].map(one).join('; ') + '.' : null;
    named += found.size;
    const old = b.problems || [];
    const i = old.findIndex((p) => String(p).startsWith(ADVICE_NOTE));
    const ps = i >= 0 ? (line ? old.map((p, k) => (k === i ? line : p)) : old.filter((_, k) => k !== i)) : line ? old.concat([line]) : old;
    if (JSON.stringify(ps) === JSON.stringify(old)) continue;
    b.problems = ps;
    builds++;
    write(bf, b);
  }
  log(`build fixes: rule changes named in ${builds} builds (${named} in all)`);
}


const ASC_RENAMED = { "The Catha's Balance": "The M\u00f3rrigan's Balance" };
const GONE_NOTE = 'its ascendancy order: ';
function ascGone({ dir, site, slugs, write, log }) {
  const treeFile = path.join(site || path.join(dir, '..'), 'data', 'tree.json');
  if (!fs.existsSync(treeFile)) return;
  const names = {}, owner = {}, ascName = {};
  const tree = shared(treeFile);
  for (const c of tree.classes || []) for (const a of c.ascendancies || []) ascName[a.id] = a.name;
  const add = (asc, nm) => { (names[asc] = names[asc] || new Set()).add(nm); owner[nm] = owner[nm] || asc; };
  for (const n of tree.nodes) {
    if (!n.asc) continue;
    add(n.asc, n.name);
    for (const v of n.variants || []) add(n.asc, v.name);
  }
  let builds = 0, cut = 0, renamed = 0;
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json') || f === 'index.json') continue;
    if (slugs && !slugs.has(f.slice(0, -5))) continue;
    const bf = path.join(dir, f);
    const b = JSON.parse(fs.readFileSync(bf, 'utf8'));
    const have = names[b.ascId];
    if (!have || !Array.isArray(b.stages)) continue;
    const gone = new Map();
    let changed = false;
    for (const st of b.stages) {
      if (!Array.isArray(st.ascendancyOrder)) continue;
      const keep = [];
      for (const nm of st.ascendancyOrder) {
        if (typeof nm !== 'string' || have.has(nm)) { keep.push(nm); continue; }
        const to = ASC_RENAMED[nm];
        if (to && have.has(to)) { if (!keep.includes(to)) keep.push(to); renamed++; changed = true; continue; }
        gone.set(nm, owner[nm] ? `${ascName[owner[nm]] || owner[nm]}'s, not ${b.ascendancy}'s` : 'not in the 1.0 game data');
        cut++; changed = true;
      }
      st.ascendancyOrder = keep;
    }
    if (!changed) continue;
    b.problems = (b.problems || []).filter((x) => !String(x).startsWith(GONE_NOTE));
    if (gone.size) {
      const list = [...gone.keys()].sort().map((nm) => `${nm} (${gone.get(nm)})`);
      b.problems.push(GONE_NOTE + `the guide's order also names ${list.join(', ')}; left out here`);
    }
    builds++;
    write(bf, b);
  }
  log(`build fixes: ascendancy orders put right in ${builds} builds (${renamed} renamed picks, ${cut} left out)`);
}

const WORKING = ['ours', 'why'];
function fillIn(b, fx) {
  let n = 0;
  const named = [];
  for (const st of b.stages || []) {
    const want = (fx.stages || {})[st.guideTitle || st.title];
    if (!want) {
      // fill_in.json no longer lists this stage: what it added goes
      if (st.gearAdded) { const added = new Set(st.gearAdded); st.gear = (st.gear || []).filter((g) => !added.has(g.slot)); delete st.gearAdded; }
      if (st.gearFilled) { st.gear = []; delete st.gearFilled; if (st.jewelsFilled) { st.jewels = []; delete st.jewelsFilled; } }
      continue;
    }
    const fresh = () => JSON.parse(JSON.stringify(want.gear || [])).map((g) => { for (const k of WORKING) delete g[k]; return g; });
    if (want.addSlots) {
      // a stage with some gear of its own: only the slots it leaves empty (gearAdded: the slots added last time)
      const added = new Set(st.gearAdded || []);
      const own = (st.gear || []).filter((g) => !added.has(g.slot));
      const have = new Set(own.map((g) => g.slot));
      const add = fresh().filter((g) => !have.has(g.slot));
      st.gear = own.concat(add);
      if (add.length) st.gearAdded = add.map((g) => g.slot); else delete st.gearAdded;
      if (add.length) { n++; named.push(`"${st.guideTitle || st.title}"`); }
      continue;
    }
    const own = (st.gear || []).length && !st.gearFilled;
    if (own) { delete st.gearFilled; continue; }        // the guide's own gear stands
    st.gear = fresh();
    if (want.jewels && (!(st.jewels || []).length || st.jewelsFilled)) {
      st.jewels = JSON.parse(JSON.stringify(want.jewels));
      st.jewelsFilled = true;
    }
    st.gearFilled = true;
    n++;
    named.push(`"${st.guideTitle || st.title}"`);
  }
  const notes = fx.notes || [];
  b.problems = (b.problems || []).filter((p) => !p.startsWith('gear filled in by us: ') && !notes.includes(p));
  if (n) {
    // what the calculator found that gear cannot fix (fill_in.json "notes"), said plainly
    for (const note of notes) b.problems.push(note);
    b.gearFilled = n;
  } else delete b.gearFilled;
  return n;
}
function fillIns({ data, dir, slugs, write, log }) {
  const file = path.join(data, 'build_fixes', 'fill_in.json');
  if (!fs.existsSync(file)) return;
  const fixes = JSON.parse(fs.readFileSync(file, 'utf8')).builds || {};
  let builds = 0, stages = 0;
  for (const [slug, fx] of Object.entries(fixes)) {
    if (slugs && !slugs.has(slug)) continue;
    const bf = path.join(dir, `${slug}.json`);
    if (!fs.existsSync(bf)) continue;
    const b = JSON.parse(fs.readFileSync(bf, 'utf8'));
    const was = JSON.stringify(b);
    stages += fillIn(b, fx);
    if (JSON.stringify(b) === was) continue;
    builds++;
    write(bf, b);
  }
  log(`build fixes: gear filled in on ${stages} stages in ${builds} builds`);
}

function attrFixes(file, { dir, slugs, write, log }, res) {
  const fixes = JSON.parse(fs.readFileSync(file, 'utf8')).builds || {};
  for (const [slug, fx] of Object.entries(fixes)) {
    if (slugs && !slugs.has(slug)) continue;
    const bf = path.join(dir, `${slug}.json`);
    if (!fs.existsSync(bf)) continue;
    const b = JSON.parse(fs.readFileSync(bf, 'utf8'));
    let moved = 0, other = 0;
    for (const st of b.stages || []) {
      for (const pair of st.attr || []) {
        const want = fx.picks[String(pair[0])];
        if (!want) continue;
        if (pair[1] === want[0]) { pair[1] = want[1]; moved++; }
        else if (pair[1] !== want[1]) other++;          // the guide chose again: its choice stands
      }
    }
    const was = (b.problems || []).filter((p) => p.startsWith(NOTE));
    b.problems = (b.problems || []).filter((p) => !p.startsWith(NOTE));
    const done = (b.stages || []).some((st) => (st.attr || []).some(([n, a]) => fx.picks[String(n)] && a === fx.picks[String(n)][1]));
    if (done) {
      const n = Object.keys(fx.picks).length;
      const to = {};
      for (const [, [, a]] of Object.entries(fx.picks)) to[a] = (to[a] || 0) + 1;
      b.problems.push(NOTE + `${n} chosen differently from the guide (` +
        Object.entries(to).map(([a, k]) => `${k} to ${a}`).join(', ') + `), so its gear and gems can be worn (the guide's choice left it ` +
        words(fx.why) + ')');
      b.attrFixed = n;
    } else delete b.attrFixed;
    if (moved || was.join() !== b.problems.filter((p) => p.startsWith(NOTE)).join()) {
      res.builds++; res.picks += moved; res.skipped += other;
      write(bf, b);
    }
  }
  log(`build fixes: ${res.picks} attribute picks moved in ${res.builds} builds` + (res.skipped ? ` (${res.skipped} in earlier stages keep the guide's own other choice)` : ''));
}

function attrGone(file, { dir, slugs, write }) {
  const fixes = JSON.parse(fs.readFileSync(file, 'utf8')).builds || {};
  for (const [slug, fx] of Object.entries(fixes)) {
    const bf = path.join(dir, `${slug}.json`);
    if (slugs && !slugs.has(slug) || !fs.existsSync(bf)) continue;
    const b = JSON.parse(fs.readFileSync(bf, 'utf8'));
    if (!b.attrFixed || (b.stages || []).some((st) => (st.attr || []).some(([n, a]) => fx.picks[String(n)] && a === fx.picks[String(n)][1]))) continue;
    b.problems = (b.problems || []).filter((p) => !p.startsWith(NOTE));
    delete b.attrFixed;
    write(bf, b);
  }
}

function stageLevel(st) {
  const t = String(st.tier || '');
  const m = t.match(/(\d+)\s*(?:to|-)\s*(\d+)/);
  if (m) return Number(m[2]);
  return 100;                                   // endgame past 85, or no level given
}
function retiredPick(entry, max) {
  const opts = entry.options || [];
  const fit = opts.filter(([, lv]) => lv <= max);
  const from = fit.length ? fit : opts.slice(0, 1);
  let best = null;
  for (const o of from) if (!best || Math.abs(o[1] - entry.lv) < Math.abs(best[1] - entry.lv) || (Math.abs(o[1] - entry.lv) === Math.abs(best[1] - entry.lv) && o[1] > best[1])) best = o;
  return best && best[0];
}
function retiredBases({ data, dir, site, slugs, write, log }) {
  const file = path.join(data || '', 'build_fixes', 'retired_bases.json');
  if (!data || !fs.existsSync(file)) return;
  const bases = JSON.parse(fs.readFileSync(file, 'utf8')).bases || {};
  // a rune-forged piece on such a base ("Runeforged Gold Gloves"): nobody can forge a new one, as the base no longer drops; the 1.0 base's
  // own forged version, where it has one (27 Dec 2026: 43 pieces in 18 builds)
  const itf = path.join(site || path.join(dir, '..'), 'data', 'items.json'), known = fs.existsSync(itf) ? JSON.parse(fs.readFileSync(itf, 'utf8')).bases || {} : {};
  const forged = (n) => { const m = /^(Rune(?:forged|mastered)) (.+)$/.exec(n || ''); return m && bases[m[2]] ? m : null; };
  const ixFile = path.join(dir, 'index.json');
  const list = slugs ? [...slugs] : (fs.existsSync(ixFile) ? JSON.parse(fs.readFileSync(ixFile, 'utf8')).map((e) => e.slug) : []);
  let builds = 0, items = 0;
  for (const slug of list) {
    const bf = path.join(dir, `${slug}.json`);
    if (!fs.existsSync(bf)) continue;
    const b = JSON.parse(fs.readFileSync(bf, 'utf8'));
    const before = String(b.patch || '') !== '1.0';
    let n = 0;
    for (const st of b.stages || []) {
      const ours = new Set(st.gearFilled ? (st.gear || []).map((g) => g.slot) : st.gearAdded || []);
      const max = stageLevel(st);
      // (the squire's gear as well, 29 Dec 2026: a shield 1.0 retired was still in its hand)
      const squire = new Set(st.squireGear || []);
      for (const g of [...(st.gear || []), ...squire]) {
        // (an item uniques_1_0.js renamed to 1.0's name for its base is already a 1.0 base: renamedFrom)
        if (String(g.rarity || '').toLowerCase() === 'unique' || (squire.has(g) ? g.unique : ours.has(g.slot)) || g.renamedFrom) continue;
        let done = false;
        for (const k of ['base', 'name']) {
          const m = forged(g[k]), e = m ? bases[m[2]] : bases[g[k]];
          if (!e || (e.for !== 'any' && !before && !m)) continue;
          const own = m ? e.options.filter(([n]) => known[`${m[1]} ${n}`]) : [];
          // (of those, one with no less Runic Ward or defences than the old piece had, where the step's level allows one)
          const def = (n) => (known[n] || {}).armour || {}, sum = (d) => ['Armour', 'Evasion', 'EnergyShield'].reduce((a, q) => a + (+d[q] || 0), 0), had = def(g[k]);
          const good = own.filter(([n, lv]) => { const d = def(`${m[1]} ${n}`); return lv <= max && (+d.Ward || 0) >= (+had.Ward || 0) && sum(d) >= sum(had); });
          const nx = retiredPick(own.length ? { ...e, options: good.length ? good : own } : e, max);
          if (!nx) continue;
          const nw = own.length ? `${m[1]} ${nx}` : nx;
          const old = g[k];
          for (const kk of ['base', 'name']) if (g[kk] === old) g[kk] = nw;
          // the item's the calculator text names its base on a line of its own
          if (typeof g.pob === 'string') g.pob = g.pob.split('\n').map((l) => (l === old ? nw : l)).join('\n');
          if (g.stats && known[nw]) for (const [k2, a] of [['Armour', 'Armour'], ['Evasion Rating', 'Evasion'], ['Energy Shield', 'EnergyShield']]) { const v = (known[nw].armour || {})[a]; if (v) g.stats[k2] = String(v); else delete g.stats[k2]; }
          done = true;
          break;
        }
        if (done) n++;
      }
    }
    if (!n) continue;
    builds++; items += n;
    write(bf, b);
  }
  log(`build fixes: ${items} items on bases 1.0 retired given a 1.0 base of their kind, in ${builds} builds`);
}

function gearNames({ data, dir, slugs, write, log }) {
  const file = path.join(data || '', 'build_fixes', 'gear_names.json');
  if (!data || !fs.existsSync(file)) return;
  const names = JSON.parse(fs.readFileSync(file, 'utf8')).names || {};
  const ixFile = path.join(dir, 'index.json');
  const list = slugs ? [...slugs] : (fs.existsSync(ixFile) ? JSON.parse(fs.readFileSync(ixFile, 'utf8')).map((e) => e.slug) : []);
  let builds = 0, items = 0;
  for (const slug of list) {
    const bf = path.join(dir, `${slug}.json`);
    if (!fs.existsSync(bf)) continue;
    const b = JSON.parse(fs.readFileSync(bf, 'utf8'));
    let n = 0;
    for (const st of b.stages || []) {
      for (const g of st.gear || []) {
        const e = names[g.name];
        if (!e || !e.to) continue;
        const uniq = g.unique === true || String(g.rarity || '').toLowerCase() === 'unique';
        if (typeof e.unique === 'boolean' && e.unique !== uniq) continue;
        if (e.weapon && !/^(mainHand|offHand|weapon)/i.test(String(g.slot || ''))) continue;
        if (e.line && !(g.mods || []).some((m) => String(m).includes(e.line))) continue;
        const old = g.name;
        if (e.isUnique) { g.name = e.to; g.base = old; g.unique = true; delete g.tiers; n++; continue; }
        for (const k of ['base', 'name']) if (g[k] === old) g[k] = e.to;
        if (typeof g.pob === 'string') g.pob = g.pob.split('\n').map((l) => (l === old ? e.to : l)).join('\n');
        n++;
      }
    }
    if (!n) continue;
    builds++; items += n;
    write(bf, b);
  }
  log(`build fixes: ${items} items with a name the game does not have given the real item's, in ${builds} builds`);
}

// Modifier lines in an older patch's or a planner's words ("25% increased Global Defences") put in the game's words of today:
// data/build_fixes/gear_words.json, [the whole line, the game's line, which modifier it is] (27 Dec 2026). Marks at the front of a
// line ("{crafted}") stay. The item's the calculator text gets the same words, but not the notes. Repeat runs change nothing.
function gearWords({ data, dir, slugs, write, log }) {
  const file = path.join(data || '', 'build_fixes', 'gear_words.json');
  if (!data || !fs.existsSync(file)) return;
  const rules = (JSON.parse(fs.readFileSync(file, 'utf8')).lines || []).map(([a, to]) => [new RegExp(`^${a}$`), to]);
  const today = (line, notes) => {
    const mark = /^(?:\{[^}]*\})*/.exec(line)[0];
    let l = line.slice(mark.length);
    for (const [rx, to] of rules) if (notes || !to.startsWith("Guide's note")) l = l.replace(rx, to);
    return mark + l;
  };
  const all = (text, notes = true) => String(text).split('\n').map((l) => today(l, notes)).join('\n');
  const ixFile = path.join(dir, 'index.json');
  const list = slugs ? [...slugs] : (fs.existsSync(ixFile) ? JSON.parse(fs.readFileSync(ixFile, 'utf8')).map((e) => e.slug) : []);
  let builds = 0, items = 0;
  for (const slug of list) {
    const bf = path.join(dir, `${slug}.json`);
    if (!fs.existsSync(bf)) continue;
    const b = JSON.parse(fs.readFileSync(bf, 'utf8'));
    let n = 0;
    for (const st of b.stages || []) {
      for (const g of [...(st.gear || []), ...(st.jewels || [])]) {
        let hit = false;
        for (const k of ['mods', 'lines']) {
          if (!Array.isArray(g[k])) continue;
          const now = g[k].map((m) => (typeof m === 'string' ? all(m) : m));
          if (now.some((m, i) => m !== g[k][i])) { g[k] = now; hit = true; }
        }
        if (typeof g.pob === 'string' && all(g.pob, false) !== g.pob) { g.pob = all(g.pob, false); hit = true; }
        if (hit) n++;
      }
    }
    if (!n) continue;
    builds++; items += n;
    write(bf, b);
  }
  log(`build fixes: ${items} items with lines in an older patch's words given the game's, in ${builds} builds`);
}

const SWAP_NOTE = 'Supports changed: ', OUT_NOTE = 'Supports taken out: ', ADD_NOTE = 'Supports in sockets the guide leaves free: ';
function supportSwaps({ data, dir, site, slugs, write, log }) {
  const file = path.join(data || '', 'build_fixes', 'support_swaps.json');
  if (!data || !fs.existsSync(file)) return;
  const cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
  const fixes = cfg.builds || {};
  const rules = cfg.all || [];
  const spiritSup = new Set(cfg.spiritSupports || []);
  const gemsFile = path.join(site || path.join(dir, '..'), 'data', 'gems.json');
  const gems = {};
  if (fs.existsSync(gemsFile)) for (const g of shared(gemsFile).gems) if (!gems[g.name]) gems[g.name] = g;
  const fam = (n) => (gems[n] && gems[n].family) || [n];
  // a swap to a support nobody can get stops the make (29 Dec 2026: Fire Penetration II was written in, and Pinpoint Critical nearly was)
  const goneFile = path.join(site || path.join(dir, '..'), 'data', 'gem_swaps.json'), noGem = new Set(fs.existsSync(goneFile) ? shared(goneFile).gone : []);
  for (const [s, l] of Object.entries(fixes)) for (const x of l) if (x.to && noGem.has(x.to)) throw new Error(`support_swaps.json, ${s}: ${x.to} can no longer be had`);
  // 'unless': supports beside which the rule's reason is wrong (a curse whose own explosions grow with its level)
  const withOne = (r, g) => (r.unless || []).some((s) => (g.supports || []).includes(s));
  // (a filled socket can end what the guide's own support counts: Uhtred's Augury wants exactly two others, 28 Dec 2026)
  const spoils = (s, g) => {
    if (!g.supports.some((x) => /^Uhtred's (Exodus|Omen|Augury)$/.test(x))) return false;
    const at = (f) => path.join(site || path.join(dir, '..'), 'data', f), j = (f) => shared(at(f)), SW = require(path.join(site || path.join(dir, '..'), 'support_works.js'));
    if (!SW.ready()) SW.init({ gems: j('gems.json'), tree: j('tree.json'), needs: j('support_needs.json') });
    return !!SW.spoils(s, g.skill, g.supports);
  };
  const allNotes = Object.values(fixes).flat().map((x) => x.note).filter(Boolean);
  const addFile = path.join(data, 'build_fixes', 'support_adds.json');
  const addsAll = fs.existsSync(addFile) ? JSON.parse(fs.readFileSync(addFile, 'utf8')).builds || {} : {};
  const upFile = path.join(data, 'build_fixes', 'support_upgrades.json');
  const upAll = fs.existsSync(upFile) ? JSON.parse(fs.readFileSync(upFile, 'utf8')).builds || {} : {};
  const ixFile = path.join(dir, 'index.json');
  const list = slugs ? [...slugs] : (fs.existsSync(ixFile) ? JSON.parse(fs.readFileSync(ixFile, 'utf8')).map((e) => e.slug) : []);
  // the skills idle_check.js takes out of a step further on: what is done to their supports is not told (26 Dec 2026)
  const idleFile = path.join(data, 'build_fixes', 'idle_skills.json');
  const leaves = fs.existsSync(idleFile) ? JSON.parse(fs.readFileSync(idleFile, 'utf8')).builds || {} : {};
  let builds = 0, rows = 0, swapped = 0, out = 0, added = 0;
  for (const slug of list) {
    const bf = path.join(dir, `${slug}.json`);
    if (!fs.existsSync(bf)) continue;
    const b = JSON.parse(fs.readFileSync(bf, 'utf8'));
    const was = JSON.stringify(b);
    const own = fixes[slug] || [];
    const done = new Set();
    const said = new Map(), gone = new Map(), put = new Map();
    const adds = addsAll[slug] || [];
    const ups = upAll[slug] || [];
    for (const st of b.stages || []) {
      // copies taken out on an earlier run go back first (each run starts from the guide's rows, as a fresh import does)
      const back = new Set();
      for (const o of (st.supportsOut || []).slice().reverse()) {
        // by the row it came from (a stage can hold the same skill twice: two Discipline rows), else the first row of the skill
        const r = o.row != null ? (st.gems || [])[o.row] : null;
        const g = r && r.skill === o.skill && Array.isArray(r.supports) ? r : (st.gems || []).find((x) => x.skill === o.skill && Array.isArray(x.supports));
        if (!g || g.supports.includes(o.support)) continue;
        g.supports.splice(o.at == null ? g.supports.length : Math.min(o.at, g.supports.length), 0, o.support);
        back.add(`${o.skill}|${o.support}`);
      }
      delete st.supportsOut;
      // the last run's fills all come out first and go back in the list's order, as on a fresh import (21 Dec 2026: kept in place, a fill
      // whose rank went up was put back after the others, so a remake and a fresh import differed)
      for (const g of st.gems || []) if (g.added && Array.isArray(g.supports)) {
        for (const s of g.added) { const k = g.supports.indexOf(s); if (k >= 0) g.supports.splice(k, 1); }
        delete g.added;
      }
      for (const g of st.gems || []) {
        if (!Array.isArray(g.supports)) continue;
        // this build's own swaps
        for (const [i, x] of own.entries()) {
          if (g.skill !== x.skill || (x.stage && x.stage !== st.title)) continue;
          // 'nth': which of the step's rows of that skill (0 = first). A beast or spectre is still plain "Tame Beast" or "Bind Spectre" here:
          // monster_names.js gives the names further on, so a swap written for one beast by name never landed (30 Dec 2026)
          if (x.nth !== undefined && ![].concat(x.nth).includes(st.gems.filter((q) => q.skill === g.skill).indexOf(g))) continue;
          if (!x.from) {
            if (!x.to) continue;
            if (g.supports.includes(x.to)) { done.add(i); continue; }
            if (g.supports.length >= 5 || g.supports.some((s) => fam(s).some((f) => fam(x.to).includes(f)))) continue;
            g.supports.push(x.to); done.add(i); rows++;
            continue;
          }
          const k = g.supports.indexOf(x.from);
          if (k < 0) { if (!x.to || g.supports.includes(x.to)) done.add(i); continue; }
          if (!x.to || g.supports.includes(x.to)) g.supports.splice(k, 1); else g.supports[k] = x.to;
          done.add(i); rows++;
        }
        // a swap whose rule is no longer in the file is undone
        if (g.swapped) {
          g.swapped = g.swapped.filter((s) => {
            const keep = s.up
              ? ups.some((u) => u.stage === st.title && u.skill === g.skill && u.from === s.from && u.to === s.to)
              : rules.some((r) => r.skills.includes(g.skill) && r.from.includes(s.from) && r.to.includes(s.to) && !withOne(r, g));
            if (!keep) {
              const k = s.to ? g.supports.indexOf(s.to) : -1;
              if (k >= 0) g.supports[k] = s.from; else if (!s.to && !g.supports.includes(s.from)) g.supports.push(s.from);
            }
            return keep;
          });
          if (!g.swapped.length) delete g.swapped;
        }
        for (const r of rules) {
          if (!r.skills.includes(g.skill)) continue;
          if ((r.minLevel && g.level && g.level < r.minLevel) || withOne(r, g)) continue;
          const k = g.supports.findIndex((s) => r.from.includes(s));
          if (k < 0) continue;
          const others = new Set(g.supports.filter((_, j) => j !== k).flatMap(fam));
          const to = r.to.find((t) => !g.supports.includes(t) && !fam(t).some((f) => others.has(f)));
          if (!to) continue;
          (g.swapped = g.swapped || []).push({ from: g.supports[k], to });
          g.supports[k] = to;
          swapped++;
        }
        for (const u of ups) {
          if (u.stage !== st.title || u.skill !== g.skill) continue;
          const k = g.supports.indexOf(u.from);
          if (k < 0) continue;
          if (u.to) {
            if (g.supports.includes(u.to)) continue;
            const others = new Set(g.supports.filter((_, j) => j !== k).flatMap(fam));
            if (fam(u.to).some((f) => others.has(f))) continue;
            g.supports[k] = u.to;
          } else g.supports.splice(k, 1);
          (g.swapped = g.swapped || []).push({ from: u.from, to: u.to, up: true, why: u.why });
          swapped++;
        }
        for (const s of ((leaves[slug] || {})[st.title] || []).includes(g.skill) ? [] : g.swapped || []) {
          const r = s.up ? null : rules.find((x) => x.skills.includes(g.skill) && x.from.includes(s.from) && x.to.includes(s.to));
          const why = s.up ? s.why : r ? r.why : '';
          const key = `${g.skill}|${s.from}|${s.to}`, was = said.get(key);
          said.set(key, { skill: g.skill, from: s.from, to: s.to, at: new Set([...(was ? was.at : []), st.title]), why });
        }
      }
      // once per character: lineage supports (three with Solus Ipse), Spirit-reserving supports
      if (cfg.once) {
        const solus = (st.gear || []).some((x) => /Solus Ipse/.test(x.name || ''));
        const seen = new Map();
        for (const [row, g] of (st.gems || []).entries()) {
          if (!Array.isArray(g.supports)) continue;
          g.supports = g.supports.filter((s, at) => {
            const lin = gems[s] && gems[s].lineage, sp = spiritSup.has(s);
            if (!lin && !sp) return true;
            const n = (seen.get(s) || 0) + 1;
            seen.set(s, n);
            if (n <= (lin && solus ? 3 : 1)) return true;
            (st.supportsOut = st.supportsOut || []).push({ skill: g.skill, support: s, at, row });
            if (!back.has(`${g.skill}|${s}`)) out++;
            return false;
          });
        }
        for (const o of st.supportsOut || []) {
          const lin = gems[o.support] && gems[o.support].lineage;
          gone.set(o.support, `an extra ${o.support} (on ${o.skill}): the game allows one copy of ${lin ? 'a lineage support' : 'a support that reserves Spirit'} across all skills`);
        }
      }
      // then the free sockets, once the extra copies are out
      for (const g of st.gems || []) {
        if (!Array.isArray(g.supports)) continue;
        // the free sockets
        // (a skill the step has twice, two beasts for one: each row has its own entry, by its place among them)
        const at = st.gems.filter((q) => q.skill === g.skill).indexOf(g);
        const want = (adds.find((a) => a.stage === st.title && a.skill === g.skill && (a.nth || 0) === at) || {}).add || [];
        for (const s of want) {
          if (g.supports.length >= 5) break;
          if (g.supports.includes(s)) continue;
          const has = new Set(g.supports.flatMap(fam));
          if (fam(s).some((f) => has.has(f)) || spoils(s, g)) continue;
          g.supports.push(s);
          (g.added = g.added || []).push(s);
          added++;
        }
        // a support swapped out for a better one and then put back in a free socket: nothing was taken out, the better one is what was put
        // in, and that is all that is told (28 Dec 2026: "takes Rage III in place of Rapid Attacks II" beside "free socket: Rapid Attacks II")
        for (const u of (g.swapped || []).filter((x) => x.up && x.to && (g.added || []).includes(x.from) && g.supports.includes(x.to))) {
          const i = g.supports.indexOf(u.to), k = g.supports.indexOf(u.from), key = `${g.skill}|${u.from}|${u.to}`, was = said.get(key);
          g.supports[i] = u.from; g.supports[k] = u.to;
          g.added[g.added.indexOf(u.from)] = u.to;
          g.swapped = g.swapped.filter((x) => x !== u);
          if (!g.swapped.length) delete g.swapped;
          if (was) { was.at.delete(st.title); if (!was.at.size) said.delete(key); }
        }
        if (!((leaves[slug] || {})[st.title] || []).includes(g.skill)) for (const s of g.added || []) { if (!put.has(g.skill)) put.set(g.skill, new Set()); put.get(g.skill).add(s); }
      }
    }
    // the notes go where they were (later steps add theirs after them: moving ours to the end would swap places each run)
    const notes = [...done].map((i) => own[i].note).filter(Boolean);
    // which step it is, where another step still has the old support; a change that a later one undid is not told (25 Dec 2026:
    // "no longer takes Y" with Y still there in four of six steps, and five notes on supports no step has)
    const holds = (st, skill, sup) => (st.gems || []).some((g) => g.skill === skill && (g.supports || []).includes(sup));
    // (Surprise Attack, a free-socket filler, does Blind, but only an enemy on full life)
    for (const x of said.values()) if (x.from === 'Blinding Potency' && /this skill does not Blind/.test(x.why) && b.stages.some((st) => x.at.has(st.title) && holds(st, x.skill, 'Surprise Attack'))) x.why = x.why.replace(/Blinding Potency only makes .*?nothing here/, 'Blinding Potency makes Blind stronger, and here only Surprise Attack Blinds, an enemy on full life, so it does next to nothing');
    // (and which step where one gem became different things in different steps: 26 Dec 2026, 90 pairs in 58 builds read as if they
    // contradicted each other)
    const live = [...said.values()].filter((x) => !x.to || b.stages.some((st) => holds(st, x.skill, x.to)));
    const told = live.map((x) => {
      const still = live.some((y) => y !== x && y.skill === x.skill && y.from === x.from) || b.stages.some((st) => !x.at.has(st.title) && holds(st, x.skill, x.from));
      const step = !still ? '' : x.at.size > 2 ? ` in ${x.at.size} steps` : ` in ${[...x.at].map((t) => `"${t}"`).join(' and ')}`;
      return x.to ? `${x.skill} takes ${x.to} in place of ${x.from}${step} (${x.why})` : `${x.skill} no longer takes ${x.from}${step} (${x.why})`;
    });
    if (told.length) notes.push(SWAP_NOTE + told.join('; ') + '.');
    if (gone.size) notes.push(OUT_NOTE + [...gone.values()].join('; ') + '.');
    if (put.size) notes.push(ADD_NOTE + [...put].map(([k, v]) => `${k}: ${[...v].join(', ')}`).join('; ') + ' (what helps most there, or what other builds put on the same skill).');
    const mine = (p) => allNotes.includes(p) || p.startsWith(SWAP_NOTE) || p.startsWith(OUT_NOTE) || p.startsWith(ADD_NOTE);
    const old = b.problems || [];
    const at = old.findIndex(mine);
    const rest = old.filter((p) => !mine(p));
    b.problems = at < 0 ? rest.concat(notes) : [...rest.slice(0, old.slice(0, at).filter((p) => !mine(p)).length), ...notes, ...rest.slice(old.slice(0, at).filter((p) => !mine(p)).length)];
    if (JSON.stringify(b) === was) continue;
    builds++;
    write(bf, b);
  }
  log(`build fixes: ${rows + swapped} support gems swapped for better ones, ${out} copies the game does not allow taken out, ${added} put in free sockets, in ${builds} builds`);
}

module.exports = { ownNotes, noteBody, noteKey, buildFixes, gearWords, ascGone, words, ascFix, fillIn, retiredPick, stageLevel, supportSwaps };

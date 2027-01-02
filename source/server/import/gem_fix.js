'use strict';
const { shared } = require('./data_file');
const fs = require('fs');
const path = require('path');

const nz = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const GONE_NOTE = 'gems no longer in the game, and what does their job here: ';
const RENAMED = /^(gems renamed in [\d.]+: )(.*)$/;
// the level the Uncut Support Gem of each tier starts to drop at (its drop level in the game's base items)
const TIER_LEVEL = [0, 4, 16, 33, 45, 55];
// old names the patch lists do not have: patch 0.2's (Arcane Tempo is Rapid Casting I), and what a guide calls a
// captured beast or spectre without saying which: the gem that captures it. The three Penetration supports became one
// (1.0 notes: "existing items have been converted into the new Elemental Penetration").
const OLD = {
  'Arcane Tempo': 'Rapid Casting I', 'Martial Tempo': 'Rapid Attacks I', 'Primal Armament': 'Elemental Armament I',
  'Summon Spectre': 'Bind Spectre', Spectre: 'Bind Spectre', 'Spectre: {0}': 'Bind Spectre',
  Companion: 'Tame Beast', 'Companion: {0}': 'Tame Beast',
  'Fire Penetration I': 'Elemental Penetration', 'Fire Penetration': 'Elemental Penetration',
  'Cold Penetration': 'Elemental Penetration', 'Lightning Penetration': 'Elemental Penetration',
};
// "Blind Ii" -> "Blind II", for names shown in a note
const roman = (s) => String(s).replace(/ (I{1,3}|Iv|V)$/i, (m) => m.toUpperCase());

const CACHE = new Map();
function rules(site) {
  if (CACHE.has(site)) return CACHE.get(site);
  const read = (f) => { const p = path.join(site, 'data', f); return fs.existsSync(p) ? shared(p) : null; };
  const G = read('gems.json');
  if (!G) return null;
  const byNorm = new Map(), byName = new Map();
  for (const g of G.gems) {
    if (!byNorm.has(nz(g.name))) byNorm.set(nz(g.name), g.name);
    if (!byName.has(g.name)) byName.set(g.name, []);
    byName.get(g.name).push(g);
  }
  const ids = read('tree_new_ids.json') || {};
  const renamedRaw = Object.entries(ids.renamed || {});
  const renamed = new Map(Object.entries(ids.renamed || {}).map(([a, b]) => [nz(a), b]).filter(([a]) => !byNorm.has(a)));
  const old = new Map(Object.entries(OLD).map(([a, b]) => [nz(a), b]));
  const swaps = read('gem_swaps.json') || { gone: [], skills: {}, jobs: {}, common: {} };
  // supports 1.0 took out of its tables altogether (tools/gem_swaps.py "deleted"): their names are known, so a guide's
  // "Ancestral Call Iii" is read as the gone Ancestral Call III and swapped
  for (const n of swaps.deleted || []) if (!byNorm.has(nz(n))) byNorm.set(nz(n), n);
  const R = { byNorm, byName, renamed, renamedRaw, old, swaps, gone: new Set(swaps.gone), lines: G.lines || [] };
  CACHE.set(site, R);
  return R;
}

// a guide's gem name -> the game's; null for a planner's stand-in with no name; unknown names stay as they are
function gemName(n, R) {
  if (!n || typeof n !== 'string') return n;
  if (/^preview\d+-gem-/.test(n)) return null;
  const k = nz(n);
  if (R.old.has(k)) return R.old.get(k);
  if (/^(Companion|Spectre):/.test(n)) return n;                  // named after the beast it holds
  if (R.byNorm.has(k)) return R.byNorm.get(k);
  if (R.renamed.has(k)) return gemName(R.renamed.get(k), R);
  const m = /^(.*\S)\s+(\d+)$/.exec(n);                           // a web address's "unleash-2": the support Unleash
  if (m && R.byNorm.has(nz(m[1]))) return R.byNorm.get(nz(m[1]));
  return n;
}

// ---- the game's support rules, as the page has them (web/tree/skills.js evalTypes, supports, fits)
function evalTypes(list, types) {
  if (!list || !list.length) return null;
  const st = [];
  for (const t of list) {
    if (t === 'AND') { const b = st.pop(), a = st.pop(); st.push(!!(a && b)); }
    else if (t === 'OR') { const b = st.pop(), a = st.pop(); st.push(!!(a || b)); }
    else if (t === 'NOT') st.push(!st.pop());
    else st.push(types.has(t));
  }
  return st.some(Boolean);
}
const pick = (R, n, support) => {
  if (/^Companion:/.test(n)) n = 'Tame Beast'; else if (/^Spectre:/.test(n)) n = 'Bind Spectre';
  const l = R.byName.get(n) || [];
  const s = (g) => ((g.kind === 'support') === !!support ? 8 : 0) + (g.tier ? 2 : 0) + (g.soon ? 0 : 1);
  return [...l].sort((a, b) => s(b) - s(a))[0] || null;
};
function fits(sup, parent, others) {
  if (parent.noSupport) return false;
  if (others.some((o) => o.id === sup.id || (o.kind === 'support' && (o.family || []).some((f) => (sup.family || []).includes(f))))) return false;
  const extra = others.flatMap((o) => o.added || []);
  const own = parent.bound || parent;
  const sets = [[own.types, own.minionTypes], ...(parent.parts || []).map((x) => [x.types, x.minionTypes])].map(([t, m]) => [new Set([...(t || []), ...extra]), new Set(m || [])]);
  if (parent.meta) for (const o of others) if (o.kind !== 'support' && o.types) for (const x of [o, ...(o.parts || [])]) sets.push([new Set([...x.types, ...extra, ...(parent.holds ? parent.holds.added || [] : ['Triggered'])]), new Set(x.minionTypes || [])]);
  return sets.some(([t, m]) => evalTypes(sup.allowed, m.size && !sup.noMinion ? new Set([...t, ...m]) : t) !== false && evalTypes(sup.excluded, t) !== true);
}
// what the skill itself does, in the game's words: its description, tags and lines (with those of a skill it triggers)
function says(g, R) {
  const last = (g.levels || [])[(g.levels || []).length - 1];
  return [g.desc, g.text, (g.tags || []).join(' '), ...((last && last.s) || []).map((i) => (typeof i === 'number' ? R.lines[i] : i))].filter((x) => typeof x === 'string').join('\n');
}

// what takes a gone support's place in this skill: { name, fill } (fill: it does not do the gone gem's job, only takes
// its slot, and why); null when nothing fits
function replacement(old, skill, supports, level, R) {
  const parent = pick(R, skill, false);
  const others = supports.map((n) => pick(R, n, true)).filter(Boolean);
  if (!parent) return null;
  const subject = [parent, ...(parent.meta ? others.filter((o) => o.kind !== 'support') : [])];
  const minion = subject.some((g) => ((g.bound || g).types || []).some((t) => /^(CreatesMinion|Minion)$/.test(t)));
  const types = new Set(subject.flatMap((g) => [...((g.bound || g).types || []), ...(minion ? (g.bound || g).minionTypes || [] : [])]));
  const good = (c) => {
    if (c.says && !subject.some((g) => new RegExp(c.says).test(says(g, R)))) return null;
    if (c.type && !types.has(c.type)) return null;
    if (c.minion !== undefined && c.minion !== minion) return null;
    const g = pick(R, c.g, true);
    return g && g.kind === 'support' && g.tier && fits(g, parent, others) ? g : null;
  };
  // a choice marked fill (tools/gem_swaps.py) takes the slot without doing the gone gem's job: the note says why
  const jobs = (R.swaps.jobs[old] || []).map((c) => (typeof c === 'string' ? { g: c } : c)).map((c) => { const g = good(c); return g && { g, fill: c.fill || null }; }).filter(Boolean);
  const now = (l) => l.find((x) => TIER_LEVEL[x.g.tier] <= level);
  // (next to a Brutality, which takes every other kind of damage away, no support that adds some)
  const pure = others.some((o) => (o.family || []).includes('Brutality'));
  const usual = () => (R.swaps.common[parent.name] || []).map((g) => good({ g })).filter((g) => g && !(pure && /Attunement|Elemental|Infusion|Penetration|Exposure|Freeze|Ignite|Shock/.test(g.name))).map((g) => ({ g, fill: null }));
  // the first that the stage's level can have; then what 1.0 guides put on this skill; then the job at any level
  const job = now(jobs), use = job ? null : now(usual()), x = job || use || jobs[0];
  if (!x) return null;
  const nojob = (R.swaps.nojob || {})[old], real = jobs.find((y) => !y.fill);
  return { name: x.g.name, fill: x.fill || (use ? nojob || (real ? `what does its job (${real.g.name}) needs a higher level` : 'no support in 1.0 does its job on this skill') : null) };
}

// gem names inside a guide's own sentences (a stage's note): 1.0's name for a renamed one, and for a gem that is gone the
// one this build has in its place. A sentence that talks about the change itself is left as it is
function fixText(t, R, inPlace) {
  if (!R.textRe) {
    const to = new Map();
    for (const [a, b] of R.renamedRaw) if (/ /.test(a) && b !== a && !b.startsWith(a) && (!R.byName.has(a) || R.gone.has(a))) to.set(a, b);
    for (const a of [...R.gone, ...Object.keys(R.swaps.skills)]) if ((/ /.test(a) || /^(Ballistics|Blindside|Refutation)$/.test(a)) && !/^(Armour Break|First Blood)$/.test(a)) to.set(a, null);
    for (const a of ['Cold', 'Fire', 'Lightning']) to.set(`${a} Penetration`, 'Elemental Penetration');
    R.textTo = to;
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    R.textRe = new RegExp(`(?<![A-Za-z'])(${[...to.keys()].sort((a, b) => b.length - a.length).map(esc).join('|')})(?! (?:I|II|III|IV)\\b)(?![A-Za-z'])`, 'g');
  }
  // a line about the numbers of a gem that is gone is true of no other gem: it goes
  const gone = (a) => R.textTo.get(a) === null || R.gone.has(R.textTo.get(a));
  t = t.split('\n').filter((l) => !(/no downside|\bMORE crit/i.test(l) && [...l.matchAll(R.textRe)].some((m) => gone(m[1])))).join('\n');
  return t.replace(R.textRe, (m, a, at) => {
    if (/\bDeadly $/.test(t.slice(0, at)) || /^[^.\n]{0,90}\b(removed|no longer|gone|changed|renamed|in the past)\b/i.test(t.slice(at + a.length))) return m;
    let to = R.textTo.get(a);
    if (to === null || R.gone.has(to)) {
      const g = to || a, first = (R.swaps.jobs[g] || [])[0];
      to = R.swaps.skills[g] || inPlace.get(g) || (first && (typeof first === 'string' ? first : null));
    }
    // a sentence that names both ranks of a gone gem keeps two: Upwelling I and II both became Puppet Master II (27 Dec 2026)
    if (to && / I$/.test(a) && / II$/.test(to) && t.includes(`${a}I`) && R.byName.has(to.slice(0, -1))) to = to.slice(0, -1);
    return to || m;
  });
}

// one build, changed in place. Returns { names, swaps } counts
function fixBuild(b, R, stageLevel) {
  let names = 0, swaps = 0;
  const said = new Map();                                        // gone gem -> what took its place
  const fills = new Map();                                       // gone gem -> { gem that only fills its slot: why }
  const note = (a, c, why) => {
    if (!said.has(a)) said.set(a, new Set());
    if (c) said.get(a).add(c);
    if (why) { if (!fills.has(a)) fills.set(a, new Map()); fills.get(a).set(c || '', why); }
  };
  for (const st of b.stages || []) {
    const level = stageLevel(st);
    // a planner's stand-in for a skill not yet out, with no name anywhere in the guide
    if (Array.isArray(st.gems)) { const n = st.gems.length; st.gems = st.gems.filter((r) => gemName(r.skill, R) !== null); names += n - st.gems.length; }
    // a support gem heading a row: the skill in the row goes first (a planner's order); with none (an old weapon's
    // skill, the weapon since swapped) there is nothing to support
    if (Array.isArray(st.gems)) {
      const isSkill = (n) => /^(Companion|Spectre):/.test(n || '') || (R.byName.get(gemName(n, R)) || []).some((g) => g.kind !== 'support');
      const isSupport = (n) => { const l = R.byName.get(gemName(n, R)) || []; return l.length > 0 && l.every((g) => g.kind === 'support'); };
      const nm = (x) => (typeof x === 'string' ? x : x && x.name);
      st.gems = st.gems.filter((r) => {
        if (!r.skill || !isSupport(r.skill)) return true;
        names++;
        const i = (r.supports || []).findIndex((x) => isSkill(nm(x)));
        if (i < 0) return false;
        const head = nm(r.supports[i]);
        r.supports[i] = typeof r.supports[i] === 'string' ? r.skill : { ...r.supports[i], name: r.skill };
        r.skill = head;
        return true;
      });
    }
    for (const row of st.gems || []) {
      for (const k of ['skill', 'name']) {
        const nw = gemName(row[k], R);
        if (nw && nw !== row[k]) { row[k] = nw; names++; }
        const to = R.swaps.skills[row[k]];
        if (to) { note(row[k], to); row.was = { ...row.was, [to]: row[k] }; row[k] = to; swaps++; row.moved = true; }
      }
      if (!Array.isArray(row.supports)) { delete row.moved; continue; }
      const nameOf = (x) => (typeof x === 'string' ? x : x && x.name);
      const put = (x, n) => (typeof x === 'string' ? n : { ...x, name: n });
      let list = [];
      for (const x of row.supports) {
        const nw = gemName(nameOf(x), R);
        if (nw === null) { names++; continue; }
        if (nw !== nameOf(x)) names++;
        list.push(nw === nameOf(x) ? x : put(x, nw));
      }
      for (let i = 0; i < list.length; i++) {
        const n = nameOf(list[i]);
        const skill = R.swaps.skills[n];
        // a gone support whose name a skill gem shares is the skill when the row's gem holds skills (a Meta gem)
        const isGone = R.gone.has(n) && !(pick(R, n, true) || { kind: 'support' }).tier;
        if (!skill && !isGone) continue;
        const rest = list.filter((_, j) => j !== i).map(nameOf).filter((x) => !R.gone.has(x));
        const r = skill ? { name: skill } : replacement(n, row.skill, rest, level, R);
        const to = r && r.name, why = r ? r.fill : (R.swaps.nojob || {})[n];
        note(n, to, why); swaps++;
        if (to) { row.was = { ...row.was, [to]: n }; list[i] = put(list[i], to); } else { list.splice(i, 1); i--; }
      }
      // a skill that took a gone one's place keeps the supports that work on it
      if (row.moved) {
        const parent = pick(R, row.skill, false);
        list = list.filter((x) => { const g = pick(R, nameOf(x), true); return !g || g.kind !== 'support' || fits(g, parent, []); });
        delete row.moved;
      }
      row.supports = list;
    }
  }
  // Blasphemy written inside the curse it holds (24 Dec 2026, one step of a guide whose other steps have it right): the app
  // lost the Blasphemy and cast the curse by hand. "Turn socketed Curse skills into vile Auras": the curse goes in Blasphemy
  for (const st of b.stages || []) for (const row of st.gems || []) {
    const me = pick(R, row.skill, false), at = (row.supports || []).findIndex((x) => (typeof x === 'string' ? x : x && x.name) === 'Blasphemy');
    if (at < 0 || !me || me.meta || !(me.types || []).includes('AppliesCurse')) continue;
    row.supports = [row.skill, ...row.supports.filter((x, i) => i !== at)]; row.skill = 'Blasphemy'; names++;
  }
  // the guide's own words, and its ascendancy order
  const inPlace = new Map();
  // (only a gem the row still holds: one a later step swapped out again, Break Endurance for Heft, is not named in the
  // guide's words, or a remake, which no longer knows it only filled the slot, names a gem the build does not use)
  const holds = (row, n) => (row.supports || []).some((x) => (typeof x === 'string' ? x : x && x.name) === n) || row.skill === n;
  for (const st of b.stages || []) for (const row of st.gems || []) for (const [to, a] of Object.entries(row.was || {})) if (!inPlace.has(a) && holds(row, to) && !(fills.has(a) && fills.get(a).has(to))) inPlace.set(a, to);
  for (const st of b.stages || []) {
    if (typeof st.note === 'string') { const t = fixText(st.note, R, inPlace); if (t !== st.note) { st.note = t; names++; } }
    // "Grants Skill: Level 19 Spiraling Conspiracy" on a worn item
    const grant = (t) => t.replace(/(Grants Skill: (?:Level (?:\([^)]*\)|\d+) )?)([^\n]+)/g, (m, a, n) => { const to = R.renamedRaw.find(([x]) => x === n.trim()); if (!to || R.byName.has(n.trim())) return m; names++; return a + to[1]; });
    for (const it of st.gear || []) {
      if (Array.isArray(it.mods)) it.mods = it.mods.map((m) => (typeof m === 'string' ? grant(m) : m));
      if (typeof it.pob === 'string') it.pob = grant(it.pob);
    }
    if (Array.isArray(st.ascendancyOrder)) st.ascendancyOrder = st.ascendancyOrder.map((x) => { const to = R.renamedRaw.find(([a]) => a === x); if (to && !R.byName.has(x)) { names++; return to[1]; } return x; });
  }
  // the notes. A gem 1.0 renamed and took out in one go (Rapid Attacks III, "Frantic Rapid Attacks") is told once, by
  // the name the guide uses
  const ps = b.problems || [];
  const at = ps.findIndex((p) => RENAMED.test(p));
  const alias = new Map();
  if (at >= 0) {
    const [, head, rest] = RENAMED.exec(ps[at]);
    const left = rest.split('; ').filter((x) => {
      const [a, c] = x.split(' is now ');
      if (!c || !(R.gone.has(c) || R.swaps.skills[c])) return true;
      alias.set(c, roman(a)); return false;
    });
    const text = head + left.map((x) => { const [a, c] = x.split(' is now '); return c ? `${roman(a)} is now ${gemName(c, R)}` : x; }).join('; ');
    if (!left.length) ps.splice(at, 1); else ps[at] = text;
  }
  if (said.size) {
    const line = GONE_NOTE + [...said].map(([a, c]) => {
      const f = fills.get(a) || new Map(), job = [...c].filter((x) => !f.has(x)), fill = [...c].filter((x) => f.has(x));
      const why = [...new Set(f.values())].join(', ');
      const parts = [];
      if (job.length) parts.push(job.join(' or '));
      if (fill.length) parts.push(`${job.length ? 'elsewhere ' : ''}${fill.join(' or ')} only ${fill.length > 1 ? 'fill' : 'fills'} its slot (${why})`);
      else if (!job.length) parts.push(f.size ? `left out (${why})` : 'left out');
      return `${alias.get(a) || a}: ${parts.join(', ')}`;
    }).join('; ');
    b.problems = ps.filter((p) => !p.startsWith(GONE_NOTE)).concat([line]);
  }
  return { names, swaps };
}

function gemNames({ dir, site, slugs, write, log, stageLevel }) {
  site = site || path.join(dir, '..');
  const R = rules(site);
  if (!R) return;
  const ixFile = path.join(dir, 'index.json');
  const list = slugs ? [...slugs] : (fs.existsSync(ixFile) ? JSON.parse(fs.readFileSync(ixFile, 'utf8')).map((e) => e.slug)
    : fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)));
  let builds = 0, names = 0, swaps = 0;
  for (const slug of list) {
    const bf = path.join(dir, `${slug}.json`);
    if (!fs.existsSync(bf)) continue;
    const b = JSON.parse(fs.readFileSync(bf, 'utf8'));
    const was = JSON.stringify(b);
    const r = fixBuild(b, R, stageLevel);
    if (JSON.stringify(b) === was) continue;
    builds++; names += r.names; swaps += r.swaps;
    write(bf, b);
  }
  log(`build fixes: ${names} gem names made the game's and ${swaps} gems no longer in the game replaced, in ${builds} builds`);
}

module.exports = { gemNames, gemName, fixBuild, fixText, rules, fits, pick, nz, roman, GONE_NOTE };

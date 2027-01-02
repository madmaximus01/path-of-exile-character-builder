(function (root) {
  const COC = 'Cast on Critical', COEA = 'Cast on Elemental Ailment';
  const DIGIT = { 1: 'i', 2: 'ii', 3: 'iii', 4: 'iv', 5: 'v' };
  const ATTRS = [['Strength', 'Str'], ['Dexterity', 'Dex'], ['Intelligence', 'Int']];
  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()      // (accents off, as skills.js: "Morrigans Insight")
   .replace(/[^a-z0-9]/g, '');
  let G = null, NODES = null, ASC = null;
  const Steps = typeof module === 'object' && module.exports ? require('./step_levels.js') : root.StepLevels;
  const Weapons = typeof module === 'object' && module.exports ? require('./weapon_gems.js') : root.WeaponGems;

  function init({ gems, tree }) {
    G = new Map();
    for (const g of gems.gems || gems) { const k = norm(g.name); if (!G.has(k)) G.set(k, []); G.get(k).push(g); }
    NODES = new Map((tree.nodes || []).map((n) => [String(n.id), n]));
    ASC = new Map();
    for (const c of tree.classes || []) for (const a of c.ascendancies || []) ASC.set(`${a.base || a.id}|${a.name}`, a.id);
  }

  // web/tree/skills.js resolve(), as compare_damage.py has it
  function resolve(name, slot, parent, gear, set) {
    if (/^companion:/i.test(name)) name = 'Tame Beast';
    else if (/^(spectre:|summon spectre$)/i.test(name)) name = 'Bind Spectre';
    const k = norm(name);
    let found = G.get(k);
    const m = !found && /^(.*?)(\d)$/.exec(k);
    if (m) found = G.get(m[1] + (DIGIT[m[2]] || '')) || G.get(m[1]);
    if (!found) return null;
    const score = (g) => (slot === 'support' ? (g.kind === 'support' ? 8 : parent && parent.meta ? 4 : 0) : g.kind !== 'support' ? 8 : -99)
      + (g.cats && g.cats.length ? 2 : 0) + (g.soon ? 0 : 1);
    const best = (gear && slot === 'skill' && found.length > 1 && Weapons.byWeapon(found, gear, set)) || found.slice().sort((a, b) => score(b) - score(a))[0];     // a stable sort: the first of a tie, as Python's
    return score(best) < 0 ? null : best;
  }
  function rows(gems, gear) {
    return (gems || []).map((s) => {
      const g = resolve(s.skill, 'skill', null, gear, s.weaponSet);
      const sup = (s.supports || []).slice(0, 5).map((n) => { const x = resolve(n, 'support', g); return x ? x.id : '?' + n; });
      const r = { gem: g ? g.id : '?' + s.skill, level: Math.min(21, Math.max(1, s.level || 20)), supports: sup };
      for (const k of ['quality', 'count', 'weaponSet']) if (s[k]) r[k] = s[k];
      if (s.inner) { r.inner = {}; (s.supports || []).slice(0, 5).forEach((n, i) => { if (s.inner[n]) r.inner[sup[i]] = s.inner[n]; }); }
      const mm = /^(companion|spectre):\s*(.+)$/i.exec(s.skill);
      if (mm && !/\{\d\}/.test(mm[2])) { r.minion = s.skill; if (s.monster) r.monster = s.monster; }
      return r;
    });
  }
  // the level that gives a stage its points: one a level from 2, and 24 from quests (fewer early on)
  function levelOf(st) {
    const c = st.counts || {};
    const n = (c.main || 0) + Math.max(c.set1 || 0, c.set2 || 0, c.set3 || 0);
    // Python's round(): a half goes to the even number (12.5 -> 12), where Math.round would give 13
    const half = (x) => { const f = Math.floor(x), d = x - f; return d > 0.5 || (d === 0.5 && f % 2) ? f + 1 : f; };
    return Math.max(2, Math.min(100, n + 1 - Math.min(24, half(n * 0.25))));
  }
  function request(b, st, level) {
    const on = new Set((st.alloc || []).map(([i]) => i));
    const name = b.ascendancy || 'None', step = Steps.step(st.title);
    return { cls: b.class, asc: ASC.get(`${b.ascId}|${name}`) || b.ascId || '', ascName: name, level: level || levelOf(st),
      alloc: st.alloc, attr: [...(st.attr || [])], jewels: st.jewels || [],      // (the engine leaves out one whose socket is not taken)
      variants: Object.entries(st.choices || {}).filter(([n]) => on.has(parseInt(n, 10))).map(([n, v]) => [parseInt(n, 10), v]),
      skills: rows(st.gems, st.gear), mainSkill: 1, gear: st.gear || [], ...(st.squireGear ? { squireGear: st.squireGear } : {}), weaponSet: [2, 3].includes(st.weaponSet) ? st.weaponSet : 1,
      config: st.penalty != null ? { resistancePenalty: st.penalty } : step && step.penalty !== null ? { resistancePenalty: step.penalty } : {},      // the act's own, not the endgame's -60
      ...(st.quest ? { quest: st.quest } : {}) };
  }
  // the attribute passives a guide leaves free, as the page counts them (calc.js fillFrom)
  function fill(req, o) {
    const has = new Set((req.attr || []).map(([i]) => i));
    const ws = +o._weaponSet || req.weaponSet || 1;
    const off = new Set((req.alloc || []).filter(([, m]) => m && m !== ws).map(([i]) => i));
    const free = (req.alloc || []).map(([i]) => i).filter((i) => { const n = NODES.get(String(i)); return n && n.kind === 'attribute' && !has.has(i); })
      .sort((a, b) => (off.has(a) - off.has(b)) || (a - b));
    if (!free.length) return null;
    const need = {};
    for (const [a, k] of ATTRS) need[a] = Math.max(0, (o['Req' + k] || 0) - (o[k] || 0));
    const main = ATTRS.reduce((m, x) => ((o['Req' + x[1]] || 0) > (o['Req' + m[1]] || 0) ? x : m))[0];
    const picks = [];
    for (const i of free) {
      let a = Object.keys(need).reduce((m, x) => (need[x] > need[m] ? x : m));
      if (need[a] > 0 && !off.has(i)) need[a] -= 5; else a = main;
      picks.push([i, a]);
    }
    return { ...req, attr: (req.attr || []).concat(picks) };
  }
  // each skill's hits from the calculator's output (compare_damage.py skills_of): name -> damage a second
  function skillsOf(o) {
    const best = new Map();
    for (const [k, v] of Object.entries(o || {})) {
      if (!/^_skilldps/.test(k)) continue;
      const s = String(v), i = s.lastIndexOf('|'), n = s.slice(0, i), d = parseFloat(s.slice(i + 1));
      if (n && !/^(best |full )/i.test(n) && d > 0) best.set(n, Math.max(best.get(n) || 0, d));
    }
    return best;
  }

  // calc(req) -> { ok, out } (the page's 'calc' request or the program's calculator). req: a calculator request; names:
  // the stage's gem rows ({ skill, supports } by name), in the request's order. Each Cast on Critical group: its spells'
  // triggers a second and damage, the same with Cast on Elemental Ailment, and whether the other gem is clearly better.
  async function compare(req, names, calc, opts = {}) {
    const coc = resolve(COC, 'skill'), coea = resolve(COEA, 'skill');
    if (!coc || !coea) return [];
    const ks = (req.skills || []).map((r, k) => (r.gem === coc.id ? k : -1)).filter((k) => k >= 0);
    if (!ks.length) return [];
    if ((req.skills || []).some((r) => r.gem === coea.id)) return ks.map((k) => ({ row: k, kept: 'the build already has Cast on Elemental Ailment' }));
    const out = async (r) => { const j = await calc(r); return j && j.ok ? j.out : null; };
    const full = async (r) => { let o = await out(r); const f = o && !opts.filled ? fill(r, o) : null; if (f) o = await out(f) || o; return o; };
    // the calculator numbers its groups as it writes them: rows with no known gem are left out
    const group = (k) => (req.skills || []).slice(0, k + 1).filter((r) => r.gem && !String(r.gem).startsWith('?')).length;
    const isSpell = (n) => { const g = resolve(n, 'support', coc); return g && g.kind !== 'support'; };
    async function triggers(r, k, n, want) {
      const got = [];
      for (let j = 1; j <= n + 1; j++) {
        const skills = r.skills.map((x, i) => (i === k ? { ...x, active: j } : x));
        const o = await out({ ...r, skills, mainSkill: group(k) });
        const name = o && o._mainSkill;
        if (!name || name === COC || name === COEA || got.some((x) => x.spell === name)) continue;
        got.push({ spell: name, rate: +o.SkillTriggerRate || 0 });
        if (want.every((s) => got.some((x) => x.spell === s))) break;      // (every spell in it is answered: six questions became two, 31 Dec 2026)
      }
      return got;
    }
    const res = [];
    const o1 = await full(req);
    for (const k of ks) {
      const sup = ((names[k] || {}).supports || []).filter(Boolean);
      const spells = [...new Set(sup.filter(isSpell))];
      if (!spells.length || !o1) continue;
      const adds = (o) => { const m = skillsOf(o); return spells.reduce((s, n) => s + (m.get(n) || 0), 0); };
      const a = await triggers(req, k, sup.length, spells);
      const req2 = { ...req, skills: req.skills.map((x, i) => (i === k ? { ...x, gem: coea.id } : x)) };
      const o2 = await full(req2);
      const b2 = await triggers(req2, k, sup.length, spells);
      // (the gem casts all its spells at once: the rate of one, not their sum; three that go off once in 450 seconds passed as once in 150, 26 Dec 2026)
      const r1 = Math.max(0, ...a.map((x) => x.rate)), r2 = Math.max(0, ...b2.map((x) => x.rate));
      const row = { row: k, spells, coc: r1, coea: r2, cocAdds: Math.round(adds(o1)), coeaAdds: o2 ? Math.round(adds(o2)) : null };
      if (r1 < 0.005 && r2 < 0.005) row.kept = 'both fire less than once in 200 seconds';
      else row.better = r2 >= r1 * 1.1 && row.coeaAdds != null && row.coeaAdds >= row.cocAdds;
      res.push(row);
    }
    return res;
  }
  // the words for a group where the other gem is better
  const say = (x) => `Cast on Elemental Ailment would fire ${x.spells.join(' and ')} ${x.coc ? (x.coea / x.coc).toFixed(1) + ' times as often' : 'where Cast on Critical never does'}`
    + ` (${x.coea.toFixed(3)} a second against ${x.coc.toFixed(3)}) with the same spells and supports, against a pinnacle boss`;

  const ready = () => !!G;
  const api = { init, ready, request, rows, resolve, levelOf, fill, skillsOf, compare, say, COC, COEA };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TriggerCompare = api;
})(typeof window !== 'undefined' ? window : globalThis);

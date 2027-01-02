'use strict';
// The jewels of every build brought to what 1.0 jewels can have (22 Dec 2026: 60 builds still showed "increased Critical Hit
// Chance" on jewels, which 1.0 took off them, so their critical hit chance read far too high). The lines a jewel can have come
// from the game's own 1.0 tables (web/tree/data/mods: pools.json, pool/, mods.json; tools/build_mod_pools.py).
//   - critical hit chance (plain, for attacks, for spells, minions' own outside Time-Lost jewels), the critical damage bonus of spells, of attacks or of one weapon,
//     and one weapon's attack speed: on no 1.0 jewel. Each becomes the plain form if the jewel can have it and has not got it
//     yet, else the first of the stage's own kind (a spell build: cast speed; an attack one: attack speed; minions: theirs)
//     that it can; with none left the line comes off. The new line has the middle of its 1.0 range.
//   - a line 1.0 kept but with less: on a guide from before 1.0, down to the most 1.0 gives (not on a corrupted jewel or one
//     with "increased effect of prefixes / suffixes"); on any guide where the line came from a site's code for the modifier
// Unique jewels, corrupted and unknown lines stay as they are. The build says it in its notes.
const { shared } = require('./data_file');
const fs = require('fs');
const path = require('path');
const NOTE = 'its jewels on 1.0: ';
const NOT_HIT = new Set(['HasReservation', 'Persistent', 'Buff', 'Warcry', 'Banner', 'AppliesCurse', 'Mark', 'Movement', 'Travel']), MARGIN = 1.3;
const BASES = ['Time-Lost Ruby', 'Time-Lost Emerald', 'Time-Lost Sapphire', 'Time-Lost Diamond', 'Ruby', 'Emerald', 'Sapphire', 'Diamond'];
const RAD = /^(Notable|Small) Passive Skills in Radius also grant /i;
const GONE = [
  [/^\d+(\.\d+)?% increased Critical Hit Chance( for Attacks| for Spells| with \w+)?$/i, null],
  [/^\d+(\.\d+)?% increased Critical (Spell Damage Bonus|Damage Bonus (for Attack Damage|with \w+))$/i, '% increased Critical Damage Bonus'],
  [/^\d+(\.\d+)?% increased Attack Speed with \w+$/i, '% increased Attack Speed'],
  [/^Minions have \d+(\.\d+)?% increased Critical Hit Chance$/i, null],      // only on Time-Lost jewels now
];
const WANT = {
  spell: ['% increased Cast Speed', '% increased Critical Damage Bonus', '% increased Skill Effect Duration', '% increased chance to inflict Ailments'],
  attack: ['% increased Attack Speed', '% increased Critical Damage Bonus', '% increased amount of Life Leeched', '% increased Stun Buildup'],
  minion: ['Minions have % increased Attack and Cast Speed', 'Minions have % increased Critical Damage Bonus', 'Minions have +% to all Elemental Resistances'],
};
const strip = (s) => String(s).replace(/\[([^\]|]*\|)?([^\]]*)\]/g, '$2').trim();
const shape = (s) => strip(s).replace(/\(\s*-?\d+(\.\d+)?\s*-\s*-?\d+(\.\d+)?\s*\)|\d+(\.\d+)?/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const range = (t) => { const m = /\(\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*\)/.exec(t) || /()?(\d+(?:\.\d+)?)/.exec(t); return m ? [Number(m[1] || m[2]), Number(m[2])] : null; };

function jewels1_0({ dir, site = null, slugs = null, write, log = () => {} }) {
  const D = path.join(site || path.join(dir, '..'), 'data'), res = { builds: 0, swapped: 0, off: 0, lowered: 0 };
  const pf = path.join(D, 'mods', 'pools.json');
  if (!fs.existsSync(pf)) return res;
  const j = (f) => shared(f);
  const pools = j(pf).bases, mods = j(path.join(D, 'mods', 'mods.json')).mods, types = new Map(j(path.join(D, 'gems.json')).gems.map((g) => [g.name, g.types || []]));
  const uniq = fs.existsSync(path.join(D, 'support_needs.json')) ? j(path.join(D, 'support_needs.json')).uniques || {} : {};
  const cache = new Map();
  const lines = (base) => {        // shape -> its 1.0 text
    if (!cache.has(base)) {
      const m = new Map(), f = path.join(D, 'mods', 'pool', `${pools[base]}.json`);
      if (pools[base] && fs.existsSync(f)) for (const g of j(f)) for (const q of g.mods) for (const t of (mods[q[0]] || {}).text || []) { const s = shape(t), old = m.get(s); if (!old || range(strip(t))[1] > range(old)[1]) m.set(s, strip(t)); }
      cache.set(base, m);
    }
    return cache.get(base);
  };
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json') || f === 'index.json' || (slugs && !slugs.has(f.slice(0, -5)))) continue;
    const b = j(path.join(dir, f)), old = !/^[1-9]/.test(String(b.patch || '')), was = new Set(), now = new Set();
    let ch = false, low = 0;
    for (const st of b.stages || []) {
      const worn = (st.gear || []).map((g) => `${JSON.stringify(g.mods || [])} ${uniq[g.name] || ''}`).join(' ');
      const fixed = /your critical damage bonus is \d|(?<!against )you have no critical damage bonus|never deal critical hits/i.test(worn);      // (Maligaro's Virtuosity: nothing raises it)
      const ty = (st.gems || []).slice(0, 3).map((g) => types.get(g.skill) || []);
      const first = ty.some((t) => t.includes('Attack')) ? 'attack' : ty.some((t) => t.includes('Spell') && !t.includes('Minion') && !t.includes('CreatesMinion')) ? 'spell' : ty.some((t) => t.includes('CreatesMinion') || t.includes('Minion')) ? 'minion' : 'spell';
      // what the build hits with: the kind with the most supports on its hitting skills, where that is clearly more than the kind of the
      // first three listed, which can be a buff or a campaign bow (26 Dec 2026: attack speed on three jewels of a Frostbolt build)
      const has = { attack: 0, spell: 0, minion: 0 };
      for (const g of st.gems || []) {
        const t = types.get(g.skill) || [], w = /^(Companion|Spectre): /.test(g.skill) || t.some((x) => /^(Minion|CreatesMinion)$/.test(x)) ? 'minion' : t.includes('Attack') ? 'attack' : t.includes('Spell') ? 'spell' : '';
        if (w && (w === 'minion' || (g.skill !== 'Parry' && !t.some((x) => NOT_HIT.has(x)) && t.some((x) => x === 'Hit' || x === 'DamageOverTime')))) has[w] += (g.supports || []).length;
      }
      const most = Object.keys(has).sort((x, y) => has[y] - has[x])[0], kind = has[most] > has[first] * MARGIN ? most : first;
      for (const w of st.jewels || []) {
        if (w.unique || w.pob && /corrupted/i.test(w.pob)) continue;
        const nm = String(w.name || w.jewel || '').replace(/time[ -]lost/i, 'Time-Lost'), base = BASES.find((x) => nm.toLowerCase().includes(x.toLowerCase()));
        const pool = base && lines(base), key = (w.lines || []).length ? 'lines' : 'mods', L = w[key];
        if (!pool || !pool.size || !Array.isArray(L) || L.some((x) => /^corrupted$/i.test(x))) continue;
        const eff = L.some((x) => /increased effect of (prefixes|suffixes)/i.test(x)), out = [];
        const got = new Set(L.map((x) => shape(String(x).replace(RAD, ''))));
        L.forEach((x, i) => {
          if (typeof x !== 'string') { out.push([x, i]); return; }
          const pre = (RAD.exec(x) || [''])[0], bare = strip(x).replace(RAD, ''), s = shape(bare);
          const hit = pool.has(s) ? null : GONE.find(([rx]) => rx.test(bare));
          if (hit) {
            const mine = /^Minions/i.test(bare) ? 'minion' : kind;
            const to = [hit[1], ...WANT[mine], ...WANT[mine === 'attack' ? 'spell' : 'attack'].slice(1, 2)].filter(Boolean).map(shape).find((q) => pool.has(q) && !got.has(q) && !(fixed && /^% increased critical damage bonus$/.test(q)));
            was.add(bare.replace(/\d+(\.\d+)?% /, ''));
            ch = true;
            if (!to) { res.off++; return; }
            const t = pool.get(to), r = range(t);
            got.add(to); res.swapped++;
            const line = t.replace(/\(\s*\d+(\.\d+)?\s*-\s*\d+(\.\d+)?\s*\)/, String(Math.ceil((r[0] + r[1]) / 2)));
            now.add(line); out.push([pre + line, i]);
            return;
          }
          // (a guide site's code taken from another item's table, an amulet's 20% energy shield: 25 Dec 2026, 44 builds, new guides too. With a line that raises the effect of suffixes the number is mostly the raised one already: left)
          const code = key === 'lines' && Array.isArray(w.mods) && /^[A-Za-z]+\w*\d*_*$/.test(String(w.mods[i] || ''));
          if (!eff && (code || old) && pool.has(s)) {
            const r = range(pool.get(s)), v = /\d+(\.\d+)?/.exec(bare);
            if (r && v && Number(v[0]) > r[1] * 1.001) { out.push([pre + bare.replace(v[0], String(r[1])), i]); res.lowered++; low++; ch = true; return; }
          }
          out.push([x, i]);
        });
        if (key === 'lines' && Array.isArray(w.mods)) w.mods = out.map(([x, i]) => (x === L[i] ? w.mods[i] : x)).filter((x) => x != null);
        if (JSON.stringify(out.map((o) => o[0])) !== JSON.stringify(L)) { if (w.pob) w.pob = ''; w[key] = out.map((o) => o[0]); }
      }
    }
    if (!ch) continue;
    const says = [was.size ? `1.0 jewels like these can not have ${[...was].map((x) => `"${x}"`).join(', ')}, so ${now.size ? `look for ${[...now].map((x) => `"${x}"`).join(', ')} instead` : 'those lines are left out'}` : '', low ? `${low} line${low > 1 ? 's' : ''} brought down to the most a 1.0 jewel gives` : ''].filter(Boolean).join('; ');
    const k = (b.problems || []).findIndex((p) => String(p).startsWith(NOTE));
    if (k >= 0) b.problems[k] = NOTE + says; else b.problems = [...(b.problems || []), NOTE + says];
    res.builds++; write(path.join(dir, f), b);
  }
  log(`build fixes: jewels brought to 1.0 in ${res.builds} builds: ${res.swapped} lines swapped, ${res.off} taken off, ${res.lowered} lowered`);
  return res;
}
module.exports = { jewels1_0 };

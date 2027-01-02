'use strict';
const fs = require('fs');
const path = require('path');

const NOTE = 'runes 1.0 took out, and what sits there now: ';
// And ordinary runes in the armour of a step short on resistances (30 Dec 2026): an Iron, Body or attribute rune there gives a few percent of
// armour or life, the resistance rune of the same tier 14 to 22% of the resistance that is short. Each place was measured on the build's own
// gear, one rune at a time, the best first (data/build_fixes/rune_better.json "builds": the step, the slot, what goes out and in, the toughness);
// only where the character gets tougher and the damage stays.
const BETTER = 'runes swapped for the resistances that are short: ';
const slugOf = (s) => String(s).toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const SLOT = { mainHand: 'main hand', 'weapon 1': 'main hand', 'weapon 2': 'off hand', 'body armour': 'body armour', offHand: 'off hand', body: 'body armour', helmet: 'helmet', gloves: 'gloves', boots: 'boots' };
const slotName = (s) => { if (SLOT[s]) return SLOT[s]; const m = /^(\w+?)(?: \((.*)\))?$/.exec(String(s)); return m ? (SLOT[m[1]] || m[1]) + (/ II\b/.test(m[2] || '') ? ' (Weapon Set II)' : '') : String(s); };

// The same in an item's the calculator text: "Rune: Perfect Vision Rune" and the lines it gave (critical hits: "increased Critical Hit
// Chance for Spells" and its bonded line) become the new rune's, with the item's own "increased effect of Socketed Runes" counted in.
function textSwap(g, gone, items, name) {
  if (typeof g.pob !== 'string') return null;
  const lines = g.pob.split('\n'), was = lines.map((l) => (/^Rune: (.+)$/.exec(l) || [])[1]).filter((r) => r && gone.has(slugOf(r)));
  if (!was.length) return null;
  const old = was[0], to = name(gone.get(slugOf(old))), caster = lines.some((l) => /(Spell Skills|Spell Damage|for Spells)/.test(l));
  const aug = String((items.get(to) || {}).aug || '').split('\n').map((l) => /^(Martial Weapon|Wand or Staff|Armour): (\d+)(% .+)$/.exec(l)).filter(Boolean);
  const gives = aug.find((m) => m[1] === (/^(main ?hand|weapon)/i.test(g.slot) ? (caster ? 'Wand or Staff' : 'Martial Weapon') : 'Armour'));
  if (!gives) return null;
  const more = 1 + (+((lines.map((l) => /^(\d+)% increased effect of Socketed Runes$/.exec(l)).find(Boolean) || [])[1] || 0)) / 100, add = Math.round(gives[2] * more * was.length);
  const out = lines.map((l) => (l === `Rune: ${old}` ? `Rune: ${to}` : l)).filter((l) => !/^\{enchant\}\{rune\}(Bonded: )?\d+% increased Critical (Hit Chance|Damage Bonus)/.test(l));
  const gone2 = lines.length - out.length, at = out.findIndex((l) => l.startsWith('{enchant}{rune}') && l.endsWith(gives[3]) && !l.includes('Bonded'));
  let put = 0;
  if (at >= 0) out[at] = out[at].replace(/\d+/, (v) => String(+v + add)); else { const i = out.findIndex((l) => /^Implicits: /.test(l)); out.splice(i + 1, 0, `{enchant}{rune}${add}${gives[3]}`); put = 1; }
  const i = out.findIndex((l) => /^Implicits: /.test(l));
  if (i >= 0) out[i] = `Implicits: ${+out[i].slice(11) - gone2 + put}`;
  return { old: gone.get(slugOf(old)), to, pob: out.join('\n') };
}

// One rune of an item's the calculator text for another: its "Rune:" line, and the numbers of the {rune} lines it gave and gives.
function textBetter(pob, from, to, items) {
  const L = pob.split('\n'), at = L.indexOf(`Rune: ${from}`);
  if (at < 0) return null;
  const more = 1 + (+((L.map((l) => /^(\d+)% increased effect of Socketed Runes$/.exec(l)).find(Boolean) || [])[1] || 0)) / 100;
  const gives = (n) => { const m = String((items.get(n) || {}).aug || '').split('\n').map((l) => /^(?:Armour|All Equipment): (\+?)([\d.]+)(.+)$/.exec(l)).find(Boolean); return m && { sign: m[1], n: +m[2] * more, tail: m[3] }; };
  const was = gives(from), now = gives(to);
  if (!was || !now) return null;
  L[at] = `Rune: ${to}`;
  const line = (g) => L.findIndex((l) => l.startsWith('{enchant}{rune}') && !l.includes('Bonded') && l.slice(15).replace(/^\+?[\d.]+/, '') === g.tail);
  let n = 0;
  const o = line(was);
  if (o >= 0) { const v = Math.round((parseFloat(L[o].slice(15).replace('+', '')) - was.n) * 100) / 100; if (v > .01) L[o] = `{enchant}{rune}${was.sign}${v}${was.tail}`; else { L.splice(o, 1); n--; } }
  const w = line(now), im = () => L.findIndex((l) => /^Implicits: /.test(l));
  if (w >= 0) L[w] = `{enchant}{rune}${now.sign}${Math.round((parseFloat(L[w].slice(15).replace('+', '')) + now.n) * 100) / 100}${now.tail}`;
  else if (im() >= 0) { L.splice(im() + 1, 0, `{enchant}{rune}${now.sign}${Math.round(now.n * 100) / 100}${now.tail}`); n++; }
  if (im() >= 0) L[im()] = `Implicits: ${+L[im()].slice(11) + n}`;
  return L.join('\n');
}

// The item's own list of lines follows its the calculator text: the rune lines of the one text out, those of the other in (30 Dec 2026:
// 17 items showed the line of the rune that was taken out, while the figures counted the new one).
function relist(g, from, to) {
  if (!Array.isArray(g.mods)) return;
  const lines = (t) => t.split('\n').filter((l) => l.startsWith('{enchant}{rune}')).map((l) => l.slice(15)), out = lines(from), mods = [...g.mods];
  for (const l of out) { const at = mods.indexOf(l); if (at >= 0) mods.splice(at, 1); }
  g.mods = [...lines(to), ...mods];
}

function runeSwap({ data, dir, site, slugs, write, log = () => {} }) {
  const read = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null);
  const lim = read(path.join(site || path.join(dir, '..'), 'data', 'rune_limits.json')), gone = new Map(((lim || {}).gone || []).map((r) => [slugOf(r), r]));
  if (!gone.size) return { builds: 0 };
  const picks = (read(path.join(data || '', 'build_fixes', 'rune_swaps.json')) || {}).builds || {};
  const better = (read(path.join(data || '', 'build_fixes', 'rune_better.json')) || {}).builds || {};
  const items = new Map((read(path.join(site || path.join(dir, '..'), 'data', 'itemdb.json')) || { items: [] }).items.map((i) => [i.n, i]));
  const ix = read(path.join(dir, 'index.json'));
  const list = slugs ? [...slugs] : (ix || []).map((e) => e.slug);
  let builds = 0;
  for (const slug of list) {
    const bf = path.join(dir, `${slug}.json`), b = read(bf);
    if (!b) continue;
    const was = JSON.stringify(b), said = new Map(), told = new Map();
    for (const st of b.stages || []) for (const g of st.gear || []) {
      const listed = JSON.stringify(g.mods);
      if (g.pobWas) { relist(g, g.pob, g.pobWas); g.pob = g.pobWas; delete g.pobWas; }
      const p = (picks[slug] || []).find((x) => x.stage === st.title && x.slot === g.slot), t = textSwap(g, gone, items, (o) => (p ? p.to : o.replace('Vision', 'Iron')));
      if (t) { g.pobWas = g.pob; g.pob = t.pob; const k = `${t.old}: ${t.to} (${slotName(g.slot)})`; said.set(k, (said.get(k) || new Set()).add(st.title)); }
      const mine = (better[slug] || []).filter((x) => x.stage === st.title && x.slot === g.slot);
      const tell = (x) => { const k = `${slotName(g.slot)}: ${x.to} in place of ${x.from}`; told.set(st, [...(told.get(st) || []), k]); };
      if (typeof g.pob === 'string') for (const x of mine) { const t2 = textBetter(g.pob, x.from, x.to, items); if (t2) { g.pobWas = g.pobWas || g.pob; g.pob = t2; if (!Array.isArray(g.runes)) tell(x); } }
      if (g.pobWas) relist(g, g.pobWas, g.pob);
      if (JSON.stringify(g.mods) !== listed) delete g.tiers;                // (gear_tiers makes them again)
      if (!Array.isArray(g.runes)) continue;
      for (const s of g.runesWas || []) if (g.runes[s.at] === s.to) g.runes[s.at] = s.from;        // (from the guide's own each time, as a fresh import does)
      delete g.runesWas;
      const did = [];
      g.runes.forEach((r, at) => {
        const old = gone.get(slugOf(r));
        if (!old) return;
        const name = p ? p.to : old.replace('Vision', 'Iron'), to = r === old ? name : slugOf(name);
        did.push({ at, from: r, to });
        const k = `${old}: ${name} (${slotName(g.slot)})`;
        said.set(k, (said.get(k) || new Set()).add(st.title));
      });
      for (const s of did) g.runes[s.at] = s.to;
      for (const x of mine) {
        const at = g.runes.findIndex((r) => slugOf(r) === slugOf(x.from));
        if (at < 0) continue;
        const from = g.runes[at], had = did.find((d) => d.at === at);
        g.runes[at] = from === slugOf(from) ? slugOf(x.to) : x.to;
        if (had) had.to = g.runes[at]; else did.push({ at, from, to: g.runes[at] });
        tell(x);
      }
      if (did.length) g.runesWas = did;
    }
    // (each note in its own place, so a repeat run gives the same order)
    const ps = [...(b.problems || [])];
    const put = (N, say) => { const at = ps.findIndex((x) => x.startsWith(N)); if (say) ps.splice(at < 0 ? ps.length : at, at < 0 ? 0 : 1, say); else if (at >= 0) ps.splice(at, 1); };
    put(NOTE, said.size && NOTE + [...said].map(([k, t]) => `${k}${(b.stages || []).length > 1 ? ` ("${[...t].join('", "')}")` : ''}`).join('; '));
    // (the same swaps in more than one step are said once)
    if (told.size) {
      const by = new Map();
      for (const [st, l] of told) { const e = (better[slug] || []).find((x) => x.stage === st.title && x.tough), k = l.map((x, i, a) => (a.indexOf(x) !== i ? '' : x + (a.filter((y) => y === x).length > 1 ? ' (' + a.filter((y) => y === x).length + ' of them)' : ''))).filter(Boolean).join(', '); by.set(k, [...(by.get(k) || []), `"${st.title}"${e ? ` (toughness up ${Math.round(e.tough)}%)` : ''}`]); }
      put(BETTER, BETTER + [...by].map(([k, t]) => `${k} in ${t.join(', ')}`).join('; '));
    }
    if (!told.size) put(BETTER, '');
    if (ps.length || b.problems) b.problems = ps;
    if (JSON.stringify(b) !== was) { write(bf, b); builds++; }
  }
  log(`runes 1.0 took out, others in their place: ${builds} builds`);
  return { builds };
}

module.exports = { runeSwap };

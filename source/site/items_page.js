// The Items page: every item in the game from data/itemdb.json (tools/build_item_db.py, made from our copy of the
// poe2wiki), searchable, with a game-style card, where to find it, how it works and which of our builds use it.
import { loadArt, pic, thumb } from './item_art.js';
import { loadTerms, mark } from './term_tips.js';
import { plain } from './plain_text.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// the lines as the item shows them: "(Hidden)" is the data's own mark for a line the game does not print, for our tools only
const seen = (l) => l.map((x) => esc(x.replace(/ \(hidden\)/gi, '')));
const STEP = 300;
let DB, BUILDS = new Map(), shown = STEP, list = [], cur = null;
const F = { q: '', cat: '', r: '', cls: '', mine: false, lvl: 0 };

function kindClass(it) {
  if (it.r === 'unique') return 'r-unique';
  if (/gems$/.test(it.cat)) return 'gem';
  if (/Currency|Omens|Runes/.test(it.cat)) return 'cur';
  return 'r-normal';
}
function hay(it) {
  return it._h ??= plain([it.n, it.b, it.c, it.cat, ...(it.mods || []), ...(it.imp || []), it.aug, it.desc, it.where, it.tags, it.stat].join('\n'));
}
function filter() {
  const words = plain(F.q).split(/\s+/).filter(Boolean);
  list = DB.items.filter((it) => (!F.cat || it.cat === F.cat) && (!F.r || it.r === F.r) && (!F.cls || it.c === F.cls)
    && (!F.mine || it.used) && (!F.lvl || !it.lv || +it.lv <= F.lvl) && words.every((w) => hay(it).includes(w)));
  // the item of just that name first, then names that start with it, have it as whole words, have every word, have one (24 Dec 2026:
  // "Arc" was 13th, after every name with those three letters in it)
  if (words.length) {
    const q = words.join(' '), rank = new Map(list.map((it) => { const n = plain(it.n); return [it, n === q ? 0 : n.startsWith(q + ' ') ? 1 : ` ${n} `.includes(` ${q} `) ? 2 : n.startsWith(q) ? 3 : words.every((w) => n.includes(w)) ? 4 : words.some((w) => n.includes(w)) ? 5 : 6]; }));
    list.sort((a, b) => rank.get(a) - rank.get(b));
  }
  shown = STEP;
  render();
  const box = $('#list').closest('.box'); if (box) box.scrollTop = 0;          // (a new list was shown from where the last one had been scrolled to, 27 Dec 2026)
}
function render() {
  $('#count').textContent = `${list.length.toLocaleString('en')} item${list.length === 1 ? '' : 's'}` + (list.length > shown ? ` (first ${shown} shown)` : '');
  $('#list').innerHTML = list.slice(0, shown).map((it, i) =>
    `<div class="it${it === cur ? ' on' : ''}" data-i="${i}"><b class="${kindClass(it)}">${thumb(30, it.n, it.b)}${esc(it.n)}</b><small>${it.v ? esc(it.v) + ' · ' : ''}${esc(it.b ? it.b : it.c)}${it.lv ? ' · lvl ' + it.lv : ''}${quick(it) != null ? ` · <span class="pr">${money(quick(it))}</span>` : ''}</small></div>`).join('');
  // (nothing found left an empty page, with no word that a kind or a level picked before still counts, 28 Dec 2026)
  if (!list.length) $('#list').innerHTML = `<div class="none">No item fits. ${F.cat || F.r || F.cls || F.mine || F.lvl ? 'The choices on the left count too: set Kind to Everything, Rarity to All and Type to Every type, and clear what is under Show.' : 'Try fewer words, or part of a name.'}</div>`;
  $('#more').hidden = list.length <= shown;
}
function fillTypes() {
  const types = [...new Set(DB.items.filter((it) => !F.cat || it.cat === F.cat).map((it) => it.c))].sort();
  $('#cls').innerHTML = '<option value="">Every type</option>' + types.map((t) => `<option value="${esc(t)}">${esc(t.replace(/([a-z])([A-Z])/g, '$1 $2'))}</option>`).join('');
  if (!types.includes(F.cls)) F.cls = '';
  $('#cls').value = F.cls;
}
function fillCats() {
  const n = (c) => DB.items.filter((it) => !c || it.cat === c).length;
  $('#cats').innerHTML = ['', ...DB.cats].map((c) =>
    `<div class="cat${c === F.cat ? ' on' : ''}" data-c="${esc(c)}"><span>${esc(c || 'Everything')}</span><i>${n(c).toLocaleString('en')}</i></div>`).join('');
}
function card(it) {
  const k = kindClass(it), head = k === 'r-unique' ? 'unique' : k === 'gem' ? 'gem' : k === 'cur' ? 'cur' : 'normal';
  const parts = [pic(it.n, it.b)];
  const top = [it.c, ...(it.props || [])].map((p) => { const [a, b] = String(p).split(/:\s(.+)/); return b ? `${esc(a)}: <b>${esc(b)}</b>` : esc(a); });
  parts.push(`<div class="ip">${top.join('\n')}</div>`);
  const req = [it.lv && `Level <b>${esc(it.lv)}</b>`, ...Object.entries(it.req || {}).map(([a, v]) => `<b>${esc(v)}</b> ${{ S: 'Str', D: 'Dex', I: 'Int' }[a]}`)].filter(Boolean);
  if (req.length) parts.push(`<div class="ip">Requires: ${req.join(', ')}</div>`);
  if (it.tags) parts.push(`<div class="tags">${esc(it.tags)}</div>`);
  if (it.desc) parts.push(`<div class="desc">${esc(it.desc)}</div>`);
  if (it.stat) parts.push(`<div class="mods">${esc(it.stat)}</div>`);
  if (it.imp) parts.push(`<div class="im">${seen(it.imp).join('\n')}</div>`);
  if (it.aug) parts.push(`<div class="aug">${esc(it.aug)}</div>`);
  if (it.mods) parts.push(`<div class="mods">${seen(it.mods).join('\n')}</div>`);
  if (it.flav) parts.push(`<div class="flav">${esc(it.flav)}</div>`);
  if (it.help) parts.push(`<div class="help">${esc(it.help)}</div>`);
  return `<div class="card"><div class="ih ${head}">${esc(it.n)}${it.b ? `<span class="b">${esc(it.b)}</span>` : ''}${it.v ? `<span class="b">${esc(it.v)}</span>` : ''}</div><div class="ib">${parts.join('')}</div></div>`;
}
let MODS = null, POOLS = null, PDB = null, ILVL = 0, MODS_PATCH = '';
const KIND_TITLE = { prefix: 'Prefixes', suffix: 'Suffixes', essence: 'Essence modifiers', desecrated: 'Desecrated modifiers', corrupted: 'Corruption (Vaal Orb) enchantments' };
const pct = (x) => (x >= 10 ? x.toFixed(0) : x >= 1 ? x.toFixed(1) : x > 0 ? x.toFixed(2) : '0') + '%';
// a data file, or null when it did not come: then it is asked for again with the next item (one failed read left every item after it
// without its modifiers, keywords or details until the page was closed, 27 Dec 2026)
const read = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null);
// poe2db's extra lists for an item type (tools/build_poe2db_mods.py): essences, Orb of Sacrifice, runes and soul cores
// in a socket, bonded runes, Liquid Emotions, the league crafts. A name that is an item opens it here.
function extraLists(pd) {
  if (!pd || !pd.lists.length) return '';
  const known = new Set(DB.items.map((x) => x.n));
  let h = '<h5>Crafting and sockets on this item type (from poe2db)</h5>';
  for (const l of pd.lists) {
    const lv = l.rows.some((r) => r.lvl), kd = l.rows.some((r) => r.k);
    h += `<details><summary>${esc(l.title)}<small>${l.rows.length}</small></summary><table><tr><th>From</th><th>Line</th>${kd ? '<th>Kind</th>' : ''}${lv ? '<th>Item level</th>' : ''}</tr>`
      + l.rows.map((r) => `<tr class="${ILVL && r.lvl > ILVL ? 'out' : ''}"><td class="n">${known.has(r.n) ? `<a href="#${encodeURIComponent(r.n)}">${esc(r.n)}</a>` : esc(r.n)}</td><td>${r.t.map(esc).join('<br>')}</td>`
        + `${kd ? `<td>${esc(r.k || '')}</td>` : ''}${lv ? `<td class="lv">${r.lvl ?? ''}</td>` : ''}</tr>`).join('') + '</table></details>';
  }
  return h;
}
async function modBlock(it) {
  if (!POOLS) POOLS = await read('data/mods/pools.json');
  const pid = it.r === 'normal' && POOLS && POOLS.bases[it.n];
  if (!pid) return '';
  // the patch from the data's own note (it said 0.5 here long after the tables were 1.0's, 20 Dec 2026)
  if (!MODS) MODS = await fetch('data/mods/mods.json').then((r) => r.json()).then((j) => { MODS_PATCH = ((j._about || '').match(/patch ([\d.]+)/) || [])[1] || ''; return j.mods; });
  if (!PDB) PDB = await read('data/mods/poe2db.json');
  const page = PDB && PDB.bases[it.n];
  const [fams, pd] = await Promise.all([fetch(`data/mods/pool/${pid}.json`).then((r) => r.json()),
    page ? fetch(`data/mods/poe2db/${page}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null]);
  // a family can hold several lines (an amulet's levels of Spell, Minion, Melee ... Skills): each its own row and its own tiers (one row,
  // "+3 to Level of all Minion Skills" was tier 2 of the Spell Skills line and not to be seen without opening it, 27 Dec 2026)
  const groups = fams.flatMap((g) => { const by = new Map(); for (const x of g.mods) { const k = MODS[x[0]].stats.map((s) => s[0]).join(); by.set(k, [...(by.get(k) || []), x]); } return [...by.values()].map((l) => ({ ...g, mods: l })); });
  const need = (m) => m.from || m.lvl;                      // the item level it needs (the game sets it apart from the modifier's own level for some)
  const W = (pd && pd.weights) || {};
  // (a weight of 1 only says "seen there, never measured": counted as a real one it made Cast Speed on a ring 0.006%, 26 Dec 2026)
  const wt = (id) => (W[id] > 1 ? W[id] : null), some = Object.values(W).some((x) => x > 1);
  const count = (k) => groups.filter((g) => g.k === k).length;
  // a line's chance: its tiers' weights (those the item level allows) over all prefixes' (or suffixes') weights
  const reach = (id) => !ILVL || need(MODS[id]) <= ILVL;
  const kindTotal = {};
  for (const g of groups) for (const [id] of g.mods) if (wt(id) != null && reach(id)) kindTotal[g.k] = (kindTotal[g.k] || 0) + wt(id);
  let h = `<div class="sec mp"><h4>Modifiers that can roll on ${esc(it.n)}</h4>`
    + `<div class="mpbar"><span>${count('prefix')} prefix and ${count('suffix')} suffix lines. Click one for its tiers.${some ? ' The % is the chance a new prefix (or suffix) is that line, among those measured.' : ''}</span>`
    + `<label title="Grey out the tiers that need a higher item level than this, and work the chances out at it">Item level <input id="mpIlvl" type="number" min="1" max="100" value="${ILVL || ''}" placeholder="any"></label></div>`;
  let kind = null;
  for (const g of groups) {
    if (g.k !== kind) { kind = g.k; h += `<h5>${KIND_TITLE[kind] || kind}</h5>`; }
    const ms = g.mods.map(([id]) => ({ id, ...MODS[id], w: wt(id) }));
    const best = ms[0];
    const can = ms.filter((m) => !ILVL || need(m) <= ILVL), from = Math.min(...ms.map(need));
    const fw = can.reduce((s, m) => s + (m.w || 0), 0), tot = kindTotal[g.k];
    const hasW = ms.some((m) => m.w != null);
    const chance = some && !hasW && g.k in kindTotal ? '<span class="ch" title="It can roll here, but nobody has measured how often">not measured</span>' : hasW && tot ? `<span class="ch" title="Chance a new ${g.k} is this line${ILVL ? ` at item level ${ILVL}` : ''} (weight ${fw.toLocaleString('en')} of ${tot.toLocaleString('en')})">${pct(100 * fw / tot)}</span>` : '';
    h += `<details><summary>${chance}${esc(best.text.join(' / ') || best.id)}<small>${ms.length} tier${ms.length > 1 ? 's' : ''}, item level ${from}${need(best) > from ? ' to ' + need(best) : ''}${ILVL && can.length < ms.length ? ` (${can.length} at item level ${ILVL})` : ''}</small></summary>`
      + `<table><tr><th>Tier</th><th>Name</th><th>Item level</th><th>Line</th>${hasW ? '<th title="Roll weight (poe2db): how often it comes up against the others. Most are 1000">Weight</th><th title="Chance a new modifier of this kind is this tier">Chance</th>' : ''}<th title="The game\'s own stat names and their ranges">Stats</th></tr>`
      + ms.map((m, i) => `<tr class="${ILVL && need(m) > ILVL ? 'out' : ''}"><td>T${i + 1}</td><td class="n">${esc(m.name)}</td><td class="lv">${need(m)}</td><td>${m.text.map(esc).join('<br>')}</td>`
        + (hasW ? `<td class="lv">${m.w ?? ''}</td><td class="lv">${m.w != null && tot && reach(m.id) ? pct(100 * m.w / tot) : ''}</td>` : '')
        + `<td class="st">${m.stats.map(([s, a, b]) => `${esc(s)} ${a === b ? a : `${a} to ${b}`}`).join('<br>')}</td></tr>`).join('')
      + `</table><div class="fact">Family <b>${esc(best.fam.join(', '))}</b> &middot; Domain <b>${esc(best.dom[1] || '?')} (${best.dom[0]})</b> &middot; GenerationType <b>${esc(best.gen[1] || '?')} (${best.gen[0]})</b>`
      + (best.tags.length ? ` &middot; Craft tags ${best.tags.map((t) => `<span class="tg">${esc(t)}</span>`).join('')}` : '') + '</div></details>';
  }
  h += extraLists(pd);
  return h + `<div class="src">Which modifiers can roll, their tiers and ranges: the game's own modifier tables${MODS_PATCH ? ` (patch ${MODS_PATCH})` : ''}. `
    + (pd && !some ? 'Nobody has measured how often each one rolls on this item type, so no chances. ' : '')
    + (pd ? `Roll weights and the crafting lists: <a href="https://poe2db.tw/us/${esc(page)}#ModifiersCalc" target="_blank" rel="noopener">poe2db</a> (the game files mark a modifier only as able to roll, not how often). The chance is counted among the prefixes (or among the suffixes) the item level allows.`
      : 'poe2db has no list for this base, so no roll weights.') + '</div></div>';
}
const PD_SHARDS = new Map();
function pdShard(n) {
  const c = n[0].toLowerCase(), k = c >= 'a' && c <= 'z' ? c : '_';
  if (!PD_SHARDS.has(k)) PD_SHARDS.set(k, read(`data/items_poe2db/${k}.json`).then((j) => { if (!j) PD_SHARDS.delete(k); return j || {}; }));
  return PD_SHARDS.get(k);
}
function pdBlock(it, d) {
  if (!d) return '';
  const known = new Set(DB.items.map((x) => x.n));
  // poe2db names a support family's first gem without the " I" our tab has (Accelerated Growth / Accelerated Growth I)
  const link = (n) => { const k = known.has(n) ? n : known.has(n + ' I') ? n + ' I' : null; return k ? `<a href="#${encodeURIComponent(k)}">${esc(n)}</a>` : esc(n); };
  const lines = (a) => a.map((x) => esc(x).replace(/\n/g, '<br>')).join('<br>');
  const tbl = (h, rows, cls = '') => `<table class="${cls}"><tr>${h.map((x) => `<th>${esc(x)}</th>`).join('')}</tr>`
    + rows.map((r) => `<tr>${h.map((_, i) => `<td>${esc(r[i] ?? '').replace(/\n/g, '<br>')}</td>`).join('')}</tr>`).join('') + '</table>';
  const box = (title, body, n) => `<details><summary>${esc(title)}${n != null ? `<small>${n}</small>` : ''}</summary>${body}</details>`;
  let h = '';
  // a unique's numbers with its own local modifiers applied (tools/build_poe2db_items.py works them out)
  if (d.pp) h += `<h5>Its numbers with its own modifiers</h5><div class="pdl">${d.pp.map((p) => { const [a, b] = p.split(/:\s(.+)/); return b ? `${esc(a)}: <b>${esc(b)}</b>` : esc(p); }).join('<br>')}`
    + '<br><span class="dim">A fresh drop (0% quality). The numbers above the modifiers are the base item\'s.</span></div>';
  if (d.gem) {
    const g = d.gem;
    h += `<h5>Gem stats</h5><div class="pdl">${(g.props || []).map((p) => { const [a, b] = p.split(/:\s(.+)/); return b ? `${esc(a)}: <b>${esc(b)}</b>` : esc(p); }).join('<br>')}`
      + `${g.req ? `<br>${esc(g.req)}` : ''}</div>`
      + (g.qual ? `<div class="pdl"><span class="dim">Quality adds (0 to 20%):</span><br><span class="md">${lines(g.qual)}</span></div>` : '')
      // only with the Gemling Legionnaire's Advanced Thaumaturgy (every gem has this second one since 0.5.0)
      + (g.qual2 ? `<div class="pdl"><span class="dim">With the Gemling Legionnaire's Advanced Thaumaturgy, quality also adds:</span><br><span class="md">${lines(g.qual2)}</span></div>` : '');
  }
  if (d.lvl) h += box('What each gem level gives and needs', tbl(d.lvl.h, d.lvl.r, 'lvt'), `${d.lvl.r.length} levels`);
  if (d.sup) h += box('Recommended supports (poe2db\'s picks)', `<table><tr><th>Tier</th><th>Supports</th></tr>${d.sup.map(([t, g]) => `<tr><td class="lv">${esc(t)}</td><td>${g.map(link).join(', ')}</td></tr>`).join('')}</table>`, d.sup.length + ' tiers');
  if (d.supp) h += box('Skills it can support', `<div class="pdl dim">${lines(d.supp.rule)}</div><div class="pdl">${d.supp.n.map(link).join(', ')}</div>`, d.supp.n.length);
  if (d.facts || d.drop) {
    const f = [...(d.facts || []), ...(d.drop ? [d.drop] : [])].filter(([k]) => !(k === 'In the game since' && it.ver));
    if (f.length) h += `<h5>Item facts</h5><div class="pdl">${f.map(([k, v]) => `${esc(k)}: <b>${esc(v)}</b>`).join(' &middot; ')}</div>`;
  }
  // the lines above follow real copies of the item, this table does not always: where the two say other numbers for one line,
  // the item's own line stands here too, without the table's ranges (24 Dec 2026: Periphery said 7-17% above and 8-14% here)
  const words = (s) => s.toLowerCase().replace(/[+-]?\(?-?\d+(\.\d+)?(-+\d+(\.\d+)?\))?/g, '#').replace(/\s+/g, ' ').trim(), nums = (s) => (s.match(/\d+(\.\d+)?/g) || []).map(Number).sort((a, b) => a - b).join();
  const own = it.r === 'unique' ? [...(it.imp || []), ...(it.mods || [])].flatMap((x) => x.split('\n')) : [];
  const newer = (t) => { const same = own.filter((o) => words(o) === words(t)); return same.length && !same.some((o) => nums(o) === nums(t)) ? same[0] : null; };
  const lineTable = (l) => '<table><tr><th>Line</th><th>Group</th><th title="The game\'s own stat names, their ranges, and whether they count for this item only (Local) or for you (Global)">Game stats</th><th>Tags</th></tr>'
      + l.map((x) => (x.hid || !x.t.some(newer) ? x : { ...x, t: x.t.map((t) => newer(t) || t), st: x.st.map(([s, , sc]) => [s, '', sc]) }))
        .map((m) => `<tr><td>${m.hid ? '<span class="dim">Hidden: not shown on the item</span>' : m.t.map(esc).join('<br>')}</td><td>${m.fam === 'Nothing' ? '' : esc(m.fam)}</td>`
        + `<td class="st">${m.st.map(([s, r, sc]) => `${esc(s)} <b>${esc((r || '').replace(/^(-?[\d.]+) - \1$/, '$1').replace(' - ', ' to '))}</b>${sc ? ` <span class="dim">${esc(sc)}</span>` : ''}`).join('<br>')}</td>`
        + `<td>${m.tags.map((t) => `<span class="tg">${esc(t)}</span>`).join('')}</td></tr>`).join('') + '</table>';
  if (d.um) h += box(it.r === 'unique' ? 'Its modifiers in detail' : 'Its built-in modifiers in detail', lineTable(d.um), d.um.length);
  // what a Martial Artist's Way of the Stonefist turns a glove's modifiers into (24 Dec 2026: they stood among the glove's own)
  if (d.sf) h += box('As Fists of Stone (Martial Artist, Way of the Stonefist)', `<div class="pdl dim">With that ascendancy passive the gloves you wear become Fists of Stone, with these modifiers in place of their own.</div>${lineTable(d.sf)}`, d.sf.length);
  if (d.uniq) h += `<h5>Uniques on this base</h5><div class="pdl">${d.uniq.map(link).join(', ')}</div>`;
  if (d.rf) {
    h += '<h5>Runeforging (Runes of Aldur)</h5>' + d.rf.map((r) => `<div class="pdc"><b>${esc(r.n)}</b><br>${r.p.map((p) => { const [a, b] = p.split(/:\s(.+)/); return b ? `${esc(a)}: <b>${esc(b)}</b>` : esc(p); }).join('<br>')}`
      + `${r.req ? `<br><span class="dim">${esc(r.req)}</span>` : ''}${r.cost ? `<br>Cost: ${esc(r.cost)}` : ''}</div>`).join('');
  }
  if (d.cult) h += `<h5>${link(d.cult.orb)}: extra lines it can add</h5><div class="pdl md">${lines(d.cult.lines)}</div>`;
  for (const r of d.rec || []) h += `<h5>${esc(r.t)}</h5>` + (r.h ? tbl(r.h.filter((x, i) => r.r.some((row) => row[i])), r.r.map((row) => row.filter((_, i) => r.r.some((x) => x[i]))))
    : `<div class="pdl">${lines(r.text)}</div>`);
  if (d.rel) h += box('Items that change how it works', `<table>${d.rel.map((r) => `<tr><td class="n">${link(r.n)}</td><td>${lines(r.t)}</td></tr>`).join('')}</table>`, d.rel.length);
  if (d.pas) h += box('Passives that name it', `<table>${d.pas.map((r) => `<tr><td class="n">${esc(r.n)}</td><td>${lines(r.t)}</td></tr>`).join('')}</table>`, d.pas.length);
  if (d.rs) h += box('Runeshape rewards (Runes of Aldur)', `<table><tr><th>Reward</th><th>How many</th><th>Area level</th></tr>${d.rs.map(([n, q, l]) => `<tr><td>${link(n)}</td><td class="lv">${esc(q || '1')}</td><td class="lv">${esc(l)}</td></tr>`).join('')}</table>`, d.rs.length);
  for (const t of d.tabs || []) h += box(t.t, tbl(t.h, t.r), t.r.length);
  if (d.hist) h += box('Version history: what each patch changed', `<table>${d.hist.map(([v, ls]) => `<tr><td class="lv">${esc(v)}</td><td>${ls.map(esc).join('<br>')}</td></tr>`).join('')}</table>`, `${d.hist.length} patch${d.hist.length === 1 ? '' : 'es'}`);
  if (!h) return '';
  return `<div class="sec mp pd"><h4>More details</h4>${h}</div>`;
}
async function fillPdb(it) {
  let d = (await pdShard(it.n))[it.n];
  if (cur !== it) return;
  // a name can be two items (Briarpatch: unique boots and a skill gem; Spark: a gem and a skill an item grants): a gem's
  // page shows only on the gem's own card (audit, 2026-12-06). A skill only an item grants (Crackling Palm) keeps it
  const isGem = (x) => /Gem$/.test(x.c || '');
  if (d && d.gem && !isGem(it) && DB.items.some((x) => x.n === it.n && isGem(x))) d = null;
  const slot = $('#pdbSlot');
  if (slot) slot.innerHTML = pdBlock(it, d);
}
// the game's keywords the item's text uses, with the game's own explanation (tools/build_item_keywords.py): every item
// gets this the same way (audit, 2026-12-06: poe2db had it for uniques and gems only)
let KW = null;
async function fillKw(it) {
  if (!KW) KW = await read('data/item_keywords.json');
  if (cur !== it || !KW) return;
  const ks = (KW.items[it.n] || []).filter((k) => KW.defs[k]);
  const slot = $('#kwSlot');
  if (!slot) return;
  slot.innerHTML = ks.length ? `<div class="sec mp pd"><h4>Keywords it uses</h4><details><summary>${ks.map((k) => esc(KW.defs[k][0])).join(', ')}<small>${ks.length}</small></summary>`
    + `<table>${ks.map((k) => `<tr><td class="n">${esc(KW.defs[k][0])}</td><td>${esc(KW.defs[k][1]).replace(/\n+/g, '<br>')}</td></tr>`).join('')}</table></details>`
    + '</div>' : '';
}
let HOW = null;
async function fillHow(it) {
  if (!HOW) HOW = await read('data/item_how.json');
  if (cur !== it) return;
  const slot = $('#howSlot');
  if (!slot) return;
  const t = HOW && HOW[`${it.n}|${it.c || ''}|${it.v || ''}`];
  slot.innerHTML = '<h4>How it works</h4>' + (t ? mark(esc(t)) + '<div class="src">Written from the game\'s own data: the wiki has no write-up for this item.</div>'
    : esc(it.desc || it.mods ? 'Nothing more than the item text above: it does what it says.' : 'The wiki says nothing more about it.'));
}
async function fillMods(it) {
  const html = await modBlock(it).catch(() => '');
  if (cur !== it) return;                                   // another item was opened meanwhile
  const slot = $('#modSlot');
  if (!slot) return;
  slot.innerHTML = html;
  const inp = $('#mpIlvl');
  if (inp) inp.onchange = () => { ILVL = Math.max(0, Math.min(100, Math.floor(+inp.value) || 0)); const open = [...slot.querySelectorAll('details')].map((d) => d.open); fillMods(it).then(() => slot.querySelectorAll('details').forEach((d, i) => { d.open = open[i]; })); };
}

let PR = null;
async function loadPrices() {
  PR = await fetch('data/item_prices.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (PR) PR = PR.exchange || PR.uniques ? { ...PR, exchange: PR.exchange || {}, uniques: PR.uniques || {} } : null;        // (a list with a part missing took the whole page down)
}
// rate: Exalted Orbs in a Divine where the price is from (a live price of another league, or of today, was counted in the kept
// list's: an Exalted Orb in Standard said 3 ex, 26 Dec 2026)
function money(div, rate) {
  if (div == null) return '';
  if (div >= 1) return `${div >= 100 ? Math.round(div).toLocaleString('en') : +div.toFixed(1)} div`;
  const ex = div * (rate || (PR && PR.exPerDivine) || 400);
  return ex >= 0.95 ? `${ex >= 10 ? Math.round(ex) : +ex.toFixed(1)} ex` : 'under 1 ex';
}
const GEM_KIND = { 'Active Skill Gem': 'Skill', 'Support Skill Gem': 'Support', 'Meta Skill Gem': 'Spirit' };
// the uncut gem a gem is cut from, and its tier (its "where" line says "Cut from an Uncut Skill Gem (tier 4)")
function uncut(it) {
  const m = /Uncut (Skill|Spirit|Support) Gem \(tier (\d+)\)/.exec(it.where || '');
  return m ? { kind: m[1], tier: +m[2] } : null;
}
// one short price for the list row and the card (null: no single price)
function quick(it) {
  if (!PR) return null;
  if (it.r === 'unique') {
    const rows = (PR.uniques[it.n] || []).filter((r) => !r[3]);
    if (!rows.length) return null;
    const mine = rows.find((r) => r[0] === it.b) || rows.slice().sort((a, b) => b[2] - a[2])[0];
    return mine[1];
  }
  const e = exPrice(it.n);
  if (e) return e.p;
  const m = MARKET && MARKET.items[marketKey(it)];
  return m ? typical(m.cheap.listings) : null;
}
// the year too, when a date is not of this year (prices of two years ago read as if they were of this week, 28 Dec 2026)
const yearOf = (x) => (new Date(x).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' });

function weekDates(from) {
  const end = new Date(from || PR.made || PR.at), start = new Date(end.getTime() - 6 * 86400000);
  const d = (x) => x.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...yearOf(x) });
  return `${d(start)} to ${d(end)}`;
}

const uniqueMade = (n) => (PR.uniquesKept || {})[n] || PR.uniquesMade || PR.made || PR.at;
const older = (iso) => new Date(PR.made || PR.at) - new Date(iso) > 36e5;                        // (not this list's own)
const shortDay = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...yearOf(iso) });
const range = (lo, hi) => (lo == null ? '' : money(lo) === money(hi) ? money(lo) : `${money(lo)} to ${money(hi)}`);
function priceTable(rows, count, countTip, from) {
  return `<table class="prt"><tr><th></th><th>Price</th><th title="The lowest and highest price it had, ${weekDates(from)}">Low to high</th><th title="${esc(countTip)}">${esc(count)}</th></tr>`
    + rows.map((r) => `<tr><td>${r.name}</td><td class="pv">${r.p != null ? money(r.p) : `<span class="dim">${esc(r.none || 'no price')}</span>`}</td>`
      + `<td${r.tip ? ` title="${esc(r.tip)}"` : ''}>${range(r.lo, r.hi)}</td><td>${r.n != null ? r.n.toLocaleString('en') + (r.cap && r.n >= 10000 ? '+' : '') : ''}${r.p != null && r.n != null && r.n < (r.few || 5) ? ' <span class="warn">few</span>' : ''}</td></tr>`).join('') + '</table>';
}
const EX_TIP = 'How many were traded on the currency exchange lately (few: the price is a rough guess)';

function exPrice(name) {
  const e = PR.exchange[name];
  return e ? { p: e[0], n: e[1], lo: e[2], hi: e[3], from: 'ggg' } : null;
}
function exRow(name, label) {
  const x = exPrice(name);
  return x ? { name: label || esc(name), p: x.p, n: x.n, lo: x.lo, hi: x.hi, few: 3, from: x.from, other: x.other, item: name } : { name: label || esc(name), none: 'not traded lately' };
}
function priceBlock(it) {
  if (!PR) return '<div class="sec price"><h4>Price to buy</h4><span class="dim">No price list yet: press "Refresh prices" on the left.</span></div>';
  let body = '';
  const name = esc(it.n);
  if (it.r === 'unique') {
    const rows = PR.uniques[it.n] || [];
    const clean = rows.filter((r) => !r[3]).sort((a, b) => (b[0] === it.b) - (a[0] === it.b) || b[2] - a[2]);
    const show = clean.length ? clean : rows;
    // named as the trade site and the in-game market show it: the unique's name, then its base (a "Runeforged" or
    // "Runemastered" base is the same unique upgraded by Runeforging, sold apart)
    body = priceTable(show.length ? show.map((r) => ({ name: `${name} ${esc(r[0])}${r[3] ? ' <span class="dim">(corrupted)</span>' : ''}`, p: r[1], n: r[2], lo: r[4], hi: r[5] }))
      : [{ name: `${name} ${esc(it.b || '')}`, none: /Endgame/.test(it.cat) ? 'not priced by poe.ninja' : 'none listed', n: /Endgame/.test(it.cat) ? null : 0 }],
    'Listed', 'How many sellers poe.ninja saw (few: the price is a rough guess)', uniqueMade(it.n));
    if (show.length && older(uniqueMade(it.n))) body += `<div class="pdl dim">Prices of ${shortDay(uniqueMade(it.n))}: poe.ninja did not answer when the list was last made.</div>`;
  } else if ((it.c === 'Skill granted by an item' || (GEM_KIND[it.c] && !uncut(it))) && marketRow(it)) {
    body = priceTable([marketRow(it)], 'Listed', 'How many are for sale on the trade site');
  } else if (it.c === 'Skill granted by an item' || (GEM_KIND[it.c] && !uncut(it))) {
    body = priceTable([{ name, none: 'not sold: an item grants it' }], 'Traded', EX_TIP);
  } else if (GEM_KIND[it.c]) {
    // a gem is bought as the uncut gem it is cut from: the cheapest level that works, and the highest
    const u = uncut(it);
    const all = Object.keys(PR.exchange).map((n) => [n, /^Uncut (\w+) Gem \(Level (\d+)\)$/.exec(n)]).filter(([, m]) => m && m[1] === u.kind && +m[2] >= u.tier)
      .map(([n, m]) => { const x = exPrice(n); return x && { n, lv: +m[2], p: x.p, t: x.n }; }).filter(Boolean).sort((a, b) => a.lv - b.lv);
    const ok = all.filter((x) => x.t >= 3), cheap = (ok.length ? ok : all).slice().sort((a, b) => a.p - b.p)[0], top = all[all.length - 1];
    const label = (x, what) => `<a href="#${encodeURIComponent(x.n)}">${esc(x.n)}</a> <span class="dim">(${what})</span>`;
    const rows = [cheap && exRow(cheap.n, label(cheap, 'cheapest that cuts it')), top && top !== cheap && exRow(top.n, label(top, top.lv === 20 ? 'highest level' : 'highest traded'))].filter(Boolean);
    body = (rows.length ? priceTable(rows, 'Traded', EX_TIP) : priceTable([{ name: `Uncut ${u.kind} Gem (Level ${u.tier}+)`, none: 'not traded lately' }], 'Traded', EX_TIP))
      + (marketRow(it) ? priceTable([marketRow(it, `${name} <span class="dim">(already cut)</span>`)], 'Listed', 'How many are for sale on the trade site') : '')
      + `<div class="pdl dim">The uncut gems are what you cut it from yourself. ${name} itself, already cut, sells on the trade site: Item price below shows it live.</div>`;
  } else if (marketWanted(it)) {
    // a base: what its rares go for on the trade site (tools/item_market.py), its earlier checks giving the low and high
    const m = MARKET && MARKET.items[marketKey(it)];
    // only checks of the current check's patch: 1.0 started a new economy (13 Dec 2026), older prices say nothing about it
    const past = [...((MARKET && MARKET.history && MARKET.history[marketKey(it)]) || []), ...(m ? [m] : [])].filter((x) => m && x.patch === m.patch && rarityWord(x) === rarityWord(m));
    const ts = past.map((x) => typical(x.cheap.listings)).filter((x) => x != null);
    // low: the cheapest rares; high: the pricier copies (no site keeps a week of prices for rares, so both come from our checks)
    const js = past.map((x) => x.juiced && x.juiced.total && typical(x.juiced.listings)).filter((x) => x != null);
    body = priceTable([m ? { name: name + (m.cheap.total ? ` <span class="dim">(${rarityWord(m)})</span>` : ''), p: typical(m.cheap.listings), n: m.cheap.total, cap: true, lo: ts.length ? Math.min(...ts) : null, hi: ts.length ? Math.max(...ts, ...js) : null, none: 'none listed', tip: 'From the cheapest to the pricier copies, on the trade site' }
      : { name, none: MARKET ? 'not checked yet' : 'loading...' }], 'Listed', 'How many are for sale on the trade site');
  } else {
    const mr = !exPrice(it.n) && marketRow(it);
    const rows = [mr || exRow(it.n)];
    body = mr ? priceTable(rows, 'Listed', 'How many are for sale on the trade site') : priceTable(rows, 'Traded', EX_TIP);
  }
  return `<div class="sec price"><h4>Price to buy</h4>${body}${leaguePick(it)}</div>`;
}
let MARKET = null;
const GEAR_CAT = /Armour|Weapons|Off-hand|Jewellery|Jewels|Flasks/;
function marketWanted(it) { return it.r === 'unique' ? !!it.b : GEAR_CAT.test(it.cat); }
// which copies a base's check found: its rares, a flask's or charm's magic ones, or any when none of those was for sale
const rarityWord = (m) => ({ magic: 'magic', nonunique: 'normal or magic' }[m && m.rarity] || 'rare');
// anything else the currency exchange has no price for (cut gems, some runes, tablets): the same trade site check
function marketRow(it, label) {
  const m = MARKET && MARKET.items[marketKey(it)];
  if (!m || !m.cheap.total) return null;
  const ts = [...((MARKET.history && MARKET.history[marketKey(it)]) || []), m].filter((x) => x.patch === m.patch).map((x) => typical(x.cheap.listings)).filter((x) => x != null);
  return { name: label || esc(it.n), p: typical(m.cheap.listings), n: m.cheap.total, cap: true, lo: ts.length ? Math.min(...ts) : null, hi: ts.length ? Math.max(...ts) : null, tip: 'The lowest and highest of our checks on the trade site' };
}
// (a skill an item grants can not be bought: Spark from a staff showed the Spark gem's price)
const marketKey = (it) => (it.r === 'unique' ? `${it.n}|${it.b}` : it.c === 'Skill granted by an item' ? '' : it.n);
function typical(ls) {
  const ok = (ls || []).filter((x) => x.divine), plain = ok.filter((x) => !x.corrupted);
  const ps = (plain.length ? plain : ok).map((x) => x.divine).sort((a, b) => a - b).slice(0, 5);
  return ps.length ? ps[ps.length >> 1] : null;
}
const many = (n) => (n >= 10000 ? '10,000+' : n.toLocaleString('en'));
function listingRow(x, gemProps, rate) {
  const ms = x.mods || [];
  const gp = gemProps ? (x.props || []).filter((t) => /^(Level|Quality)\b/.test(t)) : [];
  return `<div class="lv1"><b class="pv">${esc(x.amount)} ${esc(x.currency)}</b>${x.divine && !/Divine Orb/.test(x.currency) ? ` <span class="dim">(${money(x.divine, rate)})</span>` : ''}`
    + `${x.name ? ` &middot; ${esc(x.name)}` : ''}${x.ilvl ? ` &middot; item level ${x.ilvl}` : ''}${gp.map((t) => ` &middot; ${esc(t)}`).join('')}${x.corrupted ? ' &middot; <span class="warn">corrupted</span>' : ''}`
    + (ms.length ? `<div class="lvm">${ms.map((m) => `<span class="${esc(m.k)}">${esc(m.t)}</span>${m.tier ? ` <i>${esc(m.tier)}</i>` : ''}`).join('<br>')}</div>` : '') + '</div>';
}
const leagueable = (it) => it.c !== 'Skill granted by an item';
function leaguePick(it) {
  if (!leagueable(it)) return '';
  return '<details class="lgPick"><summary>Item price</summary><div class="lgList dim">Asking GGG for the current leagues...</div><div class="lgRes"></div></details>';
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const clock = (t) => (t ? new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }) : '');
function wireLeagues(it) {
  const box = document.querySelector('#detail .lgPick');
  if (!box) return;
  const list = box.querySelector('.lgList'), res = box.querySelector('.lgRes');
  let picked = null;
  box.addEventListener('toggle', async () => {
    if (!box.open) return;
    try {
      const j = await fetch('price-leagues', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({ error: 'no answer that could be read' }));
      if (cur !== it) return;
      if (!j.ok || !(j.leagues || []).length) throw new Error(j.error || 'no list');
      list.classList.remove('dim');
      list.innerHTML = j.leagues.map((l) => `<button class="lg${l.hardcore ? ' hc' : ''}${l.name === picked ? ' on' : ''}" data-l="${esc(l.name)}">${esc(l.name)}</button>`).join('');
      for (const b of list.querySelectorAll('button')) b.onclick = () => pick(b.dataset.l);
    } catch (err) {
      list.textContent = `Could not get the league list. ${err.message}`;
    }
  });
  async function pick(league) {
    picked = league;
    res.innerHTML = `<div class="lgFrom">Asking for the prices in ${esc(league)}...</div>`;      // (a slow answer left the last league's prices under this one, 27 Dec 2026)
    const ask = fetch(`price-live?name=${encodeURIComponent(it.n)}${it.r === 'unique' ? (it.b ? `&base=${encodeURIComponent(it.b.split(/\n|<!--/)[0].trim())}` : '') : '&plain=1'}&league=${encodeURIComponent(league)}`, { cache: 'no-store' })
      .then((r) => r.json()).catch((err) => ({ ok: false, error: err.message }));
    box.open = false;                                 // slides up...
    const [j] = await Promise.all([ask, wait(400)]);
    if (cur !== it || picked !== league) return;      // another item or league picked meanwhile
    res.innerHTML = priceBoxes(j, league);
    box.open = true;                                  // ...and down again with the prices
  }
}
function priceBoxes(j, league) {
  if (!j.ok) return `<div class="lgFrom">${esc(j.error || 'The price sites did not answer.')}</div>`;
  const x = j.item || {}, rate = j.rates && j.rates.exalted;
  if (x.listings) {                                   // the trade site: the cheapest 5, each in its own box
    const ls = x.listings.slice(0, 5);
    return `<div class="lgFrom">${x.total ? `${many(x.total)}${x.capped ? '+' : ''} listed` : 'None listed'} &middot; from GGG's trade site, live ${clock(j.at)}`
      + `${x.total && !x.instant ? ' (none can be bought at once: any listing)' : ''}</div>`
      + ls.map((l) => listingRow(l, true, rate)).join('')
      + (x.wait && !ls.length ? `<div class="lgFrom">The trade site only allows so many look-ups in a few minutes: ask again in ${x.wait > 90 ? `${Math.ceil(x.wait / 60)} minutes` : `${x.wait} seconds`} to see them here.</div>` : '')
      + (x.link ? `<a class="lgLink" href="${esc(x.link)}" target="_blank" rel="noopener">See them all on the trade site</a>` : '');
  }
  if (x.divine != null) {                             // the currency exchange: one box
    return `<div class="lgFrom">${(x.traded || 0).toLocaleString('en')} traded &middot; from GGG's currency exchange, its last ${j.hours || 'few'} hours up to ${clock(j.at)}</div>`
      + `<div class="lv1"><b class="pv">${money(x.divine, rate)}</b> &middot; ${esc(x.name)}</div>`;
  }
  return `<div class="lgFrom">Not traded in ${esc(league)} lately (GGG's trade site and currency exchange, live).</div>`;
}
async function loadMarket() {
  MARKET = await fetch('data/item_market.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!MARKET || !MARKET.items) MARKET = { items: {} };
}
function pricesAbout() {
  const el = $('#prices');
  if (!el) return;
  el.innerHTML = (PR ? `${esc(PR.league)}, as of ${new Date(PR.made || PR.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', ...yearOf(PR.made || PR.at), hour: 'numeric', minute: '2-digit', hour12: true })}.`
    + (PR.uniquesMade && older(PR.uniquesMade) ? ` Uniques: as of ${shortDay(PR.uniquesMade)} (poe.ninja did not answer since).` : '')
    : 'No price list yet.')
    + '<button id="prRefresh" title="Asks GGG\'s currency exchange and poe.ninja again (about a minute)"><span class="ic">&#8635;</span>'
    + '<span>Refresh currency + unique prices<small>not other items</small></span></button>'
    + '<div class="prWhat">Currency from GGG\'s exchange, uniques from poe.ninja. Other items: open one and use its Item price.</div>'
    + '<span id="prMsg"></span>';
  $('#prRefresh').onclick = async () => {
    const b = $('#prRefresh'), m = $('#prMsg');
    b.disabled = true; m.textContent = ' asking the price sites (about a minute)...';
    try {
      const j = await (await fetch('lootfilter-prices', { method: 'POST' })).json();
      if (!j.ok) throw new Error(j.error || 'no answer');
      await Promise.all([loadPrices(), loadMarket()]); pricesAbout(); render(); if (cur) show(cur);
    } catch (err) { b.disabled = false; m.textContent = ` could not get prices: ${err.message}`; }
  };
}
function show(it) {
  if (cur !== it) $('#detail').scrollTop = 0;              // (the next item opened scrolled down to where the last one was, 27 Dec 2026)
  cur = it;
  const used = (it.used || []).map((s) => BUILDS.get(s)).filter(Boolean);
  $('#detail').innerHTML = card(it) + priceBlock(it) + '<div id="pdbSlot"></div><div id="modSlot"></div>'
    + `<div class="sec"><h4>Where to find it</h4>${esc(it.where || 'The wiki gives no source.')}</div>`
    + `<div class="sec" id="howSlot"><h4>How it works</h4>${it.how ? mark(esc(it.how)) : '<span class="dim">Loading...</span>'}</div>`
    + '<div id="kwSlot"></div>'
    + (used.length ? `<div class="sec used"><h4>Used by ${used.length} of our builds</h4>${used.map((b) =>
      `<a href="./?build=${encodeURIComponent(b.slug)}" title="${esc(b.class + ' · ' + b.ascendancy)}">${esc(b.name)}</a>`).join('')}</div>` : '');
  for (const el of document.querySelectorAll('.it')) el.classList.toggle('on', list[+el.dataset.i] === it);
  const twin = DB.items.find((x) => x.n === it.n) !== it && (it.v || it.b || it.c);          // two items of one name: which one
  history.replaceState(null, '', '#' + encodeURIComponent(it.n + (twin ? '|' + twin : '')));
  wireLeagues(it);
  fillMods(it);
  fillPdb(it);
  fillKw(it);
  if (!it.how) fillHow(it);
}

async function main() {
  $('#count').textContent = 'Loading the item list...';
  const [db, idx] = await Promise.all([fetch('data/itemdb.json').then((r) => r.json()), fetch('builds/index.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : [])).catch(() => []), loadArt(), loadTerms(), loadPrices(), loadMarket()]);
  DB = db;
  BUILDS = new Map(idx.map((b) => [b.slug, b]));
  $('#about').innerHTML = `${DB.count.toLocaleString('en')} items, made ${esc(DB.made)} from our copy of the community wiki (poe2wiki.net, patch 1.0) and the game's own data for what the wiki does not have yet`
    + ', with drop notes. Cosmetic shop items and removed items are left out.';
  pricesAbout();
  fillCats(); fillTypes();
  $('#q').oninput = (e) => { F.q = e.target.value; filter(); };
  $('#cats').onclick = (e) => { const c = e.target.closest('.cat'); if (!c) return; F.cat = c.dataset.c; fillCats(); fillTypes(); filter(); };
  $('#rar').onclick = (e) => { const s = e.target.closest('span'); if (!s) return; F.r = s.dataset.r; for (const x of $('#rar').children) x.classList.toggle('on', x === s); filter(); };
  $('#cls').onchange = (e) => { F.cls = e.target.value; filter(); };
  $('#mine').onchange = (e) => { F.mine = e.target.checked; filter(); };
  $('#lvl').oninput = (e) => { F.lvl = Math.max(0, +e.target.value || 0); filter(); };
  $('#list').onclick = (e) => { const r = e.target.closest('.it'); if (r) show(list[+r.dataset.i]); };
  $('#more').onclick = () => { shown += STEP; render(); };
  filter();
  // items.html#<name> opens that item (links from the tree page's gear use this); <name>|<its version or base> for one of several
  // of that name, and for an item with a name of its own ("Abundant Life Flask of Healing|Life Flask") its base
  const open = () => {
    let want = location.hash.slice(1);
    try { want = decodeURIComponent(want); } catch { /* a broken address: looked up as it is */ }
    if (!want) return;
    const [name, more = ''] = want.split('|').map(plain), bare = (n) => n.replace(/^(runeforged|runemastered|superior) /, '');
    const named = (n) => (n ? DB.items.filter((it) => plain(it.n) === n) : []);
    const bits = (n) => n.replace(/[^\p{L}\p{N}]/gu, ''), loose = (n) => (bits(n) ? DB.items.filter((it) => bits(plain(it.n)) === bits(n)) : []);   // ("Pale Sovereigns Demand", as a guide site writes it)
    // a name 1.0 changed ("Armoured Cap", as an older guide has it) opens the item it is now
    const now = (n) => { const e = n && Object.entries({ ...DB.renamedBases, ...DB.renamedUniques }).find(([a]) => plain(a) === n); return named(e ? plain(e[1]) : ''); };
    const all = [named(name), named(bare(name)), loose(name), now(name), now(bare(name)), named(more), named(bare(more)), now(more)].find((l) => l.length) || [];
    const hit = all.find((it) => [it.v, it.b, it.c].some((x) => x && plain(x) === more)) || all[0];
    if (hit && hit === cur) return;
    // the list beside it shows it too, whatever was picked before
    Object.assign(F, { q: hit ? hit.n : want.split('|')[0], cat: '', r: '', cls: '', mine: false, lvl: 0 });
    $('#q').value = F.q; $('#lvl').value = ''; $('#mine').checked = false;
    for (const x of $('#rar').children) x.classList.toggle('on', !x.dataset.r);
    fillCats(); fillTypes(); filter();
    if (hit) return show(hit);
    // not one the game has: a base a patch took out (its lines still stand), or no item's name at all
    const old = (DB.retired || []).find((x) => [name, bare(name), more, bare(more)].includes(plain(x.n)));
    cur = null;
    $('#detail').innerHTML = old ? card(old) + `<div class="sec"><h4>No longer in the game</h4>Patch ${esc(old.gone)} took ${esc(old.n)} out: it no longer drops.</div>`
      : `<div class="sec"><h4>${esc(want.split('|')[0])}</h4>No item of this name is in the list.</div>`;
  };
  window.addEventListener('hashchange', open);
  open();
}
// (the page left while it loads breaks its requests off: no fault, app.js has it too, 28 Dec 2026)
let leaving = false; addEventListener('beforeunload', () => { leaving = true; });
main().catch(async (e) => { if (leaving) await new Promise((r) => setTimeout(r, 5000)); console.error(e); $('#count').textContent = 'The item list could not be read. Close this page and open it again.'; });

import { loadArt, thumb } from './item_art.js';
import { plain } from './plain_text.js';

const E = window.CraftEngine;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const J = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* fine */ } return null; };
// a chance under one in 100,000 as "1 in 2,500,000"
const oneIn = (p) => (1 / p).toLocaleString('en-GB', { maximumSignificantDigits: 3 });
const pct = (p) => (p > 0 && p < 1e-5 ? `1 in ${oneIn(p)}` : (p >= 0.1 ? (100 * p).toFixed(1) : p >= 0.001 ? (100 * p).toFixed(2) : (100 * p).toPrecision(2)) + '%');
// the game writes [Tag|Shown] in its text: keep what is shown
const gameText = (s) => String(s || '').replace(/\[([^|\]]+)\|([^\]]+)\]/g, '$2').replace(/\[([^\]]+)\]/g, '$1');

const SHOWN = 15;      // ways listed under a plan
const S = { craft: null, mods: null, pools: null, pdb: null, ex: {}, priced: false, exPerDiv: 300, base: '', groups: null, P: null, byId: null, fams: [], want: [], lost: [], running: 0, results: null, sel: 0 };

// the item level in the box: a whole number from the base's own drop level to 100 (0 was read as 82, -5 or 1000 as they stood)
const lowest = () => ((S.base && S.craft.bases[S.base].drop) || 1);
function itemLevel() { const v = Math.floor(+$('ilvl').value); return String($('ilvl').value).trim() === '' || !Number.isFinite(v) ? Math.max(82, lowest()) : Math.max(lowest(), Math.min(100, v)); }
// what one base costs: nothing for less than nothing, and at most a billion (1e300 filled the page with noughts)
const baseCost = () => Math.max(0, Math.min(1e9, +$('baseCost').value || 0));
// ---- prices: everything in Exalted Orbs
function price(n) { return S.ex[n]; }
// the base, a line or a setting changed: what was worked out is for something else, and so is a run still going (23 Dec 2026:
// a run went on after a change and its answer was shown under the new wishes)
function changed() { S.results = null; S.running++; $('bar').hidden = true; $('go').disabled = !canGo(); }
const canGo = () => S.priced && S.want.length > 0;
function money(ex) {
  if (ex == null || !isFinite(ex)) return '?';
  if (ex >= S.exPerDiv) { const d = ex / S.exPerDiv; return `${d >= 10 ? Math.round(d).toLocaleString('en-GB', { maximumSignificantDigits: d >= 1e6 ? 3 : 21 }) : d.toFixed(1)} div`; }
  if (ex > 0 && ex < 0.05) return 'under 0.1 ex';
  return `${ex >= 10 ? Math.round(ex) : ex.toFixed(1)} ex`;
}

const NO_PRICES = 'There are no prices yet, so no plan can be worked out. Get them on the <a href="items.html">Items</a> page with the button <b>Refresh currency + unique prices</b>, then come back here.';
async function start() {
  const [craft, mods, pools, pdb, prices, items] = await Promise.all([J('data/craft/craft.json'), J('data/mods/mods.json'), J('data/mods/pools.json'), J('data/mods/poe2db.json'), J('data/item_prices.json'), J('data/items.json')]);
  await loadArt();
  S.craft = craft; S.mods = mods.mods; S.pools = pools.bases; S.pdb = pdb.bases; S.items = (items && items.bases) || {};
  // no price file, or one with nothing in it (the first days of a league, an update that failed): the page still opens, and says so
  const trade = (prices && prices.exchange) || {}, exalt = trade['Exalted Orb'];
  S.exPerDiv = (prices && parseFloat(prices.exPerDivine)) || (exalt && exalt[0] > 0 ? 1 / exalt[0] : 0);
  if (S.exPerDiv) for (const [n, v] of Object.entries(trade)) if (v && v[0] > 0) S.ex[n] = v[0] * S.exPerDiv;
  S.priced = Object.keys(S.ex).length > 0;
  if (S.priced) {
    S.ex['Exalted Orb'] = S.ex['Exalted Orb'] || 1;      // (every price is counted in these)
    const day = new Date(prices.made || prices.at);
    S.priceDay = isNaN(day) ? '' : day.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  $('prices').innerHTML = S.priced ? `Prices: the Currency Exchange${S.priceDay ? ` on ${S.priceDay}` : ''}, ${esc(prices.league || 'the current league')} (1 divine = ${Math.round(S.exPerDiv)} ex). `
    + 'For SSF they still show which orbs are the hard ones to come by.' : NO_PRICES;
  $('baseFind').addEventListener('input', listBases);
  $('ilvl').addEventListener('change', () => { $('ilvl').value = itemLevel(); if (S.base) pickBase(S.base, true); });
  for (const id of ['omens', 'useEss', 'useFix', 'baseCost']) $(id).addEventListener('change', () => { changed(); showPlan(); });
  $('go').addEventListener('click', run);
  listBases();
  const last = store('poe2craftBase');
  if (last && S.craft.bases[last] && S.pools[last]) pickBase(last);
}

// ---- 1. the base
function listBases() {
  const words = plain($('baseFind').value).split(/\s+/).filter(Boolean);
  const all = Object.entries(S.craft.bases).filter(([n]) => S.pools[n]);
  const hit = all.filter(([n, b]) => { const h = plain(`${n}\n${b.clsName}\n${b.cls}`); return words.every((w) => h.includes(w)); })
    .sort((a, b) => a[1].clsName.localeCompare(b[1].clsName) || a[1].drop - b[1].drop || a[0].localeCompare(b[0]));
  $('baseList').innerHTML = hit.slice(0, 300).map(([n, b]) => `<div data-n="${esc(n)}" class="${n === S.base ? 'on' : ''}">${thumb(22, n)}${esc(n)}<small>${esc(b.clsName)} · level ${b.drop}</small></div>`).join('')
    + (hit.length > 300 ? `<div class="dim">... ${hit.length - 300} more: search to narrow it</div>` : '') + (hit.length ? '' : '<div class="dim">No base by that name</div>');
  for (const d of $('baseList').querySelectorAll('div[data-n]')) d.addEventListener('click', () => pickBase(d.dataset.n));
}

async function pickBase(n, keepWants) {
  S.base = n; store('poe2craftBase', n);
  const b = S.craft.bases[n];
  const [groups, page] = await Promise.all([J(`data/mods/pool/${S.pools[n]}.json`), S.pdb[n] ? J(`data/mods/poe2db/${S.pdb[n]}.json`) : null]);
  if (S.base !== n) return;             // another base was clicked meanwhile, and its answer came first (24 Dec 2026)
  S.groups = groups || [];
  S.P = E.makePool(S.mods, S.groups, page && page.weights, S.craft.borrow);
  S.byId = new Map(S.P.map((x) => [x.id, x]));
  S.jewel = b.cls === 'Jewel';
  S.lim = E.limitsOf(b.cls, (S.items[n] || {}).implicit);
  S.cap = S.lim.rare || S.lim.magic;                    // (the most it can hold: a flask or charm stays magic)
  $('ilvl').min = lowest();
  const ilvl = $('ilvl').value = itemLevel();        // (an item of this base never has a lower level than the base drops at)
  // the lines this base can roll: one row each, tiers best first (T1 = best in the game). A family of several lines is several rows
  // (one row, an amulet's "+2 to Level of all Spell Skills" took Minion, Trap, Melee and Projectile Skills as good enough, and
  // Minion Skills could not be asked for at all, 27 Dec 2026)
  S.fams = [];
  for (const g of S.groups) {
    if (g.k !== 'prefix' && g.k !== 'suffix') continue;
    const by = new Map();
    for (const [id] of g.mods) { const x = S.byId.get(id); if (x) by.set(x.key, [...(by.get(x.key) || []), x]); }
    for (const tiers of by.values()) S.fams.push({ gi: S.fams.length, side: g.k === 'prefix' ? 0 : 1, tiers, fam: tiers[0].fam, reach: tiers.filter((x) => x.need <= ilvl), kin: by.size > 1 });
  }
  const old = keepWants ? S.want : [];
  S.lost = [];                                          // (a line this item level cannot have went off the list without a word, 28 Dec 2026)
  S.want = old.map((w) => {
    const f = S.fams.find((x) => x.gi === w.gi);
    if (!f || !f.reach.length) { if (f) S.lost.push(`${f.tiers[0].text.join(', ').replace(/\([^)]*\)/g, '#')} (needs item level ${Math.min(...f.tiers.map((x) => x.need))})`); return null; }
    // the tier asked for stays the one asked for (its place in the list moved with the item level: "T3 or better" became T4); out of reach, the best that is not
    return { gi: w.gi, id: w.id, tier: Math.max(0, f.reach.findIndex((x) => x.id === w.id)) };
  }).filter(Boolean);
  changed();
  $('baseHead').innerHTML = `${thumb(40, n)}<div><b>${esc(n)}</b><div class="dim small">${esc(b.clsName)} · ${S.jewel ? 'a rare jewel' : S.lim.rare ? 'a rare' : 'never rare: a magic one'} holds ${holds(S.cap)}${b.drop > 1 ? ` · drops from item level ${b.drop}` : ''}</div></div>`;
  listBases(); showPool(); showPlan();
}

// "3 prefixes + 3 suffixes"
const holds = (l) => `${l[0]} prefix${l[0] === 1 ? '' : 'es'} + ${l[1]} suffix${l[1] === 1 ? '' : 'es'}`;
// ---- 2. the lines
const tierName = (f, x) => `T${f.tiers.indexOf(x) + 1}`;
const estMark = (xs) => {
  if (xs.some((x) => x.how === 'u')) return ' <span class="est" title="No roll weight has been measured for this line on any item type: an average weight stands in, so its odds are a rough guess">?</span>';
  if (xs.some((x) => x.how === 'b')) return ' <span class="est" title="No roll weight has been measured for this line on this item type: the one measured on other item types is used">~</span>';
  return '';
};
function famChance(f) {
  const ch = E.addChances(S.P, { rar: 1, mods: [], jewel: S.jewel, lim: S.lim }, itemLevel(), {});
  let p = 0;
  for (const x of f.tiers) p += ch.get(x.i) || 0;
  return p;
}
function showPool() {
  const ilvl = itemLevel();
  const lim = S.cap;
  const wantSide = [0, 0];
  for (const w of S.want) wantSide[S.fams.find((f) => f.gi === w.gi).side]++;
  // the chosen lines, each with the lowest tier that will do
  $('wants').className = S.want.length ? '' : 'empty';
  $('wants').innerHTML = S.want.length ? S.want.map((w, k) => {
    const f = S.fams.find((x) => x.gi === w.gi);
    const opts = f.reach.map((x, t) => `<option value="${t}" ${t === w.tier ? 'selected' : ''}>${tierName(f, x)}${t ? ' or better' : ''}: ${esc(x.text.join(', '))}</option>`);
    return `<div class="want"><span class="${f.side ? 'suf' : 'pre'}">${esc(f.tiers[0].text.join(', ').replace(/\([^)]*\)/g, '#'))}</span><select data-k="${k}">${opts.join('')}</select><button data-k="${k}" title="Take this line off">&times;</button></div>`;
  }).join('') + `<div class="dim small">${wantSide[0]} of ${lim[0]} prefix${lim[0] === 1 ? '' : 'es'}, ${wantSide[1]} of ${lim[1]} suffix${lim[1] === 1 ? '' : 'es'}</div>`
    : `Click "Want" on up to ${holds(lim)} below.`;
  if (S.lost.length) $('wants').insertAdjacentHTML('beforeend', `<div class="note warn">Taken off your list at item level ${ilvl}: ${esc(S.lost.join('; '))}.</div>`);
  for (const s of $('wants').querySelectorAll('select')) s.addEventListener('change', () => { const w = S.want[+s.dataset.k]; w.tier = +s.value; w.id = S.fams.find((x) => x.gi === w.gi).reach[w.tier].id; changed(); showPlan(); });
  for (const b of $('wants').querySelectorAll('button')) b.addEventListener('click', () => { S.want.splice(+b.dataset.k, 1); S.lost = []; changed(); showPool(); showPlan(); });

  const row = (f) => {
    const on = S.want.some((w) => w.gi === f.gi);
    // an item holds one line of a family: a second row of the same one (a jewel's Fragment damage and Hazard rearm lines) could never come with it
    const twin = !on && S.want.some((w) => S.fams.find((x) => x.gi === w.gi).fam === f.fam), full = !on && (twin || wantSide[f.side] >= lim[f.side]);
    const best = f.reach[0];
    const tip = (twin ? 'An item holds only one of these, and you have picked the other.\n' : '') + f.tiers.map((x) => `${tierName(f, x)} (item level ${x.need}${x.need > ilvl ? ', above this item' : ''}): ${x.text.join(', ')}`).join('\n');
    return `<div class="fam ${on ? 'on' : ''} ${!f.reach.length || full ? 'off' : ''}" title="${esc(tip)}"><button data-g="${f.gi}" ${!f.reach.length || full ? 'disabled' : ''}>${on ? 'Wanted' : 'Want'}</button>`
      + `<span class="tx">${esc((best || f.tiers[f.tiers.length - 1]).text.join(', '))}<small>${f.reach.length ? `best here ${tierName(f, best)} of ${f.tiers.length}` : `needs item level ${Math.min(...f.tiers.map((x) => x.need))}`}</small></span>`
      + `<span class="ch" title="Chance this line is the one an Orb of Transmutation adds to a normal ${esc(S.base)} at this item level">${f.reach.length ? pct(famChance(f)) : ''}${estMark(f.reach)}</span></div>`;
  };
  const side = (s, name, cls) => `<div class="side"><h4 class="${cls}">${name}</h4>${S.fams.filter((f) => f.side === s).map(row).join('')}</div>`;
  $('pool').innerHTML = side(0, 'Prefixes', 'pre') + side(1, 'Suffixes', 'suf')
    + '<div class="src">The percentage: the chance an Orb of Transmutation gives that line. These are estimates: the game does not publish how often each line rolls, so these use roll weights players measured. '
    + '<span class="est">~</span> = measured on other item types, <span class="est">?</span> = never measured (an average stands in). '
    + `Desecrated lines are left out: nobody has measured their odds. Roll weights: <a href="https://poe2db.tw/us/" target="_blank" rel="noopener">poe2db</a>.</div>`;
  for (const b of $('pool').querySelectorAll('button[data-g]')) b.addEventListener('click', () => {
    const gi = +b.dataset.g, k = S.want.findIndex((w) => w.gi === gi);
    if (k >= 0) S.want.splice(k, 1); else S.want.push({ gi, tier: 0, id: S.fams.find((x) => x.gi === gi).reach[0].id });
    S.lost = [];
    changed(); showPool(); showPlan();
  });
  $('go').disabled = !canGo();
}

// ---- 3. working it out
function target() {
  return S.want.map((w) => {
    const f = S.fams.find((x) => x.gi === w.gi);
    return { fam: f.fam, side: f.side, ok: new Set(f.reach.slice(0, w.tier + 1).map((x) => x.i)), gi: f.gi, label: f.reach[w.tier] };
  });
}
// essences this kind of item takes whose line is one of the wanted ones, good enough. Some list one result for each kind of base
// (Enhancement: armour, evasion, energy shield; Battle: accuracy on a weapon, or on gloves and quivers): the ones this base cannot roll are never
// given to it. Only those that "Upgrade a Magic item to a Rare": Hysteria and its like swap a line of an item that is rare already
function essences(want) {
  const cls = S.craft.bases[S.base].cls, out = [];
  for (const [name, e] of Object.entries(S.craft.essences)) {
    const ids = e.by[cls];
    if (!ids || price(name) == null || !S.lim.rare || !/^Upgrades a/.test(e.text)) continue;
    const xs = ids.map((id) => S.byId.get(id)).filter(Boolean);
    if (!xs.length) continue;
    if (!want.some((w) => xs.every((x) => w.ok.has(x.i)))) continue;
    out.push({ name, mods: xs.map((x) => x.i) });
  }
  return out;
}
const pause = () => new Promise((r) => setTimeout(r, 0));
async function run() {
  const want = target();
  if (!want.length || !S.priced) return;
  const ctx = { P: S.P, ilvl: itemLevel(), want, orbs: S.craft.orbs, price: S.ex, jewel: S.jewel, lim: S.lim, baseCost: baseCost(),
    essences: $('useEss').checked ? essences(want) : [], r: E.rng(20261220) };
  let list = E.routes(ctx).filter((r) => $('omens').checked || !r.omen);
  // each way again, mending a spoilt rare with Orbs of Annulment or Chaos Orbs instead of starting again
  if ($('useFix').checked && S.lim.rare) list = list.flatMap((r) => [r, { ...r, fix: 'annul' }, { ...r, fix: 'chaos' }]);
  // a route is only offered if every orb it needs has a price (so it can be got)
  const needs = (r) => !S.lim.rare ? [E.ORB.transmute[r.tm - 1], E.ORB.augment[r.tm - 1]] : [...(r.start === 'alchemy' ? ['Orb of Alchemy'] : [E.ORB.transmute[r.tm - 1], ...(r.aug ? [E.ORB.augment[r.tm - 1]] : []), r.start === 'essence' ? r.ess : E.ORB.regal[r.ex - 1]]), E.ORB.exalt[r.ex - 1],
    ...(r.omen ? ['Omen of Sinistral Exaltation', 'Omen of Dextral Exaltation'] : []), ...(r.fix ? [r.fix === 'annul' ? 'Orb of Annulment' : E.ORB.chaos[r.ex - 1]] : [])];
  const lack = [...new Set(list.flatMap(needs))].filter((n) => !(price(n) > 0));
  list = list.filter((r) => needs(r).every((n) => price(n) > 0));            // (one with no price would count as free, and win)
  const run = ++S.running;
  $('go').disabled = true; $('bar').hidden = false;
  const bar = $('bar').firstElementChild;
  const out = [];
  // the odds and the cost of every route are worked out, not played: the same wish gives the same answer each time
  let last = Date.now();
  for (let k = 0; k < list.length; k++) {
    if (run !== S.running) return;
    out.push(E.odds(ctx, list[k]));
    bar.style.width = `${(60 * (k + 1)) / list.length}%`;
    if (Date.now() - last > 40) { await pause(); last = Date.now(); }
  }
  const score = (r) => (r.chance ? r.cost : Infinity);
  out.sort((a, b) => score(a) - score(b) || b.chance - a.chance);
  const seen = new Set(), tried = out.length;
  for (let k = 0; k < out.length; k++) { const n = routeName(out[k]); if (seen.has(n)) out.splice(k--, 1); else seen.add(n); }
  // and for the ways on show, how far one item's cost strays from the average
  const top = out.slice(0, SHOWN);
  for (let k = 0; k < top.length; k++) {
    if (run !== S.running) return;
    if (top[k].chance) Object.assign(top[k], E.spread(ctx, top[k]));
    bar.style.width = `${60 + (40 * (k + 1)) / top.length}%`;
    await pause();
  }
  if (run !== S.running) return;
  S.results = { list: out, tried, want, essences: ctx.essences.length, lack };
  S.sel = 0;
  $('bar').hidden = true; $('go').disabled = false;
  showPlan();
}

// ---- the plan
const orbName = (kind, t) => E.ORB[kind][t - 1];
const orb = (n) => `<span class="orb">${thumb(22, n)}${esc(n)}</span>`;
// what a way really used (a way that never needed an Exalt, or an omen, is named and shown without them)
const usesExalt = (x) => (x.uses[orbName('exalt', x.route.ex)] || 0) > 0;
const usesOmen = (x) => (x.uses['Omen of Sinistral Exaltation'] || 0) + (x.uses['Omen of Dextral Exaltation'] || 0) > 0;
const many = (n) => (/^Orb of /.test(n) ? n.replace('Orb', 'Orbs') : `${n}s`);   // Orbs of Annulment, Chaos Orbs
const fixOrb = (r) => (r.fix === 'annul' ? 'Orb of Annulment' : r.fix === 'chaos' ? orbName('chaos', r.ex) : '');
const usesFix = (x) => x.route.fix && (x.uses[fixOrb(x.route)] || 0) > 0;
function routeName(x) {
  const r = x.route, ex = (usesExalt(x) ? `, ${orbName('exalt', r.ex)}s${usesOmen(x) ? ' with omens' : ''}` : '') + (usesFix(x) ? `, mending with ${many(fixOrb(r))}` : '');
  if (r.start === 'alchemy') return `Orb of Alchemy${ex}`;
  if (r.start === 'magic' && !(x.uses[orbName('regal', r.ex)] > 0) && !usesFix(x)) return `${orbName('transmute', r.tm)} + Augmentation`;
  const first = r.start === 'essence' ? r.ess : orbName('regal', r.ex);
  return `${orbName('transmute', r.tm)}${r.aug ? ' + Augmentation' : ''}, ${first}${ex}`;
}
function steps(x, want) {
  // (a family of several lines: "+2 to Level of all Minion Skills" leaves no room for the Spell Skills you want)
  const kin = want.some((w) => S.fams.find((f) => f.gi === w.gi).kin), low = `no lower tier of a line you want${kin ? ' (and no other line that takes its place: an item holds only one line of a kind)' : ''}`;
  const r = x.route, s = [], exalt = orbName('exalt', r.ex), lvl = (n) => (S.craft.orbs[n] && S.craft.orbs[n].min) || 0,
    ilvlNote = (n) => (lvl(n) ? ` (it adds only lines of item level ${lvl(n)} and up, or a kind of line's best tier when it has none that high)` : '');
  const omen = usesOmen(x) ? ` ${[['Sinistral', 'prefix'], ['Dextral', 'suffix']].filter(([n]) => x.uses[`Omen of ${n} Exaltation`] > 0).map(([n, k]) => `When only ${k}es are still missing, use an ${orb(`Omen of ${n} Exaltation`)} first so the Exalt adds a ${k}.`).join(' ')}` : '';
  if (r.start === 'alchemy') {
    s.push(`${orb('Orb of Alchemy')} on a normal ${esc(S.base)}: a rare with four random lines.`);
  } else {
    s.push(`${orb(orbName('transmute', r.tm))} on a normal ${esc(S.base)}${ilvlNote(orbName('transmute', r.tm))}.`);
    if (r.aug) s.push(`${orb(orbName('augment', r.tm))} for its second line (skip it if the first line already spoils the item${want.length === 1 ? ', or is the one you want' : ''}).`);
    if (r.keep && r.start === 'essence') s.push('Keep it only if it has at least one of your other lines, no line of the kind the essence gives (an item holds only one of a kind, so the essence could not add its own), and ' + low + '; otherwise start again on a new base.');
    else if (r.keep) s.push(`Keep it only if it has at least ${r.keep === 1 ? 'one' : 'two'} of your lines and ${low}; otherwise start again on a new base.`);
    else if (r.start === 'essence') s.push('Keep it unless the Transmutation gave the same kind of line the essence gives; then start again on a new base.');
    if (r.start === 'essence') s.push(`${orb(r.ess)}: it makes the item rare and always adds ${esc(S.P[essences(want).find((e) => e.name === r.ess).mods[0]].text.join(', '))}.`);
    else if (x.uses[orbName('regal', r.ex)] > 0) s.push(`${orb(orbName('regal', r.ex))}${ilvlNote(orbName('regal', r.ex))}: rare, with one more line.`);
  }
  const spoilt = `If a line you want comes in at a lower tier${kin ? ', another line comes in that takes its place' : ''}, or the side it needs fills up, the item cannot make it`;
  const mend = usesFix(x)
    ? ` ${spoilt}: use ${r.fix === 'annul' ? `an ${orb('Orb of Annulment')} (it takes off one line at random)` : `a ${orb(fixOrb(r))} (it takes off one line at random and adds a new one${lvl(fixOrb(r)) ? `, of item level ${lvl(fixOrb(r))} and up as with the Exalts` : ''})`}, again until the item can make it, then carry on. Give up and start again on a new base after ${E.FIX_CAP} of them on one item.`
    : ` ${spoilt}: start again on a new base.`;
  if (usesExalt(x)) s.push(`${orb(exalt)}${ilvlNote(exalt)}, one at a time, until it has all your lines.${omen}${mend}`);
  else if (usesFix(x)) s.push(mend.trim());
  return s;
}
function showPlan() {
  const P = $('plan');
  if (!S.base || !S.want.length) { P.innerHTML = '<div class="empty">The plan shows here once you have picked a base and at least one line.</div>'; return; }
  const want = target();
  const names = want.map((w) => `<span class="${w.side ? 'suf' : 'pre'}">${esc(w.label.text.join(', '))}</span>${w.ok.size > 1 ? ' or better' : ''}`).join('<br>');
  let h = `<h3>The plan</h3><div class="small">${esc(S.base)}, item level ${itemLevel()}, wanting:<br>${names}</div>`;
  if (!S.priced) { P.innerHTML = `${h}<div class="note warn">${NO_PRICES}</div>`; return; }
  if (!S.results) {
    h += '<div class="note">Press <b>Work it out</b>. It works out the odds and the cost of every usual way of crafting this and shows the cheapest. It takes a few seconds.</div>';
    P.innerHTML = h; return;
  }
  const R = S.results, ok = R.list.filter((r) => r.chance);
  if (!ok.length) {
    h += `<div class="note warn">${R.list.length ? 'None of these ways can make this item. Ask for fewer lines, or lower tiers.' : `No way can be priced yet: there is no price for ${esc(R.lack.join(', '))}. Refresh the prices on the <a href="items.html">Items</a> page, or try again later.`}</div>`;
    P.innerHTML = h; return;
  }
  const r = R.list[S.sel] || ok[0];
  const st = steps(r, want);
  const used = Object.entries(r.uses).filter(([, v]) => v > 0).sort((a, b) => (price(b[0]) || 0) * b[1] - (price(a[0]) || 0) * a[1]);
  h += `<h4>${S.sel === 0 ? 'The cheapest way' : 'This way'}</h4><div class="best">`
    + `<div class="big">about ${money(r.cost)}</div><div class="small dim">on average for one finished item${r.median != null ? `; half the time under ${money(r.median)}, and one time in ten over ${money(r.p90)}` : ''}</div>`
    + (r.chance < 1e-5 ? '<div class="note warn">This item is very rare. Ask for fewer lines, or lower tiers, for one you can expect to finish.</div>' : '')
    + `<ol>${st.map((x) => `<li>${x}</li>`).join('')}</ol>`
    + `<div class="small">Each try from a new base finishes ${r.chance < 1e-5 ? `one time in ${oneIn(r.chance)}` : `${pct(r.chance)} of the time`}, so about <b>${Math.max(1, Math.round(1 / r.chance)).toLocaleString('en')}</b> ${Math.round(1 / r.chance) === 1 ? 'try' : 'tries'} for one item${r.keepRate != null && r.keepRate < 1 ? ` (${pct(r.keepRate)} of magic items are good enough to keep)` : ''}.</div>`
    + `<table class="t"><tr><th>Used for one finished item, on average</th><th class="n">How many</th><th class="n">Cost</th></tr>`
    + used.map(([n, v]) => `<tr><td>${orb(n)}</td><td class="n">${v >= 10 ? Math.round(v).toLocaleString('en') : v < 0.05 ? 'under 0.1' : v.toFixed(1)}</td><td class="n">${money((price(n) || 0) * v)}</td></tr>`).join('')
    + (baseCost() > 0 ? `<tr><td>Bases (${esc(S.base)})</td><td class="n">${Math.round(1 / r.chance).toLocaleString('en')}</td><td class="n">${money(baseCost() / r.chance)}</td></tr>` : '')
    + '</table></div>';
  h += `<h4>Every way tried</h4><table class="t"><tr><th>Way</th><th class="n">Per try</th><th class="n">Average cost</th></tr>`
    + R.list.slice(0, SHOWN).map((x, k) => `<tr class="pick ${k === S.sel ? 'sel' : ''}" data-k="${k}"><td>${esc(routeName(x))}</td><td class="n">${x.chance ? pct(x.chance) : 'never'}</td><td class="n">${x.chance ? money(x.cost) : '-'}</td></tr>`).join('')
    + `</table><div class="dim small">${R.tried} ways worked out${R.essences ? '' : $('useEss').checked ? '; no essence gives one of these lines on this item' : ''}. Click a way to see its steps.</div>`;
  h += '<div class="note">These are estimates. The game does not publish how often each line rolls; the odds use roll weights players measured, and the costs use ' + (S.priceDay ? `the prices of ${S.priceDay}` : 'the last prices fetched') + '. '
    + 'An Orb of Annulment or a Chaos Orb takes off one of the lines at random, each as likely: the game says "a random modifier" and gives no other rule. '
    + 'Not in these plans: Perfect Essences, Essence of Hysteria, Fracturing Orbs, desecrated lines, the Omen of Greater Exaltation and the omens that steer Chaos Orbs and Annulments.</div>';
  P.innerHTML = h;
  for (const tr of P.querySelectorAll('tr.pick')) tr.addEventListener('click', () => { S.sel = +tr.dataset.k; showPlan(); });
}

let leaving = false; addEventListener('beforeunload', () => { leaving = true; });
start().catch(async (e) => { if (leaving) await new Promise((r) => setTimeout(r, 5000)); console.error(e); $('baseList').innerHTML = '<div class="dim">The crafting data could not be read. Close this page and open it again.</div>'; });

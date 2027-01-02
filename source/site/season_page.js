// The Current Season page (season.html): the season's league mechanic, live from GGG's servers. Asked for on 19 Dec 2026:
// "build a tab for current season ... this tab will change overtime as seasons retire and get replaced". The season's
// notes and panels are in data/season.json; the live league is the one GGG lists first (/price-leagues), so a new season
// shows here by itself, with a note while data/season.json is still about the old one.
// Conquerors of Wraeclast (1.0): GGG's castle war feed (/season-castles, app/server/season.js and engine/season.py), in
// all four of the league's versions, each its own war: who holds what, the war map, your faction's front line.

const FACTIONS = ['Ezomyte', 'Maraketh', 'Karui'];
const VERSIONS = [['', 'Trade'], ['HC ', 'Hardcore'], ['SSF ', 'SSF'], ['HC SSF ', 'Hardcore SSF']];
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* fine */ } return null; };

const S = { season: null, league: '', version: store('poe2seasonVersion') || '', faction: store('poe2seasonFaction') || '', data: null, sel: null, by: new Map(), timer: 0 };

// (a kept choice the page no longer has: it asked GGG for a league that is none, or showed a front line for a faction that is none, 27 Dec 2026)
if (!VERSIONS.some(([p]) => p === S.version)) S.version = '';
if (!FACTIONS.includes(S.faction)) S.faction = '';

const when = (iso) => iso && Number.isFinite(+new Date(iso)) ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }) : '';
function ago(iso) {
  if (!iso || !Number.isFinite(+new Date(iso))) return '';
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 90) return 'just now';
  if (s < 5400) return `${Math.round(s / 60)} min ago`;
  if (s < 129600) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
}
const pct = (x) => `${Math.round((+x || 0) * 100)}%`;
const fac = (f) => FACTIONS.includes(f) ? f : 'none';
const name = (c) => `Castle ${c.index}`;
// the game's own art (tools/export_season_art.py): a flag's icon by what it says (GGG has not listed its flag names, so
// a blood moon gets the blood moon, anything else the castle alert)
const ART = 'art/season/';
const flagIcon = (word) => ART + (/blood/i.test(word) ? 'bloodmoon' : 'castle_alert') + '.webp';
// GGG's flag names are joined-up words ("UnderAttack", seen 19 Dec 2026): shown as "under attack"
const flagWords = (flags) => Object.entries(flags || {}).filter(([, v]) => v).map(([k, v]) => k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase() + (typeof v === 'string' || typeof v === 'number' ? `: ${v}` : ''));

async function start() {
  try { S.season = await (await fetch('data/season.json', { cache: 'no-store' })).json(); } catch { S.season = { league: '', notes: [], fields: [], panels: [] }; }
  // drawn with the league of the notes at once: with no internet the page had no buttons and no text until the answer failed (27 Dec 2026)
  let live = '';
  if (S.season.league) { S.league = S.season.league; showSeason(live); }
  try { const j = await (await fetch('price-leagues', { cache: 'no-store' })).json(); if (j.ok) live = j.default; } catch { /* the notes' league then */ }
  const league = live && live !== 'Standard' ? live : S.season.league;
  if (league !== S.league || !league) { S.league = league; showSeason(live); }
}
function showSeason(live) {
  if (live && live !== 'Standard' && live !== S.season.league) {
    $('banner').innerHTML = `<div class="banner">A new season has started: <b>${esc(live)}</b>. ${S.season.league ? `This page's notes are about ${esc(S.season.league)}, so they are left out; t` : 'T'}he live data is for ${esc(live)}.</div>`;
  }
  $('seasonName').textContent = S.league || 'Current Season';
  document.querySelector('h3 img').hidden = S.league !== S.season.league;   // the league's own mark, only for the season the art is from
  $('seasonSub').textContent = S.league === S.season.league ? `Patch ${S.season.patch}, started ${new Date(S.season.started + 'T12:00').toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}` : '';
  $('notes').innerHTML = S.league === S.season.league ? (S.season.notes || []).map((p) => `<p>${esc(p)}</p>`).join('') : '';
  $('fields').innerHTML = (S.season.fields || []).map(([k, v]) => `<div><b>${esc(k)}:</b> ${esc(v)}</div>`).join('');
  $('leagues').innerHTML = VERSIONS.map(([p, n]) => `<button data-v="${esc(p)}" title="${esc(p + S.league)}">${esc(n)}</button>`).join('');
  $('factions').innerHTML = FACTIONS.map((f) => `<button data-f="${f}" title="I fight for the ${f}"><img src="${ART}town_${f}.webp" alt=""><span class="f-${f}">${f}</span></button>`).join('');
  marks();
  load();
}

function marks() {
  for (const b of $('leagues').children) b.classList.toggle('on', b.dataset.v === S.version);
  for (const b of $('factions').children) b.classList.toggle('on', b.dataset.f === S.faction);
  $('noFaction').classList.toggle('on', !S.faction);
}

async function load(again) {
  clearTimeout(S.timer);
  $('refresh').disabled = true;
  const league = S.version + S.league;
  try {
    const j = await (await fetch('season-castles?league=' + encodeURIComponent(league), { cache: 'no-store' })).json();
    if (league !== S.version + S.league) return;          // the league was changed while asking
    S.data = j;
  } catch (e) {
    if (league !== S.version + S.league) return;
    S.data = { ok: false, error: 'The program could not ask GGG\'s servers (' + e.message + ').' };
  }
  $('refresh').disabled = false;
  if (S.data && Array.isArray(S.data.castles)) for (const c of S.data.castles) c.commanders = Math.max(0, +c.commanders || 0);
  S.by = new Map(((S.data && S.data.castles) || []).map((c) => [c.index, c]));
  if (S.sel != null && !S.by.has(S.sel)) S.sel = null;
  S.timer = setTimeout(() => { if (!document.hidden) load(); }, Math.max(60, (S.data && S.data.every) || 150) * 1000);       // (before the drawing, so a fault there does not stop the next try)
  render();
  if (again) $('upd').textContent += ' (asked again)';
}

// ---- the war: counts, map, lists --------------------------------------------------------------------------------------
function render() {
  const d = S.data;
  if (!d || !d.ok) { $('summary').innerHTML = `<div class="empty">${esc((d && d.error) || 'No answer.')}</div>`; $('upd').textContent = ''; drawMap([]); $('lists').innerHTML = ''; detail(); return; }
  if (d.none) {
    $('summary').innerHTML = `<div class="empty">GGG has no castle war for ${esc(d.league)}.</div>`;
    $('upd').textContent = ''; drawMap([]); $('lists').innerHTML = '<div class="empty">Nothing to show for this league.</div>'; detail(); return;
  }
  const cs = d.castles;
  const n = Object.fromEntries(FACTIONS.map((f) => [f, cs.filter((c) => c.faction === f).length]));
  const unheld = unheldList();
  const total = cs.length + unheld.length || 1;
  $('summary').innerHTML = `<div class="bar">${FACTIONS.map((f) => `<span style="width:${(n[f] / total) * 100}%;background:var(--${f})" title="${f}: ${n[f]}"></span>`).join('')}${unheld.length ? `<span style="width:${(unheld.length / total) * 100}%;background:var(--none)" title="Nobody: ${unheld.length}"></span>` : ''}</div>`
    + `<div class="counts">${FACTIONS.map((f) => `<span class="f-${f}">${f} <b>${n[f]}</b></span>`).join('')}${unheld.length ? `<span class="f-none">Nobody <b>${unheld.length}</b></span>` : ''}</div>`
    + `<div class="dim small" style="margin-top:4px">${cs.reduce((a, c) => a + (c.commanders || 0), 0).toLocaleString('en')} commanders stationed in all</div>`;
  $('upd').textContent = `${when(d.updated) ? `GGG's data from ${when(d.updated)} (${ago(d.updated)}); a` : 'A'}sked ${when(d.fetched)}.`;
  drawMap(cs);
  lists(cs, unheld);
  detail();
}

// castles listed as next to a held one but not in GGG's data themselves: nobody holds them yet
function unheldList() {
  const seen = new Map();
  for (const c of S.data.castles) for (const i of c.adjacent_castle_indices || []) if (!S.by.has(i)) seen.set(i, (seen.get(i) || []).concat(c.index));
  return [...seen].map(([index, next]) => ({ index, next })).sort((a, b) => a.index - b.index);
}

function drawMap(cs) {
  const svg = $('map');
  if (!cs.length) { svg.innerHTML = ''; return; }
  const xs = cs.map((c) => c.block_x), ys = cs.map((c) => c.block_y);
  const x0 = Math.min(...xs) - 1.5, y0 = Math.min(...ys) - 1.5, w = Math.max(...xs) - x0 + 1.5, h = Math.max(...ys) - y0 + 1.5;
  svg.setAttribute('viewBox', `${x0} ${y0} ${w} ${h}`);
  const mine = (c) => S.faction && c.faction === S.faction;
  let out = '';
  const done = new Set();
  for (const c of cs) for (const i of c.adjacent_castle_indices || []) {
    const o = S.by.get(i);
    if (!o) continue;
    const k = Math.min(c.index, i) + '-' + Math.max(c.index, i);
    if (done.has(k)) continue;
    done.add(k);
    const front = S.faction && ((mine(c) && o.faction !== S.faction) || (mine(o) && c.faction !== S.faction));
    out += `<line x1="${c.block_x}" y1="${c.block_y}" x2="${o.block_x}" y2="${o.block_y}"${front ? ' class="front"' : ''}/>`;
  }
  for (const c of cs) {
    const r = 0.32 + 0.11 * Math.log10((c.commanders || 0) + 1);
    const cls = [flagWords(c.flags).length ? 'flag' : '', mine(c) ? 'mine' : '', S.sel === c.index ? 'sel' : ''].filter(Boolean).join(' ');
    // each castle: its faction's colour with the game's own castle mark on it; a flag's icon above it
    out += `<circle data-i="${c.index}" cx="${c.block_x}" cy="${c.block_y}" r="${r.toFixed(3)}" fill="var(--${fac(c.faction)})"${cls ? ` class="${cls}"` : ''}/>`;
    const s = r * 1.25;
    out += `<image href="${ART}${mine(c) ? 'your_castles' : 'faction_castles'}.webp" x="${(c.block_x - s / 2).toFixed(3)}" y="${(c.block_y - s / 2 - r * 0.08).toFixed(3)}" width="${s.toFixed(3)}" height="${s.toFixed(3)}" style="filter:brightness(.25)"/>`;
    for (const [k, w] of flagWords(c.flags).slice(0, 1).entries()) out += `<image href="${flagIcon(w)}" x="${(c.block_x - 0.45 + k).toFixed(3)}" y="${(c.block_y - r - 0.95).toFixed(3)}" width="0.9" height="0.9"/>`;
    if (r > 0.5) out += `<text x="${c.block_x}" y="${(c.block_y + r + 0.3).toFixed(3)}">${c.index}</text>`;
  }
  svg.innerHTML = out;
}

function row(c, extra) {
  return `<tr class="row${S.sel === c.index ? ' sel' : ''}" data-i="${c.index}"><td>${c.index}</td><td class="f-${fac(c.faction)}">${esc(c.faction)}</td>`
    + `<td class="acct" title="${esc(c.account)}">${esc(c.account)}</td>${extra}<td class="n">${(c.commanders || 0).toLocaleString('en')}</td><td class="n">${pct(c.relative_strength)}</td></tr>`;
}

function lists(cs, unheld) {
  let h = '';
  const flagged = cs.filter((c) => flagWords(c.flags).length);
  h += '<h4>Happening now</h4>' + (flagged.length
    ? `<table class="t"><tr><th>#</th><th>Faction</th><th>Held by</th><th>What</th></tr>${flagged.map((c) => `<tr class="row" data-i="${c.index}"><td>${c.index}</td><td class="f-${fac(c.faction)}">${esc(c.faction)}</td><td class="acct">${esc(c.account)}</td><td>${flagWords(c.flags).map((w) => `<img class="fl" src="${flagIcon(w)}" alt="">${esc(w)}`).join(', ')}</td></tr>`).join('')}</table>`
    : `<div class="empty"><img class="fl" src="${ART}bloodmoon.webp" alt="">No castle is marked as under attack or in a blood moon right now.</div>`);
  if (S.faction) {
    const mineSet = new Set(cs.filter((c) => c.faction === S.faction).map((c) => c.index));
    const borders = (c) => (c.adjacent_castle_indices || []).filter((i) => mineSet.has(i)).length;
    const targets = cs.filter((c) => c.faction !== S.faction && borders(c) > 0).sort((a, b) => borders(b) - borders(a) || (a.commanders || 0) - (b.commanders || 0));
    const free = unheld.filter((u) => u.next.some((i) => mineSet.has(i)));
    h += `<h4 class="banner" style="background-image:url(${ART}title_${S.faction}.webp)">Your front line: castles next to ${esc(S.faction)}'s</h4><div class="dim small">Rival castles that border yours, those bordering the most of yours first, then the fewest commanders.</div>`;
    h += targets.length ? `<table class="t"><tr><th>#</th><th>Faction</th><th>Held by</th><th class="n" title="How many of your faction's castles it borders">Borders yours</th><th class="n">Commanders</th><th class="n">Strength</th></tr>${targets.map((c) => row(c, `<td class="n">${borders(c)}</td>`)).join('')}</table>` : '<div class="empty">No rival castle borders yours.</div>';
    if (free.length) h += `<div class="small" style="margin:4px 0 8px">Nobody holds yet, next to yours: ${free.map((u) => `<span class="nb" title="Its place on the map is not in GGG's data">${u.index}</span>`).join('')}</div>`;
    const rivals = (c) => (c.adjacent_castle_indices || []).filter((i) => S.by.has(i) && S.by.get(i).faction !== S.faction).length;
    const edge = cs.filter((c) => c.faction === S.faction && rivals(c) > 0).sort((a, b) => rivals(b) - rivals(a) || (a.commanders || 0) - (b.commanders || 0));
    h += `<h4 class="banner" style="background-image:url(${ART}title_${S.faction}.webp)">Your castles on the edge</h4><div class="dim small">${esc(S.faction)} castles that border a rival's, those with the most rivals next to them first.</div>`;
    h += edge.length ? `<table class="t"><tr><th>#</th><th>Faction</th><th>Held by</th><th class="n" title="How many rival castles border it">Rivals next</th><th class="n">Commanders</th><th class="n">Strength</th></tr>${edge.map((c) => row(c, `<td class="n">${rivals(c)}</td>`)).join('')}</table>` : '<div class="empty">None of your castles borders a rival.</div>';
  } else {
    h += '<h4>Your front line</h4><div class="empty">Pick your faction on the left to see the rival castles next to yours.</div>';
  }
  const recent = [...cs].filter((c) => when(c.captured)).sort((a, b) => (b.captured > a.captured ? 1 : -1)).slice(0, 12);
  h += `<h4>Taken lately</h4><table class="t"><tr><th>#</th><th>Faction</th><th>Taken by</th><th class="n">When</th><th class="n">Commanders</th><th class="n">Strength</th></tr>${recent.map((c) => row(c, `<td class="n" title="${esc(when(c.captured))}">${esc(ago(c.captured))}</td>`)).join('')}</table>`;
  const holders = new Map();
  for (const c of cs) { const x = holders.get(c.account) || { account: c.account, faction: c.faction, n: 0, cmd: 0 }; x.n++; x.cmd += c.commanders || 0; holders.set(c.account, x); }
  const top = [...holders.values()].sort((a, b) => b.n - a.n || b.cmd - a.cmd).slice(0, 10);
  h += `<h4>Players holding the most</h4><table class="t"><tr><th>Player</th><th>Faction</th><th class="n">Castles</th><th class="n">Commanders</th></tr>${top.map((x) => `<tr><td class="acct" title="${esc(x.account)}">${esc(x.account)}</td><td class="f-${fac(x.faction)}">${esc(x.faction)}</td><td class="n">${x.n}</td><td class="n">${x.cmd.toLocaleString('en')}</td></tr>`).join('')}</table>`;
  if (unheld.length) h += `<h4>Nobody holds yet</h4><div class="small">${unheld.map((u) => `<span class="nb" title="Next to castle ${u.next.join(', ')}">${u.index}</span>`).join('')}</div>`;
  $('lists').innerHTML = h;
}

function detail() {
  const c = S.by.get(S.sel), box = $('detail');
  if (!c) { box.hidden = true; return; }
  box.hidden = false;
  const nb = (c.adjacent_castle_indices || []).map((i) => {
    const o = S.by.get(i);
    return `<span class="nb f-${o ? fac(o.faction) : 'none'}" data-i="${o ? i : ''}" title="${o ? esc(o.faction + ', ' + o.account) : 'Nobody holds it yet'}">${i}</span>`;
  }).join('');
  const fl = flagWords(c.flags);
  box.innerHTML = `<h4 style="margin-top:0">${esc(name(c))}</h4><table>`
    + `<tr><td>Faction</td><td class="f-${fac(c.faction)}">${esc(c.faction)}</td></tr>`
    + `<tr><td>Held by</td><td>${esc(c.account)}</td></tr>`
    + (when(c.captured) ? `<tr><td>Taken</td><td>${esc(when(c.captured))} (${esc(ago(c.captured))})</td></tr>` : '')
    + `<tr><td>Commanders</td><td>${(c.commanders || 0).toLocaleString('en')}</td></tr>`
    + `<tr><td>Strength</td><td>${pct(c.relative_strength)}</td></tr>`
    + (fl.length ? `<tr><td>Now</td><td>${esc(fl.join(', '))}</td></tr>` : '')
    + `<tr><td>Borders</td><td>${nb || '<span class="dim">none</span>'}</td></tr></table>`;
}

function select(i) {
  S.sel = S.sel === i ? null : i;
  render();
}

// ---- input ----------------------------------------------------------------------------------------------------------------
document.addEventListener('click', (e) => {
  const v = e.target.closest('#leagues button');
  if (v) { S.version = v.dataset.v; store('poe2seasonVersion', S.version); S.sel = null; marks();
    // (the league before's war stood under the new one's name until GGG answered, up to 25 s: 26 Dec 2026)
    S.data = { ok: false, error: `Asking GGG about ${S.version + S.league}...` }; S.by = new Map(); render(); load(); return; }
  const f = e.target.closest('#factions button, #noFaction');
  if (f) { S.faction = f.dataset.f || ''; store('poe2seasonFaction', S.faction); marks(); render(); return; }
  if (e.target.id === 'refresh') { load(true); return; }
  const t = e.target.closest('[data-i]');
  if (t && t.dataset.i !== '') select(+t.dataset.i);
});
$('map').addEventListener('mousemove', (e) => tipFor(e.target.dataset && e.target.dataset.i != null ? S.by.get(+e.target.dataset.i) : null, e.clientX, e.clientY));
// with no mouse (28 Dec 2026): Tab comes to the map, the arrows go from castle to castle, Enter or Space opens its details
let keyAt = null;
function onCastle(i, show = true) {
  keyAt = i;
  for (const x of $('map').querySelectorAll('circle.key')) x.classList.remove('key');
  const e = i != null && $('map').querySelector(`circle[data-i="${i}"]`); if (!e || !show) return;
  e.classList.add('key'); const b = e.getBoundingClientRect(), c = S.by.get(i); tipFor(c, b.right, b.bottom);
  $('map').setAttribute('aria-description', `${name(c)}, ${c.faction}, held by ${c.account}`);
}
let byKeys = false; addEventListener('keydown', () => { byKeys = true; }, true); addEventListener('pointerdown', () => { byKeys = false; }, true);
$('map').addEventListener('focus', () => { if (S.by.size && byKeys) onCastle(S.by.has(keyAt) ? keyAt : S.by.has(S.sel) ? S.sel : [...S.by.keys()][0]); });
$('map').addEventListener('blur', () => { onCastle(keyAt, false); $('tip').style.display = 'none'; });
$('map').addEventListener('keydown', (e) => {
  const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], at = S.by.get(keyAt);
  if (!at || !(way || e.key === 'Enter' || e.key === ' ')) return;
  e.preventDefault();
  if (!way) { select(keyAt); onCastle(keyAt); return; }
  let best = null, bd = Infinity;
  for (const c of S.by.values()) {
    const x = c.block_x - at.block_x, y = c.block_y - at.block_y, d = Math.hypot(x, y), ahead = (x * way[0] + y * way[1]) / (d || 1);
    if (d && ahead >= 0.5 && d / (ahead * ahead) < bd) { best = c; bd = d / (ahead * ahead); }
  }
  if (best) onCastle(best.index);
});
function tipFor(c, atX, atY) {
  const tip = $('tip');
  if (!c) { tip.style.display = 'none'; return; }
  const fl = flagWords(c.flags);
  tip.innerHTML = `<b>${esc(name(c))}</b> <span class="f-${fac(c.faction)}">${esc(c.faction)}</span>${S.faction && c.faction === S.faction ? ' (your faction)' : ''}<br>Held by ${esc(c.account)}<br>${ago(c.captured) ? `Taken ${esc(ago(c.captured))}<br>` : ''}`
    + `${(c.commanders || 0).toLocaleString('en')} commanders, strength ${pct(c.relative_strength)}${fl.length ? `<br><span style="color:#ff6060">${esc(fl.join(', '))}</span>` : ''}`;
  tip.style.display = 'block';
  tip.style.left = Math.min(atX + 14, innerWidth - tip.offsetWidth - 8) + 'px';
  tip.style.top = Math.min(atY + 14, innerHeight - tip.offsetHeight - 8) + 'px';
}
$('map').addEventListener('mouseleave', () => { $('tip').style.display = 'none'; });
// (an answer that failed has no time: the page then never asked again by itself, 28 Dec 2026)
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.data && !(Date.now() - new Date(S.data.fetched).getTime() <= 150000)) load(); });

start();

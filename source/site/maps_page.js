// The Endgame Maps page (maps.html), asked for on 29 Dec 2026: "an end game maps tab ... with all of the info for each thing. The abyss,
// the Vaal stuff ... all the everything for the in-game map stuff". How each mechanic works, not a list of every map (that page went on
// 5 Dec 2026 as clutter). The texts: data/endgame_maps.json, written by hand; the Atlas passives from data/atlas.json; the drops' pictures and
// links from the Items page's data; the temple's tiles from data/temple_tiles.json. Checked by tools/test_endgame_maps.mjs.
import { loadArt, thumb } from './item_art.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const S = { d: null, atlas: null, db: null, tiles: null, icons: null, at: '', q: '' };
const get = (f) => fetch(f).then((r) => (r.ok ? r.json() : null)).catch(() => null);

// what a word is searched in: the topic's name, texts, tables, drops and Atlas passives
const words = new Map();
function textOf(t) {
  if (words.has(t.id)) return words.get(t.id);
  const passives = S.atlas && t.atlas ? passivesOf(t).flatMap((n) => [n.name, ...n.stats]) : [];
  const all = [t.name, t.short, ...(t.words || []).flat(), ...(t.steps || []), ...(t.tables || []).flatMap((x) => [x.title, ...x.rows.flat()]), ...(t.notes || []), ...(t.avoid || []), ...(t.drops || []), ...(t.tiles && S.tiles ? S.tiles.rows.flat() : []), ...passives].join('\n').toLowerCase();
  if (S.atlas) words.set(t.id, all);
  return all;
}
const passivesOf = (t) => (S.atlas ? S.atlas.nodes.filter((n) => n.sub === t.atlas && n.kind === 'notable').map((n) => ({ name: n.name, stats: n.stats || [] })).sort((a, b) => a.name.localeCompare(b.name)) : []);
const hits = () => { const q = S.q.toLowerCase().split(/\s+/).filter(Boolean); return S.d.topics.filter((t) => q.every((w) => textOf(t).includes(w))); };
// a found word marked in a text
function say(s) {
  const q = S.q.trim();
  if (q.length < 2) return esc(s);
  const re = new RegExp(`(${q.split(/\s+/).filter((w) => w.length > 1).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return String(s ?? '').split(re).map((x, i) => (i % 2 ? `<mark>${esc(x)}</mark>` : esc(x))).join('');
}

let PIC = null;
const icon = (v, px) => [].concat(v || []).map((x) => {
  if (x.startsWith('i:')) { const n = x.slice(2), it = S.db && S.db.get(n); return S.db ? `<span class="ic" aria-hidden="true">${thumb(px, n, it && it.b)}</span>` : ''; }
  const a = S.icons && S.icons.at[x.slice(2)], k = a && px / S.icons.size;
  return a ? `<span class="ic" aria-hidden="true" style="width:${px}px;height:${px}px;background:url(art/maps/icons.webp) -${a[0] * k}px -${a[1] * k}px / ${S.icons.width * k}px auto no-repeat"></span>` : '';
}).join('');
function rich(s, used) {
  s = String(s ?? '');
  if (!PIC) PIC = new RegExp(`(?<![\\w'])(${Object.keys(S.d.pics || {}).sort((a, b) => b.length - a.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\w'])`, 'g');
  return s.split(PIC).map((x, i) => {
    if (i % 2 === 0) return say(x);
    const v = S.d.pics[x], key = String(v);
    if (used.has(key)) return say(x);
    used.add(key);
    const [first, ...rest] = x.split(' ');                     // (the picture never stands alone at the end of a line)
    const p = icon(v, 22);
    return p ? `<span class="nw">${p}${say(first)}</span>${rest.length ? ` ${say(rest.join(' '))}` : ''}` : say(x);
  }).join('');
}
function cell(c, used, tpl) {
  const v = tpl ? tpl.replace('{}', c) : (S.d.cells || {})[c] || (S.d.pics || {})[c];
  if (!v) return rich(c, used);
  const p = icon(v, 26);
  return p ? `<span class="ce">${p}<span>${say(c)}</span></span>` : say(c);
}

function list() {
  const l = hits(), groups = [...new Set(S.d.topics.map((t) => t.group))];
  $('list').innerHTML = groups.map((g) => { const x = l.filter((t) => t.group === g); return x.length ? `<h4>${esc(g)}</h4>${x.map((t) => `<button data-t="${t.id}"${t.id === S.at ? ' class="on" aria-current="page"' : ''}>${icon(t.icon, 22)}${esc(t.name)}</button>`).join('')}` : ''; }).join('')
    || '<p class="dim">Nothing on these pages has that word.</p>';
}
const table = (x, used = new Set()) => `<section><h3>${say(x.title)}</h3><div class="scroll"><table class="t"><thead><tr>${x.head.map((h) => `<th>${rich(h, used)}</th>`).join('')}</tr></thead><tbody>${x.rows.map((r) => `<tr>${r.map((c, i) => `<td>${cell(c, used, i ? '' : x.pic)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>`;
function drops(t) {
  if (!(t.drops || []).length) return '';
  return `<section><h3>What to look for</h3><div class="items">${t.drops.map((n) => {
    const it = S.db && S.db.get(n);
    return `<a class="item r-${esc((it && it.r) || 'normal')}" href="items.html#${encodeURIComponent(n)}" title="Open ${esc(n)} on the Items page">${thumb(34, n, it && it.b)}<span>${say(n)}</span></a>`;
  }).join('')}</div></section>`;
}
function tiles() {
  if (!S.tiles) return '';
  return `<section><details><summary>Every room of the temple: what it does and what it joins to</summary><div class="scroll"><p class="dim">${esc(S.tiles.rule)}</p><table class="t"><thead><tr><th></th>${S.tiles.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${S.tiles.rows.map((r) => `<tr><td>${r[0] ? `<img src="art/temple/${esc(r[0])}.webp" alt="">` : ''}</td>${r.slice(1).map((c) => `<td>${say(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details></section>`;
}
const wordBox = (t) => ((t.words || []).length ? `<section><h3>What the words mean</h3><dl class="words">${t.words.map(([w, x]) => `<dt>${say(w)}</dt><dd>${say(x)}</dd>`).join('')}</dl></section>` : '');
function passives(t) {
  const l = t.atlas ? passivesOf(t) : [];
  return l.length ? `<section><details><summary>Its Atlas passives (${l.length})</summary><div class="scroll"><table class="t"><thead><tr><th>Passive</th><th>What it does</th></tr></thead><tbody>${l.map((n) => `<tr><td>${say(n.name)}</td><td>${n.stats.map((s) => String(s).split('\n').map(say).join('<br>')).join('<br>')}</td></tr>`).join('')}</tbody></table></div></details></section>` : '';
}
function show(id, keep) {
  const t = S.d.topics.find((x) => x.id === id) || S.d.topics[0], had = S.at;
  S.at = t.id;
  document.title = `${t.name} - Endgame Maps - Path of Exile Character Builder`;
  $('head').innerHTML = `<div class="art" style="background-image:url(art/atlas_sub_${esc(String(t.art).toLowerCase())}.webp)"></div><h2>${icon(t.icon, 40)}${esc(t.name)}</h2><p>${say(t.short)}</p>`;
  const seen = new Set();
  const lines = (l, name, cls = '') => ((l || []).length ? `<section><h3>${name}</h3><ul class="n${cls}">${l.map((x) => `<li>${rich(x, seen)}</li>`).join('')}</ul></section>` : '');
  // (two columns that fill up by themselves; what is wide goes under them)
  const wide = (x) => x.head.length > 3 || x.rows.length > 12;
  $('body').innerHTML = `<div class="cols">${(t.steps || []).length ? `<section><h3>How it goes</h3><ol class="steps">${t.steps.map((x) => `<li>${rich(x, seen)}</li>`).join('')}</ol></section>` : ''}${(t.tables || []).filter((x) => !wide(x)).map((x) => table(x)).join('')}${lines(t.avoid, 'Mistakes to avoid', ' bad')}${lines(t.notes, 'Tips')}${wordBox(t)}</div>${(t.tables || []).filter(wide).map((x) => table(x)).join('')}${drops(t)}${t.tiles ? tiles() : ''}${passives(t)}`;
  // a word searched for that sits in a closed list: that list opens
  if (S.q.trim().length > 1) for (const d of $('body').querySelectorAll('details')) d.open = !!d.querySelector('mark');
  if (!keep || had !== t.id) $('page').scrollTop = 0;
  list();
}
const go = (id) => { if (location.hash.slice(1) === id) show(id); else location.hash = id; };

async function start() {
  S.d = await get('data/endgame_maps.json');
  if (!S.d) { $('body').innerHTML = '<p class="none">This page\'s texts could not be read. Close the program and open it again.</p>'; return; }
  show(decodeURIComponent(location.hash.slice(1)));
  $('list').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) go(b.dataset.t); });
  $('find').addEventListener('input', () => { S.q = $('find').value; const l = hits(); if (l.length && !l.some((t) => t.id === S.at)) go(l[0].id); else show(S.at, true); });
  window.addEventListener('hashchange', () => show(decodeURIComponent(location.hash.slice(1))));
  const [atlas, db, t, icons] = await Promise.all([get('data/atlas.json'), get('data/itemdb.json'), get('data/temple_tiles.json'), get('data/map_icons.json'), loadArt()]);
  S.atlas = atlas; S.icons = icons; S.tiles = t; S.db = db && new Map(db.items.map((i) => [i.n, i]));
  show(S.at, true);
}
window.poe2maps = S;
start();

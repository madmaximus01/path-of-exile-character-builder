import { loadArt, pic } from './item_art.js';
import { itemsByName } from './worn_set.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// an item's lines without the data's own "(Hidden)" mark, which is for our tools only
const seen = (l) => l.map((x) => esc(x.replace(/ \(hidden\)/gi, '')));
let T = null, RX = null, DB = null, GEM = null, loading = null, CANON = null;
// a name as the guides may spell it -> one key: no accents, capitals, apostrophes or spaces, a level as a numeral
// ("Unleash 2", "Efficiency Ii", "Siones Temper" are the game's Unleash II, Efficiency II, Sione's Temper; 12 Dec 2026)
const ROMAN = { 1: 'i', 2: 'ii', 3: 'iii', 4: 'iv', 5: 'v' };
const key = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\b([1-5])$/, (d) => ROMAN[d]).replace(/[^a-z0-9]/g, '');
// the game's own spelling of a gem or other word the guides spell differently (or the name as it is)
export function canon(name) {
  const n = String(name || '');
  if (!T || T[n]) return n;
  if (!CANON) { CANON = new Map(); for (const k of Object.keys(T)) if (!CANON.has(key(k))) CANON.set(key(k), k); }
  if (CANON.has(key(n))) return CANON.get(key(n));
  // a level the gem does not have ("Unleash 2": the game has only Unleash): the gem itself, when it has no levels at all
  const base = n.replace(/\s+(?:[1-5]|i{1,3}|iv|v)$/i, '');
  if (base !== n && T[base] && !['II', 'III', 'IV', 'V'].some((r) => T[`${base} ${r}`])) return base;
  return n;
}
export const loadTerms = () => loading || (loading = Promise.all([
  fetch('data/terms.json').then((r) => (r.ok ? r.json() : {})),
  fetch('data/gem_art.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
]).then(([t, g]) => {
  T = t; GEM = g;
  const names = Object.keys(T).sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  // whole words only, the longest name first ("Ice Bite II" before "Ice Bite"); names are matched with their capitals
  RX = new RegExp(`(?<![\\w'])(${names.join('|')})(?![\\w'])`, 'g');
}).catch(() => { T = {}; }));

// already-escaped text -> the same text with every known word wrapped for a pop-up
export function mark(html) {
  if (!RX) return html;
  // never inside a tag: split on tags and mark only the text between them
  return html.split(/(<[^>]+>)/).map((part) => (part.startsWith('<') ? part : part.replace(RX, (m) => (T[m] ? `<span class="${cls(m)}" data-term="${esc(m)}">${m}</span>` : m)))).join('');
}
// each word in the colour its pop-up's name has (a gem teal, a unique orange, a keystone gold ...)
const cls = (n) => { const e = T[n]; return `term t-${e.k === 'item' ? (e.u ? 'unique' : 'item') : e.k}`; };
// a beast or a spectre ("Companion: Quadrilla"): the gem that holds it, as in the Skills panel (27 Dec 2026: these alone had no picture
// and no pop-up in Build details)
const holder = (name) => { const m = /^(companion|spectre)\b\s*[:(]/i.exec(String(name || '')); return m && (m[1][0] === 'C' || m[1][0] === 'c' ? 'Tame Beast' : 'Bind Spectre'); };
// one exact name (a gem in the skills list) as a pop-up word
export function word(name) {
  const n = canon(name), h = holder(name);
  if (T && !T[n] && h && T[h]) return `<span class="${cls(h)}" data-term="${h}">${esc(n)}</span>`;
  return T && T[n] ? `<span class="${cls(n)}" data-term="${esc(n)}">${esc(n)}</span>` : esc(n);
}

const KIND = { keystone: 'Keystone passive skill', notable: 'Notable passive skill', support: 'Support gem', skill: 'Skill gem',
  spirit: 'Spirit gem (a buff that reserves Spirit)', keyword: 'Game keyword (the game\'s own explanation)', item: 'Item' };
// the icon found by its picture's name in the gem sheet as it is now (12 Dec 2026: the sheet was redrawn for 1.0 and the
// saved spots, kept from the old sheet, showed every gem in the Details list with another gem's picture)
function gemIcon(e, px = 44) {
  const at = GEM && ((e.ic && GEM.at[e.ic]) || e.i);
  if (!at) return '';
  const k = px / GEM.icon, s = px;
  return `<span class="tIcon" style="width:${s}px;height:${s}px;background:url(art/gems.webp) -${at[0] * k}px -${at[1] * k}px / ${GEM.cols * GEM.icon * k}px auto no-repeat"></span>`;
}
// a gem's small icon and its colour (str red / dex green / int blue / white), for the Details skills list
export function gemBits(name, px = 22) {
  const e = T && (T[canon(name)] || T[holder(name)]);
  return e ? { icon: gemIcon(e, px), colour: e.c || 'white' } : { icon: '', colour: 'white' };
}
async function card(name) {
  const e = T[name];
  if (!e) return '';
  if (e.k === 'item') {
    if (!DB) DB = await fetch('data/itemdb.json').then((r) => r.json()).then((j) => itemsByName(j.items)).catch(() => new Map());
    await loadArt();
    const it = DB.get(name);
    if (!it) return '';
    const hc = it.r === 'unique' ? 'unique' : 'item';
    const body = [pic(it.n, it.b), it.desc && `<div class="d">${esc(it.desc)}</div>`, it.imp && `<div class="m">${seen(it.imp).join('<br>')}</div>`,
      it.aug && `<div class="a">${esc(it.aug).replace(/\n/g, '<br>')}</div>`, it.mods && `<div class="m">${seen(it.mods).join('<br>')}</div>`,
      it.where && `<div class="w">Where: ${esc(it.where.split('\n')[0])}</div>`].filter(Boolean).join('');
    return `<div class="th ${hc}">${esc(it.n)}${it.b ? `<small>${esc(it.b)}</small>` : `<small>${esc(it.c)}</small>`}</div><div class="tb">${body}</div>`;
  }
  const sub = e.k === 'asc' ? `${esc(e.a)} ascendancy passive` : KIND[e.k] || '';
  const body = [e.t && `<div class="tg">${esc(e.t)}</div>`, e.d && `<div class="d">${esc(e.d).replace(/\n+/g, '<br>')}</div>`,
    e.s && e.s.length && `<div class="m">${e.s.map(esc).join('<br>')}</div>${e.lv ? `<div class="tg">at gem level ${e.lv}</div>` : ''}`,
    e.f && `<div class="f">${esc(e.f).replace(/\n/g, '<br>')}</div>`].filter(Boolean).join('');
  return `<div class="th ${e.k}">${gemIcon(e)}${esc(name)}<small>${sub}</small></div><div class="tb">${body}</div>`;
}

// one pop-up box for the whole page
const tip = document.createElement('div');
tip.id = 'termTip';
document.body.appendChild(tip);
let cur = null;
// one taller than the window: wider, then smaller, until all of it shows (27 Dec 2026: in a small window the end of 72 was under the
// screen; the gem pop-ups of the Skills panel do the same, skills.js fitTip)
function fit() {
  const b = tip.querySelector('.tb'); tip.style.width = '';
  if (!b) return;
  for (const [w, z] of [[0, 1], [520, 1], [640, 1], [640, 0.9], [700, 0.8], [700, 0.7], [700, 0.6]]) {
    if (w) tip.style.width = Math.min(w, innerWidth - 12) + 'px';
    b.style.zoom = z;
    if (tip.offsetHeight <= innerHeight - 12) return;
  }
}
function place(ev) {
  const w = tip.offsetWidth, h = tip.offsetHeight;
  let x = ev.clientX + 18, y = ev.clientY + 16;
  if (x + w > innerWidth - 6) x = ev.clientX - w - 14;
  if (y + h > innerHeight - 6) y = Math.max(6, innerHeight - h - 6);
  tip.style.left = Math.max(6, x) + 'px'; tip.style.top = y + 'px';
}
document.addEventListener('mouseover', async (ev) => {
  const el = ev.target.closest && ev.target.closest('.term');
  if (!el) { if (cur) { cur = null; tip.classList.remove('show'); } return; }
  if (el === cur) return;
  cur = el;
  await loadTerms();
  const html = await card(el.dataset.term);
  if (cur !== el) return;
  tip.innerHTML = html; tip.classList.toggle('show', !!html); fit(); place(ev);
  // one pop-up at a time: any other box (an item's, a gem's in the skills window, a passive's) goes away
  if (html) for (const id of ['itemTip', 'gemTip', 'tip']) { const o = document.getElementById(id); if (o) o.classList.remove('show'); }
});
document.addEventListener('mousemove', (ev) => { if (cur && tip.classList.contains('show')) place(ev); });

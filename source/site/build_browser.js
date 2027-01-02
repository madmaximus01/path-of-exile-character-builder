import { plain } from './plain_text.js';

const $ = (q, el = document) => el.querySelector(q);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// (an apostrophe is left out, not made a space: nobody types the one of Viper's Bite; the dot of "1.0" stays, and so do the letters of every
// language: an imported build's Russian or Chinese name was no word at all, and the whole class was listed, 27 Dec 2026)
const norm = (s) => plain(s).replace(/'/g, '').replace(/[^\p{L}\p{M}\p{N}.]+/gu, ' ').replace(/\.(?!\d)|(?<!\d)\./g, ' ').replace(/ +/g, ' ').trim();

// ---- the search (26 Dec 2026: "Headhunter" found 3 of the 44 builds that wear it, as only the names and blurbs were read;
// "arc" found "arcane" and "search", "witch" every Witchhunter)
// these stand alone, a word of up to three letters starts one, and a longer one may sit inside another (wolf in Werewolf)
const WHOLE = new Set(['bow', 'staff', 'witch', 'arc']);
// (no parent: "constructor" typed in the search stopped it, 27 Dec 2026)
const ALSO = { __proto__: null, hc: ['hardcore'], hcssf: ['hardcore'], cwdt: ['damage taken'], ci: ['chaos inoculation'], mom: ['mind over matter'] };
const formsOf = (w) => [w, ...(ALSO[w] || []), ...(/ves$/.test(w) ? [w.slice(0, -3) + 'f'] : []), ...(w.length > 3 && /s$/.test(w) && !/ss$/.test(w) ? [w.slice(0, -1)] : [])];
const has = (hay, w) => (WHOLE.has(w) ? ` ${hay} `.includes(` ${w} `) : w.length < 4 && /^[a-z0-9.]+$/.test(w) ? ` ${hay}`.includes(` ${w}`) : hay.includes(w));
// 2: the name, main skill, style, class or tags say it; 1: its last step uses a skill or unique of that name; 0: not found
export function searchHit(b, q, isName) {
  const words = norm(q).split(' ').filter(Boolean);
  if (!words.length) return { rank: 2, uses: '' };
  const all = (hay) => words.every((w) => formsOf(w).some((f) => has(hay, f)));
  const uses = String(b.uses || '').split('|').find((u) => all(norm(u))) || '';
  const hay = norm(`${b.name} ${b.style} ${b.main} ${b.blurb} ${b.ascendancy} ${b.class} ${(b.tags || []).join(' ')}`);
  // the words of a skill's or a unique's whole name count together ("shield charge" is no Energy Shield build that charges)
  const said = isName && words.length > 1 ? ` ${hay} `.includes(` ${words.join(' ')}`) : all(hay);
  return { rank: said ? 2 : uses ? 1 : 0, uses };
}
// break points for the long one-word ascendancy names, so a narrow button splits them at a syllable with a hyphen
// (a soft hyphen shows only where the word is broken)
const SOFT = { Infernalist: 'Infer­nalist', Chronomancer: 'Chrono­mancer', Stormweaver: 'Storm­weaver', Witchhunter: 'Witch­hunter',
  Pathfinder: 'Path­finder', Warbringer: 'War­bringer', Tactician: 'Tacti­cian', Ritualist: 'Ritual­ist', Legionnaire: 'Legion­naire',
  Mercenary: 'Merce­nary', Sorceress: 'Sorcer­ess', Huntress: 'Hunt­ress' };
const soft = (name) => esc(name).split(' ').map((w) => SOFT[w] || w).join(' ');

// ctx: { S, pickBuild(slug), setClass(name), setAscendancy(id or '') }
export function initBuildBox(ctx, box) {
  const B = { style: '', sort: '', starter: false, endgame: false, camp: false, tags: new Set(), q: '', gems: null, art: null, sheetW: 0 };
  const TAG_ORDER = ['Mace', 'Sword', 'Axe', 'Bow', 'Crossbow', 'Dagger', 'Quarterstaff', 'Sceptre', 'Spear', 'Staff', 'Talisman',
    'Wand', 'Flail', 'Trap', 'Claw', 'Shield', 'Buckler', 'Focus', 'Armour', 'Evasion', 'Energy Shield', 'SSF', 'Hardcore'];
  const TAG_TIP = { Armour: 'Its body armour gives Armour', Evasion: 'Its body armour gives Evasion', 'Energy Shield': 'Its body armour gives Energy Shield',
    SSF: 'Made for Solo Self-Found: no trading', Hardcore: 'Made for Hardcore: one death and the character leaves the league' };
  const tagTip = (t) => TAG_TIP[t] || `It holds a ${t}`;
  box.innerHTML = `<div class="bbClasses"></div><div class="bbAscRow"></div>
    <input class="bbSearch" id="bbSearch" placeholder="Search builds: skill, item, style..." title="Every build of every class: a skill, a unique item, a style or part of a name" autocomplete="off" spellcheck="false">
    <div class="bbChips"></div><div class="bbCards"></div>`;
  const thumb = (key) => `art/thumbs/${key}.webp`;
  const cls = () => (ctx.S.model ? ctx.S.model.cls : null);
  const asc = () => (ctx.S.model ? ctx.S.model.asc : null);
  const picked = () => (ctx.S.plan && ctx.S.plan.b ? ctx.S.plan.b.slug : '');

  // the gem icons and illustrations come from the same files the Skills window uses, and it has them (read twice, the 3.4 MB of gems were
  // kept twice; 27 Dec 2026)
  async function loadGems() {
    try {
      const G = (ctx.S.skills || {}).G || {}, [g, a] = G.data && G.art ? [G.data, G.art] : await Promise.all([fetch('data/gems.json').then((r) => r.json()), fetch('data/gem_art.json').then((r) => r.json())]);
      B.gems = new Map(g.gems.filter((x) => x.kind !== 'support').map((x) => [norm(x.name), x]));
      B.art = a; B.sheetW = a.cols * a.icon;
    } catch { B.gems = new Map(); }
    drawCards();
  }
  const gemOf = (name) => (B.gems && B.gems.get(norm(name))) || null;
  function gemIcon(name, size) {
    const g = gemOf(name), at = g && B.art && B.art.at[g.icon];
    if (!at) return `<i class="gi none bbGem" style="width:${size}px;height:${size}px"></i>`;
    const k = size / B.art.icon;
    return `<i class="gi bbGem" style="width:${size}px;height:${size}px;background-size:${B.sheetW * k}px auto;background-position:${-at[0] * k}px ${-at[1] * k}px"></i>`;
  }
  const hoverArt = (name) => { const g = gemOf(name); return g && g.hover && B.art && (B.art.hover || []).includes(g.hover) ? `art/gemhover/${g.hover}.webp` : ''; };
  const buildsOf = (name) => ctx.S.builds.filter((b) => b.ascendancy === name);
  // the guide's own Starter tag or title (b.starter, build_names.js), else its clear name or blurb says so
  const isStarter = (b) => !!b.starter || /league start|starter/i.test(`${b.name} ${b.blurb || ''}`);
  const OURS = /first \d+ points/i;
  const isFull = (b) => (b.stages || []).some((t) => /^Level \d+ to \d+/i.test(t) && !OURS.test(t));
  // Campaign only (2026-12-07): its biggest tree is under 95 passives (b.campaign, build_names.js), as an imported
  // levelling guide; the list's own builds never are (prune_builds.py takes those out)
  const kindTag = (b) => (b.campaign
    ? '<span class="bbKind camp" title="The guide stops in the campaign: its biggest tree is under 95 passives, with nothing for the endgame">Campaign only</span>'
    : isFull(b)
    ? '<span class="bbKind full" title="The guide goes from the start of the game (the campaign) to the endgame">Full build</span>'
    : '<span class="bbKind end" title="The guide starts at the endgame maps: it has no levelling stages, only its endgame trees">Endgame only</span>');

  const STARS = [['damage', 'Damage', 'what it deals to a boss on its last step, judged from its numbers and how it plays'], ['toughness', 'Tough', 'how hard it is to kill on its last step, judged from its numbers and how it plays'],
    ['popularity', 'Popular', 'how many players follow it and play its main skill'], ['play', 'Easy', 'how easy it is to play'], ['gear', 'Cost', 'what its unique items cost, at the first maps and at the last step. 5 is the most expensive, 1 the cheapest. Rare items are not in it']];
  // ("cheap should be re-written to cost. 5 stars being high and 1star being low", 2 Jan 2027: the file keeps how cheap, which the overall stars count; the card turns it round)
  const starN = (s, k) => (k === 'gear' && s[k] != null ? 6 - s[k] : s[k]);
  const starRow = (n) => `<i class="bbStars" style="--n:${n}" aria-hidden="true"></i>`;
  function starsOf(b) {
    const s = b.stars;
    if (!s) return '';
    const tip = (k, label, what) => (s[k] == null ? `${label}: no stars, ${s.unrated || 'it cannot be measured'}` : `${label}: ${starN(s, k)} of 5, ${what}`)
      + (k === 'play' && s.presses != null ? ` (${s.presses} skill${s.presses === 1 ? '' : 's'} to press)` : '');
    return `<span class="bbRate"><span class="bbOne bbAll" title="All together: ${s.all} of 5 among all the builds here. Damage and toughness count most, then how popular it is, then how easy it is and how little it costs.">Overall ${starRow(s.all)}</span>`
      + STARS.map(([k, label, what]) => `<span class="bbOne" title="${esc(tip(k, label, what))}">${label} ${s[k] == null ? '<em>?</em>' : starRow(starN(s, k))}</span>`).join('') + '</span>';
  }

  const about = (v) => (v < 1 ? 'under 1 div' : `about ${(v < 10 ? Math.round(v) : Number(v.toPrecision(2))).toLocaleString('en')} div`);
  const dayOf = (at, year) => new Date(at + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: year ? 'long' : 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });
  function costOf(b) {
    const c = (b.stars || {}).cost;
    if (!c) return '';
    if (!c.n) return '<span class="bbCost" title="Its last step has no unique items. Rare items are not counted: each one has its own price.">Uniques: <b>none to buy</b></span>';
    const least = (v) => (c.least ? about(v).replace('about', 'at least').replace('under 1 div', 'not known') : about(v));
    return `<span class="bbCost" title="${esc(`What the ${c.n === 1 ? 'one unique item of its last step costs, at its cheapest listing' : `${c.n} unique items of its last step cost together, at the cheapest listing of each`}, ${dayOf(c.at, true)}.${c.least ? ' One or more of them had no price, so it is more.' : ''} At its first maps: ${about(c.first)}. Rare items are not in it. Prices change every day.`)}">Uniques cost <b>${least(c.div)}</b> <i>(${dayOf(c.at)})</i></span>`;
  }

  // the eight classes, then the chosen class's ascendancies (with "none": the class with no ascendancy)
  function drawPortraits() {
    const c = cls(), a = asc();
    $('.bbClasses', box).innerHTML = ctx.S.tree.classes.map((x) => `<button class="bbCls${c && c.name === x.name ? ' on' : ''}" data-cls="${esc(x.name)}" title="${esc(x.name)}">`
      + `<i class="bbClsRing"><img src="${thumb('class_' + x.name)}" alt=""></i><span>${soft(x.name)}</span></button>`).join('');
    if (!c) { $('.bbAscRow', box).innerHTML = ''; return; }
    $('.bbAscRow', box).innerHTML = `<div class="bbClsName">${esc(c.name)}</div><div class="bbAscs">` + c.ascendancies.map((x) => {
      const n = buildsOf(x.name).length;
      return `<button class="bbAsc${a && a.id === x.id ? ' on' : ''}" data-asc="${esc(x.id)}" title="${esc(x.name)}: ${n} build${n === 1 ? '' : 's'}">`
        + `<img src="${thumb('asc_' + x.id)}" alt="" onerror="this.src='${thumb('class_' + c.name)}'"><span>${soft(x.name)}</span><b>${n}</b></button>`;
    }).join('') + `<button class="bbAsc none${!a ? ' on' : ''}" data-asc="" title="The class with no ascendancy"><span class="ring">&ndash;</span><span>None</span></button></div>`;
  }

  function shown() {
    B.hits = null;
    if (norm(B.q)) {
      const q = norm(B.q), named = !!gemOf(B.q) || ctx.S.builds.some((b) => `|${b.uses || ''}|`.split('|').some((u) => u && norm(u) === q));
      B.hits = new Map(ctx.S.builds.map((b) => [b.slug, searchHit(b, B.q, named)]).filter(([, h]) => h.rank));
      return ctx.S.builds.filter((b) => B.hits.has(b.slug));
    }
    const a = asc(), c = cls();
    return a ? buildsOf(a.name) : ctx.S.builds.filter((b) => c && b.class === c.name);
  }
  function drawCards() {
    const held = document.activeElement, on = held && box.contains(held) && held.closest('.bbCard, .bbChip'), key = on && JSON.stringify(on.dataset);
    const pool = shown();
    const styles = [...new Set(pool.map((b) => b.style).filter(Boolean))].sort();
    if (B.style && !styles.includes(B.style)) B.style = '';
    $('.bbChips', box).innerHTML = `<button class="bbChip${!B.style ? ' on' : ''}" data-style="">All ${pool.length}</button>`
      + styles.map((s) => `<button class="bbChip${B.style === s ? ' on' : ''}" data-style="${esc(s)}">${esc(s)}</button>`).join('')
      + `<button class="bbChip starter${B.starter ? ' on' : ''}" data-starter="1" title="Builds made to start a new league with: cheap and safe from level 1">League starter</button>`
      + `<button class="bbChip endgame${B.endgame ? ' on' : ''}" data-endgame="1" title="Endgame-only builds: from the first endgame maps to full endgame, with no campaign part of their own">Endgame</button>`
      // campaign-only guides that are whole for what they are (2026-12-07): the button shows when there are some here
      + (pool.some((b) => b.campaign) ? `<button class="bbChip camp${B.camp ? ' on' : ''}" data-camp="1" title="Campaign-only guides: skill trees, skills and gear act by act, from level 1 to the end of the campaign">Campaign</button>` : '');
    if (!pool.some((b) => b.campaign)) B.camp = false;
    // the tag row: the tags the builds shown have, each with how many; several can be on (a build needs them all)
    const count = new Map();
    for (const b of pool) for (const t of b.tags || []) count.set(t, (count.get(t) || 0) + 1);
    for (const t of [...B.tags]) if (!count.has(t)) B.tags.delete(t);
    const tagsHere = TAG_ORDER.filter((t) => count.has(t));
    if (tagsHere.length) $('.bbChips', box).innerHTML += `<div class="bbTagRow"><span class="bbTagLab" title="Weapons it holds, its body armour's defence, SSF and Hardcore: pick several to narrow it down">Gear</span>`
      + tagsHere.map((t) => `<button class="bbChip tag${B.tags.has(t) ? ' on' : ''}" data-tag="${esc(t)}" title="${esc(tagTip(t))}: ${count.get(t)} build${count.get(t) === 1 ? '' : 's'}">${esc(t)}</button>`).join('') + '</div>';
    // in what order (31 Dec 2026, with the stars): by style and name as always, or the best of one star first
    if (pool.some((b) => b.stars)) $('.bbChips', box).innerHTML += `<div class="bbTagRow"><span class="bbTagLab" title="Which builds come first in the list">Best first</span>`
      + [['all', 'Overall'], ...STARS].map(([k, label]) => `<button class="bbChip tag${B.sort === k ? ' on' : ''}" data-sort="${k}" title="${B.sort === k ? 'Back to the order by style and name' : k === 'gear' ? 'The cheapest builds first' : `The builds with the most ${label} stars first`}">${label}</button>`).join('') + '</div>';
    let list = pool;
    for (const t of B.tags) list = list.filter((b) => (b.tags || []).includes(t));
    if (B.style) list = list.filter((b) => b.style === B.style);
    if (B.starter) list = list.filter(isStarter);
    if (B.endgame) list = list.filter((b) => !isFull(b) && !b.campaign);
    if (B.camp) list = list.filter((b) => b.campaign);
    // (a search: the builds about it first, then those that only use it)
    const rank = (b) => (B.hits ? B.hits.get(b.slug).rank : 0);
    const star = (b) => (b.stars || {})[B.sort], all = (b) => (b.stars || {}).all;
    list = list.slice().sort((x, y) => rank(y) - rank(x) || (B.sort ? (star(y) ?? 0) - (star(x) ?? 0) || (all(y) ?? 0) - (all(x) ?? 0) : 0) || (x.style || '~').localeCompare(y.style || '~') || x.name.localeCompare(y.name));
    const cur = picked(), a = asc(), c = cls();
    const head = B.hits ? `${list.length} build${list.length === 1 ? '' : 's'} found` : a ? `${esc(a.name)} builds` : `${esc(c ? c.name : '')} builds, every ascendancy`;
    $('.bbCards', box).innerHTML = `<div class="bbListHead"><span>${head}</span>${cur ? '<button class="bbNone" data-none="1" title="Take the build off the tree">No build</button>' : ''}</div>`
      + (list.length ? list.map((b) => {
        const art = hoverArt(b.main);
        return `<div class="bbCard${b.slug === cur ? ' cur' : ''}" role="button" tabindex="0" data-slug="${esc(b.slug)}" title="${esc((!b.plain && b.guideName) || b.name)}${b.slug === cur ? ': click to close or open its details' : ''}">${art ? `<img class="bbArt" src="${art}" alt="" loading="lazy">` : ''}
          ${gemIcon(b.main, 40)}<span class="bbText"><span class="bbName">${esc(b.name)}</span>
          <span class="bbMeta">${kindTag(b)}${esc(b.style || '')}${B.hits || !a ? ' &middot; ' + esc(b.ascendancy) : ''} &middot; ${(b.stages || []).length} stage${(b.stages || []).length === 1 ? '' : 's'}${rank(b) === 1 ? ` &middot; uses ${esc(B.hits.get(b.slug).uses)}` : ''}${b.slug === cur ? ' &middot; <b>picked</b>' : ''}</span></span>${starsOf(b)}${costOf(b)}
          <span class="bbBlurb">${esc(b.blurb || (b.main ? `Built around ${b.main}.` : ''))}${b.blurb ? '' : ' <i>Imported.</i>'}</span></div>`;
      }).join('') : '<div class="bbEmpty">No build here yet. Try another ascendancy, style or search.</div>');
    // the card or button the keyboard stands on is drawn anew: it stays there (27 Dec 2026: after Enter, Tab began at the top of the page again)
    const again = on && [...box.querySelectorAll('.bbCard, .bbChip')].find((x) => JSON.stringify(x.dataset) === key);
    if (again) again.focus({ preventScroll: true });
    room();
    markChips();
  }
  // room for a card and a half, however many rows of buttons stand over the list (27 Dec 2026: the rows had grown since the box got its
  // least height, and in a window 614 to 768 high nothing of a card was left)
  function room() {
    const list = $('.bbCards', box);
    if (box.offsetHeight) box.style.minHeight = `${Math.round(list.getBoundingClientRect().top - box.getBoundingClientRect().top + Math.min(list.scrollHeight, 135))}px`;
  }
  const bySlug = (slug) => ctx.S.builds.find((x) => x.slug === slug) || null;
  function markChips(b = bySlug(picked())) {
    const has = (el) => !!b && (el.dataset.style ? el.dataset.style === b.style
      : el.dataset.starter ? isStarter(b)
      : el.dataset.endgame ? !isFull(b) && !b.campaign
      : el.dataset.camp ? !!b.campaign
      : el.dataset.tag ? (b.tags || []).includes(el.dataset.tag) : false);
    box.querySelectorAll('.bbChips .bbChip').forEach((el) => el.classList.toggle('has', has(el)));
  }
  const draw = () => { drawPortraits(); drawCards(); };

  box.addEventListener('click', (e) => {
    const c = e.target.closest('[data-cls]'), a = e.target.closest('[data-asc]'), s = e.target.closest('[data-style]'), st = e.target.closest('[data-starter]'), eg = e.target.closest('[data-endgame]'), cp = e.target.closest('[data-camp]'), tg = e.target.closest('[data-tag]'), so = e.target.closest('[data-sort]');
    const card = e.target.closest('[data-slug]'), none = e.target.closest('[data-none]');
    if (c) { B.q = ''; $('#bbSearch').value = ''; ctx.setClass(c.dataset.cls); drawCards(); }      // (the lit one changes nothing: the list of the search stayed under an empty box, 26 Dec 2026)
    else if (a) { B.q = ''; $('#bbSearch').value = ''; ctx.setAscendancy(a.dataset.asc); drawCards(); }
    else if (s) { B.style = s.dataset.style; drawCards(); }
    else if (st) { B.starter = !B.starter; drawCards(); }
    else if (eg) { B.endgame = !B.endgame; drawCards(); }
    else if (cp) { B.camp = !B.camp; drawCards(); }
    else if (tg) { if (B.tags.has(tg.dataset.tag)) B.tags.delete(tg.dataset.tag); else B.tags.add(tg.dataset.tag); drawCards(); }
    else if (so) { B.sort = B.sort === so.dataset.sort ? '' : so.dataset.sort; drawCards(); }
    else if (none) ctx.pickBuild('');
    else if (card) ctx.pickBuild(card.dataset.slug);
  });
  box.addEventListener('keydown', (e) => { const c = e.target.closest && e.target.closest('.bbCard'); if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); ctx.pickBuild(c.dataset.slug); } });
  const cards = $('.bbCards', box);
  cards.addEventListener('mouseover', (e) => { const c = e.target.closest('.bbCard'); if (c) markChips(bySlug(c.dataset.slug)); });
  cards.addEventListener('mouseleave', () => markChips());
  cards.addEventListener('focusin', (e) => { const c = e.target.closest('.bbCard'); if (c) markChips(bySlug(c.dataset.slug)); });
  cards.addEventListener('focusout', () => markChips());
  $('#bbSearch').addEventListener('input', (e) => { B.q = e.target.value.trim(); drawCards(); });
  loadGems();
  return { draw, drawCards };     // the page redraws it when the class, ascendancy or build changes
}

// The overlay's price check, all there is on overlay.html. An item copied in the game (Ctrl+C) and Ctrl+Shift+F11
// (app/server/overlay.js reads the clipboard at that key press and at no other time), or pasted into the box with the
// overlay unlocked. What to search for and what the answer means: item_price.js; the search itself: price_check.js.
'use strict';
(function () {
  const P = ItemPrice, $ = (s) => document.querySelector(s), box = $('#price');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let run = 0, last = '', before = '', list = null, timer = null;
  const PASTE = '<div class="prPaste ctl"><textarea id="prText" rows="2" spellcheck="false" placeholder="Paste an item here (Ctrl+V)"></textarea></div>';
  const stats = async () => { if (!list) list = fetch('data/trade_stats.json').then((r) => r.json()).catch((e) => { list = null; throw e; }); return list; };
  const picture = (it) => import('./item_art.js').then(async (m) => { await m.loadArt(); const h = m.thumb(96, it.name.replace(/^Foil /, ''), it.base); return h.includes('url(') ? h : ''; }).catch(() => '');
  const wait = (ms) => new Promise((r) => { timer = setTimeout(r, ms); });

  // (the league of the character last taken from the account in the main window; none: the program takes the current one)
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || '{}') || {}; } catch { return {}; } };
  const myLeague = () => { const l = read('poe2ggLast'), k = read('poe2ggKept')[l.name]; return String((k && k.league) || l.league || ''); };

  function show(html, open = true) {
    // (drawn anew, the paste box was left: the next item pasted went nowhere, and what was typed in it while a search ran was lost, 28 Dec 2026)
    const old = $('#prText'), here = !!old && document.activeElement === old, text = old ? old.value : '';
    box.innerHTML = `<section class="ovBox">${PASTE}<div class="ovTop"><h4>${open ? 'Price check' : 'Price an item'}</h4>${open ? `<button class="ctl" id="prClose" title="Close the price check">&#10005;</button>` : ''}</div>${html}</section>`;
    box.classList.toggle('on', open); $('#body').scrollTop = 0; window.overlayMore();
    if (open) $('#prClose').onclick = () => { close(); fetch('overlay?act=priceclosed', { method: 'POST', body: '' }).catch(() => {}); };
    const t = $('#prText'); t.value = text; if (here) t.focus({ preventScroll: true });
    t.oninput = () => { if (/^(Item Class|Rarity): /m.test(t.value)) { const raw = t.value; t.value = ''; price(raw); } };
  }
  function close() { run++; clearTimeout(timer); last = ''; K = null; empty(); }
  // nothing priced yet: how to, and the box to paste into
  function empty() { show('<div class="line">In the game, hover over an item and press <b>Ctrl+C</b>, then <b>Ctrl+Shift+F11</b>.</div><div class="line dim ctl">Or paste the item into the box above.</div>', false); }

  // ask the program; the trade site's pause is counted down here, then asked once more
  // (after: what stays under it meanwhile, the lines to tick)
  async function ask(url, body, head, mine, after = '') {
    for (;;) {
      const r = await fetch(url, body ? { method: 'POST', body } : { cache: 'no-store' }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
      if (mine !== run) return null;
      if (!r) return { ok: false, error: 'The program did not answer.' };
      const left0 = r.wait || (r.item && !r.item.divine && r.item.wait) || 0;
      if (!left0) return r;
      // (only the number changes: drawn anew each second, the overlay jumped to its top and what was being pasted was lost, 27 Dec 2026)
      const say = (left) => (left >= 60 ? `${Math.floor(left / 60)} min ${left % 60} s` : `${left} s`);
      show(`${head}<div class="warn">The trade site only allows so many searches. Trying again in <b id="prLeft">${say(Math.ceil(left0))}</b>.</div>${after}`);
      for (let left = Math.ceil(left0); left > 0; left--) {
        const n = $('#prLeft'); if (n) n.textContent = say(left);
        await wait(1000);
        if (mine !== run) return null;
      }
      show(`${head}<div class="dim">Looking...</div>${after}`);
    }
  }
  const lines = (title, a, cls) => (a && a.length ? `<div class="sec">${title}</div>${a.map((l) => `<div class="line ${cls}">${esc(l)}</div>`).join('')}` : '');
  const orbs = (x) => (x.amount == null ? 'No price' : `${esc(x.amount)} ${esc(x.currency)}`);
  function sold(r, what) {
    const l = (r.listings || []).slice(0, 5);
    return l.length ? `<div class="sec">Cheapest for sale ${what}</div>${l.map((x) => `<div class="ovCard"><b>${orbs(x)}</b> <span class="dim">${esc(x.name || x.base)}${x.mods && x.mods.length ? `: ${x.mods.filter((m) => m.k !== 'rune').map((m) => esc(m.t)).join(', ')}` : ''}</span></div>`).join('')}` : '';
  }

  const other = (r, league) => (league && r.league && r.league !== league ? `<div class="warn">These are the prices of ${esc(r.league)}: ${esc(league)} is not on the trade site's list.</div>` : '');

  let K = null;
  const fit = (r) => (r.n >= 100 ? 10 : r.n >= 30 ? 5 : r.n >= 10 || Number.isInteger(r.n) ? 1 : 0.1), tidy = (v) => Math.round(v * 1000) / 1000;
  const same = () => K.set.every((s, k) => s.on === K.p.rows[k].on && (!s.on || s.v === K.p.rows[k].v));
  const now = () => JSON.stringify(K.set.map((s) => [s.on, s.on && s.v])), changed = () => now() !== K.shown;      // (shown: the lines the price on screen is for; the same again is no second search)
  const fresh = (p) => p.rows.map((r) => ({ on: r.on, v: r.v }));
  function ticks() {
    if (!K || !K.p.rows.length) return '';
    return `<div class="sec">What it ${same() ? 'was' : 'is'} priced on</div>${K.p.rows.map((r, k) => { const s = K.set[k];
      return `<div class="prRow ${s.on ? '' : 'off'}"><label><input type="checkbox" data-row="${k}" ${s.on ? 'checked' : ''}><span>${esc(r.text)}</span></label>${r.way ? `<span class="prMin">${r.avg ? 'average ' : ''}at ${r.way} <button class="ctl" data-row="${k}" data-step="-1" title="Lower">&#8211;</button><input type="text" inputmode="decimal" data-row="${k}" data-num value="${s.v}"><button class="ctl" data-row="${k}" data-step="1" title="Higher">+</button></span>` : ''}</div>`; }).join('')}<button class="ctl ${changed() ? 'hot' : ''}" id="prAgain">Search again</button>`
      + `<div class="prOwn ctl"><span class="dim">Tick a line or change its number first.</span><button id="prOwn">Back to the app's own pick</button></div><div class="dim prLocked">To change these lines, unlock the overlay: Ctrl+Shift+F10.</div>`;
  }
  function hot() { const b = $('#prAgain'); if (b) b.classList.toggle('hot', changed()); }
  box.addEventListener('change', (e) => {
    const k = e.target.dataset.row; if (!K || k === undefined) return;
    if (e.target.type === 'checkbox') { K.set[k].on = e.target.checked; e.target.closest('.prRow').classList.toggle('off', !e.target.checked); } else e.target.value = K.set[k].v;
    hot();
  });
  // (while it is typed: what is no number yet is left alone, and put right when the box is left)
  box.addEventListener('input', (e) => { const k = e.target.dataset.row; if (!K || k === undefined || e.target.type === 'checkbox') return; const t = e.target.value.trim().replace(',', '.'), v = /^-?\d+(\.\d*)?$/.test(t) ? +t : NaN; if (Number.isFinite(v) && Math.abs(v) < 1e6) { K.set[k].v = tidy(v); hot(); } });
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-num]')) { e.preventDefault(); mineOwn(); } });
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!K || !b) return;
    if (b.dataset.step) { const k = b.dataset.row, s = K.set[k]; s.v = tidy(s.v + b.dataset.step * fit(K.p.rows[k])); box.querySelector(`[data-num][data-row="${k}"]`).value = s.v; hot(); }
    else if (b.id === 'prAgain') mineOwn();
    else if (b.id === 'prOwn') { run++; clearTimeout(timer); K.set = fresh(K.p); K.shown = now(); K.own(); }
  });
  async function mineOwn() {
    const k = K; if (!changed()) return;
    if (same() && k.own) { k.shown = now(); run++; clearTimeout(timer); k.own(); return; }      // (the app's own pick is known: no search)
    const c = P.compare(k.p.rows, k.set);
    if (!c.ticked && !k.p.unique) { k.draw('<div class="prSay look">Tick at least one line</div>', '', ''); return; }
    const mine = ++run; clearTimeout(timer); k.shown = now(); k.draw('<div class="dim">Looking...</div>', '', '');
    const r = await ask('price-item', JSON.stringify({ league: k.league, query: k.p.ask(k.set) }), k.head, mine, ticks()); if (!r) return;
    if (!r.ok) { k.shown = ''; k.draw(`<div class="prSay look">No price</div><div class="warn">${esc(r.error || 'The trade site did not answer.')}</div>`, '', ''); return; }
    const v = P.picked(r, c, k.said);
    k.draw(`<div class="prSay ${v.level}">${esc(v.head)}</div><div class="line">${esc(v.text)}</div>${other(r, k.league)}${tooMany(r, 'so only')}`, sold(r, 'with these lines'), foot('', r));
  }
  const tooMany = (r, how) => (r.of ? `<div class="warn">The trade site takes only so much in one search right now, ${how === 'so only' ? `so only the first ${r.lines === 1 ? 'line was' : `${r.lines} lines were`} looked for, of ${r.of}. Untick what matters least.` : `so "as good" means its best ${r.lines === 1 ? 'line' : `${r.lines} lines`} of ${r.of}. It may be worth more.`}</div>` : '');
  const foot = (note, r) => `<div class="dim">${note ? `${esc(note)} ` : ''}Asking prices${r.league ? ` in ${esc(r.league)}` : ''}, not sales.</div>`;

  async function price(raw) {
    const mine = ++run, again = raw === before; clearTimeout(timer); last = before = raw; K = null;
    let p; try { const j = await stats(); p = P.plan(raw, j.stats, j.uniques); } catch { p = { kind: 'no', why: 'The list of modifiers could not be read.' }; }
    const art = p.item ? await picture(p.item) : '';
    if (mine !== run) return;
    const head = p.title ? `<div class="prHead">${art}<div class="prName ${esc(p.item.rarity.toLowerCase())}">${esc(p.title)}</div></div>${again ? '<div class="dim">The same item as last time. Not the one you meant? The game did not copy it: hover over it and press Ctrl+C again.</div>' : ''}` : '';
    const league = myLeague(), ticked = p.rows && p.rows.length, spare = ticked ? (p.left || []).filter((t) => !p.rows.some((r) => r.text === t)) : p.left;
    if (ticked) K = { p, league, head, shown: JSON.stringify(p.rows.map((r) => [r.on, r.on && r.v])), set: fresh(p), said: p.vendor ? 'Sell it to a vendor' : '', draw: (top, list, end) => show(`${head}${top}${ticks()}${lines('Worth nothing to buyers', spare, 'dim')}${lines('Rolls not compared', p.skip, 'dim')}${list}${end}`) };
    if (p.kind === 'no') {
      const top = `<div class="prSay ${p.vendor ? 'vendor' : 'look'}">${p.vendor ? 'Sell it to a vendor' : 'No price'}</div><div class="line">${esc(p.why)}</div>`;
      if (K) { K.own = () => K.draw(top, '', ''); K.own(); } else show(`${head}${top}${lines('Worth nothing to buyers', p.left, 'dim')}`);
      return;
    }
    show(`${head}<div class="dim">Looking...</div>`);
    if (p.kind === 'name') {
      const q = new URLSearchParams({ name: p.name, league }); if (p.plain) q.set('plain', '1'); if (p.base) q.set('base', p.base);
      const r = await ask('price-live?' + q, null, head, mine); if (!r) return;
      const it = r.item || {}, d = it.typical || it.divine;
      if (!r.ok || !d) { show(`${head}<div class="prSay look">No price found</div><div class="line">${esc(r.error || (it.total ? `${it.total} for sale, but what they ask cannot be counted in Exalted Orbs right now.` : 'Nobody is selling one now.'))}</div>${other(r, league)}`); return; }
      const each = it.total == null;
      show(`${head}<div class="prSay ${r.rates && r.rates.exalted && d * r.rates.exalted <= 1.2 ? 'vendor' : 'list'}">${esc(P.money(d, r.rates))}${each ? ' each' : ''}</div><div class="line">${each ? 'What it trades for on the Currency Exchange.'
        : `${it.total >= 10000 ? 'Over 10,000' : it.total} for sale${it.instant === false ? ' (none can be bought at once)' : ''}, the cheapest at ${esc(P.money(it.divine, r.rates))}.`}</div>${other(r, league)}${lines('Rolls not compared', p.skip, 'dim')}${p.note ? `<div class="dim">${esc(p.note)}</div>` : ''}`);
      return;
    }
    const first = await ask('price-item', JSON.stringify({ league, query: p.searches[0] }), head, mine); if (!first) return;
    const put = (top, list, end) => { if (!K) { show(`${head}${top}${list}${end}`); return; } K.own = () => K.draw(top, list, end); K.own(); };
    const bad = (r) => put(`<div class="prSay look">No price</div><div class="warn">${esc(r.error || 'The trade site did not answer.')}</div>`, '', '');
    if (!first.ok || !first.listings) { bad(first); return; }      // (an answer without its list says nothing, 2 Jan 2027)
    let second = null, then = P.next(p, first), failed = '';
    while (then) {
      const r = await ask('price-item', JSON.stringify({ league, query: then.query }), head, mine); if (!r) return;
      // (not looked for is not the same as nothing for sale)
      if (!r.ok || !r.listings) { if (!first.listings.length) { bad(r); return; } failed = r.error || 'The trade site did not answer.'; second = null; break; }
      const more = then.best ? P.next(p, first, r) : null; second = r; if (!more) break; then = more;
    }
    const v = p.unique ? P.rolls(first, second, then && then.best) : P.verdict(first, second);
    if (K) K.said = v.head;
    put(`<div class="prSay ${v.level}">${esc(v.head)}</div><div class="line">${esc(v.text)}</div>${other(first, league)}${failed ? `<div class="warn">Only the first of two searches was answered. ${esc(failed)}</div>` : ''}${p.lack ? `<div class="warn">${esc(p.lack)}</div>` : ''}${tooMany(first, 'as good')}`,
      sold(first.listings.length ? first : second || first, first.listings.length ? 'that are as good' : p.unique ? 'of these' : 'with its best lines'), foot(p.note, first));
  }
  // the program's key: the clipboard's text. The same item again closes it. -> 'open' or 'closed' (the overlay is hidden again if this key showed it)
  window.overlayPrice = (raw) => {
    if (box.classList.contains('on') && raw === last) { close(); return 'closed'; }
    price(String(raw || '')); last = raw; return 'open';
  };
  empty();
})();

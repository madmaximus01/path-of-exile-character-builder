// The overlay's price check: its box at the top of overlay.html. An item copied in the game (Ctrl+C) and Ctrl+Shift+F11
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

  function show(html) {
    // (drawn anew, the paste box was left: the next item pasted went nowhere, and what was typed in it while a search ran was lost, 28 Dec 2026)
    const old = $('#prText'), here = !!old && document.activeElement === old, text = old ? old.value : '';
    box.innerHTML = `<section class="ovBox">${PASTE}<div class="ovTop"><h4>Price check</h4><button class="ctl" id="prClose" title="Close the price check">&#10005;</button></div>${html}</section>`;
    box.classList.add('on'); $('#body').scrollTop = 0;
    $('#prClose').onclick = () => { close(); fetch('overlay?act=priceclosed', { method: 'POST', body: '' }).catch(() => {}); };
    const t = $('#prText'); t.value = text; if (here) t.focus({ preventScroll: true });
    t.oninput = () => { if (/^(Item Class|Rarity): /m.test(t.value)) { const raw = t.value; t.value = ''; price(raw); } };
  }
  function close() { run++; clearTimeout(timer); last = ''; box.classList.remove('on'); box.innerHTML = ''; }

  // ask the program; the trade site's pause is counted down here, then asked once more
  async function ask(url, body, head, mine) {
    for (;;) {
      const r = await fetch(url, body ? { method: 'POST', body } : { cache: 'no-store' }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
      if (mine !== run) return null;
      if (!r) return { ok: false, error: 'The program did not answer.' };
      const left0 = r.wait || (r.item && !r.item.divine && r.item.wait) || 0;
      if (!left0) return r;
      // (only the number changes: drawn anew each second, the overlay jumped to its top and what was being pasted was lost, 27 Dec 2026)
      const say = (left) => (left >= 60 ? `${Math.floor(left / 60)} min ${left % 60} s` : `${left} s`);
      show(`${head}<div class="warn">The trade site only allows so many searches. Trying again in <b id="prLeft">${say(Math.ceil(left0))}</b>.</div>`);
      for (let left = Math.ceil(left0); left > 0; left--) {
        const n = $('#prLeft'); if (n) n.textContent = say(left);
        await wait(1000);
        if (mine !== run) return null;
      }
      show(`${head}<div class="dim">Looking...</div>`);
    }
  }
  const lines = (title, a, cls) => (a && a.length ? `<div class="sec">${title}</div>${a.map((l) => `<div class="line ${cls}">${esc(l)}</div>`).join('')}` : '');
  const orbs = (x) => (x.amount == null ? 'No price' : `${esc(x.amount)} ${esc(x.currency)}`);
  function sold(r, what) {
    const l = (r.listings || []).slice(0, 5);
    return l.length ? `<div class="sec">Cheapest for sale ${what}</div>${l.map((x) => `<div class="ovCard"><b>${orbs(x)}</b> <span class="dim">${esc(x.name || x.base)}${x.mods && x.mods.length ? `: ${x.mods.filter((m) => m.k !== 'rune').map((m) => esc(m.t)).join(', ')}` : ''}</span></div>`).join('')}` : '';
  }

  const other = (r, league) => (league && r.league && r.league !== league ? `<div class="warn">These are the prices of ${esc(r.league)}: ${esc(league)} is not on the trade site's list.</div>` : '');

  async function price(raw) {
    const mine = ++run, again = raw === before; clearTimeout(timer); last = before = raw;
    let p; try { const j = await stats(); p = P.plan(raw, j.stats, j.uniques); } catch { p = { kind: 'no', why: 'The list of modifiers could not be read.' }; }
    const art = p.item ? await picture(p.item) : '';
    if (mine !== run) return;
    const head = p.title ? `<div class="prHead">${art}<div class="prName ${esc(p.item.rarity.toLowerCase())}">${esc(p.title)}</div></div>${again ? '<div class="dim">The same item as last time. Not the one you meant? The game did not copy it: hover over it and press Ctrl+C again.</div>' : ''}` : '';
    if (p.kind === 'no') { show(`${head}<div class="prSay ${p.vendor ? 'vendor' : 'look'}">${p.vendor ? 'Sell it to a vendor' : 'No price'}</div><div class="line">${esc(p.why)}</div>${lines('Worth nothing to buyers', p.left, 'dim')}`); return; }
    show(`${head}<div class="dim">Looking...</div>`);
    const league = (window.overlayLeague && window.overlayLeague()) || '';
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
    const bad = (r) => show(`${head}<div class="prSay look">No price</div><div class="warn">${esc(r.error || 'The trade site did not answer.')}</div>`);
    if (!first.ok) { bad(first); return; }
    let second = null, then = P.next(p, first), failed = '';
    while (then) {
      const r = await ask('price-item', JSON.stringify({ league, query: then.query }), head, mine); if (!r) return;
      // (not looked for is not the same as nothing for sale)
      if (!r.ok) { if (!first.listings.length) { bad(r); return; } failed = r.error || 'The trade site did not answer.'; second = null; break; }
      const more = then.best ? P.next(p, first, r) : null; second = r; if (!more) break; then = more;
    }
    const v = p.unique ? P.rolls(first, second, then && then.best) : P.verdict(first, second);
    show(`${head}<div class="prSay ${v.level}">${esc(v.head)}</div><div class="line">${esc(v.text)}</div>${other(first, league)}${failed ? `<div class="warn">Only the first of two searches was answered. ${esc(failed)}</div>` : ''}${p.lack ? `<div class="warn">${esc(p.lack)}</div>` : ''}${first.of ? `<div class="warn">The trade site takes only so much in one search right now, so "as good" means its best ${first.lines === 1 ? 'line' : `${first.lines} lines`} of ${first.of}. It may be worth more.</div>` : ''}`
      + lines('What it was priced on', p.good, '') + lines('Worth nothing to buyers', p.left, 'dim')
      + lines('Rolls not compared', p.skip, 'dim') + sold(first.listings.length ? first : second || first, first.listings.length ? 'that are as good' : p.unique ? 'of these' : 'with its best lines') + `<div class="dim">${p.note ? `${esc(p.note)} ` : ''}Asking prices, not sales.</div>`);
  }
  // the program's key: the clipboard's text. The same item again closes it. -> 'open' or 'closed' (the overlay is hidden again if this key showed it)
  window.overlayPrice = (raw) => {
    if (box.classList.contains('on') && raw === last) { close(); return 'closed'; }
    price(String(raw || '')); last = raw; return 'open';
  };
  $('#priceBtn').onclick = () => { const small = document.body.classList.contains('small'); if (small) fetch('overlay?act=big', { method: 'POST', body: '' }).catch(() => {}); if (box.classList.contains('on')) { if (!small) $('#prClose').click(); } else { show('<div class="dim">In the game: hover over an item, press Ctrl+C, then Ctrl+Shift+F11. Or paste it here.</div>'); $('#prText').focus(); } };
})();

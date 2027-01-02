'use strict';
(function () {
  const $ = (s) => document.querySelector(s);
  const T = OverlayTrack;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* fine */ } return null; };
  const getJson = (u, o) => fetch(u, { cache: 'no-store', ...(o || {}) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const logTime = (d = new Date()) => `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')} ${d.toTimeString().slice(0, 8)}`;
  const S = {
    list: [], builds: new Map(), gems: new Map(), art: null, sheetW: 0, nodes: new Map(), className: (c) => c,
    game: null, acct: null, me: null, ch: null, chErr: '', chAt: 0, auto: null, sig: '', acctAt: 0, login: null,
    build: null, slug: null, pin: null, char: store('poe2overlayChar') || '', key: '',
  };
  const signedIn = () => !!(S.acct && S.acct.authed);
  // (how long ago; with the PC's clock put back an hour, nothing was asked again for an hour: 28 Dec 2026)
  const since = (t) => Math.abs(Date.now() - t);

  function icon(name, size) {
    const g = S.gems.get(T.norm(name)), at = g && g.icon && S.art && S.art.at[g.icon];
    if (!at) return `<i class="gi none" style="width:${size}px;height:${size}px"></i>`;
    const k = size / S.art.icon;
    return `<i class="gi" style="width:${size}px;height:${size}px;background-size:${S.sheetW * k}px auto;background-position:${-at[0] * k}px ${-at[1] * k}px"></i>`;
  }
  // one part of the overlay in its own box, as in the Build check: kind '', ok, warn or bad (28 Dec 2026)
  const box = (title, body, kind = '', say = '') => `<section class="ovBox${kind ? ` ov-${kind}` : ''}"><div class="ovTop"><h4>${title}</h4>${say ? `<span class="ovSay">${say}</span>` : ''}</div>${body}</section>`;
  const bar = (part) => `<div class="ovBar"><span style="width:${Math.max(0, Math.min(100, Math.round(part * 100)))}%"></span></div>`;
  const skill = (cls, head, sups) => `<div class="ovCard ${cls}">${head}${sups}</div>`;
  const mark = (yes) => (yes ? '<b class="ok">&#10003;</b>' : '<b class="no">&#10007;</b>');

  // damaged parts of a build or a character are left out: one of them stopped the drawing, and the build before stayed on screen under
  // this one's name (28 Dec 2026)
  const list = (a) => (Array.isArray(a) ? a.filter((x) => x != null) : []), things = (a) => list(a).filter((x) => typeof x === 'object');
  const step = (s) => ({ ...s, alloc: s.alloc && list(s.alloc).filter(Array.isArray), gems: things(s.gems).filter((g) => g.skill).map((g) => ({ ...g, supports: list(g.supports) })), gear: things(s.gear), granted: list(s.granted), ascendancyOrder: list(s.ascendancyOrder) });
  const person = (c) => ({ ...c, class: S.className(c.class), hashes: list(c.hashes), sets: c.sets && typeof c.sets === 'object' ? c.sets : {}, skills: things(c.skills).map((s) => ({ ...s, supports: list(s.supports) })), gear: things(c.gear) });
  async function getBuild(slug) {
    if (!S.builds.has(slug)) { const b = await getJson(`builds/${slug}.json`); if (!b) return null; b.stages = things(b.stages).map(step); S.builds.set(slug, b); }      // one that failed is asked for again
    return S.builds.get(slug);
  }

  const sigOf = (st) => (st && st.ok ? `${!!st.authed}|${st.since ?? st.expires ?? ''}` : '');
  async function askAccount(fresh) {
    S.acctAt = Date.now();
    const st = await getJson('poe-account/status?check=1');
    S.sig = sigOf(st);
    if (!st || !st.ok || !st.authed) { S.acct = { authed: false }; return; }
    const r = await getJson('poe-account/characters?kept=1' + (fresh ? '&fresh=1' : ''));
    if (r && r.authed === false) { S.acct = { authed: false }; S.sig = sigOf(await getJson('poe-account/status')); return; }
    // (no answer: the last list stays. An empty one took the build, the step and its gems off the screen for as long as GGG's site
    // was down, 26 Dec 2026)
    const old = S.acct && S.acct.authed ? S.acct : null;
    S.acct = r && r.ok ? { authed: true, characters: r.characters.map((c) => ({ ...c, class: S.className(c.class) })), at: logTime() }
      : { authed: true, characters: old && !(r && r.none) ? old.characters : [], error: (r && r.error) || 'no answer', at: old && old.characters.length ? old.at : logTime() };
  }
  // every 3 seconds: the sign-in kept by the program (on this PC: no call to GGG). A new sign-in (in the Character panel or
  // the overlay's own button) or a sign-out is picked up at once; an account that did not answer is asked again with Try again.
  async function watchAccount() {
    const st = await getJson('poe-account/status');
    const l = st && st.login;
    S.login = l && (l.state === 'waiting' || (l.state === 'error' && l.error)) ? { state: l.state, left: l.left, error: l.error } : null;
    const other = st && sigOf(st) !== S.sig;
    if (other) {
      await askAccount();
      S.chAt = 0;
      S.me = null; S.anew = true;
      await tick();
    }
    draw(false);
  }
  async function signIn() {
    const r = await getJson('poe-account/login', { method: 'POST', body: '' });
    if (r && !r.ok) S.login = { state: 'error', error: r.error };
    await watchAccount();
  }
  async function askCharacter(fresh) {
    if (!S.me || S.asking === S.me.name) return;                       // (one question at a time: the button pressed 20 times asked GGG 20 times)
    const name = S.asking = S.me.name;
    S.chAt = Date.now();
    const r = await getJson(`poe-account/character?name=${encodeURIComponent(name)}${fresh ? '&fresh=1' : ''}`);
    if (S.asking === name) S.asking = null;
    if (!S.me || S.me.name !== name || !signedIn()) return;
    if (r && r.ok) { S.ch = person(r.character || {}); S.chErr = ''; S.chGot = Date.now(); S.chLvl = S.me.level; offer(false); await choose(); }
    else {
      // (not one answer yet: the build picked by hand or on the main page until there is one. It was an empty overlay, 26 Dec 2026)
      S.chErr = (r && r.error) || 'The account did not answer.';
      if (!S.ch) await choose();
    }
    draw(true);
  }

  async function refresh() { offer(false); if (S.asking) return; if (since(S.acctAt) > 10000) { await askAccount(true); await tick(); } await askCharacter(true); }
  function offer(on) {
    const e = $('#offer'); if (!e) return;
    const min = Math.floor(since(S.chGot || S.chAt) / 60000), up = S.me && S.chLvl && S.me.level > S.chLvl ? ` You were level ${S.chLvl} then.` : '';
    if (on) $('#offerSay').textContent = S.chGot ? `Your character was read ${min < 60 ? `${min} minute${min === 1 ? '' : 's'}` : `${Math.floor(min / 60)} hour${min < 120 ? '' : 's'}`} ago.${up}` : 'Your character has not been read yet.';
    e.hidden = !on;
  }
  function touched(e) {
    const idle = since(S.touch || 0) > 60000; S.touch = Date.now();
    if (!idle || !signedIn() || !S.me || S.asking || since(S.chGot || S.chAt) < 60000 || (e && e.target && e.target.closest && e.target.closest('#offer, #refresh, #retry, #signIn, #price, #priceBtn, #hideBtn'))) return;
    offer(true);
  }

  // ---- the build: picked by hand here for this character, else the closest to its tree, else the main page's pick
  const handKey = () => 'poe2overlayBuildFor:' + (S.me ? S.me.name : '');
  // a build picked earlier, forgotten once it is no longer in the list (24 Dec 2026: with a retired one the overlay stayed
  // empty under "Picked by hand")
  function kept(key) {
    const slug = store(key);
    if (!slug || !S.list.length || S.list.some((e) => e.slug === slug)) return slug || null;
    if (key !== 'poe2pickedBuild') store(key, null);           // (that one is the main page's)
    return null;
  }
  // the build shown: the last one asked for (24 Dec 2026: with two picked quickly, the slower one's steps came out under the other's
  // name, and a drawing in between kept the old one on screen)
  async function follow(slug) {
    S.want = slug || null;
    const b = slug ? await getBuild(slug) : null;
    if (S.want !== (slug || null)) return false;
    const same = S.build && b && S.slug === slug && b.stages.length === S.build.stages.length;
    S.slug = slug || null; S.build = b; if (!same) S.pin = null;
    return true;
  }
  async function choose() {
    const turn = S.turn = (S.turn || 0) + 1;
    let slug = signedIn() && S.me ? kept(handKey()) : null;
    S.auto = null;
    if (!slug && S.ch) {
      const cls = S.ch.class;
      await Promise.all(S.list.filter((e) => e.ascendancy === cls || e.class === cls).map((e) => getBuild(e.slug)));
      if (turn !== S.turn || !S.ch) return;                    // (another character or sign-in since)
      const { rows, size } = T.rank(S.ch, S.list, S.builds, S.nodes);
      if (rows.length && (size < 5 || rows[0].cov >= 0.35)) { S.auto = { ...rows[0], size, others: rows.slice(1, 4) }; slug = rows[0].slug; }
      else S.auto = { none: true, size, others: rows.slice(0, 3), cls };
    }
    if (!slug && (!signedIn() || ((S.acct.error || S.chErr) && !S.ch))) slug = kept('poe2overlayBuild') || kept('poe2pickedBuild') || '';
    if (S.again || (slug || null) !== S.slug) { S.again = false; await follow(slug); }
  }

  function drawWho() {
    const g = S.game;
    if (!g) return '<section class="ovBox ov-warn"><div class="warn">The overlay reads the game through the program: open it from the Character Builder program.</div></section>';
    // with no game log the account still says who is played: the name and the sign-in stay (they were hidden before)
    let h = g.file ? '' : '<div class="warn">Path of Exile 2\'s log was not found (logs/Client.txt in the game\'s folder), so the zone and level ups are not read.</div>';
    if (S.me) h += `<div class="dim">${esc(S.me.cls)}</div>`;
    // (it said "Waiting for your account's character list..." for good, with no build, 26 Dec 2026)
    else if (signedIn() && S.acct.characters.length) h += '<div class="dim">Your account does not say which character you are playing: it shows after its next level up.</div>';
    else if (signedIn()) h += '<div class="dim">Waiting for your account\'s character list...</div>';
    else if (g.file) h += '<div class="dim">No level up in the log yet: the level shows after the next one.</div>';
    if (g.zone) h += `<div class="dim">${esc(g.zone)}${g.areaLevel ? ` (area level ${g.areaLevel})` : ''}</div>`;
    if (S.acct && !S.acct.authed) {
      h += '<div class="warn">Sign in to your Path of Exile account and the overlay finds your character, your build and what you are missing by itself.</div>';
      if (S.login && S.login.state === 'waiting') h += `<div class="dim">Sign in on pathofexile.com in your browser and allow it (${S.login.left} s left).</div>`;
      else h += '<div class="row ctl"><button id="signIn" title="Opens pathofexile.com in your browser: sign in there and allow it (your password goes to GGG only). The same sign-in as the Character panel\'s Link account.">Sign in to Path of Exile</button></div>';
      if (S.login && S.login.state === 'error') h += `<div class="warn">Sign-in: ${esc(S.login.error)}</div>`;
      const names = Object.keys(g.chars || {});
      if (names.length > 1) h += `<div class="row ctl"><select id="charPick" title="The character to follow"><option value="">Last levelled</option>${
        names.map((n) => `<option ${n === S.char ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div>`;
    }
    if (S.acct && S.acct.error) h += `<div class="warn">Your account: ${esc(S.acct.error)}</div><div class="row ctl"><button id="retry" title="Ask your account again now">Try again</button></div>`;
    if (S.chErr) h += `<div class="warn">Your character: ${esc(S.chErr)}</div>`;
    return box(S.me ? `<span class="who">${esc(S.me.name)}</span>` : 'Your character', h, h.includes('class="warn"') ? 'warn' : '', S.me ? `Level ${S.me.level}` : '');
  }

  function drawPick() {
    const opts = S.list.map((e) => `<option value="${esc(e.slug)}" ${e.slug === S.slug ? 'selected' : ''}>${esc(e.name)} (${esc(e.ascendancy || e.class)})</option>`).join('');
    const hand = signedIn() && S.me && store(handKey());
    const pc = (x) => Math.round(x * 100) + '%';
    let h = `<div class="row ctl"><select id="build" title="The build to follow"><option value="" ${hand ? '' : 'selected'}>${signedIn() ? 'Pick for me (closest to my tree)' : 'Pick a build'}</option>${opts}</select>`
      + (signedIn() ? '<button id="refresh" title="Ask the account again for your passives, gems and gear">&#10227;</button>' : '') + '</div>';
    if (hand) h += '<div class="dim">Picked by hand for this character.</div>';
    else if (S.auto && !S.auto.none) h += `<div class="dim">Picked for you: your tree ${esc(T.sureness(S.auto.cov, S.auto.size))}${S.auto.size >= 5 ? ` (${S.auto.shared} of your ${S.auto.size} passives, ${pc(S.auto.cov)})` : ', so by your skills'}.${
      S.auto.others.length ? ` Next closest: ${S.auto.others.map((r) => `${esc(r.name)} ${pc(r.cov)}`).join(', ')}.` : ''}</div>`;
    else if (S.auto && S.auto.none) h += `<div class="warn">${S.auto.others.length ? `Your tree is not close to any of our ${esc(S.auto.cls)} guides (nearest: ${S.auto.others.map((r) => `${esc(r.name)} ${pc(r.cov)}`).join(', ')}): pick one to follow.` : `There is no guide build for ${esc(S.auto.cls)} here yet.`}</div>`;
    else if (signedIn() && S.me && !S.ch && !S.chErr) h += '<div class="dim">Reading your character from your account...</div>';
    if (!S.build && !signedIn()) h += '<div class="dim">Pick a build here or on the main page.</div>';
    const near = !hand && S.auto && !S.auto.none && S.auto.size >= 5 ? S.auto.cov : null;
    if (near !== null) h = bar(near) + h;
    return box('Your build', h, near === null ? (h.includes('class="warn"') ? 'warn' : '') : near >= 0.55 ? 'ok' : near >= 0.35 ? 'warn' : 'bad', near === null ? '' : pc(near));
  }

  function drawMissing(st) {
    const m = T.missing(S.ch, st, S.nodes), lv = (n) => OverlayStage.gemLevel(st.title, n);       // never above what this stage's levels can use
    const p = m.passives;
    let h = p.want ? bar(p.have / p.want) : '', out = '';
    h += `<div class="line">${mark(!p.lack)} Passives: ${p.have} of the stage's ${p.want}${p.lack ? `, <b>${p.lack} to go</b>` : ''}.</div>`;
    if (p.next.length) h += `<div class="line sub">Next notables: ${p.next.slice(0, 6).map(esc).join(', ')}${p.next.length > 6 ? ` and ${p.next.length - 6} more` : ''}.</div>`;
    if (p.given.length) h += `<div class="line sub dim">From the amulet's anointment or a jewel, no points: ${p.given.slice(0, 6).map(esc).join(', ')}${p.given.length > 6 ? ` and ${p.given.length - 6} more` : ''}.</div>`;
    if (p.sets.want) h += `<div class="line">${mark(!p.sets.lack)} Weapon set passives: ${p.sets.have} of ${p.sets.want}${p.sets.lack ? `, <b>${p.sets.lack} to go</b>` : ''}.</div>`;
    if (p.sets.next.length) h += `<div class="line sub">Next: ${p.sets.next.slice(0, 6).map(esc).join(', ')}${p.sets.next.length > 6 ? ` and ${p.sets.next.length - 6} more` : ''}.</div>`;
    if (p.extra) h += `<div class="line sub dim">${p.extra} of your passives are not in this stage's tree.</div>`;
    if (m.ascendancy.lack.length || m.ascendancy.have) h += `<div class="line">${mark(!m.ascendancy.lack.length)} Ascendancy${m.ascendancy.lack.length ? `: next <b>${esc(m.ascendancy.lack[0])}</b>${m.ascendancy.lack.length > 1 ? `, then ${m.ascendancy.lack.slice(1).map(esc).join(', ')}` : ''}` : ': all of this stage\'s'}.</div>`;
    const short = !!(p.lack || p.sets.lack || m.ascendancy.lack.length);
    out += box('Passives for this stage', h, short ? 'warn' : 'ok', p.lack ? `${p.lack} to go` : short ? '' : 'All done');
    const full = m.gems.filter((g) => g.have && g.supports.every((s) => s.have)).length;
    h = m.gems.map((g) => skill(!g.have ? 'lack' : g.supports.every((s) => s.have) ? 'have' : 'part', `<div class="sk">${icon(g.skill, 28)}<span class="n">${esc(g.skill)}</span>${mark(g.have)}${
      g.have && g.level ? `<span class="dim">yours level ${g.level}${g.want ? `, guide ${lv(g.want)}` : ''}</span>` : g.want ? `<span class="dim">guide level ${lv(g.want)}</span>` : ''}</div>`,
      g.supports.map((s) => `<div class="sup ${s.have ? '' : 'lack'}">${icon(s.name, 18)}${esc(s.name)} ${mark(s.have)}</div>`).join(''))).join('') || '<div class="dim">No skills listed for this stage.</div>';
    out += box('Skills and supports', h, !m.gems.length ? '' : full === m.gems.length ? 'ok' : 'warn', m.gems.length ? `${full} of ${m.gems.length} complete` : '');
    if (m.uniques.length || m.empty.length) {
      h = m.uniques.map((u) => `<div class="line">${mark(u.have)} <span class="uq">${esc(u.name)}</span></div>`).join('');
      if (m.empty.length) h += `<div class="line">${mark(false)} Nothing in: ${m.empty.map(esc).join(', ')}.</div>`;
      const no = m.uniques.filter((u) => !u.have).length + m.empty.length;
      out += box('Gear', h, no ? 'warn' : 'ok', no ? `${no} missing` : 'All there');
    }
    return out;
  }

  // the stage for the level (the guide's own levels first, overlay_stage.js); between stages for the same level, the one the
  // character's tree fits best, the build picked by us or by hand
  function stageNow() {
    const level = S.me ? S.me.level : (S.game || {}).level || 0;
    const known = S.ch && S.me && S.ch.name === S.me.name && T.passivesOf(S.ch, S.nodes).main.size >= 5;
    const auto = OverlayStage.pick(S.build.stages, level, known ? T.fit(S.ch, S.build, S.nodes) : null);
    return { auto, level, i: S.pin != null ? S.pin : auto.i };
  }
  function drawBuild() {
    const b = S.build, g = S.game || {};
    let h = drawPick();
    if (!b) return h;
    if (!b.stages.length) return `${h}<section class="ovBox"><div class="dim">This build has no steps.</div></section>`;
    const { auto, level, i } = stageNow(), st = b.stages[i];
    h += `<section class="ovBox"><div class="ovStage"><button class="ctl" id="prev" title="The stage before">&#9664;</button><span class="stage" title="${esc(StepLevels.shown(st))}">${esc(OverlayStage.label(StepLevels.shown(st)))}</span><button class="ctl" id="next" title="The stage after">&#9654;</button></div>`;      // (its box is closed below)
    if (S.pin != null) h += '<div class="row ctl"><span class="dim">Picked by hand.</span><button id="auto" title="Follow the character\'s level again">Follow my level</button></div>';
    else if (!level) h += '<div class="dim">No level yet: showing the first stage.</div>';
    else if (auto.before && OverlayStage.start(st.title, true) !== null) h += `<div class="warn">This guide starts at level ${OverlayStage.start(st.title, true)}.</div>`;
    if (S.pin == null && auto.next) h += `<div class="dim">Next: ${esc(OverlayStage.label(StepLevels.shown(b.stages[auto.next.i])))} at level ${auto.next.level}.</div>`;
    const cls = S.me ? S.me.cls : g.cls;
    if (cls && b.ascendancy && cls !== b.ascendancy && cls !== b.class) h += `<div class="warn">This build is for a ${esc(b.ascendancy)}; ${esc(S.me ? S.me.name : g.char)} is a ${esc(cls)}.</div>`;
    h += '</section>';
    if (S.ch && S.me && S.ch.name === S.me.name) h += drawMissing(st);
    else h += box('Skills and supports', (st.gems || []).map((x) => skill('', `<div class="sk">${icon(x.skill, 28)}<span class="n">${esc(x.skill)}</span>${x.level ? `<span class="dim">level ${OverlayStage.gemLevel(st.title, x.level)}</span>` : ''}</div>`,
      (x.supports || []).filter(Boolean).map((s) => `<div class="sup">${icon(s, 18)}${esc(s)}</div>`).join(''))).join('') || '<div class="dim">No skills listed for this stage.</div>');
    const note = String(st.note || '').trim();
    if (note) h += `<details class="ovBox" id="noteBox" ${store('poe2overlayNotes') === '1' ? 'open' : ''}><summary>Notes on this stage</summary><div class="note">${esc(note)}</div></details>`;
    return h;
  }

  function draw(force) {
    const g = S.game || {};
    const key = JSON.stringify([S.slug, S.pin, S.me, S.char, !!S.game, !!g.file, Object.keys(g.chars || {}).join(), S.chAt, !!S.ch, S.chErr, g.zone, g.areaId, g.level, g.char, S.acct && S.acct.at, S.acct && S.acct.authed, S.acct && S.acct.error, S.login, S.auto && S.auto.slug]);
    if (!force && key === S.key) return;
    S.key = key;
    $('#who').innerHTML = drawWho();
    const y = $('#body').scrollTop;
    $('#view').innerHTML = drawBuild();
    $('#body').scrollTop = y;
    window.overlaySmall();
    wire();
    more();
  }
  // scrolling: the wheel when unlocked; locked, the mouse is the game's, so the program's keys (Ctrl+Shift+Up / Down) call this
  function more() {
    const b = $('#body');
    $('#foot').classList.toggle('more', b.scrollTop + b.clientHeight < b.scrollHeight - 4);
  }
  window.overlayLeague = () => (S.ch && S.ch.league) || '';
  window.overlaySmall = () => {
    const small = document.body.classList.contains('small'), st = document.querySelector('#view .stage'), b = $('#smallBtn');
    $('#title').textContent = (small && st && st.textContent.trim()) || (S.build ? S.build.name : 'Character Builder'); b.innerHTML = small ? '+' : '&#8211;';
  };
  // shown: slides down from nothing; hidden: slides up, then its window goes
  window.overlayAway = (on) => {
    const p = $('#panel'), c = document.body.classList;
    if (!on && !c.contains('away')) { p.style.transition = 'none'; c.add('away'); void p.offsetHeight; p.style.transition = ''; void p.offsetHeight; }
    c.toggle('away', !!on);
  };
  window.overlayScroll = (dir) => { const b = $('#body'); b.scrollTop += dir * Math.round(b.clientHeight * 0.4); more(); return b.scrollTop; };
  function wire() {
    const on = (id, f) => { const e = $(id); if (e) e.onclick = f; };
    const cp = $('#charPick');
    if (cp) cp.onchange = () => { S.char = cp.value; store('poe2overlayChar', S.char || null); S.pin = null; tick(); };
    const bp = $('#build');
    if (bp) bp.onchange = async () => {
      if (signedIn() && S.me) store(handKey(), bp.value || null);
      else store('poe2overlayBuild', bp.value || null);
      const slug = bp.value; S.slug = null; S.build = null;
      await choose();
      if (!signedIn() && slug && S.want === slug) await follow(slug);
      draw(true);
    };
    // (the list too: after a change to another character the old one stayed for up to five minutes, however often this was pressed, 27 Dec 2026)
    on('#refresh', refresh);
    on('#signIn', signIn);
    on('#retry', async () => { S.acctAt = 0; await askAccount(); S.chAt = 0; S.me = null; S.anew = true; await tick(); draw(true); });
    if (S.build && S.build.stages.length) {
      const { i } = stageNow();
      on('#prev', () => { S.pin = Math.max(0, i - 1); draw(true); });
      on('#next', () => { if (!S.build) return; S.pin = Math.min(S.build.stages.length - 1, i + 1); draw(true); });
      on('#auto', () => { S.pin = null; draw(true); });
    }
    const d = $('#noteBox');
    if (d) d.ontoggle = () => store('poe2overlayNotes', d.open ? '1' : '0');
  }

  async function tick() {
    const g = await getJson('game-state' + (S.char && !signedIn() ? '?char=' + encodeURIComponent(S.char) : ''));
    S.game = g && g.ok ? g : null;
    const was = S.away, shut = document.body.classList.contains('locked'); S.away = !!(S.game && S.game.overlay && S.game.overlay.away);
    if (S.game) document.body.classList.toggle('locked', !!(S.game.overlay && S.game.overlay.locked));
    if (!S.away && (was || (shut && !document.body.classList.contains('locked')))) touched();
    window.overlaySmall();
    // who is playing: the account's character (the log names party members too), else the log's
    let me = null;
    if (signedIn()) me = T.who(S.game, S.acct);
    // (signed in with no list at all yet: the game log still says who plays)
    if (!me && S.game && S.game.char && (!signedIn() || (S.acct.error && !S.acct.characters.length))) me = { name: S.game.char, cls: S.game.cls, level: S.game.level, from: 'log' };
    // (signed out, or into another account: over too when neither names a character, or the same one. The old account's build, and what it
    // was missing, stayed on screen, 27 Dec 2026)
    const changed = S.anew || S.was !== signedIn() || ((me && me.name) || null) !== ((S.me && S.me.name) || null);
    S.anew = false; S.was = signedIn();
    S.me = me;
    if (changed) { S.ch = null; S.chErr = ''; S.chGot = 0; S.chLvl = 0; offer(false); S.auto = null; S.pin = null; await choose(); }
    if (changed) S.chAt = 0;
    if (signedIn() && me && !S.away && !S.chAt) askCharacter();      // (once for the character played)
    // (signed in, and neither the account nor the log says which character is played: as without the sign-in)
    if (!signedIn() || !me) {
      const w = kept('poe2overlayBuild') || kept('poe2pickedBuild') || '';
      if (w !== (S.slug || '')) await follow(w);      // ("No build" on the main page too: the old one stayed on screen until the overlay was opened anew, 27 Dec 2026)
    }
    draw(false);
  }

  async function start() {
    const kept = +store('poe2overlayFade'), fade = kept >= +$('#fade').min && kept <= 100 && kept > 0 ? kept : 82;
    document.documentElement.style.setProperty('--bg', fade / 100);
    $('#fade').value = fade;
    $('#fade').oninput = () => { document.documentElement.style.setProperty('--bg', $('#fade').value / 100); store('poe2overlayFade', $('#fade').value); };
    $('#body').onscroll = more;
    addEventListener('resize', more);
    $('#lockBtn').onclick = () => fetch('overlay?act=lock', { method: 'POST', body: '' }).then(tick, () => {});
    $('#smallBtn').onclick = () => fetch(`overlay?act=${document.body.classList.contains('small') ? 'big' : 'small'}`, { method: 'POST', body: '' }).catch(() => {});
    $('#offerYes').onclick = refresh; $('#offerNo').onclick = () => offer(false);
    document.addEventListener('click', touched);
    $('#hideBtn').onclick = () => fetch('overlay?act=hide', { method: 'POST', body: '' }).catch(() => {});
    const [list, gems, art, tree] = await Promise.all([getJson('builds/index.json'), getJson('data/gems.json'), getJson('data/gem_art.json'),
      getJson('data/tree.json')]);
    const setList = (l) => { S.list = (l || []).slice().sort((a, b) => a.name.localeCompare(b.name)); };
    setList(list);
    // a build imported or taken out in the main window (app.js reloadBuilds): the list here follows
    addEventListener('storage', async (e) => { if (e.key !== 'poe2builds') return; const l = await getJson('builds/index.json'); if (l) { setList(l); S.builds.clear(); S.again = true; await choose(); draw(true); } });
    if (gems) for (const g of gems.gems) if (!S.gems.has(T.norm(g.name))) S.gems.set(T.norm(g.name), g);
    if (art) { S.art = art; S.sheetW = art.cols * art.icon; }
    S.nodes = T.nodeMap(tree);
    S.className = T.classNames(tree);
    await askAccount();
    // the main page picking a build: followed when there is no sign-in (signed in, the overlay picks by the tree)
    addEventListener('storage', (e) => { if (e.key === 'poe2pickedBuild' && !signedIn()) { store('poe2overlayBuild', null); tick(); } });
    await tick();
    draw(true);
    setInterval(tick, 1000);
    setInterval(watchAccount, 3000);
  }
  start();
})();

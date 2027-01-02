// Things the game does not have but a planner needs: undo and redo, named saves (with a file to keep or
// share), a character level (it caps the passive points and prices a refund in gold), and the totals of
// every stat the allocated passives give.
//
// The numbers are the game's: a level-N character has N - 1 passive points from levels plus up to 24 from
// campaign quests (123 at level 100), and refunding one passive costs the gold in the table GoldRespecPrices
// (data/respec_gold.json beside this page, made by tools/build_item_docs.py).
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const QUEST_POINTS = 24;
import { placeImportPanel } from './import.js';
import { readChars, writeChars, addChar } from './characters.js';
import { plain } from './plain_text.js';

export async function initExtras(ctx) {
  const { S } = ctx;
  const X = { undo: [], redo: [], last: null, busy: false, gold: {}, level: 100, filter: '' };
  X.gold = await fetch('data/respec_gold.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  X.level = Math.max(1, Math.min(100, +localStorage.getItem('poe2level') || 100));

  // ------------------------------------------------------------------ undo / redo
  // every committed change goes through the page's persist(), which calls record()
  // of: the guide's step whose tree it is, for its jewels; on: the step picked on the left, and out: its sockets emptied by hand (27 Dec 2026:
  // Undo after another class or "No build" opened the old guide again, and a guide's jewel taken out was no step at all)
  const onNow = () => (S.plan ? `${S.plan.b.slug}|${S.plan.i}` : null);
  const whole = () => JSON.stringify({ ...S.model.save(), of: S.treeOf || null, on: onNow(), out: [...(S.jewelsOut || [])], free: !!S.plan && !!S.skills && !S.skills.G.build });
  // what is on the page now is the last step's, with no new step of Undo: the page opened again with its guide (the first Undo lost the
  // guide's jewels), and skills set after their tree was kept (free: they are the page's own, not the guide's)
  function restate() { if (X.busy) return; const old = X.last; X.last = whole(); for (const l of X.loads) for (const k of ['was', 'now']) if (l[k] === old) l[k] = X.last; }
  function record() {
    if (X.busy) return;
    const now = whole();
    if (now === X.last) return;
    if (X.last !== null) { X.undo.push(X.last); if (X.undo.length > 200) X.undo.shift(); X.redo.length = 0; }
    X.last = now;
    buttons();
  }
  // what a load replaced besides the tree: its skills, and the guide it was over. Undo said it brings all back, and brought the tree
  // (25 Dec 2026). loads: { was, now: the two trees' texts in the undo list, before, after }
  const around = () => ({ skills: S.skills ? structuredClone(S.skills.state().skills) : [], own: !(S.skills && S.skills.G.build), plan: S.plan ? { slug: S.plan.b.slug, i: S.plan.i } : null, level: X.level });
  X.loads = [];
  async function restore(json, from) {
    X.busy = true;
    const was = JSON.parse(json), back = X.loads.find((l) => l.now === from && l.was === json), on2 = X.loads.find((l) => l.was === from && l.now === json);
    if (back) back.after = around(); else if (on2) on2.before = around();
    const side = back ? back.before : on2 ? on2.after : null;
    if (side) {
      const on = S.plan ? S.plan.b.slug : '', to = side.plan ? side.plan.slug : '';
      if (on !== to || (side.plan && S.plan && S.plan.i !== side.plan.i)) await ctx.pickBuild(to, side.plan ? side.plan.i : undefined);
      if (S.skills) { if (side.own || !S.plan) S.skills.leaveGuide(); else S.skills.setBuild(S.plan.b, S.plan.i); }
    }
    // another step's or build's tree: that step comes back with it (26 Dec 2026: Act 1's tree stood under "Act 3", with Act 3's skills)
    else if (was.on !== onNow()) { const k = (was.on || '').lastIndexOf('|'); await (was.on ? ctx.pickBuild(was.on.slice(0, k), +was.on.slice(k + 1), { own: was.of !== was.on }) : ctx.pickBuild('')); }
    S.treeOf = was.of || null; S.jewelsOut = new Set(was.out || []);
    // (its level too: Undo of a level 7 save over a full tree left level 7 and 93 points too many, 28 Dec 2026)
    if (side && side.level && side.level !== X.level) keepLevel(side.level);
    S.model.load(was);
    X.last = json;
    ctx.persist(); ctx.classChanged(false, true); ctx.changed();
    if (side && S.skills) S.skills.setSetup(side.skills);
    // (a save's or character's tree over a guide came back with the guide's skills once another step had been looked at, 27 Dec 2026)
    else if (S.skills && S.plan && was.free && S.skills.G.build) S.skills.freeAgain();
    else if (S.skills && S.plan && !was.free && !S.skills.G.build) S.skills.setBuild(S.plan.b, S.plan.i);
    // (kept once more: whose skills they are is set after the tree was kept, so a restart brought the guide's back; 27 Dec 2026)
    ctx.keepPlan();
    X.busy = false;
    buttons();
  }
  function undo() { if (X.busy) return; if (S.model.dirty) return ctx.toast('Apply or cancel the pending changes first'); if (!X.undo.length) return; const from = X.last; X.redo.push(from); return restore(X.undo.pop(), from); }
  function redo() { if (X.busy) return; if (S.model.dirty) return ctx.toast('Apply or cancel the pending changes first'); if (!X.redo.length) return; const from = X.last; X.undo.push(from); return restore(X.redo.pop(), from); }
  function buttons() {
    $('#undoBtn').disabled = !X.undo.length; $('#redoBtn').disabled = !X.redo.length;
    $('#undoBtn').title = `Undo (Ctrl+Z): ${X.undo.length} step${X.undo.length === 1 ? '' : 's'} back`;
  }
  $('#undoBtn').onclick = undo; $('#redoBtn').onclick = redo;
  window.addEventListener('keydown', (e) => {
    if (!e.ctrlKey || e.target.matches('input, textarea, select')) return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); } else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
  });

  // ------------------------------------------------------------------ level
  function keepLevel(v) {
    X.level = Math.max(1, Math.min(100, Math.round(+v) || 1));
    $('#level').value = X.level;
    if (!S.noPersist) try { localStorage.setItem('poe2level', X.level); } catch { /* storage full: only the level is not kept */ }
    S.model.levelCap = Math.min(S.tree.points.passive, X.level - 1 + QUEST_POINTS);
  }
  function setLevel(v) {
    keepLevel(v);
    ctx.changed();
    hud();
  }
  $('#level').onchange = (e) => setLevel(e.target.value);
  $('#level').onwheel = (e) => { e.preventDefault(); setLevel(X.level + (e.deltaY < 0 ? 1 : -1)); };
  S.model.levelCap = Math.min(S.tree.points.passive, X.level - 1 + QUEST_POINTS);
  $('#level').value = X.level;

  function hud() {
    const m = S.model, c = m.counts();
    const used = c.g + c.set, bonus = c.total - (m.levelCap ?? S.tree.points.passive);
    // (the quests' points come along the way, not all at the start: 795 campaign steps said a level 12 too low on average, 26 Dec 2026)
    let need = 1; while (need < 100 && StepLevels.pointsAt(need) + bonus < used) need++;
    $('#levelInfo').innerHTML = `<span title="Level ${X.level}: ${X.level - 1} points from levels plus up to ${QUEST_POINTS} from campaign quests">${c.total} points</span>`
      + ` &middot; <span class="${need > X.level ? 'bad' : ''}" title="The lowest level that has this many passive points, with the quest points you can have by then">this tree needs level ${need}</span>`;
    // what a refund costs: the pending removals of ordinary passives at this level
    const refunds = [...m.pendingRemove].filter((id) => { const n = m.nodes.get(id); return n && !n.asc && m.cost(n); }).length;
    // (on a campaign step, at that step's level: an Act 1 refund was priced at level 100)
    const st = guideJewels.on() ? StepLevels.step(S.plan.b.stages[S.plan.i].title) : null, at = st && st.penalty !== null ? Math.min(X.level, st.to) : X.level;
    const each = X.gold[at], ascOut = [...m.pendingRemove].some((id) => (m.nodes.get(id) || {}).asc);
    if (refunds && each && $('#applyText').textContent) $('#applyText').textContent = `${$('#applyText').textContent.replace(/ \([^()]+ gold at level \d+[^()]*\)$/, '')} (${(refunds * each).toLocaleString('en')} gold at level ${at}${ascOut ? ', the ascendancy ones not counted' : ''})`;      // (said twice, once for each level: 24 Dec 2026; some countries write 1’234)
    if ($('#totalsPanel').classList.contains('show')) totals();
  }

  // ------------------------------------------------------------------ stat totals
  // identical lines are added up ("10% increased Spell Damage" x 5 = 50%); "more" and "less" lines multiply in the
  // game, so those are only counted
  function totals() {
    const m = S.model, eff = m.eff(), set = S.mode || 1;
    const sums = new Map();
    let nodes = 0;
    for (const [id, mode] of eff) {
      if (mode && mode !== set) continue;
      const n = m.nodes.get(id);
      nodes++;
      for (const line of m.view(n).stats) add(line);
    }
    const guides = guideRows(eff), mine = [...m.jewels.keys()].filter((id) => eff.has(id)).length;
    const jewelLines = S.jewels ? S.jewels.statLines(guides) : [];
    jewelLines.forEach(add);
    function add(line) {
      const nums = [];
      // only the amount adds up, not "in the past 8 seconds" or "within 2m" (three of them read "past 24 seconds" before 23 Dec
      // 2026); "Adds 1 to 7 Fire Damage" is both numbers
      const both = /\bAdds \d+(\.\d+)? to \d/i.test(line);
      const key = line.replace(/\d+(?:\.\d+)?/g, (x) => { if (nums.length && !(both && nums.length < 2)) return x; nums.push(+x); return '#'; });
      const noSum = /\b(more|less)\b/.test(line) || /^Every \d/.test(line) || !nums.length;
      const k = noSum ? line : key;
      const e = sums.get(k) || { nums: nums.map(() => 0), count: 0, noSum, text: line };
      if (!noSum) nums.forEach((v, i) => { e.nums[i] = (e.nums[i] || 0) + v; });
      e.count++;
      sums.set(k, e);
    }
    const rows = [...sums.entries()].map(([k, e]) => {
      let i = 0;
      const text = e.noSum ? e.text : k.replace(/#/g, () => String(Math.round(e.nums[i++] * 100) / 100));
      return { text, count: e.count, noSum: e.noSum };
    }).filter((r) => !X.filter || plain(r.text).includes(X.filter)).sort((a, b) => b.count - a.count || a.text.localeCompare(b.text));
    const p = $('#totalsPanel');
    const keep = document.activeElement && document.activeElement.id === 'totalsFilter';
    p.innerHTML = `<h4>Totals: ${nodes} passives (always on${eff.size && [...eff.values()].some(Boolean) ? ` + Weapon Set ${['', 'I', 'II', 'III'][set]}` : ''})${jewelLines.length ? `, ${mine + guides.length} jewel${mine + guides.length === 1 ? '' : 's'}${mine ? ' at top rolls' : ''}` : ''}</h4>
      <input id="totalsFilter" placeholder="Filter, e.g. life" value="${esc(X.filter)}" autocomplete="off" spellcheck="false">
      ${rows.map((r) => `<div class="tot"><span>${esc(r.text)}</span><i>${r.count > 1 ? (r.noSum ? `&times;${r.count}` : `from ${r.count}`) : ''}</i></div>`).join('') || '<div class="tot"><span>Nothing allocated yet.</span></div>'}`;
    const f = $('#totalsFilter');
    f.oninput = () => { X.filter = plain(f.value.trim()); totals(); };
    if (keep) { f.focus(); f.setSelectionRange(f.value.length, f.value.length); }
  }
  $('#totalsBtn').onclick = () => { const on = $('#totalsPanel').classList.toggle('show'); $('#savesPanel').classList.remove('show'); charAside(on); if (on) { totals(); charPlace(); } };

  // ------------------------------------------------------------------ named saves
  const SAVES = 'poe2saves';
  // false (and said on the page) when the storage is full: before, Save failed with nothing to say so
  const writeSaves = (all) => { try { localStorage.setItem(SAVES, JSON.stringify(all)); return true; } catch { ctx.toast('Not saved: the storage is full (delete some saves or grabbed builds)'); return false; } };
  // (a damaged list, or one damaged save in it, left the Saves panel empty: 23 Dec 2026; no prototype, so any name can be used)
  const readSaves = () => { const all = Object.create(null); let v = null; try { v = JSON.parse(localStorage.getItem(SAVES) || '{}'); } catch { /* none */ }
    if (v && typeof v === 'object' && !Array.isArray(v)) for (const [n, s] of Object.entries(v)) if (s && typeof s === 'object' && s.tree) all[n] = { ...s, when: typeof s.when === 'string' ? s.when : '', char: typeof s.char === 'string' ? s.char : '', level: +s.level || 0, plan: s.plan && typeof s.plan === 'object' ? s.plan : undefined };
    return all; };
  // the jewels in the tree's sockets that are the picked guide's, not the page's own (jewels.js). A tree brought in over the
  // guide (a character, a save, a code) has none of them: 24 Dec 2026, its empty sockets were given the guide's jewels
  // (S.jewelsOut: sockets of it emptied by hand)
  const guideJewels = () => (guideJewels.on() ? (S.plan.b.stages[S.plan.i].jewels || []).filter((j) => !(S.jewelsOut && S.jewelsOut.has(j.node))) : []);
  guideJewels.on = () => !!S.plan && S.treeOf === `${S.plan.b.slug}|${S.plan.i}`;
  // those that sit in a socket the tree has and none of your own is in, as the page's own: [node, jewel]
  // (eff: the tree as it would be after Apply, for Totals: it went on counting the jewel of a socket whose refund waits, 27 Dec 2026)
  function guideRows(eff = S.model.alloc) {
    // (a Sinister socket is no passive of the tree: Voices or Zarokh's Gift opens it)
    const sinister = (id) => { const n = S.model.nodes.get(id); return !!n && n.kind === 'jewel' && !!n.anointOnly; };
    return guideJewels().filter((j) => !S.model.jewels.has(j.node) && (eff.has(j.node) || sinister(j.node))).map((j) => {
      const name = j.name || j.jewel || 'Jewel', lines = (j.lines || j.mods || []).filter(Boolean).flatMap((x) => String(x).split('\n'));
      return [j.node, { raw: j.pob || ['Rarity: ' + (j.unique ? 'UNIQUE' : 'RARE'), name, j.base || name, ...lines].join('\n'), name, unique: !!j.unique, lines, guide: j }];
    });
  }
  S.guideJewel = (id) => (guideRows().find(([k]) => k === id) || [])[1];
  // a save keeps the guide's jewels as the tree's own (they were lost with the guide before)
  function treeWithJewels() {
    const t = S.model.save(); t.jewels.push(...guideRows());
    return t;
  }
  function snapshot() {
    const m = S.model, c = m.counts();
    return { v: 1, when: new Date().toISOString(), level: X.level, tree: treeWithJewels(), skills: S.skills ? structuredClone(S.skills.state().skills) : [],
      cls: m.cls.name, asc: m.asc ? m.asc.name : '', points: c.g + c.set, char: readChars().current || '',
      // the guide's step it is of: opened again with it, for the gear a save does not hold (25 Dec 2026: it was counted with the gear
      // of whatever guide was on screen)
      ...(S.plan && S.treeOf === `${S.plan.b.slug}|${S.plan.i}` ? { plan: { slug: S.plan.b.slug, i: S.plan.i, step: S.plan.b.stages[S.plan.i].title } } : {}) };
  }
  // passives of a save the tree no longer has, or that join nothing: said (25 Dec 2026)
  const lost = (s) => { const al = (s.tree || {}).alloc, n = (Array.isArray(al) ? al : []).filter(Array.isArray).filter(([id]) => !S.model.alloc.has(id)).length, loose = S.model.unconnected([]).length;
    return `${n ? `. ${n} of its passives ${n > 1 ? 'are' : 'is'} not on today's tree and ${n > 1 ? 'were' : 'was'} left out` : ''}${loose ? `. ${loose} of its passives join${loose > 1 ? '' : 's'} nothing on the tree` : ''}`; };
  // the guide of a save that is gone since, or whose step has another name now: said, for the gear is that step's (27 Dec 2026)
  const guideNow = (s) => { const p = s.plan; if (!p) return '';
    if (!S.plan || S.plan.b.slug !== p.slug) return '. The guide it was made on is no longer here, so its gear is not either';
    return p.step && S.plan.b.stages[S.plan.i].title !== p.step ? `. Its guide has changed since: the step "${p.step}" is now "${S.plan.b.stages[S.plan.i].title}"` : ''; };
  // a save goes over the guide it was made on, and one of no guide over none
  async function loadSave(s) {
    const was = X.last, side = around(), p = s.plan && (S.builds || []).some((b) => b.slug === s.plan.slug) ? s.plan : null;
    X.busy = true;
    if (p) {
      await ctx.pickBuild(p.slug);
      const st = S.plan && S.plan.b.slug === p.slug ? S.plan.b.stages : [], at0 = st.findIndex((x) => x.title === p.step);
      // (its step has another name now: the one that stands there, not the guide's last, whose endgame gear a level 30 save was counted with; 27 Dec 2026)
      const at = at0 < 0 && Number.isInteger(p.i) && p.i >= 0 && st.length ? Math.min(p.i, st.length - 1) : at0;
      if (at >= 0 && at !== S.plan.i) await ctx.pickBuild(p.slug, at);
    } else if (S.plan) await ctx.pickBuild('');
    X.busy = false;
    loadSnapshot(s, was, side);
  }
  function loadSnapshot(s, was = X.last, side = around()) {
    if (S.model.dirty) S.model.cancel();
    S.treeOf = null;
    S.model.load(s.tree);
    if (s.level) setLevel(s.level);
    ctx.persist(); ctx.classChanged(false, true); ctx.changed();
    // (a save made with no skills clears them: the ones of the build on screen stayed, 23 Dec 2026)
    if (S.skills && Array.isArray(s.skills) && (s.skills.length || S.skills.state().skills.length)) { S.skills.leaveGuide(); S.skills.setSetup(s.skills); }
    ctx.keepPlan(); restate();
    if (was && was !== X.last) { X.loads = X.loads.filter((l) => l.was !== was || l.now !== X.last); X.loads.push({ was, now: X.last, before: side, after: around() }); if (X.loads.length > 30) X.loads.shift(); }
  }
  // characters (2026-12-05): saves are kept under a character, like profiles; the guide check says which build a
  // tree is closest to and what to change (characters.js)
  // The Character panel (right-hand side, its own button since 2026-12-05): the character saves are kept under, the
  // guide check, and Character Import from the account (the calculator's sign-in, ported: engine/poe_account.py)
  function charPanel() {
    const calcOn = $('#calcPanel') && $('#calcPanel').classList.contains('show');
    $('#charPanel').innerHTML = `<h3>Character</h3>
      <div class="saveNew"><button data-a="calcOpen" class="statsBtn${calcOn ? ' on' : ''}" title="Damage, life, resistances and more for this tree, these skills and the gear, worked out by the engine (opens on the left)">Build Stats</button></div>
      <div id="ggOut">${ggHtml()}</div>
      <div id="charGear">${gearHtml()}</div>`;
    // (also once it shows the character list: 21 Dec 2026 it said Authenticated while GGG no longer took the sign-in)
    if (!gg.busy && gg.mode !== 'LOGGINGIN' && gg.mode !== 'DOWNLOADCHARLIST') ggStatus();
  }
  function gearHtml() {
    const C = S.calc && S.calc.C; if (!C) return '';
    const order = S.calc.SLOTS || [], at = (s) => (order.indexOf(s) < 0 ? 99 : order.indexOf(s));
    const list = C.mine.map((g, i) => ({ g, i })).sort((a, b) => at(a.g.slot) - at(b.g.slot));
    if (!list.length) return `<h4>Gear</h4><div class="src">No gear yet: ${gg.mode === 'SELECTCHAR' || Object.keys(ggKeptAll()).length ? 'press <b>Refresh my character</b> or <b>Load</b> above' : gg.available ? 'link your account above and import a character' : 'load a build with gear'}, or paste items copied in the game into Build Stats, under Your own gear.</div>`;
    const use = C.gearFrom === 'mine';
    return `<h4>Gear <small>(${list.length} item${list.length === 1 ? '' : 's'})</small></h4>
      <div class="src">${use ? '<span class="adok">Build Stats works out the numbers with this gear.</span>'
        : `<span class="adwarn">Build Stats is using ${C.gearFrom === 'none' ? 'no gear' : "the guide build's gear"}, not this.</span> <button data-a="gearUse" class="ggSmall">Use this gear</button>`} Hover over an item to see it in full.</div>
      <ul class="charGear">${list.map(({ g, i }) => `<li data-mine="${i}"><span>${esc(g.slot)}</span><b class="r-${esc(g.rarity)}">${esc(g.name)}</b></li>`).join('')}</ul>`;
  }
  function gearPaint() { const o = $('#charGear'); if (o) o.innerHTML = gearHtml(); }
  addEventListener('poe2gear', gearPaint);
  addEventListener('poe2gearLost', () => ctx.toast('Your gear is on the page but could not be kept: the storage is full (delete some saves or grabbed builds)'));
  const CHAR_OPEN = 'poe2charOpen';
  // (Saves and Totals the same, 24 Dec 2026: they were 46% of the window high from wherever they started, so in a window 1080 high
  // or less they ran out below it, with nothing to scroll)
  const topOf = (el) => el.getBoundingClientRect().top + $('#right').scrollTop;      // where it starts with the column not scrolled
  function columnFits() { const r = $('#right'); if (r) r.classList.toggle('scrolls', r.getBoundingClientRect().top + r.scrollHeight > innerHeight + 1); }
  function charPlace() {
    for (const id of ['#savesPanel', '#totalsPanel']) { const o = $(id); if (o && o.classList.contains('show')) o.style.maxHeight = matchMedia('(max-width: 760px)').matches ? '' : `${Math.max(180, Math.round(innerHeight - topOf(o) - 10))}px`; }
    const p = $('#charPanel'), t = $('#tools'); if (!p || !t || !p.classList.contains('show')) return;
    p.style.width = `${Math.round(t.getBoundingClientRect().width)}px`;
    p.style.height = `${Math.max(180, Math.round(innerHeight - topOf(p) - 10))}px`;
  }
  function charOpen(on, remember = true) {
    const p = $('#charPanel'); if (!p) return;
    p.classList.toggle('show', on);
    $('#charBtn').classList.toggle('on', on);
    if (remember) try { localStorage.setItem(CHAR_OPEN, on ? '1' : '0'); } catch { /* full: open all the same */ }
    if (on) { for (const id of ['#savesPanel', '#totalsPanel', '#importPanel']) $(id)?.classList.remove('show'); charPanel(); charPlace(); }
  }
  function charAside(panelOpen) { $('#importPanel')?.classList.remove('show'); if (!$('#charPanel')) return; charOpen(!panelOpen, false); }
  // Import / Export a build (import.js) open in the same place since 2026-12-22, so they take turns with these three
  addEventListener('poe2importPanel', (e) => {
    if (e.detail) for (const id of ['#savesPanel', '#totalsPanel']) $(id)?.classList.remove('show');
    charOpen(!e.detail && localStorage.getItem(CHAR_OPEN) !== '0', false);
  });
  function cmpPlace() {
    const p = $('#cmpPanel'), t = $('#tools'); if (!p || !t || !p.classList.contains('show')) return;
    const pts = $('#panelPoints') || $('#right'), nav = document.querySelector('nav');
    const top = Math.max((pts || t).getBoundingClientRect().top, nav ? nav.getBoundingClientRect().bottom + 6 : 0);   // clear of the page tabs
    const left = Math.min(t.getBoundingClientRect().left, pts ? pts.getBoundingClientRect().left : innerWidth);       // the widest box's edge
    p.style.right = `${Math.round(innerWidth - left + 10)}px`;
    p.style.top = `${Math.round(top)}px`;
    p.style.maxHeight = `${Math.max(200, Math.round(innerHeight - top - 10))}px`;
  }
  const cmpClose = () => { const p = $('#cmpPanel'); if (p) p.classList.remove('show'); };
  if ($('#cmpPanel')) {
    $('#cmpPanel').addEventListener('click', (e) => {
      const n = e.target.closest('[data-node]');                    // a passive named in a Build check: show it in the tree
      if (n && S.goNode) { e.preventDefault(); S.goNode(n.dataset.node); return; }
      // a guide named in the check: picked here, on the left (as a link it loaded the whole page again and the check was gone)
      const g = e.target.closest('a[href*="?build="]');
      if (g && ctx.pickBuild && !e.ctrlKey) { e.preventDefault(); ctx.pickBuild(new URL(g.href).searchParams.get('build')); return; }
      const b = e.target.closest('button[data-a]'); if (!b) return;
      if (b.dataset.a === 'cmpClose') cmpClose();
      else if (b.dataset.a === 'cmpAll' && lastCheck) charCheck(lastCheck.name, lastCheck.k, true);     // the closest guide among every class
    });
    // Build Stats opened: the check steps aside (after Build Stats' own click has run)
    $('#calcBtn').addEventListener('click', () => setTimeout(() => { if ($('#calcPanel').classList.contains('show')) cmpClose(); }, 0));
  }
  // two windows side by side with no room for both: the left one gets narrower, and where that is not enough the one on top starts under the
  // cross of the other (at 1366 wide Build Stats hid the cross of Build details and Build check, 28 Dec 2026)
  const LEFT = ['#skillList', '#buildPanel', '#genPanel', '#advPanel'];
  function clearCrosses() {
    const st = document.documentElement.style, shown = (s) => { const p = $(s); return p && p.classList.contains('show') ? p : null; };
    for (const v of ['--sideW', '--sideDown', '--calcT']) st.removeProperty(v);
    const left = LEFT.map(shown).find(Boolean) || (innerWidth <= 1250 && shown('#lfMenu')), cmp = shown('#cmpPanel'), over = shown('#calcPanel') || cmp;
    if (cmp) cmpPlace();
    if (!left || innerWidth <= 760) return;
    const fits = () => { left.style.maxHeight = `${Math.max(140, innerHeight - left.getBoundingClientRect().top - 12)}px`; }; fits();
    if (!over) return;
    const l = left.getBoundingClientRect(), o = over.getBoundingClientRect(), room = Math.floor(o.left - l.left - 6), under = (p) => { const x = p.querySelector('.bpClose'), b = x && x.getBoundingClientRect(); return b && b.width ? Math.round(b.bottom + (getComputedStyle(x).position === 'sticky' ? 0 : p.scrollTop) + 6) : 0; };
    if (room >= l.width) return;
    if (innerWidth <= 1250) { const t = under(over); if (t) { st.setProperty('--sideDown', `${Math.round(t - l.top)}px`); fits(); } return; }      // (there the left one is on top: index.html)
    if (room >= 380) { st.setProperty('--sideW', `${room}px`); return; }
    const t = under(left); if (!t) return;
    if (over === cmp) { cmp.style.top = `${t}px`; cmp.style.maxHeight = `${Math.max(200, innerHeight - t - 10)}px`; } else st.setProperty('--calcT', `${t}px`);
  }
  for (const id of [...LEFT, '#lfMenu', '#calcPanel', '#cmpPanel']) if ($(id)) new MutationObserver(clearCrosses).observe($(id), { attributes: true, attributeFilter: ['class'] });
  const placeAll = () => { charPlace(); cmpPlace(); placeImportPanel(); columnFits(); clearCrosses(); };
  addEventListener('resize', placeAll);
  if (window.ResizeObserver) { const ro = new ResizeObserver(() => setTimeout(placeAll, 0)); for (const id of ['#tools', '#filterPanel', '#panelBot', '#charPanel', '#savesPanel', '#totalsPanel', '#importPanel']) if ($(id)) ro.observe($(id)); }

  const GG_LAST = 'poe2ggLast';
  const gg = { mode: null, status: '', list: [], league: '', pick: '', available: true, url: '', timer: 0, busy: false };
  const ggLast = () => { try { return JSON.parse(localStorage.getItem(GG_LAST) || '{}') || {}; } catch { return {}; } };
  const GG_KEPT = 'poe2ggKept', GG_LIST = 'poe2ggList';
  const ggRead = (k) => { try { return JSON.parse(localStorage.getItem(k) || '{}') || {}; } catch { return {}; } };
  // (each made safe: one damaged date or word of one kept character left the whole Character window empty, 27 Dec 2026)
  const ggSafe = (v) => { const text = (x) => (typeof x === 'string' ? x : '');
    return { ...v, xml: String(v.xml), when: text(v.when), asc: text(v.asc), league: text(v.league), level: +v.level || 0, left: Array.isArray(v.left) ? v.left.filter((x) => typeof x === 'string' && x) : [], picks: v.picks && typeof v.picks === 'object' ? v.picks : {} }; };
  const ggKeptAll = () => Object.fromEntries(Object.entries(ggRead(GG_KEPT)).filter(([, v]) => v && typeof v === 'object' && v.xml).map(([n, v]) => [n, ggSafe(v)]));
  // the account's characters: every row with a name
  const ggRows = (l) => (Array.isArray(l) ? l : []).filter((c) => c && typeof c === 'object' && typeof c.name === 'string' && c.name).map((c) => ({ ...c, league: typeof c.league === 'string' && c.league ? c.league : '?' }));
  const ggWhen = (iso) => (iso && !Number.isNaN(+new Date(iso)) ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }) : '?');
  function ggKeep(name, info) {
    const all = ggRead(GG_KEPT); all[name] = info;
    try { localStorage.setItem(GG_KEPT, JSON.stringify(all)); return true; } catch { ctx.toast(`${name} was loaded but could not be kept: this browser's storage is full (delete some grabbed builds)`); return false; }
  }
  const pickRows = (name, k, ask) => ask.map((q) => `<div class="saveNew"><span class="ggLab">${esc(q.quest)}:</span><select data-questpick="${esc(q.quest)}" data-questof="${esc(name)}"><option value="">not picked</option>${q.options.map((o) => `<option value="${esc(o.lines.join('; '))}"${(k.picks || {})[q.quest] === o.lines.join('; ') ? ' selected' : ''}>${esc(o.lines.join(', '))}</option>`).join('')}</select></div>`).join('');
  function questAskHtml(name) {
    const k = name && ggKeptAll()[name], ask = k ? questAsk(parseXml(k.xml)).filter((q) => !(k.picks || {})[q.quest]) : [];
    if (!ask.length) return '';
    return `<div class="qAsk"><b>${ask.length} quest reward${ask.length > 1 ? 's' : ''} not counted yet.</b> The game does not say which one you took. Pick yours once and the numbers follow:${pickRows(name, k, ask)}</div>`;
  }
  function pickHtml(k) {
    const ask = questAsk(parseXml(k.xml)); if (!ask.length) return '';
    const open = ask.filter((q) => !(k.picks || {})[q.quest]).length;
    return `<div class="acctLab">Quest rewards you picked</div>
      <div class="src">${open ? `<span class="adwarn">${open} not said yet, so ${open === 1 ? 'it is' : 'they are'} not in the numbers.</span> ` : ''}The game does not say which one you took at these quests. Pick yours once: it is kept.</div>
      ${pickRows(gg.kept, k, ask)}`;
  }
  function pickQuest(quest, option, name = gg.kept) {
    const k = ggKeptAll()[name]; if (!k) return;
    k.picks = { ...(k.picks || {}) }; if (option) k.picks[quest] = option; else delete k.picks[quest];
    ggKeep(name, k); ggPaint();
    // the gear on the page is this character's: its numbers follow at once
    if (S.calc && S.calc.C.mineQuest && S.calc.C.mineQuest.of === name) S.calc.setQuest({ ...questOf(k.xml, k.picks), of: name });
  }
  function keptHtml() {
    const all = ggKeptAll(), names = Object.keys(all).sort((a, b) => (all[b].when || '').localeCompare(all[a].when || ''));
    if (!names.length) return '';
    const signed = (gg.mode === 'SELECTCHAR' || gg.mode === 'GETACCOUNTNAME') && !gg.busy;
    if (!gg.kept || !all[gg.kept]) gg.kept = names[0];
    const k = all[gg.kept];
    return `<div class="acctBox"><h5>Grabbed builds <small>(kept on this PC)</small></h5>
      <div class="src">Load one straight from here, with no sync: its tree, items and skills, and its Build check opens.</div>
      <div class="saveNew"><select id="ggkPick" title="The characters kept on this PC">${names.map((n) => `<option value="${esc(n)}"${n === gg.kept ? ' selected' : ''}>${esc(n)} &mdash; ${esc(all[n].asc || '?')} lvl ${esc(all[n].level || '?')}</option>`).join('')}</select></div>
      <div class="src">${k.league ? esc(k.league) + ' &middot; ' : ''}grabbed ${ggWhen(k.when)}</div>
      <div class="saveNew acctGo"><button data-a="ggkAll" title="Its passive tree, jewels, items and skills onto the page, and its Build check opens">Load</button><button data-a="ggkDel" class="ggDel" title="Forget this kept copy">&#10005;</button></div>
      <details class="ggPart"><summary>Only a part of it</summary><div class="saveNew acctGo"><button data-a="ggkTree" title="Put its passive tree on the tree">Tree</button><button data-a="ggkItems" title="Its skills into the Skills list, its equipment as your own gear">Items and Skills</button>
        <button data-a="ggkCheck" title="The Build check on this character, in a window on the right; nothing is loaded and your tree is not touched">Build check only</button>
        <button data-a="ggkUpdate" title="${signed ? 'Grab it again from your account and keep it here; nothing is put on the page' : 'Sign in above to update it'}"${signed ? '' : ' disabled'}>Update the copy</button></div></details>${pickHtml(k)}</div>`;
  }
  // the league and character to show first: last time's, or its Standard when that league has ended (FindMatchingStandardLeague)
  function ggDefaults() {
    const last = ggLast(), leagues = new Set(gg.list.map((c) => c.league));
    const std = (l) => (/Hardcore/.test(l) ? 'Hardcore' : /HC SSF/.test(l) ? 'SSF Hardcore' : /SSF/.test(l) ? 'SSF Standard' : 'Standard');
    // (moved to another league since: its league, or the next Import took whoever was left in the old one, 28 Dec 2026)
    const at = !gg.league && gg.list.filter((c) => c.name === last.name); if (at && at.length && !at.some((c) => c.league === last.league)) gg.league = at[0].league;
    if (!gg.league || !leagues.has(gg.league)) gg.league = last.league && leagues.has(last.league) ? last.league : last.league && leagues.has(std(last.league)) ? std(last.league) : [...leagues].sort()[0] || '';
    if (!gg.pick || !gg.list.some((c) => c.name === gg.pick)) gg.pick = last.name && gg.list.some((c) => c.name === last.name) ? last.name : '';
  }
  const ascName = (id) => { for (const c of S.tree.classes) for (const a of c.ascendancies) if (a.id === id || a.base === id || a.name === id) return a.name; return id || '?'; };
  const ggQ = (path, opt) => fetch(`poe-account/${path}`, { cache: 'no-store', ...(opt || {}) }).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json().catch(() => null); }).then((r) => { if (!r || typeof r !== 'object') throw new Error('the answer could not be read'); return r; });
  // (only when something in it is new: it is asked for each time the window comes back to the front, and that shut the list just clicked open and
  // took back a tick just set; 28 Dec 2026)
  function ggPaint() { const o = $('#ggOut'), h = ggHtml(); if (o && o.shown !== h) { o.innerHTML = h; o.shown = h; gearPaint(); } }      // (its words go by what is above: "import Items and Skills" stood there with no such button before an account is linked, 28 Dec 2026)
  const ggSeen = () => { const o = $('#ggOut'); if (o) o.shown = ggHtml(); };      // (picked by hand: on screen already)
  function ggHtml() {
    if (!gg.available) return `<div class="acctBox"><h5>Account</h5><div class="src"><span class="adwarn">This copy cannot sign in to Path of Exile.</span> Use the program to sign in.</div></div>${keptHtml()}`;
    const st = gg.status ? `<div class="src">Character import status: ${gg.status}</div>` : '';
    const out = gg.mode === 'SELECTCHAR' || gg.mode === 'GETACCOUNTNAME' ? '<button data-a="ggLogout" class="ggSmall" title="Forget the sign-in kept on this PC">Logout from Path of Exile API</button>' : '';
    let body = '';
    if (gg.mode === null) body = '<div class="src">Checking the sign-in ...</div>';
    else if (gg.mode === 'AUTHENTICATION') body = `<button data-a="ggAuth" class="linkBig" title="Opens pathofexile.com in your browser: sign in there and allow it (your password goes to GGG only)">Link account</button>
      <div class="src">Signs in with Path of Exile: pathofexile.com opens in your browser, sign in and allow it within 60 seconds. The page there shows the name of the sign-in this app uses, not this app's own name. Then your characters' passive trees, skills and gear can be brought in here.</div>`;
    else if (gg.mode === 'LOGGINGIN') body = gg.url ? `<div class="src">If the browser did not open, <a href="${esc(gg.url)}" target="_blank" rel="noopener">open the sign-in page</a>.</div>` : '';
    else if (gg.mode === 'GETACCOUNTNAME' || gg.mode === 'DOWNLOADCHARLIST') body = `<div class="src">To start importing a character, select your character's realm:</div>
      <div class="saveNew"><select disabled><option>PoE2</option></select><button data-a="ggStart"${gg.busy ? ' disabled' : ''}>Start</button></div>`;
    else {
      const leagues = [...new Set(gg.list.map((c) => c.league || '?'))].sort();
      const shown = gg.list.filter((c) => !gg.league || c.league === gg.league).sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
      body = `<div class="src">Choose character to import data from:</div>
      <div class="saveNew"><span class="ggLab">League:</span><select id="ggLeague">${leagues.map((l) => `<option${l === gg.league ? ' selected' : ''}>${esc(l)}</option>`).join('')}<option value=""${gg.league ? '' : ' selected'}>All</option></select>
        </div>
      <div class="saveNew"><select id="ggPick"${gg.busy ? ' disabled' : ''}>${shown.map((c) => `<option value="${esc(c.name)}"${c.name === gg.pick ? ' selected' : ''}>${esc(c.name)} &mdash; ${esc(ascName(c.class))} lvl ${c.level || 0}${gg.league ? '' : ' in ' + esc(c.league || '?')}</option>`).join('')}</select></div>
      <button data-a="ggAll" class="linkBig" title="Reads this character from your account: passive tree, jewels, items and skills. Puts them on the page and opens its Build check"${gg.busy ? ' disabled' : ''}>Refresh my character</button>
      <div class="src">Passive tree, jewels, items and skills in one go. Its Build check opens by itself. <b>Undo</b> brings back the tree that was on screen.</div>
      <details class="ggPart"><summary>Only a part of it</summary><div class="saveNew acctGo"><button data-a="ggTree" title="The passive tree with weapon sets and attribute choices, ascendancy and level"${gg.busy ? ' disabled' : ''}>Passive Tree and Jewels</button>
        <button data-a="ggItems" title="Skills and supports into the Skills list, the equipment as your own gear in Build Stats"${gg.busy ? ' disabled' : ''}>Items and Skills</button>
        <button data-a="ggCheck" title="The Build check on it, in a window on the right; nothing is put on the page"${gg.busy ? ' disabled' : ''}>Build check only</button>
        <button data-a="ggStart" title="Ask for the list of characters again: a new one, or one that changed league"${gg.busy ? ' disabled' : ''}>List of characters</button></div></details>
      <label class="acctOpt"><input type="checkbox" id="ggSwap"${ggLast().noSwap ? ' checked' : ''}> Ignore weapon swap</label>
      <label class="acctOpt"><input type="checkbox" id="ggKeep"${ggLast().keep === false ? '' : ' checked'}> Keep it as a save under the character</label>`;
    }
    return `<div class="acctBox"><h5>Account ${out}</h5>${st}${body}</div>${keptHtml()}`;
  }
  // the Account box keeps up with the sign-in (21 Dec 2026: it said Authenticated while GGG no longer took it, and the panel is
  // always open, so it never looked again): every 5 seconds the sign-in kept on this PC (no call to GGG), and GGG's say
  // (status?check=1) when the window comes back to the front
  let ggWatching = false;
  function ggWatch() {
    if (ggWatching) return;
    ggWatching = true;
    const free = () => gg.available !== false && !gg.busy && gg.mode !== 'LOGGINGIN' && gg.mode !== 'DOWNLOADCHARLIST';
    setInterval(async () => {
      if (!free() || document.hidden) return;
      let r; try { r = await ggQ('status'); } catch { return; }
      const shown = gg.mode === 'SELECTCHAR' || gg.mode === 'GETACCOUNTNAME';
      if (!!r.authed !== shown || (r.login && r.login.state === 'waiting')) ggStatus();
    }, 5000);
    addEventListener('focus', () => { if (free() || gg.available === false) ggStatus(); });
  }
  async function ggStatus() {
    ggWatch();
    try {
      const r = await ggQ('status?check=1'); gg.available = true;
      if (r.login && r.login.state === 'waiting') { ggWait(); return; }
      if (r.authed) { if (!gg.mode || gg.mode === 'AUTHENTICATION' || gg.mode === 'LOGGINGIN') {
        const kept = ggRead(GG_LIST), list = ggRows(kept.list);              // the list kept from last time: no sync
        if (list.length) { gg.list = list; gg.mode = 'SELECTCHAR'; ggDefaults(); gg.status = `<span class="adok">Authenticated</span>, character list from ${ggWhen(kept.when)} (Refresh asks for it again)`; }
        else { gg.mode = 'GETACCOUNTNAME'; gg.status = '<span class="adok">Authenticated</span>'; } } }
      else { gg.mode = 'AUTHENTICATION'; gg.status = '<span class="adwarn">Not authenticated</span>'; }
    } catch { if (gg.mode === null) gg.available = false; }      // (one answer missed later on is no copy without a sign-in: it said so until the page was opened again, 27 Dec 2026)
    ggPaint();
  }
  function ggWait() {
    gg.mode = 'LOGGINGIN'; let missed = 0;
    clearInterval(gg.timer);
    const tick = async () => {
      // (one missed answer ended the wait: "Logging in..." stood for good, 27 Dec 2026)
      let r; try { r = await ggQ('status'); missed = 0; } catch (e) { if (++missed < 5) return; r = { login: { error: e.message } }; }
      const l = r.login || {};
      gg.url = l.url || gg.url;
      if (l.state === 'waiting') gg.status = `Logging in... (${l.left}) &mdash; sign in on pathofexile.com in your browser`;
      else {
        clearInterval(gg.timer);
        if (r.authed && l.state === 'done') { gg.mode = 'GETACCOUNTNAME'; gg.status = '<span class="adok">Authenticated</span>'; ggPaint(); ggList(); return; }
        gg.mode = 'AUTHENTICATION';
        gg.status = l.error ? `<span class="adbad">Authentication failed: ${esc(l.error)}</span>` : '<span class="adwarn">Not authenticated</span>';
      }
      ggPaint();
    };
    gg.timer = setInterval(tick, 1000); tick();
  }
  function ggFail(r) {
    if (r.authed === false) { gg.mode = 'AUTHENTICATION'; gg.status = '<span class="adwarn">Not authenticated</span>'; return; }
    // (still signed in as far as this PC knows: the window went back to Authenticated within 5 seconds and what was wrong was gone, 27 Dec 2026)
    gg.status = `<span class="adbad">${esc(r.error || 'No answer')}</span>${r.code === 401 ? ' Press Logout, then Link account.' : ''}`;
  }
  async function ggList() {
    gg.busy = true; gg.mode = gg.mode === 'SELECTCHAR' ? 'SELECTCHAR' : 'DOWNLOADCHARLIST'; gg.status = 'Retrieving character list...'; ggPaint();
    try {
      const r = await ggQ('characters');
      if (!r.ok) { if (gg.mode === 'DOWNLOADCHARLIST') gg.mode = 'GETACCOUNTNAME'; ggFail(r);
        // (all of them deleted: the old list stood under those words, and one of it could still be picked, 28 Dec 2026)
        if (r.none) { gg.list = []; gg.pick = ''; gg.mode = 'GETACCOUNTNAME'; localStorage.removeItem(GG_LIST); } return; }
      gg.list = ggRows(r.characters); gg.mode = 'SELECTCHAR'; gg.status = '<span class="adok">Character list successfully retrieved.</span>';
      try { localStorage.setItem(GG_LIST, JSON.stringify({ list: gg.list, when: new Date().toISOString() })); } catch { /* storage full: the list is still shown */ }
      gg.league = ''; gg.pick = ''; ggDefaults();
    } catch (e) { gg.mode = gg.list.length ? 'SELECTCHAR' : 'GETACCOUNTNAME'; gg.status = `<span class="adbad">Error retrieving character list, try again (${esc(e.message)})</span>`; }
    finally { gg.busy = false; ggPaint(); }
  }
  async function ggImport(what, check) {
    const name = ($('#ggPick') || {}).value; if (!name) return;
    const noSwap = !!($('#ggSwap') && $('#ggSwap').checked), keep = !!($('#ggKeep') && $('#ggKeep').checked);
    try { localStorage.setItem(GG_LAST, JSON.stringify({ league: gg.league, name, noSwap, keep })); } catch { /* storage full: only the last pick is not kept */ }
    gg.pick = name;
    // (the one button asks for the list as well, or a new character or league never showed; not again within a minute)
    if (what === 'all' && !check && Date.now() - +new Date(ggRead(GG_LIST).when || 0) > 60000) {
      await ggList(); if (gg.mode !== 'SELECTCHAR') return;
      if (!gg.list.some((c) => c.name === name)) { gg.status = `<span class="adwarn">${esc(name)} is no longer in your list of characters.</span> Pick another one.`; ggPaint(); return; }
      gg.pick = name; ggPaint();
    }
    if (!check && what === 'tree' && S.model.alloc.size && !confirm(`Importing the passive tree will overwrite your current tree (Undo brings it back). Import ${name}?`)) return;
    gg.busy = true; gg.status = 'Retrieving character data...'; ggPaint();
    let got = null, all = null;
    try {
      const k = await ggGrab(name, noSwap); if (!k) return;
      if (!k.lost) gg.kept = name;      // ("kept below", and another character's quest rewards stood there to be picked, 28 Dec 2026)
      if (check) { got = k; gg.status = `<span class="adok">${esc(name)} grabbed${ggKept(k, ' and kept below')}</span> (not loaded: the Build check reads it on its own)${ggLeft(k)}`; }
      else if (applyEng(k.xml, name, { what, keep, noSwap: k.noSwap, asc: k.asc, picks: k.picks })) gg.status = `<span class="adok">${what === 'items' ? 'Items and skills' : what === 'tree' ? 'Passive tree and jewels' : 'Passive tree, items and skills'} successfully imported${ggKept(k, ', and kept below')}.</span>${ggLeft(k)}`, all = what === 'all' ? k : null;
    } catch (e) { gg.status = `<span class="adbad">Error importing character data, try again (${esc(e.message)})</span>`; }
    finally { gg.busy = false; ggPaint(); }
    if (got || all) charCheck(name, got || all);
  }
  // what of a character the calculator could not read, so it is not in the build (a new league's items and gems)
  const ggLeft = (k) => (k && (k.left || []).length ? `<br><span class="adbad">Left out, because the calculator cannot read ${k.left.length === 1 ? 'it' : 'them'}:</span> ${k.left.map(esc).join('; ')}` : '');
  // ask GGG for one character, turn it into a build and keep it; null (with the status set) when GGG said no
  async function ggGrab(name, noSwap, again = false) {
    const r = await ggQ(`import?name=${encodeURIComponent(name)}${noSwap ? '&noSwap=1' : ''}`);
    if (!r.ok) { ggFail(r); return null; }
    // (half an answer took the place of the good copy kept before, and the character was gone from the list; 27 Dec 2026)
    if (!/<Build\b[\s\S]*<\/PathOfBuilding2?>/.test(typeof r.xml === 'string' ? r.xml : '')) throw new Error('only part of the character came through');
    r.left = Array.isArray(r.left) ? r.left : [];
    const c = r.character || {}, l = gg.list.find((x) => x.name === name) || {};
    const k = { xml: r.xml, asc: ascName(c.class || l.class), level: c.level || l.level, league: c.league || l.league || '', noSwap: !!noSwap && !r.onlySwap, when: new Date().toISOString(), ...((r.left || []).length ? { left: r.left } : {}) };
    // (what was picked at its quests stays; not when it is a new character of that name: another class, or a lower level, which no character goes back to; 28 Dec 2026)
    const old = ggKeptAll()[name], base = (a) => { const c = S.tree.classes.find((x) => x.name === a || x.ascendancies.some((y) => y.name === a)); return c && c.name; };
    if (old && Object.keys(old.picks).length && !(k.level < old.level) && base(k.asc) === base(old.asc)) k.picks = old.picks;
    if (again && !ggKeptAll()[name]) return { gone: true };      // (deleted while it was updated: it came back, 27 Dec 2026)
    return ggKeep(name, k) ? k : { ...k, lost: true };
  }
  // (storage full: it said "kept below" all the same, and Update left the older copy there to load; 27 Dec 2026)
  const ggKept = (k, yes) => (k.lost ? ', <span class="adwarn">but not kept: the storage is full</span>' : yes);
  // a kept build: load it (no sync), grab it again, or forget it
  async function ggKeptAct(a, name) {
    const k = ggKeptAll()[name]; if (!k) return;
    if (a === 'ggkDel') { if (!confirm(`Forget the kept copy of ${name}? (Your saves are not touched; it can be grabbed again from your account.)`)) return; const all = ggRead(GG_KEPT); delete all[name]; localStorage.setItem(GG_KEPT, JSON.stringify(all)); ggPaint(); return; }
    if (a === 'ggkUpdate') {
      gg.busy = true; gg.status = `Retrieving ${esc(name)} from your account...`; ggPaint();
      try { const now = await ggGrab(name, k.noSwap, true); if (now && now.gone) gg.status = ''; else if (now) gg.status = `<span class="adok">${esc(name)} ${now.lost ? 'was grabbed, but not kept: the storage is full, so the older copy stays below</span>' : 'updated</span> (load it below)'}${ggLeft(now)}`; }
      catch (e) { gg.status = `<span class="adbad">Error importing character data, try again (${esc(e.message)})</span>`; }
      finally { gg.busy = false; ggPaint(); }
      return;
    }
    if (a === 'ggkCheck') { charCheck(name, k); return; }
    const what = { ggkTree: 'tree', ggkItems: 'items', ggkAll: 'all' }[a]; if (!what) return;
    if (what === 'tree' && S.model.alloc.size && !confirm(`Put ${name}'s passive tree on the tree? The tree on screen is replaced (Undo brings it back).`)) return;
    const keep = !!($('#ggKeep') ? $('#ggKeep').checked : ggLast().keep !== false);
    if (applyEng(k.xml, name, { what, keep, noSwap: k.noSwap, asc: k.asc, picks: k.picks })) {
      gg.status = `<span class="adok">${esc(name)} loaded from the copy grabbed ${ggWhen(k.when)}</span>${ggLeft(k)}`; ggPaint();
      if (what === 'all') charCheck(name, k);
    }
  }
  let lastCheck = null, cmpRun = 0;
  const OLD_CHECK = 'another check is asked for';      // (the one before it asks the calculator nothing more, 27 Dec 2026)
  async function charCheck(name, k, all) {
    lastCheck = { name, k, all };
    const p = $('#cmpPanel'); if (!p || !S.adv) return;
    const snap = fromEng(k.xml);
    if (!snap) { ctx.toast(`${name} is not a Path of Exile 2 build this page can read`); return; }
    if ($('#calcPanel') && $('#calcPanel').classList.contains('show')) $('#calcBtn').click();     // Build Stats steps aside
    p.innerHTML = `<button class="bpClose" data-a="cmpClose" title="Close">&#10005;</button><h3>Build check: ${esc(name)}</h3>
      <div id="cmpOut"></div>`;
    p.classList.add('show'); cmpPlace();
    const out = $('#cmpOut'), bar = S.adv.progress(out, 'right'), mine = ++cmpRun;
    try {
      let shown = null;      // (shown as soon as the main numbers are in, the slow parts added after: advisor.js showFirst, 31 Dec 2026)
      const show = (h) => (shown = shown ? shown.then(() => { if (mine === cmpRun && out.isConnected) S.adv.renew(p, () => { out.innerHTML = h; }); }) : bar.done(mine === cmpRun).then(() => { if (mine === cmpRun && out.isConnected) S.adv.reveal(p, () => { out.innerHTML = h; }); }));
      const h = await S.adv.check({ name, snap, gear: engGear(k.xml, k.noSwap), quest: questOf(k.xml, k.picks), when: ggWhen(k.when), all }, (f, w) => { if (mine !== cmpRun || !out.isConnected) throw new Error(OLD_CHECK); if (!shown) bar.step(f, w); }, show);
      await show(h);
    } catch (e) { bar.done(false); if (e.message === OLD_CHECK) return; console.error(e); if (out.isConnected) out.innerHTML = `<p class="bad">The check stopped: ${esc(e.message)}</p>`; }
  }

  // ------------------------------------------------------------------ bringing a build in (the account import)
  // a saved build code -> its equipment as [{slot, raw}], from the active item set
  function engGear(xml, noSwap) {
    const doc = new DOMParser().parseFromString(xml, 'text/xml');
    const text = new Map([...doc.querySelectorAll('Items > Item')].map((it) => [it.getAttribute('id'),
      [...it.childNodes].filter((x) => x.nodeType === 3).map((x) => x.nodeValue).join('').split('\n').map((l) => l.trim()).filter(Boolean).join('\n')]));
    const items = doc.querySelector('Items'), act = items && items.getAttribute('activeItemSet');
    const set = (act && doc.querySelector(`ItemSet[id="${act}"]`)) || doc.querySelector('ItemSet');
    return [...(set ? set.querySelectorAll('Slot') : [])]
      .filter((s) => s.getAttribute('itemId') && s.getAttribute('itemId') !== '0' && !(noSwap && / Swap$/.test(s.getAttribute('name'))))
      .map((s) => ({ slot: s.getAttribute('name'), raw: (text.get(s.getAttribute('itemId')) || '').replace(/^Rarity: RELIC$/m, 'Rarity: UNIQUE') })).filter((g) => /^Rarity:/m.test(g.raw))      // (a foil copy of a unique: its base and colour were lost, and it was asked to roll Spirit; 26 Dec 2026)
      // the runes tattooed on the body, which the calculator keeps by name (26 Dec 2026)
      .concat([...(set ? set.querySelectorAll('RuneSlot') : [])].filter((s) => (s.getAttribute('runeName') || 'None') !== 'None')
        .map((s) => ({ slot: s.getAttribute('slotName'), raw: `Rarity: NORMAL\n${s.getAttribute('runeName')}` })));
  }
  // a build code (XML, the engine's import of GGG's answer) -> the tree, the skills and the gear on the page
  // a character's quest rewards from its the calculator XML: the calculator's own quest boxes (quest...) and the
  // "Quest rewards" group the import writes from the 1.0 reward passives (engine/headless.lua questRewardsFromPassives)
  // the quests whose reward was a choice, which GGG's answer leaves open: [{ quest, options: [{ name, lines: [] }] }]
  function questAsk(doc) {
    const block = [...doc.querySelectorAll('Config > ConfigSet > CustomModifierBlock')].find((b) => b.getAttribute('title') === 'Quest rewards to pick');
    return (block ? block.textContent : '').split(/\r?\n/).map((l) => l.trim().split(' :: ')).filter((p) => p.length === 2)
      .map(([quest, rest]) => ({ quest, options: rest.split(' || ').map((o) => { const i = o.indexOf(' = '); return { name: o.slice(0, i), lines: o.slice(i + 3).split('; ').filter(Boolean) }; }) }));
  }
  const parseXml = (xml) => new DOMParser().parseFromString(xml || '', 'text/xml');
  // picks: { quest: the option's lines } (two of one quest's can share a name: Goddess of Justice), as chosen under the kept character
  function questOf(xml, picks) {
    const doc = new DOMParser().parseFromString(xml, 'text/xml');
    const inputs = {};
    for (const n of doc.querySelectorAll('Config > ConfigSet > Input')) {
      const k = n.getAttribute('name') || '';
      if (!/^quest/.test(k)) continue;
      inputs[k] = n.hasAttribute('boolean') ? n.getAttribute('boolean') === 'true' : n.hasAttribute('number') ? +n.getAttribute('number') : n.getAttribute('string');
    }
    const block = [...doc.querySelectorAll('Config > ConfigSet > CustomModifierBlock')].find((b) => b.getAttribute('title') === 'Quest rewards');
    const picked = questAsk(doc).flatMap((q) => (q.options.find((o) => picks && o.lines.join('; ') === picks[q.quest]) || { lines: q.options.reduce((a, o) => a.filter((l) => o.lines.includes(l)), q.options[0].lines) }).lines);
    const lines = [...(block ? block.textContent.split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : []), ...picked].join('\n');
    // or the reward passives of a 1.0 code, with the option picked on each (as the guide reader has it, import/pob.js)
    const specs = [...doc.querySelectorAll('Tree Spec')], spec = specs[(+((doc.querySelector('Tree') || doc.documentElement).getAttribute('activeSpec')) || 1) - 1] || specs[0];
    const had = new Map(spec ? [...spec.querySelectorAll('Overrides VariantOverride')].map((o) => [+o.getAttribute('nodeId'), +o.getAttribute('effectId')]) : []);
    const gifts = lines || !spec ? [] : (spec.getAttribute('nodes') || '').split(',').map((x) => S.model.nodes.get(+x)).filter((n) => n && n.free && !n.asc)
      .flatMap((n) => ((n.variants || []).find((v) => v.id === had.get(n.id)) || {}).stats || []);
    if (gifts.length) return { inputs: {}, lines: gifts.join('\n') };
    return Object.keys(inputs).length || lines ? { inputs, lines } : null;
  }
  function applyEng(xml, charName, { what, keep, noSwap, asc, picks }) {
    const snap = fromEng(xml);
    if (!snap) { ctx.toast(`${charName} is not a Path of Exile 2 build this page can read`); return false; }
    const done = [];
    if (what !== 'items') {
      loadSnapshot({ tree: snap.tree, level: snap.level });
      done.push(`${S.model.alloc.size} passives${S.model.jewels.size ? `, ${S.model.jewels.size} jewel${S.model.jewels.size > 1 ? 's' : ''}` : ''}, level ${snap.level}`);
    }
    if (what !== 'tree') {
      // (also when it has none: a new character, or one with everything taken off, had the skills, the gear and the quest rewards of the
      // character before it; 27 Dec 2026)
      if (S.skills) { S.skills.leaveGuide(); S.skills.setFromNames(snap.gems, engGear(xml, noSwap)); ctx.keepPlan(); restate(); done.push(snap.gems.length ? `${snap.gems.length} skills` : 'no skills'); }
      const gear = engGear(xml, noSwap);
      if (S.calc && S.calc.setMine) { const q = questOf(xml, picks); S.calc.C.gearFrom = 'mine'; S.calc.setMine(gear, q && { ...q, of: charName }, snap.weaponSet); done.push(gear.length ? `${gear.length} item${gear.length === 1 ? '' : 's'} as your own gear` : 'nothing worn'); }
    }
    if (keep) {
      addChar(charName, { cls: snap.tree.cls, asc, level: snap.level });
      const all = readSaves(), name = `${charName} (from the game, ${new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short' })})`;
      // (the character's own tree and skills, also when only one of the two is brought in: "Items and Skills" over a guide kept the guide's
      // tree under the character's name, in the place of the whole one kept that day; 26 Dec 2026)
      const s = all[name] = snapshot();
      if (what === 'items') { Object.assign(s, { tree: snap.tree, level: snap.level, cls: snap.tree.cls, asc: asc || '' }); delete s.points; delete s.plan; }
      else if (what === 'tree' && S.skills) s.skills = S.skills.rowsFrom(snap.gems, engGear(xml, noSwap));
      if (writeSaves(all)) done.push(`saved as "${name}"`);
    }
    ctx.toast(`${charName}: ${done.join(', ')}`);
    if ($('#savesPanel').classList.contains('show')) saves();
    return true;
  }
  function saveRow(n, s) {
    return `<div class="save" data-n="${esc(n)}"><div style="min-width:0;overflow-wrap:anywhere"><b>${esc(n)}</b><small>${esc(s.cls)}${s.asc ? ' / ' + esc(s.asc) : ''} &middot; level ${s.level || '?'} ${Number.isFinite(s.points) ? `&middot; ${s.points} points ` : ''}&middot; ${(s.skills || []).length} skills &middot; ${esc(+new Date(s.when) ? new Date(s.when).toLocaleDateString('sv') : '')}</small></div>
        <span><button data-a="load">Load</button><button data-a="file" title="Save this one as a file">File</button><button data-a="del" title="Delete">&#10005;</button></span></div>`;
  }
  function saves() {
    const all = readSaves(), names = Object.keys(all).sort((a, b) => (all[b].when || '').localeCompare(all[a].when || ''));
    const cur = readChars().current || '';
    // the current character's saves first, then each other character's, then those under no character
    const groups = new Map([[cur, []]]);
    for (const n of names) { const k = all[n].char || ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(n); }
    const order = [cur, ...[...groups.keys()].filter((k) => k !== cur && k).sort(), ...(cur ? [''] : [])].filter((k, i, a) => a.indexOf(k) === i);
    const list = order.map((k) => { const ns = groups.get(k) || []; if (!ns.length && k !== cur) return '';
      return `<div class="charHead">${k ? esc(k) : 'Not under a character'}${k === cur ? ' <small>(picked)</small>' : ''}</div>`
        + (ns.map((n) => saveRow(n, all[n])).join('') || '<div class="tot"><span>No saves for this character yet: load its tree, then Save.</span></div>'); }).join('');
    $('#savesPanel').innerHTML = `<div class="saveNew savesChar"><span class="ggLab">Kept under:</span><select id="charPick" title="New saves are kept under this character; its saves are listed first">
        <option value="">No character</option>${readChars().list.map((x) => `<option${x.name === cur ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}<option value="+"${X.naming ? ' selected' : ''}>New character...</option></select></div>${X.naming ? '<div class="saveNew"><input id="charName" placeholder="The new character\'s name" maxlength="40" autocomplete="off" spellcheck="false"><button data-a="charAdd">Add</button></div>' : ''}<h4>Saves (kept on this PC)</h4>
      <div class="saveNew"><input id="saveName" placeholder="Name this tree${cur ? ' (kept under ' + esc(cur) + ')' : ''}" maxlength="60" autocomplete="off" spellcheck="false"><button data-a="save">Save</button></div>
      ${list || '<div class="tot"><span>No saves yet.</span></div>'}
      <div class="saveNew"><button data-a="fileNow" title="The tree and skills as they are now, as a file">Current tree to a file</button><button data-a="open">Open a file</button><input id="saveFile" type="file" accept=".json,.build,application/json" hidden></div>
      <h4 style="margin-top:10px">Bring a build in, or take this one to the game</h4>
      <textarea id="pasteBox" placeholder="Paste a build code, the text of a .build file, or the text of a saved tree" spellcheck="false"></textarea>
      <div class="src" style="margin:2px 0 4px">Your own character: on its poe.ninja page press the button that copies a build code (it holds the tree, skills and gear), or export it from another build planner; paste it here, then Save it under the character.</div>
      <div class="saveNew"><button data-a="paste">Load what I pasted</button><button data-a="build" title="A file for the game's own Build Planner: copy it into Documents\\My Games\\Path of Exile 2\\BuildPlanner">Save for the game (.build)</button></div>`;
  }
  function download(name, obj, ext = '.poe2tree.json') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 1)], { type: 'application/json' }));
    a.download = (name.replace(/[^\p{L}\p{N}_\- ]+/gu, '').trim().replace(/\s+/g, '_') || 'tree') + ext;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  // ------------------------------------------------------------------ in and out
  // the game's Build Planner file (GGG's format, version 1): passives by their PassiveSkills id, skills by gem id
  // the effect picked on a "pick one" passive goes in the passive's note, which the game shows (24 Dec 2026: it was left out, so the
  // file did not say which banner a Bannerlord raises, and reading it back lost the pick)
  const pickName = (n, v) => (n.variants.filter((x) => x.name === v.name).length > 1 ? `${v.name} (${v.stats.join(', ')})` : v.name);
  function exportBuild() {
    const m = S.model;
    if (!m.asc) return ctx.toast("Pick an ascendancy first: the game's planner files need one");
    const colour = { Strength: 'red', Dexterity: 'green', Intelligence: 'blue' };
    const passives = [];
    for (const [id, mode] of m.eff()) {
      const n = m.nodes.get(id), item = { id: n.sid };
      if (mode) item.weapon_set = mode;
      const a = m.attr.get(id);
      if (n.kind === 'attribute' && a) item.additional_text = `<m>{<${colour[a]}>{${a} +5 is recommended}}`;
      const v = (n.variants || []).find((x) => x.id === m.choices.get(id));
      if (v) item.additional_text = `<m>{<gold>{Pick ${pickName(n, v)}}}`;
      if (m.granted.has(id)) item.additional_text = '<m>{<gold>{From an anoint or a jewel, not from a passive point}}';
      passives.push(Object.keys(item).length === 1 ? item.id : item);
    }
    const skills = []; let off = 0;
    for (const r of (S.skills ? S.skills.state().skills : [])) {
      if (!r.gem || r.gem[0] === '?') continue;
      if (r.off) { off++; continue; }      // (the file has no "off": they came back switched on, 26 Dec 2026)
      const sup = r.supports.filter((x) => x && x[0] !== '?');
      // (which beast or spectre, its weapon set and how many: in the note too, 26 Dec 2026)
      // the gem's level and quality go in its note, as the calculator writes them and fromBuildFile reads them (26 Dec 2026: all came back 20)
      skills.push({ id: r.gem, additional_text: `Level ${r.level || 20}${r.quality ? `, ${r.quality}% Quality` : ''}${/^set[123]$/.test(r.weaponSet || '') ? `, weapon set ${r.weaponSet[3]}` : ''}${r.count > 1 ? `, ${r.count} of them` : ''}${r.minion ? `, ${r.minion}` : ''}`, ...(sup.length ? { support_skills: sup } : {}) });
    }
    const name = (($('#saveName') ? $('#saveName').value.trim() : '') || `${m.cls.name} ${m.asc.name}`).slice(0, 100);
    const build = { name, author: 'made in the tree page', link: '', description: `${m.cls.name} / ${m.asc.name}, ${passives.length} passives, patch ${String(window.poe2Patch || '').replace(/\.0$/, '')}`,
      ascendancy: m.asc.id, passives };      // (the game's own id of it: an Abyssal Lich is "Witch3b"; written as "Witch3" it came back a Lich, 26 Dec 2026)
    if (skills.length) build.skills = skills;
    download(name, build, '.build');
    ctx.toast(`Saved. Copy it into Documents\\My Games\\Path of Exile 2\\BuildPlanner${m.jewels.size ? `. The file has no place for jewels: put your ${m.jewels.size} in yourself` : ''}${off ? `. ${off} skill${off > 1 ? 's' : ''} you switched off ${off > 1 ? 'are' : 'is'} not in it` : ''}`);
  }
  function fromBuildFile(j) {
    const cls = S.tree.classes.find((c) => c.ascendancies.some((a) => a.id === j.ascendancy || a.base === j.ascendancy));
    if (!cls) return null;
    const asc = cls.ascendancies.find((a) => a.id === j.ascendancy) || cls.ascendancies.find((a) => a.base === j.ascendancy);
    const bySid = new Map(S.tree.nodes.map((n) => [n.sid, n])), byPick = new Map(S.tree.nodes.flatMap((n) => (n.variants || []).map((v) => [v.sid, [n, v]])));
    const tree = { v: 1, cls: cls.name, asc: asc.id, alloc: [], attr: [], granted: [], zones: [], choices: [] };
    for (const p of j.passives || []) {
      const sid = typeof p === 'string' ? p : p.id, own = byPick.get(sid), n = bySid.get(sid) || (own && own[0]); if (!n || tree.alloc.some(([id]) => id === n.id)) continue;
      const text = (typeof p === 'object' && p.additional_text) || '';
      tree.alloc.push([n.id, (typeof p === 'object' && p.weapon_set) || 0]);
      const a = /(Strength|Dexterity|Intelligence)/.exec(text), v = own ? own[1] : (n.variants || []).find((x) => text.includes(`Pick ${pickName(n, x)}}`));
      if (v) tree.choices.push([n.id, v.id]);
      if (n.kind === 'attribute' && a) tree.attr.push([n.id, a[1]]);
      // (our own words count on any passive: a Sinister socket is given too, 24 Dec 2026; another author's "jewel" may be what to put in a socket)
      if (/anoint|jewel/i.test(text) && (n.kind === 'notable' || /not from a passive point/.test(text))) tree.granted.push(n.id);
    }
    // a gem in the file is its id, or an object with the id and a note; the calculator writes the gem's level and quality there
    // ("Level 14, 20% Quality"), on supports too (24 Dec 2026: such a support was taken for an id, and lost)
    const idOf = (x) => (typeof x === 'string' ? x : (x && x.id) || ''), said = (x) => /^Level (\d+)(?:, (\d+)% Quality)?(?:, weapon set ([123]))?(?:, (\d+) of them)?(?:, ((?:Companion|Spectre): .+))?$/.exec((x && x.additional_text) || '') || [];
    const skills = (j.skills || []).filter(idOf).map((s) => {
      const sup = (typeof s === 'object' ? s.support_skills || [] : []).map(idOf).filter(Boolean).slice(0, 5), [, level, quality, set, count, minion] = said(s);
      const sockets = Math.max(2, sup.length);
      while (sup.length < 5) sup.push(null);
      return { gem: idOf(s), level: Math.min(21, +level || 20), ...(+quality ? { quality: Math.min(23, +quality) } : {}), ...(+count > 1 ? { count: Math.min(50, +count) } : {}), ...(set ? { weaponSet: `set${set}` } : {}), ...(minion ? { minion } : {}), sockets, supports: sup };
    });
    return { tree, skills, level: X.level };
  }
  // a build code: base64, zlib, then XML with the class, the tree's node ids and the gems
  async function inflate(code) {
    const bin = Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '')), (c) => c.charCodeAt(0));
    return new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('deflate'))).text();
  }
  function fromEng(xml) {
    const doc = new DOMParser().parseFromString(xml, 'text/xml'), b = doc.querySelector('Build'), t = doc.querySelector('Tree');
    if (!b || !t) return null;
    const cls = S.tree.classes.find((c) => c.name === b.getAttribute('className'));
    if (!cls) return null;
    const ascName = b.getAttribute('ascendClassName');
    const asc = cls.ascendancies.find((a) => a.name === ascName);
    const specs = [...t.querySelectorAll('Spec')], spec = specs[(+t.getAttribute('activeSpec') || 1) - 1] || specs[0];
    if (!spec) return null;
    // (free: the campaign's quest rewards, hidden passives since 1.0, no part of the tree: they are read as quest picks, questOf. Counted
    // as 16 passives that join nothing, 26 Dec 2026)
    const ok = (id) => { const n = S.model.nodes.get(id); return n && !(n.free && !n.asc) && n.kind !== 'start' && n.kind !== 'ascstart' && n.kind !== 'mastery'; };
    const mode = new Map();
    for (const el of spec.children) {
      const w = /^WeaponSet(\d)$/.exec(el.tagName);
      if (w && el.getAttribute('nodes')) for (const x of el.getAttribute('nodes').split(',')) mode.set(+x, +w[1]);
    }
    const ids = (spec.getAttribute('nodes') || '').split(',').map(Number).filter(ok);
    // the attribute chosen on each small attribute passive (the calculator keeps them under Overrides)
    const attr = [];
    for (const o of spec.querySelectorAll('Overrides AttributeOverride'))
      for (const [key, name] of [['strNodes', 'Strength'], ['dexNodes', 'Dexterity'], ['intNodes', 'Intelligence']])
        for (const x of (o.getAttribute(key) || '').split(',')) if (x.trim() && ok(+x)) attr.push([+x, name]);
    // 1.0's "pick one effect" passives: the option picked on each
    const choices = [...spec.querySelectorAll('Overrides VariantOverride')].map((o) => [+o.getAttribute('nodeId'), +o.getAttribute('effectId')]).filter(([a, e]) => a && e && ok(a));
    const tree = { v: 1, cls: cls.name, asc: asc ? asc.id : null, alloc: [...new Set([...ids, ...[...mode.keys()].filter(ok)])].map((id) => [id, mode.get(id) || 0]), attr, granted: [], zones: [], starts: [], choices, jewels: [] };
    // the jewels in the tree's sockets, with their own lines (jewels.js); before the audit of 22 Dec 2026 they were left
    // behind, so a character's Build Stats and Build check ran without them
    const texts = new Map([...doc.querySelectorAll('Items > Item')].map((it) => [it.getAttribute('id'), [...it.childNodes].filter((x) => x.nodeType === 3).map((x) => x.nodeValue).join('').split('\n').map((l) => l.trim()).filter(Boolean).join('\n')]));
    const took = new Set(tree.alloc.map(([id]) => id)), given = [], shut = [];
    for (const so of spec.querySelectorAll('Sockets > Socket')) {
      const j = S.jewels && S.jewels.fromText ? S.jewels.fromText(texts.get(so.getAttribute('itemId'))) : null;
      if (j && took.has(+so.getAttribute('nodeId'))) { tree.jewels.push([+so.getAttribute('nodeId'), j]); given.push(...j.lines); }
      else if (j) { const n = S.model.nodes.get(+so.getAttribute('nodeId')); if (n && n.kind === 'jewel' && n.anointOnly) shut.push([n, j]); }
    }
    // what the jewels let the tree do, as the guide reader has it (tree_rules.js jewelZones, startsNamed): passives round a
    // keystone or in a ring with no path, another class's start. Without it nothing on such a tree could be refunded
    for (const [node, j] of tree.jewels) {
      const text = j.lines.join(' ').toLowerCase();
      if (/^from nothing/i.test(j.name)) {
        const k = S.tree.nodes.filter((n) => n.kind === 'keystone' && !n.asc && text.includes(n.name.toLowerCase())).sort((a, c) => c.name.length - a.name.length)[0];
        if (k) tree.zones.push(S.model.sized({ kind: 'fromNothing', node: k.id, by: node }));
      } else if (/^controlled metamorphosis/i.test(j.name)) {
        const flat = text.replace(/[^a-z]/g, ''), sizes = (S.tree.jewelRadii || []).map((r, i) => [i, r]).sort((a, c) => String(c[1].id).length - String(a[1].id).length);
        const hit = sizes.find(([, r]) => flat.includes(String(r.id).toLowerCase() + 'ring'));
        if (hit) tree.zones.push({ kind: 'ring', node, r0: hit[1].ringInner, r1: hit[1].ringOuter, size: hit[0] });
      }
      for (const l of j.lines) { const m = /from the (\w+)'s starting point/i.exec(l), w = m && ({ templar: 'druid', marauder: 'warrior' }[m[1].toLowerCase()] || m[1].toLowerCase()), c = w && S.tree.classes.find((x) => x.name.toLowerCase() === w); if (c) { if (!tree.starts.includes(c.name)) tree.starts.push(c.name); (tree.startsBy = tree.startsBy || []).push(node); } }
    }
    // notables an anoint or a jewel gives ("Allocates X"): on the tree, with no point spent
    for (const l of [...given, ...engGear(xml, false).flatMap((g) => g.raw.split('\n'))]) {
      const m = /^(?:\{[^}]*\})*Allocates (.+?)(?: \(enchant\))?$/.exec(l);
      const n = m && S.tree.nodes.find((x) => (x.kind === 'notable' || x.anointOnly) && !x.asc && x.name.toLowerCase() === m[1].trim().toLowerCase());
      if (n && !tree.granted.includes(n.id)) { tree.granted.push(n.id); if (!took.has(n.id)) { took.add(n.id); tree.alloc.push([n.id, 0]); } }
    }
    // the Sinister sockets, no passives of the tree: Voices opens them, the anointment Zarokh's Gift its own (their jewels were
    // left out, and that anointment was not known, 24 Dec 2026)
    const voices = tree.jewels.some(([, j]) => j.name === 'Voices');
    for (const [n, j] of shut) if (tree.granted.includes(n.id) || (voices && n.name !== "Zarokh's Gift")) tree.jewels.push([n.id, j]);
    // the skill set in use, not just the first one listed
    const sks = doc.querySelector('Skills'), use = sks && sks.getAttribute('activeSkillSet');
    const set = (use && [...sks.querySelectorAll('SkillSet')].find((x) => x.getAttribute('id') === use)) || doc.querySelector('Skills SkillSet') || sks;
    const gems = [], first = (sk) => { const g = sk.querySelector('Gem'); return g ? g.getAttribute('nameSpec') || g.getAttribute('skillId') || '' : ''; };
    // (one an item or passive grants, or the weapon's plain attack, is kept when it has supports in it, or they are lost: the
    // engine counts it once. Not one listed apart too, nor a granted minion; as the guide reader, import/pob.js, 24 Dec 2026)
    // (listed apart with the same supports, that is: with others it is a gem of the player's own beside the item's; 27 Dec 2026)
    const GEAR_BUFF = /^(Companion: |Spectre: )/, plain = new Set();
    const inUse = (sk) => [...sk.querySelectorAll('Gem')].filter((x) => x.getAttribute('enabled') !== 'false'), kit = (sk) => inUse(sk).map((x) => x.getAttribute('nameSpec') || x.getAttribute('skillId')).sort().join('|');
    const ownKits = new Set([...(set ? set.querySelectorAll('Skill') : [])].filter((sk) => !sk.getAttribute('source') && sk.querySelectorAll('Gem').length > 1).map(kit));
    // (and one with none that is counted in the build's damage, as the guide reader has it: The Stars Answer's 215,699, a guide's strongest
    // skill, was gone when its code was pasted here; 27 Dec 2026)
    const ownFirst = new Set([...(set ? set.querySelectorAll('Skill') : [])].filter((sk) => !sk.getAttribute('source') && sk.querySelectorAll('Gem').length > 1).map(first));
    const kept = (sk) => /^(Item:|Tree:|Default Attack$)/.test(sk.getAttribute('source')) && (inUse(sk).length > 1 ? !ownKits.has(kit(sk)) : inUse(sk).length === 1 && sk.getAttribute('includeInFullDPS') === 'true' && !ownFirst.has(first(sk))) && !GEAR_BUFF.test(first(sk));
    // a corrupted gem's level is given in two parts (level 20, corruptLevel 1): its 21 came in as 20, 11% less damage on a Spark (27 Dec 2026)
    const levelOf = (x) => Math.max(1, (+x.getAttribute('level') || 20) + (x.getAttribute('corrupted') === 'true' ? +x.getAttribute('corruptLevel') || 0 : 0));
    for (const sk of set ? set.querySelectorAll('Skill') : []) {
      // a group an item or passive grants ("source"): the calculator makes it from the item itself, so a copy here
      // counted it twice; and a group or gem the author switched off is not used (both as the guide reader, 2026-12-07)
      if ((sk.getAttribute('source') && !kept(sk)) || sk.getAttribute('enabled') === 'false') continue;
      // (nor a skill of the calculator's own, a Shrine a sceptre gives; as the guide reader, 28 Dec 2026)
      if (/^Our[A-Z]/.test(sk.querySelector('Gem')?.getAttribute('skillId') || '')) continue;
      if (sk.getAttribute('source') === 'Default Attack') {      // (listed for both weapon sets: once; with other supports in each: both)
        const k = [...sk.querySelectorAll('Gem')].map((x) => x.getAttribute('nameSpec') || x.getAttribute('skillId')).join('|');
        if (plain.has(k)) continue;
        plain.add(k);
      }
      const g = [...sk.querySelectorAll('Gem')].filter((x) => x.getAttribute('enabled') !== 'false')
        .map((x) => ({ name: x.getAttribute('nameSpec') || x.getAttribute('skillId') || '', level: levelOf(x), quality: +x.getAttribute('quality') || 0, count: +x.getAttribute('count') || 1, skill: /\/SkillGem/.test(x.getAttribute('gemId') || ''), monster: x.getAttribute('skillMinion') || '' })).filter((x) => x.name);
      // the only weapon set the author ticks for it, as skills.js has it ("set2"): without it a bow skill was worked out with the
      // staff of the other set (26 Dec 2026: Twister 8,403 -> 956). An old save has no third tick: off when one of the two is
      const on = [1, 2, 3].map((k) => sk.getAttribute('set' + k)); if ((on[2] == null || !took.has(50042)) && (on[0] === 'false' || on[1] === 'false')) on[2] = 'false';      // (ticked for everybody, and only shown with Manifold Master)
      // (not one the weapon itself gives: it is in that weapon's set anyway. One a passive or an amulet gives keeps its tick, 27 Dec 2026: a
      // Hollow Form came back 28% weaker)
      const src = sk.getAttribute('source'), ofWeapon = src && (src === 'Default Attack' || /^Weapon /.test(sk.getAttribute('slot') || ''));
      const sets = [1, 2, 3].filter((k) => on[k - 1] !== 'false'), ws = sets.length === 1 && !ofWeapon ? { weaponSet: 'set' + sets[0] } : {};
      if (g.length) gems.push({ ...ws, skill: g[0].name, supports: g.slice(1).map((x) => x.name), level: Math.min(21, g[0].level), ...(g[0].quality > 0 ? { quality: Math.min(23, g[0].quality) } : {}), ...(g[0].count > 1 ? { count: Math.min(50, g[0].count) } : {}), ...(g[0].monster && GEAR_BUFF.test(g[0].name) ? { monster: g[0].monster } : {}),
        ...(g.slice(1).some((x) => x.skill) ? { inner: Object.fromEntries(g.slice(1).filter((x) => x.skill).map((x) => [x.name, { level: Math.min(21, x.level), ...(x.quality > 0 ? { quality: Math.min(23, x.quality) } : {}), ...(x.count > 1 ? { count: Math.min(50, x.count) } : {}) }])) } : {}) });
    }
    // the weapon set the code is saved on (as import/pob.js reads it), the patch its tree is of, and what of it is gone
    const its = doc.querySelector('Items'), iset = its && ([...its.querySelectorAll('ItemSet')].find((x) => x.getAttribute('id') === its.getAttribute('activeItemSet')) || its.querySelector('ItemSet'));
    const weaponSet = iset && (iset.getAttribute('useSecondWeaponSet') === 'true' || iset.getAttribute('weaponSet') === '2') ? 2 : iset && iset.getAttribute('weaponSet') === '3' ? 3 : 1;
    const gone = (spec.getAttribute('nodes') || '').split(',').filter((x) => x && !S.model.nodes.has(+x)).length, tv = /^(\d+)_(\d+)/.exec(spec.getAttribute('treeVersion') || '');
    return { tree, gems, weaponSet, gone, patch: tv ? `${tv[1]}.${tv[2]}` : '', level: Math.max(1, Math.min(100, +b.getAttribute('level') || X.level)) };
  }
  async function importText(text, fileName) {
    text = (text || '').trim();
    if (!text) return ctx.toast('Paste something first');
    if (/^https?:/i.test(text)) return ctx.toast('Paste the build code itself, not a link: open the link and use its Copy button');
    let snap = null, what = '', xml = '';
    if (text[0] === '{') {
      const j = JSON.parse(text);
      if (j.tree && j.tree.cls) { snap = j; what = 'saved tree'; }
      else if (j.passives) { snap = fromBuildFile(j); what = 'Build Planner file'; }
    } else { xml = await inflate(text); snap = fromEng(xml); what = 'build code'; }
    if (!snap) return ctx.toast('That is not a build this page can read');
    // a build code's gear too, as the box says (it was left behind before 22 Dec 2026)
    const gear = xml ? engGear(xml, false) : [];
    if (gear.length) loadSnapshot(snap); else await loadSave(snap);
    if (snap.gems && snap.gems.length && S.skills) { S.skills.leaveGuide(); S.skills.setFromNames(snap.gems, gear); ctx.keepPlan(); restate(); }
    if (gear.length && S.calc && S.calc.setMine) S.calc.setMine(gear, questOf(xml), snap.weaponSet);
    // what the player would not see: a tree of an older patch, a file with no place for jewels, the weapon set in use
    const now = String(window.poe2Patch || '').split('.').slice(0, 2).join('.');
    const was = snap.patch && now && parseFloat(snap.patch) < parseFloat(now) ? `. It is from patch ${snap.patch}, and the tree has changed since${snap.gone ? `: ${snap.gone} of its passives are not on today's` : ''}` : '';
    const bare = what === 'Build Planner file' && S.model.unconnected([]).length ? '. The file has no place for jewels: one like From Nothing or Split Personality must be put in by hand' : '';
    const set = gear.length && snap.weaponSet > 1 && S.calc && S.calc.mineSet && S.calc.mineSet() === snap.weaponSet ? `. Worked out with weapon set ${['', 'I', 'II', 'III'][snap.weaponSet]}, as it was saved` : '';
    const unknownAttr = [...S.model.alloc.keys()].filter((id) => S.model.nodes.get(id).kind === 'attribute' && !S.model.attr.get(id)).length;
    ctx.toast(`Loaded the ${what}${fileName ? ' ' + fileName : ''}: ${S.model.alloc.size} passives${gear.length ? `, ${gear.length} item${gear.length === 1 ? '' : 's'} as your own gear` : ''}${unknownAttr ? `, ${unknownAttr} attribute passives left for you to choose` : ''}${was}${lost(snap)}${bare}${set}`);
  }

  $('#savesPanel').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-a]'); if (!b) return;
    const row = b.closest('.save'), n = row && row.dataset.n, all = readSaves(), a = b.dataset.a;
    if (a === 'save') {
      let name = $('#saveName').value.trim(); if (!name) return ctx.toast('Give it a name first');
      // another character's save of that name stays: saves are kept by name, and the second character's took the first's place (25 Dec 2026)
      const cur = readChars().current || '';
      if (all[name] && (all[name].char || '') !== cur) name = `${name} (${cur || 'no character'})`;
      if (all[name] && !confirm(`Replace the save called "${name}"?`)) return;
      all[name] = snapshot(); if (!writeSaves(all)) return; ctx.toast(`Saved "${name}"${all[name].char ? ' under ' + all[name].char : ''}`);
      if (all[name].char) addChar(all[name].char, { cls: all[name].cls, asc: all[name].asc, level: all[name].level });
      saves();
    } else if (a === 'load') {
      if (S.model.alloc.size && !confirm(`Load "${n}"? The tree on screen is replaced (Undo brings it back).`)) return;
      loadSave(all[n]).then(() => ctx.toast(`Loaded "${n}"${lost(all[n])}${guideNow(all[n])}${all[n].plan || !S.calc || S.calc.C.gearFrom !== 'build' ? '' : '. It holds no gear: bring yours in with Character Import, or paste it into Build Stats'}`));
    } else if (a === 'del') { if (confirm(`Delete the save called "${n}"?`)) { delete all[n]; writeSaves(all); saves(); } }
    else if (a === 'file') download(n, { name: n, ...all[n] });
    else if (a === 'fileNow') download(`${S.model.cls.name} ${S.model.asc ? S.model.asc.name : ''}`, { name: '', ...snapshot() });
    else if (a === 'open') $('#saveFile').click();
    else if (a === 'paste') importText($('#pasteBox').value).catch((err) => { console.error(err); ctx.toast('Could not read that'); });
    else if (a === 'build') exportBuild();
    else if (a === 'charAdd') nameChar();
  });
  $('#savesPanel').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'saveName') { e.preventDefault(); const b = $('#savesPanel button[data-a="save"]'); if (b) b.click(); } });
  // a new character's name is typed in the panel: the program's window has no prompt() box, so nothing happened there
  function nameChar() {
    const v = ($('#charName') ? $('#charName').value : '').trim().slice(0, 40);
    if (!v) return ctx.toast('Give it a name first');
    X.naming = false; addChar(v); saves();
  }
  $('#savesPanel').addEventListener('keydown', (e) => { if (e.target.id === 'charName' && e.key === 'Enter') { e.preventDefault(); nameChar(); } });
  $('#savesPanel').addEventListener('change', async (e) => {
    if (e.target.id !== 'saveFile' || !e.target.files[0]) return;
    const file = e.target.files[0];
    try {
      await importText(await file.text(), file.name);
    } catch (err) { ctx.toast('That file is not a saved tree'); }
    e.target.value = '';                                       // (or the same file, opened a second time, does nothing: no change to tell of; 26 Dec 2026)
  });
  $('#savesBtn').onclick = () => { const on = $('#savesPanel').classList.toggle('show'); $('#totalsPanel').classList.remove('show'); charAside(on); if (on) { saves(); charPlace(); } };
  if ($('#charPanel')) {
    $('#charPanel').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-a]'); if (!b) return;
      const a = b.dataset.a;
      if (a === 'ggAuth') { gg.status = 'Logging in...'; gg.mode = 'LOGGINGIN'; ggPaint();
        ggQ('login', { method: 'POST' }).then((r) => { if (!r.ok) { gg.mode = 'AUTHENTICATION'; gg.status = `<span class="adbad">Authentication failed: ${esc(r.error)}</span>`; ggPaint(); return; } gg.url = r.url; ggWait(); })
          .catch((err) => { gg.mode = 'AUTHENTICATION'; gg.status = `<span class="adbad">${esc(err.message)}</span>`; ggPaint(); }); return; }
      if (a === 'ggLogout') { localStorage.removeItem(GG_LIST); ggQ('logout', { method: 'POST' }).catch(() => 0).then(() => { localStorage.removeItem(GG_LIST); gg.mode = 'AUTHENTICATION'; gg.list = []; gg.status = '<span class="adwarn">Not authenticated</span>'; ggPaint(); }); return; }
      if (a === 'ggStart') { ggList(); return; }
      if (a === 'calcOpen') { $('#calcBtn').click(); return; }
      if (a === 'gearUse' && S.calc) { S.calc.C.gearFrom = 'mine'; S.calc.gearChanged(); S.calc.otherGear(); S.calc.run(true); return; }
      if (a === 'gearStats') { if (!$('#calcPanel').classList.contains('show')) $('#calcBtn').click(); return; }
      if (a === 'ggTree' || a === 'ggItems' || a === 'ggAll') { ggImport({ ggTree: 'tree', ggItems: 'items', ggAll: 'all' }[a]); return; }
      if (a === 'ggCheck') { ggImport('all', true); return; }
      if (a.startsWith('ggk')) { const n = ($('#ggkPick') || {}).value; if (n) ggKeptAct(a, n).catch((err) => { console.error(err); ctx.toast('That did not work'); }); return; }
    });
    $('#charPanel').addEventListener('change', (e) => {
      if (e.target.id === 'ggLeague') { gg.league = e.target.value; ggPaint(); return; }
      if (e.target.id === 'ggPick') { gg.pick = e.target.value; ggSeen(); return; }
      // (kept at once: another league picked, or Refresh, put them back as they were at the last import, 28 Dec 2026)
      if (e.target.id === 'ggSwap' || e.target.id === 'ggKeep') { try { localStorage.setItem(GG_LAST, JSON.stringify({ ...ggLast(), [e.target.id === 'ggSwap' ? 'noSwap' : 'keep']: e.target.checked })); } catch { /* storage full: until the next import */ } ggSeen(); return; }
      if (e.target.id === 'ggkPick') { gg.kept = e.target.value; ggPaint(); return; }
      if (e.target.dataset.questpick) pickQuest(e.target.dataset.questpick, e.target.value);
    });
    // the same lists in the right-hand Build check, which is then done again, and in Build Stats
    for (const id of ['#cmpPanel', '#calcPanel']) if ($(id)) $(id).addEventListener('change', (e) => {
      const d = e.target.dataset; if (!d.questpick) return;
      pickQuest(d.questpick, e.target.value, d.questof);
      const k = ggKeptAll()[d.questof]; if (id === '#cmpPanel' && k && lastCheck && lastCheck.name === d.questof) charCheck(d.questof, k, lastCheck.all);
    });
    // a character put on the page by an earlier version: its rewards read again, without a new sync
    setTimeout(() => { const q = S.calc && S.calc.C.mineQuest, k = q && ggKeptAll()[q.of]; if (k) S.calc.setQuest({ ...questOf(k.xml, k.picks), of: q.of }); }, 0);
    $('#savesPanel').addEventListener('change', (e) => {
      if (e.target.id !== 'charPick') return;
      const v = e.target.value;
      X.naming = v === '+';
      if (!X.naming) { const c = readChars(); c.current = v; writeChars(c); }
      saves();
      if (X.naming) $('#charName').focus();
    });
    // always on; the Character and Build Stats buttons under the tree go (Build Stats is in the window now)
    if ($('#charBtns')) $('#charBtns').style.display = 'none';
    setTimeout(() => charOpen(true), 0);
    // the window's Build Stats button shows whether Build Stats is open
    $('#calcBtn').addEventListener('click', () => setTimeout(() => { const b = $('#charPanel [data-a="calcOpen"]'); if (b) b.classList.toggle('on', $('#calcPanel').classList.contains('show')); }, 0));
  } else if ($('#charBtn')) $('#charBtn').style.display = 'none';

  record(); buttons();
  return { record, restate, hud, undo, redo, setLevel, totals, guideJewels, guideRows, snapshot, loadSnapshot, importText, exportBuild, fromBuildFile, fromEng, questAskHtml, X };
}

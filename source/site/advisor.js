
import { study, fromSkills, plan, tagsOf, buildWords, unusedPassives, itemOf } from './generator.js';
import { itemLines as textLines } from './item_text.js';
import { compare } from './characters.js';
import { gearGaps, offSkills, weakWeapon, brokenBy, takerOf, attributeShort, ailmentsMoved, resMissing, resCap, runsDry, notCounted, saidAs, chaosImmune, ELE, aboveLevel } from './gear_gaps.js';
import { toughness, resLost } from './wear_it.js';
import { wornSet, inSet, wrongWeapon, anOr, itemsByName } from './worn_set.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = (v) => (v == null || isNaN(v) ? '-' : Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(1) + 'm' : Math.abs(v) >= 1e4 ? Math.round(v / 1e3) + 'k' : Math.round(v).toLocaleString('en'));
const secs = (s) => (!isFinite(s) ? 'never' : s < 1 ? 'under 1 s' : s < 90 ? `${s.toFixed(s < 10 ? 1 : 0)} s` : s < 3600 ? `${(s / 60).toFixed(1)} min` : 'over an hour');
// what a passive is for and what the build uses (buildWords, unusedPassives) come from generator.js, shared with the tree maker
const ELEMENTS =['Fire', 'Cold', 'Lightning', 'Chaos'];
const TIERS = [[1, 65], [6, 70], [11, 75], [16, 80]];
const ENG_RES = { None: [0, 0], Boss: [30, 0], Pinnacle: [50, 0], Uber: [50, 0] };   // the calculator's enemy settings (ConfigOptions.lua)

let MON = null, ITEMS = null;
// (a failed read is not kept: the next check asks again)
const monsters = () => (MON ||= fetch('data/monsters.json').then((r) => r.json()).catch((e) => { MON = null; throw e; }));
const itemdb = () => (ITEMS ||= fetch('data/itemdb.json').then((r) => r.json()).then((j) => itemsByName(j.items)).catch(() => { ITEMS = null; return new Map(); }));

export function boxes(html) {
  const t = document.createElement('template'), out = document.createElement('div'); t.innerHTML = html;
  let box = null;
  for (const el of [...t.content.childNodes]) {
    const head = el.nodeType === 1 && (el.tagName === 'H4' || el.classList.contains('adHead'));
    if (head) {
      box = document.createElement('section'); box.className = 'ckBox'; out.append(box);
      const top = document.createElement('div'); top.className = 'ckTop'; top.append(el); box.append(top);
    } else if (el.nodeType === 1 && el.classList.contains('nearBox')) { box = null; out.append(el); } else (box || out).append(el);
  }
  for (const b of out.querySelectorAll(':scope > .ckBox')) {
    const n = (l) => b.querySelectorAll(`span.ad${l}`).length, bad = n('bad'), warn = n('warn'), ok = n('ok');
    const lvl = bad ? 'bad' : warn ? 'warn' : ok ? 'ok' : '';
    if (!lvl) continue;
    b.classList.add(`ck-${lvl}`);
    if (b.querySelector('.adHead')) continue;          // (the summary's own words are the count)
    const s = document.createElement('b'); s.className = 'ckSay';
    s.textContent = bad ? `${bad} to fix${warn ? `, ${warn} to look at` : ''}` : warn ? `${warn} to look at` : 'All good';
    b.querySelector('.ckTop').append(s);
  }
  return out.innerHTML;
}
const mark = (lvl) => `<span class="ad${lvl}">${{ ok: '&#10003;', warn: '!', bad: '&#10007;' }[lvl]}</span>`;

const CHK_TIME = 'poe2chkSecs';
export function progress(el, side) {
  let times = {}; try { times = { ...JSON.parse(localStorage.getItem(CHK_TIME) || '{}') }; } catch { /* none yet */ }
  const guess = times[side] > 0 ? +times[side] : side === 'right' ? 4 : 2, t0 = performance.now();
  el.innerHTML = '<div class="chkProg"><div class="chkBar"><i></i></div><div class="chkMsg"><span>Starting</span><b>0.0 s</b></div></div>';
  const bar = el.querySelector('.chkBar i'), words = el.querySelector('.chkMsg span'), clock = el.querySelector('.chkMsg b');
  let share = 0;
  const paint = () => {
    const t = (performance.now() - t0) / 1000;
    // by the clock: about three quarters full at the last check's time, then slower, never past 90% until it is done
    const byTime = 0.9 * (1 - Math.exp(-1.6 * t / guess));
    bar.style.width = `${(Math.min(0.97, Math.max(share, byTime, 0.02)) * 100).toFixed(1)}%`;
    clock.textContent = `${t.toFixed(1)} s`;
  };
  const timer = setInterval(paint, 100);
  paint();
  return {
    step(f, w) { share = Math.max(share, f); if (w) words.textContent = w; paint(); },
    done(ok = true) {
      clearInterval(timer);
      if (!ok) return Promise.resolve();
      paint();
      bar.style.width = '100%';
      words.textContent = 'Done';
      times[side] = Math.round((performance.now() - t0) / 100) / 10;
      try { localStorage.setItem(CHK_TIME, JSON.stringify(times)); } catch { /* storage full: guess again next time */ }
      return new Promise((r) => setTimeout(r, 650));        // the bar takes 0.3 s to fill, then shows full a moment
    },
  };
}
// put the finished check in its window and let the window grow from the progress bar's size to its full height, as the
// Items page's drop-downs slide open
export function reveal(panel, fill) {
  const h0 = panel.getBoundingClientRect().height;
  fill();
  const max = parseFloat(getComputedStyle(panel).maxHeight);
  const h1 = Math.min(panel.scrollHeight + 2, isFinite(max) ? max : Infinity);
  if (!(h1 > h0 + 4) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  panel.style.height = `${h0}px`; panel.style.overflow = 'hidden';
  void panel.offsetHeight;
  panel.style.transition = 'height .45s ease';
  panel.style.height = `${h1}px`;
  let ended = false;
  const end = () => { if (ended) return; ended = true; panel.removeEventListener('transitionend', end); panel.style.height = ''; panel.style.overflow = ''; panel.style.transition = ''; };
  panel.addEventListener('transitionend', end, { once: true });
  setTimeout(end, 600);
}

export function initAdvisor({ S, fitBuildPanel }) {
  const btn = document.querySelector('#advOpen'), p = document.querySelector('#advPanel');
  if (!btn || !p) return null;
  const close = () => p.classList.remove('show');
  const HEAD = '<button class="bpClose" title="Close">&#10005;</button><h3>Build check</h3>';
  // run the check and draw it; a newer run (another build picked meanwhile) wins
  let runNo = 0;
  const run = () => {
    const no = ++runNo;
    p.innerHTML = HEAD + '<div class="chkWait"></div>';
    fitBuildPanel();
    const bar = progress(p.querySelector('.chkWait'), 'left');
    // (closed, or another step picked meanwhile: it asks the calculator nothing more. Six steps gone through quickly were six whole checks, 27 Dec 2026)
    let shown = null;
    const put = (h) => { p.innerHTML = HEAD + h; fitBuildPanel(); };
    const show = (h) => (shown = shown ? shown.then(() => { if (no === runNo) renew(p, () => put(h)); }) : bar.done(no === runNo).then(() => { if (no === runNo) reveal(p, () => put(h)); }));
    check(null, (f, w) => { if (no !== runNo || !p.classList.contains('show')) throw new Error('not looked at any more'); if (!shown) bar.step(f, w); }, show)
      .then(show)
      .catch((e) => { bar.done(false); if (no === runNo && p.classList.contains('show')) p.innerHTML += `<p class="bad">The check stopped: ${esc(e.message)}</p>`; });
  };
  btn.onclick = () => {
    if (p.classList.contains('show')) { close(); return; }
    for (const id of ['#buildPanel', '#skillList', '#genPanel']) document.querySelector(id)?.classList.remove('show');
    p.classList.add('show'); run();
  };
  let soon = 0;
  const refresh = () => { if (!p.classList.contains('show')) return; clearTimeout(soon); soon = setTimeout(run, 350); };
  p.addEventListener('click', (e) => {
    if (e.target.closest('.bpClose')) close();
    const a = e.target.closest('[data-node]');
    if (a && S.goNode) { e.preventDefault(); S.goNode(a.dataset.node); }
  });
  function pageSource() {
    const m = S.model;
    // which tree: a picked build's stage that is not on the tree yet is checked as the stage (its skills are already the
    // build's); otherwise the tree as allocated. "Not on the tree yet": under 80% of the stage's passives allocated
    const pl = S.plan && S.plan.b.stages ? S.plan.b.stages[S.plan.i] : null;
    let eff = m.eff(), useStage = false;
    if (pl) {
      const ids = pl.alloc.filter(([id]) => m.nodes.has(id));
      // (only while the tree on the page is that step's, or empty: a tree of your own made over a guide was never looked at, 26 Dec 2026)
      useStage = ids.length > 0 && (!m.alloc.size || S.treeOf === `${S.plan.b.slug}|${S.plan.i}`) && ids.filter(([id]) => eff.has(id)).length / ids.length < 0.8;
      if (useStage) eff = new Map(ids);
    }
    const req = S.calc ? { ...S.calc.request(), command: undefined } : null;      // (a Command looked at in Build Stats is not what the build does by itself)
    if (req && useStage) { req.alloc = pl.alloc; req.attr = pl.attr || []; req.jewels = pl.jewels || []; req.variants = Object.entries(pl.choices || {}).map(([k, v]) => [+k, v]); }     // the engine on the same tree
    // passives picked on the tree and not applied yet: the passives here were counted with them and the engine's numbers without (27 Dec 2026)
    const waiting = !useStage && m.pendingAdd.size + m.pendingRemove.size > 0;
    if (req && waiting) {
      req.alloc = [...eff]; req.variants = [...m.choices].filter(([id]) => eff.has(id));
      if (pl && S.treeOf === `${S.plan.b.slug}|${S.plan.i}`) req.jewels = [...(req.jewels || []), ...(pl.jewels || []).filter((j) => eff.has(j.node) && !(req.jewels || []).some((x) => x.node === j.node))];
    }
    // (or none: "none" left on under Gear in Build Stats took every item off the guide; and the weapon set was the character's: 27 Dec 2026)
    if (req && pl && S.calc.C.gearFrom !== 'build') { req.gear = pl.gear || []; req.squireGear = pl.squireGear; req.quest = pl.quest; req.weaponSet = pl.weaponSet > 1 ? pl.weaponSet : 1; req.config = { ...S.calc.stepConfig(pl), ...S.calc.configFor(false) }; }      // a picked guide build: its own gear and quest picks, not a character's
    return {
      m, eff, req, ...(useStage ? { granted: pl.granted || [], choices: pl.choices || {} } : {}), rows: S.skills ? S.skills.state().skills : [], jewels: (!useStage && S.treeOf !== `${S.plan && S.plan.b.slug}|${S.plan && S.plan.i}` ? (req && req.jewels) : pl && pl.jewels) || [],      // (a tree brought in over the picked guide has its own)
      problems: S.skills && S.skills.problems ? S.skills.problems() : [], exclude: pl ? S.plan.b.slug : undefined,
      // (a campaign step was measured as the page's level, 100: "tier 16 rare in 15.0 min" was the first thing to fix in Act 1, 28 Dec 2026)
      levels: pl && (useStage || S.treeOf === `${S.plan.b.slug}|${S.plan.i}`) ? StepLevels.step(pl.title) : null,
      // (passives taken that join up with no start: a synced character has none, the game sees to it)
      loose: () => { if (!useStage) return m.unconnected([], eff); const t = new S.model.constructor(S.tree); t.load(S.stepTree(S.plan.b, pl)); return t.unconnected([]); },
      note: (pl ? `<p class="apNote">${useStage ? 'Checking the picked build' : 'Checking your tree, from'}: <b>${esc(S.plan.b.name || S.plan.b.slug)}</b>, ${esc(StepLevels.shown(pl))}${useStage ? ' (not allocated yet: press Allocate to put it on your tree)' : ''}.</p>` : '') + (waiting ? '<p class="apNote">The changes on your tree that you have not applied yet are counted in, as if you had pressed Apply.</p>' : ''),
    };
  }
  // a synced character: { name, snap (extras.js fromEng: tree, gems, level), gear (engGear: [{slot, raw}]), when }
  function charSource({ name, snap, gear, quest, when }) {
    const m = new S.model.constructor(S.tree); m.load(snap.tree);
    // the character's own jewels, quest rewards and picked effects (audit, 22 Dec 2026: its jewels were left out, and the
    // other two came from whatever was on the page)
    const jewels = S.jewels && S.jewels.forEngine ? S.jewels.forEngine(m.jewels) : [];
    const rows = S.skills && S.skills.rowsFrom ? S.skills.rowsFrom(snap.gems, gear) : [];
    const base = S.calc ? S.calc.request() : null;      // the engine settings (enemy, options) are the page's; the build is the character's
    // (nor a version picked under Main skill: the character's Spark was counted as the kind picked for the guide's, 28 Dec 2026)
    // (but the resistance penalty picked for a guide's campaign step is that step's: it took 50% off a level 90's, 26 Dec 2026)
    const { resistancePenalty: pen, ...set } = S.calc ? S.calc.configFor(true) : {}, hand = pen != null && !S.calc.C.penaltyOf;
    // still in the campaign: the penalty of the act its level belongs to (a level 20 was told its resistances are 60% lower than they are, 27 Dec 2026)
    const act = !hand && globalThis.StepLevels ? StepLevels.ACTS.find((a) => snap.level <= a.to) : null;
    const config = hand ? { ...set, resistancePenalty: pen } : act ? { ...set, resistancePenalty: act.penalty } : set;
    const req = base && { ...base, config, cls: m.cls.name, asc: m.asc ? m.asc.id : '', ascName: m.asc ? m.asc.name : 'None', level: snap.level,
      alloc: snap.tree.alloc, attr: snap.tree.attr, gear, mainSkill: undefined, mainGroup: undefined, mainActive: undefined, command: undefined, parts: undefined, jewels, variants: [...m.choices], quest: quest || undefined,
      weaponSet: snap.weaponSet > 1 && gear.some((g) => g.slot === inSet('Weapon 1', snap.weaponSet)) ? snap.weaponSet : wornSet(gear),
      skills: rows.map((r) => ({ gem: r.gem, level: r.level, supports: (r.supports || []).filter(Boolean), off: false, ...(r.quality ? { quality: r.quality } : {}), ...(r.count > 1 ? { count: r.count } : {}), ...(r.weaponSet ? { weaponSet: r.weaponSet } : {}), ...(r.inner ? { inner: r.inner } : {}), ...(r.minion ? { minion: r.minion, ...(r.monster ? { monster: r.monster } : {}) } : {}) })) };
    return {
      m, eff: m.eff(), req, rows, jewels, exclude: undefined,
      problems: S.skills && S.skills.problemsOf ? S.skills.problemsOf(rows) : [],
      note: `<p class="apNote">Checking <b>${esc(name)}</b> as grabbed from your account${when ? ` (${esc(when)})` : ''}: level ${snap.level}, ${m.alloc.size} passive${m.alloc.size === 1 ? '' : 's'}, ${rows.length} skill${rows.length === 1 ? '' : 's'}, ${gear.length} item${gear.length === 1 ? '' : 's'}.${act ? ` Resistances are counted as in Act ${act.act}, where characters of that level are (${act.penalty ? `${act.penalty}%` : 'no penalty yet'}; it is -60% after the campaign).` : ''} Your tree on the left is not touched.</p>`,
    };
  }

  const dpsOf = (o) => Math.max(0, ...Object.keys(o).filter((k) => /^_skilldps\d+$/.test(k)).map((k) => String(o[k]).split('|'))
    .filter(([n, v]) => n && +v > 0 && !/^best /i.test(n)).map(([, v]) => +v), o.FullDPS || 0, o.TotalDPS || 0, o['Minion.TotalDPS'] || 0);
  // each attribute by itself: 227 less Dexterity short and 143 more Intelligence short is not "fixes 84 of your shortfall" (27 Dec 2026)
  const attrShort = (o, k) => Math.max(0, (o['Req' + k] || 0) - (o[k] || 0));
  const spiritShort = (o) => Math.max(0, -Math.min(o.SpiritUnreserved || 0, o.SpiritUnreservedOther ?? 0));      // (the weapon set with the least left)
  // can this be held beside that weapon: the calculator's own rule (ItemsTab IsItemValidForSlot); classes as in itemdb.json, '' = not known
  function together(main, off, item, names) {
    if (!main || !off) return true;
    if (main === 'Bow') return off === 'Quiver' || (off === 'Wand' && names.has('Arcane Archery'));
    if (main === 'Talisman') return off === 'Sceptre' && !item.unique && names.has('Lord of the Wilds');
    if (main === 'Staff') return off === 'Focus' && names.has('Instruments of Power');
    const giant = names.has("Giant's Blood"), big = (c) => /^Two Hand/.test(c);
    if (/^(Quarterstaff|Crossbow)$/.test(main) || (big(main) && !giant)) return false;
    return /Shield$|^(Targe|Buckler|Focus|Sceptre)$/.test(off) || (/^(One Hand|Dagger|Flail|Claw)/.test(off) && !/^(Wand|Sceptre)$/.test(main)) || (giant && /^(One|Two) Hand/.test(off));
  }
  async function gearTest(req, oBase, sw, ask) {
    let o0 = oBase, tried = null;
    const db = await itemdb(), names = new Set((req.alloc || []).map(([id]) => (S.model.nodes.get(id) || {}).name)), kind = (g) => (g && itemOf(db, g) || {}).c || '';
    // (two uniques give the keystone while worn, by their own lines: 31 Dec 2026)
    if ((req.gear || []).some((g) => /\b(?:Treefingers|The Bringer of Rain)\b/.test(`${g.name || ''} ${g.raw || ''}`))) names.add("Giant's Blood");
    for (const p of [...sw.pairs]) {
      if (!/^Weapon 2/.test(p.at)) continue;
      const at = p.at.replace('Weapon 2', 'Weapon 1'), mine = (req.gear || []).find((g) => g.slot === at), main = sw.pairs.find((q) => q.at === at);
      if (mine ? together(kind(mine), kind(p.gi), p.gi, names) : kind(p.gi) !== 'Quiver') continue;
      if (main) main.also = p;
      sw.pairs.splice(sw.pairs.indexOf(p), 1);
    }
    try {
      const j = await ask({ page: req, swaps: sw.pairs.map((p) => ({ ...p.gi, slot: p.at })) });
      if (j.ok) { o0 = j.out; tried = j.swaps || null; }
    } catch { /* keep the first answer */ }
    const rows = [], better = [], card = (slot, vd, lvl, say, who, rest) => `<div class="gtCard gt-${vd}"><div class="gtTop">${lvl ? mark(lvl) : ''}<b class="gtSlot">${esc(slot)}</b><span class="vd vd-${vd}">${say}</span></div><div class="gtWho">${who}</div>${rest}</div>`;
    for (const [n, p] of sw.pairs.entries()) {
      let o = tried && !p.also && tried[n] && !tried[n]._error ? tried[n] : null;
      // an engine from before this (a server not yet restarted) answers without them: one whole calculation each
      if (!tried || p.also) {
        const gear = (req.gear || []).filter((g) => g.slot !== p.at && !(p.also && g.slot === p.also.at)).concat([{ ...p.gi, slot: p.at }], p.also ? [{ ...p.also.gi, slot: p.also.at }] : []);
        try { const j = await ask({ ...req, gear }); if (j.ok) o = j.out; } catch { /* no answer */ }
      }
      const named = (gi) => `<b class="r-${gi.unique ? 'unique' : 'rare'}">${esc(gi.name)}</b>${gi.unique ? '' : ' <small>(rare)</small>'}`, theirs = `the guide's ${named(p.gi)}${p.also ? ` with ${named(p.also.gi)} beside it` : ''}`;
      const yours = p.it ? `your <b class="r-${esc(p.it.rarity)}">${esc(p.it.name)}</b>` : 'your empty slot';
      if (!o) { rows.push([3, card(p.slot, 'same', '', 'Not tested', `The ${theirs.slice(4)}`, `<div class="gtMore">${tried && tried[n] && tried[n]._error && /cannot be held/.test(tried[n]._error) ? esc(tried[n]._error) : 'The engine could not work it out'}.</div>`)]); continue; }
      const pct = (a, b) => (b > 0 ? (a - b) / b : 0);
      const dD = pct(dpsOf(o), dpsOf(o0)), dP = toughness(o0, o), dG = resLost(o0, o);       // (effective health and resistance points: wear_it.js)
      const moved = ['Str', 'Dex', 'Int'].map((k) => attrShort(o, k) - attrShort(o0, k)), dA = moved.reduce((s, x) => s + Math.max(0, x), 0), dF = moved.reduce((s, x) => s + Math.max(0, -x), 0), dS = spiritShort(o) - spiritShort(o0);
      const fromTo = (a, b) => (num(a) === num(b) ? [a, b].map((v) => Math.round(v).toLocaleString('en')) : [num(a), num(b)]).join(' &rarr; ');      // (never "10k to 10k")
      const sign = (x) => `${x > 0 ? '+' : '&minus;'}${Math.abs(Math.round(x * 100))}%`;
      const bits = o._drop ? ['what you hold in your off hand comes off'] : [];
      // (a level 40 character was told a bow for level 77 is better, and nothing said that it cannot wear it: 27 Dec 2026)
      const need = Math.max(0, ...[p, p.also].map((x) => (x && +(itemOf(db, x.gi) || {}).lv) || 0)), early = need > (req.level || 100);
      if (early) bits.push(`you can wear it from level ${need}, and you are level ${req.level}`);
      const cells = [], cell = (what, how, up) => cells.push(`<span class="gtWhat">${what}</span><span class="${up ? 'gtUp' : 'gtDown'}">${how}</span>`);
      if (Math.abs(dD) >= 0.01) cell('Damage', sign(dD), dD > 0);
      if (Math.abs(dP) >= 0.01) cell('Effective health', sign(dP), dP > 0);
      if (Math.round(o.Life || 0) !== Math.round(o0.Life || 0)) cell('Life', fromTo(o0.Life || 0, o.Life || 0), (o.Life || 0) > (o0.Life || 0));
      if (Math.round(o.EnergyShield || 0) !== Math.round(o0.EnergyShield || 0)) cell('Energy shield', fromTo(o0.EnergyShield || 0, o.EnergyShield || 0), (o.EnergyShield || 0) > (o0.EnergyShield || 0));
      for (const e of ELE) {
        const a = o0[e + 'Resist'], b = o[e + 'Resist'];
        if (a !== b) cell(`${e} resistance`, `${a}% &rarr; ${b}%`, b > a);
      }
      if (o.ChaosResist !== o0.ChaosResist && !(chaosImmune(o) && chaosImmune(o0))) cell('Chaos resistance', `${o0.ChaosResist}% &rarr; ${o.ChaosResist}%`, o.ChaosResist > o0.ChaosResist);
      // (boots that make you a quarter slower were "better" with not a word on it; "Wear it or not" says it: 27 Dec 2026)
      const ms = (x) => x.EffectiveMovementSpeedMod, dM = ms(o) != null && ms(o0) > 0 ? ms(o) / ms(o0) - 1 : 0;
      if (Math.abs(dM) >= 0.01) cell('Movement speed', sign(dM), dM > 0);
      if (dA > 0) bits.push(`${dA} short on attributes (a gem or item would stop working)`);
      if (dF > 0) bits.push(`fixes ${dF} of your attribute shortfall`);
      if (dS > 0) bits.push(`${dS} Spirit short (a buff or minion would stop)`); else if (dS < 0) bits.push(`fixes ${-dS} of your Spirit shortfall`);
      const ail = ailmentsMoved(o0, o);
      for (const a of ail.lost) bits.push(`your main skill <b>no longer ${a}s</b> (what that adds, and passives that need it, is not in the damage)`);
      for (const a of ail.gained) bits.push(`your main skill now ${a}s`);
      const gain = dD > 0.03 || dP > 0.03 || dG < 0 || dF > 0 || dS < 0, loss = dD < -0.03 || dP < -0.03 || dG > 0 || dA > 0 || dS > 0 || dM < -0.03 || ail.lost.length > 0;
      const [k, lvl, say, vd] = gain && !loss && early ? [1, 'warn', `better, from level ${need}`, 'trade'] : gain && !loss ? [0, 'warn', 'the guide\'s is better', 'get']
        : gain && loss ? [1, 'warn', 'a trade-off', 'trade'] : loss ? [2, 'ok', 'keep yours', 'keep'] : [2, 'ok', 'about the same', 'same'];
      if (k === 0) better.push(p.slot);
      const cap = (s) => s[0].toUpperCase() + s.slice(1);
      rows.push([k, card(p.slot, vd, lvl, cap(say), `${cap(yours)} <span class="gtTo">&rarr;</span> ${theirs}`, (cells.length ? `<div class="gtNums">${cells.join('')}</div>` : '')
        + (bits.length ? `<div class="gtMore">${bits.map((x) => `<div>${cap(x)}.</div>`).join('')}</div>` : cells.length ? '' : '<div class="gtMore">No change to your numbers.</div>'))]);
    }
    const html = `<h4>Your gear against the guide's, tested in the engine</h4><p class="src">Each of your items that is not like ${esc(sw.guide)}'s ("${esc(sw.stage)}") `
      + 'is swapped for the guide\'s, everything else kept, and the engine works your damage and defences out again. The guide\'s rares are at their best rolls, so one you find will usually be a little lower.</p>'
      + `<div class="gtList">${rows.sort((a, b) => a[0] - b[0]).map((r) => r[1]).join('')}</div>`;
    return { html, better };
  }

  // ---- supports that do nothing in the build being checked (support_works.js, loaded once) ----
  let swReady = null;
  const swLoad = () => swReady || (swReady = (async () => {      // (a failed read is not kept: the next check asks again)
    if (!window.SupportWorks) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'support_works.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
    const j = (p) => fetch(p).then((r) => r.json());
    const gems = (S.skills && S.skills.G.data) || await j('data/gems.json'), tree = S.tree, needs = await j('data/support_needs.json');      // (the page has the gems and the tree: 5 MB were read and kept once more, 27 Dec 2026)
    window.SupportWorks.init({ gems, tree, needs });
    if (!window.PassiveWorks) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'passive_works.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
    window.PassiveWorks.init({ gems, tree, needs });
    if (!window.TriggerCompare) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'trigger_compare.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
    window.TriggerCompare.init({ gems, tree });
    return window.SupportWorks;
  })().catch((e) => { swReady = null; throw e; }));
  // an item as the rules read it: its name, base, slot and lines (a guide's item has them; one from the calculator or the
  // game is its text: "Rarity: Unique", then the name, then the base for a rare or unique, then the lines)
  function itemLines(g) {
    // (its runes and the calculator text too: a rune can be what makes a support work, Freeze with cold damage from one, 25 Dec 2026)
    if (Array.isArray(g.mods)) return { name: g.name || '', base: g.base, slot: g.slot, mods: g.mods.filter((x) => typeof x === 'string'), runes: g.runes, pob: g.pob };
    const lines = String(g.raw || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    const r = lines.findIndex((x) => /^Rarity:/i.test(x));
    const two = r >= 0 && /rare|unique/i.test(lines[r]);
    return { name: r >= 0 ? lines[r + 1] || '' : g.name || '', base: r >= 0 ? (two ? lines[r + 2] : lines[r + 1]) || '' : g.base, slot: g.slot, mods: textLines(g.raw), pob: g.raw };      // (calculator: its runes by name; a character's were not read, 26 Dec 2026)
  }
  function stageOf(src, G) {
    const name = (id) => (G && G.byId && G.byId.get(id) || {}).name;
    const st = {
      gems: src.rows.filter((r) => !r.off && name(r.gem)).map((r) => ({ skill: name(r.gem), level: r.level, ...(r.weaponSet ? { weaponSet: r.weaponSet } : {}), supports: (r.supports || []).filter((x) => x && x[0] !== '?').map(name).filter(Boolean) })),
      alloc: [...src.eff.keys()], choices: src.choices || Object.fromEntries((src.m && src.m.choices) || []),      // (the option picked on a choice passive)
      granted: src.granted || [...((src.m && src.m.granted) || [])],      // (an anoint cost no point: it was called idle, to be taken off, 26 Dec 2026)
      gear: ((src.req && src.req.gear) || []).map(itemLines), ...(src.req && src.req.weaponSet > 1 ? { weaponSet: src.req.weaponSet } : {}),
      jewels: (src.jewels || []).map((j) => (j.lines && !j.mods ? { ...j, mods: j.lines.filter((x) => typeof x === 'string').flatMap((x) => x.split('\n')) } : j)),
    };
    if (window.SupportWorks) window.SupportWorks.forBuild({ class: ((src.m || {}).cls || {}).name, ascId: ((src.m || {}).asc || {}).id, stages: [st] });
    return st;
  }
  // for Make me a tree: the passives of a planned tree that do nothing for the skills and gear on the page
  S.deadPassives = async (m) => {
    await swLoad();
    const G = S.skills && S.skills.G, rows = S.skills ? S.skills.state().skills : []; if (!rows.length) return [];
    window.PassiveWorks.forBuild({ class: m.cls.name, ascId: (m.asc || {}).id });
    return window.PassiveWorks.dead(stageOf({ rows, m, eff: m.eff(), jewels: [], req: S.calc ? S.calc.request() : null }, G)).map((x) => +x.id);
  };
  async function idleHere(src, G) {
    try {
      await swLoad();
      window.PassiveWorks.forBuild({ class: ((src.m || {}).cls || {}).name, ascId: ((src.m || {}).asc || {}).id });
      const PW = window.PassiveWorks, st = stageOf(src, G), N = PW.nodes(), dead = PW.dead(st), ids = new Set(dead.map((x) => x.id));
      const on = new Set([...src.eff.keys()].map(Number)), adj = src.m && src.m.adj, loose = [], way = [];
      const roots = src.m && src.m.roots ? src.m.roots(src.eff) : new Set();
      const reach = (skip) => { const seen = new Set(), q = [...roots]; while (q.length) for (const n of (adj.get(q.pop()) || [])) if (n.id !== skip && on.has(n.id) && !seen.has(n.id)) { seen.add(n.id); q.push(n.id); } return seen; };
      const whole = adj ? reach(null) : null;
      for (const x of dead) {
        let to = null;
        if (whole && whole.has(x.id)) { const r = reach(x.id); for (const i of whole) if (!r.has(i) && i !== x.id && !ids.has(i)) { const n = N.get(i); if (n && ['notable', 'keystone', 'jewel'].includes(n.kind)) { to = n.name; break; } } }
        (to ? way : loose).push({ ...x, to });
      }
      return { skills: PW.idleSkills(st), loose, way };
    } catch (e) { console.warn('passive check', e); return null; }
  }
  // (probs: the supports the game does not let on their skill. One a passive or item counts for its colour, "at least 10 Red Support
  // Gems", is there on purpose and is no fault; one that is not is named once, not here again: 26 Dec 2026)
  // guide: a character's closest guide; what was settled by hand on it holds for a character with that support on that skill
  async function doesNothing(src, G, probs, guide) {
    try {
      const SW = await swLoad(), st = stageOf(src, G), at = (l, x) => l.some((y) => y.skill === x.skill && y.support === x.support);
      const colour = probs.filter((x) => x.why === 'Not Supported' && st.gems.some((g) => g.skill === x.skill && g.supports.includes(x.support) && SW.forColour(x.support, g.skill, g.supports, st)));
      const idle = SW.failing(st, src.exclude || guide).filter((x) => !x.settled && !at(probs, x));     // a pick settled by hand as doing its job is not named
      return { idle, colour };
    } catch (e) { console.warn('support check', e); return { idle: [], colour: [] }; }
  }

  async function ruleCheck(src, G, o, used, ask, probs = []) {
    const res = { html: '', items: [] };
    try {
      const SW = await swLoad(), T = window.TriggerCompare;
      const name = (id) => (G && G.byId && G.byId.get(id) || {}).name;
      const stage = stageOf(src, G);
      const pb = src.exclude && S.plan && S.plan.b && S.plan.b.slug === src.exclude ? S.plan.b : null;
      const endgame = pb ? (pb.stages.some((t) => /endgame/i.test(t.title || '')) ? /endgame/i.test((pb.stages[S.plan.i] || {}).title || '') : S.plan.i === pb.stages.length - 1)
        : (used.level || 0) >= 65;
      const ascendancy = src.m && src.m.asc ? src.m.asc.name : undefined;
      // our own build counts as ours (its sockets filled by the make, its picks settled by hand) only while its skills are
      // the stored stage's: one changed on the page is checked like any other
      const key = (gs) => gs.map((g) => `${g.skill}|${(g.supports || []).filter(Boolean).slice().sort().join(',')}`).sort().join(';');
      const pst = pb ? pb.stages[S.plan.i] : null;
      const slug = pst && key(stage.gems) === key((pst.gems || []).filter((g) => stage.gems.some((x) => x.skill === g.skill))) ? src.exclude : undefined;
      const found = SW.advice(stage, { slug, endgame, ascendancy, room: SW.roomFrom(stage, o) }).filter((x) => x.kind !== 'idle' && x.kind !== 'look' && !(x.kind === 'limit' && x.support && probs.some((y) => y.support === x.support)));      // (a copy too many is under Skills already)
      const names = (used.skills || []).map((r) => ({ skill: name(r.gem), supports: (r.supports || []).map(name).filter(Boolean) }));
      const trig = ask ? (await T.compare(used, names, ask, { filled: true })).filter((x) => x.better) : [];      // (no ask: the part that needs no calculator)
      const li = found.map((x) => `<li>${mark('warn')} ${x.kind === 'limit' ? esc(x.say)
        : x.kind === 'free' ? `<b>${esc(x.skill)}</b>: ${esc(x.say)}; it could take ${(x.offer || x.to).map((t) => `<b>${esc(t)}</b>`).join(', ')} <small>(what 1.0 guides put on it most, that works in this build and that your attributes can pay for)</small>`
        : `<b>${esc(x.support)}</b> on ${esc(x.skill)}: ${esc(x.say)}${x.kind !== 'rank' && (x.to || []).length ? `; instead: ${x.to.map((t) => `<b>${esc(t)}</b>`).join(' or ')}` : x.kind === 'rakiata' ? ' (an empty socket costs nothing)' : ''}`}</li>`)
        .concat(trig.map((x) => `<li>${mark('warn')} ${esc(T.say(x))}.</li>`));
      if (!li.length) return res;
      res.html = `<h4>The rules our own builds are made with</h4><p class="src">What the same rules would change here (Cast on Critical measured in the engine).</p><ul class="gnList">${li.join('')}</ul>`;
      res.items.push(['warn', `${li.length} change${li.length > 1 ? 's' : ''} the build rules would make`]);
    } catch (e) { console.warn('rule check', e); }
    return res;
  }

  async function check(char, step = () => {}, showFirst = null) {
    step(0.03, 'Reading the passive tree and the skills');
    const src = char ? charSource(char) : pageSource();
    const m = src.m, eff = src.eff, st = await study();
    const G = S.skills && S.skills.G;
    // the skills of the build being checked, in the shape the shared rules read (generator.js)
    // (with the skills socketed in a Meta gem: a Bonestorm in a Spell Totem was no skill of the build, so its physical passives were
    // "not what your skills deal", and a build with nothing else had "no damage skill"; 26 Dec 2026)
    // (not a companion's: a Squire uses its skills itself, with its own weapon)
    const gemAt = (id) => (id && G && G.byId && G.byId.get(id)) || {};
    const rowsAll = src.rows.flatMap((r) => [r, ...((gemAt(r.gem).tags || []).includes('Companion') ? [] : r.supports || []).filter((id) => { const g = gemAt(id); return g.kind && g.kind !== 'support'; }).map((id) => ({ gem: id, level: r.level, off: r.off, supports: [] }))]);
    const book = (rows) => ({ model: m, skills: { G, state: () => ({ skills: rows }) } });
    const sk = fromSkills(book(rowsAll), st);
    // (the direction goes by the skills in the list; by those in the Meta gems only when the list's own say nothing)
    const own1 = fromSkills(book(src.rows), st), SB = book(own1.tags.size ? src.rows : rowsAll), way = own1.tags.size ? own1 : sk;
    const gems = rowsAll.filter((r) => !r.off).map((r) => G && G.byId && G.byId.get(r.gem)).filter(Boolean);
    const nodeLink = (n) => `<a href="#" class="nodeLink" data-node="${n.id}" title="Show it in the tree"><b>${esc(m.view(n).name)}</b></a>`;
    const main = [...eff.keys()].map((id) => m.nodes.get(id)).filter((n) => n && !n.asc && ['small', 'notable', 'keystone', 'jewel'].includes(n.kind));
    let h = '';
    const items = [];       // [level, html] for the summary at the top
    const nil = await idleHere(src, G);

    // ---- 1. your skills and your tree (the game's passive data) ----
    let s1 = '<h4>Your skills and your passives</h4>';
    if (!gems.length) s1 += '<p>No skills in the Skills list, so the tree cannot be checked against them. Add your skills (Skills button), or load a build or a build code.</p>';
    else {
      // what the build uses: its skills' words, and what the tree (ascendancy too), the skills' and supports' own text and the
      // gear cause (generator.js buildWords; the same rules run over every guide build in testing)
      const rows = src.rows.filter((r) => !r.off);
      const sups = rows.flatMap((r) => r.supports || []).filter(Boolean).map((id) => G && G.byId && G.byId.get(id)).filter(Boolean);
      // jewels' lines count like gear (a guide jewel's codes in the game's words where it has them)
      const gear0 = [...((src.req && src.req.gear) || []), ...src.jewels.map((j) => (j.lines ? { ...j, mods: j.lines.filter(Boolean).flatMap((x) => x.split('\n')) } : j))];
      const row = (x) => { const n = m.nodes.get(x.id); return `<li>${n ? nodeLink(n) : `<b>${esc(x.name)}</b>`}${x.n > 1 ? ` &times;${x.n}` : ''} <small>needs ${esc(x.needs)}${x.to ? `; only the way to ${esc(x.to)}` : ''}${x.fed ? `; it counts only for the ${esc(x.fed)} beside it` : ''}</small></li>`; };
      const group = (l) => { const k = new Map(); for (const x of l) { const q = `${x.name}|${x.needs}|${x.to || ''}|${x.fed || ''}`; if (!k.has(q)) k.set(q, { ...x, n: 0 }); k.get(q).n++; } return [...k.values()].map(row).join(''); };
      if (nil) {
        // passives that do nothing in this build, by the rules the builds are made with (passive_works.js)
        const { loose, way } = nil, share = main.length ? loose.length / main.length : 0, lvl = share > 0.1 ? 'bad' : loose.length ? 'warn' : 'ok';
        s1 += `<p>${mark(lvl)} <b>${loose.length} of your ${main.length} passives</b> do${loose.length === 1 ? 'es' : ''} nothing in this build${loose.length ? ' and can come off:' : '.'}</p>`;
        if (loose.length) s1 += `<ul class="gnList">${group(loose)}</ul>`;
        if (way.length) s1 += `<p class="src">${way.length} more do${way.length === 1 ? 'es' : ''} nothing but lead${way.length === 1 ? 's' : ''} to something that works. Worth it only if that is worth the points:</p><ul class="gnList">${group(way)}</ul>`;
        items.push([lvl, `${loose.length} passive${loose.length === 1 ? ' does' : 's do'} nothing in this build`]);
      } else {
        const words = buildWords({ sk, m, nodes: [...eff.keys()].map((id) => m.nodes.get(id)).filter(Boolean), gems: [...gems, ...sups], gear: gear0, db: await itemdb() });
        const notFor = unusedPassives({ st, m, main, words });
        const nb = notFor.filter((x) => x.n.kind !== 'small'), small = notFor.length - nb.length;
        const share = main.length ? notFor.length / main.length : 0;
        const lvl = share > 0.25 ? 'bad' : share > 0.1 ? 'warn' : 'ok';
        s1 += `<p>${mark(lvl)} <b>${notFor.length} of your ${main.length} passives</b> are for things none of your skills use${notFor.length ? ':' : '.'}</p>`;
        if (nb.length) s1 += `<ul class="gnList">${nb.slice(0, 10).map((x) => `<li>${nodeLink(x.n)} <small>${esc(x.t.map((i) => st.tags[i].name).join(', '))}</small></li>`).join('')}${nb.length > 10 ? `<li>and ${nb.length - 10} more notables</li>` : ''}</ul>`;
        if (small) {
          const kinds = new Map();
          for (const x of notFor) if (x.n.kind === 'small') { const k = m.view(x.n).name, g = kinds.get(k) || { ...x, c: 0 }; g.c++; kinds.set(k, g); }
          s1 += `<p class="src">And ${small} small passive${small > 1 ? 's' : ''}:</p><ul class="gnList">${[...kinds.values()].map((g) => `<li>${nodeLink(g.n)}${g.c > 1 ? ` &times;${g.c}` : ''} <small>${esc(g.t.map((i) => st.tags[i].name).join(', '))}</small></li>`).join('')}</ul>`;
        }
        if (notFor.length) s1 += '<p class="src">Each of these mentions a damage type, weapon, skill kind or ailment that is in none of your skills. Some are taken on purpose (on the road to something, or for a skill you have not added): look them over.</p>';
        items.push([lvl, `${notFor.length} passive${notFor.length === 1 ? ' helps' : 's help'} none of your skills`]);
      }
      // the tree's damage types against the skills'
      const tally = (ids) => { const c = new Map(); for (const n of ids) for (const i of tagsOf(st, n.id, m) || []) { const id = st.tags[i].id; if (['fire', 'cold', 'lightning', 'chaos', 'physical'].includes(id)) c.set(id, (c.get(id) || 0) + (n.kind === 'small' ? 1 : 3)); } return c; };
      const treeD = [...tally(main)].sort((a, b) => b[1] - a[1]);
      const skillD = ['fire', 'cold', 'lightning', 'chaos', 'physical'].filter((x) => sk.all.has(x) || (x === 'physical' && sk.all.has('attack')));      // (an attack deals its weapon's physical damage)
      // (what a support, the gear or the tree itself turns damage into or adds counts as dealt, Blackflame Covenant's chaos; and one
      // notable is no direction: 3 points of fire on one passive were "your most-backed damage type"; 26 Dec 2026)
      const picks = src.choices || Object.fromEntries(m.choices || []), on = [...eff.keys()].map((id) => m.nodes.get(id)).filter(Boolean), made = treeD.length && skillD.length ? buildWords({ sk, m, nodes: on, gems: [...gems, ...sups], gear: gear0, db: await itemdb() }) : new Set();
      const said = [];      // (a guide lists a unique by its name: its own lines come from the item's text, passive_works.js)
      try { await swLoad(); said.push(...window.PassiveWorks.pool(stageOf(src, G)).gear.split('\n')); } catch { /* without them */ }
      for (const n of on) said.push(...(m.view(n).stats || []), ...((n.variants || []).find((v) => v.id === picks[n.id]) || {}).stats || []);
      for (const t of said) for (const x of String(t).matchAll(/\b(?:as (?:extra )?|to |adds? [\d ()\u2013-]*(?:to [\d ()\u2013-]*)?)(physical|fire|cold|lightning|chaos) damage/gi)) made.add(x[1].toLowerCase());
      if (treeD.length && skillD.length && treeD[0][1] >= 6 && !skillD.includes(treeD[0][0]) && !made.has(treeD[0][0])) {
        s1 += `<p>${mark('warn')} Your tree's most-backed damage type is <b>${esc(treeD[0][0])}</b>, but your skills deal ${esc(skillD.join(', '))}.</p>`;
        items.push(['warn', `tree backs ${treeD[0][0]}, skills deal ${skillD.join('/')}`]);
      }
    }
    // jewels in sockets the tree has not taken: they do nothing until it is (24 Dec 2026: 243 in the steps of 47 guides, whose
    // authors set the jewel and never took the socket, and nothing said that they were not counted)
    const waiting = src.jewels.map((j) => [j, m.nodes.get(j.node)]).filter(([j, n]) => n && n.kind === 'jewel' && !n.anointOnly && !eff.has(j.node));
    if (waiting.length) {
      const one = waiting.length === 1;
      s1 += `<p>${mark('warn')} <b>${waiting.length} jewel${one ? ' sits in a socket' : 's sit in sockets'}</b> this tree has not taken, so ${one ? 'it does' : 'they do'} nothing and ${one ? 'is' : 'are'} not counted here until you take ${one ? 'it' : 'them'}:</p><ul class="gnList">${waiting.map(([j, n]) => `<li>${nodeLink(n)} <small>${esc(j.name || j.jewel || 'a jewel')}</small></li>`).join('')}</ul>`;
      items.push(['warn', `${waiting.length} jewel${one ? '' : 's'} in ${one ? 'a socket' : 'sockets'} not taken`]);
    }
    // passives that join up with no start (28 Dec 2026: they were counted without a word)
    const off = src.loose ? src.loose().map((id) => m.nodes.get(id)).filter(Boolean) : [];
    if (off.length) {
      const one = off.length === 1;
      s1 += `<p>${mark('bad')} <b>${off.length} passive${one ? ' is' : 's are'} not joined to your start</b>, so the game will not let you take ${one ? 'it' : 'them'}, though ${one ? 'it is' : 'they are'} counted here. Take the passives between ${one ? 'it' : 'them'} and the rest of your tree, or take ${one ? 'it' : 'them'} off:</p><ul class="gnList">${off.slice(0, 12).map((n) => `<li>${nodeLink(n)}</li>`).join('')}${off.length > 12 ? `<li>and ${off.length - 12} more</li>` : ''}</ul>`;
      items.push(['bad', `${off.length} passive${one ? '' : 's'} not joined to your start`]);
    }
    h += s1;

    // ---- 2. direction: what builds like this take ----
    if (gems.length && way.tags.size) {
      const want = new Map([...way.tags].map((id) => [st.tagIx.get(id), 1]));
      const r = plan(SB, st, { want, points: 0, ascPoints: 0, fresh: false, model: m, exclude: src.exclude, near: 15 });   // not the picked guide itself
      const notables = main.filter((n) => n.kind === 'notable');
      const common = notables.filter((n) => (r.liked.get(n.id) || 0) >= 0.15);
      const share = notables.length ? common.length / notables.length : 1;
      const missing = [...r.liked].filter(([id, v]) => v >= 0.5 && !eff.has(id) && m.nodes.get(id) && m.nodes.get(id).kind === 'notable' && !m.nodes.get(id).asc && m.visible(m.nodes.get(id)))
        .sort((a, b) => b[1] - a[1]).slice(0, 8);
      const lvl = notables.length < 4 ? 'ok' : share < 0.1 ? 'bad' : share < 0.25 ? 'warn' : 'ok';      // (of the 362 guides themselves, one in twenty is under 16% and one in ten under 27%)
      h += `<h4>Direction</h4><p>${mark(lvl)} <b>${common.length} of your ${notables.length} notables</b> are ones that builds like yours take (at least 15% of the ${r.guidesUsed} guide builds closest to your skills).</p>`;
      if (missing.length) h += `<p>Most of those builds take, and you do not have yet: ${missing.map(([id, v]) => `${nodeLink(m.nodes.get(id))} <small>(${Math.round(v * 100)}%)</small>`).join(', ')}.</p>`;
      h += `<p class="src">For a whole tree planned for your skills, use <b>Make me a tree</b>${char ? '; the guide build this character is closest to is at the top' : ''}.</p>`;
      if (notables.length >= 4) items.push([lvl, lvl === 'ok' ? 'tree goes the way similar builds go' : 'tree drifts from what similar builds take']);
    }

    let cmp = null, near = '';                 // (in its own box, first under the summary)
    if (char) {
      const own = { model: m, skills: { G, state: () => ({ skills: src.rows }) }, calc: { C: { mine: char.gear || [], mineSet: src.req && src.req.weaponSet } } };      // (the set it fights with: with weapons in both, the guide's was tried in set I, where it changed nothing, 26 Dec 2026)
      try {
        step(0.15, 'Finding the closest guide build');
        const r = await compare(own, { all: !!char.all });
        cmp = r;
        near = r.html;
        const top = r.rows && r.rows[0];
        if (top) items.push([top.best.cov >= 0.55 ? 'ok' : 'warn', `closest guide: ${top.e.name} (${Math.round(top.best.cov * 100)}% of the passives)`]);
      } catch (e) { near = `<div class="nearBox"><div class="nearLab">Closest guide</div><p class="src">The guides could not be compared (${esc(e.message)}).</p></div>`; }
    }

    // ---- 3. skills ----
    let s3 = '<h4>Skills</h4>';
    // (two supports of one kind on a skill each name the other: one fault, said once)
    // (and so do two of the same: of a support twice on a skill, or a one-only support on two, the first can stay, 28 Dec 2026)
    const twice = (x) => /^This Support Gem is already socketed/.test(x.why), only = (x) => /^(Your character is already using this|It reserves Spirit)/.test(x.why);
    const all = src.problems.filter((x, k, l) => !(twice(x) && !l.slice(0, k).some((y) => twice(y) && y.support === x.support && y.skill === x.skill)) && !(only(x) && !l.slice(0, k).some((y) => only(y) && y.support === x.support))).filter((x, k, l) => !l.slice(0, k).some((y) => y.skill === x.skill && y.why.includes(`(${x.support})`) && x.why.includes(`(${y.support})`)));
    const { idle, colour } = await doesNothing(src, G, all, cmp && cmp.rows && cmp.rows[0] ? cmp.rows[0].e.slug : undefined), probs = all.filter((x) => !colour.includes(x));
    if (colour.length) s3 += `<p class="src">${colour.length} support${colour.length > 1 ? 's do nothing for their skills and are' : ' does nothing for its skill and is'} socketed for ${colour.length > 1 ? 'their' : 'its'} colour, which a passive or item of this build counts: ${colour.map((x) => `<b>${esc(x.support)}</b> on ${esc(x.skill)}`).join('; ')}.</p>`;
    if (probs.length) {
      s3 += `<p>${mark('bad')} ${probs.length} support${probs.length > 1 ? 's' : ''} cannot go where ${probs.length > 1 ? 'they are' : 'it is'}:</p><ul class="gnList">${probs.slice(0, 8).map((x) => `<li><b>${esc(x.support)}</b> on ${esc(x.skill)} <small>${esc(x.why)}${twice(x) || only(x) ? ': take one of them out' : ''}</small></li>`).join('')}</ul>`;
      items.push(['bad', `${probs.length} support${probs.length > 1 ? 's that do' : ' that does'} not fit`]);
    }
    // skill gems above the level (28 Dec 2026: a level 30 with level 20 gems, which need level 90, was told nothing and counted with them;
    // a synced character's are what the game let it use)
    const lv = (!char && src.req && src.req.level) || 100, high = (char ? [] : src.rows.filter((r) => !r.off)).map((r) => [r, G && G.byId && G.byId.get(r.gem)]).filter(([r, g]) => g && g.tier && ((g.levels || []).find((l) => l.l === +r.level) || {}).req > lv);
    if (high.length) {
      s3 += `<p>${mark('bad')} ${high.length} skill gem${high.length > 1 ? 's need' : ' needs'} a higher level than yours (${lv}):</p><ul class="gnList">${high.slice(0, 12).map(([r, g]) => { const can = Math.max(0, ...g.levels.filter((l) => l.req <= lv).map((l) => l.l)); return `<li><b>${esc(g.name)}</b> at level ${r.level} <small>needs level ${g.levels.find((l) => l.l === +r.level).req}; ${can ? `the highest you can use now is level ${can}` : 'you cannot use it yet'}</small></li>`; }).join('')}</ul>`;
      items.push(['bad', `${high.length} skill gem${high.length > 1 ? 's' : ''} above your level`]);
    }
    if (idle.length) {
      const sure = idle.filter((x) => !x.look), maybe = idle.filter((x) => x.look);
      if (sure.length) {
        s3 += `<p>${mark('warn')} ${sure.length} support${sure.length > 1 ? 's do' : ' does'} nothing in this build, from what the game's own text says:</p><ul class="gnList">${sure.slice(0, 12).map((x) => `<li><b>${esc(x.support)}</b> on ${esc(x.skill)} <small>${esc(window.SupportWorks.lacks(x.support, x.needs))}</small></li>`).join('')}</ul>`;
        items.push(['warn', `${sure.length} support${sure.length > 1 ? 's that do' : ' that does'} nothing here`]);
      }
      if (maybe.length) s3 += `<p>${mark('warn')} ${maybe.length} more may do little: ${maybe.map((x) => `<b>${esc(x.support)}</b> on ${esc(x.skill)}`).join('; ')} <small>(the game's text cannot settle it; worth a look)</small>.</p>`;
    }
    if (nil && nil.skills.length) {
      s3 += `<p>${mark('warn')} ${nil.skills.length} skill${nil.skills.length > 1 ? 's do' : ' does'} nothing in this build:</p><ul class="gnList">${nil.skills.map((x) => `<li><b>${esc(x.skill)}</b> <small>it needs ${esc(x.needs)}</small></li>`).join('')}</ul>`;
      items.push(['warn', `${nil.skills.length} skill${nil.skills.length > 1 ? 's' : ''} that do${nil.skills.length > 1 ? '' : 'es'} nothing here`]);
    }
    // weapons: what the skills need against the weapon in the gear
    const req = src.req;
    const db = await itemdb();
    const held = (req && req.gear || []).filter((g) => /^(main ?hand|off ?hand|weapon)/i.test(String(g.slot || ''))).map((g) => (itemOf(db, g) || {}).c || '');
    const { have, needs, wrong } = wrongWeapon(src.rows.filter((r) => !r.off).map((r) => G && G.byId && G.byId.get(r.gem)).filter(Boolean), held, G && G.data && G.data.weapons,
      { palm: [...eff.keys()].some((id) => (m.nodes.get(id) || {}).name === 'Hollow Palm Technique'), gear: JSON.stringify(req && req.gear || []) });
    if (wrong.length) {
      s3 += `<p>${mark('bad')} ${wrong.map(([g, l]) => `<b>${esc(g.name)}</b> needs ${esc(anOr(l))}`).join('; ')}; the gear has ${esc([...new Set(have)].join(' and '))}.</p>`;
      items.push(['bad', 'a skill needs a weapon you do not have']);
    }
    const dmgGems = gems.filter((g) => (g.tags || []).some((t) => ['Attack', 'Spell', 'Minion'].includes(t)));
    if (gems.length && !dmgGems.length) { s3 += `<p>${mark('bad')} None of your skills deals damage (no attack, spell or minion skill).</p>`; items.push(['bad', 'no damage skill']); }
    if (!/<p>/.test(s3)) s3 += `<p>${gems.length ? mark('ok') : ''} ${gems.length ? `Every${colour.length ? ' other' : ''} support fits its skill, and the weapons match.` : 'No skills yet.'}${!have.length && needs.length ? ' (No weapon in the gear, so weapon needs were not checked.)' : ''}</p>`;
    h += s3;

    // ---- 4. the engine's numbers, gear and defences ----
    let o = null, used = req;
    const ask = (r) => fetch('calc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(r) }).then((x) => x.json());
    if (req) {
      try {
        step(0.3, 'The engine is working out the damage and defences');
        const j = await ask(req);
        if (j.ok) o = j.out;
        // attribute passives the guide leaves free ("any") are counted the way calc.js counts them on the panel
        const filled = o && S.calc.fillReq ? S.calc.fillReq(req, o) : null;
        if (filled) step(0.45, 'The engine again, with the free attribute passives filled in');
        if (filled) { const jf = await ask(filled); if (jf.ok) { o = jf.out; used = filled; } }
        // the engine gives its damage-by-type only for the main skill: ask again with the strongest skill as main, so the
        // damage types (after any conversion, e.g. fire turned to chaos) are that skill's own
        const best = o && S.calc.strongestGroup ? S.calc.strongestGroup(o) : null;
        if (best && best !== used.mainSkill) step(0.55, 'The engine again, on the strongest skill');
        if (best && best !== used.mainSkill) { const j2 = await ask({ ...used, mainSkill: best, mainGroup: best, mainActive: undefined, mainName: undefined }); if (j2.ok) { used = { ...used, mainSkill: best, mainGroup: best }; o = { ...Object.fromEntries(Object.entries(o).filter(([k]) => k[0] === '_' && !/^_part/.test(k))), ...j2.out }; } }      // (this answer's own first: the first skill's name stood on the strongest one's cost, "Life Remnants costs 1,333 life a second", 26 Dec 2026)
      } catch { /* no server */ }
    }
    if (!o) {
      h += `<h4>Gear, defences and monsters</h4><p class="src">${mark('warn')} The calculator gave no answer, so damage and defences were not checked. Press Build check again in a moment.</p>`;
      items.push(['warn', 'damage and defences were not checked']);      // ("Nothing wrong found" stood over it, 26 Dec 2026)
      return src.note + boxes(summary(items) + near + h);
    }
    const costPart = async () => {
      const res = { html: '', items: [] };
      step(0.8, 'Taking each support out in turn');
      try {
        for (const [n, f] of [['SupportWorth', 'support_worth.js'], ['SupportWhy', 'support_why.js']]) if (!window[n]) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = f; s.onload = ok; s.onerror = no; document.head.append(s); });
        const ctx = window.SupportWhy.context(G, src.rows, [...eff.keys()].map((id) => m.nodes.get(id)).filter(Boolean).map((n) => ({ name: n.name, notable: n.kind === 'notable', stats: m.view(n).stats || [] })));
        const why = (x) => window.SupportWhy.why(x.support, x.skill, ctx), all = (await window.SupportWorth.costly(used, (x) => why(x).length)).sort((a, b) => b.loss - a.loss);
        // (a tenth of the damage gone for something that is no damage, like a longer stun: still one to look at, with what it gives beside it)
        for (const x of all) { const w = why(x); x.why = window.SupportWhy.line(w); x.fine = w.length && (w.hits || x.loss < 10); }
        const cost = all.filter((x) => !x.fine), trade = all.filter((x) => x.fine), pct = (x) => `${x.loss.toFixed(x.loss < 10 ? 1 : 0)}%`;
        if (cost.length) {
          res.html = `<h4>Supports that cost damage</h4><p>${mark('warn')} Your build deals more damage without ${cost.length > 1 ? 'these' : 'this'}${cost.some((x) => x.why) ? '' : `, and ${cost.length > 1 ? 'they give' : 'it gives'} nothing else the calculator can count`}:</p><ul class="gnList">${cost.slice(0, 12).map((x) => `<li><b>${esc(x.support)}</b> on ${esc(x.skill)} <small>${pct(x)} more damage without it</small>${x.why ? `<br>What it gives: ${esc(x.why)}` : ''}</li>`).join('')}</ul>`;
          res.items.push(['warn', `${cost.length} support${cost.length > 1 ? 's that cost' : ' that costs'} damage`]);
        }
        if (trade.length) res.html += `<h4>Supports worth their damage</h4><p>${mark('ok')} ${trade.length > 1 ? 'These take' : 'This takes'} damage away on paper and ${trade.length > 1 ? 'give' : 'gives'} something the damage number can't show. Nothing to fix:</p><ul class="gnList ckWhy">${trade.slice(0, 12).map((x) => `<li><b>${esc(x.support)}</b> on ${esc(x.skill)} <small>costs ${pct(x)} damage</small><br>${esc(x.why)}</li>`).join('')}</ul>`;
      } catch { /* an older calculator, or no answer: the rest of the check stands */ }
      return res;
    };
    const costAt = items.length; h += '<i id="ckCost"></i>';
    step(0.65, "Checking against the game's monsters and bosses");
    const mon = await monsters();
    let s4 = '<h4>Gear and defences</h4><ul class="gnList">';
    const gearOn = (used && used.gear) || [], look = { db, itemOf }, atLevel = Math.min((used && used.level) || 100, src.levels ? src.levels.from : 100), setOn = +o._weaponSet || (used && used.weaponSet) || 1;
    // (tier 16 is level 80: "tier 16 rare in 38.1 min" was the first thing to fix of a level 1; the table still has it, 27 Dec 2026)
    const young = Math.min((used && used.level) || 100, src.levels ? src.levels.to : 100) < 65;
    // against each one's own maximum in this build, which passives and gear can move from 75% (gear_gaps.js resCap)
    const low = ELE.filter((e) => resMissing(o, e) > 0), caps = [...new Set(ELE.map((e) => resCap(o, e)))], odd = caps.length > 1 || caps[0] !== 75;
    const under = low.some((e) => o[e + 'Resist'] < 75), own = (e) => (odd ? ` of ${resCap(o, e)}%` : '');
    if (char && S.extras && S.extras.questAskHtml) { const q = S.extras.questAskHtml(char.name); if (q) { s4 += `<li>${mark('warn')} ${q}</li>`; items.push(['warn', 'quest rewards of yours are not said yet']); } }
    if (low.length) { s4 += `<li>${mark(under ? 'bad' : 'warn')} Resistances below ${odd ? 'the maximum they can reach in this build' : 'the 75% cap'}: ${low.map((e) => `${e} ${o[e + 'Resist']}%${own(e)} <small>(${takerOf(gearOn, e, look) ? `${esc(takerOf(gearOn, e, look)[0])} says "${esc(takerOf(gearOn, e, look)[1])}", and no other gear can raise it while you wear that` : `needs +${resMissing(o, e)}% from gear`})</small>`).join(', ')}. ${young ? 'M' : 'Endgame m'}onsters hit hard with elements; every point missing is more damage taken.</li>`; items.push(under ? ['bad', 'resistances under their maximum'] : ['warn', 'resistances can go higher']); }
    else s4 += `<li>${mark('ok')} Fire, cold and lightning resistance at ${odd ? `their maximum (${ELE.map((e) => `${e.toLowerCase()} ${resCap(o, e)}%`).join(', ')})` : '75%'}.</li>`;
    if (Math.min(...caps) < 75) s4 += `<li class="src">Something in this build lowers how high they can go: ${ELE.filter((e) => resCap(o, e) < 75).map((e) => `${e.toLowerCase()} stops at ${resCap(o, e)}%`).join(', ')} instead of 75%.</li>`;
    if (o.ChaosResist < 0 && !chaosImmune(o)) { s4 += `<li>${mark('warn')} Chaos resistance ${o.ChaosResist}%: below zero you take extra chaos damage. Aim for 0% or more by the middle tiers.</li>`; items.push(['warn', 'negative chaos resistance']); }
    for (const [lab, s] of attributeShort(o)) { s4 += `<li>${mark('bad')} ${esc(s)}</li>`; items.push(['bad', `${lab} short`]); }
    const mainGem = gems.find((g) => g.name === o._mainSkill) || null, facts = [...eff.keys()].map((id) => m.nodes.get(id)).filter(Boolean).flatMap((n) => m.view(n).stats || []);
    const inUse = src.rows.filter((r) => !r.off).map((r) => [r, G && G.byId && G.byId.get(r.gem)]).filter(([, g]) => g).map(([r, g]) => ({ name: g.name, tags: g.tags || [], weapon: g.weapon, ws: +String(r.weaponSet || '').replace('set', '') || 0 }));      // ("set2")
    for (const x of [weakWeapon(gearOn, { set: setOn, level: atLevel, main: mainGem, rows: inUse, table: (G && G.data && G.data.weapons) || {}, ...look }), ...brokenBy(o, gearOn, { set: setOn, rows: inUse, table: (G && G.data && G.data.weapons) || {}, main: mainGem, stats: facts, ...look })].filter(Boolean)) {
      s4 += x.level ? `<li>${mark(x.level)} ${esc(x.say)}</li>` : `<li class="src">${esc(x.say)}</li>`; if (x.level) items.push([x.level, x.sum]);
    }
    // (a synced character wears what the game let it put on; a guide's step holds until its last level)
    const wearAt = Math.max((used && used.level) || 100, src.levels ? src.levels.to : 0), early = char ? [] : aboveLevel(gearOn, wearAt, look);
    if (early.length) {
      s4 += `<li>${mark(src.levels ? 'warn' : 'bad')} ${early.length} item${early.length > 1 ? 's need' : ' needs'} a higher level than ${src.levels ? `this step reaches (${wearAt})` : `yours (${wearAt})`}: ${early.slice(0, 8).map(([n, l]) => `<b>${esc(n)}</b> <small>from level ${l}</small>`).join(', ')}${early.length > 8 ? ` and ${early.length - 8} more` : ''}. ${early.length > 1 ? 'They are' : 'It is'} counted here as if worn.</li>`;
      items.push([src.levels ? 'warn' : 'bad', `${early.length} item${early.length > 1 ? 's' : ''} above ${src.levels ? 'this step\'s' : 'your'} level`]);
    }
    for (const s of runsDry(o)) { s4 += `<li>${mark('warn')} ${esc(s)}</li>`; items.push(['warn', /^One use/.test(s) ? 'the main skill costs more than you have' : `${s.split(' ')[0].toLowerCase()} runs out`]); }
    const alone = offSkills(o._options, (used && used.config) || {});
    const more = alone.length ? [`<li class="src">Counted without their conditions until you set them under Settings in Build Stats: ${esc(alone.join(', '))}.</li>`] : [];      // (what is not counted stands below what is wrong: a Spirit shortage stood under ten lines of it, 28 Dec 2026)
    for (const s of notCounted(o, o._options || [], (used && used.config) || {}, new Set([...eff.keys()].map((id) => (m.nodes.get(id) || {}).name)), (used && used.skills) || (src.req && src.req.skills) || [])) more.push(`<li class="src">${saidAs(s, esc)}</li>`);
    if (o.SpiritUnreserved < 0 && !(o.SpiritUnreservedOther < o.SpiritUnreserved)) { s4 += `<li>${mark('bad')} Spirit: ${-o.SpiritUnreserved} more reserved than you have. A buff or minion will not run.</li>`; items.push(['bad', 'not enough Spirit']); }
    else if (o.SpiritUnreservedOther < 0) { s4 += `<li>${mark('bad')} Spirit on weapon set ${+o._spiritSet === 2 ? 'II' : 'I'}: ${-o.SpiritUnreservedOther} more reserved than you have there. A buff or minion will not run.</li>`; items.push(['bad', 'not enough Spirit']); }
    // why: gear the guide lists without its rolls, a sceptre on the second weapon set (gear_gaps.js)
    for (const s of gearGaps(o, (used && used.gear) || [], !char && S.plan && S.plan.b ? S.plan.b.patch : '', +o._weaponSet || (used && used.weaponSet), new Set([...eff.keys()].map((id) => (m.nodes.get(id) || {}).name)))) s4 += `<li class="src">${esc(s.replace(/^(Resistances:) .*? with this gear\./, '$1').replace(/^(Spirit:) \d+ short\./, '$1'))}</li>`;      // (how much is short is said above)
    const pool = (o.Life || 0) + (o.EnergyShield || 0);
    s4 += `<li>Life ${num(o.Life)}${o.EnergyShield ? `, energy shield ${num(o.EnergyShield)}` : ''}${o.OurDivinity ? `, Divinity ${num(o.OurDivinity)}` : ''}${o.sharedGuardAbsorb ? `, Guard ${num(o.sharedGuardAbsorb)}` : ''}, armour ${num(o.Armour)}, evasion ${num(o.Evasion)}.</li>`;
    // 1 life, and some of the damage reaches it: past the energy shield, or past a mana pool that does not take all of it (26 Dec 2026)
    if (o.Life <= 1 && (o.TotalEHP || 0) < 1000 && (o.EnergyShield || 0) + (o.Mana || 0) > 1500) {
      s4 += `<li>${mark('bad')} <b>Almost any hit kills you.</b> Your life is 1 (Chaos Inoculation), and ${o.EnergyShield > 0 ? 'some damage gets past your energy shield' : 'not all damage is taken from your mana'}. ${o.EnergyShield > 0 ? 'Take off what lets damage bypass Energy Shield' : 'You need 100% of damage taken from mana before life'}, or take off Chaos Inoculation.</li>`;
      items.push(['bad', 'your 1 life is not protected']);
    }
    // (and with no energy shield at all, at any level, nothing said why: 26 Dec 2026)
    else if (o.Life <= 1 && !(o.EnergyShield > 0) && (o.TotalEHP || 0) < 1000) {
      s4 += `<li>${mark('bad')} <b>Almost any hit kills you.</b> Your life is 1 (Chaos Inoculation) and you have no energy shield. ${takerOf(gearOn, 'shield', look) ? `${esc(takerOf(gearOn, 'shield', look)[0])} says "Cannot have Energy Shield": wear something else there` : 'Get energy shield on your gear'}, or take off Chaos Inoculation.</li>`;
      items.push(['bad', 'your 1 life is not protected']);
    }
    s4 += `${more.join('')}</ul>`;
    h += s4;
    step(0.67, 'Checking the supports against the rules the builds are made with');
    const rules = await ruleCheck(src, G, o, used, null, probs), rulesAt = items.length; h += '<i id="ckRules"></i>';
    // a synced character: each item that is not like the closest guide's, tested against the guide's in the engine
    // (after the check is on screen, as it takes up to 6 seconds: 31 Dec 2026)
    const trying = char && cmp && cmp.swaps && (cmp.swaps.pairs || []).length;
    const gearPart = async () => {
      if (!trying) return { html: '', items: [] };
      step(0.7, `Trying the guide's items on your character (${cmp.swaps.pairs.length})`);
      const t = await gearTest(used, o, cmp.swaps, ask);
      return { html: t.html, items: [t.better.length ? ['warn', `the guide's ${[...new Set(t.better)].join(', ').toLowerCase()} would be better than yours`] : ['ok', 'none of the guide\'s items beats yours outright']] };
    };
    h += '<i id="ckGear"></i>';

    // ---- 5. against the game's monsters and bosses ----
    const L = (lvl) => lvl - 1;
    const R = mon.rarity;
    const rare = 1 + (R.Rare['monster_life_+%_final_from_rarity'] || 0) / 100, magic = 1 + (R.Magic['monster_life_+%_final_from_rarity'] || 0) / 100;
    const uniqueLife = 1 + (R.Unique['monster_life_+%_final_from_rarity'] || 0) / 100, uniqueDmg = 1 + (R.Unique['monster_rarity_damage_+%_final'] || 0) / 100;
    const skillDps = Object.keys(o).filter((k) => /^_skilldps\d+$/.test(k)).map((k) => String(o[k]).split('|')).filter(([n, v]) => n && +v > 0 && !/^(best|full) | DPS$/i.test(n));      // ("Full DoT DPS" and "Necrotic Poison DPS" are sums, not a skill: calc.js strongestGroup)
    skillDps.sort((a, b) => +b[1] - +a[1]);
    const dps = Math.max(+(skillDps[0] || [])[1] || 0, o.FullDPS || 0, o.TotalDPS || 0, o['Minion.TotalDPS'] || 0);
    const bestName = (skillDps[0] || [])[0] || o._mainSkill || 'your main skill';
    // a further part of a skill that the engine counts in the sum (Snipe's explosion, Earthshatter's by the Warcries) has a row of its own with no
    // place in the list: it belongs to the skill
    // ("Snipe alone: 284k ... here Arrow, not Explosion", where 284k was the explosion and the arrow 32k; 28 Dec 2026)
    const rows = (n) => Object.keys(o).filter((k) => /^_skilldps\d+$/.test(k) && String(o[k]).split('|')[0] === n), whole = (n) => { const l = rows(n), of = new Set(l.map((k) => o['_skillgroup' + k.slice(9)]).filter((g) => g != null)); return l.length > 1 && of.size === 1 && l.some((k) => o['_skillgroup' + k.slice(9)] == null) ? l.reduce((s, k) => s + (+String(o[k]).split('|')[1] || 0), 0) : 0; };
    const bestDps = whole(bestName) || +(skillDps[0] || [])[1] || 0;
    const setting = (S.calc && S.calc.C.config.enemyIsBoss) || 'Pinnacle';
    const engRes = (e) => { const v = S.calc && S.calc.C.config[`enemy${e}Resist`]; return v != null && v !== '' ? +v : (ENG_RES[setting] || [0, 0])[e === 'Chaos' ? 1 : 0]; };
    // the skill's hit damage by type, after conversion (the engine's own split); physical meets no boss resistance here
    const split = ['Physical', ...ELEMENTS].map((t) => [t, +o[t + 'HitAverage'] || 0]).filter(([, v]) => v > 0);
    const splitSum = split.reduce((n, [, v]) => n + v, 0);
    const elems = split.filter(([t, v]) => t !== 'Physical' && v / splitSum >= 0.05).sort((a, b) => b[1] - a[1]).map(([t]) => t);
    // each boss's own resistances against what the engine assumed, weighted by the skill's damage split (damage over
    // time and minions give no split: then the engine's setting stands)
    const resFactor = (b) => (!splitSum ? 1 : split.reduce((n, [t, v]) => n + (v / splitSum) * (t === 'Physical' ? 1 : (1 - (b.res[t] || 0) / 100) / (1 - engRes(t) / 100)), 0));
    const resText = (b) => elems.map((e) => `${b.res[e] || 0}% ${e.toLowerCase()}`).join(', ');
    const maxHit = Math.min(...['Physical', 'Fire', 'Cold', 'Lightning'].map((t) => o[t + 'MaximumHitTaken']).filter((v) => v > 0));
    const hitAt = (lvl) => mon.levels.Damage[L(lvl)] * 1.5;
    const killCls = (t, rareT) => (t <= (rareT ? 2 : 0.5) ? 'ok' : t <= (rareT ? 6 : 1.5) ? 'warn' : 'bad');
    const hitCls = (n) => (n >= 4 ? 'ok' : n >= 2 ? 'warn' : 'bad');
    let s5 = `<h4>Against the game's monsters</h4><p class="src">Damage: <b>${num(dps)}</b> per second ${dps > bestDps * 1.01 ? `from all your skills together (the strongest, ${esc(bestName)}, alone: ${num(bestDps)})` : `from ${esc(bestName)} (the engine's number)`}. Biggest hit you survive: <b>${num(maxHit)}</b> (the lowest of physical, fire, cold and lightning).</p>`;
    // (Build Stats says it beside its Version box; here a Spark or an Earthshatter was half counted and nothing said so: 27 Dec 2026)
    const kinds = String(o._parts || '').split(';;').filter(Boolean), here = (+o._part || 1) - 1;
    if (kinds.length > 1) s5 += `<p class="src">${esc(o._mainSkill)} does more than one kind of damage${whole(o._mainSkill) ? `. The damage above has <b>${esc(kinds[here])}</b> and, as often as it happens, a further part of the skill; Build Stats shows one kind at a time (${kinds.map(esc).join(', ')}).` : `, and only one is counted at a time: here <b>${esc(kinds[here])}</b>, not ${kinds.filter((x, k) => k !== here).map(esc).join(' or ')}.`}${char || whole(o._mainSkill) ? '' : ' Pick another under Version in Build Stats to count that one.'}</p>`;
    s5 += '<table class="adT"><tr><th>Waystone</th><th title="Time to kill a normal monster of that level">Normal</th><th title="x2.48 life">Magic</th><th title="x8 life">Rare</th><th title="How many typical hits of that level you survive (1.5x the level\'s monster damage, the engine\'s own rule of thumb)">Hits you take</th></tr>';
    for (const [tier, lvl] of TIERS) {
      const life = mon.levels.MonsterLife[L(lvl)];
      const tn = life / dps, tm = life * magic / dps, tr = life * rare / dps, hits = maxHit / hitAt(lvl);
      s5 += `<tr><td>Tier ${tier} <small>(level ${lvl})</small></td><td class="ad${killCls(tn)}">${secs(tn)}</td><td class="ad${killCls(tm)}">${secs(tm)}</td><td class="ad${killCls(tr, true)}">${secs(tr)}</td><td class="ad${hitCls(hits)}">${hits.toFixed(1)}</td></tr>`;
    }
    s5 += '</table>';
    const t16 = mon.levels.MonsterLife[L(80)] * rare / dps, h16 = maxHit / hitAt(80);
    const said = [];       // (in the box too: the summary said "1 thing to fix" and no box showed what, 29 Dec 2026)
    if (!young || !src.rows.length || !isFinite(t16)) said.push([killCls(t16, true), !src.rows.length ? 'no skills yet: only your fists were measured' : isFinite(t16) ? `tier 16 rare in ${secs(t16)}` : 'no damage to kill a tier 16 rare']);
    if (!young) said.push([hitCls(h16), `survives ${h16.toFixed(1)} typical tier 16 hits`]);
    items.push(...said);
    s5 += said.map(([l, t]) => `<p>${mark(l)} ${t[0].toUpperCase()}${t.slice(1)}.</p>`).join('');
    s5 += `<h4>Pinnacle bosses <small>(level ${mon.boss_level})</small></h4><table class="adT"><tr><th>Boss</th><th>Life</th><th>Kill time</th><th title="A typical hit: 1.5x the level's monster damage x the boss's own damage multiplier x the unique monster change (-35%)">Its hit</th><th>Hits you take</th></tr>`;
    for (const b of mon.bosses) {
      const t = b.life / (dps * resFactor(b));
      const hit = hitAt(mon.boss_level) * b.dmg_mult / 100 * uniqueDmg, n = maxHit / hit;
      s5 += `<tr><td>${esc(b.name)}${elems.some((e) => b.res[e]) ? ` <small>(${resText(b)} res.)</small>` : ''}</td><td>${num(b.life)}</td><td class="ad${t <= 60 ? 'ok' : t <= 180 ? 'warn' : 'bad'}">${secs(t)}</td><td>${num(hit)}</td><td class="ad${hitCls(n)}">${n.toFixed(1)}</td></tr>`;
    }
    s5 += '</table>';
    if ((mon.campaign || []).length) {
      s5 += `<details class="adCamp"><summary>Campaign bosses, Acts 1-6 <small>(${mon.campaign.length}, each at its zone's level)</small></summary><table class="adT"><tr><th>Act</th><th>Boss</th><th>Life</th><th>Kill time</th><th>Its hit</th><th>Hits you take</th></tr>`;
      for (const b of mon.campaign) {
        const t = b.life / (dps * resFactor(b));
        const hit = hitAt(b.level) * b.dmg_mult / 100 * uniqueDmg, n = maxHit / hit;
        s5 += `<tr><td>${b.act}</td><td>${esc(b.name)} <small>(${esc(b.zone)}, level ${b.level})</small></td><td>${num(b.life)}</td><td class="ad${t <= 20 ? 'ok' : t <= 60 ? 'warn' : 'bad'}">${secs(t)}</td><td>${num(hit)}</td><td class="ad${hitCls(n)}">${n.toFixed(1)}</td></tr>`;
      }
      s5 += '</table></details>';
    }
    s5 += `<p class="src">Monster and boss life, damage, rarity and resistances are the game's own numbers (its tables). Kill times are life / damage per second; your damage is the engine's against its enemy setting (${esc(setting)}`
      + `${elems.length ? `, ${elems.map((e) => `${engRes(e)}% ${e.toLowerCase()}`).join(', ')} resistance, which each boss's own resistances replace, weighted by your hit's damage types after conversion` : ''}), with no flasks, charges or buffs it is not told about. `
      + 'A "typical hit" is a rule of thumb (1.5x the level\'s damage unit); a boss\'s big slams hit several times harder. Waystone modifiers (more life, more damage, extra elemental damage) make every number here worse.</p>';
    h += s5;
    const none = { html: '', items: [] };
    const page = (gear, cost, rule, wait) => src.note + boxes(summary([...items.slice(0, costAt), ...cost.items, ...items.slice(costAt, rulesAt), ...rule.items, ...gear.items, ...items.slice(rulesAt)]) + (wait ? `<p class="src ckMore">${wait} Anything found is added here.</p>` : '') + near
      + h.replace('<i id="ckCost"></i>', () => cost.html).replace('<i id="ckRules"></i>', () => rule.html).replace('<i id="ckGear"></i>', () => gear.html));
    const still = 'Still measuring what each support gives.';
    if (showFirst) showFirst(page(none, none, rules, trying ? "Still trying the guide's items on your character and measuring what each support gives." : still));
    const gear = await gearPart();
    if (showFirst && trying) showFirst(page(gear, none, rules, still));
    const cost = await costPart();
    step(0.95, 'Checking the supports against the rules the builds are made with');
    return page(gear, cost, await ruleCheck(src, G, o, used, ask, probs));
  }
  function renew(panel, fill) {
    const head = (x) => (x.querySelector('.ckTop') || x).textContent.slice(0, 40), lists = () => [...panel.querySelectorAll('details')], name = (d) => (d.querySelector('summary') || d).textContent;
    const at = panel.scrollTop, open = new Set(lists().filter((d) => d.open).map(name)), box = [...panel.querySelectorAll('.ckBox')].find((x) => x.offsetTop + x.offsetHeight > at), title = box && head(box), off = box ? box.offsetTop - at : 0;
    fill();
    for (const d of lists()) if (open.has(name(d))) d.open = true;
    const same = at > 0 && title && [...panel.querySelectorAll('.ckBox')].find((x) => head(x) === title);
    panel.scrollTop = same ? same.offsetTop - off : at;
  }
  function summary(items) {
    if (!items.length) return '';
    const order = { bad: 0, warn: 1, ok: 2 };
    items.sort((a, b) => order[a[0]] - order[b[0]]);
    const bad = items.filter((x) => x[0] === 'bad').length, warn = items.filter((x) => x[0] === 'warn').length;
    const head = bad ? `${bad} thing${bad > 1 ? 's' : ''} to fix${warn ? `, ${warn} to look at` : ''}` : warn ? `${warn} thing${warn > 1 ? 's' : ''} to look at` : 'Nothing wrong found';
    return `<p class="adHead">${esc(head)}</p><ul class="adSum">${items.map(([l, t]) => `<li>${mark(l)} ${esc(t)}</li>`).join('')}</ul>`;
  }
  return { check, refresh, progress, reveal, renew };
}

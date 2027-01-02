
import { wornSet, inSet } from './worn_set.js';
import { isEng, fromEng, itemLines } from './item_text.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pts = (st) => st.counts.main + Math.max(st.counts.set1, st.counts.set2, st.counts.set3 || 0);
const KIND_RANK = { keystone: 0, notable: 1, jewel: 2, attribute: 3, small: 4 };

// ---- characters (profiles) ---------------------------------------------------------------------------------------------
const CHARS = 'poe2characters';
export function readChars() {
  let c = null; try { c = JSON.parse(localStorage.getItem(CHARS) || 'null'); } catch { /* none */ }
  c = c && typeof c === 'object' ? c : {};
  return { ...c, list: (Array.isArray(c.list) ? c.list : []).filter((x) => x && typeof x.name === 'string'), current: typeof c.current === 'string' ? c.current : '' };
}
export function writeChars(c) { try { localStorage.setItem(CHARS, JSON.stringify(c)); } catch { /* storage full: extras.js says so when a save fails */ } }
export function addChar(name, info = {}) {
  const c = readChars();
  if (!c.list.some((x) => x.name === name)) c.list.push({ name, ...info, made: new Date().toISOString() });
  else Object.assign(c.list.find((x) => x.name === name), info);
  c.current = name; writeChars(c); return c;
}

// ---- the guide check ---------------------------------------------------------------------------------------------------
let INDEX = null;
const cache = new Map();
// the list changed (an import, a build taken out: app.js reloadBuilds): read again at the next check
addEventListener('poe2builds', () => { INDEX = null; cache.clear(); });
async function build(slug) {
  if (!cache.has(slug)) cache.set(slug, fetch(`builds/${slug}.json`, { cache: 'no-store' }).then((r) => r.json()).catch((e) => { cache.delete(slug); throw e; }));
  return cache.get(slug);
}

// what the tree on screen has: its main-tree passives, its ascendancy passives, its skills
function mine(S) {
  const eff = S.model.eff(), main = new Set(), asc = new Set(), ascAll = new Set();
  for (const id of eff.keys()) {
    const n = S.model.nodes.get(id);
    if (n && n.asc) ascAll.add(id);      // (with the free ones: Sanguimancy, Smith's Masterwork, the Weapon Masteries)
    if (!n || n.free || n.kind === 'start' || n.kind === 'ascstart' || n.kind === 'mastery') continue;      // (free: a quest's gift, no point spent)
    (n.asc ? asc : main).add(id);
  }
  // by name, as the guides list them (the ids were compared with names before, so "Guides that use your skills" never showed)
  const G = S.skills && S.skills.G;
  const skills = S.skills ? S.skills.state().skills.map((r) => (G && G.byId && G.byId.get(r.gem) || {}).name).filter(Boolean) : [];
  // the points spent, as a guide's step counts them (pts above): the weapon sets share theirs, so only the fullest counts.
  // 24 Dec 2026: every set's passives were added up, so a character with a step's very tree was too big for that step
  const c = S.model.counts(eff);
  return { main, asc, ascAll, skills, points: c.g + c.set };
}

export async function compare(S, { all = false } = {}) {
  INDEX ||= await fetch('builds/index.json', { cache: 'no-store' }).then((r) => r.json());
  const m = S.model, me = mine(S), N = (id) => m.nodes.get(id);
  if (me.main.size < 5) return { html: '<p>Put at least 5 passives on the tree first (or load a character): there is nothing to compare yet.</p>' };
  const ascName = m.asc ? m.asc.name : '';
  const pool = INDEX.filter((e) => all || !ascName || e.ascendancy === ascName || (!m.asc && e.class === m.cls.name));
  const rows = [];
  for (const e of pool) {
    const b = await build(e.slug).catch(() => null);
    if (!b) continue;
    let best = null, near = null;
    b.stages.forEach((st, i) => {
      if (st.sameAs || !st.alloc) return;
      const theirs = new Set(st.alloc.map(([id]) => id).filter((id) => N(id) && !N(id).asc));
      let shared = 0; for (const id of me.main) if (theirs.has(id)) shared++;
      const row = { cov: shared / me.main.size, shared, size: pts(st), st, i, theirs };
      if (row.size >= me.points && (!best || row.cov > best.cov || (row.cov === best.cov && row.size < best.size))) best = row;
      if (!near || Math.abs(row.size - me.points) < Math.abs(near.size - me.points)) near = row;
    });
    if (best || near) rows.push({ e, b, best: best || near, near });
  }
  rows.sort((a, b) => b.best.cov - a.best.cov || b.best.shared - a.best.shared);
  const out = {}, html = report(S, rows, me, all, out);
  return { rows, me, html, swaps: out };
}

function nameList(S, ids, max = 12) {
  const ns = [...ids].map((id) => S.model.nodes.get(id)).filter(Boolean).sort((a, b) => (KIND_RANK[a.kind] ?? 5) - (KIND_RANK[b.kind] ?? 5));
  const big = ns.filter((n) => n.kind === 'keystone' || n.kind === 'notable');
  const smalls = ns.length - big.length;
  return big.slice(0, max).map((n) => `<b>${esc(n.name)}</b>`).join(', ') + (big.length > max ? ` and ${big.length - max} more notables` : '')
    + (smalls ? `${big.length ? ', plus ' : ''}${smalls} small passive${smalls > 1 ? 's' : ''}` : '');
}

const SLOT_OF = { boots: 'Boots', gloves: 'Gloves', helmet: 'Helmet', amulet: 'Amulet', belt: 'Belt', body: 'Body Armour', bodyarmour: 'Body Armour',
  'mainhand(weaponseti)': 'Weapon 1', weapon1: 'Weapon 1', 'offhand(weaponseti)': 'Weapon 2', weapon2: 'Weapon 2', leftring: 'Ring 1', ring1: 'Ring 1',
  rightring: 'Ring 2', ring2: 'Ring 2', extraring: 'Ring 3', ring3: 'Ring 3', flask1: 'Flask 1', flask2: 'Flask 2', charm1: 'Charm 1', charm2: 'Charm 2', charm3: 'Charm 3',
  charm4: 'Charm 4', charm5: 'Charm 5', charm6: 'Charm 6', coin1: "Prospero's Coin 1", coin2: "Prospero's Coin 2" };
const SLOT_ORDER = ['Weapon 1', 'Weapon 2', 'Helmet', 'Body Armour', 'Gloves', 'Boots', 'Amulet', 'Ring 1', 'Ring 2', 'Ring 3', 'Belt', 'Flask 1', 'Flask 2', 'Charm 1', 'Charm 2', 'Charm 3', 'Charm 4', 'Charm 5', 'Charm 6', "Prospero's Coin 1", "Prospero's Coin 2"];
const group = (slot) => (/^Ring/.test(slot) ? 'Ring' : /^Charm/.test(slot) ? 'Charm' : /Coin \d$/.test(slot) ? "Prospero's Coin" : slot);     // rings, charms and coins swap freely
const pat = (t) => t.toLowerCase().replace(/[+-]?\d+(\.\d+)?/g, '#').replace(/\s+/g, ' ').trim();
const amount = (t) => (t.match(/\d+(\.\d+)?/g) || []).reduce((s, x) => s + +x, 0);
// a modifier line without the calculator's marks ("{crafted}", "(rune)"), on both sides alike
const plain = (l) => l.replace(/^(\{[^}]*\})+/, '').replace(/\s*\((implicit|rune|enchant|crafted|fractured|desecrated)\)$/, '').trim();
// "Item Level: 80" and the like are no modifiers; "Bonded: ...", "Left ring slot: ..." and a line that ends in ":" are
const isHead = (l) => /^[A-Z][\w' ]*:(\s|$)/.test(l) && !/^(Bonded|Left ring slot|Right ring slot): /.test(l) && (!/ .* .*:$/.test(l) || /^Requirements/.test(l));
function myItem(g) {
  // (the calculator's layout: only the version the item is, its rolls as numbers; 24 Dec 2026, "(74-89)%" counted as 163)
  const lines = (isEng(g.raw) ? fromEng(g.raw) : String(g.raw || '')).replace(/\r\n/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean);
  const r = Math.max(0, lines.findIndex((l) => /^Rarity:/.test(l)));
  const rarity = ((lines[r] || '').split(':')[1] || '').trim().toLowerCase(), two = /rare|unique/.test(rarity);
  // (as Compare reads it: an advanced copy's "+56(51-62)%" is 56%, not three numbers of which none was the guide's; no headers, notes
  // or story among them, 26 Dec 2026)
  const mods = itemLines(g.raw).map(plain).filter((l) => l && !isHead(l) && !/^<ModRange/.test(l));
  // (a rare from a guide or an old code has "Planned item" for a name: its base says which one it is, 27 Dec 2026)
  return { slot: g.slot, name: (lines[r + 1] === 'Planned item' && lines[r + 2]) || lines[r + 1] || '', base: two ? lines[r + 2] || '' : '', rarity, mods };
}
// which of the guide's rolls matter most, so each slot names only the few worth chasing; anoints ("Allocates X") and
// corruption lines ("Prefix Modifier allowed") are not something to look for on a drop, so they are left out
const PRI = [/level of all/i, /maximum life/i, /energy shield/i, /resistance/i, /spirit/i, /minion|allies|presence/i, /damage/i, /speed/i, /critical/i, /strength|dexterity|intelligence|attributes/i];
const rank = (t) => { const i = PRI.findIndex((r) => r.test(t)); return i < 0 ? 99 : i; };
const SKIP = /^Allocates |Modifier allowed|^Corrupted|^Grants Skill|^(Twice Corrupted|Sanctified|Mirrored|Unidentified|Split|Fractured Item|Unmodifiable|Foil Unique.*)$/i;
function merged(mods) {
  const by = new Map();
  for (const t of mods) { const k = pat(t); if (!by.has(k)) by.set(k, []); by.get(k).push(t); }
  return [...by.values()].map((ts) => (ts.length > 1 && (ts[0].match(/\d+(\.\d+)?/g) || []).length === 1 ? ts[0].replace(/\d+(\.\d+)?/, String(ts.reduce((s, t) => s + amount(t), 0))) : ts[0]));
}
function gap(gi, it) {
  const want = merged((gi.mods || []).flatMap((t) => String(t).split('\n')).map(plain).filter((t) => t && !isHead(t) && !SKIP.test(t)));
  if (it) it = { ...it, mods: merged(it.mods) };
  if (!it) return { missing: want, low: [], score: 99 };
  const mine = new Map(it.mods.map((t) => [pat(t), t]));
  const missing = [], low = [];
  for (const t of want) {
    const y = mine.get(pat(t));
    if (!y) missing.push(t); else if (amount(y) < amount(t) * 0.75) low.push([y, t]);
  }
  return { missing, low, score: missing.length + low.length / 2 };
}
function gearReport(S, stage, title, out = {}) {
  const C = S.calc && S.calc.C;
  if (!C || !C.mine.length) return `<h4 style="margin-top:8px">Gear</h4><p class="src">Your gear is not here yet: import <b>Items and Skills</b> (or Both) from your account above, and this compares it with the guide's.</p>`;
  if (!stage) return '';
  const pool = new Map();
  const ws = C.mineSet > 1 && C.mine.some((g) => g.slot === inSet('Weapon 1', C.mineSet)) ? C.mineSet : wornSet(C.mine), hand = (s) => (!(ws > 1) ? s : inSet('Weapon 1', ws) === s ? 'Weapon 1' : inSet('Weapon 2', ws) === s ? 'Weapon 2' : /^Weapon [12]$/.test(s) ? `${s} (set I)` : s);     // the weapons in use, whichever set they are in (and those of set I are not, then: the guide's weapon was tried in their place, where it changed nothing, 26 Dec 2026)
  for (const g of C.mine) { const it = myItem(g), k = group(hand(it.slot)); if (!pool.has(k)) pool.set(k, []); pool.get(k).push(it); }
  // (the guide's weapons are those of the set it fights with too: 22 steps of 17 builds fight with set II, and your weapon was held
  // against the one in their set I; 26 Dec 2026)
  const key = (g) => String(g.slot).toLowerCase().replace(/\s+/g, ''), inTheirs = `(weaponset${'i'.repeat(stage.weaponSet || 1)})`;
  const swapped = stage.weaponSet > 1 && (stage.gear || []).some((g) => key(g) === 'mainhand' + inTheirs);
  const slotAt = (g) => { const k = key(g), h = /^(mainhand|offhand)\(|^weapon([12])$/.exec(k); return swapped && h ? (k.endsWith(inTheirs) ? (h[1] === 'mainhand' ? 'Weapon 1' : 'Weapon 2') : null) : SLOT_OF[k]; };
  const guide = (stage.gear || []).map((g) => ({ ...g, at: slotAt(g) })).filter((g) => g.at)
    .sort((a, b) => (!!b.unique - !!a.unique) || SLOT_ORDER.indexOf(a.at) - SLOT_ORDER.indexOf(b.at));
  const get = [], improve = [], fine = [], flasks = [], same =(a, b) => a && b && a.toLowerCase() === b.toLowerCase();
  const taken = new Map(), used = new Set(), give = (gi, it) => { taken.set(gi, it); used.add(it); };
  const free = (gi) => (pool.get(group(gi.at)) || []).filter((x) => !used.has(x));
  for (const gi of guide) if (gi.unique) { const it = free(gi).find((x) => same(x.name, gi.name)); if (it) give(gi, it); }
  const pairs = guide.filter((gi) => !gi.unique).flatMap((gi) => free(gi).map((it) => ({ gi, it, score: gap(gi, it).score }))).sort((a, b) => a.score - b.score || (hand(a.it.slot) !== a.gi.at) - (hand(b.it.slot) !== b.gi.at));
  for (const p of pairs) if (!taken.has(p.gi) && !used.has(p.it)) give(p.gi, p.it);
  for (const gi of guide) if (!taken.has(gi)) { const l = free(gi), it = l.find((x) => hand(x.slot) === gi.at) || l[0]; if (it) give(gi, it); }
  const worn = new Set(C.mine.map((g) => hand(g.slot))), open = (gi) => { const s = [gi.at, ...SLOT_ORDER.filter((x) => group(x) === group(gi.at) && x !== gi.at && x !== 'Ring 3')].find((x) => !worn.has(x)) || gi.at; worn.add(s); return s; };
  for (const gi of guide) {
    const it = taken.get(gi) || null;
    const slot = group(gi.at) === gi.at ? gi.at : group(gi.at), yours = it ? `your <b class="r-${esc(it.rarity)}">${esc(it.name)}</b>` : 'nothing worn there';
    const magic = /^(Flask|Charm)/.test(gi.at);
    const swap = () => /^(Flask|Charm)/.test(gi.at) || (out.pairs = out.pairs || []).push({ slot, at: it && it.slot ? it.slot : inSet(open(gi), ws), gi, it });
    if (gi.unique) {
      if (it && same(it.name, gi.name)) fine.push(slot);
      else swap(), get.push(`<li><b>${slot}:</b> get <b class="r-unique">${esc(gi.name)}</b> <small>(unique ${esc(gi.base || '')})</small>, in place of ${yours}.</li>`);
    } else if (magic) {                                           // flasks and charms: the kind matters, not the rolls or tier
      const kind = (String(gi.name).match(/(Life Flask|Mana Flask|\w+ Charm)$/) || [String(gi.name)])[0];
      if (it && (it.name + ' ' + it.base).toLowerCase().includes(kind.toLowerCase())) fine.push(slot);
      else flasks.push(`${/^[AEIOU]/.test(kind) ? 'an' : 'a'} <b>${esc(kind)}</b> <small>(yours: ${it ? esc(it.name) : 'none'})</small>`);
    } else {
      const d = gap(gi, it);
      if (it && !d.missing.length && !d.low.length) { fine.push(slot); continue; }
      swap();
      // the 4 rolls that matter most (the rest on hover), then up to 2 that are there but much lower
      const miss = d.missing.slice().sort((a, b) => rank(a) - rank(b)), low = d.low.slice().sort((a, b) => rank(a[1]) - rank(b[1]));
      const parts = d.missing.length || d.low.length ? [] : ['any will do'];
      if (miss.length) parts.push(`look for ${miss.slice(0, 4).map((t) => `<b>${esc(t)}</b>`).join(', ')}${miss.length > 4 ? ` <small title="${esc(miss.slice(4).join('\n'))}">and ${miss.length - 4} more</small>` : ''}`);
      if (low.length) parts.push(`higher ${low.slice(0, 2).map(([y, t]) => `<b>${esc(t)}</b> <small>(yours: ${esc(y)})</small>`).join(', ')}`);
      improve.push([d.score, `<li><b>${slot}</b>, ${yours} <small>(the guide's: a rare ${esc(gi.base || gi.name)})</small>: ${parts.join('; ')}.</li>`]);
    }
  }
  let h = `<h4 style="margin-top:8px">Gear: what to change, against the guide's at "${esc(title)}"</h4>`;
  if (!guide.length) return h + '<p class="src">This guide stage lists no gear.</p>';
  h += '<ul class="adv">';
  if (get.length) h += `<li class="gearHead">Uniques the guide is built around:</li>${get.join('')}`;
  if (improve.length) h += `<li class="gearHead">${get.length ? 'Then, b' : 'B'}iggest gaps first (the guide's rolls you are missing):</li>${improve.sort((a, b) => b[0] - a[0]).map((x) => x[1]).join('')}`;
  if (flasks.length) h += `<li><b>Flasks and charms:</b> the guide uses ${flasks.join(', ')}.</li>`;
  const fineSlots = [...new Set(fine)];
  if (fineSlots.length) h += `<li>Already like the guide's: ${fineSlots.join(', ')}.</li>`;
  return h + '</ul>';
}

function report(S, rows, me, all, out = {}) {
  const m = S.model;
  if (!rows.length) return `<div class="nearBox"><div class="nearLab">Closest guide</div><p>No guide build here for ${esc(m.asc ? m.asc.name : m.cls.name)} yet.${all ? '' : ' <button data-a="cmpAll">Compare with every class</button>'}</p></div>`;
  const top = rows[0], pc = (x) => Math.round(x * 100) + '%';
  const lvl = top.best.cov >= 0.55 ? 'ok' : top.best.cov >= 0.35 ? 'warn' : 'bad';
  let h = `<div class="nearBox near-${lvl}"><div class="nearLab">Closest guide</div>`
    + `<div class="nearTop"><a class="nearName" href="./?build=${encodeURIComponent(top.e.slug)}" title="Show this guide on the left">${esc(top.e.name)}</a><b class="nearPc">${pc(top.best.cov)}</b></div>`
    + `<div class="nearBar"><i style="width:${Math.round(top.best.cov * 100)}%"></i></div>`;
  // what it is close to
  const verdict = top.best.cov >= 0.8 ? 'follows' : top.best.cov >= 0.55 ? 'is close to' : top.best.cov >= 0.35 ? 'is loosely like' : 'does not follow any of our guides; the nearest is';
  h += `<p>Your tree (${me.main.size} passives) <b>${verdict}</b> ${top.best.cov >= 0.35 ? 'this guide' : 'this one'}: `
    + `${top.best.shared} of your ${me.main.size} passives are in its "${esc(StepLevels.shown(top.best.st))}" tree (${pc(top.best.cov)}).</p>`;
  // the others
  const others = '<table class="cmp"><tr><th>Guide</th><th title="Share of your passives that its best-fitting stage also takes">Match</th><th>Its stage</th></tr>'
    + rows.slice(1, 6).map((r) => `<tr><td><a href="./?build=${encodeURIComponent(r.e.slug)}" title="${esc(r.e.class + ' / ' + r.e.ascendancy)}">${esc(r.e.name)}</a></td><td>${pc(r.best.cov)}</td><td>${esc(StepLevels.shown(r.best.st))} (${r.best.size})</td></tr>`).join('')
    + '</table>';
  // advice from the closest guide
  const extra = [...me.main].filter((id) => !top.best.theirs.has(id));
  const stages = top.b.stages.filter((st) => !st.sameAs && st.alloc);
  // the guide's next stage up from this tree (its stages run in order): the first with more points; for passives and gear
  const next = stages.find((st) => pts(st) > me.points) || top.best.st;
  // (not what an anointment or a jewel gives there: no point takes those, so they have a line of their own; 24 Dec 2026)
  const gave = new Set((next && next.granted) || []), given = [...gave].filter((id) => !me.main.has(id) && S.model.nodes.get(id));
  const order = next ? next.alloc.map(([id]) => id).filter((id) => !gave.has(id) && !me.main.has(id) && S.model.nodes.get(id) && !S.model.nodes.get(id).asc) : [];
  const nextBig = order.filter((id) => ['notable', 'keystone'].includes(S.model.nodes.get(id).kind)).slice(0, 8);
  h += '<h4>Passives: what to change, going by this guide</h4><ul class="adv">';
  if (nextBig.length) h += `<li><b>Next to take</b> (from its next stage up, "${esc(StepLevels.shown(next))}", ${pts(next)} points): ${nextBig.map((id) => esc(S.model.nodes.get(id).name)).join(', ')}.</li>`;
  if (given.length) h += `<li><b>Given there by an anointment or a jewel</b>, no points: ${nameList(S, given, 6)}.</li>`;
  if (extra.length) h += `<li><b>Yours but not the guide's</b> (${extra.length}): ${nameList(S, extra)}. Worth a second look: points the guide spends elsewhere.</li>`;
  // the ascendancy's notables only (the small ones between them follow), against the guide's next stage
  const bigAsc = (id) => { const n = S.model.nodes.get(id); return n && n.asc && (n.kind === 'notable' || n.kind === 'keystone'); };
  const theirAsc = new Set(((next || top.best.st).alloc || []).map(([id]) => id).filter(bigAsc));
  // (the free ones count on both sides: every Blood Mage was told that the guide will have Sanguimancy, which it had, 27 Dec 2026)
  const myAsc = [...me.ascAll].filter(bigAsc);
  const ascMissing = [...theirAsc].filter((id) => !me.ascAll.has(id)), ascOther = myAsc.filter((id) => !theirAsc.has(id));
  const names = (ids) => [...new Set(ids.map((id) => S.model.nodes.get(id).name))].map(esc).join(', ');
  if (ascMissing.length || ascOther.length) h += `<li><b>Ascendancy:</b> ${ascMissing.length ? `by then the guide has ${names(ascMissing)}` : ''}${ascMissing.length && ascOther.length ? '; ' : ''}${ascOther.length ? `you have ${names(ascOther)}, which it does not` : ''}.</li>`;
  if (!nextBig.length && !extra.length) h += '<li>Nothing: your tree is inside the guide\'s.</li>';
  h += '</ul>';
  // gear: the same next stage's (what to aim for at about your level), or the nearest stage that lists gear
  const withGear = stages.filter((st) => (st.gear || []).length);
  const gst = (next.gear || []).length ? next : withGear.sort((a, b) => Math.abs(pts(a) - pts(next)) - Math.abs(pts(b) - pts(next)))[0];
  gearReport(S, gst, StepLevels.shown(gst), out);
  out.guide = top.e.name; out.stage = StepLevels.shown(gst);
  // a poor match: suggest guides that use the same skills
  if (top.best.cov < 0.55) {
    const sk = new Set(me.skills.map((s) => s.toLowerCase()));
    const bySkill = sk.size ? rows.filter((r) => r.b.stages.some((st) => (st.gems || []).some((g) => sk.has(String(g.skill || '').toLowerCase())))).slice(0, 3) : [];
    h += `<p class="warn">No guide here matches this tree closely, so it may be spending points that a tested build would not. `
      + (bySkill.length ? `Guides that use your skills: ${bySkill.map((r) => `<a href="./?build=${encodeURIComponent(r.e.slug)}">${esc(r.e.name)}</a> (${pc(r.best.cov)})`).join(', ')}.`
        : 'Load your skills too (a build code carries them) and the check can suggest guides that use them.') + '</p>';
  }
  if (rows.length > 1) h += `<details class="nearMore"><summary>Other close guides (${Math.min(5, rows.length - 1)})</summary>${others}</details>`;
  h += `<p class="src">Compared with the ${rows.length} guide build${rows.length > 1 ? 's' : ''} of ${all ? 'every class' : esc(m.asc ? m.asc.name : m.cls.name)}, by the passive tree. `
    + (all ? '' : '<button data-a="cmpAll">Compare with every class</button>') + '</p></div>';
  return h;
}

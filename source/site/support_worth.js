(function (root) {
  'use strict';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const n = (v) => (v >= 100 ? Math.round(v).toLocaleString('en') : +v.toFixed(v >= 10 ? 1 : 2));
  const pc = (a, b) => Math.round((b / a - 1) * 100);
  const same = (a, b) => Math.abs((a || 0) - (b || 0)) <= 1e-6 * Math.max(1, Math.abs(a || 0));
  // the damage of the whole build with it against without it, in percent (null: the calculator has no damage for the build)
  const gives = (base, e) => (e.dps == null || !base ? null : e.dps > 0 ? (base / e.dps - 1) * 100 : 100);
  // [good or bad or plain, words] for each thing besides damage that it changes on its skill
  function effects(e) {
    const a = e.without || {}, b = e.now || {}, out = [];
    const pairs = (k) => ['', '2', '3'].map((x) => k + x).filter((x) => a[x] && b[x] && !same(a[x], b[x]));
    for (const k of pairs('reach').slice(0, 1)) out.push([b[k] > a[k] ? 'good' : 'bad', `reaches ${n(a[k])} m → ${n(b[k])} m`]);
    for (const k of pairs('lasts').slice(0, 1)) out.push(['', `lasts ${n(a[k])} s → ${n(b[k])} s`]);      // (longer is not always better: Overabundance wants them short)
    if (!same(a.shots, b.shots) && (a.shots || b.shots)) out.push([(b.shots || 0) > (a.shots || 0) ? 'good' : 'bad', `${n(a.shots || 1)} → ${n(b.shots || 1)} projectiles`]);
    if (a.cooldown && b.cooldown && !same(a.cooldown, b.cooldown)) out.push([b.cooldown < a.cooldown ? 'good' : 'bad', `back in ${n(a.cooldown)} s → ${n(b.cooldown)} s`]);
    else if (a.speed && b.speed && !same(a.speed, b.speed) && pc(a.speed, b.speed)) out.push([b.speed > a.speed ? 'good' : 'bad', `used ${Math.abs(pc(a.speed, b.speed))}% ${b.speed > a.speed ? 'faster' : 'slower'}`]);
    for (const k of pairs('cost').slice(0, 1)) if (pc(a[k], b[k])) out.push([b[k] < a[k] ? 'good' : 'bad', `costs ${Math.abs(pc(a[k], b[k]))}% ${b[k] < a[k] ? 'less' : 'more'}`]);
    return out;
  }
  // one line per support: a Meta gem's own answer and those of the skills inside it put together
  function rows(list) {
    const base = (list[0] || {}).base || 0, by = new Map();
    for (const e of list.slice(1)) {
      const k = e.group + '|' + e.support, r = by.get(k) || { group: e.group, skill: e.skill, support: e.support, id: e.id, at: e.at, gives: null, effects: [] };
      if (e.dps != null) r.gives = gives(base, e);
      for (const x of effects(e)) { const t = e.skill !== r.skill ? [x[0], `${e.skill} ${x[1]}`] : x; if (!r.effects.some((y) => y[1] === t[1])) r.effects.push(t); }
      by.set(k, r);
    }
    return [...by.values()];
  }
  async function ask(req, which) {
    const r = await fetch('calc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...req, options: !/^again/.test(which || ''), power: false, supportWorth: which || 'all' }) });
    const j = await r.json();
    if (!j.ok || !j.out || !j.out._supports) throw new Error((j.out && j.out._supportsError) || j.error || 'no answer');
    return j.out;
  }
  // every condition the build offers, ticked: a support that only costs damage while a condition is off is no fault
  function ticked(options, config) {
    const c = {};
    for (const o of options || []) if (o.type === 'check' && o.section !== 'General' && !/^quest|BypassCD$/i.test(o.var)) c[o.var] = true;
    return { ...c, ...(config || {}) };
  }
  // supports the build deals more damage without, and that give nothing else the calculator can see: with the settings as they are
  // and with every condition ticked. [{skill, support, loss: percent more damage without it}]
  // reason(row): support_why.js. One with a reason needs no second look with every condition ticked (2 Jan 2027: it took as long again)
  async function costly(req, reason) {
    // (31 Dec 2026: only the ones that cost are worked out in full, and only those again: 25 seconds became about 2)
    const out = await ask(req, 'cost'), bad = rows(out._supports).filter((r) => r.gives != null && r.gives < -0.5 && !r.effects.some((x) => x[0] !== 'bad'));
    if (!bad.length) return [];
    const lost = (r) => 100 / (1 + r.gives / 100) - 100, one = (r, loss) => ({ skill: r.skill, support: r.support, group: r.group, loss });
    if (reason && bad.every(reason)) return bad.map((r) => one(r, lost(r)));
    const all = rows((await ask({ ...req, config: ticked(out._options, req.config) }, 'again:' + bad.map((r) => r.at).join(',')))._supports), of = (r) => all.find((x) => x.group === r.group && x.support === r.support);
    return bad.filter((r) => { const x = of(r); return x && x.gives != null && x.gives < -0.5; }).map((r) => one(r, Math.min(lost(r), lost(of(r)))));
  }
  const dmg = (g) => (g == null ? '-' : Math.abs(g) < 0.05 ? '0%' : `${g > 0 ? '+' : ''}${g.toFixed(1)}%`);
  // reason(row): what else its text says it gives (support_why.js), for the ones the calculator sees nothing in or that cost damage
  function table(list, reason) {
    let h = '', skill = null;
    for (const r of rows(list)) {
      if (r.group !== skill) { h += `<tr><th colspan="3">${esc(r.skill)}</th></tr>`; skill = r.group; }
      const more = reason && (r.gives == null || r.gives < 0.05) ? reason(r) : '';
      const e = [r.effects.map(([k, t]) => `<span class="${k ? `sw${k}` : ''}">${esc(t)}</span>`).join('; '), more && `<small>${esc(more)}</small>`].filter(Boolean).join('<br>');
      h += `<tr><td>${esc(r.support)}</td><td class="v ${r.gives > 0.05 ? 'swgood' : r.gives < -0.05 ? 'swbad' : ''}">${dmg(r.gives)}</td><td>${e || (r.gives == null || Math.abs(r.gives) < 0.05 ? '<small>nothing the calculator can count: see its text</small>' : '')}</td></tr>`;
    }
    return h ? `<table class="swT"><tr><th>Support</th><th>Damage</th><th>Also</th></tr>${h}</table>` : '';
  }
  const api = { ask, rows, effects, gives, costly, table, ticked };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SupportWorth = api;
}(typeof window !== 'undefined' ? window : globalThis));

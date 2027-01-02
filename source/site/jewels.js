// Jewels in the tree's sockets: pick a jewel type and its modifiers, or a unique jewel.
//
// From the game's data (tools/build_jewel_data.py): Ruby, Emerald, Sapphire and Diamond roll different
// modifiers; a jewel has up to two prefixes and two suffixes, one of each family. The Time-Lost versions do not
// give their modifiers to you directly: each is added to the small passives (or the notables) you have
// allocated inside the jewel's radius. Totals (extras.js) count jewels at their highest roll.
import { bareName, isEng, itemLines } from './item_text.js';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SLOTS = [['prefix', 'Prefix'], ['prefix', 'Prefix'], ['suffix', 'Suffix'], ['suffix', 'Suffix']];

export async function initJewels(ctx) {
  const { S } = ctx;
  const D = await fetch('data/jewels.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!D) return null;
  const modOf = new Map(D.mods.map((m) => [m.id, m])), baseOf = new Map(D.bases.map((b) => [b.id, b])), uniqueOf = new Map(D.uniques.map((u) => [u.name, u]));
  const get = (id) => S.model.jewels.get(id);
  function set(id, j) {
    if (!j || (!j.base && !j.unique)) S.model.jewels.delete(id); else S.model.jewels.set(id, j);
    ctx.persist(); ctx.changed();
  }
  const fits = (m, base) => m.tags.some((t) => base.tags.includes(t));
  const where = (m) => (m.rt === 1 ? 'Small passives in radius: ' : m.rt === 2 ? 'Notables in radius: ' : '');

  // how far a radius jewel reaches, with what it rolled ("Upgrades Radius to Medium"), at the game's own sizes on the tree
  const size = (id) => ((S.tree.jewelRadii || []).find((r) => r.id === id) || {}).radius || 0;
  const reach = (base, mods) => mods.reduce((r, x) => (/Upgrades Radius to Medium/.test(x.text) ? size('Medium') : /Upgrades Radius to Large/.test(x.text) ? size('Large') : r), base.radius && size('Small'));
  // what a socket's jewel says: { name, lines: [text], unique }
  function describe(j) {
    if (!j) return null;
    if (j.raw) return { name: j.name, unique: j.unique === true, lines: j.lines || [], note: j.guide ? "The guide's jewel" : 'Your own jewel' };
    if (j.unique) { const u = uniqueOf.get(j.unique); return u ? { name: u.name, unique: true, lines: u.mods, note: `${u.base} · ${u.source}${u.limit ? ' · limited to ' + u.limit : ''}` } : null; }
    const base = baseOf.get(j.base); if (!base) return null;
    const mods = (j.mods || []).map((id) => modOf.get(id)).filter(Boolean);
    return { name: base.name, lines: mods.map((m) => where(m) + m.text), note: base.radius ? `Works on passives within ${reach(base, mods)} of the socket` : '' };
  }
  function tip(nodeId) {
    const d = describe(get(nodeId)); if (!d) return '';
    return `<div class="recipe"><span class="${d.unique ? 'juniq' : 'jname'}">${esc(d.name)}</span>${d.lines.map((l) => `<br>${esc(l)}`).join('')}${d.note ? `<br><i>${esc(d.note)}</i>` : ''}</div>`;
  }
  // a character's own jewel, from the calculator's text for it -> what the socket keeps (extras.js fromEng)
  function fromText(raw) {
    const L = String(raw || '').replace(/^Rarity: RELIC$/m, 'Rarity: UNIQUE').split('\n').map((x) => x.trim()).filter(Boolean), r = L.findIndex((x) => /^Rarity:/i.test(x));
    if (r < 0) return null;
    const rarity = L[r].split(':')[1].trim().toLowerCase(), two = /rare|unique/.test(rarity);
    const lines = L.slice(r + (two ? 3 : 2)).filter((x) => !/^-+$/.test(x) && !/^[A-Z][\w' ]*:/.test(x) && !/^(Corrupted|Mirrored)$/.test(x))
      .map((x) => x.replace(/^(\{[^}]*\})+/, '').trim()).filter(Boolean);
    // (the calculator's own layout: only the version the jewel is, its rolls as numbers; 24 Dec 2026, every version and "(8-12)%")
    if (isEng(L.join('\n'))) lines.splice(0, lines.length, ...itemLines(L.join('\n')).map((x) => x.replace(/ \((implicit|rune|enchant|crafted|fractured|desecrated)\)$/, '')).filter((x) => x !== 'Corrupted'));
    return { raw: L.join('\n'), name: rarity === 'unique' ? bareName(L[r + 1] || 'Jewel', rarity) : (two ? L[r + 2] : L[r + 1]) || 'Jewel', unique: rarity === 'unique', lines };
  }
  // the stat lines the socketed jewels give right now, at their highest rolls (for Totals)
  // guides: the guide's own jewels in the tree's sockets (extras.js guideRows; Totals left them out before 26 Dec 2026)
  function statLines(guides = []) {
    const m = S.model, eff = m.eff(), out = [];
    // the passives of a kind (1 small, 2 notable) taken in a socket's circle
    const inside = (socket, nodeId, radius, kind) => {
      let n = 0;
      for (const [id, mode] of eff) {
        const p = m.nodes.get(id);
        if (p.asc || id === nodeId || (mode && mode !== (S.mode || 1))) continue;
        // (an attribute passive is not a "Small Passive Skill" to these: the calculator's ModParser; counted before 23 Dec 2026)
        if ((p.kind === 'notable' ? 2 : p.kind === 'small' ? 1 : 0) === kind && Math.hypot(p.x - socket.x, p.y - socket.y) <= radius) n++;
      }
      return n;
    };
    for (const [nodeId, j] of [...m.jewels, ...guides]) {
      if (!eff.has(nodeId) && !j.guide) continue;
      if (j.raw) {
        // your own jewel: what it adds to the passives round it counts once a passive, as one picked here does (24 Dec 2026: it
        // was left out). Its size: "Radius: Small", or what it was upgraded to
        const socket = m.nodes.get(nodeId), at = (rx) => size((rx.exec(j.raw) || [])[1]), radius = Math.max(at(/^Radius: (\w+)/m), at(/Upgrades Radius to (\w+)/));
        for (const l of j.lines || []) {
          const g = /^(Small|Notable) Passive Skills in Radius also grant (.+)$/i.exec(l);
          if (g && socket && radius) for (let k = inside(socket, nodeId, radius, /^s/i.test(g[1]) ? 1 : 2); k > 0; k--) out.push(g[2]);
          else if (!/in radius/i.test(l)) out.push(l);
        }
        continue;
      }
      if (j.unique) { const u = uniqueOf.get(j.unique); if (u) out.push(...u.mods.map((x) => x.replace(/\((-?[\d.]+)-(-?[\d.]+)\)/g, '$2'))); continue; }
      const base = baseOf.get(j.base), socket = m.nodes.get(nodeId); if (!base || !socket) continue;
      const mods = (j.mods || []).map((id) => modOf.get(id)).filter(Boolean);
      // ("increased Effect of Small / Notable Passive Skills in Radius" is listed as its own line, not worked in: Build stats has it)
      const radius = reach(base, mods);
      for (const x of mods) {
        if (!x.rt || x.rt === 3 || !base.radius) { out.push(...x.hi); continue; }
        for (let k = inside(socket, nodeId, radius, x.rt); k > 0; k--) out.push(...x.hi);
      }
    }
    return out;
  }

  // the jewels picked by hand, for the engine (calc.js): [{node, name, unique, mods}] in the calculator's wording, at
  // their highest rolls. A unique goes by name only: the engine uses the calculator's own text for it.
  function forEngine(jewels = S.model.jewels) {
    const out = [];
    for (const [node, j] of jewels) {
      if (j.guide) { out.push({ ...j.guide, node }); continue; }        // (a guide's, kept in a save: sent as the guide has it)
      if (j.raw) { out.push({ node, name: j.name, unique: j.unique === true, mods: j.lines || [], pob: j.raw }); continue; }
      if (j.unique) { out.push({ node, name: j.unique, unique: true, mods: [] }); continue; }
      const base = baseOf.get(j.base); if (!base) continue;
      const mods = (j.mods || []).map((id) => modOf.get(id)).filter(Boolean).flatMap((x) => x.hi.map((l) =>
        x.rt === 1 ? 'Small Passive Skills in Radius also grant ' + l : x.rt === 2 ? 'Notable Passive Skills in Radius also grant ' + l : l));
      out.push({ node, name: base.name, base: base.name, unique: false, rarity: 'rare', mods });
    }
    return out;
  }

  // the chooser inside the socket's popup
  function html(n) {
    const j = get(n.id) || (S.guideJewel && S.guideJewel(n.id)) || {}, base = baseOf.get(j.base);
    let h = `<label>Jewel <select id="jwBase"><option value="">empty</option>${j.raw ? `<option value="own" selected>${esc(j.name)} (${j.guide ? "the guide's" : 'your own'})</option>` : ''}${D.bases.map((b) => `<option value="${b.id}" ${j.base === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}
      <optgroup label="Unique jewels">${D.uniques.map((u) => `<option value="u:${esc(u.name)}" ${!j.raw && j.unique === u.name ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</optgroup></select></label>`;
    if (j.unique || j.raw) { const d = describe(j); h += `<div class="jlines">${d ? d.lines.map(esc).join('<br>') + `<br><i>${esc(d.note)}</i>` : ''}</div>`; }
    else if (base) {
      const chosen = (j.mods || []).map((id) => modOf.get(id));
      SLOTS.forEach(([kind, label], k) => {
        const cur = chosen[k];
        const taken = new Set(chosen.filter((x, i) => x && i !== k).flatMap((x) => x.family));
        const opts = D.mods.filter((m) => m.kind === kind && fits(m, base) && !m.family.some((f) => taken.has(f)));
        h += `<label>${label} <select class="jwMod" data-k="${k}"><option value="">none</option>${opts.map((m) => `<option value="${m.id}" ${cur && cur.id === m.id ? 'selected' : ''}>${esc(where(m) + m.text)}</option>`).join('')}</select></label>`;
      });
      if (base.radius) h += `<div class="jlines"><i>A Time-Lost jewel adds its modifiers to the passives you have allocated within ${reach(base, chosen.filter(Boolean))} of this socket.</i></div>`;
    }
    return h;
  }
  function bind(n, reopen) {
    const b = $('#jwBase'); if (!b) return;
    b.onchange = () => {
      const v = b.value; if (v === 'own') return;
      if (!v) S.model.jewels.delete(n.id);      // (your own out first: with one in the guide's socket, "empty" put the guide's jewel back, 28 Dec 2026)
      if (!v && S.guideJewel && S.guideJewel(n.id)) (S.jewelsOut = S.jewelsOut || new Set()).add(n.id);      // (the guide's: left out from here on)
      // (the area of the jewel taken out goes with it: its passives stood on nothing and nothing said so, 27 Dec 2026)
      const m = S.model, was = m.unconnected([]).length;
      m.zones = m.zones.filter((z) => m.socketOf(z) !== n.id || (z.kind === 'ring' && v === 'u:Controlled Metamorphosis'));
      if (m.startsBy.includes(n.id)) { m.startsBy = m.startsBy.filter((id) => id !== n.id); if (!m.startsBy.length) m.starts = []; }
      set(n.id, !v ? null : v.startsWith('u:') ? { unique: v.slice(2) } : { base: v, mods: [null, null, null, null] });
      reopen(n);
      const k = m.unconnected([]).length - was;
      if (k > 0) ctx.toast(`${k} passive${k > 1 ? 's' : ''} no longer join${k > 1 ? '' : 's'} up: only that jewel held ${k > 1 ? 'them' : 'it'} up`);
    };
    document.querySelectorAll('.jwMod').forEach((sel) => {
      sel.onchange = () => {
        const j = { ...(get(n.id) || {}) }; j.mods = [...(j.mods || [null, null, null, null])]; j.mods[+sel.dataset.k] = sel.value || null;
        set(n.id, j); reopen(n);
      };
    });
  }
  return { html, bind, tip, statLines, describe, forEngine, fromText, get, set, D };
}

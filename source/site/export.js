// Export this build: what is on the tree now, with its skills, jewels and the gear Build Stats uses, as a Path of

// (engine_host.js / eng_engine.py "export"), so the calculator and every site that takes its codes can read it.
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

import { showImportPanel } from './import.js';

export function initExport(ctx) {
  const $ = (s) => document.querySelector(s), { S } = ctx;
  const panel = $('#importPanel'), btn = $('#exportBtn');
  if (!btn || !S.calc) { if (btn) btn.style.display = 'none'; return null; }
  let code = '', busy = false, made = '', turn = 0;       // made: the build the code is of; turn: which opening of the panel asked
  const now = () => JSON.stringify({ ...S.calc.request(), command: undefined });
  const post = (body) => fetch('calc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json())
    .catch(() => ({ ok: false, error: 'the program did not answer. Close it and start it again' }));

  // the guide's name only while the tree is the guide's: a character or a save loaded over a picked guide went out under the guide's
  // name (24 Dec 2026)
  const titleOf = (req) => (S.plan && S.plan.b && S.treeOf === `${S.plan.b.slug}|${S.plan.i}` ? S.plan.b.name : `${req.asc ? req.ascName : req.cls} level ${req.level}`);

  // what goes in, counted, so a missing half (no gear, no skills) shows before the link is sent
  function contents(req) {
    const n = (k, one, many = one + 's') => `${k} ${k === 1 ? one : many}`;
    const skills = req.skills.filter((r) => r.gem && !String(r.gem).startsWith('?')).length;
    const whose = S.calc.C.gearFrom === 'mine' ? ' (your own gear)' : S.calc.C.gearFrom === 'build' ? ' (the build\'s gear)' : '';
    const missing = [!req.alloc.length && 'passives', !skills && 'skills', !req.gear.length && 'gear'].filter(Boolean);
    return `<p><b>${esc(req.asc ? req.ascName : req.cls)}, level ${esc(req.level)}</b>: ${n(req.alloc.length, 'passive')}, ${n(skills, 'skill')}, ${n(req.gear.length, 'item')}${req.gear.length ? whose : ''}, ${n(req.jewels.length, 'tree jewel')}.</p>`
      // passives joined only by a From Nothing jewel the guide does not list: the calculator takes them off on loading
      // (22 Dec 2026, tools/test_export.py: up to 129 of 151); this program keeps them
      + (S.model.zones.some((z) => z.kind === 'fromNothing') && !req.jewels.some((j) => /From Nothing/i.test(j.pob || '')) ? '<p class="note">Some of its passives are joined by a From Nothing jewel. This app opens them all; another build planner may leave some out until you add that jewel there.</p>' : '')
      // (nor can either program join passives from another class's start with no jewel that opens it: 5 early stages of two guides, 27 Dec 2026)
      + (S.model.starts.length && !req.jewels.some((j) => /Split Personality|starting point/i.test(JSON.stringify(j))) ? '<p class="bad">Some of its passives grow from another class\'s start, and no jewel in it opens that start. Put the Split Personality in first, or the code can not be read back.</p>' : '')
      + (missing.length ? `<p class="bad">It has no ${missing.join(' and no ')}. For your own character, open Character and import Both first.</p>` : '');
  }
  function render() {
    code = ''; busy = false; turn++;
    panel.dataset.mode = 'export';
    panel.innerHTML = `<h3>Export this build</h3>
      <p class="note">Makes a link or a code of the build on your tree now. A friend can paste it into Import a build here, or into another build planner.</p>
      <div id="exHas">${contents(S.calc.request())}</div>
      <div class="btns"><button id="exGo">Generate</button><button id="exClose">Close</button></div>
      <textarea id="exText" readonly spellcheck="false" placeholder="The code appears here"></textarea>
      <div class="btns"><button id="exCopy" disabled>Copy</button><button id="exShare" disabled title="Puts the build on pobb.in and gives you a short link">Share link</button></div>
      <div id="exStatus"></div>`;
    $('#exGo').onclick = generate; $('#exCopy').onclick = copy; $('#exShare').onclick = share;
    $('#exClose').onclick = () => showImportPanel(false);
  }
  const say = (cls, text) => { const el = $('#exStatus'); if (el) el.innerHTML = text ? `<p class="${cls}">${esc(text)}</p>` : ''; };
  const lock = (on) => { busy = on; for (const id of ['#exGo', '#exCopy', '#exShare']) { const b = $(id); if (b) b.disabled = on || (id !== '#exGo' && !code); } };

  // a skill the calculator has no gem for (Accelerated Growth) goes out as a line with no name: said by name (27 Dec 2026)
  async function noGem(req) {
    try {
      const bin = Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
      const gems = (await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('deflate'))).text()).match(/<Gem [^>]*>/g) || [];
      if (!gems.some((g) => / nameSpec=""/.test(g) && !/ (gemId|skillId)="[^"]/.test(g))) return [];
      const end = (id) => id.split('/').pop().toLowerCase(), has = new Set(gems.map((g) => end((/ gemId="([^"]*)"/.exec(g) || ['', ''])[1])));
      return [...new Set(req.skills.flatMap((r) => [r.gem, ...(r.supports || [])]).filter((id) => id && id[0] !== '?' && !has.has(end(id))))]
        .map((id) => (S.skills.G.byId.get(id) || {}).name).filter(Boolean);
    } catch { return []; }
  }

  async function generate() {
    if (busy) return;
    const mine = turn, of = now();
    code = ''; $('#exText').value = ''; lock(true); say('note', 'Making the code...');
    let req = { ...S.calc.request(), options: false };
    $('#exHas').innerHTML = contents(req);
    // attribute passives the guide leaves open: picked the way Build Stats counts them, or they would give nothing
    const first = await post({ page: req });
    const filled = first.ok ? S.calc.fillReq(req, first.out) : null;
    if (filled) req = filled;
    const r = await post({ page: { ...req, title: titleOf(req) }, export: true });
    if (mine !== turn) return;                            // closed and opened again meanwhile: this answer is for the old one
    if (panel.dataset.mode !== 'export' || !$('#exText')) { busy = false; return; }
    if (r.ok && r.code) { code = r.code; made = of; $('#exText').value = code; }
    const lost = code ? await noGem(req) : [];
    if (mine !== turn) return;
    if (panel.dataset.mode !== 'export' || !$('#exText')) { busy = false; return; }
    lock(false);
    if (!code) return say('bad', 'No code made: ' + (r.error || 'the program gave no answer'));
    say('good', 'Ready. Press Share link for a short link, or Copy for the code.');
    if (r.left && r.left.length) $('#exStatus').innerHTML += `<p class="bad">Not in the code, because the calculator does not know ${r.left.length > 1 ? 'these items' : 'this item'} yet: ${esc(r.left.map((x) => x.replace(/\s*\([^)]*\)$/, '')).join(', '))}.</p>`;
    if (lost.length) $('#exStatus').innerHTML += `<p class="bad">Not in the code, because the calculator does not know ${lost.length > 1 ? 'these skills' : 'this skill'} yet: ${esc(lost.join(', '))}.</p>`;
  }
  // the build was changed after its code was made (23 Dec 2026: Share sent the build as it was before): made again first
  async function fresh() {
    if (!code || made === now()) return true;
    await generate();
    return !!code;
  }
  async function copy() {
    const box = $('#exText');
    if (busy || (box.value === code && !(await fresh()))) return;      // (a link already made is copied as it is)
    try { await navigator.clipboard.writeText(box.value); } catch { box.focus(); box.select(); document.execCommand('copy'); }
    ctx.toast('Copied');
  }
  async function share() {
    if (busy || !code || !(await fresh())) return;
    const mine = turn;
    lock(true); say('note', 'Making the link...');
    const r = await fetch('export-share', { method: 'POST', body: code }).then((x) => x.json()).catch(() => ({ ok: false, error: 'the program did not answer' }));
    if (mine !== turn) return;
    if (panel.dataset.mode !== 'export' || !$('#exText')) { busy = false; return; }
    lock(false);
    if (!r.ok) return say('bad', `No link made: ${r.error}. Copy still gives the code, which works the same.`);
    $('#exText').value = r.link; $('#exShare').disabled = true;
    say('good', 'Your link is ready: press Copy and send it. Anyone with the link can see the build. It holds nothing about your account.');
  }
  btn.onclick = () => {
    if (panel.classList.contains('show') && panel.dataset.mode === 'export') { showImportPanel(false); return; }
    render(); showImportPanel(true);
  };
  // another build picked with the panel open: the last one's link could still be copied (25 Dec 2026)
  const reset = () => { if (panel.classList.contains('show') && panel.dataset.mode === 'export') render(); };
  return { generate, render, titleOf, reset };
}

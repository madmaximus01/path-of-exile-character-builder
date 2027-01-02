// Import a build: a link to a build on a website, or the code a site's export / Copy button gives, becomes one of the
// Build Planner list's builds (every stage, skills, gear, jewels), read by the same readers as the guide builds.
// The page's small server does the reading (tools/tree_server.py POST /import -> tools/import_build.py).
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function placeImportPanel() {
  const p = document.querySelector('#importPanel');
  if (p && p.classList.contains('show')) p.style.maxHeight = `${Math.max(180, Math.round(innerHeight - p.getBoundingClientRect().top - document.querySelector('#right').scrollTop - 10))}px`;
}
export function showImportPanel(on) {
  document.querySelector('#importPanel').classList.toggle('show', on);
  dispatchEvent(new CustomEvent('poe2importPanel', { detail: on }));
  placeImportPanel();
}

export function initImport(ctx) {
  const $ = (s) => document.querySelector(s);
  const panel = $('#importPanel');
  const SOURCES = `<ul class="imSrc">
      <li><b>A build code</b>: from another build planner, or a site's export or copy button: Mobalytics (Copy Code), Maxroll, poe.ninja, pobb.in, pobarchives.com</li>
      <li><b>A link</b>: pobb.in, a build link of poe.ninja, a Maxroll planner or build guide, a Mobalytics build, a pobarchives.com build</li>
      <li><b>The game's Build Planner file</b> (the text of a .build file)</li></ul>`;

  async function listImports() {
    const reg = await fetch('imports', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
    const rows = Object.keys(reg).map((slug) => {
      const b = ctx.S.builds.find((x) => x.slug === slug);
      return b ? `<div class="imRow"><span style="min-width:0;overflow-wrap:anywhere"><b>${esc(b.ascendancy)}</b>: ${esc(b.name)}</span>
        <span class="btns"><button data-open="${esc(slug)}">Open</button><button data-rm="${esc(slug)}" title="Take it out of the list again">Delete</button></span></div>` : '';
    }).join('');
    if (!$('#imList')) return;                                  // (Export this build was opened in its place meanwhile)
    $('#imList').innerHTML = rows ? `<h4>Builds you imported</h4>${rows}` : '';
  }
  function render() {
    panel.dataset.mode = 'import';                             // (Export this build, export.js, opens in the same place)
    panel.innerHTML = `<h3>Import a build</h3>
      <p class="note">It joins the builds on the left with every stage the site gives, its skills, gear and jewels, checked against the game's rules.</p>
      ${SOURCES}
      <textarea id="imText" placeholder="Paste a link or a code here" spellcheck="false"></textarea>
      <div class="btns"><button id="imGo">Import</button><button id="imClose">Close</button></div>
      <div id="imStatus"></div><div id="imList"></div>`;
    $('#imGo').onclick = go;
    $('#imClose').onclick = () => showImportPanel(false);
    listImports();
  }
  async function go() {
    const text = $('#imText').value.trim();
    if (!text) return ctx.toast('Paste a link or a code first');
    const st = $('#imStatus'), press = $('#imGo');
    press.disabled = true;
    st.innerHTML = `<p class="note">Reading it${/mobalytics|pobarchives|maxroll\.gg\/poe2\/build-guides/i.test(text) ? ' (this site is slow to answer: up to a minute)' : ''}...</p>`;
    let r;
    try {
      r = await fetch('import', { method: 'POST', body: text }).then((x) => x.json());
    } catch (e) {
      r = { ok: false, error: 'the program did not answer. Close it and start it again' };
    }
    // (Export opened in its place, or Import closed and opened again, while it was read: the build was in the list and nothing
    // showed it, 24 Dec 2026)
    press.disabled = false;
    if (!st.isConnected) ctx.toast(r.ok ? `Imported: ${r.builds.map((b) => b.name).join(', ')}` : `Not imported: ${r.error}`);
    if (!r.ok) { st.innerHTML = `<p class="bad">Not imported: ${esc(r.error)}</p>`; return; }
    await ctx.reloadBuilds();
    st.innerHTML = r.builds.map((b) => `<div class="imDone"><b>${esc(b.ascendancy)}: ${esc(b.name)}</b>
      ${completeLine(b.complete)}
      <p class="note">${b.already ? 'Already in the list: read afresh. ' : 'Added to the list. '}${b.stages.length} stages: ${esc(b.stages.map((s) => s.replace(/\s*\(.*$/, '')).join(', '))}</p>
      ${[...b.warnings, ...b.problems].map((w) => `<p class="bad">${esc(w)}</p>`).join('')}
      ${b.already ? '' : '<p class="note">An imported build has no "how it works" text.</p>'}
      <div class="btns"><button data-open="${esc(b.slug)}">Open it</button>${b.already ? '' : `<button data-rm="${esc(b.slug)}" title="Not what you wanted (no gear, half a tree ...)? Take it out of the list again">Delete it</button>`}</div></div>`).join('');
    listImports();
  }
  function completeLine(c) {
    if (!c) return '';
    if (c.verdict === 'complete') return '<p class="good">Complete: its own trees from the campaign to the endgame, with skills and gear on every one.</p>';
    const what = c.verdict === 'one tree' ? 'only one tree (a single save): the earlier stages are cut from it, with no skills or gear'
      : c.missing.join('; ');
    return `<div class="imWarn"><b>&#9888; Warning: this build is not complete</b><span>It is missing: ${esc(what)}.</span>`
      + '<span>The builds in the list go from the campaign to the endgame, with skills and gear at every stage; this one does not. '
      + 'Keep it if you want it anyway, or press <b>Delete it</b> below to take it out again.</span></div>';
  }
  panel.addEventListener('click', async (e) => {
    const o = e.target.closest('[data-open]'), rm = e.target.closest('[data-rm]');
    if (o) { ctx.pickBuild(o.dataset.open); showImportPanel(false); }
    if (rm) {
      const b = ctx.S.builds.find((x) => x.slug === rm.dataset.rm);
      if (!confirm(`Take "${b ? b.name : rm.dataset.rm}" out of the list of builds?`)) return;
      const r = await fetch('import-remove?slug=' + encodeURIComponent(rm.dataset.rm), { method: 'POST', body: '' }).then((x) => x.json()).catch(() => ({ ok: false, error: 'no answer' }));
      if (!r.ok) return ctx.toast('Not removed: ' + r.error);
      if ($('#build').value === rm.dataset.rm) ctx.pickBuild('');
      await ctx.reloadBuilds();
      const done = rm.closest('.imDone');                      // the result of the import just made: say it is gone
      if (done) done.innerHTML = `<p class="note">${esc(b ? b.name : rm.dataset.rm)}: deleted, it is no longer in the list.</p>`;
      ctx.toast('Deleted');
      listImports();
    }
  });
  $('#importBtn').onclick = () => { const on = !(panel.classList.contains('show') && panel.dataset.mode !== 'export'); if (on) render(); showImportPanel(on); };
  fetch('imports', { cache: 'no-store' }).then((r) => { if (!r.ok) $('#importRow').style.display = 'none'; }).catch(() => { $('#importRow').style.display = 'none'; });
}

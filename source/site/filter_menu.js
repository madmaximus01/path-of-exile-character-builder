import * as LF from './lootfilter.js';
import * as BF from './build_filter.js';
import { myFilter, countChanges, stampLine } from './my_filter.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const D = { data: null, S: null, mf: null, bases: new Map() };
const M = { panel: null, build: null, pick: 2, now: 2, step: 'pick', msg: '', made: null, ask: 0 };

async function data() {
  if (!D.data) {
    const j = (p) => fetch(p, { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error(`${p} could not be read`); return r.json(); });
    const [items, uniques, legacy, gems, info, prices] = await Promise.all([j('data/lootfilter/items.json'), j('data/lootfilter/uniques.json'),
      j('data/lootfilter/legacy_bases.json').catch(() => []), j('data/gems.json').then((x) => x.gems || x).catch(() => []), j('data/lootfilter/info.json'),
      j('data/lootfilter/prices.json').catch(() => null)]);
    D.data = { items, uniques, legacy, gems, info, prices };
    D.S = { items, changes: { rules: {}, groups: {}, quick: {}, custom: [], simple: { kinds: {}, wanted: [], pick: {} } } };
    D.mf = myFilter(D.S, LF);
    D.mf.makeKinds();
  }
  return D.data;
}
async function base(style, strict) {
  const k = `${style}/${strict}`;
  if (!D.bases.has(k)) {
    const r = await fetch(`data/lootfilter/filters/${k}.filter`, { cache: 'no-store' });
    if (!r.ok) throw new Error('the filter could not be read');
    D.bases.set(k, LF.parse(await r.text()));
  }
  return D.bases.get(k);
}
// the finished filter of a build at one strictness: { name, text, cfg }
export async function filterFor(build, strict) {
  const d = await data();
  const lv = BF.LEVELS.find((l) => l.strict === strict) || BF.LEVELS[2];
  const cfg = BF.makeFilter(build, lv.stage, d, { strict: lv.strict });
  const under = await base(cfg.style, cfg.strict);       // (read first: two filters asked for at once got each other's choices, 24 Dec 2026)
  D.S.changes = { rules: {}, groups: {}, quick: {}, custom: [], simple: { kinds: {}, wanted: [], pick: {} }, ...cfg.changes };
  const out = D.mf.finish(under, { stamp: stampLine(d.info, cfg.strict, cfg.style, countChanges(D.S.changes)) });
  const name = `${BF.shortName(build)} - ${d.info.strictness[lv.strict].name}`.replace(/[<>:"/\\|?*]+/g, ' ').trim().slice(0, 90);
  return { name, text: out.text, cfg, unplaced: out.report.unplaced.length };
}

// the level suggested for the stage being looked at (as the stage links: campaign Regular, early maps Semi-Strict, later Strict)
const levelOf = (tier) => (/^Level /.test(tier || '') ? 1 : /^Early/.test(tier || '') ? 2 : 3);

// the menu ends just above the window's bottom edge (it scrolls inside), wherever the left column puts it
function fit() {
  const p = M.panel;
  if (!p || !p.classList.contains('show')) return;
  p.style.maxHeight = `${Math.max(160, window.innerHeight - p.getBoundingClientRect().top - 40)}px`;
}
window.addEventListener('resize', fit);

export function openFilterMenu(panel, build, tier) {
  Object.assign(M, { panel, build, now: levelOf(tier), pick: levelOf(tier), step: 'pick', msg: '', made: null, ask: M.ask + 1 });
  panel.classList.add('show');
  draw();
  panel.scrollTop = 0;
  data().then(draw).catch((e) => { M.msg = `<span class="bad">${esc(e.message)}</span>`; draw(); });
}
export function closeFilterMenu() { if (M.panel) M.panel.classList.remove('show'); M.step = 'pick'; M.ask++; }
export const filterMenuOpen = () => !!(M.panel && M.panel.classList.contains('show'));

function draw() {
  const p = M.panel;
  if (!p) return;
  const info = D.data && D.data.info;
  const nm = (s) => (info ? info.strictness[s].name : ['Soft', 'Regular', 'Semi-Strict', 'Strict', 'Very Strict', 'Uber Strict', 'Uber Plus Strict'][s]);
  let h = `<h3>Loot filter for this build</h3><p class="note">Pick how strict it should be. Each one is made from <b>${esc(BF.shortName(M.build))}</b>'s own gear and skills, in its colours.</p>`;
  if (M.step === 'pick' || M.step === 'confirm') {
    h += '<div class="lfOpts">' + BF.LEVELS.map((l) => `<label class="lfOpt${M.pick === l.strict ? ' on' : ''}"><input type="radio" name="lfLv" value="${l.strict}" ${M.pick === l.strict ? 'checked' : ''} ${M.step === 'confirm' ? 'disabled' : ''}>`
      + `<span><b>${esc(nm(l.strict))}</b> <span class="when">${esc(l.when)}</span>${l.strict === M.now ? ' <span class="tag">suggested for this stage</span>' : ''}<br><small>${esc(l.blurb)}</small></span></label>`).join('') + '</div>';
  }
  if (M.step === 'pick') {
    h += '<div class="btns"><button id="lfSave" title="Makes this filter and puts it in the game\'s filter folder (it asks first)">Save into PoE2</button>'
      + '<button id="lfOpen" title="Opens it on the Loot Filter page, where you can change anything before saving">Change it first</button></div>'
      + '<div class="btns"><button id="lfClose">Close</button></div>';
  } else if (M.step === 'confirm') {
    h += `<div class="lfConfirm">Save <b>${esc(M.made.name)}.filter</b> into your game's filter folder${M.folder ? `<br><small>${esc(M.folder)}</small>` : ''}?`
      + '<br><small>One of the same name that was made here before is replaced; your other filters are not touched.</small>'
      + '<div class="btns"><button id="lfYes">Confirm</button><button id="lfNo">Cancel</button></div></div>';
  } else if (M.step === 'taken') {
    h += `<div class="lfConfirm">You already have a filter called <b>${esc(M.taken)}</b> that was not made here. Write over it?<div class="btns"><button id="lfOver">Write over it</button><button id="lfNo">Cancel</button></div></div>`;
  } else if (M.step === 'done') {
    h += `<div class="lfConfirm ok">${M.msg}<div class="btns"><button id="lfOk">OK</button></div></div>`;
  } else if (M.step === 'failed') {
    h += `<div class="lfConfirm">${M.msg}<div class="btns"><button id="lfDl">Download it instead</button><button id="lfNo">Back</button></div></div>`;
  }
  if (M.step === 'pick' && M.msg) h += `<p>${M.msg}</p>`;
  p.innerHTML = h;
  fit();
  p.querySelectorAll('input[name=lfLv]').forEach((r) => { r.onchange = () => { M.pick = +r.value; M.ask++; M.msg = ''; draw(); }; });
  const on = (id, f) => { const b = p.querySelector('#' + id); if (b) b.onclick = f; };
  on('lfClose', closeFilterMenu);
  on('lfOk', closeFilterMenu);
  on('lfNo', () => { M.step = 'pick'; M.msg = ''; draw(); });
  on('lfOpen', () => {
    const lv = BF.LEVELS.find((l) => l.strict === M.pick);
    window.open(`filter.html?build=${encodeURIComponent(M.build.slug)}&stage=${lv.stage}&strict=${lv.strict}`, 'poe2filter');
  });
  on('lfSave', async () => {
    const ask = ++M.ask, still = () => ask === M.ask && M.step === 'pick';     // (another build, level or a close meanwhile: the filter of the one before was offered under the new one's name)
    M.msg = 'Making the filter...'; draw();
    try {
      const made = await filterFor(M.build, M.pick);
      const folder = await fetch('lootfilter-folder', { cache: 'no-store' }).then((r) => r.json()).then((j) => j.folder).catch(() => '');
      if (!still()) return;
      M.made = made; M.folder = folder; M.step = 'confirm'; M.msg = '';
    } catch (e) { if (!still()) return; M.msg = `<span class="bad">Could not make it: ${esc(e.message)}</span>`; }
    draw();
  });
  // (a filter of that name the player has from elsewhere: asked about, as the Loot Filter page does; it only said it could not save)
  const save = async (over) => {
    const ask = ++M.ask;
    try {
      const r = await fetch(`lootfilter-save?name=${encodeURIComponent(M.made.name)}${over}`, { method: 'POST', body: M.made.text });
      const j = await r.json();
      if (ask !== M.ask) return;
      if (!j.ok && j.taken) { M.taken = j.taken; M.step = 'taken'; draw(); return; }
      if (!j.ok) throw new Error(j.error);
      M.msg = `<b>Saved as ${esc(j.name)}.</b><br>In the game: Escape &gt; Options &gt; Game &gt; Item Filter, pick it from the list. `
        + '(If the game is running and it is already picked, press the reload button beside the list.)';
      M.step = 'done';
    } catch (e) {
      if (ask !== M.ask) return;
      M.msg = `<span class="bad">Could not save it: ${esc(e.message)}.</span> Download it, then put the file in Documents\\My Games\\Path of Exile 2.`;
      M.step = 'failed';
    }
    draw();
  };
  on('lfYes', () => save(''));
  on('lfOver', () => save('&over=1'));
  on('lfDl', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([M.made.text], { type: 'text/plain' }));
    a.download = `${M.made.name}.filter`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
}

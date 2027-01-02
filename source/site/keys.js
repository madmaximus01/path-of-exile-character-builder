// The pages by the keyboard (28 Dec 2026: the skills, the keywords, the lists of the Items and Crafting pages and the tabs of the Loot
// Filter answered to a mouse alone, and Escape closed no window but Skills and Gemcutting):
//  - what only a click pressed has its place in the Tab order, and Enter or Space presses it (Delete is its right-click);
//  - a button that is drawn anew when it is pressed keeps the keyboard;
//  - Escape closes the window opened last, and the keyboard goes back to what opened it.
const PRESS = ['#skillList .sk', '#genPanel .gnChip', '#filterPanel [data-m]', '#skWin [data-act]:not(button)', '#gcWin [data-tab]', '#gcWin [data-gem]', '#gcWin [data-act]:not(button)',
  '#cats .cat', '#rar span', '#list .it', '#baseList [data-n]', 'tr.pick', '#nav .sec', '#tabs [data-t]', '#body b[data-kind]', '#body .tier[data-id]', '#body .tier [data-act]', '#body .drop', '#edit .chip', '#menuPop [data-to]',
  '#lists tr[data-i]', '#detail .nb[data-i]:not([data-i=""])'].join(',');
// a window: what closes it, what opens it. (Character is not one: it stays; Skills and Gemcutting close themselves, skills.js)
const WINDOWS = { skillList: ['.bpClose', '#skillOpen'], buildPanel: ['.bpClose', '.bbCard.cur'], genPanel: ['.bpClose', '#genOpen'], advPanel: ['.bpClose', '#advOpen'], lfMenu: ['#lfClose', '#planFilter'], calcPanel: ['#calcBtn', '.statsBtn'], cmpPanel: ['.bpClose', ''],
  filterPanel: ['#filterBtn', '#filterBtn'], savesPanel: ['#savesBtn', '#savesBtn'], totalsPanel: ['#totalsBtn', '#totalsBtn'], importPanel: ['#imClose, #exClose', '#importBtn'], skWin: ['', '#skillOpen'], gcWin: ['', '#skillOpen'] };
const $ = (s, o = document) => o.querySelector(s);
const open = [];                        // the windows open now, the last one on top: { id, from }
let keys = false, chip = null, last = null;          // the last thing touched was the keyboard; where it is
const lost = () => !document.activeElement || document.activeElement === document.body || !document.activeElement.checkVisibility();
const seen = (e) => !!e && e.isConnected && e.checkVisibility() && !e.disabled;

function reach(root) {
  for (const e of root.matches(PRESS) ? [root, ...root.querySelectorAll(PRESS)] : root.querySelectorAll(PRESS)) if (!e.hasAttribute('tabindex')) { e.tabIndex = 0; e.setAttribute('role', 'button'); }
}
// where an element stands, to find the one that takes its place
function place(e) {
  const ids = [], data = JSON.stringify(e.dataset);
  for (let p = e.parentElement; p; p = p.parentElement) if (p.id) ids.push(p.id);
  const like = [...(e.parentElement ? (e.closest(ids.length ? '#' + CSS.escape(ids[0]) : 'body') || document).querySelectorAll(e.tagName) : [])].filter((x) => JSON.stringify(x.dataset) === data);
  const job = e.dataset.act ? `[data-act="${e.dataset.act}"]${e.dataset.j ? `[data-j="${e.dataset.j}"]` : ''}` : '', jobs = job && ids.length ? [...document.getElementById(ids[0]).querySelectorAll(job)] : [];
  return { e, id: e.id, ids, tag: e.tagName, data, at: like.indexOf(e), job, nth: jobs.indexOf(e) };
}
function again(p) {
  if (seen(p.e)) return p.e;
  if (p.id) return document.getElementById(p.id);
  const root = p.ids.map((i) => document.getElementById(i)).find(Boolean), like = root ? [...root.querySelectorAll(p.tag)].filter((x) => JSON.stringify(x.dataset) === p.data) : [];
  return like[p.at] || like[0] || (root && p.job && root.querySelectorAll(p.job)[p.nth]) || null;      // (a socket just emptied is no longer the same, but in the same place)
}
function closed(w) {
  const at = document.activeElement, box = document.getElementById(w.id);
  if (!keys || !(lost() || box.contains(at))) return;
  const e = [w.from && again(w.from), ...document.querySelectorAll((WINDOWS[w.id][1] || '#charBtn'))].find(seen);
  if (e) { e.focus(); last = place(e); }
}
function changed(id) {
  const box = document.getElementById(id), on = box.classList.contains('show'), k = open.findIndex((w) => w.id === id);
  if (on && k < 0) {
    const at = document.activeElement;
    open.push({ id, from: at && at !== document.body ? (box.contains(at) ? null : place(at)) : keys ? last : null });
    // (opened by a key: the keyboard goes into it, and Tab to its first button)
    if (keys && !box.contains(at)) { box.tabIndex = -1; box.focus({ preventScroll: true }); }
  } else if (!on && k >= 0) closed(open.splice(k, 1)[0]);
}
new MutationObserver((list) => {
  for (const m of list) {
    if (m.type === 'attributes') { if (WINDOWS[m.target.id]) changed(m.target.id); continue; }
    for (const n of m.addedNodes) if (n.nodeType === 1 && n.isConnected) reach(n);
  }
  if (keys && last && !last.e.isConnected && lost()) { const e = again(last); if (seen(e)) { e.focus({ preventScroll: true }); last = place(e); } }
}).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
reach(document.body);
for (const id in WINDOWS) { const b = document.getElementById(id); if (b && b.classList.contains('show')) open.push({ id, from: null }); }

addEventListener('pointerdown', () => { keys = false; last = null; }, true);
document.addEventListener('focusin', (e) => {
  last = keys ? place(e.target) : null;
  // (a gem's name is in its pop-up only: that comes up as under the mouse)
  if (keys && e.target.matches('#skWin [data-tip], #skWin [data-uncut], #gcWin [data-tip], #skillList [data-tip]')) mouse(e.target, 'mouseover');
});
document.addEventListener('focusout', (e) => { if (keys && e.target.matches('[data-tip], [data-uncut]')) mouse(e.target, 'mouseout'); });
function mouse(e, type, more) {
  const b = e.getBoundingClientRect();
  e.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window, clientX: b.x + b.width / 2, clientY: b.y + b.height / 2, ...more }));
}
addEventListener('keydown', (e) => {
  keys = true;
  const at = e.target;
  if (at.matches && at !== document.body) last = place(at);
  if (at.matches && at.matches(PRESS) && !e.ctrlKey && !e.altKey) {
    if (e.key === 'Enter' && at.matches('#gcWin .gem.sel')) return;      // (Enter engraves the gem that is picked: skills.js)
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault(); e.stopImmediatePropagation(); mouse(at, 'click', { shiftKey: e.shiftKey });
      // (the menu of an item in a tier, and back)
      const to = at.matches('.chip') ? $('#menuPop [data-to]') : at.matches('#menuPop *') ? $('#edit .chip, #edit button') : null;
      if (at.matches('.chip')) { reach($('#menuPop')); chip = place(at); }
      if (to && (seen(to) || at.matches('#menuPop *'))) to.focus();
      return;
    }
    if (e.key === 'Delete' && at.closest('#skWin')) { e.preventDefault(); mouse(at, 'contextmenu'); return; }
  }
  if (e.key !== 'Escape' || (at.matches && at.matches('input, textarea, select')) || $('#skWin.show, #gcWin.show, #heldGem.show, #attrPopup.show')) return;
  const pop = $('#menuPop'); if (pop && pop.style.display === 'block') { pop.style.display = 'none'; const c = chip && again(chip); if (seen(c)) c.focus(); e.stopImmediatePropagation(); return; }
  const w = open[open.length - 1], box = w && document.getElementById(w.id);
  if (!w || !WINDOWS[w.id][0]) return;
  // (changes waiting on the tree: Escape cancels those, as the page says, unless the keyboard is in the window)
  if (window.S && window.S.model && window.S.model.dirty && !box.contains(document.activeElement)) return;
  const b = $(WINDOWS[w.id][0], WINDOWS[w.id][0].startsWith('.') ? box : document); if (!b) return;
  e.preventDefault(); e.stopImmediatePropagation(); b.click();
}, true);

// The pages' side of the second copy of the saves (saves_copy.js), run before a page's own scripts: puts the copy back into an empty page
// storage, and tells the program each change of it
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
if (location.protocol === 'app:') try {
  // (not kept: the list of the account's characters, which goes with the sign-in, and what is only a sign between windows)
  const STAMP = 'poe2copyAt', BACK = 'poe2copyBack', NOT = new Set([STAMP, BACK, 'poe2ggList', 'poe2builds']), mine = (k) => /^poe2/.test(k) && !NOT.has(k);
  const L = localStorage, names = () => Object.keys(L).filter(mine), dirty = new Set();
  let timer = null, leaving = false, all = false, first = false;
  const send = (now) => {
    clearTimeout(timer); timer = null;
    if (!all && !dirty.size) return;
    const keys = {}; for (const k of all ? names() : dirty) keys[k] = L.getItem(k);
    // (the start of the program changes nothing: the time stays, and with nothing new in it the file is not written again)
    const had = +L.getItem(STAMP) || 0, n = first && had ? had : Math.max(Date.now(), had + 1); let stamped = false; first = false;
    try { L.setItem(STAMP, n); stamped = true; } catch { stamped = L.getItem(STAMP) !== null; }
    const m = { keys, n, stamped, all }; all = false; dirty.clear();
    if (now) ipcRenderer.sendSync('saves-now', m); else ipcRenderer.send('saves', m);
  };
  const changed = (k) => {
    first = false;
    if (k === null) all = true; else if (mine(k)) dirty.add(k); else return;
    if (leaving) send(true); else if (!timer) timer = setTimeout(send, 250);
  };
  const r = ipcRenderer.sendSync('saves-start', { n: +L.getItem(STAMP) || 0, empty: !names().length });
  if (r && r.back) {
    for (const k of names()) if (!(k in r.back)) L.removeItem(k);
    for (const [k, v] of Object.entries(r.back)) try { L.setItem(k, v); } catch { /* no room: the others */ }
    try { L.setItem(STAMP, r.at); L.setItem(BACK, r.at + (r.some ? '|some' : '')); } catch { /* fine */ }
    ipcRenderer.send('saves-back');
  } else if (r && r.all) { all = first = true; timer = setTimeout(send, 250); }
  // (leaving the page: at once, or a change made right before the window closed is lost on the way)
  addEventListener('pagehide', () => { leaving = true; send(true); });
  addEventListener('pageshow', () => { leaving = false; });
  contextBridge.executeInMainWorld({ args: [changed], func: (told) => {
    const P = Storage.prototype, S = window.localStorage;
    for (const f of ['setItem', 'removeItem', 'clear']) { const real = P[f]; P[f] = function (...a) { const x = real.apply(this, a); if (this === S) try { told(f === 'clear' ? null : String(a[0])); } catch { /* the page goes on */ } return x; }; }
  } });
} catch (e) { console.warn('the second copy of the saves is off: ' + e); }

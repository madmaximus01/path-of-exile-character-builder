'use strict';
(function () {
  const $ = (s) => document.querySelector(s), body = $('#body');
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* fine */ } return null; };
  const act = (a) => fetch(`overlay?act=${a}`, { method: 'POST', body: '' }).catch(() => {});

  // scrolling: the wheel when unlocked; locked, the mouse is the game's, so the program's keys (Ctrl+Shift+Up / Down) call this
  const more = () => $('#foot').classList.toggle('more', body.scrollTop + body.clientHeight < body.scrollHeight - 4);
  window.overlayMore = more;
  window.overlayScroll = (dir) => { body.scrollTop += dir * Math.round(body.clientHeight * 0.4); more(); return body.scrollTop; };
  window.overlaySmall = () => { $('#smallBtn').innerHTML = document.body.classList.contains('small') ? '+' : '&#8211;'; more(); };
  // shown: slides down from nothing; hidden: slides up, then its window goes
  window.overlayAway = (on) => {
    const p = $('#panel'), c = document.body.classList;
    if (!on && !c.contains('away')) { p.style.transition = 'none'; c.add('away'); void p.offsetHeight; p.style.transition = ''; void p.offsetHeight; }
    c.toggle('away', !!on);
  };

  const see = (n) => document.documentElement.style.setProperty('--bg', n / 100);
  const kept = +store('poe2overlayFade'), fade = kept >= +$('#fade').min && kept <= 100 && kept > 0 ? kept : 82;
  see(fade); $('#fade').value = fade;
  $('#fade').oninput = () => { see($('#fade').value); store('poe2overlayFade', $('#fade').value); };
  $('#lockBtn').onclick = () => act('lock');
  $('#smallBtn').onclick = () => act(document.body.classList.contains('small') ? 'big' : 'small');
  $('#hideBtn').onclick = () => act('hide');
  body.onscroll = more; addEventListener('resize', more);
  // what the older overlay kept and nothing reads any more
  try { for (const k of Object.keys(localStorage)) if (/^poe2overlay(Build|BuildFor:.*|Char|Notes)$/.test(k)) localStorage.removeItem(k); } catch { /* fine */ }
})();

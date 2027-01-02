'use strict';
// What the page shows for a step whose name in the guide a player cannot use ("Legacy / Ignore for now", "WIP", "Imported", "Tree 1",
// picture signs; 27 Dec 2026, about 170 steps). The title is the key of the other fix files and of what a player has saved, and the
// levels are read from it (web/tree/step_levels.js), so it stays: the name shown is a field of its own, `shown`, only on a step whose
// name differs. From data/build_fixes/step_names.json, and by two rules for any build: the one step of a build called only "Tree 1",
// "Default" or "Imported" is "The build", and picture signs go. The pages read it through StepLevels.shown() and StepLevels.say().
// The very last step of build_fixes.js, in both makes.
const fs = require('fs');
const path = require('path');

const NO_NAME = /^(?:tree \d+|default|imported|passive tree)$/i;
const SIGNS = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\uFE0F\u200D\u20E3]/gu;
function shownName(b, k, list) {
  const st = b.stages[k], t = String(st.title || ''), own = String(st.guideTitle || '').trim();
  const hand = Object.hasOwn(list, t) ? list[t] : null;
  if (Array.isArray(hand)) return hand[b.stages.slice(0, k).filter((x) => x.title === t).length] || t;
  if (hand) return hand;
  if (b.stages.length === 1 && NO_NAME.test(own) && t.includes(own)) { const at = t.lastIndexOf(own); return `${t.slice(0, at)}The build${t.slice(at + own.length)}`; }
  const plain = t.replace(SIGNS, '');
  return plain === t ? t : plain.replace(/ {2,}/g, ' ').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').replace(/\s*(?:\(\)|:)?\s*$/, '') || t;
}
function stepNames({ data, dir, slugs, write, log }) {
  const file = path.join(data || '', 'build_fixes', 'step_names.json');
  const all = data && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).builds || {} : {};
  let n = 0;
  for (const f of fs.readdirSync(dir)) {
    const slug = f.slice(0, -5);
    if (!f.endsWith('.json') || f === 'index.json' || (slugs && !slugs.has(slug))) continue;
    const bf = path.join(dir, f), b = JSON.parse(fs.readFileSync(bf, 'utf8'));
    if (!Array.isArray(b.stages)) continue;
    let changed = false;
    b.stages.forEach((st, k) => {
      const name = shownName(b, k, all[slug] || {}), want = name === st.title ? undefined : name;
      if (want) n++;
      if (st.shown === want) return;
      if (want) st.shown = want; else delete st.shown;
      changed = true;
    });
    if (changed) write(bf, b);
  }
  log(`build fixes: ${n} steps shown by a name of ours`);
}
module.exports = { stepNames, shownName };

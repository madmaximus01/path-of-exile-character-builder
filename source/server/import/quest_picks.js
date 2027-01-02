// The campaign quest rewards a guide picks, where the quest lets you choose one (quest_picks.json): the twin of tools/quest_picks.py,
// whose notes say why. A step gets them as step.quest = { lines }, the form calculator.js gives; the quests with one fixed reward are left
// out, as the calculator counts those itself; a step in the campaign has only those of the acts that are over by then.
'use strict';
const path = require('path');
const { readJson } = require('./util');
const QUESTS = readJson(path.join(__dirname, 'quest_picks.json')).quests;


// name (Great White One) as well: the one under today's name counts
function fromPage(doc) {
  const out = new Map(), old = (x) => ((x.quest || {}).slug || '').includes('greatwhiteone'), all = ((doc || {}).questRewards || {}).quests || [];
  for (const x of all.filter(old).concat(all.filter((y) => !old(y)))) {
    const s = (x.reward || {}).slug;
    for (const q of QUESTS) if (s && Object.prototype.hasOwnProperty.call(q.site, s)) out.set(q.passive, q.site[s]);
  }
  return out;
}


// nothing of has the others' pick, where those that have one agree
function fromPlanner(profiles, kept) {
  const own = new Map(kept.map((pi) => {
    const mods = profiles[pi].questMods || {}, m = new Map();
    for (const q of QUESTS) for (const k of [...q.keys].reverse()) if (Number.isInteger(mods[k]) && mods[k] >= 0 && mods[k] < q.options.length) m.set(q.passive, q.options[mods[k]]);
    return [pi, m];
  }));
  return new Map(kept.map((pi) => {
    const m = new Map(own.get(pi));
    for (const { passive } of QUESTS) {
      const all = new Set([...own.values()].filter((o) => o.has(passive)).map((o) => o.get(passive)));
      if (!m.has(passive) && all.size === 1) m.set(passive, [...all][0]);
    }
    return [pi, m];
  }));
}

// the picks of the acts this step is past
function give(site, step, picks) {
  const LV = require(path.join(site, 'step_levels.js')), text = readJson(path.join(site, 'engine', 'quest_rewards.json')).passives;
  const at = LV.step(step.title), done = !at || at.penalty === null ? 9 : -at.penalty / 10;
  const lines = QUESTS.filter((q) => q.act <= done && picks.has(q.passive)).flatMap((q) => text[picks.get(q.passive)].lines);
  if (lines.length) step.quest = { lines: lines.join('\n') };
}

module.exports = { fromPage, fromPlanner, give };

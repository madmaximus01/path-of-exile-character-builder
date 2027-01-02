(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(require('./step_levels.js'));
  else root.OverlayStage = make(root.StepLevels);
})(typeof self !== 'undefined' ? self : globalThis, function (L) {
  const words = L.words;
  // the levels the guide's own words give: { from, to } (to: Infinity for "49+" with no end named), or null. An act counts by its
  // levels (step_levels.js): "Level 36 to 65 (Act 2)" is 16 to 32 (25 Dec 2026: 274 stages started 6 to 35 levels off)
  function own(title) {
    const r = L.range(title), s = L.step(title);
    if (!s || s.how === 'band') return null;
    return { from: s.from, to: r && r.to === Infinity && (!L.acts(title) || r.from >= s.to) ? Infinity : s.to };
  }
  function start(title, hasLate) {
    const t = String(title || ''), o = own(t);
    if (o) return o.from;
    const m = /^Level (\d+) to \d+/i.exec(t);
    if (m) return L.step(t).penalty === null ? Math.max(65, +m[1]) : +m[1];      // "Level 36 to 65 (Maps)": the campaign is over
    if (/^Early Endgame/i.test(t)) return 65;
    if (/^Late Endgame/i.test(t)) return 90;
    if (/^Min-Maxed Endgame/i.test(t)) return hasLate ? null : 90;
    return null;
  }
  // the name to show: the guide's own when it gives levels, so its "End game (56-95)" does not stand under our "90+"
  function label(title) {
    if (!own(title)) return String(title || '');
    let w = words(title);
    if (/^\(.*\)$/.test(w)) w = w.slice(1, -1);
    return /^\d/.test(w) ? 'Level ' + w : w;
  }
  // { i: the stage for this level, next: { i, level } or null, before: true when the level is under the guide's first stage }
  // fit: for each stage how well the character's tree fits it (overlay_track.js), to choose between stages that start at
  // the same level (without it: the first of them), and to move on from a stage the character has outgrown: our bands go
  // from the tree's size, so a character with as many passives as the stage has is done with it, whatever its level
  function pick(stages, level, fit) {
    const hasLate = stages.some((s) => /^Late Endgame/i.test(s.title || ''));
    const starts = stages.map((s) => start(s.title, hasLate)), owns = stages.map((s) => own(s.title));
    // a stage with no levels of its own is not before the ones the guide lists ahead of it (26 Dec 2026: "Campaign" started at our
    // band's 36, so at 54 it came before the "Swap (Level 58-59)" listed ahead of it, and at 58 the overlay went back)
    stages.forEach((s, k) => {
      if (owns[k] || starts[k] === null || starts[k] >= 90) return;
      const ahead = owns.slice(0, k).filter((o, j) => o && !L.twink(stages[j].title)).map((o) => o.from), top = Math.max(0, ...ahead);
      if (top > starts[k] && top < (/^Level \d+ to \d+/i.test(s.title || '') ? L.step(s.title).to : 90)) starts[k] = top;
    });
    // where a stage ends: its own words, else our band's end in the campaign; one that only says where it starts ("Level 1+") ends
    // where a stage listed after it starts (at 61 to 64 a level 1 tree was shown: the only one "not ended" yet)
    const ends = stages.map((s, k) => {
      if (!owns[k]) return /^Level \d+ to \d+/i.test(s.title || '') ? L.step(s.title).to : Infinity;
      if (owns[k].to !== Infinity) return owns[k].to;
      const after = starts.filter((x, j) => j > k && x !== null && x > starts[k]);
      return after.length ? Math.min(...after) - 1 : Infinity;
    });
    const forLevel = (lv) => {
      let list = starts.map((s, k) => k).filter((k) => starts[k] !== null && lv >= starts[k]);
      // a second character's leveling ("Twink ...") only when the guide has nothing else
      const first = list.filter((k) => !L.twink(stages[k].title));
      if (first.length) list = first;
      // the guide itself names a range this level is in: only the stages whose own levels hold it
      if (list.some((k) => owns[k] && owns[k].to !== Infinity && lv <= owns[k].to)) return list.filter((k) => owns[k] && lv <= owns[k].to);
      // one that has ended gives way to one that has not: at level 52 "Act 4 (Level 40-49)" to the guide's "Campaign", though that starts at 36
      const on = list.filter((k) => lv <= ends[k]);
      return on.length ? on : list.filter((k) => ends[k] === Math.max(...list.map((x) => ends[x])));
    };
    // the stage for each level, and never back to one listed before it as the level goes up (8 builds did)
    const plan = [];
    for (let lv = 1, cur = -1; lv <= 100; lv++) {
      const c = forLevel(lv);
      if (c.length) { const top = Math.max(...c.map((k) => starts[k])), same = c.filter((k) => starts[k] === top), on = same.filter((k) => k >= cur); cur = on.length ? on[0] : cur; }
      plan[lv] = cur;
    }
    const can = forLevel(level);
    const before = !can.length;
    let i;
    if (before) {
      const s = starts.filter((x) => x !== null);
      i = s.length ? starts.indexOf(Math.min(...s)) : 0;       // a guide with no levels at all: its first stage
    } else {
      const top = Math.max(...can.map((k) => starts[k]));
      const at = plan[Math.max(1, Math.min(100, level))], on = can.filter((k) => starts[k] === top && k >= at), same = on.length ? on : [at];
      i = same[0];
      if (fit) {
        const best = (list) => list.reduce((a, k) => (better(fit[k], fit[a]) ? k : a), list[0]);
        i = best(same);
        while (fit[i] && fit[i].have >= fit[i].need && !(owns[i] && level <= owns[i].to)) {
          const up = starts.map((s, k) => k).filter((k) => starts[k] !== null && starts[k] > starts[i] && !(owns[k] && level < owns[k].from) && fit[k] && fit[k].need > fit[i].need);
          if (!up.length) break;
          const s = Math.min(...up.map((k) => starts[k]));
          i = best(up.filter((k) => starts[k] === s));
        }
      }
    }
    // the level from which another stage is the one: a later one, or one still going on where this one ends
    let next = null;
    for (let lv = Math.max(level, starts[i] === null ? 100 : starts[i]) + 1; lv <= 100 && !next; lv++) {
      const c = forLevel(lv), j = plan[lv];
      if (j > i && (!c.includes(i) || starts[j] > starts[i])) next = { i: j, level: lv };
    }
    return { i, before, next };
  }
  // the stage holding more of the character's passives; both the same: the one with something left to take, then the smaller
  function better(a, b) {
    if (!a || !b) return !!a && !b;
    if (a.cov !== b.cov) return a.cov > b.cov;
    if (!a.left !== !b.left) return !!a.left;
    return a.size < b.size;
  }
  // the gem level a stage can have (24 Dec 2026: 189 stages showed gems no character of that level can use, "Spark 20" in
  // Act 1, because planners start every gem at 20, and 4,101 skills had no level and were shown at 20). The character
  // level each gem level needs is the game's, one list for every skill gem (the calculator's levelRequirement; "req" in
  // data/gems.json, which tools/test_overlay.mjs holds this against)
  const NEEDS = [0, 3, 6, 10, 14, 18, 22, 26, 31, 36, 41, 46, 52, 58, 64, 66, 72, 78, 84, 90];
  const usable = (level) => NEEDS.filter((n) => n <= level).length;
  // given: the guide's level (or none). A campaign stage, or one whose own words end at a level, holds no gem above what
  // that last level can use; Early Endgame's band is from the tree's size only, so there the guide's own level stands
  // (a stage's own 21, a corrupted gem's, stands where the campaign is over: it was shown and counted as 20, 27 Dec 2026; no gem is above it)
  function gemLevel(title, given) {
    const o = own(title), campaign = /^Level \d+ to \d+/i.test(title || '');
    const end = campaign ? L.step(title).to : o ? o.to : /^Early Endgame/i.test(title || '') && !given ? 85 : Infinity;
    return given === 21 && end >= 90 ? 21 : Math.min(given || 20, usable(end), 20);
  }
  return { start, own, label, pick, usable, gemLevel };
});

// What a build step's name says about the character's levels (25 Dec 2026): one table of the acts and one function, used by the
// overlay (overlay_stage.js), the calculator's requests (calc.js, advisor.js, trigger_compare.js) and the importer (redraw.js,

//   from, to   the area levels of each act (the game's WorldAreas table: Act 1 1-15, 2 16-31, 3 33-45, 4 46-53, 5 54-60, 6 61-64)
//   penalty    the elemental resistance penalty there (the calculator's ConfigOptions.lua "resistancePenalty"; after the campaign -60)
//   books      the area levels of the places whose quests give 2 weapon set passive points each (docs/maps/campaign.md, the wiki's Book of
//              Specialisation pages and WorldAreas): 24 points in all, as the page counts them (extras.js QUEST_POINTS)
// TRIALS: [area level of the trial, ascendancy points a character can have after it] (the wiki's Ascension trials page); a character
// can enter a few levels below that.
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.StepLevels = make();
})(typeof self !== 'undefined' ? self : globalThis, function () {
  const ACTS = [
    { "act": 1, "from": 1, "to": 15, "penalty": 0, "books": [10, 12] },
    { "act": 2, "from": 16, "to": 32, "penalty": -10, "books": [21, 28] },
    { "act": 3, "from": 33, "to": 45, "penalty": -20, "books": [34, 44] },
    { "act": 4, "from": 46, "to": 53, "penalty": -30, "books": [47, 51] },
    { "act": 5, "from": 54, "to": 60, "penalty": -40, "books": [56, 59] },
    { "act": 6, "from": 61, "to": 64, "penalty": -50, "books": [63, 64] }
  ];
  const TRIALS = [[22, 2], [39, 4], [60, 6], [75, 8]], TRIAL_EARLY = 4;
  const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6 };
  // after the campaign: maps, the Atlas, map tiers ("T1s")
  const AFTER = /\bmaps?\b|\bmapping\b|\batlas\b|\bend\s?game\b|\bpost.?campaign\b|\bout of campaign\b|\bT\d+s?\b/i;

  // the guide's own words for a stage: the title without our band
  function words(title) {
    const m = /^(?:Level \d+ to \d+|Early Endgame \(65 - 85\)|Late Endgame \(90\+\)|Min-Maxed Endgame)(?::\s*|\s+|$)(.*)$/i.exec(String(title || ''));
    return m ? m[1].trim() : '';
  }
  // the levels the guide's own words give: { from, to } (to: Infinity for "49+"), or null. Only a range ("31-55", "Lvl 42-59") or an
  // open start ("Lv 49+") counts: a single level ("Lvl 40") can be where a tree ends or where a swap starts
  function range(w) {
    let got = null;
    // the last one named: "Early (Level 41+): Level 55-70" is 55 to 70
    for (const m of w.matchAll(/\b(?:lvls?|lv|levels?|l)\.?\s*(\d+)(?:\s*(?:-|\u2013|to)\s*(\d+)\b|\s*\+)/gi)) {
      if (m[2] === undefined) got = { from: +m[1], to: Infinity };
      else if (+m[1] < +m[2]) got = { from: +m[1], to: +m[2] };
    }
    if (got) return got;
    // a range with no word before it, "(16-30)": not acts, map tiers, days or parts ("Act 3-4", "T 1-10")
    for (const m of w.matchAll(/(?:([a-z]+)\s*)?(?<![\w.])(\d+)\s*[-\u2013]\s*(\d+)(?![\w%.])/gi)) {
      if (+m[3] < 10 || +m[2] >= +m[3] || /^(acts?|akt|a|interludes?|days?|steps?|tiers?|t|maps?|stages?|parts?)$/i.test(m[1] || '')) continue;
      return { from: +m[2], to: +m[3] };
    }
    const m = /(?<![\w.])(\d+)\s*[-\u2013]\s*end of (?:the )?campaign/i.exec(w);      // "22 - End of Campaign"
    return m ? { from: +m[1], to: Infinity } : null;
  }
  // the acts named: [first, last, after: it goes on after the last one named], or null. The interludes are Acts 5 and 6 (as 1.0 has them)
  function acts(w) {
    const a = []; let after = false;
    const add = (x) => { if (x) a.push(Math.min(6, /\d/.test(x) ? +x : ROMAN[x.toUpperCase()])); };
    for (const m of w.matchAll(/\b(?:(?:acts?|akt)\s*(\d|IV|VI|V|III|II|I)|a(\d))\b(?:\s*(?:-|\u2013|\/|&|\+|and|to)\s*(?:act\s*)?(\d)\b)?/gi)) { add(m[1] || m[2]); add(m[3]); }
    if (/\b(?:acts?|akt|a)\s*\d\+(?=\s*(?:$|[()|:]))/i.test(w)) after = true;           // "Act 4+"
    if (/\binterludes?\b|\bmini acts\b|\bIL\b/i.test(w)) a.push(5, 6);
    if (/\bend (?:of (?:the )?)?camp(?:aign|agin)\b|\bcampaign end\b/i.test(w)) a.push(6);
    const on = a.filter((x) => x >= 1);
    return on.length ? [Math.min(...on), Math.max(...on), after || AFTER.test(w)] : null;
  }
  // a second character's leveling, with gear from the first
  const twink = (title) => /\btwink/i.test(title || '');
  const actAt = (level, slack = 0) => ACTS.find((a) => level <= a.to + slack) || null;
  // A step's levels and its elemental resistance penalty, from its title: { from, to, penalty, how }, or null for a title that says nothing.
  // how: 'levels' or 'act' (the guide's own words), 'band' (only our band, which comes from the size of the step's tree). penalty is null
  // after the campaign: the calculator's own setting (Endgame) stands
  function step(title) {
    const t = String(title || ''), w = words(t), band = /^Level (\d+) to (\d+)/i.exec(t), o = range(w);
    if (!band) {
      const [from, to] = /^Early Endgame/i.test(t) ? [65, 85] : /^(?:Late|Min-Maxed) Endgame/i.test(t) ? [90, 100] : [null, null];
      return o ? { from: o.from, to: o.to, penalty: null, how: 'levels' } : from ? { from, to, penalty: null, how: 'band' } : null;
    }
    const a = acts(w), end = 65;
    if (a) {
      const first = ACTS[a[0] - 1], last = a[2] ? ACTS[5] : ACTS[a[1] - 1], to = o && o.to !== Infinity ? o.to : Math.max(a[2] ? end : last.to, o ? o.from : 0);
      return { from: o ? o.from : first.from, to, penalty: last.penalty, how: o ? 'levels' : 'act' };
    }
    const at = (l, slack) => { const x = l > 66 ? null : actAt(Math.min(l, 64), slack); return x ? x.penalty : null; };
    if (o) { const to = o.to !== Infinity ? o.to : o.from <= +band[2] ? +band[2] : Math.max(o.from, end); return { from: o.from, to, penalty: AFTER.test(w) ? null : at(to, 2), how: 'levels' }; }
    const one = /\b(?:lvl|lv|level)\.?\s*(\d+)\b/i.exec(w);                              // a single level: where the step stands, for the penalty (one under the band is where it starts)
    return { from: +band[1], to: +band[2], penalty: AFTER.test(w) ? null : one && +one[1] >= +band[1] ? at(+one[1], 0) : at(+band[2], 0), how: 'band' };
  }
  // the passive points a character of this level can have: one a level from 2, and the quests' by then
  const pointsAt = (level) => Math.max(0, Math.min(level, 100) - 1) + 2 * ACTS.flatMap((a) => a.books).filter((x) => x <= level).length;
  // and its ascendancy points
  const trialPoints = (level) => TRIALS.filter(([x]) => x - TRIAL_EARLY <= level).reduce((n, [, p]) => Math.max(n, p), 0);
  // the name to show for a step: ours where the guide's says nothing ("Imported", "WIP"; app/server/import/step_names.js), else its title
  const shown = (st) => String((st && (st.shown || st.title)) || '');
  // the name a note gives a step: its title, and for the second of two steps with one title "title #2" (28 Dec 2026: one note said of
  // the same name that its amulet has no anointment and that it has Climate Change)
  const called = (stages, st) => { const k = stages.filter((x) => x.title === st.title).indexOf(st); return k > 0 ? `${st.title} #${k + 1}` : st.title; };
  // a text that names steps in quote marks ("Late Endgame (90+): Imported"), with the names shown
  function say(stages, text) {
    let t = String(text || '');
    for (const st of stages || []) {
      if (!st || !st.shown || st.shown === st.title) continue;
      const mine = called(stages, st);
      t = t.split(`"${mine}"`).join(`"${st.shown}"`);
      if (mine !== st.title) continue;                              // (two steps with one title: the bare one is the first)
      const own = String(st.guideTitle || '').trim(), at = own ? st.title.lastIndexOf(own) : -1;
      if (at >= 0) t = t.split(`"${own}"`).join(`"${st.shown.slice(at, st.shown.length - (st.title.length - at - own.length))}"`);
    }
    return t;
  }
  return { shown, called, say, ACTS, TRIALS, AFTER, words, rangeIn: range, actsIn: acts, range: (title) => range(words(title)), acts: (title) => acts(words(title)), step, twink, pointsAt, trialPoints };
});

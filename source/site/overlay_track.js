(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.OverlayTrack = make();
})(typeof self !== 'undefined' ? self : this, function () {
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

  // the tree's nodes by id: { name, kind, asc, free } (data/tree.json's nodes). "free" marks the 1.0 tree's quest reward
  // passives (Gembloom Skull, the tattoos...: no point spent), which the character's answer lists with its passives
  function nodeMap(tree) {
    const m = new Map();
    for (const n of (tree && tree.nodes) || []) m.set(n.id, { name: n.name, kind: n.kind, asc: n.asc || null, free: !!n.free });
    return m;
  }
  // GGG's character answers name an ascended class by the game's own code ("Sorceress1"), the game's log and our guides by
  // its name ("Stormweaver"): the calculator's internalAscendNameMap, from the tree's own list. A class with no
  // ascendancy comes by its name, and anything unknown is left as it is.
  function classNames(tree) {
    const m = new Map();
    for (const c of (tree && tree.classes) || []) for (const a of c.ascendancies || []) m.set(a.id, a.name);
    return (code) => m.get(code) || code;
  }
  const counted = (n) => n && !n.free && n.kind !== 'start' && n.kind !== 'ascstart' && n.kind !== 'mastery';

  // the character's passives, split: main tree and ascendancy (ids not on the tree, such as the quest rewards, left out)
  function passivesOf(ch, nodes) {
    const main = new Set(), asc = new Set();
    for (const id of (ch && ch.hashes) || []) {
      const n = nodes.get(id);
      if (!counted(n)) continue;
      (n.asc ? asc : main).add(id);
    }
    return { main, asc };
  }

  // who is playing: { name, cls, level, from } or null
  function who(game, account) {
    const mine = new Map(((account && account.characters) || []).map((c) => [c.name, c]));
    const logChars = (game && game.chars) || {};
    let best = null;
    for (const [name, c] of Object.entries(logChars)) {
      if (!mine.has(name)) continue;                                   // a party member's level up
      if (!best || String(c.when) > String(best.when)) best = { name, ...c };
    }
    const cur = [...mine.values()].find((c) => c.current);
    // the account's current character, unless another of the account's characters levelled in the log after the list was
    // asked for (account.at: that time, written the log's way, "2026/12/21 17:24:58", local time)
    if (best && (!cur || best.name === cur.name || String(best.when) > String(account.at || '')))
      // (its class from the newer of the two: ascended since its last level up, the log's was the old one until the next)
      // (its level too when the account's is lower, and more than one level so: no character goes back, so it is a new one under that name; one
      // level lower is only the site being late. The old one's level stood until the new one's first level up, 28 Dec 2026)
      { const a = mine.get(best.name), later = String(best.when) <= String(account.at || '');
        return { name: best.name, cls: (later && a.class) || best.cls, level: later && a.level && a.level < best.level - 1 ? a.level : Math.max(best.level, a.level || 0), from: 'log' }; }
    if (cur) return { name: cur.name, cls: cur.class, level: cur.level, from: 'account' };
    return null;
  }

  // how the character's tree fits each of a build's stages: { cov: the share of the character's passives the stage holds,
  // shared, size, need: its passives outside the weapon sets, left: those not taken yet, have: how many the character has
  // outside its own weapon sets (24 Dec 2026: all of them were counted, so a stage was "outgrown" up to 47 passives early) },
  // null for a stage with no tree of its own
  function fit(ch, build, nodes) {
    const main = passivesOf(ch, nodes).main, inSets = new Set(Object.values((ch && ch.sets) || {}).flat());
    const have = [...main].filter((id) => !inSets.has(id)).length;      // (GGG lists the weapon sets' passives among all of them, and again by set)
    return build.stages.map((st) => {
      if (st.sameAs || !st.alloc) return null;
      const theirs = new Set(st.alloc.map(([id]) => id).filter((id) => { const n = nodes.get(id); return counted(n) && !n.asc; }));
      const given = new Set(st.granted || []);                    // (an anointment's or a jewel's: no point to spend, see missing below)
      const need = new Set(st.alloc.filter(([id, set]) => !set && theirs.has(id) && !given.has(id)).map(([id]) => id));
      let shared = 0;
      for (const id of main) if (theirs.has(id)) shared++;
      return { cov: main.size ? shared / main.size : 0, shared, size: theirs.size, need: need.size, left: [...need].filter((id) => !main.has(id)).length, have };
    });
  }

  // the guide builds closest to the character's tree: [{ slug, name, cov, shared, stage }], best first
  function rank(ch, index, builds, nodes) {
    const me = passivesOf(ch, nodes);
    const cls = String((ch && ch.class) || '');
    const pool = index.filter((e) => e.ascendancy === cls || e.class === cls);
    const rows = [];
    for (const e of pool) {
      const b = builds.get(e.slug);
      if (!b) continue;
      let best = null;
      fit(ch, b, nodes).forEach((f, i) => {
        if (f && (!best || f.cov > best.cov || (f.cov === best.cov && f.size < best.size))) best = { cov: f.cov, shared: f.shared, stage: i, size: f.size };
      });
      if (best) rows.push({ slug: e.slug, name: e.name, ...best });
    }
    // a tree too small to tell (under 5 passives): the builds that use the character's skills come first
    if (me.main.size < 5) {
      const sk = new Set(((ch && ch.skills) || []).map((s) => norm(s.name)));
      for (const r of rows) r.skills = builds.get(r.slug).stages.some((st) => (st.gems || []).some((g) => sk.has(norm(g.skill)))) ? 1 : 0;
      rows.sort((a, b) => b.skills - a.skills || b.cov - a.cov);
    } else rows.sort((a, b) => b.cov - a.cov || a.size - b.size);
    return { rows, size: me.main.size };
  }

  // how sure: the words the overlay shows beside the pick
  function sureness(cov, size) {
    if (size < 5) return 'too few passives yet to tell';
    return cov >= 0.8 ? 'follows it' : cov >= 0.55 ? 'close to it' : cov >= 0.35 ? 'loosely like it' : 'not close to any guide';
  }

  const SLOTS = { Weapon: 'Weapon', Offhand: 'Off hand', Helm: 'Helmet', BodyArmour: 'Body armour', Gloves: 'Gloves', Boots: 'Boots',
    Amulet: 'Amulet', Ring: 'Ring', Ring2: 'Ring', Belt: 'Belt' };
  // a build's slot names, small letters and no spaces ("body armour" and "ring 1" from a the calculator file: 23 Dec 2026)
  const GUIDE_SLOT = { helmet: 'Helm', body: 'BodyArmour', bodyarmour: 'BodyArmour', gloves: 'Gloves', boots: 'Boots', amulet: 'Amulet', belt: 'Belt', leftring: 'Ring', ring1: 'Ring', rightring: 'Ring2', ring2: 'Ring2' };
  const slotOf = (g) => GUIDE_SLOT[norm(g && g.slot)];

  // what the character lacks against a build's stage
  function missing(ch, stage, nodes) {
    const me = passivesOf(ch, nodes);
    // each passive once (some guides' stages list one twice)
    const seen = new Set();
    const want = (stage.alloc || []).map(([id, set]) => ({ id, set, n: nodes.get(id) }))
      .filter((x) => counted(x.n) && !seen.has(x.id + ':' + (x.set || 0)) && seen.add(x.id + ':' + (x.set || 0)));
    // what an anointment or a jewel gives in the guide costs no point and cannot be walked to: named on its own line. 24 Dec
    // 2026: it was among the passives to take, so 693 stages in 290 guides could never be finished
    const given = new Set(stage.granted || []), wantGiven = want.filter((x) => given.has(x.id) && !x.n.asc);
    const wantMain = want.filter((x) => !x.n.asc && !x.set && !given.has(x.id)), wantAsc = want.filter((x) => x.n.asc);
    const lackMain = wantMain.filter((x) => !me.main.has(x.id));
    const big = (x) => x.n.kind === 'notable' || x.n.kind === 'keystone';
    // the weapon sets' passives: on their own line, and never "not in this stage's tree" (24 Dec 2026: 710 stages said so)
    const wantSets = [...new Map(want.filter((x) => !x.n.asc && x.set && !given.has(x.id)).map((x) => [x.id, x])).values()], lackSets = wantSets.filter((x) => !me.main.has(x.id));
    const wantIds = new Set([...wantMain, ...wantSets, ...wantGiven].map((x) => x.id));
    const extra = [...me.main].filter((id) => !wantIds.has(id));
    // the ascendancy: the stage's own notables (its tree), in the guide's order (ascendancyOrder names the later stages'
    // too, so it only orders them), those the character has not taken
    const ascNames = new Set([...me.asc].map((id) => nodes.get(id).name));
    const stageAsc = new Set(wantAsc.filter(big).map((x) => x.n.name));
    const order = (stage.ascendancyOrder || []).filter((nm) => stageAsc.has(nm));
    const ascLack = [...new Set([...order, ...stageAsc])].filter((nm) => !ascNames.has(nm));
    // skills: each of the stage's, and its supports, on the character (a support counts when it is in that skill)
    // a skill had twice (23 Dec 2026: only the first was looked at): the pairs of the stage's and the character's
    // that share the most supports go together, the one with the fewest others first
    const pairs = [], paired = new Map(), used = new Set();
    for (const g of stage.gems || []) {
      const want = new Set((g.supports || []).filter(Boolean).map(norm));
      for (const s of (ch && ch.skills) || []) if (norm(s.name) === norm(g.skill)) { const sup = s.supports || []; pairs.push({ g, s, like: sup.filter((y) => want.has(norm(y))).length, all: sup.length }); }
    }
    pairs.sort((a, b) => b.like - a.like || a.all - b.all);
    for (const p of pairs) if (!paired.has(p.g) && !used.has(p.s)) { paired.set(p.g, p.s); used.add(p.s); }
    const gems = (stage.gems || []).map((g) => {
      const s = paired.get(g);
      const sup = new Set(((s && s.supports) || []).map(norm));
      return { skill: g.skill, have: !!s, level: s ? s.level : null, want: g.level || null,
        supports: (g.supports || []).filter(Boolean).map((x) => ({ name: x, have: sup.has(norm(x)) })) };
    });
    // gear: the uniques the stage is built around, and the slots the character has nothing in
    const worn = ((ch && ch.gear) || []).map((e) => norm(e.name)).filter(Boolean);
    const take = (nm) => { const i = worn.indexOf(norm(nm)); if (i >= 0) worn.splice(i, 1); return i >= 0; };      // (two of the same: two are needed)
    const uniques = (stage.gear || []).filter((g) => g.unique).map((g) => ({ name: g.name, slot: g.slot, have: take(g.name) }));
    const filled = new Set(((ch && ch.gear) || []).map((e) => e.slot));
    const empty = [...new Set(Object.values(GUIDE_SLOT).filter((s) => (stage.gear || []).some((g) => slotOf(g) === s) && !filled.has(s)).map((s) => SLOTS[s]))];
    return {
      passives: { have: wantMain.length - lackMain.length, want: wantMain.length, next: lackMain.filter(big).map((x) => x.n.name), lack: lackMain.length, extra: extra.length, given: wantGiven.filter((x) => !me.main.has(x.id)).map((x) => x.n.name),
        sets: { have: wantSets.length - lackSets.length, want: wantSets.length, lack: lackSets.length, next: [...new Set(lackSets.filter(big).map((x) => x.n.name))] } },
      ascendancy: { lack: ascLack, have: ascNames.size },
      gems, uniques, empty,
    };
  }

  return { nodeMap, classNames, passivesOf, who, fit, rank, sureness, missing, norm };
});

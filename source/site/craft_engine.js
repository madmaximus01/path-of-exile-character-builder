(function (root) {
  'use strict';
  const LIMIT = { magic: [1, 1], rare: [3, 3], jewel: [2, 2] };
  // what one base holds: { magic: [prefixes, suffixes], rare: [..] or null when it is never rare }. cls: the game's item class,
  // implicit: the base's own lines (data/items.json)
  function limitsOf(cls, implicit) {
    const add = [0, 0];
    for (const m of String(implicit || '').matchAll(/([+-]\d+) (Prefix|Suffix) Modifiers? allowed/gi)) add[/^p/i.test(m[2]) ? 0 : 1] += +m[1];
    const on = (l, most) => l.map((n, s) => Math.max(0, Math.min(most, n + add[s])));
    const rare = cls === 'Jewel' ? LIMIT.jewel : LIMIT.rare;
    return { magic: on(LIMIT.magic, 2), rare: /Flask$/.test(cls) ? null : on(rare, rare[0] + rare[1]) };
  }

  // ---- the lines a base can roll: [{id, side 0 prefix / 1 suffix, fam, lvl, need, w, how 'm' measured / 'b' borrowed / 'u' unknown}]
  function makePool(mods, groups, pageWeights, borrow) {
    const out = [];
    for (const g of groups) {
      if (g.k !== 'prefix' && g.k !== 'suffix') continue;
      const fam = g.fam.join('+');
      for (const [id] of g.mods) {
        const m = mods[id];
        if (!m) continue;
        const pw = pageWeights && pageWeights[id];
        let w = null, how = 'u';
        if (pw > 1) { w = pw; how = 'm'; } else if (borrow && borrow[id] > 1) { w = borrow[id]; how = 'b'; }
        // key: which line it is. A family can hold several (an amulet's levels of Spell, Minion, Melee ... Skills); the tiers of one line
        // have the same stats
        out.push({ id, side: g.k === 'prefix' ? 0 : 1, fam, key: m.stats.map((s) => s[0]).join(), lvl: m.lvl, need: m.from || m.lvl, w, how, name: m.name, text: m.text });
      }
    }
    const known = out.filter((x) => x.w != null).map((x) => x.w).sort((a, b) => a - b);
    const mid = known.length ? known[Math.floor(known.length / 2)] : 1000;
    for (const x of out) if (x.w == null) x.w = mid;
    out.forEach((x, i) => { x.i = i; });
    return out;
  }

  // ---- random numbers that can be replayed (tests)
  function rng(seed) {
    let s = (seed >>> 0) || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }

  // ---- an item: {rar 0 normal / 1 magic / 2 rare, mods: [pool index], jewel, lim: its base's limitsOf() (none: the usual ones)}
  const newItem = (jewel, lim) => ({ rar: 0, mods: [], jewel: !!jewel, ...(lim ? { lim } : {}) });
  const limits = (it) => (it.rar === 2 ? ((it.lim && it.lim.rare) || (it.jewel ? LIMIT.jewel : LIMIT.rare)) : (it.lim && it.lim.magic) || LIMIT.magic);
  // the most it can hold in the end: as a rare, or as a magic item when its base is never rare
  const most = (it) => (it.lim && !it.lim.rare ? it.lim.magic : limits({ ...it, rar: 2 }));
  function sideCount(P, it) { const c = [0, 0]; for (const i of it.mods) c[P[i].side]++; return c; }

  // the lines that can be added now: item level, the orb's floor, open side, families not on the item.
  // A Greater or Perfect orb's floor (its minimum modifier level) never shuts a kind of line out: when no tier of it
  // reaches the floor, its best tier the item level allows can still roll (the wiki's Greater and Perfect orb pages:
  // "at least one tier of each mod will always be eligible to roll, respecting item level").
  // A kind is the game's modifier type, not its family: a jewel's Mace and Sword damage are one family and both stay (27 Dec 2026: only the
  // first of a family did, so no Greater orb could ever give the others). The types are the same split as "key" (tools/test_craft.mjs 1b)
  // (which lines pass the item level and the floor is the same for every item: worked out once for a pool)
  const passed = new WeakMap(), kind = (x) => `${x.side}|${x.fam}|${x.key}`;
  function lines(P, ilvl, min) {
    if (!passed.has(P)) passed.set(P, new Map());
    const all = passed.get(P), key = `${ilvl}|${min}`;
    if (all.has(key)) return all.get(key);
    const top = new Map();
    for (const x of P) if (x.need <= ilvl && (!top.has(kind(x)) || x.lvl > top.get(kind(x)).lvl)) top.set(kind(x), x);
    const out = P.filter((x) => x.need <= ilvl && (x.lvl >= min || (top.get(kind(x)).lvl < min && top.get(kind(x)) === x)));
    all.set(key, out);
    return out;
  }
  function eligible(P, it, ilvl, o) {
    const c = sideCount(P, it), lim = limits(it), fams = new Set(it.mods.map((i) => P[i].fam));
    const out = [];
    for (const x of lines(P, ilvl, o.min || 0)) {
      if (o.side != null && x.side !== o.side) continue;
      if (c[x.side] >= lim[x.side]) continue;
      if (fams.has(x.fam)) continue;
      out.push(x);
    }
    return out;
  }
  function addRandom(P, it, ilvl, o, r) {
    const el = eligible(P, it, ilvl, o);
    let tot = 0;
    for (const x of el) tot += x.w;
    if (!tot) return false;
    let t = r() * tot;
    for (const x of el) { t -= x.w; if (t < 0) { it.mods.push(x.i); return true; } }
    it.mods.push(el[el.length - 1].i);
    return true;
  }
  // Orb of Annulment and the first half of a Chaos Orb: "Removes a random modifier"; the game gives no weighting, so
  // each line on the item is as likely
  function removeRandom(it, r) {
    if (!it.mods.length) return false;
    it.mods.splice(Math.floor(r() * it.mods.length), 1);
    return true;
  }
  // chance of each line for one "add a random line" (for the tables)
  function addChances(P, it, ilvl, o) {
    const el = eligible(P, it, ilvl, o);
    const tot = el.reduce((s, x) => s + x.w, 0);
    return new Map(el.map((x) => [x.i, tot ? x.w / tot : 0]));
  }

  // ---- what we want: [{fam, side, ok: Set of pool indexes (the tiers good enough)}]
  function done(P, it, want) {
    return want.every((w) => it.mods.some((i) => w.ok.has(i)));
  }
  // can it still finish? no wanted family taken by a tier too low, and room on each side for what is missing
  function alive(P, it, want) {
    const c = sideCount(P, it), lim = most(it);
    const need = [0, 0];
    for (const w of want) {
      if (it.mods.some((i) => w.ok.has(i))) continue;
      if (it.mods.some((i) => P[i].fam === w.fam)) return false;
      need[w.side]++;
    }
    return need[0] <= lim[0] - c[0] && need[1] <= lim[1] - c[1];
  }
  const hits = (it, want) => want.filter((w) => it.mods.some((i) => w.ok.has(i))).length;
  // the sides that still need a wanted line
  function needSides(P, it, want) {
    const s = new Set();
    for (const w of want) if (!it.mods.some((i) => w.ok.has(i))) s.add(w.side);
    return s;
  }

  // ---- one route, played over and over until it finishes; returns what it took
  // route: {start: 'magic' | 'essence' | 'alchemy', tm: orb tier for Transmutation and Augmentation, aug: bool,
  //         keep: wanted lines the magic item must have, ess: essence name, ex: Regal / Exalted tier, omen: bool}
  const ORB = {
    transmute: ['Orb of Transmutation', 'Greater Orb of Transmutation', 'Perfect Orb of Transmutation'],
    augment: ['Orb of Augmentation', 'Greater Orb of Augmentation', 'Perfect Orb of Augmentation'],
    regal: ['Regal Orb', 'Greater Regal Orb', 'Perfect Regal Orb'],
    exalt: ['Exalted Orb', 'Greater Exalted Orb', 'Perfect Exalted Orb'],
    chaos: ['Chaos Orb', 'Greater Chaos Orb', 'Perfect Chaos Orb'],
  };
  const FIX_CAP = 30;
  // budget.from: the kept magic items to go on from (nothing before that is paid for); budget.log: [misses, wins], what each try cost
  function simulate(ctx, route, budget) {
    const { P, ilvl, want, orbs, price, jewel, baseCost, lim: baseLim } = ctx;
    const essMods = route.ess ? ctx.essences.find((e) => e.name === route.ess).mods : null;
    const r = ctx.r || rng(12345);
    const floorOf = (n) => (orbs[n] ? orbs[n].min : 0);
    const used = {}; // name -> count over every try
    let attempts = 0, wins = 0, spent = 0, sinceWin = 0;
    const perWin = [];
    const stage = { kept: 0, rare: 0 };
    const t0 = Date.now(), { from, log } = budget, all = from ? from.reduce((s, x) => s + x.p, 0) : 0;
    const spend = (n, k = 1) => { used[n] = (used[n] || 0) + k; const c = (price[n] || 0) * k; spent += c; sinceWin += c; };
    while (attempts < budget.maxTries && (Date.now() - t0) < budget.ms && wins < budget.maxWins) {
      attempts++;
      const before = spent;
      if (!from) { spent += baseCost; sinceWin += baseCost; }
      const it = newItem(jewel, baseLim);
      let ok = true;
      if (route.start === 'alchemy') {
        spend('Orb of Alchemy');
        it.rar = 2;
        for (let k = 0; k < 4; k++) addRandom(P, it, ilvl, {}, r);
      } else {
        const tn = ORB.transmute[route.tm - 1], an = ORB.augment[route.tm - 1];
        it.rar = 1;
        if (from) { let t = r() * all; it.mods = (from.find((x) => (t -= x.p) < 0) || from[from.length - 1]).mods.slice(); } else { spend(tn); addRandom(P, it, ilvl, { min: floorOf(tn) }, r); }
        // Augmentation only while it can help: not when the first line already finishes it or has spoilt it
        if (!from && route.aug && it.mods.length < 2 && !done(P, it, want) && alive(P, { ...it, rar: 2 }, want)) { spend(an); addRandom(P, it, ilvl, { min: floorOf(an) }, r); }
        if (route.start === 'essence') {
          // the essence's line (one of its outcomes, each as likely): its family must still be free
          if (it.mods.some((i) => P[i].fam === P[essMods[0]].fam)) ok = false;
        }
        if (ok && (hits(it, ctx.want) < route.keep || !alive(P, { ...it, rar: 2 }, want))) ok = false;
        if (ok) stage.kept++;
        // the magic item already has every wanted line: finished, nothing more to spend
        if (ok && route.start === 'magic' && done(P, it, want)) { wins++; stage.rare++; perWin.push(sinceWin); sinceWin = 0; if (log) log[1].push(spent - before); continue; }
        if (baseLim && !baseLim.rare) ok = false;           // a flask or charm goes no further than magic: start again
        if (ok) {
          it.rar = 2;
          if (route.start === 'essence') {
            spend(route.ess);
            it.mods.push(essMods[Math.floor(r() * essMods.length)]);
          } else {
            const rn = ORB.regal[route.ex - 1];
            spend(rn); addRandom(P, it, ilvl, { min: floorOf(rn) }, r);
          }
        }
      }
      // a rare that can no longer make it: start again, or (route.fix) mend it with Orbs of Annulment or Chaos Orbs,
      // one at a time, until it can (at most FIX_CAP of them on one item, then start again)
      // (counted over the whole item: counted afresh at each mending, one item with five or six rare lines took millions of
      // them and the page stood still, 23 Dec 2026)
      const ch = ORB.chaos[route.ex - 1];
      let mended = 0;
      const mend = () => {
        for (; mended < FIX_CAP && !alive(P, it, want); mended++) {
          if (route.fix === 'annul') { spend('Orb of Annulment'); removeRandom(it, r); } else { spend(ch); removeRandom(it, r); addRandom(P, it, ilvl, { min: floorOf(ch) }, r); }
          if (done(P, it, want)) return true;
        }
        return alive(P, it, want);
      };
      if (ok && it.rar === 2 && !alive(P, it, want)) ok = route.fix ? mend() : false;
      if (ok) stage.rare++;
      const lim = limits({ rar: 2, jewel, lim: baseLim });
      while (ok && !done(P, it, want)) {
        const en = ORB.exalt[route.ex - 1];
        const need = needSides(P, it, want), c = sideCount(P, it);
        let side = null;
        if (route.omen && need.size === 1) {
          const s = [...need][0];
          if (c[1 - s] < lim[1 - s]) { side = s; spend(s === 0 ? 'Omen of Sinistral Exaltation' : 'Omen of Dextral Exaltation'); }
        }
        spend(en);
        if (!addRandom(P, it, ilvl, { min: floorOf(en), side }, r)) { ok = false; break; }
        if (!alive(P, it, want)) ok = route.fix ? mend() : false;
      }
      if (log) log[ok ? 1 : 0].push(spent - before);
      if (ok) { wins++; perWin.push(sinceWin); sinceWin = 0; }
    }
    perWin.sort((a, b) => a - b);
    const q = (p) => (perWin.length ? perWin[Math.min(perWin.length - 1, Math.floor(p * perWin.length))] : null);
    return {
      route, attempts, wins, chance: attempts ? wins / attempts : 0,
      cost: wins ? spent / wins : null, median: q(0.5), p90: q(0.9),
      perTry: attempts ? spent / attempts : 0,
      uses: Object.fromEntries(Object.entries(used).map(([k, v]) => [k, wins ? v / wins : v / attempts])),
      keepRate: route.start === 'alchemy' ? null : stage.kept / Math.max(1, attempts),
      rareRate: stage.rare / Math.max(1, attempts),
      ms: Date.now() - t0,
    };
  }

  // ---- the same route worked out instead of played: the chance one try finishes, and what a try uses on average. Played, a hard
  // wish comes up a few dozen times in a second and its average moved by a third from run to run (26 Dec 2026).
  // An item is known here by its wanted lines (missing / good enough / too low a tier) and by how many other lines each side
  // holds. Which other lines those are is not followed: they take the average weight such lines take out of the pool
  // (tools/test_craft.mjs holds the result against long plays).
  const known = new WeakMap();
  function odds(ctx, route) {
    const { P, ilvl, want, orbs, price, jewel, baseCost } = ctx;
    const baseLim = ctx.lim || { magic: LIMIT.magic, rare: jewel ? LIMIT.jewel : LIMIT.rare };
    const magic = baseLim.magic, full = baseLim.rare || baseLim.magic;
    if (!known.has(ctx)) known.set(ctx, { tabs: new Map(), info: new Map(), vals: new Map() });
    const K = known.get(ctx);
    const floorOf = (n) => (orbs[n] ? orbs[n].min : 0);
    // the weights at one floor: each wanted line's good tiers and low ones by side, the other kinds of line by side
    const table = (min) => {
      if (K.tabs.has(min)) return K.tabs.get(min);
      const t = { good: want.map(() => 0), low: want.map(() => [0, 0]), kinds: [[], []], sum: [0, 0], gone: [[0], [0]] }, by = [new Map(), new Map()];
      for (const x of lines(P, ilvl, min)) {
        const k = want.findIndex((w) => w.fam === x.fam);
        if (k < 0) by[x.side].set(x.fam, (by[x.side].get(x.fam) || 0) + x.w); else if (want[k].ok.has(x.i)) t.good[k] += x.w; else t.low[k][x.side] += x.w;
      }
      for (const s of [0, 1]) {
        const ws = t.kinds[s] = [...by[s].values()], on = ws.map(() => 0);
        t.sum[s] = ws.reduce((a, b) => a + b, 0);
        // the weight that 1, 2, 3 ... other lines on this side take out
        for (let n = 1; n <= Math.min(6, ws.length); n++) {
          const left = ws.reduce((a, w, i) => a + (1 - on[i]) * w, 0);
          ws.forEach((w, i) => { on[i] += (1 - on[i]) * w / left; });
          t.gone[s][n] = n === ws.length ? t.sum[s] : ws.reduce((a, w, i) => a + on[i] * w, 0);
        }
      }
      K.tabs.set(min, t);
      return t;
    };
    // the wanted lines of an item, two bits each: 0 missing, 1 good enough, 2 / 3 too low a tier, as a prefix / suffix
    const info = (s) => {
      if (K.info.has(s)) return K.info.get(s);
      const q = { on: [0, 0], need: [0, 0], miss: [], set: [], dead: false, hits: 0 };
      want.forEach((w, k) => {
        const v = (s >> (2 * k)) & 3;
        if (!v) { q.miss.push(k); q.need[w.side]++; return; }
        q.set.push(k); q.on[v === 1 ? w.side : v - 2]++;
        if (v === 1) q.hits++; else q.dead = true;
      });
      q.done = q.hits === want.length;
      K.info.set(s, q);
      return q;
    };
    const canMake = (s, a, b) => { const q = info(s); return !q.dead && q.need[0] <= full[0] - a - q.on[0] && q.need[1] <= full[1] - b - q.on[1]; };
    // one random line more: calls to(chance, wanted lines, other prefixes, other suffixes); false when nothing can be added
    const add = (t, s, a, b, lim, side, to, gone) => {
      const q = info(s), open = [0, 1].map((d) => (side == null || side === d) && q.on[d] + (d ? b : a) < lim[d]);
      const rest = [0, 1].map((d) => (open[d] ? Math.max(0, t.sum[d] - (gone ? gone[d] : t.gone[d][d ? b : a] ?? t.sum[d])) : 0));
      let tot = rest[0] + rest[1];
      for (const k of q.miss) tot += (open[want[k].side] ? t.good[k] : 0) + (open[0] ? t.low[k][0] : 0) + (open[1] ? t.low[k][1] : 0);
      if (!(tot > 0)) return false;
      for (const k of q.miss) {
        if (open[want[k].side] && t.good[k]) to(t.good[k] / tot, s | (1 << (2 * k)), a, b);
        for (const d of [0, 1]) if (open[d] && t.low[k][d]) to(t.low[k][d] / tot, s | ((2 + d) << (2 * k)), a, b);
      }
      if (rest[0]) to(rest[0] / tot, s, a + 1, b);
      if (rest[1]) to(rest[1] / tot, s, a, b + 1);
      return true;
    };
    // a rare from here on: [chance it is finished, Exalts, Sinistral omens, Dextral omens, mending orbs it takes]
    const kind = `${route.ex}|${!!route.omen}|${route.fix || ''}`;
    if (!K.vals.has(kind)) K.vals.set(kind, new Map());
    const vals = K.vals.get(kind), en = ORB.exalt[route.ex - 1], ch = ORB.chaos[route.ex - 1];
    const plus = (out, p, v) => { for (let i = 0; i < 5; i++) out[i] += p * v[i]; };
    const WON = [1, 0, 0, 0, 0], LOST = [0, 0, 0, 0, 0];
    const rare = (s, a, b, m) => {
      const q = info(s);
      if (q.done) return WON;
      const ok = canMake(s, a, b);
      if (!ok && (!route.fix || m >= FIX_CAP)) return LOST;
      const key = s + 4096 * (a + 8 * (b + 8 * m));
      if (vals.has(key)) return vals.get(key);
      const out = [0, 0, 0, 0, 0];
      if (ok) {
        let side = null;
        if (route.omen && !(q.need[0] && q.need[1])) {
          const d = q.need[0] ? 0 : 1;
          if (q.on[1 - d] + (d ? a : b) < full[1 - d]) { side = d; out[2 + d]++; }
        }
        out[1]++;
        add(table(floorOf(en)), s, a, b, full, side, (p, s2, a2, b2) => plus(out, p, rare(s2, a2, b2, m)));
      } else {
        out[4]++;
        const n = q.set.length + a + b;
        const off = (p, s2, a2, b2) => {
          const next = (c, s3, a3, b3) => plus(out, p * c, rare(s3, a3, b3, m + 1));
          if (route.fix === 'annul' || !add(table(floorOf(ch)), s2, a2, b2, full, null, next)) next(1, s2, a2, b2);
        };
        for (const k of q.set) off(1 / n, s & ~(3 << (2 * k)), a, b);
        if (a) off(a / n, s, a - 1, b);
        if (b) off(b / n, s, a, b - 1);
      }
      vals.set(key, out);
      return out;
    };
    const sum = [0, 0, 0, 0, 0], uses = {};
    let kept = 0;
    const use = (n, k) => { if (k > 0) uses[n] = (uses[n] || 0) + k; };
    if (route.start === 'alchemy') {
      use('Orb of Alchemy', 1);
      const t = table(0), more = (p, s, a, b, n) => { if (!n || !add(t, s, a, b, full, null, (c, s2, a2, b2) => more(p * c, s2, a2, b2, n - 1))) plus(sum, p, rare(s, a, b, 0)); };
      more(1, 0, 0, 0, 4);
    } else {
      const tn = ORB.transmute[route.tm - 1], an = ORB.augment[route.tm - 1], rn = ORB.regal[route.ex - 1], t = table(floorOf(tn)), t2 = table(floorOf(an));
      const essAt = route.start === 'essence' ? want.findIndex((w) => w.ok.has(ctx.essences.find((e) => e.name === route.ess).mods[0])) : -1;
      use(tn, 1);
      const magicDone = (p, s, a, b) => {
        const q = info(s);
        if (essAt >= 0 && (s >> (2 * essAt)) & 3) return;
        if (q.hits < route.keep || !canMake(s, a, b)) return;
        kept += p;
        if (q.done) { sum[0] += p; return; }
        if (!baseLim.rare) return;
        if (essAt >= 0) { use(route.ess, p); plus(sum, p, rare(s | (1 << (2 * essAt)), a, b, 0)); return; }
        use(rn, p);
        if (!add(table(floorOf(rn)), s, a, b, full, null, (c, s2, a2, b2) => plus(sum, p * c, rare(s2, a2, b2, 0)))) plus(sum, p, rare(s, a, b, 0));
      };
      const second = (p, s, a, b, gone) => {
        if (!route.aug || info(s).done || !canMake(s, a, b)) { magicDone(p, s, a, b); return; }
        use(an, p);
        if (!add(t2, s, a, b, magic, null, (c, s2, a2, b2) => magicDone(p * c, s2, a2, b2), gone)) magicDone(p, s, a, b);
      };
      // (a magic item's first line is followed one by one: a flask has so few kinds that an average would be off)
      const none = !add(t, 0, 0, 0, magic, null, (p, s, a, b) => {
        if (!a && !b) { second(p, s, a, b); return; }
        const d = b ? 1 : 0;
        t.kinds[d].forEach((w, i) => { const g = [0, 0]; g[d] = t2.kinds[d].length === t.kinds[d].length ? t2.kinds[d][i] : w; second(p * w / t.sum[d], s, a, b, g); });
      });
      if (none) second(1, 0, 0, 0);
    }
    use(en, sum[1]); use('Omen of Sinistral Exaltation', sum[2]); use('Omen of Dextral Exaltation', sum[3]); use(route.fix === 'annul' ? 'Orb of Annulment' : ch, sum[4]);
    const chance = sum[0], perTry = Object.entries(uses).reduce((s, [n, k]) => s + k * (price[n] || 0), 0) + baseCost;
    // (first: what a try costs up to the item that is kept or not)
    const first = baseCost + (route.start === 'alchemy' ? ['Orb of Alchemy'] : [ORB.transmute[route.tm - 1], ORB.augment[route.tm - 1]]).reduce((s, n) => s + (uses[n] || 0) * (price[n] || 0), 0);
    return { route, chance, perTry, first, cost: chance > 0 ? perTry / chance : null, keepRate: route.start === 'alchemy' ? null : kept,
      uses: Object.fromEntries(Object.entries(uses).map(([n, k]) => [n, chance > 0 ? k / chance : k])) };
  }
  // the magic items a route keeps, each with its chance: its first line and, where it is augmented, its second, one by one
  function keptItems(ctx, route) {
    const { P, ilvl, want, orbs, jewel, lim } = ctx, floorOf = (n) => (orbs[n] ? orbs[n].min : 0), out = [];
    const essFam = route.start === 'essence' ? P[ctx.essences.find((e) => e.name === route.ess).mods[0]].fam : null;
    const item = (mods) => ({ ...newItem(jewel, lim), rar: 1, mods });
    const one = (mods, p) => {
      const it = item(mods);
      if (mods.some((i) => P[i].fam === essFam) || hits(it, want) < route.keep || !alive(P, { ...it, rar: 2 }, want)) return;
      out.push({ mods, p });
    };
    const next = (mods, n) => { const m = addChances(P, item(mods), ilvl, { min: floorOf(n) }); return m.size ? [...m].map(([i, p]) => [[...mods, i], p]) : [[mods, 1]]; };
    for (const [mods, p] of next([], ORB.transmute[route.tm - 1])) {
      const it = item(mods);
      if (!route.aug || done(P, it, want) || !alive(P, { ...it, rar: 2 }, want)) one(mods, p);
      else for (const [two, q] of next(mods, ORB.augment[route.tm - 1])) one(two, p * q);
    }
    return out;
  }
  // how far one finished item strays from the average cost: half the time under median, one time in ten over p90. When few of the
  // kept items make it, the cost spreads the known way for a small chance (ln 2 and ln 10 times the average). Else the part after
  // the keeping is played for what a win and a miss cost, and the whole is drawn from those and the worked-out chances
  function spread(ctx, o) {
    const keep = o.keepRate == null ? 1 : o.keepRate, makes = o.chance / keep, r = rng(2026);
    const known = { median: o.cost * Math.LN2, p90: o.cost * Math.LN10 };
    if (makes < 0.05) return known;
    const from = o.route.start === 'alchemy' ? null : keptItems(ctx, o.route), log = [[], []];
    simulate({ ...ctx, r }, o.route, { maxTries: 4000, ms: 500, maxWins: 1e9, from, log });
    if (!log[1].length || (makes < 0.999 && !log[0].length)) return known;
    const draws = (p) => (p >= 1 ? 1 : 1 + Math.floor(Math.log(1 - r()) / Math.log(1 - p))), any = (l) => l[Math.floor(r() * l.length)], all = [];
    for (let k = 0; k < 20000; k++) {
      let c = 0;
      for (let n = log[0].length ? draws(makes) : 1; n > 0; n--) c += (from ? o.first * draws(keep) : 0) + any(log[n > 1 ? 0 : 1]);
      all.push(c);
    }
    all.sort((a, b) => a - b);
    return { median: all[10000], p90: all[18000] };
  }

  // ---- every route worth trying for this target
  function routes(ctx) {
    const out = [];
    const nWant = ctx.want.length;
    const sides = new Set(ctx.want.map((w) => w.side));
    const omenUse = sides.size ? [false, true] : [false], lim = ctx.lim || limitsOf(ctx.jewel ? 'Jewel' : '', '');
    // (a Greater or Perfect orb cannot be used on an item below its modifier level: at item level 20 they were in every plan, 27 Dec 2026)
    const can = (kind, t) => ORB[kind].every((n, k) => k !== t - 1 || !(ctx.orbs && ctx.orbs[n] && ctx.orbs[n].min > ctx.ilvl));
    const tms = [1, 2, 3].filter((t) => can('transmute', t) && can('augment', t)), exs = [1, 2, 3].filter((t) => can('regal', t) && can('exalt', t) && can('chaos', t));
    // a base that is never rare: Transmutation and Augmentation, kept only when it has every line
    if (!lim.rare) return tms.map((tm) => ({ start: 'magic', tm, aug: true, keep: nWant, ex: 1, omen: false }));
    // (a magic item of this base holds no line at all, Absent Amulet: only the Orb of Alchemy starts it)
    if (lim.magic[0] + lim.magic[1]) for (const tm of tms) for (const ex of exs) for (const omen of omenUse) {
      for (const keep of [1, 2].filter((k) => k <= Math.min(2, nWant))) out.push({ start: 'magic', tm, aug: true, keep, ex, omen });
      for (const e of ctx.essences) {
        for (const keep of [0, 1].filter((k) => k <= nWant - 1)) out.push({ start: 'essence', tm, aug: keep > 0, keep, ess: e.name, ex, omen });
      }
    }
    for (const ex of exs) for (const omen of omenUse) out.push({ start: 'alchemy', ex, omen });
    return out;
  }

  const api = { FIX_CAP, limitsOf, removeRandom, makePool, rng, newItem, eligible, addRandom, addChances, done, alive, simulate, odds, keptItems, spread, routes, ORB, LIMIT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.CraftEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);

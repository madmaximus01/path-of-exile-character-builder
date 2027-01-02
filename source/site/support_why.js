(function (root) {
  'use strict';
  const pl = (n, one, many) => `${n} ${n === 1 ? one : many || `${one}s`}`;
  // [what the support's own lines say, what that gives in plain words, how it works on the skill]. more: n = the skill happens in n more
  // places or times at once (each one leaves what the skill leaves); limit = that many more may be out; soon = it is done earlier
  const GIFTS = [
    [/Cascade to either side/i, () => ({ say: 'it lands in 3 places, and the damage counts only one of them', more: 2, hits: 1 })],
    [/Spells Echo (\d+) time/i, (m) => ({ say: `it goes off ${+m[1] === 1 ? 'once' : `${m[1]} times`} more by itself`, more: +m[1], hits: 1 })],
    [/maximum of (\d+) Seals?\b.*Repeat/i, (m) => ({ say: `after a short wait it goes off up to ${m[1]} more times in one cast`, more: +m[1], hits: 1 })],
    [/Limits of Supported Skills are doubled/i, () => ({ say: 'twice as many of it can be out at once', limit: 'x2', hits: 1 })],
    [/\+(\d+) to Limit/i, (m) => ({ say: `${m[1]} more of it can be out at once`, limit: +m[1], hits: 1 })],
    [/throw (\d+) additional Traps/i, (m) => ({ say: `it throws ${m[1]} more traps`, more: +m[1], hits: 1 })],
    [/create (?:an|(\d+)) additional fissures?/i, (m) => ({ say: `it opens ${pl(+(m[1] || 1), 'more fissure')}, and the damage does not count ${+(m[1] || 1) > 1 ? 'them' : 'it'}`, hits: 1 })],
    [/Fissures branch (\d+) times/i, () => ({ say: 'its fissures branch and cover more ground', hits: 1 })],
    [/additional Aftershock|chance to cause an Aftershock/i, () => ({ say: 'it gives more aftershocks', hits: 1 })],
    [/splinter up to (\d+) times/i, () => ({ say: 'its totem splits into more totems', hits: 1 })],
    [/load (?:an|(\d+)) additional bolts?/i, (m) => ({ say: `it fires ${pl(+(m[1] || 1), 'more bolt')} before it has to reload` })],
    [/Echo (\d+) times?, with/i, (m) => ({ say: `it goes off ${m[1]} more times by itself`, hits: 1 })],
    [/(\d+)% less Detonation Time/i, (m) => ({ say: `it goes off ${m[1]}% sooner`, soon: true })],
    [/additional Projectiles in a circle|Projectiles in a circle/i, () => ({ say: 'its projectiles fly out all round' })],
    [/fire (\d+) additional Projectiles/i, (m) => ({ say: `it fires ${m[1]} more projectiles, and the damage counts one hit`, hits: 1 })],
    [/create a Spectral Projectile/i, () => ({ say: 'extra projectiles follow after the shot', hits: 1 })],
    [/Projectiles from Supported Skills Pierce all|chance to Pierce/i, () => ({ say: 'its projectiles go through enemies and hit the ones behind' })],
    [/Supported Skills Chain \+(\d+)/i, (m) => ({ say: `it jumps on to ${pl(+m[1], 'more enemy', 'more enemies')}` })],
    [/Skills Fork\b/i, () => ({ say: 'its projectiles split and hit more enemies' })],
    [/Chain an additional time from terrain/i, () => ({ say: 'its projectiles bounce off walls' })],
    [/Walls from Supported Skills are created in a Circle/i, () => ({ say: 'its wall closes a full circle' })],
    [/also affect an area around Supported Offerings/i, () => ({ say: 'your area spells also land at your offerings' })],
    [/Ancestrally Boosted/i, () => ({ say: 'two ancestral spirits repeat the boosted strikes' })],
    [/Cast at the targeted location instead of around you/i, () => ({ say: 'you can cast it from a distance' })],
    [/more Stun buildup/i, () => ({ say: 'it stuns much sooner' })],
    [/more Freeze Buildup|chance to Freeze/i, () => ({ say: 'it freezes sooner' })],
    [/Electrocution Buildup/i, () => ({ say: 'it can electrocute enemies, which holds them still' })],
    [/apply to Pin Buildup/i, () => ({ say: 'it can pin enemies in place' })],
    [/Knock Enemies Back/i, () => ({ say: 'it pushes enemies away from you' })],
    [/Supported Skills Blind\b|inflict Blind\b/i, () => ({ say: 'it blinds enemies, so they miss more' })],
    [/Supported Skills (?:apply )?Daze|Daze Enemies/i, () => ({ say: 'it dazes enemies, so they are stunned sooner' })],
    [/also Hinders enemies/i, () => ({ say: 'it slows enemies down' })],
    [/inflict Exposure|Exposure applied by/i, () => ({ say: 'it lowers how well enemies resist the elements' })],
    [/create Cursed Ground/i, () => ({ say: 'its curse stays on the ground' })],
    [/have Culling Strike/i, () => ({ say: 'it finishes off enemies that are nearly dead' })],
    [/Leech [\d.]+% .* as Life/i, () => ({ say: 'it gives you life back as it hits' })],
    [/Leech [\d.]+% .* as Mana/i, () => ({ say: 'it gives you mana back as it hits' })],
    [/[Rr]ecover \d+% of (?:your )?maximum (Life|Mana|Energy Shield)/, (m) => ({ say: `it gives you ${m[1].toLowerCase()} back` })],
    [/Energy Shield Recharge begins/i, () => ({ say: 'your energy shield starts to refill when you are stunned' })],
    [/Movement Speed penalty/i, () => ({ say: 'you move faster while you use it' })],
    [/Minions from Supported Skills (?:take [\d.]+% less Damage|cannot be Damaged)/i, () => ({ say: 'its minions are much harder to kill' })],
    [/grant \d+ Rage/i, () => ({ say: 'it gives you Rage', makes: 'Rage' })],
    [/(?:gain|grant) an? (Power|Frenzy|Endurance) Charge/i, (m) => ({ say: `it can give you ${m[1] === 'Endurance' ? 'an' : 'a'} ${m[1]} Charge`, makes: `${m[1]} Charge` })],
    [/Gain Arcane Surge/i, () => ({ say: 'it gives you Arcane Surge' })],
    [/Flask(?:,| and| Charges)/, () => ({ say: 'it fills your flasks' })],
    [/twice as many Cooldown Uses/i, () => ({ say: 'you can use it twice as often before you have to wait' })],
    [/have \+(\d+) Cooldown uses/i, (m) => ({ say: `you can use it ${m[1]} more times before you have to wait` })],
    [/chance to activate a second time/i, () => ({ say: 'its grenades can go off twice' })],
    [/increased Shock Duration/i, () => ({ say: 'enemies stay shocked for longer' })],
    [/Minions from Supported Skills explode/i, () => ({ say: 'its minions blow up when they are nearly dead' })],
    [/Minions from Supported Skills die \d+ seconds after/i, () => ({ say: 'its minions fight on for a while after they die' })],
    [/erupt after \d+% less delay/i, () => ({ say: 'its curse lands sooner' })],
    [/Reload automatically/i, () => ({ say: 'it reloads by itself' })],
    [/\bTriggers? (?:the )?(?!Matching)([A-Z][a-z]+(?:'s)?(?: (?!Supported)[A-Z][a-z]+)*)/, (m) => ({ say: `it also sets off ${m[1]}` })],
    [/\bTriggers? the Matching/i, () => ({ say: 'it also sets off another skill' })],
    [/create an additional Remnant/i, () => ({ say: 'it can leave an extra remnant', more: 0 })],
    [/Remnants created by .* further away/i, () => ({ say: 'you pick its remnants up from further away' })],
  ];
  // what a skill leaves or gives each time it is done, from its own description
  const ELE = '(Cold|Fire|Lightning|Verisium)';
  function makes(g) {
    const d = String((g && g.desc) || ''), out = [];
    for (const m of d.matchAll(new RegExp(`(?:leav\\w* behind|creat\\w*)[^.]*?\\b${ELE} Infusion`, 'gi'))) out.push({ what: `${m[1]} Infusion`, verb: 'leaves' });
    for (const m of d.matchAll(/grant(?:s|ing)?(?: you)? an? (Power|Frenzy|Endurance) Charge/gi)) out.push({ what: `${m[1]} Charge`, verb: 'gives' });
    return out;
  }
  const A = (w) => `${/^[AEIO]/.test(w) ? 'an' : 'a'} ${w}`;
  // who in this build uses that up, and for what: [{name, to}]
  function users(what, ctx, not) {
    const [kind, word] = what.split(' '), out = [];
    for (const g of ctx.skills) {
      if (g.name === not) continue;
      for (const s of String(g.desc || '').split(/\.\s+|\.$/)) {
        const m = s.match(new RegExp(`Consum\\w+ (?:an?|your|all|any|\\d)[^.]*?\\b${kind}\\b[^.]*?\\b${word}s?\\b(?: if (?:possible|you have one))?(?: on use)?,? to (.+)$`, 'i'));
        if (m && !out.some((x) => x.name === g.name)) out.push({ name: g.name, to: m[1].trim() });
      }
    }
    return out;
  }
  const notable = (what, ctx) => [...new Set(ctx.passives.filter((p) => p.notable && p.stats.some((s) => (/Infusion$/.test(what) ? /consumed an? (?:Elemental )?Infusion/i : new RegExp(`consumed an? ${what}`, 'i')).test(s))).map((p) => p.name))];
  // how many of a skill may be out: its own limit, its supports and the passives that raise it. 0: it has none
  function limitOf(g, supports, ctx) {
    const own = (g.lines || []).map((l) => l.match(/^Limit (\d+) /i)).find(Boolean); if (!own) return 0;
    let n = +own[1], twice = 1; const t = new Set(g.types || []);
    for (const s of supports) { const x = (s.stats || []).join(' '), m = x.match(/\+(\d+) to Limit/i); if (m) n += +m[1]; if (/Limits of Supported Skills are doubled/i.test(x)) twice = 2; }
    for (const p of ctx.passives) for (const s of p.stats) {
      const a = s.match(/^(\w+) Skills have \+(\d+) to Limit$/i), b = s.match(/^\+(\d+) to Limit for Elemental Skills$/i);
      if (a && t.has(a[1])) n += +a[2]; else if (b && ['Cold', 'Fire', 'Lightning'].some((e) => t.has(e))) n += +b[1];
    }
    return n * twice;
  }
  // G: the gems page's index {byId, data}; rows: the build's skill rows {gem, supports}; passives: [{name, notable, stats}]
  function context(G, rows, passives) {
    const lines = (G && G.data && G.data.lines) || [], full = (g, level) => { const L = (g.levels || []).find((l) => l.l === +level) || (g.levels || [])[0]; return { ...g, lines: L ? (L.s || []).map((i) => (typeof i === 'number' ? lines[i] : i)).filter(Boolean) : [] }; };
    const groups = [];
    for (const r of rows || []) {
      if (!r || r.off) continue;
      const own = G.byId.get(r.gem), got = (r.supports || []).map((id) => G.byId.get(id)).filter(Boolean); if (!own) continue;
      groups.push({ name: own.name, skills: [own, ...got.filter((g) => g.kind !== 'support')].map((g) => full(g, r.level)), supports: got.filter((g) => g.kind === 'support') });
    }
    return { G, groups, skills: groups.flatMap((x) => x.skills), passives: passives || [] };
  }
  // the reasons, in plain words; [] = the game's text names nothing but damage
  function why(support, skill, ctx) {
    const grp = ctx.groups.find((g) => g.supports.some((s) => s.name === support) && g.skills.some((s) => s.name === skill)) || ctx.groups.find((g) => g.supports.some((s) => s.name === support));
    const S = grp && grp.supports.find((s) => s.name === support); if (!S) return [];
    const text = (S.stats || []).join(' '), hit = GIFTS.map(([re, f]) => { const m = text.match(re); return m && f(m); }).filter(Boolean); if (!hit.length) return [];
    // a Meta gem's support works on the spell inside it
    const fits = grp.skills.filter((s) => (S.allowed || []).some((t) => (s.types || []).includes(t))), on = fits.find((s) => s.name !== grp.skills[0].name) || fits[0] || grp.skills[0];
    const out = [...new Set(hit.slice(0, 2).map((x) => x.say))]; out.hits = hit.some((x) => x.hits); if (on.name !== skill) out[0] = out[0].replace(/^it\b/, on.name).replace(/^its\b/, `${on.name}'s`);
    const more = Math.max(0, ...hit.map((x) => x.more || 0)), lim = hit.some((x) => x.limit), soon = hit.some((x) => x.soon), limit = limitOf(on, grp.supports, ctx);
    const copies = 1 + Math.max(0, ...grp.supports.map((s) => { const t = (s.stats || []).join(' '); return /Cascade to either side/i.test(t) ? 2 : +(t.match(/Spells Echo (\d+) time/i) || [0, 0])[1]; }));
    if (more && limit && limit < 1 + more) out.push(`but only ${limit} of ${on.name} can be out at once here, so ${limit === 1 ? 'the others are' : 'the rest is'} lost: more Limit would keep them`);
    for (const r of [...(more || lim || soon ? makes(on) : []), ...hit.filter((x) => x.makes).map((x) => ({ what: x.makes, own: true }))]) {
      const use = users(r.what, ctx, null).filter((u) => r.own || u.name !== on.name), pays = notable(r.what, ctx); if (!use.length) continue;      // (a Lightning Infusion nobody uses is no reason)
      const kept = limit ? Math.min(limit, more ? 1 + more : copies) : 1 + more;
      if (!r.own) {
        if (more && kept > 1) out.push(`each one ${r.verb} its own ${r.what}, so up to ${kept} instead of 1`);
        else if (lim && copies > 1 && kept > 1) out.push(`that keeps ${kept} of its ${copies} copies, and each one ${r.verb} its own ${r.what}`);
        else if (soon) out.push(`so its ${r.what} comes sooner too`);
        else continue;
      }
      for (const u of use.slice(0, 2)) out.push(`${u.name} uses ${A(r.what)} to ${u.to}`);
      if (pays.length) out.push(`${pays.slice(0, 2).join(' and ')} ${pays.length > 1 ? 'work' : 'works'} only after you used one up`);
    }
    return out;
  }
  const line = (list) => { const s = list.join('. ').replace(/\. but /g, ', but ').replace(/(^|\. )([a-z])/g, (m, a, b) => a + b.toUpperCase()); return s ? `${s}.` : ''; };
  const api = { why, context, line, limitOf, makes, users, GIFTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SupportWhy = api;
}(typeof window !== 'undefined' ? window : globalThis));

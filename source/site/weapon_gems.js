// Which of several skills with one name a build uses, by the weapon it wears: for the Skills panel (skills.js) and the calculator's
// requests (trigger_compare.js). The twin of tools/compare_damage.py by_weapon().
'use strict';
(function (root) {
  let K = null, U = {};      // a base's kind ("Shortsword": "One Hand Swords"), a unique's base
  function init(old, now, uni) { K = new Map(); for (const x of [...(old || []), ...(now || [])]) K.set(x[0], x[1]); U = uni || {}; }
  // Skills that share a name but not a weapon: five Parries, and the plain attacks. The first of the list was shown and worked out: a
  // Buckler's Parry for a build that parries with two swords (28 Dec 2026). gear: the items worn, set: the only weapon set the skill is used with
  function kindOf(g) {
    const raw = String(g.raw || ''), own = /^Item Class:\s*(.+)$/m.exec(raw), l = raw.split(/\r?\n/).map((x) => x.trim()), r = l.findIndex((x) => /^Rarity:/.test(x));
    const names = [g.base, U[g.name], g.name, l[r + 2], U[l[r + 1]], l[r + 1]].filter(Boolean).map((x) => String(x).replace(/^(Superior|Exceptional|Runeforged|Runemastered) /, ''));
    const kind = own ? own[1] : names.map((x) => K.get(x)).find(Boolean) || g.class || '';
    return kind.toLowerCase().replace(/-/g, ' ').replace(/s$/, '').trim();
  }
  const LIKE = [['1HSword', 'SwordShield', 'SwordSword', '2HSword', /sword/], ['1HMace', '', 'MaceMace', '2HMace', /mace/], ['1HAxe', '', 'AxeAxe', '2HAxe', /axe/], ['Claw', '', 'ClawClaw', '', /claw/], ['Dagger', '', 'DaggerDagger', '', /dagger/]];
  function byWeapon(list, gear, set) {
    const sets = [1, 2, 3].map((n) => {
      const at = (rx) => (gear || []).find((g) => { const s = String(g.slot || ''); return rx.test(s) && (/set (iii\b|3)/i.test(s) ? 3 : /set ii\b|swap/i.test(s) ? 2 : 1) === n; });
      const m = at(/^(main ?hand|weapon 1)/i), o = at(/^(off ?hand|weapon 2)/i);
      return { n, m: m ? kindOf(m) : '', o: o ? kindOf(o) : '', same: !!m && !!o && m.name === o.name };
    });
    const only = +(/\d/.exec(set || '') || [0])[0], tries = only ? [sets.filter((s) => s.n === only), sets] : [sets];
    const gem = (end) => list.find((g) => g.id.endsWith(`SkillGem${end}`)), first = (rules) => { for (const l of tries) for (const [end, ok] of rules) if (end && l.some(ok) && gem(end)) return gem(end); return null; };
    if (gem('ParrySword')) return first([['Parry', (s) => /buckler|targe/.test(s.o)], ['ParrySword', (s) => /one hand sword/.test(s.o)], ['ParryDagger', (s) => /dagger/.test(s.o)], ['ParrySwordTwoHand', (s) => /two hand sword/.test(s.m)]]);
    if (gem('PlayerDefaultSpearOffHand')) return first([['PlayerDefaultSpear', (s) => /spear/.test(s.m)], ['PlayerDefaultSpearOffHand', (s) => /spear/.test(s.o)]]);
    for (const [one, shield, two, big, rx] of LIKE) {
      if (!gem(`PlayerDefault${one}`)) continue;
      // (a guide can list one two-handed weapon in both hands)
      const has = (s) => rx.test(s.m), pair = (s) => has(s) && rx.test(s.o) && !(/two hand/.test(s.m) && s.same);
      for (const l of tries) for (const s of l) {
        if (!has(s)) continue;
        const g = gem(`PlayerDefault${pair(s) ? two : /two hand/.test(s.m) ? big : shield && /shield|buckler|targe/.test(s.o) ? shield : one}`);
        if (g) return g;
      }
    }
    // (Corpsewade's own Decompose, which costs nothing and comes by walking)
    if (gem('CorpsewadeCorpseCloud') && (gear || []).some((g) => /Corpsewade/.test(`${g.name || ''} ${g.raw || ''}`))) return gem('CorpsewadeCorpseCloud');
    return null;
  }
  const api = { init, byWeapon };
  // (the program's importer and the tests have no page that reads the lists)
  if (typeof module !== 'undefined' && module.exports) { const j = (f) => { try { return require(`./data/lootfilter/${f}.json`); } catch { return null; } }; init(j('legacy_bases'), j('items'), j('uniques')); module.exports = api; } else root.WeaponGems = api;
})(typeof window !== 'undefined' ? window : globalThis);

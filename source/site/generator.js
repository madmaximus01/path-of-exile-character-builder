
import { TreeModel } from './model.js';
import { itemLines } from './item_text.js';
import { tune, lanes, warm } from './tree_tuner.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const DAMAGE = ['physical', 'fire', 'cold', 'lightning', 'chaos', 'elemental'];
// the tags that say what a passive is for (a damage type, weapon, skill kind, ailment, charge), and the ones that help any
// skill (a crit, a stun, ailment magnitude): shared with the Build check (advisor.js), so the tree maker never takes a
// passive the check would call useless for these skills
export const OFFENCE_GROUPS = new Set(['Damage Types', 'Weapon Types', 'Caster', 'Offensive', 'Ailments', 'Charges']);
export const ANY_SKILL = new Set(['critical', 'magnitude', 'skill_effect', 'ailment', 'stun', 'penetrates', 'exposure', 'debuff', 'buff_effect', 'temporary', 'cull', 'daze']);
const KIND_W = { notable: 3, small: 1, jewel: 2, keystone: 0, attribute: 0 };
// the gems' own tag words that name a different tree-search word
const GEM_TAG = { aoe: 'area_of_effect', channelling: 'channel', meta: 'meta_skill', link: 'link_skills', ammunition: 'crossbow' };
const GROUPS = [
  ['Damage', ['physical', 'fire', 'cold', 'lightning', 'chaos', 'elemental']],
  ['Skill kind', ['spell', 'attack', 'minion', 'companion', 'totem', 'projectile', 'melee', 'area_of_effect', 'strike', 'slam', 'warcry', 'curse', 'herald', 'aura', 'mark', 'shapeshift', 'channel', 'grenade', 'trap', 'trigger', 'offering', 'invocation', 'banner', 'plant', 'command']],
  ['Weapon', ['axe', 'bow', 'claw', 'crossbow', 'dagger', 'flail', 'mace', 'quarterstaff', 'spear', 'sword', 'shield', 'unarmed', 'one_handed', 'two_handed', 'dual_wield']],
  ['Ailments and hits', ['critical', 'ignite', 'shock', 'freeze', 'chill', 'electrocute', 'poison', 'bleed', 'stun', 'penetrates', 'exposure', 'pin', 'break', 'accuracy', 'cull']],
  ['Charges', ['power_charge', 'frenzy_charge', 'endurance_charge']],
  ['Defences', ['life', 'energy_shield', 'mana', 'spirit', 'armour', 'evasion', 'deflection', 'block', 'parry', 'resistance', 'regen', 'leech', 'recoup', 'charm', 'flask']],
];

const ATTR = ['Strength', 'Dexterity', 'Intelligence'];
let STUDY = null;
export async function study() {
  STUDY ||= await fetch('data/tree_study.json', { cache: 'no-store' }).then((r) => r.json()).then((j) => {
    j.tagIx = new Map(j.tags.map((t, i) => [t.id, i]));
    j.weaponIx = new Set(j.tags.map((t, i) => (t.group === 'Weapon Types' ? i : -1)).filter((i) => i >= 0));
    j.damageIx = new Set(DAMAGE.map((d) => j.tagIx.get(d)));
    return j;
  });
  return STUDY;
}

// the tags of the skills in the Skills list, and which attribute their gems need most.
// A minion's gem carries the minion's own tags (Fire, Projectile, Spell): the player's passives for those do nothing for
// it, so a minion gem gives only "Minion" (and Companion, Command, Offering). When the minions are the build (3 or more
// of them, and more than the attacks and spells you use yourself), the other skills are taken as helpers (curses,
// offerings, corpse makers) and give only Curse and the like. When they are not (a Wolf Pack or a companion beside a
// crossbow, tested 2026-12-05: a Witchhunter got a minion tree), the minion gems only help: their words go into "all"
// (so the Build check does not call their passives useless), not into what the tree is planned for.
// The weapon the attack skills need most (Crossbow, Spear, Mace ...) is a word too: a Twister Gemling got mace slams.
// A tag is picked when at least two skills have it, or when there are only one or two skills.
const MINION_KEEP = new Set(['minion', 'companion', 'command', 'offering']);
const HELPER_KEEP = new Set(['curse', 'offering', 'command', 'herald', 'aura', 'mark']);
export function fromSkills(S, st) {
  const need = [0, 0, 0], per = [];
  const G = S.skills && S.skills.G;
  // each skill once (a guide can list a skill twice: a Warbringer's two Raise Shields outvoted its three mace slams, 2026-12-05)
  const gems = [...new Set((S.skills ? S.skills.state().skills : []).filter((r) => !r.off).map((r) => G && G.byId && G.byId.get(r.gem)).filter(Boolean))];
  const isMinion = (g) => (g.tags || []).includes('Minion');
  const own = (g) => g.kind === 'skill' && !isMinion(g) && (g.tags || []).some((t) => t === 'Attack' || t === 'Spell') && !(g.tags || []).some((t) => ['Meta', 'Buff', 'Persistent', 'Herald'].includes(t));
  const nMin = gems.filter(isMinion).length, nOwn = gems.filter(own).length;
  const minionBuild = nMin >= 3 && nMin > nOwn;
  const helpers = new Set();
  // the weapon: the one most of your own attacks need
  const wc = new Map();
  for (const g of gems) {
    if (!own(g) || !(g.tags || []).includes('Attack')) continue;
    const w = String(g.weapon || '').replace(/^Any /, '').toLowerCase().replace(/ /g, '_');
    if (st.tagIx.has(w) && GROUPS.some(([n, xs]) => n === 'Weapon' && xs.includes(w))) wc.set(w, (wc.get(w) || 0) + 1);
  }
  // (a shield skill beside a weapon's attacks: the weapon is the one the tree is planned for; every weapon the attacks
  // use is in "all", so the Build check does not call its passives useless)
  // (and only when half of your own skills use it: one side skill's spear gave a two-wand Spark build ten spear passives, 26 Dec 2026)
  const weapon = [...wc].sort((a, b) => b[1] - a[1] || (a[0] === 'shield') - (b[0] === 'shield')).filter(([, n]) => n * 2 >= nOwn)[0];
  for (const g of gems) {
    (g.attr || []).forEach((v, k) => { need[k] += v || 0; });
    const ids = new Set();
    for (const t of g.tags || []) {
      const id = GEM_TAG[t.toLowerCase()] || t.toLowerCase().replace(/ /g, '_');
      if (!st.tagIx.has(id) || !GROUPS.some(([, xs]) => xs.includes(id))) continue;
      if (isMinion(g) ? !MINION_KEEP.has(id) : minionBuild && !HELPER_KEEP.has(id)) continue;
      if (isMinion(g) && !minionBuild && nOwn) { helpers.add(id); continue; }
      ids.add(id);
    }
    per.push(ids);
  }
  const count = new Map();
  for (const ids of per) for (const id of ids) count.set(id, (count.get(id) || 0) + 1);
  const tags = new Set([...count].filter(([, n]) => n >= 2 || gems.length <= 2).map(([id]) => id));
  if (weapon) tags.add(weapon[0]);
  const all = new Set([...count.keys(), ...helpers, ...wc.keys()]);
  if (all.has('spell')) all.add('cast');
  if (tags.has('spell')) tags.add('cast');
  if (gems.some((g) => (g.tags || []).includes('Meta'))) all.add('meta_skill');
  return { tags, all, need, weapon: weapon ? weapon[0] : null, minionBuild };
}

const AILMENT = { blind: 'blind', blinded: 'blind', ignite: 'ignite', ignites: 'ignite', poison: 'poison', poisons: 'poison', bleeding: 'bleed', bleed: 'bleed',
  shock: 'shock', shocks: 'shock', freeze: 'freeze', freezes: 'freeze', chill: 'chill', chills: 'chill', maim: 'maim', maims: 'maim', hinder: 'hinder',
  hinders: 'hinder', daze: 'daze', dazes: 'daze', intimidate: 'intimidate', electrocute: 'electrocute', electrocutes: 'electrocute', aggravate: 'aggravate',
  aggravates: 'aggravate', impale: 'impale', impales: 'impale', slow: 'slow', slows: 'slow' };
const OFF_WEAPON = /mace|sword|axe|dagger|flail|claw|spear/i;
const handOf = (c) => (/two[- ]hand|^bow|crossbow|quarterstaff|warstaff|^staff|talisman/i.test(c) ? 2 : /one[- ]hand|spear|wand|sceptre|dagger|flail|claw/i.test(c) ? 1 : 0);
// an item in the item database: by the guide's name or base, or, for an imported one (plain item text), by the two lines
// after "Rarity:" (a unique's name, a rare's base type)
export function itemOf(db, g) {
  if (!db) return null;
  const hit = db.get(g.name) || db.get(g.base);
  if (hit) return hit;
  const lines = String(g.raw || '').split(/\r?\n/).map((l) => l.trim()), r = lines.findIndex((l) => /^Rarity:/.test(l));
  return r < 0 ? null : db.get(lines[r + 1]) || db.get(lines[r + 2]) || null;
}
export function buildWords({ sk, m, nodes, gems = [], gear = [], db = null }) {
  const words = new Set(sk.all);
  const text = (n) => (m.view(n).stats || []).join(' / ');
  const pas = nodes.map(text);
  // gear: each mod line on its own, leaving out what is done to you ("Immune to Bleeding", "... on you")
  const gearLines = gear.flatMap((g) => [...(g.mods || []), ...itemLines(g.raw)]).filter((l) => !/\bon you\b|\bimmune\b|\byou take\b|\btaken\b/i.test(l));
  const src = [...gems.map((g) => `${g.name} ${g.desc || ''}`), ...gearLines].join(' \n ');
  const minions = words.has('minion');
  if (minions && pas.some((t) => /\ballies\b[^.]*\brage\b/i.test(t))) words.add('rage');
  for (const t of pas) {
    for (const x of t.matchAll(/chance to (?:inflict |cause )?(\w+)/gi)) { const id = AILMENT[x[1].toLowerCase()]; if (id) words.add(id); }
    if (/\bbreak (?:\d+% of )?armour\b|\barmour break\b/i.test(t) && !/\bbreak \d+% increased armour/i.test(t)) words.add('break');
    if (/\bgain (?:\d+ )?rage\b|\bregenerate \d+ rage\b|\brage (?:on|when)\b/i.test(t)) words.add('rage');
    if (/\b(?:gain|grants?(?: skill:)?|become) (?:an? )?(?:\w+ )?archon\b|\barchon of \w+ when\b/i.test(t)) words.add('archon');
    for (const c of ['power', 'frenzy', 'endurance']) if (new RegExp(`\\b(?:gain|grants?) (?:an? |\\d+ |)(?:additional )?${c} charges?|${c} charges? (?:on|when)\\b`, 'i').test(t)) words.add(`${c}_charge`);
  }
  for (const x of src.matchAll(/\b([a-z]+)\b/gi)) { const id = AILMENT[x[1].toLowerCase()]; if (id) words.add(id); }
  if (/break\w* (?:\w+ )?armour|armour break|broken armour/i.test(src)) words.add('break');
  if (/\brage\b/i.test(src)) words.add('rage');
  if (/\bcurses?\b|\bhex\b/i.test(src)) words.add('curse');
  if (/\bthorns\b/i.test(src)) words.add('thorns');                 // thorns damage from the gear or a skill (a Thorns Warbringer)
  // damage a support or the gear adds ("Adds 10 to 20 Fire Damage", "Gain 11% of Damage as Extra Chaos Damage", "converted to")
  for (const x of src.matchAll(/\b(?:adds?|gains?|grants?|deals?|converts?|converted)\b[^.\n]{0,60}?\b(physical|fire|cold|lightning|chaos)\b/gi)) words.add(x[1].toLowerCase());
  if (/\barchon\b/i.test(src)) words.add('archon');
  for (const c of ['power', 'frenzy', 'endurance']) if (new RegExp(`\\b${c} charges?\\b`, 'i').test(src)) words.add(`${c}_charge`);
  // charges turned into one another (Resonance): one kind makes them all
  if (pas.some((t) => /charges? instead of/i.test(t)) && ['power', 'frenzy', 'endurance'].some((c) => words.has(`${c}_charge`))) ['power', 'frenzy', 'endurance'].forEach((c) => words.add(`${c}_charge`));
  if (['fire', 'cold', 'lightning'].some((x) => words.has(x))) words.add('elemental');
  if (words.has('fire')) ['ignite', 'burning'].forEach((x) => words.add(x));
  if (words.has('cold')) ['chill', 'freeze'].forEach((x) => words.add(x));
  if (words.has('lightning')) words.add('shock');
  if (words.has('chill') || words.has('hinder')) words.add('slow');
  if (words.has('attack')) { words.add('accuracy'); if (sk.weapon || gear.length) words.add('physical'); }
  // the weapon's hands, from the gear (its class on the guide's list, the item database, or "Item Class:" in pasted text)
  const classOf = (g) => g.class || (itemOf(db, g) || {}).c || ((String(g.raw || '').match(/Item Class: ([^\r\n]+)/) || [])[1]) || '';
  const slotOf = (g) => String(g.slot || '');
  const mains = gear.filter((g) => /^(mainhand|weapon 1|weapon\b)/i.test(slotOf(g))).map(classOf).filter(Boolean);
  const offs = gear.filter((g) => /^(offhand|weapon 2)/i.test(slotOf(g))).map(classOf).filter(Boolean);
  const hands = mains.map(handOf).filter(Boolean);
  if (!hands.length) ['one_handed', 'two_handed', 'dual_wield'].forEach((x) => words.add(x));
  if (hands.includes(2)) words.add('two_handed');
  if (hands.includes(1)) words.add('one_handed');
  if (offs.some((c) => OFF_WEAPON.test(c))) { words.add('dual_wield'); words.add(offs.some((c) => handOf(c) === 2) ? 'two_handed' : 'one_handed'); }
  return words;
}
// the main-tree passives whose offence words are none of the build's (minion builds: a passive naming minions or allies works
// through them)
export function unusedPassives({ st, m, main, words }) {
  const text = (n) => (m.view(n).stats || []).join(' ');
  const out = [];
  for (const n of main) {
    const offT = (tagsOf(st, n.id, m) || []).filter((i) => OFFENCE_GROUPS.has(st.tags[i].group) && !ANY_SKILL.has(st.tags[i].id));
    if (!offT.length) continue;                     // defences, attributes, utility: fine for any build
    if (words.has('minion') && /\b(minions?|allies)\b/i.test(text(n))) continue;
    if (!offT.some((i) => words.has(st.tags[i].id))) out.push({ n, t: offT });
  }
  return out;
}

// a passive's tags as this class and ascendancy see it (2026-12-05: a Witch's "Power of the Dead" is minion damage where
// other classes get elemental damage; tools/build_tree_study.py keeps those under fc and fa)
export function tagsOf(st, id, m) {
  const s = st.nodes[String(id)];
  if (!s) return null;
  const cls = m && m.cls && s.fc && s.fc[m.cls.name], asc = m && m.asc && s.fa && s.fa[m.asc.id];
  return cls || asc || s.t || [];
}

// how much a passive is worth for what is wanted (and which wanted tags it has)
function worth(st, id, n, want, m) {
  const has = tagsOf(st, id, m);
  if (!has || !has.length || !(n.kind in KIND_W)) return [0, []];
  // a passive for another weapon, or only for another damage type, is not for this build
  const wpn = has.filter((i) => st.weaponIx.has(i));
  if (wpn.length && !wpn.some((i) => want.has(i))) return [0, []];
  const dmg = has.filter((i) => st.damageIx.has(i));
  if (dmg.length && !dmg.some((i) => want.has(i))) return [0, []];
  // for another kind of skill (Rage, a totem, a grenade ...), whatever defence it also gives (tested 2026-12-05)
  const off = has.filter((i) => OFFENCE_GROUPS.has(st.tags[i].group) && !ANY_SKILL.has(st.tags[i].id));
  if (off.length && !off.some((i) => want.has(i))) return [0, []];
  let v = 0;
  const hit = [];
  for (const i of has) if (want.has(i)) { v += want.get(i); hit.push(i); }
  return [v * KIND_W[n.kind], hit];
}

// the plan itself. opts: { want: Map(tagIx -> weight), points, ascPoints, fresh, attr }
export function plan(S, st, opts) {
  const m = opts.model || S.model;      // opts.model: another class's tree, planned from empty (Make me a tree's Class)
  const taken = new Map(opts.fresh ? [] : [...m.eff()].filter(([id]) => !m.nodes.get(id).asc));
  const ascTaken = new Set(opts.fresh ? [] : [...m.eff().keys()].filter((id) => m.nodes.get(id).asc));
  // what tested builds like this one take: each guide in the library counts by how many of the wanted words its skills
  // share (squared, so close builds count most), twice when it is the same ascendancy
  const ascId = m.asc ? m.asc.id : '';
  const offence = [...opts.want].filter(([i, w]) => w >= 1 && !(opts.defs && opts.defs.has(i)));
  const wantSum = offence.reduce((a, [, w]) => a + w, 0) || 1;
  const pop = new Map(), popA = new Map();
  let wTot = 0, aTot = 0, used = 0;
  // opts.near: only the guides closest to these words (the Build check: one shared word made 322 of 362 guides "like yours", and
  // its share of them named nearly every guide's own tree as drifting; 26 Dec 2026)
  const alike = (g) => { const same = offence.filter(([i]) => g.t.includes(i)).length; return same / (offence.length + g.t.length - same || 1) * (g.asc === ascId ? 1.5 : 1); };
  const near = opts.near ? new Set((st.guides || []).filter((g) => g.slug !== opts.exclude && alike(g) > 0).sort((a, b) => alike(b) - alike(a)).slice(0, opts.near)) : null;
  for (const g of st.guides || []) {
    if (g.slug === opts.exclude || (near && !near.has(g))) continue;
    const share = offence.reduce((a, [i, w]) => a + (g.t.includes(i) ? w : 0), 0) / wantSum;
    if (g.asc === ascId && ascId) { aTot++; for (const id of g.a) popA.set(id, (popA.get(id) || 0) + 1); }
    if (share <= 0) continue;
    const wg = share * share * (g.asc === ascId ? 2 : 1);
    wTot += wg; used++;
    for (const id of g.n) pop.set(id, (pop.get(id) || 0) + wg);
  }
  const K = opts.guideWeight ?? 16;     // tested 2026-12-05 on 12 guides, each left out of the library: 0 -> 14% of their notables, 8 -> 51%, 16 -> 61%, 40 -> 57%
  const val = new Map(), hits = new Map(), liked = new Map();
  for (const n of m.nodes.values()) {
    if (!m.visible(n) || !m.allocatable(n) || (n.unlockedBy && n.unlockedBy.length) || (opts.ban && opts.ban.has(n.id))) continue;
    const [v, h] = worth(st, String(n.id), n, opts.want, m);
    const share = n.asc ? (aTot ? (popA.get(n.id) || 0) / aTot : 0) : (wTot ? (pop.get(n.id) || 0) / wTot : 0);
    const kw = n.kind === 'keystone' ? 0 : n.kind === 'attribute' ? 1 : KIND_W[n.kind] ?? 0;
    const total = v + K * share * kw;
    if (share > 0) liked.set(n.id, share);
    if (total > 0) { val.set(n.id, total); hits.set(n.id, h); }
  }
  // a cluster's worth still to take: the pull of a big cluster seen from its edge
  const clusterLeft = new Map();
  for (const [id, v] of val) { const k = st.nodes[id] && st.nodes[id].k; if (k != null && !taken.has(id)) clusterLeft.set(k, (clusterLeft.get(k) || 0) + v); }

  const grow = (start, isAsc, budget, have, only = null) => {      // only: one road, to the best of these
    const added = [];
    while (budget > 0) {
      // breadth-first from everything taken; acc = worth picked up on the road so far
      const dist = new Map(), prev = new Map(), acc = new Map(), q = [];
      for (const id of start()) { dist.set(id, 0); acc.set(id, 0); q.push(id); }
      for (let h = 0; h < q.length; h++) {
        const id = q[h];
        if (dist.get(id) >= budget) continue;
        for (const nb of m.adj.get(id) || []) {
          if (dist.has(nb.id) || !!nb.asc !== isAsc || !m.allocatable(nb) || nb.choiceOption || m.isMastery(nb) || (nb.unlockedBy && nb.unlockedBy.length)) continue;
          if (!isAsc && nb.kind === 'keystone') continue;
          const c = m.cost(nb);       // (a free ascendancy notable costs no point: 24 Dec 2026, it was paid for out of the 8)
          dist.set(nb.id, dist.get(id) + c); prev.set(nb.id, id);
          acc.set(nb.id, acc.get(id) + (val.get(nb.id) || 0));
          if (c) q.push(nb.id); else q.splice(h + 1, 0, nb.id);
        }
      }
      let best = null;
      for (const [id, d] of dist) {
        if (!d || !val.has(id) || have.has(id) || only && !only(id)) continue;
        const k = st.nodes[id] && st.nodes[id].k;
        const pull = k != null ? 0.35 * Math.max(0, (clusterLeft.get(k) || 0) - acc.get(id)) : 0;
        const score = (acc.get(id) + pull) / d;
        if (!best || score > best.score || (score === best.score && acc.get(id) > best.acc)) best = { id, score, acc: acc.get(id), d };
      }
      if (!best) break;
      for (let c = best.id; c != null && !have.has(c) && prev.has(c); c = prev.get(c)) {
        have.add(c); added.push(c); budget -= m.cost(m.nodes.get(c));
        const k = st.nodes[c] && st.nodes[c].k;
        if (k != null && val.has(c)) clusterLeft.set(k, (clusterLeft.get(k) || 0) - val.get(c));
      }
      if (only) break;
    }
    return added;
  };
  const roots = m.roots(new Map([...taken].map(([id]) => [id, 0])));
  const mainHave = new Set(taken.keys());
  const mainStart = () => [...roots].filter((id) => !m.nodes.get(id).asc).concat([...mainHave]), mainAdded = [];
  // opts.must: words that get a notable of their own first, no further than an eighth of the points away
  const isOf = (id, i) => m.nodes.get(id).kind === 'notable' && hits.has(id) && hits.get(id).includes(i);
  for (const i of opts.must || []) if (![...mainHave].some((id) => isOf(id, i))) mainAdded.push(...grow(mainStart, false, Math.min(Math.ceil(opts.points / 8), opts.points - mainAdded.length), mainHave, (id) => isOf(id, i)));
  mainAdded.push(...grow(mainStart, false, opts.points - mainAdded.length, mainHave));
  let ascAdded = [];
  const sets = new Map();         // Weapon Masteries: one free for each weapon set, the best one for set I
  if (m.asc && m.ascRoot) {
    const ascHave = new Set(ascTaken);
    ascAdded = grow(() => [m.ascRoot, ...ascHave], true, opts.ascPoints, ascHave);
    const left = [...ascHave].flatMap((id) => (m.adj.get(id) || []).filter((n) => m.isMastery(n) && !ascHave.has(n.id))).sort((a, b) => (val.get(b.id) || 0) - (val.get(a.id) || 0));
    for (const set of [1, 2, 3]) if (left.length && ![...m.eff()].some(([id, k]) => ascHave.has(id) && k === set && m.isMastery(m.nodes.get(id)))) { const n = left.shift(); sets.set(n.id, set); ascAdded.push(n.id); }
    // a "choose one" notable gives nothing until one of the free passives behind it is taken (Path Seeker, Traditions of Combat): the one
    // builds like this take most (26 Dec 2026: its point was spent and nothing said so)
    for (const id of [...ascHave]) if (m.nodes.get(id).choice) {
      const of = (m.adj.get(id) || []).filter((n) => n.choiceOption);
      if (of.some((n) => ascHave.has(n.id))) continue;
      const best = of.sort((a, b) => (val.get(b.id) || 0) - (val.get(a.id) || 0))[0];
      if (best && val.get(best.id)) { ascHave.add(best.id); ascAdded.push(best.id); }
    }
  }
  // keystones worth a look: the ones whose text has what is wanted, nearest first
  const keys = [];
  for (const n of m.nodes.values()) {
    if (n.kind !== 'keystone' || n.asc || !m.visible(n)) continue;
    const hit = (tagsOf(st, n.id, m) || []).filter((i) => opts.want.has(i));
    if (hit.length || (liked.get(n.id) || 0) >= 0.25) keys.push({ n, hit, liked: liked.get(n.id) || 0 });
  }
  keys.sort((a, b) => b.liked - a.liked || b.hit.length - a.hit.length);
  return { taken, mainAdded, ascAdded, sets, ascTaken, keys, hits, liked, val, guidesUsed: used, ascGuides: aTot };
}

// ---- the pop-up -------------------------------------------------------------------------------------------------------
export function initGenerator({ S, persist, classChanged, toast, fitBuildPanel }) {
  const btn = document.querySelector('#genOpen'), p = document.querySelector('#genPanel');
  if (!btn || !p) return null;
  const G = { picked: new Set(), defs: new Set(['life']), fresh: true, last: null, cls: null, asc: null };
  const other = () => G.cls && (G.cls !== S.model.cls.name || (G.asc || null) !== (S.model.asc ? S.model.asc.id : null));
  let OM = null;
  // (always an empty tree of its own: planned on the tree on screen, a start it had from Split Personality gave a plan joined to
  // nothing once put on, and the points its ascendancy gives counted for a class without them; 26 Dec 2026)
  const model = () => {
    const cls = G.cls || S.model.cls.name, asc = G.cls ? G.asc || null : S.model.asc ? S.model.asc.id : null;
    if (!OM) OM = new TreeModel(S.tree);
    if (OM.cls.name !== cls || (OM.asc ? OM.asc.id : null) !== asc) OM.setClass(cls, asc);
    OM.levelCap = S.model.levelCap;
    return OM;
  };
  const close = () => p.classList.remove('show');
  // a plan is for one class and its points: after the tree's class or level changed it is made again, not put on
  const stale = () => { const m = model(); return !!G.last && (G.last.cls !== m.cls.name || G.last.asc !== (m.asc ? m.asc.id : null) || G.last.spent > G.last.most || G.last.cap !== S.model.levelCap || (!!G.last.tuned && G.last.tuned.on !== triedOn())); };
  const whose = () => [S.model.cls.name, S.model.asc ? S.model.asc.id : '', S.model.levelCap].join('|'), CHANGED = '<p>Your build changed while it was working. Plan it again.</p>';
  const drop = () => { G.last = null; G.job = null; S.planned = null; S.dirty = true; };
  // what the calculator tried it on: another build, gear or skill on the page, and the plan is made again
  const triedOn = () => { try { const q = S.calc.request(); return JSON.stringify([q.skills, q.gear, q.config]); } catch { return ''; } };
  btn.onclick = async () => {
    if (p.classList.contains('show')) { close(); return; }
    for (const id of ['#buildPanel', '#skillList', '#advPanel']) document.querySelector(id)?.classList.remove('show');
    // still at work: its window as it was
    if (G.job && G.job.whose === whose() && (!G.job.on || G.job.on === triedOn())) { p.classList.add('show'); fitBuildPanel(); return; }
    if (G.job) drop();
    const st = await study();
    const sk = fromSkills(S, st);
    // the words follow the skills; ones picked by hand stay for as long as the skills do
    const of = [...sk.tags].sort().join();
    if (!G.touched || G.of !== of) { G.touched = false; G.of = of; G.picked = new Set(sk.tags); }
    // the defence it starts with is what the character has most of (Life stood picked for one of 9,000 energy shield)
    if (!G.defTouched) { const o = S.calc && S.calc.C.out; G.defs = new Set([o && +o.EnergyShield > +o.Life ? 'energy_shield' : 'life']); }
    if (!G.cls || !G.clsTouched) { G.cls = S.model.cls.name; G.asc = S.model.asc ? S.model.asc.id : null; }
    if (stale()) drop();
    draw(st, sk);
    p.classList.add('show'); fitBuildPanel();
    if (S.calc && !S.quickPlan && S.skills && (S.skills.state().skills || []).some((x) => !x.off)) warm(S.calc.request(), () => !G.job && p.classList.contains('show')).catch(() => {});      // (the helpers get ready while the words are picked)
  };
  function draw(st, sk) {
    const m = model(), c = m.counts(), cur = c;
    const elsewhere = other();
    // on a levelling step of a guide the plan is for as many points as that step's tree has
    const w = S.model.counts(), n = w.g + w.set, stepPts = !elsewhere && S.plan && S.plan.b && S.treeOf === `${S.plan.b.slug}|${S.plan.i}` && S.plan.i < S.plan.b.stages.length - 1 && n > 4 && n < 0.9 * w.total ? n : 0;
    const chip = (id, on, kind) => st.tagIx.has(id) ? `<span class="gnChip${on ? ' on' : ''}${sk.all.has(id) ? ' sk' : ''}" data-${kind}="${id}" title="${sk.all.has(id) ? 'One of your skills has this' : ''}">${esc(st.tags[st.tagIx.get(id)].name)}</span>` : '';
    const groups = GROUPS.map(([name, ids]) => `<div class="gnGroup">${name}</div><div class="gnChips">${ids.map((id) => chip(id, name === 'Defences' ? G.defs.has(id) : G.picked.has(id), name === 'Defences' ? 'def' : 'tag')).join('')}</div>`).join('');
    const clsOpts = S.tree.classes.map((k) => `<option${k.name === m.cls.name ? ' selected' : ''}>${esc(k.name)}</option>`).join('');
    const ascOpts = `<option value="">None yet</option>` + m.cls.ascendancies.map((a) => `<option value="${esc(a.id)}"${m.asc && m.asc.id === a.id ? ' selected' : ''}>${esc(a.name)}</option>`).join('');
    p.innerHTML = `<button class="bpClose" title="Close">&#10005;</button><h3>Make me a tree</h3>
      <p class="apNote">Pick what the build is about. The tree is planned for it, then made better by trying the passives on your skills and gear.
      The words are the game's own tree-search words; a dot marks one your skills have, and the ones two or more of them share start picked
      (${sk.tags.size ? [...sk.tags].map((id) => esc(st.tags[st.tagIx.get(id)].name)).join(', ') : 'none yet: add skills, or pick below'}).</p>
      <div class="gnRow"><label>Class <select id="gnCls">${clsOpts}</select></label> <label>Ascendancy <select id="gnAscPick">${ascOpts}</select></label>
        ${elsewhere ? `<br><small>Not your tree's class (${esc(S.model.cls.name)}): putting the plan on the tree changes the class.</small>` : ''}</div>
      ${groups}
      <div class="gnRow">Points <input id="gnPts" type="number" min="1" max="${cur.total}" value="${stepPts || cur.total}"> of ${cur.total}${stepPts ? ' (as many as this step has)' : ''}
        ${m.asc ? `&nbsp; Ascendancy <input id="gnAsc" type="number" min="0" max="${c.ascCap}" value="${c.ascCap}">` : ''}
        <br><small>A whole tree is planned for these points (fewer for a tree to level with). Putting it on the tree replaces yours; Undo brings yours back.</small></div>
      <div class="btns"><button id="gnGo">Plan it</button>${G.last ? '<button id="gnApply" title="Put this plan on the tree (Undo brings yours back)">Put it on the tree</button>' : ''}</div>
      <div id="gnOut">${G.last ? G.last.html : ''}</div>`;
  }
  p.addEventListener('click', async (e) => {
    const st = await study(), sk = fromSkills(S, st);
    if (e.target.closest('.bpClose')) { close(); return; }
    const t = e.target.closest('[data-tag]'), d = e.target.closest('[data-def]');
    if (t) { G.touched = true; G.picked.has(t.dataset.tag) ? G.picked.delete(t.dataset.tag) : G.picked.add(t.dataset.tag); drop(); draw(st, sk); return; }
    if (d) { G.defTouched = true; d.dataset.def && (G.defs.has(d.dataset.def) ? G.defs.delete(d.dataset.def) : G.defs.add(d.dataset.def)); drop(); draw(st, sk); return; }
    // (another build picked with this window open: its words, not the last one's)
    if (e.target.id === 'gnGo' && !G.job && !G.touched && G.of !== [...sk.tags].sort().join()) { G.of = [...sk.tags].sort().join(); G.picked = new Set(sk.tags); if (!G.clsTouched) { G.cls = S.model.cls.name; G.asc = S.model.asc ? S.model.asc.id : null; } draw(st, sk); }
    if (e.target.id === 'gnGo' && !G.job) await run(st, sk).catch((err) => { console.error('Make me a tree', err); const o = document.querySelector('#gnOut'); if (o) o.innerHTML = '<p>That did not work. Try again.</p>'; }).finally(() => { if (!G.last) { const b = document.querySelector('#gnGo'); if (b) b.disabled = false; } });
    if (e.target.id === 'gnApply') putOn();
    if (e.target.id === 'gnStop' && G.job) { G.job.stop = true; e.target.disabled = true; }
  });
  p.addEventListener('change', async (e) => {
    if (e.target.id === 'gnCls' || e.target.id === 'gnAscPick') {
      if (e.target.id === 'gnCls') { G.cls = e.target.value; G.asc = null; } else G.asc = e.target.value || null;
      G.clsTouched = true; drop();
      const st = await study(); draw(st, fromSkills(S, st));
    }
  });
  async function run(st, sk) {
    const m = model(), fresh = true;
    const want = new Map();
    for (const id of G.picked) want.set(st.tagIx.get(id), id === sk.weapon ? 2 : 1);     // the weapon counts double
    for (const id of G.defs) want.set(st.tagIx.get(id), 3);      // (at 0.8 Energy Shield or Life made the same tree; 3 gives a defence three to nine notables of its own, 26 Dec 2026)
    // fire, cold and lightning builds also want "Elemental"
    if (['fire', 'cold', 'lightning'].some((x) => G.picked.has(x)) && !G.picked.has('elemental')) want.set(st.tagIx.get('elemental'), 0.8);
    if (!G.picked.size) { toast('Pick at least one thing the build is about'); return; }
    const job = G.job = { whose: whose() }; { const b = document.querySelector('#gnGo'); if (b) b.disabled = true; } document.querySelector('#gnApply')?.remove(); G.last = null;
    // never more than the level gives, whatever is typed (999 planned the whole tree, 23 Dec 2026)
    const upTo = (sel, most) => Math.max(0, Math.min(most, Math.floor(+(document.querySelector(sel)?.value) || 0)));
    const defs = new Set([...G.defs].map((id) => st.tagIx.get(id)));
    const cap = m.counts().total, points = upTo('#gnPts', cap), ascPoints = m.asc ? upTo('#gnAsc', m.counts().ascCap) : 0;
    // the ascendancy passives you have stay, once all their points are spent: which of them suit a build no calculator knows well enough
    const mineAsc = !other() && ascPoints && ascPoints === m.counts().ascCap && S.model.counts().ascLeft <= 0 ? [...S.model.alloc.keys()].filter((id) => m.nodes.get(id).asc) : null;
    const planned = (o) => { const x = plan(S, st, o); return mineAsc ? { ...x, ascAdded: mineAsc, ascKept: true } : x; };
    let r = planned({ want, points, ascPoints, fresh, model: m, defs });
    // a word picked by hand that no notable of the plan has: the way to the best notable for it goes first (26 Dec 2026: Armour, Leech or
    // Freeze picked for a Witch gave the very same tree as without, as what the guides take weighs far more than one word)
    const lacks = (x) => [...[...G.picked].filter((id) => !sk.tags.has(id)), ...G.defs].map((id) => st.tagIx.get(id)).filter((i) => !x.mainAdded.some((k) => m.nodes.get(k).kind === 'notable' && (tagsOf(st, k, m) || []).includes(i)));
    const must = lacks(r);
    if (must.length) r = planned({ want, points, ascPoints, fresh, model: m, defs, must });
    // the points the plan's own ascendancy gives (Oracle) are spent too
    const most = Math.max(cap, laid(r, m).counts().total), whole = points === cap ? most : points, ban = new Set();
    if (whole !== points) r = planned({ want, points: whole, ascPoints, fresh, model: m, defs, must });
    // nothing taken for its own sake that does nothing for these skills (passive_works.js, the Build check's own rule): two more looks
    for (let k = 0; k < 2 && S.deadPassives; k++) {
      const dead = (await S.deadPassives(laid(r, m)).catch(() => [])).filter((id) => !ban.has(id) && r.mainAdded.includes(id) && (r.hits.has(id) || r.liked.has(id)));
      if (!dead.length) break;
      dead.forEach((id) => ban.add(id)); r = planned({ want, points: whole, ascPoints, fresh, model: m, defs, ban, must });
    }
    const words = [...new Set([...[...G.picked].filter((id) => !sk.tags.has(id)), ...G.defs].map((id) => st.tagIx.get(id)))];
    if (G.job !== job) return;
    G.tuned = await better(r, { m, st, sk, points: whole, ban, words, job });
    if (G.job !== job) return;                // (a word, the class or the build changed meanwhile: this answer is for what was there before)
    G.job = null;
    if (job.whose !== whose() || (G.tuned && G.tuned.on !== triedOn())) { G.tuned = null; draw(st, sk); document.querySelector('#gnOut').innerHTML = CHANGED; return; }
    if (G.tuned) { r = { ...r, mainAdded: G.tuned.all, sets: new Map([...r.sets, ...G.tuned.sets]) }; for (const id of G.tuned.all) if (!G.tuned.sets.has(id)) r.sets.delete(id); }
    const spent = G.tuned ? G.tuned.main.length : r.mainAdded.length;
    const name = (id) => m.view(m.nodes.get(id)).name;
    const notables = r.mainAdded.filter((id) => m.nodes.get(id).kind === 'notable');
    const smalls = r.mainAdded.filter((id) => m.nodes.get(id).kind === 'small' && r.hits.has(id)).length;
    const travel = r.mainAdded.length - notables.length - smalls;
    const pc = (x) => Math.round(x * 100) + '%';
    const why = (id) => [(r.hits.get(id) || []).map((i) => st.tags[i].name).join(', '), r.liked.get(id) >= 0.005 ? `in ${pc(r.liked.get(id))} of builds like this` : ''].filter(Boolean).join('; ');
    const u = G.tuned, big = (v) => (v >= 1e6 ? (v / 1e6).toFixed(2) + 'm' : v >= 1e4 ? (v / 1e3).toFixed(1) + 'k' : Math.round(v).toLocaleString('en'));
    const have0 = (() => { const w = S.model.counts(); return w.g + w.set; })();
    const pct = (a, b) => { const x = b > 0 ? (a / b - 1) * 100 : 0; return `${x < 0 ? '' : '+'}${x.toFixed(1)}%`; };
    const vs = (a, b) => (b > 0 ? ` <span class="${a >= b * 0.995 ? 'gnUp' : 'gnDown'}">(your tree now${Math.abs(have0 - spent) > 2 ? ` with ${have0} points` : ''}: ${big(b)})</span>` : '');
    let h = u && u.made && u.made.dps > 0 ? `<p class="gnSum">Damage <b>${big(u.made.dps)}</b>${vs(u.made.dps, u.old ? u.old.dps : 0)}<br>Effective health <b>${big(u.made.ehp)}</b>${vs(u.made.ehp, u.old ? u.old.ehp : 0)}</p>` : '';
    const gives = (id) => { const w = u && u.worth.get(id); if (!w) return ''; return [[w[0], 'damage'], [w[1], 'health']].filter(([x]) => Math.abs(x) >= 0.003).map(([x, t]) => `${x > 0 ? '+' : ''}${(x * 100).toFixed(1)}% ${t}`).join(', '); };
    if (u) notables.sort((a, b) => { const v = (id) => { const w = u.worth.get(id) || [0, 0]; return w[0] + w[1] / 2; }; return v(b) - v(a); });
    h += `<p><b>${r.mainAdded.length}</b> passives: ${notables.length} notables, ${smalls} small passives that fit, ${travel} on the roads between them.${u && u.far && u.far.moved ? ` ${u.far.moved} of them are for one weapon set and ${u.far.moved} others for the other, so they cost ${spent} points. With weapon set ${'I'.repeat(u.far.set)} in your hands that is ${pct(u.far.after.dps, u.far.before.dps)} damage and ${pct(u.far.after.ehp, u.far.before.ehp)} effective health.` : ''}</p>`;
    if (notables.length) h += `<ul class="gnList">${notables.map((id) => `<li><b>${esc(name(id))}</b> <small>${esc([gives(id), why(id)].filter(Boolean).join('; '))}</small></li>`).join('')}</ul>`;
    const none = lacks(r).map((i) => st.tags[i].name);
    if (none.length) h += `<p>No notable for <b>${none.map(esc).join(', ')}</b>: none is near enough for these points, or those there are do not fit the rest you picked.</p>`;
    if (r.ascKept) h += '<p><b>Ascendancy</b>: yours, as it is.</p>';
    else if (r.ascAdded.length) h += `<p><b>Ascendancy</b>: ${r.ascAdded.filter((id) => m.nodes.get(id).kind === 'notable').map((id) => `<b>${esc(name(id))}</b> <small>(${esc(why(id) || 'on the way')})</small>`).join(', ') || 'small passives only'}.</p>`;
    else if (m.asc && ascPoints) h += '<p><b>Ascendancy</b>: none of its notables has these words; pick them by hand.</p>';
    if (r.keys.length) h += `<p class="gnKeys">Keystones that fit, worth a look (not taken: each changes how the build works): ${r.keys.slice(0, 6).map((k) => `<b title="${esc(m.view(k.n).stats.join(' / '))}">${esc(k.n.name)}</b>${k.liked ? ` <small>(${pc(k.liked)} of builds like this)</small>` : ''}`).join(', ')}.</p>`;
    h += `<p class="src">Shaped by ${r.guidesUsed} guide builds that share your words${r.ascGuides ? ` (and ${r.ascGuides} of this ascendancy for its passives)` : ''}: a passive gets worth both from your words in its text and from how often those builds take it.</p>`;
    h += u ? `<p class="src">Every passive near it was tried on your skills and gear with Build Stats' enemy (${u.tried.toLocaleString('en')} tries), and the best tree found for these points was worked out whole. What a number cannot say, like more arrows, freeze or speed, counts by how often builds like this take it. What only holds now and then ("if you have been Hit Recently") counts in part.${u.jewels.length ? ` Your jewels: ${u.jewels.length} ${u.jewels.length === 1 ? 'goes' : 'go'} into its sockets.` : ''}</p>`
      : '<p class="src">Planned from the game\'s own passive data (its tree-search words) by shortest roads. Your skills are not in the Skills list, or the calculator gave no answer, so it was not tested on your build: compare it with a guide build.</p>';
    G.last = { r, tuned: G.tuned, spent, most, cap: S.model.levelCap, html: h, cls: m.cls.name, asc: m.asc ? m.asc.id : null };
    draw(st, sk);
    document.querySelector('#gnGo')?.scrollIntoView({ block: 'start' });      // (the result is below everything there is to pick)
    // show the plan on the tree as the planned overlay (like a guide's stage) before it is put on
    S.planned = new Map([...r.mainAdded, ...r.ascAdded].map((id) => [id, r.sets.get(id) || 0]));
    S.dirty = true;
  }
  // the attribute passives shared out by what the skill gems ask for
  function shared(picks, need, last) {
    const got = [0, 0, 0], sum = need.reduce((a, x) => a + x, 0);
    return picks.map((id) => { let k = ATTR.indexOf(last); if (sum) { k = 0; for (let i = 1; i < 3; i++) if (need[i] * (got[k] + 1) > need[k] * (got[i] + 1)) k = i; } k = Math.max(0, k); got[k]++; return [id, ATTR[k]]; });
  }
  // the plan made better with the calculator, on the skills, gear and enemy of Build Stats (tree_tuner.js; 31 Dec 2026)
  async function better(r, { m, st, sk, points, ban, words, job: mine }) {
    if (!S.calc || S.quickPlan || !S.skills || !(S.skills.state().skills || []).some((x) => !x.off)) return null;
    const t = laid(r, m), save = t.save(), picks = r.mainAdded.filter((id) => m.nodes.get(id).kind === 'attribute');
    const now = S.calc.request();
    const page = { ...now, cls: m.cls.name, asc: m.asc ? m.asc.id : '', ascName: m.asc ? m.asc.name : 'None', alloc: save.alloc, attr: shared(picks, sk.need, S.model.lastAttr), jewels: [], variants: r.ascKept ? now.variants : [] };
    // what similar builds make of a passive, 0 to 1, with a little for its words: how much that counts is the tuner's
    const KW = { notable: 1, jewel: 0.7, small: 0.33, attribute: 0.1 }, say = new Map();
    for (const [id, v] of r.val) { const n = m.nodes.get(id); if (!n.asc) say.set(id, (KW[n.kind] || 0) * Math.min(1, 1.5 * (r.liked.get(id) || 0)) + 0.1 * Math.min(1, v / 40)); }
    // each defence and each word picked by hand keeps the notables it has in the plan, two at least
    const keep = words.map((i) => { const list = [...m.nodes.values()].filter((n) => n.kind === 'notable' && !n.asc && (tagsOf(st, n.id, m) || []).includes(i)).map((n) => n.id), on = new Set(r.mainAdded); return [list, Math.min(2, list.filter((id) => on.has(id)).length)]; });
    const now1 = async (q, url = 'calc') => { try { const j = await (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...q, options: false }) })).json(); const o = j.ok ? j.out : {}; return { dps: +o.FullDPS || +o.TotalDPS || 0, ehp: +o.TotalEHP || 0 }; } catch { return { dps: 0, ehp: 0 }; } };
    const on0 = mine.on = triedOn(), out = document.querySelector('#gnOut'), NAMES = { worth: 'Trying every passive near it on your build', search: 'Looking for a better tree', end: 'Working out the best one' };
    if (out) { out.innerHTML = '<p class="gnWork"><b></b> <button id="gnStop" title="Take the best tree found so far">Stop here</button></p><p class="src">The calculator tries the passives on your skills and gear. Most builds take less than a minute; one with two weapon sets, or a slower PC, takes longer.</p>'; out.scrollIntoView({ block: 'nearest' }); }
    let step = 0; const tell = (what, part) => { const b = document.querySelector('#gnOut .gnWork b'); if (b) b.textContent = `${step ? 'The other weapon set: ' : ''}${step ? NAMES[what].toLowerCase() : NAMES[what]}${what === 'worth' ? `: ${Math.round(part * 100)}%` : ''}...`; };
    tell('worth', 0);
    try {
      // the jewels of the tree on screen come along, and so does what they are worth in it
      // (each on a calculator of its own, while the tuner's first questions wait behind them)
      const mineNow = other() ? [] : jewelsNow(), have = { free: [], at: new Map() }, L = ['calc', ...(await lanes()).filter((u) => u !== 'calc')];
      const oldP = S.model.alloc.size && !other() ? now1(now) : Promise.resolve(null);
      const without = S.model.alloc.size && !other() ? mineNow.map(([id], i) => now1({ ...now, jewels: (now.jewels || []).filter((y) => y.node !== id) }, L[i % L.length ? L.length - i % L.length : 0])) : [];
      const haveP = (async () => {
      const old = await oldP;
      if (old && old.dps > 0) for (const [k0, [id, j]] of mineNow.entries()) {
        const x = await without[k0];
        const part = (k) => Math.max(-0.1, Math.min(0.5, Math.log(old[k] / (x[k] || old[k])) || 0)), worth = [part('dps'), part('ehp')];
        if (S.model.nodes.get(id).anointOnly) continue;      // (it comes along whatever the tree is)
        if (moves(j)) have.free.push(worth); else have.at.set(id, worth);
      }
      have.free.sort((a, b) => b[0] + b[1] / 2 - a[0] - a[1] / 2);
      have.least = old && old.dps > 0 && old.ehp > 0 && screen.length >= 0.9 * points && r.ascKept ? old : null;
      return have;
      })();
      // the tree on screen is a start as good as the planned one, and the keystones it has are part of the build
      const hand = now.weaponSet > 1 ? now.weaponSet : 1, screen = other() ? [] : [...S.model.alloc].filter(([id, k]) => (!k || k === hand) && !m.nodes.get(id).asc && !m.nodes.get(id).anointOnly && !S.model.granted.has(id)).map(([id]) => id);
      const keys = new Set(screen.filter((id) => m.nodes.get(id).kind === 'keystone')); for (const id of keys) say.set(id, 1);
      // (looked at once a second: another build, class, level or other gear on the page ends it)
      let seen = performance.now();
      const stopped = () => {
        if (G.job === mine && performance.now() - seen > 1000) { seen = performance.now(); if (mine.whose !== whose() || on0 !== triedOn()) { G.job = null; const o = document.querySelector('#gnOut'), b = document.querySelector('#gnGo'); if (o) o.innerHTML = CHANGED; if (b) b.disabled = false; } }
        return mine.stop || G.job !== mine;
      };
      const u = await tune({ m, page, main: r.mainAdded, points, say, keep, ban, jewels: haveP, also: screen.length ? [screen] : [], keys, ownAttr: now.attr, progress: tell, stopped, seconds: S.tuneSeconds || 75 });
      const old = await oldP; await haveP;
      if (!u || G.job !== mine) return null;
      u.sets = new Map(); u.all = u.main;
      const asc = save.alloc.filter(([id]) => m.nodes.get(id).asc), at0 = (list) => [...list.map((id) => [id, 0]), ...asc];
      // a weapon in the other set too: up to 24 passives of its own for it, in the place of what the set in hand alone has use for
      const far = hand === 1 ? 2 : 1, slots = (now.gear || []).map((g) => String(g.slot)), three = slots.some((x) => /Set III/.test(x));
      if (!three && !stopped() && slots.some((x) => (far === 2 ? /Set II\)|swap/i : /Set I\)|^weapon \d$/i).test(x))) {
        step = 1;
        const v = await tune({ m, page: { ...page, weaponSet: far, alloc: at0(u.main), attr: u.attr }, main: u.main, points: u.main.length, say, ban, keys, swap: laid(r, m).counts().setCap, progress: tell, stopped, seconds: S.tuneSeconds || 45 }).catch(() => null);
        if (G.job !== mine) return null;
        if (v) {
          const A = new Set(u.main), B = new Set(v.main), at = new Map(v.attr);
          for (const id of A) if (!B.has(id)) u.sets.set(id, hand);
          for (const id of B) if (!A.has(id)) { u.sets.set(id, far); if (at.has(id)) u.attr.push([id, at.get(id)]); }
          u.all = [...u.main, ...v.main.filter((id) => !A.has(id))];
          u.far = { set: far, before: v.before, after: v.after, moved: v.main.filter((id) => !A.has(id)).length }; u.tried += v.tried;
        }
      }
      u.jewels = placed(mineNow, u.main, m);
      const on = new Map([...u.attr]), alloc = [...u.all.map((id) => [id, u.sets.get(id) || 0]), ...asc];
      u.made = await now1({ ...page, alloc, attr: [...on], jewels: S.jewels.forEngine(u.jewels) });
      u.old = old; u.on = on0; u.have = have.free.concat([...have.at.values()]);
      return u;
    }
    catch (e) { console.warn('Make me a tree:', e); return null; }
  }
  // the jewels in the tree on screen, the guide's own among them: [socket, what the socket keeps]
  // (a Sinister socket is no passive: the jewel or anoint that opens it does, so what is in it goes along)
  const jewelsNow = () => { const on = S.model.eff(); return [...new Map([...S.extras.guideRows(), ...S.model.jewels])].filter(([id]) => on.has(id) || S.model.nodes.get(id).anointOnly); };
  // one that works on what lies round it, or a unique, is for its own socket; any other goes in any
  const moves = (j) => !!j.raw && !j.unique && !/in radius|\bradius\b/i.test(j.raw);
  function placed(list, main, m) {
    const open = new Set(main.filter((id) => m.nodes.get(id).kind === 'jewel')), out = [], rest = [];
    for (const [id, j] of list) if (m.nodes.get(id).anointOnly) out.push([id, j]); else if (open.has(id)) { out.push([id, j]); open.delete(id); } else if (moves(j)) rest.push(j);
    for (const id of open) if (rest.length) out.push([id, rest.shift()]);
    return out;
  }
  function laid(x, m) { const t = new TreeModel(S.tree); t.load({ cls: m.cls.name, asc: m.asc ? m.asc.id : null, alloc: [...x.mainAdded, ...x.ascAdded].map((id) => [id, x.sets.get(id) || 0]), attr: [] }); t.levelCap = m.levelCap; return t; }
  function putOn() {
    const m = S.model, r = G.last && G.last.r, elsewhere = other(), fresh = true;
    if (!r) return;
    if (!G.clsTouched) { G.cls = m.cls.name; G.asc = m.asc ? m.asc.id : null; }
    if (stale()) { drop(); draw(STUDY, fromSkills(S, STUDY)); return toast('Your tree has changed since this was planned: plan it again'); }
    if (m.alloc.size && !confirm(`This replaces your tree with the planned ${G.cls || m.cls.name} tree. Undo brings yours back. Go on?`)) return;
    const st = STUDY, sk = fromSkills(S, st);
    const base = elsewhere ? { ...m.save(), cls: G.cls, asc: G.asc || null } : m.save();
    const alloc = new Map(fresh ? [] : base.alloc);
    if (fresh) for (const id of r.ascTaken) alloc.delete(id);
    for (const id of [...r.mainAdded, ...r.ascAdded]) alloc.set(id, r.sets.get(id) || 0);
    const attr = new Map(fresh ? [] : base.attr);
    // the attribute passives are shared out by what the skill gems ask for, then by what is really short (evenOut)
    const picks = r.mainAdded.filter((id) => m.nodes.get(id).kind === 'attribute' && !attr.has(id));
    const tuned = G.last.tuned;
    for (const [id, a] of tuned ? tuned.attr : shared(picks, sk.need, m.lastAttr)) if (alloc.has(id)) attr.set(id, a);
    m.load({ ...base, alloc: [...alloc], attr: [...attr], ...(fresh ? { granted: [], zones: [], jewels: tuned ? tuned.jewels : [], starts: [] } : {}) });
    G.clsTouched = false; if (fresh) S.treeOf = null;
    S.planned = null; persist(); S.dirty = true; classChanged(false, true);
    // a "pick one" passive counts for nothing until its option is picked
    const pick = [...r.mainAdded, ...r.ascAdded].map((id) => m.nodes.get(id)).filter((n) => n.variants && !m.choices.has(n.id)).map((n) => n.name);
    const behind = r.ascAdded.map((id) => m.nodes.get(id)).filter((n) => n.choice && !(m.adj.get(n.id) || []).some((x) => x.choiceOption && m.alloc.has(x.id))).map((n) => n.name);
    toast(`Put ${r.mainAdded.length + r.ascAdded.length} passives on the tree${pick.length ? `. Click ${pick.join(' and ')} to pick what it gives` : ''}${behind.length ? `. Take one of the passives behind ${behind.join(' and ')}: it gives nothing by itself` : ''}`);
    G.last = null; close(); evenOut(picks);
  }
  // the calculator says what the gems and gear need and what there is: each pick (+5) goes where most is missing, the rest to what the
  // gems ask for most (all of them went to one attribute: a Gemling was left with 24 of 98 Intelligence, 26 Dec 2026)
  async function evenOut(picks) {
    const m = S.model, now = () => picks.map((id) => m.attr.get(id)).join(); if (!picks.length || !S.calc) return;
    for (let k = 0; k < 2; k++) {
      const was = now(); let o = null;
      try { const j = await (await fetch('calc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...S.calc.request(), options: false }) })).json(); if (j.ok) o = j.out; } catch { /* no calculator here: the first share stays */ }
      if (!o || now() !== was || picks.some((id) => !m.alloc.has(id))) return;
      const short = ['Str', 'Dex', 'Int'].map((a, i) => (o['Req' + a] || 0) - ((o[a] || 0) - 5 * picks.filter((id) => m.attr.get(id) === ATTR[i]).length)), top = short.indexOf(Math.max(...short));
      for (const id of picks) { const i = short.indexOf(Math.max(...short)), to = short[i] > 0 ? i : top; m.attr.set(id, ATTR[to]); short[to] -= 5; }
      if (now() === was) return;
      if (S.extras) S.extras.restate();      // (part of putting it on: Undo took back the attributes only, and the plan stayed; 27 Dec 2026)
      persist(); S.dirty = true; classChanged(false, true);
    }
  }
  return { plan: (opts) => study().then((st) => plan(S, st, opts)), study, G };
}

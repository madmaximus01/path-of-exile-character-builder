// The passive tree's rules: what is visible for a class, what can be allocated,
// the shortest path to a node, point counts, and what can be refunded.
// Modes: 0 = always active, 1 = Weapon Set I only, 2 = Weapon Set II only, 3 = Weapon Set III only (1.0: the Master at
// Arms' Manifold Master, "Gain an additional Weapon Set").

export const ATTRS = ['Strength', 'Dexterity', 'Intelligence'];

export class TreeModel {
  constructor(tree) {
    this.tree = tree;
    this.nodes = new Map(tree.nodes.map((n) => [n.id, n]));
    this.radii = tree.orbits.radii;
    this.edges = [];
    const seen = new Set();
    for (const n of tree.nodes) {
      for (const [to, orbit, hidden] of n.out) {
        const m = this.nodes.get(to);
        if (!m) continue;
        const key = n.id < to ? `${n.id}-${to}` : `${to}-${n.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (!!n.asc !== !!m.asc) continue;                 // the ascendancy is its own little tree
        this.edges.push({ a: n, b: m, orbit, hidden: !!hidden });      // hidden: a link the Atlas file stores with no curve; it joins but is not drawn
      }
    }
    // passives whose text lets others near your keystones be taken with no path (the Oracle's Entwined Realities: "Non-
    // Keystone Passive Skills in Medium Radius of allocated Keystone Passive Skills can be allocated without being
    // connected to your tree"); found by their text, the radius from the game's own sizes (tree.jewelRadii). Added
    // 2026-12-05: 13 Oracle guide stages took passives this way and the page called them loose
    const radius = new Map((tree.jewelRadii || []).map((r) => [r.id.toLowerCase(), r.radius]));
    this.zoneGivers = tree.nodes.flatMap((n) => {
      const m = (n.stats || []).join(' ').match(/Non-Keystone Passive Skills in (\w+(?:[- ]\w+)?) Radius of allocated Keystone Passive Skills can be allocated without being connected/i);
      const r = m && radius.get(m[1].replace(/[- ]/g, '').toLowerCase());
      return r ? [{ id: n.id, r }] : [];
    });
    this.optionOf = new Map(tree.nodes.flatMap((n) => (n.variants || []).map((v) => [v.id, n.id])));     // an option's id -> its "pick one" passive
    this.cls = null; this.asc = null;
    this.alloc = new Map();          // committed: node id -> mode
    this.attr = new Map();           // attribute node id -> 'Strength' | 'Dexterity' | 'Intelligence'
    this.choices = new Map();        // 1.0 "pick one effect" passive id -> the picked option's id (tree.json "variants")
    this.pendingAdd = new Map();     // waiting for Apply
    this.pendingRemove = new Set();
    this.granted = new Set();       // notables given by an anoint or a jewel: no path, no point
    this.zones = [];                // jewels that let passives be taken with no path: {kind, node, r0, r1}
    this.starts = [];               // other classes' starts a jewel opens (Split Personality): class names
    this.startsBy = [];             // the sockets it sits in, if known: with none of them taken those starts are shut (27 Dec 2026)
    this.jewels = new Map();        // what sits in a socket: node id -> { base, mods: [mod ids] } or { unique: name } (jewels.js)
    this.lastAttr = 'Intelligence';
    this.setClass(tree.classes[0].name, null);
  }

  // ---- class / ascendancy ---------------------------------------------------
  setClass(name, ascId) {
    this.cls = this.tree.classes.find((c) => c.name === name) || this.tree.classes[0];
    this.asc = this.cls.ascendancies.find((a) => a.id === ascId) || null;
    this.alloc.clear(); this.attr.clear(); this.pendingAdd.clear(); this.pendingRemove.clear(); this.granted.clear(); this.zones = []; this.starts = []; this.startsBy = [];
    this.was = null;
    if (this.jewels) this.jewels.clear();
    if (this.choices) this.choices.clear();
    const top = Math.max(this.cls.str, this.cls.dex, this.cls.int);
    this.lastAttr = top === this.cls.str ? 'Strength' : top === this.cls.dex ? 'Dexterity' : 'Intelligence';
    this._rebuild();
  }
  setAscendancy(ascId) {
    this.asc = this.cls.ascendancies.find((a) => a.id === ascId) || null;
    for (const m of [this.alloc, this.pendingAdd]) for (const id of [...m.keys()]) if (this.nodes.get(id).asc || this.nodes.get(id).onlyFor) m.delete(id);
    for (const id of [...this.pendingRemove]) if (!this.alloc.has(id)) this.pendingRemove.delete(id);
    if (this.was) this.was.lost.clear();      // (what a "pick one" took off was the old ascendancy's: Cancel put it on the new one's tree, 26 Dec 2026)
    // (an anointed notable only the old ascendancy has: it stayed in the list and came back, unseen, at the next start)
    for (const id of [...this.granted]) if (!this.alloc.has(id)) this.granted.delete(id);
    for (const m of [this.attr, this.jewels, this.choices]) if (m) for (const id of [...m.keys()]) if (!this.alloc.has(id) && !this.pendingAdd.has(id)) m.delete(id);
    this._rebuild();
  }
  get ascKey() { return this.asc ? (this.asc.base || this.asc.id) : null; }

  visible(n) {
    if (n.asc) return n.asc === this.ascKey;
    if (n.onlyFor) return !!this.asc && n.onlyFor === this.asc.id;
    if (n.anointOnly && n.kind === 'jewel') return this.granted.has(n.id);      // sockets that only a special jewel or anoint opens
    return true;
  }
  // Lessons in War: "Select a Warband to reveal new Passive Skills". Four passives lie on each of its four spots: a blank that is
  // never taken, and one for each Warband. The blank stands there until a Warband is picked, then only that one's (27 Dec 2026: all
  // four were drawn and clicked at once, and a blank could be taken, a point for nothing). One a guide has stays till it is refunded
  blank(n) { return /^AscendancyDuelist1BlankNotable\d/.test(n.sid || ''); }
  shown(n, eff = this.eff()) {
    const spot = (f) => (this.adj.get(n.id) || []).flatMap((p) => this.adj.get(p.id) || []).some((x) => x !== n && x.i === n.i && f(x));
    if (this.blank(n)) return eff.has(n.id) || !spot((x) => x.unlockedBy && this.shown(x, eff));
    return !(n.unlockedBy || []).some((id) => this.optionOf.has(id)) || eff.has(n.id) || (!this.lockedBy(n, eff).length && !spot((x) => this.blank(x) && eff.has(x.id)));
  }
  // name, stats and icon as this class / ascendancy sees the node
  view(n) {
    const o = (n.forClass && n.forClass[this.cls.name]) || (this.asc && n.forAsc && n.forAsc[this.asc.id]);
    if (n.kind === 'attribute') {
      const a = this.attr.get(n.id);
      if (a) { const t = this.tree.attributes[a]; return { name: t.name, stats: t.stats, icon: t.icon, attr: a }; }
    }
    // a "pick one effect" passive: the picked option's name and text; with none picked, what it could be
    if (n.variants && n.variants.length) {
      const v = n.variants.find((x) => x.id === this.choices.get(n.id));
      if (v) return { name: `${n.name}: ${v.name}`, stats: v.stats, icon: n.icon, choice: v.id };
      return { name: n.name, stats: [...(n.stats || []), `Pick one: ${n.variants.map((x) => x.name).join(', ')} (none picked, so none counts)`], icon: n.icon };
    }
    // Path Seeker has no words of its own: the pick is one of the passives behind it (its box was empty, 24 Dec 2026)
    if (n.choice && !n.stats.length) return { name: n.name, stats: [`Pick one: ${n.out.map(([id]) => this.nodes.get(id).name).join(', ')}`], icon: n.icon };
    return o ? { name: o.name, stats: o.stats, icon: o.icon } : { name: n.name, stats: n.stats, icon: n.icon };
  }
  _rebuild() {
    this.adj = new Map();
    this.visEdges = [];
    for (const e of this.edges) {
      if (!this.visible(e.a) || !this.visible(e.b)) continue;
      this.visEdges.push(e);
      for (const [x, y] of [[e.a, e.b], [e.b, e.a]]) {
        if (!this.adj.has(x.id)) this.adj.set(x.id, []);
        this.adj.get(x.id).push(y);
      }
    }
    this.root = this.cls.root;
    this.ascRoot = this.asc ? this.asc.start : null;
  }

  // ---- state helpers ----------------------------------------------------------
  // the tree as it would be after Apply
  eff() {
    const m = new Map(this.alloc);
    for (const id of this.pendingRemove) m.delete(id);
    for (const [id, mode] of this.pendingAdd) m.set(id, mode);
    return m;
  }
  // extra class starts opened by "Can Allocate Passive Skills from the X's starting point"
  roots(eff) {
    const r = new Set([this.root, ...(this.tree.extraRoots || [])]);      // the Atlas tree has a start for each of its parts
    // (the socket may be joined from that very start: guides take the road to it away again once it is in)
    if (!this.startsBy.length || this.startsBy.some((id) => eff.has(id) || (this.nodes.get(id) || {}).anointOnly)) for (const name of this.starts || []) { const c = this.tree.classes.find((k) => k.name === name); if (c) r.add(c.root); }
    for (const id of eff.keys()) {
      const n = this.nodes.get(id);
      for (const s of this.view(n).stats) {
        const m = /from the (\w+)'s starting point/.exec(s);
        if (m) { const c = this.tree.classes.find((k) => k.name === m[1]); if (c) r.add(c.root); }
      }
    }
    if (this.ascRoot) r.add(this.ascRoot);
    return r;
  }
  allocatable(n) {
    return this.visible(n) && n.kind !== 'mastery' && n.kind !== 'start' && n.kind !== 'ascstart' && !n.anointOnly && !this.blank(n);
  }
  // inside a From Nothing / Controlled Metamorphosis area: can be taken without a path to it. A passive counts when its
  // centre is in the area, and a jewel socket never does (the calculator's rule; the same passives as there round every
  // keystone and socket). Until 23 Dec 2026 the areas here were too large: the sizes lacked the game's own multiplier, and
  // guides of 0.5, when it was 1.20 and not 0.84, seemed to take a passive whose icon only touched the edge.
  // the areas in force: the jewels' (this.zones) and, with a passive like Entwined Realities taken, one round each
  // keystone taken (non-keystones only)
  zonesFor(eff = this.eff()) {
    // (Controlled Metamorphosis works from its socket: with the socket refunded its ring went on holding passives up, and the socket's
    // own box was the only way to turn it off; 26 Dec 2026)
    const out = this.zones.filter((z) => { const at = this.socketOf(z); return at === undefined || eff.has(at) || (this.nodes.get(at) || {}).anointOnly; });
    for (const g of this.zoneGivers) {
      if (!eff.has(g.id)) continue;
      for (const id of eff.keys()) { const k = this.nodes.get(id); if (k && k.kind === 'keystone' && !k.asc) out.push({ kind: 'keystoneArea', node: id, r0: 0, r1: g.r }); }
    }
    return out;
  }
  // the socket an area's jewel sits in, if known: a ring is round it, a From Nothing brought in with a tree says it (by). 27 Dec 2026: its
  // socket could be refunded and the passives it held up stayed
  socketOf(z) { return z.kind === 'ring' ? z.node : z.by; }
  inZone(n, zones = this.zonesFor()) {
    if (n.asc || n.kind === 'jewel' || n.kind === 'keystone' && zones.some((z) => z.node === n.id)) return false;
    for (const z of zones) {
      if (z.kind === 'keystoneArea' && n.kind === 'keystone') continue;
      const c = this.nodes.get(z.node); if (!c) continue;
      const d = Math.hypot(n.x - c.x, n.y - c.y);
      if (d >= z.r0 && d <= z.r1 && n.id !== z.node) return true;
    }
    return false;
  }
  // From Nothing: passives within Small radius of a keystone. Toggles it.
  toggleFromNothing(keystoneId) {
    const i = this.zones.findIndex((z) => z.kind === 'fromNothing' && z.node === keystoneId);
    if (i >= 0) this.zones.splice(i, 1); else { this.zones = this.zones.filter((z) => z.kind !== 'fromNothing'); this.zones.push(this.sized({ kind: 'fromNothing', node: keystoneId })); }
  }
  // an area at the size the game has now, whatever a saved tree or build was saved with
  sized(z) {
    const R = this.tree.jewelRadii || [], r = z.kind === 'ring' ? R[z.size] : z.kind === 'fromNothing' ? R.find((x) => x.id === 'Small') : null;
    return !r ? { ...z } : z.kind === 'ring' ? { ...z, r0: r.ringInner, r1: r.ringOuter } : { ...z, r0: 0, r1: r.radius };
  }
  // Controlled Metamorphosis in a socket: passives in one ring round it. size = index into jewelRadii, -1 = none
  setRing(socketId, size) {
    this.zones = this.zones.filter((z) => !(z.kind === 'ring' && z.node === socketId));
    const r = this.tree.jewelRadii[size];
    if (r) { this.zones = this.zones.filter((z) => z.kind !== 'ring'); this.zones.push(this.sized({ kind: 'ring', node: socketId, size })); }
  }
  // passives that only open once other passives are taken: the Oracle's 197 hidden passives open with The Unseen Path,
  // and three notables (Sacred Unity, The Hollowkeeper, Path of the Renegade) need every notable the game lists for them
  // what still locks a passive: another passive, or an option of a "pick one" passive (The Storm Lord needs Lessons in War with
  // Brinerot picked. 23 Dec 2026: an option was looked for among the passives, so those 12 could never be taken)
  lockedBy(n, eff = this.eff()) { return (n.unlockedBy || []).filter((id) => !(eff.has(id) || (this.optionOf.has(id) && eff.has(this.optionOf.get(id)) && this.choices.get(this.optionOf.get(id)) === id))); }
  // the name of what locks it: "Brinerot (Lessons in War)"
  lockName(id) {
    const n = this.nodes.get(id), o = this.nodes.get(this.optionOf.get(id));
    return n ? this.view(n).name : o ? `${o.variants.find((v) => v.id === id).name} (${o.name})` : 'a passive this tree does not have';
  }
  // picks an option of a "pick one" passive; what only the option before it opened comes off. Returns the names that came off
  // the picks as they were before changes that wait for Apply, for Cancel (it left a changed +5 or "pick one", 26 Dec 2026)
  keepPicks() { if (!this.was && (this.pendingAdd.size || this.pendingRemove.size)) this.was = { attr: new Map(this.attr), choices: new Map(this.choices), lost: new Map() }; }
  setChoice(id, option) {
    this.keepPicks();
    this.choices.set(id, option);
    const off = [];
    for (let more = true; more;) {
      more = false;
      const e = this.eff();
      for (const k of e.keys()) if (this.nodes.get(k).unlockedBy && this.lockedBy(this.nodes.get(k), e).length) {
        if (this.was && this.alloc.has(k)) this.was.lost.set(k, this.alloc.get(k));
        off.push(this.view(this.nodes.get(k)).name); this.alloc.delete(k); this.pendingAdd.delete(k); this.pendingRemove.delete(k); more = true; break;
      }
    }
    return off;
  }
  cost(n) { return n.free || n.choiceOption || this.granted.has(n.id) ? 0 : 1; }      // the option under a "choose one" notable is free
  setLocked(n) { return n.kind === 'keystone' || n.kind === 'jewel'; }   // cannot belong to one weapon set

  counts(eff = this.eff()) {
    let g = 0, s1 = 0, s2 = 0, s3 = 0, asc = 0, bonus = 0, setBonus = 0, third = false;
    for (const [id, mode] of eff) {
      const n = this.nodes.get(id);
      const c = this.cost(n);
      if (n.asc) asc += c; else if (mode === 1) s1 += c; else if (mode === 2) s2 += c; else if (mode === 3) s3 += c; else g += c;
      for (const s of this.view(n).stats) {
        let m = /^Grants (\d+) Passive Skill Points?$/.exec(s); if (m) bonus += +m[1];
        m = /^(\d+) Passive Skill Points become Weapon Set Skill Points$/.exec(s); if (m) setBonus += +m[1];
        if (s === 'Gain an additional Weapon Set') third = true;
      }
    }
    const P = this.tree.points;
    // levelCap: the passive points a character of the chosen level has (extras.js sets it; 123 at level 100)
    const total = (this.levelCap ?? P.passive) + bonus, setCap = P.weaponSet + setBonus;
    const set = Math.max(s1, s2, s3);
    return { g, s1, s2, s3, set, third, asc, total, setCap, ascCap: P.ascendancy,
      left: total - g - set, left1: setCap - s1, left2: setCap - s2, left3: (third ? setCap : 0) - s3, ascLeft: P.ascendancy - asc };
  }

  // ---- shortest path from what is allocated to `target` ------------------------
  // Returns { nodes: [..], convert: [..] } (nodes to add in `mode`, set nodes to turn into always-active) or null.
  // extra: a function giving a passive's extra cost (redraw.js: one that does nothing in the build counts as more than one
  // point), so the cheapest path is found, not the shortest
  // A Weapon Mastery is one weapon set's (Manifold Master: "Select 1 free Weapon Mastery for each Weapon Set"): p.own puts it in
  // the set being edited, also when it is taken already (24 Dec 2026: each went in as always on, all seven at once, and all counted)
  isMastery(n) { return !!n.asc && /^Weapon Mastery: /.test(n.name); }
  modeIn(p, id) { return p.own && p.own.id === id ? p.own.set : this.nodes.get(id).asc ? 0 : p.mode; }
  path(targetId, mode, eff = this.eff(), extra = null) {
    const t = this.nodes.get(targetId), own = t && this.isMastery(t) ? { id: targetId, set: mode } : null;
    if (own && eff.has(targetId)) return eff.get(targetId) === mode || !mode ? null : { nodes: [targetId], convert: [], mode: 0, own };
    const p = this._path(targetId, mode, eff, extra);
    if (p && own) p.own = own;
    if (p && p.convert.length) this._carry(p, eff);
    return p;
  }
  // a passive the path turns into an always-active one needs an always-active way back to the start: its road in the other
  // weapon set turns with it (23 Dec 2026: a Set II path across a Set I road left that passive joined to nothing)
  _carry(p, eff) {
    const e = new Map(eff);
    for (const id of p.nodes) e.set(id, this.modeIn(p, id));
    for (const id of p.convert) e.set(id, 0);
    const was = new Set(this.unconnected([], eff));
    for (let guard = 0; guard < 60; guard++) {
      const off = new Set(this.unconnected([], e)), from = p.convert.find((id) => off.has(id) && !was.has(id));
      if (from === undefined) return;
      const roots = this.roots(e), home = this.joined(e, 0), prev = new Map([[from, null]]), q = [from]; let end = null;
      while (q.length && end === null) {
        const id = q.shift();
        for (const m of this.adj.get(id) || []) {
          if (prev.has(m.id)) continue;
          if (roots.has(m.id) || home.has(m.id)) { end = id; break; }
          if (!eff.has(m.id) || off.has(m.id) && e.get(m.id) !== 0 || this.granted.has(m.id)) continue;
          prev.set(m.id, id); q.push(m.id);
        }
      }
      if (end === null) return;
      for (let id = end; id !== null; id = prev.get(id)) if (e.get(id) !== 0) { e.set(id, 0); p.convert.push(id); }
    }
  }
  // the passives that join up to a start through always-active ones and, with a mode, that weapon set's. One in a jewel's area
  // may stand by itself, but nothing outside the area can be taken from it: the calculator's rule ("prevents generation of
  // paths from this node unless it's also connected to the start"), and 17 saves with a From Nothing out of the game keep to it
  // (23 Dec 2026: the page let trees go on from there, and the redraw hung 25 of the guides' trees on the jewel)
  joined(e, mode = 0, roots = this.roots(e)) {
    const seen = new Set(roots), q = [...roots];
    while (q.length) {
      const id = q.shift();
      for (const m of this.adj.get(id) || []) {
        const at = e.get(m.id);
        if (seen.has(m.id) || at === undefined || this.granted.has(m.id) || !(at === 0 || at === mode)) continue;
        seen.add(m.id); q.push(m.id);
      }
    }
    return seen;
  }
  _path(targetId, mode, eff, extra) {
    const target = this.nodes.get(targetId);
    if (!target || !this.allocatable(target) || (eff.has(targetId) && (eff.get(targetId) === mode || target.asc))) return null;
    if (target.asc) mode = 0;
    const roots = this.roots(eff);
    // where a path can begin: a start, or what joins up to one (links never cross between the main tree and the ascendancy; a
    // granted notable is not a place to path from)
    const home = this.joined(eff, mode, roots);
    const isAnchor = (n) => home.has(n.id);
    // a passive already taken that stands by itself: walked over for nothing, and left as it is
    const alone = (id) => eff.has(id) && !home.has(id) && !this.granted.has(id) && (eff.get(id) === 0 || eff.get(id) === mode);
    if (!extra && [...eff.keys()].some(alone)) extra = () => 0;
    const blocked = (n) => {
      if (n.choiceOption) {     // one option per choice node
        for (const p of this.adj.get(n.id) || []) if (p.choice) for (const sib of this.adj.get(p.id) || []) if (sib.choiceOption && sib.id !== n.id && eff.has(sib.id)) return true;
      }
      return this.lockedBy(n, eff).length > 0;
    };
    if (blocked(target)) return null;
    if (!eff.has(targetId) && this.inZone(target, this.zonesFor(eff)) && !(mode !== 0 && this.setLocked(target))) return { nodes: [targetId], convert: [], mode, zone: true };
    const prev = new Map([[targetId, null]]);
    const queue = [target];
    if (extra) {
      // the cheapest first, of equal ones the one found first (a heap: the plain list was gone through whole for every passive, and an
      // import that redraws an older tree stood still for up to 24 seconds)
      const cost = new Map([[targetId, 0]]), done = new Set(), first = new Map([[targetId, 0]]), heap = [[0, 0, target]];
      const before = (x, y) => x[0] < y[0] || (x[0] === y[0] && x[1] < y[1]);
      const put = (x) => { let k = heap.push(x) - 1; for (let u; k && before(x, heap[u = (k - 1) >> 1]); k = u) heap[k] = heap[u]; heap[k] = x; };
      const take = () => {
        const top = heap[0], x = heap.pop();
        if (heap.length) { let k = 0; for (let c; (c = 2 * k + 1) < heap.length; k = c) { if (c + 1 < heap.length && before(heap[c + 1], heap[c])) c++; if (!before(heap[c], x)) break; heap[k] = heap[c]; } heap[k] = x; }
        return top[2];
      };
      while (heap.length) {
        const n = take();
        if (done.has(n.id)) continue;
        done.add(n.id);
        for (const m of this.adj.get(n.id) || []) {
          if (isAnchor(m)) {
            const nodes = [], convert = [];
            for (let c = n; c; c = prev.get(c.id)) { if (!eff.has(c.id)) nodes.push(c.id); else if (!alone(c.id)) convert.push(c.id); }
            if (eff.has(targetId) && !convert.includes(targetId)) convert.push(targetId);
            return { nodes, convert, mode, cost: cost.get(n.id) };
          }
          if (done.has(m.id) || !this.allocatable(m) || blocked(m) || roots.has(m.id) || this.granted.has(m.id) || (mode !== 0 && this.setLocked(m))) continue;
          const c = cost.get(n.id) + (alone(m.id) ? 0 : 1 + (extra(m.id) || 0));
          if (cost.has(m.id) && cost.get(m.id) <= c) continue;
          cost.set(m.id, c); prev.set(m.id, n); if (!first.has(m.id)) first.set(m.id, first.size); put([c, first.get(m.id), m]);
        }
      }
      return null;
    }
    while (queue.length) {
      const n = queue.shift();
      for (const m of this.adj.get(n.id) || []) {
        if (prev.has(m.id)) continue;
        if (isAnchor(m)) {
          const nodes = [], convert = [];
          for (let c = n; c; c = prev.get(c.id)) {
            if (eff.has(c.id)) convert.push(c.id); else nodes.push(c.id);
          }
          // a node that already belongs to the other weapon set becomes always-active
          if (eff.has(targetId) && !convert.includes(targetId)) convert.push(targetId);
          return { nodes, convert, mode };
        }
        if (!this.allocatable(m) || blocked(m)) continue;
        // (nothing goes on from an anointed notable: a click on one behind it put that one on the tree joined to nothing, 26 Dec 2026)
        if (roots.has(m.id) || this.granted.has(m.id)) continue;
        if (mode !== 0 && this.setLocked(m)) continue;                 // keystones and sockets stay always-active
        prev.set(m.id, n);
        queue.push(m);
      }
    }
    return null;
  }

  // can this path be paid for? returns null if yes, else the reason
  cannotAfford(p) {
    if (p.mode !== 0 && p.nodes.some((id) => this.setLocked(this.nodes.get(id)))) return 'Keystones and Jewel Sockets cannot be allocated to a Weapon Set';
    const e = this.eff();
    if (p.own) {
      if (!p.own.set) return 'Pick a weapon set first: each one has its own Weapon Mastery';
      const has = [...e].find(([id, m]) => id !== p.own.id && m === p.own.set && this.isMastery(this.nodes.get(id)));
      if (has) return `This weapon set has ${this.view(this.nodes.get(has[0])).name}: take that out first`;
    }
    for (const id of p.nodes) e.set(id, this.modeIn(p, id));
    for (const id of p.convert) e.set(id, 0);
    const c = this.counts(e);
    if (c.ascLeft < 0) return 'Not enough Ascendancy Points';
    if (c.left1 < 0) return 'Not enough Weapon Set I Skill Points';
    if (c.left2 < 0) return 'Not enough Weapon Set II Skill Points';
    if (c.left3 < 0) return c.third ? 'Not enough Weapon Set III Skill Points' : 'A third Weapon Set needs Manifold Master (Master at Arms)';
    if (c.left < 0) return 'Not enough Skill Points';
    return null;
  }
  addPath(p) {
    for (const id of p.nodes) {
      const n = this.nodes.get(id);
      this.pendingRemove.delete(id);
      if (this.alloc.get(id) === this.modeIn(p, id)) continue;
      this.pendingAdd.set(id, this.modeIn(p, id));
      if (n.kind === 'attribute' && !this.attr.has(id)) this.attr.set(id, this.lastAttr);
    }
    for (const id of p.convert) this.pendingAdd.set(id, 0);
  }

  // ---- refunding -----------------------------------------------------------------
  // allocated nodes that do not connect back to a start (after taking `gone` away).
  // Passives inside a From Nothing / Controlled Metamorphosis area need no path; nothing goes on from them (joined, above).
  unconnected(gone = [], eff = this.eff()) {
    const e = new Map(eff);
    for (const id of gone) e.delete(id);
    const roots = this.roots(e), all = this.zonesFor(e);
    let free = new Set();
    const open = (zs) => { free = new Set([...e.keys()].filter((id) => !this.granted.has(id) && this.inZone(this.nodes.get(id), zs))); };
    // a ring jewel (Controlled Metamorphosis) works once its own socket is joined up, and its ring never helps with that: the
    // road to the socket could be refunded and the jewel held itself up (23 Dec 2026)
    const own = all.filter((z) => e.has(this.socketOf(z)));
    let zs = all.filter((z) => !own.includes(z));
    open(zs);
    for (let more = own.length > 0; more;) {
      const g0 = this.joined(e, 0, roots), now = own.filter((z) => !zs.includes(z) && (g0.has(this.socketOf(z)) || free.has(this.socketOf(z))));
      more = now.length > 0;
      if (more) { zs = [...zs, ...now]; open(zs); }
    }
    const by = [0, 1, 2, 3].map((k) => this.joined(e, k, roots));
    const out = [];
    for (const [id, mode] of e) {
      if (this.granted.has(id)) continue;
      if (this.nodes.get(id).unlockedBy && this.lockedBy(this.nodes.get(id), e).length) { out.push(id); continue; }      // its opener is gone
      if (!free.has(id) && !(by[mode] || by[0]).has(id)) out.push(id);
    }
    return out;
  }
  // with nothing taken away: does all of it join up; else: does taking those away cut anything off that joins up now. (23 Dec
  // 2026: one passive loose anywhere, as in 29 stages of the guides, and not one passive of the tree could be refunded)
  connectedWithout(gone, eff = this.eff()) {
    const off = this.unconnected(gone, eff);
    if (!off.length) return true;
    if (!gone.length) return false;
    const was = new Set(this.unconnected([], eff));
    return off.every((id) => was.has(id));
  }
  canRemove(id) { return this.eff().has(id) && this.connectedWithout([id]); }
  // taking it off would leave points spent that only it gives (Path of the Sorceress, Manifold Master, Weapon Master), or a set over its
  // points: before 26 Dec 2026 the page let it, and Apply kept a tree of 4 to 30 points too many. A tree over its points already may shrink
  shortWithout(id) {
    const eff = this.eff(), e = new Map(eff); if (this.pendingAdd.has(id) && this.alloc.has(id)) e.set(id, this.alloc.get(id)); else e.delete(id);
    const a = this.counts(eff), b = this.counts(e);
    return ['left', 'left1', 'left2', 'left3', 'ascLeft'].some((k) => b[k] < 0 && b[k] < a[k]);
  }
  toggleRemove(id) {
    if (!this.pendingRemove.has(id) && this.shortWithout(id)) return false;
    if (this.pendingAdd.has(id)) {            // un-pick something not applied yet
      if (!this.connectedWithout([id])) return false;
      this.pendingAdd.delete(id);
      if (!this.alloc.has(id)) { this.attr.delete(id); this.choices.delete(id); }
      return true;
    }
    if (this.pendingRemove.has(id)) { this.pendingRemove.delete(id); return true; }
    if (!this.alloc.has(id) || !this.connectedWithout([id])) return false;
    this.pendingRemove.add(id);
    return true;
  }
  get dirty() { return this.pendingAdd.size > 0 || this.pendingRemove.size > 0; }
  apply() {
    for (const id of this.pendingRemove) { this.alloc.delete(id); this.attr.delete(id); this.jewels.delete(id); this.choices.delete(id); this.granted.delete(id); }      // (an anoint refunded is gone: it came back free after a restart, 23 Dec 2026)
    for (const [id, mode] of this.pendingAdd) this.alloc.set(id, mode);
    this.pendingAdd.clear(); this.pendingRemove.clear(); this.was = null;
  }
  cancel() {
    if (this.was) { this.attr = this.was.attr; this.choices = this.was.choices; for (const [k, mode] of this.was.lost) this.alloc.set(k, mode); this.was = null; }
    for (const m of [this.attr, this.choices]) for (const id of [...m.keys()]) if (!this.alloc.has(id)) m.delete(id);      // (also of one taken off again before this)
    this.pendingAdd.clear(); this.pendingRemove.clear();
  }
  resetAll() { this.was = null; this.alloc.clear(); this.attr.clear(); this.pendingAdd.clear(); this.pendingRemove.clear(); this.granted.clear(); this.zones = []; this.starts = []; this.startsBy = []; this.jewels.clear(); this.choices.clear(); }
  // an anoint (or a jewel) gives a notable without a path; toggles it
  toggleGranted(id) {
    const n = this.nodes.get(id);
    if (this.granted.has(id)) { this.granted.delete(id); this.alloc.delete(id); this.pendingRemove.delete(id); return true; }
    if (this.pendingRemove.has(id)) return false;      // (its refund waits for Apply, and took the anoint off with it: 26 Dec 2026)
    if (this.eff().has(id) || !(n.kind === 'notable' || n.anointOnly) || n.asc) return false;
    this.granted.add(id); this.alloc.set(id, 0); this._rebuild();
    return true;
  }

  // ---- saving ---------------------------------------------------------------------
  save() {
    return { v: 1, cls: this.cls.name, asc: this.asc ? this.asc.id : null,
      alloc: [...this.alloc].map(([id, m]) => [id, m]), attr: [...this.attr], granted: [...this.granted], zones: this.zones, jewels: [...this.jewels],
      starts: [...(this.starts || [])], ...(this.startsBy.length ? { startsBy: [...this.startsBy] } : {}), choices: [...this.choices].filter(([id]) => this.alloc.has(id)) };
  }
  load(s) {
    // (a damaged save is read as far as it goes: 23 Dec 2026)
    s = s || {};
    const text = (v) => list(v).filter((x) => typeof x === 'string');      // (a jewel whose lines were damaged stopped Totals and its own box, 27 Dec 2026)
    const whole = (j) => (typeof j !== 'object' ? {} : 'raw' in j ? { ...j, raw: String(j.raw ?? ''), name: String(j.name || 'Jewel'), lines: text(j.lines) } : 'mods' in j ? { ...j, mods: list(j.mods) } : j);
    const list = (v) => (Array.isArray(v) ? v : []), pairs = (v) => list(v).filter(Array.isArray), set = (m) => ([1, 2, 3].includes(m) ? m : 0);
    this.setClass(s.cls, s.asc);
    this.zones = list(s.zones).filter((z) => z && this.nodes.has(z.node)).map((z) => this.sized(z));
    this.starts = list(s.starts).filter((name) => this.tree.classes.some((k) => k.name === name));
    this.startsBy = this.starts.length ? list(s.startsBy).filter((id) => this.nodes.has(id)) : [];
    for (const id of list(s.granted)) if (this.nodes.has(id) && (this.nodes.get(id).anointOnly || this.visible(this.nodes.get(id)))) { this.granted.add(id); this.alloc.set(id, 0); }
    this._rebuild();
    for (const [id, m] of pairs(s.alloc)) if (this.nodes.has(id) && this.visible(this.nodes.get(id))) this.alloc.set(id, set(m));
    for (const [id, a] of pairs(s.attr)) if (this.alloc.has(id) && this.nodes.get(id).kind === 'attribute' && this.tree.attributes[a]) this.attr.set(id, a);
    for (const [id, j] of pairs(s.jewels)) { const n = this.nodes.get(id); if (j && n && n.kind === 'jewel' && (this.alloc.has(id) || n.anointOnly)) this.jewels.set(id, whole(j)); }      // (a Sinister socket is opened by a jewel, not taken; in an old code one can stand on any passive, and its lines counted there, 29 Dec 2026)
    // a build stage gives {"60287": 37397}; a saved tree [[60287, 37397]]
    const ch = Array.isArray(s.choices) ? pairs(s.choices) : Object.entries(s.choices || {}).map(([k, v]) => [+k, v]);
    for (const [id, o] of ch) { const n = this.nodes.get(id); if (this.alloc.has(id) && n && (n.variants || []).some((x) => x.id === o)) this.choices.set(id, o); }
    // a keystone or socket a guide has in one weapon set is always on in the game, and so is the road to it (27 Dec 2026: a socket in Set II)
    for (const [id, k] of [...this.alloc]) if (k && this.setLocked(this.nodes.get(id))) {
      const p = { nodes: [], convert: [id], mode: 0 }; this._carry(p, new Map(this.alloc));
      for (const x of p.convert) this.alloc.set(x, 0);
    }
  }
}

// ---- geometry of a link ---------------------------------------------------------
// Returns { arc: {cx, cy, r, a0, sweep} } or { line: true }. Angles in radians, y down.
export function edgeShape(model, e) {
  const { a, b, orbit } = e, R = model.radii;
  const arcOf = (cx, cy, r) => {
    const t1 = Math.atan2(a.y - cy, a.x - cx), t2 = Math.atan2(b.y - cy, b.x - cx);
    let d = (t2 - t1) % (2 * Math.PI); if (d < 0) d += 2 * Math.PI;
    return d > Math.PI ? { cx, cy, r, a0: t2, sweep: 2 * Math.PI - d } : { cx, cy, r, a0: t1, sweep: d };
  };
  if (orbit !== 0 && Math.abs(orbit) < R.length) {
    const r = R[Math.abs(orbit)];
    const dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy);
    if (dist > 0 && dist < r * 2) {
      const perp = Math.sqrt(r * r - dist * dist / 4) * (orbit > 0 ? 1 : -1);
      return { arc: arcOf(a.x + dx / 2 + perp * (dy / dist), a.y + dy / 2 - perp * (dx / dist), r) };
    }
    return { line: true };
  }
  if (a.g === b.g && a.o === b.o && a.o !== 0) {
    const g = (a.asc && model.tree.ascGroups[a.asc] && model.tree.ascGroups[a.asc][a.g]) || model.tree.groups[a.g];
    return { arc: arcOf(g[0], g[1], R[a.o]) };
  }
  return { line: true };
}

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export function search({ N, adj, isRoot, isAttr, isSock, fixed, talk, stays, free, keeps, points, swap, loaded, SHORT }, { start, w, need, spirit, resWorse, E, move, ms, seed }) {
  const roll = dice(seed), val = Float64Array.from(talk), give = new Float64Array(N), want = need.map((x) => x > 0);
  let shortBase = need.reduce((a, x) => a + Math.max(0, x), 0);
  for (const [i, x] of w) {
    val[i] += x.d + E * x.e + (spirit < 0 || x.sp < 0 ? 0.002 * Math.max(-20, Math.min(20, x.sp)) : 0) + (resWorse ? 0.001 * x.rs : 0);
    if (!isAttr[i]) give[i] = x.need.reduce((a, q, k) => a + (want[k] ? q : 0), 0);
  }
  for (let i = 0; i < N; i++) if (isAttr[i]) { give[i] = 5; val[i] += 0.0004; }
  for (const i of start) if (!isAttr[i]) shortBase += give[i];      // (what is needed with none of them taken)
  const inT = new Uint8Array(N); for (const i of start) inT[i] = 1; const was = Uint8Array.from(inT);
  for (let i = 0; i < N; i++) if (stays[i]) val[i] += stays[i];
  // another weapon set's tree: a passive of both sets has to be reached by such passives alone, sockets and keystones are always of both
  const mark = new Uint8Array(N), line = new Int32Array(N);
  if (swap) { was.fill(0); for (const i of loaded) was[i] = 1; }
  const sound = () => {
    mark.fill(0); let h = 0, t = 0; for (let i = 0; i < N; i++) { if (fixed[i] && inT[i] !== was[i]) return false; if (isRoot[i]) { mark[i] = 1; line[t++] = i; } }
    for (; h < t; h++) for (const j of adj[line[h]]) if (inT[j] && was[j] && !mark[j]) { mark[j] = 1; line[t++] = j; }
    for (let i = 0; i < N; i++) if (inT[i] && was[i] && !mark[i]) return false;
    return true;
  };
  const total = () => { if (swap && !sound()) return -1e9; let s = 0, a = 0, moved = 0, n = 0; for (let i = 0; i < N; i++) if (inT[i]) { s += val[i]; if (isSock[i] && !stays[i]) s += free[n++] || 0; a += give[i]; if (!was[i]) moved++; } if (moved > move) return -1e9; for (const [set, n] of keeps) { let c = 0; for (const i of set) c += inT[i]; if (c < n) return -1e9; } return s - SHORT * Math.max(0, shortBase - a); };
  const d = new Int32Array(N), acc = new Float64Array(N), prev = new Int32Array(N), q = new Int32Array(N), noisy = new Float64Array(N);
  const grow = (budget, noise) => {
    let gave = 0, socks = 0; for (let i = 0; i < N; i++) { if (inT[i]) { gave += give[i]; if (isSock[i] && !stays[i]) socks++; } noisy[i] = val[i] * (1 + noise * (roll() * 2 - 1)); }
    while (budget > 0) {
      const lack = shortBase - gave;
      let h = 0, t = 0; d.fill(-1);
      for (let i = 0; i < N; i++) if (inT[i] || isRoot[i]) { d[i] = 0; acc[i] = 0; q[t++] = i; }
      let best = -1, bs = 1e-9;
      for (; h < t; h++) {
        const i = q[h];
        if (d[i]) { const s = acc[i] / d[i]; if (s > bs) { bs = s; best = i; } }
        if (d[i] >= budget) continue;
        for (const j of adj[i]) {
          const v = acc[i] + noisy[j] + (lack > 0 ? SHORT * Math.min(lack, give[j]) : 0) + (isSock[j] && !stays[j] ? free[socks] || 0 : 0);
          if (d[j] < 0) { d[j] = d[i] + 1; acc[j] = v; prev[j] = i; q[t++] = j; } else if (d[j] === d[i] + 1 && v > acc[j]) { acc[j] = v; prev[j] = i; }
        }
      }
      if (best < 0) break;
      for (let i = best; !inT[i] && !isRoot[i]; i = prev[i]) { inT[i] = 1; gave += give[i]; budget--; if (isSock[i] && !stays[i]) socks++; }
    }
    return budget;
  };
  const seen = new Uint8Array(N);
  const loose = () => { seen.fill(0); let h = 0, t = 0, n = 0; for (let i = 0; i < N; i++) if (isRoot[i]) { seen[i] = 1; q[t++] = i; } for (; h < t; h++) for (const j of adj[q[h]]) if (inT[j] && !seen[j]) { seen[j] = 1; q[t++] = j; } for (let i = 0; i < N; i++) if (inT[i] && !seen[i]) { inT[i] = 0; n++; } return n; };
  const size = () => { let n = 0; for (let i = 0; i < N; i++) n += inT[i]; return n; };
  grow(points - size(), 0);
  let cur = total(), best = cur, bestT = inT.slice(), back = inT.slice(), steps = 0;
  const end = performance.now() + ms;
  while (performance.now() < end) {
    steps++;
    const heat = 0.02 * Math.max(0, (end - performance.now()) / ms) ** 2;
    const have = []; for (let i = 0; i < N; i++) if (inT[i]) have.push(i);
    const times = 1 + Math.floor(roll() * 3);
    for (let k = 0; k < times; k++) {
      // one of six, the one worth least: it and all that hangs on it come off
      let x = -1; for (let c = 0; c < 6; c++) { const y = have[Math.floor(roll() * have.length)]; if (inT[y] && (x < 0 || val[y] < val[x])) x = y; }
      if (x < 0) continue; inT[x] = 0; loose();
    }
    grow(points - size(), roll() < 0.5 ? 0.3 : 0.08);
    const now = total();
    if (now > cur || roll() < Math.exp((now - cur) / Math.max(1e-6, heat))) { cur = now; back.set(inT); if (now > best) { best = now; bestT = inT.slice(); } } else inT.set(back);
  }
  const T = []; for (let i = 0; i < N; i++) if (bestT[i]) T.push(i);
  return { T, gain: best, steps };
}

// in a worker: first the plan, then one search after another
if (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope) {
  let g = null;
  onmessage = (e) => { if (e.data.g) g = e.data.g; else postMessage(search(g, e.data.q)); };
}

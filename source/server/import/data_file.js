// The tree and the gem list, read once for all steps of an import: one import read tree.json 13 times and gems.json 8 times, half its second
// (27 Dec 2026). Only these two: everybody gets the SAME object, so nobody may change it (app/test/import_reads.js looks after every import).
// Let go of after a while, so that it does not stay in memory for nothing.
//   shared(file) -> what the JSON file holds; any other file is read afresh
'use strict';
const fs = require('fs'), path = require('path');
const ONCE = /[\\/]data[\\/](tree|gems)\.json$/, KEEP_MS = 20000;
const have = new Map(); let timer = null;
function shared(file) {
  const text = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  if (shared.fresh || !ONCE.test(file)) return text();        // (fresh: the test's own switch)
  const k = path.resolve(file), st = fs.statSync(k), stamp = `${st.mtimeMs} ${st.size}`, was = have.get(k);
  if (!timer) { timer = setTimeout(() => { have.clear(); timer = null; }, KEEP_MS); if (timer.unref) timer.unref(); }
  if (was && was.stamp === stamp) return was.data;
  const data = text(); have.set(k, { stamp, data }); return data;
}
module.exports = { shared, have };

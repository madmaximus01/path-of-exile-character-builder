const { shared } = require('./data_file');
const fs = require('fs');
const path = require('path');
const { writeJson } = require('./util');

const FREE_NOTE = 'free support sockets, with what 1.0 guides put on the same skill that works in this build: ';
const TRIG_NOTE = 'measured in the calculator: ';

function load(site) {
  const at = (f) => path.join(site, 'data', f);
  const j = (f) => shared(at(f));
  const SW = require(path.join(site, 'support_works.js'));
  const T = require(path.join(site, 'trigger_compare.js'));
  if (!SW.ready()) SW.init({ gems: j('gems.json'), tree: j('tree.json'), needs: j('support_needs.json') });
  if (!T.ready || !T.ready()) T.init({ gems: j('gems.json'), tree: j('tree.json') });
  return { SW, T };
}

function stageOf(b) {
  const withGear = (b.stages || []).map((st, i) => [st, i]).filter(([st]) => (st.gear || []).length && st.alloc);
  const end = withGear.filter(([st]) => /endgame/i.test(st.title || ''));
  return (end.length ? end : withGear).pop() || null;
}

async function calcNotes({ site, calc, file, log = () => {} }) {
  if (!calc || !fs.existsSync(file)) return false;
  const b = JSON.parse(fs.readFileSync(file, 'utf8'));
  const pick = stageOf(b);
  const keep = (b.problems || []).filter((p) => !String(p).startsWith(FREE_NOTE) && !String(p).startsWith(TRIG_NOTE));
  const lines = [];
  if (pick) {
    const [st] = pick;
    try {
      const { SW, T } = load(site); SW.forBuild(b);
      const req = T.request(b, st, T.levelOf(st));
      const j = await calc(req);
      let o = j && j.ok ? j.out : null;
      const f = o ? T.fill(req, o) : null;
      if (f) { const j2 = await calc(f); if (j2 && j2.ok) o = j2.out; }
      if (o) {
        const room = SW.roomFrom(st, o);
        const free = SW.advice(st, { slug: b.slug, endgame: true, ascendancy: b.ascendancy, room }).filter((x) => x.kind === 'free');
        if (free.length) lines.push(FREE_NOTE + `"${st.title}": ` + free.map((x) => `${x.skill} has ${x.free} free (could take ${(x.offer || x.to).join(', ')})`).join('; ') + '.');
        const trig = (await T.compare(req, st.gems, calc)).filter((x) => x.better);
        if (trig.length) lines.push(TRIG_NOTE + `"${st.title}": ` + trig.map(T.say).join('; ') + '.');
      }
    } catch (e) {
      log(`calculator notes: ${e.message}`);
    }
  }
  const ps = keep.concat(lines);
  if (JSON.stringify(ps) === JSON.stringify(b.problems || [])) return false;
  b.problems = ps;
  writeJson(file, b);
  return true;
}

module.exports = { calcNotes, FREE_NOTE, TRIG_NOTE };

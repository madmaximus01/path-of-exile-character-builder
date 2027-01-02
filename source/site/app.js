// Path of Exile 2 passive tree: a working copy of the in-game screen, built from the game's files.
import { Renderer, WHITE } from './gl.js';
import { TreeModel, edgeShape, ATTRS } from './model.js';
import { initSkills } from './skills.js';
import { initExtras } from './extras.js';
import { initJewels } from './jewels.js';
import { initCalc } from './calc.js';
import { initItems } from './items.js';
import { loadTerms, mark, word, gemBits } from './term_tips.js';
import { loadArt, thumb } from './item_art.js';
import { initImport } from './import.js';
import { initExport } from './export.js';
import { initBuildBox } from './build_browser.js';
import { initGenerator } from './generator.js';
import { initAdvisor } from './advisor.js';
import { openFilterMenu, closeFilterMenu, filterMenuOpen } from './filter_menu.js';
import { plain } from './plain_text.js';

const $ = (s) => document.querySelector(s);
const K4 = 1.35;
const BG = [0.027, 0.035, 0.058];
const SET_TINT = { 1: [1.0, 0.36, 0.30, 1], 2: [0.45, 1.0, 0.42, 1], 3: [0.36, 0.68, 1.0, 1] };   // III: blue, as the calculator has it (#40A0FF)
const SET_NAME = ['', 'I', 'II', 'III'];
const ATTR_COLOUR = { Strength: '#e0563f', Dexterity: '#58c765', Intelligence: '#6f9bf5' };
const SETS = { main: 'Character', asc: 'CharacterAscendancy', plan: 'CharacterPlanned' };
const STORE = 'poe2tree';

const S = {
  tree: null, art: null, model: null, r: null, tex: {}, cam: { x: 0, y: -4200, scale: 0.16 },
  target: null, mode: 0, hover: null, hoverPath: null, search: '', matches: new Set(),
  layers: {}, fx: [], dirty: true, overlayDirty: true, t0: performance.now(),
  drag: null, vel: { x: 0, y: 0 }, lastInput: 0, planned: null,
};
window.S = S;

// ---------------------------------------------------------------------------------- loading
let leaving = false; addEventListener('beforeunload', () => { leaving = true; });
async function boot() {
  const status = $('#loading span');
  try {
    const [tree, art] = await Promise.all([fetch('data/tree.json').then((r) => r.json()), fetch('data/art.json').then((r) => r.json())]);
    S.tree = tree; S.art = art;
    window.poe2Patch = (tree.meta && tree.meta.patch) || '';
    S.r = new Renderer($('#gl'));
    S.model = new TreeModel(tree);
    performance.mark('boot:model');
    status.textContent = 'Loading the game art...';
    const curveSets = ['Character', 'CharacterAscendancy', 'CharacterPlanned'];
    const jobs = [['icons', art.icons.file], ['ui', art.ui.file]];
    if (art.patterns && art.patterns.file) jobs.push(['patterns', art.patterns.file]);
    if (art.centre.PassiveTreeMainCircle) jobs.push(['circle', art.centre.PassiveTreeMainCircle.file], ['circleActive', art.centre.PassiveTreeMainCircleActive2.file]);
    for (const cs of curveSets) for (const st of ['Normal', 'Intermediate', 'Active']) if (art.curves[cs] && art.curves[cs][st]) jobs.push([`curve/${cs}/${st}`, art.curves[cs][st].file]);
    const uiImg = fetch('art/' + art.ui.file).then((r) => r.blob()).then((b) => createImageBitmap(b));
    const once = {};         // (one picture for two things, a lit and a half-lit link: on the graphics card once)
    await Promise.all(jobs.map(async ([k, f]) => { S.tex[k] = await (once[f] || (once[f] = S.r.texture('art/' + f))); }));
    S.uiImg = await uiImg;
    performance.mark('boot:art');
    for (const k of ['centre', 'patterns', 'icons', 'frames', 'glow', 'overlay', 'fx']) S.layers[k] = S.r.batch();
    S.layers.lines = {};
    for (const [k] of jobs) if (k.startsWith('curve/')) S.layers.lines[k] = S.r.batch();
    buildHud();
    // the two tabs at the top middle: light the tree that is on screen; a click on the lit one does nothing
    $('#tabPassive').classList.add('on');
    $('#title').addEventListener('click', (e) => { if (e.target.closest('a.on')) e.preventDefault(); });
    await loadBuilds();
    performance.mark('boot:builds');
    S.sounds = await fetch('data/sounds.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
    // the Skills panel and the Gemcutting window (skills.js)
    S.skills = await initSkills({ play, toast,
      // does the character these skills are for wear the unique (your own gear, or the build stage's)
      worn: (n) => { const C = S.calc && S.calc.C, st = S.plan && S.plan.b && S.plan.b.stages[S.plan.i]; return C && C.gearFrom === 'mine' ? C.mine.some((g) => String(g.raw || '').includes(n)) : !!st && (st.gear || []).some((g) => String(g.name || '').includes(n)); } }).catch((e) => { console.error(e); return null; });
    window.poe2.skills = S.skills;
    performance.mark('boot:skills');
    const saved = localStorage.getItem(STORE);
    if (saved) { try { S.model.load(JSON.parse(saved)); } catch { /* start fresh */ } }
    await classChanged(false);
    performance.mark('boot:class');
    S.jewels = await initJewels({ S, persist, changed, toast }).catch((e) => { console.error(e); return null; });
    // undo, named saves, level and stat totals (extras.js)
    S.extras = await initExtras({ S, persist, keepPlan, changed, classChanged, toast, dropBuild: () => pickBuild(''), pickBuild }).catch((e) => { console.error(e); return null; });
    window.poe2.extras = S.extras;
    performance.mark('boot:extras');
    // the Calculate panel: the calculator's own numbers for this build (calc.js, engine/)
    S.calc = (() => { try { return initCalc({ S }); } catch (e) { console.error(e); return null; } })();
    window.poe2.calc = S.calc;
    S.items = initItems({ S });       // gear pop-ups in a build's Details
    window.poe2.items = S.items;
    // Import a build from a website (import.js; the page's server reads it with tools/import_build.py)
    try { initImport({ S, toast, pickBuild, reloadBuilds }); } catch (e) { console.error(e); }

    try { S.exporter = initExport({ S, toast }); } catch (e) { console.error(e); }
    // Make me a tree: the tree planned from the build's skills and the game's passive data (generator.js)
    S.gen = (() => { try { return initGenerator({ S, persist, classChanged, toast, fitBuildPanel }); } catch (e) { console.error(e); return null; } })();
    window.poe2.gen = S.gen;
    // Build check: tree, skills, gear and the build against the game's monsters and bosses (advisor.js)
    S.adv = (() => { try { return initAdvisor({ S, fitBuildPanel }); } catch (e) { console.error(e); return null; } })();
    window.poe2.adv = S.adv;
    performance.mark('boot:tools');
    // the build browser: every build as a card with pictures and a blurb (build_browser.js)
    // on a phone (a narrow screen) the two side panels are drawers over the tree, opened from the bar at the bottom
    for (const [btn, el] of [['#phBuilds', '#left'], ['#phTools', '#right']]) {
      const b = $(btn); if (!b) continue;
      b.onclick = () => { const open = !$(el).classList.contains('phOpen'); $('#left').classList.remove('phOpen'); $('#right').classList.remove('phOpen');
        $('#phBuilds').classList.remove('on'); $('#phTools').classList.remove('on'); if (open) { $(el).classList.add('phOpen'); b.classList.add('on'); } };
    }
    // the build box on the left (build_browser.js): it sets the class and ascendancy through their hidden dropdowns
    try {
      BOX = initBuildBox({ S,
        pickBuild: async (slug) => { await pickBuild(slug); if (matchMedia('(max-width: 760px)').matches) { $('#left').classList.remove('phOpen'); $('#phBuilds').classList.remove('on'); } },
        setClass: (name) => { const cs = $('#class'); if (cs.value === name) return; cs.value = name; cs.onchange(); },
        setAscendancy: (id) => { const as = $('#asc'); if (as.value === id) return; as.value = id; as.onchange(); } }, $('#buildBox'));
      BOX.draw();
    } catch (e) { console.error(e); }
    // opened from the Items page (?build=<slug>): that build is picked, as if chosen from the list. Here, once the skills
    // and the saved tree are in: picked any earlier, its skills could stay empty and the saved tree load over it
    const want = new URLSearchParams(location.search).get('build');
    // (and out of the address again: opened again there, by F5 or by another window's change, it was picked anew over the tree as it was
    // changed since, 26 Dec 2026)
    if (want !== null) history.replaceState(null, '', location.pathname);
    // (a build that can not be shown is not the end of the page: 27 Dec 2026)
    try { if (want && S.builds.some((b) => b.slug === want)) await pickBuild(want); else await reopenPlan(); } catch (e) { console.error(e); }
    bindInput();
    $('#loading').remove();
    performance.mark('boot:shown');
    watchServer(); saidBack();
    requestAnimationFrame(frame);
  } catch (e) {
    // (the page left while it loads: its requests are broken off, and "Failed to fetch" went into the log and onto the page, 28 Dec 2026)
    if (leaving) await new Promise((r) => setTimeout(r, 5000));
    // (a picture gone or cut off as well: "art/ui.webp: HTTP 404" was shown, 27 Dec 2026)
    status.textContent = e instanceof SyntaxError || /HTTP 404|could not be decoded/.test(e.message) ? 'Could not start: one of the program\'s data files is missing or damaged. Install the program again; your saves stay.'
      : e instanceof TypeError && /fetch|network/i.test(e.message) ? 'Could not start: one of the program\'s files could not be read. Press F5 to try again; if that does not help, install the program again. Your saves stay.' : 'Could not start: ' + e.message;
    console.error(e);
  }
}

// ---------------------------------------------------------------------------------- sprites
const uiAt = (key) => S.art.ui.at[key];
function uvOf(at, size, inset = 0.5) {
  return [(at[0] + inset) / size[0], (at[1] + inset) / size[1], (at[0] + at[2] - inset) / size[0], (at[1] + at[3] - inset) / size[1]];
}
function frameKey(n) {
  const m = S.model;
  if (m.granted.has(n.id) && n.kind === 'notable') return 'BlightedNotable';      // the game's frame for an anointed notable
  if (n.frame && S.tree.frames[n.frame]) return n.frame;
  if (n.asc) {
    const ui = S.tree.ui[m.asc ? m.asc.ui : 'Ascendancy'] || S.tree.ui.Ascendancy;
    if (n.kind === 'ascstart') return ui.start || 'AscendancyStart';
    if (n.kind === 'jewel') return ui.jewel || 'CharacterJewel';
    return n.kind === 'notable' ? (ui.notable || 'AscendancyNotable') : (ui.small || 'AscendancySmall');
  }
  return { notable: 'CharacterNotable', keystone: 'CharacterKeystone', jewel: 'CharacterJewel' }[n.kind] || 'CharacterSmall';
}
// size of a node's frame in tree units
function frameSize(n) {
  const at = uiAt(`frame/${frameKey(n)}/Normal`);
  return at ? at[2] / at[4] : 100;
}

// ---------------------------------------------------------------------------------- geometry
function nodeState(n, eff, can) {
  const m = S.model;
  if (n.id === m.root || n.id === m.ascRoot) return 'alloc';
  if (m.pendingRemove.has(n.id)) return 'refund';
  if (m.pendingAdd.has(n.id)) return 'pending';
  if (eff.has(n.id)) return 'alloc';
  if (can.has(n.id)) return 'can';
  return 'normal';
}

function rebuild() {
  const m = S.model, L = S.layers, art = S.art;
  const eff = m.eff(), roots = m.roots(eff);
  const on = (id) => eff.has(id) || roots.has(id);
  // nodes next to something allocated
  const can = new Set();
  for (const id of [...eff.keys(), ...roots]) for (const nb of m.adj.get(id) || []) if (!on(nb.id) && m.allocatable(nb)) can.add(nb.id);
  S.can = can; S.eff = eff; S.roots = roots;
  if (S.popOf && !eff.has(S.popOf)) hideAttrPopup();      // (its passive went, by Undo or another step: a jewel picked in it then stayed with no socket)

  // -- links
  for (const b of Object.values(L.lines)) b.clear();
  for (const e of m.visEdges) {
    if (e.a.kind === 'mastery' || e.b.kind === 'mastery' || e.hidden || !m.shown(e.a, eff) || !m.shown(e.b, eff)) continue;
    const A = on(e.a.id), B = on(e.b.id);
    const set = e.a.asc ? SETS.asc : SETS.main;
    let state = 'Normal', col = e.a.asc ? [1.5, 1.5, 1.5, 1] : [0.85, 0.85, 0.85, 1];
    if (A && B) {
      col = WHITE;
      state = 'Active';
      const ma = eff.get(e.a.id) || 0, mb = eff.get(e.b.id) || 0, mode = ma || mb;
      if (mode) col = SET_TINT[mode];
      if (m.pendingRemove.has(e.a.id) || m.pendingRemove.has(e.b.id)) col = [1, 0.25, 0.2, 0.8];
    } else if (A || B) { state = 'Intermediate'; col = [0.86, 0.6, 0.36, 0.9]; }
    addEdge(L.lines[`curve/${set}/${state}`], art.curves[set][state], e, col);
    // the Build Planner's route: the game's blue link art, red / green for the weapon sets
    if (S.planned && SETS.plan && !(A && B)) {
      const pa = S.planned.has(e.a.id) || A, pb = S.planned.has(e.b.id) || B;
      if (pa && pb) {
        const mode = S.planned.get(e.a.id) || S.planned.get(e.b.id) || 0;
        addEdge(L.lines['curve/CharacterPlanned/Active'], art.curves.CharacterPlanned.Active, e, mode ? SET_TINT[mode] : WHITE);
      }
    }
  }

  // -- cluster patterns: faint, bright once something in the cluster is taken
  L.patterns.clear();
  const lit = new Set();
  for (const id of eff.keys()) { const n = m.nodes.get(id); if (n.pattern) lit.add(n.g + '|' + n.pattern); }
  for (const n of (art.patterns && art.patterns.at ? S.tree.nodes : [])) {
    if (n.kind !== 'mastery' || !n.pattern || !m.visible(n)) continue;
    const at = art.patterns.at[n.pattern]; if (!at) continue;
    const a = lit.has(n.g + '|' + n.pattern) ? 1 : 0.16;
    L.patterns.quad(n.x, n.y, at[2] / at[4], at[3] / at[4], uvOf(at, art.patterns.size), [1, 1, 1, a]);
  }

  // -- icons and frames
  L.icons.clear(); L.frames.clear(); L.glow.clear();
  S.drawn = [];
  for (const n of S.tree.nodes) {
    if (!m.visible(n) || n.kind === 'mastery' || n.kind === 'start' || !m.shown(n, eff)) continue;
    const st = nodeState(n, eff, can);
    const fk = frameKey(n), fs = frameSize(n);
    const v = m.view(n);
    const iat = art.icons.at[(v.icon || '').toLowerCase()];
    const hole = art.holes[`frame/${fk}/Normal`] || 0.62;
    const lit2 = st === 'alloc' || st === 'pending';
    if (iat && n.kind !== 'ascstart' && n.kind !== 'jewel') {
      const d = fs * hole * 1.07;
      const b = lit2 ? 1 : (S.planned && S.planned.has(n.id)) ? 0.95 : st === 'can' ? 0.9 : 0.78;
      L.icons.quad(n.x, n.y, d, d, uvOf(iat, art.icons.size), [b, b, b, 1]);
    }
    const fState = st === 'alloc' || st === 'pending' ? 'Active' : st === 'refund' ? 'Active' : st === 'can' ? 'CanAllocate' : 'Normal';
    const plan = S.planned && S.planned.has(n.id) && !lit2;
    // planned nodes wear the game's blue "planning" frames
    const pk = plan ? ({ CharacterSmall: 'CharacterPlanningSmall', CharacterNotable: 'CharacterPlanningNotable', CharacterKeystone: 'CharacterPlanningKeystone',
      CharacterJewel: 'CharacterPlanningJewel', AscendancySmall: 'AscendancyPlanningSmall', AscendancyNotable: 'AscendancyPlanningNotable' }[fk]) : null;
    const fat = (pk && uiAt(`frame/${pk}/Active`)) || uiAt(`frame/${fk}/${fState}`) || uiAt(`frame/${fk}/Normal`);
    if (fat) {
      const pm = plan ? S.planned.get(n.id) : 0;
      const col = st === 'refund' ? [1, 0.35, 0.3, 1] : pm ? SET_TINT[pm] : (eff.get(n.id) ? SET_TINT[eff.get(n.id)] : WHITE);
      L.frames.quad(n.x, n.y, fat[2] / fat[4], fat[3] / fat[4], uvOf(fat, art.ui.size), col);
      // allocated frames breathe like the allocated links: the game animates exactly the frame's ring (its *FrameMask textures)
      if (lit2) L.glow.quad(n.x, n.y, fat[2] / fat[4], fat[3] / fat[4], uvOf(fat, art.ui.size), col);
    }
    S.drawn.push({ n, r: fs / 2, st });
  }
  buildCentre();
  S.dirty = false; S.overlayDirty = true;
  updateHud();
}

// one link, as a strip of the game's own line art
function addEdge(batch, cv, e, col) {
  if (!batch || !cv) return;
  const shape = edgeShape(S.model, e);
  const W = cv.size[0], H = cv.size[1], s = cv.s, hwT = 26, hw = hwT / s;
  if (shape.line) {
    const { a, b } = e, dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len * hw, ny = dx / len * hw;
    const vc = (cv.strip[0] + cv.strip[1]) / 2, v0 = (vc - hwT) / H, v1 = (vc + hwT) / H;
    const u0 = 24 / W, u1 = Math.min(W - 24, 24 + len * s) / W;
    batch.quadRaw([a.x + nx, a.y + ny, u0, v0], [b.x + nx, b.y + ny, u1, v0], [b.x - nx, b.y - ny, u1, v1], [a.x - nx, a.y - ny, u0, v1], col);
    return;
  }
  const { cx, cy, r, a0, sweep } = shape.arc;
  // which of the nine arcs in the texture has this radius
  const sorted = [...S.model.radii].filter((x) => x > 0).sort((p, q) => p - q);
  const RT = cv.arcs[Math.max(0, sorted.indexOf(r))] || r * s;
  const steps = Math.max(2, Math.ceil(sweep / 0.09));
  const q = Math.PI / 2 - 0.08;
  let prev = null;
  for (let i = 0; i <= steps; i++) {
    const f = i / steps, th = a0 + sweep * f;
    let ph = (sweep * f) % (2 * q); if (ph > q) ph = 2 * q - ph;      // run back and forth along the quarter arc
    ph += Math.PI + 0.04;
    const c = Math.cos(th), sn = Math.sin(th), tc = Math.cos(ph), ts = Math.sin(ph);
    const cur = [
      [cx + c * (r + hw), cy + sn * (r + hw), (W + tc * (RT + hwT)) / W, (H + ts * (RT + hwT)) / H],
      [cx + c * (r - hw), cy + sn * (r - hw), (W + tc * (RT - hwT)) / W, (H + ts * (RT - hwT)) / H],
    ];
    if (prev) batch.quadRaw(prev[0], cur[0], cur[1], prev[1], col);
    prev = cur;
  }
}

// the centre's big picture: the last four classes' and ascendancies' stay loaded. Each takes 11 MB of the graphics card, 37 of them 400 MB
// beside the game (27 Dec 2026)
const CENTRES = [];
function oldCentres() {
  for (const f of CENTRES.slice(0, -4)) if (S.tex[f] && S.tex[f] !== 'loading') { S.r.drop(S.tex[f]); delete S.tex[f]; CENTRES.splice(CENTRES.indexOf(f), 1); }
}
async function buildCentre() {
  const L = S.layers.centre, m = S.model, art = S.art;
  L.clear();
  L.quad(0, 0, 4000, 4000, [0, 0, 1, 1], WHITE);
  S.centreKey = m.asc ? 'asc_' + m.asc.id : 'class_' + m.cls.name;
  const il = art.illustrations[S.centreKey] || art.illustrations['class_' + m.cls.name];
  if (il && !S.tex[il.file]) { S.tex[il.file] = 'loading'; S.centreLoad = S.r.texture('art/' + il.file).then((t) => { S.tex[il.file] = t; oldCentres(); }, () => { delete S.tex[il.file]; }); }
  S.centreFile = il ? il.file : null;
  if (il && CENTRES.at(-1) !== il.file) { if (CENTRES.includes(il.file)) CENTRES.splice(CENTRES.indexOf(il.file), 1); CENTRES.push(il.file); }
}

// ---------------------------------------------------------------------------------- frame loop
// the next frame is asked for first and a fault is caught: one bad frame used to stop the tree for good (audit, 22 Dec 2026)
let frameFault = '';
function frame(now) {
  requestAnimationFrame(frame);
  if (S.r.lost) return;                  // the graphics driver restarted: gl.js puts everything back
  // another program (the game) has the keyboard and nothing here moves: 15 pictures a second are enough for the slow glow (27 Dec 2026)
  if (now - S.drew < 60 && !S.dirty && !S.overlayDirty && !S.drag && !S.glide && !S.target && !S.fx.length && !S.spot && Math.abs(S.vel.x) + Math.abs(S.vel.y) < 0.02 && !document.hasFocus()) return;
  S.drew = now;
  try { draw(now); } catch (e) { if (String(e) !== frameFault) { frameFault = String(e); console.error(e); } }
}
function draw(now) {
  const t = (now - S.t0) / 1000, cam = S.cam, r = S.r;
  // glide and smooth zoom
  if (!S.drag && (Math.abs(S.vel.x) > 0.01 || Math.abs(S.vel.y) > 0.01)) {
    cam.x -= S.vel.x / cam.scale; cam.y -= S.vel.y / cam.scale; S.vel.x *= 0.9; S.vel.y *= 0.9;
  }
  if (S.glide) {
    // goNode: glide so the passive ends at the chosen spot on the screen, at the chosen scale
    const g = S.glide, c = $('#gl'), k = 0.16;
    cam.scale += (g.scale - cam.scale) * k;
    const wx = g.x - (g.sx - c.clientWidth / 2) / cam.scale, wy = g.y - (g.sy - c.clientHeight / 2) / cam.scale;
    cam.x += (wx - cam.x) * k; cam.y += (wy - cam.y) * k;
    if (Math.abs(g.scale - cam.scale) < 0.0004 && Math.hypot(wx - cam.x, wy - cam.y) < 1) S.glide = null;
    updateZoomBar();
  }
  if (S.target) {
    const k = 0.22, ds = S.target.scale - cam.scale;
    if (Math.abs(ds) < 0.0004) { S.target = null; } else {
      // keep the tree point under the cursor still while the scale changes
      const before = toWorld(S.target.sx, S.target.sy);
      cam.scale += ds * k;
      const after = toWorld(S.target.sx, S.target.sy);
      cam.x += before.x - after.x; cam.y += before.y - after.y;
    }
    updateZoomBar();
  }
  if (S.dirty) rebuild();
  if (S.overlayDirty) buildOverlay();
  buildFx(t);

  r.begin(cam, BG);
  const L = S.layers, tx = S.tex;
  // the middle: illustration, ring, the active class marker
  const il = S.centreFile && tx[S.centreFile];
  if (il && il !== 'loading') { const b = S.illusBatch || (S.illusBatch = r.batch()); b.clear(); b.quad(0, 0, 1500, 1500, [0, 0, 1, 1], WHITE); b.draw(il); }
  if (tx.circle) {
    L.centre.draw(tx.circle);
    const ab = S.activeBatch || (S.activeBatch = r.batch()); ab.clear();
    ab.quad(0, 0, 4000, 4000, [0, 0, 1, 1], WHITE, S.model.cls.angle * Math.PI / 180); ab.draw(tx.circleActive);
  }

  if (tx.patterns) L.patterns.draw(tx.patterns);
  const curveSets = [...new Set([SETS.main, SETS.asc])];
  for (const st of ['Normal', 'Intermediate', 'Active']) for (const set of curveSets) {
    const k = `curve/${set}/${st}`; if (L.lines[k]) L.lines[k].draw(tx[k]);
    if (st === 'Intermediate' && set === 'CharacterAscendancy') { const p = 'curve/CharacterPlanned/Active'; if (L.lines[p]) L.lines[p].draw(tx[p]); }
  }
  // a slow shimmer on allocated links
  for (const set of curveSets) { const k = `curve/${set}/Active`; if (L.lines[k]) L.lines[k].draw(tx[k], { add: true, alpha: 0.10 + 0.08 * Math.sin(t * 2.2) }); }
  L.overlay.lines && L.overlay.lines.draw(tx[`curve/${SETS.main}/Active`], { alpha: 0.75 });
  L.icons.draw(tx.icons, { clip: true });
  L.frames.draw(tx.ui);
  L.glow.draw(tx.ui, { add: true, alpha: 0.07 + 0.07 * Math.sin(t * 2.2) });
  L.overlay.draw(tx.ui);
  L.fx.draw(tx.ui, { add: true });
}

// hover path preview (rebuilt only when the hover changes)
function buildOverlay() {
  const L = S.layers.overlay, art = S.art, m = S.model;
  L.clear();
  if (!L.lines) L.lines = S.r.batch();
  L.lines.clear();
  const p = S.hoverPath;
  if (p && p.nodes.length) {
    const inPath = new Set(p.nodes);
    for (const e of m.visEdges) {
      const A = inPath.has(e.a.id), B = inPath.has(e.b.id);
      if ((A && B) || (A && (S.eff.has(e.b.id) || S.roots.has(e.b.id))) || (B && (S.eff.has(e.a.id) || S.roots.has(e.a.id)))) {
        const set = e.a.asc ? SETS.asc : SETS.main;
        addEdge(L.lines, art.curves[set].Active, e, p.mode ? SET_TINT[p.mode] : WHITE);
      }
    }
    for (const id of p.nodes) {
      const n = m.nodes.get(id), fat = uiAt(`frame/${frameKey(n)}/CanAllocate`);
      if (fat) L.quad(n.x, n.y, fat[2] / fat[4], fat[3] / fat[4], uvOf(fat, art.ui.size), WHITE);
    }
  }
  S.overlayDirty = false;
}

// glows that move: can-allocate pulse, hover, pending, search matches, allocation flashes
function buildFx(t) {
  const L = S.layers.fx, art = S.art;
  L.clear();
  const glow = uiAt('PassiveSkillScreenCanAllocateGlow'), aglow = uiAt('PassiveSkillScreenAllocatedGlow');
  if (!glow || !S.drawn) return;
  const guv = uvOf(glow, art.ui.size), auv = uvOf(aglow, art.ui.size);
  const view = viewBounds(200);
  const pulse = 0.5 + 0.5 * Math.sin(t * 3.2);
  for (const d of S.drawn) {
    const n = d.n;
    if (n.x < view.x0 || n.x > view.x1 || n.y < view.y0 || n.y > view.y1) continue;
    if (d.st === 'pending') L.quad(n.x, n.y, d.r * 3.4, d.r * 3.4, auv, [1, 0.85, 0.5, 0.45 + 0.35 * pulse]);
    else if (d.st === 'refund') L.quad(n.x, n.y, d.r * 3.2, d.r * 3.2, auv, [1, 0.2, 0.15, 0.5 + 0.3 * pulse]);
    if (S.matches.has(n.id)) L.quad(n.x, n.y, d.r * (2.7 + 0.5 * pulse), d.r * (2.7 + 0.5 * pulse), guv, [1, 0.32, 0.25, 0.26 + 0.12 * pulse]);
    // passive values from the engine (Build Stats > Colour passives by value): red for damage, blue for defence
    const pw = S.calc && S.calc.powerOf(n.id);
    if (pw && (pw[0] > 0.02 || pw[1] > 0.02)) {
      const k = Math.max(pw[0], pw[1]), sum = pw[0] + pw[1] || 1;
      L.quad(n.x, n.y, d.r * (2.4 + 1.6 * k), d.r * (2.4 + 1.6 * k), guv, [0.25 + 0.95 * pw[0] / sum, 0.18 + 0.25 * pw[1] / sum, 0.2 + 1.0 * pw[1] / sum, 0.25 + 0.7 * k]);
    }
  }
  if (S.hover) { const d = S.hover; L.quad(d.n.x, d.n.y, d.r * 3.6, d.r * 3.6, auv, [1, 0.9, 0.7, 0.55]); }
  // jewel areas: the game's jewel circle art at the area's radius
  const circ = uiAt('PassiveSkillScreenJewelCircle1');
  if (circ) {
    const cuv = uvOf(circ, art.ui.size);
    // (not round a socket that is not taken: its jewel does nothing)
    const rings = S.model.zones.filter((z) => { const at = S.model.socketOf(z); return at === undefined || S.eff.has(at) || (S.model.nodes.get(at) || {}).anointOnly; }).map((z) => ({ n: S.model.nodes.get(z.node), radii: z.r0 ? [z.r0, z.r1] : [z.r1], col: [0.75, 0.9, 1, 0.55 + 0.15 * pulse] }));
    if (S.ringPreview) rings.push({ n: S.model.nodes.get(S.ringPreview.node), radii: [S.ringPreview.r], col: [1, 0.95, 0.8, 0.6] });
    for (const g of rings) if (g.n) for (const rr of g.radii) L.quad(g.n.x, g.n.y, rr * 2, rr * 2, cuv, g.col, t * 0.05);
  }
  const now = performance.now();
  // goNode's mark: a gold ring that pulses round the passive for a few seconds
  if (S.spot && now < S.spot.until) {
    const n = S.model.nodes.get(S.spot.id);
    if (n) { const r = frameSize(n) / 2, k = 3.2 + 1.4 * pulse; L.quad(n.x, n.y, r * k, r * k, auv, [1, 0.85, 0.4, 0.55 + 0.4 * pulse]); }
  } else S.spot = null;
  S.fx = S.fx.filter((f) => now - f.t < 650);
  for (const f of S.fx) {
    const k = (now - f.t) / 650;
    L.quad(f.x, f.y, f.r * (2.5 + 7 * k), f.r * (2.5 + 7 * k), auv, [1, 0.88, 0.55, (1 - k) * 0.9]);
  }
}

// ---------------------------------------------------------------------------------- camera
function toWorld(sx, sy) {
  const c = $('#gl'), cam = S.cam;
  return { x: cam.x + (sx - c.clientWidth / 2) / cam.scale, y: cam.y + (sy - c.clientHeight / 2) / cam.scale };
}
function toScreen(x, y) {
  const c = $('#gl'), cam = S.cam;
  return { x: (x - cam.x) * cam.scale + c.clientWidth / 2, y: (y - cam.y) * cam.scale + c.clientHeight / 2 };
}
function viewBounds(pad = 0) {
  const c = $('#gl'), a = toWorld(0, 0), b = toWorld(c.clientWidth, c.clientHeight);
  return { x0: a.x - pad, y0: a.y - pad, x1: b.x + pad, y1: b.y + pad };
}
const ZMIN = 0.045, ZMAX = 1.1;
function zoomTo(scale, sx, sy) {
  const c = $('#gl');
  S.target = { scale: Math.min(ZMAX, Math.max(ZMIN, scale)), sx: sx ?? c.clientWidth / 2, sy: sy ?? c.clientHeight / 2 };
}
// show one passive (a link in the Build check, 2026-12-05: "any passive skills in this section should get a clickable
// link that directs u to that skill in the passive skill tree"): glide to it, clear of any open side panel, and mark it
function goNode(id) {
  const n = S.model.nodes.get(+id), c = $('#gl');
  if (!n) return;
  let x0 = 0;
  for (const p of document.querySelectorAll('.gpop.show, #buildPanel.show')) {
    const r = p.getBoundingClientRect();
    if (r.width && r.left < c.clientWidth / 2) x0 = Math.max(x0, r.right);
  }
  if (c.clientWidth - x0 < 180) { for (const p of document.querySelectorAll('.gpop.show')) p.classList.remove('show'); x0 = 0; }   // the phone: the panel covers the tree
  S.target = null; S.vel = { x: 0, y: 0 };
  S.glide = { x: n.x, y: n.y, scale: Math.max(S.cam.scale, 0.42), sx: (x0 + c.clientWidth) / 2, sy: c.clientHeight / 2 };
  S.spot = { id: n.id, until: performance.now() + 6000 };
  S.fx.push({ x: n.x, y: n.y, r: frameSize(n) / 2, t: performance.now() });
}
S.goNode = goNode;
function focusClass(instant) {
  const root = S.model.nodes.get(S.model.root);
  S.cam.x = root.x * 2.2; S.cam.y = root.y * 2.2;
  if (instant) S.cam.scale = 0.2;
}

// ---------------------------------------------------------------------------------- input
function pick(sx, sy) {
  const w = toWorld(sx, sy);
  let best = null, bd = 1e9;
  for (const d of S.drawn || []) {
    const dist = Math.hypot(d.n.x - w.x, d.n.y - w.y);
    const reach = Math.max(d.r * 0.86, 9 / S.cam.scale);       // stay clickable when zoomed far out
    if (dist < reach && dist < bd) { best = d; bd = dist; }
  }
  return best;
}
function bindInput() {
  const c = $('#gl');
  c.addEventListener('wheel', (e) => {
    e.preventDefault();
    S.glide = null;
    const base = S.target ? S.target.scale : S.cam.scale;
    zoomTo(base * Math.exp(-e.deltaY * 0.0016), e.offsetX, e.offsetY);
    hideAttrPopup();
  }, { passive: false });
  // touch (2026-11-29, for the phone): two fingers pinch to zoom around their middle; a long press (half a second
  // without moving) refunds, as a right click does
  const touches = new Map();
  let pinch = null, press = 0;
  const midDist = () => { const [p, q] = [...touches.values()]; return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, d: Math.hypot(p.x - q.x, p.y - q.y) }; };
  c.addEventListener('pointerdown', (e) => {
    try { c.setPointerCapture(e.pointerId); } catch { /* not every pointer can be captured */ }
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      if (touches.size === 2) { pinch = { ...midDist(), scale: S.target ? S.target.scale : S.cam.scale }; S.drag = null; clearTimeout(press); return; }
      clearTimeout(press);
      press = setTimeout(() => {
        if (!S.drag || S.drag.moved > 4 || touches.size !== 1) return;
        const hit = pick(e.offsetX, e.offsetY); S.drag = null;
        if (hit) clickNode(hit, true, e);
      }, 500);
    }
    S.drag = { x: e.clientX, y: e.clientY, moved: 0, button: e.button };
    S.vel = { x: 0, y: 0 }; S.glide = null;
  });
  const lift = (e) => { touches.delete(e.pointerId); if (touches.size < 2) pinch = null; clearTimeout(press); };
  c.addEventListener('pointercancel', (e) => { lift(e); S.drag = null; });
  c.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
      touches.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      if (pinch && touches.size === 2) { const m = midDist(); if (pinch.d > 0) zoomTo(pinch.scale * (m.d / pinch.d), m.x, m.y); hideTip(); hideAttrPopup(); return; }
    }
    if (S.drag) {
      const dx = e.clientX - S.drag.x, dy = e.clientY - S.drag.y;
      S.drag.moved += Math.abs(dx) + Math.abs(dy);
      if (S.drag.moved > 4) {
        S.cam.x -= dx / S.cam.scale; S.cam.y -= dy / S.cam.scale; S.vel = { x: dx, y: dy };
        hideTip(); hideAttrPopup(); c.style.cursor = 'grabbing';
      }
      S.drag.x = e.clientX; S.drag.y = e.clientY;
      return;
    }
    setHover(pick(e.offsetX, e.offsetY), e);
  });
  c.addEventListener('pointerup', (e) => {
    const wasPinch = !!pinch; lift(e);
    if (wasPinch) { S.drag = null; return; }
    const d = S.drag; S.drag = null; c.style.cursor = '';
    if (!d || d.moved > 4) return;
    S.vel = { x: 0, y: 0 };
    const hit = pick(e.offsetX, e.offsetY);
    if (hit) clickNode(hit, d.button === 2 || e.shiftKey, e); else hideAttrPopup();
  });
  c.addEventListener('pointerleave', () => { setHover(null); });
  c.addEventListener('contextmenu', (e) => e.preventDefault());
  // with no mouse (28 Dec 2026: the passives answered to a mouse alone): Tab comes to the tree, the arrows go to the next passive that way,
  // Enter or Space takes it (with Shift or Delete it is refunded), and what a click opens opens beside it
  c.tabIndex = 0; c.setAttribute('role', 'application');
  c.setAttribute('aria-label', 'Passive tree. Arrows go from passive to passive, Enter takes one, Delete refunds it');
  const ringed = () => S.tree.nodes.filter((n) => S.model.visible(n) && n.kind !== 'mastery' && n.kind !== 'start' && S.model.shown(n, S.model.eff()));
  const goKey = (n) => {
    S.keyAt = n.id; S.eff = S.eff || S.model.eff();      // (the keyboard can come here before the tree was drawn once)
    const p = toScreen(n.x, n.y), w = c.clientWidth, h = c.clientHeight, near = S.cam.scale < 0.2;
    if (near || p.x < 160 || p.y < 120 || p.x > w - 160 || p.y > h - 120) {
      S.target = null; S.vel = { x: 0, y: 0 }; S.glide = null; if (near) S.cam.scale = 0.42; S.cam.x = n.x; S.cam.y = n.y; S.dirty = true;
    }
    const q = toScreen(n.x, n.y), b = c.getBoundingClientRect(), hit = { n, r: frameSize(n) / 2 };
    setHover(hit, { clientX: b.x + q.x, clientY: b.y + q.y });
    S.spot = { id: n.id, until: performance.now() + 3600000 }; S.overlayDirty = true;
    c.setAttribute('aria-description', [S.model.view(n).name, ...(S.model.view(n).stats || [])].join('. '));
  };
  const leaveKey = () => { if (S.spot && S.spot.id === S.keyAt) S.spot = null; setHover(null); S.overlayDirty = true; };
  let byKeys = false; addEventListener('keydown', () => { byKeys = true; }, true); addEventListener('pointerdown', () => { byKeys = false; }, true);
  c.addEventListener('focus', () => { if (byKeys) { const n = S.model.nodes.get(S.keyAt) || S.model.nodes.get(S.model.root); if (n && S.model.visible(n) && n.kind !== 'start') goKey(n); else if (n) stepTo(n, 0, 0); } });
  c.addEventListener('blur', leaveKey);
  c.addEventListener('pointerdown', () => { if (S.keyAt != null) { leaveKey(); S.keyAt = null; } });
  // the nearest one that way: straight ahead counts for more than off to the side
  function stepTo(from, dx, dy) {
    let best = null, bd = Infinity;
    for (const n of ringed()) {
      if (n.id === from.id) continue;
      const x = n.x - from.x, y = n.y - from.y, d = Math.hypot(x, y), ahead = dx || dy ? (x * dx + y * dy) / (d || 1) : 1;
      if (ahead < 0.5) continue;
      if (d / (ahead * ahead) < bd) { best = n; bd = d / (ahead * ahead); }
    }
    if (best) goKey(best);
  }
  c.addEventListener('keydown', (e) => {
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], n = S.model.nodes.get(S.keyAt);
    if (way && !e.ctrlKey && !e.altKey) { e.preventDefault(); stepTo(n || S.model.nodes.get(S.model.root), ...way); return; }
    if (!n || !['Enter', ' ', 'Delete'].includes(e.key)) return;
    e.preventDefault(); e.stopPropagation();
    const q = toScreen(n.x, n.y), b = c.getBoundingClientRect();
    clickNode({ n, r: frameSize(n) / 2 }, e.key === 'Delete' || e.shiftKey, { clientX: b.x + q.x, clientY: b.y + q.y, altKey: e.altKey, ctrlKey: e.ctrlKey });
    const first = $('#attrPopup.show button, #attrPopup.show select'); if (first) first.focus();
  });
  // the box beside a passive: Escape closes it, and the keyboard goes back to the tree
  $('#attrPopup').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hideAttrPopup(); c.focus(); } });
  window.addEventListener('keydown', (e) => {
    // typing in a box is typing (a pasted code, a dropdown): 1, 2, 3, Enter and Home are the tree's keys only outside one
    const at = e.target;
    if (at && (/^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName) || at.isContentEditable)) { if (e.key === 'Escape') at.blur(); return; }
    // (Enter on a button presses that button: on Cancel it applied the changes first, 27 Dec 2026)
    if (e.key === 'Enter' && at && at.closest && at.closest('button, a, [role="button"], summary')) return;
    if (e.key === 'Enter' && S.model.dirty) applyChanges();
    else if (e.key === 'Escape') { if (S.model.dirty) cancelChanges(); hideAttrPopup(); }
    else if (e.key === 'f' && e.ctrlKey) { e.preventDefault(); $('#search').focus(); }
    else if (e.key === '1') setMode(S.mode === 1 ? 0 : 1);
    else if (e.key === '2') setMode(S.mode === 2 ? 0 : 2);
    else if (e.key === '3' && S.model.counts().third) setMode(S.mode === 3 ? 0 : 3);
    else if (e.key === 'Home') { focusClass(); zoomTo(0.2); }
  });
  window.addEventListener('resize', () => { S.overlayDirty = true; });
}

function setHover(hit, ev) {
  const id = hit ? hit.n.id : null;
  if ((S.hover ? S.hover.n.id : null) === id) { if (hit && ev) moveTip(ev); return; }
  S.hover = hit;
  S.hoverPath = null;
  if (hit) {
    const m = S.model, n = hit.n;
    if (m.allocatable(n) && !(S.eff.has(n.id) && (S.eff.get(n.id) === S.mode || n.asc && !(S.mode && m.isMastery(n)) || S.mode === 0 && S.eff.get(n.id) === 0))) {
      S.hoverPath = m.path(n.id, S.mode);
    }
    showTip(hit, ev);
    $('#gl').style.cursor = 'pointer';
  } else { hideTip(); $('#gl').style.cursor = ''; }
  S.overlayDirty = true;
}

const whyStays = (m, id) => (m.shortWithout(id) ? 'The points it gives are spent: refund other passives first' : 'Other allocated passives depend on this one');
function clickNode(hit, refund, ev) {
  const m = S.model, n = hit.n;
  if (n.id === m.root || n.kind === 'ascstart') return;
  const eff = m.eff();
  if (ev && ev.altKey) {                      // Alt+click: anoint (grant) a notable, or take the anoint off
    if (!m.toggleGranted(n.id)) return toast(m.pendingRemove.has(n.id) ? 'Apply its refund first, then anoint it' : 'Only an unallocated notable can be anointed');
    if (n.kind === 'jewel' && !m.granted.has(n.id)) { m.jewels.delete(n.id); m._rebuild(); }      // (a Sinister socket closed again: its jewel still counted in Build Stats, 28 Dec 2026)
    persist(); changed();
    return;
  }
  if (ev && ev.ctrlKey && n.kind === 'keystone') {      // Ctrl+click a keystone: the From Nothing jewel for it
    const was = m.unconnected([]).length; m.toggleFromNothing(n.id); persist(); changed();
    const k = m.unconnected([]).length - was;
    return toast(m.zones.some((z) => z.node === n.id) ? `From Nothing: passives round ${n.name} need no path` : `From Nothing removed${k > 0 ? `: ${k} passive${k > 1 ? 's' : ''} no longer join up` : ''}`);
  }
  // (not with a right click: that refunds it, as any passive. It opened this box too, and no socket could be taken off, 26 Dec 2026)
  if (n.kind === 'jewel' && !refund && eff.has(n.id) && !m.pendingAdd.has(n.id)) return showJewelPopup(n);
  if (refund) {
    if (!eff.has(n.id)) return;
    if (!m.toggleRemove(n.id)) return toast(whyStays(m, n.id));
    changed();
    return;
  }
  if (eff.has(n.id) && !(S.mode && eff.get(n.id) !== S.mode && m.isMastery(n)) && (n.asc || eff.get(n.id) === S.mode || (S.mode !== 0 && eff.get(n.id) === 0))) {
    if (n.kind === 'attribute') return showAttrPopup(n);
    if (n.variants && !m.pendingRemove.has(n.id)) return showChoicePopup(n);
    if (m.pendingAdd.has(n.id) || m.pendingRemove.has(n.id)) { if (m.toggleRemove(n.id)) changed(); else toast(whyStays(m, n.id)); }
    return;
  }
  const p = m.path(n.id, S.mode, eff);
  // (the second of a "choose one" and a locked one said "Cannot reach", though they stand right beside a taken one: 27 Dec 2026)
  const other = !p && n.choiceOption && (m.adj.get(n.id) || []).filter((x) => x.choice).flatMap((x) => m.adj.get(x.id)).find((x) => x.choiceOption && x.id !== n.id && eff.has(x.id)), shut = p ? [] : m.lockedBy(n, eff);
  if (!p) return toast(!m.allocatable(n) ? 'This passive cannot be allocated' : other ? `Only one of these can be taken: refund ${m.view(other).name} first` : shut.length ? `Locked: needs ${shut.map((id) => m.lockName(id)).join(', ')}` : (m.adj.get(n.id) || []).some((x) => m.granted.has(x.id)) ? 'Cannot reach this passive: no path goes through an anointed one' : 'Cannot reach this passive');
  const why = m.cannotAfford(p);
  if (why) return toast(why);
  m.addPath(p);
  for (const id of p.nodes) { const x = m.nodes.get(id); S.fx.push({ x: x.x, y: x.y, r: frameSize(x) / 2, t: performance.now() }); }
  play(nodeSound(n));
  changed();
  if (n.kind === 'attribute') showAttrPopup(n);
  else if (n.variants) showChoicePopup(n);
}
function changed() {
  S.dirty = true; S.hoverPath = null; S.overlayDirty = true;
  if (S.search) runSearch($('#search').value, S.searchRx);      // (a +5 or "pick one" says something else once picked)
  if (S.hover) refreshTip();
}
// a step's ascendancy points: a passive that comes free (a chosen option, Sanguimancy) is not one (103 steps said 9 to 12 of 8)
const ascPoints = (st) => st.alloc.filter(([id]) => { const n = S.model.nodes.get(id); return n && n.asc && n.kind !== 'ascstart' && !n.free && !n.choiceOption; }).length;
// another window of the program changed the tree, the plan, the skills or the gear: this one shows the new state too. Each window
// writes the whole of it, so one left on the old state put it back over the new one with its next change (26 Dec 2026)
// (the level and Build Stats' settings too: each window put its own back over the other's; 28 Dec 2026)
const SHARED = /^(poe2tree|poe2plan|poe2myGear|poe2mySet|poe2myQuests|poe2gearFrom|poe2level|poe2uncut|poe2calcConfig|poe2calcExtra|poe2skills:.*)$/;
let sharedTimer = 0;
addEventListener('storage', (e) => {
  if (!SHARED.test(e.key || '') || S.noPersist || document.hasFocus()) return;
  clearTimeout(sharedTimer);
  sharedTimer = setTimeout(look, 600);
  function look() {
    if (S.model && S.model.dirty) { toast('The build was changed in another window of the program. Press F5 to see it here; what you apply here replaces it.'); return; }
    // (never over and over, two windows that each write on opening: at most every 5 seconds, and after four in a row only once this window is
    // used again. A second change within the 5 seconds was passed over, and this window's next one put the old state back; 28 Dec 2026)
    const [at, n] = (sessionStorage.getItem('poe2sharedAt') || '0,0').split(',').map(Number), since = Math.abs(Date.now() - at);
    if (since < 5000) { clearTimeout(sharedTimer); sharedTimer = setTimeout(look, 5000 - since); return; }
    if (n > 3 && since < 15000) { addEventListener('focus', look, { once: true }); return; }
    try { sessionStorage.setItem('poe2sharedAt', `${Date.now()},${since < 15000 ? n + 1 : 1}`); } catch { return; }
    location.reload();
  }
});
function applyChanges() { if (S.sounds) play(S.model.pendingRemove.size && !S.model.pendingAdd.size ? S.sounds.respec : S.sounds.apply); S.model.apply(); persist(); changed(); }
function cancelChanges() { S.model.cancel(); persist(); changed(); hideAttrPopup(); }
function persist() {
  if (!S.noPersist) try { localStorage.setItem(STORE, JSON.stringify(S.model.save())); } catch (e) { console.error(e); toast('This tree could not be kept: the storage is full (delete some saves or grabbed builds)'); }
  if (S.extras) S.extras.record();
  keepPlan();
}
// the guide picked and its step, kept beside the tree (25 Dec 2026: after a look at the Items page the tree was still there, but the
// guide's name, steps, skills and gear were gone). own: the tree is one brought in over it; free: so are the skills
const PLAN = 'poe2plan';
function keepPlan() {
  if (S.noPersist || !S.planReady) return;
  try {
    if (!S.plan) localStorage.removeItem(PLAN);
    else localStorage.setItem(PLAN, JSON.stringify({ slug: S.plan.b.slug, i: S.plan.i, step: S.plan.b.stages[S.plan.i].title, own: !guideTree(), free: !!S.skills && !S.skills.G.build, ...(S.jewelsOut && S.jewelsOut.size ? { out: [...S.jewelsOut] } : {}) }));
  } catch { /* storage full: said when the tree is kept */ }
}
async function reopenPlan() {
  S.planReady = true;
  let p = null; try { p = JSON.parse(localStorage.getItem(PLAN) || 'null'); } catch { /* none */ }
  if (!p || !S.builds.some((b) => b.slug === p.slug)) return;
  const b = await readBuild(p.slug);
  // (remade since, and its steps are others now: then only the tree is kept, as before)
  // (a tree brought in over the guide may be another class's: a synced Ranger over a Sorceress guide lost the guide at every start, 27 Dec 2026)
  if (!b || !b.stages[p.i] || b.stages[p.i].title !== p.step || (S.model.cls.name !== b.class && !p.own)) return;
  await pickBuild(p.slug, p.i, p);
  if (S.extras) S.extras.restate();
}
function setMode(mode) {
  S.mode = mode;
  document.body.dataset.mode = mode;
  // the game's weapon-set change gives the tree a brief flash
  for (const d of S.drawn || []) if (S.eff.get(d.n.id) === mode && mode) S.fx.push({ x: d.n.x, y: d.n.y, r: d.r, t: performance.now() });
  updateHud();
}

// ---------------------------------------------------------------------------------- HUD
function sprite(el, key, cssScale = 1 / K4) {
  const at = uiAt(key); if (!at) return;
  const [x, y, w, h] = at, [W, H] = S.art.ui.size, k = cssScale;
  el.style.backgroundImage = `url(art/${S.art.ui.file})`;
  el.style.backgroundSize = `${W * k}px ${H * k}px`;
  el.style.backgroundPosition = `${-x * k}px ${-y * k}px`;
  el.style.width = `${w * k}px`; el.style.height = `${h * k}px`;
}
function buildHud() {
  const cs = $('#class'), as = $('#asc');
  cs.innerHTML = S.tree.classes.map((c) => `<option>${c.name}</option>`).join('');
  cs.onchange = () => { if (confirmLose()) { S.model.setClass(cs.value, null); stopReading(); S.planned = null; /* (a guide still being read does not land over it; the route of a planned tree was the old class's) */ if (S.plan) pickBuild(''); persist(); classChanged(true); } else cs.value = S.model.cls.name; };
  as.onchange = () => {
    stopReading();
    const was = S.model.unconnected([]).length, had = [...S.model.alloc.keys()].filter((id) => { const x = S.model.nodes.get(id); return x && x.asc && x.kind !== 'ascstart'; }).length;
    S.model.setAscendancy(as.value || null); persist(); classChanged(false, true);
    // (a Pathfinder's second start, an Oracle's hidden passives: 136 passives stood on nothing with no word, 23 Dec 2026)
    const n = S.model.unconnected([]).length - was;
    if (n > 0) toast(`${n} passive${n > 1 ? 's' : ''} only joined up through the ascendancy you left: Undo (Ctrl+Z) brings it back`);
    else if (had) toast(`${had} ascendancy passive${had > 1 ? 's' : ''} came off: Undo (Ctrl+Z) brings ${had > 1 ? 'them' : 'it'} back`);
  };
  $('#set1').onclick = () => setMode(S.mode === 1 ? 0 : 1);
  $('#set2').onclick = () => setMode(S.mode === 2 ? 0 : 2);
  $('#set3').onclick = () => setMode(S.mode === 3 ? 0 : 3);
  $('#apply').onclick = applyChanges;
  $('#cancel').onclick = cancelChanges;
  $('#reset').onclick = () => { if (confirm('Reset all passives?')) { S.model.resetAll(); persist(); changed(); } };
  // (typed over or cleared, the word lit in the list went on being lit, and the next click on it only put it out: 26 Dec 2026)
  const unlit = () => $('#filterPanel').querySelectorAll('.on').forEach((x) => x.classList.remove('on'));
  $('#search').oninput = (e) => { unlit(); runSearch(e.target.value); };
  $('#zoom').oninput = (e) => { const f = e.target.value / 100; zoomTo(ZMIN * Math.pow(ZMAX / ZMIN, f)); };
  $('#clearSearch').onclick = () => { unlit(); $('#search').value = ''; runSearch(''); };
  sprite($('#panelPoints'), 'PassiveTreePanelTop');
  sprite($('#set1'), 'PassiveTreePanelSetNormal'); sprite($('#set2'), 'PassiveTreePanelSetNormal'); sprite($('#set3'), 'PassiveTreePanelSetNormal');
  sprite($('#panelAsc'), 'AscendancyPassiveTreePanelTop');
  sprite($('#applyBar'), 'PassiveTreePopupApply', 0.62);
  sprite($('#panelBot'), 'PassiveTreePanelBot');
  // the game's own keyword list (PassiveSkillFilterOptions): click one to search for it
  const groups = {};
  for (const f of S.tree.filters) (groups[f.group] ||= []).push(f);
  $('#filterPanel').innerHTML = Object.entries(groups).map(([g, list]) => `<h4>${esc(g)}</h4>` + list.map((f) => `<span data-m="${esc(f.match)}">${esc(f.name)}</span>`).join('')).join('');
  $('#filterPanel').onclick = (e) => {
    const m = e.target.dataset && e.target.dataset.m; if (!m) return;
    const on = e.target.classList.contains('on');
    $('#filterPanel').querySelectorAll('.on').forEach((x) => x.classList.remove('on'));
    if (!on) e.target.classList.add('on');
    $('#search').value = on ? '' : m.replace(/\\b|\?/g, ''); runSearch($('#search').value, on ? '' : m);
  };
  $('#filterBtn').onclick = () => $('#filterPanel').classList.toggle('show');
  // on a short window these open below its edge, and the button seemed to do nothing: the column rolls to them (27 Dec 2026)
  const opens = { filterBtn: '#filterPanel', savesBtn: '#savesPanel', totalsBtn: '#totalsPanel', importBtn: '#importPanel', exportBtn: '#importPanel' };
  $('#right').addEventListener('click', (e) => {
    const b = e.target.closest('button'), p = b && opens[b.id] && $(opens[b.id]);
    if (p) setTimeout(() => {
      if (!p.classList.contains('show')) return;
      const r = $('#right'); r.classList.toggle('scrolls', r.getBoundingClientRect().top + r.scrollHeight > innerHeight + 1);      // (as extras.js columnFits, which comes later)
      p.scrollIntoView({ block: 'nearest' });
    }, 60);
  });
  // the in-game overlay's button: only in the program (its window and the game's log are the program's)
  fetch('overlay-status').then((r) => (r.ok ? r.json() : null)).then((o) => {
    if (!o || !o.ok) return;
    const b = $('#ovBtn'), label = (x) => { if (x && x.ok) b.textContent = 'Overlay: ' + (x.shown ? 'on' : 'off'); };
    b.style.display = ''; label(o);
    // how to turn it on, beside the build window, until it is closed (28 Dec 2026)
    const note = $('#ovNote'); let shut = ''; try { shut = localStorage.getItem('poe2ovNoteShut') || ''; } catch { /* shown */ }
    note.classList.toggle('show', shut !== 'off'); $('#ovNoteX').onclick = () => { note.classList.remove('show'); try { localStorage.setItem('poe2ovNoteShut', 'off'); } catch { /* back next time */ } };
    b.onclick = () => fetch('overlay?act=toggle', { method: 'POST', body: '' }).then((r) => r.json()).then(label);
    addEventListener('focus', () => fetch('overlay-status').then((r) => r.json()).then(label).catch(() => {}));
  }).catch(() => {});
  $('#soundBtn').onclick = () => { S.mute = !S.mute; try { localStorage.setItem('poe2mute', S.mute ? '1' : ''); } catch { /* storage full: until the page is left */ } $('#soundBtn').textContent = 'Sound: ' + (S.mute ? 'off' : 'on'); };
  S.mute = !!localStorage.getItem('poe2mute'); $('#soundBtn').textContent = 'Sound: ' + (S.mute ? 'off' : 'on');
}
function confirmLose() { return S.model.eff().size === 0 || confirm('Changing class clears the allocated passives. Continue?'); }
async function classChanged(move, keepView) {
  const m = S.model;
  $('#class').value = m.cls.name;
  $('#asc').innerHTML = '<option value="">No ascendancy</option>' + m.cls.ascendancies.map((a) => `<option value="${a.id}">${a.name}</option>`).join('');
  $('#asc').value = m.asc ? m.asc.id : '';
  if (S.skills) S.skills.setClass(m.cls.name);
  if (S.builds && S.builds.length) fillBuildList();       // the chosen class's builds move to the top of the list
  if (BOX) BOX.draw();
  if (S.search) runSearch($('#search').value, S.searchRx);            // (another class or ascendancy shows other passives: the count and marks again)
  S.dirty = true;
  if (!keepView) focusClass(!move);
  if (move) zoomTo(0.2);
}
function updateHud() {
  const m = S.model, c = m.counts();
  $('#ptsSkill').textContent = c.left;
  $('#ptsSet1').textContent = `${c.left1} (${c.setCap})`;
  $('#ptsSet2').textContent = `${c.left2} (${c.setCap})`;
  // the third set: only with Manifold Master taken (or while a tree still has passives in it)
  const three = c.third || c.s3 > 0;
  $('#set3').style.display = three ? '' : 'none';
  $('#ptsSet3').textContent = `${c.left3} (${c.third ? c.setCap : 0})`;
  if (!three && S.mode === 3) setMode(0);
  $('#ptsAsc').textContent = m.asc ? c.ascLeft : '-';
  $('#used').textContent = `${c.g + c.set} of ${c.total} used`;
  sprite($('#set1'), S.mode === 1 ? 'PassiveTreePanelSetActive' : 'PassiveTreePanelSetNormal');
  sprite($('#set2'), S.mode === 2 ? 'PassiveTreePanelSetActive' : 'PassiveTreePanelSetNormal');
  sprite($('#set3'), S.mode === 3 ? 'PassiveTreePanelSetActive' : 'PassiveTreePanelSetNormal');
  $('#applyBar').classList.toggle('show', m.dirty);
  const add = [...m.pendingAdd.keys()].filter((id) => !m.alloc.has(id)).length;
  $('#applyText').textContent = m.dirty ? `${add ? add + ' to allocate' : ''}${add && m.pendingRemove.size ? ', ' : ''}${m.pendingRemove.size ? m.pendingRemove.size + ' to refund' : ''}` || 'Changes pending' : '';
  updateZoomBar();
  if (S.extras) S.extras.hud();
}
function updateZoomBar() {
  const s = S.target ? S.target.scale : S.cam.scale;
  $('#zoom').value = Math.round(100 * Math.log(s / ZMIN) / Math.log(ZMAX / ZMIN));
}
// The page reads its builds, art and sounds as they are needed. If the small program that serves them stops (its window
// was closed, or the Claude app's browser pane was), a build would not load and the Skills and Gemcutting windows would
// come up empty with nothing to say why. So ask it every few seconds whether it is still there, and say so when it is not.
function watchServer() {
  const el = document.createElement('div'); el.id = 'offline';
  el.innerHTML = '<b>This page has lost the program that feeds it its files.</b><br>Builds, skills and the Gemcutting window will be empty until it is back. ' +
    'Close the program and start it again. This message goes away by itself if it comes back; then press F5 to reload.';
  document.body.appendChild(el);
  const check = async () => {
    if (document.hidden) return;         // (asked when the window is looked at again)
    let ok = false;
    try { ok = (await fetch('data/sounds.json', { method: 'HEAD', cache: 'no-store' })).ok; } catch { ok = false; }
    el.classList.toggle('show', !ok);
  };
  setInterval(check, 4000);
  window.addEventListener('focus', check);
}
// the saves were read back from the program's second copy (app/server/saves_copy.js): said once, until it is closed
function saidBack() {
  const [t, some] = (localStorage.getItem('poe2copyBack') || '').split('|'), at = +t; if (!at) return;
  localStorage.removeItem('poe2copyBack');
  const el = document.createElement('div'), x = document.createElement('button'), when = new Date(at).toLocaleString('en-US', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
  el.id = 'backNote'; x.textContent = 'OK'; x.onclick = () => el.remove();
  // (some: an older state was there still, as after a power cut)
  el.innerHTML = some ? `<b>Your newest changes were put back from the second copy.</b><br>The program stopped before they were on the disk, or its own storage was damaged. Your tree, saves, gear and settings are as they were on ${when}.<br>`
    : `<b>Your saves were put back from the second copy.</b><br>The program's own storage on this PC was damaged or lost. Your tree, saves, gear and settings are as they were on ${when}. Anything newer than that is gone.<br>`;
  el.appendChild(x); document.body.appendChild(el);
}
let BOX = null;              // the build box on the left (build_browser.js)
let toastTimer = 0;
function toast(text) {
  const t = $('#toast'); t.textContent = text; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), Math.max(2200, 700 + String(text).length * 60));      // (long enough to read it)
}

// search: every word must appear in the node's name or stats (as the in-game search box does)
// (since patch 1.0 the game's own word list has patterns, "\\bfire\\b|\\bfiery\\b", as its search box takes them: read as plain letters,
// Fire, Bow, Shock and the three attributes found nothing, 26 Dec 2026. The box shows the plain words, S.searchRx holds the pattern)
function runSearch(text, pattern = '') {
  S.search = plain(text.trim());
  S.matches = new Set();
  let rx = null; try { if (pattern.includes('\\')) rx = new RegExp(pattern, 'i'); } catch { /* read as words */ }
  S.searchRx = pattern;
  if (S.search.length >= 2) {
    // "a|b" means either (the game's keyword list uses it: "evade|evasion"); words within one side must all appear
    const alts = S.search.split('|').map((a) => a.trim().split(/\s+/).filter(Boolean)).filter((a) => a.length);
    for (const n of S.tree.nodes) {
      if (!S.model.visible(n) || n.kind === 'mastery' || n.kind === 'start') continue;
      const v = S.model.view(n), hay = plain(v.name + ' ' + v.stats.join(' '));
      if (rx ? rx.test(hay) : alts.some((words) => words.every((w) => hay.includes(w)))) S.matches.add(n.id);
    }
  }
  $('#searchCount').textContent = S.search.length >= 2 ? `${S.matches.size} found` : '';
}

// ---------------------------------------------------------------------------------- sounds
// The game's own passive-screen sounds (tools/export_tree_sounds.py). Which one plays comes from the
// game's tables: a keystone and a jewel socket have their own, a notable plays its cluster type's.
const audioCache = {};
function play(file, volume = 0.6) {
  if (!file || S.mute) return;
  try {
    // a few players per sound, reused in turn (a new one for every play piles up until the browser refuses more)
    const pool = (audioCache[file] ||= { list: [], n: 0 });
    const k = pool.n++ % 4;
    const a = (pool.list[k] ||= new Audio('sounds/' + file));
    a.pause(); a.currentTime = 0; a.volume = volume; a.play().catch(() => {});
  } catch { /* no sound is fine */ }
}
function nodeSound(n) {
  const s = S.sounds; if (!s) return null;
  if (n.kind === 'keystone') return s.keystone;
  if (n.kind === 'jewel') return s.jewel;
  if (n.kind === 'notable' && n.mgroup && s.mastery[n.mgroup]) return s.mastery[n.mgroup];
  return s.node;
}
// ---------------------------------------------------------------------------------- tooltip
// one sprite from the game's UI sheet as an image the page's CSS can use
const urlCache = {};
function spriteURL(key) {
  if (urlCache[key]) return urlCache[key];
  const at = uiAt(key); if (!at || !S.uiImg) return '';
  const c = document.createElement('canvas'); c.width = at[2]; c.height = at[3];
  c.getContext('2d').drawImage(S.uiImg, at[0], at[1], at[2], at[3], 0, 0, at[2], at[3]);
  return (urlCache[key] = c.toDataURL());
}
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function tipHtml(hit) {
  const m = S.model, n = hit.n, v = m.view(n), eff = m.eff();
  const kind = n.kind === 'ascstart' ? 'notable' : n.kind;
  const stats = v.stats.map((s) => `<div class="stat">${esc(s).replace(/(\+?-?\d+(?:\.\d+)?%?)/g, '<b>$1</b>')}</div>`).join('');
  const fk = uiAt(`header/${frameKey(n)}/Left`) ? frameKey(n) : (n.kind === 'keystone' ? 'CharacterKeystone' : n.kind === 'notable' ? 'CharacterNotable' : 'CharacterSmall');
  const art = ['Left', 'Middle', 'Right'].map((p, i) => `--h${'lmr'[i]}:url(${spriteURL(`header/${fk}/${p}`)})`).join(';');
  let h = `<div class="tipHead ${kind}${n.asc ? ' asc' : ''}" style="${art}"><span>${esc(v.name)}</span></div><div class="tipBody">`;
  if (n.kind === 'attribute' && !m.attr.has(n.id)) h += '<div class="stat"><b>+5</b> to Strength, Dexterity or Intelligence (your choice)</div>';
  else h += stats;
  if (n.flavour) h += `<div class="flavour">${esc(n.flavour).replace(/\n/g, '<br>')}</div>`;
  if (n.recipe) h += `<div class="recipe">Anoint: ${n.recipe.map(esc).join(' + ')}</div>`;
  const mode = eff.get(n.id);
  if (eff.has(n.id) && mode) h += `<div class="set s${mode}">Weapon Set ${SET_NAME[mode]}</div>`;
  if (S.hoverPath && S.hoverPath.nodes.length) {
    const why = m.cannotAfford(S.hoverPath), k = S.hoverPath.nodes.reduce((t, id) => t + m.cost(m.nodes.get(id)), 0);
    h += `<div class="hint ${why ? 'bad' : ''}">${why || `${k ? `${k} point${k > 1 ? 's' : ''}` : 'Free'} to allocate${S.mode ? ' (Weapon Set ' + SET_NAME[S.mode] + ')' : ''}`}</div>`;
  } else if (S.hoverPath && S.hoverPath.convert.length) {      // (a click on it did this with nothing said, 24 Dec 2026)
    const why = m.cannotAfford(S.hoverPath);
    h += `<div class="hint ${why ? 'bad' : ''}">${why || `Click: always on, not only in Weapon Set ${SET_NAME[mode]}`}</div>`;
  } else if (m.pendingAdd.has(n.id)) h += '<div class="hint">Not applied yet</div>';
  else if (m.pendingRemove.has(n.id)) h += '<div class="hint bad">Will be refunded</div>';
  else if (m.inZone(n) && !eff.has(n.id)) h += `<div class="hint">${m.zones.length ? 'In a jewel\'s area' : 'Near a keystone you have (Entwined Realities)'}: can be allocated with no path</div>`;
  if (n.kind === 'jewel' && guideTree() && S.jewelInfo && S.jewelInfo.get(n.id)) { const ji = S.jewelInfo.get(n.id); h += `<div class="recipe">Jewel in the build: ${esc(ji.name)}${ji.lines.length ? '<br>' + ji.lines.map(esc).join('<br>') : ''}</div>`; }
  if (n.kind === 'jewel' && S.jewels) h += S.jewels.tip(n.id);
  if (n.unlockedBy && !eff.has(n.id)) {
    const need = m.lockedBy(n, eff);
    h += `<div class="hint ${need.length ? 'bad' : ''}">${need.length ? 'Locked: needs ' : 'Unlocked by '}${(need.length ? need : n.unlockedBy).map((id) => esc(m.lockName(id))).join(', ')}</div>`;
  }
  if (n.kind === 'keystone' && m.zones.some((z) => z.node === n.id)) h += '<div class="hint">From Nothing is set to this keystone</div>';
  if (m.granted.has(n.id)) h += '<div class="hint">Granted by an anoint or a jewel (no path, no point)</div>';
  else if (n.anointOnly) h += '<div class="hint">Only from an anointment (Alt+click)</div>';
  if (S.planned && S.planned.has(n.id) && !eff.has(n.id)) h += `<div class="hint plan">In the build's route${S.planned.get(n.id) ? ' (Weapon Set ' + SET_NAME[S.planned.get(n.id)] + ')' : ''}</div>`;
  // with the Calculate panel open: what allocating or refunding this passive changes, in the calculator's numbers
  if (S.calc && n.kind !== 'mastery') h += S.calc.tipDiff(n, S.hoverPath, () => { if (S.hover && S.hover.n.id === n.id) refreshTip(); });
  return h + '</div>';
}
function showTip(hit, ev) { const t = $('#tip'); t.innerHTML = tipHtml(hit); t.classList.add('show'); if (ev) moveTip(ev); }
function refreshTip() { if (S.hover) $('#tip').innerHTML = tipHtml(S.hover); }
function hideTip() { $('#tip').classList.remove('show'); }
function moveTip(ev) {
  const t = $('#tip'), pad = 18, w = t.offsetWidth, h = t.offsetHeight;
  let x = ev.clientX + pad, y = ev.clientY + pad;
  if (x + w > innerWidth - 8) x = Math.max(8, ev.clientX - w - pad);
  if (y + h > innerHeight - 8) y = Math.max(8, innerHeight - h - 8);
  t.style.left = x + 'px'; t.style.top = y + 'px';
}

// ---------------------------------------------------------------------------------- attribute choice
// just under its passive; over it when there is no room, and never past the window's edge (27 Dec 2026: only the "pick one" box kept to
// the window; an attribute near the bottom had its three buttons out of sight)
function placePopup(p, n, pos) {
  S.popOf = n.id; p.style.left = '0px'; p.style.top = '0px'; p.classList.add('show');
  const box = p.getBoundingClientRect(), r = frameSize(n) / 2 * S.cam.scale + 8, under = pos.y + r;
  const y = under + box.height > innerHeight - 8 && pos.y - r - box.height >= 8 ? pos.y - r - box.height : under;
  const top = Math.max(8, Math.min(y, innerHeight - box.height - 8));
  // clear of a panel open at either side, where there is room (29 Dec 2026: a jewel's box lay over the cross of the skills list)
  let lo = 8, hi = innerWidth - 8;
  for (const e of document.querySelectorAll(SIDE_PANELS)) {
    const b = e.getBoundingClientRect(); if (!b.width || b.bottom < top || b.top > top + box.height) continue;
    if (b.left + b.width / 2 < innerWidth / 2) lo = Math.max(lo, b.right + 8); else hi = Math.min(hi, b.left - 8);
  }
  if (hi - lo < box.width) { lo = 8; hi = innerWidth - 8; }
  p.style.left = Math.max(lo + box.width / 2, Math.min(hi - box.width / 2, pos.x)) + 'px'; p.style.top = top + 'px';
}
const SIDE_PANELS = '#genPanel, #advPanel, #skillList, #buildPanel, #savesPanel, #totalsPanel, #charPanel, #importPanel';
// a panel opened or shut while the box is up: the box makes room again
document.addEventListener('click', (e) => {
  const p = $('#attrPopup'); if (!S.popOf || !p || !p.classList.contains('show') || p.contains(e.target) || e.target.id === 'gl') return;
  setTimeout(() => { const n = S.popOf && S.model && S.model.nodes.get(S.popOf); if (n && p.classList.contains('show')) placePopup(p, n, toScreen(n.x, n.y)); }, 0);
});
function showAttrPopup(n) {
  const p = $('#attrPopup'), m = S.model, pos = toScreen(n.x, n.y);
  p.innerHTML = ATTRS.map((a) => `<button data-a="${a}" class="${m.attr.get(n.id) === a ? 'on' : ''}" style="--c:${ATTR_COLOUR[a]}"><i></i>+5 ${a}</button>`).join('');
  placePopup(p, n, pos);
  p.querySelectorAll('button').forEach((b) => { b.onclick = () => { m.keepPicks(); m.attr.set(n.id, b.dataset.a); m.lastAttr = b.dataset.a; if (!m.dirty) persist(); hideAttrPopup(); changed(); }; });
}
// a "pick one effect" passive (Lessons in War, Implanted Gems, the tattoos): its options (23 Dec 2026: only a guide's own pick
// could be shown, in a tree of your own none could be made)
function showChoicePopup(n) {
  const p = $('#attrPopup'), m = S.model, pos = toScreen(n.x, n.y);
  p.innerHTML = `<div class="pick">${n.variants.map((v) => `<button data-o="${v.id}" class="${m.choices.get(n.id) === v.id ? 'on' : ''}" style="--c:#c9a86a"><i></i><span><b>${esc(v.name)}</b>${v.stats.map((s) => `<small>${esc(s)}</small>`).join('')}</span></button>`).join('')}</div>`;
  placePopup(p, n, pos);
  p.querySelectorAll('button').forEach((b) => { b.onclick = () => {
    const off = m.setChoice(n.id, +b.dataset.o);
    if (!m.dirty) persist();
    hideAttrPopup(); changed();
    if (off.length) toast(`Taken off, as the other choice opened it: ${off.join(', ')}`);
  }; });
}
function hideAttrPopup() { const p = $('#attrPopup'), back = S.keyAt != null && p.contains(document.activeElement); p.classList.remove('show'); S.ringPreview = null; S.popOf = null; if (back) $('#gl').focus(); }
// a jewel socket: show a radius ring, or put Controlled Metamorphosis in it
function showJewelPopup(n) {
  const p = $('#attrPopup'), m = S.model, pos = toScreen(n.x, n.y), R = S.tree.jewelRadii;
  const cur = m.zones.find((z) => z.kind === 'ring' && z.node === n.id);
  const info = guideTree() && !(S.jewelsOut && S.jewelsOut.has(n.id)) && !m.jewels.has(n.id) && S.jewelInfo && S.jewelInfo.get(n.id);
  p.innerHTML = `<div class="jw">${info ? `<div class="jname">${esc(info.name)}</div>` : ''}<label>Show radius <select id="jwRing"><option value="">off</option>${R.map((r, i) => `<option value="${i}">${r.id.replace(/([a-z])([A-Z])/g, '$1 $2')} (${r.radius})</option>`).join('')}</select></label>`
    + `<label>Controlled Metamorphosis <select id="jwMeta"><option value="-1">none</option>${R.map((r, i) => `<option value="${i}" ${cur && cur.size === i ? 'selected' : ''}>${r.id.replace(/([a-z])([A-Z])/g, '$1 $2')} ring</option>`).join('')}</select></label>`
    + (S.jewels ? S.jewels.html(n) : '') + '</div>';
  placePopup(p, n, pos);
  $('#jwRing').onchange = (e) => { S.ringPreview = e.target.value === '' ? null : { node: n.id, r: R[+e.target.value].radius }; };
  $('#jwMeta').onchange = (e) => {
    const was = m.unconnected([]).length; m.setRing(n.id, +e.target.value); persist(); changed();
    const k = m.unconnected([]).length - was;       // (From Nothing said so, this one did not)
    if (k > 0) toast(`${k} passive${k > 1 ? 's' : ''} no longer join${k > 1 ? '' : 's'} up: only that ring held ${k > 1 ? 'them' : 'it'} up`);
  };
  if (S.jewels) S.jewels.bind(n, showJewelPopup);
}

const shortName = (b) => (b.ascendancy + ': ' + (b.style ? b.style + ' – ' : '') + b.name.replace(/^\[[^\]]*\]\s*/, '')).slice(0, 90);
function fillBuildList() {
  const sel = $('#build'), cur = sel.value, cls = S.model ? S.model.cls.name : null;
  const groups = new Map();
  const order = [];
  for (const c of S.tree.classes) {
    for (const a of [...c.ascendancies.map((x) => x.name), 'No ascendancy']) order.push(c.name + ' · ' + a);
  }
  for (const b of S.builds) {
    const key = b.class + ' · ' + b.ascendancy;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(b);
  }
  const rank = (k) => { const i = order.indexOf(k); return (cls && k.startsWith(cls + ' · ') ? -1000 : 0) + (i < 0 ? 999 : i); };
  const keys = [...groups.keys()].sort((x, y) => rank(x) - rank(y));
  sel.innerHTML = '<option value="">No build</option>' + keys.map((k) => {
    // inside each ascendancy: by style (Bow, Minions, Spells ...), then name; builds with no style last
    const list = groups.get(k).slice().sort((x, y) => (x.style ? 0 : 1) - (y.style ? 0 : 1) || shortName(x).localeCompare(shortName(y)));
    return `<optgroup label="${esc(k.replace(' · No ascendancy', ' (no ascendancy: levelling)') + '  (' + list.length + ')')}">` +
      list.map((b) => `<option value="${b.slug}" title="${esc(b.name)}">${esc(shortName(b))}</option>`).join('') + '</optgroup>';
  }).join('');
  sel.value = cur;
  pickLabel(sel.value);
  if (BOX) BOX.draw();
}
// the list again after an import or a removal (import.js)
// (no answer, or a broken one: the list on the page stays, and of two asked for at once the last one counts. 27 Dec 2026: every build
// went from the list and the picked one lost its name)
let listRun = 0;
const readList = () => fetch('builds/index.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j) => (Array.isArray(j) ? j : null)).catch(() => null);
async function reloadBuilds() {
  const run = ++listRun, list = await readList();
  if (run !== listRun) return;
  if (!list) return toast('The build list could not be read again: press F5 to see what changed');
  S.builds = list;
  fillBuildList();
  dispatchEvent(new Event('poe2builds'));                                                       // the Build check's copy (characters.js)
  try { localStorage.setItem('poe2builds', String(Date.now())); } catch { /* fine */ }             // the overlay's list
}
async function loadBuilds() {
  S.builds = await readList() || [];
  if (!S.builds.length) toast('The list of builds is missing or damaged. Install the program again; your saves stay.');      // (an empty list with no word, 27 Dec 2026)
  fillBuildList();
  const sel = $('#build');
  sel.onchange = () => { closeFilterMenu(); pickBuild(sel.value); };
  $('#stage').onchange = () => { closeFilterMenu(); S.plan.i = +$('#stage').value; applyPlan(); };
  $('#planAlloc').onclick = () => allocatePlan();
  // the Details panel and the loot filter menu take turns (both open run past the window's bottom)
  $('#planInfo').onclick = () => { closeFilterMenu(); $('#skillList').classList.remove('show'); $('#genPanel').classList.remove('show'); $('#advPanel').classList.remove('show'); $('#buildPanel').classList.toggle('show'); fitBuildPanel(); };
  $('#buildPanel').addEventListener('click', (e) => { if (e.target.closest('.bpClose')) $('#buildPanel').classList.remove('show'); });
  $('#skillOpen').onclick = () => { closeFilterMenu(); $('#buildPanel').classList.remove('show'); $('#genPanel').classList.remove('show'); $('#advPanel').classList.remove('show'); $('#skillList').classList.toggle('show'); fitBuildPanel(); };
  $('#skillList').addEventListener('click', (e) => { if (e.target.closest('.bpClose')) $('#skillList').classList.remove('show'); });
  const ro = new ResizeObserver(() => fitBuildPanel());
  for (const id of ['#planBox', '#buildHint', '#lfMenu', '#skillList']) if ($(id)) ro.observe($(id));
  window.addEventListener('resize', fitBuildPanel);
  // on a narrower screen (1280 wide and less) the page's tabs reach over the left and right columns and hid the top of
  // the class portraits (found 2026-11-30): the columns then start under the tabs
  const clearTitle = () => {
    const t = $('#title'), st = document.documentElement.style;
    if (!t || matchMedia('(max-width: 760px)').matches) return;
    const r = t.getBoundingClientRect();
    for (const [id, v, def] of [['#left', '--leftT', 8], ['#right', '--rightT', 6]]) {
      const c = $(id); if (!c) continue;
      const b = c.getBoundingClientRect();
      st.setProperty(v, `${r.left < b.right && r.right > b.left ? Math.round(r.bottom + 6) : def}px`);
    }
    fitBuildPanel();
  };
  clearTitle();
  if (document.fonts) document.fonts.ready.then(clearTitle);   // (the tabs widen once their font has loaded)
  window.addEventListener('resize', clearTitle);
  // the build's loot filter: a menu of the seven strictness levels (filter_menu.js), the stage being looked at suggested
  $('#planFilter').onclick = () => {
    if (!S.plan) return;
    if (filterMenuOpen()) { closeFilterMenu(); return; }
    $('#buildPanel').classList.remove('show'); $('#skillList').classList.remove('show');
    sideLeft();
    openFilterMenu($('#lfMenu'), S.plan.b, S.plan.b.stages[S.plan.i].tier || '');
  };
}
// the build button's label (it stands where the dropdown was): the build picked, as the list names it
function pickLabel(slug) {
  const el = $('#buildPick .lbl'); if (!el) return;
  const b = slug && S.builds.find((x) => x.slug === slug);
  el.textContent = b ? shortName(b) : 'No build: pick one';
  $('#buildPick').title = (b ? b.name + '. ' : '') + 'Click to pick a build: every build with pictures and a short line on each.';
}
let pickRun = 0, reading = false;
// another class or ascendancy pressed while a build is read: that is the last press, and the build does not come in over it (27 Dec 2026)
function stopReading() { if (!reading) return; pickRun++; reading = false; const at = S.plan ? S.plan.b.slug : ''; pickLabel(at); $('#build').value = at; }
// a build's file as the page needs it: a part an older import or a damaged file lacks is empty; one with no steps is no build
// (27 Dec 2026: the page stopped halfway with the old build's details, and did not start again after that)
const readBuild = (slug) => fetch(`builds/${slug}.json`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((b) => {
  if (!b || !Array.isArray(b.stages) || !b.stages.length || !b.stages.every((s) => s && Array.isArray(s.alloc))) return null;
  if (!Array.isArray(b.problems)) b.problems = [];
  for (const s of b.stages) {
    for (const k of ['attr', 'gems', 'gear', 'ascendancyOrder']) if (!Array.isArray(s[k])) s[k] = [];
    for (const g of s.gems) if (!Array.isArray(g.supports)) g.supports = [];
    s.counts ||= { main: 0, set1: 0, set2: 0, ascendancy: 0, granted: 0 };
  }
  return b;
}).catch(() => null);
// back: the page opened again (reopenPlan): the kept tree and skills stay as they are
async function pickBuild(slug, stage, back) {
  const run = ++pickRun;
  S.planReady = true;
  closeFilterMenu();                     // (left open it kept the last build, and saved that one's filter: 25 Dec 2026)
  pickLabel(slug);
  // the in-game overlay follows the build picked here (overlay.js reads it); its own older pick gives way, also while it is closed
  // (not to the page opened again: the overlay's own pick was gone at every start of the program, 26 Dec 2026)
  // (once it is read: one that could not be read took the overlay's build away, 27 Dec 2026)
  const follow = () => { try { if (slug) { localStorage.setItem('poe2pickedBuild', slug); if (!back) localStorage.removeItem('poe2overlayBuild'); } else localStorage.removeItem('poe2pickedBuild'); } catch { /* fine */ } };
  reading = !!slug;
  if (!slug) follow();
  if (!slug) { $('#build').value = ''; S.plan = null; S.treeOf = null; S.jewelsOut = null; if (S.extras) S.extras.record(); keepPlan(); if (S.exporter) S.exporter.reset(); S.planned = null; S.dirty = true; $('#planBox').classList.remove('on'); $('#buildPanel').classList.remove('show'); if (S.skills) S.skills.setBuild(null); if (BOX) BOX.drawCards(); if (S.adv) S.adv.refresh(); return; }
  const b = await readBuild(slug);
  if (run !== pickRun) return;           // another build was picked while this one was read: the last pick is the one shown
  reading = false;
  if (!b) { toast('That build could not be read'); pickLabel(S.plan ? S.plan.b.slug : ''); $('#build').value = S.plan ? S.plan.b.slug : ''; return; }
  follow();
  S.plan = { b, i: stage ?? b.stages.length - 1 };
  $('#build').value = slug;
  $('#stage').innerHTML = b.stages.map((s, i) => `<option value="${i}">${esc(StepLevels.shown(s))}</option>`).join('');
  $('#stage').value = S.plan.i;
  $('#planBox').classList.add('on');
  applyPlan(back);
  if (BOX) BOX.drawCards();
}
// the ascendancy to show a build as: a build keeps the tree its passives sit on (ascId: the Lich's for an Abyssal Lich,
// which is the Lich's tree with some passives swapped), so where its ascendancy's name is one built on that tree, that
// one (the audit, 13 Dec 2026: the Abyssal Lich build was shown with the Lich's passives)
function planAsc(b) {
  const c = S.tree.classes.find((x) => x.name === b.class);
  const a = c && c.ascendancies.find((x) => x.name === b.ascendancy && (x.base || x.id) === b.ascId);
  return a ? a.id : b.ascId;
}
function applyPlan(back) {
  const { b, i } = S.plan, st = b.stages[i], m = S.model, waiting = !back && m.dirty;
  if (!back && (m.cls.name !== b.class || (m.asc ? m.asc.id : null) !== planAsc(b))) {
    m.setClass(b.class, planAsc(b)); classChanged(true);      // (kept once its tree is in: the empty one was a step of Undo, 26 Dec 2026)
  }
  S.planned = null;

  S.jewelInfo = new Map((st.jewels || []).map((j) => [j.node, { name: j.name || j.jewel, lines: (j.lines || j.mods || []).filter(Boolean).flatMap((x) => String(x).split('\n')) }]));
  S.jewelsOut = new Set(back && Array.isArray(back.out) ? back.out : []);      // sockets of the guide's emptied by hand (jewels.js)
  if (!back) allocatePlan(true); else if (!back.own) S.treeOf = `${b.slug}|${i}`;
  renderBuildPanel();
  if (S.skills) { S.skills.setBuild(b, i); if (back && back.free) S.skills.freeAgain(); }
  if (S.extras) S.extras.restate();
  if (!back) keepPlan();                 // (opened again: another window may have picked a newer one meanwhile, 28 Dec 2026)
  if (S.exporter) S.exporter.reset();
  if (S.adv) S.adv.refresh();
  if (waiting) toast('The changes you had not applied are gone. Press Apply before you pick another step or build, and Undo can bring them back');
}
// the tree on the page is the picked step's (changed by hand or not), not one brought in over it
const guideTree = () => !!S.plan && S.treeOf === `${S.plan.b.slug}|${S.plan.i}`;
// the socket a guide's From Nothing sits in, for its area (model.js socketOf)
const fromSocket = (z, st) => { const j = z.kind === 'fromNothing' && (st.jewels || []).find((x) => /from.nothing/i.test(`${x.name || ''} ${x.jewel || ''}`) && x.node); return j ? { by: j.node } : {}; };
// and those of a jewel that opens another class's start
const startSockets = (st) => { const on = new Set(st.alloc.map(([id]) => id)); return (st.jewels || []).filter((j) => /split.personality/i.test(`${j.name || ''} ${j.jewel || ''}`) && on.has(j.node)).map((j) => j.node); };
// a step's tree as the page loads it (the Build check asks the same of a step not put on the page yet, 28 Dec 2026)
S.stepTree = (b, st) => ({ cls: b.class, asc: planAsc(b), alloc: st.alloc, attr: st.attr, granted: st.granted || [], zones: (st.zones || []).map((z) => ({ ...z, ...fromSocket(z, st) })), starts: st.starts || [], startsBy: startSockets(st), choices: st.choices || {} });
function allocatePlan(quiet) {
  if (!S.plan) return;
  const { b, i } = S.plan, st = b.stages[i];
  S.treeOf = `${b.slug}|${i}`;          // whose tree is on the page: its jewels are in its sockets (extras.js guideJewels)
  S.jewelsOut = new Set();                    // (all of them: Allocate left out one taken out by hand, 27 Dec 2026)
  S.model.load(S.stepTree(b, st));
  if (!S.model.connectedWithout([])) toast(`Some of this stage does not connect on the ${patchName()} tree`);
  persist(); S.dirty = true; classChanged(false, true);
  if (S.adv && !quiet) S.adv.refresh();        // (applyPlan refreshes it once, after the skills are set)
}
// How the build works (data/explain.json, written per build: tools/build_explain.py), loaded once
let EXPLAIN = null;
fetch('data/explain.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).then((j) => { EXPLAIN = j; if (S.plan) renderBuildPanel(); }).catch(() => { EXPLAIN = {}; });
// the words the explanation and the skills list name (passives, gems, items, game keywords) get hover pop-ups (term_tips.js);
// the gear list needs the item data and pictures: draw again once they are here
Promise.all([loadTerms(), loadArt()]).then(() => { if (S.plan) renderBuildPanel(); });
const SLOT_NAME = { mainhand: 'Main hand', offhand: 'Off hand', helmet: 'Helmet', body: 'Body armour', gloves: 'Gloves', boots: 'Boots', amulet: 'Amulet',
  leftring: 'Left ring', rightring: 'Right ring', extraring: 'Extra ring', belt: 'Belt', flask1: 'Life flask', flask2: 'Mana flask',
  charm1: 'Charm 1', charm2: 'Charm 2', charm3: 'Charm 3', charm4: 'Charm 4', charm5: 'Charm 5', charm6: 'Charm 6', charm: 'Charm',
  coin1: 'First coin', coin2: 'Second coin', rune1: 'Rune on the body: helmet socket', rune2: 'Rune on the body: body armour socket', rune3: 'Rune on the body: body armour socket',
  rune4: 'Rune on the body: gloves socket', rune5: 'Rune on the body: boots socket', flask: 'Flask', ring: 'Ring', weapon: 'Weapon',
  arm1: 'Arm 1', arm2: 'Arm 2', leg1: 'Leg 1', leg2: 'Leg 2',      // (Transcendent Limbs)
  weapon1: 'Main hand', weapon2: 'Off hand', ring1: 'Left ring', ring2: 'Right ring', ring3: 'Extra ring', quiver: 'Quiver', shield: 'Shield', focus: 'Focus' };
// the ascendancy order as numbered steps, like the skills and gear: each passive's own icon from the tree art, its name
// (a hover word), and what it does underneath
function ascSteps(names, b) {
  const nodes = Array.isArray(S.tree.nodes) ? S.tree.nodes : Object.values(S.tree.nodes);
  const asc = S.tree.classes.flatMap((c) => c.ascendancies).find((a) => a.id === b.ascId || a.name === b.ascendancy);
  const ids = new Set([asc && asc.id, asc && asc.base].filter(Boolean));
  return names.map((nm, k) => {
    // (one of the effects of a "pick one" passive, Choice of Power: it stood there with no picture and no text, 28 Dec 2026)
    const pick = nodes.flatMap((x) => (x.asc && (!ids.size || ids.has(x.asc)) && x.variants) || []).find((v) => v.name === nm);
    const n = nodes.find((x) => x.name === nm && x.asc && (!ids.size || ids.has(x.asc))) || pick || nodes.find((x) => x.name === nm && x.asc);
    let icon = '';
    const at = n && (S.art.icons.at[(n.icon || '').toLowerCase()] || (n === pick && S.art.icons.at[(nodes.find((x) => (x.variants || []).includes(n)).icon || '').toLowerCase()]));
    if (at) {
      const px = 30, kk = px / at[2];
      icon = `<span class="bpAscIcon" style="width:${px}px;height:${px}px;background:url(art/${S.art.icons.file}) -${at[0] * kk}px -${at[1] * kk}px / ${S.art.icons.size[0] * kk}px auto no-repeat"></span>`;
    }
    const stats = n && n.stats && n.stats.length ? `<div class="bpAscStats">${n.stats.map(esc).join('<br>')}</div>` : '';
    return `<li class="bpAsc"><div class="bpAscName"><span class="bpAscNum">${k + 1}</span>${icon}${word(nm)}</div>${stats}</li>`;
  }).join('');
}
function slotName(s) {
  const js = /^(.+?) jewel socket \d+$/i.exec(String(s || ''));            // a jewel in an item's own socket
  if (js) return `Jewel in the ${slotName(js[1]).toLowerCase()}`;
  const two = /^(weapon|ring|coin|rune|arm|leg) ([1-5])\b(.*)$/i.exec(String(s || ''));       // the calculator's names; the coins and the runes on the body
  if (two) return SLOT_NAME[(two[1] + two[2]).toLowerCase()] + (two[1].toLowerCase() === 'weapon' && /set 3|swap/i.test(two[3]) ? (/swap/i.test(two[3]) ? ' (Weapon Set II)' : ' (Weapon Set III)') : '');
  const m = String(s || '').match(/^(\w+)\s*(\(.*\))?/);
  return m ? (SLOT_NAME[m[1].toLowerCase()] || m[1]) + (m[2] ? ' ' + m[2] : '') : '';
}
function explainHtml(slug) {
  const e = EXPLAIN && EXPLAIN[slug];
  if (!e) return '';
  const p = (t) => mark(esc(t));
  return `<div class="explain">${bpBox('How it works', `<p>${p(e.works)}</p>`)}${e.synergy ? bpBox('Why it works', `<p>${p(e.synergy)}</p>`) : ''}${e.plays ? bpBox('How it plays', `<p>${p(e.plays)}</p>`) : ''}${e.watch ? bpBox('Watch out for', `<p>${p(e.watch)}</p>`) : ''}</div>`;
}
const bpBox = (title, body, say = '', cls = '') => `<section class="ckBox${cls && ' ' + cls}"><div class="ckTop"><h4>${title}</h4>${say ? `<b class="ckSay">${say}</b>` : ''}</div>${body}</section>`;
// a loot filter made for this build (build_filter.js, on the Loot Filter page); the stage shown here is suggested
function lootFilterLinks(b, st) {
  const tier = st.tier || '';
  const now = /^Level /.test(tier) ? 'levelling' : /^Early/.test(tier) ? 'early' : 'late';
  const link = (k, n) => `<a href="filter.html?build=${encodeURIComponent(b.slug)}&stage=${k}" target="poe2filter" title="Opens the Loot Filter page with a filter made for this build: check it, then Save into the game"${k === now ? ' style="font-weight:bold"' : ''}>${n}</a>`;
  return `<p class="lfLink">Loot filter for this build: ${link('levelling', 'Levelling')} &middot; ${link('early', 'Early maps')} &middot; ${link('late', 'Late maps')}</p>`;
}
function renderBuildPanel() {
  const { b, i } = S.plan, st = b.stages[i], c = st.counts;
  // each skill on its own line with its icon; its supports underneath, smaller, each with a socket dot in its gem colour
  const gems = st.gems.map((g) => {
    const s = gemBits(g.skill);
    const sup = g.supports.map((n) => `<span class="sup"><i class="dot c-${gemBits(n).colour}"></i>${word(n)}</span>`).join('');

    const shown = String(g.skill || '').replace(/^(Companion|Spectre): \{0\}$/, '$1 (the guide does not say which)');
    return `<li class="bpGem"><div class="bpGemName">${s.icon}${word(shown)}</div>${sup ? `<div class="bpGemSup">${sup}</div>` : ''}</li>`;
  }).join('');
  // each gear piece in its own box like the skills: its picture and name in its rarity's colour; its slot and the item
  // link underneath; its runes below that. Point at it for its full stats (items.js)
  const till = (StepLevels.step(st.title) || {}).to || 100;
  const pieces = (list, data) => list.map((g, k) => {
    const L = S.items ? S.items.look(g) : { uname: g.name, baseName: g.name, rarity: g.unique ? 'unique' : 'rare' };
    const name = g.unique ? L.uname || g.name : g.name;
    const runes = (g.runes || []).map((r) => (/-/.test(r) && !/\s/.test(r) ? r.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : r));
    // (many guides show one set of gear in every step: a level 60 flask in "Level 1 to 15", and nothing said so, 29 Dec 2026)
    const need = data === 'gear' ? (((L.u && L.u.req) || (L.base && L.base.req) || {}).level || 0) : 0;
    return `<li class="bpItem r-${L.rarity}" data-${data}="${k}"><div class="bpItemName">${thumb(30, g.unique ? name : '', L.baseName, g.name, String(L.baseName || '').replace(/^(Runemastered|Runeforged|Superior)\s+/, ''))}<b>${esc(name || '')}</b></div>`
      + `<div class="bpItemSub"><span>${esc(slotName(g.slot))}</span>${need > till ? `<span class="bpLater" title="This step ends at level ${till}, and this needs level ${need}: wear something like it until then">from level ${need}</span>` : ''}${g.name ? `<a class="itemLink" href="items.html#${encodeURIComponent(name + (L.baseName && L.baseName !== name ? '|' + L.baseName : ''))}" target="poe2items" title="Open ${esc(name)} on the Items page: where to find it, how it works">item info</a>` : ''}</div>`
      + (runes.length ? `<div class="bpItemRunes">${runes.map((r) => `<span class="sup"><i class="dot c-rune"></i>${word(r)}</span>`).join('')}</div>` : '') + '</li>';
  }).join('');
  // what the Squire wears is a list of its own: nothing counts it as yours (26 Dec 2026)
  const gear = pieces(st.gear, 'gear'), squire = pieces(st.squireGear || [], 'squire');
  $('#buildPanel').style.overflowWrap = 'break-word';                                          // (a long address in a guide's note ran out of the panel)
  $('#buildPanel').innerHTML = `<button class="bpClose" title="Close the details">&#10005;</button><h3>${esc(b.name)}</h3>
    ${!b.plain && b.guideName && b.guideName !== b.name ? `<p class="note">${b.style ? esc(b.style) + ' &middot; ' : ''}the guide's own title: ${esc(b.guideName)}</p>` : ''}
    <p>${!b.plain && /^https?:/i.test(b.source || '') ? `<a href="${esc(b.source)}" target="_blank" rel="noopener">The guide this comes from</a> &middot; ` : ''}${esc(b.class)} / ${esc(b.ascendancy)} &middot; patch ${b.plain ? b.now || b.patch : b.now ? `${b.now} (the guide was written for ${b.patch}; ${st.insteadOf ? 'this step is made anew' : 'everything here is brought up to date'})` : `${b.patch}${st.insteadOf ? ` (this step is made for ${String(window.poe2Patch).split('.').slice(0, 2).join('.')})` : ''}`}</p>
    <p class="cnt">${c.main} passives, ${c.set1} Weapon Set I, ${c.set2} Weapon Set II, ${c.set3 ? `${c.set3} Weapon Set III, ` : ''}${ascPoints(st)} ascendancy</p>
    ${lootFilterLinks(b, st)}
    ${explainHtml(b.slug)}
    ${st.note ? bpBox('This step', `<p class="note">${esc(StepLevels.say(b.stages, st.note)).replace(/\n/g, '<br>')}</p>`) : ''}
    ${noteBoxes(b)}
    ${st.ascendancyOrder.length ? bpBox('Ascendancy order', `${st.ascendancyOrderNote ? `<p class="note">(${esc(st.ascendancyOrderNote)})</p>` : ''}<ol class="bpAscList">${ascSteps(st.ascendancyOrder, b)}</ol>`, '', 'bk-asc') : ''}
    ${gems ? bpBox('Skills', `<ul>${gems}</ul>`, String(st.gems.length), 'bk-gems') : ''}
    ${gear ? bpBox('Gear', `<ul>${gear}</ul>`, String(st.gear.length), 'bk-gear') : ''}
    ${squire ? bpBox("The Squire's gear", `<p class="note">Your Squire wears this, not you. Its Skills hit with these, and nothing on them counts for you.</p><ul>${squire}</ul>`, '', 'bk-gear') : ''}`;
}
const CHANGED = /^(stage ".*": (?!.*do(es)? not join up).*(redrawn on the|joins? up on the|no longer on the|left out)|stage ".*" left out: |passive points moved: |its (gear had room left|gear on |jewels on |\+5 attribute passives|ascendancy: |ascendancy order: )|attribute passives (with no attribute|chosen for one step)|gems (no longer in the game|renamed in )|Supports (changed: |taken out: |in sockets the guide leaves free: )|support ranks that do not drop yet|"pick one" passives|\d+ of its (Atlas|\d+) trees|the guide's character |skills taken out: |runes 1\.0 took out|Repeated skills: |Trigger gem changed: |the same weapons in both sets: |a tree too small: |[^:]+: [^:]+ taken out: |Changed on )/;
function noteBoxes(b) {
  if (b.plain) return '';
  const box = (cls, name, l) => (l.length ? `<details class="bpProblems${cls}"><summary>${name} <small>(${l.length})</small></summary><div class="bpProblemsBody">${l.map((p) => `<p class="bad">${esc(StepLevels.say(b.stages, p))}</p>`).join('')}</div></details>` : '');
  return box('', 'Notes on this guide', b.problems.filter((p) => !CHANGED.test(p))) + box(' bpChanged', "What we changed from the guide", b.problems.filter((p) => CHANGED.test(p)));
}
// Details and the loot filter menu stand just right of the left column, from just under the page tabs down (index.html)
function sideLeft() {
  const l = $('#left'), t = $('#title'), st = document.documentElement.style;
  if (l) st.setProperty('--sideL', `${Math.round(l.getBoundingClientRect().right + 8)}px`);
  if (t) st.setProperty('--sideT', `${Math.round(t.getBoundingClientRect().bottom + 6)}px`);
}
// the Details panel's height: from its top to the window's bottom, less a margin (inside the phone's drawer: no limit)
function fitBuildPanel() {
  for (const id of ['#buildPanel', '#skillList', '#genPanel', '#advPanel']) {          // (the Skills pop-up the same way, 2026-11-30)
    const p = $(id);
    if (!p || !p.classList.contains('show')) continue;
    sideLeft();
    p.style.maxHeight = `${Math.max(140, window.innerHeight - p.getBoundingClientRect().top - 12)}px`;
  }
}
// centre the view on a set of nodes (default: what is allocated or planned)
function fit(ids, pad = 500) {
  const m = S.model, c = $('#gl');
  const list = (ids || [...m.eff().keys(), ...(S.planned ? S.planned.keys() : [])]).map((id) => m.nodes.get(id)).filter(Boolean);
  if (!list.length) return;
  let x0 = Math.min(...list.map((n) => n.x)), x1 = Math.max(...list.map((n) => n.x)), y0 = Math.min(...list.map((n) => n.y)), y1 = Math.max(...list.map((n) => n.y));
  const root = m.nodes.get(m.root);
  x0 = Math.min(x0, root.x, m.asc ? -1400 : root.x); x1 = Math.max(x1, root.x, m.asc ? 1400 : root.x);
  y0 = Math.min(y0, root.y, m.asc ? -1400 : root.y); y1 = Math.max(y1, root.y, m.asc ? 1400 : root.y);
  S.cam.x = (x0 + x1) / 2; S.cam.y = (y0 + y1) / 2;
  S.cam.scale = Math.min(ZMAX, c.clientWidth / (x1 - x0 + pad * 2), c.clientHeight / (y1 - y0 + pad * 2));
  S.target = null; updateZoomBar();
}

// used by the tools that load builds and take pictures
// the game patch the tree data is from ("1.0.0" reads "1.0"): messages name it rather than a fixed number
function patchName() { return String(window.poe2Patch || '').replace(/\.0$/, '') || 'current'; }
window.poe2 = {click: clickNode, cancel: cancelChanges, 
  async plan(slug, stage, allocate) { await pickBuild(slug, stage); if (allocate) { allocatePlan(); S.planned = null; S.dirty = true; } fit(); return S.plan.b.stages[S.plan.i].title; },
  fit,
  load(build) { S.model.load(build); S.dirty = true; $('#class').value = S.model.cls.name; classChanged(false); },
  view(x, y, scale) { S.cam.x = x; S.cam.y = y; S.cam.scale = scale; S.target = null; },
  state: () => S.model.save(),
  tip: (id) => tipHtml({ n: S.model.nodes.get(id) }),
  // save a picture of every stage of some builds: shots/<slug>__<stage number>.png
  async shootBuilds(from, to) {
    S.noPersist = true;
    const done = [];
    for (const b of S.builds.slice(from, to)) {
      const full = await fetch(`builds/${b.slug}.json`, { cache: 'no-store' }).then((r) => r.json());
      for (let i = 0; i < full.stages.length; i++) {
        await window.poe2.plan(b.slug, i, true);
        const c = S.model.counts();
        await window.poe2.shot(`${b.slug}__${i}`);
        done.push({ slug: b.slug, stage: i, always: c.g, set1: c.s1, set2: c.s2, set3: c.s3, ascendancy: c.asc,
          pointsLeft: c.left, ascLeft: c.ascLeft, connected: S.model.connectedWithout([]),
          loose: S.model.unconnected().map((id) => S.model.view(S.model.nodes.get(id)).name) });
      }
      await fetch('/save?name=' + encodeURIComponent('check_' + b.slug), { method: 'POST', body: JSON.stringify(done.filter((d) => d.slug === b.slug)) });
    }
    return done.length;
  },
  // save the tree as drawn right now to web/tree/shots/<name>.png (needs tools/tree_server.py)
  async shot(name) {
    // draw right now rather than waiting for the next animation frame (none come while the page is hidden)
    S.dirty = true; draw(performance.now());
    if (S.centreLoad) await S.centreLoad;
    S.hover = null; S.matches = S.search ? S.matches : new Set();
    draw(performance.now());
    const blob = await new Promise((r) => $('#gl').toBlob(r, 'image/png'));
    const res = await fetch('/save?name=' + encodeURIComponent(name), { method: 'POST', body: blob });
    return res.text();
  },
};

boot();

// Import a build (the page's button), in the app: the JavaScript twin of tools/import_build.py (its notes list what it

// Build Planner file). The readers are the same as the Python ones, step for step (app/test/parity_builds.js checks

// hidden window of the app itself, a real browser, where the Python tools needed FlareSolverr.
//   run({ site, data, text, remove, get, page }) -> { ok, slugs, builds } | { ok: false, error }
//   get(url) -> the answer's text; page(url) -> a page's HTML once it has loaded (both given by main.js)
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const J = require('./json_ordered');
const rules = require('./tree_rules');
const g2b = require('./guide_to_builds');
const { calcNotes } = require('./calc_notes');
const { trouble, fileTrouble } = require('../trouble');
const { readJson, readReg, writeJson, readText, parseXml, htmlUnescape, uniq, sortedText, isDigit } = require('./util');

class Fail extends Error {}

// a code a website gave: one that cannot be read is said in words
function siteCode(code, site) {
  try { return decode(code); } catch { throw new Fail(`${site} gave no build code for that link (it may have been taken down)`); }
}
function decode(code) {
  code = String(code).replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  // (a build is under 1 MB unpacked: one that unpacks to more than 64 is not a build)
  return zlib.inflateSync(Buffer.from(code + '='.repeat((4 - (code.length % 4)) % 4), 'base64'), { maxOutputLength: 64e6 }).toString('utf8');
}

// with words round it (23 Dec 2026: each was "neither a link nor a code")
const LINK = /(?:https?:\/\/)?(?:www\.)?(?<![\w-])(pobb\.in|poe\.ninja|maxroll\.gg|mobalytics\.gg|pobarchives\.com)(\/[^\s<>"'`)\]]+)/i;
function pasted(text) {
  text = String(text || '').replace(/[\u200b\ufeff]/g, '').trim();
  if (text.startsWith('{')) return text;
  const m = LINK.exec(text);
  return m ? `https://${m[1].toLowerCase()}${m[2]}` : text;
}
function pastedCode(text) {
  if (/%(2[BF]|3D)/i.test(text)) text = text.replace(/%2B/gi, '+').replace(/%2F/gi, '/').replace(/%3D/gi, '=');      // (taken from an address)
  try { return decode(text); } catch (e) {
    const run = (text.match(/[A-Za-z0-9+/_=-]{100,}/g) || []).sort((a, b) => b.length - a.length)[0];
    if (run && run !== text) try { return decode(run); } catch { /* it is broken over lines */ }
    // words before a code that is broken over lines, as a mail or a forum breaks it: from the first piece that starts as every code does
    // (27 Dec 2026: "neither a link nor a code")
    const at = text.search(/(?<![A-Za-z0-9+/_=-])e[AFJN][A-Za-z0-9+/_-]{20,}/);
    if (at < 0) throw e;
    const rest = text.slice(at).replace(/=[^]*$/, '').replace(/[^A-Za-z0-9+/_-]+/g, '');
    return decode(rest.length % 4 === 1 ? rest.slice(0, -1) : rest);
  }
}
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const nowIso = () => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return `${today()}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };

// gems: gems.json's list (without it a buff counts as any skill)
const PLAIN = /\b(?:lvl|lv|levels?|acts?|interlude|campaign|levell?ing|early|mid|late|end|endgame|game|maps?|mapping|cheap|budget|min-?max(?:ed)?|swap|final|default|new|copy|tree|page|passives?|skills?|build|setup|main|set|version|the|of|and|to|for|with|my|no|low|high|white|yellow|red|week|day|start(?:er)?|poe ?2?|part)\b/gi;
// at least two words of its own, besides the class and words any tree is called by
const titleSays = (t, asc) => (t.replace(new RegExp(asc.replace(/[^\w ]/g, '.'), 'gi'), ' ').replace(PLAIN, ' ').match(/\p{L}{3,}/gu) || []).length >= 2;
// a raw file about to be written: what stood there is remembered, and comes back when the import fails (26 Dec 2026: half a page, or the
// sign-in page of a hotel's WiFi, took the place of a guide's good copy)
const fresh = (ctx, name) => {
  const f = path.join(ctx.guides, name);
  if (ctx.was && !ctx.was.has(f)) ctx.was.set(f, fs.existsSync(f) ? fs.readFileSync(f) : null);
  return f;
};
// a planner's answer as data; anything else is said in plain words
function planner(text) {
  let raw = null, data = null;
  try { raw = J.loads(text); data = raw && typeof raw.data === 'string' ? J.loads(raw.data) : raw && raw.data; } catch { raw = null; }
  if (!raw || typeof raw !== 'object') throw new Fail('Maxroll\'s answer was not a planner (your network\'s sign-in page, half an answer, or the site has trouble): try again in a few minutes');
  return { raw, data };
}

// where an import came from, as its name says at the end: off a name that comes back in, or it stood there once more each time a build
// was exported and imported (27 Dec 2026)
const FROM = /(?:\s*\((?:Path of \w+ code|build code|game Build Planner file|pobb\.in|poe\.ninja|Maxroll|Build Archives)\))+$/;
function engTitle(xml, gems = []) {
  const buff = new Set(gems.filter((g) => ['Buff', 'Persistent'].every((t) => (g.tags || []).includes(t))).map((g) => g.name.toLowerCase()));
  const root = parseXml(xml);
  const b = root.find('Build');
  const asc = (b.get('ascendClassName') !== 'None' && b.get('ascendClassName')) || b.get('className') || 'Build';
  let skill = '';
  const skills = root.find('Skills');
  const sets = skills ? skills.findall('SkillSet') : [];
  // (the skill set the code has open: the first is often its levelling one, or empty, 24 Dec 2026)
  const sset = sets.length ? sets.find((s) => s.get('id') === skills.get('activeSkillSet')) || sets[0] : skills;
  if (sset) {
    const main = parseInt(b.get('mainSocketGroup') || '1', 10) - 1;
    const all = sset.findall('Skill');
    const groups = all.filter((s) => s.get('enabled') !== 'false');
    const dps = groups.filter((s) => s.get('includeInFullDPS') === 'true');
    const first = (s) => { const g = s.findall('Gem').find((x) => (x.get('nameSpec') || '') && !x.get('nameSpec').startsWith('[DNT')); return g ? g.get('nameSpec') : ''; };
    const order = dps.concat(main >= 0 && main < all.length ? [all[main]] : [], groups);
    skill = order.map(first).find(Boolean) || '';
    // a buff (Virtuous Barrier, Herald of Ash) is not what a build is about: the skill with the most gems that is not one
    if (buff.has(skill.toLowerCase())) {
      const most = order.filter((s) => first(s) && !buff.has(first(s).toLowerCase())).sort((a, b) => b.findall('Gem').length - a.findall('Gem').length)[0];
      if (most) skill = first(most);
    }
  }
  // the code's own name: that of its only tree, when it says more than "Default" or "Act 3 Tree" (a guide saved from this program has the
  // guide's name there, 26 Dec 2026)
  const specs = root.find('Tree') ? root.find('Tree').findall('Spec') : [], own = specs.length === 1 ? (specs[0].get('title') || '').trim().replace(FROM, '') : '';
  if (own && titleSays(own, asc)) return own.slice(0, 120);
  return [skill, asc, b.get('level') ? `level ${b.get('level')}` : ''].filter(Boolean).join(' ');
}

function saveEng(ctx, xml, url, site) {
  if (!xml.includes('<PathOfBuilding')) throw new Fail('that code does not hold a build');
  if (!xml.includes('<PathOfBuilding2')) throw new Fail('that is a build for the first Path of Exile, not Path of Exile 2');
  const h = crypto.createHash('sha1').update(xml, 'utf8').digest('hex').slice(0, 10);
  let root;
  try { root = parseXml(xml); } catch { throw new Fail('that build code is damaged: part of it is missing. Copy it again, all of it'); }
  const b = root.find('Build');
  if (!b) throw new Fail('that build code holds no build');
  const asc = ((b.get('ascendClassName') !== 'None' && b.get('ascendClassName')) || b.get('className') || 'build').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const doc = { id: `import-${h}`, slug: `import-${asc}-${h}`, url: url || '', site, title: engTitle(xml, readJson(path.join(ctx.site, 'data', 'gems.json')).gems), author: '', date: today(), patch: '', league: '',
    tags: [], video: [], pobb: url && url.includes('pobb.in') ? [url] : [], xml };
  const stem = `_eng_import-${h}`;
  writeJson(fresh(ctx, `${stem}.json`), doc, 0);
  return stem;
}

function saveBuildFile(ctx, j) {
  const tree = readJson(path.join(ctx.site, 'data', 'tree.json'));
  const bySid = new Map(tree.nodes.map((n) => [n.sid, n])), byPick = new Map(tree.nodes.flatMap((n) => (n.variants || []).map((v) => [v.sid, [n, v]])));
  // the effect picked on a "pick one" passive, in the passive's note as the page writes it (extras.js exportBuild)
  const pickName = (n, v) => (n.variants.filter((x) => x.name === v.name).length > 1 ? `${v.name} (${v.stats.join(', ')})` : v.name), picks = [];
  const cls = tree.classes.find((c) => c.ascendancies.some((a) => [a.id, a.base].includes(j.ascendancy)));
  if (!cls) throw new Fail('that Build Planner file names no ascendancy this tree knows');
  const asc = cls.ascendancies.find((a) => [a.id, a.base].includes(j.ascendancy));
  // (a name or link that is no text came in as "[object Object]", a link that is no web address was put on the page as one; 27 Dec 2026)
  const words = (x) => (typeof x === 'string' ? x : '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  const name = words(j.name).replace(FROM, '').slice(0, 100), link = /^https?:\/\/[^\s"<>]+$/i.test(words(j.link)) ? words(j.link) : '', noSuch = new Set();
  const given = [], always = [], sets = { 1: [], 2: [], 3: [] }, picked = { Strength: [], Dexterity: [], Intelligence: [] };
  for (const p of Array.isArray(j.passives) ? j.passives.filter(Boolean) : []) {
    const sid = typeof p === 'string' ? p : p.id;
    const own = byPick.get(sid), n = bySid.get(sid) || (own && own[0]);
    if (!n) { noSuch.add(sid); continue; }      // (said in the build's notes: they went without a word, 27 Dec 2026)
    const v = own ? own[1] : (n.variants || []).find((x) => String((typeof p === 'object' && p.additional_text) || '').includes(`Pick ${pickName(n, x)}}`));
    if (v) picks.push(`<VariantOverride nodeId="${n.id}" effectId="${v.id}"/>`);
    const ws = typeof p === 'string' ? 0 : parseInt(p.weapon_set || 0, 10);
    (ws in sets ? sets[ws] : always).push(String(n.id));
    if (typeof p === 'object' && /not from a passive point/.test(p.additional_text || '')) given.push(String(n.id));
    // the attribute the file's note recommends on a "+5 to any Attribute" passive
    const a = n.kind === 'attribute' && /\b(Strength|Dexterity|Intelligence)\b/.exec((typeof p === 'object' && p.additional_text) || '');
    if (a) picked[a[1]].push(String(n.id));
  }
  const gemName = new Map(readJson(path.join(ctx.site, 'data', 'gems.json')).gems.map((g) => [g.id, g.name]));
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  // a gem is its id, or an object with the id and a note: the calculator writes the gem's level and quality there ("Level 14,
  // 20% Quality"), on supports too (24 Dec 2026: such a support came in as "[object Object]")
  // our own files also say its weapon set, how many of it, and which beast or spectre (extras.js exportBuild, 26 Dec 2026)
  const note = (x) => /^Level (\d+)(?:, (\d+)% Quality)?(?:, weapon set ([123]))?(?:, (\d+) of them)?(?:, ((?:Companion|Spectre): .+))?$/.exec((typeof x === 'object' && x && x.additional_text) || '') || [];
  const gem = (x) => {
    const id = typeof x === 'string' ? x : x && typeof x.id === 'string' ? x.id : '';
    const [, level, quality, , count, minion] = note(x);
    return id && `<Gem skillId="${esc(id)}" nameSpec="${esc(minion || gemName.get(id) || id)}" enabled="true" level="${level || 20}"${quality ? ` quality="${quality}"` : ''}${count ? ` count="${count}"` : ''}/>`;
  };
  const gems = (Array.isArray(j.skills) ? j.skills.filter(Boolean) : []).map((s) => `<Skill enabled="true"${note(s)[3] ? [1, 2, 3].map((k) => ` set${k}="${String(k) === note(s)[3]}"`).join('') : ''}>` + [s].concat(s && Array.isArray(s.support_skills) ? s.support_skills : []).map(gem).join('') + '</Skill>');
  const ws = Object.entries(sets).filter(([, v]) => v.length).map(([k, v]) => `<WeaponSet${k} nodes="${v.join(',')}"/>`).join('');
  const attrs = picks.length || Object.values(picked).some((v) => v.length) ? `<Overrides>${picks.join('')}<AttributeOverride strNodes="${picked.Strength.join(',')}" dexNodes="${picked.Dexterity.join(',')}" intNodes="${picked.Intelligence.join(',')}"/></Overrides>` : '';
  // (PathOfBuilding2: saveEng refuses the first game's codes by it; without the 2 it refused every one of these, 23 to 24 Dec 2026)
  const xml = `<PathOfBuilding2><Build className="${cls.name}" ascendClassName="${asc.name}" level=""/>`
    + `<Tree activeSpec="1"><Spec title="${esc(name || 'Build Planner file')}" treeVersion="1_0" anyStart="1"${noSuch.size ? ` noSuch="${noSuch.size}"` : ''} given="${given.join(',')}" nodes="${always.concat(sets[1], sets[2], sets[3]).join(',')}">${ws}${attrs}</Spec></Tree>`
    + `<Skills><SkillSet id="1">${gems.join('')}</SkillSet></Skills></PathOfBuilding2>`;
  const stem = saveEng(ctx, xml, link, 'game Build Planner file');
  if (name) {
    const f = path.join(ctx.guides, `${stem}.json`);
    const d = readJson(f); d.title = name; writeJson(f, d, 0);
  }
  return stem;
}

// a Cloudflare page, read in the app's hidden window; when it cannot be, say what to do instead
async function cfPage(ctx, url) {
  try {
    const html = await ctx.page(url);
    if (!html) throw new Error('its answer was empty');
    if (/<title>\s*Just a moment/i.test(html)) throw new Error('the site asked to check this is a person');
    return html;
  } catch (e) {
    const site = (/^https?:\/\/(?:www\.)?([^/]+)/.exec(url) || [, url])[1];
    throw new Fail(`${site} could not be read (${e.message}). Open the build on the site, use its export or Copy Code button (a build code), and paste that code here instead: it brings the same build in.`);
  }
}
async function get(ctx, url) { try { return await ctx.get(url); } catch (e) { throw new Fail(trouble(e, (/^https?:\/\/(?:www\.)?([^/]+)/.exec(url) || [, 'The site'])[1])); } }


async function engArchives(ctx, bid) {
  const h = await cfPage(ctx, `https://pobarchives.com/build/${bid}`);
  let xml = null;
  const blobs = uniq(h.match(/[A-Za-z0-9_-]{600,}/g) || []).sort((a, b) => b.length - a.length);
  for (const blob of blobs) { try { const x = decode(blob); if (x.includes('<PathOfBuilding')) { xml = x; break; } } catch { /* not a code */ } }
  if (!xml) return;
  let ld = {};
  for (const m of h.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    try { const v = JSON.parse(m[1]); for (const o of Array.isArray(v) ? v : [v]) if (o['@type'] === 'Article') ld = o; } catch { /* skip */ }
  }
  const txt = htmlUnescape(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  const patch = /PoE2 (\d\.\d+(?:\.\d+)?) · ([^·]{2,40}) · ([A-Z][A-Za-z' ]{2,30}?) (?=[A-Z[(\d])/.exec(txt);
  const title = /<title>([^<]*)<\/title>/.exec(h);
  let author = ld.author;
  author = (Array.isArray(author) && author.length ? author[0] : author) || {};
  const tags = sortedText(uniq([...h.matchAll(/\/builds\/poe2\?tag=([^"&]+)"/g)].map((m) => htmlUnescape(m[1]).replace(/\+/g, ' '))));
  const doc = { id: bid, url: `https://pobarchives.com/build/${bid}`,
    title: htmlUnescape(ld.headline || (title ? title[1].split('‧')[0].trim() : bid)),
    author: typeof author === 'object' ? (author.name ?? null) : String(author || ''),
    date: (ld.datePublished || '').slice(0, 10), patch: patch ? patch[1] : '', league: patch ? patch[2].trim() : '',
    tags, video: sortedText(uniq([...h.matchAll(/youtube\.com\/embed\/([\w-]{6,})/g)].map((m) => 'https://youtu.be/' + m[1]))),
    pobb: sortedText(uniq(h.match(/https:\/\/pobb\.in\/[A-Za-z0-9_-]+/g) || [])), xml };
  writeJson(fresh(ctx, `_eng_${bid}.json`), doc, 0);
}

async function savePlanner(ctx, pid, head) {
  const { raw, data } = planner(await get(ctx, `https://planners.maxroll.gg/profiles/poe2/${pid}`));
  const h = typeof head === 'function' ? head(raw, data) : head;
  if (h === null) return null;
  fs.writeFileSync(fresh(ctx, `_maxroll_profile_${pid}.json`), J.dumps({ ...h, data }), 'utf8');
  return data;
}
// the guide's own planner: since 1.0 a guide page also shows other guides' planners, so each one is read and the one
// whose ascendancy the page's title (or address) names wins, then the most frequent one holding a character

async function maxrollGuide(ctx, slug) {
  const html = await cfPage(ctx, `https://maxroll.gg/poe2/build-guides/${slug}`);
  fs.writeFileSync(fresh(ctx, `_maxroll_${slug}.html`), html, 'utf8');
  const ids = [...html.matchAll(/data-poe2-profile="([a-z0-9]+)"/g)].map((m) => m[1]);
  if (!ids.length) return null;
  const count = new Map(); for (const i of ids) count.set(i, (count.get(i) || 0) + 1);
  const title = /<title>([^<]+)<\/title>/.exec(html);
  const words = `${title ? title[1] : ''} ${slug.replace(/-/g, ' ')}`.toLowerCase();
  const tree = readJson(path.join(ctx.site, 'data', 'tree.json'));
  const names = new Map(tree.classes.flatMap((c) => c.ascendancies.flatMap((a) => [a.id, a.base].filter(Boolean).map((k) => [k, a.name]))));
  const order = [...count.keys()].sort((a, b) => count.get(b) - count.get(a) || ids.indexOf(a) - ids.indexOf(b)).slice(0, 6);
  let best = null, down = 0;
  for (const pid of order) {
    let raw, data;
    try { ({ raw, data } = planner(await get(ctx, `https://planners.maxroll.gg/profiles/poe2/${pid}`))); } catch { down++; continue; }
    const profiles = (data && data.profiles && data.profiles.length) ? data.profiles : (data && data.planner ? [data.planner] : []);
    if (!profiles.length) continue;
    // how much of the planner's own name the title has, then its ascendancy's name, then how often the page shows it
    const GENERIC = new Set(['leveling', 'levelling', 'and', 'endgame', 'build', 'guide', 'the', 'of', 'campaign', 'starter', 'league', 'variant']);
    const own = new Set(((raw.name || '').toLowerCase().match(/[a-z]+/g) || []).filter((w) => !GENERIC.has(w)));
    const have = new Set(words.match(/[a-z]+/g) || []);
    const share = own.size ? Math.round(([...own].filter((w) => have.has(w)).length / own.size) * 10) / 10 : 0;
    const named = profiles.some((p) => words.includes((names.get(p.ascendancy) || '\0').toLowerCase()));
    const score = [share, named ? 1 : 0, count.get(pid)];
    const better = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i]; return false; };
    if (!best || better(score, best.score)) best = { score, pid };
  }
  if (!best && down) throw new Fail("Maxroll's planner service did not answer, so the guide's trees and gear could not be read: try again in a few minutes");
  if (!best) return null;
  const pid = best.pid;
  await savePlanner(ctx, pid, (raw) => ({ slug, planner: pid, name: raw.name ?? null, date: raw.date ?? null, title: title ? title[1].split('|')[0].trim() : slug }));
  return pid;
}

// ---- the link or code -> the raw files saved in data/raw/guides; returns their names ---------------------------------------------
const OTHER = 'this page can read links from pobb.in, poe.ninja, Maxroll planners and guides, Mobalytics builds and pobarchives.com, or a pasted build code. For another site, use its export or Copy button and paste the code.';
async function fetchRaw(ctx, text) {
  // (a build's code is under 1 MB: 10 MB of text ended in "Maximum call stack size exceeded", 27 Dec 2026)
  if (String(text).length > 4e6) throw new Fail('that is far more text than a build holds: paste only the link or the code');
  text = pasted(text);
  const url = /^https?:\/\//i.test(text) ? text : '';
  if (!url) {
    if (text.startsWith('{')) {
      let j;
      try { j = JSON.parse(text); } catch { throw new Fail('that looks like a file but is not valid JSON'); }
      if ('passives' in j) return [saveBuildFile(ctx, j)];
      throw new Fail('that file is not a game Build Planner file (a saved tree from this page loads with Saves > Open a file)');
    }
    let xml;
    if (/^\s*(<\?xml[^>]*>\s*)?<PathOfBuilding2?[\s>]/.test(text)) xml = text;      // (a saved build file's own text)
    else try { xml = pastedCode(text); } catch {
      if (/https?:\/\//i.test(text)) throw new Fail(OTHER);      // (words with a link of another site in them)
      if (/^[A-Za-z0-9+/_=\s-]{200,}$/.test(text)) throw new Fail('that looks like a build code with a part missing: copy the whole code again');
      throw new Fail('that is neither a link nor a build code');
    }
    return [saveEng(ctx, xml, '', 'build code')];
  }
  const u = url.split('#')[0].replace(/\/+$/, '');

  let m = /^https?:\/\/pobb\.in\/(?:pob\/)?(u\/[^/?]+\/[A-Za-z0-9_-]+)/.exec(u);
  if (m) return [saveEng(ctx, siteCode(await get(ctx, `https://pobb.in/pob/${m[1]}`), 'pobb.in'), u, 'pobb.in')];
  if (/^https?:\/\/pobb\.in\/(?:pob\/)?u(?:[/?]|$)/.test(u)) throw new Fail('that link is a person\'s page on pobb.in, not a build: open the build there and copy its link');
  m = /^https?:\/\/pobb\.in\/(?:pob\/)?([A-Za-z0-9_-]+)/.exec(u);
  if (m) return [saveEng(ctx, siteCode(await get(ctx, `https://pobb.in/${m[1]}/raw`), 'pobb.in'), u, 'pobb.in')];
  m = /^https?:\/\/poe\.ninja\/poe2\/pob\/(?:raw\/)?([A-Za-z0-9_-]+)/.exec(u);
  if (m) return [saveEng(ctx, siteCode(await get(ctx, `https://poe.ninja/poe2/pob/raw/${m[1]}`), 'poe.ninja'), u, 'poe.ninja')];
  m = /^https?:\/\/(?:www\.)?pobarchives\.com\/build\/([A-Za-z0-9_-]+)/.exec(u);
  if (m) {
    await engArchives(ctx, m[1]);
    if (!fs.existsSync(path.join(ctx.guides, `_eng_${m[1]}.json`))) throw new Fail('pobarchives.com gave no build code for that build');
    return [`_eng_${m[1]}`];
  }
  m = /^https?:\/\/(?:www\.)?maxroll\.gg\/poe2\/planner\/([a-z0-9]+)/.exec(u);
  if (m) {
    const pid = m[1];
    // one we already have (a guide's planner) is read again, its author may have changed it; it keeps its name, and stays as it
    // is when the site does not answer (22 Dec 2026: the old copy came back every time)
    const have = path.join(ctx.guides, `_maxroll_profile_${pid}.json`);
    if (fs.existsSync(have)) {
      try {
        const { data: _, ...old } = J.loads(fs.readFileSync(have, 'utf8'));
        await savePlanner(ctx, pid, (raw, data) => (!data || !J.keys(data).length ? null : { ...old, date: raw.date ?? old.date ?? null }));
      } catch { /* the copy we have */ }
      return [`_maxroll_profile_${pid}`];
    }
    const saved = await savePlanner(ctx, pid, (raw, data) => (!data || !J.keys(data).length ? null
      : { slug: `planner-${pid}`, planner: pid, name: raw.name ?? null, date: raw.date ?? null, title: raw.name || `Maxroll planner ${pid}` }));
    if (!saved) throw new Fail('that Maxroll planner is empty');
    return [`_maxroll_profile_${pid}`];
  }
  m = /^https?:\/\/(?:www\.)?maxroll\.gg\/poe2\/build-guides\/([a-z0-9-]+)/.exec(u);
  if (m) {
    const pid = await maxrollGuide(ctx, m[1]);      // the guide's own planner
    if (!pid) throw new Fail('no planner was found in that Maxroll page (it has none, or only part of the page came through)');
    if (!fs.existsSync(path.join(ctx.guides, `_maxroll_profile_${pid}.json`))) throw new Fail("Maxroll's planner service did not give that guide's planner");
    return [`_maxroll_profile_${pid}`];
  }
  m = /^https?:\/\/(?:www\.)?mobalytics\.gg\/poe-2\/(?:profile\/[^/]+\/)?builds\/([a-z0-9-]+)/.exec(u);
  if (m) {
    const slug = m[1];
    const pg = await cfPage(ctx, u);
    if (!pg.includes('buildVariants')) throw new Fail('no build was found in that Mobalytics page (it has none, or only part of the page came through)');
    fs.writeFileSync(fresh(ctx, `${slug}.html`), pg, 'utf8');
    fs.writeFileSync(fresh(ctx, `${slug}.txt`), textOf(pg), 'utf8');
    const links = { url: u, pobb: sortedText(uniq(pg.match(/https?:\/\/pobb\.in\/[A-Za-z0-9_-]+/g) || [])),
      ninja_pob: sortedText(uniq(pg.match(/https?:\/\/poe\.ninja\/poe2\/pob\/[A-Za-z0-9_-]+/g) || [])),
      youtube: sortedText(uniq(pg.match(/https?:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/)[A-Za-z0-9_-]{11}/g) || [])) };
    writeJson(fresh(ctx, `${slug}.links.json`), links);
    return [slug];
  }
  throw new Fail(OTHER);
}
// a page's readable text (tools/fetch_guide.py text_of)
function textOf(page) {
  let body = page.replace(/<(script|style|noscript|svg|nav|footer|header)\b[\s\S]*?<\/\1>/gi, ' ');
  body = body.replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr|section)>/gi, '\n');
  body = body.replace(/<h([1-6])[^>]*>/gi, (m, n) => '\n' + '#'.repeat(parseInt(n, 10)) + ' ');
  body = body.replace(/<li[^>]*>/gi, '\n- ').replace(/<[^>]+>/g, ' ');
  body = htmlUnescape(body);
  const out = []; let prev = null;
  for (const l of body.split(/\r\n|\n|\r/).map((x) => x.replace(/[ \t]+/g, ' ').trim())) { if (l && l !== prev) out.push(l); prev = l; }
  return out.join('\n');
}

// ---- what the page's own rules would say (tools/import_build.py warnings) ------------------------------------------------------
class GemNames {
  constructor(site) {
    this.by = new Map();
    for (const g of readJson(path.join(site, 'data', 'gems.json')).gems) { const k = GemNames.norm(g.name); if (!this.by.has(k)) this.by.set(k, []); this.by.get(k).push(g); }
  }
  static norm(name) { return String(name).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
  find(name, slot, parent = null) {
    if (/^companion:/i.test(String(name))) name = 'Tame Beast';
    else if (/^(spectre:|summon spectre$)/i.test(String(name))) name = 'Bind Spectre';
    const k = GemNames.norm(name);
    let lst = this.by.get(k);
    if (!lst) { const m = /^(.*?)(\d)$/.exec(k); if (m) lst = this.by.get(m[1] + ({ 1: 'i', 2: 'ii', 3: 'iii', 4: 'iv', 5: 'v' }[m[2]] || '')) || this.by.get(m[1]); }
    if (!lst) return null;
    const score = (g) => (slot === 'support' ? (g.kind === 'support' ? 8 : (parent && parent.meta ? 4 : 0)) : (g.kind !== 'support' ? 8 : -99))
      + (g.cats && g.cats.length ? 2 : 0) + (g.soon ? 0 : 1);
    let best = lst[0]; for (const g of lst) if (score(g) > score(best)) best = g;
    return score(best) < 0 ? null : best;
  }
}
function warnings(ctx, b) {
  const T = g2b.loadTree(ctx.site), { nodes, neighbours, classRoot, tree } = T;
  const out = [];
  const pts = Math.max(0, ...b.stages.map((st) => st.alloc.length));
  if (pts < 95) out.push(`its biggest tree is ${pts} passives: it stops in the campaign`);
  if (!b.stages.some((st) => st.gear && st.gear.length)) out.push('it has no gear');
  const pruneLoose = (st) => {
    const picks = st.alloc.filter(([i]) => nodes.has(i));
    const roots = new Set([classRoot[b.class], ...(st.starts || []).concat(rules.startsTaken(picks.map(([i]) => i), nodes, classRoot)).filter((c) => c in classRoot).map((c) => classRoot[c])]);
    let off = rules.loose(picks, nodes, neighbours, roots, new Set(st.granted || []))[0];
    // passives in the areas Entwined Realities opens round the keystones need no path (as the page counts them)
    const areas = rules.keystoneAreas(picks.map(([i]) => i), nodes, tree.jewelRadii);
    if (off.length && areas.length) {
      const offSet = new Set(off);
      off = [...rules.looseWithZones(rules.mainIds(picks, nodes, new Set(st.granted || [])), nodes, neighbours, roots, areas)].filter((i) => offSet.has(i));
    }
    return off;
  };
  const stageLoose = (st) => {
    const off = pruneLoose(st);
    if (!off.length || !(st.zones && st.zones.length)) return off;
    const roots = new Set([classRoot[b.class], ...(st.starts || []).concat(rules.startsTaken(st.alloc.map(([i]) => i), nodes, classRoot)).map((c) => classRoot[c])]);
    const granted = new Set(st.granted || []);
    const main = st.alloc.map(([i]) => i).filter((i) => nodes.has(i) && !nodes.get(i).asc && !granted.has(i));
    const offSet = new Set(off);
    return [...rules.looseWithZones(main, nodes, neighbours, roots, st.zones)].filter((i) => offSet.has(i));
  };
  const loose = Math.max(0, ...b.stages.map((st) => stageLoose(st).length));
  if (loose) out.push(`${loose} passives do not join up to its start on the ${(tree.meta || {}).patch || 'current'} tree`);
  const real = b.stages.filter((st) => !st.derived);
  if (!real.some((st) => st.gems && st.gems.length)) out.push('it has no skills');
  else {
    const gems = new GemNames(ctx.site); let unknown = [];
    for (const st of real) for (const g of st.gems || []) {
      const main = gems.find(g.skill, 'skill');
      if (main === null) unknown.push(g.skill);
      unknown = unknown.concat((g.supports || []).filter((s) => s && gems.find(s, 'support', main) === null));
    }
    unknown = uniq(unknown);
    if (unknown.length) out.push(`${unknown.length} gem name${unknown.length > 1 ? 's' : ''} the game has no gem for: ` + unknown.slice(0, 6).join(', ') + (unknown.length > 6 ? ' ...' : ''));
  }
  const treePoints = tree.points;
  const over = [];
  for (const st of real) {
    const granted = new Set(st.granted || []);
    let main = 0, s1 = 0, s2 = 0, s3 = 0, asc = 0, bonus = 0;
    for (const [i, m] of st.alloc) {
      const n = nodes.get(i);
      if (!n) continue;
      const cost = n.free || n.choiceOption || granted.has(i) ? 0 : 1;
      if (n.asc) asc += cost; else if (m === 1) s1 += cost; else if (m === 2) s2 += cost; else if (m === 3) s3 += cost; else main += cost;
      for (const s of n.stats || []) { const g = /^Grants (\d+) Passive Skill Points?$/.exec(s); bonus += g ? parseInt(g[1], 10) : 0; }
    }
    const extra = main + Math.max(s1, s2, s3) - (treePoints.passive + bonus);
    if (extra > 0) over.push(`"${st.title}" uses ${extra} more passive point${extra > 1 ? 's' : ''} than a level 100 character has`);
    if (asc > treePoints.ascendancy) over.push(`"${st.title}" uses ${asc - treePoints.ascendancy} more ascendancy point${asc - treePoints.ascendancy > 1 ? 's' : ''} than the game gives`);
  }
  return out.concat(over.slice(0, 4), over.length > 4 ? [`... and ${over.length - 4} more stages over their points`] : []);
}

// how complete a build is (tools/build_completeness.py assess)
const CUT = /The guide has no tree for this level range|first \d+ (points|passives)|The guide has no separate tree/;
function assess(b) {
  const own = b.stages.map((st, i) => [i, st]).filter(([, st]) => !CUT.test(`${st.title || ''} ${st.note || ''} ${st.guideTitle || ''}`));
  const trees = new Set(own.map(([, st]) => JSON.stringify(st.alloc.map((a) => `[${a.join(', ')}]`).sort())));
  const camp = own.filter(([i, st]) => i <= 2 || st.alloc.length < 100 || (st.title || '').startsWith('Level '));
  const end = own.filter(([i, st]) => i >= 3 && st.alloc.length >= 95);
  const gear = own.filter(([, st]) => st.gear && st.gear.length).length, gems = own.filter(([, st]) => st.gems && st.gems.length).length;
  const pts = Math.max(0, ...b.stages.map((st) => st.alloc.length));
  const missing = [];
  if (!camp.length) missing.push('no campaign tree of its own');
  if (!end.length) missing.push('no endgame tree of its own');
  if (own.length && gear < own.length) missing.push(`gear on ${gear} of ${own.length} stages`);
  if (own.length && gems < own.length) missing.push(`skills on ${gems} of ${own.length} stages`);
  if (pts < 95) missing.push(`biggest tree ${pts} points`);
  return { verdict: trees.size <= 1 ? 'one tree' : !missing.length ? 'complete' : missing.length === 1 ? 'nearly' : 'incomplete', missing };
}

// ---- the requests ---------------------------------------------------------------------------------------------------------------
async function importOne(ctx, text) {
  fs.mkdirSync(ctx.guides, { recursive: true });
  const had = new Set(fs.readdirSync(ctx.guides));
  ctx.was = new Map();
  const back = () => { for (const [f, bytes] of ctx.was) { if (bytes) fs.writeFileSync(f, bytes); else fs.rmSync(f, { force: true }); } };
  let stems;
  try { stems = await fetchRaw(ctx, text); } catch (e) { back(); throw e; }
  const created = sortedText(fs.readdirSync(ctx.guides).filter((f) => !had.has(f)));
  const ixFile = path.join(ctx.out, 'index.json');
  const listed = new Set(readJson(ixFile).map((e) => e.slug));
  const regFile = path.join(ctx.guides, '_imported.json');
  const reg = readReg(regFile);
  // one that could not be read leaves nothing behind (the next full remake would have tried its file again)
  // (nor its build file and its line in the list, which could not be deleted in the program; 25 Dec 2026)
  const undo = () => {
    back();
    for (const f of created) if (stems.some((s) => f.startsWith(`${s}.`))) fs.rmSync(path.join(ctx.guides, f), { force: true });
    const now = readJson(ixFile), stay = now.filter((e) => listed.has(e.slug));
    if (stay.length === now.length) return;
    for (const e of now) if (!listed.has(e.slug)) fs.rmSync(path.join(ctx.out, `${e.slug}.json`), { force: true });
    writeJson(ixFile, stay);
  };
  let made;
  try { made = g2b.main(ctx, new Set(stems)); } catch (e) { undo(); if (e instanceof SyntaxError) throw new Fail('only part of the page came through, so the build could not be read: try again in a moment'); throw e; }
  // (the reason, when a reader has one: a tree on another class's start was called one with no passives, 27 Dec 2026)
  if (!made.length && ctx.refused) { undo(); throw new Fail(`the build could not be read: ${ctx.refused.replace('(it was made for another class)', '(it was made for another class, or needs a Split Personality jewel it does not hold)')}`); }
  if (!made.length) { undo(); throw new Fail('the build could not be read: it has no passives taken in a tree of the current patch, or no class and ascendancy this program knows'); }
  const out = [], said = made.length === 1 ? ctx.said || [] : [];      // (what the code holds and no step takes, calculator.js leftBehind)
  for (const slug of made) {
    const already = listed.has(slug) && !(slug in reg);
    if (!already) {
      const before = (reg[slug] || {}).created || [];
      reg[slug] = { from: /^https?:\/\//.test(pasted(text)) ? pasted(text) : 'pasted code', raw: stems, created: sortedText(uniq(before.concat(created))), when: nowIso() };
      // (now, not after the calculator: with the program closed while it worked, the build stood in the list, could not be deleted and was
      // gone with the next update; 28 Dec 2026)
      writeJson(regFile, reg);
    }
    // the checks that need the calculator (calc_notes.js): free sockets, Cast on Critical measured; a new import only
    if (!already && ctx.calc) await calcNotes({ site: ctx.site, calc: ctx.calc, file: path.join(ctx.out, `${slug}.json`) });
    const b = readJson(path.join(ctx.out, `${slug}.json`));
    out.push({ slug, name: b.name, class: b.class, ascendancy: b.ascendancy, already, stages: b.stages.map((s) => s.title),
      problems: (b.problems || []).map((p) => require(path.join(ctx.site, 'step_levels.js')).say(b.stages, p)), warnings: warnings(ctx, b).concat(said), complete: assess(b) });
  }
  writeJson(regFile, reg);
  return out;
}
function removeOne(ctx, slug) {
  const regFile = path.join(ctx.guides, '_imported.json');
  const reg = readReg(regFile);
  if (!Object.hasOwn(reg, slug)) throw new Fail('only a build brought in with Import a build can be removed here');
  const ixFile = path.join(ctx.out, 'index.json');
  writeJson(ixFile, readJson(ixFile).filter((e) => e.slug !== slug));
  fs.rmSync(path.join(ctx.out, `${slug}.json`), { force: true });
  const others = new Set(Object.entries(reg).filter(([k]) => k !== slug).flatMap(([, v]) => v.created || []));
  for (const name of reg[slug].created || []) if (!others.has(name) && !name.startsWith('_imported')) fs.rmSync(path.join(ctx.guides, name), { force: true });
  delete reg[slug];
  writeJson(regFile, reg);
  return slug;
}

// one at a time: two imports at once would write the same list
let queue = Promise.resolve();
function run(opts) {
  const ctx = { site: opts.site, data: opts.data, guides: path.join(opts.data, 'raw', 'guides'), out: path.join(opts.site, 'builds'), get: opts.get, page: opts.page, calc: opts.calc || null };
  const job = queue.then(async () => {
    try {
      if (opts.remove !== null && opts.remove !== undefined) return { ok: true, removed: removeOne(ctx, opts.remove) };
      const res = await importOne(ctx, opts.text || '');
      return { ok: true, slugs: res.map((r) => r.slug), builds: res };
    } catch (e) {
      if (e instanceof Fail) return { ok: false, error: e.message };
      // (the program put in Program Files, a full disk: "EPERM: operation not permitted, open 'C:\\...'" was shown as it is, 26 Dec 2026)
      if (/^E(PERM|ACCES|ROFS|BUSY|NOSPC)$/.test(e.code || '')) return { ok: false, error: fileTrouble(e, 'the builds in the program\'s own folder') + (/^E(PERM|ACCES|ROFS)$/.test(e.code) ? ' Move the program\'s folder somewhere of your own, such as Documents, and start it from there.' : '') };
      return { ok: false, error: `${e.name}: ${e.message}`, log: String(e.stack || '').slice(-1500) };
    }
  });
  queue = job.catch(() => {});
  return job;
}

module.exports = { run, decode, engTitle, GemNames, warnings, assess };

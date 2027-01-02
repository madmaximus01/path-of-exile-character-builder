'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const koffi = require('koffi');
const { rolled } = require('./import/tree_rules');

const ENGINE_DIR = process.argv[2];                     // the site's engine/ folder (headless.lua, calculator/, unique_bases.json)
const ENG_USER = process.argv[3];                       // a folder of the app's own for the calculator's settings
const ENG_DIR = path.join(ENGINE_DIR, 'calculator');
// the passive tree the engine has (copy_eng_engine.py copies only the newest: 1_0 for 1.0); eng_engine.py's twin
const TREE = (() => {
  try {
    const v = fs.readdirSync(path.join(ENG_DIR, 'TreeData')).filter((d) => /^\d+_\d+$/.test(d));
    return v.sort((a, b) => { const [x, y] = [a, b].map((s) => s.split('_').map(Number)); return x[0] - y[0] || x[1] - y[1]; }).pop() || '1_0';
  } catch { return '1_0'; }
})();
const GLOBALS = -10002;                                 // LUA_GLOBALSINDEX in Lua 5.1 / LuaJIT

function library() {
  if (process.platform === 'win32') return path.join(ENG_DIR, 'lua51.dll');
  const own = fs.readdirSync(ENG_DIR).filter((f) => /^libluajit.*\.(so|dylib)/.test(f)).map((f) => path.join(ENG_DIR, f));
  return [...own, 'libluajit-5.1.so.2', 'libluajit-5.1.so'];
}

class Engine {
  constructor() {
    let lib = null;
    for (const p of [].concat(library())) { try { lib = koffi.load(p); break; } catch { /* the next one */ } }
    if (!lib) throw new Error('LuaJIT could not be loaded from ' + ENG_DIR);
    fs.mkdirSync(ENG_USER, { recursive: true });
    const log = path.join(ENG_DIR, 'changelog.txt');
    const first = fs.existsSync(log) ? (fs.readFileSync(log, 'utf8').split(/\r?\n/).find((l) => l.startsWith('VERSION[')) || '') : '';
    this.version = first ? first.slice(8).split(']')[0] : '';
    this.f = {
      newstate: lib.func('void* luaL_newstate()'),
      openlibs: lib.func('void luaL_openlibs(void*)'),
      loadbuffer: lib.func('int luaL_loadbuffer(void*, const void*, size_t, const char*)'),
      pcall: lib.func('int lua_pcall(void*, int, int, int)'),
      settop: lib.func('void lua_settop(void*, int)'),
      pushlstring: lib.func('void lua_pushlstring(void*, const void*, size_t)'),
      setfield: lib.func('void lua_setfield(void*, int, const char*)'),
      getfield: lib.func('void lua_getfield(void*, int, const char*)'),
      tolstring: lib.func('const void* lua_tolstring(void*, int, _Out_ size_t*)'),
    };
    this.L = this.f.newstate();
    this.f.openlibs(this.L);
    const LuaFn = koffi.proto('int LuaFn(void*)');
    const pushcclosure = lib.func('void lua_pushcclosure(void*, LuaFn*, int)');
    this.makeDir = koffi.register((L) => {
      const n = [0];
      const p = this.f.tolstring(L, 1, n);
      const len = Number(n[0]);
      if (p && len) {
        const dir = Buffer.from(koffi.decode(p, koffi.array('uint8_t', len, 'Typed'))).toString('utf8');
        try { fs.mkdirSync(dir, { recursive: true }); } catch { /* as mkdir 2>nul: a folder that cannot be made is passed over */ }
      }
      return 0;
    }, koffi.pointer(LuaFn));
    pushcclosure(this.L, this.makeDir, 0);
    this.f.setfield(this.L, GLOBALS, 'MakeDir');
    this.setGlobal('ENG_DIR', ENG_DIR.replace(/\\/g, '/'));
    this.setGlobal('ENG_USER', ENG_USER.replace(/\\/g, '/') + '/');
    const t = Date.now();
    this.run(fs.readFileSync(path.join(ENGINE_DIR, 'headless.lua')), 'headless.lua');
    this.startSeconds = (Date.now() - t) / 1000;
    // the calculator's own number for each class (its build XML needs it); read from its tree
    this.classes = {};
    const cls = this.run(Buffer.from(`ENG.main:SetMode("BUILD", false, "start") runCallback("OnFrame")
      local t, out = ENG.main.modes["BUILD"].spec.tree, {}
      for id, c in pairs(t.classes) do out[#out + 1] = tostring(c.name) .. "\\t" .. tostring(c.integerId or id) end
      return table.concat(out, "\\n")`), 'classes') || '';
    for (const line of cls.split('\n')) { const [n, v] = line.split('\t'); if (n) this.classes[n] = parseInt(v, 10); }
  }
  setGlobal(name, text) {
    const b = Buffer.from(text, 'utf8');
    this.f.pushlstring(this.L, b, b.length);
    this.f.setfield(this.L, GLOBALS, name);
  }
  string(idx) {
    const n = [0];
    const p = this.f.tolstring(this.L, idx, n);
    if (!p) return null;
    const len = Number(n[0]);                       // (copied: Electron allows no buffer that points into LuaJIT's memory)
    return len ? Buffer.from(koffi.decode(p, koffi.array('uint8_t', len, 'Typed'))).toString('utf8') : '';
  }
  run(code, name) {
    this.f.settop(this.L, 0);
    if (this.f.loadbuffer(this.L, code, code.length, name) !== 0) throw new Error(this.string(-1));
    if (this.f.pcall(this.L, 0, 1, 0) !== 0) throw new Error(this.string(-1));
    return this.string(-1);
  }
  call(fn, ...args) {
    this.f.settop(this.L, 0);
    this.f.getfield(this.L, GLOBALS, fn);
    for (const a of args) { const b = Buffer.from(a, 'utf8'); this.f.pushlstring(this.L, b, b.length); }
    if (this.f.pcall(this.L, args.length, 1, 0) !== 0) throw new Error(this.string(-1));
    return this.string(-1);
  }
  calc(xml, name = 'build', options = false, power = false, supports = '') {
    const t = Date.now();
    // the Build check's question about its supports: the build it has just asked about is still in, and its numbers are known (31 Dec 2026)
    const quick = /^(cost$|again:|held$)/.test(supports);
    if (!(quick && this.held === xml)) { this.held = null; this.call('engLoadXML', xml, name); }
    const out = quick ? {} : numbers(this.call('engOutput'));
    this.held = xml;
    out._seconds = Math.round(Date.now() - t) / 1000;
    out._engVersion = this.version;
    if (power) {
      this.held = null;
      const t2 = Date.now();
      try {
        const pw = {};
        for (const line of (this.call('engNodePower', String(power === true ? 6 : parseInt(power, 10))) || '').split('\n')) {
          if (!line) continue;
          const [k, o, d, taken] = line.split('\t');
          pw[k] = [parseFloat(o), parseFloat(d), taken === '1'];
        }
        out._power = pw;
        out._powerSeconds = Math.round((Date.now() - t2) / 10) / 100;
      } catch (e) { out._powerError = String(e.message).slice(0, 300); }
    }
    if (supports && supports !== 'held') {                     // what each support gives (web/tree/support_worth.js): 'all', or one skill's number
      try { out._supports = JSON.parse(this.call('engSupportWorth', supports === 'all' ? '' : String(supports)) || '[]'); } catch (e) { out._supportsError = String(e.message).slice(0, 300); }
    }
    if (options) {
      try { out._options = JSON.parse(this.call('engConfigOptions') || '[]'); } catch (e) { out._optionsError = String(e.message).slice(0, 300); }
    }
    return out;
  }
  // passives and whole trees tried on the loaded build: headless.lua engTreeTries says what each line gives (eng_engine.py's twin)
  tries(list, seconds, groups) { return (this.call('engTreeTries', [].concat(list).join('\n'), String(+seconds || ''), String(groups || '')) || '').split('\n'); }
  // the loaded build with each item worn in turn in its slot ({slot, ...our gear entry}), the way the calculator
  // compares items (the build stays loaded, only the item is swapped in): one answer per item (eng_engine.py's twin).
  // An item that gives a skill of its own, going out or coming in, or one the engine cannot read, is worked out the whole
  // way instead (the page's build with that item worn), after the quick ones.
  swaps(list, page) {
    this.held = null;
    list = list || [];
    const full = [];
    const res = list.map((g, n) => {
      const slot = slotOf(g.slot);
      try {
        if (!slot) throw new Error('no such slot: ' + g.slot);
        if (onBody(slot)) { full.push(n); return {}; }          // no item: worked out the whole way
        const o = numbers(this.call('engSwapItem', slot, itemText(g)));
        if (o._full) full.push(n);
        return o;
      } catch (e) { return { _error: String(e.message || e).slice(0, 300) }; }
    });
    for (const n of full) {
      const g = list[n];
      try {
        if (!page) throw new Error('this item needs the whole calculation, and the request has no page build');
        const drop = res[n]._drop;                       // an off hand that cannot be held beside the new weapon
        const gear = (page.gear || []).filter((x) => slotOf(x.slot) !== slotOf(g.slot) && !(drop && slotOf(x.slot) === drop)).concat([g]);
        res[n] = this.calc(pageToXml({ ...page, gear }, this.classes)); this.held = null;
        if (drop) res[n]._drop = drop;
      } catch (e) { res[n] = { _error: String(e.message || e).slice(0, 300) }; }
    }
    return res;
  }
}

// "key\tvalue" lines from the calculator -> an object
function numbers(text) {
  const out = {};
  for (const line of (text || '').split('\n')) {
    if (!line) continue;
    const i = line.indexOf('\t');
    const k = i < 0 ? line : line.slice(0, i), v = i < 0 ? '' : line.slice(i + 1);
    out[k] = value(v);
  }
  return out;
}

// a value from the calculator as eng_engine.py reads it: true / false, a number, else the text
function value(v) {
  if (v === 'true' || v === 'false') return v === 'true';
  const s = v.trim();
  if (/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return parseFloat(s);
  if (/^[-+]?inf(inity)?$/i.test(s)) return s.startsWith('-') ? -Infinity : Infinity;
  if (/^[-+]?nan$/i.test(s)) return NaN;
  return v;
}

// ---- the page's request -> the calculator's XML (as eng_engine.py's page_to_xml) ----------------------------------
const SLOTS = { boots: 'Boots', gloves: 'Gloves', helmet: 'Helmet', belt: 'Belt', amulet: 'Amulet',
  leftring: 'Ring 1', 'ring 1': 'Ring 1', rightring: 'Ring 2', 'ring 2': 'Ring 2', extraring: 'Ring 3', ring3: 'Ring 3', 'ring 3': 'Ring 3',
  body: 'Body Armour', 'body armour': 'Body Armour',
  'mainhand (weapon set i)': 'Weapon 1', 'weapon 1': 'Weapon 1', 'offhand (weapon set i)': 'Weapon 2', 'weapon 2': 'Weapon 2',
  'mainhand (weapon set ii)': 'Weapon 1 Swap', 'offhand (weapon set ii)': 'Weapon 2 Swap',
  'mainhand (weapon set iii)': 'Weapon 1 Set 3', 'offhand (weapon set iii)': 'Weapon 2 Set 3',
  'flask 1': 'Flask 1', flask1: 'Flask 1', 'flask 2': 'Flask 2', flask2: 'Flask 2',
  'charm 1': 'Charm 1', charm1: 'Charm 1', 'charm 2': 'Charm 2', charm2: 'Charm 2', 'charm 3': 'Charm 3', charm3: 'Charm 3',
  // (4 to 6: guides with more charm slots; the calculator counts as many as the build has open. 26 Dec 2026)
  'charm 4': 'Charm 4', charm4: 'Charm 4', 'charm 5': 'Charm 5', charm5: 'Charm 5', 'charm 6': 'Charm 6', charm6: 'Charm 6',
  // the Assassin's two coins (Prospero's Blade)
  'coin 1': "Prospero's Coin 1", coin1: "Prospero's Coin 1", 'coin 2': "Prospero's Coin 2", coin2: "Prospero's Coin 2",
  "prospero's coin 1": "Prospero's Coin 1", "prospero's coin 2": "Prospero's Coin 2",
  // the runes tattooed on the body (Martial Artist's Runic Meridians), in the game's own order
  'rune 1': 'Helmet Rune #1', 'rune 2': 'Body Armour Rune #1', 'rune 3': 'Body Armour Rune #2', 'rune 4': 'Gloves Rune #1', 'rune 5': 'Boots Rune #1',
  'arm 1': 'Arm 1', 'arm 2': 'Arm 2', 'leg 1': 'Leg 1', 'leg 2': 'Leg 2' };
const ENG_SLOTS = new Set([...Object.values(SLOTS), 'Ring 3', 'Weapon 1 Swap', 'Weapon 2 Swap']);
// a guide's slot name -> the engine's; a jewel in an item's own socket ("gloves jewel socket 1") is a slot of its own there
// Target: Cadigan's Forge: "Chosen Skill has ... no base Reservation", by the option taken (eng_engine.py twin)
const FORGE = { 53147: 'Leylines', 51605: 'Remnants of Kalguur', 9043: 'Conductive Runes', 53928: 'Fragments of the Past' };
const slotOf = (s) => {
  const k = String(s || '').trim();
  if (ENG_SLOTS.has(k)) return k;
  return SLOTS[k.toLowerCase()] || (/ jewel socket \d$/i.test(k) ? k.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()) : undefined);
};
let UNIQUE_BASE = null;
const uniqueBase = (name) => {
  if (!UNIQUE_BASE) { try { UNIQUE_BASE = JSON.parse(fs.readFileSync(path.join(ENGINE_DIR, 'unique_bases.json'), 'utf8')); } catch { UNIQUE_BASE = {}; } }
  return UNIQUE_BASE[name];
};
let UNIQUE_TEXT = null;
// the calculator's own text for a unique, by name (unique_texts.json, made by tools/unique_texts.py)
// and by base where two share a name (Grand Spectrum: a Ruby, an Emerald and a Sapphire), as eng_engine.py
const uniqueText = (name, base) => {
  if (!UNIQUE_TEXT) { try { UNIQUE_TEXT = JSON.parse(fs.readFileSync(path.join(ENGINE_DIR, 'unique_texts.json'), 'utf8')); } catch { UNIQUE_TEXT = {}; } }
  const has = (k) => Object.prototype.hasOwnProperty.call(UNIQUE_TEXT, k), key = `${name || ''}\t${base}`;
  if (base && has(key)) return UNIQUE_TEXT[key];
  return has(name || '') ? UNIQUE_TEXT[name || ''] : null;
};
let MINION_IDS = null;
// the Sinister Jewel Sockets (Voices' five and Zarokh's Gift): no passives of the tree, so a jewel in one is sent as it is,
// and the calculator counts it when Voices or the anoint opens the socket (22 Dec 2026: they were left out)
const SINISTER = new Set([3367, 11184, 23960, 26178, 39087, 62152]);
// gems a guide uses that the calculator does not know by their id: sent with their name, or they come out of Export blank (24 Dec 2026)
// (named_gems.json, which the character import reads too: engine/headless.lua ourNamedGem)
let NAMED = {};
try { NAMED = JSON.parse(fs.readFileSync(path.join(ENGINE_DIR, 'named_gems.json'), 'utf8')); } catch { /* none */ }
const specOf = (k) => (Object.prototype.hasOwnProperty.call(NAMED, k) ? ` nameSpec="${NAMED[k]}"` : '');
const COMPANION_GEM = 'Metadata/Items/Gems/SkillGemSummonBeast', SPECTRE_GEM = 'Metadata/Items/Gems/SkillGemSummonSpectre';
// A guide's "Companion: Diretusk Boar" / "Spectre: Powered Zealot" -> [the Companion or Spectre gem, the monster's id], or
// null when the calculator does not know the monster (minion_ids.json, made by tools/minion_ids.py). The page's row holds
// the gem that captures it (Tame Beast, Bind Spectre), which reserves no Spirit and summons nothing.
// monster: the very monster, where a character or a code says it (17 names belong to several monsters; 26 Dec 2026)
const minionGem = (name, monster) => {
  const m = /^(companion|spectre):\s*(.+)$/i.exec(name || '');
  if (!m) return null;
  if (!MINION_IDS) { try { MINION_IDS = JSON.parse(fs.readFileSync(path.join(ENGINE_DIR, 'minion_ids.json'), 'utf8')); } catch { MINION_IDS = {}; } }
  const key = m[2].trim(), mid = Object.prototype.hasOwnProperty.call(MINION_IDS, key) ? MINION_IDS[key] : null;
  const [id, attack] = (mid || '').split('|'), own = /^Metadata\/Monsters\/[\w/]+$/.test(monster || '') ? monster : '';          // ("id|2": its second attack)
  if (!id && !own) return null;
  return [m[1].toLowerCase() === 'companion' ? COMPANION_GEM : SPECTRE_GEM, own || id, (!own || own === id) && attack || '1'];
};
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const int = (v, d) => { const n = parseInt(v, 10); return Number.isFinite(n) && n ? n : d; };

// The lines a guide item's runes, soul cores and idols give it, for its kind of item (rune_effects.json, from the game's
// tables; tools/rune_effects.py): the twin of eng_engine.py's rune_lines
let RUNES = null;
function runeLines(g, slugs) {
  if (!slugs.length) return [];
  if (!RUNES) { try { RUNES = JSON.parse(fs.readFileSync(path.join(ENGINE_DIR, 'rune_effects.json'), 'utf8')); } catch { RUNES = { runes: {}, bases: {} }; } }
  const base = String(g.base || (g.unique ? uniqueBase(g.name) : g.name) || '').replace(/^(Runemastered|Runeforged|Superior)\s+/, '');
  const cls = Object.prototype.hasOwnProperty.call(RUNES.bases, base) ? RUNES.bases[base] : null;
  const out = [];
  for (const k of slugs) {
    if (runeName(k)) continue;
    for (const [kinds, lines] of (Object.prototype.hasOwnProperty.call(RUNES.runes, k) ? RUNES.runes[k] : [])) if (kinds.includes(cls)) out.push(...lines);
  }
  return out;
}

// one of the engine's slots for a rune tattooed on the body: they take a rune's name, not an item (26 Dec 2026), and that
// rune by the engine's name for it: the twins of eng_engine.py's on_body and body_rune
const onBody = (slot) => / Rune #\d$/.test(slot || '');
function bodyRune(g) {
  const text = String(g.raw || g.pob || '').split(/\r?\n/), at = text.findIndex((x) => x.startsWith('Rarity:'));
  const name = at >= 0 && at + 1 < text.length ? text[at + 1].trim() : String(g.name || '');
  runeLines({}, ['']);                       // (reads the runes' names in)
  return runeName(name.toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')) || name;
}
const runeName = (k) => (RUNES && RUNES.names && Object.prototype.hasOwnProperty.call(RUNES.names, k) ? RUNES.names[k] : '');

const NUMBERS = [['Armour', 'Armour'], ['Evasion', 'Evasion Rating'], ['EnergyShield', 'Energy Shield'], ['Ward', 'Runic Ward'], ['Ward', 'Ward'], ['PhysicalMin', 'Minimum Physical Damage'],
  ['PhysicalMax', 'Maximum Physical Damage'], ['AttackRate', 'Weapon Speed'], ['AttackRate', 'Attacks per Second'], ['CritChance', 'Critical Hit Chance']];
// What a guide gives beside the name that says which base of that name it is: the twin of eng_engine.py's said_numbers, which says why
function saidNumbers(g) {
  const s = g.stats || {}, base = g.base || (g.unique ? uniqueBase(g.name) : g.name) || '';
  const id = String(s['Base Type Id'] || s['Base ID'] || ''), own = /^Metadata\/Items\/[\w/]+$/.test(id) ? id : '';
  // (a unique written in the version our list opens it in, as the guide names none: the engine says so where there are several)
  const any = g.anyVersion ? ['version=any'] : [];
  if (!own && !(g.unique && (s['Runic Ward'] || s.Ward)) && !(baseLines().twice || []).includes(base)) return any.length ? ['Our Numbers: version=any'] : [];
  const out = {};
  for (const [k, name] of NUMBERS) { const v = /^\d+(?:\.\d+)?/.exec(String(s[name] || '').replace(/,/g, '')); if (v) out[k] = v[0]; }
  const list = Object.entries(out).map(([k, v]) => `${k}=${v}`);
  return own || list.length || any.length ? ['Our Numbers: ' + [...(own ? [`id=${own}`] : []), ...list, ...any].join(';')] : [];
}

// A ring's or an amulet's catalyst where a guide says which: the twin of eng_engine.py's said_catalyst, which says why
const CATALYSTS = { Flesh: 'Life', Neural: 'Mana', Carapace: 'Defence', "Uul-Netol's": 'Physical', "Xoph's": 'Fire', "Tul's": 'Cold', "Esh's": 'Lightning', "Chayula's": 'Chaos',
  Reaver: 'Attack', Sibilant: 'Caster', Skittering: 'Speed', Adaptive: 'Attribute', Necrotic: 'Minion' };
function saidCatalyst(g) {
  if (!/ring|amulet/i.test(String(g.slot || ''))) return [];
  const s = g.stats || {};
  for (const [k, v] of Object.entries(s)) {
    const m = /^Quality \((\w+) Modifiers\)$/.exec(k), q = /\d+/.exec(String(v));
    if (m && q) return [`Our Quality: ${m[1]};${q[0]};game`];
  }
  const kind = Object.prototype.hasOwnProperty.call(CATALYSTS, s.Catalyst) ? CATALYSTS[s.Catalyst] : null, q = /^\d+/.exec(String(s.CatalystQuality || '20'));
  return kind && q ? [`Our Quality: ${kind};${q[0]};pob`] : [];
}

// An item's text (rarity, name, base, lines) with what a guide says of it beside its modifiers: its quality, and its runes by
// name, whose lines the engine writes itself: the twin of eng_engine.py's socketed and with_sockets, which say why
function withSockets(text, g) {
  const q = /^\+?(\d+)%?$/.exec(String(g.quality || (g.stats || {}).Quality || '').trim());
  const head = q && +q[1] && !/ring|amulet|belt|charm/i.test(String(g.slot || '')) ? [`Quality: ${Math.min(30, +q[1])}`] : [];
  const slugs = (g.runes || []).map((n) => String(n).toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''));
  const own = runeLines(g, slugs), known = slugs.map(runeName).filter(Boolean);
  // (a unique that always has sockets says so itself, Atziri's Splendour's six: one line, for as many as either has)
  const has = known.length ? /^Sockets: ([S ]+)\n/m.exec(text) : null;
  if (has) text = text.replace(has[0], () => '');
  // Cadigan's Epiphany makes the item's sockets one jewel socket: a J, or the jewel in it counts for nothing (26 Dec 2026, eng_engine.py)
  if (known.length) head.push('Sockets: ' + (known.includes("Cadigan's Epiphany") ? 'J' : Array(Math.max(known.length, has ? has[1].split('S').length - 1 : 0)).fill('S').join(' ')), ...known.map((n) => 'Rune: ' + n));
  const t = text.split('\n'), at = /^Rarity: (UNIQUE|RARE)/.test(t[0]) ? 3 : 2;
  // what it is anointed with: only the passive went out, so in the calculator the amulet showed none and the passive cost a
  // point (24 Dec 2026)
  const anoint = g.anoint && !/^(\{[^}]*\})*Allocates /m.test(text) ? ['{enchant}Allocates ' + g.anoint] : [];
  return [...t.slice(0, at), ...(g.pob ? [] : [...saidNumbers(g), ...saidCatalyst(g)]), ...head, ...t.slice(at), ...own.map((x) => '{enchant}{rune}' + x), ...anoint].join('\n');
}

// A unique's own name and the version a guide wrote after it: the twin of eng_engine.py's unique_name
let UNIQUE_NAMES = null;
const plain = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
function uniqueName(name) {
  uniqueBase('');
  if (!UNIQUE_NAMES) UNIQUE_NAMES = new Map(Object.keys(UNIQUE_BASE).map((k) => [plain(k), k]));
  if (Object.prototype.hasOwnProperty.call(UNIQUE_BASE, name)) return [name, ''];
  const m = /^(.*?)\s*\(([^()]*)\)$/.exec(name || '');
  for (const [n, v] of [[name || '', ''], ...(m ? [[m[1], m[2]]] : [])]) { const k = UNIQUE_NAMES.get(plain(n)); if (k) return [k, v]; }
  return [name, ''];
}

// A unique as a guide writes it, under its own name and in the version named ("The Vertex (equipment)", "Darkness Enthroned
// (helmet)", "Morior Invictus (life)"): the twin of eng_engine.py's named
function named(g) {
  if (!g.unique || g.raw || g.pob) return g;
  const [name, v] = uniqueName(g.name);
  if (name === g.name) return g;
  g = { ...g, name };
  if (name === 'The Vertex' && v) {
    const line = v.toLowerCase() === 'equipment' ? 'Equipment has no Attribute Requirements' : 'Skill Gems have no Attribute Requirements';
    g.mods = (g.mods || []).map((x) => (x === 'Equipment/Skill Gems have no Attribute Requirements' ? line : x));
  }
  const text = uniqueText(name, g.base);
  if (v && text && !(g.mods || []).some((m) => m && !m.startsWith('Rune:'))) {
    const at = text.split('\n').filter((x) => x.startsWith('Variant: ')).map((x) => x.slice(9).trim().toLowerCase()).indexOf(v.toLowerCase());
    if (at >= 0) {
      const key = text.includes('Has Alt Variant Three: true') ? 'Selected Alt Variant' : 'Selected Variant';
      return { ...g, pob: withSockets('Rarity: UNIQUE\n' + text.replace(new RegExp(`^${key}: \\d+`, 'm'), () => `${key}: ${at + 1}`), g) };
    }
  }
  return g;
}

// a line with a roll for each of its ranges ("{range:0.5,0}Adds (1-4) to (69-97) ...") with its numbers: this engine reads one
// roll a line, and took the middle for both (24 Dec 2026)
// A rune's line the game shows on two, copied as two: neither half was read (25 Dec 2026)
const twoRolls = (text) => text.split('\n').map((l) => (/\{range:[\d.]*,/.test(l) ? rolled(l) : l)).join('\n')
  .replace(/(Movement Speed also) *\n(?:\{[^}\n]*\})*(apply to Energy Shield Recharge Rate)/g, '$1 $2');
// The line of the item's base, or of the unique itself, that a guide leaves out (base_lines.json): the twin of eng_engine.py's with_own, which
// says why (27 Dec 2026)
let BASE_LINES = null;
const baseLines = () => { if (!BASE_LINES) { try { BASE_LINES = JSON.parse(fs.readFileSync(path.join(ENGINE_DIR, 'base_lines.json'), 'utf8')); } catch { BASE_LINES = { bases: {}, uniques: {} }; } } return BASE_LINES; };
function withOwn(g, mods) {
  const all = g.unique ? baseLines().uniques : baseLines().bases, own = Object.prototype.hasOwnProperty.call(all, g.name || '') ? all[g.name] : null;
  if (!own) return mods;
  const num = /\(?(-?\d+(?:\.\d+)?)(?:-(-?\d+(?:\.\d+)?)\))?/g, bare = (t) => t.replace(/^(?:\{[^}]*\})+/, '');
  const shape = (t) => bare(t).toLowerCase().replace(num, '#').replace(/[+\s]/g, '');
  const first = (t) => { const m = [...bare(t).matchAll(num)][0]; return m ? [+m[1], +(m[2] || m[1])] : [0, 0]; };
  const has = (line) => { const [lo, hi] = first(line); return mods.some((m) => shape(m) === shape(line) && (lo === hi || (first(m)[0] >= Math.min(lo, hi) && first(m)[0] <= Math.max(lo, hi) * 1.5))); };
  return [...own.filter((x) => !has(x)), ...mods];
}

function itemText(g) {
  g = named(g);
  if (g.raw) return twoRolls(g.raw.replace(/\r\n/g, '\n').trim());
  // an item from a the calculator file: the calculator's own text for it, so its quality, sockets, runes and chosen
  // version count (our lines lost them: a socketed body armour's "per Socket filled" gave nothing; audit 2026-12-07)
  if (g.pob) return twoRolls(g.pob.replace(/\r\n/g, '\n').trim());
  if (g.class === 'rune') return ['Rarity: NORMAL', bodyRune(g), '--------', ...(g.mods || []).filter(Boolean)].join('\n');      // a rune on the body: its name and what it gives there
  // Mageblood's rolled Legacies as the guides write them, "Legacy of Bismuth (+45% to all Elemental Resistances)": the
  // engine reads only the effect (audit, 12 Dec 2026: 46 builds had their Legacies count for nothing)
  const mods = (g.mods || []).filter((m) => m && !m.startsWith('Rune:'))
    // (one with two effects is two lines: as one the engine read neither, 25 Dec 2026)
    .flatMap((m) => { const k = /^Legacy of [A-Za-z' ]+ \((.+)\)$/.exec(m); return k ? k[1].split('; ') : [m]; }).map((m) => m
    .replace(/\((-?[\d.]+)\s*[\u2013\u2014]\s*(-?[\d.]+)\)/g, '($1-$2)'));      // a range with a long dash counted for nothing (eng_engine.py's twin)
  // a unique with no lines of its own (most guides only name it): the calculator's own text for it, so its life,
  // resistances, Spirit ... count, not just its base's armour (tools/unique_texts.py; audit, 2026-12-07)
  if (g.unique && !mods.length && uniqueText(g.name, g.base)) {
    const text = uniqueText(g.name, g.base);
    return withSockets('Rarity: UNIQUE\n' + text, text.includes('\nSelected ') ? { ...g, anyVersion: true } : g);
  }
  let head;
  if (g.unique) {
    const base = g.base || uniqueBase(g.name) || '';
    head = base ? ['Rarity: UNIQUE', g.name || 'Unique', base] : ['Rarity: UNIQUE', g.name || 'Unique'];
  } else {
    let rarity = (g.rarity || (mods.length ? 'rare' : 'normal')).toUpperCase();
    if (!['NORMAL', 'MAGIC', 'RARE'].includes(rarity)) rarity = 'RARE';
    head = rarity === 'RARE' ? ['Rarity: ' + rarity, 'Planned item', g.name || ''] : ['Rarity: ' + rarity, g.name || ''];
  }
  return withSockets(head.concat(withOwn(g, mods)).join('\n'), g);
}

// A jewel in a tree socket {node, jewel, name, unique, mods, calculator} -> our gear entry for itemText. Its name loses what our
// pages add to it ("From Nothing (Blood Magic) (unique)" -> "From Nothing"); a rare one's name is its base (Sapphire).
// tree.json's names for a Controlled Metamorphosis' rings -> the jewel's own words
const RING = { VerySmall: 'Very Small', MediumSmall: 'Medium-Small', MediumLarge: 'Medium-Large', VeryLarge: 'Very Large' };
const START_WORD = { Witch: 'Sorceress', Huntress: 'Ranger', Duelist: 'Mercenary', Monk: 'Shadow', Druid: 'Templar' };      // import/tree_rules.js says why
function jewelItem(j) {
  // the guides' "Time Lost Sapphire" is the game's Time-Lost Sapphire; its radius is Small until a line of its own makes it larger
  const name = String(j.name || j.jewel || '').replace(/(\s*\([^)]*\))+$/, '').trim().replace(/^Time Lost (?=Ruby|Emerald|Sapphire|Diamond)/, 'Time-Lost ');
  // lines: a guide jewel's modifiers in the game's words (its mods may be codes the engine cannot read)
  let mods = (j.lines || j.mods || []).filter((x) => x);
  if (mods.length && /^(Time-Lost |Against the Darkness$|From Nothing$)/i.test(name)) mods = ['Radius: Small', ...mods];      // (without it From Nothing makes the calculator break off, 23 Dec 2026)
  // its ring is given by a line ("Only affects Passives in Medium Ring"); our pages keep it in the name
  const ring = /\((\w+?) ring\)/.exec(j.name || '');
  // (one a guide only names was sent as the Medium Ring, whatever its name says, 24 Dec 2026)
  if (name === 'Controlled Metamorphosis' && ring && !mods.length && !j.pob) mods = [`Only affects Passives in ${RING[ring[1]] || ring[1]} Ring`, 'Passives in Radius can be Allocated without being connected to your tree', '-(20-5)% to all Elemental Resistances'];
  if (name === 'Controlled Metamorphosis' && mods.length) mods = ['Radius: Variable', ...mods, ...(!ring || mods.some((x) => /Passives in.*Ring/.test(x)) ? [] : [`Only affects Passives in ${RING[ring[1]] || ring[1]} Ring`])];
  // a guide's Split Personality has its start in the name only; without the line it was sent as the Warrior's, the last of its six
  // versions (23 Dec 2026: 90 passives of a Witch's start were lost in the calculator)
  const from = /\((\w+)'s start\)/.exec(j.name || '');
  if (name === 'Split Personality' && from && !mods.length && !j.pob) mods = [`Can Allocate Passive Skills from the ${START_WORD[from[1]] || from[1]}'s starting point`];
  const g = { name, unique: !!j.unique, mods, pob: j.pob || '' };
  if (!g.unique) g.rarity = j.rarity || (g.mods.length ? 'rare' : 'normal');
  return g;
}

// The skill a worn amulet gives (Lament, Portent and Absent Amulet: "Grants Skill: Level 18 Eternal Rage") -> [its gem's name, the
// words that mark a skill group as this item's], or null. the calculator took the row a guide lists for it as a gem of its own: the
// skill stood there twice, and one of them held Spirit the amulet's does not (26 Dec 2026; eng_engine.py twin)
function amuletSkill(gear) {
  for (const [k, g] of (gear || []).entries()) {
    if (slotOf(g.slot) !== 'Amulet') continue;
    const rows = itemText(g).split('\n').map((x) => x.trim()).filter(Boolean);
    const m = rows.map((x) => /^(?:\{[^}]*\})*Grants Skill: Level \d+ (.+)$/.exec(x)).find(Boolean), at = rows.findIndex((x) => x.startsWith('Rarity:'));
    // (only these three: Choir of the Storm's Lightning Bolt, a triggered skill, is put right in tools/eng_hooks_rest.py)
    if (!m || at < 0 || rows.length <= at + 2 || !/\b(?:Lament|Portent|Absent) Amulet\b/.test(rows.slice(at + 1, at + 3).join(' | '))) continue;
    const name = /rare|unique/i.test(rows[at]) ? `${rows[at + 1]}, ${rows[at + 2]}` : rows[at + 1];
    return [m[1].trim(), ` source="${esc(`Item:${k + 1}:${name}`)}" slot="Amulet"`];
  }
  return null;
}
const isSquire = (gem) => String(gem || '').endsWith('SquireCompanion');
const squireSlot = (s) => {
  const slot = { mainhand: 'Weapon 1', offhand: 'Weapon 2' }[String(s || '').trim().toLowerCase()] || slotOf(s);
  return ['Weapon 1', 'Weapon 2', 'Helmet', 'Body Armour', 'Gloves', 'Boots'].includes(slot) ? slot : '';
};
let GEM_NAMES = null;
function gemName(gem) {
  if (!GEM_NAMES) { try { GEM_NAMES = new Map(JSON.parse(fs.readFileSync(path.join(ENGINE_DIR, '..', 'data', 'gems.json'), 'utf8')).gems.map((g) => [g.id, g.name])); } catch { GEM_NAMES = new Map(); } }
  return GEM_NAMES.get(gem);
}

function pageToXml(req, classes) {
  const cls = req.cls, alloc = req.alloc || [];
  const nodes = alloc.map(([i]) => String(i));
  // the jewels in the tree's sockets (item ids from 1000, apart from the gear's)
  const jewels = (req.jewels || []).filter((j) => j && j.node && (SINISTER.has(+j.node) || nodes.includes(String(j.node))));
  const sets = { 1: alloc.filter(([, m]) => m === 1).map(([i]) => String(i)), 2: alloc.filter(([, m]) => m === 2).map(([i]) => String(i)),
    3: alloc.filter(([, m]) => m === 3).map(([i]) => String(i)) };          // III: the Master at Arms' Manifold Master (1.0)
  const attr = { Strength: [], Dexterity: [], Intelligence: [] };
  for (const [i, a] of req.attr || []) if (attr[a]) attr[a].push(String(i));
  // the quest rewards sent as lines go into their quests' own boxes (headless.lua questLinesIntoBoxes), but for the boxes set by hand
  const ourQuest = req.quest && req.quest.lines ? ` ourQuest="${esc(Object.keys(req.config || {}).filter((k) => /^quest/.test(k)).join('\n')).replace(/\n/g, '&#10;')}"` : '';
  // the versions of a skill's damage once more, for a skill no gem here gives (headless.lua engLoadXML)
  const picked = Object.entries(req.parts || {}).filter(([k, n]) => /^\w+$/.test(k) && int(n, 0) > 0).map(([k, n]) => `${k}=${int(n, 1)}`), ourParts = picked.length ? ` ourParts="${picked.join(';')}"` : '';
  // command: the Command Skill of the main skill's minion the numbers are for ("its id:which kind of damage"; headless.lua pickCommand)
  const ourCommand = /^\w+:\d+$/.test(req.command || '') ? ` ourCommand="${req.command}"` : '';
  const L = ['<?xml version="1.0" encoding="UTF-8"?>', '<PathOfBuilding2>',
    `<Build level="${int(req.level, 1)}" targetVersion="0_1" className="${esc(cls)}" ascendClassName="${esc(req.ascName || 'None')}" `
    + `mainSocketGroup="${int(req.mainSkill, 1)}"${req.mainGroup && int(req.mainGroup, 1) === int(req.mainSkill, 1) ? ` ourMain="${int(req.mainGroup, 1)}"${req.mainActive ? ` ourActive="${int(req.mainActive, 1)}"` : ''}${req.mainName ? ` ourName="${esc(req.mainName)}"` : ''}` : ''}${ourQuest}${ourParts}${ourCommand} viewMode="CALCS">`,      // (ourMain: headless.lua engLoadXML; not when another main skill was put over it, as the Build check does)
    // the beasts tamed and spectres bound: the calculator lets a Companion or Spectre gem summon only one listed here
    ...[...new Set((req.skills || []).map((r) => minionGem(r.minion, r.monster)).filter(Boolean)
      .map((mg) => `<${mg[0] === COMPANION_GEM ? 'BeastCompanion' : 'Spectre'} id="${esc(mg[1])}"/>`))].sort(),
    '</Build>',
    '<Tree activeSpec="1">',
    `<Spec title="${esc(req.title || 'tree page')}" treeVersion="${TREE}" classInternalId="${classes[cls] || 0}" ascendancyInternalId="${esc(req.asc || '')}" `
    + `nodes="${nodes.join(',')}" masteryEffects="">`,
    `<WeaponSet1 nodes="${sets[1].join(',')}"/>`, `<WeaponSet2 nodes="${sets[2].join(',')}"/>`,
    ...(sets[3].length ? [`<WeaponSet3 nodes="${sets[3].join(',')}"/>`] : []),
    `<Overrides><AttributeOverride strNodes="${attr.Strength.join(',')}" dexNodes="${attr.Dexterity.join(',')}" intNodes="${attr.Intelligence.join(',')}"/>${(req.variants || []).map(([n, e]) => `<VariantOverride nodeId="${parseInt(n, 10)}" effectId="${parseInt(e, 10)}"/>`).join('')}</Overrides>`,
    '<Sockets>' + jewels.map((j, k) => `<Socket nodeId="${int(j.node, 0)}" itemId="${1000 + k}"/>`).join('') + '</Sockets>',
    '</Spec>', '</Tree>', '<Skills activeSkillSet="1" defaultGemLevel="normalMaximum" defaultGemQuality="0"><SkillSet id="1">'];
  // parts: the version of a skill's damage to work out, { SparkPlayer: 2 } (its second, Cold-Infused), by the engine's name
  // for the skill; the calculator reads it from the gem that gives the skill, and passes over it on any other
  const parts = Object.entries(req.parts || {}).filter(([, n]) => int(n, 1) > 1)
    .map(([k, n]) => `<StatSetIndex grantedEffect="${esc(k)}" index="${int(n, 1)}"/><StatSetCalcsIndex grantedEffect="${esc(k)}" index="${int(n, 1)}"/>`).join('');
  const end = parts ? `>${parts}</Gem>` : '/>';
  // the weapon sets the gear holds a weapon in: a guide that gives a skill set II and lists nothing for it does not mean bare hands
  const held = new Set((req.gear || []).map((g) => /^Weapon [12]( Swap| Set 3)?$/.exec(slotOf(g.slot) || '')).filter(Boolean).map((m) => ({ ' Swap': 'set2', ' Set 3': 'set3' })[m[1]] || 'set1'));
  let worn = amuletSkill(req.gear);
  for (const r of req.skills || []) {
    if (!r.gem || String(r.gem).startsWith('?')) continue;
    let of = '';
    if (worn && gemName(r.gem) === worn[0]) { of = worn[1]; worn = null; }      // (the first row of it: a second one is a gem of its own)
    // active: which skill of the group the calculator works out (1 = the gem itself; 2 on = the skills socketed in a meta
    // gem, as Cast on Critical's spells), so the Build check and importer can measure each triggered spell
    // the only weapon set a skill is used with ('set2'), as the calculator's ticks say it (twin of eng_engine.py)
    const ws = held.has(r.weaponSet) ? [1, 2, 3].map((n) => ` set${n}="${r.weaponSet === `set${n}`}"`).join('') : '';
    L.push(`<Skill${ws}${of} enabled="${r.off ? 'false' : 'true'}" includeInFullDPS="true" mainActiveSkill="${int(r.active, 1)}">`);
    const mg = minionGem(r.minion, r.monster);            // a named companion or spectre: the gem that summons that monster
    const extra = mg ? ` skillMinion="${esc(mg[1])}" skillMinionCalcs="${esc(mg[1])}" skillMinionSkill="${mg[2]}" skillMinionSkillCalcs="${mg[2]}"` : isSquire(r.gem) ? ' skillMinionItemSet="2" skillMinionItemSetCalcs="2"' : '';      // (what the Squire wears: the second item set, below)
    L.push(`<Gem gemId="${esc(mg ? mg[0] : r.gem)}"${specOf(mg ? '' : r.gem)} level="${int(r.level, 20)}" quality="${Math.max(0, Math.min(23, int(r.quality, 0)))}" count="${Math.max(1, Math.min(50, int(r.count, 1)))}" enabled="true" enableGlobal2="true"${extra}${end}`);
    // a skill socketed in a meta gem (Comet in Cast on Critical) has levels of its own: it goes in at the meta gem's. At level 1
    // until 25 Dec 2026, so it hit for next to nothing (eng_engine.py twin)
    // inner: what the guide says of it, by gem ({level, quality, count}; 26 Dec 2026)
    for (const s of r.supports || []) if (s) {
      const x = (r.inner || {})[s] || {}, n = Math.max(1, Math.min(50, int(x.count, 1)));
      L.push(`<Gem gemId="${esc(s)}"${specOf(s)} level="${/\/SkillGem/.test(s) ? int(x.level, 0) || int(r.level, 20) : 1}" quality="${Math.max(0, Math.min(23, int(x.quality, 0)))}"${n > 1 ? ` count="${n}"` : ''} enabled="true" enableGlobal2="true"${end}`);
    }
    L.push('</Skill>');
  }
  L.push('</SkillSet></Skills>', '<Items activeItemSet="1">');
  const slots = [], tattoos = [];
  (req.gear || []).forEach((g, k) => {
    const n = k + 1;
    const slot = slotOf(g.slot);
    if (!slot) return;
    if (onBody(slot)) { tattoos.push(`<RuneSlot slotName="${esc(slot)}" runeName="${esc(bodyRune(g))}"/>`); return; }
    L.push(`<Item id="${n}">${esc(itemText(g))}</Item>`);
    slots.push([slot, n]);
  });
  // the life flask is worn on the left and the mana flask on the right; a guide that lists them the other way round had both
  // refused, and neither counted (23 Dec 2026)
  const fl = slots.filter(([s]) => /^Flask [12]$/.test(s));
  const side = fl.map(([, n]) => (/^.*\bLife Flask$/m.test(itemText(req.gear[n - 1])) ? 'Flask 1' : /^.*\bMana Flask$/m.test(itemText(req.gear[n - 1])) ? 'Flask 2' : ''));
  if (side.every(Boolean) && new Set(side).size === side.length) fl.forEach((x, i) => { x[0] = side[i]; });
  jewels.forEach((j, k) => L.push(`<Item id="${1000 + k}">${esc(itemText(jewelItem(j)))}</Item>`));
  // weaponSet 2: the build uses weapon set II (its weapons and its passives), as the author's the calculator is set
  L.push(`<ItemSet id="1" useSecondWeaponSet="${req.weaponSet === 2 ? 'true' : 'false'}"${req.weaponSet === 3 ? ' weaponSet="3"' : ''}>` + slots.map(([s, n]) => `<Slot name="${esc(s)}" itemId="${n}"/>`).join('') + tattoos.join('') + '</ItemSet>');
  if ((req.skills || []).some((r) => isSquire(r.gem))) {
    const his = (req.squireGear || []).map((g, k) => [squireSlot(g.slot), 2000 + k, g]).filter(([s]) => s);
    for (const [, n, g] of his) L.push(`<Item id="${n}">${esc(itemText(g))}</Item>`);
    L.push('<ItemSet id="2" title="Squire" useSecondWeaponSet="false">' + his.map(([s, n]) => `<Slot name="${s}" itemId="${n}"/>`).join('') + '</ItemSet>');
  }
  // a character's own quest rewards (calc.js C.mineQuest): its quest boxes, under the page's own settings, and the
  // "Quest rewards" group of lines; eng_engine.py's page_to_xml the same
  const quest = req.quest || null;
  const cfg = Object.entries({ ...((quest && quest.inputs) || {}), ...(req.config || {}) }).map(([k, v]) => `<Input name="${esc(k)}" ${typeof v === 'boolean' ? 'boolean' : typeof v === 'number' ? 'number' : 'string'}="${esc(String(v))}"/>`).join('');
  const block = quest && quest.lines ? `<CustomModifierBlock title="Quest rewards" enabled="true">${esc(quest.lines)}</CustomModifierBlock>` : '';
  // lines typed or pasted on the page (a Waystone's): headless.lua extraIn keeps its modifiers; eng_engine.py the same
  const extra = req.extra ? `<CustomModifierBlock title="Extra lines" enabled="true">${esc(String(req.extra).slice(0, 20000))}</CustomModifierBlock>` : '';
  const forge = ((req.variants || []).filter(([n]) => +n === 15622).map(([, e]) => FORGE[+e]).filter(Boolean))[0];
  const free = forge ? `<CustomModifierBlock title="${esc("Target: Cadigan's Forge")}" enabled="true">${forge} has no base Reservation</CustomModifierBlock>` : '';
  L.push('</Items>', '<Config activeConfigSet="1"><ConfigSet id="1">' + cfg + block + extra + free + '</ConfigSet></Config>', `<Calcs><Input name="skill_number" number="${int(req.mainSkill, 1)}"/></Calcs>`, '</PathOfBuilding2>');      // (Calcs: with it the names of what an attribute shortage stops come from the main skill's weapon set)
  return L.join('\n');
}


function toXml(text) {
  text = text.trim();
  if (text.startsWith('{')) return JSON.parse(text).xml;
  if (text.startsWith('<')) return text;
  const code = text.replace(/-/g, '+').replace(/_/g, '/');
  return zlib.inflateSync(Buffer.from(code + '='.repeat((4 - (code.length % 4)) % 4), 'base64')).toString('utf8');
}

// the XML -> a build code, as its Generate button packs it (ImportTab.lua: deflate, base 64, + and / as - and _)
const toCode = (xml) => zlib.deflateSync(Buffer.from(xml, 'utf8'), { level: 9 }).toString('base64').replace(/\+/g, '-').replace(/\//g, '_');

// the worn items the calculator could not read (a new unique whose base it does not know): not in its save, so Export says so
const leftOut = (xml, gear) => {
  // (a coin's slot is written "Prospero&apos;s Coin 1"; a rune on the body has a slot of its own kind; 26 Dec 2026)
  const worn = new Set((xml.match(/<Slot [^>]*>/g) || []).filter((t) => /itemId="[1-9]/.test(t)).map((t) => ((/ name="([^"]*)"/.exec(t) || [])[1] || '').replace(/&apos;|&#39;/g, "'")));
  for (const t of xml.match(/<RuneSlot [^>]*>/g) || []) if (!/ runeName="None"/.test(t)) worn.add((/ slotName="([^"]*)"/.exec(t) || [])[1]);
  // (a charm past the belt's limit is read and saved, only its slot is shut: not one it could not read; 26 Dec 2026)
  const items = new Set((xml.match(/<Item\b[^>]*>[^]*?<\/Item>/g) || []).flatMap((t) => t.replace(/<[^>]*>/g, '').replace(/&apos;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').split(/\r?\n/).map((x) => x.trim())));
  const shut = (g) => slotOf(g.slot).startsWith('Charm ') && items.has(g.name);
  const first = (g) => { const l = String(g.raw || g.pob || '').split(/\r?\n/).map((x) => x.trim()), i = l.findIndex((x) => /^Rarity:/.test(x)); return g.name || (i >= 0 && l[i + 1]) || g.slot; };
  return [...new Set((gear || []).filter((g) => slotOf(g.slot) && !worn.has(slotOf(g.slot)) && !shut(g)).map(first))];
};

// ---- the process: one request at a time -----------------------------------------------------------------------------
const port = process.parentPort;
let eng = null;
try {
  eng = new Engine();
  port.postMessage({ ready: true, seconds: Math.round(eng.startSeconds * 10) / 10 });
} catch (e) {
  port.postMessage({ failed: String(e.message || e).slice(0, 2000) });
}
port.on('message', (e) => {
  const { id, req } = e.data || {};
  let body;
  try {
    if (!eng) throw new Error('The calculator did not start');
    if (req.character || req.export) eng.held = null;
    if (req.character) {                // Character panel: GGG's answer -> a build, by the calculator's own import
      port.postMessage({ id, body: { ok: true, xml: eng.call('engImportCharacter', req.character, req.noSwap ? '1' : '0'), left: eng.call('engImportLeft').split('\n').filter(Boolean) } });
      return;
    }
    if (req.export) {                   // Export this build: the calculator's own save of the page's build, as a code
      eng.call('engLoadXML', pageToXml({ ...req.page, command: '' }, eng.classes), 'build');      // (a Command picked is ours to show, not the build's)
      const saved = eng.call('engExportXML');
      port.postMessage({ id, body: { ok: true, code: toCode(saved), left: leftOut(saved, req.page.gear) } });
      return;
    }
    if (req.texts) {                    // "Wear it" in Build Stats: the guide's items as item texts, to copy into your own gear
      port.postMessage({ id, body: { ok: true, texts: req.texts.map((g) => itemText(g)) } });
      return;
    }
    const page = req.page || {};
    const xml = req.xml ? toXml(req.xml) : pageToXml(req.page, eng.classes);
    body = { ok: true, out: eng.calc(xml, req.name || 'build', !!page.options, !!page.power, page.supportWorth || '') };
    // tries: passives and whole trees tried on it (Make me a tree)
    if (page.tries) body.out._tries = eng.tries(page.tries, page.trySeconds, page.tryGroups);
    // swaps: items to try in the build, one at a time (the right-hand Build check's guide items)
    if (req.swaps && req.swaps.length) body.swaps = eng.swaps(req.swaps, req.page);
  } catch (err) {
    body = { ok: false, error: String(err.message || err).slice(0, 2000) };
  }
  port.postMessage({ id, body });
});

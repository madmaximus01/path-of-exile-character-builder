// Small helpers that behave exactly like the Python the import tools were written in (tools/*.py), so the JavaScript
// readers give the same build files: Python's round() (halves to even, on the number's exact value), str.title(),
// str.split(), splitlines(), int(), ElementTree's XML reading, html.unescape, and file reading.
'use strict';
const { shared } = require('./data_file');
const fs = require('fs');

// Python's round(x, n): the nearest number with n decimals, a tie (only an exact half) going to the even one
function pyRound(x, n = 0) {
  if (!Number.isFinite(x)) return x;
  const neg = x < 0, ax = Math.abs(x);
  const s = ax.toFixed(Math.min(100, n + 30));
  const [ip, fp = ''] = s.split('.');
  let k = BigInt(ip + fp.slice(0, n));
  const rest = fp.slice(n);
  if (rest[0] > '5' || (rest[0] === '5' && /[1-9]/.test(rest.slice(1)))) k += 1n;
  else if (rest[0] === '5' && k % 2n === 1n) k += 1n;   // an exact half: to the even one
  let str = k.toString();
  if (n > 0) { str = str.padStart(n + 1, '0'); str = str.slice(0, -n) + '.' + str.slice(-n); }
  const v = Number(str);
  return neg ? -v : v;
}
// Python's int(x) of a float: toward zero
const pyInt = (x) => Math.trunc(x);

// Python's str.title(): a letter is upper case after anything that is not a letter, lower case after a letter
function pyTitle(s) {
  let out = '', prev = false;
  for (const c of String(s)) {
    const cased = c.toLowerCase() !== c.toUpperCase();
    out += cased ? (prev ? c.toLowerCase() : c.toUpperCase()) : c;
    prev = cased;
  }
  return out;
}
// Python's str.split() with no argument: runs of white space, no empty pieces
const pySplit = (s) => { const t = String(s).trim(); return t ? t.split(/\s+/) : []; };
// Python's str.splitlines()
const LINE_BREAKS = new RegExp('\r\n|[\n\r\x0b\x0c\x1c\x1d\x1e' + String.fromCharCode(0x85, 0x2028, 0x2029) + ']');
const pySplitlines = (s) => { const parts = String(s).split(LINE_BREAKS); if (parts.length && parts[parts.length - 1] === '') parts.pop(); return parts; };
// Python's str.isdigit() for the plain digits these files use
const isDigit = (s) => /^\d+$/.test(String(s ?? ''));
// int(text) as Python reads it (white space around allowed); NaN when it would raise
const pyIntText = (s) => (/^\s*[-+]?\d+\s*$/.test(String(s)) ? parseInt(String(s).trim(), 10) : NaN);

// the first item with the largest (or smallest) key, as Python's max()/min() keep the first of equals
function maxBy(arr, key) { let best, bk; for (const x of arr) { const k = key(x); if (best === undefined || cmp(k, bk) > 0) { best = x; bk = k; } } return best; }
function minBy(arr, key) { let best, bk; for (const x of arr) { const k = key(x); if (best === undefined || cmp(k, bk) < 0) { best = x; bk = k; } } return best; }
// Python's comparison of numbers, text, booleans and tuples (arrays)
function cmp(a, b) {
  if (Array.isArray(a)) {
    for (let i = 0; i < Math.min(a.length, b.length); i++) { const c = cmp(a[i], b[i]); if (c) return c; }
    return a.length - b.length;
  }
  if (typeof a === 'boolean') a = +a;
  if (typeof b === 'boolean') b = +b;
  return a < b ? -1 : a > b ? 1 : 0;
}
// Python's sorted(arr, key=...): stable
const sortBy = (arr, key) => arr.map((x, i) => [key(x), i, x]).sort((p, q) => cmp(p[0], q[0]) || p[1] - q[1]).map((p) => p[2]);
const sortedNums = (it) => [...it].sort((a, b) => a - b);
const sortedText = (it) => [...it].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
// dict.fromkeys(list): each once, first place kept
const uniq = (arr) => [...new Set(arr)];

const readJson = (f) => shared(f);
const readText = (f) => fs.readFileSync(f, 'utf8');
// json.dumps(x, ensure_ascii=False, indent=1) is how the Python tools write build files; JSON.stringify(x, null, 1) reads the same
// (the list of builds and the register of imports: written beside the old one and put in its place once whole. Stopped halfway, by a power
// cut say, the program was left with no builds at all, 26 Dec 2026)
const WHOLE = /[\\/](index|_imported)\.json$/;
function writeJson(f, x, indent = 1) {
  const text = indent ? JSON.stringify(x, null, indent) : JSON.stringify(x);
  if (WHOLE.test(f)) {
    const part = `${f}.new`;
    try {
      const fd = fs.openSync(part, 'w');
      try { fs.writeFileSync(fd, text, 'utf8'); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      fs.renameSync(part, f); return;
    } catch { fs.rmSync(part, { force: true }); }      // (another program has the old one open: written over, as before)
  }
  fs.writeFileSync(f, text, 'utf8');
}
// the register of imports; a damaged one stopped every import and every "Delete" for good (the program fills it again: keep.js)
const readReg = (f) => { try { const r = readJson(f); return r && typeof r === 'object' && !Array.isArray(r) ? r : {}; } catch { return {}; } };

// ---- XML, read the way Python's xml.etree.ElementTree reads it ---------------------------------------------------------
class XmlError extends Error {}
const XML_ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
function xmlEntities(s) {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[A-Za-z][A-Za-z0-9]*);?/g, (m, e) => {
    if (!m.endsWith(';')) throw new XmlError('not well-formed (invalid token)');
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    if (e in XML_ENT) return XML_ENT[e];
    throw new XmlError(`undefined entity &${e};`);
  });
}
class El {
  constructor(tag, attrs) { this.tag = tag; this.attrib = attrs; this.children = []; this.text = null; this.tail = null; }
  get(k) { return Object.prototype.hasOwnProperty.call(this.attrib, k) ? this.attrib[k] : null; }
  find(tag) { return this.children.find((c) => c.tag === tag) || null; }
  findall(tag) { return this.children.filter((c) => c.tag === tag); }
  [Symbol.iterator]() { return this.children[Symbol.iterator](); }
}
function parseXml(src) {
  src = String(src).replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  let i = 0;
  const stack = [];
  let root = null;
  const addText = (t) => {
    if (!stack.length) { if (t.trim()) throw new XmlError('junk after document element'); return; }
    const top = stack[stack.length - 1];
    const txt = xmlEntities(t);
    if (top.children.length) { const last = top.children[top.children.length - 1]; last.tail = (last.tail || '') + txt; }
    else top.text = (top.text || '') + txt;
  };
  while (i < src.length) {
    const lt = src.indexOf('<', i);
    if (lt < 0) { addText(src.slice(i)); break; }
    if (lt > i) addText(src.slice(i, lt));
    if (src.startsWith('<?', lt)) { const e = src.indexOf('?>', lt); if (e < 0) throw new XmlError('unclosed token'); i = e + 2; continue; }
    if (src.startsWith('<!--', lt)) { const e = src.indexOf('-->', lt); if (e < 0) throw new XmlError('unclosed token'); i = e + 3; continue; }
    if (src.startsWith('<![CDATA[', lt)) {
      const e = src.indexOf(']]>', lt); if (e < 0) throw new XmlError('unclosed CDATA section');
      const t = src.slice(lt + 9, e);
      if (!stack.length) throw new XmlError('syntax error');
      const top = stack[stack.length - 1];
      if (top.children.length) { const last = top.children[top.children.length - 1]; last.tail = (last.tail || '') + t; } else top.text = (top.text || '') + t;
      i = e + 3; continue;
    }
    if (src.startsWith('<!', lt)) { const e = src.indexOf('>', lt); if (e < 0) throw new XmlError('unclosed token'); i = e + 1; continue; }
    if (src[lt + 1] === '/') {
      const e = src.indexOf('>', lt); if (e < 0) throw new XmlError('unclosed token');
      const name = src.slice(lt + 2, e).trim();
      const top = stack.pop();
      if (!top || top.tag !== name) throw new XmlError('mismatched tag');
      i = e + 1; continue;
    }
    // a start tag: its name, then attributes (a quoted value may hold a '>')
    const m = /^<([A-Za-z_:][-A-Za-z0-9_:.]*)/.exec(src.slice(lt, lt + 200));
    if (!m) throw new XmlError('not well-formed (invalid token)');
    let j = lt + m[0].length;
    const attrs = {};
    for (;;) {
      while (/\s/.test(src[j] || '')) j++;
      if (src[j] === '/' && src[j + 1] === '>') { j += 2; break; }
      if (src[j] === '>') { j += 1; break; }
      const am = /^([A-Za-z_:][-A-Za-z0-9_:.]*)\s*=\s*(["'])/.exec(src.slice(j, j + 300));
      if (!am) throw new XmlError('not well-formed (invalid token)');
      const q = am[2], start = j + am[0].length, end = src.indexOf(q, start);
      if (end < 0) throw new XmlError('unclosed token');
      const raw = src.slice(start, end);
      if (raw.includes('<')) throw new XmlError('not well-formed (invalid token)');
      if (am[1] in attrs) throw new XmlError('duplicate attribute');
      attrs[am[1]] = xmlEntities(raw.replace(/[\t\n]/g, ' '));
      j = end + 1;
    }
    const el = new El(m[1], attrs);
    if (stack.length) stack[stack.length - 1].children.push(el);
    else if (root) throw new XmlError('junk after document element');
    else root = el;
    if (src[j - 2] !== '/') stack.push(el);
    i = j;
  }
  if (stack.length || !root) throw new XmlError(root ? 'no element found' : 'no element found');
  return root;
}

// ---- Python's html.unescape for the characters pages use ---------------------------------------------------------------
const HTML_ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…',
  rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', middot: '·', copy: '©', reg: '®', trade: '™',
  bull: '•', times: '×', deg: '°', eacute: 'é', laquo: '«', raquo: '»', rarr: '→', larr: '←', hearts: '♥' };
function htmlUnescape(s) {
  return String(s).replace(/&(#[xX][0-9a-fA-F]+|#\d+|[A-Za-z][A-Za-z0-9]*);?/g, (m, e) => {
    if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '�'; }
    return e in HTML_ENT ? HTML_ENT[e] : m;
  });
}

module.exports = { pyRound, pyInt, pyTitle, pySplit, pySplitlines, isDigit, pyIntText, maxBy, minBy, cmp, sortBy, sortedNums, sortedText, uniq,
  readJson, readReg, readText, writeJson, parseXml, XmlError, htmlUnescape };

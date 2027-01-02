// JSON read the way Python's json module reads it: an object's keys keep the file's order even when they look like

// planner's jewels and attributes). Objects are plain objects; entries(o) gives their keys in the file's order.
'use strict';
const KEYS = Symbol('keys');

function parse(text, start = 0) {
  let i = start;
  const s = text;
  const ws = () => { while (i < s.length) { const c = s.charCodeAt(i); if (c === 32 || c === 9 || c === 10 || c === 13) i++; else break; } };
  const fail = (what) => { throw new SyntaxError(`${what} at ${i}`); };
  function str() {
    i++;                                            // the opening quote
    let out = '', from = i;
    for (;;) {
      if (i >= s.length) fail('unterminated string');
      const c = s.charCodeAt(i);
      if (c === 34) { out += s.slice(from, i); i++; return out; }
      if (c === 92) {
        out += s.slice(from, i);
        const e = s[i + 1];
        if (e === 'u') { out += String.fromCharCode(parseInt(s.slice(i + 2, i + 6), 16)); i += 6; }
        else { out += { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' }[e] ?? fail('bad escape'); i += 2; }
        from = i;
      } else i++;
    }
  }
  function value() {
    ws();
    const c = s[i];
    if (c === '{') {
      i++; const o = {}; const keys = [];
      Object.defineProperty(o, KEYS, { value: keys, enumerable: false });
      ws();
      if (s[i] === '}') { i++; return o; }
      for (;;) {
        ws(); if (s[i] !== '"') fail('expected a key');
        const k = str(); ws(); if (s[i] !== ':') fail('expected :'); i++;
        const v = value();
        if (!Object.prototype.hasOwnProperty.call(o, k)) keys.push(k);
        o[k] = v;
        ws();
        if (s[i] === ',') { i++; continue; }
        if (s[i] === '}') { i++; return o; }
        fail('expected , or }');
      }
    }
    if (c === '[') {
      i++; const a = []; ws();
      if (s[i] === ']') { i++; return a; }
      for (;;) { a.push(value()); ws(); if (s[i] === ',') { i++; continue; } if (s[i] === ']') { i++; return a; } fail('expected , or ]'); }
    }
    if (c === '"') return str();
    if (s.startsWith('true', i)) { i += 4; return true; }
    if (s.startsWith('false', i)) { i += 5; return false; }
    if (s.startsWith('null', i)) { i += 4; return null; }
    if (s.startsWith('NaN', i)) { i += 3; return NaN; }
    if (s.startsWith('Infinity', i)) { i += 8; return Infinity; }
    if (s.startsWith('-Infinity', i)) { i += 9; return -Infinity; }
    const m = /^-?\d+(\.\d+)?([eE][-+]?\d+)?/.exec(s.slice(i, i + 40));
    if (!m) fail('unexpected character');
    i += m[0].length;
    return Number(m[0]);
  }
  const v = value();
  return [v, i];
}

// the whole text must be one value (json.loads)
function loads(text) { const [v, end] = parse(text, 0); let i = end; while (i < text.length && /\s/.test(text[i])) i++; if (i < text.length) throw new SyntaxError('extra data'); return v; }
// one value at the start of the text, the rest ignored (json.JSONDecoder().raw_decode)
function rawDecode(text, start = 0) { let i = start; while (/\s/.test(text[i] || '')) i++; return parse(text, i); }
const entries = (o) => (o && o[KEYS] ? o[KEYS].map((k) => [k, o[k]]) : Object.entries(o || {}));
const keys = (o) => (o && o[KEYS] ? o[KEYS].slice() : Object.keys(o || {}));
const values = (o) => entries(o).map((e) => e[1]);

// json.dumps(o) with no spaces' worth of care: keys in their read order (as Python writes them back)
function dumps(o) {
  if (o === null || o === undefined) return 'null';
  if (typeof o === 'number') return Number.isFinite(o) ? String(o) : o > 0 ? 'Infinity' : o < 0 ? '-Infinity' : 'NaN';
  if (typeof o === 'string' || typeof o === 'boolean') return JSON.stringify(o);
  if (Array.isArray(o)) return '[' + o.map(dumps).join(', ') + ']';
  return '{' + entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => JSON.stringify(k) + ': ' + dumps(v)).join(', ') + '}';
}

module.exports = { loads, rawDecode, entries, keys, values, dumps };

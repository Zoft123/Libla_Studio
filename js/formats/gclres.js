// GCL resources (the string and value-list table of a stage script, scenerio.gcx / a decompiled resources.gcl) and
// the text the game writes into layouts from them.
//
// GCX layout (port of gclc's gcx.py, little-endian): u32 timestamp; u32 proc table terminated by 0xFFFFFFFF; block
// header {u32 proc_area, resource_table, string_data, font_data, seed} relative to the block; resource_table: u32 per
// resource = offset into string_data | 0x80000000 for a string (s) resource, else a value list (v); string_data is
// XOR-encrypted with an LCG when seed != 0.
//
// A value list is {group, key, one string number per language}. The game registers the script's resources as sets:
// a run of value lists followed by its strings, and a value list's string numbers count from the first string of
// its set. Two lookups use them (MGO2 PS3):
//   FUN_0023ca38(la)          every value list whose group is the layout's name hash: LA_GetObject(la, key) gets
//                             that list's string for the current language (LA_SetString) - runs at layout setup
//   GetGclString2(group, n)   the n-th value list of the group (file order); GetGclString(n) = group "lobby"
//   FUN_0023e4a0(group, key)  the value list of the group with that key (script actors: -resource <group> <key>)
// Both turn "\n" into a line break (only when the string contains one) and cut the string at "\0".
import { strcode } from '../core/bin.js';
import { Gcx } from './gcx.js';

export const LANGUAGES = ['JP', 'EN', 'FR', 'DE', 'IT', 'ES'];   // value-list columns
const u8 = new TextDecoder('utf-8');

const u32 = (b, o) => (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0;

function lcgXor(data, seed) {
  // gcx.py lcg_xor: x = x * 0x7D2B89DD + 0xCF9; key byte = x >> 15
  const out = new Uint8Array(data.length);
  let x = seed >>> 0;
  for (let i = 0; i < data.length; i++) {
    x = (Math.imul(x, 0x7D2B89DD) + 0xCF9) >>> 0;
    out[i] = data[i] ^ ((x >>> 15) & 0xFF);
  }
  return out;
}

// integer value of one GCL value (literals, small ints, strcode arrays); [value, next offset] or null
const LIT = { 1: 2, 2: 1, 3: 1, 4: 1, 6: 3, 8: 2, 9: 4, 10: 4, 14: 2 };
function intValue(b, p) {
  const t = b[p];
  if (t === undefined) return null;
  if (t >= 0xC0) return [(t & 0x3F) - 1, p + 1];
  if (t === 13) return [b[p + 1] | b[p + 2] << 8 | b[p + 3] << 16, p + 5];
  const k = LIT[t];
  if (!k) return null;
  let v = 0;
  for (let i = k - 1; i >= 0; i--) v = v * 256 + b[p + 1 + i];
  if (t === 1 && v & 0x8000) v -= 0x10000;
  if (t === 9 && v >= 0x80000000) v -= 0x100000000;
  return [v, p + 1 + k];
}
function valueList(b) {
  const out = [];
  let p = 0;
  while (p < b.length && b[p] !== 0) {
    const r = intValue(b, p);
    if (!r) return null;
    out.push(r[0]); p = r[1];
  }
  return out;
}

export class GclResources {
  /** resources: [[isString, Uint8Array]] in table order */
  constructor(resources, source = '') {
    this.source = source;
    this.strings = new Map();                // resource index -> bytes
    this.rows = [];                          // {group, key, cols, base}
    let pending = [], last = null;
    resources.forEach(([isString, bytes], i) => {
      if (isString) {
        if (last === 'v') { for (const r of pending) r.base = i; pending = []; }
        this.strings.set(i, bytes);
        last = 's';
        return;
      }
      last = 'v';
      const v = valueList(bytes);
      if (!v || v.length < 2) return;
      const row = { group: v[0] & 0xFFFFFF, key: v[1], cols: v.slice(2), base: 0 };
      pending.push(row);
      this.rows.push(row);
    });
    this.charas = [];                        // chara commands: {chara, opts: [{letter, code, vals}]}
    this.byGroup = new Map();
    for (const r of this.rows) (this.byGroup.get(r.group) || this.byGroup.set(r.group, []).get(r.group)).push(r);
  }

  /** From scenerio.gcx bytes (already decrypted). */
  static fromGcx(data, source = '') {
    if (data.length >= 4 && data[0] === 0x4C && data[1] === 0x43 && data[2] === 0x47 && data[3] === 0x42) data = data.subarray(4);
    let o = 4;
    while (u32(data, o) !== 0xFFFFFFFF) { o += 4; if (o > data.length - 4 || o > 0x100000) throw new Error('not a GCX script'); }
    const blk = o + 4;
    const [procArea, resTab, strData, font, seed] = [0, 1, 2, 3, 4].map(i => u32(data, blk + 4 * i));
    if (!(resTab <= strData && strData <= font && font <= procArea && blk + procArea < data.length)) throw new Error('bad GCX block header (encrypted?)');
    let sd = data.slice(blk + strData, blk + font);
    if (seed) sd = lcgXor(sd, seed);
    const offs = [];
    for (let i = 0; i < Math.floor((strData - resTab) / 4); i++) offs.push(u32(data, blk + resTab + 4 * i));
    const bounds = [...new Set(offs.map(x => x & 0x7FFFFFFF))].sort((a, b) => a - b);
    bounds.push(sd.length);
    const next = new Map(bounds.slice(0, -1).map((b, i) => [b, bounds[i + 1]]));
    const res = new GclResources(offs.map(x => { const a = x & 0x7FFFFFFF; return [x >>> 31, sd.slice(a, next.get(a))]; }), source);
    try { res.charas = charasOfGcx(Gcx.parse(data)); } catch (e) { res.charas = []; }
    return res;
  }

  /** From a decompiled resources.gcl (gclc / the VS Code extension). */
  static fromText(text, source = '') {
    const res = [];
    const enc = new TextEncoder();
    for (const line of text.split(/\r?\n/)) {
      const m = /^(\d+) ([sv]) (.*)$/.exec(line);
      if (!m) continue;
      const i = +m[1];
      if (m[2] === 's') res[i] = [1, gclString(m[3], enc)];
      else res[i] = [0, textValues(m[3])];
    }
    return new GclResources(Array.from(res, r => r || [0, new Uint8Array(0)]), source);
  }

  /** String of a value list in language column `lang`, as the game hands it to LA_SetString (bytes). */
  rowString(row, lang = 1) {
    const n = row.cols[Math.min(lang, row.cols.length - 1)];
    const s = n === undefined ? null : this.strings.get(row.base + n);
    return s ? gameString(s) : null;
  }
  /** FUN_0023ca38: object hash -> string bytes for one layout (by its file name). */
  layoutText(layoutName, lang = 1) {
    const rows = this.byGroup.get(strcode(layoutName.replace(/\.[^.]*$/, ''))) || [];
    const out = new Map();
    for (const r of rows) { const s = this.rowString(r, lang); if (s) out.set(r.key & 0xFFFFFF, s); }
    return out;
  }
  /** FUN_0023e4a0(group, key): the value list of the group whose key (low 24 bits) is `key`. */
  keyString(group, key, lang = 1) {
    const rows = this.byGroup.get(typeof group === 'number' ? group : strcode(group)) || [];
    const r = rows.find(r => (r.key & 0xFFFFFF) === (key & 0xFFFFFF));
    return r ? this.rowString(r, lang) : null;
  }
  /** GetGclString2(group, n); group is a hash or a name ("lobby" for GetGclString). */
  groupString(group, n, lang = 1) {
    const rows = this.byGroup.get(typeof group === 'number' ? group : strcode(group)) || [];
    return rows[n] ? this.rowString(rows[n], lang) : null;
  }
}

/** The game's escape pass (FUN_0023ca38 / GetGclString2): only when the string holds "\n": "\\" -> "\", "\n" ->
 *  line break, "\0" ends it; anything else is copied. Then the string ends at its first NUL. */
export function gameString(bytes) {
  let end = bytes.indexOf(0);
  const s = end < 0 ? bytes : bytes.subarray(0, end);
  let hasNl = false;
  for (let i = 0; i + 1 < s.length; i++) if (s[i] === 0x5C && s[i + 1] === 0x6E) { hasNl = true; break; }
  if (!hasNl) return s.slice();
  const out = [];
  for (let i = 0; i < s.length;) {
    if (s[i] === 0x5C) {
      const c = s[i + 1];
      if (c === 0x5C) { out.push(0x5C); i += 2; continue; }
      if (c === 0x30) break;
      if (c === 0x6E) { out.push(0x0A); i += 2; continue; }
    }
    out.push(s[i]); i++;
  }
  return Uint8Array.from(out);
}
export const showString = bytes => u8.decode(bytes);

// ---- chara commands (script actors and their options) ----------------------------------------------------------
const CHARA = strcode('chara');
function nodeInt(n) {
  if (!n) return null;
  if (n[0] === 'lit' && typeof n[2] === 'number') return n[2];
  if (n[0] === 'small') return n[1];
  if (n[0] === 'arr') return n[1];
  return null;
}
function charasOfGcx(g) {
  const out = [];
  const walk = v => {
    if (!Array.isArray(v)) return;
    if (v[0] === 'cmd' && v[2] === CHARA && Array.isArray(v[4]) && Array.isArray(v[5])) {
      const chara = nodeInt(v[4][0]);
      if (chara !== null) out.push({ chara: chara & 0xFFFFFF, opts: v[5].filter(o => o[0] === 'opt').map(o => ({ letter: String.fromCharCode(o[2]), code: o[3], vals: o[4].map(nodeInt) })) });
    }
    for (const x of v) walk(x);
  };
  walk(g.main);
  for (const s of g.slots) walk(s[1]);
  return out;
}
/** chara commands of a decompiled script.gcl: "chara [hash] [name] \\" lines and their "-option values" lines. */
export function charasOfText(text) {
  const out = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = /^\s*chara\s+(\[[0-9a-fA-F]+\]|\S+)/.exec(lines[i]);
    if (!m) continue;
    let cmd = lines[i];
    while (/\\\s*$/.test(cmd) && i + 1 < lines.length) cmd = cmd.replace(/\\\s*$/, ' ') + lines[++i];
    const tok = cmd.trim().split(/\s+/).slice(1);
    const num = t => { let k; if ((k = /^\[([0-9a-fA-F]+)\]/.exec(t))) return parseInt(k[1], 16); if (/^-?\d+$/.test(t)) return +t;
      if (/^0x[0-9a-fA-F]+$/.test(t)) return parseInt(t, 16); return /^[A-Za-z_][\w.]*$/.test(t) ? strcode(t) : null; };
    const opts = [];
    for (const t of tok) {
      if (/^-[A-Za-z]/.test(t)) { const name = t.slice(1); opts.push({ letter: name[0], code: strcode(name), vals: [] }); }
      else if (opts.length) opts[opts.length - 1].vals.push(num(t));
    }
    out.push({ chara: num(tok[0]) & 0xFFFFFF, opts });
  }
  return out;
}

// ---- decompiled text ----------------------------------------------------------------------------------------
// strings: "utf-8" e"euc-jp" b"exact bytes" with C escapes; value lists: names (strcode), [hex], [hex][n], ints
function gclString(t, enc) {
  const m = /^([eb]?)"(.*)"$/.exec(t);
  if (!m) return enc.encode(t);
  const body = m[2], out = [];
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === '\\' && i + 1 < body.length) {
      const d = body[++i];
      if (d === 'x') { out.push(parseInt(body.substr(i + 1, 2), 16)); i += 2; continue; }
      out.push(...({ n: [10], r: [13], t: [9], '0': [0], '\\': [92], '"': [34] }[d] || enc.encode('\\' + d)));
      continue;
    }
    if (m[1] === 'b') out.push(c.charCodeAt(0) & 0xFF);
    else out.push(...enc.encode(c));
  }
  return Uint8Array.from(out);
}
function textValues(t) {
  // re-encode as small GCL literals so valueList() reads them back (type 9 int for everything)
  const out = [];
  const put = v => { v >>>= 0; out.push(9, v & 255, v >>> 8 & 255, v >>> 16 & 255, v >>> 24 & 255); };
  for (const tok of t.trim().split(/\s+/)) {
    if (!tok) continue;
    let m;
    if ((m = /^\[([0-9a-fA-F]+)\]/.exec(tok))) put(parseInt(m[1], 16));
    else if (/^-?\d+$/.test(tok)) put(+tok);
    else if (/^0x[0-9a-fA-F]+$/.test(tok)) put(parseInt(tok, 16));
    else put(strcode(tok));
  }
  out.push(0);
  return Uint8Array.from(out);
}

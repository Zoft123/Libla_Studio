// The text a layout shows in game, from the stage scripts in the open folder (any MGO2 / MGS4 stage), in the order
// the game writes it:
//  1. FUN_0023ca38 at layout setup: the value lists grouped under the layout's name hash, keyed by object hash
//  2. FUN_0023e090(la, group): groups the code applies by name (APPLIED_GROUPS: per layout in call order, e.g.
//     brghtadjst's buttons and description; '*' = layout-named groups wherever their keys are the layout's objects)
//  3. MGO2's screen code: LA_SetString(object, GetGclString2(group, row) / FUN_0023e4a0(group, key))
//  4. script actors that place text (CHARA_TEXT): "chara <hash> -layout <name> -resource <group> <key>" in a script
// A layout's script is the scenerio.gcx (or decompiled resources.gcl + script.gcl) nearest above it; when that has
// none of its text, every other script in the folder is searched.
import { GclResources, charasOfText } from '../formats/gclres.js';
import { strcode } from '../core/bin.js';
import GAME_TEXT, { APPLIED_GROUPS, CHARA_TEXT } from '../data/game_text.js';

const dirname = p => p.slice(0, Math.max(0, p.lastIndexOf('/')));
const SCRIPT = /(^|\/)(scenerio\.gcx|resources\.gcl)$/i;
const CODE_TEXT = new Map(Object.entries(GAME_TEXT).map(([k, v]) => [k.toLowerCase(), v]));
const APPLIED = new Map(Object.entries(APPLIED_GROUPS).map(([k, v]) => [k.toLowerCase(), v.map(g => parseInt(g, 16))]));
const RULES = new Map(CHARA_TEXT.map(r => [parseInt(r.chara, 16), r]));
const stem = name => name.replace(/\.[^.]*$/, '');

/** Values of option {opt, pos} (letter or '#code') of a chara command, or a {const}. */
function optValue(cmd, src) {
  if (!src) return null;
  if ('const' in src) return src.const;
  const o = src.opt.startsWith('#') ? cmd.opts.find(x => x.code === parseInt(src.opt.slice(1), 16))
    : cmd.opts.find(x => x.letter === src.opt);
  return o ? o.vals[src.pos] ?? null : null;
}

export class GameText {
  constructor(lib) { this.lib = lib; this.cache = new Map(); }
  scripts() { return this.lib.files.filter(p => SCRIPT.test(p)); }
  async load(path) {
    if (this.cache.has(path)) return this.cache.get(path);
    let res = null;
    try {
      const data = await this.lib.read(path);
      if (/\.gcl$/i.test(path)) {
        res = GclResources.fromText(new TextDecoder('utf-8').decode(data), path);
        const script = dirname(path) + '/script.gcl';
        if (this.lib.files.includes(script)) res.charas = charasOfText(new TextDecoder('utf-8').decode(await this.lib.read(script)));
      } else res = GclResources.fromGcx(data, path);
    } catch (e) { console.warn('script', path, e.message); }
    this.cache.set(path, res);
    return res;
  }
  /** Groups a layout reads: its own name hash, then the groups of the code's writes. */
  groups(name) {
    const own = strcode(stem(name));
    const code = CODE_TEXT.get(name.toLowerCase()) || {};
    return { own, code, codeGroups: [...new Set(Object.values(code).flat().map(e => parseInt(e[0], 16)))] };
  }
  /** Chara commands of a script that place text into this layout: [{cmd, rule}]. */
  placed(res, name) {
    const h = strcode(stem(name));
    return (res?.charas || []).flatMap(cmd => {
      const rule = RULES.get(cmd.chara);
      return rule && (optValue(cmd, rule.layout) & 0xFFFFFF) === h ? [{ cmd, rule }] : [];
    });
  }
  /** Scripts that hold any of the layout's text, nearest stage first (loads what it needs). `objects`: the
   *  layout's object hashes (for the groups the code applies by name). */
  async candidates(layoutPath, name, objects = new Set(), progress) {
    const { own, codeGroups } = this.groups(name);
    const wanted = [own, ...codeGroups];
    const has = r => r && (wanted.some(g => r.byGroup.has(g)) || this.applied(r, name, objects).length || this.placed(r, name).length);
    const scripts = this.scripts();
    const dir = dirname(layoutPath);
    const near = scripts.filter(p => dir === dirname(p) || dir.startsWith(dirname(p) + '/'))
      .sort((a, b) => dirname(b).length - dirname(a).length);
    const out = [];
    for (const p of near) if (has(await this.load(p))) out.push(p);
    if (!out.length) {
      let i = 0;
      for (const p of scripts) {
        progress?.(i++, scripts.length, p);
        if (!near.includes(p) && has(await this.load(p))) out.push(p);
      }
    }
    return out;
  }
  /** Groups the code applies to this layout by name (in order) that the script has and that name its objects. */
  applied(res, name, objects) {
    const list = [...(APPLIED.get(name.toLowerCase()) || []), ...(APPLIED.get('*') || [])];
    return list.filter(g => (res.byGroup.get(g) || []).some(r => objects.has(r.key & 0xFFFFFF)));
  }
  /** object hash -> string bytes, as the game sets them, from script `path` in language column `lang`. */
  async texts(path, name, lang, objects = new Set()) {
    const res = await this.load(path), out = new Map(), from = new Map();
    if (!res) return { out, from };
    const set = (h, s, why) => { if (s) { out.set(h & 0xFFFFFF, s); from.set(h & 0xFFFFFF, why); } };
    const { own, code } = this.groups(name);
    for (const [h, s] of res.layoutText(name, lang)) set(h, s, 'script group ' + stem(name));
    for (const g of this.applied(res, name, objects)) if (g !== own)
      for (const r of res.byGroup.get(g)) if (objects.has(r.key & 0xFFFFFF)) set(r.key, res.rowString(r, lang), `script group ${g.toString(16)} (applied by name: FUN_0023e090)`);
    for (const [obj, entries] of Object.entries(code)) {
      const [g, row, where, by] = entries[0], group = parseInt(g, 16);
      const src = await this.holding(res, group);
      const s = by === 'key' ? src?.keyString(group, row, lang) : src?.groupString(group, row, lang);
      set(parseInt(obj, 16), s, `code ${where} (${by === 'key' ? 'key ' + row.toString(16) : 'row ' + row} of group ${g})` + (entries.length > 1 ? `; ${entries.length - 1} other code path(s)` : ''));
    }
    const placed = this.placed(res, name);
    for (const { cmd, rule } of placed) {
      for (const w of rule.writes) {
        const group = optValue(cmd, w.group), key = optValue(cmd, w.key);
        if (group === null || key === null) continue;
        const src = await this.holding(res, group & 0xFFFFFF);
        const s = w.by === 'key' ? src?.keyString(group & 0xFFFFFF, key, lang) : src?.groupString(group & 0xFFFFFF, key, lang);
        set(parseInt(w.obj, 16), s, `script: chara ${rule.chara} -${w.group.opt || ''} (${w.where})` + (placed.length > 1 ? `; ${placed.length} chara commands place this layout, showing the first` : ''));
      }
      break;
    }
    return { out, from };
  }
  /** This script if it has the group, else another loaded / folder script that has it. */
  async holding(res, group) {
    if (res.byGroup.has(group)) return res;
    for (const r of this.cache.values()) if (r?.byGroup.has(group)) return r;
    for (const p of this.scripts()) { const r = await this.load(p); if (r?.byGroup.has(group)) return r; }
    return null;
  }
}

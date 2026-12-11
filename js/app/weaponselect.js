// The Metal Gear Online 2 Weapon Select screen (second_weponselect2.la2) as the game builds it at runtime, read from
// the PS3 MGO2.elf code (FUN_00b8e418 creation, FUN_00b8c8b8 open, FUN_00b93a48 per frame and the functions they call).
//
// The layout holds the frame: three rows (primary / secondary / support) of six cells, each a frame sprite (always
// hidden by the game) plus a String for the Drebin Point cost. The weapons are separate layouts, one per weapon
// (wpicon_<name>.la2), which the game loads, plays and places on the cells:
//   * group 0xA9B0D5 goes to the cell frame's x and the row's y (2864 / 5168 / 7488, 1/16 px); the shield (73) and
//     Base Buster (68) sit 160 left and 128 up; primary-row icons are scaled to 217/256 and moved by (+230, +67);
//   * tint red 0xFF593A for lethal weapons, blue 0x3CC0E9 for non-lethal ones (and the 71), alpha 0x20 when the
//     weapon costs more than the player's Drebin Points (FUN_00b895e8);
//   * the selected primary / secondary play the actions of their equipped attachments (FUN_00ac5a78);
//   * the selected row draws over the screen (priority 0xC5), the other rows under it (0xC3), each with a
//     second_weponselect2_csr.la2 cursor on its selected weapon; the selected row's cursor is the screen's own
//     object 0x8ADB1F, moved by one action per column.
// The lists are the stage script's ([d7cbe5] / [986321], with [538fd2] attachments and [2a363c] ammunition),
// evaluated for the chosen rule and Drebin Points option (formats/gclweapons.js). Names come from the script's
// resources (group 0x7F732B, row = weapon id) and categories from the weapon table's type bits.
import { LA2 } from '../formats/la2.js';
import { Gcx } from '../formats/gcx.js';
import { Scene, Timeline } from '../engine/scene.js';
import { weaponLists } from '../formats/gclweapons.js';

/** Weapon id -> icon layout (the game's weapon icon table). */
export const ICON_NAMES = {
  1: 'wpicon_stunknife', 2: 'wpicon_ruger', 3: 'wpicon_operator', 4: 'wpicon_socom', 5: 'wpicon_de', 6: 'wpicon_fn57',
  7: 'wpicon_siggsr', 8: 'wpicon_de', 9: 'wpicon_b_deserteaglelb', 10: 'wpicon_thor', 11: 'wpicon_gove',
  12: 'wpicon_sleepspray', 13: 'wpicon_gundelsol', 14: 'wpicon_pss', 15: 'wpicon_glock18', 16: 'wpicon_Rknife',
  17: 'wpicon_mp7', 18: 'wpicon_mp5sd5', 19: 'wpicon_ingram', 20: 'wpicon_p90', 21: 'wpicon_bizon', 22: 'wpicon_patriot',
  23: 'wpicon_skopion', 24: 'wpicon_m4', 25: 'wpicon_ak102', 26: 'wpicon_g3a3', 27: 'wpicon_b_xm8compact', 28: 'wpicon_fal',
  29: 'wpicon_Vblade', 30: 'wpicon_scar', 31: 'wpicon_xm8', 32: 'wpicon_mk46', 33: 'wpicon_hk21e', 34: 'wpicon_pk',
  35: 'wpicon_m60e4', 36: 'wpicon_Vknife', 37: 'wpicon_m870', 38: 'wpicon_saiga', 39: 'wpicon_vss', 40: 'wpicon_m82a2',
  41: 'wpicon_dsr1', 42: 'wpicon_m14e', 43: 'wpicon_mosin', 44: 'wpicon_svd', 45: 'wpicon_railgun', 46: 'wpicon_bomb',
  47: 'wpicon_missouri', 48: 'wpicon_katana', 49: 'wpicon_javelin', 50: 'wpicon_rpg7', 51: 'wpicon_m72a3', 52: 'wpicon_grd',
  53: 'wpicon_grd_wp', 54: 'wpicon_grd_flash', 55: 'wpicon_grd_chaff', 56: 'wpicon_grd_smoke', 57: 'wpicon_grd_smoke',
  58: 'wpicon_grd_smoke', 59: 'wpicon_grd_smoke', 60: 'wpicon_grd_smoke', 61: 'wpicon_firebottle', 62: 'wpicon_magazine',
  63: 'wpicon_b_emp', 64: 'wpicon_claymore', 65: 'wpicon_sleepingmine', 66: 'wpicon_c4', 67: 'wpicon_slpc4',
  68: 'wpicon_b_basebuster', 69: 'wpicon_bookA', 70: 'wpicon_mk2book', 71: 'wpicon_gop', 72: 'wpicon_s-sonar',
  73: 'wpicon_b_shield', 74: 'spicon_masterkey', 75: 'wpicon_xm320', 76: 'wpicon_gp30', 77: 'spicon_sup_oprt',
  78: 'spicon_sup_mk23', 79: 'spicon_sup_gove', 80: 'spicon_sup_m10i', 81: 'spicon_sup_p90', 82: 'spicon_sup_m4a1',
  83: 'spicon_sup_m14e', 84: 'spicon_scope', 85: 'spicon_dotsight', 86: 'spicon_mp7dotsight', 87: 'spicon_riflelight',
  88: 'spicon_lasersight', 89: 'spicon_handgunlight', 90: 'spicon_gripA', 91: 'spicon_gripB',
};

/** Type bits of each weapon id (MGO2.elf weapon table at 0x1222DFC, stride 0x2C, field 1): 1 knife, 2 handgun,
 *  4 submachine gun, 8 assault rifle, 0x10 machine gun, 0x20 shotgun, 0x40 sniper rifle, 0x80 grenade launcher,
 *  0x100 missile launcher, 0x200 projectile, 0x400 placed, 0x800 attachment, 0x1000 shield. */
const TYPE_BITS = [0x0, 0x1, 0x2, 0x2, 0x2, 0x2, 0x2, 0x2, 0x2, 0x2, 0x2, 0x2, 0x0, 0x2, 0x2, 0x2, 0x1, 0x4, 0x4, 0x4, 0x4,
  0x4, 0x4, 0x4, 0x8, 0x8, 0x8, 0x8, 0x8, 0x1, 0x8, 0x8, 0x10, 0x10, 0x10, 0x10, 0x1, 0x20, 0x20, 0x40, 0x40, 0x40, 0x40,
  0x40, 0x40, 0x40, 0x400, 0x80, 0x1, 0x100, 0x100, 0x100, 0x200, 0x200, 0x200, 0x200, 0x200, 0x200, 0x200, 0x200, 0x200,
  0x200, 0x200, 0x200, 0x400, 0x400, 0x400, 0x400, 0x400, 0x400, 0x400, 0x0, 0x0, 0x1000, 0x800, 0x800, 0x800, 0x800,
  0x800, 0x800, 0x800, 0x800, 0x800, 0x800, 0x800, 0x800, 0x800, 0x800, 0x800, 0x800, 0x800, 0x800];

/** Weapons the game counts as non-lethal (FUN_0008a228, one handler per weapon id): their icons are tinted blue,
 *  lethal ones red. Some depend on the loaded ammunition: the shotguns (37, 38) and the master key (74) are
 *  non-lethal with ammo 0x1E, the VSS (39) with ammo 6, the XM320 (75) with ammo 0x22 / 0x23. */
const NON_LETHAL = new Set([0, 2, 12, 13, 43, 54, 55, 56, 57, 58, 59, 60, 62, 63, 65, 67, 68, 69, 70, 71, 72, 73,
  77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91]);
export function isLethal(id, ammo) {
  if (id === 37 || id === 38 || id === 74) return ammo !== 0x1e;
  if (id === 39) return ammo !== 6;
  if (id === 75) return ammo !== 0x22 && ammo !== 0x23;
  return !NON_LETHAL.has(id);
}

/** Attachment bits ([538fd2] -custom) and the names the screen's parts use. */
export const PARTS = [[1, 'suppressor'], [2, 'flashlight'], [4, 'laser sight'], [8, 'grenade launcher'], [0x10, 'shotgun'],
  [0x20, 'scope'], [0x40, 'dot sight'], [0x80, 'flashlight (handgun)'], [0x100, 'grip'], [0x200, 'grip B']];

/** Per row: the six cell frames (Sprt) and cost labels (String), by object hash. */
export const ROWS = [
  { name: 'Primary', frames: range(0x8ec04a), costs: range(0x86a04a), weapon: 0xf18b0b, type: 0x2c3597 },
  { name: 'Secondary', frames: range(0x8ed4fe), costs: range(0x81aba0), weapon: 0x445b0c, type: 0x6c36e2 },
  { name: 'Support', frames: range(0x8ed918), costs: range(0x86b918), weapon: 0x54c30c, type: 0xc3724 },
];
function range(h) { return [0, 1, 2, 3, 4, 5].map(i => h + i); }
export const ROW_Y = [2864, 5168, 7488];
const ICON_GROUP = 0xA9B0D5, ICON_ROOT = 0x2A4634, CURSOR = 0x5B6423, ACTIVE_CURSOR = 0x8ADB1F;
const CSR_FILE = 'second_weponselect2_csr.la2';

// script resource groups the screen reads
const NAMES = 0x7f732b, SYS = 0x86202d, ABBR = 0x654515, SCREEN_TEXT = 0x8ddbfb;

// actions (main layout)
const OPEN = '9b20a3';
const SECTION_ACTION = ['f16c39', 'f17693', 'f178a0', 'f160a3', '878b37'];          // FUN_00b84220
const COLUMN_ACTIONS = [0x3f8b95, 0x40d6d5, 0x411875];                              // + column, on 0x8ADB1F
const ARROWS = [[0xcd79cc, 0xcd79d2, 'f04863', 'f04869'], [0xf6e1cc, 0xf6e1d2, '19b064', '19b06a'],
  [0xff15cc, 0xff15d2, '21e464', '21e46a']];

/** Unique weapons and the character type that keeps them (everyone else's lists drop them). */
export const UNIQUE_OWNER = new Map([[9, 2], [27, 3], [40, 3], [72, 5], [47, 5], [10, 4], [71, 4], [48, 6], [16, 6], [29, 9], [36, 9]]);
export const CHARACTERS = [[0, 'Soldier (custom character)'], [2, 'Meryl'], [3, 'Johnny'], [5, 'Mei Ling'],
  [4, 'Liquid Ocelot (type 4)'], [6, 'Raiden (type 6)'], [9, 'Vamp (type 9)']];
export const RULES = [[1, 'Deathmatch'], [2, 'Team Deathmatch'], [3, 'Capture Mission'], [4, 'Base Mission'],
  [5, 'Rescue Mission'], [6, 'Sneaking Mission'], [7, 'Team Sneaking'], [8, 'Bomb Mission'], [9, 'Survival'],
  [10, 'Training'], [11, 'Stealth Deathmatch'], [12, 'Race Mission'], [13, 'Elimination'], [14, 'Rule 14 (Base Buster)']];

/** The stage scripts' general lists ([d7cbe5] without -team, Drebin Points rule options): fallback when the open
 *  folder has no stage script. */
export const DEFAULT_LISTS = [
  '9 4 27 4 71 0 40 40 23 0 20 8 18 8 22 14 25 4 24 8 30 8 31 14 26 14 44 2 43 0 42 10 39 10 41 28 37 3 38 18 35 20 73 0 50 80',
  '10 4 7 0 2 0 3 0 15 5 4 10 8 12 5 12',
  '52 0 53 2 54 0 55 2 56 0 57 2 58 2 59 2 63 6 64 3 65 6 66 4 67 5 69 0',
];

/** Is this the Weapon Select layout (it has the cell objects)? */
export function isWeaponSelect(la) {
  const hashes = new Set(la.objects.map(o => o.hash));
  return ROWS.every(r => r.frames.every(h => hashes.has(h)) && r.costs.every(h => hashes.has(h)));
}

/** "-wp_id 9 4 27 4 …", a whole [d7cbe5] command or just numbers -> [[id, cost], …]. */
export function parseList(text) {
  const t = String(text || '');
  const at = t.search(/-wp_id\b/);
  const nums = (at >= 0 ? t.slice(at + 6) : t).split(/[\s,]+/).filter(Boolean)
    .map(s => /^-?\d+$/.test(s) ? +s : NaN);
  const stop = nums.findIndex(n => Number.isNaN(n));
  const vals = stop >= 0 ? nums.slice(0, stop) : nums;
  const out = [];
  for (let i = 0; i + 1 < vals.length; i += 2) out.push([vals[i], vals[i + 1]]);
  return out;
}

export function defaultConfig() {
  return { enabled: true, source: 'script', lists: DEFAULT_LISTS.slice(), character: 0, drebin: false, rule: 1,
    budget: 20000, mult: 250, sel: [null, null, null], section: 0, parts: [0, 0] };
}

const enc = s => new TextEncoder().encode(s);

/** Builds and keeps the composition for one open Weapon Select layout. */
export class WeaponSelect {
  /** lib: the Library; gameText: the GameText of the folder; dir: the layout's folder; la: the layout. */
  constructor(lib, gameText, dir, la) {
    this.lib = lib; this.gameText = gameText; this.dir = dir; this.la = la;
    this.byHash = new Map(la.objects.map(o => [o.hash, o.id]));
    this.icons = new Map();            // icon name -> LA2 | null (not found)
    this.missing = new Set();
    this.csr = undefined;              // the cursor layout (LA2 | null)
    this.script = undefined;           // {path, gcx, res} of the stage script with the weapon lists | null
    this.res = null;                   // resources for names (any folder script)
    this.lang = 1;
  }

  /** Lists from the script for this rule / Drebin option, or the pasted lists. */
  base(cfg) {
    if (cfg.source === 'script' && this.script) {
      const w = weaponLists(this.script.gcx, { drebin: cfg.drebin, rule: cfg.rule });
      if (w) return w;
    }
    return { rows: cfg.lists.map(parseList), custom: new Map(), bullet: new Map(), items: [] };
  }

  /** The rows as the screen shows them: [[id, cost], …] after the unique-weapon filter; in Drebin Points mode each
   *  row starts with an empty entry. */
  rows(cfg) {
    return this.base(cfg).rows.map(list => {
      list = list.filter(([id]) => !UNIQUE_OWNER.has(id) || UNIQUE_OWNER.get(id) === cfg.character);
      return cfg.drebin ? [[0, 0], ...list] : list;
    });
  }

  /** Selected index per row (FUN_00b8c8b8: the saved selection, 0 = none; Drebin Points mode starts on 1). */
  selection(cfg, rows = this.rows(cfg)) {
    return rows.map((list, r) => {
      const s = cfg.sel[r];
      const d = cfg.drebin && list.length > 1 ? 1 : 0;
      return Math.max(0, Math.min(list.length - 1, s === null || s === undefined ? d : s));
    });
  }

  /** {scroll, col} for a row (FUN_00b8c8b8): the cursor stays in the first four cells, then the list scrolls; the
   *  last weapon puts it in the sixth. */
  static view(sel, count) {
    if (sel < 4) return { scroll: 0, col: sel };
    const last = count - 1;
    if (sel === last && sel - 4 > 0) return { scroll: last - 5, col: 5 };
    return { scroll: sel - 4, col: 4 };
  }

  /** The section the cursor starts in: the first non-empty row (3 = music). */
  section(cfg, rows = this.rows(cfg)) {
    const s = cfg.section ?? 0;
    if (s >= 0 && s < 3 && rows[s].length) return s;
    const first = rows.findIndex(l => l.length);
    return first < 0 ? 3 : first;
  }

  /** Load the stage script, the cursor layout and the icon layouts the configuration shows. */
  async load(cfg, overrides) {
    if (this.script === undefined) this.script = await this.findScript();
    if (this.csr === undefined) {
      this.csr = null;
      try { const f = await this.lib.findLa2(CSR_FILE, this.dir); if (f) this.csr = new LA2(await this.lib.la2Bytes(f)); } catch (e) { this.csr = null; }
      if (this.csr) await this.lib.prepare(this.csr.tex_tbl.map(([h]) => h), overrides);
    }
    if (!this.res && this.gameText) {
      for (const p of this.gameText.scripts()) { const r = await this.gameText.load(p); if (r?.byGroup.has(NAMES)) { this.res = r; break; } }
    }
    const want = new Set(), rows = this.rows(cfg), sel = this.selection(cfg, rows);
    rows.forEach((list, r) => {
      const { scroll } = WeaponSelect.view(sel[r], list.length);
      for (let c = 0; c < 6; c++) { const e = list[scroll + c]; if (e && ICON_NAMES[e[0]]) want.add(ICON_NAMES[e[0]]); }
    });
    const texHashes = [];
    for (const name of want) {
      if (this.icons.has(name)) continue;
      let la = null;
      try {
        const f = await this.lib.findLa2(name + '.la2', this.dir);
        if (f) la = new LA2(await this.lib.la2Bytes(f));
      } catch (e) { la = null; }
      this.icons.set(name, la);
      if (la) texHashes.push(...la.tex_tbl.map(([h]) => h));
    }
    if (texHashes.length) await this.lib.prepare(texHashes, overrides);
    this.missing = new Set([...want].filter(n => !this.icons.get(n)));
  }

  /** The nearest stage script (scenerio.gcx) that sets up weapon lists, else any in the folder. */
  async findScript() {
    if (!this.gameText) return null;
    const dirOf = p => p.slice(0, Math.max(0, p.lastIndexOf('/')));
    const gcx = this.gameText.scripts().filter(p => /scenerio\.gcx$/i.test(p));
    const near = gcx.filter(p => this.dir === dirOf(p) || this.dir.startsWith(dirOf(p) + '/')).sort((a, b) => b.length - a.length);
    for (const p of [...near, ...gcx.filter(p => !near.includes(p))]) {
      try {
        let data = await this.lib.read(p);
        if (data[0] === 0x4C && data[1] === 0x43 && data[2] === 0x47 && data[3] === 0x42) data = data.subarray(4);
        const g = Gcx.parse(data);
        if (weaponLists(g, {})) return { path: p, gcx: g, res: await this.gameText.load(p) };
      } catch (e) { /* not a script */ }
    }
    return null;
  }

  /** Strings from the script's resources (bytes, or null). */
  text(group, rowOrKey, byKey = false) {
    const res = this.res?.byGroup.has(group) ? this.res : this.script?.res?.byGroup.has(group) ? this.script.res : this.res;
    if (!res) return null;
    return byKey ? res.keyString(group, rowOrKey, this.lang) : res.groupString(group, rowOrKey, this.lang);
  }
  weaponName(id) { return id ? this.text(NAMES, id) : enc(''); }
  /** FUN_00b8fa58's category label. */
  category(id) {
    if (!id) return enc('');
    if (id === 0x48 || id === 0x2f || id === 0x47) return this.text(SYS, 0x156);
    if (id === 0x30) return this.text(ABBR, 0xbc6d0, true);
    if (id === 0x10 || id === 0x24 || id === 0x1d) return this.text(SYS, 0x14b);
    const f = TYPE_BITS[id] || 0;
    if (f & 2) return this.text(ABBR, 0xeb5487, true);
    if (f & 4) return this.text(ABBR, 0x2fbd29, true);
    if (f & 8) return this.text(ABBR, 0x3a09d2, true);
    if (f & 0x40) return this.text(ABBR, 0x9d0a75, true);
    const bit = f ? 31 - Math.clz32(f & -f) : -1;
    return this.text(SYS, bit >= 0 && bit <= 10 ? 0x14b + bit : 0x156);
  }

  /** Actions the game plays on this screen, as Timeline `also` entries (with the open action as the root). */
  plan(cfg) {
    if (!cfg.enabled) return [];
    const la = this.la, idx = h => la.named.get(typeof h === 'number' ? h : parseInt(h, 16));
    const rows = this.rows(cfg), sel = this.selection(cfg, rows), section = this.section(cfg, rows), b = this.base(cfg);
    const out = [];
    const add = (h, loop, why) => { const a = idx(h); if (a !== undefined && !out.some(o => o.action === a)) out.push({ action: a, loop, why: 'Weapon Select: ' + why }); };
    add(SECTION_ACTION[section], true, 'section ' + section + ' (FUN_00b84220)');
    if (section < 3) {
      const { col } = WeaponSelect.view(sel[section], rows[section].length);
      add(COLUMN_ACTIONS[section] + col, true, 'cursor on column ' + col + ' (FUN_00b8fa58)');
      if (rows[section].length - 1 > 5) { add(ARROWS[section][2], true, 'scroll arrows'); add(ARROWS[section][3], true, 'scroll arrows'); }
    }
    const prim = rows[0][sel[0]]?.[0] || 0, sec = rows[1][sel[1]]?.[0] || 0;
    add(section === 0 && b.custom.has(prim) ? 'e257d5' : 'e257d7', 'auto', 'ATTACH panel (FUN_00b8f0d8)');
    add(section === 1 && b.custom.has(sec) ? '30608c' : 'd98bd5', 'auto', 'CUSTOM panel (FUN_00b913d0)');
    if (section === 0 && b.bullet.has(prim)) add('e093e1', 'auto', 'BULLET SELECT panel (FUN_00b88020)');
    const { spent, total } = this.points(cfg, rows, sel);
    add(spent <= total ? 'fa2110' : '57d10d', true, spent <= total ? 'within the Drebin Points' : 'over the Drebin Points');
    return out;
  }
  /** The open action's index (the root to play). */
  openAction() { return this.la.named.get(parseInt(OPEN, 16)); }

  points(cfg, rows, sel) {
    const mult = cfg.mult || 0;
    const spent = rows.reduce((s, list, r) => s + (list[sel[r]]?.[1] || 0) * mult, 0);
    return { spent, total: cfg.budget || 0 };
  }

  /** Universal colour set (an action of one "set" key on object 0) applied to a state, like LA_LoadUnivAction. */
  univ(st, h) {
    const la = this.la, a = la.named.get(h);
    if (a === undefined) return;
    const k = la.keys(a, 0, 2).find(k => k.name === 'set');
    const at = k && la.blockAt(k.value);
    if (at) st.apply(la.packets(at[0], at[1]), la);
  }

  /** Install the composition on a Scene of the layout (setup, patch, attached icon and cursor scenes). */
  apply(scene, cfg) {
    scene.setup = null; scene.patch = null; scene.attached = [];
    if (cfg.enabled) this._apply(scene, cfg);
    scene.setTimeline(scene.timeline);
  }

  _apply(scene, cfg) {
    const H = h => this.byHash.get(h);
    const rows = this.rows(cfg), sel = this.selection(cfg, rows), section = this.section(cfg, rows), b = this.base(cfg);
    const mult = cfg.mult || 0, drebin = !!cfg.drebin;
    const views = rows.map((list, r) => WeaponSelect.view(sel[r], list.length));
    const ids = rows.map((list, r) => list[sel[r]]?.[0] || 0);
    const { spent, total } = this.points(cfg, rows, sel);
    const str = (h, s) => s ? [H(h), st => { st.text = s; }] : null;

    // creation (FUN_00b8e418) and open (FUN_00b8c8b8): object states before the actions run
    const hide = [0xa493bf, 0xc17b85, 0xd96e95, 0x1da642, 0x1da643, 0x1da644, 0x173bca, 0x5588df, 0x9f21cc, 0x9f21d2,
      0x41451f, 0x1a512b, 0x1fd0eb, 0xcd79cc, 0xcd79d2, 0xfeddcc, 0xfeddd2, 0xf6e1cc, 0xf6e1d2, 0xff15cc, 0xff15d2];
    if (!drebin) hide.push(0xc17a2a, 0xaa05a0, 0x39b1);
    const show = [0x25f88d, 0x7a8976, 0x7a8bfa, 0x25dfbf, 0x2fefbf, 0x30088d, 0xfa77cd, 0x635978, 0x8d88c3, 0x2222cf];
    const sys = this.text(SYS, 0x165), dp = this.text(SCREEN_TEXT, 0xc17a2a, true) || enc('DP:');
    const ok = this.text(SCREEN_TEXT, 0xc17b85, true);
    const setup = [
      ...hide.map(h => [H(h), st => { st.visible = false; }]),
      ...show.map(h => [H(h), st => { st.visible = true; }]),
      str(0xaa05a0, dp), str(0xe8d562, this.text(SYS, 0x449b48, true)), str(0xd8bc0d, this.text(SYS, 0x449b48, true)),
      str(0x1c900e, this.text(SCREEN_TEXT, 0x434891, true)), str(0x32b62f, this.text(SCREEN_TEXT, 0x8da5b1, true)),
      ...[0xd9fa6a, 0x19fbb6, 0xb9fbf7].map(h => str(h, sys)), ...[0xd9fa69, 0x19fbb5, 0xb9fbf6].map(h => str(h, enc(' '))),
      str(0x8d88c3, ok), str(0x2222cf, ok),
    ];
    // cells (FUN_00b8b050): frames hidden, cost labels only with Drebin Points
    rows.forEach((list, r) => {
      for (let c = 0; c < 6; c++) {
        const e = list[views[r].scroll + c];
        setup.push([H(ROWS[r].frames[c]), st => { st.visible = false; if (c === views[r].col && r !== section) this.univ(st, 0xe1ce1e); }]);
        setup.push([H(ROWS[r].costs[c]), st => {
          st.visible = drebin && !!e && (e[0] !== 0 || c === 0);
          st.text = enc(String((e ? e[1] : 0) * mult));
        }]);
      }
    });
    scene.setup = set => { for (const s of setup) if (s && s[0] !== undefined) set(s[0], s[1]); };

    // every frame (FUN_00b93a48 and the functions it calls)
    const dpText = enc(new TextDecoder('latin1').decode(dp) + spent + '/' + total);
    const per = [
      [H(0x64ad8a), st => { st.visible = false; }], [H(0x9de0ed), st => { st.visible = false; }],
      [H(0x41451f), st => { st.visible = false; }], [H(0x9f21cc), st => { st.visible = false; }], [H(0x9f21d2), st => { st.visible = false; }],
      [H(0xc17a2a), st => { st.text = dpText; this.univ(st, 0x8e90b9); }], [H(0xaa05a0), st => { st.text = dpText; }],
    ];
    if (section === 0 && b.custom.has(ids[0])) per.push([H(0xea2a45), st => { st.visible = true; }], [H(0xfeddcc), st => { st.visible = false; }], [H(0xfeddd2), st => { st.visible = false; }]);
    if (section >= 3) per.push([H(ACTIVE_CURSOR), st => { st.visible = false; }]);
    else per.push([H(ACTIVE_CURSOR), st => { st.visible = true; }]);
    ARROWS.forEach(([l, r2], s) => {
      const on = s === section && rows[s].length - 1 > 5;
      for (const h of [l, r2]) per.push([H(h), st => { st.visible = on; }]);
    });
    rows.forEach((list, r) => {
      per.push([H(ROWS[r].weapon), st => { const s = this.weaponName(ids[r]); if (s) st.text = s; }]);
      per.push([H(ROWS[r].type), st => { const s = this.category(ids[r]); if (s) st.text = s; }]);
    });
    scene.patch = set => { for (const [id, fn] of per) if (id !== undefined) set(id, fn); };

    // icons (FUN_00b895e8 / FUN_00b8b050) and cursors (FUN_00b87dd0)
    rows.forEach((list, r) => {
      const active = r === section;
      for (let c = 0; c < 6; c++) {
        const e = list[views[r].scroll + c];
        if (!e || !e[0]) continue;
        const icon = this.icons.get(ICON_NAMES[e[0]]);
        if (!icon) continue;
        const id = e[0], frameId = H(ROWS[r].frames[c]);
        const tooExpensive = drebin && e[1] * mult > total;
        // the loaded ammunition: the first type of the weapon's [2a363c] list
        const ammo = (b.bullet.get(id) || [])[0]?.[0];
        const red = id !== 0x47 && isLethal(id, ammo);
        const rgba = red ? [0xFF, 0x59, 0x3A, tooExpensive ? 0x20 : 0xFF] : [0x3C, 0xC0, 0xE9, tooExpensive ? 0x20 : 0xFF];
        const at = () => {
          const fst = frameId !== undefined ? (scene.state.get(frameId) || scene.initial.get(frameId)) : null;
          let x = fst && fst.xy[0] && fst.xy[0][0] ? fst.xy[0][0][0] : 0, y = ROW_Y[r];
          if (id === 0x49 || id === 0x44) { x -= 0xa0; y -= 0x80; }
          if (r === 0) { x += 0xe6; y += 0x43; }
          return [x, y];
        };
        const iconScene = new Scene(icon, this.lib);
        const group = icon.objects.find(o => o.hash === ICON_GROUP);
        iconScene.patch = group ? set => set(group.id, st => {
          st.xy = [[at()]];
          if (r === 0) st.scale = 0xd9;
          st.rgba = new Map([[0, rgba]]);
        }) : null;
        // attachments of the selected primary / secondary (FUN_00ac5a78)
        const mask = c === views[r].col && r < 2 && id === ids[r] ? (cfg.parts?.[r] || 0) : 0;
        const acts = iconActions(icon, id, mask);
        if (acts.length) iconScene.setTimeline(new Timeline(icon, acts[0], 'once', { also: acts.slice(1).map(a => ({ action: a, loop: false })) }));
        scene.attached.push({ scene: iconScene, under: !active, follow: true });
        if (c === views[r].col && !active && this.csr) {
          const csr = new Scene(this.csr, this.lib), cur = this.csr.objects.find(o => o.hash === CURSOR);
          if (cur) csr.patch = set => set(cur.id, st => {
            let [x, y] = at();
            if (r === 0) { x -= 0xf0; y -= 0x50; }
            if (id === 0x49) { x += 0xa0; y += 0x80; }
            st.xy = [[[x, y]]]; st.visible = true;
          });
          scene.attached.push({ scene: csr, under: true });
        }
      }
    });
  }
}

/** Icon actions for an attachment mask (FUN_00ac5a78), as action indices of the icon layout. */
function iconActions(icon, id, mask) {
  const out = [], add = h => { const a = icon.named.get(h); if (a !== undefined) out.push(a); };
  add(0x642397);
  const bits = [[1, 0x20bb08], [2, 0xc2bae9], [4, 0xbb07], [8, 0xeabaef], [0x10, 0x11a178], [0x60, 0xf0baef]];
  for (const [b, h] of bits) if (mask & b) add(h);
  if (id !== 35) {
    if (mask & 0x180) add(0x42baf9);
    if (mask & 0x200) add(0x1bafa);
  } else {
    const m = mask & 0x280;
    add(m === 0x200 ? 0x6e5eb6 : m === 0x280 ? 0x8372fa : m === 0x80 ? 0xa0d4a7 : 0x1a945a);
  }
  return out;
}

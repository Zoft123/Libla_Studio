// MGO2 stage scripts' weapon lists, evaluated the way the script runs them. The Weapon Select screen shows what the
// stage script sets up with these commands (decompiled names in brackets):
//   [d7cbe5] -group G -wp_id id cost …        the weapons of row G (0 primary, 1 secondary, 2 support)
//   [986321] -group G -wp_id id cost …        weapons appended to row G (Base Buster in rule 14)
//   [538fd2] -wp_id W -custom part cost …     weapon W's attachments (part = attachment bit)
//   [2a363c] -wp_id W -bullet type cost …     weapon W's ammunition types
//   [0f4b64] -item_id …                       the items
// Commands with -team are a team's own lists and are left out. The lists are set from procs that test the rule
// options (`[5e8ea5] & 2`: Drebin Points) and the rule number (`N == [f576c7]`); those are answered from `env`.
// Everything else the script asks evaluates to 0, and other commands are skipped.
const IF = 3462, COMMAND = 535497;
const LIST = 0xd7cbe5, APPEND = 0x986321, CUSTOM = 0x538fd2, BULLET = 0x2a363c, ITEMS = 0x0f4b64;
const RULE_OPTS = 0x5e8ea5, RULE = 0xf576c7;
const OPT = { team: 116, group: 103, wp_id: 119, custom: 99, bullet: 98, item_id: 105 };
const ELSE_IF = 105, ELSE = 101;

/** {drebin, rule} -> {rows: [[[id, cost], …] × 3], custom: Map(id -> [[part, cost], …]), bullet: Map(…), items}
 *  for a parsed GCX (formats/gcx.js), or null when the script sets up no weapon lists. */
export function weaponLists(gcx, env = {}) {
  const procs = gcx.slots.map(s => s[1]);
  const start = procs.findIndex(p => uses(p, RULE_OPTS) && commands(p).some(c => c.code === LIST && !c.opts.has(OPT.team)));
  if (start < 0) return null;
  const out = { rows: [[], [], []], custom: new Map(), bullet: new Map(), items: [] };
  run(procs, procs[start], env, out, 0);
  return out;
}

function run(procs, node, env, out, depth) {
  if (!Array.isArray(node) || depth > 16) return;
  if (node[0] === 'block') { for (const n of node[2] || []) run(procs, n, env, out, depth); return; }
  if (node[0] === 'call') { const p = procs[node[2] - 1]; if (p) run(procs, p, env, out, depth + 1); return; }
  if (node[0] !== 'cmd') return;
  if (node[2] === IF) {
    const [cond, then] = node[4] || [];
    if (value(cond, env)) return run(procs, then, env, out, depth);
    for (const o of node[5] || []) {
      if (o[0] !== 'opt') continue;
      if (o[2] === ELSE_IF && value(o[4][0], env)) return run(procs, o[4][1], env, out, depth);
      if (o[2] === ELSE) return run(procs, o[4][0], env, out, depth);
    }
    return;
  }
  const c = command(node);
  if (!c || c.opts.has(OPT.team)) return;
  const pairs = vals => { const r = []; for (let i = 0; i + 1 < vals.length; i += 2) r.push([vals[i], vals[i + 1]]); return r; };
  const ids = c.opts.get(OPT.wp_id) || [];
  if (c.code === LIST || c.code === APPEND) {
    const g = (c.opts.get(OPT.group) || [0])[0];
    if (g >= 0 && g < 3) out.rows[g] = c.code === LIST ? pairs(ids) : out.rows[g].concat(pairs(ids));
  } else if (c.code === CUSTOM && ids.length) out.custom.set(ids[0], pairs(c.opts.get(OPT.custom) || []));
  else if (c.code === BULLET && ids.length) out.bullet.set(ids[0], pairs(c.opts.get(OPT.bullet) || []));
  else if (c.code === ITEMS) out.items = c.opts.get(OPT.item_id) || [];
}

/** `command [hash] -opt values …` -> {code, opts: Map(letter code -> numbers)} */
function command(node) {
  if (node[2] !== COMMAND || !Array.isArray(node[4]) || !node[4][0]) return null;
  const code = num(node[4][0]);
  if (code === null) return null;
  const opts = new Map();
  for (const o of node[5] || []) if (o[0] === 'opt') opts.set(o[2], (o[4] || []).map(num).filter(v => v !== null));
  return { code: code & 0xFFFFFF, opts };
}
function commands(node, acc = []) {
  if (!Array.isArray(node)) return acc;
  if (node[0] === 'cmd') { const c = command(node); if (c) acc.push(c); }
  for (const x of node) commands(x, acc);
  return acc;
}
const uses = (node, code) => commands(node).some(c => c.code === code);
const num = v => Array.isArray(v) && (v[0] === 'lit' || v[0] === 'small') && typeof v[v.length - 1] === 'number' ? v[v.length - 1] : null;

// GCL expressions are postfix: values, then operator bytes 0xA0 + code (gcltext.py OPS), ending with 0xA0
const BIN = {
  4: (a, b) => a + b, 5: (a, b) => a - b, 6: (a, b) => a * b, 7: (a, b) => b ? Math.trunc(a / b) : 0, 8: (a, b) => b ? a % b : 0,
  9: (a, b) => a << b, 10: (a, b) => a >> b, 11: (a, b) => +(a === b), 12: (a, b) => +(a !== b), 13: (a, b) => +(a < b),
  14: (a, b) => +(a <= b), 15: (a, b) => +(a > b), 16: (a, b) => +(a >= b), 17: (a, b) => a | b, 18: (a, b) => a & b,
  19: (a, b) => a ^ b, 20: (a, b) => +(!!a || !!b), 21: (a, b) => +(!!a && !!b),
};
function value(expr, env) {
  if (!Array.isArray(expr) || expr[0] !== 'expr') return 0;
  const st = [];
  for (const n of expr[2] || []) {
    if (n[0] === 'op') {
      const code = n[1] - 0xA0;
      if (code === 0) break;
      if (code === 1) st.push(-(st.pop() || 0));
      else if (code === 2) st.push(+!st.pop());
      else if (code === 3) st.push(~(st.pop() || 0));
      else if (BIN[code]) { const b = st.pop() || 0, a = st.pop() || 0; st.push(BIN[code](a, b)); }
    } else if (n[0] === 'block') {
      const c = (n[2] || []).map(command).find(Boolean);
      st.push(!c ? 0 : c.code === RULE_OPTS ? (env.drebin ? 2 : 0) : c.code === RULE ? (env.rule || 0) : 0);
    } else st.push(num(n) || 0);
  }
  return st.pop() || 0;
}

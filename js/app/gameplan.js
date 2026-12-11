// Which actions to play with the selected one, the way MGO2 plays them (Timeline `also` entries).
import GAME_ACTIONS from '../data/game_actions.js';

const basename = p => p.slice(p.replace(/\\/g, '/').lastIndexOf('/') + 1);

// actions the game plays with the selected one (js/data/game_actions.js, read from MGO2's code), else layer actions
// (LA2.layerActions: actions that only animate objects under the selected action's objects) as inferred companions
const GAME_BY_NAME = new Map(Object.entries(GAME_ACTIONS).map(([k, v]) => [k.toLowerCase(), v]));
export function gamePlan(la, path, action) {
  if (la.la3 || !la.layerActions) return [];
  const e = GAME_BY_NAME.get(basename(path).toLowerCase()) || {};
  const idx = h => la.named.get(parseInt(h, 16)), sel = la.actionHash.get(action), out = [];
  const add = (a, loop, why, extra = {}) => {
    if (a === undefined || a === action || out.some(o => o.action === a)) return;
    out.push({ action: a, loop, why, ...extra });
  };
  for (const [h, where] of e.keep || []) add(idx(h), true, 'kept running by the game (' + where + ')');
  if (action >= 0) {
    const has = hs => sel !== undefined && hs.some(h => parseInt(h, 16) === sel);
    const looped = new Map((e.looped || []).map(([h, w]) => [parseInt(h, 16), w]));
    // one code path: the same action can open different screens (pop_up_for_online #583c52 shows either button pair)
    const paths = (e.together || []).filter(([hs]) => has(hs));
    if (paths.length) {
      const [hs, where] = paths[0];
      const others = paths.slice(1).map(([o, w]) => o.filter(h => parseInt(h, 16) !== sel).map(h => '#' + h).join(' ') + ' (' + w + ')');
      const note = others.length ? '; other code paths start ' + others.join(', ') + ' instead' : '';
      for (const h of hs) add(idx(h), looped.has(parseInt(h, 16)) || 'auto', 'started with it by the game (' + where + ')' + note);
    }
    for (const c of e.then || []) {
      const where = c[c.length - 1], steps = c.slice(0, -1);
      const at = steps.findIndex(([hs]) => has(hs));
      if (at < 0) continue;
      let prev = action;
      for (const [hs, repeat] of steps.slice(at + 1)) {
        const a = hs.map(idx).find(i => i !== undefined);
        if (a === undefined) break;
        add(a, repeat ? true : 'auto', 'queued after action ' + prev + ' by the game (' + where + ')', { after: prev });
        prev = a;
      }
    }
  }
  const confirmed = new Set([...(e.looped || []), ...(e.keep || [])].map(([h]) => idx(h)));
  for (const a of la.layerActions(action, { families: true }))
    if (confirmed.has(a)) add(a, true, 'started looped by the game; animates only objects under this action');
  for (const a of la.layerActions(action))
    add(a, true, 'inferred (no code reference): animates only objects under this action, which no other action touches', { inferred: true });
  return out;
}

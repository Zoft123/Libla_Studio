// Peace Walker PS3 NPUB30611: LA3 constructor 214268, bounds 216CA8, clip setter 210FAC.
// SCISSOR is an engine-selected object, including when hidden; artwork bounds cannot replace it.
export const LA3_SCREEN = Object.freeze({ x: 0, y: 0, w: 480, h: 272 });
export const SCISSOR_HASH = 0xBAEB7C;
const i16 = n => (n << 16) >> 16;
const f = Math.fround;

/** Current LA3 clip in layout pixels. State includes morphs; visibility does not affect the marker. */
export function la3Clip(objects, state, marker) {
  if (!marker) return { ...LA3_SCREEN };
  const chain = [], seen = new Set([marker.id]);
  for (let p = objects.get(marker.parent); p; p = objects.get(p.parent)) {
    if (seen.has(p.id)) return { ...LA3_SCREEN };
    seen.add(p.id); chain.push(p);
  }
  // libla stores the composed transform in signed 16-bit units, quantizing at each ancestor.
  let tx = 0, ty = 0, angle = 0, scale = 256;
  for (const o of chain.reverse()) {
    const st = state.get(o.id);
    if (!st || (o.type !== 0 && o.type !== 1)) continue;
    const [x, y] = st.xy[0]?.[0] || [0, 0];
    const a = angle * Math.PI / 2048, cs = f(Math.cos(a) * f(scale / 256)), sn = f(Math.sin(a) * f(scale / 256));
    const nx = i16(Math.trunc(f(f(f(x * cs) - f(y * sn)) + tx)));
    ty = i16(Math.trunc(f(f(f(x * sn) + f(y * cs)) + ty))); tx = nx;
    angle = i16(Math.trunc((angle + st.rotate) * 16)) / 16;
    scale = i16(Math.trunc(f(f(scale / 256) * st.scale)));
  }
  const st = state.get(marker.id);
  if (!st) return { ...LA3_SCREEN };
  const [x, y] = st.xy[0]?.[0] || [0, 0], [w, h] = st.wh[0] || [0, 0];
  const points = marker.type === 2 || marker.type === 3
    ? [[x, y], [i16(x + w), y], [i16(x + w), i16(y + h)], [x, i16(y + h)]] : st.xy.flat();
  if (!points.length) return { ...LA3_SCREEN };
  const a = angle * Math.PI / 2048, cs = f(Math.cos(a) * f(scale / 256)), sn = f(Math.sin(a) * f(scale / 256));
  const pts = points.map(([px, py]) => [
    i16(Math.trunc(f(f(f(px * cs) - f(py * sn)) + tx))),
    i16(Math.trunc(f(f(f(px * sn) + f(py * cs)) + ty))),
  ]);
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, Math.trunc(n / 16)));
  const left = clamp(Math.min(...xs), 0, 480), top = clamp(Math.min(...ys), 0, 272);
  const right = clamp(Math.max(...xs), left, 480), bottom = clamp(Math.max(...ys), top, 272);
  return { x: left, y: top, w: right - left, h: bottom - top };
}

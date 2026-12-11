// Text the game draws with its system font. Layouts reserve such fields with a placeholder font whose only glyph
// is the '@' box (brghtadjst's description and button labels); the game writes the real string at run time and
// draws it with a font that is not in the layout. The studio stands in with a canvas font at the box glyph's
// height, aligned like CreateLetter (mode 0 left, 1 right, 2 centre). Without a canvas (Node) nothing is drawn.
export const SYS_PREFIX = 'sys:';
const OVERSAMPLE = 2;
const images = new Map();         // key -> {w, h, rgba}

/** A font that is only the '@' placeholder box. */
export const isPlaceholderFont = font => !!font && font.glyphs.size === 1 && font.glyphs.has('@');

function canvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  if (typeof document !== 'undefined') { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  return null;
}

/** Image of `text` (lines at \n) at line height `lineH` px in a box `boxW` px wide: {key, w, h} in layout px. */
export function systemText(text, lineH, boxW, mode) {
  const key = SYS_PREFIX + [lineH, boxW, mode, text].join('\u0001');
  const have = images.get(key);
  if (have) return { key, w: have.w / OVERSAMPLE, h: have.h / OVERSAMPLE };
  const probe = canvas(1, 1);
  if (!probe) return null;
  const size = Math.max(4, lineH * 0.8) * OVERSAMPLE;
  const font = `${Math.round(size)}px "Helvetica Neue", Arial, sans-serif`;
  const lines = text.replace(/\\[nr]/g, '\n').split(/\r?\n|\r/);
  let ctx = probe.getContext('2d');
  ctx.font = font;
  const widths = lines.map(l => Math.ceil(ctx.measureText(l).width));
  const W = Math.max(1, Math.ceil(boxW * OVERSAMPLE), ...widths), H = Math.max(1, Math.ceil(lines.length * lineH * OVERSAMPLE));
  const c = canvas(W, H);
  ctx = c.getContext('2d');
  ctx.font = font; ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle';
  lines.forEach((l, i) => {
    const x = mode === 1 ? W - widths[i] : mode === 2 ? Math.floor((W - widths[i]) / 2) : 0;
    ctx.fillText(l, x, (i + 0.5) * lineH * OVERSAMPLE);
  });
  const rgba = ctx.getImageData(0, 0, W, H).data;
  images.set(key, { w: W, h: H, rgba: new Uint8Array(rgba.buffer, rgba.byteOffset, rgba.length) });
  return { key, w: W / OVERSAMPLE, h: H / OVERSAMPLE };
}
export const systemImage = key => images.get(key) || null;

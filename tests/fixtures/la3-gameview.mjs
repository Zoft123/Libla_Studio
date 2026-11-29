// Small, generated LA3 fixture with real object hashes and animation keys; no game data.
import { Writer, latin1 } from '../../js/core/bin.js';
import { SCISSOR_HASH } from '../../js/engine/gameview.js';

const le = fn => { const w = new Writer(true); fn(w); return w.result(); };
export function gameViewFixture({ rect = [87, 39, 119, 211], hidden = true, parent = [0, 0], moveTo = null,
  rectTo = null, duration = 100, marker = true } = {}) {
  const units = p => p.map(x => x * 16);
  const lists = [[units(parent)], [units(rect.slice(0, 2))], [units(rect.slice(2))], [[0, 0]], [[7680, 4352]],
    [units(moveTo || parent)], [units((rectTo || rect).slice(0, 2))], [units((rectTo || rect).slice(2))]];
  const records = [
    [0, 0xFFFF, 0x123456, 0, { 2: 1, 4: 0, 17: 256 }],
    [1, 0, marker ? SCISSOR_HASH : 0x111111, 2, { 2: hidden ? 0 : 1, 4: 1, 6: 2 }],
    [2, 0, 0x222222, 2, { 2: 1, 4: 3, 6: 4 }],
  ].map(([id, parent, hash, type, props]) => le(w => {
    const bits = Object.keys(props).map(Number);
    w.u16(id).u16(parent).u32(hash).u32(type).u32(bits.reduce((m, bit) => m | (1 << bit), 0)).u32(0);
    for (const bit of bits) w.i16(props[bit]);
    w.align(4);
  }));
  let first = 0, offset = 0;
  const sections = [
    [0x90, le(w => { w.u16(lists.length).u16(lists.length); for (const l of lists) { w.u8(l.length).u8(0).u16(first); first += l.length; } })],
    [0x91, le(w => { for (const l of lists) for (const p of l) w.i16(p[0]).i16(p[1]); })],
    [0x20, le(w => { w.u16(records.length).u16(0); for (const r of records) { w.u16(offset); offset += r.length; } })],
    [0x21, le(w => records.forEach(r => w.bytes(r)))],
  ];
  if (moveTo || rectTo) {
    const props = moveTo ? { 4: 5 } : { 4: 6, 6: 7 }, bits = Object.keys(props).map(Number);
    const morph = le(w => {
      w.u16(2).u16(12 + 2 * bits.length).u32(duration).u32(bits.reduce((m, b) => m | (1 << b), 0));
      for (const bit of bits) w.i16(props[bit]);
    });
    sections.push(
      [0x50, le(w => w.u16(2).u16(0).u32(0).u32(morph.length))],
      [0x51, le(w => w.bytes(morph).u16(0).u16(4))],
      [0x40, le(w => w.u16(1).u16(16).u32(0x01123456).u32(moveTo ? 0x123456 : SCISSOR_HASH).u32(duration).u16(2).u16(0))],
      [0x41, le(w => w.u16(0).u16(1))],
    );
  }
  return le(w => {
    w.bytes(latin1.encode('FEL')).u8(7).u32(0).u16(0).u16(0x0404).u32(300);
    for (const [type, b] of sections) w.u8(type).u8(b.length & 255).u8(b.length >> 8 & 255).u8(b.length >> 16).bytes(b);
    w.u32(0);
  });
}

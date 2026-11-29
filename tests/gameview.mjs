import test from 'node:test';
import assert from 'node:assert/strict';
import { openLa3 } from '../js/formats/la3.js';
import { Scene, Timeline } from '../js/engine/scene.js';
import { SCISSOR_HASH, LA3_SCREEN } from '../js/engine/gameview.js';
import { scissorPixels } from '../js/engine/viewport.js';
import { gameViewFixture } from './fixtures/la3-gameview.mjs';

function scene(options) { return new Scene(openLa3(gameViewFixture(options)), null); }
test('LA3 uses the hidden SCISSOR marker; editor hiding and layer hiding do not change its clip', () => {
  const s = scene();
  assert.equal(s.scissor.hash, SCISSOR_HASH);
  assert.equal(s.state.get(s.scissor.id).visible, false);
  assert.ok(!s.primitives().some(p => p.id === s.scissor.id));
  assert.deepEqual(s.gameClip(), { x: 87, y: 39, w: 119, h: 211 });
  s.hidden.add(s.scissor.id); s.hidden.add(1); s.hiddenLayers.add(0);
  assert.deepEqual(s.gameClip(), { x: 87, y: 39, w: 119, h: 211 });
});
test('missing SCISSOR uses the verified screen, and non-LA3 layouts have no game clip', () => {
  const s = scene({ marker: false });
  assert.deepEqual(s.gameClip(), LA3_SCREEN);
  s.la.la3 = null;
  assert.equal(s.gameClip(), null);
});
test('reveal clips include morph overlays, empty endpoints and backwards seeking without mutating committed state', () => {
  const s = scene({ rect: [0, 0, 0, 272], rectTo: [0, 0, 480, 272] });
  s.setTimeline(new Timeline(s.la, 0, 'once'));
  for (const [frame, width] of [[0, 0], [50, 240], [100, 480], [25, 120], [0, 0]]) {
    s.seek(frame);
    assert.deepEqual(s.gameClip(), { x: 0, y: 0, w: width, h: 272 });
    if (frame < 100) assert.equal(s.state.get(s.scissor.id).wh[0][0], 0);
  }
  const vertical = scene({ rect: [0, 272, 480, 0], rectTo: [0, 0, 480, 272] });
  vertical.setTimeline(new Timeline(vertical.la, 0, 'once')); vertical.seek(50);
  assert.deepEqual(vertical.gameClip(), { x: 0, y: 135, w: 480, h: 136 }); // direction-rounded raw units
  vertical.setTimeline(null);
  assert.deepEqual(vertical.gameClip(), { x: 0, y: 272, w: 480, h: 0 });
});
test('ancestor animation moves the clip, which is clamped to the game screen', () => {
  const s = scene({ rect: [52, 47, 96, 128], parent: [-128, 0], moveTo: [0, 0] });
  s.setTimeline(new Timeline(s.la, 0, 'once'));
  for (const [frame, expected] of [[0, [0, 47, 20, 128]], [50, [0, 47, 84, 128]], [100, [52, 47, 96, 128]]]) {
    s.seek(frame);
    assert.deepEqual(s.gameClip(), Object.fromEntries(['x', 'y', 'w', 'h'].map((k, i) => [k, expected[i]])));
  }
});
test('clip bounds inherit rotation and signed scale, including a hidden parent', () => {
  const s = scene({ rect: [10, 20, 30, 40], parent: [100, 100] }), parent = s.state.get(1);
  parent.visible = false; parent.rotate = 1024;
  assert.deepEqual(s.gameClip(), { x: 40, y: 110, w: 40, h: 30 });
  parent.rotate = 0; parent.scale = -256;
  assert.deepEqual(s.gameClip(), { x: 60, y: 40, w: 30, h: 40 });
});
test('scissor pixels respect cropped origins, top-down layouts, fractional zoom and empty clips', () => {
  assert.deepEqual(scissorPixels({ x: 10, y: 20, w: 20, h: 10 }, { x: 15, y: 22, w: 5, h: 3 }, 40, 20),
    { x: 10, y: 10, w: 10, h: 6 });
  for (const scale of [0.125, 1, 3]) {
    const w = 480 * scale, h = 272 * scale;
    assert.deepEqual(scissorPixels(LA3_SCREEN, LA3_SCREEN, w, h), { x: 0, y: 0, w, h });
    assert.equal(scissorPixels(LA3_SCREEN, { x: 5, y: 0, w: 0, h: 272 }, w, h).w, 0);
    assert.equal(scissorPixels(LA3_SCREEN, { x: 0, y: 5, w: 480, h: 0 }, w, h).h, 0);
  }
});

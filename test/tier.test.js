'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { ZONE, readTier, tiersOf } = require('../src/scanner/tier');

// A numeral drawn like in the game: strokes right-aligned at 0.875 of the cell
function draw(cell, strokes, art = [15, 15, 45]) {
  const w = Math.round(cell * ZONE.width), h = Math.round(cell * ZONE.height), px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = ZONE.x + (x + 0.5) / cell, Y = ZONE.y + (y + 0.5) / cell;
    const on = Y > 0.675 && Y < 0.885 && Array.from({ length: strokes }, (_, i) => 0.86 - i * 0.09).some(c => Math.abs(X - c) < 0.018);
    px.set([...(on ? [235, 235, 235] : art), 255], (y * w + x) * 4);
  }
  return [px, w, h, cell];
}
test('counts the strokes at every screen size', () => {
  for (const cell of [54, 72, 106]) {
    assert.strictEqual(readTier(...draw(cell, 0)), 1);
    assert.strictEqual(readTier(...draw(cell, 2)), 2);
    assert.strictEqual(readTier(...draw(cell, 3)), 3);
  }
  assert.strictEqual(readTier(...draw(106, 2, [190, 140, 70])), 2, 'on a gold icon');
  assert.strictEqual(readTier(...draw(106, 1)), null, 'a single stroke is not a tier');
  assert.strictEqual(readTier(...draw(20, 2)), null, 'too small');
});
test('only Greater / Perfect of the same item are tiers', () => {
  const n = (...a) => a.map(name => ({ name }));
  assert.strictEqual(tiersOf(n('Greater Chaos Orb', 'Chaos Orb', 'Perfect Chaos Orb'))[3].name, 'Perfect Chaos Orb');
  assert.strictEqual(tiersOf(n('Ancient Rune of Blades', 'Ancient Rune of Dueling')), null);
  assert.strictEqual(tiersOf(n('Chaos Orb')), null);
});

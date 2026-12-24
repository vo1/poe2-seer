'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { N, refFeature, score, toGray, isGrayed } = require('../src/scanner/match');
const { RitualShop } = require('../src/scanner/layouts/ritual-shop');
const { SeerShop } = require('../src/scanner/layouts/seer-shop');

// a red-and-gold icon with an empty border
function icon() {
  const px = new Uint8ClampedArray(N * N * 4);
  for (let y = 3; y < N - 3; y++) for (let x = 3; x < N - 3; x++) {
    const v = 90 + 80 * Math.sin(x * 0.9) * Math.cos(y * 0.7);
    px.set([v + 60, v * (y / N), 20 + x * 2, 255], (y * N + x) * 4);
  }
  return px;
}
// the same icon in a navy slot; brightness < 1 and no colour = not affordable
function slot(src, brightness = 1) {
  const px = new Uint8ClampedArray(src);
  for (let p = 0; p < px.length; p += 4) {
    if (src[p + 3]) for (let c = 0; c < 3; c++) px[p + c] = src[p + c] * brightness;
    else px.set([8, 8, 36, 255], p);
  }
  return px;
}

test('grey art is told from coloured art', () => {
  assert.equal(isGrayed(slot(toGray(icon()), 0.5)), true);
  assert.equal(isGrayed(slot(icon())), false);
});

test('an empty navy slot is not grey art', () => {
  assert.equal(isGrayed(slot(new Uint8ClampedArray(N * N * 4))), false);
});

test('a grey item matches its icon by brightness', () => {
  const r = score(toGray(slot(toGray(icon()), 0.5)), refFeature(toGray(icon()), false));
  assert.ok(r.s > 0.95, `score ${r.s}`);
  assert.ok(r.contrast > 0.3 && r.contrast < 0.55, `contrast ${r.contrast}`);
});

test('grey goods are expected only in the ritual shop', () => {
  assert.equal(new RitualShop().graysOut, true);
  assert.equal(new SeerShop().graysOut, false);
});

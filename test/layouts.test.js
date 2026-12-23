'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { LAYOUTS, findLayouts } = require('../src/scanner/layouts');
const { CommonGridShop, blocks } = require('../src/scanner/layouts/common-grid-shop');

const H = 1080, W = 1920;
// A drawn screen: dark, with an optional grid (fractions of the height) and occupied cells.
function screen(grid, occupied = []) {
  const px = Buffer.alloc(W * H * 4, 8);
  if (grid) {
    const c = grid.cell * H, fill = (x0, y0, x1, y1, [b, g, r]) => { for (let y = Math.round(y0); y < Math.round(y1); y++) for (let x = Math.round(x0); x < Math.round(x1); x++) { const p = (y * W + x) * 4; px[p] = b; px[p + 1] = g; px[p + 2] = r; } };
    const X = grid.x * H, Y = grid.y * H;
    for (const [i, j] of occupied) fill(X + i * c, Y + j * c, X + (i + 1) * c, Y + (j + 1) * c, [45, 8, 8]);
    for (let i = 0; i <= grid.cols; i++) fill(X + i * c - 1, Y, X + i * c + 1, Y + grid.rows * c, [25, 35, 40]);
    for (let j = 0; j <= grid.rows; j++) fill(X, Y + j * c - 1, X + grid.cols * c, Y + j * c + 1, [25, 35, 40]);
  }
  return { log() {}, width: W, height: H, k: 1, pixels: () => px, toDip: r => r, small: { px: Buffer.alloc(640 * 360 * 4), width: 640, height: 360, scale: 3 } };
}
const gridOf = id => LAYOUTS.find(l => l.id === id).grid;
const ids = (s, opts, list) => findLayouts(s, opts, list).map(l => l.layout.id);

test('each shop is recognised by its own grid lines', () => {
  assert.deepStrictEqual(ids(screen(gridOf('ritual'), [[0, 0]])), ['ritual']);
  assert.deepStrictEqual(ids(screen(gridOf('seer'), [[0, 0]])), ['seer']);
  assert.deepStrictEqual(ids(screen(gridOf('war-spoils'), [[0, 0]])), ['war-spoils']);
  assert.deepStrictEqual(ids(screen(gridOf('seer'), [[5, 7]])), ['seer']); // first goods already bought
  assert.deepStrictEqual(ids(screen(null)), []);
});
test('goods are read from the occupied cells only', () => {
  const [{ found }] = findLayouts(screen(gridOf('ritual'), [[0, 0], [1, 0], [0, 1], [1, 1], [4, 9]]));
  assert.deepStrictEqual(found.regions[0].slots.map(b => [b.kw, b.kh]), [[2, 2], [1, 1]]);
});
test('touching cells become one block', () => assert.deepStrictEqual(blocks([{ c: 0, r: 0 }, { c: 0, r: 1 }, { c: 1, r: 1 }, { c: 3, r: 0 }]), [{ c: 0, r: 0, kw: 2, kh: 2 }, { c: 3, r: 0, kw: 1, kh: 1 }]));

// a screen without shops, where the general search found one slot at x, y (fractions of height)
const found = (x, y) => Object.assign(screen(null), { grids: new Map([[0, { regions: [{ rect: {} }], cellPx: 54, cell: 18, panel: null, anchor: {}, slotRects: [{ x: x * 360, y: y * 360, width: 18, height: 18 }] }]]) });
test('stash is recognised by its grid or by the area set by hand', () => {
  assert.deepStrictEqual(ids(found(0.216, 0.157)), ['stash']);
  assert.deepStrictEqual(ids(screen(null), { manual: { regions: [{ rect: {} }], cellPx: 50 } }), ['stash']);
});
test('any other grid falls back to the plain grid', () => assert.deepStrictEqual(ids(found(1.2, 0.6)), ['grid']));
test('a new shop does not affect the others', () => {
  class OtherShop extends CommonGridShop {
    get id() { return 'other'; }
    get grid() { return { x: 0.83, y: 0.41, cols: 6, rows: 6, cell: 0.05 }; }
  }
  const list = [new OtherShop(), ...LAYOUTS];
  assert.deepStrictEqual(ids(screen(new OtherShop().grid, [[0, 0]]), {}, list), ['other']);
  assert.deepStrictEqual(ids(screen(gridOf('seer'), [[0, 0]]), {}, list), ['seer']);
});

'use strict';
// Any frame with items in slots. Used as is for screens without a class of their own
// (inventory alone, unknown shops) and as the base of Stash and CommonGridShop.
const { findItemRegions } = require('../panel');

class ItemGrid {
  get id() { return 'grid'; }
  // only the first matching layout of a family is used: a concrete shop, else the plain grid
  get family() { return 'grid'; }

  find(screen) { return this.search(screen); }

  // Automatic search; done once per screenshot and shared by the grid layouts.
  // cell: known cell size as a fraction of the screen height (otherwise it is estimated).
  search(screen, cell = 0) {
    screen.grids = screen.grids || new Map();
    if (!screen.grids.has(cell)) screen.grids.set(cell, searchGrid(screen, cell));
    return screen.grids.get(cell);
  }

  // Do the occupied slots lie on this grid? grid: { x, y, cols, rows }, corner in fractions of
  // the screen height. Any item will do, the first cell may be empty.
  onGrid(screen, found, grid) {
    const h = screen.small.height, c = found.cell, gx = grid.x * h, gy = grid.y * h, tol = 0.005 * h;
    const inside = found.slotRects.filter(b => b.x >= gx - tol && b.y >= gy - tol && b.x + b.width <= gx + grid.cols * c + 2 * tol && b.y + b.height <= gy + grid.rows * c + 2 * tol);
    const off = v => Math.abs(v - Math.round(v / c) * c);
    const aligned = inside.filter(b => off(b.x - gx) <= tol && off(b.y - gy) <= tol);
    return aligned.length > 0 && aligned.length * 2 > inside.length;
  }

  async read(screen, found) {
    const { img, k } = screen;
    return {
      regions: found.regions.map(r => ({
        name: r.name, rect: r.rect, k, cellPx: r.cellPx || found.cellPx, slots: r.slots || [], exact: !!r.exact, grayed: !!r.grayed,
        crop: img.crop({ x: Math.round(r.rect.x * k), y: Math.round(r.rect.y * k), width: Math.round(r.rect.width * k), height: Math.round(r.rect.height * k) }).toDataURL(),
      })),
    };
  }
}

function searchGrid(screen, cell) {
  const { px, width, height, scale } = screen.small;
  const f = findItemRegions(px, width, height, 'bgra', cell * height);
  if (!f || !f.regions.length) { screen.log('no item containers found'); return null; }
  const s = scale / screen.k; // small px -> DIP
  const dipW = screen.width / screen.k, dipH = screen.height / screen.k;
  const inside = (b, q) => b.x >= q.x && b.y >= q.y && b.x + b.width <= q.x + q.width && b.y + b.height <= q.y + q.height;
  const regions = f.regions.map((q, i) => ({
    name: i === 0 ? 'stash' : `area${i}`,
    rect: { x: q.x * s, y: q.y * s, width: Math.min(dipW - q.x * s, q.width * s), height: Math.min(dipH - q.y * s, q.height * s) },
    // occupied slots inside this region, in crop px
    slots: f.slotRects.filter(b => inside(b, q)).map(b => ({ x: (b.x - q.x) * scale, y: (b.y - q.y) * scale, width: b.width * scale, height: b.height * scale, kw: b.kw, kh: b.kh })),
  }));
  const cellPx = f.cell * scale;
  screen.log(`containers found: ${regions.map(r => `${Math.round(r.rect.x)},${Math.round(r.rect.y)} ${Math.round(r.rect.width)}x${Math.round(r.rect.height)}`).join('; ')} dip, cell ${cellPx.toFixed(1)}px`);
  return { regions, cellPx, anchor: regions[0].rect, slotRects: f.slotRects, cell: f.cell, panel: f.panel }; // last three in small px
}

module.exports = { ItemGrid };

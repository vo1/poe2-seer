'use strict';
// Base for shops whose goods lie in an ordinary slot grid. Such a window is always in the
// same place, so the shop is recognised by its grid lines being exactly there, and the goods
// are read cell by cell. The inventory next to it is found by the general search (ItemGrid).
// Each shop has its own subclass file, so a fix for one shop is made there and cannot
// break the others. Change this class only for things common to all grid shops.
const { ItemGrid } = require('./item-grid');
const { lineScore, occupiedCells } = require('../lattice');

class CommonGridShop extends ItemGrid {
  // Goods grid: { x, y, cols, rows, cell }; x, y (top-left corner) and cell size are
  // fractions of the screen HEIGHT.
  get grid() { throw new Error(`${this.constructor.name}: grid is not set`); }

  // Does this shop draw goods you can't afford in grey?
  get graysOut() { return false; }

  find(screen) {
    const { x, y, cols, rows, cell } = this.grid, H = screen.height;
    const g = { x: x * H, y: y * H, cell: cell * H, cols, rows };
    const px = screen.pixels();
    // measured: 0.87–0.90 for the right shop, up to 0.21 for any other screen
    if (lineScore(px, screen.width, screen.height, g) < 0.55) return null;

    const pad = g.cell * 0.6;
    const left = Math.max(0, Math.round(g.x - pad)), top = Math.max(0, Math.round(g.y - pad));
    const area = { x: left, y: top, width: Math.min(screen.width - left, Math.round(cols * g.cell + 2 * pad)), height: Math.min(screen.height - top, Math.round(rows * g.cell + 2 * pad)) };
    const slots = blocks(occupiedCells(px, screen.width, screen.height, g))
      .map(b => ({ x: g.x - left + b.c * g.cell, y: g.y - top + b.r * g.cell, width: b.kw * g.cell, height: b.kh * g.cell, kw: b.kw, kh: b.kh }));
    const goods = { name: this.id, rect: screen.toDip(area), cellPx: g.cell, slots, exact: true, grayed: this.graysOut };

    // everything else on the screen (inventory); its cells are 5% of the height
    const rest = this.search(screen, 0.05);
    const apart = r => r.x >= goods.rect.x + goods.rect.width || r.x + r.width <= goods.rect.x || r.y >= goods.rect.y + goods.rect.height || r.y + r.height <= goods.rect.y;
    const others = rest ? rest.regions.filter(r => apart(r.rect)) : [];
    screen.log(`${this.id} shop: ${slots.reduce((n, b) => n + b.kw * b.kh, 0)} cells to read, ${others.length} other containers`);
    return { regions: [goods, ...others], cellPx: 0.05 * H, anchor: goods.rect };
  }
}

// Touching occupied cells -> bounding boxes { c, r, kw, kh } (one or several items each).
function blocks(cells) {
  const left = new Set(cells.map(({ c, r }) => `${c},${r}`)), out = [];
  while (left.size) {
    const stack = [left.values().next().value];
    left.delete(stack[0]);
    let c0 = Infinity, r0 = Infinity, c1 = -1, r1 = -1;
    while (stack.length) {
      const [c, r] = stack.pop().split(',').map(Number);
      c0 = Math.min(c0, c); c1 = Math.max(c1, c); r0 = Math.min(r0, r); r1 = Math.max(r1, r);
      for (const k of [`${c - 1},${r}`, `${c + 1},${r}`, `${c},${r - 1}`, `${c},${r + 1}`]) if (left.delete(k)) stack.push(k);
    }
    out.push({ c: c0, r: r0, kw: c1 - c0 + 1, kh: r1 - r0 + 1 });
  }
  return out;
}

module.exports = { CommonGridShop, blocks };

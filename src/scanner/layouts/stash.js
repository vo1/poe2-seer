'use strict';
// Stash: ordinary tabs (12x12 grid) and special tabs (currency, essences …) on a grey panel.
const { ItemGrid } = require('./item-grid');

class Stash extends ItemGrid {
  get id() { return 'stash'; }
  // ordinary tab, gamepad UI (measured); fractions of the screen height
  get grid() { return { x: 0.216, y: 0.157, cols: 12, rows: 12 }; }

  // opts.manual: { regions: [{ name, rect }], cellPx }, the stash area set by hand in the tray menu
  find(screen, opts) {
    if (opts.manual) return { ...opts.manual, anchor: opts.manual.regions[0].rect };
    const found = this.search(screen);
    if (!found) return null;
    const p = found.panel; // grey panel of a special tab, on the left side of the screen
    const special = p && p.x + p.width / 2 < screen.small.height;
    return special || this.onGrid(screen, found, this.grid) ? found : null;
  }
}

module.exports = { Stash };

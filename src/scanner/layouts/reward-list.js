'use strict';
// Rewards written as text on parchment ("1x Lesser Stone Rune"): Runeshape Combinations.
const { findParchment } = require('../textlist');
const { readRewards } = require('../ocr');

class RewardList {
  get id() { return 'list'; }
  get family() { return 'list'; }

  find(screen) {
    const { px, width, height, scale } = screen.small;
    const q = findParchment(px, width, height);
    if (!q) return null;
    const x = Math.max(0, Math.floor(q.x * scale)), y = Math.max(0, Math.floor(q.y * scale));
    const panel = { x, y, width: Math.min(screen.width - x, Math.ceil(q.width * scale)), height: Math.min(screen.height - y, Math.ceil(q.height * scale)) };
    return { panel, anchor: screen.toDip(panel) };
  }

  async read(screen, { panel }, { items }) {
    const t0 = Date.now();
    const { rows } = await readRewards(screen.img, panel, items);
    screen.log(`reward list: ${rows.length} rows, ${rows.filter(r => r.item).length} priced, ${Date.now() - t0}ms`);
    return { rows: rows.map(r => ({ ...screen.toDip(r), count: r.count, name: r.name, item: r.item })) };
  }
}

module.exports = { RewardList };

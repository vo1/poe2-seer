'use strict';
// Seer's shop (gamepad UI, "Buy or Sell" window on the left).
const { CommonGridShop } = require('./common-grid-shop');

class SeerShop extends CommonGridShop {
  get id() { return 'seer'; }
  get grid() { return { x: 0.109, y: 0.241, cols: 12, rows: 11, cell: 0.0501 }; }
}

module.exports = { SeerShop };

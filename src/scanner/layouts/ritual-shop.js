'use strict';
// Ritual shop (gamepad UI, "Favours" window: items for tribute).
const { CommonGridShop } = require('./common-grid-shop');

class RitualShop extends CommonGridShop {
  get id() { return 'ritual'; }
  // cells are a little smaller here than in the inventory next to it
  get grid() { return { x: 0.2075, y: 0.2865, cols: 12, rows: 10, cell: 0.0488 }; }
  // not enough tribute: the picture is dark grey
  get graysOut() { return true; }
}

module.exports = { RitualShop };

'use strict';
// War Spoils (gamepad UI, "Take 1 item" reward window on the left).
const { CommonGridShop } = require('./common-grid-shop');

class WarSpoils extends CommonGridShop {
  get id() { return 'war-spoils'; }
  get grid() { return { x: 0.1158, y: 0.2129, cols: 12, rows: 12, cell: 0.0488 }; }
}

module.exports = { WarSpoils };

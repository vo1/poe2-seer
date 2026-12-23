'use strict';
// Kinds of game screens the overlay can price. Every layout is a class in its own file:
//
//   id                                 short name for logs and saved settings
//   family                             of one family only the first match below is used
//   find(screen, opts)                 fast look at the screenshot -> layout data with an
//                                      `anchor` rect (DIP), or null if it isn't on screen
//   read(screen, found, { items })     -> { regions, rows } for the labels window:
//        regions: crops where items are recognised by icon (see scan.js)
//        rows:    ready results { x, y, width, height (DIP), count, name, item }
//
// New shop with a slot grid: a small subclass of CommonGridShop (see seer-shop.js), listed
// above ItemGrid. Until it is added, ItemGrid still handles it. Different kind of screen: a
// class of its own.
const { Stash } = require('./stash');
const { SeerShop } = require('./seer-shop');
const { RitualShop } = require('./ritual-shop');
const { WarSpoils } = require('./war-spoils');
const { ItemGrid } = require('./item-grid');
const { RewardList } = require('./reward-list');

const LAYOUTS = [new RitualShop(), new SeerShop(), new WarSpoils(), new Stash(), new ItemGrid(), new RewardList()]; // specific before general

// img: nativeImage of the whole display; dipWidth: display width in DIP.
function createScreen(img, dipWidth, log = () => {}) {
  const { width, height } = img.getSize();
  const small = img.resize({ width: 640, quality: 'good' });
  const ss = small.getSize();
  const k = width / dipWidth; // screenshot px per DIP
  let full = null;
  return {
    img, width, height, k, log,
    pixels() { return full || (full = img.toBitmap()); }, // full-size BGRA, made only if needed
    small: { px: small.toBitmap(), width: ss.width, height: ss.height, scale: width / ss.width },
    toDip: r => ({ x: r.x / k, y: r.y / k, width: r.width / k, height: r.height / k }),
  };
}

// Layouts present on the screen, one per family: [{ layout, found }]
function findLayouts(screen, opts = {}, layouts = LAYOUTS) {
  const out = [];
  for (const layout of layouts) {
    if (out.some(o => o.layout.family === layout.family)) continue;
    const found = layout.find(screen, opts);
    if (found) out.push({ layout, found });
  }
  return out;
}

async function readLayouts(screen, present, data) {
  const out = { regions: [], rows: [] };
  let error = null;
  for (const { layout, found } of present) {
    try {
      const r = await layout.read(screen, found, data);
      out.regions.push(...(r.regions || []));
      out.rows.push(...(r.rows || []));
    } catch (e) { // one broken layout must not hide the others
      screen.log(`${layout.id} error:`, e.message);
      error = e;
    }
  }
  if (error && !out.regions.length && !out.rows.length) throw error;
  return out;
}

module.exports = { LAYOUTS, createScreen, findLayouts, readLayouts };

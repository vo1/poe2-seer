'use strict';
// Item prices for the scanner: one list from all sources, cached on disk.
//   poe-ninja.js   stackables      poe2scout.js   uniques      icons.js   item pictures
// Every item: { id, name, category, image, divine (null = no price), unique?, w?, h? }.
// (Exact price of a single item comes from the official trade site, see ../trade.js.)
const fs = require('fs');
const path = require('path');
const { fetchStackables } = require('./poe-ninja');
const { fetchUniques } = require('./poe2scout');
const { loadIcons } = require('./icons');

const PRICE_TTL = 30 * 60 * 1000;

// dir: folder for the cache. If the sites are down, the old cache is used.
async function loadPrices(league, dir) {
  const file = path.join(dir, `prices-${league.replace(/[^\w-]+/g, '_')}.json`);
  try {
    const st = fs.statSync(file);
    if (Date.now() - st.mtimeMs < PRICE_TTL) return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {}
  try {
    const out = await fetchStackables(league);
    const exPerDiv = out.rates && out.rates.exalted;
    for (const u of await fetchUniques(league)) {
      out.items.push({ ...u, divine: u.ex !== null && exPerDiv ? u.ex / exPerDiv : null });
    }
    fs.writeFileSync(file, JSON.stringify(out));
    return out;
  } catch (e) {
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
    throw e;
  }
}

module.exports = { loadPrices, loadIcons };

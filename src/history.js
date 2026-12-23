'use strict';
// The "checked items" list: every price check adds a row, so scanning a shop
// (hover + Ctrl+C on each item) leaves a ranked list of what is worth buying.

const MAX = 100;

const toEx = (price, rates) => {
  if (!price || !rates) return null;
  const r = rates[price.currency];
  return typeof r === 'number' ? price.amount * r : null;
};

// Cheapest and median listing, converting to exalted where a rate is known.
function summarize(listings, rates) {
  const priced = listings.filter(l => l.price).map(l => ({ price: l.price, ex: toEx(l.price, rates) }));
  if (!priced.length) return { min: null, median: null, minEx: null, medianEx: null };
  const known = priced.filter(p => p.ex !== null).sort((a, b) => a.ex - b.ex);
  if (known.length) {
    const med = known[Math.floor(known.length / 2)];
    return { min: known[0].price, median: med.price, minEx: known[0].ex, medianEx: med.ex };
  }
  return { min: priced[0].price, median: priced[Math.floor(priced.length / 2)].price, minEx: null, medianEx: null };
}

function itemKey(item) {
  return [item.rarity, item.name, item.baseType, item.itemLevel, item.mods.map(m => m.text).join('|')].join('#');
}

// Value used to rank rows: median in exalted when known (cheapest listings are often bait/price-fixing).
const rankOf = e => (e.medianEx ?? e.minEx ?? -1);

function upsert(history, entry) {
  const next = history.filter(e => e.key !== entry.key);
  next.unshift(entry);
  return next.slice(0, MAX);
}

function sorted(history) {
  return [...history].sort((a, b) => rankOf(b) - rankOf(a) || b.at - a.at);
}

module.exports = { summarize, itemKey, upsert, sorted, toEx };

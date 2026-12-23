'use strict';
// poe.ninja: prices of stackable items (currency, runes, essences …) in divine.
// One request per category gives every item's icon and value, which is what a whole-stash
// scan needs (the official trade API would need a request per item).
const { getJson } = require('./http');

const API = 'https://poe.ninja/poe2/api/economy/exchange/current/overview';
// Uncut gems are left out: every level shares one icon, so the icon can't tell them apart.
const CATEGORIES = ['Currency', 'Fragments', 'Runes', 'Essences', 'Ritual', 'SoulCores', 'Expedition',
  'Delirium', 'Breach', 'Abyss', 'Idols', 'Verisium', 'Forgemarks', 'LineageSupportGems'];

async function fetchCategory(league, type) {
  const j = await getJson(`${API}?league=${encodeURIComponent(league)}&type=${type}`);
  const values = new Map((j.lines || []).map(l => [l.id, l.primaryValue]));
  return {
    rates: j.core && j.core.rates,                 // e.g. { exalted: 295.7, chaos: 22.3 } per 1 divine
    items: (j.items || []).map(it => ({
      id: it.id, name: it.name, category: type, image: it.image,
      divine: values.has(it.id) ? values.get(it.id) : null,
    })),
  };
}

// -> { rates, items }; a failed category is skipped
async function fetchStackables(league) {
  const out = { rates: null, items: [] };
  for (const type of CATEGORIES) {
    try {
      const c = await fetchCategory(league, type);
      if (!out.rates && c.rates) out.rates = c.rates;
      out.items.push(...c.items);
    } catch {}
  }
  if (!out.items.length) throw new Error('poe.ninja: empty response');
  return out;
}

module.exports = { fetchStackables, CATEGORIES };

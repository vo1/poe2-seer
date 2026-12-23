'use strict';
// poe2scout: prices of uniques in exalted, with icons (poe.ninja has no PoE2 unique prices).
const { getJson } = require('./http');

const API = 'https://api.poe2scout.com/poe2/Leagues';
const UNIQUE_CATEGORIES = ['accessory', 'armour', 'flask', 'jewel', 'weapon', 'map', 'sanctum'];

// Icon URLs on web.poecdn.com carry the item's inventory size: /gen/image/<base64 json>/…
function iconSize(url) {
  try {
    const seg = url.split('/gen/image/')[1].split('/')[0];
    const meta = JSON.parse(Buffer.from(seg, 'base64url').toString())[2];
    return { w: meta.w || 1, h: meta.h || 1 };
  } catch { return { w: 1, h: 1 }; }
}

async function fetchUniques(league) {
  const out = [];
  for (const c of UNIQUE_CATEGORIES) {
    for (let page = 1, pages = 1; page <= pages && page <= 10; page++) {
      try {
        const j = await getJson(`${API}/${encodeURIComponent(league)}/Uniques/ByCategory?category=${c}&perPage=250&page=${page}`);
        pages = j.Pages || 1;
        for (const it of j.Items || []) {
          if (!it.IconUrl || !/^https:\/\/web\.poecdn\.com\//.test(it.IconUrl)) continue;
          out.push({ id: `unique:${it.UniqueItemId}`, name: it.Name, base: it.Type, category: 'Unique', unique: true,
            image: it.IconUrl, ex: typeof it.CurrentPrice === 'number' ? it.CurrentPrice : null, ...iconSize(it.IconUrl) });
        }
      } catch { break; }
    }
  }
  return out;
}

module.exports = { fetchUniques, iconSize };

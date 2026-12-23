'use strict';
// Thin client for the official PoE2 trade API (the same one pathofexile.com/trade2 uses).

const BASE = 'https://www.pathofexile.com';
const UA = 'seer-poe2-overlay/0.1 (open-source desktop price checker)';

let blockedUntil = 0;

class RateLimitError extends Error {
  constructor(seconds) { super(`Trade site request limit. Wait ${seconds} s.`); this.retryAfter = seconds; }
}

// Honour X-Rate-Limit-* headers: if any window is close to full, pause before the next call.
function trackLimits(res) {
  const retry = Number(res.headers.get('retry-after'));
  if (retry) blockedUntil = Math.max(blockedUntil, Date.now() + retry * 1000);
  const rules = (res.headers.get('x-rate-limit-ip') || '').split(',');
  const state = (res.headers.get('x-rate-limit-ip-state') || '').split(',');
  rules.forEach((rule, i) => {
    const [max, period] = rule.split(':').map(Number);
    const [hits] = (state[i] || '').split(':').map(Number);
    if (max && hits >= max - 1) blockedUntil = Math.max(blockedUntil, Date.now() + period * 1000);
  });
}

async function request(path, options = {}) {
  // Short waits are queued (handy when scanning a shop item after item); long ones are reported.
  const wait = blockedUntil - Date.now();
  if (wait > 20000) throw new RateLimitError(Math.ceil(wait / 1000));
  if (wait > 0) {
    if (options.onWait) options.onWait(Math.ceil(wait / 1000));
    await new Promise(r => setTimeout(r, wait));
  }
  const res = await fetch(BASE + path, {
    ...options,
    headers: { 'User-Agent': UA, Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}) },
  });
  trackLimits(res);
  if (res.status === 429) throw new RateLimitError(Number(res.headers.get('retry-after')) || 60);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data.error && data.error.message) || `HTTP ${res.status}`);
  return data;
}

const getLeagues = () => request('/api/trade2/data/leagues').then(d => d.result.filter(l => l.realm === 'poe2'));
const getStats = () => request('/api/trade2/data/stats');
const getItems = () => request('/api/trade2/data/items');

// Turn a parsed item + chosen filters into a trade query.
function buildQuery(item, opts = {}) {
  const q = { status: { option: opts.onlineOnly === false ? 'any' : 'online' }, filters: {} };
  const rarity = (item.rarity || '').toLowerCase();
  const type = { filters: {} };
  const misc = { filters: {} };

  if (rarity === 'unique') {
    if (item.name) q.name = item.name;
    if (item.baseType) q.type = item.baseType;
    type.filters.rarity = { option: 'unique' };
  } else if (['rare', 'magic', 'normal'].includes(rarity)) {
    if (opts.useBase !== false && item.baseType) q.type = item.baseType;
    type.filters.rarity = { option: 'nonunique' };
    if (opts.useItemLevel && item.itemLevel) type.filters.ilvl = { min: item.itemLevel };
  } else if (item.baseType) {
    q.type = item.baseType; // currency, gems, waystones, etc.
  }

  if (opts.useQuality && item.quality) type.filters.quality = { min: item.quality };
  if (item.gemLevel && rarity === 'gem') misc.filters.gem_level = { min: item.gemLevel };
  if (item.waystoneTier) q.filters.map_filters = { filters: { map_tier: { min: item.waystoneTier } } };
  if (opts.corrupted === true || opts.corrupted === false) misc.filters.corrupted = { option: String(opts.corrupted) };

  if (Object.keys(type.filters).length) q.filters.type_filters = type;
  if (Object.keys(misc.filters).length) q.filters.misc_filters = misc;

  const filters = (opts.mods || [])
    .filter(m => m.enabled)
    .map(m => ({ id: m.id, value: m.min !== undefined && m.min !== null && m.min !== '' ? { min: Number(m.min) } : {}, disabled: false }));
  q.stats = [{ type: 'and', filters }];

  return { query: q, sort: { price: 'asc' } };
}

async function search(league, body, limit = 10, onWait) {
  const l = encodeURIComponent(league);
  const s = await request(`/api/trade2/search/poe2/${l}`, { method: 'POST', body: JSON.stringify(body), onWait });
  const ids = (s.result || []).slice(0, limit);
  let listings = [];
  if (ids.length) {
    const f = await request(`/api/trade2/fetch/${ids.join(',')}?query=${s.id}&realm=poe2`, { onWait });
    listings = (f.result || []).filter(Boolean).map(r => ({
      price: r.listing.price || null,
      seller: r.listing.account && (r.listing.account.lastCharacterName || r.listing.account.name),
      online: !!(r.listing.account && r.listing.account.online),
      indexed: r.listing.indexed,
      whisper: r.listing.whisper,
      itemLevel: r.item.ilvl,
      corrupted: !!r.item.corrupted,
      stack: r.item.stackSize || null,
      name: [r.item.name, r.item.typeLine].filter(Boolean).join(' '),
    }));
  }
  return {
    total: s.total || 0,
    listings,
    url: `${BASE}/trade2/search/poe2/${l}/${s.id}`,
  };
}

// How many exalted orbs one unit of `currency` costs, from the bulk exchange (median of the cheapest offers).
async function exaltedPer(league, currency) {
  const body = { query: { status: { option: 'online' }, have: ['exalted'], want: [currency] }, sort: { have: 'asc' }, engine: 'new' };
  const r = await request(`/api/trade2/exchange/poe2/${encodeURIComponent(league)}`, { method: 'POST', body: JSON.stringify(body) });
  const ratios = Object.values(r.result || {}).slice(0, 7)
    .map(x => x.listing && x.listing.offers && x.listing.offers[0])
    .filter(Boolean)
    .map(o => o.exchange.amount / o.item.amount)
    .sort((a, b) => a - b);
  return ratios.length ? ratios[Math.floor(ratios.length / 2)] : null;
}

const getStatic = () => request('/api/trade2/data/static');

// Bulk-exchange price check for currency-like items (currency, runes, essences, omens...):
// what sellers ask in exalted orbs for one unit.
async function exchangeSearch(league, wantId, limit = 10, onWait) {
  const l = encodeURIComponent(league);
  const url = `${BASE}/trade2/exchange/poe2/${l}`;
  if (wantId === 'exalted') {
    return { total: 1, url, listings: [{ price: { amount: 1, currency: 'exalted' }, seller: '1 ex = 1 ex', indexed: new Date().toISOString(), whisper: '' }] };
  }
  const body = { query: { status: { option: 'online' }, have: ['exalted'], want: [wantId] }, sort: { have: 'asc' }, engine: 'new' };
  const r = await request(`/api/trade2/exchange/poe2/${l}`, { method: 'POST', body: JSON.stringify(body), onWait });
  const listings = Object.values(r.result || {}).slice(0, limit).map(x => {
    const o = x.listing.offers[0];
    const fill = (tpl, n) => (tpl || '').replace('{0}', n);
    return {
      price: { amount: o.exchange.amount / o.item.amount, currency: 'exalted' },
      seller: x.listing.account && (x.listing.account.lastCharacterName || x.listing.account.name),
      online: true,
      indexed: x.listing.indexed,
      stack: o.item.stock,
      whisper: (x.listing.whisper || '')
        .replace('{0}', fill(o.item.whisper, o.item.amount))
        .replace('{1}', fill(o.exchange.whisper, o.exchange.amount)),
    };
  });
  return { total: r.total || listings.length, listings, url: r.id ? `${url}/${r.id}` : url };
}

async function getRates(league) {
  const rates = { exalted: 1 };
  for (const c of ['divine', 'chaos']) {
    try { rates[c] = await exaltedPer(league, c); } catch { rates[c] = null; }
  }
  return rates;
}

module.exports = { getLeagues, getStats, getItems, getStatic, buildQuery, search, exchangeSearch, getRates, RateLimitError };

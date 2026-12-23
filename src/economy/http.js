'use strict';
// Requests to the price sites, with a generic User-Agent (no user data).
const UA = 'seer-poe2-overlay/0.1 (open-source desktop price checker)';

async function getJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
  if (!res.ok) throw new Error(`${new URL(url).hostname} HTTP ${res.status}`);
  return res.json();
}

module.exports = { UA, getJson };

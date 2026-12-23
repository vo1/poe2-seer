'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { UA } = require('./http');

// Download icons once (they never change) and return them as data URLs, so the
// renderer can read their pixels from a canvas without cross-origin taint.
async function loadIcons(items, dir) {
  const iconDir = path.join(dir, 'icons');
  fs.mkdirSync(iconDir, { recursive: true });
  const urls = [...new Set(items.map(i => i.image).filter(u => /^https:\/\/(assets\.poe\.ninja|web\.poecdn\.com)\//.test(u || '')))];
  const out = new Map();
  let next = 0;
  async function worker() {
    while (next < urls.length) {
      const url = urls[next++];
      const ext = url.endsWith('.png') ? '.png' : '.webp';
      const file = path.join(iconDir, crypto.createHash('sha1').update(url).digest('hex').slice(0, 20) + ext);
      try {
        if (!fs.existsSync(file)) {
          const res = await fetch(url, { headers: { 'User-Agent': UA } });
          if (!res.ok) continue;
          fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
        }
        const mime = file.endsWith('.png') ? 'image/png' : 'image/webp';
        out.set(url, `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`);
      } catch {}
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker));
  return out;
}

module.exports = { loadIcons };

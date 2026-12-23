'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { loadPrices } = require('../src/economy');

const icon = `https://web.poecdn.com/gen/image/${Buffer.from(JSON.stringify([1, 2, { w: 2, h: 4 }])).toString('base64url')}/x.png`;
const reply = url => {
  if (url.includes('poe.ninja')) return url.includes('type=Currency')
    ? { core: { rates: { exalted: 200 } }, items: [{ id: 'a', name: 'Divine Orb', image: 'i' }, { id: 'b', name: 'No Price', image: 'i' }], lines: [{ id: 'a', primaryValue: 1 }] }
    : { items: [], lines: [] };
  return url.includes('category=weapon') ? { Pages: 1, Items: [{ UniqueItemId: 7, Name: 'Staff', Type: 'T', IconUrl: icon, CurrentPrice: 100 }] } : { Pages: 1, Items: [] };
};

test('merges both sources, then falls back to the old cache', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'poe2-eco-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  t.mock.method(globalThis, 'fetch', async url => ({ ok: true, json: async () => reply(String(url)) }));
  const p = await loadPrices('Test', dir);
  assert.deepStrictEqual(p.items.map(i => [i.name, i.divine]), [['Divine Orb', 1], ['No Price', null], ['Staff', 0.5]]); // 100 ex at 200 ex/div
  assert.deepStrictEqual([p.items[2].w, p.items[2].h, p.items[2].unique], [2, 4, true]);

  const file = path.join(dir, fs.readdirSync(dir)[0]), old = new Date(Date.now() - 3600e3);
  fs.utimesSync(file, old, old);
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  assert.deepStrictEqual(await loadPrices('Test', dir), p);
});

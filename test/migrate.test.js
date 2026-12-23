'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { migrateData } = require('../src/migrate');

test('data of the old name is copied once and never overwrites newer settings', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-'));
  t.after(() => fs.rmSync(root, { recursive: true }));
  const old = path.join(root, 'PoE2 Price Overlay'), dir = path.join(root, 'Seer');
  assert.strictEqual(migrateData(dir), false); // nothing to migrate
  fs.mkdirSync(path.join(old, 'icons'), { recursive: true });
  fs.writeFileSync(path.join(old, 'settings.json'), '{"league":"A"}');
  fs.writeFileSync(path.join(old, 'icons', 'a.png'), 'x');
  fs.writeFileSync(path.join(old, 'lockfile'), '');
  assert.strictEqual(migrateData(dir), true);
  assert.deepStrictEqual(fs.readdirSync(dir).sort(), ['icons', 'settings.json']);
  fs.writeFileSync(path.join(dir, 'settings.json'), '{"league":"B"}');
  assert.strictEqual(migrateData(dir), false);
  assert.strictEqual(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8'), '{"league":"B"}');
  assert.ok(fs.existsSync(path.join(old, 'settings.json')));
});

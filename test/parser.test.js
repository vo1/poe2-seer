'use strict';
const test = require('node:test');
const assert = require('node:assert');
const p = require('../src/parser');
const { buildQuery } = require('../src/trade');

const stats = p.buildStatIndex(require('./fixtures/stats.json'));
const items = p.buildItemIndex(require('./fixtures/items.json'));

const RARE_RING = `Item Class: Rings
Rarity: Rare
Tempest Eye
Gold Ring
--------
Requires: Level 40
--------
Item Level: 75
--------
14% increased Rarity of Items found (implicit)
--------
19% increased Cold Damage
15% increased Chaos Damage
+138 to maximum Life
+6% to Lightning Resistance
+16% to Chaos Resistance
10.7 Life Regeneration per second
`;

const RARE_BOOTS = `Item Class: Boots
Rarity: Rare
Grim Stride
Advanced Leather Boots
--------
Quality: +20% (augmented)
Evasion Rating: 312 (augmented)
--------
Requires: Level 65, 86 Dex
--------
Sockets: S
--------
Item Level: 81
--------
+15% to Cold Resistance (rune)
--------
30% increased Movement Speed
+120 to Evasion Rating
45% increased Evasion Rating
+35% to Fire Resistance
12% reduced Slowing Potency of Debuffs on You
--------
Corrupted
`;

const UNIQUE = `Item Class: Rings
Rarity: Unique
Andvarius
Gold Ring
--------
Requires: Level 30
--------
Item Level: 80
--------
11% increased Rarity of Items found (implicit)
--------
94% increased Rarity of Items found
+16% to Cold Resistance
-20% to Fire Resistance
--------
"Some flavour text."
`;

const MAGIC = `Item Class: Amulets
Rarity: Magic
Vigorous Crimson Amulet of the Troll
--------
Item Level: 50
--------
+40 to maximum Life
5.2 Life Regeneration per second
`;

const ADVANCED = `Item Class: Rings
Rarity: Rare
Doom Loop
Gold Ring
--------
Item Level: 75
--------
{ Prefix Modifier "Virile" (Tier: 1) — Life }
+138(120-139) to maximum Life
{ Suffix Modifier "of the Cloud" (Tier: 8) — Elemental, Lightning, Resistance }
+6(6-10)% to Lightning Resistance
`;

const CURRENCY = `Item Class: Stackable Currency
Rarity: Currency
Divine Orb
--------
Stack Size: 3/20
--------
Randomises the numeric values of the random modifiers on an item
`;

test('detects item text', () => {
  assert.ok(p.isItemText(RARE_RING));
  assert.ok(!p.isItemText('hello world'));
});

test('rare ring: header, implicit and explicit mods', () => {
  const it = p.parseItem(RARE_RING, stats, items);
  assert.equal(it.rarity, 'Rare');
  assert.equal(it.name, 'Tempest Eye');
  assert.equal(it.baseType, 'Gold Ring');
  assert.equal(it.itemLevel, 75);
  assert.equal(it.mods.length, 7, JSON.stringify(it.unmatched));
  const life = it.mods.find(m => m.id === 'explicit.stat_3299347043');
  assert.equal(life.value, 138);
  assert.ok(it.mods.find(m => m.source === 'implicit'));
  assert.equal(it.mods.find(m => m.id === 'explicit.stat_3325883026').value, 10.7);
});

test('boots: local mods, rune, reduced, corrupted, properties skipped', () => {
  const it = p.parseItem(RARE_BOOTS, stats, items);
  assert.equal(it.quality, 20);
  assert.ok(it.corrupted);
  assert.deepEqual(it.unmatched, []);
  assert.ok(it.mods.find(m => m.id === 'explicit.stat_53045048'), 'flat evasion should be local');
  assert.ok(it.mods.find(m => m.id === 'explicit.stat_124859000'), '% evasion should be local');
  assert.ok(it.mods.find(m => m.source === 'rune'));
  assert.equal(it.mods.length, 6);
});

test('unique: name + base, negative value', () => {
  const it = p.parseItem(UNIQUE, stats, items);
  assert.equal(it.name, 'Andvarius');
  const fire = it.mods.find(m => /Fire Resistance/.test(m.text));
  assert.equal(fire.value, -20);
  const q = buildQuery(it, { mods: [] }).query;
  assert.equal(q.name, 'Andvarius');
  assert.equal(q.type, 'Gold Ring');
  assert.equal(q.filters.type_filters.filters.rarity.option, 'unique');
});

test('magic: base type extracted from full name', () => {
  const it = p.parseItem(MAGIC, stats, items);
  assert.equal(it.baseType, 'Crimson Amulet');
  assert.equal(it.mods.length, 2);
});

test('advanced copy (Ctrl+Alt+C) strips ranges and headers', () => {
  const it = p.parseItem(ADVANCED, stats, items);
  assert.equal(it.mods.length, 2);
  assert.equal(it.mods[0].value, 138);
});

test('currency: stack size and type query', () => {
  const it = p.parseItem(CURRENCY, stats, items);
  assert.equal(it.baseType, 'Divine Orb');
  assert.equal(it.stackSize, 3);
  assert.equal(buildQuery(it, { mods: [] }).query.type, 'Divine Orb');
});

test('query with stat filters', () => {
  const it = p.parseItem(RARE_RING, stats, items);
  const body = buildQuery(it, { mods: [{ id: 'explicit.stat_3299347043', enabled: true, min: 124 }, { id: 'x', enabled: false }], useItemLevel: true });
  assert.deepEqual(body.query.stats[0].filters, [{ id: 'explicit.stat_3299347043', value: { min: 124 }, disabled: false }]);
  assert.equal(body.query.filters.type_filters.filters.ilvl.min, 75);
  assert.equal(body.sort.price, 'asc');
});

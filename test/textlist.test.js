'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { parseReward, matchName } = require('../src/scanner/textlist');

const items = ['Orb of Transmutation', 'Greater Orb of Transmutation', 'Perfect Orb of Transmutation', 'Lesser Stone Rune', 'Lesser Storm Rune',
  "Courtesan Mannan's Rune of Cruelty", 'Uncut Skill Gem (Level 18)', 'Uncut Skill Gem (Level 19)'].map(name => ({ name }));
const match = n => { const i = matchName(n, items); return i && i.name; };

test('reads count and name', () => {
  assert.deepStrictEqual(parseReward('1x Breath of Aldur'), { count: 1, name: 'Breath of Aldur' });
  assert.deepStrictEqual(parseReward('12x Orb of Transmutation |'), { count: 12, name: 'Orb of Transmutation' });
  assert.deepStrictEqual(parseReward('lX Lesser Stone Rune'), { count: 1, name: 'Lesser Stone Rune' });
  assert.strictEqual(parseReward('Runeshape Combinations'), null);
});

test('matches names despite small OCR errors', () => {
  assert.strictEqual(match('Courtesan Mannan’s Rune of Cruelty'), "Courtesan Mannan's Rune of Cruelty");
  assert.strictEqual(match('0rb of Transmutatlon'), null); // a digit in place of a letter is not trusted
  assert.strictEqual(match('Orb of Transmutatlon'), 'Orb of Transmutation');
});

test('never mixes up tiers, levels or look-alike names', () => {
  assert.strictEqual(match('Orb of Transmutation'), 'Orb of Transmutation');
  assert.strictEqual(match('Greater Orb of Transmutation'), 'Greater Orb of Transmutation');
  assert.strictEqual(match('Uncut Skill Gem (Level 19)'), 'Uncut Skill Gem (Level 19)');
  assert.strictEqual(match('Uncut Skill Gem (Level 17)'), null);
  assert.strictEqual(match('Lesser Sto Rune'), null); // Stone or Storm?
  assert.strictEqual(match('Rare Gloves'), null);
});

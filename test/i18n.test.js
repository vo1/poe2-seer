'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const { t, setLanguage, language, LANGUAGES } = require('../src/i18n');

const SRC = path.join(__dirname, '..', 'src');
const files = fs.readdirSync(SRC, { recursive: true }).map(f => f.replace(/\\/g, '/')).filter(f => /\.(js|html)$/.test(f) && !f.startsWith('i18n/'));
const read = f => fs.readFileSync(path.join(SRC, f), 'utf8');

function usedTexts() {
  const out = new Set();
  for (const f of files) {
    const s = read(f);
    for (const m of s.matchAll(/(?<![\w.])t\('((?:[^'\\]|\\.)*)'/g)) out.add(m[1]);
    for (const m of s.matchAll(/data-i18n(?=[>\s])[^>]*>([\s\S]*?)<\/(?:div|span|button|p|a)>/g)) out.add(m[1].trim());
    for (const m of s.matchAll(/title="([^"]+)" data-i18n-title/g)) out.add(m[1]);
  }
  return out;
}

test('every interface text has a translation with the same placeholders', () => {
  const used = usedTexts();
  assert.ok(used.size > 50, `only ${used.size} texts found`);
  const marks = s => (s.match(/\{\w+\}/g) || []).sort().join();
  for (const [code, lang] of Object.entries(LANGUAGES)) {
    if (code === 'en') continue;
    assert.deepStrictEqual([...used].filter(x => !lang.texts[x]), [], `missing in ${code}`);
    for (const [en, tr] of Object.entries(lang.texts)) assert.strictEqual(marks(tr), marks(en), en);
  }
});
test('code outside i18n has no Ukrainian texts', () => {
  const bad = files.flatMap(f => read(f).split('\n').filter(l => /[\u0400-\u04ff]/.test(l) && !l.includes('Item Class|')).map(l => `${f}: ${l.trim()}`));
  assert.deepStrictEqual(bad, []);
});
test('english by default, unknown language falls back to it', () => {
  assert.strictEqual(t('Found: {n}', { n: 3 }), 'Found: 3');
  setLanguage('uk'); assert.strictEqual(t('Found: {n}', { n: 3 }), 'Знайдено: 3');
  assert.strictEqual(t('not translated'), 'not translated');
  setLanguage('xx'); assert.strictEqual(language(), 'en');
});

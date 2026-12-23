'use strict';
// Interface texts are written in English right in the code: t('Found: {n}', { n: 5 }).
// Translations live next to this file, one per language, keyed by the English text; a missing
// one falls back to English. Works in the main process (require) and in pages (<script>).
// New language: add <code>.js like uk.js, list it here and load it in the three html pages.
(function (root) {
  const isNode = typeof module !== 'undefined' && module.exports;
  const LANGUAGES = { en: { name: 'English', texts: {} }, uk: isNode ? require('./uk') : root.I18N_UK };
  let current = 'en';

  const known = code => (Object.hasOwn(LANGUAGES, code || '') ? code : 'en');
  function setLanguage(code) { current = known(code); }

  function t(text, vars = {}) {
    const s = LANGUAGES[current].texts[text] || text;
    return s.replace(/\{(\w+)\}/g, (m, name) => (Object.hasOwn(vars, name) ? String(vars[name]) : m));
  }

  // Static page texts: elements marked data-i18n (content) and data-i18n-title (tooltip).
  // The English original is remembered, so the language can be switched back and forth.
  const originals = typeof WeakMap === 'undefined' ? null : new WeakMap();
  function translatePage(doc) {
    doc.documentElement.lang = current;
    for (const el of doc.querySelectorAll('[data-i18n], [data-i18n-title]')) {
      if (!originals.has(el)) originals.set(el, { html: el.innerHTML.trim(), title: el.title });
      const o = originals.get(el);
      if (el.hasAttribute('data-i18n')) el.innerHTML = t(o.html); // our own texts only, never game data
      if (el.hasAttribute('data-i18n-title')) el.title = t(o.title);
    }
  }

  const api = { t, setLanguage, translatePage, LANGUAGES, language: () => current };
  if (isNode) module.exports = api;
  else root.I18n = api;
})(typeof window !== 'undefined' ? window : globalThis);

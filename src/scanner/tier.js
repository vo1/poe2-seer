'use strict';
// Tier of currency whose three tiers share one icon: the game prints a roman numeral in the
// bottom right corner. No numeral = Orb of Transmutation, II = Greater ..., III = Perfect ...
// Pure functions on RGBA pixels (used by the labels page and by node tests).
(function (root) {
  // Where the numeral is, in fractions of the icon cell (with room for a slightly shifted match)
  const ZONE = { x: 0.56, y: 0.58, width: 0.42, height: 0.4 };

  // rgba: the ZONE of one icon, w×h px; cell: icon size in the same pixels.
  // Returns 1, 2 or 3, or null when it can't be read.
  function readTier(rgba, w, h, cell) {
    if (cell < 30) return null; // strokes would be thinner than a pixel
    // the strokes are white: all three channels are high (gold and blue art has a weak one)
    const white = (x, y) => { const p = (y * w + x) * 4; return Math.min(rgba[p], rgba[p + 1], rgba[p + 2]); };
    let peak = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) peak = Math.max(peak, white(x, y));
    if (peak < 120) return 1;
    const limit = peak * 0.6;

    // columns with an unbroken white run as tall as the numeral → strokes
    const strokes = [];
    let open = null;
    for (let x = 0; x < w; x++) {
      let best = null, start = -1;
      for (let y = 0; y <= h; y++) {
        if (y < h && white(x, y) >= limit) { if (start < 0) start = y; continue; }
        if (start >= 0 && (!best || y - start > best.bottom - best.top)) best = { top: start, bottom: y };
        start = -1;
      }
      const len = best ? (best.bottom - best.top) / cell : 0;
      if (len >= 0.14 && len <= 0.28) {
        if (open) { open.x1 = x; open.top = Math.min(open.top, best.top); open.bottom = Math.max(open.bottom, best.bottom); }
        else strokes.push(open = { x0: x, x1: x, ...best });
      } else open = null;
    }
    const thin = strokes.filter(s => (s.x1 - s.x0 + 1) / cell <= 0.065);

    // the numeral: neighbouring strokes of the same height at an even distance
    const next = (a, b) => {
      const d = (b.x0 + b.x1 - a.x0 - a.x1) / 2 / cell, slack = Math.max(1.5, cell * 0.035);
      return d >= 0.05 && d <= 0.125 && Math.abs(a.top - b.top) <= slack && Math.abs(a.bottom - b.bottom) <= slack;
    };
    let longest = thin.length ? 1 : 0, run = longest;
    for (let i = 1; i < thin.length; i++) { run = next(thin[i - 1], thin[i]) ? run + 1 : 1; longest = Math.max(longest, run); }
    if (longest === 0) return 1;
    return longest === 2 || longest === 3 ? longest : null; // a single stroke or a longer row: not sure
  }

  // Items sharing an icon → { 1: base, 2: Greater, 3: Perfect }, or null if they are not such tiers
  function tiersOf(items) {
    const base = items.find(i => !/^(Greater|Perfect) /.test(i.name));
    if (!base || items.length < 2 || items.length > 3) return null;
    const out = { 1: base };
    for (const i of items) {
      if (i === base) continue;
      if (i.name === `Greater ${base.name}`) out[2] = i;
      else if (i.name === `Perfect ${base.name}`) out[3] = i;
      else return null;
    }
    return out;
  }

  const api = { ZONE, readTier, tiersOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.IconTier = api;
})(typeof window !== 'undefined' ? window : globalThis);

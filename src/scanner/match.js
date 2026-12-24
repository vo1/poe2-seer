'use strict';
// Icon matching. Pure functions on RGBA pixel arrays so they run both in the
// overlay renderer (canvas) and in node tests.
//
// Every reference icon and every candidate window is shrunk to N×N pixels and compared
// with normalized cross-correlation (robust to game brightness/gamma), only over the
// icon's own opaque pixels and skipping the top-left corner where the stack size is drawn.
// A 5×5 "tiny" version of the same comparison is used as a fast pre-filter.

(function (root) {
  const N = 20;
  const B = 10;           // coarse descriptor: B×B blocks (2×2 px each)
  const BS = N / B;

  const inZone = (x, y) => x < N * 0.5 && y < N * 0.38;
  const inTierZone = (x, y) => x >= N * 0.6 && y >= N * 0.65; // roman numeral, see tier.js

  function centered(values, n) {
    const mean = [0, 0, 0];
    for (let k = 0; k < n; k++) for (let c = 0; c < 3; c++) mean[c] += values[k * 3 + c] / n;
    let norm = 0;
    for (let k = 0; k < n; k++) for (let c = 0; c < 3; c++) { values[k * 3 + c] -= mean[c]; norm += values[k * 3 + c] ** 2; }
    return Math.sqrt(norm);
  }

  // rgba: N*N*4 (icon stretched to fill the N×N square; for multi-cell items the window
  // is stretched the same way). numberZone: skip the stack-size corner (stackables only).
  // tierZone: also skip the corner with the roman numeral (Greater / Perfect currency).
  function refFeature(rgba, numberZone = true, tierZone = false) {
    const inNumberZone = (x, y) => (numberZone && inZone(x, y)) || (tierZone && inTierZone(x, y));
    const idx = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x;
      if (rgba[i * 4 + 3] > 160 && !inNumberZone(x, y)) idx.push(i);
    }
    const n = idx.length;
    const v = new Float32Array(n * 3);
    idx.forEach((p, k) => { for (let c = 0; c < 3; c++) v[k * 3 + c] = rgba[p * 4 + c]; });
    const norm = centered(v, n);

    // tiny descriptor over blocks that are mostly opaque and outside the number zone
    const bidx = [], bv = [];
    for (let by = 0; by < B; by++) for (let bx = 0; bx < B; bx++) {
      let a = 0; const sum = [0, 0, 0];
      for (let y = by * BS; y < (by + 1) * BS; y++) for (let x = bx * BS; x < (bx + 1) * BS; x++) {
        const p = (y * N + x) * 4;
        if (rgba[p + 3] > 160 && !inNumberZone(x, y)) { a++; for (let c = 0; c < 3; c++) sum[c] += rgba[p + c]; }
      }
      if (a >= BS * BS * 0.6) { bidx.push(by * B + bx); bv.push(sum[0] / a, sum[1] / a, sum[2] / a); }
    }
    const tv = Float32Array.from(bv);
    const tnorm = centered(tv, bidx.length);

    // pixels around the icon (transparent in the reference): used to check the slot background
    const out = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x;
      if (rgba[i * 4 + 3] < 40 && !inNumberZone(x, y)) out.push(i);
    }
    return {
      idx: Int32Array.from(idx), v, norm, out: Int32Array.from(out),
      std: n ? norm / Math.sqrt(n * 3) : 0,
      tiny: { idx: Int32Array.from(bidx), v: tv, norm: tnorm },
      // thin multi-cell art (staves, wands) covers less of the stretched square
      usable: n >= N * N * (numberZone ? 0.12 : 0.035) && norm > 0 && bidx.length >= (numberZone ? 10 : 4),
    };
  }

  // 5×5 block means of a candidate window (all blocks), for tinyScore.
  function tinyBlocks(cell) {
    const out = new Float32Array(B * B * 3);
    for (let by = 0; by < B; by++) for (let bx = 0; bx < B; bx++) {
      const sum = [0, 0, 0];
      for (let y = by * BS; y < (by + 1) * BS; y++) for (let x = bx * BS; x < (bx + 1) * BS; x++) {
        const p = (y * N + x) * 4;
        sum[0] += cell[p]; sum[1] += cell[p + 1]; sum[2] += cell[p + 2];
      }
      const o = (by * B + bx) * 3;
      out[o] = sum[0] / (BS * BS); out[o + 1] = sum[1] / (BS * BS); out[o + 2] = sum[2] / (BS * BS);
    }
    return out;
  }

  function ncc(get, ref, count) {
    const mean = [0, 0, 0];
    for (let k = 0; k < count; k++) for (let c = 0; c < 3; c++) mean[c] += get(k, c);
    mean[0] /= count; mean[1] /= count; mean[2] /= count;
    let dot = 0, cn = 0;
    for (let k = 0; k < count; k++) for (let c = 0; c < 3; c++) {
      const d = get(k, c) - mean[c];
      dot += d * ref.v[k * 3 + c];
      cn += d * d;
    }
    return { s: cn === 0 ? -1 : dot / (Math.sqrt(cn) * ref.norm), std: Math.sqrt(cn / (count * 3)) };
  }

  // Hot path (called for every lattice position × ref): plain loops, no closures.
  function tinyScore(blocks, ref) {
    const t = ref.tiny, idx = t.idx, v = t.v, n = idx.length;
    let m0 = 0, m1 = 0, m2 = 0;
    for (let k = 0; k < n; k++) { const o = idx[k] * 3; m0 += blocks[o]; m1 += blocks[o + 1]; m2 += blocks[o + 2]; }
    m0 /= n; m1 /= n; m2 /= n;
    let dot = 0, cn = 0;
    for (let k = 0; k < n; k++) {
      const o = idx[k] * 3, q = k * 3;
      const d0 = blocks[o] - m0, d1 = blocks[o + 1] - m1, d2 = blocks[o + 2] - m2;
      dot += d0 * v[q] + d1 * v[q + 1] + d2 * v[q + 2];
      cn += d0 * d0 + d1 * d1 + d2 * d2;
    }
    return cn === 0 ? -1 : dot / (Math.sqrt(cn) * t.norm);
  }

  // Full comparison. contrast = window contrast / icon contrast: dim "ghost" placeholders
  // in empty special-tab slots correlate well but have low contrast.
  // bgLum: mean brightness around the icon. Items sit in dark slots; icons drawn on
  // bright UI (tab buttons, panels) are not stash items.
  function score(cell, ref) {
    const r = ncc((k, c) => cell[ref.idx[k] * 4 + c], ref, ref.idx.length);
    let bg = 0;
    for (let k = 0; k < ref.out.length; k++) { const p = ref.out[k] * 4; bg += 0.3 * cell[p] + 0.59 * cell[p + 1] + 0.11 * cell[p + 2]; }
    return { s: r.s, contrast: ref.std ? r.std / ref.std : 0, bgLum: ref.out.length ? bg / ref.out.length : 0 };
  }

  // Same pixels without colour. Shops draw goods you can't afford yet in dark grey.
  function toGray(rgba) {
    const out = new Uint8ClampedArray(rgba);
    for (let p = 0; p < out.length; p += 4) out[p] = out[p + 1] = out[p + 2] = 0.3 * rgba[p] + 0.59 * rgba[p + 1] + 0.11 * rgba[p + 2];
    return out;
  }

  // Is the art in this window colourless? Slot background is navy and dark, so only brighter pixels count.
  function isGrayed(cell) {
    let n = 0, chroma = 0, lum = 0;
    for (let p = 0; p < N * N * 4; p += 4) {
      const l = 0.3 * cell[p] + 0.59 * cell[p + 1] + 0.11 * cell[p + 2];
      if (l < 22) continue;
      n++; lum += l;
      chroma += Math.max(cell[p], cell[p + 1], cell[p + 2]) - Math.min(cell[p], cell[p + 1], cell[p + 2]);
    }
    return n >= N * N * 0.05 && chroma < 0.4 * lum;
  }

  // Flat, dark window (empty stash background): skip early.
  function isFlat(cell) {
    let s = 0, s2 = 0, n = 0;
    for (let y = Math.floor(N * 0.3); y < Math.ceil(N * 0.85); y++) {
      for (let x = Math.floor(N * 0.15); x < Math.ceil(N * 0.85); x++) {
        const p = (y * N + x) * 4;
        const l = 0.3 * cell[p] + 0.59 * cell[p + 1] + 0.11 * cell[p + 2];
        s += l; s2 += l * l; n++;
      }
    }
    const mean = s / n;
    return Math.sqrt(Math.max(0, s2 / n - mean * mean)) < 10 && mean < 70;
  }

  const api = { N, B, refFeature, tinyBlocks, tinyScore, score, toGray, isGrayed, isFlat };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.IconMatch = api;
})(typeof window !== 'undefined' ? window : globalThis);

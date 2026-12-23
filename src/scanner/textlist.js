'use strict';
// Reward lists written as text ("1x Lesser Stone Rune") on a parchment panel, e.g. the
// "Runeshape Combinations" window. There are no item icons there, so the names are read
// with OCR and matched against the names we have prices for.
// Pure functions only (no Electron, no OCR engine), so they can be unit-tested.

// Parchment = bright, nearly grey, slightly warm. Returns the bounding box of the biggest
// solid parchment area on a downscaled BGRA screenshot, or null.
function findParchment(px, w, h) {
  const mask = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < mask.length; i++, p += 4) {
    const b = px[p], g = px[p + 1], r = px[p + 2];
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    if (max >= 95 && max - min <= 0.36 * max && r >= b) mask[i] = 1;
  }
  const stack = [];
  let best = null;
  for (let s = 0; s < mask.length; s++) {
    if (mask[s] !== 1) continue;
    let n = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
    mask[s] = 2; stack.push(s);
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i / w) | 0;
      n++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      // 2 px reach: thin dark row separators must not split the panel
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (mask[j] === 1) { mask[j] = 2; stack.push(j); }
      }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    if (bw < 0.25 * h || bh < 0.08 * h || bw > 1.2 * h) continue;
    if (n < 0.5 * bw * bh) continue;
    if (!best || n > best.n) best = { n, x: x0, y: y0, width: bw, height: bh };
  }
  return best && { x: best.x, y: best.y, width: best.width, height: best.height };
}

// Dark text on parchment -> black on white, plus the text lines. px: BGRA of the panel (w x h),
// em: expected line height in px. Returns { gray, lines: [{x,y,width,height}] }.
function cleanText(px, w, h, em) {
  const lum = new Float32Array(w * h);
  for (let i = 0, p = 0; i < lum.length; i++, p += 4) lum[i] = 0.114 * px[p] + 0.587 * px[p + 1] + 0.299 * px[p + 2];
  // local background = mean over a window a bit larger than a letter (integral image)
  const W = w + 1, sum = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) for (let x = 0, run = 0; x < w; x++) { run += lum[y * w + x]; sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + run; }
  const R = Math.round(em * 0.6), gray = new Uint8Array(w * h), ink = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.max(0, x - R), x1 = Math.min(w, x + R + 1), y0 = Math.max(0, y - R), y1 = Math.min(h, y + R + 1);
    const mean = (sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0]) / ((x1 - x0) * (y1 - y0));
    const q = lum[y * w + x] / Math.max(1, mean);       // 1 = parchment, ~0.3 = letter
    gray[y * w + x] = Math.max(0, Math.min(255, (q - 0.35) / 0.45 * 255));
    if (q < 0.6) ink[y * w + x] = 1;
  }
  // Join letters sideways into lines, then keep blobs shaped like a line of text.
  // Row separators and the frame are too thin or too tall, rune icons are too tall.
  const gap = Math.round(em * 0.55), joined = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let last = -1e9;
    for (let x = 0; x < w; x++) if (ink[y * w + x]) { if (x - last <= gap) joined.fill(1, y * w + last, y * w + x + 1); else joined[y * w + x] = 1; last = x; }
  }
  const lines = [], stack = [];
  for (let s = 0; s < joined.length; s++) {
    if (joined[s] !== 1) continue;
    let x0 = w, x1 = 0, y0 = h, y1 = 0;
    joined[s] = 2; stack.push(s);
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i / w) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && joined[i - 1] === 1) { joined[i - 1] = 2; stack.push(i - 1); }
      if (x < w - 1 && joined[i + 1] === 1) { joined[i + 1] = 2; stack.push(i + 1); }
      if (y > 0 && joined[i - w] === 1) { joined[i - w] = 2; stack.push(i - w); }
      if (y < h - 1 && joined[i + w] === 1) { joined[i + w] = 2; stack.push(i + w); }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    if (bh < 0.35 * em || bh > 1.5 * em || bw < 0.8 * em) continue;
    lines.push({ x: x0, y: y0, width: bw, height: bh });
  }
  // A wide word gap can split a line: glue neighbours on the same height back together.
  lines.sort((a, b) => a.x - b.x);
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const a = lines[i], b = lines[j];
      const overlap = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
      if (overlap < 0.5 * Math.min(a.height, b.height) || b.x - (a.x + a.width) > em) continue;
      const y = Math.min(a.y, b.y), bottom = Math.max(a.y + a.height, b.y + b.height);
      if (bottom - y > 1.5 * em) continue;
      lines[i] = { x: a.x, y, width: Math.max(a.x + a.width, b.x + b.width) - a.x, height: bottom - y };
      lines.splice(j, 1);
      j = i;
    }
  }
  return { gray, lines: lines.filter(l => l.width >= 2.5 * em).sort((a, b) => a.y - b.y) };
}

// "1x Breath of Aldur" -> { count, name }. The OCR may read the leading 1 as l, I, | or i.
function parseReward(line) {
  const m = /(?:^|\s)([0-9lI|i]{1,4})\s?[x×X]\s+(\S.*)$/.exec(String(line).trim());
  if (!m) return null;
  const count = parseInt(m[1].replace(/[lI|i]/g, '1'), 10);
  const name = m[2].replace(/[’‘`]/g, "'").replace(/[^\p{L}\d)]+$/u, '').trim();
  return count > 0 && name.length >= 3 ? { count, name } : null;
}

const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const digits = s => s.replace(/\D+/g, ' ').trim();

function distance(a, b, limit) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < low) low = cur[j];
    }
    if (low > limit) return limit + 1;
    prev = cur;
  }
  return prev[b.length];
}

// Closest known name. A few wrong letters are fine, but two equally close names or a
// different number ("Level 19" / "Level 18") give null: no price is better than a wrong one.
function matchName(name, items) {
  const n = norm(name);
  const limit = Math.floor(n.length * 0.15);
  let best = null, bestD = limit + 1, tie = false;
  for (const item of items) {
    const m = norm(item.name);
    if (m === n) return item;
    if (digits(item.name) !== digits(name)) continue;
    const d = distance(n, m, limit);
    if (d > limit) continue;
    if (d < bestD) { best = item; bestD = d; tie = false; }
    else if (d === bestD && norm(best.name) !== m) tie = true;
  }
  return tie ? null : best;
}

module.exports = { findParchment, cleanText, parseReward, matchName };

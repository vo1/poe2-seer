'use strict';
// Finds the stash panel's item area on a screenshot, independent of resolution and UI
// mode (keyboard or gamepad layout). The area behind the slots is a smooth, low-saturation
// grey (lum ~28–37) and is framed by near-black wood, so it forms one large connected
// region of "panel-coloured" pixels whose bounding box is the area to search. Items and
// slots are holes in it; tab buttons, the game world and other panels are not part of it.
//
// Works on a small BGRA/RGBA bitmap (a downscaled screenshot); pure JS, runs in node.

// Item icon size ≈ panel width / CELLS_PER_PANEL (measured: keyboard 640/55, gamepad 1070/90).
const CELLS_PER_PANEL = 11.8;

// px: Uint8Array/Buffer, 4 bytes per pixel; order 'bgra' (Electron toBitmap on Windows/mac) or 'rgba'.
function findPanel(px, w, h, order = 'bgra') {
  const R = order === 'bgra' ? 2 : 0, B = order === 'bgra' ? 0 : 2;
  const lum = new Float32Array(w * h), ok = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = px[i * 4 + R], g = px[i * 4 + 1], b = px[i * 4 + B];
    lum[i] = 0.3 * r + 0.59 * g + 0.11 * b;
    ok[i] = lum[i] >= 20 && lum[i] <= 48 && Math.max(r, g, b) - Math.min(r, g, b) <= 12 && r + 4 >= b ? 1 : 0;
  }
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
    const i = y * w + x;
    mask[i] = ok[i] && Math.abs(lum[i] - lum[i + 1]) <= 4 && Math.abs(lum[i] - lum[i + w]) <= 4 ? 1 : 0;
  }
  // connected components (4-neighbourhood)
  const seen = new Uint8Array(w * h), stack = new Int32Array(w * h);
  let best = null;
  for (let s = 0; s < w * h; s++) {
    if (!mask[s] || seen[s]) continue;
    let top = 0, n = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
    stack[top++] = s; seen[s] = 1;
    while (top) {
      const i = stack[--top], x = i % w, y = (i / w) | 0;
      n++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && mask[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; stack[top++] = i - 1; }
      if (x < w - 1 && mask[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; stack[top++] = i + 1; }
      if (y > 0 && mask[i - w] && !seen[i - w]) { seen[i - w] = 1; stack[top++] = i - w; }
      if (y < h - 1 && mask[i + w] && !seen[i + w]) { seen[i + w] = 1; stack[top++] = i + w; }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1, area = bw * bh;
    if (bw < h * 0.25 || bh < h * 0.25) continue;            // too small for a stash panel
    if (bw / bh < 0.6 || bw / bh > 1.6) continue;              // roughly square
    if (n / area < 0.12) continue;                             // a sparse scatter, not a panel
    if (!best || area > best.area) best = { x: x0, y: y0, width: bw, height: bh, area, fill: n / area };
  }
  if (!best) return null;
  const { area, ...rect } = best;
  return { ...rect, cell: rect.width / CELLS_PER_PANEL };
}

module.exports = { findPanel, CELLS_PER_PANEL };

// ---- any item container (stash, inventory, shops, …) ----
// Every item lying in a container sits on a dark navy slot background (dark red when the
// character cannot use it):
// occupied slots show up as navy/red rectangles of w×h cells. The most common square
// size gives the cell size (scale-independent); slots that are cell multiples are grouped
// into regions (one per container), and only those regions are searched for icons.
// knownCell: cell size in px if it is known, 0 = estimate it from the slots
function findItemRegions(px, w, h, order = 'bgra', knownCell = 0) {
  const R = order === 'bgra' ? 2 : 0, B = order === 'bgra' ? 0 : 2;
  const m = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = px[i * 4 + R], g = px[i * 4 + 1], b = px[i * 4 + B];
    // navy: any item; dark red: an item the character cannot use (unmet requirements)
    const l = 0.3 * r + 0.59 * g + 0.11 * b;
    m[i] = (l < 30 && b >= r + 8 && b >= g + 4) || (l < 40 && r >= b + 25 && r >= g + 25 && r < 150) ? 1 : 0;
  }
  const seen = new Uint8Array(w * h), stack = new Int32Array(w * h), blobs = [];
  for (let s = 0; s < w * h; s++) {
    if (!m[s] || seen[s]) continue;
    let top = 0, n = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
    stack[top++] = s; seen[s] = 1;
    while (top) {
      const i = stack[--top], x = i % w, y = (i / w) | 0;
      n++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && m[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; stack[top++] = i - 1; }
      if (x < w - 1 && m[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; stack[top++] = i + 1; }
      if (y > 0 && m[i - w] && !seen[i - w]) { seen[i - w] = 1; stack[top++] = i - w; }
      if (y < h - 1 && m[i + w] && !seen[i + w]) { seen[i + w] = 1; stack[top++] = i + w; }
    }
    if (n >= 12) blobs.push({ x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1, n });
  }
  // Shops pack gear side by side, so the slots touch and big art cuts the colour into odd
  // pieces. Glue touching pieces together: their common outline is again whole cells.
  const clusters = blobs.filter(b => b.width >= h * 0.02 && b.height >= h * 0.02).map(b => ({ ...b, parts: 1 }));
  for (let i = 0; i < clusters.length; i++) for (let j = i + 1; j < clusters.length; j++) {
    const a = clusters[i], b = clusters[j], g = 2;
    if (a.x - g > b.x + b.width || b.x - g > a.x + a.width || a.y - g > b.y + b.height || b.y - g > a.y + a.height) continue;
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
    clusters[i] = { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y, n: a.n + b.n, parts: a.parts + b.parts };
    clusters.splice(j, 1);
    j = i; // the outline grew: look at the others again
  }
  // On a real grid each cell is either clearly coloured (slot) or empty; random dark-blue
  // scenery has many half-coloured cells and does not fill whole cells.
  const onGrid = (b, c) => {
    const kw = Math.round(b.width / c), kh = Math.round(b.height / c);
    if (kw < 1 || kh < 1 || kw * kh < 4 || kw > 12 || kh > 12) return false;
    if (Math.abs(b.width - kw * c) > Math.max(1.5, c * 0.12) || Math.abs(b.height - kh * c) > Math.max(1.5, c * 0.12)) return false;
    const px = b.width / kw, py = b.height / kh;
    let used = 0, vague = 0;
    for (let j = 0; j < kh; j++) for (let i = 0; i < kw; i++) {
      let n = 0, t = 0;
      for (let y = Math.round(b.y + j * py) + 1; y < Math.round(b.y + (j + 1) * py) - 1; y++) for (let x = Math.round(b.x + i * px) + 1; x < Math.round(b.x + (i + 1) * px) - 1; x++) { t++; n += m[y * w + x]; }
      if (n > 0.12 * t) used++; else if (n > 0.03 * t) vague++;
    }
    return used >= 0.4 * kw * kh && vague <= 0.15 * kw * kh;
  };

  // Cell size. PoE2's UI scales with screen height, so a cell is always ~4–6% of it
  // (measured 4.9–5.3% in both UI modes). Pick the size in that range that explains the most
  // slot blobs as w×h cells (works with multi-cell items and merged neighbours, not only 1×1).
  const filled = blobs.filter(b => b.n > 0.45 * b.width * b.height && b.width >= h * 0.03 && b.height >= h * 0.03);
  // (a big blob fits many small cell sizes by chance; one that is 1–2 cells is strong evidence)
  const fitsC = (v, c) => { const k = Math.round(v / c); return k >= 1 && k <= 12 && Math.abs(v - k * c) <= Math.max(1.5, c * 0.1); };
  let cell = h * 0.05, bestScore = 0;
  for (let c = h * 0.04; c <= h * 0.062; c += 0.25) {
    let sc = 0;
    for (const b of filled) if (fitsC(b.width, c) && fitsC(b.height, c)) sc++;
    for (const b of clusters) if (b.parts > 1 && onGrid(b, c)) sc++;
    // ties: the size closest to the typical 5% of screen height
    if (sc > bestScore || (sc === bestScore && Math.abs(c - h * 0.05) < Math.abs(cell - h * 0.05))) { bestScore = sc; cell = c; }
  }
  if (knownCell) cell = knownCell;
  else if (bestScore < 1) return null;
  if (!knownCell) { // refine: average cell implied by the fitting blobs
    let sum = 0, n = 0;
    for (const b of filled) if (fitsC(b.width, cell) && fitsC(b.height, cell)) { sum += b.width / Math.round(b.width / cell) + b.height / Math.round(b.height / cell); n += 2; }
    for (const b of clusters) if (b.parts > 1 && onGrid(b, cell)) { sum += b.width / Math.round(b.width / cell) + b.height / Math.round(b.height / cell); n += 2; }
    if (n) cell = sum / n;
  }
  // item slots: w×h cells (allowing the slot border/gaps), mostly filled
  // (neighbouring slots can merge into one blob, e.g. a column of items: up to 12 cells)
  const fits = v => { const k = Math.round(v / cell); return k >= 1 && k <= 12 && Math.abs(v - k * cell) <= cell * Math.min(0.45, 0.12 + 0.06 * k); };
  const slots = blobs.filter(b => fits(b.width) && fits(b.height) && b.n > 0.35 * b.width * b.height);
  for (const b of clusters) {
    if (!onGrid(b, cell) || slots.some(o => o.x <= b.x && o.y <= b.y && o.x + o.width >= b.x + b.width && o.y + o.height >= b.y + b.height)) continue;
    // the glued outline replaces the pieces inside it
    for (let i = slots.length - 1; i >= 0; i--) { const o = slots[i]; if (o.x >= b.x && o.y >= b.y && o.x + o.width <= b.x + b.width && o.y + o.height <= b.y + b.height) slots.splice(i, 1); }
    slots.push(b);
  }
  // group slots of one container: closer than ~1.5 cells (empty slots between items)
  const groups = slots.map(b => ({ x0: b.x, y0: b.y, x1: b.x + b.width, y1: b.y + b.height, count: 1 }));
  for (let merged = true; merged;) {
    merged = false;
    for (let i = 0; i < groups.length && !merged; i++) for (let j = i + 1; j < groups.length; j++) {
      const a = groups[i], b = groups[j], gap = cell * 2.2;
      if (a.x0 - gap < b.x1 && b.x0 - gap < a.x1 && a.y0 - gap < b.y1 && b.y0 - gap < a.y1) {
        Object.assign(a, { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1), count: a.count + b.count });
        groups.splice(j, 1); merged = true; break;
      }
    }
  }
  const pad = cell * 0.9;   // generous: slots on the region's edge may not have been seen as blobs
  // the stash panel (grey area) is a container too, even where its slots are empty or hidden
  const panel = findPanel(px, w, h, order);
  if (panel) {
    const g = { x0: panel.x, y0: panel.y, x1: panel.x + panel.width, y1: panel.y + panel.height, count: 0 };
    for (let i = groups.length - 1; i >= 0; i--) {
      const a = groups[i];
      if (a.x0 < g.x1 + cell && g.x0 - cell < a.x1 && a.y0 < g.y1 + cell && g.y0 - cell < a.y1) {
        Object.assign(g, { x0: Math.min(a.x0, g.x0), y0: Math.min(a.y0, g.y0), x1: Math.max(a.x1, g.x1), y1: Math.max(a.y1, g.y1), count: g.count + a.count });
        groups.splice(i, 1);
      }
    }
    groups.push(g);
  }
  const regions = groups.map(g => {
    const x = Math.max(0, g.x0 - pad), y = Math.max(0, g.y0 - pad);
    return { x, y, width: Math.min(w, g.x1 + pad) - x, height: Math.min(h, g.y1 + pad) - y, items: g.count };
  }).sort((a, b) => b.items - a.items || b.width * b.height - a.width * a.height);
  // slot blobs with their size in cells (neighbouring items of one colour can merge into one blob)
  const slotRects = slots.map(b => ({ x: b.x, y: b.y, width: b.width, height: b.height, kw: Math.max(1, Math.round(b.width / cell)), kh: Math.max(1, Math.round(b.height / cell)) }));
  return { cell, regions, slots: slots.length, slotRects, panel };
}

module.exports.findItemRegions = findItemRegions;

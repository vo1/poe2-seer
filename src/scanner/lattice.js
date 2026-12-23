'use strict';
// Checks a slot grid whose place on the screen is known in advance (shops), directly on the
// full-size screenshot: are its thin lines there, and which cells hold an item?
// Unlike the general search (panel.js) nothing here depends on how slot colours merge.

// px: BGRA, W x H; g: { x, y, cols, rows, cell } in px.
// Share (0–1) of cell borders where a line brighter than both neighbouring cells is visible.
function lineScore(px, W, H, g) {
  const lum = (x, y) => { const p = (y * W + x) * 4; return 0.114 * px[p] + 0.587 * px[p + 1] + 0.299 * px[p + 2]; };
  const wide = Math.max(1, Math.round(g.cell * 0.05)), side = Math.max(3, Math.round(g.cell * 0.14));
  let hit = 0, all = 0;
  // one border: average along it, then compare the brightest offset near the line with both sides
  const border = (x, y, dx, dy) => { // (dx, dy): direction along the border
    const mean = off => {
      let s = 0, n = 0;
      for (let t = g.cell * 0.2; t <= g.cell * 0.8; t += Math.max(1, g.cell / 40)) {
        const xx = Math.round(x + dx * t + dy * off), yy = Math.round(y + dy * t + dx * off);
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) return null;
        s += lum(xx, yy); n++;
      }
      return s / n;
    };
    let top = 0;
    for (let o = -wide; o <= wide; o++) { const v = mean(o); if (v === null) return; if (v > top) top = v; }
    const a = mean(-side), b = mean(side);
    if (a === null || b === null) return;
    all++;
    if (top > a + 3 && top > b + 3 && top < 70) hit++;
  };
  for (let r = 0; r < g.rows; r++) for (let c = 1; c < g.cols; c++) border(g.x + c * g.cell, g.y + r * g.cell, 0, 1);
  for (let r = 1; r < g.rows; r++) for (let c = 0; c < g.cols; c++) border(g.x + c * g.cell, g.y + r * g.cell, 1, 0);
  return all ? hit / all : 0;
}

// Occupied cells: [{ c, r }]. Slots with an item have a navy or dark red background.
function occupiedCells(px, W, H, g) {
  const out = [], step = Math.max(1, Math.round(g.cell / 28)), m = g.cell * 0.06;
  for (let r = 0; r < g.rows; r++) for (let c = 0; c < g.cols; c++) {
    let n = 0, all = 0;
    for (let y = Math.round(g.y + r * g.cell + m); y < g.y + (r + 1) * g.cell - m && y < H; y += step) {
      for (let x = Math.round(g.x + c * g.cell + m); x < g.x + (c + 1) * g.cell - m && x < W; x += step) {
        const p = (y * W + x) * 4, B = px[p], G = px[p + 1], R = px[p + 2], l = 0.3 * R + 0.59 * G + 0.11 * B;
        all++;
        if ((l < 30 && B >= R + 8 && B >= G + 4) || (l < 40 && R >= B + 25 && R >= G + 25 && R < 150)) n++;
      }
    }
    if (n > 0.08 * all) out.push({ c, r });
  }
  return out;
}

module.exports = { lineScore, occupiedCells };

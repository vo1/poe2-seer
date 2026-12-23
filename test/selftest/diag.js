'use strict';
// Diagnostic sheet: for hand-picked item spots in the real screenshot, show the crop
// next to the 3 best-matching reference icons (exhaustive search, several sizes).
const { N, refFeature, score } = window.IconMatch;
const { buildRefs, loadImage } = window.StashScan;
const spots = [[40,160],[102,160],[320,160],[387,160],[475,160],[538,160],[40,230],[250,230],[390,230],[600,230],
  [460,320],[530,320],[600,320],[40,390],[530,390],[600,390],[600,485],[355,575],[425,575],[130,652],[192,652],[255,652],[320,652],[383,652],[447,652],[510,652]];

const cv = document.createElement('canvas'); cv.width = cv.height = N;
const cx = cv.getContext('2d', { willReadFrequently: true }); cx.imageSmoothingQuality = 'high';
const sample = (src, x, y, w, h) => { cx.clearRect(0, 0, N, N); cx.drawImage(src, x, y, w, h, 0, 0, N, N); return cx.getImageData(0, 0, N, N).data; };

window.selftest.onRun(async ({ items, icons }) => {
  const refs = await buildRefs(items, icons);
  const img = await loadImage('stash-sample.webp');
  const S = 64, out = document.createElement('canvas');
  out.width = S * 4 + 380; out.height = spots.length * S;
  const g = out.getContext('2d'); g.fillStyle = '#111'; g.fillRect(0, 0, out.width, out.height);
  g.font = '11px sans-serif';
  const lines = [];
  for (let k = 0; k < spots.length; k++) {
    const [sx, sy] = spots[k];
    const best = new Map();
    for (const size of [44, 50, 56, 62]) for (let dy = -6; dy <= 6; dy += 2) for (let dx = -6; dx <= 6; dx += 2) {
      const w = sample(img, sx + dx + (58 - size) / 2, sy + dy + (58 - size) / 2, size, size);
      refs.forEach((r, i) => { const s = score(w, r.feature); const b = best.get(i); if (!b || s.s > b.s) best.set(i, { ...s, size, dx, dy }); });
    }
    const top = [...best.entries()].sort((a, b) => b[1].s - a[1].s).slice(0, 3);
    g.drawImage(img, sx - 3, sy - 3, 64, 64, 0, k * S, S, S);
    const names = [];
    for (let t = 0; t < 3; t++) {
      const [i, b] = top[t];
      g.drawImage(await loadImage(icons[refs[i].group]), S * (t + 1), k * S, S, S);
      names.push(`${refs[i].item.name} ${b.s.toFixed(2)} c${b.contrast.toFixed(2)} sz${b.size}`);
    }
    g.fillStyle = '#ddd'; names.forEach((n, t) => g.fillText(n, S * 4 + 6, k * S + 16 + t * 16));
    lines.push(`[${sx},${sy}] ` + names.join(' | '));
  }
  window.selftest.result({ ok: true, text: lines.join('\n'), png: out.toDataURL() });
});

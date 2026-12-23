'use strict';
window.DETECT_OPTS = {};
// Runs the detector on a real stash screenshot (stash-sample.webp, 2000×1124) and
// writes an annotated image so the result can be checked by eye.
const { buildRefs, detectItems, loadImage } = window.StashScan;

window.selftest.onRun(async ({ items, icons }) => {
  const refs = await buildRefs(items, icons);
  const img = await loadImage('stash-sample.webp');
  const H = img.naturalHeight;
  const cell = H * 0.049;
  const areas = {
    stash: { x: H * 0.025, y: H * 0.13, width: H * 0.57, height: H * 0.57 },
    inventory: { x: img.naturalWidth - H * 0.6, y: H * 0.545, width: H * 0.59, height: H * 0.25 },
  };
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = H;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  const lines = [];
  const truth = await (await fetch('real-truth.json')).json();
  for (const [name, area] of Object.entries(areas)) {
    const t = performance.now();
    const found = detectItems(img, area, cell, refs, window.DETECT_OPTS || {});
    if (name === 'stash') {
      const groupOf = n => (refs.find(r => r.item.name === n) || {}).group;
      let hit = 0; const miss = [];
      for (const [tx, ty, tn] of truth) {
        const d = found.filter(d => Math.abs(d.x - tx) < 30 && Math.abs(d.y - ty) < 30).sort((a, b) => Math.hypot(a.x - tx, a.y - ty) - Math.hypot(b.x - tx, b.y - ty))[0];
        if (d && d.ref.group === groupOf(tn)) hit++; else miss.push(`${tn}${d ? ' -> ' + d.ref.item.name : ''}`);
      }
      lines.push(`stash recall on ${truth.length} known items: ${hit}/${truth.length}; missed: ${miss.join(', ')}`);
    }
    lines.push(`${name}: ${found.length} items in ${Math.round(performance.now() - t)}ms`);
    g.strokeStyle = '#0ff'; g.lineWidth = 1; g.strokeRect(area.x, area.y, area.width, area.height);
    for (const d of found.sort((a, b) => a.y - b.y || a.x - b.x)) {
      lines.push(`  (${Math.round(d.x)},${Math.round(d.y)}) ${d.ref.item.name} [${d.ref.item.category}] ${d.score.toFixed(2)}${d.ambiguous ? ' ?' : ''}`);
      g.strokeStyle = d.ambiguous ? '#ff0' : '#0f0'; g.lineWidth = 2;
      g.strokeRect(d.x, d.y, d.size, d.size);
      g.font = 'bold 10px sans-serif'; g.fillStyle = '#000'; g.fillRect(d.x, d.y + d.size - 12, d.size, 12);
      g.fillStyle = '#fff'; g.fillText(d.ref.item.name.slice(0, 12), d.x + 1, d.y + d.size - 2);
    }
  }
  // Same screenshot upscaled to 4K: exercises the normalized-scale path.
  const K = 3840 / img.naturalWidth;
  const big = document.createElement('canvas'); big.width = 3840; big.height = Math.round(H * K);
  big.getContext('2d').drawImage(img, 0, 0, big.width, big.height);
  const a = areas.stash, t4 = performance.now();
  const f4 = detectItems(big, { x: a.x * K, y: a.y * K, width: a.width * K, height: a.height * K }, cell * K, refs);
  const groupOf = n => (refs.find(r => r.item.name === n) || {}).group;
  let hit4 = 0;
  for (const [tx, ty, tn] of truth) {
    const d = f4.filter(d => Math.abs(d.x / K - tx) < 30 && Math.abs(d.y / K - ty) < 30).sort((p, q) => Math.hypot(p.x / K - tx, p.y / K - ty) - Math.hypot(q.x / K - tx, q.y / K - ty))[0];
    if (d && d.ref.group === groupOf(tn)) hit4++;
  }
  lines.push(`stash@4K: ${f4.length} items, recall ${hit4}/${truth.length}, ${Math.round(performance.now() - t4)}ms`);
  window.selftest.result({ ok: true, text: lines.join('\n'), png: c.toDataURL() });
});

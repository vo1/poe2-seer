'use strict';
const { buildRefs, detectItems, loadImage } = window.StashScan;

let seed = 12345;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;

async function makeStash(groups, imgs, cell, n, fill) {
  const c = document.createElement('canvas');
  c.width = c.height = cell * n;
  const g = c.getContext('2d');
  const img = g.createImageData(c.width, c.height);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 18 + rnd() * 10;
    img.data[i] = v + 3; img.data[i + 1] = v; img.data[i + 2] = v - 3; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  g.strokeStyle = '#2c251d';
  for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * cell + 0.5, 0); g.lineTo(i * cell + 0.5, c.height); g.stroke(); g.beginPath(); g.moveTo(0, i * cell + 0.5); g.lineTo(c.width, i * cell + 0.5); g.stroke(); }
  const truth = new Map();
  // background icons drawn at half brightness = ghost placeholders (must NOT be detected)
  for (let r = 0; r < n; r++) for (let col = 0; col < n; col++) {
    if (rnd() > fill) { if (rnd() < 0.3) { g.globalAlpha = 0.18; g.drawImage(imgs.get(groups[Math.floor(rnd() * groups.length)]), col * cell + 2, r * cell + 2, cell - 4, cell - 4); g.globalAlpha = 1; } continue; }
    const grp = groups[Math.floor(rnd() * groups.length)];
    truth.set(`${r},${col}`, grp);
    const x = col * cell, y = r * cell;
    if (rnd() < 0.5) { g.fillStyle = 'rgba(40, 50, 90, 0.35)'; g.fillRect(x + 1, y + 1, cell - 1, cell - 1); }
    const j = () => Math.round((rnd() - 0.5) * cell * 0.04);
    g.filter = `brightness(${(0.85 + rnd() * 0.25).toFixed(2)})`;
    g.drawImage(imgs.get(grp), x + 1 + j(), y + 1 + j(), cell - 2, cell - 2);
    g.filter = 'none';
    if (rnd() < 0.8) {
      g.font = `bold ${Math.round(cell * 0.3)}px sans-serif`;
      g.lineWidth = Math.max(2, cell * 0.06); g.strokeStyle = '#000'; g.fillStyle = '#fff';
      const t = String(1 + Math.floor(rnd() * 40));
      g.strokeText(t, x + cell * 0.08, y + cell * 0.32); g.fillText(t, x + cell * 0.08, y + cell * 0.32);
    }
  }
  return { canvas: c, truth };
}

// Re-crop the stash as an imprecise user calibration would (offset px, scale).
function miscalibrate(src, dx, dy, scale) {
  const c = document.createElement('canvas');
  c.width = c.height = Math.round(src.width * scale);
  c.getContext('2d').drawImage(src, dx, dy, c.width, c.height, 0, 0, c.width, c.height);
  return c;
}

window.selftest.onRun(async ({ items, icons }) => {
  const t0 = performance.now();
  const refs = await buildRefs(items, icons);
  console.log('refs ready');
  const groups = [...new Set(refs.map(r => r.group))];
  const imgs = new Map();
  for (const gr of groups) imgs.set(gr, await loadImage(icons[gr]));
  console.log('images loaded');
  const lines = [`refs built: ${refs.length} (${groups.length} distinct icons) in ${Math.round(performance.now() - t0)}ms`];
  let ok = true, png = null;
  const cases = [
    { name: '1080p normal', cell: 53, n: 12, dx: 0, dy: 0, s: 1 },
    { name: '1080p normal, calibration off 2px', cell: 53, n: 12, dx: 2, dy: -2, s: 1.01 },
    { name: '1440p normal', cell: 70, n: 12, dx: 1, dy: 1, s: 1 },
    { name: '4K normal', cell: 106, n: 12, dx: 3, dy: 2, s: 1 },
    { name: '1080p quad', cell: 26, n: 24, dx: 1, dy: 0, s: 1 },
    { name: '1440p quad', cell: 35, n: 24, dx: 1, dy: 1, s: 1 },
  ];
  const only = new URLSearchParams(location.search).get('case');
  for (const k of only !== null ? [cases[+only]] : cases) {
    const { canvas, truth } = await makeStash(groups, imgs, k.cell, k.n, 0.45);
    console.log('stash made ' + k.name);
    const crop = miscalibrate(canvas, k.dx, k.dy, k.s);
    const t = performance.now();
    const dets = detectItems(crop, { x: 0, y: 0, width: crop.width, height: crop.height }, k.cell * 0.96, refs);
    const res = dets.map(d => ({ row: Math.floor((d.y + d.size / 2 + k.dy) / k.cell), col: Math.floor((d.x + d.size / 2 + k.dx) / k.cell), ref: d.ref, ambiguous: d.ambiguous }));
    const ms = Math.round(performance.now() - t);
    console.log('detected ' + ms);
    let right = 0, wrong = 0, falsePos = 0, amb = 0;
    const found = new Map(res.map(r => [`${r.row},${r.col}`, r]));
    for (const [key, grp] of truth) {
      const r = found.get(key);
      if (r && r.ref.group === grp) right++; else if (r) wrong++;
      if (r && r.ambiguous) amb++;
    }
    for (const key of found.keys()) if (!truth.has(key)) falsePos++;
    const missed = truth.size - right - wrong;
    const acc = right / truth.size;
    lines.push(`${k.name.padEnd(36)} items ${String(truth.size).padStart(3)} | correct ${(acc * 100).toFixed(1)}% | wrong ${wrong} | missed ${missed} | false+ ${falsePos} | ambiguous ${amb} | ${ms}ms`);
    if (acc < 0.9 || falsePos > 2) ok = false;
    if (k.name === '1080p normal') png = canvas.toDataURL();
  }
  window.selftest.result({ ok, text: lines.join('\n'), png });
});

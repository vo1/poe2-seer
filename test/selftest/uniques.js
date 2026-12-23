'use strict';
// Synthetic normal stash tabs (12×12 grid) with uniques of every size plus some currency,
// at several resolutions. Checks unique recall, wrong names and false positives.
const { buildRefs, detectItems, loadImage } = window.StashScan;

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

async function makeTab(items, icons, P, seed) {
  const rnd = rng(seed);
  const W = 12 * P, c = document.createElement('canvas');
  c.width = W + 2 * P; c.height = W + 2 * P;
  const g = c.getContext('2d');
  g.fillStyle = '#1b1a18'; g.fillRect(0, 0, c.width, c.height);              // panel
  for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) {                // empty slots
    g.fillStyle = '#0b0c11'; g.fillRect(P + x * P + 1, P + y * P + 1, P - 2, P - 2);
  }
  const occ = Array.from({ length: 12 }, () => Array(12).fill(false));
  const fits = (x, y, w, h) => { if (x + w > 12 || y + h > 12) return false; for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (occ[j][i]) return false; return true; };
  const uniques = items.filter(i => i.unique && icons[i.image]);
  const currency = items.filter(i => !i.unique && icons[i.image]).slice(0, 80);
  const truth = [];
  for (let n = 0; n < 60; n++) {
    const it = n % 4 === 3 ? currency[Math.floor(rnd() * currency.length)] : uniques[Math.floor(rnd() * uniques.length)];
    const w = it.w || 1, h = it.h || 1;
    for (let t = 0; t < 40; t++) {
      const x = Math.floor(rnd() * 12), y = Math.floor(rnd() * 12);
      if (!fits(x, y, w, h)) continue;
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) occ[j][i] = true;
      const px = P + x * P, py = P + y * P;
      g.fillStyle = it.unique ? '#140d08' : '#0d1020'; g.fillRect(px + 1, py + 1, w * P - 2, h * P - 2);   // item background tint
      const img = await loadImage(icons[it.image]);
      g.drawImage(img, px, py, w * P, h * P);
      if (!it.unique) { g.fillStyle = '#eee'; g.font = `${Math.round(P * 0.28)}px sans-serif`; g.fillText(String(1 + Math.floor(rnd() * 40)), px + 3, py + P * 0.3); }
      truth.push({ name: it.name, unique: !!it.unique, x: px, y: py, w: w * P, h: h * P });
      break;
    }
  }
  // brightness/gamma + noise, like a game capture
  const d = g.getImageData(0, 0, c.width, c.height), a = d.data, gain = 0.9 + rnd() * 0.2;
  for (let i = 0; i < a.length; i += 4) for (let k = 0; k < 3; k++) a[i + k] = Math.max(0, Math.min(255, a[i + k] * gain + (rnd() - 0.5) * 14));
  g.putImageData(d, 0, 0);
  return { canvas: c, truth, area: { x: P * 0.8, y: P * 0.8, width: W + P * 0.4, height: W + P * 0.4 } };
}

window.selftest.onRun(async ({ items, icons }) => {
  const t0 = performance.now();
  const refs = await buildRefs(items, icons);
  const lines = [`refs ${refs.length} (uniques ${refs.filter(r => r.item.unique).length}), features ${Math.round(performance.now() - t0)}ms`];
  let ok = true, png = null;
  for (const [label, P, seed] of [['1080p', 53, 1], ['1080p b', 53, 2], ['1440p', 70, 3], ['4K', 106, 4]]) {
    const { canvas, truth, area } = await makeTab(items, icons, P, seed);
    const t = performance.now();
    console.log('detect', label); const dets = detectItems(canvas, area, P, refs);
    const ms = Math.round(performance.now() - t);
    let hitU = 0, wrong = 0, fp = 0;
    const used = new Set();
    for (const d of dets) {
      const cx = d.x + d.width / 2, cy = d.y + d.height / 2;
      const tr = truth.find(t => cx > t.x && cx < t.x + t.w && cy > t.y && cy < t.y + t.h);
      if (!tr) { fp++; lines.push(`   FP ${d.ref.item.name} at ${Math.round(d.x)},${Math.round(d.y)} s${d.score.toFixed(2)}`); continue; }
      if (used.has(tr)) continue; used.add(tr);
      if (tr.name !== d.ref.item.name && d.ref.group !== (refs.find(r => r.item.name === tr.name) || {}).group) { wrong++; lines.push(`   WRONG ${tr.name} -> ${d.ref.item.name} s${d.score.toFixed(2)}`); continue; }
      if (tr.unique) hitU++;
    }
    const nU = truth.filter(t => t.unique).length;
    const missed = truth.filter(t => t.unique && !used.has(t)).map(t => `${t.name}(${t.w / P}x${t.h / P})`);
    for (const t of truth.filter(t => t.unique && !used.has(t)).slice(0, 8)) {
      const own = refs.filter(r => r.item.name === t.name);
      if (!own.length) { lines.push(`   ? ${t.name}: no usable ref`); continue; }
      const a = { x: t.x - P * 0.4, y: t.y - P * 0.4, width: t.w + P * 0.8, height: t.h + P * 0.8 };
      console.log('diag', t.name); const loose = detectItems(canvas, a, P, own, { threshold: -1, minCoverage: 0.001 });
      const norm = detectItems(canvas, area, P, own, {});
      const shapeRefs = refs.filter(r => r.w === own[0].w && r.h === own[0].h);
      const st2 = {}; const grp = detectItems(canvas, area, P, shapeRefs, { stats: st2 });
      const gHit = grp.find(d => Math.abs(d.x - t.x) < P / 2 && Math.abs(d.y - t.y) < P / 2);
      lines.push(`      full area own-ref: ${norm.map(d => Math.round(d.x - t.x) + ',' + Math.round(d.y - t.y) + ' ' + d.score.toFixed(2)).join(' ')}; shape group: ${gHit ? gHit.ref.item.name + ' ' + gHit.score.toFixed(2) : 'none'} seeds ${st2.seeds} lattice ${st2.lattice}`);
      lines.push(`   miss ${t.name} ${t.w / P}x${t.h / P}: own-ref best ${loose[0] ? loose[0].score.toFixed(2) : '-'} (no spot filter), ; opaque px ${own[0].feature.idx.length}`);
    }
    const per = {};
    for (const r of refs) per[`${r.w}x${r.h}`] = (per[`${r.w}x${r.h}`] || []).concat(r);
    const tl = [];
    for (const [k, g] of Object.entries(per)) { const st = {}; const t1 = performance.now(); const dd = detectItems(canvas, area, P, g, { stats: st }); tl.push(`${k}:${Math.round(performance.now() - t1)}ms/${g.length}refs/${dd.length}found`); }
    lines.push('   per shape ' + tl.join(' '));
    lines.push(`${label}: uniques ${hitU}/${nU} (${(100 * hitU / nU).toFixed(0)}%), wrong ${wrong}, FP ${fp}, ${ms}ms; missed: ${missed.slice(0, 6).join(', ')}`);
    if (wrong || fp > 1) ok = false;
    if (!png) {
      const g = canvas.getContext('2d'); g.lineWidth = 2;
      for (const d of dets) { g.strokeStyle = d.ref.item.unique ? '#f80' : '#0f0'; g.strokeRect(d.x, d.y, d.width, d.height); }
      png = canvas.toDataURL();
    }
  }
  window.selftest.result({ ok, text: lines.join('\n'), png });
});

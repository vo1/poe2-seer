'use strict';
const { buildRefs } = window.StashScan;
window.selftest.onRun(async ({ items, icons }) => {
  const refs = await buildRefs(items, icons);
  const names = ['Vermilion Gold','Faded Crisis Fragment','Warding Rune of Hollowing','Crackling Flux','Tul\'s Avalanche','Greater Essence of Flames','Orb of Transmutation','Vaal Orb','Orb of Annulment','Divine Orb','Gnawed Rib','Chance Shard'];
  const lines = names.map(n => { const r = refs.find(r => r.item.name === n); return r ? `${n.padEnd(28)} coverage ${r.feature.coverage?.toFixed?.(2) ?? (r.feature.idx.length/400).toFixed(2)} std ${r.feature.std.toFixed(1)} tinyBlocks ${r.feature.tiny.idx.length}` : n + ' missing'; });
  const all = refs.map(r => r.feature.idx.length / 400).sort((a, b) => a - b);
  lines.push(`coverage quantiles: p10 ${all[Math.floor(all.length*.1)].toFixed(2)} p50 ${all[Math.floor(all.length*.5)].toFixed(2)} p90 ${all[Math.floor(all.length*.9)].toFixed(2)}`);
  window.selftest.result({ ok: true, text: lines.join('\n') });
});

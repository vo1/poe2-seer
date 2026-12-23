// Reward-list OCR on the saved screenshots. Run: npx electron test/selftest/ocr-test.js
const { app, BrowserWindow, nativeImage } = require('electron');
process.on('unhandledRejection', e => { console.error(e); app.exit(1); });
const fs = require('fs'); const path = require('path');
const economy = require('../../src/economy');
const { readRewards, stopOcr } = require('../../src/scanner/ocr');
const { createScreen } = require('../../src/scanner/layouts');
const { RewardList } = require('../../src/scanner/layouts/reward-list'); const list = new RewardList();
const findListPanel = img => { const f = list.find(createScreen(img, 1536)); return f && f.panel; };
const { findItemRegions } = require('../../src/scanner/panel');
app.whenReady().then(async () => {
  const prices = await economy.loadPrices('Conquerors of Wraeclast', app.getPath('userData'));
  const conv = new BrowserWindow({ show: false }); await conv.loadURL('about:blank');
  for (const f of fs.readdirSync(__dirname).filter(f => f.endsWith('.webp') && f.includes(process.env.FILE || ''))) {
    for (const height of f.startsWith('runeshape') ? [0, 720, 1080, 1440, 2160] : [0]) {
      const src = 'data:image/webp;base64,' + fs.readFileSync(path.join(__dirname, f)).toString('base64');
      const png = await conv.webContents.executeJavaScript(`new Promise(r => { const i = new Image(); i.onload = () => { const h = ${height} || i.naturalHeight, c = document.createElement('canvas'); c.height = h; c.width = Math.round(i.naturalWidth * h / i.naturalHeight); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, c.width, c.height); r(c.toDataURL()); }; i.src = ${JSON.stringify(src)}; })`);
      const img = nativeImage.createFromDataURL(png);
      const small = img.resize({ width: 640, quality: 'good' }), ss = small.getSize();
      const it = findItemRegions(small.toBitmap(), ss.width, ss.height);
      const panel = findListPanel(img);
      console.log(`\n${f} ${img.getSize().width}x${img.getSize().height} item regions: ${it ? it.regions.length : 0}, list panel:`, JSON.stringify(panel));
      if (!panel) continue;
      const t = Date.now();
      const { rows, texts } = await readRewards(img, panel, prices.items);
      console.log(`  ${Date.now() - t}ms, ${texts.length} lines ${JSON.stringify(texts)}, ${rows.length} rows`);
      for (const r of rows) console.log(`   "${r.text}" => ${r.count} x ${r.item ? `${r.item.name} ${(r.item.divine * prices.rates.exalted).toFixed(2)}ex` : 'NO MATCH'} @${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
  }
  await stopOcr();
  app.exit(0);
});

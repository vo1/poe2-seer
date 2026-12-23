// Container auto-detection on the sample screenshots: draws found regions.
// Run: npx electron test/selftest/panel-test.js   (PNG per screenshot in SELFTEST_OUT)
const { app, BrowserWindow, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const { findPanel, findItemRegions } = require('../../src/scanner/panel');
app.commandLine.appendSwitch('disable-accelerated-2d-canvas');

app.whenReady().then(async () => {
  const conv = new BrowserWindow({ show: false });
  await conv.loadURL('about:blank');
  for (const file of ['stash-sample.webp', 'stash-gamepad.webp', 'stash-gamepad2.webp', 'stash-dump.webp', 'inventory-empty.webp']) {
    const data = 'data:image/webp;base64,' + fs.readFileSync(path.join(__dirname, file)).toString('base64');
    const png = await conv.webContents.executeJavaScript(`new Promise(r => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; c.getContext('2d').drawImage(i, 0, 0); r(c.toDataURL()); }; i.src = ${JSON.stringify(data)}; })`);
    const img = nativeImage.createFromDataURL(png);
    const { width: W } = img.getSize();
    const small = img.resize({ width: 640, quality: 'good' });
    const { width: w, height: h } = small.getSize();
    const t = Date.now();
    const bmp = small.toBitmap();
    const p = findPanel(bmp, w, h);
    const r = findItemRegions(bmp, w, h);
    const s = W / w, f = v => Math.round(v * s);
    console.log(file, `${Date.now() - t}ms`, 'panel', p ? `${f(p.x)},${f(p.y)} ${f(p.width)}x${f(p.height)} cell ${f(p.cell)}` : '-',
      '| slots', r ? `${r.slots}, cell ${(r.cell * s).toFixed(0)}, regions: ${r.regions.map(q => `${f(q.x)},${f(q.y)} ${f(q.width)}x${f(q.height)} (${q.items})`).join('; ')}` : '-');
    if (process.env.SELFTEST_OUT && r) {
      const out = await conv.webContents.executeJavaScript(`new Promise(res => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const g = c.getContext('2d'); g.drawImage(i, 0, 0); g.lineWidth = 5; g.strokeStyle = '#0ff'; for (const q of ${JSON.stringify(r.regions.map(q => [f(q.x), f(q.y), f(q.width), f(q.height)]))}) g.strokeRect(...q); res(c.toDataURL()); }; i.src = ${JSON.stringify(png)}; })`);
      fs.writeFileSync(path.join(process.env.SELFTEST_OUT, `regions-${file}.png`), Buffer.from(out.split(',')[1], 'base64'));
    }
  }
  app.exit(0);
});

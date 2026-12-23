// Synthetic stash self-test: builds fake stash grids from real poe.ninja icons
// (noise background, stack numbers, jitter, brightness, slightly-off calibration)
// and checks the recogniser. Run: npx electron test/selftest/main.js [league]
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const economy = require('../../src/economy');
app.commandLine.appendSwitch('disable-accelerated-2d-canvas');

app.whenReady().then(async () => {
  const league = process.argv.find(a => !a.startsWith('-') && !a.endsWith('.js') && !a.includes('electron')) || 'Standard';
  const dir = app.getPath('userData');
  const prices = await economy.loadPrices(league, dir);
  const icons = Object.fromEntries(await economy.loadIcons(prices.items, dir));
  console.log(`refs: ${prices.items.length} items, ${Object.keys(icons).length} icons`);
  const win = new BrowserWindow({ show: false, width: 1400, height: 1400, webPreferences: { preload: path.join(__dirname, 'preload.js') } });
  win.webContents.on('console-message', (e, ...a) => { const msg = e.message ?? a[1]; console.log('[page]', msg); });
  ipcMain.on('result', (_e, r) => {
    console.log(r.text);
    if (r.png) fs.writeFileSync(path.join(process.env.SELFTEST_OUT || __dirname, 'selftest.png'), Buffer.from(r.png.split(',')[1], 'base64'));
    app.exit(r.ok ? 0 : 1);
  });
  await win.loadFile(path.join(__dirname, ({ real: 'real.html', diag: 'diag.html', cov: 'cov.html', uniques: 'uniques.html' })[process.env.SELFTEST_MODE] || 'selftest.html'), process.env.CASE ? { query: { case: process.env.CASE } } : undefined);
  win.webContents.send('run', { items: prices.items, icons });
});

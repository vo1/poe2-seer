// End-to-end check of the stash labels window on the sample screenshot (no game needed):
// default regions → crops → labels.html recognition → rendered labels composited on the screenshot.
// Run: npx electron test/selftest/labels-test.js "League"
const { app, BrowserWindow, ipcMain, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const economy = require('../../src/economy');
const { createScreen, findLayouts, readLayouts } = require('../../src/scanner/layouts');
const { stopOcr } = require('../../src/scanner/ocr');
process.on('unhandledRejection', e => { console.error(e); app.exit(1); });
app.commandLine.appendSwitch('disable-accelerated-2d-canvas');

app.whenReady().then(async () => {
  const league = process.argv.find(a => !a.startsWith('-') && !a.endsWith('.js') && !a.includes('electron')) || 'Standard';
  const conv = new BrowserWindow({ show: false, webPreferences: { offscreen: false } });
  await conv.loadURL('about:blank');
  const sample = 'data:image/webp;base64,' + fs.readFileSync(path.join(__dirname, process.env.FILE || 'stash-sample.webp')).toString('base64');
  const png = await conv.webContents.executeJavaScript(`new Promise(r => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.height = ${+process.env.HEIGHT || 0} || i.naturalHeight; c.width = Math.round(i.naturalWidth * c.height / i.naturalHeight); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, c.width, c.height); r(c.toDataURL()); }; i.src = ${JSON.stringify(sample)}; })`);
  const shot = nativeImage.createFromDataURL(png);
  const { width: W, height: H } = shot.getSize();
  const win = new BrowserWindow({ show: false, width: 800, height: Math.round(800 * H / W), useContentSize: true, frame: false, transparent: true, paintWhenInitiallyHidden: true,
    webPreferences: { preload: path.join(__dirname, '../../src/preload-stash.js') } });
  // The window may be smaller than the screenshot (clamped to the real screen): treat its
  // content size as the "display" in DIP, like the app does, with k = screenshot px per DIP.
  const [cw, ch] = win.getContentSize();
  const k = W / cw;
  console.log('window', cw, ch, 'k', k.toFixed(3), (H / ch).toFixed(3));
  const screen = createScreen(shot, cw, console.log);
  const present = findLayouts(screen);
  console.log('layouts', present.map(l => l.layout.id).join(', ') || 'none');
  const dir = app.getPath('userData');
  const prices = await economy.loadPrices(league, dir);
  const { regions, rows } = await readLayouts(screen, present, { items: prices.items });
  await stopOcr();
  const icons = Object.fromEntries(await economy.loadIcons(prices.items, dir));

  await win.loadFile(path.join(__dirname, '../../src/scanner/labels.html'));
  ipcMain.once('stash:done', async (_e, summary) => {
    console.log(`recognised ${summary.found} items in ${summary.ms}ms`);
    summary.items.forEach(s => console.log("   ", s));
    await new Promise(r => setTimeout(r, 300));
    console.log("summary:", await win.webContents.executeJavaScript("document.getElementById(\"summary\").innerText.split(\"\\n\").slice(0, 9).join(\" | \")"));
    // right-drag the summary panel by (-300, +120)
    const mouse = []; ipcMain.on('stash:mouse', (_e, on) => mouse.push(on));
    let saved = null; ipcMain.on('stash:summaryPos', (_e, p) => { saved = p; });
    const r0 = await win.webContents.executeJavaScript("(() => { const r = document.getElementById('summary').getBoundingClientRect(); return { x: r.left, y: r.top }; })()");
    const at = (x, y) => ({ x: Math.round(r0.x + x), y: Math.round(r0.y + y) });
    win.webContents.sendInputEvent({ type: 'mouseMove', ...at(30, 15) });
    win.webContents.sendInputEvent({ type: 'mouseDown', button: 'right', clickCount: 1, ...at(30, 15) });
    for (let i = 1; i <= 5; i++) win.webContents.sendInputEvent({ type: 'mouseMove', button: 'right', ...at(30 - 60 * i, 15 + 24 * i) });
    win.webContents.sendInputEvent({ type: 'mouseUp', button: 'right', clickCount: 1, ...at(-270, 135) });
    await new Promise(r => setTimeout(r, 300));
    const r1 = await win.webContents.executeJavaScript("(() => { const r = document.getElementById('summary').getBoundingClientRect(); return { x: r.left, y: r.top }; })()");
    console.log('drag: from', JSON.stringify(r0), 'to', JSON.stringify(r1), 'saved', JSON.stringify(saved), 'mouse grabs', JSON.stringify(mouse));
    const labels = (await win.webContents.capturePage()).toDataURL();
    const composite = `new Promise(r => { const a = new Image(), b = new Image(); let n = 0;
      const go = () => { if (++n < 2) return; const c = document.createElement('canvas'); c.width = a.naturalWidth; c.height = a.naturalHeight;
        const g = c.getContext('2d'); g.drawImage(a, 0, 0); g.drawImage(b, 0, 0, c.width, c.height); r(c.toDataURL()); };
      a.onload = go; b.onload = go; a.src = ${JSON.stringify(png)}; b.src = ${JSON.stringify(labels)}; })`;
    const out = await conv.webContents.executeJavaScript(composite);
    fs.writeFileSync(path.join(process.env.SELFTEST_OUT || __dirname, 'labels-test.png'), Buffer.from(out.split(',')[1], 'base64'));
    app.exit(0);
  });
  win.webContents.send('stash:scan', { regions, rows, anchor: present[0] && present[0].found.anchor, items: prices.items, icons, rates: prices.rates, hotkey: 'Alt+`', language: process.env.LANGUAGE || 'en' });
});

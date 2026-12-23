'use strict';
// Stash scan: on a hotkey, take a screenshot of the stash and inventory areas,
// find stackable items (currency, runes, essences, omens...) by their icons and
// draw unit prices on top of them.
// Read-only: it only looks at the screen, never touches the game or its input.

const { BrowserWindow, desktopCapturer, screen, ipcMain } = require('electron');
const path = require('path');
const { t, language } = require('./i18n');
const economy = require('./economy');
const { cursorPoint } = require('./cursor');
const { isWayland, isGameWindow, isBlack } = require('./linux');
const { createScreen, findLayouts, readLayouts } = require('./scanner/layouts');

// The stash area is found on the screenshot itself (scanner/panel.js), which works for any
// resolution and both UI modes. The fixed layout below is the fallback when that fails.
// PoE2's UI scales with screen height. Measured on a 16:9 screen (fractions of height H):
// icon/cell size, the stash panel's item area (left) and the inventory grid (right).
// Two UI modes: keyboard+mouse (stash panel on the left, tab bar above it) and
// gamepad (tab list on the left, stash panel to the right of it; inventory not mapped yet).
const LAYOUT = {
  cell: 0.049,
  keyboard: {
    stash: d => ({ x: 0.025 * d.h, y: 0.13 * d.h, width: 0.57 * d.h, height: 0.57 * d.h }),
    inventory: d => ({ x: d.w - 0.6 * d.h, y: 0.545 * d.h, width: 0.59 * d.h, height: 0.25 * d.h }),
  },
  gamepad: {
    cell: 0.047,
    stash: d => ({ x: 0.228 * d.h, y: 0.16 * d.h, width: 0.58 * d.h, height: 0.585 * d.h }),
  },
};

function createStash({ app, settings, saveSettings, getLeague, hideMainOverlay, hotkeyLabel, log }) {
  let labelsWin = null, calibWin = null;
  let iconsSentTo = null;
  let busy = false;
  let posKey = null; // where the summary position of the current scan is saved
  let pendingCalibration = null;

  const mode = () => (settings.uiMode === 'gamepad' ? 'gamepad' : 'keyboard');
  const displayKey = d => `${d.size.width}x${d.size.height}@${d.scaleFactor}:${mode()}`;
  const currentDisplay = () => screen.getDisplayNearestPoint(cursorPoint());
  settings.stashAreas = settings.stashAreas || {};
  settings.summaryPos = settings.summaryPos || {};

  function regionsFor(display) {
    const d = { w: display.size.width, h: display.size.height };
    const L = LAYOUT[mode()];
    const out = [{ name: 'stash', rect: settings.stashAreas[displayKey(display)] || L.stash(d) }];
    if (L.inventory) out.push({ name: 'inventory', rect: L.inventory(d) });
    return out;
  }

  function overlayWindow(display, file, interactive) {
    const win = new BrowserWindow({
      ...display.bounds,
      show: false, frame: false, transparent: true, resizable: false, movable: false,
      alwaysOnTop: true, skipTaskbar: true, fullscreenable: false, hasShadow: false,
      focusable: interactive,
      ...(process.platform === 'darwin' ? { type: 'panel' } : {}),
      webPreferences: { preload: path.join(__dirname, 'preload-stash.js'), contextIsolation: true, nodeIntegration: false },
    });
    win.setAlwaysOnTop(true, 'screen-saver');
    if (process.platform === 'darwin') win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    // forward: mouse moves still reach the page, so it can grab the mouse over the summary panel
    if (!interactive) win.setIgnoreMouseEvents(true, { forward: true });
    win.loadFile(path.join(__dirname, 'scanner', file));
    return win;
  }

  async function getLabelsWin(display) {
    if (labelsWin && !labelsWin.isDestroyed()) {
      labelsWin.setBounds(display.bounds);
      return labelsWin;
    }
    labelsWin = overlayWindow(display, 'labels.html', false);
    iconsSentTo = null;
    await new Promise(r => labelsWin.webContents.once('did-finish-load', r));
    return labelsWin;
  }

  // Optional: adjust the stash area by hand (if the default doesn't fit, e.g. ultrawide screens).
  function calibrate() {
    if (calibWin && !calibWin.isDestroyed()) { calibWin.focus(); return pendingCalibration; }
    const display = currentDisplay();
    hideLabels();
    calibWin = overlayWindow(display, 'calibrate.html', true);
    calibWin.webContents.once('did-finish-load', () => {
      calibWin.webContents.send('stash:calibrate', { rect: regionsFor(display)[0].rect, language: language() });
      calibWin.show();
      calibWin.focus();
    });
    pendingCalibration = new Promise(resolve => {
      const onDone = (_e, result) => {
        ipcMain.removeListener('stash:calibrated', onDone);
        if (result && result.reset) delete settings.stashAreas[displayKey(display)];
        else if (result) settings.stashAreas[displayKey(display)] = result.rect;
        if (result) { saveSettings(); log('stash area', displayKey(display), JSON.stringify(settings.stashAreas[displayKey(display)] || 'default')); }
        if (calibWin && !calibWin.isDestroyed()) calibWin.close();
        calibWin = null;
        resolve(result);
      };
      ipcMain.on('stash:calibrated', onDone);
    });
    return pendingCalibration;
  }

  // Screenshot of the display, prepared for the layout search (scanner/layouts).
  async function capture(display) {
    const sf = display.scaleFactor;
    const gameOnly = process.platform === 'linux' && isWayland(); // see linux.js
    const sources = await desktopCapturer.getSources({
      types: [gameOnly ? 'window' : 'screen'],
      thumbnailSize: { width: Math.round(display.size.width * sf), height: Math.round(display.size.height * sf) },
    });
    const src = gameOnly ? sources.find(s => isGameWindow(s.name))
      : sources.find(s => s.display_id === String(display.id)) || sources[0];
    if (gameOnly && (!src || src.thumbnail.isEmpty() || isBlack(src.thumbnail.toBitmap()))) throw new Error('Path of Exile 2 window not found');
    if (!src || src.thumbnail.isEmpty()) throw new Error(process.platform === 'darwin'
      ? 'No access to the screen image (allow Screen Recording in System Settings → Privacy & Security)' : 'No access to the screen image');
    return createScreen(src.thumbnail, display.size.width, log);
  }

  // Areas set by hand (tray menu) replace the automatic grid search.
  function manualGrid(display, k) {
    if (!settings.stashAreas[displayKey(display)]) return null;
    return { regions: regionsFor(display), cellPx: (LAYOUT[mode()].cell || LAYOUT.cell) * display.size.height * k };
  }

  async function scan() {
    if (busy) return;
    if (labelsWin && !labelsWin.isDestroyed() && labelsWin.isVisible()) { hideLabels(); return; } // toggle off
    busy = true;
    try {
      const display = currentDisplay();
      hideMainOverlay();
      await new Promise(r => setTimeout(r, 80)); // let hidden windows leave the screen before the shot
      const t0 = Date.now();
      const shot = await capture(display);
      const present = findLayouts(shot, { manual: manualGrid(display, shot.k) });
      const anchor = present.length ? present[0].found.anchor : { x: 40, y: 120, width: 0, height: 0 };
      // each kind of screen sits in a different place, so its summary has its own saved position
      const main = present.length ? present[0].layout.id : 'grid';
      posKey = displayKey(display) + (main === 'grid' || main === 'stash' ? '' : `:${main}`);
      const tCap = Date.now() - t0;

      const win = await getLabelsWin(display);
      win.webContents.send('stash:status', { text: t('Loading prices…'), anchor, pos: settings.summaryPos[posKey] });
      win.showInactive();
      win.setAlwaysOnTop(true, 'screen-saver');

      const dir = app.getPath('userData');
      const prices = await economy.loadPrices(getLeague(), dir);
      const status = text => win.webContents.send('stash:status', { text, anchor, pos: settings.summaryPos[posKey] });
      status(t('Recognising items…'));
      const { regions, rows } = await readLayouts(shot, present, { items: prices.items });
      let icons = {};
      if (regions.length && iconsSentTo !== win) {
        status(t('First run: loading icons…'));
        icons = Object.fromEntries(await economy.loadIcons(prices.items, dir));
        iconsSentTo = win;
        status(t('Recognising items…'));
      }
      win.webContents.send('stash:scan', { regions, rows, anchor, items: prices.items, icons, rates: prices.rates, hotkey: hotkeyLabel, language: language(), pos: settings.summaryPos[posKey] });
      log(`stash: layouts [${present.map(l => l.layout.id)}], ${regions.length} regions in ${tCap}ms, ${prices.items.length} price refs`);
    } catch (e) {
      log('stash error:', e.message);
      const win = await getLabelsWin(currentDisplay());
      win.webContents.send('stash:status', { text: t(e.message), anchor: regionsFor(currentDisplay())[0].rect });
      win.showInactive();
    } finally {
      busy = false;
    }
  }

  // Linux does not pass mouse moves to a click-through window, so tell the page where the cursor is.
  if (process.platform === 'linux') {
    setInterval(() => {
      if (!labelsWin || labelsWin.isDestroyed() || !labelsWin.isVisible()) return;
      const p = cursorPoint(), b = labelsWin.getBounds();
      labelsWin.webContents.send('stash:cursor', { clientX: p.x - b.x, clientY: p.y - b.y });
    }, 60);
  }

  // Summary panel: the page asks for the mouse while the cursor is over it (right-drag moves it)
  ipcMain.on('stash:mouse', (e, grab) => {
    if (labelsWin && !labelsWin.isDestroyed() && e.sender === labelsWin.webContents) labelsWin.setIgnoreMouseEvents(!grab, { forward: true });
  });
  ipcMain.on('stash:summaryPos', (e, pos) => {
    if (!labelsWin || labelsWin.isDestroyed() || e.sender !== labelsWin.webContents) return;
    const key = posKey || displayKey(currentDisplay());
    if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)) settings.summaryPos[key] = { x: Math.round(pos.x), y: Math.round(pos.y) };
    else delete settings.summaryPos[key];
    saveSettings();
  });

  ipcMain.on('stash:done', (_e, summary) => {
    log(`stash: recognised ${summary.found} items in ${summary.ms}ms`);
    if (process.env.POE_OVERLAY_DEBUG) summary.items.forEach(s => log('  ', s));
  });

  function hideLabels() {
    if (!labelsWin || labelsWin.isDestroyed()) return;
    labelsWin.setIgnoreMouseEvents(true, { forward: true });
    labelsWin.hide();
  }

  return { scan, calibrate, hide: hideLabels };
}

module.exports = { createStash, LAYOUT };

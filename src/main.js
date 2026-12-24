'use strict';
const { app, BrowserWindow, clipboard, globalShortcut, ipcMain, screen, shell, Tray, Menu, Notification, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const parser = require('./parser');
const trade = require('./trade');
const history = require('./history');
const { migrateData } = require('./migrate');
const { t, setLanguage, LANGUAGES, language } = require('./i18n');
const { createStash } = require('./stash');
const { restartOnX11 } = require('./linux');
const { startCursor, cursorPoint } = require('./cursor');
const { checkUpdate } = require('./update');

// a second start only shows the window of the copy that already runs
const restarting = restartOnX11(app) || !app.requestSingleInstanceLock();
if (restarting) app.quit();

const isMac = process.platform === 'darwin';
// Icon matching reads canvas pixels thousands of times; GPU-backed canvases make that ~10x slower.
app.commandLine.appendSwitch('disable-accelerated-2d-canvas');
const TOGGLE_KEY = 'CommandOrControl+Shift+Space';
// Alt+` (the ~ key, OEM tilde); on macOS Alt is the Option key
const STASH_KEY = 'Alt+`';
// another key can be set by hand in settings.json ("scanKey"), e.g. if the desktop has taken this one
const scanKey = () => settings.scanKey || STASH_KEY;
const keyLabel = k => k.replace('CommandOrControl', isMac ? 'Cmd' : 'Ctrl').replace(/^Alt/, isMac ? 'Option' : 'Alt');
const WIDTH = 420, HEIGHT = 560;
const log = (...a) => console.log('[overlay]', ...a);

let win, tray, stash;
let statIndex = null, itemIndex = null, exchangeIds = new Map();
let winSize = [WIDTH, HEIGHT];
let placing = false;
let lastClip = '';
let currentItem = null;
let checked = [];               // the "checked items" list
let rates = null, ratesAt = 0, ratesLeague = '';
let settings = { league: '', onlineOnly: true, minPercent: 90, language: 'en' };

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const cacheFile = name => path.join(app.getPath('userData'), `${name}.json`);

function loadSettings() {
  try { Object.assign(settings, JSON.parse(fs.readFileSync(settingsFile(), 'utf8'))); } catch {}
}
function saveSettings() {
  try { fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2)); } catch {}
}

// Stat/item lists change only with patches: cache them for a day.
async function cached(name, loader) {
  const file = cacheFile(name);
  try {
    const st = fs.statSync(file);
    if (Date.now() - st.mtimeMs < 24 * 3600 * 1000) return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {}
  try {
    const data = await loader();
    fs.writeFileSync(file, JSON.stringify(data));
    return data;
  } catch (e) {
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
    throw e;
  }
}

async function loadData() {
  const [stats, items, stat] = await Promise.all([cached('stats', trade.getStats), cached('items', trade.getItems), cached('static', trade.getStatic)]);
  exchangeIds = new Map();
  for (const g of stat.result || []) for (const e of g.entries || []) if (e.text) exchangeIds.set(e.text.toLowerCase(), e.id);
  statIndex = parser.buildStatIndex(stats);
  itemIndex = parser.buildItemIndex(items);
  log(`trade data loaded: ${statIndex.size} stats`);
}

function createWindow() {
  win = new BrowserWindow({
    width: WIDTH, height: HEIGHT,
    show: false, frame: false, transparent: true, resizable: true,
    alwaysOnTop: true, skipTaskbar: true, fullscreenable: false,
    ...(isMac ? { type: 'panel' } : {}),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  if (isMac) win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  // Once the user has clicked into the overlay, going back to the game hides it.
  win.on('blur', () => { if (win.isVisible()) win.hide(); });
  win.on('resized', () => { if (!placing) winSize = win.getSize(); });
}

function showNearCursor() {
  const p = cursorPoint();
  const area = screen.getDisplayNearestPoint(p).workArea;
  const [w, h] = winSize;
  let x = p.x + 24, y = p.y - Math.round(h / 3);
  if (x + w > area.x + area.width) x = p.x - w - 24;
  x = Math.max(area.x, Math.min(x, area.x + area.width - w));
  y = Math.max(area.y, Math.min(y, area.y + area.height - h));
  // setBounds instead of setPosition: with fractional display scaling setPosition grows the window a few px each time
  placing = true;
  win.setBounds({ x, y, width: w, height: h });
  const b = win.getBounds();
  if (b.width !== w || b.height !== h) win.setSize(w, h);
  setTimeout(() => { placing = false; }, 300);
  win.showInactive(); // don't steal focus from the game
  win.setAlwaysOnTop(true, 'screen-saver');
}

function defaultMods(item) {
  const unique = item.rarity === 'Unique';
  return item.mods.map(m => ({
    id: m.id, text: m.text, source: m.source, value: m.value,
    enabled: !unique && ['explicit', 'fractured', 'desecrated'].includes(m.source),
    min: typeof m.value !== 'number' || m.value <= 0 ? ''
      : Number.isInteger(m.value) ? Math.floor(m.value * settings.minPercent / 100)
      : Math.floor(m.value * settings.minPercent / 100 * 10) / 10,
  }));
}

async function getRates() {
  if (rates && ratesLeague === settings.league && Date.now() - ratesAt < 3600 * 1000) return rates;
  try {
    rates = await trade.getRates(settings.league);
    ratesAt = Date.now(); ratesLeague = settings.league;
    log('rates (ex):', JSON.stringify(rates));
  } catch (e) { log('rates error:', e.message); }
  return rates;
}

function sendChecked() {
  win.webContents.send('checked', { rows: history.sorted(checked), rates });
}

async function addToChecked(item, result) {
  const r = await getRates();
  const s = history.summarize(result.listings, r);
  checked = history.upsert(checked, {
    key: history.itemKey(item),
    name: item.name || item.baseType,
    baseType: item.name ? item.baseType : '',
    rarity: item.rarity,
    total: result.total,
    url: result.url,
    at: Date.now(),
    ...s,
  });
  sendChecked();
}

async function runSearch(opts) {
  if (!currentItem) return;
  const item = currentItem;
  const reqId = Date.now();
  win.webContents.send('search:start', reqId);
  try {
    const onWait = s => win.webContents.send('search:wait', { reqId, seconds: s });
    const result = item.exchangeId
      ? await trade.exchangeSearch(settings.league, item.exchangeId, 10, onWait)
      : await trade.search(settings.league, trade.buildQuery(item, { ...opts, onlineOnly: settings.onlineOnly }), 10, onWait);
    log(`search: ${result.total} found, cheapest ${JSON.stringify(result.listings[0] && result.listings[0].price)}`);
    win.webContents.send('search:result', { reqId, ...result });
    addToChecked(item, result);
  } catch (e) {
    log('search error:', e.message);
    win.webContents.send('search:error', { reqId, message: e.retryAfter ? t('Trade site request limit. Wait {n} s.', { n: e.retryAfter }) : t(e.message) });
  }
}

async function onClipboardItem(text) {
  if (!statIndex) {
    try { await loadData(); } catch (e) {
      win.webContents.send('search:error', { reqId: 0, message: t('Could not load the trade site data: {error}', { error: e.message }) });
      showNearCursor();
      return;
    }
  }
  currentItem = parser.parseItem(text, statIndex, itemIndex);
  // Currency, runes, essences, omens... are priced from the bulk exchange
  if (!['Unique', 'Rare', 'Magic'].includes(currentItem.rarity)) {
    currentItem.exchangeId = exchangeIds.get((currentItem.baseType || '').toLowerCase()) || null;
  }
  log(`item: ${currentItem.rarity} ${currentItem.name} ${currentItem.baseType}, ${currentItem.mods.length} mods`);
  const mods = defaultMods(currentItem);
  const opts = {
    mods,
    useBase: true,
    useItemLevel: false,
    useQuality: currentItem.rarity === 'Gem' && !!currentItem.quality,
    corrupted: currentItem.rarity === 'Unique' ? currentItem.corrupted : null,
  };
  win.webContents.send('item', { item: { ...currentItem, raw: undefined }, opts, league: settings.league });
  showNearCursor();
  log('shown at', win.getBounds(), 'visible', win.isVisible());
  runSearch(opts);
}

// Each shortcut can be switched off in the tray; one that is off is given back to other programs.
// (Ctrl+C is never taken: Seer only looks at the clipboard, and not even that when it is off.)
const shortcutOn = id => !(settings.shortcutsOff || []).includes(id);

function applyShortcuts() {
  globalShortcut.unregisterAll();
  const on = (id, key, run) => {
    if (!shortcutOn(id)) return;
    try { if (!globalShortcut.register(key, run)) log('could not register', key); } catch (e) { log('bad shortcut:', key, e.message); }
  };
  on('window', TOGGLE_KEY, toggleWindow);
  on('scan', scanKey(), () => stash.scan());
}

function switchShortcut(id, enabled) {
  settings.shortcutsOff = (settings.shortcutsOff || []).filter(x => x !== id).concat(enabled ? [] : [id]);
  saveSettings();
  if (id === 'copy') { // what was copied while it was off is not a request
    if (enabled) lastClip = clipboard.readText();
    else win.hide();
  }
  if (id === 'scan' && !enabled) stash.hide();
  applyShortcuts();
  buildTrayMenu();
  log('shortcuts off:', settings.shortcutsOff.join(', ') || 'none');
}

function pollClipboard() {
  if (!shortcutOn('copy')) return;
  const text = clipboard.readText();
  if (text === lastClip) return;
  lastClip = text;
  if (parser.isItemText(text)) onClipboardItem(text);
}

function toggleWindow() {
  if (win.isVisible()) win.hide();
  else showNearCursor();
}

function createTray() {
  const icon = nativeImage.createFromPath(path.join(__dirname, 'renderer', 'icon.png')).resize({ width: 16, height: 16 });
  tray = new Tray(icon);
  buildTrayMenu();
}

let update = null; // { version, url } of a newer release

function notify(text, onClick = () => {}) {
  if (process.platform === 'win32') { // works for the portable version too, which has no Start menu shortcut
    tray.removeAllListeners('balloon-click');
    tray.once('balloon-click', onClick);
    tray.displayBalloon({ title: 'Seer', content: text, iconType: 'info' });
  } else if (Notification.isSupported()) {
    const n = new Notification({ title: 'Seer', body: text });
    n.on('click', onClick);
    n.show();
  }
}

// By itself: at start and twice a day, and tells about each new version once. By hand: always answers.
async function lookForUpdate(byHand) {
  try {
    update = await checkUpdate(app.getVersion());
    log('update check:', update ? `${update.version} is available` : 'this is the latest version');
    buildTrayMenu();
    if (update && (byHand || settings.notifiedVersion !== update.version)) {
      const { version, url } = update;
      notify(t('Version {v} is out. Click to open the download page.', { v: version }), () => shell.openExternal(url));
      settings.notifiedVersion = version;
      saveSettings();
    } else if (byHand) notify(t('You have the latest version: {v}', { v: app.getVersion() }));
  } catch (e) {
    log('update check failed:', e.message);
    if (byHand) notify(t('Could not check for updates: {error}', { error: e.message }));
  }
}

function changeLanguage(code) {
  setLanguage(code);
  settings.language = language();
  saveSettings();
  buildTrayMenu();
  stash.hide(); // price labels are drawn in the old language; the next scan uses the new one
  win.webContents.send('language', settings.language);
}

function buildTrayMenu() {
  tray.setToolTip(t('Seer – PoE2 prices'));
  tray.setContextMenu(Menu.buildFromTemplate([
    ...(update ? [{ label: t('Download version {v}…', { v: update.version }), click: () => shell.openExternal(update.url) }, { type: 'separator' }] : []),
    { label: t('Show / hide'), click: toggleWindow },
    { label: shortcutOn('scan') ? t('Scan the screen ({key})', { key: keyLabel(scanKey()) }) : t('Scan the screen'), click: () => stash.scan() },
    { label: t('Set the stash area…'), click: () => stash.calibrate() },
    { label: t('Shortcuts'), submenu: [
      ['copy', 'CommandOrControl+C', t('price of a copied item')],
      ['scan', scanKey(), t('prices on the screen')],
      ['window', TOGGLE_KEY, t('show / hide the window')],
    ].map(([id, key, what]) => ({ label: `${keyLabel(key)} — ${what}`, type: 'checkbox', checked: shortcutOn(id), click: i => switchShortcut(id, i.checked) })) },
    { label: t('Game interface'), submenu: [
      { label: t('Keyboard and mouse'), type: 'radio', checked: settings.uiMode !== 'gamepad', click: () => { settings.uiMode = 'keyboard'; saveSettings(); stash.hide(); } },
      { label: t('Gamepad'), type: 'radio', checked: settings.uiMode === 'gamepad', click: () => { settings.uiMode = 'gamepad'; saveSettings(); stash.hide(); } },
    ] },
    // always in English too, so it can be found in any language
    { label: language() === 'en' ? 'Language' : `${t('Language')} / Language`, submenu: Object.entries(LANGUAGES).map(([code, l]) => (
      { label: l.name, type: 'radio', checked: code === language(), click: () => changeLanguage(code) })) },
    { label: t('Refresh trade data'), click: () => { for (const n of ['stats', 'items', 'static']) { try { fs.unlinkSync(cacheFile(n)); } catch {} } rates = null; loadData(); } },
    { label: t('Check for updates (now {v})', { v: app.getVersion() }), click: () => lookForUpdate(true) },
    { type: 'separator' },
    { label: t('Quit'), click: () => app.quit() },
  ]));
}

ipcMain.handle('init', async () => {
  let leagues = [];
  try { leagues = await trade.getLeagues(); } catch {}
  if (!settings.league && leagues.length) {
    settings.league = (leagues.find(l => !/standard|hardcore|^hc /i.test(l.id)) || leagues[0]).id;
    saveSettings();
  }
  return { leagues, settings, hotkey: keyLabel(TOGGLE_KEY), stashHotkey: keyLabel(scanKey()) };
});
ipcMain.on('settings', (_e, patch) => { Object.assign(settings, patch); saveSettings(); });
ipcMain.on('search', (_e, opts) => runSearch(opts));
ipcMain.on('open-url', (_e, url) => { if (/^https:\/\/www\.pathofexile\.com\//.test(url)) shell.openExternal(url); });
ipcMain.on('copy', (_e, text) => { clipboard.writeText(text); lastClip = text; });
ipcMain.on('hide', () => win.hide());
ipcMain.on('checked:clear', () => { checked = []; sendChecked(); });
ipcMain.on('checked:remove', (_e, key) => { checked = checked.filter(c => c.key !== key); sendChecked(); });

if (!app.requestSingleInstanceLock()) app.quit();

app.whenReady().then(async () => {
  if (restarting) return;
  startCursor(log);
  if (isMac) app.dock.hide();
  try { if (migrateData(app.getPath('userData'))) log('settings and caches copied from the old app folder'); } catch (e) { log('migration failed:', e.message); }
  loadSettings();
  setLanguage(settings.language);
  createWindow();
  createTray();
  stash = createStash({
    app, settings, saveSettings, log,
    getLeague: () => settings.league || 'Standard',
    hideMainOverlay: () => win.hide(),
    hotkeyLabel: keyLabel(scanKey()),
  });
  applyShortcuts();
  lastClip = clipboard.readText();
  lookForUpdate(false);
  setInterval(() => lookForUpdate(false), 12 * 3600 * 1000);
  try { await loadData(); } catch (e) { console.error('Failed to load trade data', e); }
  setInterval(pollClipboard, 250);
});

app.on('second-instance', () => { if (win) showNearCursor(); });
app.on('will-quit', () => { if (app.isReady()) globalShortcut.unregisterAll(); });
app.on('window-all-closed', e => e.preventDefault());

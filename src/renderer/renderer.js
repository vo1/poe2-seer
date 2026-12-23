'use strict';
const $ = id => document.getElementById(id);
const api = window.overlay;
const { t, setLanguage, translatePage } = window.I18n;

const CURRENCY = {
  exalted: 'ex', divine: 'div', chaos: 'chaos', regal: 'regal', alch: 'alch', vaal: 'vaal',
  annul: 'annul', mirror: 'mirror', aug: 'aug', transmute: 'transmute', chance: 'chance',
  'greater-exalted-orb': 'greater ex', 'perfect-exalted-orb': 'perfect ex',
};

let state = { item: null, opts: null, reqId: 0 };

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function ago(iso) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 3600) return t('{n} min', { n: Math.max(1, Math.round(s / 60)) });
  if (s < 86400) return t('{n} h', { n: Math.round(s / 3600) });
  return t('{n} d', { n: Math.round(s / 86400) });
}
function fmtPrice(p) {
  if (!p) return '—';
  const a = p.amount >= 0.1 ? +p.amount.toFixed(2) : +p.amount.toPrecision(2);
  return `${a} ${CURRENCY[p.currency] || p.currency}`;
}

function setStatus(text, cls = '') {
  $('status').className = 'status ' + cls;
  $('status').innerHTML = text;
}

function renderItem() {
  const { item, opts } = state;
  const rarity = (item.rarity || '').toLowerCase();
  $('name').className = 'name ' + rarity;
  $('name').textContent = item.name || item.baseType;
  $('base').textContent = [item.name ? item.baseType : '', item.itemClass, item.itemLevel ? `ilvl ${item.itemLevel}` : '']
    .filter(Boolean).join(' · ');

  $('filters').hidden = !!item.exchangeId;
  $('mods').innerHTML = '';
  opts.mods.forEach((m, i) => {
    const row = document.createElement('div');
    row.className = 'mod' + (m.enabled ? '' : ' off');
    row.innerHTML = `
      <input type="checkbox" ${m.enabled ? 'checked' : ''}>
      <span class="text">${esc(m.text)}</span>
      ${m.source !== 'explicit' ? `<span class="src">${esc(m.source)}</span>` : ''}
      <input type="number" step="any" placeholder="${esc(t('min'))}" value="${esc(m.min)}">`;
    const [cb, , ] = row.querySelectorAll('input');
    const num = row.querySelector('input[type=number]');
    cb.onchange = () => { opts.mods[i].enabled = cb.checked; row.classList.toggle('off', !cb.checked); };
    num.oninput = () => { opts.mods[i].min = num.value; if (num.value !== '') { cb.checked = true; cb.onchange(); } };
    $('mods').appendChild(row);
  });

  const equip = ['rare', 'magic', 'normal'].includes(rarity);
  $('useBase').checked = opts.useBase !== false;
  $('useBase').parentElement.hidden = !equip;
  $('ilvlWrap').hidden = !equip || !item.itemLevel;
  $('ilvl').textContent = item.itemLevel ? `≥ ${item.itemLevel}` : '';
  $('useIlvl').checked = !!opts.useItemLevel;
  $('corrWrap').hidden = rarity !== 'unique';
  $('corrLabel').textContent = item.corrupted ? t('corrupted only') : t('not corrupted');
  $('useCorr').checked = opts.corrupted !== null && opts.corrupted !== undefined;

  $('unmatched').textContent = item.unmatched.length ? t('Not recognised: {list}', { list: item.unmatched.join('; ') }) : '';
  $('list').innerHTML = '';
  $('summary').textContent = '';
  $('tradeLink').hidden = true;
}

function renderResult(res) {
  state.result = res;
  if (!res.total) {
    setStatus(t('Nothing found. Try turning off some mods or lowering the minimums.'));
    $('summary').textContent = '';
  } else {
    const shown = res.listings.length;
    const found = res.total > shown ? t('Found: {n}, cheapest {shown} shown', { n: res.total, shown }) : t('Found: {n}', { n: res.total });
    setStatus((state.item && state.item.exchangeId ? `${t('Exchange, price for 1.')} ` : '') + found);
    // Summary in the most common currency among the cheapest listings
    const byCur = {};
    res.listings.forEach(l => { if (l.price) (byCur[l.price.currency] ||= []).push(l.price.amount); });
    const [cur, amounts] = Object.entries(byCur).sort((a, b) => b[1].length - a[1].length)[0] || [];
    if (cur) {
      amounts.sort((a, b) => a - b);
      const med = amounts[Math.floor(amounts.length / 2)];
      $('summary').textContent = `${t('from {price}', { price: fmtPrice({ amount: amounts[0], currency: cur }) })} · ${t('median {price}', { price: fmtPrice({ amount: med, currency: cur }) })}`;
    }
  }
  $('list').innerHTML = '';
  res.listings.forEach(l => {
    const li = document.createElement('li');
    li.innerHTML = `
      <span class="price">${esc(fmtPrice(l.price))}${l.stack > 1 ? ` <small>×${l.stack}</small>` : ''}</span>
      <span class="seller">${esc(l.seller)} <span class="age">· ${esc(ago(l.indexed))}${l.itemLevel ? ` · ilvl ${l.itemLevel}` : ''}${l.corrupted ? ' · corr' : ''}</span></span>
      <button title="${esc(t('Copy the message to the seller'))}">whisper</button>`;
    li.querySelector('button').onclick = e => { api.copy(l.whisper); e.target.textContent = '✓'; };
    $('list').appendChild(li);
  });
  $('tradeLink').hidden = false;
  $('tradeLink').onclick = e => { e.preventDefault(); api.openUrl(res.url); };
}

function collectOpts() {
  const { item, opts } = state;
  return {
    ...opts,
    useBase: $('useBase').checked,
    useItemLevel: $('useIlvl').checked,
    corrupted: $('useCorr').checked ? !!item.corrupted : null,
  };
}

$('searchBtn').onclick = () => { state.opts = collectOpts(); api.search(state.opts); };
$('close').onclick = () => api.hide();
$('league').onchange = () => { api.saveSettings({ league: $('league').value }); if (state.item) $('searchBtn').click(); };
$('online').onchange = () => { api.saveSettings({ onlineOnly: $('online').checked }); if (state.item) $('searchBtn').click(); };
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') api.hide();
  if (e.key === 'Enter' && state.item) $('searchBtn').click();
});

api.on('item', ({ item, opts, league }) => {
  state.item = item; state.opts = opts; state.result = null;
  if (league) $('league').value = league;
  renderItem();
});
api.on('search:start', reqId => { state.reqId = reqId; setStatus('<span class="spinner"></span>' + t('Searching the trade site…')); });
api.on('search:result', res => { if (res.reqId === state.reqId) renderResult(res); });
api.on('search:wait', ({ reqId, seconds }) => { if (reqId === state.reqId) setStatus(`<span class="spinner"></span>${t('Trade site limit, waiting {n} s…', { n: seconds })}`); });
api.on('search:error', ({ reqId, message }) => { if (!reqId || reqId === state.reqId) setStatus(esc(message), 'error'); });

let keys = null;
// Texts that are not produced by a search: static page texts, hints, empty state.
function showLanguage() {
  translatePage(document);
  if (keys) $('hint').textContent = t('{window} — window · {scan} — scan', { window: keys.hotkey, scan: keys.stashHotkey });
  if (!state.item) $('name').innerHTML = keys && keys.hotkey.startsWith('Cmd') ? t('Hover an item in the game and press <kbd>Cmd+C</kbd>') : t('Hover an item in the game and press <kbd>Ctrl+C</kbd>');
}
api.on('language', language => {
  setLanguage(language);
  showLanguage();
  if (state.item) {
    state.opts = collectOpts();
    const res = state.result, searching = $('status').querySelector('.spinner');
    renderItem();
    if (res && !searching) renderResult(res);
  }
  if (lastChecked) renderChecked(lastChecked);
});

api.init().then(({ leagues, settings, hotkey, stashHotkey }) => {
  keys = { hotkey, stashHotkey };
  setLanguage(settings.language);
  showLanguage();
  $('league').innerHTML = leagues.map(l => `<option value="${esc(l.id)}">${esc(l.text || l.id)}</option>`).join('')
    || `<option value="${esc(settings.league)}">${esc(settings.league || t('no connection to the trade site'))}</option>`;
  $('league').value = settings.league;
  $('online').checked = settings.onlineOnly !== false;
});

// ---- Tabs and the "checked items" list ----
let activeTab = 'item';
let lastTopKey = null;
let lastChecked = null;

function showTab(tab) {
  activeTab = tab;
  $('tabItem').classList.toggle('active', tab === 'item');
  $('tabList').classList.toggle('active', tab === 'list');
  $('viewItem').hidden = tab !== 'item';
  $('viewList').hidden = tab !== 'list';
}
$('tabItem').onclick = () => showTab('item');
$('tabList').onclick = () => showTab('list');
$('clearList').onclick = () => api.clearChecked();

function fmtEx(ex, rates) {
  if (ex === null || ex === undefined) return '';
  if (rates && rates.divine && ex >= rates.divine) return `≈ ${+(ex / rates.divine).toFixed(1)} div`;
  return `≈ ${ex < 10 ? +ex.toFixed(1) : Math.round(ex)} ex`;
}

api.on('checked', data => renderChecked(data));
function renderChecked(data) {
  lastChecked = data;
  const { rows, rates } = data;
  $('listCount').textContent = rows.length ? `(${rows.length})` : '';
  $('listEmpty').hidden = rows.length > 0;
  const sumEx = rows.reduce((s, r) => s + (r.medianEx || 0), 0);
  $('listTotal').textContent = rows.length ? t('Total by median: {price}', { price: fmtEx(sumEx, rates) || '—' }) : '';
  const newest = rows.reduce((a, r) => (!a || r.at > a.at ? r : a), null);
  $('checked').innerHTML = '';
  rows.forEach(r => {
    const li = document.createElement('li');
    if (newest && r.key === newest.key && r.key !== lastTopKey) li.classList.add('fresh');
    const price = r.min ? t('from {price}', { price: fmtPrice(r.min) }) : (r.total ? t('no price') : t('no listings'));
    li.innerHTML = `
      <span class="nm ${esc((r.rarity || '').toLowerCase())}">${esc(r.name)} ${r.baseType ? `<small>${esc(r.baseType)}</small>` : ''}</span>
      <span class="pr"><b>${esc(fmtEx(r.medianEx, rates) || (r.median ? fmtPrice(r.median) : ''))}</b><small>${esc(price)} · ${esc(t('{n} listed', { n: r.total }))}</small></span>
      <button class="rm" title="${esc(t('Remove from the list'))}">×</button>`;
    li.title = t('Open the search on the trade site');
    li.onclick = () => api.openUrl(r.url);
    li.querySelector('.rm').onclick = e => { e.stopPropagation(); api.removeChecked(r.key); };
    $('checked').appendChild(li);
  });
  lastTopKey = newest && newest.key;
}

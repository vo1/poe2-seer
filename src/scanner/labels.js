'use strict';
// Runs in the transparent, click-through window that covers the display.
// Receives screenshots of the stash/inventory areas, finds stackable items by
// their icons (and uniques of any size) and draws the unit price on top of each one.

const { buildRefs, detectItems, loadImage } = window.StashScan;
const { ZONE, readTier, tiersOf } = window.IconTier;
const { t, setLanguage } = window.I18n;
const $ = id => document.getElementById(id);

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function fmtValue(divine, rates) {
  if (divine === null || divine === undefined) return '?';
  const exPerDiv = rates && rates.exalted;
  if (divine >= 1 || !exPerDiv) return `${+divine.toFixed(divine >= 10 ? 0 : 1)} div`;
  const ex = divine * exPerDiv;
  if (ex >= 10) return `${Math.round(ex)} ex`;
  if (ex >= 0.1) return `${+ex.toFixed(1)} ex`;
  return '<0.1 ex';
}

// Several items can share one icon. Greater / Perfect currency has a roman numeral on it, so the
// tier is read from the picture. For the rest show the base item's price and mark it as approximate.
function representative(ref, refs, tier) {
  const same = refs.filter(r => r.group === ref.group).map(r => r.item);
  if (same.length === 1) return { item: same[0], tiers: false };
  const tiers = tiersOf(same), n = tiers && tier();
  if (n && tiers[n]) return { item: tiers[n], tiers: false };
  const base = same.find(i => !/^(Greater|Perfect|Lesser) /.test(i.name))
    || same.slice().sort((a, b) => (a.divine ?? Infinity) - (b.divine ?? Infinity))[0];
  return { item: base, tiers: true };
}

const tierCanvas = document.createElement('canvas');
function tierAt(img, d) {
  const x = Math.round(d.x + d.width * ZONE.x), y = Math.round(d.y + d.height * ZONE.y);
  const w = Math.round(d.width * ZONE.width), h = Math.round(d.height * ZONE.height);
  tierCanvas.width = w; tierCanvas.height = h;
  const g = tierCanvas.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, x, y, w, h, 0, 0, w, h); // original pixels, no scaling
  return readTier(g.getImageData(0, 0, w, h).data, w, h, d.width);
}

function tierOf(divine, rates) {
  if (divine === null || divine === undefined || !rates || !rates.exalted) return 0;
  const ex = divine * rates.exalted;
  return divine >= 1 ? 3 : ex >= 20 ? 2 : 1;
}

// A reward written as text: the pill sits just above the end of its line, where the row is empty.
function rowPill(f, rates, best) {
  const el = document.createElement('div');
  const value = f.item.divine === null ? null : f.item.divine * f.count;
  el.className = `rowprice t${tierOf(value, rates)}` + (best ? ' best' : '');
  Object.assign(el.style, { right: `${window.innerWidth - f.x - f.width}px`, bottom: `${window.innerHeight - f.y + f.height * 0.45}px` });
  el.textContent = fmtValue(value, rates);
  return el;
}

function render(found, rates, hotkey, anchor) {
  const cells = $('cells');
  cells.innerHTML = '';
  const priced = found.filter(f => f.row && f.item.divine !== null);
  const best = priced.length > 1 ? priced.reduce((a, b) => (b.item.divine * b.count > a.item.divine * a.count ? b : a)) : null;
  for (const f of found) {
    if (f.row) { cells.appendChild(rowPill(f, rates, f === best)); continue; }
    const el = document.createElement('div');
    el.className = `cell t${tierOf(f.item.divine, rates)}` + (f.approx ? ' ambiguous' : '');
    Object.assign(el.style, { left: `${f.x}px`, top: `${f.y}px`, width: `${f.width}px`, height: `${f.height}px` });
    if (f.item.unique) el.classList.add('unique');
    el.innerHTML = `<span>${esc((f.approx ? '≈' : '') + fmtValue(f.item.divine, rates))}</span>`;
    cells.appendChild(el);
  }
  const rows = found.some(f => f.row);
  const seen = new Set();
  const total = f => f.item.divine * (f.count || 1);
  // in a shop the summary is about the goods, not about the inventory next to them
  const goods = found.filter(f => f.goods);
  const listed = goods.length ? goods : found;
  const top = listed.filter(f => f.item.divine !== null)
    .sort((a, b) => total(b) - total(a))
    .filter(f => !seen.has(f.item.id) && seen.add(f.item.id))
    .slice(0, 8);
  const s = $('summary');
  s.hidden = false;
  s.innerHTML = `
    <div class="head">${goods.length ? t('Goods in the shop: {n}', { n: listed.length }) : t('Items found: {n}', { n: listed.length })}</div>
    ${top.map(f => `<div class="row"><span>${esc((f.approx ? '≈ ' : '') + (f.count > 1 ? `${f.count}× ` : '') + f.item.name)}</span><b>${esc(fmtValue(total(f), rates))}</b></div>`).join('')}
    <div class="foot">${rows ? t('Price of the whole reward') : t('Price for 1')} · ${t('poe.ninja, uniques — poe2scout (rolls not counted)')}${found.some(f => f.approx) ? ` · ${t('≈ several items share this icon')}` : ''}<br>${t('{key} — hide / refresh', { key: esc(hotkey) })} · ${t('right button — drag (double click — reset)')}</div>`;
  place(s, anchor);
}

// Summary sits to the right of the stash area, or where the user dragged it.
let savedPos = null, lastAnchor = null;
function place(el, anchor) {
  if (anchor) lastAnchor = anchor;
  if (savedPos) {
    el.style.left = `${Math.min(Math.max(0, savedPos.x), window.innerWidth - 40)}px`;
    el.style.top = `${Math.min(Math.max(0, savedPos.y), window.innerHeight - 40)}px`;
    return;
  }
  if (!anchor) return;
  el.style.top = `${anchor.y}px`;
  const right = anchor.x + anchor.width + 12;
  el.style.left = right + 270 < window.innerWidth ? `${right}px` : `${Math.max(8, anchor.x)}px`;
}

window.stash.onStatus(({ text, anchor, pos }) => { // text is already translated
  savedPos = pos || null;
  window.dispatchEvent(new Event('stash-reset-mouse'));
  $('cells').innerHTML = '';
  const s = $('summary');
  s.hidden = false;
  s.innerHTML = `<div class="head">${esc(text)}</div>`;
  place(s, anchor);
});

window.stash.onScan(async ({ regions, rows = [], anchor, items, icons, rates, hotkey, pos, language }) => {
  setLanguage(language);
  savedPos = pos || null;
  const t0 = performance.now();
  const refs = regions.length ? await buildRefs(items, icons) : [];
  const found = rows.map(r => ({ ...r, row: true, item: r.item || { id: `?${r.name}`, name: r.name, divine: null } }));
  const debug = rows.map(r => `row ${r.count}x ${r.name} => ${r.item ? r.item.name : '?'}`);
  for (const r of regions) {
    const img = await loadImage(r.crop);
    const dets = detectItems(img, { x: 0, y: 0, width: img.naturalWidth, height: img.naturalHeight }, r.cellPx, refs, { slots: r.slots, exact: r.exact, grayed: r.grayed });
    for (const d of dets) {
      const rep = representative(d.ref, refs, () => {
        const n = tierAt(img, d);
        return d.grayed && n === 1 ? 0 : n; // on a grey picture a missing numeral proves nothing
      });
      found.push({
        x: r.rect.x + d.x / r.k, y: r.rect.y + d.y / r.k, width: d.width / r.k, height: d.height / r.k,
        item: rep.item, approx: rep.tiers || d.ambiguous, goods: r.exact,
      });
      debug.push(`${r.name} (${Math.round(d.x)},${Math.round(d.y)}) ${rep.tiers ? '≈' : ''}${rep.item.name}${d.grayed ? ' (grey)' : ''} ${d.score.toFixed(2)}`);
    }
  }
  if (!regions.length && !rows.length) {
    const s = $('summary'); s.hidden = false;
    s.innerHTML = `<div class="head">${t('No items on the screen')}</div><div class="foot">${t('Open the stash, inventory or a shop and press {key} again', { key: esc(hotkey) })}</div>`;
    place(s, { x: 40, y: 120, width: 0, height: 0 });
    window.stash.done({ ms: 0, found: 0, items: [] });
    return;
  }
  render(found, rates, hotkey, anchor || (regions[0] && regions[0].rect));
  window.stash.done({ ms: Math.round(performance.now() - t0), found: found.length, items: debug });
});

// ---- right-button drag of the summary panel ----
// The window is click-through; while the cursor is over the panel it takes the mouse
// (mouse moves are forwarded even when click-through), then gives it back.
{
  const s = $('summary');
  let drag = null, grabbed = false, lastRight = 0;
  const grab = on => { if (on !== grabbed) { grabbed = on; window.stash.grabMouse(on); } };
  const over = e => { const r = s.getBoundingClientRect(); return !s.hidden && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };
  document.addEventListener('mousemove', e => {
    if (drag) {
      s.style.left = `${Math.min(Math.max(0, e.clientX - drag.dx), window.innerWidth - 40)}px`;
      s.style.top = `${Math.min(Math.max(0, e.clientY - drag.dy), window.innerHeight - 40)}px`;
      return;
    }
    grab(over(e));
  });
  window.stash.onCursor(p => { if (!drag) grab(over(p)); }); // Linux only
  document.addEventListener('mousedown', e => {
    if (e.button !== 2 || !over(e)) return;
    e.preventDefault();
    const now = Date.now();
    if (now - lastRight < 350) {               // double right-click: back to the default spot
      savedPos = null; drag = null; lastRight = 0;
      window.stash.saveSummaryPos(null);
      place(s, lastAnchor);
      return;
    }
    lastRight = now;
    const r = s.getBoundingClientRect();
    drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    s.classList.add('dragging');
  });
  document.addEventListener('mouseup', e => {
    if (!drag || e.button !== 2) return;
    drag = null;
    s.classList.remove('dragging');
    const r = s.getBoundingClientRect();
    savedPos = { x: r.left, y: r.top };
    window.stash.saveSummaryPos(savedPos);
    grab(over(e));
  });
  // main makes the window click-through again whenever it is shown or hidden
  window.addEventListener('stash-reset-mouse', () => { grabbed = false; drag = null; s.classList.remove('dragging'); });
  document.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('mouseleave', () => { if (!drag) grab(false); });
}

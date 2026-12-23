'use strict';
// Parses the text Path of Exile 2 puts on the clipboard (Ctrl+C / Ctrl+Alt+C on an item)
// and matches mod lines against the trade site's stat list.

const SEP = /^-{4,}$/;
const NUM_RE = /[+-]?\d+(?:\.\d+)?/g;
const SOURCE_SUFFIX = /\s*\((implicit|rune|enchant|crafted|desecrated|fractured)\)\s*$/i;

const LOCAL_CLASSES = /(Gloves|Boots|Body Armours|Helmets|Shields|Foci|Bucklers|Bows|Crossbows|Wands|Staves|Quarterstaves|Sceptres|Spears|Flails|Claws|Daggers|Maces|Axes|Swords|Talismans|Traps|One Hand|Two Hand)/i;

function isItemText(text) {
  if (typeof text !== 'string' || text.length > 8000) return false;
  return /^(Item Class|Класс предметов|Klasa przedmiotu):/m.test(text) && /Rarity:/.test(text) && /\n-{4,}/.test(text);
}

// Strip roll ranges from advanced copy ("+80(70-89)" -> "+80") and wiki-style markup "[Cold]" / "[Res|Lightning Res]".
function cleanLine(line) {
  return line
    .replace(/(\d+(?:\.\d+)?)\([+-]?\d+(?:\.\d+)?-[+-]?\d+(?:\.\d+)?\)/g, '$1')
    .replace(/\[([^\]|]+)\|([^\]]+)\]/g, '$2')
    .replace(/\[([^\]]+)\]/g, '$1')
    .replace(/\s+—\s+Unscalable Value$/i, '')
    .trim();
}

function normalize(text) {
  return text
    .toLowerCase()
    .replace(/\r/g, '')
    .replace(/[+-]?#/g, '#')
    .replace(/\s+/g, ' ')
    .trim();
}

function templateOf(line) {
  return normalize(line.replace(NUM_RE, '#'));
}

// Build lookup: "explicit|# to maximum life" -> stat id
function buildStatIndex(statsJson) {
  const index = new Map();
  for (const group of statsJson.result || []) {
    for (const e of group.entries || []) {
      if (!e.text || e.option || e.text.includes('\n')) continue;
      const key = `${e.type}|${normalize(e.text)}`;
      if (!index.has(key)) index.set(key, { id: e.id, text: e.text });
    }
  }
  return index;
}

// Build list of base types (for magic items whose name embeds the base) and unique names.
function buildItemIndex(itemsJson) {
  const bases = new Set();
  for (const group of itemsJson.result || []) {
    for (const e of group.entries || []) if (e.type && !(e.flags && e.flags.unique)) bases.add(e.type);
  }
  return { bases: [...bases].sort((a, b) => b.length - a.length) };
}

function matchStat(line, source, statIndex, itemClass) {
  const nums = (line.match(NUM_RE) || []).map(Number);
  let value = nums.length >= 2 && /adds .* to /i.test(line) ? (nums[0] + nums[1]) / 2 : nums[0];
  const tpl = templateOf(line);
  const tries = [];
  const local = LOCAL_CLASSES.test(itemClass || '');
  if (local) tries.push({ t: tpl + ' (local)', neg: false });
  tries.push({ t: tpl, neg: false });
  if (/\breduced\b/.test(tpl)) tries.push({ t: tpl.replace(/\breduced\b/, 'increased'), neg: true });
  if (/\bless\b/.test(tpl)) tries.push({ t: tpl.replace(/\bless\b/, 'more'), neg: true });
  if (/\bincreased\b/.test(tpl)) tries.push({ t: tpl.replace(/\bincreased\b/, 'reduced'), neg: true });
  if (local) tries.push(...tries.filter(x => x.neg).map(x => ({ t: x.t + ' (local)', neg: true })));

  for (const { t, neg } of tries) {
    const hit = statIndex.get(`${source}|${t}`);
    if (hit) {
      if (neg && value !== undefined) value = -value;
      return { id: hit.id, statText: hit.text, value };
    }
  }
  return null;
}

function parseItem(text, statIndex, itemIndex) {
  const lines = text.replace(/\r/g, '').split('\n').map(l => l.trim());
  const sections = [[]];
  for (const l of lines) {
    if (SEP.test(l)) sections.push([]);
    else if (l) sections[sections.length - 1].push(l);
  }
  const head = sections[0];
  const item = {
    raw: text,
    itemClass: '', rarity: '', name: '', baseType: '',
    itemLevel: null, quality: null, gemLevel: null, waystoneTier: null, stackSize: null,
    corrupted: false, unidentified: false, mods: [], unmatched: [],
  };

  let i = 0;
  for (; i < head.length; i++) {
    const m = head[i].match(/^Item Class:\s*(.+)$/);
    if (m) { item.itemClass = m[1]; continue; }
    const r = head[i].match(/^Rarity:\s*(.+)$/);
    if (r) { item.rarity = r[1]; continue; }
    break;
  }
  const names = head.slice(i);
  if (names.length >= 2) { item.name = names[0]; item.baseType = names[1]; }
  else { item.baseType = names[0] || ''; }
  item.baseType = item.baseType.replace(/^Superior\s+/, '');

  if (item.rarity === 'Magic' && itemIndex) {
    const full = item.baseType;
    const base = itemIndex.bases.find(b => full.includes(b));
    if (base) item.baseType = base;
  }

  for (const sec of sections.slice(1)) {
    for (const rawLine of sec) {
      if (rawLine.startsWith('{')) continue; // advanced-copy mod headers
      let m;
      if ((m = rawLine.match(/^Item Level:\s*(\d+)/))) { item.itemLevel = +m[1]; continue; }
      if ((m = rawLine.match(/^Quality(?: \([^)]*\))?:\s*\+?(\d+)%/))) { item.quality = +m[1]; continue; }
      if ((m = rawLine.match(/^Level:\s*(\d+)/))) { item.gemLevel = +m[1]; continue; }
      if ((m = rawLine.match(/^Waystone Tier:\s*(\d+)/))) { item.waystoneTier = +m[1]; continue; }
      if ((m = rawLine.match(/^Stack Size:\s*([\d,.\s]+)\/([\d,.\s]+)/))) { item.stackSize = +m[1].replace(/\D/g, ''); continue; }
      if (rawLine === 'Corrupted') { item.corrupted = true; continue; }
      if (rawLine === 'Unidentified') { item.unidentified = true; continue; }
      if (/^[A-Za-z' ]+:\s/.test(rawLine) || /^Requires\b/.test(rawLine)) continue; // property lines

      const sm = rawLine.match(SOURCE_SUFFIX);
      const source = sm ? sm[1].toLowerCase() : 'explicit';
      const line = cleanLine(rawLine.replace(SOURCE_SUFFIX, ''));
      if (!statIndex) continue;
      let hit = matchStat(line, source, statIndex, item.itemClass);
      // Fractured/desecrated mods are also searchable as explicit
      if (!hit && source !== 'explicit') hit = matchStat(line, 'explicit', statIndex, item.itemClass);
      if (hit) item.mods.push({ text: line, source, ...hit });
      else if (/\d/.test(line)) item.unmatched.push(line);
    }
  }
  return item;
}

module.exports = { isItemText, parseItem, buildStatIndex, buildItemIndex, cleanLine, templateOf };

'use strict';
// Is there a newer release on GitHub? Only tells about it: nothing is downloaded or installed.
const API = 'https://api.github.com/repos/vo1/poe2-seer/releases/latest';
const PAGE = 'https://github.com/vo1/poe2-seer/releases/tag/';

const parts = v => (/^v?(\d+)\.(\d+)\.(\d+)$/.exec(v || '') || []).slice(1).map(Number);

function isNewer(candidate, current) {
  const a = parts(candidate), b = parts(current);
  if (a.length !== 3 || b.length !== 3) return false;
  const i = a.findIndex((n, k) => n !== b[k]);
  return i >= 0 && a[i] > b[i];
}

// → { version, url } of a newer release, or null when this one is the latest
async function checkUpdate(current, fetchFn = fetch) {
  const res = await fetchFn(API, { headers: { 'User-Agent': 'seer-overlay', Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`GitHub: HTTP ${res.status}`);
  const { tag_name: tag } = await res.json();
  if (!parts(tag).length) throw new Error('GitHub: unexpected version');
  // the address is built here, not taken from the answer
  return isNewer(tag, current) ? { version: tag.replace(/^v/, ''), url: PAGE + tag } : null;
}

module.exports = { checkUpdate, isNewer };

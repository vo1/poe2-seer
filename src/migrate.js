'use strict';
// The app used to be called "PoE2 Price Overlay" and kept its data in a folder of that name.
// On the first run as Seer, copy settings, cached prices and icons from there. The old
// folder is left as it is.
const fs = require('fs');
const path = require('path');

const OLD_NAME = 'PoE2 Price Overlay';

// -> true if something was copied
function migrateData(dir, oldDir = path.join(path.dirname(dir), OLD_NAME)) {
  if (dir === oldDir || !fs.existsSync(oldDir) || fs.existsSync(path.join(dir, 'settings.json')) || fs.existsSync(path.join(dir, 'icons'))) return false;
  fs.mkdirSync(dir, { recursive: true });
  let copied = false;
  for (const name of fs.readdirSync(oldDir)) {
    if (name !== 'icons' && !/^(settings|items|stats|static|prices-.*)\.json$/.test(name)) continue; // not Chromium's own files
    fs.cpSync(path.join(oldDir, name), path.join(dir, name), { recursive: true, preserveTimestamps: true });
    copied = true;
  }
  return copied;
}

module.exports = { migrateData };

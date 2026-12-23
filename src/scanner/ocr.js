'use strict';
// Reads a reward list from the screenshot. OCR is local: the engine (tesseract.js) and the
// English data come with the app, nothing is sent or downloaded.
const { nativeImage } = require('electron'); // (undefined in plain node, only used when reading)
const path = require('path');
const { cleanText, parseReward, matchName } = require('./textlist');

const IDLE_MS = 3 * 60 * 1000; // free the engine's memory when it isn't used
let workerPromise = null, idleTimer = null;

function getWorker() {
  if (!workerPromise) {
    const { createWorker, PSM } = require('tesseract.js');
    workerPromise = (async () => {
      const w = await createWorker('eng', 1, {
        langPath: path.join(path.dirname(require.resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int'),
        cacheMethod: 'none', gzip: true, errorHandler: () => {},
      });
      await w.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE });
      return w;
    })();
    workerPromise.catch(() => { workerPromise = null; });
  }
  return workerPromise;
}

async function stopOcr() {
  clearTimeout(idleTimer);
  const p = workerPromise;
  workerPromise = null;
  if (p) await p.then(w => w.terminate()).catch(() => {});
}

async function readLines(pngs) {
  clearTimeout(idleTimer);
  try {
    const w = await getWorker();
    const out = [];
    for (const png of pngs) out.push((await w.recognize(png)).data.text.trim());
    return out;
  } finally {
    idleTimer = setTimeout(stopOcr, IDLE_MS);
    if (idleTimer.unref) idleTimer.unref();
  }
}

// Rows in image pixels: { x, y, width, height, text, count, name, item } (item is null if unknown).
async function readRewards(img, panel, items) {
  const crop = img.crop(panel);
  const { width: w, height: h } = crop.getSize();
  const em = 0.021 * img.getSize().height;      // text line height, the UI scales with screen height
  const { gray, lines } = cleanText(crop.toBitmap(), w, h, em);
  const boxes = lines.filter(l => l.width < 0.9 * w); // full-width ones are row separators
  const up = 36 / em;                           // the engine wants letters ~30 px tall
  const texts = await readLines(boxes.map(l => {
    // each line on its own, black on white, with a white margin
    const pad = Math.round(em * 0.5), bw = l.width + 2 * pad, bh = l.height + 2 * pad;
    const px = Buffer.alloc(bw * bh * 4, 255);
    const edge = Math.min(3, pad); // keep a little of the soft letter edges
    for (let y = -edge; y < l.height + edge; y++) for (let x = -edge; x < l.width + edge; x++) {
      const sx = l.x + x, sy = l.y + y;
      if (sx < 0 || sy < 0 || sx >= w || sy >= h) continue;
      px.fill(gray[sy * w + sx], ((y + pad) * bw + x + pad) * 4, ((y + pad) * bw + x + pad) * 4 + 3);
    }
    return nativeImage.createFromBitmap(px, { width: bw, height: bh }).resize({ width: Math.round(bw * up), quality: 'best' }).toPNG();
  }));
  const rows = [];
  texts.forEach((text, n) => {
    const r = parseReward(text), l = boxes[n];
    if (r) rows.push({ ...r, text, item: matchName(r.name, items), x: panel.x + l.x, y: panel.y + l.y, width: l.width, height: l.height });
  });
  return { rows, texts };
}

module.exports = { readRewards, stopOcr };

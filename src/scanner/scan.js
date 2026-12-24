'use strict';
// Browser-side scanning core (canvas): reference features from icons and per-cell matching.
// Used by the labels overlay and by the synthetic self-test.

(function (root) {
  const { N, B, refFeature, tinyBlocks, tinyScore, score, toGray, isGrayed } = root.IconMatch;
  const featureCache = new Map(); // image url -> feature | null

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = N;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  function sample(source, sx, sy, sw, sh) {
    ctx.clearRect(0, 0, N, N);
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, N, N);
    return ctx.getImageData(0, 0, N, N).data;
  }

  // The game keeps the proportions of the art and centres it in the item's w×h cells, so a square
  // picture of a 2×3 item leaves empty bands. The N×N sample stands for all of those cells.
  function sampleIcon(img, w, h) {
    const art = img.naturalWidth / img.naturalHeight, box = w / h;
    let dw = N, dh = N;
    if (art > box * 1.1) dh = N * box / art;
    else if (art < box / 1.1) dw = N * art / box;
    ctx.clearRect(0, 0, N, N);
    ctx.drawImage(img, (N - dw) / 2, (N - dh) / 2, dw, dh);
    return ctx.getImageData(0, 0, N, N).data;
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  // items: [{ image, ... }], icons: { [image url]: data URL } (may be empty once cached)
  async function buildRefs(items, icons) {
    const refs = [];
    const byImage = new Map();
    for (const it of items) byImage.set(it.image, [...(byImage.get(it.image) || []), it]);
    const tiered = it => !!(root.IconTier && root.IconTier.tiersOf(byImage.get(it.image)));
    for (const it of items) {
      if (!featureCache.has(it.image)) {
        const src = icons[it.image];
        if (!src) continue;
        try {
          const img = await loadImage(src);
          const px = sampleIcon(img, it.w || 1, it.h || 1);
          const f = refFeature(px, !it.unique, tiered(it));
          f.gray = refFeature(toGray(px), !it.unique, tiered(it));
          featureCache.set(it.image, f);
        } catch { featureCache.set(it.image, null); }
      }
      const feature = featureCache.get(it.image);
      if (feature && feature.usable) refs.push({ feature, group: it.image, item: it, w: it.w || 1, h: it.h || 1 });
    }
    return refs;
  }

  function topK(refs, fn, k) {
    const best = [];
    for (let i = 0; i < refs.length; i++) {
      const v = fn(refs[i]);
      if (best.length < k || v > best[best.length - 1].v) {
        best.push({ i, v });
        best.sort((p, q) => q.v - p.v);
        if (best.length > k) best.pop();
      }
    }
    return best;
  }

  // Best full match for one window among candidate refs. Returns { i, s, rival }.
  function bestOf(win, refs, cands, minContrast, maxBgLum = 30) {
    let top = null, rival = null;
    for (const { i } of cands) {
      const r = score(win, refs[i].feature);
      if (r.contrast < minContrast || r.bgLum > maxBgLum) continue;
      if (!top || r.s > top.s) {
        if (top && refs[top.i].group !== refs[i].group) rival = top;
        top = { i, s: r.s, bgLum: r.bgLum };
      } else if (refs[i].group !== refs[top.i].group && (!rival || r.s > rival.s)) rival = { i, s: r.s };
    }
    return top ? { ...top, rival } : null; // bgLum kept for diagnostics
  }

  // Stage 1: cheap candidate spots. Icons are bright against the dark stash; ghost
  // placeholders and empty slots are dim. Using an integral image of "bright" pixels,
  // find local maxima of brightness coverage in icon-sized windows.
  const integralCache = new WeakMap(); // src canvas -> { key, I, W, H }
  function brightIntegral(src, area, opts) {
    const key = `${area.x},${area.y},${area.width},${area.height}`;
    const hit = integralCache.get(src);
    if (hit && hit.key === key) return hit;
    const W = Math.round(area.width), H = Math.round(area.height);
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(src, area.x, area.y, area.width, area.height, 0, 0, W, H);
    const px = g.getImageData(0, 0, W, H).data;
    const minLum = opts.minLum ?? 70, minSat = opts.minSat ?? 70;
    const I = new Float64Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++) {
      let row = 0;
      for (let x = 0; x < W; x++) {
        const p = (y * W + x) * 4;
        const l = 0.3 * px[p] + 0.59 * px[p + 1] + 0.11 * px[p + 2];
        const sat = Math.max(px[p], px[p + 1], px[p + 2]) - Math.min(px[p], px[p + 1], px[p + 2]);
        row += l > minLum || (sat > minSat && l > 35) ? 1 : 0;
        I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + row;
      }
    }
    const out = { key, I, W, H };
    if (typeof src === 'object' && src) integralCache.set(src, out);
    return out;
  }

  // cw×ch: window size (one cell for stackables, w×h cells for big uniques)
  // unit: one cell; spots closer than ~0.6–0.7 cell are merged, so big windows still get
  // spots on every cell offset (otherwise neighbours in a packed tab suppress them).
  function candidateSpots(src, area, cw, ch, opts, unit = Math.min(cw, ch)) {
    const { I, W, H } = brightIntegral(src, area, opts);
    const bw = Math.round(cw * 0.8), bh = Math.round(ch * 0.8), ox = Math.round(cw * 0.1), oy = Math.round(ch * 0.1);
    const sum = (x, y) => I[(y + bh) * (W + 1) + x + bw] - I[y * (W + 1) + x + bw] - I[(y + bh) * (W + 1) + x] + I[y * (W + 1) + x];
    const step = Math.max(1, Math.round(Math.min(cw, ch) / 14));
    const spots = [];
    for (let y = 0; y + ch <= H; y += step) {
      for (let x = 0; x + cw <= W; x += step) {
        const f = sum(x + ox, y + oy) / (bw * bh);
        if (f >= (opts.minCoverage ?? 0.1)) spots.push({ x, y, f });
      }
    }
    spots.sort((p, q) => q.f - p.f);
    const kept = [];
    for (const sp of spots) {
      const nx = Math.min(cw * 0.7, unit * (cw > unit * 1.5 || ch > unit * 1.5 ? 0.6 : 0.7)), ny = Math.min(ch * 0.7, unit * (cw > unit * 1.5 || ch > unit * 1.5 ? 0.6 : 0.7));
      if (!kept.some(k => Math.abs(k.x - sp.x) < nx && Math.abs(k.y - sp.y) < ny)) kept.push(sp);
    }
    return kept.map(k => ({ x: area.x + k.x, y: area.y + k.y }));
  }

  // Find stackable items anywhere inside `area` of `src` (any layout: grids, special tabs,
  // inventory, shops). cell = icon size in src pixels. Returns [{ x, y, size, ref, score, ambiguous }].
  // Matching is very position-sensitive (2 px off ≈ −0.2 score), so stage 2 searches each
  // candidate at 2 px and then 1 px steps.
  const WORK_CELL = 56;

  // Copies the area (plus a dark margin, so search windows never leave the image: canvas
  // drawImage with out-of-bounds source rects is extremely slow) into a CPU-backed canvas,
  // normalized so big cells (1440p/4K) are scaled down to ~56 px.
  function detectItems(src, area, cell, refs, opts = {}) {
    const k = cell > 64 ? WORK_CELL / cell : 1;
    const pad = Math.ceil(cell * 0.6);
    const c = document.createElement('canvas');
    c.width = Math.round(area.width * k) + pad * 2 * k;
    c.height = Math.round(area.height * k) + pad * 2 * k;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(src, area.x - pad, area.y - pad, area.width + pad * 2, area.height + pad * 2, 0, 0, c.width, c.height);
    const inner = { x: pad * k, y: pad * k, width: area.width * k, height: area.height * k };
    // Group refs by inventory shape: 1×1 (stackables and small uniques) and each multi-cell
    // unique size. A w×h item spans about w×h cells (cell ≈ slot pitch in normal tabs).
    const shapes = new Map();
    for (const r of refs) {
      const key = `${r.w}x${r.h}`;
      if (!shapes.has(key)) shapes.set(key, []);
      shapes.get(key).push(r);
    }
    let all = [];
    // 1) items on known slots (exact grid geometry from the slot colour), 2) free search for the rest
    if (opts.slots && opts.slots.length) {
      // opts.slots are relative to the area's top-left, in source pixels
      const slots = opts.slots.map(b => ({ x: (b.x + pad) * k, y: (b.y + pad) * k, width: b.width * k, height: b.height * k, kw: b.kw, kh: b.kh }));
      all.push(...detectSlots(c, slots, shapes, opts));
    }
    // opts.exact: the slots cover every item and sit exactly on the grid, nothing left to search
    const known = all.slice();
    if (!opts.exact) for (const [key, group] of shapes) {
      const [w, h] = key.split('x').map(Number);
      const cw = cell * k * w, ch = cell * k * h;
      if (cw > inner.width + 1 || ch > inner.height + 1) continue;
      all.push(...(w === 1 && h === 1 ? detectAt(c, inner, cw, ch, group, { ...opts, known }, cell * k) : detectMulti(c, inner, cw, ch, group, opts, cell * k)));
    }
    // overlaps between shapes (a part of a big item matching a small icon or vice versa): keep the better score
    all.sort((p, q) => q.score - p.score);
    const kept = [];
    for (const d of all) {
      const clash = kept.some(o => {
        const ix = Math.min(o.x + o.width, d.x + d.width) - Math.max(o.x, d.x);
        const iy = Math.min(o.y + o.height, d.y + d.height) - Math.max(o.y, d.y);
        // items on known slots are placed to within a fraction of a cell, so real neighbours barely overlap
        const limit = o.slot && d.slot ? 0.25 : 0.4;
        return ix > 0 && iy > 0 && ix * iy > limit * Math.min(o.width * o.height, d.width * d.height);
      });
      if (!clash) kept.push(d);
    }
    return kept.map(d => ({ ...d, x: area.x - pad + d.x / k, y: area.y - pad + d.y / k,
      size: d.size / k, width: d.width / k, height: d.height / k }));
  }

  function detectAt(src, area, cw, ch, refs, opts, unit = Math.min(cw, ch)) {
    const cell = Math.min(cw, ch);
    const multi = cw > unit * 1.5 || ch > unit * 1.5;
    const ar = ch / cw;                                  // window height = size * ar
    const sx = Math.max(3, Math.round(cw / 19)), sy = Math.max(3, Math.round(ch / 19)); // ≈1 feature px
    const threshold = opts.threshold ?? 0.85;
    const minContrast = opts.minContrast ?? 0.55;
    // slots behind real items measure 9–24; tab buttons and panels 25–60
    const maxBgLum = opts.maxBgLum ?? 30;
    const K = opts.k ?? 6;
    const R = opts.radius ?? Math.round(multi ? unit * 0.4 : cell * 0.28);
    const out = [];
    // cells whose item is already recognised don't need the slow search
    const taken = s => (opts.known || []).some(d => { const mx = s.x + cw / 2, my = s.y + ch / 2; return mx > d.x && mx < d.x + d.width && my > d.y && my < d.y + d.height; });
    const spots = candidateSpots(src, area, cw, ch, opts, unit).filter(s => !taken(s));
    const st = opts.stats || {};
    Object.assign(st, { spots: spots.length, cands: 0, tTiny: 0, tCoarse: 0, tFine: 0, tries: 0 });
    let t0;
    for (const sp of spots) {
      // candidate refs: union of coarse top-K over a small grid of offsets around the spot
      t0 = performance.now();
      const candSet = new Map();
      const g = R / 2;
      for (let oy = -R; oy <= R + 0.01; oy += g) for (let ox = -R; ox <= R + 0.01; ox += g) {
        const blocks = tinyBlocks(sample(src, sp.x + ox, sp.y + oy, cw, ch));
        for (const c of topK(refs, r => tinyScore(blocks, r.feature), K)) {
          const prev = candSet.get(c.i);
          if (!prev || c.v > prev.v) candSet.set(c.i, c);
        }
      }
      // cap: blurry (rescaled) images otherwise produce very large candidate sets
      const cands = [...candSet.values()].sort((p, q) => q.v - p.v).slice(0, opts.maxCands ?? Infinity);
      st.cands += cands.length; st.tTiny += performance.now() - t0; t0 = performance.now();
      let best = null;
      const tryAt = (x, y, size) => {
        const b = bestOf(sample(src, x, y, size, size * ar), refs, cands, minContrast, maxBgLum);
        if (b && (!best || b.s > best.s)) best = { ...b, x, y, size };
      };
      // coarse-to-fine: 3 px over ±R, then refine the 3 best distinct spots at 2 px with scales, then 1 px
      const coarse = [];
      for (let dy = -R; dy <= R; dy += sy) for (let dx = -R; dx <= R; dx += sx) {
        const b = bestOf(sample(src, sp.x + dx, sp.y + dy, cw, ch), refs, cands, minContrast, maxBgLum);
        if (b) coarse.push({ ...b, x: sp.x + dx, y: sp.y + dy, size: cw });
      }
      st.tCoarse += performance.now() - t0; t0 = performance.now();
      coarse.sort((p, q) => q.s - p.s);
      const seeds = [];
      for (const c of coarse) { if (seeds.length >= 3) break; if (!seeds.some(k => Math.abs(k.x - c.x) <= sx + 1 && Math.abs(k.y - c.y) <= sy + 1)) seeds.push(c); }
      const hx = Math.round(sx * 2 / 3), hy = Math.round(sy * 2 / 3); // 2 px at 1×1 work size
      for (const b0 of seeds) {
        if (!best || b0.s > best.s) best = b0;
        for (const sc of [0.94, 1, 1.06]) {
          const size = cw * sc, c0x = (cw - size) / 2, c0y = (ch - size * ar) / 2;
          for (const dy of [-hy, 0, hy]) for (const dx of [-hx, 0, hx]) tryAt(b0.x + c0x + dx, b0.y + c0y + dy, size);
        }
      }
      if (best) {
        const b1 = best, fx = Math.max(1, Math.round(sx / 3)), fy = Math.max(1, Math.round(sy / 3));
        for (const dy of [-fy, 0, fy]) for (const dx of [-fx, 0, fx]) if (dx || dy) tryAt(b1.x + dx, b1.y + dy, b1.size);
      }
      st.tFine += performance.now() - t0;
      if (!best || best.s < threshold + smallIconPenalty(refs[best.i])) continue;
      out.push({ x: best.x, y: best.y, size: best.size, width: best.size, height: best.size * ar, ref: refs[best.i], score: best.s, bgLum: best.bgLum, ambiguous: !!best.rival && best.s - best.rival.s < 0.03 });
    }
    out.sort((p, q) => q.score - p.score);
    return out.filter((d, i) => !out.slice(0, i).some(k => Math.abs(k.x - d.x) < cw * 0.75 && Math.abs(k.y - d.y) < ch * 0.75));
  }

  // Icons with little opaque art (small fragments, splinters) correlate with random UI
  // bits more easily: ask for a higher score.
  const smallIconPenalty = r => (r.feature.idx.length < 120 ? 0.05 : 0);

  // RGB integral image of the work canvas (for O(1) block means at any position).
  const rgbCache = new WeakMap();
  function rgbIntegral(src) {
    const hit = rgbCache.get(src);
    if (hit) return hit;
    const W = src.width, H = src.height;
    const px = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    const S = new Float64Array((W + 1) * (H + 1) * 3);
    const row = (y, x) => ((y * (W + 1)) + x) * 3;
    for (let y = 0; y < H; y++) {
      let r = 0, g = 0, b = 0;
      for (let x = 0; x < W; x++) {
        const p = (y * W + x) * 4;
        r += px[p]; g += px[p + 1]; b += px[p + 2];
        const o = row(y + 1, x + 1), u = row(y, x + 1);
        S[o] = S[u] + r; S[o + 1] = S[u + 1] + g; S[o + 2] = S[u + 2] + b;
      }
    }
    const out = { S, W, H, row };
    rgbCache.set(src, out);
    return out;
  }

  // Multi-cell uniques (2×3 armour, 1×4 staves …). Their art is often dark or thin, so
  // bright-pixel spots miss them, and big windows are costly to search blindly. Instead:
  // B×B block means at every position of a fine lattice (integral image, O(1) per block)
  // → coarse score against every ref of this shape → refine the best local maxima.
  function detectMulti(src, area, cw, ch, refs, opts, unit) {
    // unique art is distinctive and big, so a slightly lower bar still gives no false hits in tests
    const threshold = opts.threshold ?? 0.84, minContrast = opts.minContrast ?? 0.55, maxBgLum = opts.maxBgLum ?? 30;
    const { S, row } = rgbIntegral(src);
    const step = Math.max(2, Math.round(unit / 6));
    const bw = cw / B, bh = ch / B;
    const blocks = new Float32Array(B * B * 3);
    const lattice = [];
    for (let y = area.y - unit * 0.3; y + ch <= area.y + area.height + unit * 0.3; y += step) {
      for (let x = area.x - unit * 0.3; x + cw <= area.x + area.width + unit * 0.3; x += step) {
        for (let by = 0; by < B; by++) {
          const y0 = Math.round(y + by * bh), y1 = Math.max(y0 + 1, Math.round(y + (by + 1) * bh));
          for (let bx = 0; bx < B; bx++) {
            const x0 = Math.round(x + bx * bw), x1 = Math.max(x0 + 1, Math.round(x + (bx + 1) * bw));
            const a = row(y1, x1), b = row(y0, x1), c = row(y1, x0), d = row(y0, x0), n = (x1 - x0) * (y1 - y0), o = (by * B + bx) * 3;
            blocks[o] = (S[a] - S[b] - S[c] + S[d]) / n;
            blocks[o + 1] = (S[a + 1] - S[b + 1] - S[c + 1] + S[d + 1]) / n;
            blocks[o + 2] = (S[a + 2] - S[b + 2] - S[c + 2] + S[d + 2]) / n;
          }
        }
        // skip flat windows (empty stash background): no item art there
        let ls = 0, ls2 = 0;
        for (let q = 0; q < B * B * 3; q += 3) { const l = 0.3 * blocks[q] + 0.59 * blocks[q + 1] + 0.11 * blocks[q + 2]; ls += l; ls2 += l * l; }
        const lm = ls / (B * B);
        if (ls2 / (B * B) - lm * lm < (opts.minBlockVar ?? 120)) continue;
        const top = topK(refs, r => tinyScore(blocks, r.feature), opts.kMulti ?? 8);
        if (top.length && top[0].v >= (opts.minTiny ?? 0.65)) lattice.push({ x, y, v: top[0].v, cands: top });
      }
    }
    lattice.sort((p, q) => q.v - p.v);
    const seeds = [];
    for (const p of lattice) {
      if (seeds.length >= (opts.maxSeeds ?? 400)) break;
      if (!seeds.some(k => Math.abs(k.x - p.x) < unit * 0.5 && Math.abs(k.y - p.y) < unit * 0.5)) seeds.push(p);
    }
    if (opts.stats) Object.assign(opts.stats, { seeds: seeds.length, lattice: lattice.length });
    const ar = ch / cw;
    const sx = Math.max(2, Math.round(cw / 20)), sy = Math.max(2, Math.round(ch / 20));
    const out = [];
    for (const p of seeds) {
      let best = null;
      const tryAt = (x, y, size) => {
        const b = bestOf(sample(src, x, y, size, size * ar), refs, p.cands, minContrast, maxBgLum);
        if (b && (!best || b.s > best.s)) best = { ...b, x, y, size };
      };
      const R = Math.round(step * 0.75);
      for (let dy = -R; dy <= R; dy += sy) for (let dx = -R; dx <= R; dx += sx) tryAt(p.x + dx, p.y + dy, cw);
      if (!best || best.s < threshold - 0.15) continue;
      const b0 = best;
      for (const sc of [0.95, 1.05]) {
        const size = cw * sc;
        for (const dy of [-sy, 0, sy]) for (const dx of [-sx, 0, sx]) tryAt(b0.x + (cw - size) / 2 + dx, b0.y + (ch - size * ar) / 2 + dy, size);
      }
      const b1 = best, fx = Math.max(1, Math.round(sx / 2)), fy = Math.max(1, Math.round(sy / 2));
      for (const dy of [-fy, 0, fy]) for (const dx of [-fx, 0, fx]) if (dx || dy) tryAt(b1.x + dx, b1.y + dy, b1.size);
      if (best.s < threshold + smallIconPenalty(refs[best.i])) continue;
      out.push({ x: best.x, y: best.y, size: best.size, width: best.size, height: best.size * ar, ref: refs[best.i], score: best.s, bgLum: best.bgLum, ambiguous: !!best.rival && best.s - best.rival.s < 0.03 });
    }
    out.sort((p, q) => q.score - p.score);
    return out.filter((d, i) => !out.slice(0, i).some(k => Math.abs(k.x - d.x) < cw * 0.6 && Math.abs(k.y - d.y) < ch * 0.6));
  }

  // Items on known slots. A slot blob is kw×kh cells of one colour; it may hold one item of
  // that size or several neighbours (e.g. a helmet above a staff). Every grid-aligned
  // placement of every item shape inside the blob is scored only against refs of that
  // shape; then the best non-overlapping placements win. Geometry is known, so a slightly
  // lower bar than the free search is safe.
  // opts.grayed: goods may be drawn in dark grey (not affordable). Such art is compared by
  // brightness only, and only where the usual comparison found nothing bright enough. Items that differ
  // mostly by colour (essences, liquids) are then not certain, so their price is marked with ≈.
  function detectSlots(src, slots, shapes, opts) {
    const thr = opts.slotThreshold ?? 0.8, minContrast = opts.minContrast ?? 0.55, maxBgLum = opts.slotMaxBgLum ?? 60;
    const cands = [], grays = new Map();
    const grayRefs = group => { if (!grays.has(group)) grays.set(group, group.map(r => ({ ...r, feature: r.feature.gray }))); return grays.get(group); };
    for (const b of slots) {
      const px = b.width / b.kw, py = b.height / b.kh;          // pitch inside this blob
      for (const [key, group] of shapes) {
        const [w, h] = key.split('x').map(Number);
        if (w > b.kw || h > b.kh) continue;
        for (let j = 0; j + h <= b.kh; j++) for (let i = 0; i + w <= b.kw; i++) {
          const x0 = b.x + i * px, y0 = b.y + j * py, cw = w * px, ch = h * py;
          // thin art (staves, wands) covers too few coarse blocks for the quick pre-filter;
          // there are only a few dozen of them, so compare with all
          const thin = w === 1 && h >= 3;
          const cell0 = sample(src, x0, y0, cw, ch);
          const find = (refs, prep, contrast, grayed) => {
            const tiny = tinyBlocks(prep(cell0));
            const top = thin ? refs.map((_, i) => ({ i })) : topK(refs, r => tinyScore(tiny, r.feature), grayed ? 30 : 8); // without colour many icons look alike
            // nothing alike even roughly: most placements in a full inventory end here
            if (!thin && (!top.length || top[0].v < 0.4)) return false;
            let best = null;
            const tryAt = (x, y, ww) => {
              const hh = ww * ch / cw, r = bestOf(prep(sample(src, x, y, ww, hh)), refs, top, contrast, maxBgLum);
              if (r && (!best || r.s > best.s)) best = { ...r, x, y, ww, hh };
            };
            const jx = Math.max(1, Math.round(px * 0.06)), jy = Math.max(1, Math.round(py * 0.06));
            const around = sc => { for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) tryAt(x0 + cw * (1 - sc) / 2 + dx * jx, y0 + ch * (1 - sc) / 2 + dy * jy, cw * sc); };
            around(1);
            if (!best || best.s < 0.45) return false;
            around(0.94); around(1.06);
            // the score drops ~0.1 per pixel, so finish with 1 px steps
            if (best.s >= 0.6) for (let n = 0; n < 2; n++) { const b = best; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) tryAt(b.x + dx, b.y + dy, b.ww); }
            // thin items: a clear lead over every other item of the shape is as good as a high score
            const clear = thin && !grayed && best.s >= (opts.exact ? 0.76 : 0.8) && best.s - (best.rival ? best.rival.s : 0) >= 0.15;
            // brightness alone fits a wrong item more easily, so ask for more
            if (best && (clear || best.s >= (grayed ? 0.85 : thr + smallIconPenalty(group[best.i]) * 0.6))) {
              cands.push({ grayed, x: best.x, y: best.y, size: best.ww, width: best.ww, height: best.hh, ref: group[best.i], score: best.s + 0.03, rawScore: best.s,
                bgLum: best.bgLum, ambiguous: !!best.rival && best.s - best.rival.s < (grayed ? 0.08 : 0.03), slot: true });
              return true;
            }
            return false;
          };
          // a dimmed colourless picture must not pass for an item that is grey by itself: those are brighter
          const maybeGray = !!opts.grayed && isGrayed(cell0);
          if (!find(group, c => c, maybeGray ? 0.75 : minContrast, false) && maybeGray) find(grayRefs(group), toGray, 0.3, true);
        }
      }
    }
    return cands;
  }

  root.StashScan = { buildRefs, detectItems, loadImage, candidateSpots };
})(window);

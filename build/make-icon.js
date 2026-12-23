// Generates build/icon.png (512x512) and src/renderer/icon.png without extra dependencies.
const zlib = require('zlib'), fs = require('fs'), path = require('path');
// Seer: a golden eye whose pupil is a rune-like diamond, with rays above and below.
// Coordinates are -1..1 (y down). Returns [r, g, b] or null (transparent).
function pixel(x, y) {
  const r = Math.hypot(x, y);
  if (r > 0.96) return null;
  if (r > 0.87) { const t = 0.5 - y / 2; return [150 + 70 * t, 105 + 60 * t, 45 + 40 * t]; } // rim
  // eye outline: overlap of two circles
  const lens = grow => Math.max(Math.hypot(x, y - 0.42), Math.hypot(x, y + 0.42)) - 0.84 - grow;
  if (lens(0) > 0) {
    if (lens(0.075) <= 0) return [226, 178, 88];                                      // eyelids
    const a = Math.abs(Math.atan2(x, Math.abs(y))), n = Math.round(a / 0.42);         // rays
    if (n <= 1 && Math.abs(a - n * 0.42) * r < 0.032 && r > (n ? 0.62 : 0.6) && r < (n ? 0.75 : 0.79)) return [226, 178, 88];
    const t = 1 - r; return [24 + 34 * t, 18 + 20 * t, 30 + 40 * t];                  // dark background
  }
  if (r < 0.36) {
    if (Math.abs(x) / 0.12 + Math.abs(y) / 0.3 < 1) return [20, 14, 24];              // pupil
    if (r > 0.315) return [120, 72, 20];
    const t = 1 - r / 0.36; return [226 + 29 * t, 150 + 80 * t, 40 + 80 * t];         // iris
  }
  return [16, 12, 20];
}

function png(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size), q = 4; // q x q samples per pixel
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let j = 0; j < q; j++) for (let i = 0; i < q; i++) {
      const c = pixel((x + (i + 0.5) / q) / size * 2 - 1, (y + (j + 0.5) / q) / size * 2 - 1);
      if (c) { r += c[0]; g += c[1]; b += c[2]; n++; }
    }
    const o = y * (size * 4 + 1) + 1 + x * 4;
    if (n) { raw[o] = r / n; raw[o + 1] = g / n; raw[o + 2] = b / n; raw[o + 3] = 255 * n / (q * q); }
  }
  const crcT = Array.from({ length: 256 }, (_, n) => { let k = n; for (let i = 0; i < 8; i++) k = k & 1 ? 0xedb88320 ^ (k >>> 1) : k >>> 1; return k >>> 0; });
  const crc = buf => { let k = 0xffffffff; for (const v of buf) k = crcT[(k ^ v) & 255] ^ (k >>> 8); return (k ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const l = Buffer.alloc(4); l.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const cb = Buffer.alloc(4); cb.writeUInt32BE(crc(td)); return Buffer.concat([l, td, cb]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
fs.writeFileSync(path.join(__dirname, 'icon.png'), png(512));
fs.writeFileSync(path.join(__dirname, '..', 'src', 'renderer', 'icon.png'), png(64));
if (process.argv[2]) fs.writeFileSync(process.argv[2], png(+process.argv[3] || 16)); // preview

'use strict';
// Cursor position in DIP. On Linux Electron updates it only while the cursor is over its own windows,
// never over the game, so there the X server is asked directly (QueryPointer, read-only).
const net = require('net'), fs = require('fs'), os = require('os'), path = require('path');

const pad4 = n => (n + 3) & ~3;

// ":1", "unix:1.0" → { number: 1 }; remote displays are not supported
function parseDisplay(display) {
  const m = /^(?:unix)?:(\d+)(?:\.\d+)?$/.exec(display || '');
  return m ? { number: +m[1] } : null;
}

// Xauthority file: family(2), then length-prefixed address, display number, scheme name and data
function findCookie(buf, number, host) {
  let at = 0, any = null;
  const field = () => { const n = buf.readUInt16BE(at); const v = buf.subarray(at + 2, at + 2 + n); at += 2 + n; return v; };
  while (at + 10 <= buf.length) {
    const family = buf.readUInt16BE(at); at += 2;
    const [address, num, name, data] = [field(), field(), field(), field()];
    if (name.toString() !== 'MIT-MAGIC-COOKIE-1' || (num.length && num.toString() !== String(number))) continue;
    if (family === 256 && address.toString() === host) return data;
    any = any || data;
  }
  return any;
}

function setupRequest(cookie) {
  const name = Buffer.from(cookie ? 'MIT-MAGIC-COOKIE-1' : ''), data = cookie || Buffer.alloc(0);
  const b = Buffer.alloc(12 + pad4(name.length) + pad4(data.length));
  b.write('l'); b.writeUInt16LE(11, 2); b.writeUInt16LE(name.length, 6); b.writeUInt16LE(data.length, 8);
  name.copy(b, 12); data.copy(b, 12 + pad4(name.length));
  return b;
}

// Root window of the first screen, from the setup reply
function rootWindow(reply) {
  const vendor = reply.readUInt16LE(24), formats = reply[29];
  return reply.readUInt32LE(40 + pad4(vendor) + formats * 8);
}

// Calls onPoint({x, y}) (physical pixels) every `ms`; onEnd when the connection is lost or refused.
function watchPointer(env, ms, onPoint, onEnd) {
  const d = parseDisplay(env.DISPLAY);
  if (!d) return onEnd('no local DISPLAY');
  let cookie = null;
  try { cookie = findCookie(fs.readFileSync(env.XAUTHORITY || path.join(os.homedir(), '.Xauthority')), d.number, os.hostname()); } catch {}
  let buf = Buffer.alloc(0), query = null, timer = null;
  const sock = net.connect(`/tmp/.X11-unix/X${d.number}`, () => sock.write(setupRequest(cookie)));
  sock.on('data', chunk => {
    buf = Buffer.concat([buf, chunk]);
    if (!query) {
      if (buf.length < 8) return;
      const size = 8 + buf.readUInt16LE(6) * 4;
      if (buf.length < size) return;
      if (buf[0] !== 1) { sock.destroy(new Error('X server refused the connection')); return; }
      query = Buffer.from([38, 0, 2, 0, 0, 0, 0, 0]);
      query.writeUInt32LE(rootWindow(buf), 4);
      buf = buf.subarray(size);
      sock.write(query);
      timer = setInterval(() => sock.write(query), ms);
    }
    for (; buf.length >= 32; buf = buf.subarray(32)) if (buf[0] === 1) onPoint({ x: buf.readInt16LE(16), y: buf.readInt16LE(18) });
  });
  let error = '';
  sock.on('error', e => { error = e.message; });
  sock.on('close', () => { clearInterval(timer); onEnd(error || 'closed'); });
}

let last = null;
function startCursor(log) {
  if (process.platform === 'linux') watchPointer(process.env, 60, p => { last = p; }, why => { last = null; log('X cursor:', why); });
}
function cursorPoint() {
  const { screen } = require('electron');
  return last ? screen.screenToDipPoint(last) : screen.getCursorScreenPoint();
}

module.exports = { startCursor, cursorPoint, parseDisplay, findCookie, setupRequest, rootWindow };

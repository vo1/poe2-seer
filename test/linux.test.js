'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { x11Args, isGameWindow, isBlack, useXWayland, isWayland, X11_FLAG } = require('../src/linux');

test('restarts through XWayland only in a Wayland session on Linux', () => {
  const wl = { XDG_SESSION_TYPE: 'wayland' };
  assert.deepStrictEqual(x11Args('linux', wl, ['.']), ['.', X11_FLAG]);
  assert.strictEqual(x11Args('linux', wl, ['.', X11_FLAG]), null, 'no restart loop');
  assert.strictEqual(x11Args('linux', wl, ['--ozone-platform=wayland']), null, 'the user chose');
  assert.strictEqual(x11Args('linux', { XDG_SESSION_TYPE: 'x11' }, ['.']), null);
  assert.strictEqual(x11Args('win32', wl, ['.']), null);
});
test('the session type is hidden from Chromium but remembered', () => {
  const env = { XDG_SESSION_TYPE: 'wayland', WAYLAND_DISPLAY: 'wayland-0' };
  useXWayland(env, ['.', X11_FLAG]);
  assert.strictEqual(env.XDG_SESSION_TYPE, 'x11');
  assert.ok(!('WAYLAND_DISPLAY' in env) && isWayland(env));
  const own = { XDG_SESSION_TYPE: 'wayland' };
  useXWayland(own, ['--ozone-platform=wayland']);
  assert.strictEqual(own.XDG_SESSION_TYPE, 'wayland');
});
test('game window and empty picture', () => {
  assert.ok(isGameWindow('Path of Exile 2') && isGameWindow('Path of Exile'));
  assert.ok(!isGameWindow('Path of Exile 2 Wiki - Browser'));
  assert.ok(!isGameWindow('Trade - Path of Exile') && !isGameWindow('Seer'));
  assert.ok(isBlack(Buffer.from([0, 0, 0, 255, 0, 0, 0, 255])));
  assert.ok(!isBlack(Buffer.from([0, 0, 0, 255, 0, 90, 0, 255])));
});

const { parseDisplay, findCookie, setupRequest } = require('../src/cursor');
test('X server address and cookie', () => {
  assert.deepStrictEqual(parseDisplay(':1.0'), { number: 1 });
  assert.strictEqual(parseDisplay('host:1'), null);
  const f = s => { const b = Buffer.from(s), n = Buffer.alloc(2); n.writeUInt16BE(b.length); return Buffer.concat([n, b]); };
  const entry = (host, num, data) => Buffer.concat([Buffer.from([1, 0]), f(host), f(num), f('MIT-MAGIC-COOKIE-1'), f(data)]);
  const file = Buffer.concat([entry('pc', '0', 'cookie-for-0....'), entry('other', '1', 'cookie-other....'), entry('pc', '1', 'cookie-for-1....')]);
  assert.strictEqual(findCookie(file, 1, 'pc').toString(), 'cookie-for-1....');
  assert.strictEqual(findCookie(file, 7, 'pc'), null);
  assert.strictEqual(setupRequest(Buffer.alloc(16)).length, 12 + 20 + 16);
});

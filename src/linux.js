'use strict';
// Linux specifics. Native Wayland does not let a program place its window over another one and asks
// for permission on every screenshot. The game itself (Proton) is an X11 window even in a Wayland
// session, so Seer runs through XWayland as well and photographs just the game's window.

const X11_FLAG = '--ozone-platform=x11';
const MARK = 'SEER_XWAYLAND'; // remembers the real session type after useXWayland has hidden it

const isWayland = (env = process.env) => !!env[MARK] || env.XDG_SESSION_TYPE === 'wayland' || !!env.WAYLAND_DISPLAY;

// Command line to restart with, or null when nothing has to change.
// Chromium picks its windowing system before our code runs, so a flag set from here would be too late.
function x11Args(platform, env, argv) {
  if (platform !== 'linux' || !isWayland(env)) return null;
  if (argv.some(a => a.startsWith('--ozone-platform='))) return null;
  return [...argv, X11_FLAG];
}

// Chromium's screen capture looks at these variables, not at the flag: with them it would ask the
// desktop portal for permission instead of reading the X11 window.
function useXWayland(env, argv) {
  if (!isWayland(env) || argv.some(a => a.startsWith('--ozone-platform=') && a !== X11_FLAG)) return;
  env[MARK] = '1';
  env.XDG_SESSION_TYPE = 'x11';
  delete env.WAYLAND_DISPLAY;
}

// Returns true when the app is restarting and must not go on.
function restartOnX11(app) {
  const args = x11Args(process.platform, process.env, process.argv.slice(1));
  if (process.platform === 'linux') useXWayland(process.env, process.argv); // a restarted copy inherits it
  if (!args) return false;
  // an AppImage has to be started by its own file: execPath points into a mount that goes away
  app.relaunch({ args, ...(process.env.APPIMAGE ? { execPath: process.env.APPIMAGE } : {}) });
  app.exit(0);
  return true;
}

const isGameWindow = name => /^path of exile( 2)?$/i.test((name || '').trim());

// XWayland gives a black picture instead of an error when there is nothing to show.
function isBlack(bitmap) {
  for (let i = 0; i < bitmap.length; i += 4) if (bitmap[i] > 8 || bitmap[i + 1] > 8 || bitmap[i + 2] > 8) return false;
  return true;
}

module.exports = { isWayland, x11Args, useXWayland, restartOnX11, isGameWindow, isBlack, X11_FLAG };

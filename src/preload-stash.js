'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('stash', {
  // labels window
  onScan: cb => ipcRenderer.on('stash:scan', (_e, data) => cb(data)),
  onStatus: cb => ipcRenderer.on('stash:status', (_e, data) => cb(data)),
  onCursor: cb => ipcRenderer.on('stash:cursor', (_e, p) => cb(p)),
  done: summary => ipcRenderer.send('stash:done', summary),
  grabMouse: on => ipcRenderer.send('stash:mouse', !!on),
  saveSummaryPos: pos => ipcRenderer.send('stash:summaryPos', pos),
  // calibration window
  onCalibrate: cb => ipcRenderer.on('stash:calibrate', (_e, data) => cb(data)),
  saveCalibration: grid => ipcRenderer.send('stash:calibrated', grid),
  cancelCalibration: () => ipcRenderer.send('stash:calibrated', null),
});

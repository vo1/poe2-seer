const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('selftest', {
  onRun: cb => ipcRenderer.on('run', (_e, d) => cb(d)),
  result: r => ipcRenderer.send('result', r),
});

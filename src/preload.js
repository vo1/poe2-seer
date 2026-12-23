'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('overlay', {
  init: () => ipcRenderer.invoke('init'),
  saveSettings: patch => ipcRenderer.send('settings', patch),
  search: opts => ipcRenderer.send('search', opts),
  openUrl: url => ipcRenderer.send('open-url', url),
  copy: text => ipcRenderer.send('copy', text),
  hide: () => ipcRenderer.send('hide'),
  clearChecked: () => ipcRenderer.send('checked:clear'),
  removeChecked: key => ipcRenderer.send('checked:remove', key),
  on: (channel, cb) => {
    if (['item', 'search:start', 'search:result', 'search:error', 'search:wait', 'checked', 'language'].includes(channel)) {
      ipcRenderer.on(channel, (_e, data) => cb(data));
    }
  },
});

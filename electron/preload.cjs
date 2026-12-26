const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('museDesktop', {
  isElectron: true,
  openAccountLogin: (payload) => ipcRenderer.invoke('muse:open-account-login', payload),
});

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('museDesktop', {
  isElectron: true,
  openAccountLogin: (payload) => ipcRenderer.invoke('muse:open-account-login', payload),
  checkForUpdates: () => ipcRenderer.invoke('muse:check-update'),
  downloadUpdate: () => ipcRenderer.invoke('muse:download-update'),
  installUpdate: () => ipcRenderer.invoke('muse:install-update'),
  openExternal: (url) => ipcRenderer.invoke('muse:open-external', url),
  onUpdateStatus: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('muse:update-status', handler);
    return () => ipcRenderer.removeListener('muse:update-status', handler);
  },
});

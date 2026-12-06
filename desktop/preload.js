const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('qsDesktop', {
  check: () => ipcRenderer.invoke('cc:check'),
  plan: (p) => ipcRenderer.invoke('cc:plan', p)
});

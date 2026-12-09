const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('qsDesktop', {
  check: () => ipcRenderer.invoke('cc:check'),
  plan: (p) => ipcRenderer.invoke('cc:plan', p),
  stockSearch: (p) => ipcRenderer.invoke('stock:search', p),
  stockDownload: (p) => ipcRenderer.invoke('stock:download', p),
  openMediaFolder: () => ipcRenderer.invoke('stock:openFolder'),
  onStockProgress: (cb) => { const h = (_e, d) => cb(d); ipcRenderer.on('stock:progress', h); return () => ipcRenderer.removeListener('stock:progress', h); }
});

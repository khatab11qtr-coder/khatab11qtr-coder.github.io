const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const cc = require('./cc');

function fromOurPage(e) { return e.senderFrame && String(e.senderFrame.url).startsWith('file://'); }
ipcMain.handle('cc:check', async (e) => { if (!fromOurPage(e)) throw new Error('غير مسموح'); return cc.check(); });
ipcMain.handle('cc:plan', async (e, p) => {
  if (!fromOurPage(e)) throw new Error('غير مسموح');
  try { return { ok: true, text: await cc.plan(p || {}) }; }
  catch (err) { return { ok: false, error: err.message }; }
});

function createWindow() {
  const win = new BrowserWindow({
    width: 1500, height: 950, backgroundColor: '#070b14', autoHideMenuBar: true,
    title: 'استوديو النور',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, autoplayPolicy: 'no-user-gesture-required' }
  });
  win.loadFile(path.join(__dirname, 'www', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
}
app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());

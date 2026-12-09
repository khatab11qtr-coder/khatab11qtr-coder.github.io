const { app, BrowserWindow, ipcMain, shell, protocol, net } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');
const cc = require('./cc');
const stock = require('./stock');

// الصفحة والوسائط تُخدَم من نفس الأصل app:// حتى لا "تتلوّث" لوحة الرسم ويعمل التصدير مع الفيديوهات المنزّلة
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
const WWW = path.join(__dirname, 'www');
const mediaDir = () => path.join(app.getPath('videos'), 'Quran Studio');

function serve(req) {
  const u = new URL(req.url);
  const base = u.host === 'studio' ? WWW : u.host === 'media' ? mediaDir() : null;
  if (!base) return new Response('not found', { status: 404 });
  const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '') || 'index.html';
  const root = path.resolve(base), file = path.resolve(root, rel);
  if (!file.startsWith(root + path.sep)) return new Response('forbidden', { status: 403 });
  return net.fetch(pathToFileURL(file).toString(), { headers: req.headers });
}

function fromOurPage(e) { return e.senderFrame && String(e.senderFrame.url).startsWith('app://studio/'); }
const guard = (fn) => async (e, p) => { if (!fromOurPage(e)) throw new Error('غير مسموح'); try { return { ok: true, ...(await fn(e, p || {})) }; } catch (err) { return { ok: false, error: err.message }; } };

ipcMain.handle('cc:check', async (e) => { if (!fromOurPage(e)) throw new Error('غير مسموح'); return cc.check(); });
ipcMain.handle('cc:plan', guard(async (e, p) => ({ text: await cc.plan(p) })));
ipcMain.handle('stock:search', guard(async (e, p) => ({ items: await stock.search(p) })));
ipcMain.handle('stock:download', guard(async (e, p) => {
  const f = await stock.download(p, mediaDir(), (got, total) => { if (!e.sender.isDestroyed()) e.sender.send('stock:progress', { id: p.id, got, total }); });
  return { url: 'app://media/' + encodeURIComponent(path.basename(f)), path: f };
}));
ipcMain.handle('stock:openFolder', guard(async () => { await shell.openPath(mediaDir()); return {}; }));

function createWindow() {
  const win = new BrowserWindow({
    width: 1500, height: 950, backgroundColor: '#070b14', autoHideMenuBar: true,
    title: 'استوديو النور',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, autoplayPolicy: 'no-user-gesture-required' }
  });
  win.loadURL('app://studio/index.html');
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
}
app.whenReady().then(() => { protocol.handle('app', serve); createWindow(); });
app.on('window-all-closed', () => app.quit());

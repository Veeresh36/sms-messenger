import { app, BrowserWindow, ipcMain, shell } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sendSms } from '../server/sms.js';
import { checkForUpdate, downloadAndInstallUpdate } from './updater.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function createWindow() {
  const win = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 820,
    minHeight: 600,
    autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    title: 'Message Sender',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Open external links (like sms-gate.app) in the user's default browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

ipcMain.handle('send-sms', async (_event, payload) => {
  try {
    const result = await sendSms(process.env, payload);
    return { ok: true, ...result };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('get-version', () => app.getVersion());

ipcMain.handle('check-update', async () => {
  try {
    return { ok: true, ...(await checkForUpdate(app.getVersion())) };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('install-update', async (event, downloadUrl) => {
  try {
    return await downloadAndInstallUpdate(
      downloadUrl,
      (progress) => event.sender.send('update-progress', progress),
      app
    );
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

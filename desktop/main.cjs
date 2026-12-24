/* Malaya Voda desktop shell. Loads the bundled single-file build (dist/index.html)
   over file:// — no server, no network, and saves live in the app's profile. */
'use strict';

const { app, BrowserWindow, Menu, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

app.setName('Малая вода');

function resolveIndex() {
  const candidates = [
    path.join(__dirname, '..', 'dist', 'index.html'),
    path.join(app.getAppPath(), 'dist', 'index.html'),
    path.join(process.resourcesPath || '', 'app', 'dist', 'index.html'),
    path.join(__dirname, 'renderer', 'index.html'),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) || candidates[0];
}

let window = null;

function createWindow() {
  window = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    title: 'Малая вода',
    backgroundColor: '#17131d',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  window.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith('file://')) return;
    event.preventDefault();
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
  });

  window.webContents.on('will-attach-webview', (event) => event.preventDefault());

  const index = resolveIndex();
  window.loadFile(index).catch((error) => {
    console.error('Failed to load the game:', error);
    window.webContents.executeJavaScript(
      `document.body.innerHTML = '<main style="background:#17131d;color:#eee4c6;font-family:sans-serif;padding:2rem">Не удалось открыть игру. Проверьте, что файл index.html есть в папке dist.</main>'`,
    );
  });

  if (process.env.MALAYA_DEV === '1') window.webContents.openDevTools({ mode: 'detach' });

  window.on('closed', () => {
    window = null;
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (window) {
      if (window.isMinimized()) window.restore();
      window.focus();
    }
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}

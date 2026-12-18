'use strict';

const { app, BrowserWindow, Menu, protocol, session, screen, dialog } = require('electron');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { productName } = require('./package.json');

const address = 'midnight://game/PLAY3.html';
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
};
const policy = [
  "default-src 'none'", "script-src 'self'", "style-src 'self'", "font-src 'self'",
  "img-src 'self' data:", 'media-src blob:', "frame-ancestors 'none'", "base-uri 'none'",
].join('; ');

app.setName(productName);
app.setAppUserModelId('MidnightIII.Game');
// A stable, secure origin keeps IndexedDB and localStorage across portable folder moves.
protocol.registerSchemesAsPrivileged([
  { scheme: 'midnight', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

async function localResource(request) {
  const { host, pathname } = new URL(request.url);
  const allowed = /^\/(PLAY3\.html|(?:assets|src|styles)\/[a-zA-Z0-9._/-]+)$/.test(pathname);
  const type = mime[path.extname(pathname)];
  if (host !== 'game' || !allowed || pathname.includes('..') || !type) return new Response(null, { status: 404 });
  try {
    const data = await readFile(path.join(__dirname, pathname));
    return new Response(data, {
      headers: { 'Content-Type': type, 'Content-Security-Policy': policy, 'X-Content-Type-Options': 'nosniff' },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}

async function launch() {
  const local = session.defaultSession;
  local.protocol.handle('midnight', localResource);
  local.setPermissionCheckHandler((_, permission) => permission === 'fullscreen');
  local.setPermissionRequestHandler((_, permission, reply) => reply(permission === 'fullscreen'));
  local.webRequest.onBeforeRequest(({ url }, reply) => {
    reply({ cancel: !url.startsWith('midnight://game/') && !url.startsWith('blob:') && !url.startsWith('data:') });
  });
  Menu.setApplicationMenu(null);
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  const game = new BrowserWindow({
    title: productName,
    icon: path.join(__dirname, 'midnight.ico'),
    width: Math.min(1600, Math.round(width * 0.9)),
    height: Math.min(940, Math.round(height * 0.9)),
    minWidth: Math.min(width, 960),
    minHeight: Math.min(height, 600),
    center: true,
    show: false,
    backgroundColor: '#0c0c11',
    webPreferences: {
      sandbox: true,
      nodeIntegration: false,
      contextIsolation: true,
      devTools: false,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  const contents = game.webContents;
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  // Language changes and graphics context recovery reload the local entry point.
  const gamePages = new Set([address, address + '#ru', address + '#en']);
  contents.on('will-navigate', (event, url) => {
    if (!gamePages.has(event.url ?? url)) event.preventDefault();
  });
  game.on('page-title-updated', (event) => event.preventDefault());
  contents.on('before-input-event', (event, key) => {
    if (key.type !== 'keyDown' || key.isAutoRepeat) return;
    if (key.code !== 'F11' && !(key.alt && key.code === 'Enter')) return;
    event.preventDefault();
    game.setFullScreen(!game.isFullScreen());
  });
  app.on('second-instance', () => {
    if (game.isMinimized()) game.restore();
    game.focus();
  });
  game.once('ready-to-show', () => game.show());
  await game.loadURL(address);
}

if (app.requestSingleInstanceLock()) {
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(launch).catch((error) => {
    const message = app.getLocale().startsWith('ru') ? 'Ошибка запуска игры.' : 'The game could not start.';
    dialog.showErrorBox(productName, message + '\n' + error.message);
    app.exit(1);
  });
} else app.quit();

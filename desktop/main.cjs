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
  '.m4a': 'audio/mp4',
};
const policy = [
  "default-src 'none'", "script-src 'self'", "style-src 'self'", "font-src 'self'",
  "img-src 'self' data:", "media-src 'self' blob:", "frame-ancestors 'none'", "base-uri 'none'",
].join('; ');

app.setName(productName);
app.setAppUserModelId('MidnightIII.Game');
// A stable, secure origin keeps IndexedDB and localStorage across portable folder moves.
protocol.registerSchemesAsPrivileged([
  { scheme: 'midnight', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

// Chromium can seek to the MP4 index at the end of a track before decoding it.
function radioResource(track, range, headers) {
  const size = track.length;
  headers['Accept-Ranges'] = 'bytes';
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match || (!match[1] && !match[2])) {
    headers['Content-Length'] = size;
    return new Response(track, { headers });
  }
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (start > end) {
    headers['Content-Range'] = 'bytes */' + size;
    return new Response(null, { status: 416, headers });
  }
  headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + size;
  headers['Content-Length'] = end - start + 1;
  return new Response(track.subarray(start, end + 1), { status: 206, headers });
}

async function localResource(request) {
  const { host, pathname } = new URL(request.url);
  const allowed = /^\/(PLAY3\.html|(?:assets|src|styles)\/[a-zA-Z0-9._/-]+)$/.test(pathname);
  const type = mime[path.extname(pathname)];
  if (host !== 'game' || !allowed || pathname.includes('..') || !type) return new Response(null, { status: 404 });
  try {
    const data = await readFile(path.join(__dirname, pathname));
    const headers = { 'Content-Type': type, 'Content-Security-Policy': policy, 'X-Content-Type-Options': 'nosniff' };
    if (type === 'audio/mp4') return radioResource(data, request.headers.get('range'), headers);
    return new Response(data, { headers });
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

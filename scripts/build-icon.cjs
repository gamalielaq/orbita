const { app, BrowserWindow } = require('electron');
const { mkdirSync, writeFileSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
app.disableHardwareAcceleration();
app.setPath('userData', join(tmpdir(), 'orbita-icon-build'));
app.whenReady().then(async () => {
  // Reuse the existing header mark rather than introduce another brand.
  const header = readFileSync('src/renderer/app/layout/shell-header/shell-header.html', 'utf8');
  const shapes = header.match(/<circle[^>]*><\/circle>[\s\S]*?<ellipse[^>]*><\/ellipse>/)[0];
  const window = new BrowserWindow({ show: false, width: 256, height: 256, transparent: true, webPreferences: { offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false } });
  await window.loadURL('data:text/html,' + encodeURIComponent(`<body style="margin:0;background:transparent"><svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 24 24" fill="none" stroke="#5B9CF6" stroke-width="1.5">${shapes}</svg></body>`));
  await new Promise(resolve => setTimeout(resolve, 250));
  const image = await window.webContents.capturePage({ x: 0, y: 0, width: 256, height: 256 });
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  const pngs = sizes.map(size => image.resize({ width: size, height: size }).toPNG());
  const index = Buffer.alloc(6 + sizes.length * 16);
  index.writeUInt16LE(1, 2); index.writeUInt16LE(sizes.length, 4);
  let offset = index.length;
  sizes.forEach((size, i) => { const pos = 6 + i * 16; index[pos] = index[pos + 1] = size % 256; index.writeUInt16LE(1, pos + 4); index.writeUInt16LE(32, pos + 6); index.writeUInt32LE(pngs[i].length, pos + 8); index.writeUInt32LE(offset, pos + 12); offset += pngs[i].length; });
  mkdirSync('build', { recursive: true });
  writeFileSync('build/icon.ico', Buffer.concat([index, ...pngs]));
  writeFileSync('build/icon.png', image.toPNG());
  window.destroy(); app.quit();
}).catch(error => { console.error(error); app.exit(1); });

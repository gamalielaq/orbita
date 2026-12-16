import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { validateWorkspace } from '../src/core/persistence/workspace-store.cjs';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { app, BrowserWindow, nativeImage, protocol, session } from 'electron';
import { createWindow, loadUi, registerDesktopIpc, registerUiProtocol } from '../src/main/window.cjs';
import { registerTerminalIpc } from '../src/main/terminal-ipc.cjs';
import { registerWorkspaceIpc } from '../src/main/workspace-ipc.cjs';
import type { TerminalResult, TerminalState } from '../src/shared/terminal-api.js';

const root = resolve(__dirname, '../../..');
const output = join(root, process.env.ORBITA_TEST_DPI ? `dist/visual-dpi-${process.env.ORBITA_TEST_DPI}` : 'dist/visual');
app.commandLine.appendSwitch('force-device-scale-factor', process.env.ORBITA_TEST_DPI ?? '1');
// Electron replaces this list; retain the app's privileges when adding the isolated fixture scheme.
protocol.registerSchemesAsPrivileged([
  { scheme: 'workspace', privileges: { standard: true, secure: true } },
  { scheme: 'orbita-reference', privileges: { standard: true, secure: true } },
]);
app.on('window-all-closed', () => {});
const quote = JSON.stringify;

async function until(check: () => Promise<boolean>, name: string): Promise<void> {
  for (const end = Date.now() + 12000; Date.now() < end;) { if (await check()) return; await wait(40); }
  throw new Error(`No se verificó: ${name}`);
}

async function fonts(window: BrowserWindow): Promise<void> {
  const loaded = await window.webContents.executeJavaScript(`Promise.all([
    document.fonts.load('600 36px Sora'), document.fonts.load('400 13px Geist'), document.fonts.load('500 13px Geist'),
    document.fonts.load('400 12px "Geist Mono"'), document.fonts.load('400 18px "Material Symbols Outlined"')
  ]).then(groups=>document.fonts.ready.then(()=>groups.every(group=>group.length>0)))`);
  assert.equal(loaded, true, 'Fuentes locales cargadas, no fallback');
  await window.webContents.executeJavaScript('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
}

async function capture(window: BrowserWindow, name: string): Promise<Buffer> {
  const image = await window.webContents.capturePage();
  assert.equal(image.isEmpty(), false);
  await writeFile(join(output, name), image.toPNG());
  return image.toPNG();
}

function compare(expected: Buffer, actual: Buffer, region?: { x: number; y: number; width: number; height: number }) {
  let a = nativeImage.createFromBuffer(expected), b = nativeImage.createFromBuffer(actual);
  if (region) {
    const scale = a.getSize().width / 1440;
    const physical = { x: Math.round(region.x * scale), y: Math.round(region.y * scale), width: Math.round(region.width * scale), height: Math.round(region.height * scale) };
    a = a.crop(physical); b = b.crop(physical);
  }
  assert.deepEqual(a.getSize(), b.getSize());
  const { width, height } = a.getSize(), x = a.toBitmap(), y = b.toBitmap(), diff = Buffer.alloc(x.length);
  let different = 0, totalDelta = 0;
  for (let i = 0; i < x.length; i += 4) {
    const delta = Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2]));
    totalDelta += delta;
    if (delta > 8) { different++; diff[i + 2] = 255; diff[i + 3] = 255; }
  }
  return { width, height, changedPixels: different, changedPercent: different * 100 / (width * height), meanMaxChannelDelta: totalDelta / (width * height), diff: nativeImage.createFromBitmap(diff, { width, height }).toPNG() };
}

async function run(): Promise<void> {
  const profile = await mkdtemp(join(tmpdir(), 'orbita-visual-'));
  app.setPath('userData', profile);
  await mkdir(output, { recursive: true });
  await app.whenReady();
  session.defaultSession.enableNetworkEmulation({ offline: true });
  registerUiProtocol();
  const window = createWindow(false);
  window.setContentSize(1440, 900);
  window.webContents.setBackgroundThrottling(false);
  registerDesktopIpc(() => window);
  const terminal = registerTerminalIpc();
  terminal.allow(window.webContents, 'welcome');
  const workspace = registerWorkspaceIpc(profile, () => window);
  workspace.protectClose(window);
  const errors: string[] = [], external: string[] = [];
  window.webContents.on('console-message', e => { if (e.level === 'error') { errors.push(e.message); console.error(e.message); } });
  window.webContents.session.webRequest.onBeforeRequest((details, done) => {
    if (/^https?:/.test(details.url)) external.push(details.url);
    done({ cancel: /^https?:/.test(details.url) });
  });
  const js = <T,>(source: string): Promise<T> => window.webContents.executeJavaScript(source);
  const click = async (selector: string) => {
    await until(() => js(`Boolean(document.querySelector(${quote(selector)}))`), selector);
    await js(`document.querySelector(${quote(selector)}).click()`);
  };
  const sourceFiles = ['default_workspace', 'first_time_experience'];
  const originals = new Map<string, string>();
  for (const name of sourceFiles) originals.set(name, await readFile(join(root, 'docs/template', name, 'code.html'), 'utf8'));
  const fontCss = await readFile(join(root, 'src/renderer/styles/design-system/_fonts.scss'), 'utf8');
  const tokens: unknown = JSON.parse(await readFile(join(root, 'src/renderer/styles/design-system/tokens.json'), 'utf8'));
  if (!tokens || typeof tokens !== 'object') throw new Error('Invalid visual tokens');
  // Use the installed compiler, not a CDN. Preflight is deliberately enabled only in the isolated reference.
  const postcss: typeof import('postcss') = require('postcss');
  const tailwind: (config: unknown) => import('postcss').Plugin = require('tailwindcss');
  const referenceCss = (await postcss([tailwind({ darkMode: 'class', content: [...originals.values()].map(raw => ({ raw, extension: 'html' })), theme: { extend: tokens } })])
    .process('@tailwind base; @tailwind components; @tailwind utilities;', { from: undefined })).css;
  protocol.handle('orbita-reference', async request => {
    const url = new URL(request.url);
    if (url.host !== 'app' || request.method !== 'GET') return new Response(null, { status: 404 });
    if (url.pathname === '/reference.css') return new Response(fontCss + referenceCss, { headers: { 'Content-Type': 'text/css' } });
    const font = /^\/assets\/fonts\/([a-zA-Z0-9_-]+\.woff2)$/.exec(url.pathname);
    if (font) return new Response(await readFile(join(root, 'src/renderer/assets/fonts', font[1])), { headers: { 'Content-Type': 'font/woff2' } });
    const html = originals.get(url.pathname.slice(1));
    if (!html) return new Response(null, { status: 404 });
    const offline = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '').replace(/<link\b[^>]*>/g, '')
      .replace('</head>', '<link rel="stylesheet" href="/reference.css"></head>');
    return new Response(offline, { headers: { 'Content-Type': 'text/html', 'Content-Security-Policy': "default-src 'none'; style-src 'self' 'unsafe-inline'; font-src 'self'" } });
  });
  const reference = new BrowserWindow({ width: 1440, height: 900, useContentSize: true, frame: false, show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  // Windows may clamp constructor bounds to its work area at scaled DPI.
  reference.setContentSize(1440, 900);
  try {
    await loadUi(window, 'welcome');
    await until(() => js(`Boolean(document.querySelector('orbita-welcome')) && Boolean(document.querySelector('workspace-viewport:not([inert])'))`), 'bienvenida y workspace preparados');
    window.show(); window.focus(); window.webContents.focus();
    await fonts(window);
    const welcome = await capture(window, 'welcome-implemented.png');
    const geometryScript = `(() => {const section=document.querySelector('section'); return [...section.querySelectorAll('button, kbd'), section, section.lastElementChild].map(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {text:e.textContent.trim().slice(0,55),x:r.x,y:r.y,width:r.width,height:r.height,font:s.font,fontFamily:s.fontFamily,lineHeight:s.lineHeight,letterSpacing:s.letterSpacing}})})()`;
    const implementedGeometry: unknown = await js(geometryScript);
    const layout = await js<{ width: number; height: number; cardWidth: number; cards: number; overflow: boolean }>(`(() => {const r=document.querySelector('.welcome-card').getBoundingClientRect();return {width:innerWidth,height:innerHeight,cardWidth:r.width,cards:document.querySelectorAll('[data-welcome-action]').length,overflow:document.scrollingElement.scrollHeight>innerHeight}})()`);
    assert.equal(layout.width, 1440); assert.equal(layout.height, 900); assert.equal(layout.cardWidth, 640); assert.equal(layout.cards, 4); assert.equal(layout.overflow, false);
    assert.equal(terminal.count, 0);
    window.webContents.sendInputEvent({ type: 'mouseMove', x: 500, y: 440 });
    await until(() => js(`getComputedStyle(document.querySelector('[data-welcome-action="0"]')).borderTopColor === 'rgb(212, 140, 70)'`), 'hover exacto ocre').catch(async error => { console.error(await js(`({hover:document.querySelector('[data-welcome-action="0"]').matches(':hover'),border:getComputedStyle(document.querySelector('[data-welcome-action="0"]')).borderTopColor,hit:document.elementFromPoint(500,440)?.outerHTML.slice(0,200)})`)); throw error; });
    await capture(window, 'welcome-hover.png');
    window.webContents.sendInputEvent({ type: 'mouseMove', x: 2, y: 45 });
    await click('[data-welcome-action="0"]');
    await until(() => js(`document.querySelector('.shell-notice')?.textContent.includes('not available yet') ?? false`), 'función pendiente explícita');
    await click('[aria-label="Dismiss notice"]');
    await click('button[aria-label="Dismiss welcome"]');
    await until(() => js(`!document.querySelector('orbita-welcome')`), 'volver al workspace');
    await fonts(window);
    const shell = await capture(window, 'shell-implemented.png');
    const results: Record<string, unknown> = {};
    for (const name of sourceFiles) {
      await reference.loadURL(`orbita-reference://app/${name}`);
      await fonts(reference);
      await capture(reference, `${name}-original.png`);
      // Explicitly approved viewport correction; original source files are never modified.
      await reference.webContents.insertCSS('body > div { min-height: 100vh !important; }');
      await fonts(reference);
      const expected = await capture(reference, `${name}-viewport.png`);
      if (name === 'first_time_experience') await writeFile(join(output, 'welcome-geometry.json'), JSON.stringify({ implemented: implementedGeometry, reference: await reference.webContents.executeJavaScript(geometryScript) }, null, 2));
      const actual = name === 'first_time_experience' ? welcome : shell;
      const full = compare(expected, actual);
      const { diff, ...metrics } = full;
      await writeFile(join(output, `${name}-diff.png`), diff);
      if (name === 'first_time_experience') {
        const card = { x: 422, y: 280, width: 640, height: 380 };
        // The only content adaptation is the local-shell description. Full image metrics remain unmasked.
        const block = compare(expected, actual, card);
        const { diff: blockDiff, ...blockMetrics } = block;
        await writeFile(join(output, 'welcome-content-diff.png'), blockDiff);
        const upper = compare(expected, actual, { x: 422, y: 280, width: 640, height: 282 });
        const lower = compare(expected, actual, { x: 422, y: 582, width: 640, height: 78 });
        results[name] = { full: metrics, welcomeBlock: blockMetrics, unchangedContentPixels: upper.changedPixels + lower.changedPixels };
        assert.equal(upper.changedPixels + lower.changedPixels, 0, 'Contenido idéntico fuera de la descripción adaptada a Windows');
        assert.ok(block.changedPercent < 1, `Diferencia del bloque de bienvenida: ${block.changedPercent.toFixed(3)} %`);
      } else results[name] = { full: metrics, note: 'Spatial content is live, not the mock terminals from Stitch.' };
    }
    // Welcome is reversible without replacing the mounted workspace or restarting PTY.
    await click('[aria-label="Show welcome"]');
    await click('[data-welcome-action="2"]');
    await until(() => js(`document.querySelector('orbita-terminal-view')?.dataset.sessionId !== undefined`), 'terminal real desde bienvenida').catch(async error => {
      console.error(await js(`({welcome:!!document.querySelector('orbita-welcome'),loading:document.querySelector('workspace-viewport')?.hasAttribute('inert'),terminals:document.querySelectorAll('orbita-terminal-view').length,status:document.querySelector('.terminal-view-status')?.textContent})`)); throw error;
    });
    const id = await js<string>(`document.querySelector('orbita-terminal-view').dataset.sessionId`);
    const state = await js<TerminalResult<TerminalState>>(`window.desktop.terminal.getState(${quote(id)})`);
    assert.equal(state.ok, true);
    await fonts(window);
    await capture(window, 'workspace-terminal-implemented.png');
    await click('[aria-label="Show welcome"]');
    assert.equal(await js(`document.querySelector('orbita-terminal-view').dataset.sessionId`), id);
    assert.deepEqual(await js(`window.desktop.terminal.getState(${quote(id)})`), state);
    await click('button[aria-label="Dismiss welcome"]');
    assert.equal(await js(`document.querySelector('orbita-terminal-view').dataset.sessionId`), id);
    for (const size of [[800, 600], [420, 280]]) {
      window.setContentSize(size[0], size[1]); await wait(100);
      await click('[aria-label="Show welcome"]');
      assert.ok(await js(`document.scrollingElement.scrollWidth===innerWidth && document.scrollingElement.scrollHeight===innerHeight`));
      await capture(window, `welcome-${size[0]}x${size[1]}.png`);
      await click('button[aria-label="Dismiss welcome"]');
    }
    window.setContentSize(1440, 900);
    await js(`document.documentElement.classList.remove('dark')`); await fonts(window);
    await click('[aria-label="Show welcome"]');
    await capture(window, 'welcome-light.png');
    assert.equal(await js(`getComputedStyle(document.querySelector('orbita-welcome')).backgroundColor`), 'rgb(249, 250, 240)');
    assert.deepEqual(external, [], 'Cero solicitudes de red del renderer');
    assert.deepEqual(errors, [], 'Sin errores de renderer/CSP');
    assert.equal(await js(`typeof require`), 'undefined');
    assert.equal(await js(`typeof window.desktop.terminal.createSession`), 'function');
    await writeFile(join(output, 'results.json'), JSON.stringify({ platform: process.platform, versions: process.versions, dpr: process.env.ORBITA_TEST_DPI ?? '1', results,
      sourceHashes: Object.fromEntries([...originals].map(([name, text]) => [name, createHash('sha256').update(text).digest('hex')])),
      adaptations: ['viewport instead of 1024px minimum', 'native Windows caption controls', 'real metadata instead of mock accounts/agents', 'local shell instead of zsh'] }, null, 2));
    const closed = once(window, 'closed');
    window.close();
    await Promise.race([closed, wait(5000).then(() => { throw new Error('Cierre de bienvenida sin confirmar guardado'); })]);
    const saved = validateWorkspace(JSON.parse(await readFile(join(profile, 'workspace.json'), 'utf8')) as unknown);
    assert.equal(saved.windows.length, 1, 'La URL de bienvenida conserva el guardado final');
    console.log(`Visual: bienvenida, shell, fuentes offline, diff, hover, tema claro, tamaños compactos, PTY conservada y guardado al cerrar. Capturas: ${output}`);
    console.log(JSON.stringify(results));
  } finally {
    terminal.closeAll(); if (!window.isDestroyed()) window.destroy(); reference.destroy();
    await rm(profile, { recursive: true, force: true }).catch(() => {});
  }
}

const timeout = setTimeout(() => { console.error('Timeout visual'); app.exit(1); }, 120000);
void run().then(() => { clearTimeout(timeout); app.exit(0); }, error => { clearTimeout(timeout); console.error(error); app.exit(1); });

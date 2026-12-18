import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { app, session } from 'electron';
import { createWindow, loadUi, registerDesktopIpc, registerUiProtocol, uiOrigin } from '../src/main/window.cjs';
import { verifyCanvas } from './canvas-desktop.cjs';
import { createWindows, verifyWindows } from './windows-desktop.cjs';

const profile = mkdtempSync(join(tmpdir(), 'workspace-smoke-'));
app.setPath('userData', profile);
app.on('quit', () => {
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chromium may still hold profile files on Windows. */ }
});

const timeout = setTimeout(() => {
  console.error('La prueba de escritorio no terminó a tiempo.');
  app.exit(1);
}, 30_000);

async function run(): Promise<void> {
  await app.whenReady();
  session.defaultSession.enableNetworkEmulation({ offline: true });
  registerUiProtocol();
  const window = createWindow(false);
  registerDesktopIpc(() => window);
  const contents = window.webContents;
  contents.setBackgroundThrottling(false);
  const runtimeErrors: string[] = [];
  contents.on('console-message', (event) => {
    if (event.level === 'error') {
      runtimeErrors.push(event.message);
      console.error(`Renderer: ${event.message}`);
    }
  });
  await loadUi(window, 'demo');
  assert.equal(contents.mainFrame.origin, uiOrigin);
  const status = `Aplicación de escritorio · v${app.getVersion()}`;
  let text: unknown;
  // loadURL waits for page loading, not for Angular's asynchronous IPC response.
  for (let attempt = 0; attempt < 50; attempt++) {
    text = await contents.executeJavaScript('document.querySelector("[role=status]")?.textContent?.trim()');
    if (text === status) break;
    await delay(100);
  }
  assert.equal(text, status);
  const surface: unknown = await contents.executeJavaScript(`({
    require: typeof require,
    process: typeof process,
    ipcRenderer: typeof ipcRenderer,
    capabilities: Object.keys(window.desktop),
    clipboardCapabilities: Object.keys(window.desktop.clipboard),
    projectPanelOmitted: document.querySelector('oui-contextual-panel') === null,
    popupBlocked: window.open('about:blank') === null,
  })`);
  assert.deepEqual(surface, {
    require: 'undefined', process: 'undefined', ipcRenderer: 'undefined',
    capabilities: ['getVersion', 'clipboard', 'terminal', 'projects', 'workspace', 'settings'],
    clipboardCapabilities: ['readText', 'writeText'], projectPanelOmitted: true, popupBlocked: true,
  });

  window.show();
  async function assertLayout(state: string): Promise<void> {
    const checks: unknown = await contents.executeJavaScript(`new Promise(resolve => {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const rect = (selector) => document.querySelector(selector).getBoundingClientRect();
        const root = rect('workspace-root > application-shell');
        const title = rect('.shell-title');
        const activity = rect('.shell-activity');
        const viewport = rect('workspace-viewport > main');
        const status = rect('.shell-status');
        const page = document.scrollingElement;
        resolve({
          fullWindow: root.width === innerWidth && root.height === innerHeight,
          stackedBars: title.top === 0 && title.height === 48 && activity.top >= title.bottom && activity.bottom <= root.bottom &&
            (status.height === 0 || status.top >= viewport.top && status.bottom <= root.bottom),
          centralRegion: viewport.width > 0 && viewport.height > 0 && viewport.left === root.left && activity.width === 36 &&
            viewport.top === title.bottom && viewport.bottom === root.bottom && viewport.right === root.right,
          noPageOverflow: page.scrollWidth === page.clientWidth && page.scrollHeight === page.clientHeight,
        });
      }));
    })`);
    assert.deepEqual(checks, {
      fullWindow: true, stackedBars: true, centralRegion: true, noPageOverflow: true,
    }, state);
  }

  await assertLayout('Tamaño inicial');
  window.setContentSize(420, 280);
  await assertLayout('Ventana compacta');
  assert.deepEqual(window.getContentSize(), [420, 280]);

  contents.focus();
  let viewportHasFocus: unknown;
  // The new chrome has real keyboard-accessible buttons before the viewport.
  for (let attempt = 0; attempt < 40; attempt++) {
    contents.sendInputEvent({ type: 'keyDown', keyCode: 'Tab' });
    contents.sendInputEvent({ type: 'keyUp', keyCode: 'Tab' });
    await delay(30);
    viewportHasFocus = await contents.executeJavaScript(`document.activeElement.matches('.workspace-viewport:focus-visible') && getComputedStyle(document.activeElement).outlineStyle === 'solid'`);
    if (viewportHasFocus) break;
  }
  assert.equal(viewportHasFocus, true, 'Tab debe enfocar el viewport con indicador visible');

  const maximized = once(window, 'maximize');
  window.maximize();
  await maximized;
  assert.equal(window.isMaximized(), true);
  await assertLayout('Ventana maximizada');
  window.focus(); contents.focus();
  await createWindows(contents).catch((cause: unknown) => { throw new Error('Creación de ventanas', { cause }); });
  await verifyCanvas(contents).catch((cause: unknown) => { throw new Error('Navegación del lienzo', { cause }); });
  await verifyWindows(contents).catch((cause: unknown) => { throw new Error('Manipulación de ventanas', { cause }); });
  assert.deepEqual(runtimeErrors, [], 'Errores de ejecución en el renderer');

  console.log(`Prueba offline correcta en ${process.platform}/${process.arch}: Electron ${process.versions.electron}, Chromium ${process.versions.chrome}, Node ${process.versions.node}.`);
  console.log('Shell verificado: tamaño inicial, resize, maximizado, sin scroll global y foco visible por teclado.');
  console.log('Lienzo verificado: pan, ancla de zoom, controles, encuadre y coordenadas estables.');
  console.log('Ventanas verificadas: creación, foco, orden, drag, resize, contenido, cancelación y cierre.');
}

void run().then(() => {
  clearTimeout(timeout);
  app.exit(0);
}, (error: unknown) => {
  clearTimeout(timeout);
  console.error(error);
  app.exit(1);
});

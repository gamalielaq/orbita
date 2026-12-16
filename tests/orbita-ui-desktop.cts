import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { app, BrowserWindow } from 'electron';
import type { TerminalResult, TerminalState } from '../src/shared/terminal-api.js';

const profile = mkdtempSync(join(tmpdir(), 'orbita-ui-desktop-'));
app.setPath('userData', profile);
const created = once(app, 'browser-window-created');
process.argv.push('--workspace');
require('../src/main/index.cjs');
const report = resolve('dist/orbita-ui-validation');

async function until<T>(read: () => Promise<T>, check: (value: T) => boolean, label: string): Promise<T> {
  for (const end = Date.now() + 20000; Date.now() < end;) { const value = await read(); if (check(value)) return value; await delay(50); }
  throw new Error(`No se verificó: ${label}`);
}
async function run(): Promise<void> {
  const [, main] = await created as [unknown, BrowserWindow];
  await mkdir(report, { recursive: true });
  main.webContents.setBackgroundThrottling(false);
  if (main.webContents.isLoadingMainFrame() || !main.webContents.getURL()) await once(main.webContents, 'did-finish-load');
  const neutral = new BrowserWindow({ width: 1120, height: 820, show: true, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true, backgroundThrottling: false } });
  const errors: string[] = [];
  neutral.webContents.on('console-message', details => { if (details.level === 'error') errors.push(details.message); });
  await neutral.loadFile(resolve('dist/orbita-ui-consumer/browser/index.html'));
  const js = async <T,>(source: string): Promise<T> => {
    try { return await neutral.webContents.executeJavaScript(source) as T; }
    catch (error) { console.error('Neutral expression:', source, 'Renderer errors:', errors); throw error; }
  };
  const settle = () => js('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
  const click = (selector: string) => js(`document.querySelector(${JSON.stringify(selector)}).click()`);
  await until(() => js('!!document.querySelector("oui-contextual-panel section")'), Boolean, 'consumidor npm pack');
  assert.deepEqual(await js('[typeof require,typeof process]'), ['undefined', 'undefined']);
  await js('document.querySelector("#open").focus()'); await click('#open'); await settle();
  await until(() => js('document.querySelector("section.oui-panel").matches(":popover-open")'), Boolean, 'popover nativo');
  assert.equal(await js('document.activeElement.classList.contains("oui-panel")'), true);
  neutral.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Tab' }); neutral.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Tab' }); await settle();
  assert.equal(await js('document.activeElement.getAttribute("aria-label")'), 'Custom action');
  await js('document.querySelector("#outside").focus()');
  neutral.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); neutral.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' }); await settle();
  assert.equal(await js('document.querySelector(".oui-panel").matches(":popover-open")'), true, 'Escape fuera del panel no lo intercepta');
  assert.equal(await js(`(() => {const p=document.querySelector('.oui-panel'),r=p.getBoundingClientRect(),clip=document.querySelector('.clip').getBoundingClientRect();return r.bottom>clip.bottom&&p.contains(document.elementFromPoint(r.left+20,r.bottom-10))})()`), true, 'top layer escapa overflow y transform');
  const color = () => js<string>('getComputedStyle(document.querySelector(".oui-panel")).backgroundColor');
  assert.equal(await color(), 'rgb(255, 255, 255)');
  await js('document.documentElement.style.setProperty("--oui-surface","#ededed")'); assert.equal(await color(), 'rgb(237, 237, 237)');
  await js('document.querySelector("#theme-container").style.setProperty("--oui-surface","#123456")'); assert.equal(await color(), 'rgb(18, 52, 86)');
  await js('document.querySelector("#inspector").style.setProperty("--oui-panel-surface","#654321")'); assert.equal(await color(), 'rgb(101, 67, 33)');
  await js('document.querySelector("#inspector").style.removeProperty("--oui-panel-surface");document.querySelector("#theme-container").style.removeProperty("--oui-surface");document.querySelector("#bounds").style.setProperty("--oui-panel-surface","#010203");document.querySelector("#bounds").style.setProperty("--oui-panel-header-surface","#010203");document.querySelector("#theme-container").classList.add("oui-theme-neutral")');
  assert.equal(await color(), 'rgb(255, 255, 255)', 'stylesheet neutro instalado y restablece alias de un tema superior');
  assert.equal(await js('getComputedStyle(document.querySelector(".oui-panel-header")).backgroundColor'), 'rgb(255, 255, 255)');
  await click('#increment');
  await js('window.__draft=document.querySelector("#draft");window.__draft.focus()');
  await neutral.webContents.insertText('preserved draft'); await settle();
  await js('window.__draft.setSelectionRange(2,8)');
  await click('#dock'); await settle();
  assert.equal(await js('document.activeElement===window.__draft'), true);
  await click('#float'); await settle();
  assert.deepEqual(await js('[document.querySelector("#draft")===window.__draft,document.activeElement===window.__draft,window.__draft.value,window.__draft.selectionStart,window.__draft.selectionEnd,document.querySelector("#count").textContent,document.querySelector("#destroyed").textContent]'), [true, true, 'preserved draft', 2, 8, '1', '0']);
  const size = () => js<number>('document.querySelector(".oui-panel").getBoundingClientRect().width');
  const before = await size();
  const point = await js<{ x: number; y: number }>('(()=>{const r=document.querySelector("[role=separator]").getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}})()');
  neutral.webContents.sendInputEvent({ type: 'mouseDown', ...point, button: 'left', clickCount: 1 }); await settle();
  neutral.webContents.sendInputEvent({ type: 'mouseMove', x: point.x + 40, y: point.y, modifiers: ['leftbuttondown'] }); await settle();
  neutral.webContents.sendInputEvent({ type: 'mouseUp', x: point.x + 40, y: point.y, button: 'left', clickCount: 1 }); await settle();
  await until(size, value => value > before + 30, 'resize nativo por puntero');
  await js('document.querySelector("[role=separator]").focus()');
  neutral.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Home' }); neutral.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Home' }); await settle();
  assert.equal(await size(), 200);
  await js('window.__draft.focus()');
  neutral.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); neutral.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' }); await settle();
  assert.equal(await js('document.querySelector(".oui-panel").hidden'), true);
  assert.equal(await js('document.activeElement.id'), 'open');
  await click('#open'); await settle();
  assert.deepEqual(await js('[document.querySelector("#draft")===window.__draft,window.__draft.value,document.querySelector("#count").textContent,document.querySelector("#destroyed").textContent]'), [true, 'preserved draft', '1', '0']);
  await js('document.querySelector("[role=separator]").focus()');
  for (let i = 0; i < 15; i++) {
    neutral.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Right' });
    neutral.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Right' });
  }
  await settle(); assert.equal(await size(), 320, 'repetición rápida de teclado conserva todos los pasos');
  await writeFile(join(report, 'neutral.png'), (await neutral.webContents.capturePage()).toPNG());
  assert.deepEqual(errors, []);
  neutral.destroy();

  const ui = <T,>(source: string): Promise<T> => main.webContents.executeJavaScript(source);
  const mainSettle = () => ui('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
  await until(() => ui('!!document.querySelector("workspace-viewport:not([inert])")'), Boolean, 'workspace real');
  await ui(`document.querySelector('button[title="Nueva terminal"]').click()`);
  const id = await until(() => ui<string | null>('document.querySelector("orbita-terminal-view")?.dataset.sessionId ?? null'), Boolean, 'PTY real');
  const state = () => ui<TerminalResult<TerminalState>>(`window.desktop.terminal.getState(${JSON.stringify(id)})`);
  await until(() => ui('document.querySelector("orbita-terminal-view").innerText'), text => String(text).includes('❯') && String(text).includes('En ejecución'), 'prompt y layout final tras arranque');
  await mainSettle(); await delay(300);
  const initial = await state(); assert.equal(initial.ok, true); if (!initial.ok) throw new Error('PTY');
  const viewportWidth = () => ui<number>('document.querySelector(".workspace-viewport").getBoundingClientRect().width');
  const widthBefore = await viewportWidth();
  const camera = await ui('document.querySelector(".canvas-world").style.transform');
  await ui('document.querySelector("orbita-navigation-rail button[aria-label=Projects]").click()'); await mainSettle();
  assert.equal(await ui('document.querySelector("#orbita-project-panel section").matches(":popover-open")'), true);
  assert.equal(await viewportWidth(), widthBefore, 'flotante no reserva espacio');
  assert.equal(await ui('getComputedStyle(document.querySelector("#orbita-project-panel section")).backgroundColor'), 'rgb(30, 32, 26)');
  await writeFile(join(report, 'orbita-floating.png'), (await main.webContents.capturePage()).toPNG());
  await ui(`document.querySelector('button[aria-label="Pin panel"]').click()`); await mainSettle();
  assert.ok(await viewportWidth() < widthBefore - 300, 'Shell reserva columna anclada');
  assert.deepEqual(await ui(`(()=>{const p=getComputedStyle(document.querySelector('#orbita-project-panel section'));return [p.borderTopWidth,p.borderRightWidth,p.borderBottomWidth,p.borderLeftWidth]})()`), ['0px','1px','0px','0px']);
  assert.equal(await ui(`getComputedStyle(document.querySelector('#orbita-project-panel section > header')).backgroundColor`), 'rgb(30, 32, 26)');
  assert.equal(await ui('document.querySelector(".canvas-world").style.transform'), camera, 'panel no modifica cámara');
  const final = await state(); assert.equal(final.ok, true); if (!final.ok) throw new Error('PTY');
  assert.equal(final.value.id, initial.value.id); assert.equal(final.value.cols, initial.value.cols); assert.equal(final.value.rows, initial.value.rows);
  await writeFile(join(report, 'orbita-docked.png'), (await main.webContents.capturePage()).toPNG());
  main.setSize(400, 700);
  await until(() => ui<number[]>(`(()=>{const e=document.querySelector('#orbita-project-panel [role=separator]');return [Number(e.getAttribute('aria-valuemin')),Number(e.getAttribute('aria-valuenow')),Number(e.getAttribute('aria-valuemax'))]})()`), values => values[0] <= values[1] && values[1] <= values[2] && values[2] < 200, 'límites accesibles del Shell estrecho');
  main.setSize(1440, 900); await mainSettle();
  await ui(`document.querySelector('button[aria-label="Close panel"]').click()`); await mainSettle();
  assert.equal(await viewportWidth(), widthBefore);
  await ui(`document.querySelector('.spatial-window-close').click()`);
  await until(state, result => !result.ok && result.error.code === 'NOT_FOUND', 'cierre explícito de PTY propia');
  // Let the native ConPTY close notification drain before the Electron test process exits.
  await delay(1500);
  await writeFile(join(report, 'desktop.json'), JSON.stringify({ neutralPackedConsumer: true, nativeTopLayer: true, escapesClipping: true, globalContainerInstanceThemes: true, projectedStateIdentityAndFocusPreserved: true, nativePointerAndKeyboardResize: true, escapeAndReturnFocus: true, warmGraphiteConsumer: true, shellOwnsDockReservation: true, narrowShellResizeBounds: true, ptyIdAndGridPreserved: true, cameraPreserved: true, ownedPtyClosedBeforeExit: true, fixtureConsoleErrors: errors }, null, 2));
  console.log('Orbita UI: consumidor npm pack neutro, temas en tres niveles, top layer, foco/estado conservados, resize nativo y Shell Warm Graphite sin recrear PTY.');
  app.quit();
}
void run().catch(error => {
  console.error(error);
  for (const window of BrowserWindow.getAllWindows()) if (window.webContents.getURL().startsWith('file:')) window.destroy();
  app.once('will-quit', () => app.exit(1));
  app.quit();
});

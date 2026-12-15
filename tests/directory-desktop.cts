import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { app } from 'electron';
import { createWindow, loadUi, registerDesktopIpc, registerUiProtocol } from '../src/main/window.cjs';
import { registerTerminalIpc } from '../src/main/terminal-ipc.cjs';
import { registerWorkspaceIpc } from '../src/main/workspace-ipc.cjs';

const profile = mkdtempSync(join(tmpdir(), 'orbita-directory-'));
app.setPath('userData', profile);
const name = "Prueba [x] & 'á'";
mkdirSync(join(profile, name, 'Hija'), { recursive: true });
app.on('quit', () => { try { rmSync(profile, { recursive: true, force: true }); } catch {} });

async function until(check: () => Promise<boolean>, name: string, timeout = 9000) {
  for (const end = Date.now() + timeout; Date.now() < end;) { if (await check()) return; await wait(40); }
  throw new Error(`No se verificó: ${name}`);
}

async function run() {
  await app.whenReady();
  registerUiProtocol();
  const window = createWindow();
  const other = createWindow(false);
  registerDesktopIpc(() => window);
  const manager = registerTerminalIpc(async () => profile);
  registerWorkspaceIpc(profile, () => window);
  manager.allow(window.webContents, 'workspace');
  manager.allow(other.webContents, 'lab');
  const contents = window.webContents;
  const errors: string[] = [];
  contents.on('console-message', event => { if (event.level === 'error') errors.push(event.message); });
  const js = <T,>(source: string): Promise<T> => contents.executeJavaScript(source);
  const quote = JSON.stringify;
  const frame = (index: number) => `spatial-window-frame:nth-of-type(${index})`;
  const click = (selector: string) => js(`document.querySelector(${quote(selector)}).click()`);
  const path = (index: number) => js<string>(`Array.from(document.querySelectorAll(${quote(`${frame(index)} .directory-crumbs button`)})).at(-1)?.title ?? ''`);
  const id = (index: number) => js<string>(`document.querySelector(${quote(`${frame(index)} orbita-terminal-view`)}).dataset.sessionId`);
  const input = (index: number, command: string) => js<{ ok: boolean }>(`window.desktop.terminal.write(${quotePlaceholder(index)}, ${quote(command + '\r')})`);
  function quotePlaceholder(index: number): string { return `document.querySelector(${quote(`${frame(index)} orbita-terminal-view`)}).dataset.sessionId`; }
  const selectButton = (selector: string, text: string) => js(`Array.from(document.querySelectorAll(${quote(selector)})).find(b=>b.textContent.trim()===${quote(text)}).click()`);
  const settle = () => js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');

  try {
    await Promise.all([loadUi(window), loadUi(other, 'lab')]);
    window.focus();
    await until(() => js(`Boolean(document.querySelector('workspace-viewport:not([inert])'))`), 'workspace listo');
    await selectButton('.canvas-controls button', 'Directorio…');
    await until(() => js(`Array.from(document.querySelectorAll('.canvas-controls button')).some(b=>b.title===${quote(profile)})`), 'directorio inicial');
    await js(`window.directoryEpochs={};window.directoryTails={};void window.desktop.terminal.onData(({id,data})=>{
      const text=(window.directoryTails[id] ?? '')+data;
      for(const match of text.matchAll(/\x1b\]9781;([0-9a-f]{32});[A-Za-z0-9+/=]+\x07/g)) window.directoryEpochs[id]=match[1];
      window.directoryTails[id]=text.slice(-1200);
    })`);
    await click('button[title="Nueva terminal"]');
    await until(async () => (await path(1)).toLowerCase() === realpathSync(profile).toLowerCase(), 'breadcrumb inicial');
    const first = await id(1);
    assert.equal((await other.webContents.executeJavaScript(`window.desktop.terminal.listDirectories(${quote(first)},null,'')`)).error.code, 'NOT_AUTHORIZED');
    assert.equal((await js<{ error: { code: string } }>(`window.desktop.terminal.listDirectories(${quote(first)},'\\\\.\\C:','')`)).error.code, 'INVALID_CWD');
    await click(`${frame(1)} .directory-crumbs button:last-of-type`);
    await selectButton('.directory-menu button', 'Unidades');
    await until(() => js(`Array.from(document.querySelectorAll('.directory-entries button')).some(b=>/^[A-Z]:/.test(b.textContent))`), 'unidades del equipo');
    await click(`${frame(1)} .directory-crumbs button:last-of-type`);
    await until(() => js(`Boolean(document.querySelector('.directory-menu input'))`), 'explorador abierto');
    await js(`(() => {const input=document.querySelector('.directory-menu input');input.value='prueba';input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await until(() => js(`Array.from(document.querySelectorAll('.directory-entries button')).some(b=>b.textContent.includes(${quote(name)}))`), 'filtro por nombre');
    await js(`document.querySelector('.directory-menu input').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}))`);
    assert.ok(await js(`document.activeElement.matches('.directory-entries button')`));
    await click('.directory-entries button');
    await until(() => js(`Array.from(document.querySelectorAll('.directory-entries button')).some(b=>b.textContent.includes('Hija'))`), 'subcarpeta visible');
    assert.equal(await path(1), realpathSync(profile));
    await wait(650); // The command must still be accepted after PowerShell has already been idle.
    await selectButton('.directory-menu button', 'Ir a esta carpeta');
    await until(async () => (await path(1)).endsWith(name) || await js(`Boolean(document.querySelector('.directory-menu [role=status]'))`), 'confirmación del cambio');
    assert.ok((await path(1)).endsWith(name), await js<string>(`document.querySelector('.directory-menu [role=status]')?.textContent ?? 'sin actualización de ruta'`));
    await until(() => js(`!document.querySelector('.directory-menu') && document.activeElement.matches('.xterm-helper-textarea')`), 'foco devuelto tras confirmar');
    assert.equal((await input(1, 'cd Hija')).ok, true);
    await until(async () => (await path(1)).endsWith('\\Hija'), 'seguimiento de cd manual');
    await click('button[title="Nueva terminal"]');
    await until(async () => !!await path(2), 'segundo prompt').catch(async error => {
      console.error(await js(`Array.from(document.querySelectorAll('orbita-terminal-view')).map(v=>({status:v.querySelector('.terminal-view-status')?.textContent,epoch:!!window.directoryEpochs[v.dataset.sessionId],height:v.querySelector('.xterm')?.offsetHeight,view:v.querySelector('.xterm-rows')?.textContent.slice(0,4)}))`)); throw error;
    });
    assert.notEqual(await id(1), await id(2));
    assert.equal(await path(2), realpathSync(profile));
    const second = await id(2);
    await click(`${frame(2)} .directory-crumbs button:last-of-type`);
    await until(() => js(`Boolean(document.querySelector('.directory-menu input'))`), 'abrir antes de Escape');
    await js(`document.querySelector('.directory-menu input').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape', bubbles:true}))`);
    await until(() => js(`!document.querySelector('.directory-menu') && document.activeElement.matches('.xterm-helper-textarea')`), 'Escape y foco devuelto');
    const before = await js(`window.desktop.terminal.getState(${quote(second)})`);
    await click('button[title="Acercar"]'); await settle();
    assert.deepEqual(await js(`window.desktop.terminal.getState(${quote(second)})`), before);
    const epoch = await js<string>(`window.directoryEpochs[${quote(second)}]`);
    assert.match(epoch, /^[a-f0-9]{32}$/);
    assert.equal((await input(2, `node -e "console.log('BUSYORB');setTimeout(()=>{},2600)"`)).ok, true);
    await until(() => js(`document.querySelector(${quote(`${frame(2)} .xterm-rows`)}).textContent.includes('BUSYORB')`), 'CLI activo');
    const busy = await js<{ ok: boolean; error: { code: string } }>(`window.desktop.terminal.changeDirectory(${quote(second)},${quote(join(profile, name))},${quote(epoch)})`);
    assert.equal(busy.ok, false);
    assert.equal(busy.error.code, 'PROMPT_NOT_READY');
    await until(async () => (await path(2)) === realpathSync(profile), 'CLI no recibió cambio de directorio');
    assert.deepEqual(errors, []);
    console.log('Selector: PowerShell real, unidades, filtro, ruta literal, cd manual, foco, zoom, dos PTY, protección IPC y rechazo con CLI activo.');
  } finally { manager.closeAll(); window.destroy(); other.destroy(); }
}

const timeout = setTimeout(() => { console.error('Timeout de prueba de carpetas'); app.exit(1); }, 60_000);
void run().then(() => { clearTimeout(timeout); app.exit(0); }, error => { clearTimeout(timeout); console.error(error); app.exit(1); });

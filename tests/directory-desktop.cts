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
if (process.env.ORBITA_TEST_DPI) app.commandLine.appendSwitch('force-device-scale-factor', process.env.ORBITA_TEST_DPI);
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
  // Automated input/capture must progress even if another desktop window occludes the fixture.
  contents.setBackgroundThrottling(false);
  const errors: string[] = [];
  contents.on('console-message', event => { if (event.level === 'error') { errors.push(event.message); console.error(event.message); } if (event.level === 'warning') console.warn(event.message); });
  const js = <T,>(source: string): Promise<T> => contents.executeJavaScript(source);
  const quote = JSON.stringify;
  const frame = (index: number) => `spatial-window-frame:nth-of-type(${index})`;
  const click = async (selector: string) => {
    await until(() => js(`Boolean(document.querySelector(${quote(selector)}))`), `elemento disponible: ${selector}`);
    await js(`document.querySelector(${quote(selector)}).click()`);
  };
  const path = (index: number) => js<string>(`Array.from(document.querySelectorAll(${quote(`${frame(index)} .directory-crumbs button`)})).at(-1)?.title ?? ''`);
  const id = (index: number) => js<string>(`document.querySelector(${quote(`${frame(index)} orbita-terminal-view`)}).dataset.sessionId`);
  const input = (index: number, command: string) => js<{ ok: boolean }>(`window.desktop.terminal.write(${quotePlaceholder(index)}, ${quote(command + '\r')})`);
  function quotePlaceholder(index: number): string { return `document.querySelector(${quote(`${frame(index)} orbita-terminal-view`)}).dataset.sessionId`; }
  const selectButton = async (selector: string, text: string) => {
    await until(() => js(`Array.from(document.querySelectorAll(${quote(selector)})).some(b=>b.textContent.trim()===${quote(text)})`), `botón disponible: ${text}`);
    await js(`Array.from(document.querySelectorAll(${quote(selector)})).find(b=>b.textContent.trim()===${quote(text)}).click()`);
  };
  const settle = () => js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');

  try {
    window.maximize();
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
    await until(async () => (await path(1)).toLowerCase() === realpathSync(profile).toLowerCase(), 'breadcrumb inicial').catch(async error => {
      console.error(await js(`({actual:document.querySelector('.directory-crumbs button:last-of-type')?.title, metadata:Object.keys(window.directoryEpochs).length, height:document.querySelector('.xterm')?.offsetHeight, raw:JSON.stringify(Object.values(window.directoryTails)).slice(-450)})`)); throw error;
    });
    const first = await id(1);
    assert.equal((await other.webContents.executeJavaScript(`window.desktop.terminal.listDirectories(${quote(first)},null,'')`)).error.code, 'NOT_AUTHORIZED');
    assert.equal((await js<{ error: { code: string } }>(`window.desktop.terminal.listDirectories(${quote(first)},'\\\\.\\C:','')`)).error.code, 'INVALID_CWD');
    const browsingState = await js(`window.desktop.terminal.getState(${quote(first)})`);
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
    assert.equal(manager.count, 1);
    assert.ok(await js(`document.querySelector('.directory-location').textContent.startsWith('Explorando:')`));
    // Opening/filtering the overlay must not resize or replace the PTY.
    assert.deepEqual(await js(`window.desktop.terminal.getState(${quote(first)})`), browsingState);
    await wait(650); // The command must still be accepted after PowerShell has already been idle.
    await selectButton('.directory-menu button', 'Ir a esta carpeta');
    await until(async () => (await path(1)).endsWith(name) || await js(`Boolean(document.querySelector('.directory-menu [role=status]'))`), 'confirmación del cambio');
    assert.ok((await path(1)).endsWith(name), await js<string>(`document.querySelector('.directory-menu [role=status]')?.textContent ?? 'sin actualización de ruta'`));
    await until(() => js(`!document.querySelector('.directory-menu') && document.activeElement.matches('.xterm-helper-textarea')`), 'foco devuelto tras confirmar');
    assert.equal((await input(1, 'cd Hija')).ok, true);
    await until(async () => (await path(1)).endsWith('\\Hija'), 'seguimiento de cd manual');
    const deleted = join(profile, name, 'Hija', 'Borrable');
    mkdirSync(deleted);
    await click(`${frame(1)} .directory-crumbs button:last-of-type`);
    await until(() => js(`Array.from(document.querySelectorAll('.directory-entries button')).some(b=>b.title===${quote(deleted)})`), 'carpeta para probar eliminación');
    await click(`.directory-entries button[title=${quote(deleted)}]`);
    await until(() => js(`document.querySelector('.directory-menu footer button:last-child')?.disabled === false`), 'carpeta explorada');
    rmSync(deleted, { recursive: true });
    await selectButton('.directory-menu button', 'Ir a esta carpeta');
    await until(() => js(`document.querySelector('.directory-menu [role=status]')?.textContent.includes('directorio local') ?? false`), 'error visible al eliminar carpeta');
    assert.equal(await path(1), realpathSync(join(profile, name, 'Hija')));
    await selectButton('.directory-menu button', 'Cancelar');
    // Scrollback places the next real prompt near the bottom: menu must open upward.
    const oldEpoch = await js<string>(`window.directoryEpochs[${quote(first)}]`);
    await input(1, `1..25 | ForEach-Object { Write-Output ('SCROLLORB' + $_) }`);
    await until(() => js(`window.directoryEpochs[${quote(first)}] !== ${quote(oldEpoch)}`), 'prompt después de salida larga');
    await click(`${frame(1)} .directory-crumbs button:last-of-type`);
    await until(() => js(`Boolean(document.querySelector('.directory-menu.above'))`), 'selector abre hacia arriba');
    assert.ok(await js(`(() => {const menu=document.querySelector('.directory-menu').getBoundingClientRect();const surface=document.querySelector(${quote(`${frame(1)} .terminal-view-surface`)}).getBoundingClientRect();return menu.top>=surface.top-1 && menu.bottom<=surface.bottom+1})()`));
    await selectButton('.directory-menu button', 'Cancelar');
    await click('button[title="Nueva terminal"]');
    await until(async () => !!await path(2), 'segundo prompt').catch(async error => {
      console.error(await js(`Array.from(document.querySelectorAll('orbita-terminal-view')).map(v=>({status:v.querySelector('.terminal-view-status')?.textContent,epoch:!!window.directoryEpochs[v.dataset.sessionId],height:v.querySelector('.xterm')?.offsetHeight,view:v.querySelector('.xterm-rows')?.textContent.slice(0,4),raw:JSON.stringify(window.directoryTails[v.dataset.sessionId])}))`)); throw error;
    });
    assert.notEqual(await id(1), await id(2));
    assert.equal(await path(2), realpathSync(profile));
    const second = await id(2);
    await click(`${frame(2)} .directory-crumbs button:last-of-type`);
    await until(() => js(`Boolean(document.querySelector('.directory-menu input'))`), 'abrir antes de Escape');
    await js(`document.querySelector('.directory-menu input').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape', bubbles:true}))`);
    await until(() => js(`!document.querySelector('.directory-menu') && document.activeElement.matches('.xterm-helper-textarea')`), 'Escape y foco devuelto');
    // Escape also works while focus is on a breadcrumb, outside the menu section.
    await click(`${frame(2)} .directory-crumbs button:last-of-type`);
    await js(`document.querySelector(${quote(`${frame(2)} .directory-crumbs button`)}).focus();
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
    await until(() => js(`!document.querySelector('.directory-menu')`), 'Escape desde breadcrumb');
    await click(`${frame(2)} .directory-crumbs button:last-of-type`);
    await until(() => js(`Boolean(document.querySelector('.directory-menu'))`), 'selector antes de clic exterior');
    await js(`document.querySelector('.canvas-controls').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))`);
    await until(() => js(`!document.querySelector('.directory-menu')`), 'cierre exterior');

    const before = await js(`window.desktop.terminal.getState(${quote(second)})`);
    await click(`${frame(2)} .directory-crumbs button:last-of-type`);
    await until(() => js(`Boolean(document.querySelector('.directory-menu'))`), 'selector antes de cambiar cámara');
    await click('button[title="Acercar"]'); await settle();
    assert.deepEqual(await js(`window.desktop.terminal.getState(${quote(second)})`), before);
    const transform = () => js<string>(`document.querySelector('.canvas-world').style.transform`);
    const previousTransform = await transform();
    await js(`document.querySelector('.workspace-viewport').focus()`);
    contents.sendInputEvent({ type: 'keyDown', keyCode: 'Right' });
    contents.sendInputEvent({ type: 'keyUp', keyCode: 'Right' });
    await until(async () => await transform() !== previousTransform, 'pan con selector abierto');
    assert.deepEqual(await js(`window.desktop.terminal.getState(${quote(second)})`), before);
    assert.ok(await js(`Boolean(document.querySelector('.directory-menu'))`));
    await selectButton('.directory-menu button', 'Cancelar');
    assert.equal(await path(1), realpathSync(join(profile, name, 'Hija')));
    // Fit both frames before real pointer input; zoom controls can place a grip outside the viewport.
    await click('button[title="Encuadrar todos los elementos"]'); await settle();
    // Real mouse gestures with the selector open: drag dismisses it; resize keeps the same session.
    const gesture = async (target: string, dx: number, dy: number) => {
      const start = await js<{ x: number; y: number }>(`(() => {const r=document.querySelector(${quote(`${frame(2)} ${target}`)}).getBoundingClientRect();return {x:Math.round((r.left+r.right)/2),y:Math.round((r.top+r.bottom)/2)}})()`);
      assert.ok(await js(`document.querySelector(${quote(`${frame(2)} ${target}`)}).contains(document.elementFromPoint(${start.x},${start.y}))`), `agarre visible: ${target}`);
      const geometry = () => js<string>(`document.querySelector(${quote(frame(2))}).getAttribute('style')`);
      const initial = await geometry();
      contents.sendInputEvent({ type: 'mouseDown', button: 'left', ...start, clickCount: 1 });
      await until(() => js(`document.querySelector(${quote(frame(2))}).classList.contains('is-manipulating')`), 'captura de gesto');
      contents.sendInputEvent({ type: 'mouseMove', button: 'left', x: start.x + dx, y: start.y + dy, modifiers: ['leftbuttondown'] });
      await until(async () => await geometry() !== initial, 'geometría tras movimiento');
      contents.sendInputEvent({ type: 'mouseUp', button: 'left', x: start.x + dx, y: start.y + dy, clickCount: 1 });
      await settle();
    };
    await click(`${frame(2)} .directory-crumbs button:last-of-type`);
    const left = await js<string>(`document.querySelector(${quote(frame(2))}).style.left`);
    // Leave room for the shell's floating assistant and camera controls below the frame.
    await gesture('.spatial-window-grip', -25, -85);
    assert.notEqual(await js(`document.querySelector(${quote(frame(2))}).style.left`), left);
    assert.equal(await id(2), second);
    assert.deepEqual(await js(`window.desktop.terminal.getState(${quote(second)})`), before);
    await click(`${frame(2)} .directory-crumbs button:last-of-type`);
    await until(() => js(`Boolean(document.querySelector('.directory-menu input'))`), 'selector antes de resize');
    await gesture('.spatial-window-resize[data-edge="se"]', -45, -35);
    await until(async () => {
      const state = await js<{ value: { cols: number; rows: number } }>(`window.desktop.terminal.getState(${quote(second)})`);
      const previous = before as { value: { cols: number; rows: number } };
      return state.value.cols !== previous.value.cols || state.value.rows !== previous.value.rows;
    }, 'resize actualiza cuadrícula');
    assert.equal(await id(2), second);
    assert.equal(await path(2), realpathSync(profile));

    const epoch = await js<string>(`window.directoryEpochs[${quote(second)}]`);
    const missing = await js<{ ok: boolean; error: { code: string } }>(`window.desktop.terminal.changeDirectory(${quote(second)},${quote(join(profile, 'inexistente'))},${quote(epoch)})`);
    assert.equal(missing.ok, false); assert.equal(missing.error.code, 'INVALID_CWD');
    // A partially typed command must never be replaced or submitted by navigation.
    assert.equal((await js<{ ok: boolean }>(`window.desktop.terminal.write(${quote(second)},'echo PENDINGORB')`)).ok, true);
    await until(() => js(`document.querySelector(${quote(`${frame(2)} .xterm-rows`)}).textContent.includes('PENDINGORB')`), 'entrada pendiente');
    const pending = await js<{ ok: boolean; error: { code: string } }>(`window.desktop.terminal.changeDirectory(${quote(second)},${quote(join(profile, name))},${quote(epoch)})`);
    assert.equal(pending.ok, false); assert.equal(pending.error.code, 'PROMPT_NOT_READY');
    await js(`window.desktop.terminal.write(${quote(second)},'\\u0003')`);
    await until(() => js(`window.directoryEpochs[${quote(second)}] !== ${quote(epoch)}`), 'nuevo prompt tras Ctrl+C');
    const activeEpoch = await js<string>(`window.directoryEpochs[${quote(second)}]`);
    assert.match(epoch, /^[a-f0-9]{32}$/);
    assert.equal((await input(2, `node -e "console.log('BUSYORB');setTimeout(()=>{},2600)"`)).ok, true);
    await until(() => js(`document.querySelector(${quote(`${frame(2)} .xterm-rows`)}).textContent.includes('BUSYORB')`), 'CLI activo');
    const busy = await js<{ ok: boolean; error: { code: string } }>(`window.desktop.terminal.changeDirectory(${quote(second)},${quote(join(profile, name))},${quote(activeEpoch)})`);
    assert.equal(busy.ok, false);
    assert.equal(busy.error.code, 'PROMPT_NOT_READY');
    await until(async () => (await path(2)) === realpathSync(profile), 'CLI no recibió cambio de directorio');
    assert.equal(manager.count, 2);
    assert.equal(await id(2), second);
    assert.equal(await path(1), realpathSync(join(profile, name, 'Hija')));
    assert.deepEqual(errors, []);
    console.log('Selector: PowerShell real, unidades, filtro, ruta literal Unicode, cd manual, foco, Escape/exterior, zoom, movimiento, resize, dos PTY, errores, entrada pendiente y rechazo con CLI activo.');
  } finally { manager.closeAll(); window.destroy(); other.destroy(); }
}

const timeout = setTimeout(() => { console.error('Timeout de prueba de carpetas'); app.exit(1); }, 60_000);
void run().then(() => { clearTimeout(timeout); app.exit(0); }, error => { clearTimeout(timeout); console.error(error); app.exit(1); });

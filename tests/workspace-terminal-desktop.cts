import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { app, clipboard, ClipboardItem, session } from 'electron';
import { createWindow, loadUi, registerDesktopIpc, registerUiProtocol } from '../src/main/window.cjs';
import { registerTerminalIpc } from '../src/main/terminal-ipc.cjs';
import { registerWorkspaceIpc } from '../src/main/workspace-ipc.cjs';
import { registerProjectIpc } from '../src/main/project-ipc.cjs';
import { GitContextHub } from '../src/main/git-context.cjs';
import { writeFile } from 'node:fs/promises';
import type { TerminalResult, TerminalState } from '../src/shared/terminal-api.js';

const profile = mkdtempSync(join(tmpdir(), 'orbita-workspace-'));
const chosen = join(profile, 'directorio de trabajo');
mkdirSync(chosen);
writeFileSync(join(chosen, 'orbita-validacion.txt'), 'fixture');
app.setPath('userData', profile);
if (process.env.ORBITA_TEST_DPI) app.commandLine.appendSwitch('force-device-scale-factor', process.env.ORBITA_TEST_DPI);
app.on('quit', () => { try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chromium can still hold profile files. */ } });

function unwrap<T>(result: TerminalResult<T>): T {
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
}

async function until(check: () => Promise<boolean>, name: string, timeout = 10000): Promise<void> {
  for (const deadline = Date.now() + timeout; Date.now() < deadline;) {
    if (await check()) return;
    await delay(35);
  }
  throw new Error(`No se verificó: ${name}`);
}

interface Frame { window: string; session: string | null; status: string; x: number; y: number; width: number; height: number }

async function run() {
  await app.whenReady();
  session.defaultSession.enableNetworkEmulation({ offline: true });
  registerUiProtocol();
  const window = createWindow(false);
  registerDesktopIpc(() => window);
  const hub = new GitContextHub(id => terminal.notifyGit(id));
  const projects = registerProjectIpc(profile, () => window, async () => chosen, undefined, undefined, undefined, hub);
  registerWorkspaceIpc(profile, () => window, undefined, { loaded: projects.workspaceLoaded });
  let picks = 0;
  const terminal = registerTerminalIpc(async parent => {
    assert.equal(parent, window);
    return [chosen, null, join(chosen, 'ya no existe')][picks++] ?? null;
  }, undefined, undefined, undefined, undefined, undefined, hub);
  const contents = window.webContents;
  contents.setBackgroundThrottling(false);
  terminal.allow(contents, 'workspace');
  const errors: string[] = [];
  contents.on('console-message', event => { if (event.level === 'error') { errors.push(event.message); console.error(event.message); } });
  const evaluate = <T,>(source: string): Promise<T> => contents.executeJavaScript(source);
  const api = <T,>(expr: string) => evaluate<TerminalResult<T>>(`window.desktop.terminal.${expr}`).then(unwrap);
  const quote = JSON.stringify;
  const frames = () => evaluate<Frame[]>(`[...document.querySelectorAll('spatial-window-frame')].map(frame => ({
    window: frame.dataset.windowId, session: frame.querySelector('orbita-terminal-view')?.dataset.sessionId ?? null,
    status: frame.querySelector('.terminal-view-status')?.textContent ?? '', x: parseFloat(frame.style.left),
    y: parseFloat(frame.style.top), width: parseFloat(frame.style.width), height: parseFloat(frame.style.height),
  }))`);
  const settle = () => evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  const button = (title: string) => evaluate(`document.querySelector('button[title="' + ${quote(title)} + '"]').click()`);
  const selector = (id: string) => `spatial-window-frame[data-window-id="${id}"]`;
  const focus = (id: string) => evaluate(`document.querySelector(${quote(`${selector(id)} .xterm-helper-textarea`)}).focus({preventScroll:true})`);
  const read = (id: string, screen = '.terminal-emulator') => evaluate<string>(`[...document.querySelectorAll(${quote(`${selector(id)} ${screen} .xterm-rows > div`)})].map(row => row.textContent).join(${quote('\n')})`);
  const state = (id: string) => api<TerminalState>(`getState(${quote(id)})`);
  const write = (id: string, command: string) => api<void>(`write(${quote(id)}, ${quote(command + '\r')})`);
  const close = (id: string) => evaluate(`document.querySelector(${quote(`${selector(id)} .spatial-window-close`)}).click()`);
  const sample = () => {
    const metrics = app.getAppMetrics();
    return { cpu: metrics.reduce((sum, item) => sum + item.cpu.percentCPUUsage, 0), mib: Math.round(metrics.reduce((sum, item) => sum + item.memory.workingSetSize, 0) / 1024) };
  };
  const mouse = (type: 'mouseDown' | 'mouseMove' | 'mouseUp', x: number, y: number) => contents.sendInputEvent({
    type, button: 'left', x: Math.round(x), y: Math.round(y), clickCount: 1, modifiers: type === 'mouseMove' ? ['leftbuttondown'] : [],
  });
  const point = (id: string, target: string) => evaluate<{ x: number; y: number; hits: boolean }>(`(() => {
    const element = document.querySelector(${quote(`${selector(id)} ${target}`)});
    const box = element.getBoundingClientRect();
    const x = Math.round((box.left + box.right) / 2), y = Math.round((box.top + box.bottom) / 2);
    return { x, y, hits: element.contains(document.elementFromPoint(x,y)) };
  })()`);
  const hasFocus = (id: string) => evaluate<boolean>(`document.activeElement.closest('spatial-window-frame')?.dataset.windowId === ${quote(id)} && document.activeElement.classList.contains('xterm-helper-textarea')`);
  async function clickTerminal(id: string, target = '.window-header-status') {
    if (target === '.xterm-screen') {
      // The four frames overlap. Raise the intended owner through its visible
      // native status control, then remove focus to test the content click itself.
      await clickTerminal(id, '.window-header-status');
      await evaluate(`document.querySelector('.workspace-viewport').focus({preventScroll:true})`);
    }
    let location = await point(id, target);
    if (!location.hits && target === '.xterm-screen') {
      location = await evaluate(`(() => {
        const element = document.querySelector(${quote(`${selector(id)} .xterm-screen`)});
        const rect = element.getBoundingClientRect();
        for (let y = rect.top + 4; y < rect.bottom - 4; y += 12) {
          for (let x = rect.left + 4; x < rect.right - 4; x += 12) {
            if (element.contains(document.elementFromPoint(x, y))) return { x, y, hits: true };
          }
        }
        return { x: 0, y: 0, hits: false };
      })()`);
    }
    assert.equal(location.hits, true, `Zona de entrada visible: ${target}`);
    mouse('mouseDown', location.x, location.y);
    await settle();
    mouse('mouseUp', location.x, location.y);
    await until(() => hasFocus(id), `clic en ${target} da foco a xterm`);
  }
  function key(keyCode: string, modifiers: ('control' | 'shift')[] = [], char?: string) {
    contents.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
    if (char) contents.sendInputEvent({ type: 'char', keyCode: char, modifiers });
    contents.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
  }
  async function type(text: string) {
    for (const char of text) {
      const code = char === ' ' ? 'Space' : char;
      key(code, /[A-Z]/.test(char) ? ['shift'] : [], code);
    }
    await settle();
  }
  async function enter(text: string) { await type(text); key('Enter'); }
  async function drag(id: string, target: string, dx: number, dy: number, changed: () => Promise<boolean>) {
    const start = await point(id, target);
    assert.equal(start.hits, true, `Agarre visible: ${target}`);
    mouse('mouseDown', start.x, start.y);
    await until(() => evaluate(`document.querySelector(${quote(selector(id))}).classList.contains('is-manipulating')`), 'captura del gesto');
    mouse('mouseMove', start.x + dx, start.y + dy);
    await until(changed, 'geometría tras el gesto');
    mouse('mouseUp', start.x + dx, start.y + dy);
    await settle();
  }

  try {
    await loadUi(window);
    window.show(); window.maximize();
    await until(() => evaluate(`Boolean(document.querySelector('button[title="Nueva terminal"]'))`), 'acción principal');
    if (process.env.ORBITA_TEST_DPI) await button('Alejar');
    await settle();
    const idle = sample();
    await button('Nueva terminal');
    await until(async () => (await frames())[0]?.status.includes('En ejecución'), 'primera terminal');
    const directory = () => evaluate(`Array.from(document.querySelectorAll('.canvas-controls button')).find(button => button.textContent.includes('Directorio')).click()`);
    await directory();
    await until(() => evaluate(`Array.from(document.querySelectorAll('.canvas-controls button')).some(button => button.title === ${quote(chosen)})`), 'directorio seleccionado');
    await directory();
    await until(async () => picks === 2, 'cancelación del selector');
    for (let index = 0; index < 3; index++) { await button('Nueva terminal'); await settle(); }
    await until(async () => (await frames()).length === 4 && (await frames()).every(frame => frame.session && frame.status.includes('En ejecución')), 'cuatro terminales');
    const items = await frames();
    const ids = items.map(frame => frame.session!);
    const initialStates = await Promise.all(ids.map(state));
    assert.equal(new Set(ids).size, 4);
    assert.ok(items.every(frame => frame.window !== frame.session));
    assert.equal(terminal.count, 4);
    assert.equal(initialStates[0].cwd, realpathSync(homedir()));
    assert.ok(initialStates.slice(1).every(item => item.cwd === realpathSync(chosen)));
    const active = items[3].window;
    await until(() => evaluate(`document.activeElement.closest('spatial-window-frame')?.dataset.windowId === ${quote(active)} && document.activeElement.classList.contains('xterm-helper-textarea')`), 'foco al crear');
    for (const [index, item] of items.entries()) await until(async () => /^❯\s*$/m.test(await read(item.window)), `prompt de PowerShell ${index + 1}`);
    for (const [index, item] of items.entries()) {
      await clickTerminal(item.window, '.xterm-screen');
      await enter(`echo sesion06${index}`);
      await until(async () => (await read(item.window)).split('\n').some(line => line.trim() === `sesion06${index}`), `escritura real en terminal ${index + 1}`);
    }
    for (const [index, item] of items.entries()) {
      for (const other of items.keys()) if (other !== index) assert.ok(!(await read(item.window)).includes(`sesion06${other}`));
    }

    // Verify real keyboard routing, including a space while the terminal owns focus.
    await evaluate(`document.querySelector('.workspace-viewport').focus()`);
    await clickTerminal(active, '.xterm-screen');
    await evaluate(`document.querySelector('.workspace-viewport').focus()`);
    await clickTerminal(active);
    await type('echo teclax');
    key('Backspace');
    key('Left'); key('Right');
    await type('06');
    key('Enter');
    const hasLine = async (id: string, expected: string) => (await read(id)).split('\n').some(line => line.trim() === expected);
    await until(() => hasLine(active, 'tecla06'), 'escritura, Espacio, Backspace, flechas y Enter en xterm').catch(async error => { console.error(await read(active)); throw error; });
    key('Up'); key('Down'); key('Up'); key('Enter');
    await until(async () => (await read(active)).split('\n').filter(line => line.trim() === 'tecla06').length >= 2, 'flechas de historial');
    await type('get-locatio'); key('Tab');
    await until(async () => /get-location/i.test(await read(active)), 'Tab autocompleta Get-Location');
    key('Enter');
    await until(async () => (await read(active)).includes('Path'), 'ejecución del comando autocompletado');
    await enter('dir');
    await until(async () => (await read(active)).replace(/\s+/g, '').includes('orbita-validacion.txt'), 'dir ejecutado desde el teclado');
    await enter('cd ..');
    await enter('pwd');
    // PowerShell's table formatter abbreviates long fixture paths with "...".
    // Confirm the actual shell directory through Main's observed cwd instead.
    await until(async () => (await state(ids[3])).cwd.toLowerCase() === realpathSync(profile).toLowerCase(), 'cd cambia el directorio real confirmado por Main');
    if (process.env.ORBITA_TEST_CODEX === '1') {
      await enter('git status');
      await until(async () => /not a git repository|on branch/i.test(await read(active)), 'git status ejecutado desde el teclado');
    }
    await write(ids[3], `node -e "console.log('INTERRUPCION-'+'LISTA');setInterval(()=>{},1000)"`);
    await until(() => hasLine(active, 'INTERRUPCION-LISTA'), 'proceso antes de Ctrl+C');
    key('C', ['control']);
    await until(async () => (await read(active)).split('\n').filter(line => line.trim()).at(-1)?.trim() === '❯', 'Ctrl+C devuelve el prompt');
    await enter('echo despues06');
    await until(() => hasLine(active, 'despues06'), 'shell utilizable tras Ctrl+C');
    if (process.env.ORBITA_TEST_CLIPBOARD === '1') {
      const original = await clipboard.read();
      const backup = await Promise.all(original.map(async item => new ClipboardItem(Object.fromEntries(
        await Promise.all(item.types.map(async type => [type, await item.getType(type)] as const)),
      ))));
      try {
        await clipboard.writeText('echo portapapeles06');
        assert.equal(await evaluate(`window.desktop.clipboard.readText().then(text => text === 'echo portapapeles06')`), true);
        key('V', ['control', 'shift']);
        await until(async () => (await read(active)).replace(/\s/g, '').includes('echoportapapeles06'), 'pegar desde el portapapeles de Windows');
        key('Enter');
        await until(() => hasLine(active, 'portapapeles06'), 'ejecutar el texto pegado');
        const coordinates = await evaluate<{ x: number; y: number; end: number }>(`(() => {
          const rows = [...document.querySelectorAll(${quote(`${selector(active)} .terminal-output-emulator .xterm-rows > div`)})];
          const row = rows.find(line => line.textContent.trim() === 'portapapeles06');
          const bounds = row.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(row);
          const rendered = range.getBoundingClientRect();
          return { x: bounds.left + 1, y: (bounds.top + bounds.bottom) / 2, end: rendered.right + 4 };
        })()`);
        mouse('mouseDown', coordinates.x, coordinates.y); await settle();
        mouse('mouseMove', coordinates.end, coordinates.y); await settle();
        mouse('mouseUp', coordinates.end, coordinates.y); await settle();
        key('C', ['control', 'shift']);
        await until(async () => (await clipboard.readText()).trim() === 'portapapeles06', 'copiar selección al portapapeles de Windows');
        await clickTerminal(active, '.xterm-screen');
      } finally { if (backup.length) await clipboard.write(backup); else clipboard.clear(); }
    }
    assert.equal(await evaluate(`document.querySelector('.workspace-viewport').classList.contains('is-space-pan')`), false);
    await write(ids[3], `1..60 | ForEach-Object { 'HISTORIAL-' + $_ }`);
    await until(async () => (await read(active)).includes('HISTORIAL-60'), 'historial de terminal');
    const scroll = await point(active, '.terminal-output-viewport');
    assert.equal(scroll.hits, true);
    const cameraBeforeWheel = await evaluate(`getComputedStyle(document.querySelector('.canvas-world')).transform`);
    const bottom = await read(active, '.terminal-output-emulator');
    contents.sendInputEvent({ type: 'mouseWheel', x: scroll.x, y: scroll.y, deltaY: 540, deltaX: 0, wheelTicksY: 4, canScroll: true });
    await until(async () => (await read(active, '.terminal-output-emulator')) !== bottom, 'rueda desplaza el historial de xterm');
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.canvas-world')).transform`), cameraBeforeWheel);
    contents.sendInputEvent({ type: 'mouseWheel', x: scroll.x, y: scroll.y, deltaY: -1000, deltaX: 0, wheelTicksY: -8, canScroll: true });
    await until(async () => (await read(active, '.terminal-output-emulator')).includes('HISTORIAL-60'), 'regreso al final del historial');

    if (process.env.ORBITA_TEST_CODEX === '1') {
      await write(ids[3], 'opencode --version');
      await until(async () => (await read(active)).split('\n').some(line => /^\s*\d+\.\d+\.\d+\s*$/.test(line)), 'OpenCode CLI desde la terminal');
      await write(ids[3], 'codex.cmd login status');
      await until(async () => /logged in/i.test(await read(active)), 'autenticación existente de Codex CLI');
      await write(ids[3], 'codex.cmd --no-daemon --no-alt-screen');
      await until(async () => /codex|trust/i.test(await read(active)) && /╭|›|trust/i.test(await read(active)), 'interfaz de Codex dentro de la ventana espacial');
      if (process.env.ORBITA_TEST_CODEX_RESPONSE === '1') {
        if (/trust this|do you trust|continue without/i.test(await read(active))) key('Enter');
        await until(async () => /›/.test(await read(active)), 'editor interactivo de Codex');
        await contents.insertText('Responde uniendo ORBITA y PRUEBAOCHO sin espacios. No uses herramientas.');
        key('Enter');
        await until(async () => (await read(active)).includes('ORBITAPRUEBAOCHO'), 'respuesta de texto de Codex', 25_000);
        console.log('Codex CLI: respuesta de texto verificada en el workspace.');
      }
      await api<void>(`write(${quote(ids[3])}, ${quote('\x03')})`);
      await delay(350);
      console.log(process.env.ORBITA_TEST_CODEX_RESPONSE === '1'
        ? 'Codex CLI: inicio, respuesta e interrupción verificados.'
        : 'Codex CLI: autenticación existente e inicio de la interfaz verificados sin enviar un prompt.');
    }
    // cd above intentionally changes live cwd; compare the entire CURRENT state around gestures.
    const beforeSpatialGestures = await Promise.all(ids.map(state));
    await button('Alejar'); await settle();
    await button('Acercar'); await settle();
    assert.deepEqual(await Promise.all(ids.map(state)), beforeSpatialGestures, 'zoom no modifica las PTY');
    const beforeDrag = (await frames())[3];
    await drag(active, '.spatial-window-grip', -34, -24, async () => (await frames())[3].x < beforeDrag.x - 20);
    assert.deepEqual(await state(ids[3]), beforeSpatialGestures[3]);
    assert.equal(await evaluate(`document.activeElement.matches('.xterm-helper-textarea')`), true);
    for (const zoom of ['Alejar', 'Acercar']) {
      await button(zoom); await settle();
      if (zoom === 'Acercar') { await button(zoom); await settle(); }
      // Keep the resize handle on screen regardless of the maximized DIP area.
      await evaluate(`(() => {
        const view = document.querySelector('.workspace-viewport');
        const a = view.getBoundingClientRect();
        const b = document.querySelector(${quote(selector(active))}).getBoundingClientRect();
        const axis = (difference, positive, negative) => {
          for (let i=0; i<Math.round(Math.abs(difference)/32); i++) view.dispatchEvent(new KeyboardEvent('keydown', {
            key: difference > 0 ? positive : negative, bubbles: true,
          }));
        };
        axis((a.left+a.right-b.left-b.right)/2, 'ArrowLeft', 'ArrowRight');
        axis((a.top+a.bottom-b.top-b.bottom)/2, 'ArrowUp', 'ArrowDown');
      })()`);
      await settle();
      const before = await state(ids[3]);
      const frame = (await frames())[3];
      await drag(active, '[data-edge=nw]', -37, -29, async () => (await frames())[3].width > frame.width + 20);
      await until(async () => { const next = await state(ids[3]); return next.cols > before.cols && next.rows > before.rows; }, 'resize lógico bajo zoom');
    }
    await clickTerminal(active, '.xterm-screen');
    await enter('echo movida06');
    await until(async () => (await read(active)).split('\n').some(line => line.trimStart().startsWith('movida06')), 'escritura después de mover, redimensionar y hacer zoom');

    await write(ids[0], `node -e "let i=0;const timer=setInterval(()=>{console.log('FUERA-'+ ++i);if(i===10)clearInterval(timer)},250)"`);
    await until(async () => (await read(items[0].window)).includes('FUERA-1'), 'inicio del proceso prolongado');
    await write(ids[1], `echo ('EN-' + 'PARALELO')`);
    await until(async () => (await read(items[1].window)).includes('EN-PARALELO'), 'otra terminal durante ejecución prolongada');
    assert.ok(!(await read(items[0].window)).includes('FUERA-10'));
    await evaluate(`(() => { const view = document.querySelector('.workspace-viewport'); view.focus();
      for (let i=0;i<Math.ceil(innerWidth/12);i++) view.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true})); })()`);
    await settle();
    assert.equal(await evaluate(`document.querySelector(${quote(selector(items[0].window))}).getBoundingClientRect().right < document.querySelector('.workspace-viewport').getBoundingClientRect().left`), true);
    const activeLoad = sample();
    await delay(2800);
    await button('Encuadrar todos los elementos'); await settle();
    await until(async () => (await read(items[0].window)).includes('FUERA-10'), 'salida acumulada mientras la vista estaba fuera de pantalla');
    assert.deepEqual((await frames()).map(frame => frame.session), ids);
    await write(ids[2], 'exit 23');
    await until(async () => (await frames())[2]?.status.includes('código 23') && terminal.count === 3, 'salida natural conserva marco');
    await close(active);
    await until(async () => terminal.count === 2, 'cerrar libera solo la sesión propietaria');
    await write(ids[1], `echo ('SIGUE-' + 'VIVA')`);
    await until(async () => (await read(items[1].window)).includes('SIGUE-VIVA'), 'las otras sesiones sobreviven');

    await evaluate(`new Promise(resolve => {
      const observer = new MutationObserver(() => {
        const newFrame = Array.from(document.querySelectorAll('spatial-window-frame')).at(-1);
        if (!newFrame?.querySelector('.xterm') || newFrame.dataset.windowId === ${quote(items[2].window)}) return;
        observer.disconnect(); newFrame.querySelector('.spatial-window-close').click(); resolve();
      });
      observer.observe(document.body, { childList:true, subtree:true });
      document.querySelector('button[title="Nueva terminal"]').click();
    })`);
    await delay(350);
    assert.equal((await frames()).length, 3);
    assert.equal(terminal.count, 2);
    await directory();
    await until(() => evaluate(`Array.from(document.querySelectorAll('.canvas-controls button')).some(button => button.title.endsWith('ya no existe'))`), 'directorio que desapareció');
    await button('Nueva terminal');
    await until(async () => (await frames()).at(-1)?.status.includes('directorio local existente') === true, 'error de inicialización visible');
    assert.equal(terminal.count, 2);
    assert.deepEqual(errors, []);
    const reloaded = once(contents, 'did-finish-load');
    contents.reload(); await reloaded;
    assert.equal(terminal.count, 0);
    const dpr = await evaluate<number>('devicePixelRatio');
    if (process.env.ORBITA_TEST_DPI) assert.equal(dpr, Number(process.env.ORBITA_TEST_DPI));
    console.log(`Workspace: cuatro PTY reales, foco, salida fuera de vista, resize, cwd, cierres y recarga (DPR ${dpr}). Electron agregado (sin shells): base ${idle.mib} MiB / ${idle.cpu.toFixed(1)} % CPU; cuatro vistas en uso ${activeLoad.mib} MiB / ${activeLoad.cpu.toFixed(1)} % CPU.`);
  } catch (error) {
    const output = process.env.ORBITA_DESKTOP_REPORT;
    if (output && !window.isDestroyed()) {
      try { await writeFile(join(output, 'failure.png'), (await contents.capturePage()).toPNG()); await writeFile(join(output, 'failure.json'), JSON.stringify(await evaluate(`({focus:document.activeElement?.outerHTML.slice(0,500),body:document.body.innerText})`), null, 2)); }
      catch (diagnosticError) { console.error('Diagnóstico incompleto', diagnosticError); }
    }
    throw error;
  } finally { await terminal.shutdown(); await projects.drain(); console.log(`Native shutdown/drain: workspace-terminal; sessions=${terminal.count}`); if (!window.isDestroyed()) window.destroy(); }
}

const timeout = setTimeout(() => { console.error('Timeout de prueba de integración'); app.exit(1); }, 90000);
void run().then(() => { clearTimeout(timeout); app.exit(0); }, (error: unknown) => { clearTimeout(timeout); console.error(error); app.exit(1); });

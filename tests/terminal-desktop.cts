import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { app, BrowserWindow, session } from 'electron';
import { createWindow, loadUi, registerDesktopIpc, registerUiProtocol } from '../src/main/window.cjs';
import { registerTerminalIpc } from '../src/main/terminal-ipc.cjs';
import { registerWorkspaceIpc } from '../src/main/workspace-ipc.cjs';
import type { TerminalResult, TerminalState } from '../src/shared/terminal-api.js';

const profile = mkdtempSync(join(tmpdir(), 'orbita-terminal-smoke-'));
app.setPath('userData', profile);
app.on('quit', () => { try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chromium may still own files. */ } });

const windows: BrowserWindow[] = [];
const makeWindow = () => { const window = createWindow(false); windows.push(window); return window; };
const value = <T,>(result: TerminalResult<T>): T => {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
};
async function until(condition: () => Promise<boolean>, label: string, timeout = 12_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) { if (await condition()) return; await wait(45); }
  throw new Error(`No se verificó: ${label}`);
}

async function run() {
  await app.whenReady();
  session.defaultSession.enableNetworkEmulation({ offline: true });
  registerUiProtocol();
  const terminal = registerTerminalIpc();
  const finish = () => { terminal.closeAll(); for (const window of windows) if (!window.isDestroyed()) window.destroy(); };
  try {
    const a = makeWindow(); const b = makeWindow(); const regular = makeWindow();
    registerDesktopIpc(() => regular);
    registerWorkspaceIpc(profile, () => regular);
    terminal.allow(a.webContents, 'lab'); terminal.allow(b.webContents, 'lab');
    await Promise.all([loadUi(a, 'lab'), loadUi(b, 'lab'), loadUi(regular)]);
    const evaluate = (window: BrowserWindow, script: string) => window.webContents.executeJavaScript(script);
    const api = (window: BrowserWindow, expression: string) => evaluate(window, `window.desktop.terminal.${expression}`);
    const create = (window: BrowserWindow, cwd = homedir()) => api(window, `createSession(${JSON.stringify({ cols: 100, rows: 30, profile: 'cmd', cwd })})`);
    const set = (key: string) => JSON.stringify(key);
    assert.equal((await create(regular)).error.code, 'NOT_AUTHORIZED');
    assert.equal((await evaluate(a, `window.desktop.workspace.loadWorkspace()`)).status, 'blocked');
    assert.equal((await evaluate(regular, `window.desktop.workspace.saveWorkspace({ schemaVersion: 99 })`)).ok, false);
    assert.equal(await evaluate(regular, `navigator.permissions.query({ name: 'geolocation' }).then(p => p.state)`), 'denied');
    assert.equal((await create(a, 'C:\\invalid-orbita-test-directory\\nope')).error.code, 'INVALID_CWD');
    assert.equal((await api(a, 'createSession({cols: Infinity, rows: 20})')).error.code, 'INVALID_ARGUMENT');
    assert.equal((await api(a, 'createSession({cols: 80, rows: 20, profile: "arbitrary"})')).error.code, 'INVALID_ARGUMENT');
    const states = (await Promise.all(Array.from({ length: 4 }, () => create(a)))).map(result => value<TerminalState>(result));
    assert.equal(new Set(states.map(state => state.id)).size, 4);
    assert.equal(terminal.count, 4);
    const id = states[0].id;
    assert.equal((await api(b, `write(${set(id)}, 'echo aislado\\r')`)).error.code, 'NOT_AUTHORIZED');
    assert.equal((await api(a, 'closeSession("malformed")')).error.code, 'INVALID_ARGUMENT');
    assert.equal((await api(a, `resize(${set(id)}, {cols:0,rows:30})`)).error.code, 'INVALID_ARGUMENT');
    assert.equal((await api(a, `write(${set(id)}, 'x'.repeat(17000))`)).error.code, 'INVALID_ARGUMENT');

    // Wait before attaching so the native prompt must already be buffered.
    await wait(250);
    await evaluate(a, `(() => {
      const terminal = window.desktop.terminal;
      window.observed = Object.create(null);
      window.exits = Object.create(null);
      window.errors = [];
      window.duplicates = 0;
      const remove = terminal.onData(() => window.duplicates++); remove();
      window.last = Object.create(null);
      terminal.onData(({id, data, sequence}) => {
        if (window.last[id] >= sequence) window.duplicates++;
        window.last[id] = sequence;
        window.observed[id] = (window.observed[id] || '') + data;
        if (!window.holdAcknowledgement) void terminal.acknowledge(id, sequence);
      });
      terminal.onExit(event => { window.exits[event.id] = event.exit; });
      terminal.onError(event => { window.errors.push(event.error.code); });
    })()`);
    await Promise.all(states.map(async ({ id }) => value(await api(a, `attachOutput(${set(id)})`))));
    value(await api(a, `attachOutput(${set(id)})`));
    for (const state of states) await until(async () => Boolean(await evaluate(a, `window.observed[${set(state.id)}]?.includes('>')`)), 'prompt inicial');

    const write = async (id: string, text: string) => value(await api(a, `write(${set(id)}, ${set(text + '\r')})`));
    const output = async (id: string): Promise<string> => evaluate(a, `window.observed[${set(id)}] || ''`);
    for (const [index, state] of states.entries()) {
      await write(state.id, `set ORBITA_TEST=UNICO_${index}`);
      await write(state.id, 'echo %ORBITA_TEST%');
    }
    for (const [index, state] of states.entries()) {
      await until(async () => (await output(state.id)).includes(`UNICO_${index}`) && (await output(state.id)).includes('echo %ORBITA_TEST%'), `sesión independiente ${index}`);
      for (const other of [0, 1, 2, 3].filter(other => other !== index)) assert.ok(!(await output(state.id)).includes(`UNICO_${other}`));
    }
    value(await api(a, `resize(${set(id)}, {cols: 83, rows: 21})`));
    const resized = value<TerminalState>(await api(a, `getState(${set(id)})`));
    assert.deepEqual([resized.cols, resized.rows], [83, 21]);
    const hasGit = spawnSync('git', ['--version'], { stdio: 'ignore' }).status === 0;
    await write(id, `dir & cd & node --version${hasGit ? ' & git --version' : ''}`);
    await write(id, 'for /f "delims=" %V in (\'npm.cmd --version\') do @echo NPM_VERSION=%V');
    await until(async () => {
      const text = await output(id);
      return (!hasGit || /git version \d/.test(text)) && /v\d+\.\d+\.\d+/.test(text) && /NPM_VERSION=\d+\.\d+\.\d+/.test(text);
    }, 'herramientas locales');
    await write(id, 'node -e "process.stdout.write(String.fromCharCode(27)+\'[31m\'+\'ANSI\'+String.fromCharCode(27)+\'[0m\')"');
    await until(async () => (await output(id)).includes('\x1b[31mANSI'), 'secuencias ANSI de PTY');
    const previous = await evaluate(a, `(window.holdAcknowledgement = true, window.last[${set(id)}])`);
    await write(id, 'node -e "for(let i=0;i<18000;i++) console.log(\'ORBITA-LOAD-\'+i)"');
    await until(async () => (await evaluate(a, `window.last[${set(id)}]`)) > previous, 'primer lote de salida');
    const inflight = await evaluate(a, `window.last[${set(id)}]`);
    await wait(350);
    assert.equal(await evaluate(a, `window.last[${set(id)}]`), inflight);
    assert.equal((await api(a, `acknowledge(${set(id)}, ${inflight + 1})`)).error.code, 'INVALID_ARGUMENT');
    await evaluate(a, 'window.holdAcknowledgement = false');
    value(await api(a, `acknowledge(${set(id)}, ${inflight})`));
    await until(async () => (await output(id)).includes('ORBITA-LOAD-17999'), 'salida sostenida sin pérdida');
    await Promise.all(states.map(({ id }, index) => write(id, `node -e "for(let i=0;i<4000;i++) console.log('burst'+${index}+'q'+i+'z')"`)));
    for (const [index, { id }] of states.entries()) {
      await until(async () => (await output(id)).includes(`burst${index}q3999z`), `ráfaga concurrente ${index}`, 25_000);
      const entries = [...(await output(id)).matchAll(/burst(\d)q(\d+)z/g)];
      assert.equal(entries.length, 4000);
      assert.ok(entries.every((entry, step) => Number(entry[1]) === index && Number(entry[2]) === step));
    }
    assert.deepEqual(await evaluate(a, 'window.errors'), []);
    assert.equal(await evaluate(a, 'window.duplicates'), 0);

    if (process.env.ORBITA_TEST_CODEX === '1') {
      const codex = states[3].id;
      const codexHome = join(profile, 'codex');
      mkdirSync(codexHome);
      await write(codex, 'codex --version');
      await until(async () => /codex-cli \d/.test(await output(codex)), 'versión de Codex CLI');
      await write(codex, `set "CODEX_HOME=${codexHome}" && codex --no-daemon --no-alt-screen`);
      await until(async () => /welcome to codex|sign in|openai codex|do you trust|trust this|security notice|working in/i.test(await output(codex)), 'interfaz interactiva de Codex');
      const beforeInput = (await output(codex)).length;
      value(await api(a, `write(${set(codex)}, '\\x1b[B')`));
      await until(async () => (await output(codex)).length > beforeInput, 'respuesta de Codex a una flecha');
      value(await api(a, `write(${set(codex)}, '\\x03')`));
      console.log('Codex CLI: inició la interfaz interactiva y respondió al teclado sin enviar un prompt.');
    }

    await write(states[1].id, 'exit 17');
    await until(async () => (await evaluate(a, `window.exits[${set(states[1].id)}]?.exitCode`)) === 17, 'salida natural');
    assert.equal((await api(a, `write(${set(states[1].id)}, 'x')`)).error.code, 'NOT_RUNNING');
    await write(states[2].id, 'node -e "console.log(\'CHILD=\'+process.pid);setInterval(()=>{},1000)"');
    let childPid = 0;
    await until(async () => !!(childPid = Number(/CHILD=(\d+)/.exec(await output(states[2].id))?.[1])), 'proceso hijo en ConPTY');
    value(await api(a, `closeSession(${set(states[2].id)})`));
    value(await api(a, `closeSession(${set(states[2].id)})`));
    await until(async () => (await evaluate(a, `window.exits[${set(states[2].id)}]?.reason`)) === 'closed', 'cierre manual');
    try {
      await until(async () => {
        try { process.kill(childPid, 0); return false; }
        catch (error) { if ((error as NodeJS.ErrnoException).code === 'ESRCH') return true; throw error; }
      }, 'limpieza del hijo Node adjunto', 6000);
    } catch (error) { try { process.kill(childPid); } catch { /* Already exited. */ } throw error; }
    assert.equal(terminal.count, 3);
    const reloaded = once(a.webContents, 'did-finish-load');
    a.webContents.reload(); await reloaded;
    assert.equal(terminal.count, 0);

    const errors: string[] = [];
    a.webContents.on('console-message', event => { if (event.level === 'error') errors.push(event.message); });
    a.show();
    await evaluate(a, 'document.querySelector(".terminal-lab button").click()');
    await until(async () => (await evaluate(a, 'document.querySelector(".terminal-view-status")?.textContent')).includes('En ejecución'), 'xterm y PowerShell en Angular');
    const outputText = () => evaluate(a, 'document.querySelector(".xterm-rows")?.textContent || ""') as Promise<string>;
    await until(async () => /PS [\s\S]*?>/.test(await outputText()) &&
      await evaluate(a, `document.activeElement.matches('.xterm-helper-textarea')`), 'shell interactiva y foco antes de enviar teclado');
    // Enter through Chromium's keyboard path (not through the IPC fixture).
    const enter = async (text: string) => {
      await a.webContents.insertText(text);
      a.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' });
      a.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' });
    };
    await enter("[Console]::Write([char]27 + '[31m' + 'ORBITA-' + 'UI' + [char]27 + '[0m')");
    await until(async () => (await outputText()).includes('ORBITA-UI'), 'salida Angular tras entrada interactiva');
    assert.equal(await evaluate(a, `[...document.querySelectorAll('.xterm-rows span.xterm-fg-1')].some(el => el.textContent.includes('ORBITA-UI'))`), true);
    assert.equal(await evaluate(a, `typeof navigator.clipboard?.writeText`), 'function');
    await enter("node -e \"console.log('ORBITA-'+'INT');setInterval(()=>{},1000)\"");
    await until(async () => (await outputText()).includes('ORBITA-INT'), 'proceso interactivo antes de Ctrl+C');
    a.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'C', modifiers: ['control'] });
    a.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'C', modifiers: ['control'] });
    await until(async () => /PS .*?>/.test(await evaluate(a, `Array.from(document.querySelectorAll('.xterm-rows > div')).map(row => row.textContent.trim()).filter(Boolean).at(-1) ?? ''`)), 'PowerShell vuelve al prompt tras Ctrl+C');
    await enter("[Console]::Write('ORBITA-' + 'CONTINUA')");
    await until(async () => (await outputText()).includes('ORBITA-CONTINUA'), 'Ctrl+C sin selección interrumpe el proceso');
    a.setContentSize(520, 350);
    await until(async () => (await evaluate(a, 'document.querySelector(".xterm-rows")?.children.length')) < 23, 'FitAddon tras resize real');
    await evaluate(a, 'document.querySelector(".terminal-lab button").click()');
    await until(async () => terminal.count === 0, 'destrucción de TerminalView');
    assert.deepEqual(errors, []);
    const closing = value<TerminalState>(await create(b));
    assert.ok(closing.id);
    b.destroy();
    await until(async () => terminal.count === 0, 'cierre del renderer');
    console.log(`Terminal: cuatro PTY, prompt, aislamiento, resize, ANSI, carga, ciclo de vida e interfaz real en Electron ${process.versions.electron} (ABI ${process.versions.modules}).`);
  } finally { finish(); }
}

const timeout = setTimeout(() => { console.error('Timeout de prueba de terminal'); app.exit(1); }, 100_000);
void run().then(() => { clearTimeout(timeout); app.exit(0); }, (error: unknown) => { clearTimeout(timeout); console.error(error); app.exit(1); });

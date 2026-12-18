import { readCatalog } from './read-catalog.cjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { app, dialog, type BrowserWindow } from 'electron';

async function until<T>(read: () => Promise<T>, check: (value: T) => boolean, label: string): Promise<T> {
  for (const end = Date.now() + 20000; Date.now() < end;) {
    const value = await read(); if (check(value)) return value; await delay(50);
  }
  throw new Error(`No se verificó: ${label}`);
}

async function run(): Promise<void> {
  const profile = mkdtempSync(join(tmpdir(), 'orbita-f16-'));
  const cwd = join(profile, 'ruta ñ con espacios');
  mkdirSync(cwd);
  const node = execFileSync('where.exe', ['node.exe'], { encoding: 'utf8', windowsHide: true }).split(/\r?\n/)[0];
  app.setPath('userData', profile);
  Object.defineProperty(dialog, 'showOpenDialog', { value: async (_window: BrowserWindow, options: Electron.OpenDialogOptions) => ({ canceled: false, filePaths: [options.properties?.includes('openFile') ? node : cwd] }) });
  const created = once(app, 'browser-window-created');
  process.argv.push('--workspace');
  require('../src/main/index.cjs');
  const [, window] = await created as [unknown, BrowserWindow];
  window.webContents.setBackgroundThrottling(false);
  // browser-window-created precedes loadUi; do not evaluate in the disposable about:blank frame.
  if (!window.webContents.getURL() || window.webContents.isLoadingMainFrame()) await once(window.webContents, 'did-finish-load');
  // The launcher reuses the dialog's presentation class; scope profile assertions to their component.
  const js = <T,>(code: string) => window.webContents.executeJavaScript(code.replaceAll('.terminal-profile-dialog', 'orbita-terminal-profile-editor .terminal-profile-dialog')) as Promise<T>;
  const click = async (selector: string) => {
    const q = JSON.stringify(selector);
    await until(() => js(`!!document.querySelector(${q}) && !document.querySelector(${q}).disabled`), Boolean, selector);
    await js(`document.querySelector(${q}).click()`);
  };
  const set = (selector: string, value: string, event = 'input') => js(`(() => {const el=document.querySelector(${JSON.stringify(selector)});el.value=${JSON.stringify(value)};el.dispatchEvent(new Event(${JSON.stringify(event)},{bubbles:true}));})()`);
  const chooser = 'select[aria-label="Shell de nuevas terminales"]';
  const sessions = () => js<string[]>(`[...document.querySelectorAll('orbita-terminal-view')].map(e=>e.dataset.sessionId).filter(Boolean)`);
  const rows = (index: number) => js<string>(`document.querySelectorAll('orbita-terminal-view')[${index}]?.querySelector('.xterm-rows')?.textContent ?? ''`);
  const report = () => js<import('../src/shared/terminal-profiles.js').ProfileResult<import('../src/shared/terminal-profiles.js').ProfileState>>('window.desktop.terminal.profiles.list()');
  const start = async (id: string) => { await set(chooser, id, 'change'); await click('button[title="Nueva terminal"]'); };
  try {
    await until(() => js(`!!document.querySelector('workspace-viewport:not([inert])')`), Boolean, 'workspace inicial');
    const available = await report(); assert.ok(available.ok);
    for (const id of ['powershell', 'cmd', 'gitbash'] as const) assert.ok(available.value.available.includes(id), id);
    await start('gitbash');
    const bash = (await until(sessions, ids => ids.length === 1, 'Git Bash integrado'))[0];
    assert.equal(await js(`window.desktop.terminal.write(${JSON.stringify(bash)}, "printf '%s%s\\n' ORBITA- BASH\\n").then(r=>r.ok)`), true);
    await until(() => rows(0), text => text.includes('ORBITA-BASH'), 'salida real de Git Bash');
    await click('orbita-terminal-profile-editor > button');
    await set('.terminal-profile-dialog input', 'Fixture argv');
    await set('.terminal-profile-dialog textarea', '-e\nconst report = () => { console.log("ARGV=" + process.argv[1]); console.log("CWD=" + process.cwd()); }; report(); process.stdin.on("data", report);\nuno dos');
    await set('.terminal-profile-dialog select', 'fixed', 'change');
    await click('.profile-choose-directory');
    await until(() => js(`document.querySelector('.terminal-profile-dialog').textContent`), text => String(text).includes('ruta ñ con espacios'), 'ruta fija seleccionada');
    await click('.profile-choose-executable');
    await click('.terminal-profile-dialog button[type="submit"]');
    await until(() => js(`document.querySelector('.terminal-profile-dialog').textContent`), text => String(text).includes('Fixture argv'), 'perfil guardado');
    const saved = await report(); assert.ok(saved.ok); const chosen = saved.value.catalog.profiles[0];
    assert.equal(chosen.args[2], 'uno dos');
    await click('.terminal-profile-dialog button[aria-label="Cerrar perfiles"]');
    await start(chosen.id);
    const before = await until(sessions, ids => ids.length === 2, 'PTY personalizada');
    await until(() => rows(1), text => text.includes('ARGV=uno dos') && text.includes('ruta ñ con espacios'), 'argv y cwd reales');
    await click('orbita-terminal-profile-editor > button');
    await click('.terminal-profile-dialog li button:first-of-type');
    await set('.terminal-profile-dialog input', 'Fixture editada');
    await click('.terminal-profile-dialog button[type="submit"]');
    await until(() => js(`document.querySelector('.terminal-profile-dialog li')?.textContent`), text => String(text).includes('Fixture editada'), 'edición conservando ID');
    assert.deepEqual(await sessions(), before, 'editar no reinicia ninguna terminal');
    await click('.terminal-profile-dialog button[aria-label="Cerrar perfiles"]');
    await until(() => readCatalog(profile).then(value => JSON.stringify(value)), value => value.includes(chosen.id) && value.includes(cwd.replaceAll('\\', '\\\\')), 'referencia y cwd persistidos');
    const reloaded = once(window.webContents, 'did-finish-load'); window.webContents.reload(); await reloaded;
    await until(() => js(`document.body.innerText.includes('Iniciar perfil personalizado')`), Boolean, 'restauración requiere inicio explícito');
    await until(sessions, ids => ids.length === 1, 'solo Git Bash restaurado automáticamente');
    await js(`window.profileOutput = {}; window.desktop.terminal.onData(({id,data}) => { window.profileOutput[id] = (window.profileOutput[id] ?? '') + data; }); true`);
    await click('orbita-terminal-view .terminal-profile-button');
    const after = await until(sessions, ids => ids.length === 2, 'perfil restaurado bajo acción explícita');
    assert.ok(after.every(id => !before.includes(id)));
    await until(() => js(`document.querySelectorAll('orbita-terminal-view')[1]?.querySelector('.terminal-view-status')?.textContent`), text => String(text).includes('Fixture editada'), 'perfil editado en ejecución');
    const restoredId = await js<string>(`document.querySelectorAll('orbita-terminal-view')[1].dataset.sessionId`);
    assert.equal(await js(`window.desktop.terminal.write(${JSON.stringify(restoredId)}, ${JSON.stringify('comprobar\r')}).then(r=>r.ok)`), true);
    await until(() => js<string>(`window.profileOutput[${JSON.stringify(restoredId)}] ?? ''`), text => text.includes('ARGV=uno dos'), 'salida de perfil restaurado por IPC');
    await click('orbita-terminal-profile-editor > button');
    await click('.terminal-profile-dialog li button:last-of-type');
    await js(`Array.from(document.querySelectorAll('.terminal-profile-dialog button')).find(e=>e.textContent.includes('Confirmar baja')).click()`);
    await until(() => js(`document.querySelector('.terminal-profile-dialog').textContent`), text => String(text).includes('No hay perfiles personalizados'), 'baja');
    assert.deepEqual(await sessions(), after, 'baja conserva sesiones vivas');
    await click('.terminal-profile-dialog button[aria-label="Cerrar perfiles"]');
    await click('button[title="Nueva terminal"]');
    await until(() => js(`document.body.innerText.includes('El perfil personalizado no existe')`), Boolean, 'referencia huérfana sin fallback silencioso');
    console.log('F16 Electron: detección, Git Bash real, alta/edición/baja, argv/cwd reales, referencia persistida y restauración explícita.');
  } catch (error) {
    if (!window.isDestroyed()) console.error('Perfil diagnóstico:', await js(`({dialogs:[...document.querySelectorAll('.terminal-profile-dialog')].map(e=>({open:e.open,text:e.innerText,select:e.querySelector('select')?.value,buttons:[...e.querySelectorAll('button')].map(b=>[b.className,b.disabled])}))})`).catch(() => null));
    throw error;
  } finally {
    if (!window.isDestroyed()) { const closed = once(window, 'closed'); window.close(); await closed; }
    await rm(profile, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  }
}

// Keep the harness alive long enough to report the result after native close.
app.on('before-quit', event => event.preventDefault());
void run().then(() => app.exit(0), error => { console.error(error); app.exit(1); });

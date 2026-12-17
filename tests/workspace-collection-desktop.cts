import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { app, type BrowserWindow } from 'electron';
import { createWindow, loadUi, registerDesktopIpc, registerUiProtocol } from '../src/main/window.cjs';
import { registerWorkspaceIpc } from '../src/main/workspace-ipc.cjs';
import { registerTerminalIpc } from '../src/main/terminal-ipc.cjs';
import { registerProjectIpc } from '../src/main/project-ipc.cjs';
import { registerProfileIpc } from '../src/main/profile-ipc.cjs';
import { TerminalProfileCatalog } from '../src/core/terminal/profile-catalog.cjs';
import { SettingsStore } from '../src/core/persistence/settings-store.cjs';
import { registerSettingsIpc } from '../src/main/settings-ipc.cjs';
import { WorkspaceStore } from '../src/core/persistence/workspace-store.cjs';
import type { WorkspaceCollection } from '../src/shared/workspace-api.js';

app.on('window-all-closed', () => { /* Reopen inside the same harness. */ });

async function until<T>(read: () => Promise<T>, predicate: (value: T) => boolean, label: string): Promise<T> {
  for (const end = Date.now() + 15000; Date.now() < end; ) {
    const value = await read();
    if (predicate(value)) return value;
    await wait(50);
  }
  throw new Error(`No se verificó: ${label}`);
}

async function run(): Promise<void> {
  const profile = await mkdtemp(join(tmpdir(), 'orbita-f15-'));
  let main: BrowserWindow | null = null;
  const getWindow = () => main;
  let cleanup = () => {};
  try {
    const legacy = new WorkspaceStore(profile);
    assert.ok((await legacy.save({ schemaVersion: 1, id: 'principal', name: 'Principal', activeId: null, windows: [],
      camera: { x: 30, y: -12, scale: 1.1 }, defaultTerminal: { cwd: profile, profile: 'powershell' } })).ok);
    const original = await readFile(legacy.path, 'utf8');
    await app.whenReady();
    registerUiProtocol();
    registerDesktopIpc(() => main);
    let confirm = false;
    let dialogs = 0;
    let allowed = (_id: string) => false;
    let refresh = () => {};
    const project = registerProjectIpc(profile, () => main, undefined, undefined, undefined, id => allowed(id));
    const profiles = new TerminalProfileCatalog(profile);
    registerProfileIpc(() => main, profiles);
    registerSettingsIpc(() => main, new SettingsStore(profile));
    const terminal = registerTerminalIpc(undefined, () => refresh(), project.terminalDirectory, id => allowed(id), profiles);
    cleanup = terminal.closeAll;
    const workspace = registerWorkspaceIpc(profile, () => main,
      (snapshot, scoped) => main ? terminal.snapshot(main.webContents, snapshot, scoped) : snapshot,
      { beforeClose: project.drain, collection: {
        loaded: project.collectionLoaded, legacyProject: project.legacyProject,
        sessionCount: (owner, id) => terminal.workspaceCount(owner.webContents, id),
        removed: async (owner, id) => { terminal.closeWorkspace(owner.webContents, id); await project.removeWorkspace(id); },
        confirm: async (_owner, name, count) => { assert.equal(name, 'Secundario'); assert.equal(count, 1); dialogs++; return confirm; },
      } });
    refresh = workspace.refresh;
    allowed = workspace.hasWorkspace;
    const open = async () => {
      const window = main = createWindow();
      window.webContents.setBackgroundThrottling(false);
      terminal.allow(window.webContents, 'workspace');
      workspace.protectClose(window);
      await loadUi(window);
    };
    const js = <T,>(code: string): Promise<T> => main!.webContents.executeJavaScript(code) as Promise<T>;
    const click = async (selector: string) => {
      const quoted = JSON.stringify(selector);
      await until(() => js(`!!document.querySelector(${quoted}) && !document.querySelector(${quoted}).disabled`), Boolean, selector);
      await js(`document.querySelector(${quoted}).click()`);
    };
    const trigger = '.workspace-switch-trigger';
    const activeId = () => js<string>(`document.querySelector('.workspace-slot:not([inert])')?.dataset.workspaceId ?? ''`);
    const select = async (id: string) => {
      await click(trigger);
      await js(`Array.from(document.querySelectorAll('.workspace-choice')).find(e=>e.textContent.includes(${JSON.stringify(id)})).click()`);
    };
    const session = (id: string) => js<string>(`document.querySelector(${JSON.stringify(`[data-workspace-id="${id}"] [data-session-id]`)})?.dataset.sessionId ?? ''`);
    const output = (id: string) => js<string>(`document.querySelector(${JSON.stringify(`[data-workspace-id="${id}"] .xterm-rows`)})?.textContent ?? ''`);
    const data = () => readFile(join(profile, 'workspaces.json'), 'utf8').then(value => JSON.parse(value) as WorkspaceCollection, () => null);
    const send = (id: string, text: string) => js<{ ok: boolean }>(`window.desktop.terminal.write(${JSON.stringify(id)}, ${JSON.stringify(text)})`);
    const active = '.workspace-slot:not([inert])';
    const camera = () => js<string>(`document.querySelector('${active} .canvas-world')?.style.transform ?? ''`);
    const newTerminal = `${active} button[title="Nueva terminal"]`;
    const close = async () => { const window = main!; const closed = once(window, 'closed'); window.close(); await closed; main = null; };

    await open();
    await until(activeId, id => id === 'principal', 'migración efectiva en Shell');
    const cameraA = await camera();
    assert.match(cameraA, /translate\(30px, -12px\)|matrix\(1\.1, 0, 0, 1\.1, 30, -12\)/);
    await click(newTerminal);
    const first = await until(() => session('principal'), Boolean, 'primera PTY');
    await until(() => output('principal'), text => text.includes('❯'), 'primer prompt legacy');
    await click('button[aria-label="Projects"]');
    await click('button[aria-label="Pin panel"]');
    await until(() => js(`document.querySelector('.shell-content').classList.contains('has-docked-panel')`), Boolean, 'panel anclado A');
    assert.ok((await send(first, '1..30 | ForEach-Object { "ORBITA-LIVE-$_"; Start-Sleep -Milliseconds 150 }\r')).ok);
    await click(trigger);
    await js(`(()=>{const input=document.querySelector('#workspace-name-input');input.value='Nuevo espacio';input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await click('.workspace-switch-panel form button[type=submit]');
    const second = await until(activeId, id => !!id && id !== 'principal', 'workspace B activo');
    assert.equal(await js(`document.querySelector('.shell-content').classList.contains('has-docked-panel')`), false);
    const originalCameraB = await camera();
    await click(`${active} button[title="Acercar"]`);
    const cameraB = await until(camera, value => !!value && value !== originalCameraB, 'zoom aplicado en B');
    assert.notEqual(cameraA, cameraB);
    await click(newTerminal);
    const secondSession = await until(() => session(second), Boolean, 'segunda PTY');
    assert.notEqual(first, secondSession);
    await until(() => output('principal'), text => text.includes('ORBITA-LIVE-30'), 'salida mientras A permanecía oculto');
    await select('Principal');
    await until(activeId, id => id === 'principal', 'regreso A');
    assert.equal(await session('principal'), first);
    assert.equal(await camera(), cameraA);
    assert.equal(await js(`document.querySelector('.shell-content').classList.contains('has-docked-panel')`), true);
    await until(() => js(`!!document.activeElement.closest('[data-workspace-id="principal"]')`), Boolean, 'foco restaurado');
    await select('Nuevo espacio');
    await until(activeId, id => id === second, 'regreso B');
    assert.equal(await session(second), secondSession);
    assert.equal(await camera(), cameraB);
    for (let index = 0; index < 3; index++) {
      await select('Principal'); await until(activeId, id => id === 'principal', 'cambio repetido a A');
      await select('Nuevo espacio'); await until(activeId, id => id === second, 'cambio repetido a B');
    }
    assert.equal(await session('principal'), first);
    assert.equal(await session(second), secondSession);
    const metrics = app.getAppMetrics();
    console.log(`F15 (2 PTY, Electron sin shells): ${Math.round(metrics.reduce((total, item) => total + item.memory.workingSetSize, 0) / 1024)} MiB RSS; captura CPU agregada ${metrics.reduce((total, item) => total + item.cpu.percentCPUUsage, 0).toFixed(1)} %.`);
    await click(trigger);
    await click('button[aria-label="Renombrar Nuevo espacio"]');
    await js(`(()=>{const e=document.querySelector('#workspace-name-input');e.value='Secundario';e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await click('.workspace-switch-panel form button[type=submit]');
    await until(data, value => value?.workspaces.some(entry => entry.layout.name === 'Secundario') === true, 'nombre persistido');
    await click('button[aria-label="Quitar Secundario"]');
    await until(() => js<string>('document.body.innerText'), text => text.includes('cancelado'), 'cancelación de cierre');
    assert.equal(await session(second), secondSession);
    await close();
    assert.equal(await readFile(legacy.path, 'utf8'), original);

    await open();
    await until(activeId, id => id === second, 'espacio activo tras reabrir');
    assert.notEqual(await until(() => session(second), Boolean, 'PTY B restaurada'), secondSession);
    assert.equal(await session('principal'), '', 'restauración bajo demanda');
    await select('Principal');
    assert.notEqual(await until(() => session('principal'), Boolean, 'PTY A restaurada'), first);
    confirm = true;
    await click(trigger);
    await click('button[aria-label="Quitar Secundario"]');
    await until(data, value => value?.workspaces.length === 1, 'baja persistida');
    await until(() => session(second), value => !value, 'PTY B cerrada sin desmontar A');
    assert.equal(terminal.count, 1);
    assert.equal(dialogs, 2);
    await close();
    assert.equal(terminal.count, 0);
    console.log('F15 Electron: migración, alternancia A/B con salida oculta, mismas PTY, foco, renombrado, cancelación, reinicio y cierre selectivo.');
  } finally {
    getWindow()?.destroy(); cleanup();
    await rm(profile, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  }
}

void run().then(() => app.exit(0), error => { console.error(error); app.exit(1); });

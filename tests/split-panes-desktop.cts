import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { delimiter, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify, stripVTControlCharacters } from 'node:util';
import { app, ipcMain, session, type BrowserWindow } from 'electron';
import { WorkspaceStore, validateWorkspace } from '../src/core/persistence/workspace-store.cjs';
import { detectWindowsShells } from '../src/core/terminal/windows-shell.cjs';
import { TerminalProfileCatalog } from '../src/core/terminal/profile-catalog.cjs';
import { AgentLauncher, resolveAgentInvocation } from '../src/core/terminal/agent-launcher.cjs';
import { SettingsStore } from '../src/core/persistence/settings-store.cjs';
import { GitContextHub } from '../src/main/git-context.cjs';
import { registerProjectIpc } from '../src/main/project-ipc.cjs';
import { registerProfileIpc } from '../src/main/profile-ipc.cjs';
import { registerSettingsIpc } from '../src/main/settings-ipc.cjs';
import { registerAgentIpc } from '../src/main/agent-ipc.cjs';
import { registerTerminalIpc } from '../src/main/terminal-ipc.cjs';
import { registerWorkspaceIpc } from '../src/main/workspace-ipc.cjs';
import { createWindow, loadUi, registerDesktopIpc, registerUiProtocol } from '../src/main/window.cjs';
import type { TerminalResult, TerminalState } from '../src/shared/terminal-api.js';
import type { SavedPane, SavedTerminal, WorkspaceSnapshot } from '../src/shared/workspace-api.js';
import { parseChatAction, type ChatState } from '../src/shared/chat-api.js';
import type { AgentCatalog, AgentResult } from '../src/shared/agent-api.js';
import { readCatalog } from './read-catalog.cjs';

// The external runner supplies a fresh, absolute sandbox and isolates HOME/APPDATA.
// No assistant transport. Only the separate agent stage launches the real CLI;
// AGENT-LIKE in primary remains a local Node fixture for the wider layout tour.
const approved = 'C:\\Users\\ACER\\AppData\\Local\\Temp\\opencode';
function sandbox(name: string): string {
  const value = process.env[name];
  assert.ok(value && isAbsolute(value), `${name}: usar scripts/run-split-panes-desktop.cjs`);
  const child = relative(approved, value);
  assert.ok(child && !child.startsWith('..') && !isAbsolute(child), `${name}: fuera del temporal aprobado`);
  return resolve(value);
}
const profile = sandbox('ORBITA_SPLIT_PROFILE');
const evidence = sandbox('ORBITA_SPLIT_REPORT');
const runId = process.env['ORBITA_SPLIT_RUN_ID'];
assert.ok(runId && /^[a-f0-9-]{36}$/.test(runId));
const stage = process.env['ORBITA_SPLIT_STAGE'];
assert.ok(stage === 'primary' || stage === 'restore' || stage === 'agent');
app.setPath('userData', profile);
mkdirSync(join(profile, 'chromium'), { recursive: true });
app.setPath('sessionData', join(profile, 'chromium'));
app.on('window-all-closed', () => { /* Only the harness finishes after shutdown + drain. */ });

const workspaceId = 'split-workspace-a';
const directoryA = join(profile, 'workspace A');
const repositoryB = join(profile, 'external repository B');
const directoryC = join(profile, 'independent non Git');
const heartbeatFile = join(profile, 'agent-like-heartbeat.json');
const quote = JSON.stringify;
const literal = (text: string) => `'${text.replaceAll("'", "''")}'`;
const execute = promisify(execFile);
interface Box { x: number; y: number; width: number; height: number; right: number; bottom: number }
interface Pane { id: string; session: string; branch: string | null; cwd: string | null }
interface NativeSpawn {
  readonly pid: number; readonly executable: string; readonly args: string[] | string; readonly cwd: string | undefined;
  exit?: { exitCode: number; signal?: number };
}
interface NativeChild { readonly pid: number; readonly parent: number; readonly name: string }
function record(value: unknown): Record<string, unknown> {
  assert.ok(value && typeof value === 'object' && !Array.isArray(value));
  return value as Record<string, unknown>;
}
function unwrap<T>(result: TerminalResult<T>): T {
  if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
  return result.value;
}
const leaves = (node: SavedPane): Extract<SavedPane, { kind: 'terminal' }>[] => node.kind === 'terminal' ? [node] : [...leaves(node.first), ...leaves(node.second)];
const samePath = (a: string, b: string) => resolve(a).toLowerCase() === resolve(b).toLowerCase();
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
async function heartbeat(): Promise<{ pid: number; tick: number }> {
  const value = record(JSON.parse(await readFile(heartbeatFile, 'utf8')) as unknown);
  assert.equal(value['runId'], runId);
  const pid = value['pid'], tick = value['tick'];
  assert.ok(typeof pid === 'number' && Number.isInteger(pid) && pid > 0);
  assert.ok(typeof tick === 'number' && Number.isInteger(tick));
  return { pid, tick };
}

async function run(): Promise<void> {
  const startedAt = new Date().toISOString();
  const checks: { name: string; at: string; detail: unknown }[] = [];
  const screenshots: string[] = [];
  const consoleErrors: string[] = [];
  let current = 'bootstrap', failure: unknown, main: BrowserWindow | null = null;
  let terminal: ReturnType<typeof registerTerminalIpc> | undefined;
  let workspace: ReturnType<typeof registerWorkspaceIpc> | undefined;
  let drainStores = async () => {};
  let drained = false, coordinatedClose = false, closeSubmissionSeen = false;
  let optionalUnavailable = false;
  let agentEvidence: Record<string, unknown> | undefined;
  const nativeSpawns: NativeSpawn[] = [];
  let restoreNativeSpawn = () => {};
  const gitEvents: string[] = [];
  const hub = new GitContextHub(id => { gitEvents.push(id); terminal?.notifyGit(id); });
  const check = (name: string, detail: unknown = true) => { checks.push({ name, at: new Date().toISOString(), detail: structuredClone(detail) }); console.log(`PASS ${name}`); };
  // Test-only observation of the real hub's resource ownership, no fake Git handler.
  const hubResources = () => {
    const sizes = Object.fromEntries(['sessions', 'watches', 'pending', 'pathRoots', 'cache'].map(key => {
      const map: unknown = Reflect.get(hub, key);
      assert.ok(map instanceof Map, `GitContextHub.${key}`);
      return [key, map.size];
    }));
    const groups: unknown = Reflect.get(hub, 'watches'); assert.ok(groups instanceof Map);
    let observers = 0;
    for (const group of groups.values()) {
      const watchers = record(group)['watchers']; assert.ok(Array.isArray(watchers)); observers += watchers.length;
    }
    return { ...sizes, observers };
  };
  const emptyGit = { sessions: 0, watches: 0, pending: 0, pathRoots: 0, cache: 0, observers: 0 };
  const until = async <T,>(read: () => Promise<T>, predicate: (value: T) => boolean, label: string, timeout = 20000): Promise<T> => {
    current = label;
    let last: T | undefined;
    for (const end = Date.now() + timeout; Date.now() < end;) {
      if (existsSync(join(evidence, 'stop-request.txt'))) throw new Error(`Runner canceló durante: ${label}`);
      last = await read();
      if (consoleErrors.length) throw new Error(`Error del renderer durante ${label}: ${consoleErrors[0]}`);
      if (predicate(last)) return last;
      await delay(60);
    }
    throw new Error(`No se verificó: ${label}; último=${JSON.stringify(last)}`);
  };
  const js = <T,>(code: string): Promise<T> => {
    assert.ok(main && !main.isDestroyed());
    return main.webContents.executeJavaScript(code).catch((error: unknown) => {
      throw new Error(`Renderer test script: ${code.slice(0, 180)}`, { cause: error });
    });
  };
  const api = <T,>(code: string) => js<TerminalResult<T>>(`window.desktop.terminal.${code}`).then(unwrap);
  const agentApi = async <T,>(code: string): Promise<T> => {
    const result = await js<AgentResult<T>>(`window.desktop.terminal.agents.${code}`);
    if (!result.ok) throw new Error(result.message);
    return result.value;
  };
  const state = (id: string) => api<TerminalState>(`getState(${quote(id)})`);
  const frame = 'spatial-window-frame';
  const node = (id: string) => `[data-pane-node-id=${quote(id)}]`;
  const view = (id: string) => `${node(id)} orbita-terminal-view`;
  const panes = () => js<Pane[]>(`[...document.querySelectorAll('${frame} orbita-terminal-view')].map(v=>{
    const p=v.closest('[data-pane-node-id]'), root=v.closest('.terminal-pane')??v.closest('spatial-window-frame');
    return {id:p.dataset.paneNodeId,session:v.dataset.sessionId??'',branch:root.querySelector('.terminal-git-current')?.textContent.trim()??null,cwd:v.querySelector('.directory-crumbs button.current')?.title??null};
  })`);
  const box = (selector: string) => js<Box>(`document.querySelector(${quote(selector)}).getBoundingClientRect().toJSON()`);
  const settle = () => js(`new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`);
  const click = async (selector: string) => {
    await until(() => js<boolean>(`!!document.querySelector(${quote(selector)}) && !document.querySelector(${quote(selector)}).disabled`), Boolean, selector);
    await js(`document.querySelector(${quote(selector)}).click()`);
    await settle();
  };
  const key = (keyCode: string) => {
    main!.webContents.sendInputEvent({ type: 'keyDown', keyCode });
    main!.webContents.sendInputEvent({ type: 'keyUp', keyCode });
  };
  const mouse = (type: 'mouseDown' | 'mouseMove' | 'mouseUp', x: number, y: number, held = false) => {
    main!.webContents.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1, modifiers: held ? ['leftbuttondown'] : [] });
  };
  const nativeClick = async (selector: string) => {
    const r = await box(selector);
    mouse('mouseDown', r.x + r.width / 2, r.y + r.height / 2);
    mouse('mouseUp', r.x + r.width / 2, r.y + r.height / 2);
    await settle();
  };
  const focused = () => js<string | null>(`document.activeElement?.matches('.terminal-emulator .xterm-helper-textarea') ? document.activeElement.closest('[data-pane-node-id]')?.dataset.paneNodeId??null : null`);
  const nativeFocus = async (id: string) => {
    const r = await box(`${view(id)} .terminal-live-viewport`);
    main!.focus(); main!.webContents.focus();
    mouse('mouseDown', r.right - 24, r.bottom - 8); mouse('mouseUp', r.right - 24, r.bottom - 8);
    await until(focused, value => value === id, `foco nativo ${id}`);
  };
  const nativeCommand = async (id: string, command: string) => {
    await nativeFocus(id);
    for (const char of command) main!.webContents.sendInputEvent({ type: 'char', keyCode: char });
    key('Return');
  };
  const output = (id: string) => js<string>(`window.__split.data[${quote(id)}]??''`);
  const capture = async (name: string) => {
    await settle();
    const file = `${stage}-${name}.png`;
    await writeFile(join(evidence, file), (await main!.webContents.capturePage()).toPNG());
    screenshots.push(file);
  };
  const disk = async (): Promise<WorkspaceSnapshot | null> => (await readCatalog(profile))?.workspaces.find(entry => entry.layout.id === workspaceId)?.layout ?? null;
  const saved = async () => { const value = await disk(); assert.ok(value); return validateWorkspace(value); };
  const geometry = () => js<{ x: number; y: number; width: number; height: number }>(`(()=>{const s=document.querySelector('${frame}').style;return {x:parseFloat(s.left),y:parseFloat(s.top),width:parseFloat(s.width),height:parseFloat(s.height)}})()`);
  const frameGesture = async (selector: string, dx: number, dy: number) => {
    const r = await box(selector), before = await geometry();
    const x = r.x + Math.min(60, r.width / 2), y = r.y + r.height / 2;
    mouse('mouseDown', x, y);
    await until(() => js<boolean>(`document.querySelector('${frame}').classList.contains('is-manipulating')`), Boolean, 'captura del marco');
    mouse('mouseMove', x + dx, y + dy, true);
    await until(geometry, value => JSON.stringify(value) !== JSON.stringify(before), 'geometría por gesto real');
    mouse('mouseUp', x + dx, y + dy);
    await until(() => js<boolean>(`!document.querySelector('${frame}').classList.contains('is-manipulating')`), Boolean, 'liberar gesto del marco');
  };
  const snapshotSessions = async () => (await panes()).map(p => ({ id: p.id, session: p.session }));
  const rememberViews = () => js(`(()=>{window.__split.views??={}; for(const v of document.querySelectorAll('spatial-window-frame orbita-terminal-view')){const id=v.closest('[data-pane-node-id]').dataset.paneNodeId;window.__split.views[id]??=v}})()`);
  const assertSessions = async (previous: { id: string; session: string }[]) => {
    assert.deepEqual(await snapshotSessions(), previous, 'vistas y PTY retenidas');
    assert.ok(await js<boolean>(`[...document.querySelectorAll('spatial-window-frame orbita-terminal-view')].every(v=>window.__split.views[v.closest('[data-pane-node-id]').dataset.paneNodeId]===v)`), 'mismos hosts xterm tras reparentar');
  };
  const split = async (id: string, axis: 'vertical' | 'horizontal') => {
    const before = await snapshotSessions();
    await rememberViews();
    const owner = await js<boolean>(`!!document.querySelector(${quote(node(id) + '.terminal-pane')})`);
    await click(`${owner ? node(id) + ' > .terminal-pane-header' : frame + ' > .spatial-window-header'} button[title="Dividir ${axis === 'vertical' ? 'verticalmente' : 'horizontalmente'}"]`);
    const next = await until(panes, value => value.length === before.length + 1 && value.every(p => p.session) && terminal!.count === value.length, `split ${axis}`);
    for (const old of before) assert.equal(next.find(p => p.id === old.id)?.session, old.session, 'reparentar no recrea la fuente');
    assert.ok(await js<boolean>(`${quote(before.map(p => p.id))}.every(id=>window.__split.views[id]===document.querySelector('[data-pane-node-id="'+id+'"] orbita-terminal-view'))`));
    await rememberViews();
    const added = next.find(p => !before.some(old => old.id === p.id)); assert.ok(added);
    await until(() => state(added.session), value => value.cwdTracking === 'observed', 'cwd observado de hija');
    const source = await state(before.find(p => p.id === id)!.session), child = await state(added.session);
    assert.equal(child.profile, source.profile); assert.ok(samePath(child.cwd, source.cwd));
    assert.equal(child.agent, undefined); assert.notEqual(child.id, source.id);
    assert.equal(new Set(next.map(p => p.session)).size, next.length);
    return added;
  };
  const closePane = async (id: string) => {
    const before = await snapshotSessions(), removed = before.find(p => p.id === id); assert.ok(removed);
    await nativeClick(`${node(id)} .terminal-pane-close`);
    await until(panes, value => value.length === before.length - 1 && terminal!.count === value.length, 'cierre individual');
    assert.deepEqual(await snapshotSessions(), before.filter(p => p.id !== id));
    const result = await js<TerminalResult<TerminalState>>(`window.desktop.terminal.getState(${quote(removed.session)})`);
    assert.equal(result.ok, false);
  };
  const divider = (id: string) => `${node(id)} > .terminal-pane-divider`;
  const ratio = (id: string) => js<number>(`Number(document.querySelector(${quote(divider(id))}).getAttribute('aria-valuenow'))`);
  const dividerGesture = async (id: string, axis: 'vertical' | 'horizontal', cancel?: 'Escape' | 'blur' | 'hidden') => {
    const r = await box(divider(id)), before = await ratio(id);
    const sessions = await snapshotSessions();
    const x = r.x + r.width / 2, y = r.y + r.height / 2;
    mouse('mouseDown', x, y);
    await until(() => js<boolean>(`document.activeElement===document.querySelector(${quote(divider(id))})`), Boolean, 'separador enfocado');
    const dx = axis === 'vertical' ? 45 : 0, dy = axis === 'horizontal' ? 32 : 0;
    mouse('mouseMove', x + dx, y + dy, true);
    await until(() => ratio(id), value => Math.abs(value - before) > 1, 'ratio por pointer real');
    if (cancel === 'Escape') key('Escape');
    if (cancel === 'blur') key('Tab');
    if (cancel === 'hidden') {
      // Electron keeps Page Visibility "visible" when background throttling is
      // disabled. Enable it only for this native hide/show transaction.
      main!.webContents.setBackgroundThrottling(true);
      main!.hide();
      await until(() => js<boolean>('document.hidden'), Boolean, 'documento realmente oculto');
      main!.show(); main!.focus(); main!.webContents.focus();
      main!.webContents.setBackgroundThrottling(false);
    }
    if (cancel) await until(() => ratio(id), value => Math.abs(value - before) < 0.01, `rollback ${cancel}`);
    mouse('mouseUp', x + dx, y + dy);
    await settle();
    if (cancel) assert.ok(Math.abs(await ratio(id) - before) < 0.01, 'pointerup posterior no confirma un gesto cancelado');
    await assertSessions(sessions);
  };
  const waitCrumbs = async (pane: Pane, cwd: string) => {
    assert.equal((await state(pane.session)).directoryNavigation, true, 'fixture PowerShell debe soportar breadcrumbs');
    await until(panes, value => !!value.find(p => p.id === pane.id)?.cwd && samePath(value.find(p => p.id === pane.id)!.cwd!, cwd), `breadcrumb propio ${pane.id}`);
  };
  const closeWindow = async () => {
    assert.ok(main);
    assert.deepEqual(await js<unknown[]>('window.__split.errors'), [], 'sin errores de PTY durante el recorrido');
    const window = main;
    const closed = once(window, 'closed');
    window.close();
    let timer: NodeJS.Timeout | undefined;
    try { await Promise.race([closed, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Cierre coordinado no terminó')), 12000); })]); }
    finally { clearTimeout(timer); }
    main = null;
    assert.ok(drained, 'protectClose debe esperar shutdown/drain');
    assert.ok(closeSubmissionSeen, 'el renderer envió snapshot final; no aceptar fallback por deadline');
    assert.equal(terminal!.count, 0);
    coordinatedClose = true;
  };
  const git = async (...args: string[]) => execute('git', ['-c', 'core.hooksPath=NUL', '-c', 'commit.gpgSign=false', '-C', repositoryB, ...args], { windowsHide: true, timeout: 10000 });
  const ownChildren = async (pid: number): Promise<NativeChild[]> => {
    assert.ok(Number.isInteger(pid) && pid > 0);
    const command = `$ErrorActionPreference='Stop';[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);$rows=@(Get-CimInstance Win32_Process -Filter 'ParentProcessId = ${pid}' | Select-Object ProcessId,ParentProcessId,Name);ConvertTo-Json -InputObject $rows -Compress`;
    const { stdout } = await execute(join(process.env['SystemRoot']!, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(command, 'utf16le').toString('base64')], { windowsHide: true, timeout: 10000 });
    const rows: unknown = JSON.parse(stdout);
    assert.ok(Array.isArray(rows));
    return rows.map((row: unknown) => {
      const value = record(row), child = value['ProcessId'], parent = value['ParentProcessId'], name = value['Name'];
      assert.ok(typeof child === 'number' && Number.isInteger(child) && child > 0 && parent === pid && typeof name === 'string');
      return { pid: child, parent, name };
    });
  };

  try {
    await mkdir(evidence, { recursive: true });
    if (stage === 'primary' || stage === 'agent') {
      for (const directory of [directoryA, repositoryB, directoryC]) await mkdir(directory, { recursive: true });
      await git('init', '-q', '-b', 'pane-base');
      await git('-c', 'user.name=Split fixture', '-c', 'user.email=split@invalid.local', 'commit', '-q', '--allow-empty', '-m', 'isolated fixture');
      await git('branch', 'pane-updated');
      const store = new WorkspaceStore(profile);
      assert.ok((await store.save({ schemaVersion: 1, id: workspaceId, name: 'Workspace A', activeId: null, windows: [],
        camera: { x: 0, y: 0, scale: 1 }, defaultTerminal: { profile: 'powershell', cwd: stage === 'agent' ? repositoryB : directoryA } })).ok);
      await store.drain();
      if (stage === 'agent') {
        const home = sandbox('CODEX_HOME');
        // Fresh fixture only: disable update/telemetry and select the file store
        // so the CLI cannot consult the user's credential store.
        assert.equal(existsSync(join(home, 'auth.json')), false);
        assert.equal(existsSync(join(home, 'config.toml')), false);
        await writeFile(join(home, 'config.toml'), 'check_for_update_on_startup = false\ncli_auth_credentials_store = "file"\n[analytics]\nenabled = false\n[feedback]\nenabled = false\n');
      }
    } else assert.ok(existsSync(join(profile, 'orbita.sqlite')), 'reapertura de SQLite real en otro proceso');
    await app.whenReady();
    session.defaultSession.enableNetworkEmulation({ offline: true });
    registerUiProtocol();
    let allowed = (_id: string) => false, refresh = () => {};
    registerDesktopIpc(() => main);
    // The real composer asks for inventory/state on mount. Deny every execution
    // capability in this harness rather than discovering/starting installed agents.
    ipcMain.handle('assistant:list-agents', () => ({ ok: true, agents: [] }));
    ipcMain.handle('assistant:action', (_event, input: unknown): ChatState => {
      const action = parseChatAction(input);
      if (action?.kind !== 'state') consoleErrors.push(`Acción de asistente inesperada: ${action?.kind ?? 'inválida'}`);
      return { agent: action?.agent ?? 'codex', name: 'Disabled in split test', connected: false, account: '', version: '', models: [], selected: '', history: [], running: [] };
    });
    const projects = registerProjectIpc(profile, () => main, async () => directoryA, undefined, undefined, id => allowed(id), hub);
    const profiles = new TerminalProfileCatalog(profile), settings = new SettingsStore(profile);
    const agents = stage === 'agent' ? new AgentLauncher(profile) : undefined;
    if (agents) registerAgentIpc(() => main, agents);
    registerProfileIpc(() => main, profiles); registerSettingsIpc(() => main, settings);
    drainStores = async () => { await Promise.all([projects.drain(), profiles.drain(), settings.drain(), agents?.drain()]); };
    terminal = registerTerminalIpc(async () => directoryA, () => refresh(), projects.terminalDirectory, id => allowed(id), profiles, agents, hub);
    if (stage === 'agent') {
      // Observe actual node-pty spawns/exit notifications, forwarding every call
      // unchanged to the real native addon. No PTY or launcher stub is used.
      const native: typeof import('node-pty') = require('node-pty');
      const original = native.spawn;
      const subscriptions: import('node-pty').IDisposable[] = [];
      native.spawn = (...args: Parameters<typeof original>) => {
        for (const key of ['HOME', 'USERPROFILE', 'APPDATA', 'CODEX_HOME']) {
          assert.equal(args[2]?.env?.[key], process.env[key], `entorno aislado de la PTY: ${key}`);
          sandbox(key);
        }
        const pty = original(...args);
        const value: NativeSpawn = { pid: pty.pid, executable: args[0], args: args[1], cwd: args[2]?.cwd };
        nativeSpawns.push(value);
        subscriptions.push(pty.onExit(event => { value.exit = event; }));
        return pty;
      };
      restoreNativeSpawn = () => { native.spawn = original; for (const subscription of subscriptions) subscription.dispose(); };
    }
    workspace = registerWorkspaceIpc(profile, () => main, (snapshot, scoped) => main ? terminal!.snapshot(main.webContents, snapshot, scoped) : snapshot,
      { loaded: projects.workspaceLoaded, beforeClose: async () => { closeSubmissionSeen = true; await drainStores(); }, collection: {
        loaded: projects.collectionLoaded, legacyProject: projects.legacyProject,
        sessionCount: (owner, id) => terminal!.workspaceCount(owner.webContents, id),
        removed: async (owner, id) => { terminal!.closeWorkspace(owner.webContents, id); await projects.removeWorkspace(id); },
      } });
    allowed = workspace.hasWorkspace; refresh = workspace.refresh;
    main = createWindow(false); main.setContentSize(1440, 980);
    main.webContents.setBackgroundThrottling(false);
    main.webContents.on('console-message', event => { if (event.level === 'error') consoleErrors.push(event.message); });
    main.webContents.on('render-process-gone', (_event, detail) => consoleErrors.push(`renderer-gone: ${detail.reason}`));
    terminal.allow(main.webContents, 'workspace');
    workspace.protectClose(main, async () => { await terminal!.shutdown(); drained = true; });
    await loadUi(main); main.show(); main.focus(); main.webContents.focus();
    await until(() => js<string>(`document.querySelector('.workspace-slot:not([inert])')?.dataset.workspaceId??''`), id => id === workspaceId, 'workspace A listo');
    await js(`(()=>{window.__split={data:{},errors:[],exits:[],stacks:[]};
      const originalError=console.error;
      console.error=(...args)=>{window.__split.stacks.push(args.map(value=>value?.stack??String(value)).join(' '));originalError.apply(console,args)};
      window.desktop.terminal.onData(e=>{window.__split.data[e.id]=((window.__split.data[e.id]??'')+e.data).slice(-65536)});
      window.desktop.terminal.onError(e=>window.__split.errors.push(e));
      window.desktop.terminal.onExit(e=>window.__split.exits.push(e));})()`);

    if (stage === 'primary') {
      await click('.shell-title button[title="Nueva terminal"]');
      const original = (await until(panes, value => value.length === 1 && !!value[0]?.session, 'PTY fuente'))[0]!;
      await until(() => state(original.session), value => value.cwdTracking === 'observed', 'cwd inicial observado');
      assert.ok(samePath((await state(original.session)).cwd, directoryA));
      const frameId = await js<string>(`document.querySelector('${frame}').dataset.windowId`);
      assert.equal(original.id, frameId);
      const initialBox = await box(frame);
      await frameGesture(`${frame} .spatial-window-grip`, 80 - initialBox.x, 100 - initialBox.y);
      const size = await geometry();
      await frameGesture(`${frame} [data-edge="se"]`, 1120 - size.width, 650 - size.height);
      await js(`const p=document.querySelector('select[aria-label="Shell de nuevas terminales"]');p.value='cmd';p.dispatchEvent(new Event('change',{bubbles:true}))`);
      await nativeCommand(original.id, `Set-Location -LiteralPath ${literal(repositoryB)}`);
      await until(() => state(original.session), value => samePath(value.cwd, repositoryB), 'cd a repositorio B después de crear');
      await waitCrumbs(original, repositoryB);
      check('source-context-after-cd', { source: await state(original.session), defaultCwd: directoryA, defaultProfile: 'cmd' });

      const fixture = join(profile, 'agent-like.cjs');
      await writeFile(fixture, `const fs=require('node:fs');let tick=0;const file=process.argv[2];function beat(){const value={runId:${quote(runId)},pid:process.pid,tick:++tick};fs.writeFileSync(file+'.tmp',JSON.stringify(value));fs.renameSync(file+'.tmp',file);process.stdout.write('AGENT-LIKE-TICK '+tick+'\\r\\n')}beat();setInterval(beat,300);setTimeout(()=>process.exit(0),300000);`);
      const nodeExe = process.env['ORBITA_SPLIT_NODE']; assert.ok(nodeExe && isAbsolute(nodeExe));
      await nativeCommand(original.id, `& ${literal(nodeExe)} ${literal(fixture)} ${literal(heartbeatFile)}`);
      await until(async () => existsSync(heartbeatFile) ? heartbeat() : null, value => !!value && alive(value.pid), 'fixture agent-like viva ANTES de dividir');
      const live = await heartbeat();
      check('agent-like-before-split', live);
      await capture('source-live-before-split');
      const second = await split(original.id, 'vertical');
      await nativeCommand(second.id, `git status --short; if ($LASTEXITCODE -eq 0) { [IO.File]::WriteAllText(${literal(join(profile, 'git-simultaneous.txt'))}, 'GIT-SIMULTANEOUS') }`);
      await until(async () => existsSync(join(profile, 'git-simultaneous.txt')), Boolean, 'Git ejecutado mientras sigue la fixture');
      assert.ok(alive(live.pid));
      const third = await split(second.id, 'horizontal');
      const fourth = await split(original.id, 'horizontal');
      await until(panes, value => value.length === 4 && value.every(p => p.branch === 'pane-base'), 'cuatro cabeceras Git reales');
      await until(async () => (await heartbeat()).tick, value => value > live.tick, 'proceso fuente continúa después de reparentar');
      for (const pane of [second, third, fourth]) {
        assert.equal((await state(pane.session)).profile, 'powershell', 'no heredar default CMD');
        await waitCrumbs(pane, repositoryB);
      }
      assert.equal(hub.count(repositoryB), 4); assert.ok(hubResources().observers > 0, 'observadores filesystem reales');
      check('both-axes-both-children', { panes: await panes(), process: await heartbeat(), resources: hubResources() });
      await capture('nested-live-process');

      // Observe native watcher invalidation without explicit inspect/refresh/focus.
      const eventStart = gitEvents.length;
      await git('switch', '-q', 'pane-updated');
      await until(panes, value => value.every(p => p.branch === 'pane-updated'), 'watcher actualiza varias cabeceras sin refresh');
      for (const pane of await panes()) assert.ok(gitEvents.slice(eventStart).includes(pane.session));
      check('shared-git-invalidation', { notified: gitEvents.slice(eventStart), headers: await panes() });

      await nativeCommand(third.id, `Set-Location -LiteralPath ${literal(directoryC)}`);
      await until(() => state(third.session), value => samePath(value.cwd, directoryC), 'tercera hoja navega independiente');
      await until(panes, value => value.find(p => p.id === third.id)?.branch === null && value.filter(p => p.id !== third.id).every(p => p.branch === 'pane-updated'), 'solo tercera hoja sin Git');
      await waitCrumbs(third, directoryC);
      for (const pane of [original, second, fourth]) assert.ok(samePath((await state(pane.session)).cwd, repositoryB));
      assert.equal(hub.count(repositoryB), 3);
      check('independent-cwd-breadcrumbs', await panes());
      const recipients: { pane: string; pid: string }[] = [];
      for (const pane of [second, third, fourth]) {
        const receipt = join(profile, `input-${pane.id}.txt`), token = `NATIVE-${pane.id}`;
        await nativeCommand(pane.id, `[IO.File]::WriteAllText(${literal(receipt)}, [string]$PID); Write-Output '${token}'`);
        const pid = await until(() => readFile(receipt, 'utf8').catch(() => ''), value => /^\d+$/.test(value), 'entrada nativa llegó a PowerShell');
        await until(() => output(pane.session), value => value.includes(token), 'salida de sesión destinataria');
        for (const other of await panes()) if (other.id !== pane.id) assert.ok(!(await output(other.session)).includes(token), 'sin entrada cruzada');
        recipients.push({ pane: pane.id, pid });
      }
      assert.equal(new Set(recipients.map(r => r.pid)).size, recipients.length);
      check('native-focus-input-routing', recipients);

      const rootSplit = await js<string>(`document.querySelector('.terminal-pane-split').dataset.splitId`);
      const horizontal = await js<string>(`document.querySelector('.terminal-pane-split.horizontal').dataset.splitId`);
      const gridBefore = await Promise.all((await panes()).map(p => state(p.session)));
      await dividerGesture(rootSplit, 'vertical');
      await until(async () => Promise.all((await panes()).map(p => state(p.session))), states => states.some((s, i) => s.cols !== gridBefore[i]!.cols), 'drag cambia cuadrícula PTY');
      await dividerGesture(horizontal, 'horizontal');
      await dividerGesture(rootSplit, 'vertical', 'Escape');
      await dividerGesture(rootSplit, 'vertical', 'blur');
      await dividerGesture(rootSplit, 'vertical', 'hidden');
      await nativeClick(divider(horizontal)); const priorKey = await ratio(horizontal); key('Down');
      await until(() => ratio(horizontal), value => Math.abs(value - priorKey) > 1, 'teclado nativo del separador');
      check('native-divider-resize-cancel', { vertical: await ratio(rootSplit), horizontal: await ratio(horizontal), cancel: ['Escape', 'blur', 'hidden'] });
      const retained = await snapshotSessions();
      await frameGesture(`${frame} .spatial-window-grip`, 16, 10);
      await frameGesture(`${frame} [data-edge="se"]`, -50, 30);
      await settle(); await delay(200);
      const gridAfterResize = await Promise.all((await panes()).map(p => state(p.session)));
      await click('button[title="Alejar"]');
      const cameraAfterZoom = await js<string>(`document.querySelector('.canvas-world').style.transform`);
      await js(`document.querySelector('workspace-viewport:not([inert]) .workspace-viewport').focus()`); key('Right');
      await until(() => js<string>(`document.querySelector('.canvas-world').style.transform`), value => value !== cameraAfterZoom, 'pan nativo de cámara después de zoom');
      await assertSessions(retained);
      assert.deepEqual(await Promise.all((await panes()).map(p => state(p.session))), gridAfterResize, 'cámara no cambia cuadrícula');
      await click('button[title="Restablecer zoom al 100 %"]');
      check('canvas-retains-sessions', { retained, geometry: await geometry() });
      await capture('independent-leaf-and-dividers');

      const expanded = await geometry();
      await frameGesture(`${frame} [data-edge="se"]`, 520 - expanded.width, 300 - expanded.height);
      const scrollSurface = () => js<{ width: number; height: number; scrollWidth: number; scrollHeight: number; left: number; top: number; leaves: { width: number; height: number }[] }>(`(()=>{const e=document.querySelector('${frame} .spatial-window-content');return {width:e.clientWidth,height:e.clientHeight,scrollWidth:e.scrollWidth,scrollHeight:e.scrollHeight,left:e.scrollLeft,top:e.scrollTop,leaves:[...e.querySelectorAll('.terminal-pane')].map(p=>({width:p.clientWidth,height:p.clientHeight}))}})()`);
      const minimum = await until(scrollSurface, value => value.scrollWidth > value.width && value.scrollHeight > value.height && value.leaves.every(p => p.width >= 320 && p.height >= 180), 'mínimos por hoja y scroll interno del marco pequeño');
      const scrollBox = await box(`${frame} .spatial-window-content`);
      main.webContents.sendInputEvent({ type: 'mouseWheel', x: Math.round(scrollBox.x + 20), y: Math.round(scrollBox.y + 16), deltaX: -100, deltaY: -100, wheelTicksX: -1, wheelTicksY: -1, canScroll: true });
      await until(scrollSurface, value => value.left > 0 || value.top > 0, 'rueda desplaza superficie interna');
      await assertSessions(retained);
      check('minimum-leaf-internal-scroll', minimum);
      await capture('minimum-size-internal-scroll');
      await frameGesture(`${frame} [data-edge="se"]`, expanded.width - 520, expanded.height - 300);

      assert.ok(alive(live.pid), 'proceso vivo justo antes de cerrar ORIGINAL');
      await closePane(original.id);
      await until(async () => alive(live.pid), value => !value, 'cerrar original termina solo su proceso hijo propio');
      await closePane(fourth.id); await closePane(second.id);
      assert.equal(await js(`document.querySelectorAll('.terminal-pane-split').length`), 0);
      assert.equal((await panes())[0]!.session, third.session); assert.notEqual(third.id, frameId);
      await until(focused, id => id === third.id, 'colapso restaura foco al superviviente');
      await until(disk, value => value?.windows[0]?.panes?.kind === 'terminal' && value.windows[0].panes.id === third.id, 'hoja explícita ID distinto del marco en SQLite');
      await until(async () => hubResources(), value => Object.values(value).every(count => count === 0), 'último consumidor Git libera observadores');
      assert.deepEqual(hubResources(), emptyGit);
      check('close-original-collapse', { survivor: third, processTerminated: !alive(live.pid) });
      await capture('survivor-different-frame-id');

      const fifth = await split(third.id, 'vertical');
      await nativeCommand(fifth.id, `Set-Location -LiteralPath ${literal(repositoryB)}`);
      await until(() => state(fifth.session), value => samePath(value.cwd, repositoryB), 'nueva hoja vuelve a Git');
      const sixth = await split(fifth.id, 'horizontal');
      const newRoot = await js<string>(`document.querySelector('.terminal-pane-split').dataset.splitId`);
      await dividerGesture(newRoot, 'vertical');
      await nativeFocus(fifth.id);
      await until(disk, value => value?.windows[0]?.activePaneId === fifth.id && !!value.windows[0].panes && leaves(value.windows[0].panes).length === 3 && leaves(value.windows[0].panes).find(p => p.id === sixth.id)?.terminal.cwd === repositoryB, 'snapshot mixto enriquecido por Main en SQLite');
      check('resplit-surviving-leaf', await panes());
      const oldSessions = (await panes()).map(p => p.session);
      await capture('saved-mixed-tree');
      await closeWindow();
      const snapshot = await saved(), serialized = JSON.stringify(snapshot);
      for (const id of [...oldSessions, original.session]) assert.ok(!serialized.includes(id), 'SQLite no persiste identidad PTY');
      assert.ok(!/AGENT-LIKE|NATIVE-|Write-Output|agent-like\.cjs/.test(serialized), 'sin comandos ni salida persistidos');
      assert.ok(snapshot.windows[0]?.panes?.kind === 'split');
      assert.equal(snapshot.defaultTerminal.profile, 'cmd'); assert.equal(snapshot.defaultTerminal.cwd, directoryA);
      await writeFile(join(evidence, 'expected.json'), JSON.stringify({ runId, snapshot, oldSessions, fixturePid: live.pid }, null, 2));
      check('sqlite-snapshot', snapshot);
    } else if (stage === 'restore') {
      const expected = record(JSON.parse(await readFile(join(evidence, 'expected.json'), 'utf8')) as unknown);
      assert.equal(expected['runId'], runId);
      const snapshot = validateWorkspace(expected['snapshot']);
      const oldSessions = expected['oldSessions']; assert.ok(Array.isArray(oldSessions) && oldSessions.every(id => typeof id === 'string'));
      const fixturePid = expected['fixturePid']; assert.ok(typeof fixturePid === 'number' && Number.isInteger(fixturePid));
      const tree = snapshot.windows[0]?.panes; assert.ok(tree);
      const restored = await until(panes, value => value.length === leaves(tree).length && value.every(p => p.session) && terminal!.count === value.length, 'reapertura crea PTY nuevas');
      await rememberViews();
      assert.deepEqual(restored.map(p => p.id), leaves(tree).map(p => p.id));
      for (const pane of restored) {
        assert.ok(!oldSessions.includes(pane.session));
        const config: SavedTerminal = leaves(tree).find(p => p.id === pane.id)!.terminal;
        await until(() => state(pane.session), value => value.cwdTracking === 'observed' && samePath(value.cwd, config.cwd!), 'perfil/cwd restaurados');
        assert.equal((await state(pane.session)).profile, config.profile);
        await waitCrumbs(pane, config.cwd!);
      }
      await until(focused, id => id === snapshot.windows[0]!.activePaneId, 'foco restaurado en hoja activa');
      assert.deepEqual(await saved(), snapshot, 'SQLite conserva geometría, cámara, ratios, foco y configuraciones');
      const assertRatios = async (pane: SavedPane): Promise<void> => {
        if (pane.kind === 'terminal') return;
        assert.ok(Math.abs(await ratio(pane.id) - pane.ratio * 100) < 0.1);
        await assertRatios(pane.first); await assertRatios(pane.second);
      };
      await assertRatios(tree);
      await until(panes, value => value.filter(p => p.cwd && samePath(p.cwd, repositoryB)).length === 2 && value.filter(p => p.cwd && samePath(p.cwd, repositoryB)).every(p => p.branch === 'pane-updated'), 'Git restaurado en ambas cabeceras');
      assert.equal(hub.count(repositoryB), 2);
      assert.ok(!alive(fixturePid));
      for (const pane of restored) assert.ok(!(await output(pane.session)).includes('AGENT-LIKE-TICK'), 'no replay del proceso');
      check('sqlite-reopen-new-sessions', { snapshot, restored });
      await capture('reopened-mixed-tree');
      while ((await panes()).length > 1) await closePane((await panes())[0]!.id);
      await click(`${frame} .spatial-window-close`);
      await until(async () => terminal!.count, count => count === 0, 'última hoja libera PTY');
      await until(async () => hubResources(), value => Object.values(value).every(count => count === 0), 'Git libera watchers y consultas');
      check('all-leaves-release-git', hubResources());

      // Git Bash is optional on the host; when present, exercise its real OSC cwd path.
      if ((await detectWindowsShells()).has('gitbash')) {
        await js(`const p=document.querySelector('select[aria-label="Shell de nuevas terminales"]');p.value='gitbash';p.dispatchEvent(new Event('change',{bubbles:true}))`);
        await click('.shell-title button[title="Nueva terminal"]');
        const bash = (await until(panes, value => value.length === 1 && !!value[0]?.session, 'Git Bash nativo'))[0]!;
        await until(() => state(bash.session), value => value.cwdTracking === 'observed', 'Git Bash PROMPT_COMMAND comunica cwd');
        await nativeCommand(bash.id, `cd '${repositoryB.replaceAll('\\', '/').replaceAll("'", "'\\''")}'`);
        await until(() => state(bash.session), value => samePath(value.cwd, repositoryB), 'Git Bash confirma cd externo');
        const child = await split(bash.id, 'vertical');
        assert.equal((await state(child.session)).profile, 'gitbash');
        check('gitbash-observed-cwd', { bash, child });
      } else check('gitbash-unavailable', 'No instalado; no se simula soporte nativo.');
      await closeWindow();
    } else {
      current = 'resolver Codex real instalado';
      const invocation = await resolveAgentInvocation('codex');
      if (!invocation) {
        const candidates = (process.env['PATH'] ?? '').split(delimiter).map(path => path.replace(/^"(.*)"$/, '$1')).filter(isAbsolute)
          .flatMap(path => ['codex.exe', 'codex.cmd', 'codex.ps1'].map(name => join(path, name))).filter(existsSync);
        agentEvidence = { availability: candidates.length ? 'blocked' : 'not-installed', candidates };
        assert.equal(candidates.length, 0, 'Hay instalación Codex en PATH pero el resolver la rechazó; no tratar como ausencia opcional.');
        optionalUnavailable = true;
        check('real-codex-unavailable', agentEvidence);
        await closeWindow();
      } else {
        assert.ok(agents);
        const version = await execute(invocation.executable, [...invocation.args, '--version'], { cwd: repositoryB, windowsHide: true, timeout: 15000 });
        const versionText = version.stdout.trim();
        assert.match(versionText, /codex-cli\s+\d+\.\d+/i, 'versión del CLI instalado, sin autenticación');
        agentEvidence = { availability: 'installed', invocation, version: versionText, codexHome: sandbox('CODEX_HOME'), network: 'renderer offline; no login/prompts; update/analytics/feedback disabled in fresh fixture' };
        check('real-codex-resolved', agentEvidence);
        await agentApi<void>(`remember('codex','powershell')`);
        const catalog = await agentApi<AgentCatalog>('list()');
        assert.equal(catalog.preferredAgent, 'codex'); assert.equal(catalog.preferredProfile, 'powershell');
        assert.equal(catalog.agents.find(agent => agent.id === 'codex')?.available, true);
        await click('.agent-trigger'); await click('.agent-new');
        const dialog = 'orbita-agent-panel dialog[aria-label="Lanzar agente CLI"]';
        await until(() => js<boolean>(`document.querySelector(${quote(dialog)})?.matches(':modal') && document.querySelector(${quote(dialog + ' select')})?.value==='codex' && !document.querySelector(${quote(dialog + ' button[type=submit]')})?.disabled`), Boolean, 'lanzador real Codex seleccionado');
        await click(dialog + ' button[type=submit]');
        const source = (await until(panes, value => value.length === 1 && !!value[0]?.session && terminal!.count === 1, 'vista de agente real enlazada'))[0]!;
        const sourceState = await state(source.session);
        assert.equal(sourceState.agent, 'codex'); assert.equal(sourceState.profile, 'powershell');
        assert.equal(sourceState.cwdTracking, 'agent-launch'); assert.ok(samePath(sourceState.cwd, repositoryB));
        assert.equal(nativeSpawns.length, 1);
        const sourceProcess = nativeSpawns[0]!;
        assert.equal(sourceProcess.executable, invocation.executable); assert.deepEqual(sourceProcess.args, invocation.args);
        assert.ok(samePath(sourceProcess.cwd!, repositoryB)); assert.ok(alive(sourceProcess.pid));
        await until(() => output(source.session), text => /codex|sign in|log in|welcome/i.test(stripVTControlCharacters(text)), 'salida TUI real de Codex sin enviar entrada', 30000);
        const nativeChildren = await until(() => ownChildren(sourceProcess.pid), values => values.some(value => /^codex(?:\.exe)?$/i.test(value.name) && alive(value.pid)), 'proceso nativo Codex hijo del launcher');
        Object.assign(agentEvidence, { source, sourceState, sourceProcess, nativeChildren });
        await writeFile(join(evidence, 'agent-tui-output.txt'), stripVTControlCharacters(await output(source.session)));
        const initialBox = await box(frame);
        await frameGesture(`${frame} .spatial-window-grip`, 80 - initialBox.x, 100 - initialBox.y);
        const size = await geometry();
        await frameGesture(`${frame} [data-edge="se"]`, 1120 - size.width, 650 - size.height);
        await capture('real-codex-tui-before-split');
        check('real-codex-tui-live', { source, sourceProcess, nativeChildren });

        const child = await split(source.id, 'vertical');
        assert.equal(nativeSpawns.length, 2, 'una invocación Codex real y una shell nueva');
        const shell = nativeSpawns[1]!, childState = await state(child.session);
        assert.match(shell.executable, /[\\/]powershell\.exe$/i);
        assert.equal(childState.agent, undefined); assert.equal(childState.profile, 'powershell');
        assert.ok(samePath(childState.cwd, repositoryB)); assert.notEqual(shell.pid, sourceProcess.pid);
        assert.ok(alive(sourceProcess.pid));
        assert.ok(nativeChildren.some(value => /^codex(?:\.exe)?$/i.test(value.name) && alive(value.pid)));
        check('real-agent-split-no-agent-copy', { source: await state(source.session), child: childState, sourceProcess, shell });
        const receiptFile = join(profile, 'real-codex-concurrent-git.json');
        await nativeCommand(child.id, `$result=@(git status --short);$code=$LASTEXITCODE;if($code -eq 0){[IO.File]::WriteAllText(${literal(receiptFile)},(ConvertTo-Json -Compress -InputObject @{runId=${literal(runId!)};cwd=(Get-Location).ProviderPath;pid=$PID;gitExit=$code;status=($result -join [char]10)}))}`);
        const receipt = record(await until(() => readFile(receiptFile, 'utf8').then(text => JSON.parse(text) as unknown).catch(() => null), value => value !== null, 'recibo Git real concurrente'));
        assert.equal(receipt['runId'], runId); assert.equal(receipt['pid'], shell.pid); assert.equal(receipt['gitExit'], 0); assert.equal(receipt['status'], '');
        assert.ok(typeof receipt['cwd'] === 'string' && samePath(receipt['cwd'], repositoryB));
        assert.ok(alive(sourceProcess.pid) && nativeChildren.some(value => /^codex(?:\.exe)?$/i.test(value.name) && alive(value.pid)), 'Codex real sigue vivo durante Git');
        assert.equal((await state(source.session)).status, 'running');
        await until(panes, values => values.length === 2 && values.every(value => value.branch === 'pane-base'), 'Git contextual en agente y shell hija');
        await capture('real-codex-and-concurrent-git');
        Object.assign(agentEvidence, { child, shell, receipt });
        check('real-codex-concurrent-git', { receipt, codexPid: sourceProcess.pid, nativeChildren });

        await closePane(source.id);
        await until(async () => !alive(sourceProcess.pid) && nativeChildren.every(value => !alive(value.pid)), Boolean, 'cerrar source termina Codex real y wrapper propios');
        assert.ok(alive(shell.pid)); assert.equal((await panes())[0]!.session, child.session);
        assert.equal((await state(child.session)).status, 'running');
        const survivorReceipt = join(profile, 'real-codex-surviving-shell.txt');
        await nativeCommand(child.id, `[IO.File]::WriteAllText(${literal(survivorReceipt)},[string]$PID)`);
        await until(() => readFile(survivorReceipt, 'utf8').catch(() => ''), value => value === String(shell.pid), 'shell hija sigue aceptando comandos tras cerrar Codex');
        await capture('real-agent-closed-shell-survives');
        check('real-agent-close-shell-survives', { child, shell, codexTerminated: !alive(sourceProcess.pid), nativeChildrenTerminated: nativeChildren.every(value => !alive(value.pid)) });
        await closeWindow();
        assert.ok(!alive(shell.pid));
        await until(async () => nativeSpawns.every(value => !!value.exit), Boolean, 'onExit nativo de ambas PTY reales');
        Object.assign(agentEvidence, { nativeSpawns, allOwnedPidsTerminated: nativeSpawns.every(value => !alive(value.pid)), noAuthFile: !existsSync(join(sandbox('CODEX_HOME'), 'auth.json')) });
        assert.equal(agentEvidence['noAuthFile'], true);
      }
    }
    assert.deepEqual(consoleErrors, [], 'sin errores del renderer');
    const gitBeforeSettle = hubResources(), gitSettleStarted = Date.now();
    await until(async () => hubResources(), value => Object.values(value).every(count => count === 0), 'Git pendiente se libera tras cierre coordinado');
    assert.deepEqual(hubResources(), emptyGit);
    check('coordinated-shutdown-drain', { coordinatedClose, closeSubmissionSeen, drained, sessions: terminal.count, git: hubResources(), gitBeforeSettle, gitSettleMs: Date.now() - gitSettleStarted });
  } catch (error) {
    failure = error;
    console.error(`FAIL ${current}`, error);
    try {
      const fixture = existsSync(heartbeatFile) ? await heartbeat() : null;
        await writeFile(join(evidence, `${stage}-failure-main-state.json`), JSON.stringify({ sessions: terminal?.count ?? 0, git: hubResources(), fixture, fixtureAlive: fixture ? alive(fixture.pid) : null, agentEvidence, nativeSpawns }, null, 2));
    } catch (diagnosticError) { console.error('Diagnóstico Main incompleto', diagnosticError); }
    if (main && !main.isDestroyed()) {
      try {
        if (!main.isVisible()) main.show();
        await capture('failure');
        await writeFile(join(evidence, `${stage}-failure-state.json`), JSON.stringify(await js(`({focus:document.activeElement?.outerHTML,hidden:document.hidden,body:document.body.innerText,events:window.__split})`), null, 2));
      } catch (diagnosticError) { console.error('Diagnóstico incompleto', diagnosticError); }
    }
  } finally {
    // Failure also drains before destroy/exit. Never skip ConPTY shutdown on success.
    try {
      await terminal?.shutdown(); drained = true;
      hub.close(); await drainStores(); await workspace?.shutdown();
    } catch (error) { failure ??= error; console.error('Error de shutdown', error); }
    if (main && !main.isDestroyed()) main.destroy();
    main = null;
    restoreNativeSpawn();
  }
  await writeFile(join(evidence, `${stage}.json`), JSON.stringify({ runId, stage, startedAt, finishedAt: new Date().toISOString(),
    status: failure ? 'failed' : optionalUnavailable ? 'unavailable' : 'passed', optionalUnavailable, agentEvidence, nativeSpawns, current, error: failure instanceof Error ? failure.stack : failure ? String(failure) : null,
    environment: { platform: process.platform, arch: process.arch, electron: process.versions.electron, node: process.versions.node, windows: process.getSystemVersion() },
    profile, checks, screenshots, consoleErrors, coordinatedClose, closeSubmissionSeen, drained, sessions: terminal?.count ?? 0, git: hubResources(),
    limits: stage === 'agent' ? ['Codex CLI real: solo TUI de bienvenida/login; sin entrada al agente, login ni inferencia.', 'HOME/CODEX_HOME/APPDATA temporales; UI offline; sin garantías de firewall del host.', 'Sin certificación manual, DPI físico ni instalador.'] : ['Fixture AGENT-LIKE local para el recorrido general; Codex real corresponde a la fase agent separada.', 'Máximo nativo de este recorrido: cuatro hojas; capacidad global16/depth/storage corresponden a tests unitarios independientes.', 'Sin certificación manual, DPI físico ni instalador.'] }, null, 2));
  if (failure) throw failure;
}

void run().then(() => app.exit(0), (error: unknown) => { console.error(error); app.exit(1); });

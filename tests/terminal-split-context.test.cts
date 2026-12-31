import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import Module = require('node:module');
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test, type TestContext } from 'node:test';
import type { IpcMainInvokeEvent, WebContents } from 'electron';
import type { IPty, IWindowsPtyForkOptions } from 'node-pty';
import { TerminalSessionManager, type TerminalLaunch } from '../src/core/terminal/session-manager.cjs';
import * as shells from '../src/core/terminal/windows-shell.cjs';
import { TerminalProfileCatalog } from '../src/core/terminal/profile-catalog.cjs';
import { AgentLauncher } from '../src/core/terminal/agent-launcher.cjs';
import { CwdTracker } from '../src/core/terminal/cwd-tracker.cjs';
import type { TerminalFailure, TerminalResult, TerminalState } from '../src/shared/terminal-api.js';
import type { ProfileId } from '../src/shared/terminal-profiles.js';

// Exercise the real Main handlers and Core with inert PTYs, without Electron or
// native processes. Module replacements are isolated to this node:test worker.
function replaceModule(path: string, value: unknown): () => void {
    const original = require.cache[path];
    const replacement = new Module(path);
    replacement.filename = path;
    replacement.loaded = true;
    replacement.exports = value;
    require.cache[path] = replacement;
    return () => { if (original) require.cache[path] = original; else delete require.cache[path]; };
}

class InertPty implements IPty {
    readonly pid = 1;
    readonly process = 'inert-fixture';
    handleFlowControl = false;
    killed = false;
    readonly writes: (string | Buffer)[] = [];
    private readonly dataListeners = new Set<(data: string) => void>();
    private readonly exitListeners = new Set<(event: { exitCode: number }) => void>();
    constructor(readonly executable: string, readonly args: string | string[], readonly options: IWindowsPtyForkOptions) {}
    get cols() { return this.options.cols ?? 80; }
    get rows() { return this.options.rows ?? 24; }
    readonly onData = (listener: (data: string) => void) => { this.dataListeners.add(listener); return { dispose: () => this.dataListeners.delete(listener) }; };
    readonly onExit = (listener: (event: { exitCode: number }) => void) => { this.exitListeners.add(listener); return { dispose: () => this.exitListeners.delete(listener) }; };
    data(value: string): void { for (const listener of [...this.dataListeners]) listener(value); }
    exit(): void { for (const listener of [...this.exitListeners]) listener({ exitCode: 0 }); }
    resize(cols: number, rows: number): void { this.options.cols = cols; this.options.rows = rows; }
    clear(): void {}
    write(data: string | Buffer): void { this.writes.push(data); }
    kill(): void { this.killed = true; queueMicrotask(() => this.exit()); }
    pause(): void {}
    resume(): void {}
}
const spawned: InertPty[] = [];
const restorePty = replaceModule(require.resolve('node-pty'), {
    spawn: (executable: string, args: string[] | string, options: IWindowsPtyForkOptions): IPty => {
        const pty = new InertPty(executable, args, options); spawned.push(pty); return pty;
    },
});
type Handler = (event: IpcMainInvokeEvent, ...args: unknown[]) => Promise<TerminalResult<unknown>>;
const handlers = new Map<string, Handler>();
const restoreElectron = replaceModule(require.resolve('electron'), {
    ipcMain: { handle: (channel: string, handler: Handler) => handlers.set(channel, handler) },
    protocol: { registerSchemesAsPrivileged: () => {} },
});
const { registerTerminalIpc }: typeof import('../src/main/terminal-ipc.cjs') = require('../src/main/terminal-ipc.cjs');
after(() => { restorePty(); restoreElectron(); });

class Document extends EventEmitter {
    readonly mainFrame = { url: 'workspace://app/', origin: 'workspace://app' };
    readonly sent: unknown[] = [];
    isDestroyed() { return false; }
    getURL() { return this.mainFrame.url; }
    send(channel: string, data: unknown): void { this.sent.push({ channel, data }); }
    get contents(): WebContents { return this as unknown as WebContents; }
    get event(): IpcMainInvokeEvent { return { sender: this, senderFrame: this.mainFrame } as unknown as IpcMainInvokeEvent; }
}
const grid = { cols: 80, rows: 24 };
const custom: ProfileId = 'custom:4059cfd6-e5c6-4c4b-bbf2-62cf7b750d83';
const osc = (path: string) => `\x1b]9;9;${path}\x07`;
const latestPty = () => spawned[spawned.length - 1];
function value<T>(result: TerminalResult<T>): T { assert.equal(result.ok, true, JSON.stringify(result)); if (!result.ok) throw new Error(); return result.value; }
function failure(result: TerminalResult<unknown>, code: TerminalFailure['code']): void { assert.equal(result.ok, false); if (!result.ok) assert.equal(result.error.code, code); }
function gate() {
    let release!: () => void;
    let enter!: () => void;
    const entered = new Promise<void>(resolve => { enter = resolve; });
    const waiting = new Promise<void>(resolve => { release = resolve; });
    return { enter, entered, waiting, release };
}
async function directories() {
    const root = await mkdtemp(join(tmpdir(), 'orbita-split-core-'));
    const target = join(root, 'niño (externo); $literal');
    await mkdir(target);
    return { root, target };
}
async function core(t: TestContext) {
    const { root, target } = await directories();
    const changes: { id: string; cwd: string }[] = [];
    const sessions = new TerminalSessionManager((id, cwd) => changes.push({ id, cwd }));
    t.after(async () => { sessions.closeAll(); await sessions.drain(); await rm(root, { recursive: true, force: true }); });
    const launch = (profile: ProfileId): TerminalLaunch => ({ profile, cwd: root, executable: process.execPath, args: ['base-shell-profile'] });
    return { root, target, sessions, changes, launch };
}
async function ipc(t: TestContext) {
    handlers.clear();
    const context = await directories();
    const profiles = new TerminalProfileCatalog(context.root);
    const agents = new AgentLauncher(context.root);
    let agentCalls = 0;
    let projectCalls = 0;
    t.mock.method(agents, 'resolve', async () => { agentCalls++; return { executable: process.execPath, args: ['agent-process-only'], mode: 'exe' as const }; });
    const workspaces = new Set(['one', 'two']);
    const manager = registerTerminalIpc(undefined, undefined, async () => { projectCalls++; return context.root; }, id => workspaces.has(id), profiles, agents);
    const owner = new Document();
    const other = new Document();
    manager.allow(owner.contents, 'workspace'); manager.allow(other.contents, 'workspace');
    t.after(async () => { await manager.shutdown(); await profiles.drain(); await agents.drain(); await rm(context.root, { recursive: true, force: true }); });
    const invoke = async <T = unknown,>(channel: string, args: unknown[], document = owner): Promise<TerminalResult<T>> => {
        const handler = handlers.get(`terminal:${channel}`); assert.ok(handler);
        return await handler(document.event, ...args) as TerminalResult<T>;
    };
    const create = (request: Record<string, unknown>, document = owner) => invoke<TerminalState>('create', [{ ...grid, cwd: context.root, profile: 'cmd', workspaceId: 'one', ...request }], document);
    const saveCustom = async () => {
        await profiles.save({ id: null, revision: 0, selection: null, name: 'Shell personalizada', args: ['base-shell-profile'], directory: { kind: 'fixed', path: context.root } }, process.execPath, () => true);
        return (await profiles.list()).catalog.profiles[0].id;
    };
    return { ...context, profiles, manager, owner, other, workspaces, invoke, create, saveCustom, agentCalls: () => agentCalls, projectCalls: () => projectCalls };
}
const windows = { skip: process.platform !== 'win32' };

test('Core distingue capacidad y señal; PowerShell/CMD/Git Bash conservan el último cwd observado durante un proceso', windows, async t => {
    const { root, target, sessions, launch } = await core(t);
    for (const profile of ['powershell', 'pwsh', 'cmd', 'gitbash'] as const) {
        const state = await sessions.create({ ...grid, directoryNavigation: true }, () => true, launch(profile));
        const pty = latestPty();
        assert.equal(state.cwdTracking, 'pending');
        assert.throws(() => sessions.splitContext(state.id), { code: 'CWD_UNAVAILABLE' });
        pty.data(osc(root));
        assert.equal(sessions.getState(state.id).cwdTracking, 'observed', 'una señal del mismo cwd también confirma observación');
        const metadata = osc(target);
        pty.data(metadata.slice(0, 8)); pty.data(metadata.slice(8));
        sessions.write(state.id, 'long-running-process\r');
        pty.data('process output; not a prompt');
        assert.deepEqual(sessions.splitContext(state.id), { profile, cwd: target });
        assert.equal(pty.killed, false);
        assert.deepEqual(pty.writes, ['long-running-process\r']);
        if (profile === 'gitbash') assert.equal(pty.options.env?.['PROMPT_COMMAND'], shells.GIT_BASH_PROMPT_COMMAND);
        if (profile === 'cmd') assert.match(pty.options.env?.['PROMPT'] ?? '', /\$E\]9;9;\$P/);
    }
});

test('Core bloquea custom sin señal, acepta metadatos compatibles y no infiere cwd del texto del prompt', windows, async t => {
    const { target, sessions, launch, changes } = await core(t);
    const state = await sessions.create(grid, () => true, launch(custom));
    const pty = latestPty();
    assert.equal(state.profile, custom);
    assert.equal(state.cwdTracking, 'unavailable');
    pty.data(`PS ${target}> `); pty.data(osc('relative')); pty.data(osc('C:\\bad\x00'));
    assert.throws(() => sessions.splitContext(state.id), { code: 'CWD_UNAVAILABLE' });
    assert.equal(changes.length, 0);
    pty.data(osc(target));
    assert.deepEqual(sessions.splitContext(state.id), { profile: custom, cwd: target });
    assert.equal(sessions.getState(state.id).cwdTracking, 'observed');
    assert.deepEqual(changes, [{ id: state.id, cwd: target }]);
    pty.exit();
    assert.throws(() => sessions.splitContext(state.id), { code: 'NOT_RUNNING' });
});

test('Core fija cwd de agentes al lanzamiento y conserva perfil shell base, incluido custom', windows, async t => {
    const { root, target, sessions, launch, changes } = await core(t);
    for (const profile of ['cmd', 'gitbash', custom] as const) {
        const state = await sessions.create({ ...grid, agent: 'codex', directoryNavigation: true }, () => true,
            { ...launch(profile), args: ['agent-process-only'] });
        const pty = latestPty();
        pty.data(osc(target));
        assert.equal(sessions.getState(state.id).cwd, root);
        assert.equal(state.cwdTracking, 'agent-launch');
        assert.equal(state.directoryNavigation, false);
        assert.deepEqual(sessions.splitContext(state.id), { profile, cwd: root });
    }
    assert.equal(changes.length, 0);
});

test('Core revalida cwd de launches resueltos y propiedad después del await antes de spawn', windows, async t => {
    const { target, sessions, launch } = await core(t);
    const before = spawned.length;
    await assert.rejects(sessions.create(grid, () => true, { ...launch(custom), cwd: join(target, 'missing') }), { code: 'INVALID_CWD' });
    const barrier = gate();
    const resolveDirectory = shells.resolveTerminalDirectory;
    t.mock.method(shells, 'resolveTerminalDirectory', async (path?: string) => { const cwd = await resolveDirectory(path); barrier.enter(); await barrier.waiting; return cwd; });
    let owned = true;
    const pending = sessions.create(grid, () => owned, launch(custom));
    await barrier.entered; owned = false; barrier.release();
    await assert.rejects(pending, { code: 'NOT_AUTHORIZED' });
    assert.equal(spawned.length, before);
    assert.equal(sessions.size, 0);
});

test('Git Bash real ejecuta integración fija por env en inicio y tras cd con rutas Unicode/literales', windows, async t => {
    const executable = (await shells.detectWindowsShells()).get('gitbash');
    if (!executable) { t.skip('Git Bash no está instalado.'); return; }
    const { root, target } = await directories();
    t.after(() => rm(root, { recursive: true, force: true }));
    const shell = await shells.resolveWindowsShell('gitbash', root);
    // A fresh, owned interactive process with piped test input. Bash itself runs
    // PROMPT_COMMAND at each prompt, using the exact platform argv used by Core.
    const { stdout, stderr } = await new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
        const child = execFile(executable, shell.args, {
            cwd: root, timeout: 10_000, encoding: 'utf8', env: { ...process.env, PS1: '', PROMPT_COMMAND: shells.GIT_BASH_PROMPT_COMMAND, ORBITA_TEST_DIRECTORY: target.replaceAll('\\', '/') },
        }, (error, stdout, stderr) => { if (error) reject(error); else resolve({ stdout, stderr }); });
        child.stdin?.end('builtin cd -- "$ORBITA_TEST_DIRECTORY"\nexit\n');
    });
    assert.doesNotMatch(stderr, /command not found|No such file|invalid option/);
    const parts = stdout.split('\x07').filter(Boolean);
    assert.equal(parts.length, 2);
    const tracker = new CwdTracker();
    assert.equal(tracker.accept(parts[0] + '\x07'), root);
    assert.equal(tracker.accept(parts[1] + '\x07'), target);
});

test('IPC resuelve split en Main: ignora cwd/perfil del cliente, PTY nueva y proceso fuente intacto', windows, async t => {
    const f = await ipc(t);
    const source = value(await f.create({ windowId: 'source' }));
    const sourcePty = latestPty(); sourcePty.data(osc(f.target));
    value(await f.invoke('write', [source.id, 'active-process\r']));
    const child = value(await f.create({ windowId: 'child', splitFrom: source.id, profile: 'gitbash', cwd: join(f.root, 'client-missing') }));
    assert.equal(child.cwd, f.target);
    assert.equal(child.profile, 'cmd');
    assert.equal(child.agent, undefined);
    assert.notEqual(child.id, source.id);
    assert.equal(latestPty().options.cwd, f.target);
    assert.deepEqual(latestPty().args, ['/d']);
    assert.deepEqual(sourcePty.writes, ['active-process\r']);
    assert.equal(sourcePty.killed, false);
    latestPty().data(osc(f.root));
    const grandchild = value(await f.create({ windowId: 'grandchild', splitFrom: child.id }));
    assert.equal(grandchild.cwd, f.root);
    assert.equal(value(await f.invoke<TerminalState>('state', [source.id])).cwd, f.target);
    assert.equal(f.projectCalls(), 0);
    assert.equal(f.agentCalls(), 0);
});

test('IPC valida origen propio, workspace, frame/documento y payload unknown antes de crear', windows, async t => {
    const f = await ipc(t);
    const source = value(await f.create({ windowId: 'source' })); latestPty().data(osc(f.root));
    const split = { windowId: 'child', splitFrom: source.id };
    const before = spawned.length;
    failure(await f.create(split, f.other), 'NOT_AUTHORIZED');
    failure(await f.create({ ...split, workspaceId: 'two' }), 'NOT_AUTHORIZED');
    failure(await f.create({ ...split, workspaceId: undefined }), 'NOT_AUTHORIZED');
    failure(await f.create({ ...split, splitFrom: 'a19bcde4-9939-451a-8143-bff35c41cf6a' }), 'NOT_FOUND');
    for (const input of [{ ...split, splitFrom: '' }, { ...split, splitFrom: {} }, { ...split, windowId: undefined },
        { ...split, agent: 'codex' }, { ...split, projectId: 'a19bcde4-9939-451a-8143-bff35c41cf6a' },
        { ...split, worktree: f.root }, { ...split, resumeDirectory: true }, { ...split, executable: process.execPath }]) {
        failure(await f.create(input), 'INVALID_ARGUMENT');
    }
    const handler = handlers.get('terminal:create'); assert.ok(handler);
    const invalidFrame = { ...f.owner.event, senderFrame: { ...f.owner.mainFrame } } as unknown as IpcMainInvokeEvent;
    failure(await handler(invalidFrame, { ...grid, ...split, workspaceId: 'one' }), 'NOT_AUTHORIZED');
    f.owner.mainFrame.url = 'workspace://app/?wrong=1';
    failure(await f.create(split), 'NOT_AUTHORIZED');
    f.owner.mainFrame.url = 'workspace://app/';
    assert.equal(spawned.length, before);
    assert.equal(f.manager.count, 1);
    assert.equal(f.agentCalls(), 0); assert.equal(f.projectCalls(), 0);
});

test('IPC custom exige señal y usa resumeDirectory: true para preservar ID/cwd frente a política fija', windows, async t => {
    const f = await ipc(t);
    const profile = await f.saveCustom();
    const source = value(await f.create({ windowId: 'source', profile }));
    const sourcePty = latestPty();
    failure(await f.create({ windowId: 'child', splitFrom: source.id }), 'CWD_UNAVAILABLE');
    sourcePty.data(osc(f.target));
    const child = value(await f.create({ windowId: 'child', splitFrom: source.id }));
    assert.equal(child.cwd, f.target);
    assert.equal(child.profile, profile);
    assert.equal(child.agent, undefined);
    assert.deepEqual(latestPty().args, ['base-shell-profile']);
    assert.equal(latestPty().options.cwd, f.target);
});

test('IPC dividir agente custom inicia su perfil shell, sin invocación/argv/agente heredados', windows, async t => {
    const f = await ipc(t);
    const profile = await f.saveCustom();
    const source = value(await f.create({ windowId: 'source', profile, agent: 'codex' }));
    const sourcePty = latestPty();
    assert.deepEqual(sourcePty.args, ['agent-process-only']);
    sourcePty.data(osc(f.target));
    const child = value(await f.create({ windowId: 'child', splitFrom: source.id }));
    assert.equal(source.profile, profile); assert.equal(child.profile, profile);
    assert.equal(child.cwd, f.root); assert.equal(child.agent, undefined);
    assert.deepEqual(latestPty().args, ['base-shell-profile']);
    assert.equal(f.agentCalls(), 1);
    assert.equal(sourcePty.killed, false); assert.deepEqual(sourcePty.writes, []);
    assert.equal(value(await f.invoke<TerminalState>('state', [source.id])).agent, 'codex');
});

for (const reason of ['close', 'exit', 'navigation', 'renderer-gone', 'workspace', 'cwd'] as const) {
    test(`IPC revalida propiedad/generación/contexto tras resolver perfil: ${reason}`, windows, async t => {
        const f = await ipc(t);
        const profile = await f.saveCustom();
        const source = value(await f.create({ windowId: 'source', profile }));
        const sourcePty = latestPty(); sourcePty.data(osc(f.root));
        const barrier = gate();
        const resolveProfile = f.profiles.resolve.bind(f.profiles);
        const resolveMock = t.mock.method(f.profiles, 'resolve', async (...args: Parameters<typeof resolveProfile>) => {
            barrier.enter(); await barrier.waiting; return resolveProfile(...args);
        });
        const before = spawned.length;
        const pending = f.create({ windowId: 'child', splitFrom: source.id });
        await barrier.entered;
        if (reason === 'close') value(await f.invoke('close', [source.id]));
        if (reason === 'exit') sourcePty.exit();
        if (reason === 'navigation') f.owner.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false });
        if (reason === 'renderer-gone') f.owner.emit('render-process-gone');
        if (reason === 'workspace') f.workspaces.delete('one');
        if (reason === 'cwd') sourcePty.data(osc(f.target));
        barrier.release();
        failure(await pending, 'NOT_AUTHORIZED');
        assert.equal(spawned.length, before, 'no PTY ni fallback de shell tras invalidación');
        resolveMock.mock.restore();
        f.workspaces.add('one');
        value(await f.create({ windowId: 'child', profile }));
        assert.equal(spawned.length, before + 1, 'libera la reserva del destino al fallar');
    });
}

test('IPC rechaza fuente finalizada, cwd desaparecido y destino duplicado; respeta límite de 16', windows, async t => {
    const f = await ipc(t);
    const source = value(await f.create({ windowId: 'source' }));
    const sourcePty = latestPty(); sourcePty.data(osc(f.target));
    const before = spawned.length;
    await rm(f.target, { recursive: true });
    failure(await f.create({ windowId: 'child', splitFrom: source.id }), 'INVALID_CWD');
    sourcePty.data(osc(f.root));
    failure(await f.create({ windowId: 'source', splitFrom: source.id }), 'INVALID_ARGUMENT');
    sourcePty.exit();
    failure(await f.create({ windowId: 'child', splitFrom: source.id }), 'NOT_RUNNING');
    assert.equal(spawned.length, before);
    value(await f.invoke('close', [source.id]));
    const live = value(await f.create({ windowId: 'live' })); latestPty().data(osc(f.root));
    for (let i = 1; i < 16; i++) value(await f.create({ windowId: `limit-${i}` }));
    failure(await f.create({ windowId: 'overflow', splitFrom: live.id }), 'LIMIT');
    assert.equal(f.manager.count, 16);
});

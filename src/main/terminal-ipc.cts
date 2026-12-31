import { BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent, type WebContents } from 'electron';
import { MAX_TERMINAL_SESSIONS, TerminalSessionManager, type TerminalLaunch } from '../core/terminal/session-manager.cjs';
import { resolveWindowsShell, TerminalFault } from '../core/terminal/windows-shell.cjs';
import { listDirectories } from '../core/terminal/directory-listing.cjs';
import type { CreateTerminal, TerminalResult, TerminalSize } from '../shared/terminal-api.js';
import type { SavedPane, SavedTerminal, WorkspaceSnapshot } from '../shared/workspace-api.js';
import { isWorkspaceUrl, uiOrigin, uiUrls } from './window.cjs';
import { ProjectFault } from '../core/projects/project-validation.cjs';
import { hasUnsafePasteControls, MAX_CLIPBOARD_TEXT } from '../shared/clipboard-text.js';
import { isBuiltinProfile, isCustomProfile } from '../shared/terminal-profiles.js';
import type { TerminalProfileCatalog } from '../core/terminal/profile-catalog.cjs';
import type { AgentLauncher } from '../core/terminal/agent-launcher.cjs';
import { AGENTS, isAgentId } from '../shared/agent-api.js';
import type { GitContextHub } from './git-context.cjs';
import { GitFault, isOid } from '../core/git/git-repository.cjs';
import type { GitResult, GitSnapshot } from '../shared/git-api.js';

const invalid = () => new TerminalFault('INVALID_ARGUMENT', 'Parámetros de terminal no válidos.');
const denied = () => new TerminalFault('NOT_AUTHORIZED', 'La sesión o el documento no están autorizados.');
const record = (value: unknown): Record<string, unknown> => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
    return value as Record<string, unknown>;
};
function size(input: unknown): TerminalSize {
    const { cols, rows } = record(input);
    if (typeof cols !== 'number' || !Number.isInteger(cols) || cols < 2 || cols > 500 ||
        typeof rows !== 'number' || !Number.isInteger(rows) || rows < 1 || rows > 300) throw invalid();
    return { cols, rows };
}
function createRequest(input: unknown): CreateTerminal {
    const data = record(input);
    const { cwd, profile, directoryNavigation, windowId, projectId, worktree, workspaceId, resumeDirectory, agent, splitFrom } = data;
    const splitSource = splitFrom === undefined ? undefined : sessionId(splitFrom);
    if (Object.keys(data).some(key => !['cols', 'rows', 'cwd', 'profile', 'directoryNavigation', 'windowId', 'projectId', 'worktree', 'workspaceId', 'resumeDirectory', 'agent', 'splitFrom'].includes(key))) throw invalid();
    if (splitFrom !== undefined) {
        if (!windowId || agent !== undefined || projectId !== undefined || worktree !== undefined || resumeDirectory !== undefined) throw invalid();
    }
    if (agent !== undefined && (!isAgentId(agent) || !workspaceId || !windowId)) throw invalid();
    if (resumeDirectory !== undefined && (resumeDirectory !== true || (!agent && !isCustomProfile(profile)) || !cwd || !!projectId)) throw invalid();
    if (workspaceId !== undefined && (!windowId || typeof workspaceId !== 'string' || !workspaceId.trim() || workspaceId.length > 64 || /[\x00-\x1f]/.test(workspaceId))) throw invalid();
    if (worktree !== undefined && (!projectId || typeof worktree !== 'string' || worktree.length > 4096 || !/^[a-z]:[\\/][^:\x00-\x1f\x7f]+$/i.test(worktree))) throw invalid();
    if (projectId !== undefined && (typeof projectId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(projectId) || !windowId || cwd !== undefined)) throw invalid();
    if (windowId !== undefined && (typeof windowId !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(windowId))) throw invalid();
    if (cwd !== undefined && (typeof cwd !== 'string' || cwd.length === 0 || cwd.length > 4096 || cwd.includes('\0'))) throw invalid();
    if (profile !== undefined && !isBuiltinProfile(profile) && !isCustomProfile(profile)) throw invalid();
    if (directoryNavigation !== undefined && typeof directoryNavigation !== 'boolean') throw invalid();
    return { ...size(data), cwd, profile, directoryNavigation, windowId, projectId, worktree, workspaceId, resumeDirectory, agent, splitFrom: splitSource };
}
function sessionId(input: unknown): string {
    if (typeof input !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(input)) throw invalid();
    return input;
}

async function chooseDirectory(owner: BrowserWindow): Promise<string | null> {
    const result = await dialog.showOpenDialog(owner, { title: 'Directorio inicial de las terminales', properties: ['openDirectory'] });
    return result.canceled ? null : result.filePaths[0] ?? null;
}

const frameKey = (workspaceId: string | undefined, windowId: string) => JSON.stringify([workspaceId ?? null, windowId]);

export function registerTerminalIpc(pickDirectory = chooseDirectory, cwdChanged: () => void = () => {},
    projectDirectory?: (owner: WebContents, projectId: string, windowId: string, current: () => boolean, worktree?: string, workspaceId?: string) => Promise<string>,
    workspaceAllowed: (workspaceId: string) => boolean = () => false, profiles?: TerminalProfileCatalog, agents?: AgentLauncher, gitHub?: GitContextHub) {
    const sessions = new TerminalSessionManager((id, cwd) => {
        cwdChanged();
        gitHub?.release(id);
        const owner = owners.get(id);
        if (owner && !owner.isDestroyed() && allowed.get(owner)?.url === owner.getURL()) owner.send('terminal:cwd', { id, cwd });
    });
    const frames = new Map<string, { key: string; workspaceId?: string; windowId: string }>();
    const completed = new Map<WebContents, Map<string, { workspaceId?: string; windowId: string; configuration: SavedTerminal }>>();
    const owners = new Map<string, WebContents>();
    const allowed = new Map<WebContents, { url: string; generation: number }>();
    const choosing = new Set<WebContents>();
    let listing = 0;
    let pendingCreates = 0;
    const creatingFrames = new Map<WebContents, Set<string>>();

    const isAuthorized = (event: IpcMainInvokeEvent) => !event.sender.isDestroyed() && allowed.has(event.sender) &&
        event.senderFrame !== null && event.senderFrame === event.sender.mainFrame &&
        event.senderFrame.origin === uiOrigin && event.senderFrame.url === allowed.get(event.sender)?.url;
    const owns = (sender: WebContents, input: unknown, close = false) => {
        const id = sessionId(input);
        const owner = owners.get(id);
        if (owner && owner !== sender) throw denied();
        if (!owner && !close) throw new TerminalFault('NOT_FOUND', 'La sesión no existe o ya se cerró.');
        return id;
    };
    function route<T>(name: string, arity: number, handler: (event: IpcMainInvokeEvent, args: unknown[]) => T | Promise<T>) {
        ipcMain.handle(`terminal:${name}`, async (event, ...args: unknown[]): Promise<TerminalResult<T>> => {
            try {
                if (!isAuthorized(event)) throw denied();
                if (args.length !== arity) throw invalid();
                return { ok: true, value: await handler(event, args) };
            } catch (error) {
                return {
                    ok: false, error: error instanceof TerminalFault ? { code: error.code, message: error.message }
                        : error instanceof ProjectFault ? { code: error.code === 'NOT_AUTHORIZED' ? 'NOT_AUTHORIZED' : error.code === 'DIRECTORY_UNAVAILABLE' || error.code === 'NOT_FOUND' ? 'INVALID_CWD' : 'PTY_FAILURE', message: error.message }
                        : { code: 'PTY_FAILURE', message: 'La pseudoterminal no pudo completar la operación.' }
                };
            }
        });
    }
    route('choose-directory', 0, async event => {
        const owner = BrowserWindow.fromWebContents(event.sender);
        if (!owner || !isWorkspaceUrl(allowed.get(event.sender)?.url ?? '')) throw denied();
        if (choosing.has(event.sender)) return null;
        const generation = allowed.get(event.sender)?.generation;
        choosing.add(event.sender);
        try {
            const selected = await pickDirectory(owner);
            if (allowed.get(event.sender)?.generation !== generation || !isAuthorized(event)) throw denied();
            return selected;
        } finally { choosing.delete(event.sender); }
    });
    route('create', 1, async (event, [input]) => {
        const request = createRequest(input);
        if (request.workspaceId !== undefined && !workspaceAllowed(request.workspaceId)) throw denied();
        const source = request.splitFrom === undefined ? undefined : owns(event.sender, request.splitFrom);
        const sourceContext = () => {
            if (!source) return undefined;
            if (!frames.has(source) || frames.get(source)?.workspaceId !== request.workspaceId) throw denied();
            return sessions.splitContext(source);
        };
        const context = sourceContext();
        const frame = request.windowId && { key: frameKey(request.workspaceId, request.windowId), workspaceId: request.workspaceId, windowId: request.windowId };
        const pendingFrames = creatingFrames.get(event.sender) ?? new Set<string>();
        if (frame && (pendingFrames.has(frame.key) || [...frames].some(([id, other]) => other.key === frame.key && owners.get(id) === event.sender))) throw new TerminalFault('INVALID_ARGUMENT', 'El marco ya tiene una terminal o una creación pendiente.');
        if (frame) completed.get(event.sender)?.delete(frame.key);
        if (sessions.size + pendingCreates >= MAX_TERMINAL_SESSIONS) throw new TerminalFault('LIMIT', 'Se alcanzó el límite de 16 sesiones simultáneas.');
        const generation = allowed.get(event.sender)?.generation;
        const current = () => {
            if (allowed.get(event.sender)?.generation !== generation || !isAuthorized(event) || (request.workspaceId !== undefined && !workspaceAllowed(request.workspaceId))) return false;
            if (!source) return true;
            if (owners.get(source) !== event.sender || !frames.has(source) || frames.get(source)?.workspaceId !== request.workspaceId) return false;
            const state = sessions.getState(source);
            return state.status === 'running' && state.profile === context?.profile && state.cwd === context?.cwd;
        };
        pendingCreates++;
        if (frame) { pendingFrames.add(frame.key); creatingFrames.set(event.sender, pendingFrames); }
        try {
            if (context) {
                // Only Main/Core supply the source context. No process invocation or
                // project/worktree/agent context is inherited into this fresh shell.
                return await create({ cols: request.cols, rows: request.rows, windowId: request.windowId, workspaceId: request.workspaceId,
                    directoryNavigation: request.directoryNavigation, profile: context.profile, cwd: context.cwd, resumeDirectory: true });
            }
            if (request.projectId) {
                if (!projectDirectory || !request.windowId) throw denied();
                const cwd = await projectDirectory(event.sender, request.projectId, request.windowId, current, request.worktree, request.workspaceId);
                if (!current()) throw denied();
                return await create({ ...request, cwd });
            }
            return await create(request);
        } finally {
            pendingCreates--;
            if (frame) pendingFrames.delete(frame.key);
            if (!pendingFrames.size && creatingFrames.get(event.sender) === pendingFrames) creatingFrames.delete(event.sender);
        }
        async function create(resolved: CreateTerminal) {
            const profile = resolved.profile;
            let launch: TerminalLaunch | undefined = isCustomProfile(profile) ? await profiles?.resolve(profile, resolved.cwd, !!resolved.projectId, resolved.resumeDirectory) : undefined;
            if (!current()) throw denied();
            if (resolved.agent) {
                if (!agents || (isCustomProfile(profile) && !launch)) throw denied();
                const invocation = await agents.resolve(resolved.agent);
                if (!current()) throw denied();
                const context = launch ?? await resolveWindowsShell(isBuiltinProfile(resolved.profile) ? resolved.profile : undefined, resolved.cwd);
                if (!current()) throw denied();
                launch = { profile: context.profile, cwd: context.cwd, name: AGENTS[resolved.agent], ...invocation };
            }
            const state = await sessions.create(resolved, current, launch);
            if (!current()) { sessions.close(state.id, false); throw denied(); }
            owners.set(state.id, event.sender);
            if (frame) frames.set(state.id, frame);
            return state;
        }
    });
    route('write', 2, ({ sender }, [id, data]) => {
        if (typeof data !== 'string' || data.length === 0 || data.length > 16 * 1024) throw invalid();
        sessions.write(owns(sender, id), data);
    });
    route('resize', 2, ({ sender }, [id, input]) => sessions.resize(owns(sender, id), size(input)));
    route('list-directories', 3, async ({ sender }, [id, path, search]) => {
        if ((path !== null && (typeof path !== 'string' || path.length > 4096)) || typeof search !== 'string' || search.length > 120) throw invalid();
        sessions.directory(owns(sender, id));
        if (listing >= 8) throw new TerminalFault('LIMIT', 'Hay demasiadas consultas de carpetas pendientes.');
        listing++;
        try { return await listDirectories(path, search); } finally { listing--; }
    });
    route('change-directory', 3, (event, [id, path, prompt]) => {
        if (typeof path !== 'string' || path.length > 4096 || typeof prompt !== 'string' || !/^[0-9a-f]{32}$/.test(prompt)) throw invalid();
        const key = owns(event.sender, id);
        const generation = allowed.get(event.sender)?.generation;
        return sessions.directory(key).change(path, prompt, () => allowed.get(event.sender)?.generation === generation && isAuthorized(event) && owners.get(key) === event.sender);
    });
    route('insert-powershell-paste', 3, (event, [id, text, prompt]) => {
        if (typeof text !== 'string' || text.length > MAX_CLIPBOARD_TEXT || !/[\r\n\t]/.test(text) || hasUnsafePasteControls(text) ||
            typeof prompt !== 'string' || !/^[0-9a-f]{32}$/.test(prompt)) throw invalid();
        const key = owns(event.sender, id);
        const generation = allowed.get(event.sender)?.generation;
        return sessions.directory(key).insertPaste(text, prompt, () => allowed.get(event.sender)?.generation === generation &&
            isAuthorized(event) && owners.get(key) === event.sender);
    });
    route('state', 1, ({ sender }, [id]) => sessions.getState(owns(sender, id)));
    if (gitHub) {
        const gitRoute = (name: string, handler: (event: IpcMainInvokeEvent, args: unknown[]) => Promise<GitSnapshot>) => {
            ipcMain.handle(`terminal:git-${name}`, async (event, ...args: unknown[]): Promise<GitResult<GitSnapshot>> => {
                try {
                    if (!isAuthorized(event)) throw denied();
                    return { ok: true, value: await handler(event, args) };
                } catch (error) {
                    const fault = error instanceof GitFault ? error : null;
                    return { ok: false, error: { code: fault?.code ?? 'NOT_AUTHORIZED', message: fault?.message ?? 'La sesión Git no está disponible.' } };
                }
            });
        };
        gitRoute('inspect', async (event, args) => {
            if (args.length < 1 || args.length > 2 || (args.length === 2 && typeof args[1] !== 'boolean')) throw invalid();
            const id = owns(event.sender, args[0]);
            const cwd = sessions.getState(id).cwd;
            try {
                const snapshot = await gitHub.inspect(id, cwd, args[1] === true);
                if (sessions.getState(id).cwd !== cwd) { gitHub.release(id); throw new GitFault('STALE', 'La terminal cambió de directorio.'); }
                return snapshot;
            }
            catch (error) { gitHub.release(id); throw error; }
        });
        gitRoute('switch', async (event, args) => {
            if (args.length !== 2) throw invalid();
            const id = owns(event.sender, args[0]);
            const data = record(args[1]);
            if (Object.keys(data).some(field => !['branch', 'newBranch', 'expectedRoot', 'expectedBranch', 'expectedHead', 'expectedTarget'].includes(field)) ||
                typeof data.branch !== 'string' || !data.branch || data.branch.length > 512 || data.branch.startsWith('-') || /[\x00-\x1f]/.test(data.branch) ||
                typeof data.expectedRoot !== 'string' || data.expectedRoot.length > 4096 ||
                (data.expectedBranch !== null && (typeof data.expectedBranch !== 'string' || data.expectedBranch.length > 512)) ||
                (data.expectedHead !== null && !isOid(data.expectedHead)) ||
                (data.newBranch !== undefined && typeof data.newBranch !== 'boolean') ||
                (data.newBranch ? data.expectedTarget !== null : !isOid(data.expectedTarget))) throw invalid();
            const cwd = sessions.getState(id).cwd;
            const generation = allowed.get(event.sender)?.generation;
            const current = () => isAuthorized(event) && allowed.get(event.sender)?.generation === generation && owners.get(id) === event.sender && sessions.getState(id).cwd === cwd;
            const snapshot = await gitHub.inspect(id, cwd);
            const owner = BrowserWindow.fromWebContents(event.sender);
            if (!owner || !current()) throw denied();
            const result = await gitHub.repository.switchBranch(cwd, {
                branch: data.branch, newBranch: data.newBranch, expectedRoot: data.expectedRoot, expectedBranch: data.expectedBranch,
                expectedHead: data.expectedHead, expectedTarget: data.expectedTarget as string | null,
            }, async () => {
                if (!current()) return false;
                const count = gitHub.count(snapshot.root);
                return (await dialog.showMessageBox(owner, {
                    type: 'warning', title: data.newBranch ? 'Crear rama local' : 'Cambiar rama local',
                    message: data.newBranch ? `¿Crear y activar «${data.branch}»?` : `¿Cambiar a «${data.branch}»?`,
                    detail: `Directorio: ${snapshot.root}\n${count} terminal${count === 1 ? '' : 'es'} de Órbita tiene${count === 1 ? '' : 'n'} detectado este directorio de trabajo. Los procesos y agentes activos pueden ver archivos de otra rama.`,
                    buttons: ['Cancelar', 'Continuar'], defaultId: 0, cancelId: 0, noLink: true,
                })).response === 1 && current();
            }, current, () => {
                if (!event.sender.isDestroyed()) {
                    try { event.sender.send('terminal:git-switch-started', id); }
                    catch { /* The operation result still resolves through IPC. */ }
                }
            });
            gitHub.invalidate(result.root);
            return result;
        });
    }
    route('attach', 1, (event, [id]) => {
        const key = owns(event.sender, id);
        const generation = allowed.get(event.sender)?.generation;
        const send = (name: string, payload: unknown) => {
            const grant = allowed.get(event.sender);
            if (!event.sender.isDestroyed() && grant?.generation === generation && event.sender.getURL() === grant?.url) {
                try { event.sender.send(`terminal:${name}`, payload); return; } catch { /* The renderer can disappear during delivery. */ }
            }
            owners.delete(key);
            frames.delete(key);
            sessions.close(key, false);
        };
        sessions.attach(key, { data: payload => send('data', payload), exit: payload => send('exit', payload), error: payload => send('error', payload) });
    });
    route('ack', 2, ({ sender }, [id, sequence]) => {
        if (typeof sequence !== 'number' || !Number.isSafeInteger(sequence) || sequence < 1) throw invalid();
        sessions.acknowledge(owns(sender, id), sequence);
    });
    route('close', 1, ({ sender }, [id]) => {
        const key = owns(sender, id, true);
        gitHub?.release(key);
        const frame = frames.get(key);
        if (frame) {
            const state = sessions.getState(key);
            const saved = completed.get(sender) ?? new Map();
            saved.set(frame.key, { ...frame, configuration: { profile: state.profile, cwd: state.cwd, ...(state.agent ? { agent: state.agent } : {}) } });
            const oldest = saved.keys().next().value;
            if (saved.size > 1024 && oldest !== undefined) saved.delete(oldest);
            completed.set(sender, saved);
        }
        owners.delete(key);
        frames.delete(key);
        sessions.close(key);
    });

    const clean = (contents: WebContents) => {
        for (const [id, owner] of owners) if (owner === contents) { gitHub?.release(id); owners.delete(id); frames.delete(id); sessions.close(id, false); }
        completed.delete(contents);
        creatingFrames.delete(contents);
    };
    return {
        notifyGit(id: string): void {
            const owner = owners.get(id);
            if (owner && !owner.isDestroyed() && allowed.get(owner)?.url === owner.getURL()) owner.send('terminal:git-changed', id);
        },
        allow(contents: WebContents, mode: 'workspace' | 'welcome' | 'lab'): void {
            if (allowed.has(contents)) return;
            allowed.set(contents, { url: uiUrls[mode], generation: 0 });
            contents.on('did-start-navigation', details => {
                const current = allowed.get(contents);
                if (current !== undefined && details.isMainFrame && !details.isSameDocument) {
                    current.generation++;
                    clean(contents);
                }
            });
            contents.on('render-process-gone', () => {
                const current = allowed.get(contents);
                if (current !== undefined) current.generation++;
                clean(contents);
            });
            contents.once('destroyed', () => { allowed.delete(contents); clean(contents); });
        },
        snapshot(sender: WebContents, snapshot: WorkspaceSnapshot, scoped = false): WorkspaceSnapshot {
            const configurations = new Map<string, SavedTerminal>();
            const scope = scoped ? snapshot.id : undefined;
            const paneIds = (node: SavedPane): string[] => node.kind === 'terminal' ? [node.id] : [...paneIds(node.first), ...paneIds(node.second)];
            const visible = new Set(snapshot.windows.flatMap(window => window.panes ? paneIds(window.panes) : [window.id]));
            for (const [key, frame] of completed.get(sender) ?? []) {
                if (frame.workspaceId !== scope) continue;
                if (visible.has(frame.windowId)) configurations.set(frame.windowId, frame.configuration);
                else completed.get(sender)?.delete(key);
            }
            for (const [id, owner] of owners) {
                const frame = frames.get(id);
                if (owner !== sender || !frame || frame.workspaceId !== scope) continue;
                const state = sessions.getState(id);
                configurations.set(frame.windowId, { profile: state.profile, cwd: state.cwd, ...(state.agent ? { agent: state.agent } : {}) });
            }
            const update = (node: SavedPane): SavedPane => node.kind === 'terminal'
                ? { ...node, terminal: configurations.get(node.id) ?? node.terminal }
                : { ...node, first: update(node.first), second: update(node.second) };
            const first = (node: SavedPane): SavedTerminal => node.kind === 'terminal' ? node.terminal : first(node.first);
            return { ...snapshot, windows: snapshot.windows.map(window => {
                const panes = window.panes && update(window.panes);
                return { ...window, terminal: panes ? first(panes) : configurations.get(window.id) ?? window.terminal, ...(panes ? { panes } : {}) };
            }) };
        },
        workspaceCount(sender: WebContents, workspaceId: string): number {
            return [...frames].filter(([id, frame]) => frame.workspaceId === workspaceId && owners.get(id) === sender && sessions.getState(id).status === 'running').length
                + [...creatingFrames.get(sender) ?? []].filter(key => key.startsWith(`[${JSON.stringify(workspaceId)},`)).length;
        },
        closeWorkspace(sender: WebContents, workspaceId: string): void {
            for (const [id, frame] of frames) if (frame.workspaceId === workspaceId && owners.get(id) === sender) {
                gitHub?.release(id); owners.delete(id); frames.delete(id); sessions.close(id, false);
            }
            for (const [key, frame] of completed.get(sender) ?? []) if (frame.workspaceId === workspaceId) completed.get(sender)?.delete(key);
        },
        closeAll(): void { gitHub?.close(); allowed.clear(); owners.clear(); frames.clear(); completed.clear(); sessions.closeAll(); },
        async shutdown(): Promise<void> {
            gitHub?.close(); allowed.clear(); owners.clear(); frames.clear(); completed.clear(); sessions.closeAll();
            await sessions.drain();
        },
        get count(): number { return sessions.size; },
    };
}

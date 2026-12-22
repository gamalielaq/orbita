import { dialog, ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import { validateWorkspace, WorkspaceStore } from '../core/persistence/workspace-store.cjs';
import { initialWorkspace, validateWorkspaceCollection } from '../core/persistence/workspace-collection.cjs';
import { WorkspaceDatabase } from '../core/persistence/workspace-database.cjs';
import type { WorkspaceCollection, WorkspaceCollectionLoad, WorkspaceLoad, WorkspaceSave, WorkspaceSnapshot } from '../shared/workspace-api.js';
import { isWorkspaceUrl, uiOrigin } from './window.cjs';
import type { Settings } from '../shared/settings-api.js';

const denied = { ok: false, message: 'Solicitud de workspace no autorizada.' } as const;
const cancelled = { ok: false, message: 'Cierre de workspace cancelado.' } as const;

interface CollectionHooks {
    readonly loaded: (value: WorkspaceCollection, reconcile: boolean) => Promise<void>;
    readonly legacyProject: () => Promise<string | null>;
    readonly settings?: () => Promise<Settings>;
    readonly sessionCount: (owner: BrowserWindow, id: string) => number;
    readonly removed: (owner: BrowserWindow, id: string) => Promise<void>;
    readonly confirm?: (owner: BrowserWindow, name: string, count: number) => Promise<boolean>;
}

export function registerWorkspaceIpc(directory: string, getWindow: () => BrowserWindow | null, enrich: (snapshot: WorkspaceSnapshot, scoped?: boolean) => WorkspaceSnapshot = value => value,
    hooks: { loaded?: (snapshot: WorkspaceSnapshot | undefined, reconcile: boolean) => Promise<void>; beforeClose?: () => Promise<void>; collection?: CollectionHooks } = {}) {
    const store = new WorkspaceStore(directory);
    const collections = hooks.collection && new WorkspaceDatabase(directory, hooks.collection.legacyProject, hooks.collection.settings);
    let activeCollection: WorkspaceCollection | undefined;
    let collectionWritable = false;
    let collectionPending = Promise.resolve();
    let generation = 0;
    const removedIds = new Set<string>();
    let closing: { window: BrowserWindow; complete: () => void; submitted: boolean } | undefined;
    let pendingSaves = 0;
    let latest: WorkspaceSnapshot | undefined;
    let refreshTimer: NodeJS.Timeout | undefined;
    let dirty = false;
    const save = async (input: unknown): Promise<WorkspaceSave> => {
        try { latest = enrich(validateWorkspace(input)); }
        catch { return { ok: false, message: 'El layout no coincide con el esquema de Órbita.' }; }
        return store.save(latest);
    };
    const refresh = () => {
        dirty = true;
        if (refreshTimer || closing) return;
        refreshTimer = setTimeout(() => {
            dirty = false;
            void (activeCollection ? queueCollection(async () => { if (collectionWritable && activeCollection) await saveCollection(activeCollection); })
                : latest ? save(latest) : Promise.resolve()).finally(() => {
                refreshTimer = undefined;
                if (dirty) refresh();
            });
        }, 250);
    };
    const authorized = (event: IpcMainInvokeEvent, args: unknown[], count: number): boolean => {
        const window = getWindow();
        return args.length === count && !!window && !window.isDestroyed() && window.webContents === event.sender && !event.sender.isDestroyed() &&
            event.senderFrame === event.sender.mainFrame && event.senderFrame?.origin === uiOrigin && isWorkspaceUrl(event.senderFrame.url);
    };
    function queueCollection<T>(run: () => Promise<T>): Promise<T> {
        const result = collectionPending.then(run);
        collectionPending = result.then(() => {}, () => {});
        return result;
    }
    function drain(): Promise<void> { return Promise.all([store.drain(), collectionPending]).then(() => {}); }

    async function saveCollection(input: unknown, removing?: string): Promise<WorkspaceSave> {
        if (!collections || !collectionWritable || !activeCollection) return denied;
        let candidate;
        try {
            candidate = validateWorkspaceCollection(input);
            const previousIds = activeCollection.workspaces.map(entry => entry.layout.id);
            const nextIds = new Set(candidate.workspaces.map(entry => entry.layout.id));
            if ([...nextIds].some(id => removedIds.has(id))) return denied;
            const missing = previousIds.filter(id => !nextIds.has(id));
            if (removing === undefined ? missing.length !== 0 : missing.length !== 1 || missing[0] !== removing || nextIds.size !== previousIds.length - 1) return denied;
            candidate = { ...candidate, workspaces: candidate.workspaces.map(entry => ({ ...entry, layout: enrich(entry.layout, true) })) };
        } catch { return { ok: false, message: 'El catálogo no coincide con el esquema de Órbita.' }; }
        const result = await collections.save(candidate);
        if (result.ok) activeCollection = candidate;
        return result;
    }

    ipcMain.handle('workspace:load-collection', (event, ...args: unknown[]): Promise<WorkspaceCollectionLoad> | WorkspaceCollectionLoad | null => {
        if (!authorized(event, args, 0)) return { status: 'blocked', value: null, message: denied.message };
        if (!collections) return null;
        const epoch = generation;
        return queueCollection(async () => {
            const result = await collections.load();
            if (generation !== epoch || !authorized(event, args, 0)) return { status: 'blocked', value: null, message: denied.message };
            activeCollection = result.value ?? initialWorkspace();
            collectionWritable = result.status === 'ready';
            await hooks.collection!.loaded(activeCollection, collectionWritable);
            return result;
        });
    });
    ipcMain.handle('workspace:save-collection', async (event, ...args: unknown[]): Promise<WorkspaceSave> => {
        if (!authorized(event, args, 1) || closing?.submitted || pendingSaves >= 8) return denied;
        const epoch = generation;
        pendingSaves++;
        try { return await queueCollection(() => epoch === generation && authorized(event, args, 1) ? saveCollection(args[0]) : Promise.resolve(denied)); }
        finally { pendingSaves--; }
    });
    let removePending = false;
    ipcMain.handle('workspace:remove-entry', async (event, ...args: unknown[]): Promise<WorkspaceSave> => {
        if (!authorized(event, args, 2) || closing || removePending || !hooks.collection || typeof args[0] !== 'string') return denied;
        const [id, value] = args;
        const owner = getWindow()!;
        const epoch = generation;
        removePending = true;
        try {
            return await queueCollection(async () => {
                const entry = activeCollection?.workspaces.find(item => item.layout.id === id);
                if (!entry || !collectionWritable || epoch !== generation || !authorized(event, args, 2)) return denied;
                const count = hooks.collection!.sessionCount(owner, id);
                const confirm = hooks.collection!.confirm ?? (async (window: BrowserWindow, name: string, sessions: number) => (await dialog.showMessageBox(window, {
                    type: 'warning', title: 'Eliminar espacio de trabajo', message: `¿Eliminar el espacio «${name}»?`,
                    detail: (sessions ? `Se cerrarán únicamente las ${sessions} sesiones de terminal de este espacio. ` : 'Se quitará su distribución guardada. ') + 'Se cancelarán los turnos asociados del asistente. No se eliminarán archivos físicos de ningún proyecto.',
                    buttons: ['Cancelar', 'Quitar'], cancelId: 0, defaultId: 0, noLink: true,
                })).response === 1);
                if (!await confirm(owner, entry.layout.name, count)) return cancelled;
                if (closing || epoch !== generation || !authorized(event, args, 2) || hooks.collection!.sessionCount(owner, id) > count) return denied;
                const result = await saveCollection(value, id);
                if (result.ok) {
                    removedIds.add(id);
                    await hooks.collection!.removed(owner, id);
                }
                return result;
            });
        } finally { removePending = false; }
    });
    ipcMain.handle('workspace:finish-collection-close', async (event, ...args: unknown[]): Promise<WorkspaceSave> => {
        const request = closing;
        if (!request || request.submitted || !authorized(event, args, 1) || request.window !== getWindow() || !activeCollection) return denied;
        request.submitted = true;
        await hooks.beforeClose?.();
        const result = await queueCollection(() => saveCollection(args[0]));
        if (!result.ok) console.warn(result.message);
        setImmediate(request.complete);
        return result;
    });

    ipcMain.handle('workspace:load', (event, ...args: unknown[]): Promise<WorkspaceLoad> | WorkspaceLoad =>
        authorized(event, args, 0) && !activeCollection ? store.load().then(async result => {
            latest = result.status === 'loaded' ? result.snapshot : undefined;
            await hooks.loaded?.(('snapshot' in result ? result.snapshot : undefined) ?? undefined, result.status === 'loaded' || result.status === 'empty');
            return result;
        }) : { status: 'blocked', snapshot: null, message: denied.message });
    ipcMain.handle('workspace:save', async (event, ...args: unknown[]): Promise<WorkspaceSave> => {
        if (!authorized(event, args, 1) || closing?.submitted || activeCollection) return denied;
        if (pendingSaves >= 8) return { ok: false, message: 'Hay demasiados guardados pendientes.' };
        pendingSaves++;
        try { return await save(args[0]); } finally { pendingSaves--; }
    });
    ipcMain.handle('workspace:finish-close', async (event, ...args: unknown[]): Promise<WorkspaceSave> => {
        const request = closing;
        if (!request || request.submitted || !authorized(event, args, 1) || request.window !== getWindow() || (activeCollection && args[0] !== null)) return denied;
        request.submitted = true;
        await hooks.beforeClose?.();
        const result: WorkspaceSave = args[0] === null ? (await drain(), { ok: true }) : await save(args[0]);
        if (!result.ok) console.warn(result.message);
        setImmediate(request.complete);
        return result;
    });

    return {
        refresh,
        shutdown: async () => { await drain(); collections?.close(); },
        chatRoot: (id:string)=>activeCollection?.workspaces.find(w=>w.layout.id===id)?.projectId,
        hasWorkspace: (id: string) => !!activeCollection?.workspaces.some(entry => entry.layout.id === id),
        protectClose(window: BrowserWindow, retireTerminals?: () => Promise<void>): void {
            let released = false;
            window.webContents.on('did-start-navigation', event => { if (event.isMainFrame && !event.isSameDocument) generation++; });
            window.webContents.on('render-process-gone', () => { generation++; });
            window.on('close', event => {
                if (released || event.defaultPrevented) return;
                event.preventDefault();
                if (closing) return;
                let draining = false;
                const complete = () => {
                    if (draining) return;
                    draining = true;
                    clearTimeout(deadline);
                    // Snapshot enrichment requires live PTYs. Retire them only afterwards,
                    // while the owning WebContents is still available to ConPTY callbacks.
                    const release = () => {
                        released = true;
                        closing = undefined;
                        if (!window.isDestroyed()) window.close();
                    };
                    if (!retireTerminals) { release(); return; }
                    void retireTerminals().catch(() => console.warn('No se completó el cierre de terminales.')).finally(release);
                };
                const deadline = setTimeout(() => {
                    console.warn('Se agotó el tiempo de guardado al cerrar Órbita.');
                    complete();
                }, 4000);
                if (refreshTimer) { clearTimeout(refreshTimer); refreshTimer = undefined; }
                closing = { window, complete, submitted: false };
                if (isWorkspaceUrl(window.webContents.getURL()) && !window.webContents.isCrashed()) {
                    try { window.webContents.send('workspace:before-close'); }
                    catch { void drain().then(complete); }
                } else void drain().then(complete);
            });
        },
    };
}

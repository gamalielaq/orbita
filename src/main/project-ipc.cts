import { BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent, type WebContents } from 'electron';
import { randomUUID } from 'node:crypto';
import { win32 as path } from 'node:path';
import { ProjectStore } from '../core/persistence/project-store.cjs';
import { ProjectManager } from '../core/projects/project-manager.cjs';
import { requireDirectory } from '../core/projects/project-directory.cjs';
import { fields, frameId, invalid, projectId, ProjectFault, revision, text } from '../core/projects/project-validation.cjs';
import type { ProjectResult } from '../shared/project-api.js';
import type { WorkspaceSnapshot } from '../shared/workspace-api.js';
import { isWorkspaceUrl, uiOrigin } from './window.cjs';

type Picker = (owner: BrowserWindow) => Promise<string | null>;
const pick: Picker = async owner => {
  const result = await dialog.showOpenDialog(owner, { title: 'Registrar directorio de proyecto existente', properties: ['openDirectory'] });
  return result.canceled ? null : result.filePaths[0] ?? null;
};
export function registerProjectIpc(directory: string, getWindow: () => BrowserWindow | null, pickDirectory: Picker = pick) {
  const generations = new WeakMap<WebContents, number>();
  const selections = new Map<string, { owner: WebContents; generation: number; projectId: string | null; directory: string; expires: number }>();
  const choosing = new Set<WebContents>();
  let workspaceId = 'principal';
  let workspaceLoaded = false;
  let pending = 0;
  const manager = new ProjectManager(new ProjectStore(directory), state => {
    const window = getWindow();
    if (window && !window.isDestroyed() && isWorkspaceUrl(window.webContents.getURL())) {
      try { window.webContents.send('projects:changed', state); } catch { /* Document may have disappeared. */ }
    }
  });
  const denied = (): never => { throw new ProjectFault('NOT_AUTHORIZED', 'Documento de proyectos no autorizado.'); };
  const authorized = (event: IpcMainInvokeEvent): boolean => {
    const owner = getWindow();
    return !!owner && !owner.isDestroyed() && owner.webContents === event.sender && !event.sender.isDestroyed() &&
      event.senderFrame === event.sender.mainFrame && event.senderFrame?.origin === uiOrigin && isWorkspaceUrl(event.senderFrame.url);
  };
  function watch(contents: WebContents): number {
    if (!generations.has(contents)) {
      generations.set(contents, 0);
      const clean = () => {
        generations.set(contents, (generations.get(contents) ?? 0) + 1);
        for (const [key, selection] of selections) if (selection.owner === contents) selections.delete(key);
      };
      contents.on('did-start-navigation', event => { if (event.isMainFrame && !event.isSameDocument) clean(); });
      contents.on('render-process-gone', clean);
      contents.once('destroyed', clean);
    }
    return generations.get(contents) ?? 0;
  }
  function route<T>(name: string, arity: number, run: (event: IpcMainInvokeEvent, args: unknown[], current: () => boolean) => Promise<T>) {
    ipcMain.handle(`projects:${name}`, async (event, ...args: unknown[]): Promise<ProjectResult<T>> => {
      let counted = false;
      try {
        if (!authorized(event)) denied();
        if (args.length !== arity) invalid();
        if (pending >= 8) throw new ProjectFault('LIMIT', 'Hay demasiadas operaciones de proyectos pendientes.');
        const generation = watch(event.sender);
        const current = () => authorized(event) && generations.get(event.sender) === generation;
        pending++; counted = true;
        const value = await run(event, args, current);
        if (!current()) denied();
        return { ok: true, value };
      } catch (error) {
        return { ok: false, error: error instanceof ProjectFault ? { code: error.code, message: error.message }
          : { code: 'IO_FAILURE', message: 'No se pudo completar la operación de proyectos.' } };
      } finally { if (counted) pending--; }
    });
  }
  const selectionFor = (input: unknown, event: IpcMainInvokeEvent, id: string | null) => {
    const key = projectId(input);
    const selection = selections.get(key);
    if (!selection || selection.owner !== event.sender || selection.generation !== generations.get(event.sender) ||
        selection.projectId !== id || selection.expires < Date.now()) throw new ProjectFault('NOT_AUTHORIZED', 'La selección venció o no pertenece a esta operación. Selecciona el directorio de nuevo.');
    return { key, directory: selection.directory };
  };
  route('load', 0, () => manager.load());
  route('choose-directory', 1, async (event, [input], current) => {
    const id = input === null ? null : projectId(input);
    if (id !== null && !await manager.has(id)) throw new ProjectFault('NOT_FOUND', 'El proyecto ya no está registrado.');
    if (!current()) denied();
    if (choosing.has(event.sender)) throw new ProjectFault('LIMIT', 'Ya hay un selector abierto.');
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner) return denied();
    choosing.add(event.sender);
    try {
      const selected = await pickDirectory(owner);
      if (!current()) denied();
      if (selected === null) return null;
      const identity = await requireDirectory(selected);
      if (!current()) denied();
      for (const [key, selection] of selections) if (selection.expires < Date.now() || selection.owner === event.sender && selection.projectId === id) selections.delete(key);
      if (selections.size >= 4) throw new ProjectFault('LIMIT', 'Demasiadas selecciones pendientes.');
      const selectionId = randomUUID();
      selections.set(selectionId, { owner: event.sender, generation: watch(event.sender), projectId: id, directory: identity.directory, expires: Date.now() + 300000 });
      return { selectionId, directory: identity.directory, suggestedName: (path.basename(identity.directory) || identity.directory).slice(0, 120) };
    } finally { choosing.delete(event.sender); }
  });
  route('register', 1, async (event, [input], current) => {
    const data = fields(input, ['selectionId', 'name', 'revision']);
    const selection = selectionFor(data.selectionId, event, null);
    const result = await manager.register(text(data.name, 120), selection.directory, revision(data.revision), current);
    selections.delete(selection.key); return result;
  });
  route('update', 1, async (event, [input], current) => {
    const data = fields(input, ['id', 'name', 'selectionId', 'revision']);
    const id = projectId(data.id);
    const selection = data.selectionId === null ? null : selectionFor(data.selectionId, event, id);
    const result = await manager.update(id, text(data.name, 120), selection?.directory ?? null, revision(data.revision), current);
    if (selection) selections.delete(selection.key);
    return result;
  });
  route('remove', 2, (_event, [id, version], current) => manager.remove(projectId(id), revision(version), current));
  route('set-active', 1, (_event, [id], current) => manager.select(id === null ? null : projectId(id), current));
  route('refresh', 1, (_event, [id]) => manager.refresh(projectId(id)));
  route('forget-terminal', 1, (_event, [id], current) => manager.forget(workspaceId, frameId(id), current));
  return {
    async workspaceLoaded(snapshot: WorkspaceSnapshot | undefined, reconcile: boolean): Promise<void> {
      workspaceId = snapshot?.id ?? 'principal'; workspaceLoaded = true;
      if (reconcile) await manager.reconcile(workspaceId, snapshot?.windows.map(window => window.id) ?? []);
    },
    async terminalDirectory(sender: WebContents, id: string, windowId: string, current: () => boolean): Promise<string> {
      const owner = getWindow();
      if (!workspaceLoaded || !owner || owner.isDestroyed() || owner.webContents !== sender || !isWorkspaceUrl(sender.getURL()) || !current()) return denied();
      return manager.terminalTarget(projectId(id), workspaceId, frameId(windowId), current);
    },
    drain: () => manager.drain(),
  };
}

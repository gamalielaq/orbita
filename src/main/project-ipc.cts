import { BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent, type WebContents } from 'electron';
import { randomUUID } from 'node:crypto';
import { win32 as path } from 'node:path';
import { ProjectStore } from '../core/persistence/project-store.cjs';
import { ProjectManager } from '../core/projects/project-manager.cjs';
import { identityKey, requireDirectory } from '../core/projects/project-directory.cjs';
import { fields, frameId, invalid, projectId, ProjectFault, revision, text } from '../core/projects/project-validation.cjs';
import type { ProjectResult } from '../shared/project-api.js';
import type { WorkspaceCollection, WorkspaceSnapshot } from '../shared/workspace-api.js';
import { isWorkspaceUrl, uiOrigin } from './window.cjs';
import { GitFault, GitRepository, isOid, validWorktreeFolder } from '../core/git/git-repository.cjs';
import type { GitResult } from '../shared/git-api.js';
import type { GitContextHub } from './git-context.cjs';

type Picker = (owner: BrowserWindow) => Promise<string | null>;
const pick: Picker = async owner => {
  const result = await dialog.showOpenDialog(owner, { title: 'Registrar directorio de proyecto existente', properties: ['openDirectory'] });
  return result.canceled ? null : result.filePaths[0] ?? null;
};
type GitConfirmation = (owner: BrowserWindow, branch: string, create?: boolean, count?: number) => Promise<boolean>;
const confirmBranch: GitConfirmation = async (owner, branch, create, count) => (await dialog.showMessageBox(owner, {
  type: 'warning', title: create ? 'Crear rama local' : 'Cambiar rama local', message: create ? `¿Crear y activar «${branch}»?` : `¿Cambiar a «${branch}»?`,
  detail: `${count ?? 0} terminales de Órbita tienen detectado este directorio de trabajo. Las terminales, procesos y agentes activos pueden ver archivos de otra rama.`,
  buttons: ['Cancelar', create ? 'Crear rama' : 'Cambiar rama'], defaultId: 0, cancelId: 0, noLink: true,
})).response === 1;
type WorktreeConfirmation = (owner: BrowserWindow, branch: string, destination: string) => Promise<boolean>;
const confirmWorktree: WorktreeConfirmation = async (owner, branch, destination) => (await dialog.showMessageBox(owner, {
  title: 'Crear worktree', message: `Crear el worktree de «${branch}»`, detail: destination,
  buttons: ['Cancelar', 'Crear'], defaultId: 0, cancelId: 0, noLink: true,
})).response === 1;

export function registerProjectIpc(directory: string, getWindow: () => BrowserWindow | null, pickDirectory: Picker = pick,
  confirmGit: GitConfirmation = confirmBranch, confirmWorktreeCreation: WorktreeConfirmation = confirmWorktree,
  workspaceAllowed: (id: string) => boolean = () => false, gitHub?: GitContextHub) {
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
      return { selectionId, directoryIdentity: identityKey(identity), directory: identity.directory, suggestedName: (path.basename(identity.directory) || identity.directory).slice(0, 120) };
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
  route('forget-terminal', 2, (_event, [id, scope], current) => {
    const space = scope === null ? workspaceId : text(scope, 64);
    if (scope !== null && !workspaceAllowed(space)) return Promise.reject(new ProjectFault('NOT_AUTHORIZED', 'Workspace no autorizado.'));
    return manager.forget(space, frameId(id), () => current() && (scope === null || workspaceAllowed(space)));
  });
  const git = gitHub?.repository ?? new GitRepository();
  let pendingGit = 0;
  let confirmingGit = false;
  function gitRoute<T>(name: string, run: (event: IpcMainInvokeEvent, argument: unknown, current: () => boolean) => Promise<T>) {
    ipcMain.handle(`project-git:${name}`, async (event, ...args: unknown[]): Promise<GitResult<T>> => {
      if (!authorized(event)) return { ok: false, error: { code: 'NOT_AUTHORIZED', message: 'Documento de proyectos no autorizado.' } };
      if (args.length !== 1) return { ok: false, error: { code: 'INVALID_ARGUMENT', message: 'Solicitud Git inválida.' } };
      if (pendingGit >= 4) return { ok: false, error: { code: 'BUSY', message: 'Hay demasiadas operaciones Git pendientes.' } };
      const generation = watch(event.sender);
      const current = () => authorized(event) && generations.get(event.sender) === generation;
      pendingGit++;
      try {
        const value = await run(event, args[0], current);
        if (!current()) denied();
        return { ok: true, value };
      } catch (error) {
        if (error instanceof GitFault) return { ok: false, error: { code: error.code, message: error.message } };
        if (error instanceof ProjectFault) return { ok: false, error: { code: error.code === 'NOT_AUTHORIZED' ? 'NOT_AUTHORIZED' :
          error.code === 'INVALID_ARGUMENT' ? 'INVALID_ARGUMENT' : 'GIT_FAILURE', message: error.message } };
        return { ok: false, error: { code: 'GIT_FAILURE', message: 'No se pudo completar la operación Git.' } };
      } finally { pendingGit--; }
    });
  }
  gitRoute('inspect', async (_event, id) => git.inspect(await manager.registeredDirectory(projectId(id))));
  gitRoute('switch', async (_event, input, current) => {
    const data = fields(input, ['projectId', 'branch', 'expectedRoot', 'expectedBranch', 'expectedHead', 'expectedTarget',
      ...(!!input && typeof input === 'object' && Object.hasOwn(input, 'newBranch') ? ['newBranch'] : [])]);
    const id = projectId(data.projectId);
    const branch = text(data.branch, 512);
    const expectedRoot = text(data.expectedRoot, 4096);
    const expectedBranch = data.expectedBranch === null ? null : text(data.expectedBranch, 512);
    if ((!isOid(data.expectedHead) && data.expectedHead !== null) || (data.newBranch ? data.expectedTarget !== null : !isOid(data.expectedTarget)) ||
        (data.newBranch !== undefined && typeof data.newBranch !== 'boolean') || branch.startsWith('-')) return invalid();
    const cwd = await manager.registeredDirectory(id);
    const result = await git.switchBranch(cwd, { projectId: id, branch, newBranch: data.newBranch, expectedRoot, expectedBranch,
      expectedHead: data.expectedHead, expectedTarget: data.expectedTarget as string | null }, async () => {
      const owner = getWindow();
      if (!owner || !current()) return false;
      if (confirmingGit) throw new GitFault('BUSY', 'Ya hay una confirmación Git abierta.');
      confirmingGit = true;
      try {
        return await confirmGit(owner, branch, data.newBranch === true, gitHub?.count(expectedRoot)) && current() && await manager.registeredDirectory(id) === cwd;
      } finally { confirmingGit = false; }
    }, current);
    gitHub?.invalidate(result.root);
    return result;
  });
  gitRoute('create-worktree', async (event, input, current) => {
    const data = fields(input, ['projectId', 'expectedRoot', 'folder', 'branch', 'newBranch', 'source', 'expectedSource']);
    const id = projectId(data.projectId);
    const expectedRoot = text(data.expectedRoot, 4096), folder = text(data.folder, 120), branch = text(data.branch, 512), source = text(data.source, 512);
    if (typeof data.newBranch !== 'boolean' || !isOid(data.expectedSource) || branch.startsWith('-') || !validWorktreeFolder(folder)) return invalid();
    const cwd = await manager.registeredDirectory(id);
    const owner = getWindow();
    if (!owner || !current()) return denied();
    if (choosing.has(event.sender) || confirmingGit) throw new GitFault('BUSY', 'Ya hay un selector o confirmación abierta.');
    choosing.add(event.sender);
    confirmingGit = true;
    try {
      const parent = await pickDirectory(owner);
      if (!parent || !current()) throw new GitFault('NOT_AUTHORIZED', 'Creación del worktree cancelada.');
      const result = await git.createWorktree(cwd, parent, { projectId: id, expectedRoot, folder, branch, newBranch: data.newBranch, source, expectedSource: data.expectedSource },
        async destination => await confirmWorktreeCreation(owner, branch, destination) && current() && await manager.registeredDirectory(id) === cwd,
        current);
      gitHub?.invalidate(result.root);
      return result;
    } finally { choosing.delete(event.sender); confirmingGit = false; }
  });
  return {
    async workspaceLoaded(snapshot: WorkspaceSnapshot | undefined, reconcile: boolean): Promise<void> {
      workspaceId = snapshot?.id ?? 'principal'; workspaceLoaded = true;
      if (reconcile) await manager.reconcile(workspaceId, snapshot?.windows.map(window => window.id) ?? []);
    },
    async collectionLoaded(value: WorkspaceCollection, reconcile: boolean): Promise<void> {
      workspaceId = value.activeId; workspaceLoaded = true;
      if (reconcile) await manager.reconcileAll(value.workspaces.map(entry => entry.layout)).catch(() => {
        console.warn('No se pudieron reconciliar las asociaciones de proyectos.');
      });
    },
    chatDirectory: (id:string)=>manager.registeredDirectory(id),
    legacyProject: async () => (await manager.load()).catalog.activeProjectId,
    removeWorkspace: (id: string) => manager.reconcile(id, []),
    async terminalDirectory(sender: WebContents, id: string, windowId: string, current: () => boolean, worktree?: string, scope?: string): Promise<string> {
      const owner = getWindow();
      if (!workspaceLoaded || !owner || owner.isDestroyed() || owner.webContents !== sender || !isWorkspaceUrl(sender.getURL()) || !current()) return denied();
      const target = worktree ? (root: string) => git.worktreeDirectory(root, worktree).catch(() => {
        throw new ProjectFault('DIRECTORY_UNAVAILABLE', 'El worktree ya no está disponible en este repositorio.');
      }) : undefined;
      if (scope !== undefined && !workspaceAllowed(scope)) return denied();
      return manager.terminalTarget(projectId(id), scope ?? workspaceId, frameId(windowId), current, target);
    },
    drain: () => manager.drain(),
  };
}

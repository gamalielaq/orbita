import { ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import { WorkspaceStore } from '../core/persistence/workspace-store.cjs';
import type { WorkspaceLoad, WorkspaceSave } from '../shared/workspace-api.js';
import { uiOrigin, uiUrls } from './window.cjs';

const denied = { ok: false, message: 'Solicitud de workspace no autorizada.' } as const;

export function registerWorkspaceIpc(directory: string, getWindow: () => BrowserWindow | null) {
  const store = new WorkspaceStore(directory);
  let closing: { window: BrowserWindow; complete: () => void; submitted: boolean } | undefined;
  let pendingSaves = 0;
  const authorized = (event: IpcMainInvokeEvent, args: unknown[], count: number): boolean => {
    const window = getWindow();
    return args.length === count && !!window && !window.isDestroyed() && window.webContents === event.sender &&
      event.senderFrame === event.sender.mainFrame && event.senderFrame?.origin === uiOrigin && event.senderFrame.url === uiUrls.workspace;
  };

  ipcMain.handle('workspace:load', (event, ...args: unknown[]): Promise<WorkspaceLoad> | WorkspaceLoad =>
    authorized(event, args, 0) ? store.load() : { status: 'blocked', snapshot: null, message: denied.message });
  ipcMain.handle('workspace:save', async (event, ...args: unknown[]): Promise<WorkspaceSave> => {
    if (!authorized(event, args, 1) || closing?.submitted) return denied;
    if (pendingSaves >= 8) return { ok: false, message: 'Hay demasiados guardados pendientes.' };
    pendingSaves++;
    try { return await store.save(args[0]); } finally { pendingSaves--; }
  });
  ipcMain.handle('workspace:finish-close', async (event, ...args: unknown[]): Promise<WorkspaceSave> => {
    const request = closing;
    if (!request || request.submitted || !authorized(event, args, 1) || request.window !== getWindow()) return denied;
    request.submitted = true;
    const result: WorkspaceSave = args[0] === null ? (await store.drain(), { ok: true }) : await store.save(args[0]);
    if (!result.ok) console.warn(result.message);
    setImmediate(request.complete);
    return result;
  });

  return {
    protectClose(window: BrowserWindow): void {
      let released = false;
      window.on('close', event => {
        if (released) return;
        event.preventDefault();
        if (closing) return;
        const complete = () => {
          if (released) return;
          clearTimeout(deadline);
          released = true;
          closing = undefined;
          if (!window.isDestroyed()) window.close();
        };
        const deadline = setTimeout(() => {
          console.warn('Se agotó el tiempo de guardado al cerrar Órbita.');
          complete();
        }, 4000);
        closing = { window, complete, submitted: false };
        if (window.webContents.getURL() === uiUrls.workspace && !window.webContents.isCrashed()) {
          try { window.webContents.send('workspace:before-close'); }
          catch { void store.drain().then(complete); }
        } else void store.drain().then(complete);
      });
    },
  };
}

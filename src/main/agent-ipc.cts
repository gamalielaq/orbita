import { dialog, ipcMain, type BrowserWindow, type IpcMainInvokeEvent, type WebContents } from 'electron';
import type { AgentLauncher } from '../core/terminal/agent-launcher.cjs';
import { isAgentId, type AgentResult } from '../shared/agent-api.js';
import { isBuiltinProfile, isCustomProfile } from '../shared/terminal-profiles.js';
import { isWorkspaceUrl, uiOrigin } from './window.cjs';

export function registerAgentIpc(getWindow: () => BrowserWindow | null, launcher: AgentLauncher) {
  const documents = new WeakMap<WebContents, { generation: number; selecting: boolean }>();
  let pending = 0;
  function route<T>(name: string, count: number, run: (owner: BrowserWindow, current: () => boolean, args: unknown[], doc: { selecting: boolean }) => Promise<T>) {
    ipcMain.handle(`terminal-agents:${name}`, async (event: IpcMainInvokeEvent, ...args: unknown[]): Promise<AgentResult<T>> => {
      const owner = getWindow();
      const authorized = () => !!owner && getWindow() === owner && !owner.isDestroyed() && owner.webContents === event.sender &&
        !event.sender.isDestroyed() && event.senderFrame === event.sender.mainFrame && event.senderFrame?.origin === uiOrigin && isWorkspaceUrl(event.senderFrame.url);
      if (!owner || !authorized() || args.length !== count || pending >= 6) return { ok: false, message: 'Solicitud del lanzador no autorizada o en curso.' };
      let doc = documents.get(event.sender);
      if (!doc) {
        const created = { generation: 0, selecting: false };
        doc = created; documents.set(event.sender, created);
        event.sender.on('did-start-navigation', event => { if (event.isMainFrame && !event.isSameDocument) created.generation++; });
        event.sender.on('render-process-gone', () => { created.generation++; });
      }
      const generation = doc.generation;
      const current = () => authorized() && doc.generation === generation;
      pending++;
      try {
        const value = await run(owner, current, args, doc);
        return current() ? { ok: true, value } : { ok: false, message: 'La solicitud venció.' };
      } catch (error) { return { ok: false, message: error instanceof Error && !('code' in error) ? error.message : 'No se pudo completar la operación del lanzador.' }; }
      finally { pending--; }
    });
  }
  route('list', 0, () => launcher.list());
  route('choose', 1, async (owner, current, [id], doc) => {
    if (!isAgentId(id) || doc.selecting) throw new Error('Selección no válida o en curso.');
    doc.selecting = true;
    try {
      const result = await dialog.showOpenDialog(owner, { title: 'Seleccionar ejecutable de agente CLI', properties: ['openFile'], filters: [{ name: 'Ejecutable o wrapper npm', extensions: ['exe', 'cmd', 'ps1'] }] });
      if (!result.canceled && result.filePaths[0] && current()) await launcher.setPath(id, result.filePaths[0], current);
      return launcher.list();
    } finally { doc.selecting = false; }
  });
  route('reset', 1, async (_owner, current, [id]) => {
    if (!isAgentId(id)) throw new Error('Agente no válido.');
    await launcher.setPath(id, null, current); return launcher.list();
  });
  route('remember', 2, async (_owner, current, [id, profile]) => {
    if (!isAgentId(id) || !(profile === 'auto' || isBuiltinProfile(profile) || isCustomProfile(profile))) throw new Error('Preferencia no válida.');
    await launcher.remember(id, profile, current);
  });
}

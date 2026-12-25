import { dialog, ipcMain, type BrowserWindow } from 'electron';
import type { Adapter } from '../core/codex/adapter.cjs';
import { ChatHub } from '../core/agents/chat-hub.cjs';
import { parseChatAction, type ChatState } from '../shared/chat-api.js';
import { uiOrigin, isWorkspaceUrl } from './window.cjs';

export function registerChat(
  directory: string,
  owner: () => BrowserWindow | null,
  root: (space: string) => string | null | undefined,
  directoryFor: (id: string) => Promise<string>,
  adapter?: Adapter,
  confirm: (win: BrowserWindow, options: Electron.MessageBoxOptions) => Promise<boolean> = async (win, options) =>
    (await dialog.showMessageBox(win, options)).response === 1,
) {
  let generation = 0,
    stopping = false;
  let current: BrowserWindow | null = null;
  const failure: ChatState = {
    agent: '',
    name: '',
    connected: false,
    account: '',
    version: '',
    models: [],
    running: [],
    history: [],
    selected: '',
    error: 'No se pudo acceder al asistente.',
  };
  const approvals = new Map<
    string,
    { space: string; id: string; detail: string; root: string | null | undefined }
  >();
  const chat = new ChatHub(
    directory,
    root,
    (e) => {
      if (e.type === 'approval' && e.request && e.detail)
        approvals.set(e.request, { space: e.space, id: e.id, detail: e.detail, root: root(e.space) });
      if (e.type === 'resolved' || e.type === 'done')
        for (const [request, entry] of approvals)
          if (entry.space === e.space && entry.id === e.id) approvals.delete(request);
      if (
        !stopping &&
        current &&
        current === owner() &&
        !current.isDestroyed() &&
        isWorkspaceUrl(current.webContents.getURL())
      )
        current.webContents.send('assistant:event', e);
    },
    directoryFor,
    adapter,
  );
  const attached = new WeakSet<BrowserWindow>();
  const clear = () => {
    generation++;
    approvals.clear();
    current = null;
    void chat.abort();
  };
  ipcMain.handle('assistant:action', async (event, ...args): Promise<ChatState> => {
    const win = owner(),
      frame = event.senderFrame;
    const a = parseChatAction(args[0]);
    const epoch = generation;
    const valid = () =>
      !stopping &&
      epoch === generation &&
      win === owner() &&
      win &&
      !win.isDestroyed() &&
      event.sender === win.webContents &&
      frame === event.sender.mainFrame &&
      frame?.origin === uiOrigin &&
      isWorkspaceUrl(frame.url);
    if (!win || !a || args.length !== 1 || !valid() || root(a.space) === undefined) return failure;
    current = win;
    if (!attached.has(win)) {
      attached.add(win);
      event.sender.once('destroyed', clear);
      event.sender.once('render-process-gone', clear);
      event.sender.on('did-start-navigation', (d) => {
        if (d.isMainFrame && !d.isSameDocument) clear();
      });
    }
    try {
      const original = root(a.space);
      let file: string | undefined;
      if (a.kind === 'choose') {
        const result = await dialog.showOpenDialog(win, {
          title: 'Elegir codex.exe de confianza',
          properties: ['openFile'],
          filters: [{ name: 'Codex', extensions: ['exe'] }],
        });
        if (!valid()) return failure;
        file = result.filePaths[0];
      }
      if (a.kind === 'send' && a.tools) {
        if (!original) return failure;
        const path = await directoryFor(original);
        if (!valid() || root(a.space) !== original) return failure;
        const result = await confirm(win, {
          type: 'warning',
          message: '¿Permitir herramientas durante este turno?',
          detail:
            path +
            '\nCodex puede ejecutar lecturas locales en su entorno de solo lectura. Las solicitudes de permisos adicionales requieren otra confirmación.',
          buttons: ['Cancelar', 'Permitir'],
          cancelId: 0,
          defaultId: 0,
        });
        if (!valid() || !result || (await directoryFor(original)) !== path)
          return { ...(await chat.action({ kind: 'state', space: a.space })), error: 'Solicitud cancelada.' };
      }
      if (a.kind === 'decide' && a.allow) {
        const request = approvals.get(a.request);
        if (!request || request.id !== a.id || request.space !== a.space || request.root !== original || !original)
          return failure;
        const confirmation = await confirm(win, {
          type: 'warning',
          message:
            '¿Autorizar esta acción una vez? Puede modificar archivos o ejecutar comandos fuera del aislamiento.',
          detail: request.detail,
          buttons: ['Rechazar', 'Autorizar una vez'],
          cancelId: 0,
          defaultId: 0,
          noLink: true,
        });
        if (!valid() || approvals.get(a.request) !== request) return failure;
        a.allow = confirmation;
      }
      if (!valid() || root(a.space) !== original) return failure;
      const response = await chat.action(a, file, () => epoch === generation && !stopping);
      return valid() ? response : failure;
    } catch {
      return failure;
    }
  });
  return {
    chat,
    shutdown: () => {
      stopping = true;
      return chat.close();
    },
  };
}

import { BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent, type WebContents } from 'electron';
import { MAX_TERMINAL_SESSIONS, TerminalSessionManager } from '../core/terminal/session-manager.cjs';
import { TerminalFault } from '../core/terminal/windows-shell.cjs';
import { listDirectories } from '../core/terminal/directory-listing.cjs';
import type { CreateTerminal, TerminalResult, TerminalSize } from '../shared/terminal-api.js';
import { isWorkspaceUrl, uiOrigin, uiUrls } from './window.cjs';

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
  const { cwd, profile, directoryNavigation } = data;
  if (cwd !== undefined && (typeof cwd !== 'string' || cwd.length === 0 || cwd.length > 4096 || cwd.includes('\0'))) throw invalid();
  if (profile !== undefined && profile !== 'pwsh' && profile !== 'powershell' && profile !== 'cmd') throw invalid();
  if (directoryNavigation !== undefined && typeof directoryNavigation !== 'boolean') throw invalid();
  return { ...size(data), cwd, profile, directoryNavigation };
}
function sessionId(input: unknown): string {
  if (typeof input !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(input)) throw invalid();
  return input;
}

async function chooseDirectory(owner: BrowserWindow): Promise<string | null> {
  const result = await dialog.showOpenDialog(owner, { title: 'Directorio inicial de las terminales', properties: ['openDirectory'] });
  return result.canceled ? null : result.filePaths[0] ?? null;
}

export function registerTerminalIpc(pickDirectory = chooseDirectory) {
  const sessions = new TerminalSessionManager();
  const owners = new Map<string, WebContents>();
  const allowed = new Map<WebContents, { url: string; generation: number }>();
  const choosing = new Set<WebContents>();
  let listing = 0;
  let pendingCreates = 0;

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
        return { ok: false, error: error instanceof TerminalFault ? { code: error.code, message: error.message }
          : { code: 'PTY_FAILURE', message: 'La pseudoterminal no pudo completar la operación.' } };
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
    if (sessions.size + pendingCreates >= MAX_TERMINAL_SESSIONS) throw new TerminalFault('LIMIT', 'Se alcanzó el límite de 16 sesiones simultáneas.');
    const generation = allowed.get(event.sender)?.generation;
    const current = () => allowed.get(event.sender)?.generation === generation && isAuthorized(event);
    pendingCreates++;
    try {
      const state = await sessions.create(request, current);
      if (!current()) { sessions.close(state.id, false); throw denied(); }
      owners.set(state.id, event.sender);
      return state;
    } finally { pendingCreates--; }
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
  route('state', 1, ({ sender }, [id]) => sessions.getState(owns(sender, id)));
  route('attach', 1, (event, [id]) => {
    const key = owns(event.sender, id);
    const generation = allowed.get(event.sender)?.generation;
    const send = (name: string, payload: unknown) => {
      const grant = allowed.get(event.sender);
      if (!event.sender.isDestroyed() && grant?.generation === generation && event.sender.getURL() === grant?.url) {
        try { event.sender.send(`terminal:${name}`, payload); return; } catch { /* The renderer can disappear during delivery. */ }
      }
      owners.delete(key);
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
    owners.delete(key);
    sessions.close(key);
  });

  const clean = (contents: WebContents) => {
    for (const [id, owner] of owners) if (owner === contents) { owners.delete(id); sessions.close(id, false); }
  };
  return {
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
    closeAll(): void { allowed.clear(); owners.clear(); sessions.closeAll(); },
    get count(): number { return sessions.size; },
  };
}

import { randomUUID } from 'node:crypto';
import { dialog, ipcMain, type BrowserWindow, type IpcMainInvokeEvent, type WebContents } from 'electron';
import { TerminalProfileCatalog, validateEdit } from '../core/terminal/profile-catalog.cjs';
import { resolveProfileExecutable, TerminalFault } from '../core/terminal/windows-shell.cjs';
import { isCustomProfile, type ProfileResult } from '../shared/terminal-profiles.js';
import { isWorkspaceUrl, uiOrigin } from './window.cjs';

const invalid = () => new Error('La selección o los datos del perfil no son válidos.');
type Picker = (window: BrowserWindow) => Promise<string | null>;
const pickExecutable: Picker = async window => {
  const result = await dialog.showOpenDialog(window, { title: 'Seleccionar ejecutable de terminal', properties: ['openFile'], filters: [{ name: 'Ejecutable de Windows', extensions: ['exe'] }] });
  return result.canceled ? null : result.filePaths[0] ?? null;
};

export function registerProfileIpc(getWindow: () => BrowserWindow | null, profiles: TerminalProfileCatalog, pick: Picker = pickExecutable) {
  const documents = new WeakMap<WebContents, { generation: number; busy: boolean; selection?: { token: string; path: string; expires: number } }>();
  let pending = 0;
  function document(contents: WebContents) {
    const existing = documents.get(contents);
    if (existing) return existing;
    const state: NonNullable<ReturnType<typeof documents.get>> = { generation: 0, busy: false };
    documents.set(contents, state);
    const clear = () => { state.generation++; state.selection = undefined; };
    contents.on('did-start-navigation', event => { if (event.isMainFrame && !event.isSameDocument) clear(); });
    contents.on('render-process-gone', clear);
    contents.once('destroyed', clear);
    return state;
  }
  function route<T>(name: string, arity: number, run: (window: BrowserWindow, state: ReturnType<typeof document>, current: () => boolean, args: unknown[]) => Promise<T>) {
    ipcMain.handle(`terminal-profiles:${name}`, async (event: IpcMainInvokeEvent, ...args: unknown[]): Promise<ProfileResult<T>> => {
      const owner = getWindow();
      const authorized = () => !!owner && getWindow() === owner && !owner.isDestroyed() && owner.webContents === event.sender && !event.sender.isDestroyed() &&
        event.senderFrame === event.sender.mainFrame && event.senderFrame?.origin === uiOrigin && isWorkspaceUrl(event.senderFrame.url);
      if (!owner || args.length !== arity || !authorized() || pending >= 8) return { ok: false, message: 'Solicitud de perfiles no autorizada o en curso.' };
      const state = document(event.sender);
      const generation = state.generation;
      const current = () => authorized() && state.generation === generation;
      pending++;
      try {
        const value = await run(owner, state, current, args);
        return current() ? { ok: true, value } : { ok: false, message: 'La solicitud venció.' };
      } catch (error) {
        return { ok: false, message: error instanceof Error && !('code' in error) || error instanceof TerminalFault ? error.message : 'No se pudo completar la operación de perfiles.' };
      } finally { pending--; }
    });
  }
  route('list', 0, () => profiles.list());
  route('choose', 0, async (owner, state, current) => {
    if (state.busy) throw invalid();
    state.busy = true;
    state.selection = undefined;
    try {
      const path = await pick(owner);
      if (path === null) return null;
      const executable = await resolveProfileExecutable(path);
      if (!current()) throw invalid();
      const token = randomUUID();
      state.selection = { token, path: executable, expires: Date.now() + 300_000 };
      return { path: executable, token };
    } finally { state.busy = false; }
  });
  route('save', 1, async (_owner, state, current, [input]) => {
    const edit = validateEdit(input);
    const selection = state.selection;
    if (edit.selection !== null && (!selection || edit.selection !== selection.token || selection.expires < Date.now())) throw invalid();
    if (edit.selection !== null) state.selection = undefined; // Reserve the one-use grant until this write finishes.
    try { await profiles.save(edit, edit.selection ? selection!.path : undefined, current); }
    catch (error) {
      if (edit.selection && current() && !state.selection && !state.busy) state.selection = selection;
      throw error;
    }
    return profiles.list();
  });
  route('remove', 2, async (_owner, _state, current, [id, revision]) => {
    if (!isCustomProfile(id) || typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0) throw invalid();
    await profiles.remove(id, revision, current);
    return profiles.list();
  });
}

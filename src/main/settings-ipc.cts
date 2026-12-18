import { ipcMain, nativeTheme, type BrowserWindow, type IpcMainInvokeEvent, type WebContents } from 'electron';
import type { SettingsStore } from '../core/persistence/settings-store.cjs';
import type { SettingsResult, SettingsState } from '../shared/settings-api.js';
import { isWorkspaceUrl, uiOrigin } from './window.cjs';

export function registerSettingsIpc(getWindow: () => BrowserWindow | null, store: SettingsStore) {
    const generations = new WeakMap<WebContents, { epoch: number }>();
    let pending = 0;
    const applyTheme = async () => {
        const { settings } = await store.read();
        const owner = getWindow();
        if (!owner || owner.isDestroyed()) return;
        const dark = settings.appearance.theme === 'system' ? nativeTheme.shouldUseDarkColors : settings.appearance.theme === 'dark';
        owner.setTitleBarOverlay({ color: dark ? '#08090C' : '#FFFFFF', symbolColor: dark ? '#F3F5F8' : '#172235', height: 48 });
    };
    nativeTheme.on('updated', () => { void applyTheme().catch(() => {}); });
    function route(channel: string, count: number, operation: (args: unknown[], current: () => boolean) => Promise<SettingsState>) {
        ipcMain.handle(`settings:${channel}`, async (event: IpcMainInvokeEvent, ...args: unknown[]): Promise<SettingsResult<SettingsState>> => {
            const owner = getWindow();
            const authorized = () => !!owner && owner === getWindow() && !owner.isDestroyed() && owner.webContents === event.sender && !event.sender.isDestroyed() &&
                event.senderFrame === event.sender.mainFrame && event.senderFrame?.origin === uiOrigin && isWorkspaceUrl(event.senderFrame.url);
            if (!authorized() || args.length !== count || pending >= 4) return { ok: false, message: 'Solicitud de preferencias no autorizada o en curso.' };
            let document = generations.get(event.sender);
            if (!document) {
                const state = document = { epoch: 0 };
                generations.set(event.sender, state);
                event.sender.on('did-start-navigation', details => { if (details.isMainFrame && !details.isSameDocument) state.epoch++; });
                event.sender.on('render-process-gone', () => { state.epoch++; });
            }
            const epoch = document.epoch;
            const current = () => authorized() && document.epoch === epoch;
            pending++;
            try {
                const value = await operation(args, current);
                if (!current()) return { ok: false, message: 'La solicitud de preferencias venció.' };
                await applyTheme().catch(() => {});
                return { ok: true, value };
            } catch (error) { return { ok: false, message: error instanceof Error && !('code' in error) ? error.message : 'No se pudieron guardar las preferencias.' }; }
            finally { pending--; }
        });
    }
    route('read', 0, () => store.read());
    route('save', 1, ([value], current) => store.save(value, current));
}

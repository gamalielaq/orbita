import { app, type BrowserWindow } from 'electron';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { WORKSPACE_FILENAME } from '../core/persistence/workspace-store.cjs';
import { createWindow, loadUi, registerDesktopIpc, registerUiProtocol } from './window.cjs';
import { registerTerminalIpc } from './terminal-ipc.cjs';
import { registerProjectIpc } from './project-ipc.cjs';
import { registerWorkspaceIpc } from './workspace-ipc.cjs';
import { configureStorage, installerStartup } from './installation.cjs';

let mainWindow: BrowserWindow | null = null;
const terminalLab = process.argv.includes('--terminal-lab');
let quitting = false;

function openWindow(terminal: ReturnType<typeof registerTerminalIpc>, workspace: ReturnType<typeof registerWorkspaceIpc>): void {
    const window = createWindow();
    mainWindow = window;
    window.on('closed', () => { mainWindow = null; });
    const layoutPath = join(app.getPath('userData'), WORKSPACE_FILENAME);
    const firstStart = !existsSync(layoutPath) && !existsSync(`${layoutPath}.bak`);
    const mode = terminalLab ? 'lab' : process.argv.includes('--welcome') || (firstStart && !process.argv.includes('--workspace')) ? 'welcome' : 'workspace';
    terminal.allow(window.webContents, mode);
    if (!terminalLab) workspace.protectClose(window);
    void loadUi(window, mode).catch((error: unknown) => {
        console.error('No se pudo iniciar la interfaz. Ejecuta npm run build primero.', error);
        app.exit(1);
    });
}

if (!installerStartup()) {
const storageReady = configureStorage();
void app.whenReady().then(async () => {
    await storageReady;
    registerUiProtocol();
    registerDesktopIpc(() => mainWindow);
    let refresh = () => {};
    const projects = registerProjectIpc(app.getPath('userData'), () => terminalLab ? null : mainWindow);
    const terminal = registerTerminalIpc(undefined, () => refresh(), projects.terminalDirectory);
    const workspace = registerWorkspaceIpc(app.getPath('userData'), () => terminalLab ? null : mainWindow,
        snapshot => mainWindow ? terminal.snapshot(mainWindow.webContents, snapshot) : snapshot,
        { loaded: projects.workspaceLoaded, beforeClose: projects.drain });
    refresh = workspace.refresh;
    app.on('before-quit', event => {
        if (mainWindow && !terminalLab) { event.preventDefault(); quitting = true; mainWindow.close(); return; }
        terminal.closeAll();
    });
    openWindow(terminal, workspace);
    app.on('activate', () => { if (!mainWindow && !quitting) openWindow(terminal, workspace); });
}).catch((error: unknown) => {
    console.error('No se pudo iniciar Electron:', error);
    app.exit(1);
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' || quitting) app.quit();
});

if (!app.requestSingleInstanceLock()) app.quit();
else app.on('second-instance', () => {
    if (mainWindow?.isMinimized()) mainWindow.restore();
    mainWindow?.focus();
});
}

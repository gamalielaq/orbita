import { app, type BrowserWindow } from 'electron';
import { createWindow, loadUi, registerDesktopIpc, registerUiProtocol } from './window.cjs';
import { registerTerminalIpc } from './terminal-ipc.cjs';
import { registerWorkspaceIpc } from './workspace-ipc.cjs';

let mainWindow: BrowserWindow | null = null;
const terminalLab = process.argv.includes('--terminal-lab');
let quitting = false;

function openWindow(terminal: ReturnType<typeof registerTerminalIpc>, workspace: ReturnType<typeof registerWorkspaceIpc>): void {
    const window = createWindow();
    mainWindow = window;
    window.on('closed', () => { mainWindow = null; });
    const mode = terminalLab ? 'lab' : 'workspace';
    terminal.allow(window.webContents, mode);
    if (!terminalLab) workspace.protectClose(window);
    void loadUi(window, mode).catch((error: unknown) => {
        console.error('No se pudo iniciar la interfaz. Ejecuta npm run build primero.', error);
        app.exit(1);
    });
}

void app.whenReady().then(() => {
    registerUiProtocol();
    registerDesktopIpc(() => mainWindow);
    const terminal = registerTerminalIpc();
    const workspace = registerWorkspaceIpc(app.getPath('userData'), () => terminalLab ? null : mainWindow);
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

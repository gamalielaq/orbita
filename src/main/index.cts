import { app, type BrowserWindow } from 'electron';
import { createWindow, loadUi, registerDesktopIpc, registerUiProtocol } from './window.cjs';
import { registerTerminalIpc } from './terminal-ipc.cjs';

let mainWindow: BrowserWindow | null = null;
const terminalLab = process.argv.includes('--terminal-lab');

function openWindow(terminal: ReturnType<typeof registerTerminalIpc>): void {
    const window = createWindow();
    mainWindow = window;
    window.on('closed', () => { mainWindow = null; });
    const mode = terminalLab ? 'lab' : 'workspace';
    terminal.allow(window.webContents, mode);
    void loadUi(window, mode).catch((error: unknown) => {
        console.error('No se pudo iniciar la interfaz. Ejecuta npm run build primero.', error);
        app.exit(1);
    });
}

void app.whenReady().then(() => {
    registerUiProtocol();
    registerDesktopIpc(() => mainWindow);
    const terminal = registerTerminalIpc();
    app.once('before-quit', () => terminal.closeAll());
    openWindow(terminal);
    app.on('activate', () => { if (!mainWindow) openWindow(terminal); });
}).catch((error: unknown) => {
    console.error('No se pudo iniciar Electron:', error);
    app.exit(1);
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});

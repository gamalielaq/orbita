import { registerChat } from './chat-ipc.cjs';
import { app, dialog, type BrowserWindow } from 'electron';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DATABASE_FILENAME } from '../core/persistence/workspace-database.cjs';
import { WORKSPACE_FILENAME } from '../core/persistence/workspace-store.cjs';
import { WORKSPACE_COLLECTION_FILENAME } from '../core/persistence/workspace-collection.cjs';
import { createWindow, loadUi, registerDesktopIpc, registerUiProtocol } from './window.cjs';
import { registerTerminalIpc } from './terminal-ipc.cjs';
import { registerProfileIpc } from './profile-ipc.cjs';
import { TerminalProfileCatalog } from '../core/terminal/profile-catalog.cjs';
import { AgentLauncher } from '../core/terminal/agent-launcher.cjs';
import { registerAgentIpc } from './agent-ipc.cjs';
import { registerSettingsIpc } from './settings-ipc.cjs';
import { SettingsStore } from '../core/persistence/settings-store.cjs';
import { registerProjectIpc } from './project-ipc.cjs';
import { registerWorkspaceIpc } from './workspace-ipc.cjs';
import { configureStorage, installerStartup } from './installation.cjs';
import { registerAssistantIpc } from './assistant-ipc.cjs';
import { GitContextHub } from './git-context.cjs';

let mainWindow: BrowserWindow | null = null;
const terminalLab = process.argv.includes('--terminal-lab');
let quitting = false;
let chatBridge:ReturnType<typeof registerChat>;

function openWindow(terminal: ReturnType<typeof registerTerminalIpc>, workspace: ReturnType<typeof registerWorkspaceIpc>): void {
    const window = createWindow();
    mainWindow = window;
    window.on('closed', () => { mainWindow = null; });
    const layoutPath = join(app.getPath('userData'), WORKSPACE_FILENAME);
    const collectionPath = join(app.getPath('userData'), WORKSPACE_COLLECTION_FILENAME);
    const firstStart = [layoutPath, collectionPath, join(app.getPath('userData'), DATABASE_FILENAME)].every(path => !existsSync(path) && !existsSync(`${path}.bak`));
    const mode = terminalLab ? 'lab' : process.argv.includes('--welcome') || (firstStart && !process.argv.includes('--workspace')) ? 'welcome' : 'workspace';
    terminal.allow(window.webContents, mode);
    if (!terminalLab) {
      window.on('close',event=>{
        if(chatBridge.chat.count()&&dialog.showMessageBoxSync(window,{message:'¿Cancelar los turnos del asistente y cerrar?',buttons:['Continuar trabajando','Cerrar'],defaultId:0,cancelId:0})!==1){
          event.preventDefault();quitting=false;
        }
      });
      workspace.protectClose(window,async()=>{await chatBridge.chat.abort();await terminal.shutdown();});
    }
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
    let workspaceAllowed = (_id: string) => false;
    let notifyGit = (_id: string) => {};
    const gitHub = new GitContextHub(id => notifyGit(id));
    const projects = registerProjectIpc(app.getPath('userData'), () => terminalLab ? null : mainWindow, undefined, undefined, undefined, id => workspaceAllowed(id), gitHub);
    const profiles = new TerminalProfileCatalog(app.getPath('userData'));
    registerProfileIpc(() => terminalLab ? null : mainWindow, profiles);
    const agents = new AgentLauncher(app.getPath('userData'));
    registerAgentIpc(() => terminalLab ? null : mainWindow, agents);
    const settings = new SettingsStore(app.getPath('userData'));
    registerSettingsIpc(() => terminalLab ? null : mainWindow, settings);
    const assistant = registerAssistantIpc(() => terminalLab ? null : mainWindow);
    const terminal = registerTerminalIpc(undefined, () => refresh(), projects.terminalDirectory, id => workspaceAllowed(id), profiles, agents, gitHub);
    notifyGit = id => terminal.notifyGit(id);
    const workspace = registerWorkspaceIpc(app.getPath('userData'), () => terminalLab ? null : mainWindow,
        (snapshot, scoped) => mainWindow ? terminal.snapshot(mainWindow.webContents, snapshot, scoped) : snapshot,
        { loaded: projects.workspaceLoaded, beforeClose: async () => { await Promise.all([projects.drain(), profiles.drain(), agents.drain(), settings.drain()]); }, collection: {
            loaded: projects.collectionLoaded, legacyProject: projects.legacyProject,
            settings: async () => (await settings.read()).settings,
            sessionCount: (owner, id) => terminal.workspaceCount(owner.webContents, id),
            removed: async (owner, id) => {
                await chatBridge.chat.remove(id).catch(()=>{});
                if (!owner.isDestroyed()) terminal.closeWorkspace(owner.webContents, id);
                await projects.removeWorkspace(id).catch(() => {}); // Reconcile on the next load if the catalog is read-only.
            },
        } });
    chatBridge=registerChat(app.getPath('userData'),()=>terminalLab?null:mainWindow,workspace.chatRoot,projects.chatDirectory);
    workspaceAllowed = workspace.hasWorkspace;
    refresh = workspace.refresh;
    let nativeShutdown: Promise<void> | undefined;
    let nativeDrained = false;
    app.on('before-quit', event => {
        if (mainWindow && !terminalLab) { event.preventDefault(); quitting = true; mainWindow.close(); return; }
        if (nativeDrained) return;
        event.preventDefault();
        nativeShutdown ??= Promise.all([terminal.shutdown(), chatBridge.shutdown(), assistant.shutdown(), workspace.shutdown().catch(() => console.warn('Error al cerrar SQLite.'))]).then(() => { nativeDrained = true; app.quit(); });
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

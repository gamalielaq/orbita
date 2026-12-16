import { contextBridge, ipcRenderer } from 'electron';
import type { ProjectState } from '../shared/project-api.js';
import type { DesktopApi } from '../shared/desktop-api.js';
import type { TerminalData, TerminalErrorEvent, TerminalExitEvent } from '../shared/terminal-api.js';

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
    const receive = (_event: Electron.IpcRendererEvent, payload: T) => listener(payload);
    ipcRenderer.on(channel, receive);
    return () => { ipcRenderer.removeListener(channel, receive); };
}

const desktop: DesktopApi = {
    async getVersion() {
        const version: unknown = await ipcRenderer.invoke('app:get-version');
        if (typeof version !== 'string') {
            throw new Error('Respuesta de versión inválida');
        }
        return version;
    },
  clipboard: {
    readText: () => ipcRenderer.invoke('clipboard:read-text'),
    writeText: text => ipcRenderer.invoke('clipboard:write-text', text),
  },
  terminal: {
        listDirectories: (id, path, search) => ipcRenderer.invoke('terminal:list-directories', id, path, search),
        changeDirectory: (id, path, prompt) => ipcRenderer.invoke('terminal:change-directory', id, path, prompt),
        insertPowerShellPaste: (id, text, prompt) => ipcRenderer.invoke('terminal:insert-powershell-paste', id, text, prompt),
        chooseDirectory: () => ipcRenderer.invoke('terminal:choose-directory'),
        createSession: input => ipcRenderer.invoke('terminal:create', input),
        write: (id, data) => ipcRenderer.invoke('terminal:write', id, data),
        resize: (id, size) => ipcRenderer.invoke('terminal:resize', id, size),
        closeSession: id => ipcRenderer.invoke('terminal:close', id),
        getState: id => ipcRenderer.invoke('terminal:state', id),
        attachOutput: id => ipcRenderer.invoke('terminal:attach', id),
        acknowledge: (id, sequence) => ipcRenderer.invoke('terminal:ack', id, sequence),
        onData: listener => subscribe<TerminalData>('terminal:data', listener),
        onExit: listener => subscribe<TerminalExitEvent>('terminal:exit', listener),
        onError: listener => subscribe<TerminalErrorEvent>('terminal:error', listener),
  },
  projects: {
    loadProjects: () => ipcRenderer.invoke('projects:load'),
    chooseProjectDirectory: id => ipcRenderer.invoke('projects:choose-directory', id),
    registerProject: request => ipcRenderer.invoke('projects:register', request),
    updateProject: request => ipcRenderer.invoke('projects:update', request),
    removeProject: (id, revision) => ipcRenderer.invoke('projects:remove', id, revision),
    setActiveProject: id => ipcRenderer.invoke('projects:set-active', id),
    refreshProject: id => ipcRenderer.invoke('projects:refresh', id),
    forgetTerminal: id => ipcRenderer.invoke('projects:forget-terminal', id),
    onProjectsChanged: listener => subscribe<ProjectState>('projects:changed', listener),
  },
  workspace: {
    loadWorkspace: () => ipcRenderer.invoke('workspace:load'),
    saveWorkspace: snapshot => ipcRenderer.invoke('workspace:save', snapshot),
    onBeforeClose: listener => subscribe('workspace:before-close', listener),
    finishClose: snapshot => ipcRenderer.invoke('workspace:finish-close', snapshot),
  },
};

contextBridge.exposeInMainWorld('desktop', desktop);

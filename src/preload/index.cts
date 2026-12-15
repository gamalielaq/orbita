import { contextBridge, ipcRenderer } from 'electron';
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
  terminal: {
        listDirectories: (id, path, search) => ipcRenderer.invoke('terminal:list-directories', id, path, search),
        changeDirectory: (id, path, prompt) => ipcRenderer.invoke('terminal:change-directory', id, path, prompt),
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
  workspace: {
    loadWorkspace: () => ipcRenderer.invoke('workspace:load'),
    saveWorkspace: snapshot => ipcRenderer.invoke('workspace:save', snapshot),
    onBeforeClose: listener => subscribe('workspace:before-close', listener),
    finishClose: snapshot => ipcRenderer.invoke('workspace:finish-close', snapshot),
  },
};

contextBridge.exposeInMainWorld('desktop', desktop);

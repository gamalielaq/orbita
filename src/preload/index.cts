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
        git: {
            inspect: (id, force) => ipcRenderer.invoke('terminal:git-inspect', id, !!force),
            switchBranch: (id, request) => ipcRenderer.invoke('terminal:git-switch', id, request),
            onChanged: listener => subscribe<string>('terminal:git-changed', listener),
            onSwitchStarted: listener => subscribe<string>('terminal:git-switch-started', listener),
        },
        agents: {
            list: () => ipcRenderer.invoke('terminal-agents:list'),
            choose: id => ipcRenderer.invoke('terminal-agents:choose', id),
            reset: id => ipcRenderer.invoke('terminal-agents:reset', id),
            remember: (id, profile) => ipcRenderer.invoke('terminal-agents:remember', id, profile),
        },
        profiles: {
            list: () => ipcRenderer.invoke('terminal-profiles:list'),
            chooseExecutable: () => ipcRenderer.invoke('terminal-profiles:choose'),
            save: edit => ipcRenderer.invoke('terminal-profiles:save', edit),
            remove: (id, revision) => ipcRenderer.invoke('terminal-profiles:remove', id, revision),
        },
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
        onCwd: listener => subscribe<{ id: string; cwd: string }>('terminal:cwd', listener),
  },
  projects: {
    git: {
      inspect: id => ipcRenderer.invoke('project-git:inspect', id),
      switchBranch: request => ipcRenderer.invoke('project-git:switch', request),
      createWorktree: request => ipcRenderer.invoke('project-git:create-worktree', request),
    },
    loadProjects: () => ipcRenderer.invoke('projects:load'),
    chooseProjectDirectory: id => ipcRenderer.invoke('projects:choose-directory', id),
    registerProject: request => ipcRenderer.invoke('projects:register', request),
    updateProject: request => ipcRenderer.invoke('projects:update', request),
    removeProject: (id, revision) => ipcRenderer.invoke('projects:remove', id, revision),
    setActiveProject: id => ipcRenderer.invoke('projects:set-active', id),
    refreshProject: id => ipcRenderer.invoke('projects:refresh', id),
    forgetTerminal: (id, space) => ipcRenderer.invoke('projects:forget-terminal', id, space ?? null),
    onProjectsChanged: listener => subscribe<ProjectState>('projects:changed', listener),
  },
  workspace: {
    loadCollection: () => ipcRenderer.invoke('workspace:load-collection'),
    saveCollection: value => ipcRenderer.invoke('workspace:save-collection', value),
    removeFromCollection: (id, value) => ipcRenderer.invoke('workspace:remove-entry', id, value),
    finishCollectionClose: value => ipcRenderer.invoke('workspace:finish-collection-close', value),
    loadWorkspace: () => ipcRenderer.invoke('workspace:load'),
    saveWorkspace: snapshot => ipcRenderer.invoke('workspace:save', snapshot),
    onBeforeClose: listener => subscribe('workspace:before-close', listener),
    finishClose: snapshot => ipcRenderer.invoke('workspace:finish-close', snapshot),
  },
  settings: {
    read: () => ipcRenderer.invoke('settings:read'),
    save: value => ipcRenderer.invoke('settings:save', value),
  },
  chat: {
    action: command=>ipcRenderer.invoke('assistant:action',command),
    subscribe: listener=>subscribe('assistant:event',listener),
  },
  assistant: {
    listCodexModels: () => ipcRenderer.invoke('assistant:list-codex-models'),
    listDetectedAgents: () => ipcRenderer.invoke('assistant:list-agents'),
  },
};

contextBridge.exposeInMainWorld('desktop', desktop);

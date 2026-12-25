// Test-only bridge for malformed invoke arguments. Excluded from the packaged app.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('catalogTest', { chat: command=>ipcRenderer.invoke('assistant:action',command), invoke: (...args) => ipcRenderer.invoke('assistant:list-codex-models', ...args) });

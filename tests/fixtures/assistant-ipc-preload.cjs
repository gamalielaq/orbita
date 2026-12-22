// Test-only bridge for malformed invoke arguments. Excluded from the packaged app.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('catalogTest', { invoke: (...args) => ipcRenderer.invoke('assistant:list-codex-models', ...args) });

import { app, ipcMain, type BrowserWindow, type IpcMainInvokeEvent, type WebContents } from 'electron';
import { discoverChatAgents } from '../core/agents/discovery.cjs';
import { readCodexModels } from '../core/codex/model-catalog.cjs';
import { catalogFailure, parseCodexModelsResult, type CodexModelsResult, type DetectedAgentsResult } from '../shared/assistant-api.js';
import { isWorkspaceUrl, uiOrigin } from './window.cjs';

/** One domain-specific read capability. Processes belong to main, never to the selector. */
export function registerAssistantIpc(getWindow: () => BrowserWindow | null, read: (signal: AbortSignal) => Promise<CodexModelsResult> = readCodexModels,
  discover: () => Promise<DetectedAgentsResult> = async () => ({ ok: true, agents: await discoverChatAgents(app.getPath('userData')) })) {
  interface Document { generation: number; cache?: { expires: number; result: CodexModelsResult } }
  const documents = new WeakMap<WebContents, Document>();
  let flight: { owner: WebContents; generation: number; controller: AbortController; result: Promise<CodexModelsResult> } | undefined;
  let pending = 0;
  let stopping = false;
  let shutdown: Promise<void> | undefined;
  let agentsCache: { expires: number; result: DetectedAgentsResult } | undefined;
  let agentsFlight: Promise<DetectedAgentsResult> | undefined;

  ipcMain.handle('assistant:list-agents', async (event: IpcMainInvokeEvent, ...args: unknown[]): Promise<DetectedAgentsResult> => {
    const owner = getWindow();
    const frame = event.senderFrame;
    const authorized = () => !!owner && owner === getWindow() && !owner.isDestroyed() &&
      event.sender === owner.webContents && !event.sender.isDestroyed() && frame === event.sender.mainFrame &&
      frame?.origin === uiOrigin && isWorkspaceUrl(frame.url);
    if (args.length !== 0 || !authorized() || stopping) return { ok: false, message: 'Consulta de agentes no autorizada.' };
    if (agentsCache && agentsCache.expires > Date.now()) return agentsCache.result;
    agentsFlight ??= discover().catch(() => ({ ok: false as const, message: 'No se pudo detectar agentes.' }))
      .finally(() => { agentsFlight = undefined; });
    const result = await agentsFlight;
    if (!authorized() || stopping) return { ok: false, message: 'La consulta de agentes venció.' };
    agentsCache = { expires: Date.now() + (result.ok ? 30000 : 3000), result };
    return result;
  });

  ipcMain.handle('assistant:list-codex-models', async (event: IpcMainInvokeEvent, ...args: unknown[]): Promise<CodexModelsResult> => {
    const owner = getWindow();
    const frame = event.senderFrame;
    const authorized = () => !!owner && owner === getWindow() && !owner.isDestroyed() && event.sender === owner.webContents && !event.sender.isDestroyed() &&
      frame === event.sender.mainFrame && frame?.origin === uiOrigin && isWorkspaceUrl(frame.url);
    if (args.length !== 0 || !authorized()) return catalogFailure('UNAUTHORIZED');
    if (stopping) return catalogFailure('CANCELLED');
    if (pending >= 6) return catalogFailure('BUSY');
    let document = documents.get(event.sender);
    if (!document) {
      const created: Document = { generation: 0 };
      document = created; documents.set(event.sender, created);
      const invalidate = () => {
        created.generation++; created.cache = undefined;
        if (flight?.owner === event.sender) flight.controller.abort();
      };
      event.sender.on('did-start-navigation', details => { if (details.isMainFrame && !details.isSameDocument) invalidate(); });
      event.sender.on('render-process-gone', invalidate);
      event.sender.once('destroyed', invalidate);
    }
    const doc = document;
    const generation = doc.generation;
    const current = () => !stopping && doc.generation === generation && authorized();
    if (doc.cache && doc.cache.expires > Date.now()) return doc.cache.result;
    if (flight && (flight.owner !== event.sender || flight.generation !== generation)) return catalogFailure('BUSY');
    pending++;
    try {
      if (!flight) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 45000);
        const result = Promise.resolve().then(() => read(controller.signal))
          .then(value => parseCodexModelsResult(value) ?? catalogFailure('FAILED'), () => catalogFailure('FAILED'))
          .finally(() => { clearTimeout(timer); if (flight?.controller === controller) flight = undefined; });
        flight = { owner: event.sender, generation, controller, result };
      }
      const result = await flight.result;
      if (!current()) return catalogFailure(stopping ? 'CANCELLED' : 'STALE');
      // Brief cache also bounds repeated errors; no disk persistence or background polling.
      doc.cache = { expires: Date.now() + (result.ok ? 30000 : 3000), result };
      return result;
    } finally { pending--; }
  });

  return { shutdown(): Promise<void> {
    if (shutdown) return shutdown;
    stopping = true;
    flight?.controller.abort();
    shutdown = Promise.all([flight?.result, agentsFlight]).then(() => {});
    return shutdown;
  } };
}

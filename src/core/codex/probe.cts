import { CodexFault, detectCodex, type CodexInstallation } from './installation.cjs';
import { CodexStdioClient, record, text, type CodexExit } from './stdio-client.cjs';

export const CONNECTION_REPLY = 'Conexión con Órbita establecida';

// Runtime-only overrides. Keep CODEX_HOME, the provider and auth configuration inherited.
export const PROBE_CONFIG = [
  'sandbox_mode="read-only"', 'approval_policy="never"', 'history.persistence="none"',
  'features.shell_tool=false', 'features.unified_exec=false', 'features.shell_snapshot=false', 'features.shell_snapshot_v2=false',
  'features.hooks=false', 'features.codex_hooks=false', 'features.plugin_hooks=false',
  'features.apps=false', 'features.plugins=false', 'features.js_repl=false',
  'agents.enabled=false', 'features.multi_agent=false', 'features.multi_agent_v2=false',
  'features.memories=false', 'features.memory_tool=false', 'web_search="disabled"', 'notify=[]', 'analytics.enabled=false',
] as const;

interface Model { id: string; model: string; displayName: string; description: string; isDefault: boolean }
export interface CodexProbeReport {
  status: 'passed' | 'checked' | 'failed' | 'unavailable' | 'authentication-required';
  stage: 'detection' | 'initialize' | 'configuration' | 'account' | 'models' | 'thread' | 'turn' | 'shutdown';
  installation: CodexInstallation | null;
  initialized: boolean;
  localPolicyConfirmed: boolean;
  mcpIsolation: { disabledServers: number; restarted: boolean; preflightExit: CodexExit | null };
  authentication: { status: 'unchecked' | 'present' | 'missing' | 'not-required'; type: string | null; operational: boolean };
  models: Model[];
  selectedModel: string | null;
  threadCreated: boolean;
  ephemeralConfirmed: boolean;
  readOnlyConfirmed: boolean;
  turnCompleted: boolean;
  responseMatched: boolean;
  streaming: { deltas: number; beforeCompletion: boolean; matchesFinal: boolean; firstDeltaMs: number | null; lastDeltaMs: number | null };
  notifications: Record<string, number>;
  transport: { responses: number; notifications: number; serverRequestsDenied: number; stderrBytes: number } | null;
  exit: CodexExit | null;
  upstreamError: { code: string; httpStatusCode: number | null; willRetry: boolean } | null;
  failure: { code: string; message: string; rpcCode?: number } | null;
}

const invalid = () => new CodexFault('PROTOCOL_ERROR', 'La respuesta de Codex no cumple el contrato validado de App Server 0.166.x.');

function inspectLocalPolicy(value: unknown, tools=false): string[] {
  const config = record(record(value)?.['config']);
  const features = record(config?.['features']);
  const servers = record(config?.['mcp_servers']);
  // Only inspect enablement flags via the official API. Never access credential,
  // header, environment, account or provider values, and never return this object.
  const disabled = ['shell_tool', 'unified_exec', 'shell_snapshot', 'shell_snapshot_v2', 'hooks', 'apps', 'plugins', 'js_repl', 'multi_agent', 'multi_agent_v2', 'memories', 'memory_tool'];
  if (!config || !features) throw invalid();
  const blockers = disabled.filter(key => {
    const expected = tools && key === 'shell_tool';
    return features[key] !== expected && record(features[key])?.['enabled'] !== expected;
  });
  if (!Array.isArray(config['notify']) || config['notify'].length !== 0) blockers.push('notify');
  if (blockers.length) throw new CodexFault('UNSAFE_LOCAL_CONFIGURATION', `La configuración efectiva no confirmó el aislamiento de: ${blockers.join(', ')}. La prueba se detuvo antes de crear una conversación; es necesario acordar su aislamiento.`);
  if (config['mcp_servers'] !== undefined && !servers) throw invalid();
  const enabled: string[] = [];
  for (const [name, value] of Object.entries(servers ?? {})) {
    const server = record(value);
    if (!server) throw invalid();
    if (server['enabled'] === false) continue;
    // Validated single TOML-key segment; never interpolate arbitrary config paths.
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(name) || enabled.length >= 64) throw new CodexFault('UNSUPPORTED_MCP_CONFIGURATION', 'No se puede aislar esta configuración MCP con los límites de la prueba.');
    enabled.push(name);
  }
  return enabled;
}

export function parseAccount(value: unknown): CodexProbeReport['authentication'] {
  const result = record(value);
  if (!result || typeof result['requiresOpenaiAuth'] !== 'boolean') throw invalid();
  if (result['account'] === null) return { status: result['requiresOpenaiAuth'] ? 'missing' : 'not-required', type: null, operational: false };
  const account = record(result['account']);
  const type = account?.['type'];
  if (type !== 'apiKey' && type !== 'chatgpt' && type !== 'amazonBedrock' && type !== 'gcp') throw invalid();
  // Deliberately project only auth presence/type, never email, account IDs or plan data.
  return { status: 'present', type, operational: false };
}

export function parseModelPage(value: unknown): { models: Model[]; cursor: string | null } {
  const result = record(value);
  if (!result || !Array.isArray(result['data']) || result['data'].length > 100 || !(result['nextCursor'] === null || text(result['nextCursor']))) throw invalid();
  const models = result['data'].map((value: unknown): Model => {
    const model = record(value);
    if (!model || !text(model['id'], 256) || !text(model['model'], 256) || !text(model['displayName'], 256) || typeof model['isDefault'] !== 'boolean' ||
        (model['description'] !== undefined && (typeof model['description'] !== 'string' || model['description'].length > 4096))) throw invalid();
    return { id: model['id'], model: model['model'], displayName: model['displayName'], description: typeof model['description'] === 'string' ? model['description'] : '', isDefault: model['isDefault'] };
  });
  if (new Set(models.map(model => model.id)).size !== models.length) throw invalid();
  return { models, cursor: result['nextCursor'] };
}

/** One explicit fixed-message technical probe. Report contains no transcript or runtime IDs. */
export async function runCodexProbe(cwd: string, options: {
  signal?: AbortSignal;
  detect?: typeof detectCodex;
  connect?: (installation: CodexInstallation, overrides: readonly string[]) => CodexStdioClient;
  turnTimeoutMs?: number;
  checkOnly?: boolean;
  tools?:boolean;
  session?:(client:CodexStdioClient,report:CodexProbeReport,identity:string)=>Promise<void>;
} = {}): Promise<CodexProbeReport> {
  const report: CodexProbeReport = {
    status: 'failed', stage: 'detection', installation: null, initialized: false, localPolicyConfirmed: false,
    mcpIsolation: { disabledServers: 0, restarted: false, preflightExit: null },
    authentication: { status: 'unchecked', type: null, operational: false }, models: [], selectedModel: null,
    threadCreated: false, ephemeralConfirmed: false, readOnlyConfirmed: false, turnCompleted: false, responseMatched: false,
    streaming: { deltas: 0, beforeCompletion: false, matchesFinal: false, firstDeltaMs: null, lastDeltaMs: null },
    notifications: {}, transport: null, exit: null, upstreamError: null, failure: null,
  };
  let client: CodexStdioClient | undefined;
  const earlierTransport = { responses: 0, notifications: 0, serverRequestsDenied: 0, stderrBytes: 0 };
  const abort = () => { if (client) void client.close(); };
  const checkAbort = () => { if (options.signal?.aborted) throw new CodexFault('CANCELLED', 'La prueba se canceló.'); };
  options.signal?.addEventListener('abort', abort, { once: true });
  try {
    checkAbort();
    const installation = await (options.detect ?? detectCodex)(cwd);
    report.installation = installation;
    checkAbort();
    if (!installation) { report.status = 'unavailable'; return report; }
    if (!installation.appServerAvailable) throw new CodexFault('APP_SERVER_UNAVAILABLE', 'La instalación no ofrece App Server por stdio.');
    if (!installation.protocolSupported) throw new CodexFault('UNSUPPORTED_VERSION', 'Esta prueba está validada para Codex 0.166.x. Revisar el esquema antes de admitir otra versión.');
    const knownMethods = new Set(['thread/started', 'thread/status/changed', 'turn/started', 'item/started', 'item/completed', 'item/agentMessage/delta', 'turn/completed', 'error']);
    const open = (overrides: readonly string[]) => options.connect?.(installation, overrides) ?? new CodexStdioClient(installation.executable,
      ['app-server', '--listen', 'stdio://', ...[...PROBE_CONFIG, ...(options.tools&&options.session?['features.shell_tool=true']:[]), ...overrides].flatMap(value => ['-c', value])], cwd);
    const initialize = async (connection: CodexStdioClient) => {
      connection.onNotification(method => { if (knownMethods.has(method)) report.notifications[method] = (report.notifications[method] ?? 0) + 1; });
      report.stage = 'initialize';
      const init = record(await connection.request('initialize', { clientInfo: { name: 'orbita_probe', title: 'Órbita · prueba técnica', version: '0.2.0' }, capabilities: { experimentalApi: true } }));
      if (!init || !text(init['userAgent'])) throw invalid();
      connection.notify('initialized', {});
      report.initialized = true;
      report.stage = 'configuration';
      return inspectLocalPolicy(await connection.request('config/read', { includeLayers: false }),!!options.tools&&!!options.session);
    };
    client = open([]);
    const enabledMcp = await initialize(client);
    if (enabledMcp.length) {
      report.mcpIsolation.disabledServers = enabledMcp.length;
      report.mcpIsolation.preflightExit = await client.close();
      const exit = report.mcpIsolation.preflightExit;
      if (!exit.closed || exit.forced || exit.code !== 0) throw new CodexFault('SHUTDOWN_FAILED', 'No se pudo cerrar limpiamente el proceso de inspección MCP.');
      Object.assign(earlierTransport, client.stats);
      client = undefined;
      checkAbort();
      client = open(enabledMcp.map(name => `mcp_servers.${name}.enabled=false`));
      if ((await initialize(client)).length) throw new CodexFault('UNSAFE_LOCAL_CONFIGURATION', 'App Server conserva MCP habilitados tras el aislamiento temporal; no se creó una conversación.');
      report.mcpIsolation.restarted = true;
    }
    report.localPolicyConfirmed = true;
    report.stage = 'account';
    const account = await client.request('account/read', { refreshToken: false });
    report.authentication = parseAccount(account);
    if (report.authentication.status === 'missing') { report.status = 'authentication-required'; return report; }
    report.stage = 'models';
    let cursor: string | null = null;
    const cursors = new Set<string>();
    do {
      checkAbort();
      const page = parseModelPage(await client.request('model/list', { cursor, limit: 100, includeHidden: false }));
      if (report.models.length + page.models.length > 500 || page.models.some(model => report.models.some(previous => previous.id === model.id))) throw invalid();
      report.models.push(...page.models);
      cursor = page.cursor;
      if (cursor !== null) { if (cursors.has(cursor) || cursors.size >= 10) throw invalid(); cursors.add(cursor); }
    } while (cursor !== null);
    const model = report.models.find(model => model.isDefault) ?? report.models[0];
    if (!model) throw new CodexFault('NO_MODELS', 'App Server no devolvió modelos disponibles.');
    report.selectedModel = model.model;
    if (options.session) {
      const identity = record(record(account)?.['account'])?.['email'];
      await options.session(client,report,typeof identity==='string'?identity:'');
      report.status='checked'; return report;
    }
    if (options.checkOnly) { report.status = 'checked'; return report; }
    report.stage = 'thread';
    const started = record(await client.request('thread/start', {
      model: model.model, cwd, ephemeral: true, approvalPolicy: 'never', sandbox: 'read-only', environments: [],
      baseInstructions: 'Eres un comprobador de conexión. Responde al mensaje literal sin usar herramientas, comandos, archivos, búsquedas ni delegación.',
      developerInstructions: 'Esta prueba solo permite una respuesta de texto. No invoques herramientas ni solicites permisos.',
    }));
    const thread = record(started?.['thread']);
    const sandbox = record(started?.['sandbox']);
    if (!thread || !text(thread['id'], 256)) throw invalid();
    report.threadCreated = true;
    report.ephemeralConfirmed = thread['ephemeral'] === true && thread['path'] === null;
    report.readOnlyConfirmed = started?.['approvalPolicy'] === 'never' && sandbox?.['type'] === 'readOnly' && sandbox['networkAccess'] === false;
    if (!report.ephemeralConfirmed || !report.readOnlyConfirmed) throw new CodexFault('POLICY_MISMATCH', 'App Server no confirmó la conversación efímera y los permisos restrictivos.');
    report.stage = 'turn';
    await verifyTurn(client, thread['id'], report, options.turnTimeoutMs ?? 90000, options.signal);
    checkAbort();
    report.status = report.responseMatched && report.turnCompleted ? 'passed' : 'failed';
    if (report.status !== 'passed') throw new CodexFault('RESPONSE_MISMATCH', 'Codex no devolvió la respuesta de comprobación esperada.');
    report.authentication.operational = report.authentication.status === 'present';
  } catch (error) {
    report.status = 'failed';
    const fault = options.signal?.aborted ? new CodexFault('CANCELLED', 'La prueba se canceló.') : error instanceof CodexFault ? error : new CodexFault('PROBE_ERROR', 'No se pudo completar la prueba de Codex.');
    report.failure = { code: fault.code, message: fault.message, ...(fault.rpcCode === undefined ? {} : { rpcCode: fault.rpcCode }) };
  } finally {
    options.signal?.removeEventListener('abort', abort);
    if (client) {
      report.exit = await client.close();
      report.transport = {
        responses: earlierTransport.responses + client.stats.responses, notifications: earlierTransport.notifications + client.stats.notifications,
        serverRequestsDenied: earlierTransport.serverRequestsDenied + client.stats.serverRequestsDenied, stderrBytes: earlierTransport.stderrBytes + client.stats.stderrBytes,
      };
      if (!report.exit.closed || report.exit.forced || report.exit.code !== 0) {
        report.status = 'failed';
        if (!report.failure) { report.stage = 'shutdown'; report.failure = { code: 'SHUTDOWN_FAILED', message: 'App Server no confirmó un cierre limpio con salida 0.' }; }
      }
    }
  }
  return report;
}

async function verifyTurn(client: CodexStdioClient, threadId: string, report: CodexProbeReport, timeoutMs: number, signal?: AbortSignal): Promise<void> {
  let turnId: string | null = null;
  let completed = false;
  const began = performance.now();
  const items = new Map<string, { stream: string; final: string | null; deltas: number }>();
  let resolve!: () => void;
  let reject!: (error: CodexFault) => void;
  const completion = new Promise<void>((yes, no) => { resolve = yes; reject = no; });
  void completion.catch(() => {}); // It can fail while turn/start is still awaiting its response.
  const timer = setTimeout(() => reject(new CodexFault('TURN_TIMEOUT', 'Codex no completó el turno dentro del plazo.')), timeoutMs);
  const abort = () => reject(new CodexFault('CANCELLED', 'La prueba se canceló.'));
  signal?.addEventListener('abort', abort, { once: true });
  const offFailure = client.onFailure(reject);
  const offNotification = client.onNotification((method, value) => {
    const params = record(value);
    if (!params || params['threadId'] !== threadId) return;
    if (method === 'error') {
      const info = record(params['error'])?.['codexErrorInfo'];
      const codes = new Set(['contextWindowExceeded', 'sessionBudgetExceeded', 'usageLimitExceeded', 'rateLimitExceeded', 'flexUnavailable', 'serverOverloaded', 'modelNotFound', 'policyCapacityUnavailable', 'cyberPolicy', 'misalignmentPolicyViolation', 'tooManyDenials', 'internalServerError', 'unauthorized', 'badRequest', 'sandboxError', 'other']);
      let code = typeof info === 'string' && codes.has(info) ? info : 'unknown';
      let httpStatusCode: number | null = null;
      const details = record(info);
      for (const variant of ['httpConnectionFailed', 'responseStreamConnectionFailed', 'responseStreamDisconnected', 'responseTooManyFailedAttempts']) {
        const status = record(details?.[variant])?.['httpStatusCode'];
        if (details && variant in details) { code = variant; if (typeof status === 'number' && Number.isInteger(status) && status >= 100 && status <= 599) httpStatusCode = status; }
      }
      report.upstreamError = { code, httpStatusCode, willRetry: params['willRetry'] === true };
      if (params['willRetry'] !== true) reject(new CodexFault('TURN_ERROR', 'App Server notificó un error durante la prueba.'));
      return;
    }
    const turn = record(params['turn']);
    if (method === 'turn/started') {
      if (!turn || !text(turn['id'], 256) || (turnId !== null && turnId !== turn['id'])) throw invalid();
      turnId = turn['id'];
    } else if (method === 'item/agentMessage/delta') {
      if (!turnId || params['turnId'] !== turnId || !text(params['itemId'], 256) || !text(params['delta'], 4096) || completed) throw invalid();
      const id = params['itemId'];
      const item = items.get(id) ?? { stream: '', final: null, deltas: 0 };
      if (item.final !== null || items.size >= 16 || item.stream.length + params['delta'].length > 4096) throw invalid();
      item.stream += params['delta']; item.deltas++;
      items.set(id, item);
      report.streaming.deltas++;
      report.streaming.firstDeltaMs ??= Math.round(performance.now() - began);
      report.streaming.lastDeltaMs = Math.round(performance.now() - began);
    } else if (method === 'item/started' || method === 'item/completed') {
      if (!turnId || params['turnId'] !== turnId) throw invalid();
      const item = record(params['item']);
      if (!item || !text(item['type'], 128)) throw invalid();
      if (!['userMessage', 'agentMessage', 'reasoning'].includes(item['type'])) { reject(new CodexFault('UNEXPECTED_TOOL', 'Codex intentó usar una herramienta durante la prueba de texto.')); return; }
      if (method === 'item/completed' && item['type'] === 'agentMessage') {
        if (!text(item['id'], 256) || !text(item['text'], 4096) || completed) throw invalid();
        const current = items.get(item['id']) ?? { stream: '', final: null, deltas: 0 };
        if (current.final !== null || items.size >= 16) throw invalid();
        current.final = item['text']; items.set(item['id'], current);
      }
    } else if (method === 'turn/completed') {
      if (!turn || !turnId || turn['id'] !== turnId || completed || turn['status'] !== 'completed' || turn['error'] !== null) { reject(new CodexFault('TURN_FAILED', 'El turno de Codex no terminó correctamente.')); return; }
      completed = true;
      report.turnCompleted = true;
      report.responseMatched = [...items.values()].some(item => item.final === CONNECTION_REPLY);
      report.streaming.beforeCompletion = report.streaming.deltas > 0;
      report.streaming.matchesFinal = [...items.values()].some(item => item.final === CONNECTION_REPLY && item.deltas > 0 && item.stream === item.final);
      resolve();
    }
  });
  try {
    if (signal?.aborted) throw new CodexFault('CANCELLED', 'La prueba se canceló.');
    const start = client.request('turn/start', {
      threadId, input: [{ type: 'text', text: `Responde únicamente con: ${CONNECTION_REPLY}` }],
      approvalPolicy: 'never', sandboxPolicy: { type: 'readOnly', networkAccess: false }, environments: [],
    });
    // A notification can fail or time out before the server acknowledges turn/start.
    // Successful early completion still waits for that ACK and validates its turn ID.
    const result = record(await Promise.race([start, completion.then(() => start)]));
    const turn = record(result?.['turn']);
    if (!turn || !text(turn['id'], 256) || (turnId !== null && turnId !== turn['id'])) throw invalid();
    turnId = turn['id'];
    await completion;
  } catch (error) {
    if (turnId && !completed) await client.request('turn/interrupt', { threadId, turnId }).catch(() => {});
    throw error;
  } finally { clearTimeout(timer); offNotification(); offFailure(); signal?.removeEventListener('abort', abort); }
}

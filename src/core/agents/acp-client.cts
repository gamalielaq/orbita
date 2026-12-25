import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { realpath, stat } from 'node:fs/promises';
import { isAbsolute } from 'node:path';

const object = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
const label = (value: unknown, limit = 256): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= limit && !/[\u0000-\u001f\u007f]/.test(value);
const sessionId = (value: unknown): value is string => label(value, 256);

export class AcpFault extends Error {
  constructor(readonly code: 'INVALID' | 'PROTOCOL' | 'UNSUPPORTED' | 'AUTH_REQUIRED' | 'CANCELLED' | 'TIMEOUT' | 'PROCESS' | 'CLOSED' | 'BUSY', message: string,
    readonly rpcCode?: number, readonly remoteName?: string, readonly remoteStatus?: number) {
    super(message);
  }
}

export interface AcpCapabilities {
  readonly loadSession: boolean;
  readonly listSessions: boolean;
  readonly sessionOptions: boolean;
  readonly closeSession: boolean;
  readonly authStatus: boolean;
}
export interface AcpInfo {
  readonly name: string;
  readonly version: string;
  readonly capabilities: AcpCapabilities;
  readonly authMethods: readonly { id: string; name: string; type: string }[];
}
export interface AcpModelOption {
  readonly configId: string;
  readonly currentValue: string;
  readonly models: readonly { id: string; name: string; description: string }[];
}
export interface AcpPermission {
  readonly sessionId: string;
  readonly toolCallId: string;
  readonly title: string;
  readonly options: readonly { id: string; name: string; kind: string }[];
}
export interface AcpUpdate {
  readonly sessionId: string;
  readonly kind: string;
  readonly update: Record<string, unknown>;
}
type Pending = { resolve(value: unknown): void; reject(error: AcpFault): void; timer: NodeJS.Timeout };
type Permission = { sessionId: string; answered: boolean };

/** ACP v1 stdio client. It owns one trusted local process and never exposes raw RPC to the renderer. */
export class AcpClient {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly closed: Promise<void>;
  private readonly pending = new Map<number, Pending>();
  private readonly permissions = new Map<string | number, Permission>();
  private readonly updates = new Map<string, (update: AcpUpdate) => void>();
  private readonly sessions = new Set<string>();
  private readonly turns = new Set<string>();
  private readonly catalog = new Map<string, AcpModelOption>();
  private buffer = Buffer.alloc(0);
  private totalOutput = 0;
  private stderrBytes = 0;
  private nextId = 0;
  private failure?: AcpFault;
  private closing = false;
  private info?: AcpInfo;
  private stop?: Promise<void>;

  private constructor(executable: string, args: readonly string[], cwd: string,
    private readonly decide?: (request: AcpPermission) => Promise<string | null>, environment?: NodeJS.ProcessEnv) {
    this.child = spawn(executable, [...args], { cwd, env: environment, shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    this.closed = new Promise(resolve => this.child.once('close', () => {
      if (!this.closing) this.fail(new AcpFault('PROCESS', 'El agente ACP terminó inesperadamente.'));
      this.rejectPending(new AcpFault('CLOSED', 'La conexión ACP se cerró.'));
      resolve();
    }));
    this.child.once('error', () => this.fail(new AcpFault('PROCESS', 'No se pudo iniciar el agente ACP.')));
    this.child.stdin.on('error', () => { if (!this.closing) this.fail(new AcpFault('PROCESS', 'Se interrumpió la entrada ACP.')); });
    this.child.stdout.on('error', () => this.fail(new AcpFault('PROCESS', 'Se interrumpió la salida ACP.')));
    this.child.stdout.on('data', (bytes: Buffer) => this.receive(bytes));
    this.child.stdout.once('end', () => {
      if (this.buffer.length || !this.closing) this.fail(new AcpFault('PROCESS', 'El agente ACP cerró su salida antes de terminar.'));
    });
    this.child.stderr.on('data', (bytes: Buffer) => {
      this.stderrBytes += bytes.length;
      if (this.stderrBytes > 1024 * 1024) this.fail(new AcpFault('PROTOCOL', 'El agente ACP superó el límite de diagnóstico.'));
    });
  }

  static async open(executable: string, args: readonly string[], cwd: string,
    decide?: (request: AcpPermission) => Promise<string | null>, environment?: NodeJS.ProcessEnv): Promise<AcpClient> {
    if (!isAbsolute(executable) || !isAbsolute(cwd) || args.length > 16 ||
      args.some(arg => !label(arg, 4096)) || process.platform === 'win32' && !/\.exe$/i.test(executable))
      throw new AcpFault('INVALID', 'La invocación ACP no es válida.');
    const file = await realpath(executable);
    const directory = await realpath(cwd);
    if (!(await stat(file)).isFile() || !(await stat(directory)).isDirectory()) throw new AcpFault('INVALID', 'La instalación o el directorio ACP no están disponibles.');
    const client = new AcpClient(file, args, directory, decide, environment);
    try { await client.initialize(); return client; }
    catch (error) { await client.close(); throw error; }
  }

  get capabilities(): AcpCapabilities {
    if (!this.info) throw new AcpFault('PROTOCOL', 'ACP no está inicializado.');
    return this.info.capabilities;
  }
  get agent(): AcpInfo {
    if (!this.info) throw new AcpFault('PROTOCOL', 'ACP no está inicializado.');
    return this.info;
  }

  private async initialize(): Promise<void> {
    const raw = object(await this.request('initialize', {
      protocolVersion: 1, clientCapabilities: {},
      clientInfo: { name: 'orbita', title: 'Órbita', version: '0.2.0' },
    }, 15000));
    if (!raw || raw['protocolVersion'] !== 1) throw new AcpFault('UNSUPPORTED', 'El agente no negoció ACP v1.');
    const capabilities = object(raw['agentCapabilities']) ?? {};
    const sessions = object(capabilities['sessionCapabilities']) ?? {};
    const auth = object(capabilities['auth']) ?? {};
    const agentInfo = object(raw['agentInfo']) ?? {};
    const methods = Array.isArray(raw['authMethods']) ? raw['authMethods'] : [];
    this.info = {
      name: label(agentInfo['title'], 80) ? agentInfo['title'] : label(agentInfo['name'], 80) ? agentInfo['name'] : 'Agente ACP',
      version: label(agentInfo['version'], 80) ? agentInfo['version'] : '',
      capabilities: {
        loadSession: capabilities['loadSession'] === true,
        listSessions: !!object(sessions['list']),
        sessionOptions: !!object(sessions['options']),
        closeSession: !!object(sessions['close']),
        authStatus: !!object(auth['status']),
      },
      authMethods: methods.slice(0, 16).flatMap(value => {
        const entry = object(value);
        return entry && label(entry['id'], 128) && label(entry['name'], 80) &&
          (entry['type'] === undefined || label(entry['type'], 40))
          ? [{ id: entry['id'], name: entry['name'], type: entry['type'] ?? 'agent' }] : [];
      }),
    };
  }

  async authentication(): Promise<'authenticated' | 'unauthenticated' | 'not_required' | 'unknown'> {
    if (!this.capabilities.authStatus) return 'unknown';
    const value = object(await this.request('auth/status', {}, 15000));
    const state = value?.['state'];
    if (state === 'authenticated' || state === 'unauthenticated' || state === 'not_required' || state === 'unknown') return state;
    throw new AcpFault('PROTOCOL', 'El agente devolvió un estado de autenticación inválido.');
  }

  async models(cwd: string): Promise<AcpModelOption | null> {
    if (!this.capabilities.sessionOptions) return null;
    const directory = await realpath(cwd);
    if (!isAbsolute(directory) || !(await stat(directory)).isDirectory()) throw new AcpFault('INVALID', 'El directorio ACP no está disponible.');
    const result = object(await this.request('session/options', { cwd: directory }, 30000));
    const options = result?.['configOptions'];
    if (!Array.isArray(options) || options.length > 64) throw new AcpFault('PROTOCOL', 'Las opciones ACP no son válidas.');
    const config = options.map(object).find(option => option && option['type'] === 'select' &&
      (option['category'] === 'model' || option['id'] === 'model'));
    if (!config || !label(config['id'], 128) || !label(config['currentValue'], 256) || !Array.isArray(config['options'])) return null;
    const entries = config['options'].flatMap(value => {
      const entry = object(value);
      return entry && Array.isArray(entry['options']) ? entry['options'] : [value];
    });
    if (entries.length > 500) throw new AcpFault('PROTOCOL', 'El catálogo ACP es demasiado grande.');
    const models = entries.map(object).flatMap(entry => entry && label(entry['value'], 256) && label(entry['name'], 256)
      ? [{ id: entry['value'], name: entry['name'], description: typeof entry['description'] === 'string' ? entry['description'].slice(0, 4096) : '' }] : []);
    if (models.length !== entries.length || new Set(models.map(model => model.id)).size !== models.length)
      throw new AcpFault('PROTOCOL', 'El catálogo ACP contiene modelos inválidos.');
    const choice = { configId: config['id'], currentValue: config['currentValue'], models };
    this.catalog.set(directory, choice);
    return choice;
  }

  async newSession(cwd: string, model?: string): Promise<string> {
    const directory = await realpath(cwd);
    if (!isAbsolute(directory) || !(await stat(directory)).isDirectory()) throw new AcpFault('INVALID', 'El directorio ACP no está disponible.');
    const catalog = this.catalog.get(directory);
    if (model && (!catalog || !catalog.models.some(entry => entry.id === model))) throw new AcpFault('INVALID', 'El modelo ACP no está disponible.');
    const params = { cwd: directory, mcpServers: [], ...(model && catalog ? { configOptions: [{ configId: catalog.configId, value: model }] } : {}) };
    const result = object(await this.request('session/new', params, 60000));
    if (!sessionId(result?.['sessionId'])) throw new AcpFault('PROTOCOL', 'El agente no devolvió una sesión ACP válida.');
    if (model && catalog) {
      const options = result?.['configOptions'];
      if (!Array.isArray(options) || !options.some(value => {
        const entry = object(value); return entry?.['id'] === catalog.configId && entry['currentValue'] === model;
      })) throw new AcpFault('UNSUPPORTED', 'El agente no aplicó el modelo seleccionado.');
    }
    this.sessions.add(result['sessionId']);
    return result['sessionId'];
  }

  async setModel(id: string, model: string): Promise<void> {
    if (!this.sessions.has(id) || !label(model, 256)) throw new AcpFault('INVALID', 'El modelo o la sesión ACP no son válidos.');
    const result = object(await this.request('session/set_config_option', { sessionId: id, configId: 'model', value: model }, 30000));
    const options = result?.['configOptions'];
    if (!Array.isArray(options) || !options.some(value => {
      const option = object(value);
      return option?.['id'] === 'model' && option['currentValue'] === model;
    })) throw new AcpFault('UNSUPPORTED', 'El agente no aplicó el modelo seleccionado.');
  }

  async loadSession(id: string, cwd: string, onUpdate: (update: AcpUpdate) => void): Promise<void> {
    if (!this.capabilities.loadSession) throw new AcpFault('UNSUPPORTED', 'El agente no permite recuperar sesiones ACP.');
    if (!sessionId(id)) throw new AcpFault('INVALID', 'La sesión ACP no es válida.');
    const directory = await realpath(cwd);
    this.updates.set(id, onUpdate);
    try {
      await this.request('session/load', { sessionId: id, cwd: directory, mcpServers: [] }, 30000);
      this.sessions.add(id);
    } finally { this.updates.delete(id); }
  }

  async prompt(id: string, text: string, onUpdate: (update: AcpUpdate) => void, signal?: AbortSignal): Promise<string> {
    if (!this.sessions.has(id) || typeof text !== 'string' || !text.trim() || text.length > 8000 ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text) || this.turns.has(id))
      throw new AcpFault('INVALID', 'El turno ACP no es válido.');
    if (signal?.aborted) throw new AcpFault('CANCELLED', 'Turno cancelado.');
    this.turns.add(id);
    this.updates.set(id, onUpdate);
    const abort = () => this.cancel(id);
    signal?.addEventListener('abort', abort, { once: true });
    try {
      const result = object(await this.request('session/prompt', { sessionId: id, prompt: [{ type: 'text', text }] }, 180000));
      const reason = result?.['stopReason'];
      if (typeof reason !== 'string' || !label(reason, 80)) throw new AcpFault('PROTOCOL', 'El agente no confirmó el final del turno ACP.');
      return reason;
    } finally {
      signal?.removeEventListener('abort', abort);
      this.turns.delete(id);
      this.updates.delete(id);
    }
  }

  cancel(id: string): void {
    if (!this.sessions.has(id) || this.closing || this.failure) return;
    for (const [requestId, entry] of this.permissions) if (entry.sessionId === id) this.answerPermission(requestId, { outcome: 'cancelled' });
    this.notify('session/cancel', { sessionId: id });
  }

  async closeSession(id: string): Promise<void> {
    if (!this.sessions.has(id)) return;
    this.cancel(id);
    if (this.capabilities.closeSession) await this.request('session/close', { sessionId: id }, 10000);
    this.sessions.delete(id);
  }

  close(): Promise<void> {
    if (this.stop) return this.stop;
    for (const id of this.sessions) this.cancel(id);
    this.closing = true;
    this.rejectPending(new AcpFault('CLOSED', 'La conexión ACP se cerró.'));
    for (const id of this.permissions.keys()) this.answerPermission(id, { outcome: 'cancelled' });
    this.child.stdin.end();
    this.stop = (async () => {
      const timer = setTimeout(() => this.child.kill(), 3000);
      try { await this.closed; } finally { clearTimeout(timer); }
    })();
    return this.stop;
  }

  private request(method: string, params: unknown, timeout: number): Promise<unknown> {
    if (this.failure) return Promise.reject(this.failure);
    if (this.closing) return Promise.reject(new AcpFault('CLOSED', 'La conexión ACP está cerrada.'));
    if (this.pending.size >= 16) return Promise.reject(new AcpFault('BUSY', 'Hay demasiadas solicitudes ACP pendientes.'));
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.fail(new AcpFault('TIMEOUT', 'El agente ACP no respondió dentro del plazo.')), timeout);
      this.pending.set(id, { resolve, reject, timer });
      this.send({ jsonrpc: '2.0', id, method, params });
    });
  }
  private notify(method: string, params: unknown): void { this.send({ jsonrpc: '2.0', method, params }); }
  private send(message: unknown): void {
    if (this.failure || this.child.stdin.destroyed || this.child.stdin.writableEnded) return;
    const line = JSON.stringify(message) + '\n';
    if (Buffer.byteLength(line) > 64 * 1024 || this.child.stdin.writableLength > 128 * 1024) {
      this.fail(new AcpFault('PROTOCOL', 'La cola ACP superó su límite.')); return;
    }
    this.child.stdin.write(line, error => { if (error && !this.closing) this.fail(new AcpFault('PROCESS', 'Falló la escritura ACP.')); });
  }
  private receive(bytes: Buffer): void {
    if (this.failure) return;
    this.totalOutput += bytes.length;
    if (this.totalOutput > 64 * 1024 * 1024) { this.fail(new AcpFault('PROTOCOL', 'El agente ACP superó el límite de salida.')); return; }
    this.buffer = Buffer.concat([this.buffer, bytes]);
    try {
      let end: number;
      while ((end = this.buffer.indexOf(10)) >= 0) {
        if (end > 2 * 1024 * 1024) throw new AcpFault('PROTOCOL', 'Un mensaje ACP es demasiado grande.');
        const line = this.buffer.subarray(0, end);
        this.buffer = this.buffer.subarray(end + 1);
        if (line.length) this.dispatch(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(line)) as unknown);
        if (this.failure) return;
      }
      if (this.buffer.length > 2 * 1024 * 1024) throw new AcpFault('PROTOCOL', 'Un mensaje ACP es demasiado grande.');
    } catch { this.fail(new AcpFault('PROTOCOL', 'El agente envió un mensaje ACP inválido.')); }
  }
  private dispatch(raw: unknown): void {
    const value = object(raw);
    if (!value || value['jsonrpc'] !== '2.0') throw new AcpFault('PROTOCOL', 'Mensaje ACP inválido.');
    const id = value['id'];
    if (typeof id === 'number' && Number.isSafeInteger(id) && !('method' in value)) {
      const pending = this.pending.get(id);
      if (!pending) return;
      this.pending.delete(id); clearTimeout(pending.timer);
      if ('error' in value) {
        const error = object(value['error']);
        const code = error?.['code'];
        const data = object(error?.['data']);
        const name = data?.['errorName'];
        const status = data?.['status'];
        pending.reject(new AcpFault(code === -32000 ? 'AUTH_REQUIRED' : code === -32800 ? 'CANCELLED' : 'PROTOCOL',
          code === -32000 ? 'El agente ACP requiere autenticación.' : code === -32800 ? 'Solicitud ACP cancelada.' : 'El agente ACP rechazó la solicitud.',
          typeof code === 'number' && Number.isSafeInteger(code) ? code : undefined,
          typeof name === 'string' && /^[A-Za-z][A-Za-z0-9_.-]{0,79}$/.test(name) ? name : undefined,
          typeof status === 'number' && Number.isSafeInteger(status) && status >= 100 && status <= 599 ? status : undefined));
      } else if ('result' in value) pending.resolve(value['result']);
      else pending.reject(new AcpFault('PROTOCOL', 'Respuesta ACP incompleta.'));
      return;
    }
    if (typeof value['method'] !== 'string') throw new AcpFault('PROTOCOL', 'Método ACP inválido.');
    if (id !== undefined) {
      if (typeof id !== 'string' && (typeof id !== 'number' || !Number.isSafeInteger(id))) throw new AcpFault('PROTOCOL', 'ID ACP inválido.');
      if (value['method'] === 'session/request_permission') { void this.handlePermission(id, value['params']); return; }
      this.send({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found' } });
      return;
    }
    if (value['method'] === 'session/update') {
      const params = object(value['params']);
      const update = object(params?.['update']);
      if (!sessionId(params?.['sessionId']) || !update || !label(update['sessionUpdate'], 80)) throw new AcpFault('PROTOCOL', 'Actualización ACP inválida.');
      const listener = this.updates.get(params['sessionId']);
      try { listener?.({ sessionId: params['sessionId'], kind: update['sessionUpdate'], update }); } catch { /* UI failures cannot corrupt transport. */ }
    }
  }
  private async handlePermission(id: string | number, raw: unknown): Promise<void> {
    const params = object(raw), tool = object(params?.['toolCall']);
    const options = params?.['options'];
    if (!sessionId(params?.['sessionId']) || !this.sessions.has(params['sessionId']) ||
      this.permissions.has(id) || !tool || !label(tool['toolCallId'], 256) ||
      !Array.isArray(options) || options.length > 32) {
      this.send({ jsonrpc: '2.0', id, error: { code: -32602, message: 'Invalid params' } }); return;
    }
    const choices = options.map(object).flatMap(value => value && label(value['optionId'], 128) && label(value['name'], 80) && label(value['kind'], 40)
      ? [{ id: value['optionId'], name: value['name'], kind: value['kind'] }] : []);
    if (choices.length !== options.length) { this.send({ jsonrpc: '2.0', id, error: { code: -32602, message: 'Invalid params' } }); return; }
    const session = params['sessionId'];
    this.permissions.set(id, { sessionId: session, answered: false });
    const request = { sessionId: session, toolCallId: tool['toolCallId'], title: typeof tool['title'] === 'string' ? tool['title'].slice(0, 4096) : '', options: choices };
    try {
      const selected = await this.decide?.(request);
      const choice = choices.find(option => option.id === selected);
      this.answerPermission(id, choice ? { outcome: 'selected', optionId: choice.id } : { outcome: 'cancelled' });
      if (!choice) this.cancel(session);
    } catch { this.answerPermission(id, { outcome: 'cancelled' }); this.cancel(session); }
  }
  private answerPermission(id: string | number, outcome: { outcome: string; optionId?: string }): void {
    if (!this.permissions.has(id)) return;
    this.permissions.delete(id);
    this.send({ jsonrpc: '2.0', id, result: { outcome } });
  }
  private rejectPending(error: AcpFault): void {
    for (const pending of this.pending.values()) { clearTimeout(pending.timer); pending.reject(error); }
    this.pending.clear();
  }
  private fail(error: AcpFault): void {
    if (this.failure) return;
    this.failure = error;
    this.rejectPending(error);
    if (!this.closing) this.child.kill();
  }
}

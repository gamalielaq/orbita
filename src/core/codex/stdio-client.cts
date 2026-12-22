import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { CodexFault } from './installation.cjs';

export const record = (value: unknown): Record<string, unknown> | null => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
export const text = (value: unknown, limit = 4096): value is string => typeof value === 'string' && value.length > 0 && value.length <= limit;
type Id = string | number;
interface Pending { resolve(value: unknown): void; reject(error: CodexFault): void; timer: NodeJS.Timeout }
export interface CodexExit { code: number | null; signal: string | null; forced: boolean; closed: boolean }

/** Private Codex JSONL transport. No raw messages, stderr or account data are logged. */
export class CodexStdioClient {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly pending = new Map<Id, Pending>();
  private readonly notifications = new Set<(method: string, params: unknown) => void>();
  private readonly failures = new Set<(error: CodexFault) => void>();
  private readonly closed: Promise<CodexExit>;
  private buffer = Buffer.alloc(0);
  private nextId = 0;
  private receivedBytes = 0;
  private failure?: CodexFault;
  private closing = false;
  private forced = false;
  private exit?: CodexExit;
  private stop?: Promise<CodexExit>;
  readonly stats = { responses: 0, notifications: 0, serverRequestsDenied: 0, stderrBytes: 0 };

  constructor(executable: string, args: readonly string[], cwd: string, private readonly requestTimeoutMs = 15000) {
    this.child = spawn(executable, [...args], { cwd, shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    this.closed = new Promise(resolve => {
      this.child.once('close', (code, signal) => {
        this.exit = { code, signal, forced: this.forced, closed: true };
        if (!this.closing) this.fail(new CodexFault('PROCESS_EXIT', 'App Server terminó antes del cierre solicitado.'));
        this.rejectPending(new CodexFault('CLOSED', 'La conexión con App Server está cerrada.'));
        resolve(this.exit);
      });
    });
    this.child.once('error', () => this.fail(new CodexFault('PROCESS_ERROR', 'No se pudo iniciar o controlar App Server.')));
    this.child.stdin.on('error', () => { if (!this.closing) this.fail(new CodexFault('PIPE_ERROR', 'Se interrumpió la escritura a App Server.')); });
    this.child.stdout.on('error', () => this.fail(new CodexFault('PIPE_ERROR', 'Se interrumpió la lectura de App Server.')));
    this.child.stderr.on('error', () => this.fail(new CodexFault('PIPE_ERROR', 'Se interrumpió el diagnóstico de App Server.')));
    this.child.stdout.on('data', (bytes: Buffer) => this.receive(bytes));
    this.child.stdout.once('end', () => {
      if (this.buffer.length) this.fail(new CodexFault('PROTOCOL_ERROR', 'App Server dejó un mensaje JSONL incompleto.'));
      if (!this.closing) this.fail(new CodexFault('PROCESS_EXIT', 'App Server cerró su salida antes de finalizar la prueba.'));
    });
    this.child.stderr.on('data', (bytes: Buffer) => {
      this.stats.stderrBytes += bytes.length; // Discard content, including any possible secrets.
      if (this.stats.stderrBytes > 1024 * 1024) this.fail(new CodexFault('OUTPUT_LIMIT', 'App Server superó el límite de diagnóstico.'));
    });
  }

  approval?: (method:string,params:unknown,answer:(approved:boolean)=>void)=>boolean;

  onNotification(listener: (method: string, params: unknown) => void): () => void { this.notifications.add(listener); return () => this.notifications.delete(listener); }
  onFailure(listener: (error: CodexFault) => void): () => void {
    this.failures.add(listener);
    if (this.failure) listener(this.failure);
    return () => this.failures.delete(listener);
  }

  request(method: string, params: unknown): Promise<unknown> {
    if (this.failure) return Promise.reject(this.failure);
    if (this.closing || this.exit) return Promise.reject(new CodexFault('CLOSED', 'La conexión con App Server está cerrada.'));
    if (this.pending.size >= 6) return Promise.reject(new CodexFault('BUSY', 'Hay demasiadas solicitudes pendientes.'));
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.fail(new CodexFault('TIMEOUT', 'App Server no respondió dentro del plazo.')), this.requestTimeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.send({ id, method, params });
    });
  }

  notify(method: string, params: unknown): void {
    if (this.failure) throw this.failure;
    if (this.closing) throw new CodexFault('CLOSED', 'La conexión con App Server está cerrada.');
    this.send({ method, params });
  }

  private send(message: unknown): void {
    if (this.child.stdin.destroyed || this.child.stdin.writableEnded) { this.fail(new CodexFault('PIPE_ERROR', 'App Server no admite entrada.')); return; }
    const line = JSON.stringify(message) + '\n';
    if (Buffer.byteLength(line) > 64 * 1024 || this.child.stdin.writableLength > 128 * 1024) { this.fail(new CodexFault('OUTPUT_LIMIT', 'La cola de solicitudes superó su límite.')); return; }
    this.child.stdin.write(line, error => { if (error && !this.closing) this.fail(new CodexFault('PIPE_ERROR', 'Falló la escritura a App Server.')); });
  }

  private receive(bytes: Buffer): void {
    if (this.failure) return;
    this.receivedBytes += bytes.length;
    if (this.receivedBytes > 16 * 1024 * 1024) { this.fail(new CodexFault('OUTPUT_LIMIT', 'App Server superó el límite total de salida.')); return; }
    this.buffer = Buffer.concat([this.buffer, bytes]);
    try {
      let end: number;
      while ((end = this.buffer.indexOf(10)) >= 0) {
        if (end > 2 * 1024 * 1024) throw new CodexFault('OUTPUT_LIMIT', 'Un mensaje de App Server superó el límite.');
        const line = this.buffer.subarray(0, end);
        this.buffer = this.buffer.subarray(end + 1);
        if (line.length) this.dispatch(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(line)) as unknown);
        if (this.failure) return;
      }
      if (this.buffer.length > 2 * 1024 * 1024) throw new CodexFault('OUTPUT_LIMIT', 'Un mensaje de App Server superó el límite.');
    } catch (error) { this.fail(error instanceof CodexFault ? error : new CodexFault('PROTOCOL_ERROR', 'App Server devolvió JSONL no válido.')); }
  }

  private dispatch(value: unknown): void {
    const message = record(value);
    if (!message) throw new CodexFault('PROTOCOL_ERROR', 'Se esperaba un objeto de App Server.');
    if (typeof message['method'] === 'string') {
      if (!text(message['method'], 256)) throw new CodexFault('PROTOCOL_ERROR', 'Método de App Server no válido.');
      if ('id' in message) {
        const id = message['id'];
        if (!(typeof id === 'string' && text(id, 256)) && !(typeof id === 'number' && Number.isSafeInteger(id))) throw new CodexFault('PROTOCOL_ERROR', 'Identificador RPC no válido.');
        if(this.approval && ['item/commandExecution/requestApproval','item/fileChange/requestApproval'].includes(message['method'])){
          let answered=false;
          const answer=(approved:boolean)=>{
            if(answered||this.closing||this.failure)return;
            answered=true;
            this.send({id,result:{decision:approved?'accept':'decline'}});
          };
          if(!this.approval(message['method'],message['params'],answer))answer(false);
          return;
        }
        if(this.approval && message['method']==='item/permissions/requestApproval'){
          this.send({id,result:{permissions:{},scope:'turn'}});return;
        }
        this.stats.serverRequestsDenied++;
        if (message['method'] === 'item/commandExecution/requestApproval' || message['method'] === 'item/fileChange/requestApproval') this.send({ id, result: { decision: 'decline' } });
        else this.send({ id, error: { code: -32601, message: 'Esta prueba no admite solicitudes de herramientas, permisos o autenticación.' } });
        // Never grant permissions, invoke tools or supply external tokens.
        throw new CodexFault('SERVER_REQUEST_DENIED', 'App Server solicitó una capacidad fuera del alcance de la prueba.');
      }
      this.stats.notifications++;
      for (const listener of this.notifications) listener(message['method'], message['params']);
      return;
    }
    const id = message['id'];
    if (!(typeof id === 'number' && Number.isSafeInteger(id)) || !this.pending.has(id) || ('result' in message) === ('error' in message)) throw new CodexFault('PROTOCOL_ERROR', 'Respuesta RPC inesperada.');
    const pending = this.pending.get(id)!;
    this.pending.delete(id); clearTimeout(pending.timer);
    this.stats.responses++;
    if ('error' in message) {
      const error = record(message['error']);
      pending.reject(new CodexFault('RPC_ERROR', 'App Server rechazó la solicitud.', typeof error?.['code'] === 'number' ? error['code'] : undefined));
    } else pending.resolve(message['result']);
  }

  private rejectPending(error: CodexFault): void {
    for (const pending of this.pending.values()) { clearTimeout(pending.timer); pending.reject(error); }
    this.pending.clear();
  }

  private fail(error: CodexFault): void {
    if (this.failure) return;
    this.failure = error;
    this.buffer = Buffer.alloc(0);
    this.rejectPending(error);
    for (const listener of this.failures) listener(error);
    void this.close();
  }

  close(graceMs = 5000): Promise<CodexExit> {
    return this.stop ??= this.finishClose(graceMs);
  }

  private async finishClose(graceMs: number): Promise<CodexExit> {
    this.closing = true;
    this.rejectPending(new CodexFault('CLOSED', 'La conexión con App Server se está cerrando.'));
    this.child.stdin.end(); // Official stdio shutdown: EOF, then await process + pipe drain.
    const wait = async (ms: number): Promise<CodexExit | null> => {
      let timer: NodeJS.Timeout | undefined;
      try { return await Promise.race([this.closed, new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), ms); })]); }
      finally { clearTimeout(timer); }
    };
    let exit = await wait(graceMs);
    if (!exit) {
      this.forced = true;
      this.child.kill(); // Only the directly spawned native process, never a PID lookup.
      exit = await wait(3000);
    }
    this.notifications.clear(); this.failures.clear();
    if (!exit) { this.child.stdout.destroy(); this.child.stderr.destroy(); this.child.stdin.destroy(); this.child.unref(); }
    return exit ?? { code: null, signal: null, forced: true, closed: false };
  }
}

import { createHash, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { mkdir, realpath, stat } from 'node:fs/promises';
import type { ChatAction, ChatEvent, ChatState, ChatModel } from '../../shared/chat-api.js';
import { ChatIndex } from './chat-index.cjs';
import { codex, type Adapter } from './adapter.cjs';
import type { Run } from './conversation.cjs';

interface Job extends Run {
  space: string;
  id: string;
  controller: AbortController;
  done: Promise<void>;
}
const digest = (s: string) => createHash('sha256').update(s).digest('hex');

export class Chat {
  private storage?: ChatIndex;
  private get index() {
    return (this.storage ??= new ChatIndex(join(this.directory, this.adapter.id === 'codex' ? 'assistant.sqlite' : `assistant-${this.adapter.id}.sqlite`)));
  }
  private models: ChatModel[] = [];
  private version = '';
  private readonly jobs = new Set<Job>();
  private busy = false;
  constructor(
    private directory: string,
    private root: (id: string) => string | null | undefined,
    private emit: (e: ChatEvent) => void,
    private directoryFor: (id: string) => Promise<string>,
    private adapter: Adapter = codex,
  ) {}
  count(space?: string) {
    return [...this.jobs].filter((j) => !space || j.space === space).length;
  }
  async abort(space?: string) {
    await Promise.all(
      [...this.jobs]
        .filter((j) => !space || j.space === space)
        .map((j) => {
          j.controller.abort();
          return j.done;
        }),
    );
  }
  async remove(space: string) {
    await this.abort(space);
    this.index.remove(space);
  }
  async close() {
    await this.abort();
    this.storage?.close();
    this.storage = undefined;
  }
  private state(space: string, error?: string): ChatState {
    const conn = this.index.connection();
    return {
      agent: this.adapter.id,
      name: this.adapter.name,
      connected: !!conn,
      account: conn && this.models.length ? this.adapter.account : '',
      version: this.version,
      models: this.models,
      selected: conn ? this.index.model(space, conn.account) : '',
      running: [...this.jobs].filter((j) => j.space === space).map((j) => j.id),
      history: conn && this.models.length ? this.index.list(space, this.adapter.id, conn.account) : [],
      error,
    };
  }
  async action(a: ChatAction, file?: string, valid = () => true): Promise<ChatState> {
    const space = a.space;
    const root = this.root(space);
    if (root === undefined) throw Error();
    const state = (err?: string) => this.state(space, err);
    if (a.kind === 'state') return state();
    if (a.kind === 'cancel' || a.kind === 'decide') {
      const job = [...this.jobs].find((j) => j.id === a.id && j.space === space);
      if (!job) return state('Ejecución no disponible.');
      if (a.kind === 'cancel') {
        if (job.interrupt) job.interrupt();
        else job.controller.abort();
      } else if (a.kind === 'decide') job.decide?.(a.request, a.allow);
      return state();
    }
    const conn = this.index.connection();
    const installing = ['choose', 'connect', 'refresh', 'disconnect'].includes(a.kind);
    if (this.busy || this.count() >= 6 || (installing && this.count())) return state('Hay operaciones en curso.');
    if (a.kind === 'disconnect') {
      this.index.disconnect();
      this.version = '';
      this.models = [];
      return state();
    }
    if (a.kind === 'choose' && !file) return state();
    if (a.kind === 'select') {
      if (!conn || !this.models.some((m) => m.id === a.model)) return state('Modelo no disponible.');
      this.index.select(space, conn.account, a.model);
      return state();
    }
    if (!installing && (!conn || !this.models.length)) return state(`Conecta ${this.adapter.name} primero.`);
    if (a.kind === 'send' && (!this.models.some((m) => m.id === a.model) || (!root && a.tools)))
      return state('Modelo o permisos no disponibles.');
    const previous = 'id' in a ? a.id : undefined;
    if (previous && (!state().history.some((t) => t.id === previous) || state().running.includes(previous)))
      return state('Conversación ocupada o no disponible.');
    if (installing) this.busy = true;
    const job: Job = {
      space,
      id: previous ?? randomUUID(),
      controller: new AbortController(),
      done: Promise.resolve(),
    };
    this.jobs.add(job);
    const defaultFailure = `No se pudo conectar con ${this.adapter.name}.`;
    let failure = defaultFailure;

    let finished: Omit<ChatEvent, 'space' | 'id'> | undefined;
    const event = (e: Omit<ChatEvent, 'space' | 'id'>) => {
      if (!valid()) return;
      if (e.type === 'done') {
        finished = e;
        return;
      }
      this.emit({ ...e, space, id: job.id });
    };
    const execute = async () => {
      const isolation = join(this.directory, 'assistant-cwd', digest(space));
      await mkdir(isolation, { recursive: true });
      const cwd = root && (!installing || this.adapter.id === 'opencode') ? await realpath(await this.directoryFor(root)) : isolation;
      if (root && !(await stat(cwd)).isDirectory()) throw Error();
      const check = () => {
        job.controller.signal.throwIfAborted();
        if (!valid() || this.root(space) !== root) throw Error();
      };
      check();
      const reason = await this.adapter.session(
        {
          isolation,
          cwd,
          tools: a.kind === 'send' && !!a.tools,
          signal: job.controller.signal,
          file: file ?? (a.kind === 'connect' ? undefined : conn?.executable),
        },
        async (session) => {
          check();
          const { identity, version, executable } = session;
          const models = this.adapter.catalog
            ? session.models
            : [{ id: 'default', model: '', name: 'Predeterminado', description: 'Sin catálogo', isDefault: true }];
          const user = digest(identity.toLowerCase());
          if (conn && conn.account !== user) {
            failure = 'La cuenta cambió. Desvincula la conexión antes de continuar.';
            throw Error();
          }
          if (installing) {
            this.models = models;
            this.version = version;
            this.index.connect(executable, user);
            return;
          }
          if (previous) {
            const entry = state().history.find((h) => h.id === previous);
            if (entry?.cwd !== cwd) {
              failure = 'Cambió la carpeta. Vuelve al contexto original o inicia otra conversación.';
              throw Error();
            }
            if (a.kind === 'read') {
              const lines = await session.read(previous);
              check();
              event({ type: 'history', lines });
              return;
            }
          }
          if (a.kind !== 'send') throw Error();
          const model = models.find((m) => m.id === a.model);
          if (!model) {
            failure = 'Actualiza el catálogo de modelos.';
            throw Error();
          }
          const id = await session.open(model.model, previous);
          check();
          if (!previous) this.index.put(space, this.adapter.id, user, cwd, id);
          job.id = id;
          event({ type: 'start' });
          await session.send(job, id, model.model, a.text, event);
        },
      );
      if (reason) {
        if (failure === defaultFailure) failure = reason;
        throw Error();
      }
    };
    let failed = false;
    job.done = execute()
      .catch(() => {
        failed = true;
        if (installing) {
          this.models = [];
          this.version = '';
        }
        if (a.kind === 'send') finished = { type: 'done', error: failure };
      })
      .finally(() => {
        this.jobs.delete(job);
        if (installing) this.busy = false;
        if (valid() && finished) this.emit({ ...finished, space, id: job.id });
      });
    if (a.kind !== 'send') await job.done;
    return state(failed ? failure : undefined);
  }
}

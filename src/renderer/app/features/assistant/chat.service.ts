import { Injectable, signal } from '@angular/core';
import type { ChatAction, ChatEvent, ChatLine, ChatState } from '../../../../shared/chat-api';
import { parseDetectedAgentsResult, type DetectedAgent } from '../../../../shared/assistant-api';

interface Transcript {
  lines: ChatLine[];
  partial: ChatLine[];
  approval?: ChatEvent;
  error?: string;
}
export class SpaceChat {
  readonly state = signal<ChatState | null>(null);
  readonly agents;
  readonly focus = signal('');
  readonly open = signal(false);
  readonly waiting = signal(false);
  readonly composing = signal('');
  readonly tools = signal(false);
  readonly runningLocal = signal(new Set<string>());
  readonly error = signal('');
  readonly threads = signal(new Map<string, Transcript>());
  pending = '';
  pendingId = '';
  epoch = 0;
  operations = 0;
  constructor(readonly space: string, readonly agent: 'codex' | 'opencode', initialAgents: readonly DetectedAgent[]) {
    this.agents = signal<readonly DetectedAgent[]>(initialAgents);
  }
  current() {
    return this.threads().get(this.focus());
  }
  update(id: string, patch: Partial<Transcript>) {
    const all = new Map(this.threads());
    if (all.size >= 24 && !all.has(id)) {
      const old = [...all.keys()].find((k) => k !== this.focus() && !this.state()?.running.includes(k));
      if (old) all.delete(old);
    }
    all.set(id, { lines: [], partial: [], ...all.get(id), ...patch });
    this.threads.set(all);
  }
}

@Injectable({ providedIn: 'root' })
export class ChatService {
  private readonly spaces = new Map<string, SpaceChat>();
  private readonly api = window.desktop?.chat;
  private readonly inventoryApi = window.desktop?.assistant;
  private discovery: Promise<void> | null = null;
  private discoveredAt = 0;
  private inventory: readonly DetectedAgent[] = [];
  private codexFlight: Promise<void> | null = null;
  private codexAttemptAt = 0;
  private readonly openCodeFlights = new Map<string, Promise<void>>();
  private readonly openCodeAttempts = new Map<string, number>();
  constructor() {
    this.api?.subscribe((e) => this.receive(e));
  }
  private key(id: string, agent: string) { return `${agent}\0${id}`; }
  peek(id: string, agent: string) { return this.spaces.get(this.key(id, agent)); }
  for(id: string, agent: 'codex' | 'opencode' = 'codex') {
    const key = this.key(id, agent);
    let s = this.spaces.get(key);
    if (!s) {
      s = new SpaceChat(id, agent, this.inventory);
      this.spaces.set(key, s);
      if (this.api) void this.sync(s);
    }
    return s;
  }
  private async sync(s: SpaceChat) {
    await this.call(s, { kind: 'state' });
    await this.detect(s);
    if (s.state()?.connected) {
      if (s.agent === 'codex') await this.prepareCodex(s);
      else await this.prepareOpenCode(s);
    }
  }
  detect(s: SpaceChat): Promise<void> {
    if (this.discovery) return this.discovery;
    if (Date.now() - this.discoveredAt < 30000) return Promise.resolve();
    this.discovery = (async () => {
      if (!this.inventoryApi) return;
      const raw: unknown = await this.inventoryApi.listDetectedAgents();
      const result = parseDetectedAgentsResult(raw);
      if (!result) { s.error.set('La detección devolvió datos inválidos.'); return; }
      if (!result.ok) { s.error.set(result.message); return; }
      this.inventory = result.agents;
      this.discoveredAt = Date.now();
      for (const space of this.spaces.values()) space.agents.set(this.inventory);
    })().catch(() => {
      s.error.set('No se pudieron detectar agentes.');
    }).finally(() => {
      this.discovery = null;
    });
    return this.discovery;
  }
  prepareCodex(s: SpaceChat, force = false): Promise<void> {
    if (!this.inventory.some(agent => agent.id === 'codex' && agent.status === 'installed')) return Promise.resolve();
    if (!force && s.state()?.agent === 'codex' && s.state()?.connected && s.state()?.models.length) return Promise.resolve();
    if (this.codexFlight) return this.codexFlight;
    if (!force && Date.now() - this.codexAttemptAt < 3000) return Promise.resolve();
    this.codexAttemptAt = Date.now();
    this.codexFlight = this.call(s, { kind: 'connect' }, true).finally(() => { this.codexFlight = null; });
    return this.codexFlight;
  }
  async prepareOpenCode(s: SpaceChat, force = false): Promise<void> {
    await this.detect(s);
    if (!this.inventory.some(agent => agent.id === 'opencode' && agent.status === 'installed')) return;
    if (!force && s.state()?.connected && s.state()?.models.length) return;
    const key = s.space;
    const pending = this.openCodeFlights.get(key);
    if (pending) return pending;
    if (!force && Date.now() - (this.openCodeAttempts.get(key) ?? 0) < 3000) return;
    this.openCodeAttempts.set(key, Date.now());
    const flight = this.call(s, { kind: 'connect' }, true).finally(() => this.openCodeFlights.delete(key));
    this.openCodeFlights.set(key, flight);
    return flight;
  }
  private receive(e: ChatEvent) {
    const s = this.peek(e.space, e.agent ?? 'codex');
    if (!s) return;
    const t = s.threads().get(e.id);
    if (e.type === 'start') {
      s.runningLocal.update(current => new Set([...current, e.id]));
      s.focus.set(e.id);
      s.update(e.id, { lines: [...(t?.lines ?? []), { role: 'user', text: s.pending }], error: undefined });
      if (s.pending === s.composing()) s.composing.set('');
      s.pending = '';
      s.pendingId = '';
      void this.call(s, { kind: 'state' });
    } else if (e.type === 'lines') {
      s.update(e.id, { partial: e.lines ?? [] });
    } else if (e.type === 'history') {
      s.update(e.id, { lines: e.lines ?? [], partial: [] });
    } else if (e.type === 'approval' || e.type === 'resolved') {
      s.update(e.id, { approval: e.type === 'approval' ? e : undefined });
    } else {
      s.runningLocal.update(current => { const next = new Set(current); next.delete(e.id); return next; });
      if (t)
        s.update(e.id, {
          lines: [...t.lines, ...t.partial].slice(-100),
          partial: [],
          approval: undefined,
          error: e.error,
        });
      if (e.error) {
        s.error.set(e.error);
        s.open.set(true);
      }
      if (!t || s.pendingId === e.id) {
        s.pending = '';
        s.pendingId = '';
      }
      void this.call(s, { kind: 'state' });
    }
  }
  async call(s: SpaceChat, action: Command, silent = false) {
    if (!this.api) {
      s.error.set('Puente de escritorio no disponible.');
      return;
    }
    const epoch = ++s.epoch;
    const working = action.kind !== 'state';
    if (working) {
      s.operations++;
      s.waiting.set(true);
      s.error.set('');
    }
    try {
      const result = await this.api.action({ ...action, space: s.space, agent: s.agent });
      if (epoch !== s.epoch) {
        if (working) void this.call(s, { kind: 'state' });
        return;
      }
      if (action.kind === 'send' && !result.error) s.pendingId = result.running.at(-1) ?? '';
      s.state.set(result);
      if (result.error) {
        s.error.set(result.error);
        s.pending = '';
        if (!silent) s.open.set(true);
      }
      if (['connect', 'refresh', 'choose', 'disconnect'].includes(action.kind)) {
        for (const other of this.spaces.values()) {
          if (other !== s && other.agent === s.agent) void this.call(other, { kind: 'state' });
        }
      }
    } catch {
      s.error.set('No se pudo comunicar con el asistente.');
      s.pending = '';
    } finally {
      if (working) {
        s.operations--;
        s.waiting.set(s.operations > 0);
      }
    }
  }
}
type WithoutSpace<T> = T extends unknown ? Omit<T, 'space'> : never;
export type Command = WithoutSpace<ChatAction>;

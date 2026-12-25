import type { ChatAction, ChatEvent, ChatState } from '../../shared/chat-api.js';
import { codex, type Adapter } from '../codex/adapter.cjs';
import { Chat } from '../codex/chat.cjs';
import { opencode } from './opencode.cjs';

/** Agent routing stays in Core; each adapter owns an independent local index and jobs. */
export class ChatHub {
  private readonly chats: Map<string, Chat>;
  private readonly fallback: string;
  constructor(directory: string, root: (id: string) => string | null | undefined,
    emit: (event: ChatEvent) => void, directoryFor: (id: string) => Promise<string>, adapter?: Adapter | Adapter[]) {
    const adapters = adapter ? Array.isArray(adapter) ? adapter : [adapter] : [codex, opencode];
    this.fallback = adapters[0]!.id;
    this.chats = new Map(adapters.map(entry => [entry.id,
      new Chat(directory, root, event => emit({ ...event, agent: entry.id }), directoryFor, entry)]));
  }
  count(space?: string): number { return [...this.chats.values()].reduce((total, chat) => total + chat.count(space), 0); }
  async abort(space?: string): Promise<void> { await Promise.all([...this.chats.values()].map(chat => chat.abort(space))); }
  async remove(space: string): Promise<void> { await Promise.all([...this.chats.values()].map(chat => chat.remove(space))); }
  async close(): Promise<void> { await Promise.all([...this.chats.values()].map(chat => chat.close())); }
  async action(action: ChatAction, file?: string, valid?: () => boolean): Promise<ChatState> {
    const chat = this.chats.get(action.agent ?? this.fallback);
    if (!chat) return { agent: action.agent ?? '', name: '', connected: false, account: '', version: '',
      models: [], selected: '', history: [], running: [], error: 'Agente sin integración conversacional.' };
    if (action.agent === 'opencode' && action.kind === 'send' && action.tools)
      return { ...(await chat.action({ kind: 'state', space: action.space }, file, valid)), error: 'Las herramientas de OpenCode aún no están habilitadas en Órbita.' };
    return chat.action(action, file, valid);
  }
}

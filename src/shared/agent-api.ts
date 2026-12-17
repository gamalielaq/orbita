import type { ProfileId } from './terminal-profiles.js';

export const AGENTS = { opencode: 'OpenCode', codex: 'Codex', pi: 'Pi' } as const;
export type AgentId = keyof typeof AGENTS;
export const isAgentId = (value: unknown): value is AgentId => typeof value === 'string' && Object.hasOwn(AGENTS, value);
export interface AgentStatus {
  readonly id: AgentId;
  readonly configured: string | null;
  readonly available: boolean;
  readonly mode?: 'exe' | 'npm';
}
export interface AgentCatalog {
  readonly agents: readonly AgentStatus[];
  readonly preferredAgent: AgentId;
  readonly preferredProfile: ProfileId | 'auto' | null;
  readonly writable: boolean;
}
export type AgentResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly message: string };
export interface AgentApi {
  list(): Promise<AgentResult<AgentCatalog>>;
  choose(id: AgentId): Promise<AgentResult<AgentCatalog>>;
  reset(id: AgentId): Promise<AgentResult<AgentCatalog>>;
  remember(id: AgentId, profile: ProfileId | 'auto'): Promise<AgentResult<void>>;
}

export type TerminalSessionId = string;
import type { ProfileId, TerminalProfilesApi } from './terminal-profiles.js';
import type { AgentApi, AgentId } from './agent-api.js';
import type { GitResult, GitSnapshot, GitSwitchRequest } from './git-api.js';
export type TerminalProfile = ProfileId;
export interface TerminalSize { readonly cols: number; readonly rows: number }
export interface CreateTerminal extends TerminalSize { readonly profile?: TerminalProfile; readonly cwd?: string; readonly directoryNavigation?: boolean; readonly windowId?: string; readonly projectId?: string; readonly worktree?: string; readonly workspaceId?: string; readonly resumeDirectory?: boolean; readonly agent?: AgentId; readonly splitFrom?: TerminalSessionId }
export interface TerminalFailure {
  readonly code: 'INVALID_ARGUMENT' | 'NOT_AUTHORIZED' | 'NOT_FOUND' | 'NOT_RUNNING' | 'LIMIT' | 'INVALID_CWD' | 'CWD_UNAVAILABLE' | 'SHELL_UNAVAILABLE' | 'PTY_FAILURE' | 'OUTPUT_OVERFLOW' | 'PROMPT_NOT_READY';
  readonly message: string;
}
export type TerminalResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: TerminalFailure };
export interface TerminalExit { readonly exitCode: number | null; readonly signal?: number; readonly reason: 'natural' | 'closed' | 'overflow' }
export interface TerminalState extends TerminalSize {
  readonly id: TerminalSessionId;
  readonly profile: TerminalProfile;
  readonly profileName?: string;
  readonly agent?: AgentId;
  readonly cwd: string;
  // Pending: integration installed, no signal yet. Unavailable: no installed integration;
  // compatible custom profiles may still transition to observed by emitting OSC 9;9.
  readonly cwdTracking: 'pending' | 'observed' | 'unavailable' | 'agent-launch';
  readonly status: 'running' | 'exited';
  readonly exit?: TerminalExit;
  readonly directoryNavigation?: boolean;
}
export interface TerminalData { readonly id: TerminalSessionId; readonly sequence: number; readonly data: string }
export interface TerminalExitEvent { readonly id: TerminalSessionId; readonly exit: TerminalExit }
export interface TerminalErrorEvent { readonly id: TerminalSessionId; readonly error: TerminalFailure }
export interface TerminalApi {
  readonly git: {
    inspect(id: TerminalSessionId, force?: boolean): Promise<GitResult<GitSnapshot>>;
    switchBranch(id: TerminalSessionId, request: Omit<GitSwitchRequest, 'projectId'>): Promise<GitResult<GitSnapshot>>;
    onChanged(listener: (id: TerminalSessionId) => void): () => void;
    onSwitchStarted(listener: (id: TerminalSessionId) => void): () => void;
  };
  readonly profiles: TerminalProfilesApi;
  readonly agents: AgentApi;
  listDirectories(id: TerminalSessionId, path: string | null, search: string): Promise<TerminalResult<DirectoryListing>>;
  changeDirectory(id: TerminalSessionId, path: string, prompt: string): Promise<TerminalResult<void>>;
  insertPowerShellPaste(id: TerminalSessionId, text: string, prompt: string): Promise<TerminalResult<void>>;
  chooseDirectory(): Promise<TerminalResult<string | null>>;
  createSession(request: CreateTerminal): Promise<TerminalResult<TerminalState>>;
  write(id: TerminalSessionId, data: string): Promise<TerminalResult<void>>;
  resize(id: TerminalSessionId, size: TerminalSize): Promise<TerminalResult<void>>;
  closeSession(id: TerminalSessionId): Promise<TerminalResult<void>>;
  getState(id: TerminalSessionId): Promise<TerminalResult<TerminalState>>;
  attachOutput(id: TerminalSessionId): Promise<TerminalResult<void>>;
  acknowledge(id: TerminalSessionId, sequence: number): Promise<TerminalResult<void>>;
  onData(listener: (event: TerminalData) => void): () => void;
  onExit(listener: (event: TerminalExitEvent) => void): () => void;
  onError(listener: (event: TerminalErrorEvent) => void): () => void;
  onCwd(listener: (event: { readonly id: TerminalSessionId; readonly cwd: string }) => void): () => void;
}
import type { DirectoryListing } from './directory-api.js';

import type { TerminalProfile } from './terminal-api.js';

export interface SavedTerminal { readonly profile: TerminalProfile | 'auto'; readonly cwd: string | null }
export interface SavedWindow {
  readonly id: string; readonly kind: 'terminal'; readonly title: string;
  readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly order: number;
  readonly terminal: SavedTerminal;
}
export interface WorkspaceSnapshot {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly name: string;
  readonly camera: { readonly x: number; readonly y: number; readonly scale: number };
  readonly activeId: string | null;
  readonly defaultTerminal: SavedTerminal;
  readonly windows: readonly SavedWindow[];
}
export type WorkspaceLoad =
  | { readonly status: 'empty' }
  | { readonly status: 'loaded'; readonly snapshot: WorkspaceSnapshot }
  | { readonly status: 'recovered' | 'blocked'; readonly snapshot: WorkspaceSnapshot | null; readonly message: string };
export type WorkspaceSave = { readonly ok: true } | { readonly ok: false; readonly message: string };
export interface WorkspaceApi {
  loadWorkspace(): Promise<WorkspaceLoad>;
  saveWorkspace(snapshot: WorkspaceSnapshot): Promise<WorkspaceSave>;
  onBeforeClose(listener: () => void): () => void;
  finishClose(snapshot: WorkspaceSnapshot | null): Promise<WorkspaceSave>;
}

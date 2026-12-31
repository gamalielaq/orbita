import type { TerminalProfile } from './terminal-api.js';
import type { AgentId } from './agent-api.js';

/** Existing catalog bound; independent of the number of live terminal sessions. */
export const WORKSPACE_ICONS = ['cloud', 'folder', 'palette', 'terminal', 'layers', 'deployed_code', 'smartphone', 'star'] as const;
export type WorkspaceIcon = typeof WORKSPACE_ICONS[number];

export const WORKSPACE_LIMIT = 16;
/** Layout limits also used by renderer mutations; live capacity remains independent. */
export const WORKSPACE_WINDOW_LIMIT = 64;
export const WORKSPACE_PANE_LIMIT = 64;
export const WORKSPACE_MAX_BYTES = 512 * 1024;
export const PANE_MAX_DEPTH = 16;
export const PANE_RATIO_LIMITS = { min: 0.1, max: 0.9 } as const;
export const TERMINAL_VIEW_LIMIT = 16;

export interface SavedTerminal { readonly profile: TerminalProfile | 'auto'; readonly cwd: string | null; readonly agent?: AgentId }
export type SavedPane =
    | { readonly kind: 'terminal'; readonly id: string; readonly terminal: SavedTerminal }
    | { readonly kind: 'split'; readonly id: string; readonly axis: 'vertical' | 'horizontal'; readonly ratio: number; readonly first: SavedPane; readonly second: SavedPane };
export interface SavedWindow {
    readonly id: string; readonly kind: 'terminal'; readonly title: string;
    readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly order: number;
    readonly terminal: SavedTerminal;
    readonly panes?: SavedPane;
    readonly activePaneId?: string;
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
export interface WorkspaceEntry {
    readonly layout: WorkspaceSnapshot;
    readonly projectId: string | null;
    readonly icon?: WorkspaceIcon;
    readonly panel: { readonly mode: 'hidden' | 'floating' | 'docked'; readonly width: number };
    /** Optional for catalogs created before favorites and recent workspace navigation. */
    readonly navigation?: { readonly favorite: boolean; readonly lastOpenedAt: number | null };
}
export interface WorkspaceCollection {
    readonly schemaVersion: 2;
    readonly activeId: string;
    readonly workspaces: readonly WorkspaceEntry[];
}
export type WorkspaceCollectionLoad =
    | { readonly status: 'ready'; readonly value: WorkspaceCollection }
    | { readonly status: 'recovered' | 'blocked'; readonly value: WorkspaceCollection | null; readonly message: string };
export interface WorkspaceApi {
    loadCollection(): Promise<WorkspaceCollectionLoad | null>;
    saveCollection(value: WorkspaceCollection): Promise<WorkspaceSave>;
    removeFromCollection(id: string, value: WorkspaceCollection): Promise<WorkspaceSave>;
    finishCollectionClose(value: WorkspaceCollection): Promise<WorkspaceSave>;
    loadWorkspace(): Promise<WorkspaceLoad>;
    saveWorkspace(snapshot: WorkspaceSnapshot): Promise<WorkspaceSave>;
    onBeforeClose(listener: () => void): () => void;
    finishClose(snapshot: WorkspaceSnapshot | null): Promise<WorkspaceSave>;
}

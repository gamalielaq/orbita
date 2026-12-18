export interface Project { readonly id: string; readonly name: string; readonly directory: string; readonly directoryIdentity?: string | null }
export interface ProjectBinding { readonly workspaceId: string; readonly windowId: string; readonly projectId: string }
export interface ProjectCatalog {
  readonly schemaVersion: 1;
  readonly revision: number;
  readonly projects: readonly Project[];
  readonly activeProjectId: string | null;
  readonly bindings: readonly ProjectBinding[];
}
export type ProjectAvailability = 'available' | 'missing' | 'inaccessible' | 'not-directory' | 'replaced' | 'unknown';
export interface ProjectObservation {
  readonly id: string;
  readonly availability: ProjectAvailability;
  readonly git: 'detected' | 'not-detected' | 'unknown';
}
export interface ProjectState {
  readonly catalog: ProjectCatalog;
  readonly observations: readonly ProjectObservation[];
  readonly storage: 'ready' | 'readonly' | 'blocked';
  readonly message: string;
}
export type ProjectErrorCode = 'INVALID_ARGUMENT' | 'NOT_AUTHORIZED' | 'NOT_FOUND' | 'CONFLICT' | 'DUPLICATE' | 'DIRECTORY_UNAVAILABLE' | 'LIMIT' | 'READ_ONLY' | 'IO_FAILURE';
export type ProjectResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: { readonly code: ProjectErrorCode; readonly message: string } };
export interface ProjectDirectorySelection { readonly selectionId: string; readonly directory: string; readonly directoryIdentity: string | null; readonly suggestedName: string }
export interface RegisterProject { readonly selectionId: string; readonly name: string; readonly revision: number }
export interface UpdateProject { readonly id: string; readonly name: string; readonly selectionId: string | null; readonly revision: number }
export interface ProjectApi {
  readonly git: GitApi;
  loadProjects(): Promise<ProjectResult<ProjectState>>;
  chooseProjectDirectory(projectId: string | null): Promise<ProjectResult<ProjectDirectorySelection | null>>;
  registerProject(request: RegisterProject): Promise<ProjectResult<ProjectState>>;
  updateProject(request: UpdateProject): Promise<ProjectResult<ProjectState>>;
  removeProject(id: string, revision: number): Promise<ProjectResult<ProjectState>>;
  setActiveProject(id: string | null): Promise<ProjectResult<ProjectState>>;
  refreshProject(id: string): Promise<ProjectResult<ProjectState>>;
  forgetTerminal(windowId: string, workspaceId?: string): Promise<ProjectResult<ProjectState>>;
  onProjectsChanged(listener: (state: ProjectState) => void): () => void;
}
import type { GitApi } from './git-api.js';

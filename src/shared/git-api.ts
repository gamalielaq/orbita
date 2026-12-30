export type GitFailureCode = 'UNAVAILABLE' | 'NOT_REPOSITORY' | 'UNSUPPORTED' | 'INVALID_ARGUMENT' | 'NOT_AUTHORIZED' | 'BUSY' | 'DIRTY' | 'STALE' | 'BRANCH_OCCUPIED' | 'GIT_FAILURE';
export type GitResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: { readonly code: GitFailureCode; readonly message: string } };

export interface GitBranch {
  readonly name: string;
  readonly oid: string;
  readonly remote: boolean;
  readonly worktree: string | null;
}

export interface GitSnapshot {
  readonly root: string;
  readonly gitDir: string;
  readonly commonDir: string;
  readonly version: string;
  readonly branch: string | null;
  readonly oid: string | null;
  readonly upstream: string | null;
  readonly ahead: number | null;
  readonly behind: number | null;
  readonly staged: number;
  readonly unstaged: number;
  readonly untracked: number;
  readonly conflicts: number;
  readonly submodule: boolean;
  readonly branches: readonly GitBranch[];
  readonly worktrees: readonly GitWorktree[];
}

export interface GitWorktree {
  readonly directory: string;
  readonly oid: string | null;
  readonly branch: string | null;
  readonly primary: boolean;
  readonly locked: boolean;
  readonly prunable: boolean;
  readonly bare: boolean;
}

export interface GitWorktreeRequest {
  readonly projectId: string;
  readonly expectedRoot: string;
  readonly folder: string;
  readonly branch: string;
  readonly newBranch: boolean;
  readonly source: string;
  readonly expectedSource: string;
}

export interface GitSwitchRequest {
  readonly projectId?: string;
  readonly branch: string;
  readonly newBranch?: boolean;
  readonly expectedRoot: string;
  readonly expectedBranch: string | null;
  readonly expectedHead: string | null;
  readonly expectedTarget: string | null;
}

export interface GitApi {
  inspect(projectId: string): Promise<GitResult<GitSnapshot>>;
  switchBranch(request: GitSwitchRequest): Promise<GitResult<GitSnapshot>>;
  createWorktree(request: GitWorktreeRequest): Promise<GitResult<GitSnapshot>>;
}

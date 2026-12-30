import { Injectable, signal, type Signal } from '@angular/core';
import type { GitBranch, GitResult, GitSnapshot } from '../../../../shared/git-api';

export interface GitContextView {
  readonly id: string;
  readonly snapshot: Signal<GitSnapshot | null>;
  readonly busy: Signal<boolean>;
  readonly message: Signal<string>;
  inspect(force?: boolean): Promise<void>;
  switchBranch(branch: GitBranch | string, newBranch?: boolean): Promise<void>;
}

/** One repository observation/mutation state per ProjectId, shared by its presentations. */
export class ProjectGitState {
  readonly id: string;
  readonly snapshot = signal<GitSnapshot | null>(null);
  readonly busy = signal(false);
  readonly message = signal('');
  private refreshRequested = false;
  constructor(private readonly projectId: string) { this.id = `project:${projectId}`; }

  async inspect(): Promise<void> {
    const api = window.desktop?.projects.git;
    if (!api) return;
    if (this.busy()) { this.refreshRequested = true; return; }
    await this.run(() => api.inspect(this.projectId), 'No se pudo consultar Git.', true);
  }

  async switchBranch(branch: GitBranch | string, newBranch = false): Promise<void> {
    const api = window.desktop?.projects.git;
    const repo = this.snapshot();
    if (!api || !repo) return;
    await this.run(() => api.switchBranch({ projectId: this.projectId, branch: typeof branch === 'string' ? branch : branch.name,
      newBranch, expectedRoot: repo.root, expectedBranch: repo.branch, expectedHead: repo.oid,
      expectedTarget: typeof branch === 'string' ? null : branch.oid }), 'No se pudo cambiar de rama.');
  }

  async createBranch(repo: GitSnapshot, branch: string): Promise<void> {
    if (!branch.trim()) return;
    await this.switchBranch(branch.trim(), true);
  }

  async createWorktree(repo: GitSnapshot, folder: string, existing: string, newBranch: string, source: string): Promise<void> {
    const api = window.desktop?.projects.git;
    if (!api || this.busy()) return;
    const branch = existing || newBranch.trim();
    const reference = existing || source;
    const expectedSource = reference ? repo.branches.find(item => !item.remote && item.name === reference)?.oid : repo.oid;
    if (!branch || !expectedSource) { this.message.set('Selecciona una rama existente o indica el nombre de la nueva.'); return; }
    await this.run(() => api.createWorktree({ projectId: this.projectId, expectedRoot: repo.root, folder, branch,
      newBranch: !existing, source: reference || 'HEAD', expectedSource }), 'No se pudo crear el worktree.', false,
      'Worktree creado. Puedes abrir su terminal desde la lista.');
  }

  private async run(request: () => Promise<GitResult<GitSnapshot>>, failure: string, inspect = false, success = ''): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.message.set('');
    try {
      const result = await request();
      if (result.ok) { this.snapshot.set(result.value); this.message.set(success); }
      else {
        this.message.set(result.error.message);
        if (inspect) this.snapshot.set(null);
        else await this.refreshAfterFailure();
      }
    } catch {
      this.message.set(failure);
      if (inspect) this.snapshot.set(null);
      else await this.refreshAfterFailure();
    }
    finally {
      this.busy.set(false);
      if (this.refreshRequested) { this.refreshRequested = false; void this.inspect(); }
    }
  }

  private async refreshAfterFailure(): Promise<void> {
    try {
      const result = await window.desktop?.projects.git.inspect(this.projectId);
      this.snapshot.set(result?.ok ? result.value : null);
    } catch { this.snapshot.set(null); }
  }
}

@Injectable({ providedIn: 'root' })
export class ProjectGitStates {
  private readonly states = new Map<string, ProjectGitState>();
  constructor() {
    const refresh = () => { for (const state of this.states.values()) if (state.snapshot()) void state.inspect(); };
    window.addEventListener('focus', refresh);
    let queued = false;
    window.desktop?.terminal.git.onChanged(() => {
      if (queued) return;
      queued = true;
      queueMicrotask(() => { queued = false; refresh(); });
    });
  }
  forProject(id: string): ProjectGitState {
    let state = this.states.get(id);
    if (!state) { state = new ProjectGitState(id); this.states.set(id, state); }
    return state;
  }
}

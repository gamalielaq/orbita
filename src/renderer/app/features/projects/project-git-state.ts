import { Injectable, signal } from '@angular/core';
import type { GitBranch, GitResult, GitSnapshot } from '../../../../shared/git-api';

/** One repository observation/mutation state per ProjectId, shared by its presentations. */
export class ProjectGitState {
  readonly snapshot = signal<GitSnapshot | null>(null);
  readonly busy = signal(false);
  readonly message = signal('');
  constructor(private readonly projectId: string) {}

  async inspect(): Promise<void> {
    const api = window.desktop?.projects.git;
    if (!api || this.busy()) return;
    await this.run(() => api.inspect(this.projectId), 'No se pudo consultar Git.', true);
  }

  async switchBranch(repo: GitSnapshot, branch: GitBranch): Promise<void> {
    const api = window.desktop?.projects.git;
    if (!api) return;
    await this.run(() => api.switchBranch({ projectId: this.projectId, branch: branch.name, expectedRoot: repo.root,
      expectedBranch: repo.branch, expectedHead: repo.oid, expectedTarget: branch.oid }), 'No se pudo cambiar de rama.');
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
      else { if (inspect) this.snapshot.set(null); this.message.set(result.error.message); }
    } catch { if (inspect) this.snapshot.set(null); this.message.set(failure); }
    finally { this.busy.set(false); }
  }
}

@Injectable({ providedIn: 'root' })
export class ProjectGitStates {
  private readonly states = new Map<string, ProjectGitState>();
  forProject(id: string): ProjectGitState {
    let state = this.states.get(id);
    if (!state) { state = new ProjectGitState(id); this.states.set(id, state); }
    return state;
  }
}

import { Component, effect, input, output, signal } from '@angular/core';
import type { GitBranch, GitSnapshot } from '../../../../shared/git-api';

@Component({
  selector: 'orbita-project-git', standalone: true,
  host: { '(window:focus)': 'refreshOnFocus()' },
  template: `
    <section class="project-git" aria-label="Repositorio Git" [attr.aria-busy]="busy()">
      <div class="project-section-heading">
        <button type="button" [attr.aria-expanded]="expanded()" (click)="expanded.set(!expanded())">Git local</button>
        @if (expanded()) { <button type="button" [disabled]="busy()" (click)="refresh()">Actualizar</button> }
      </div>
      @if (expanded()) {
        @if (message()) { <p role="status">{{ message() }}</p> }
        @if (busy() && !snapshot()) { <p role="status">Consultando Git…</p> }
        @if (snapshot(); as repo) {
          <p class="project-git-head" [title]="repo.root">{{ repo.branch ?? 'HEAD separado' }}{{ repo.oid ? '' : ' · sin commits' }} @if (repo.submodule) { · submódulo }</p>
          <p>{{ repo.staged }} preparados · {{ repo.unstaged }} modificados · {{ repo.untracked }} sin seguimiento @if (repo.conflicts) { · {{ repo.conflicts }} conflictos }</p>
          @if (repo.upstream) { <p>{{ repo.upstream }} @if (repo.ahead !== null && repo.behind !== null) { · ↑{{ repo.ahead }} ↓{{ repo.behind }} }</p> }
          <details>
            <summary>Ramas locales y referencias conocidas ({{ repo.branches.length }})</summary>
            <ul>
              @for (branch of repo.branches; track branch.remote + ':' + branch.name) {
                <li><span [title]="branch.worktree ?? branch.name">{{ branch.name }} @if (branch.remote) { · remota } @else if (branch.name === repo.branch) { · actual } @else if (branch.worktree) { · ocupada }</span>
                @if (!branch.remote && branch.name !== repo.branch) {
                  <button type="button" [disabled]="busy() || !!branch.worktree || repo.submodule || !!(repo.staged + repo.unstaged + repo.untracked + repo.conflicts)" (click)="switchBranch(repo, branch)">Cambiar</button>
                }</li>
              } @empty { <li>No hay ramas todavía.</li> }
            </ul>
          </details>
          <details>
            <summary>Worktrees ({{ repo.worktrees.length }})</summary>
            <ul>
              @for (tree of repo.worktrees; track tree.directory) {
                <li><span [title]="tree.directory">{{ tree.branch ?? 'HEAD separado' }} @if (tree.primary) { · principal } @if (tree.locked) { · bloqueado } @if (tree.prunable) { · ausente }<br>{{ tree.directory }}</span>
                <button type="button" [disabled]="tree.prunable || tree.bare || busy()" (click)="terminalRequested.emit(tree.directory)">Terminal</button></li>
              }
            </ul>
            @if (repo.oid && !repo.submodule) {
              <form class="worktree-create" (submit)="createWorktree($event, repo, folder.value, existing.value, newBranch.value, source.value)">
                <label>Carpeta nueva <input #folder required maxlength="120" placeholder="Nombre del directorio"></label>
                <label>Rama existente <select #existing><option value="">Crear rama nueva</option>
                  @for (branch of repo.branches; track branch.remote + ':' + branch.name) {
                    @if (!branch.remote && !branch.worktree && branch.name !== repo.branch) { <option [value]="branch.name">{{ branch.name }}</option> }
                  }
                </select></label>
                <label>Nueva rama (si no se elige una existente) <input #newBranch maxlength="512"></label>
                <label>Origen de la nueva rama <select #source><option value="">HEAD actual</option>
                  @for (branch of repo.branches; track branch.remote + ':' + branch.name) {
                    @if (!branch.remote) { <option [value]="branch.name">{{ branch.name }}</option> }
                  }
                </select></label>
                <button type="submit" [disabled]="busy()">Elegir carpeta padre…</button>
              </form>
            }
          </details>
        }
      }
    </section>`,
})
export class ProjectGit {
  readonly projectId = input.required<string>();
  readonly terminalRequested = output<string>();
  protected readonly expanded = signal(false);
  protected readonly snapshot = signal<GitSnapshot | null>(null);
  protected readonly busy = signal(false);
  protected readonly message = signal('');
  private sequence = 0;

  constructor() {
    effect(() => {
      const id = this.projectId();
      const expanded = this.expanded();
      this.sequence++;
      this.snapshot.set(null);
      this.message.set('');
      this.busy.set(false);
      if (expanded) void this.inspect(id);
    });
  }

  protected refresh(): void { void this.inspect(this.projectId()); }

  protected refreshOnFocus(): void { if (this.expanded() && !this.busy()) this.refresh(); }

  private async inspect(id: string): Promise<void> {
    const api = window.desktop?.projects.git;
    if (!api) return;
    const token = ++this.sequence;
    this.busy.set(true);
    this.snapshot.set(null);
    this.message.set('');
    try {
      const result = await api.inspect(id);
      if (token !== this.sequence || id !== this.projectId()) return;
      if (result.ok) this.snapshot.set(result.value);
      else this.message.set(result.error.message);
    } catch { if (token === this.sequence) this.message.set('No se pudo consultar Git.'); }
    finally { if (token === this.sequence) this.busy.set(false); }
  }

  protected async switchBranch(repo: GitSnapshot, branch: GitBranch): Promise<void> {
    const api = window.desktop?.projects.git;
    if (!api || this.busy()) return;
    const token = ++this.sequence;
    const projectId = this.projectId();
    this.busy.set(true);
    this.message.set('');
    try {
      const result = await api.switchBranch({ projectId, branch: branch.name, expectedRoot: repo.root, expectedBranch: repo.branch, expectedHead: repo.oid, expectedTarget: branch.oid });
      if (token !== this.sequence || projectId !== this.projectId()) return;
      if (result.ok) this.snapshot.set(result.value);
      else this.message.set(result.error.message);
    } catch { if (token === this.sequence) this.message.set('No se pudo cambiar de rama.'); }
    finally { if (token === this.sequence) this.busy.set(false); }
  }

  protected async createWorktree(event: Event, repo: GitSnapshot, folder: string, existing: string, newBranch: string, source: string): Promise<void> {
    event.preventDefault();
    const api = window.desktop?.projects.git;
    if (!api || this.busy()) return;
    const branch = existing || newBranch.trim();
    const reference = existing || source;
    const expectedSource = reference ? repo.branches.find(item => !item.remote && item.name === reference)?.oid : repo.oid;
    if (!branch || !expectedSource) { this.message.set('Selecciona una rama existente o indica el nombre de la nueva.'); return; }
    const token = ++this.sequence;
    const projectId = this.projectId();
    this.busy.set(true);
    this.message.set('');
    try {
      const result = await api.createWorktree({ projectId, expectedRoot: repo.root, folder, branch, newBranch: !existing, source: reference || 'HEAD', expectedSource });
      if (token !== this.sequence || this.projectId() !== projectId) return;
      if (result.ok) { this.snapshot.set(result.value); this.message.set('Worktree creado. Puedes abrir su terminal desde la lista.'); }
      else this.message.set(result.error.message);
    } catch { if (token === this.sequence) this.message.set('No se pudo crear el worktree.'); }
    finally { if (token === this.sequence) this.busy.set(false); }
  }
}

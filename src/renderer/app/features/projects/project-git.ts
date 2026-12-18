import { NgTemplateOutlet } from '@angular/common';
import { PopoverDirective } from 'orbita-ui';
import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import type { GitBranch, GitSnapshot } from '../../../../shared/git-api';
import { ProjectGitStates } from './project-git-state';

@Component({
  selector: 'orbita-project-git', standalone: true, imports: [NgTemplateOutlet, PopoverDirective],
  host: { '(window:focus)': 'refreshOnFocus()' },
  template: `
    @if (selector()) {
      <button #trigger type="button" class="shell-context-trigger branch-selector" aria-label="Seleccionar rama Git" aria-haspopup="dialog"
        [ouiPopover]="surface" [popoverConfig]="{gap: 10}" (opened)="selectorOpen.set(true); refresh()" (closed)="selectorOpen.set(false)" [title]="message() || snapshot()?.root || projectName()">
        <span class="material-symbols-outlined" aria-hidden="true">account_tree</span><span class="branch-project-name">{{ projectName() }}</span>
        <span class="branch-current">{{ snapshot()?.branch ?? (snapshot() ? 'HEAD separado' : busy() ? 'Consultando…' : 'Git local') }}</span>
        <span class="material-symbols-outlined selector-chevron" aria-hidden="true">{{ selectorOpen() ? 'expand_less' : 'expand_more' }}</span>
      </button>
    }
    @else { <ng-container [ngTemplateOutlet]="surface" /> }
    <ng-template #surface>
    <section [class.project-git]="!selector()" [class.project-branch-popover]="selector()"
      [attr.role]="selector() ? 'dialog' : null" aria-label="Repositorio Git" [attr.aria-busy]="busy()">
      <div class="project-section-heading">
        @if (selector()) { <strong>{{ projectName() }}</strong> }
        @else { <button type="button" [attr.aria-expanded]="expanded()" (click)="expanded.set(!expanded())">Git local</button> }
        @if (expanded() || selector()) { <button type="button" [disabled]="busy()" (click)="refresh()">Actualizar</button> }
      </div>
      @if (expanded() || selector()) {
        @if (message()) { <p role="status">{{ message() }}</p> }
        @if (busy() && !snapshot()) { <p role="status">Consultando Git…</p> }
        @if (snapshot(); as repo) {
          <p [class.project-git-head]="!selector()" class="git-current-heading" [title]="repo.root">{{ repo.branch ?? 'HEAD separado' }}{{ repo.oid ? '' : ' · sin commits' }} @if (repo.submodule) { · submódulo }</p>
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
    </section>
    </ng-template>`,
})
export class ProjectGit {
  readonly projectId = input.required<string>();
  readonly projectName = input('Proyecto');
  readonly selector = input(false);
  readonly terminalRequested = output<string>();
  protected readonly expanded = signal(false);
  protected readonly selectorOpen = signal(false);
  private readonly states = inject(ProjectGitStates);
  private readonly state = computed(() => this.states.forProject(this.projectId()));
  protected readonly snapshot = computed(() => this.state().snapshot());
  readonly worktreeCount = computed(() => this.snapshot()?.worktrees.length);
  protected readonly busy = computed(() => this.state().busy());
  protected readonly message = computed(() => this.state().message());

  constructor() {
    effect(() => {
      const id = this.projectId();
      const active = this.expanded() || this.selector();
      if (active) untracked(() => { void this.states.forProject(id).inspect(); });
    });
  }

  protected refresh(): void { void this.state().inspect(); }

  protected refreshOnFocus(): void { if ((this.expanded() || this.selector()) && !this.busy()) this.refresh(); }

  protected switchBranch(repo: GitSnapshot, branch: GitBranch): void { void this.state().switchBranch(repo, branch); }

  protected createWorktree(event: Event, repo: GitSnapshot, folder: string, existing: string, newBranch: string, source: string): void {
    event.preventDefault();
    void this.state().createWorktree(repo, folder, existing, newBranch, source);
  }
}

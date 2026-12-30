import { NgTemplateOutlet } from '@angular/common';
import { PopoverDirective } from 'orbita-ui';
import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import type { GitBranch, GitSnapshot } from '../../../../shared/git-api';
import { ProjectGitState, ProjectGitStates, type GitContextView } from './project-git-state';

@Component({
  selector: 'orbita-project-git', standalone: true, imports: [NgTemplateOutlet, PopoverDirective],
  template: `
    @if (selector()) {
      <button #trigger type="button" class="shell-context-trigger branch-selector" [class.terminal-branch-selector]="compact()" aria-label="Seleccionar rama Git" aria-haspopup="dialog"
        [ouiPopover]="surface" [popoverConfig]="{gap: 10}" (opened)="selectorOpen.set(true); refresh()" (closed)="selectorOpen.set(false)" [title]="message() || snapshot()?.root || selectedLabel()">
        <span class="material-symbols-outlined" aria-hidden="true">account_tree</span>
        @if (!compact()) { <span class="branch-project-name">{{ selectedLabel() }}</span> }
        <span class="branch-current">{{ snapshot()?.branch ?? (snapshot() ? 'HEAD separado' : busy() ? 'Consultando…' : 'Git local') }}</span>
        <span class="material-symbols-outlined selector-chevron" aria-hidden="true">{{ selectorOpen() ? 'expand_less' : 'expand_more' }}</span>
      </button>
    }
    @else { <ng-container [ngTemplateOutlet]="surface" /> }
    <ng-template #surface>
    <section [class.project-git]="!selector()" [class.project-branch-popover]="selector()"
      [attr.role]="selector() ? 'dialog' : null" aria-label="Repositorio Git" [attr.aria-busy]="busy()">
      @if (contexts().length > 1 && !compact()) {
        <div class="project-git-contexts" role="group" aria-label="Repositorios del espacio">
          @for (context of contexts(); track context.id) {
            @if (context.snapshot(); as item) {
              <button type="button" [class.is-selected]="state()?.id === context.id" (click)="selectContext(context.id)">{{ label(context) }} · {{ item.branch ?? 'HEAD separado' }}</button>
            }
          }
        </div>
      }
      <div class="project-section-heading">
        @if (selector()) { <strong>{{ selectedLabel() }}</strong> }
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
          @if (repo.oid && !repo.submodule) {
            <form class="worktree-create" (submit)="createBranch($event, repo, branchName.value)">
              <label>Nueva rama <input #branchName maxlength="512" required></label>
              <button type="submit" [disabled]="busy() || !!(repo.staged + repo.unstaged + repo.untracked + repo.conflicts)">Crear y activar</button>
            </form>
          }
          @if (projectState()) { <details>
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
          </details> }
        }
      }
    </section>
    </ng-template>`,
})
export class ProjectGit {
  readonly projectId = input<string>();
  readonly projectName = input('Proyecto');
  readonly projectRoot = input<string | null>(null);
  readonly context = input<GitContextView>();
  readonly contexts = input<readonly GitContextView[]>([]);
  readonly compact = input(false);
  readonly selector = input(false);
  readonly terminalRequested = output<string>();
  readonly contextSelected = output<string>();
  protected readonly expanded = signal(false);
  protected readonly selectorOpen = signal(false);
  protected readonly selectedId = signal<string | null>(null);
  private readonly states = inject(ProjectGitStates);
  protected readonly state = computed<GitContextView | null>(() => this.context() ?? this.contexts().find(item => item.id === this.selectedId()) ?? this.contexts()[0] ??
    (this.projectId() ? this.states.forProject(this.projectId()!) : null));
  protected readonly projectState = computed(() => this.state() instanceof ProjectGitState ? this.state() as ProjectGitState : null);
  protected readonly snapshot = computed(() => this.state()?.snapshot() ?? null);
  readonly worktreeCount = computed(() => this.snapshot()?.worktrees.length);
  protected readonly busy = computed(() => this.state()?.busy() ?? false);
  protected readonly message = computed(() => this.state()?.message() ?? '');
  protected readonly selectedLabel = computed(() => this.state() ? this.label(this.state()!) : this.projectName());

  constructor() {
    effect(() => {
      const state = this.state();
      const active = this.expanded() || this.selector();
      if (state && active && !untracked(() => state.snapshot())) untracked(() => { void state.inspect(); });
    });
  }

  protected refresh(): void { void this.state()?.inspect(true); }
  protected selectContext(id: string): void { this.selectedId.set(id); this.contextSelected.emit(id); }

  protected switchBranch(_repo: GitSnapshot, branch: GitBranch): void { void this.state()?.switchBranch(branch); }
  protected createBranch(event: Event, _repo: GitSnapshot, name: string): void {
    event.preventDefault();
    if (name.trim()) void this.state()?.switchBranch(name.trim(), true);
  }

  protected createWorktree(event: Event, repo: GitSnapshot, folder: string, existing: string, newBranch: string, source: string): void {
    event.preventDefault();
    void this.projectState()?.createWorktree(repo, folder, existing, newBranch, source);
  }

  protected label(context: GitContextView): string {
    const root = context.snapshot()?.root;
    if (!root) return this.projectName();
    const normalize = (value: string) => value.replaceAll('\\', '/').toLowerCase();
    return this.projectRoot() && normalize(this.projectRoot()!) === normalize(root) ? this.projectName() : root.split(/[\\/]/).pop() || root;
  }
}
